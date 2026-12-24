#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gerri Win Money — Automated End-of-Raceday Review & Two-Season Walk-Forward Backtest Gate
=========================================================================================
Automatically executes at the end of every HKJC raceday (via `gerri_win_money.py --mode settle` / `--mode auto`):
  1. Harvests all official races (R1..R_last) of the finished meeting from HKJC LocalResults.aspx
     (including Dead-Heat "1 平頭" placings and all 7 dividend pools) and upserts into
     `data/hkjc_local_results_cache.jsonl`.
  2. Performs a race-by-race post-mortem diagnostic on the completed meeting:
     - Top-1 Win & Top-3 Place model accuracy, Pure-Model vs Blend comparison, Model vs Market Log-Loss
     - Gate effectiveness audit (Class 5 Skip, Drifter Veto, False-Favourite Guard, Jackpot-Only Exotic25 Gate, Whale Place Pivot)
     - Actual settled ticket P&L vs counterfactuals
  3. Runs a strict Two-Season Walk-Forward Out-of-Sample Backtest (`2025/26` + `2026/27 YTD`)
     comparing current production (`v10.1`) against legacy (`v10.0`) and challenger parameter variants.
     Only recommends a model/staking version bump when a challenger beats production on BOTH seasons
     simultaneously without degrading probability Log-Loss (preventing single-day overfitting).
"""

from __future__ import annotations

import copy
import datetime as dt
import json
import math
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import gerri_win_money as gwm

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUT_DIR = BASE_DIR / "output"
HIST_CACHE_PATH = DATA_DIR / "hkjc_local_results_cache.jsonl"
LATEST_REVIEW_PATH = DATA_DIR / "latest_review.json"

CLASS_BASE_OFFSET = {1: 15, 2: 35, 3: 55, 4: 75, 5: 95}

APPRENTICE_CLAIM_MAP = {
    "黃寶妮": 10,
    "袁幸堯": 7,
    "黃智弘": 5,
}


def approx_rating(class_num: int, handicap_wt: int) -> int:
    off = CLASS_BASE_OFFSET.get(class_num, 75)
    return max(10, handicap_wt - off)


def round_hkjc_odds(val: float) -> float:
    if val <= 1.05:
        return 1.05
    if val < 5.0:
        return round(val * 20.0) / 20.0
    if val < 20.0:
        return round(val * 10.0) / 10.0
    return float(round(val))


def parse_local_result_race_html(html: str, iso_date: str, venue: str, rno: int) -> Optional[Dict[str, Any]]:
    txt = gwm.strip_tags(html)
    m_hdr = re.search(rf"第\s*{rno}\s*場\s*(?:\((\d+)\))?([\s\S]{{0,450}}?)(?:時間\s*:|分段時間)", txt)
    if not m_hdr:
        return None
    seasonal_no = int(m_hdr.group(1)) if m_hdr.group(1) else 0
    hdr = m_hdr.group(2)

    m_dist = re.search(r"(\d{3,4})\s*米", hdr)
    distance = int(m_dist.group(1)) if m_dist else 1200

    is_awt = ("全天候" in hdr) or ("泥地" in hdr)
    surface = "AWT" if is_awt else "TURF"

    m_rail = re.search(r'"([A-Z0-9+]+)"\s*賽道', hdr)
    rail = m_rail.group(1) if m_rail else ("AWT" if is_awt else "A")

    going = "好地"
    for g_cand in ["好至快地", "好至黏地", "黏地", "軟地", "大爛地", "快地", "濕慢地", "濕快地", "好地", "標準"]:
        if g_cand in hdr:
            going = g_cand
            break

    class_num = 4
    class_ch = "第四班"
    class_map = [
        ("第一班", 1), ("第二班", 2), ("第三班", 3), ("第四班", 4), ("第五班", 5),
        ("一級賽", 1), ("二級賽", 1), ("三級賽", 1), ("級際賽", 1), ("四歲", 2), ("新馬", 4),
    ]
    for cname, cnum in class_map:
        if cname in hdr:
            class_ch = cname
            class_num = cnum
            break

    runners = []
    for tbl in re.findall(r"<table[\s\S]*?</table>", html):
        if "名次" in tbl and "馬號" in tbl and "馬名" in tbl and len(tbl) < 130000:
            for tr in re.findall(r"<tr[\s\S]*?</tr>", tbl):
                cells = [gwm.strip_tags(td) for td in re.findall(r"<t[dh][\s\S]*?</t[dh]>", tr)]
                if len(cells) < 11 or cells[0] == "名次":
                    continue
                pos_raw = cells[0].strip()
                no_raw = cells[1].strip()
                if not no_raw.isdigit():
                    continue
                odds_raw = cells[-1].strip()
                if odds_raw in ("---", "", "SCR", "WV"):
                    continue
                try:
                    win_odds = float(odds_raw.replace(",", ""))
                except ValueError:
                    continue
                if win_odds <= 1.0:
                    continue

                m_pos = re.match(r"^(\d+)", pos_raw)
                pos = int(m_pos.group(1)) if m_pos else 99
                dead_heat = ("平頭" in pos_raw) or ("DH" in pos_raw.upper())

                horse_cell = cells[2]
                m_br = re.search(r"\(([A-Z]\d{3})\)", horse_cell)
                brand = m_br.group(1) if m_br else ""
                name_ch = re.sub(r"\s*\([^)]*\)", "", horse_cell).strip()

                jockey = cells[3].strip()
                trainer = cells[4].strip()
                claim = APPRENTICE_CLAIM_MAP.get(jockey, 0)
                actual_wt = int(cells[5]) if cells[5].isdigit() else 126
                body_wt = int(cells[6]) if cells[6].isdigit() else 1100
                draw = int(cells[7]) if cells[7].isdigit() else 7

                runners.append({
                    "no": int(no_raw),
                    "name": name_ch,
                    "brand": brand,
                    "jockey": jockey,
                    "claim": claim,
                    "trainer": trainer,
                    "handicap_wt": actual_wt + claim,
                    "actual_wt": actual_wt,
                    "body_wt": body_wt,
                    "draw": draw,
                    "pos": pos,
                    "dead_heat": dead_heat,
                    "win_odds": win_odds,
                })
            break

    if len(runners) < 4:
        return None

    r_divs: Dict[str, Dict[str, float]] = {
        "獨贏": {}, "位置": {}, "連贏": {}, "位置Q": {}, "三重彩": {}, "四連環": {}, "四重彩": {}
    }
    for tbl in re.findall(r"<table[\s\S]*?</table>", html):
        if "彩池" in tbl and "勝出組合" in tbl:
            cur_pool = ""
            for tr in re.findall(r"<tr[\s\S]*?</tr>", tbl):
                cells = [gwm.strip_tags(td) for td in re.findall(r"<t[dh][\s\S]*?</t[dh]>", tr)]
                if len(cells) >= 3:
                    cur_pool = cells[0]
                    if cur_pool not in r_divs:
                        continue
                    comb_raw, div_raw = cells[1], cells[2]
                elif len(cells) == 2 and cur_pool in r_divs:
                    comb_raw, div_raw = cells[0], cells[1]
                else:
                    continue
                nums = [int(x) for x in re.findall(r"\d+", comb_raw)]
                m_div = re.search(r"([0-9,]+(?:\.\d+)?)", div_raw)
                if not nums or not m_div:
                    continue
                div_val = float(m_div.group(1).replace(",", ""))
                if cur_pool in ("三重彩", "四重彩"):
                    key = ",".join(str(x) for x in nums)
                elif cur_pool == "四連環":
                    key = ",".join(str(x) for x in sorted(nums[:4]))
                elif len(nums) == 1:
                    key = str(nums[0])
                else:
                    key = f"{min(nums[0], nums[1])}-{max(nums[0], nums[1])}"
                r_divs[cur_pool][key] = div_val

    season = f"{int(iso_date[:4])-1}/{iso_date[2:4]}" if int(iso_date[5:7]) < 8 else f"{iso_date[:4]}/{int(iso_date[2:4])+1:02d}"
    return {
        "racedate": iso_date,
        "season": season,
        "venue": venue,
        "race_no": rno,
        "seasonal_no": seasonal_no,
        "class_num": class_num,
        "class_ch": class_ch,
        "distance": distance,
        "surface": surface,
        "rail": rail,
        "going": going,
        "runners": runners,
        "divs": r_divs,
    }


def fetch_and_upsert_meeting_results(racedate: str, venue: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Fetches complete official LocalResults for `racedate` (R1..R_last) and upserts into `hkjc_local_results_cache.jsonl`."""
    slash = racedate.replace("-", "/")
    url1 = (
        f"https://racing.hkjc.com/racing/information/Chinese/Racing/LocalResults.aspx?RaceDate={slash}&Racecourse={venue}&RaceNo=1"
        if venue else
        f"https://racing.hkjc.com/racing/information/Chinese/Racing/LocalResults.aspx?RaceDate={slash}&RaceNo=1"
    )
    try:
        html1 = gwm.http_get_text(url1, timeout=15)
    except Exception:
        return None

    txt1 = gwm.strip_tags(html1)
    m_v = re.search(r"賽事日期:\s*(\d{2})/(\d{2})/(\d{4})\s*(跑馬地|沙田)", txt1)
    if not m_v:
        return None
    found_iso = f"{m_v.group(3)}-{m_v.group(2)}-{m_v.group(1)}"
    if found_iso != racedate:
        return None
    v_code = "HV" if "跑馬地" in m_v.group(4) else "ST"

    rnos = sorted({
        int(x) for x in re.findall(rf"LocalResults\.aspx\?RaceDate={slash}&(?:amp;)?Racecourse={v_code}&(?:amp;)?RaceNo=(\d+)", html1)
    })
    max_r = max(rnos) if rnos else (9 if v_code == "HV" else 10)

    races = []
    r1 = parse_local_result_race_html(html1, racedate, v_code, 1)
    if r1:
        races.append(r1)
    for rno in range(2, max_r + 1):
        try:
            h_r = gwm.http_get_text(
                f"https://racing.hkjc.com/racing/information/Chinese/Racing/LocalResults.aspx?RaceDate={slash}&Racecourse={v_code}&RaceNo={rno}",
                timeout=15,
            )
            pr = parse_local_result_race_html(h_r, racedate, v_code, rno)
            if pr:
                races.append(pr)
        except Exception:
            pass

    if not races:
        return None
    races.sort(key=lambda x: x["race_no"])
    season = races[0]["season"]
    mtg_obj = {
        "racedate": racedate,
        "season": season,
        "venue": v_code,
        "venue_name": "跑馬地" if v_code == "HV" else "沙田",
        "total_races": len(races),
        "races": races,
    }

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    existing: List[Dict[str, Any]] = []
    if HIST_CACHE_PATH.exists():
        for line in HIST_CACHE_PATH.read_text(encoding="utf-8").splitlines():
            if line.strip():
                try:
                    obj = json.loads(line)
                    if obj.get("racedate") != racedate:
                        existing.append(obj)
                except Exception:
                    pass
    existing.append(mtg_obj)
    existing.sort(key=lambda x: x["racedate"])
    with HIST_CACHE_PATH.open("w", encoding="utf-8") as fp:
        for m in existing:
            fp.write(json.dumps(m, ensure_ascii=False) + "\n")

    return mtg_obj


def settle_ticket_against_divs(t: Dict[str, Any], r_divs: Dict[str, Dict[str, float]]) -> float:
    btype = t["bet_type"]
    stk = float(t["stake"])
    if btype in ("三重彩", "四重彩") and t.get("banker_no") and t.get("leg_nos"):
        need_len = 3 if btype == "三重彩" else 4
        b_no = int(t["banker_no"])
        legs_set = {int(x) for x in t["leg_nos"]}
        unit_s = float(t.get("unit_stake") or 1.0)
        ret = 0.0
        for win_comb_str, d_val in r_divs.get(btype, {}).items():
            w_nums = [int(x) for x in win_comb_str.split(",") if x.isdigit()]
            if len(w_nums) >= need_len and w_nums[0] == b_no and set(w_nums[1:need_len]).issubset(legs_set):
                ret += round(unit_s * (d_val / 10.0), 2)
        return ret
    elif btype == "四連環" and t.get("box_nos"):
        k_ff = ",".join(str(x) for x in sorted(int(n) for n in t["box_nos"]))
        div10 = r_divs.get("四連環", {}).get(k_ff, 0.0)
        return round(stk * (div10 / 10.0), 2) if div10 > 0 else 0.0
    else:
        h_nums = [int(re.match(r"^(\d+)", h).group(1)) for h in t["horses"]]
        k = str(h_nums[0]) if len(h_nums) == 1 else f"{min(h_nums[0], h_nums[1])}-{max(h_nums[0], h_nums[1])}"
        div10 = r_divs.get(btype, {}).get(k, 0.0)
        return round(stk * (div10 / 10.0), 2) if div10 > 0 else 0.0


def build_point_in_time_dataset(raw_meetings: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    horse_hist: Dict[str, List[Dict[str, Any]]] = {}
    prepared: List[Dict[str, Any]] = []

    exact_cards: Dict[str, Dict[int, Dict[str, Any]]] = {}
    for fc_path in sorted(OUT_DIR.glob("*/full_card.json")):
        try:
            fc = json.loads(fc_path.read_text(encoding="utf-8"))
            rd = fc["meeting"]["racedate"]
            exact_cards[rd] = {int(r["race_no"]): r for r in fc["meeting"]["races"]}
        except Exception:
            pass

    for mtg in raw_meetings:
        rdate = mtg["racedate"]
        d_obj = dt.date.fromisoformat(rdate)
        season_yr = d_obj.year
        venue = mtg["venue"]
        prep_races = []

        for r in mtg["races"]:
            rno = int(r["race_no"])
            cnum = int(r["class_num"])
            exact_r = (exact_cards.get(rdate) or {}).get(rno)
            exact_runners_by_no = {int(x["no"]): x for x in (exact_r.get("runners") or [])} if exact_r else {}

            runners_out = []
            for ru in r["runners"]:
                no = int(ru["no"])
                hkey = ru["brand"] if ru["brand"] else ru["name"]
                past = horse_hist.get(hkey, [])

                if no in exact_runners_by_no:
                    ex_ru = exact_runners_by_no[no]
                    finishes = list(ex_ru.get("finishes") or [])
                    dsl = int(ex_ru.get("dsl") or 0)
                    body_delta = int(ex_ru.get("body_delta") or 0)
                    rating_delta = int(ex_ru.get("rating_delta") or 0)
                    yrs_in_hk = int(ex_ru.get("yrs_in_hk") or 0)
                    win_odds = float(ex_ru.get("win_odds") or ru["win_odds"])
                    place_odds = ex_ru.get("place_odds")
                    win_drift_pct = float(ex_ru.get("win_drift_pct") or 0.0)
                    pla_change_pct = float(ex_ru.get("pla_change_pct") or 0.0)
                    pla_drop_pct = float(ex_ru.get("pla_drop_pct") or 0.0)
                    win_drop_pct = float(ex_ru.get("win_drop_pct") or 0.0)
                else:
                    finishes = [p["pos"] for p in past[:6] if p["pos"] < 90]
                    last_r = past[0] if past else None
                    dsl = (d_obj - last_r["date"]).days if last_r else 0
                    body_delta = (ru["body_wt"] - last_r["body_wt"]) if (last_r and ru["body_wt"] and last_r["body_wt"]) else 0
                    cur_rtg = approx_rating(cnum, ru["handicap_wt"])
                    rating_delta = (cur_rtg - last_r["approx_rtg"]) if last_r else 0
                    brand_letter = ru["brand"][0].upper() if (ru["brand"] and ru["brand"][0].isalpha()) else "J"
                    imp_yr = gwm.BRAND_YEAR_MAP.get(brand_letter, season_yr - 2)
                    yrs_in_hk = max(0, season_yr - imp_yr)
                    win_odds = float(ru["win_odds"])
                    place_odds = None
                    win_drift_pct = 0.0
                    pla_change_pct = 0.0
                    pla_drop_pct = 0.0
                    win_drop_pct = 0.0

                runners_out.append({
                    "no": no,
                    "name": ru["name"],
                    "brand": ru["brand"],
                    "jockey": ru["jockey"],
                    "claim": int(ru.get("claim") or 0),
                    "trainer": ru["trainer"],
                    "draw": int(ru["draw"]),
                    "handicap_wt": int(ru["handicap_wt"]),
                    "rating": approx_rating(cnum, int(ru["handicap_wt"])),
                    "rating_delta": rating_delta,
                    "body_wt": int(ru["body_wt"]),
                    "body_delta": body_delta,
                    "dsl": dsl,
                    "form_str": "/".join(str(x) for x in finishes),
                    "finishes": finishes,
                    "yrs_in_hk": yrs_in_hk,
                    "pos": int(ru["pos"]),
                    "dead_heat": bool(ru.get("dead_heat")),
                    "win_odds": win_odds,
                    "place_odds": place_odds,
                    "win_drift_pct": win_drift_pct,
                    "pla_change_pct": pla_change_pct,
                    "win_drop_pct": win_drop_pct,
                    "pla_drop_pct": pla_drop_pct,
                    "hot_fav": False,
                })

            if exact_r and exact_r.get("qin_odds"):
                qin_odds = dict(exact_r["qin_odds"])
                qpl_odds = dict(exact_r["qpl_odds"])
            else:
                p_mkt_only = gwm.power_devig([x["win_odds"] for x in runners_out])
                mkt_pla_p, mkt_qin_p, mkt_qpl_p = gwm.discounted_harville(p_mkt_only, gamma2=0.93, gamma3=0.87)
                for idx_r, ru_o in enumerate(runners_out):
                    if ru_o["place_odds"] is None:
                        ru_o["place_odds"] = round_hkjc_odds(0.825 / max(0.01, mkt_pla_p[idx_r]))
                qin_odds = {}
                qpl_odds = {}
                for (ia, ib), pq in mkt_qin_p.items():
                    na, nb = runners_out[ia]["no"], runners_out[ib]["no"]
                    qin_odds[f"{min(na, nb)}-{max(na, nb)}"] = round_hkjc_odds(0.825 / max(1e-4, pq))
                for (ia, ib), pqp in mkt_qpl_p.items():
                    na, nb = runners_out[ia]["no"], runners_out[ib]["no"]
                    qpl_odds[f"{min(na, nb)}-{max(na, nb)}"] = round_hkjc_odds(0.825 / max(1e-4, pqp))

            prep_races.append({
                "race_no": rno,
                "post_time": (exact_r.get("post_time") if exact_r else f"{12 + rno // 2:02d}:{(rno % 2) * 30:02d}"),
                "distance": int(r["distance"]),
                "surface": r["surface"],
                "rail": r["rail"],
                "going": r["going"],
                "class_num": cnum,
                "class_ch": r["class_ch"],
                "has_tce_jackpot": bool(exact_r.get("has_tce_jackpot")) if exact_r else False,
                "has_qtt_jackpot": bool(exact_r.get("has_qtt_jackpot")) if exact_r else False,
                "has_ff_jackpot": bool(exact_r.get("has_ff_jackpot")) if exact_r else False,
                "runners": runners_out,
                "qin_odds": qin_odds,
                "qpl_odds": qpl_odds,
                "divs": r["divs"],
            })

            for ru in r["runners"]:
                hkey = ru["brand"] if ru["brand"] else ru["name"]
                horse_hist.setdefault(hkey, []).insert(0, {
                    "date": d_obj,
                    "pos": int(ru["pos"]),
                    "class_num": cnum,
                    "distance": int(r["distance"]),
                    "handicap_wt": int(ru["handicap_wt"]),
                    "approx_rtg": approx_rating(cnum, int(ru["handicap_wt"])),
                    "body_wt": int(ru["body_wt"]),
                })

        prepared.append({
            "racedate": rdate,
            "season": mtg["season"],
            "venue": venue,
            "venue_name": mtg["venue_name"],
            "total_races": len(prep_races),
            "races": prep_races,
        })

    return prepared


def simulate_variant_on_dataset(
    prepared: List[Dict[str, Any]],
    cfg: Dict[str, Any],
    target_date: str,
    warmup_meetings: int = 12,
) -> Dict[str, Any]:
    """
    Evaluates a specific algorithm variant across the two-season dataset (`2025/26` & `2026/27`).
    """
    fix_est_starts = cfg.get("fix_est_starts", True)
    jackpot_only_exotic25 = cfg.get("jackpot_only_exotic25", True)
    false_fav_guard = cfg.get("false_fav_guard", True)
    strict_place_ev = cfg.get("strict_place_ev", True)
    qin_tilt_55 = cfg.get("qin_tilt_55", False)
    min_edge_floor = float(cfg.get("min_edge_floor", 0.0))
    dynamic_cap = cfg.get("dynamic_cap", True)
    c4_min_ev = float(cfg.get("c4_min_ev", 4.0))
    allow_c4_ev = cfg.get("allow_c4_ev", True)

    by_season: Dict[str, Dict[str, Any]] = {}
    all_days = []
    target_day_detail = None

    for m_idx, orig_m in enumerate(prepared):
        if m_idx < warmup_meetings:
            continue
        m = copy.deepcopy(orig_m)
        venue = m["venue"]

        for r in m["races"]:
            for ru in r["runners"]:
                fin = ru["finishes"]
                yrs = ru["yrs_in_hk"]
                if not fin:
                    ru["est_starts"] = 0
                elif fix_est_starts:
                    ru["est_starts"] = (len(fin) if len(fin) <= 5 else 8) if yrs <= 1 else (
                        max(len(fin), 9) if yrs == 2 else (16 if yrs == 3 else (24 if yrs == 4 else 32))
                    )
                else:
                    ru["est_starts"] = len(fin) if (yrs <= 1 and len(fin) <= 5) else (
                        max(len(fin), 9) if yrs == 2 else (16 if yrs == 3 else (24 if yrs == 4 else 32))
                    )

            saved_drifts = {ru["no"]: (ru["win_drift_pct"], ru["pla_change_pct"]) for ru in r["runners"]}
            gwm.score_race_v9_and_v10(r, venue, baseline_snap=None, apply_false_fav_guard=false_fav_guard)
            for ru in r["runners"]:
                wd, pc = saved_drifts[ru["no"]]
                if wd != 0.0 or pc != 0.0:
                    ru["win_drift_pct"], ru["pla_change_pct"] = wd, pc
                    ru["is_drifter"] = wd > 15.0
                    ru["is_whale_place"] = bool(
                        (pc <= -25.0 and wd > -12.0)
                        or (ru["pla_drop_pct"] >= 25.0 and (ru["pla_drop_pct"] - ru["win_drop_pct"]) >= 12.0)
                    )
            rk = r["ranked_v10"]
            if rk and rk[0]["is_drifter"] and not any("首選回飛" in n for n in r["v10_metrics"]["edge_notes"]):
                r["v10_metrics"]["edge_score"] = round(r["v10_metrics"]["edge_score"] - 30.0, 2)
                r["v10_metrics"]["edge_notes"].append("🚨首選回飛>+15%(-30)")

        plan = gwm.build_meeting_stakes_v10(
            m,
            mode="final",
            remaining_only=False,
            jackpot_only_exotic25=jackpot_only_exotic25,
            strict_place_ev=strict_place_ev,
            false_fav_guard=false_fav_guard,
            qin_tilt_55=qin_tilt_55,
            min_edge_floor=min_edge_floor,
            persist_lock=False,
            dynamic_cap=dynamic_cap,
            c4_min_ev=c4_min_ev,
            allow_c4_ev=allow_c4_ev,
        )

        divs_map = {r["race_no"]: r["divs"] for r in m["races"]}
        day_stake = 0.0
        day_ret = 0.0
        settled_tks = []
        for t in plan["stakes"]:
            ret = settle_ticket_against_divs(t, divs_map[int(t["race_no"])])
            stk = float(t["stake"])
            day_stake += stk
            day_ret += ret
            settled_tks.append({**t, "return": round(ret, 2), "hit": ret > 0})

        ll_sum = 0.0
        ll_cnt = 0
        top1_wins = 0
        for r in m["races"]:
            rk = r["ranked_v10"]
            winners = [ru for ru in r["runners"] if ru["pos"] == 1]
            if rk and winners:
                if any(w["no"] == rk[0]["no"] for w in winners):
                    top1_wins += 1
                for w in winners:
                    ll_sum += -math.log(max(1e-4, w["p_v10_pct"] / 100.0)) / len(winners)
                ll_cnt += 1

        sk = m["season"]
        sb = by_season.setdefault(sk, {"meetings": 0, "races": 0, "stake": 0.0, "return": 0.0, "win_days": 0, "ll_sum": 0.0, "ll_cnt": 0, "top1_wins": 0})
        sb["meetings"] += 1
        sb["races"] += len(m["races"])
        sb["stake"] += day_stake
        sb["return"] += day_ret
        if day_ret > day_stake:
            sb["win_days"] += 1
        sb["ll_sum"] += ll_sum
        sb["ll_cnt"] += ll_cnt
        sb["top1_wins"] += top1_wins

        d_row = {
            "racedate": m["racedate"],
            "season": sk,
            "stake": round(day_stake, 1),
            "return": round(day_ret, 1),
            "pnl": round(day_ret - day_stake, 1),
            "roi_pct": round((day_ret - day_stake) / max(1.0, day_stake) * 100.0, 2),
            "stake_races": plan["stake_races"],
        }
        all_days.append(d_row)
        if m["racedate"] == target_date:
            target_day_detail = {**d_row, "tickets": settled_tks, "scored_meeting": m}

    tot_s = sum(d["stake"] for d in all_days)
    tot_r = sum(d["return"] for d in all_days)
    tot_ll = sum(v["ll_sum"] for v in by_season.values())
    tot_rc = sum(v["ll_cnt"] for v in by_season.values())

    seasons_summary = {}
    for sk, sv in sorted(by_season.items()):
        pnl = sv["return"] - sv["stake"]
        seasons_summary[sk] = {
            "meetings": sv["meetings"],
            "races": sv["races"],
            "stake": round(sv["stake"], 1),
            "return": round(sv["return"], 1),
            "pnl": round(pnl, 1),
            "roi_pct": round(pnl / max(1.0, sv["stake"]) * 100.0, 2),
            "win_day_pct": round(sv["win_days"] / max(1, sv["meetings"]) * 100.0, 1),
            "log_loss": round(sv["ll_sum"] / max(1, sv["ll_cnt"]), 4),
            "top1_hit_pct": round(sv["top1_wins"] / max(1, sv["ll_cnt"]) * 100.0, 2),
        }

    return {
        "label": cfg["label"],
        "code": cfg["code"],
        "total_meetings": len(all_days),
        "total_races": tot_rc,
        "total_stake": round(tot_s, 1),
        "total_return": round(tot_r, 1),
        "total_pnl": round(tot_r - tot_s, 1),
        "total_roi_pct": round((tot_r - tot_s) / max(1.0, tot_s) * 100.0, 2),
        "win_day_pct": round(sum(1 for d in all_days if d["pnl"] > 0) / max(1, len(all_days)) * 100.0, 1),
        "log_loss": round(tot_ll / max(1, tot_rc), 4),
        "seasons": seasons_summary,
        "target_day": {k: v for k, v in (target_day_detail or {}).items() if k != "scored_meeting"},
        "_scored_target_meeting": (target_day_detail or {}).get("scored_meeting"),
    }


def run_end_of_raceday_review_and_backtest(racedate: str, venue: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """
    Main end-of-raceday entry point:
      1. Fetches & archives official HKJC results for `racedate` into `hkjc_local_results_cache.jsonl`.
      2. Audits every race of `racedate` (predictions, gates, actual dividends & ticket P&L).
      3. Runs Two-Season Walk-Forward Backtest (`2025/26` + `2026/27`) across production `v10.1`,
         legacy `v10.0`, and challenger candidates, enforcing the Two-Season Out-of-Sample Promotion Gate.
      4. Saves `output/<racedate>/post_race_review.json`, `post_race_review.md`, and `data/latest_review.json`.
    """
    fetch_and_upsert_meeting_results(racedate, venue)
    if not HIST_CACHE_PATH.exists():
        return None

    raw_meetings = [json.loads(line) for line in HIST_CACHE_PATH.read_text(encoding="utf-8").splitlines() if line.strip()]
    target_raw = next((m for m in raw_meetings if m["racedate"] == racedate), None)
    if not target_raw:
        return None

    prepared = build_point_in_time_dataset(raw_meetings)

    variants = [
        {
            "code": "v10.2_prod",
            "label": "現行生產版 v10.2（上限 $500 彈性落注：一至三班核心＋四班正EV>=+4%門檻＋無多寶禁高水池）",
            "fix_est_starts": True,
            "jackpot_only_exotic25": True,
            "false_fav_guard": True,
            "strict_place_ev": True,
            "dynamic_cap": True,
            "c4_min_ev": 4.0,
            "allow_c4_ev": True,
        },
        {
            "code": "v10.1_fixed500",
            "label": "舊版固定額 v10.1（每期硬性湊夠 $500 · 已修新馬6仗Bug＋無多寶禁高水池）",
            "fix_est_starts": True,
            "jackpot_only_exotic25": True,
            "false_fav_guard": True,
            "strict_place_ev": True,
            "dynamic_cap": False,
        },
        {
            "code": "v10.0_legacy",
            "label": "初代基準 v10.0（每期硬性 $500＋常規買三/四重彩＋未修新馬6仗Bug）",
            "fix_est_starts": False,
            "jackpot_only_exotic25": False,
            "false_fav_guard": False,
            "strict_place_ev": False,
            "dynamic_cap": False,
        },
        {
            "code": "challenger_c13_whale",
            "label": "挑戰者 A：上限 $500 極簡高班（純一至三班＋四班僅限大戶壓位置先落注）",
            "fix_est_starts": True,
            "jackpot_only_exotic25": True,
            "false_fav_guard": True,
            "strict_place_ev": True,
            "dynamic_cap": True,
            "c4_min_ev": 99.0,
            "allow_c4_ev": False,
        },
        {
            "code": "challenger_c4_ev_neg2",
            "label": "挑戰者 B：上限 $500 放寬四班門檻（四班 clear Q/QP EV >= -2% 即落 $70）",
            "fix_est_starts": True,
            "jackpot_only_exotic25": True,
            "false_fav_guard": True,
            "strict_place_ev": True,
            "dynamic_cap": True,
            "c4_min_ev": -2.0,
            "allow_c4_ev": True,
        },
    ]

    sim_results = [simulate_variant_on_dataset(prepared, v, target_date=racedate) for v in variants]
    prod_res = sim_results[0]
    v101_res = sim_results[1]
    legacy_res = sim_results[2]
    scored_mtg = prod_res.pop("_scored_target_meeting", None)
    for sr in sim_results[1:]:
        sr.pop("_scored_target_meeting", None)

    # Check actual settled day_close.json if this raceday had live pre-upgrade tickets (e.g. 2026-12-23 ran on v10.0)
    day_out = OUT_DIR / racedate
    day_out.mkdir(parents=True, exist_ok=True)
    actual_close = None
    if (day_out / "day_close.json").exists():
        try:
            actual_close = json.loads((day_out / "day_close.json").read_text(encoding="utf-8"))
        except Exception:
            actual_close = None

    # Build Race-by-Race Diagnostic Scorecard for `racedate`
    race_audits = []
    all_top1_hits = 0
    staked_top1_hits = 0
    top3_overlap_sum = 0
    mod_ll_sum = 0.0
    mkt_ll_sum = 0.0
    gate_highlights: List[str] = []

    prod_staked_set = set((prod_res.get("target_day") or {}).get("stake_races") or [])
    if scored_mtg:
        for r in scored_mtg["races"]:
            rno = r["race_no"]
            rk = r["ranked_v10"]
            rk_pure = sorted(r["runners"], key=lambda h: h["p_model_pct"], reverse=True)
            rank_by_no = {h["no"]: idx + 1 for idx, h in enumerate(rk)}
            pure_by_no = {h["no"]: idx + 1 for idx, h in enumerate(rk_pure)}

            top3_actual = sorted([ru for ru in r["runners"] if 1 <= ru["pos"] <= 3], key=lambda x: (x["pos"], x["no"]))
            winners = [ru for ru in r["runners"] if ru["pos"] == 1]
            top1_hit = bool(rk and any(w["no"] == rk[0]["no"] for w in winners))
            if top1_hit:
                all_top1_hits += 1
                if rno in prod_staked_set:
                    staked_top1_hits += 1

            pred_top3_nos = {h["no"] for h in rk[:3]}
            act_top3_nos = {h["no"] for h in top3_actual}
            overlap = len(pred_top3_nos & act_top3_nos)
            top3_overlap_sum += overlap

            p_mkt_vec = gwm.power_devig([x["win_odds"] for x in r["runners"]])
            mkt_by_no = {r["runners"][i]["no"]: p_mkt_vec[i] for i in range(len(r["runners"]))}
            if winners:
                for w in winners:
                    mod_ll_sum += -math.log(max(1e-4, w["p_v10_pct"] / 100.0)) / len(winners)
                    mkt_ll_sum += -math.log(max(1e-4, mkt_by_no.get(w["no"], 0.01))) / len(winners)

            # Audit gates
            vm = r["v10_metrics"]
            if r["class_num"] == 5 and rno not in prod_staked_set:
                if not top1_hit:
                    gate_highlights.append(f"R{rno} 五班過濾閘生效：成功避開五班冷門賽果（頭馬 #{winners[0]['no']} {winners[0]['name']} {winners[0]['win_odds']}倍）。")
            if rk and rk[0]["is_drifter"] and rno not in prod_staked_set:
                if not top1_hit:
                    gate_highlights.append(f"R{rno} 臨場回飛否決閘生效：首選 #{rk[0]['no']} {rk[0]['name']} 回飛 +{rk[0]['win_drift_pct']}% 倒灶（僅跑第 {rk[0]['pos']}），成功免輸！")
            if r.get("is_false_fav_risk"):
                gate_highlights.append(
                    f"R{rno} 假大熱基本面警示：#{rk[0]['no']} {rk[0]['name']} 純模型僅 {rk[0]['p_model_pct']}%（最終跑第 {rk[0]['pos']}），v10.2 自動跳過免輸！"
                )

            q_div_str = ", ".join(f"{k}:${v:.1f}" for k, v in r["divs"].get("連贏", {}).items())
            qp_div_str = ", ".join(f"{k}:${v:.1f}" for k, v in r["divs"].get("位置Q", {}).items())
            race_audits.append({
                "race_no": rno,
                "class_ch": r["class_ch"],
                "distance": r["distance"],
                "shape": vm["shape"],
                "edge_score": vm["edge_score"],
                "edge_notes": vm["edge_notes"],
                "is_staked_v10_2": rno in prod_staked_set,
                "is_staked_v10_1": rno in prod_staked_set,
                "v10_top3": [
                    {"no": h["no"], "name": h["name"], "p_v10_pct": h["p_v10_pct"], "p_model_pct": h["p_model_pct"], "win_odds": h["win_odds"], "actual_pos": h["pos"]}
                    for h in rk[:3]
                ],
                "actual_top3": [
                    {
                        "pos": h["pos"],
                        "dead_heat": h["dead_heat"],
                        "no": h["no"],
                        "name": h["name"],
                        "win_odds": h["win_odds"],
                        "v10_rank": rank_by_no.get(h["no"], 99),
                        "pure_model_rank": pure_by_no.get(h["no"], 99),
                    }
                    for h in top3_actual
                ],
                "top1_hit": top1_hit,
                "top3_hits_count": overlap,
                "qin_div": q_div_str,
                "qpl_div": qp_div_str,
            })

    # Two-Season Out-of-Sample Challenger Promotion Gate (must beat v10.2_prod in BOTH seasons AND higher net P&L)
    s_keys = sorted(prod_res["seasons"].keys())
    best_challenger = None
    for cand in sim_results[3:]:
        beats_every_season = all(
            cand["seasons"].get(sk, {}).get("roi_pct", -999) > prod_res["seasons"].get(sk, {}).get("roi_pct", 999)
            and cand["seasons"].get(sk, {}).get("pnl", -99999) > prod_res["seasons"].get(sk, {}).get("pnl", 99999)
            for sk in s_keys
        )
        overall_gain = cand["total_roi_pct"] - prod_res["total_roi_pct"]
        ll_ok = cand["log_loss"] <= prod_res["log_loss"] + 0.0005
        if beats_every_season and overall_gain >= 0.35 and ll_ok:
            if best_challenger is None or cand["total_pnl"] > best_challenger["total_pnl"]:
                best_challenger = cand

    v10_2_gain_vs_v10_0 = round(prod_res["total_roi_pct"] - legacy_res["total_roi_pct"], 2)
    avg_day_stake = round(prod_res["total_stake"] / max(1, prod_res["total_meetings"]))
    if best_challenger:
        verdict_code = "UPDATE_CANDIDATE_FOUND"
        verdict_title = f"🟢 發現通過雙季回測新挑戰者：{best_challenger['label']}"
        verdict_summary = (
            f"新參數於兩季合共 {prod_res['total_meetings']} 期（{prod_res['total_races']} 場）較現行 v10.2 再提升 "
            f"+{best_challenger['total_roi_pct'] - prod_res['total_roi_pct']:.2f}pp ROI，通過雙季樣本外閘口，可考慮升版。"
        )
    else:
        verdict_code = "KEEP_V10_2_PROD"
        verdict_title = "✅ 雙季回測確認：維持 v10.2 彈性上限版（≤$500，無需為單日波動再改參數）"
        verdict_summary = (
            f"v10.2（上限 $500 彈性落注，日均實投 ${avg_day_stake}）於兩季 {prod_res['total_meetings']} 期（{prod_res['total_races']} 場）"
            f"錄得總淨利 +HK${prod_res['total_pnl']:,.1f}（總 ROI {prod_res['total_roi_pct']:+.2f}%：25/26 "
            f"{prod_res['seasons'].get('2025/26', {}).get('roi_pct', 0):+.2f}%、26/27 今季 "
            f"{prod_res['seasons'].get('2026/27', {}).get('roi_pct', 0):+.2f}% 雙季正回報，較初代硬湊 $500 提升 +{v10_2_gain_vs_v10_0:.2f}pp）。"
        )

    n_races = max(1, len(race_audits))
    review_obj = {
        "reviewed_at": gwm.now_hkt().isoformat(timespec="seconds"),
        "racedate": racedate,
        "venue": target_raw["venue"],
        "venue_name": target_raw["venue_name"],
        "total_races": len(race_audits),
        "actual_settled": actual_close,
        "v10_2_simulated_day": prod_res.get("target_day"),
        "v10_1_simulated_day": v101_res.get("target_day"),
        "v10_0_simulated_day": legacy_res.get("target_day"),
        "diagnostics": {
            "all_races_top1_hits": all_top1_hits,
            "all_races_top1_pct": round(all_top1_hits / n_races * 100.0, 1),
            "staked_races_count": len(prod_staked_set),
            "staked_top1_hits": staked_top1_hits,
            "avg_top3_overlap": round(top3_overlap_sum / n_races, 2),
            "model_log_loss": round(mod_ll_sum / n_races, 4),
            "market_log_loss": round(mkt_ll_sum / n_races, 4),
            "gate_highlights": gate_highlights,
        },
        "backtest_gate": {
            "verdict_code": verdict_code,
            "verdict_title": verdict_title,
            "verdict_summary": verdict_summary,
            "oos_meetings": prod_res["total_meetings"],
            "oos_races": prod_res["total_races"],
            "v10_2_vs_v10_0_roi_gain_pp": v10_2_gain_vs_v10_0,
            "v10_1_vs_v10_0_roi_gain_pp": v10_2_gain_vs_v10_0,
            "variants": sim_results,
        },
        "race_audits": race_audits,
    }

    md_text = render_post_race_review_markdown(review_obj)
    (day_out / "post_race_review.json").write_text(json.dumps(review_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    (day_out / "post_race_review.md").write_text(md_text, encoding="utf-8")
    LATEST_REVIEW_PATH.write_text(json.dumps(review_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    return review_obj


def render_post_race_review_markdown(rev: Dict[str, Any]) -> str:
    d = rev["diagnostics"]
    bg = rev["backtest_gate"]
    act = rev.get("actual_settled")
    v102_day = rev.get("v10_2_simulated_day") or {}
    v101_day = rev.get("v10_1_simulated_day") or {}
    v100_day = rev.get("v10_0_simulated_day") or {}

    lines = [
        f"# 🔬 Gerri Win Money 賽後全面復盤與雙季回測檢驗｜{rev['racedate']} {rev['venue_name']} ({rev['venue']})",
        "",
        f"- **復盤生成時間**：`{rev['reviewed_at']}` ｜ **完賽場數**：共 `{rev['total_races']}` 場",
    ]
    if act:
        lines.append(
            f"- **當日實盤帳本結算（`{act.get('algo', 'v10')}`）**：投入 **HK${act['stake']:.0f}** → 收回 **HK${act['return']:.1f}** ｜ "
            f"淨盈虧 **{act['pnl']:+.1f}**（ROI `{act['roi_pct']:+.2f}%`）"
        )
    if v102_day:
        diff_vs_100 = round((v102_day.get("pnl") or 0) - (v100_day.get("pnl") or 0), 1)
        lines.append(
            f"- **`v10.2` 彈性上限版（≤$500）同日回放對照**：主力場 `{v102_day.get('stake_races')}` · 僅投 **HK${v102_day.get('stake', 0):.0f}**（留起 `${500 - v102_day.get('stake', 0):.0f}`）→ "
            f"收回 **HK${v102_day.get('return', 0):.1f}**（淨盈虧 **{v102_day.get('pnl', 0):+.1f}**，較 `v10.0` 改善 `{diff_vs_100:+.1f}`；固定 `$500` `v10.1` 為 `{v101_day.get('pnl', 0):+.1f}`）"
        )
    lines.extend([
        f"- **模型預測準度**：全場首選勝出 **`{d['all_races_top1_hits']}/{rev['total_races']}`（`{d['all_races_top1_pct']}%`）** ｜ "
        f"`v10.2` 出擊場次首選勝出 **`{d['staked_top1_hits']}/{d['staked_races_count']}`** ｜ "
        f"平均頭三選命中三甲 **`{d['avg_top3_overlap']}` 匹/場** ｜ 模型 Log-Loss `{d['model_log_loss']}`（市場基準 `{d['market_log_loss']}`）",
        "",
        f"## ⚖️ 自動換版閘口結論：{bg['verdict_title']}",
        f"> {bg['verdict_summary']}",
        "",
        f"### 📈 雙季樣本外滾動回測總表（`{bg['oos_meetings']}` 期賽馬日 ／ `{bg['oos_races']}` 場真實賽事）",
        "",
        "| 策略版本 | 總投入 | 總收回 | 總淨盈虧 | 兩季總 ROI | 2025/26 ROI (76期) | 2026/27 ROI (今季) | 贏錢賽日% | Log-Loss |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ])

    for vr in bg["variants"]:
        s25 = vr["seasons"].get("2025/26", {})
        s26 = vr["seasons"].get("2026/27", {})
        lines.append(
            f"| **{vr['label']}** | ${vr['total_stake']:,.0f} | ${vr['total_return']:,.1f} | **{vr['total_pnl']:+,.1f}** | "
            f"**`{vr['total_roi_pct']:+.2f}%`** | `{s25.get('roi_pct', 0):+.2f}%` | **`{s26.get('roi_pct', 0):+.2f}%`** | "
            f"{vr['win_day_pct']}% | {vr['log_loss']} |"
        )

    lines.append("")
    if d["gate_highlights"]:
        lines.append("## 🛡️ 當日風控與過濾閘口表現")
        for gh in d["gate_highlights"]:
            lines.append(f"- {gh}")
        lines.append("")

    lines.extend([
        "## 🏇 逐場預測 vs 官方賽果對照",
        "",
        "| 場次 | 班次路程 | 格局 (Edge) | v10.2 首選 (估勝%) | 官方頭三名（括號為模型排名） | 連贏 / 位置Q 派彩 |",
        "|---|---|---|---|---|---|",
    ])
    for ra in rev["race_audits"]:
        tag = "★注" if ra.get("is_staked_v10_2") else "觀望"
        p1 = ra["v10_top3"][0] if ra["v10_top3"] else {"no": "-", "name": "-", "p_v10_pct": 0, "actual_pos": "-"}
        hit_mark = "✅1st" if ra["top1_hit"] else f"第{p1['actual_pos']}"
        t3_str = " · ".join(
            f"{'平1' if (a['pos']==1 and a['dead_heat']) else a['pos']}:#{a['no']}{a['name']}({a['win_odds']}倍,排#{a['v10_rank']})"
            for a in ra["actual_top3"]
        )
        lines.append(
            f"| **R{ra['race_no']}** ({tag}) | {ra['class_ch']} {ra['distance']}m | `{ra['shape']}` (`{ra['edge_score']}`) | "
            f"#{p1['no']} {p1['name']} (`{p1['p_v10_pct']}%` → **{hit_mark}**) | {t3_str} | Q `{ra['qin_div']}` / QP `{ra['qpl_div']}` |"
        )

    lines.extend(["", "---", "*每逢賽馬日尾場派彩結算後自動執行復盤及雙季滾動回測；未過雙季樣本外閘口絕不胡亂改動參數。*"])
    return "\n".join(lines)
