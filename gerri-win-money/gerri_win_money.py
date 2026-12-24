#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gerri Win Money (live_v10) — Autonomous HKJC Matchday Quantitative Engine
=========================================================================
Unites:
  1. live_v9 10-year Conditional Logit lifecycle features & strict counter safeguards
  2. 4,024-race HKJC Walk-Forward Backtest structural discoveries:
     - 4 separated empirical Draw Prior tables (HV Turf / ST 1000m Straight / ST 1200m AWT Dirt / ST Turf Turn & Mile>=1600m)
     - Power De-vig (eliminating Favourite-Longshot distortion)
     - Class-Adaptive Model-Market Benter Blend (boosting Class 4 fundamental voice to 20.2%; skipping Class 5 noise; blocking Class 3 naked fav Win)
     - 35%-42% false-banker calibration damping
     - Discounted Harville (gamma2=0.93, gamma3=0.87) exact Place, Quinella (QIN), and Quinella Place (QPL) fair odds & live EV% scanner
     - Intraday Drifter Veto (>+15% Win drift) & Whale Place Pivot (Place drop >=25% or severe Place compression -> QP anchor)
     - Low-drag Q + QP staking allocator ($50 Preview / $200 FINAL in $10 integer tickets)

Strictly read-only objective analysis & trial bankroll simulation — NEVER places automated bets.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import gzip
import html as html_lib
import json
import math
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
SNAP_DIR = DATA_DIR / "snapshots"
OUT_DIR = BASE_DIR / "output"
LEDGER_PATH = DATA_DIR / "ledger.json"
LATEST_WEB_JSON = DATA_DIR / "latest_card.json"
HISTORY_WEB_JSON = DATA_DIR / "history_index.json"

HKT = dt.timezone(dt.timedelta(hours=8))

HKJC_GQL_URL = "https://info.cld.hkjc.com/graphql/base/"

GQL_PM_POOL = """
      query sp4e_racing_pmPool($date: String, $venueCode: String, $oddsTypes: [OddsType], $raceNo: Int) {
          raceMeetings(date: $date, venueCode: $venueCode)
          {
            pmPools(oddsTypes: $oddsTypes, raceNo: $raceNo) {
              id
              status
              sellStatus
              oddsType
              lastUpdateTime
              oddsLastUpdateTime
              guarantee
              minTicketCost
              name_en
              name_ch
              leg {
                number
                races
              }
              cWinSelections {
                composite
                name_ch
                name_en
                starters
              }
              oddsNodes {
                combString
                oddsValue
                hotFavourite
                oddsDropValue
                bankerOdds {
                  combString
                  oddsValue
                }
              }
            }
          }
      }
"""

GQL_MEETING_RUNNERS = """
      query racing($date: String, $venueCode: String) {
          raceMeetings(date: $date, venueCode: $venueCode)
          {
            status
            currentNumberOfRace
            totalInvestment
            races {
              no
              status
              runners {
                id
                no
                standbyNo
                status
                name_ch
                name_en
                horse {
                  id
                  code
                }
                color
                barrierDrawNumber
                handicapWeight
                currentWeight
                currentRating
                internationalRating
                gearInfo
                racingColorFileName
                allowance
                trainerPreference
                last6run
                saddleClothNo
                trumpCard
                priority
                finalPosition
                deadHeat
                winOdds
                jockey {
                  code
                  name_en
                  name_ch
                }
                trainer {
                  code
                  name_en
                  name_ch
                }
              }
            }
            jpEsts: pmPools(oddsTypes: [TCE, FF, QTT], filters: ["jackpot", "estimatedDividend"]) {
              leg {
                races
              }
              oddsType
              jackpot
            }
          }
      }
"""

# Brand letter -> debut HK racing season start year (HKJC brand letter cycle)
# C=2018, D=2019, E=2020, G=2021, H=2022, J=2023, K=2024, L=2025, M=2026
BRAND_YEAR_MAP = {
    "A": 2016, "B": 2017, "C": 2018, "D": 2019, "E": 2020,
    "G": 2021, "H": 2022, "J": 2023, "K": 2024, "L": 2025, "M": 2026,
    "P": 2012, "S": 2013, "T": 2014, "V": 2015,
}

# 10-year Layer-2 Conditional Logit Coefficients (live_v9 base + v10 ST mile/dirt outer-draw fix)
COEF_V10 = {
    "log_p_base": 1.3907,
    "cd:na|na": 2.0685,
    "cd:up_nw|longer": 0.1269,
    "cd:up_nw|same": 0.3718,
    "cd:up_nw|shorter": 0.2068,
    "cd:up_w|longer": 0.3918,
    "cd:up_w|same": 0.5563,
    "cd:up_w|shorter": 0.1217,
    "wt:gain_big:HV": 0.3210,
    "wt:gain_big:ST": 0.3393,
    "wt:gain:HV": 0.1514,
    "wt:gain:ST": 0.0760,
    "wt:drop:HV": -0.1926,
    "wt:drop:ST": -0.1111,
    "draw10+:HV": 0.2672,
    "draw10+xgain:HV": 0.1114,
    "draw10+:ST": 0.3341,
    "draw10+xgain:ST": 0.0950,
    "dsl:<15": 0.0091,
    "dsl:60-180": -0.0123,
    "dsl:180+": -0.0859,
    "camp:2nd_up": 0.0596,
    "camp:3rd_up": 0.0609,
    "starts:1-5": 0.4380,
    "starts:16-30": -0.1931,
    "starts:31+": -0.2325,
    "yrs:0-1": 0.2349,
    "yrs:4": -0.1888,
    "yrs:5+": -0.2832,
    "draw10+:ST:route": -0.5761,
    "form_cold3": -0.3707,
}


def now_hkt() -> dt.datetime:
    return dt.datetime.now(HKT)


def http_get_text(url: str, timeout: int = 12) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
            "Accept-Language": "zh-HK,zh-TW;q=0.9,zh;q=0.8,en;q=0.7",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        if raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        return raw.decode("utf-8", errors="ignore")


def hkjc_gql(operation_name: str, query: str, variables: Dict[str, Any], timeout: int = 10) -> Dict[str, Any]:
    payload = json.dumps({
        "operationName": operation_name,
        "variables": variables,
        "query": query,
    }).encode("utf-8")
    req = urllib.request.Request(
        HKJC_GQL_URL,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
            "Origin": "https://bet.hkjc.com",
            "Referer": "https://bet.hkjc.com/",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        if raw[:2] == b"\x1f\x8b":
            raw = gzip.decompress(raw)
        return json.loads(raw.decode("utf-8"))


def strip_tags(s: str) -> str:
    txt = re.sub(r"<[^>]+>", " ", s)
    txt = html_lib.unescape(txt)
    return re.sub(r"\s+", " ", txt).strip()


# ==================== LIVE WEATHER (HKO OPEN DATA) ====================

def fetch_hko_weather(venue: str) -> Dict[str, Any]:
    out = {
        "source": "HKO rhrread Open Data API",
        "fetched_at": now_hkt().isoformat(timespec="seconds"),
        "venue_temp_c": None,
        "hko_temp_c": None,
        "rh_pct": None,
        "rain_mm": 0.0,
        "impact": "neutral",
        "summary": "天氣資料暫缺",
    }
    try:
        raw = http_get_text("https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=tc", timeout=6)
        data = json.loads(raw)
        target_station = "跑馬地" if venue == "HV" else "沙田"
        rain_district = "灣仔" if venue == "HV" else "沙田"
        for item in data.get("temperature", {}).get("data", []):
            pl = item.get("place", "")
            if target_station in pl:
                out["venue_temp_c"] = item.get("value")
            if "香港天文台" in pl:
                out["hko_temp_c"] = item.get("value")
        rh_list = data.get("humidity", {}).get("data", [])
        if rh_list:
            out["rh_pct"] = rh_list[0].get("value")
        for r_item in data.get("rainfall", {}).get("data", []):
            if rain_district in r_item.get("place", ""):
                out["rain_mm"] = float(r_item.get("max", 0) or 0)
        t_disp = out["venue_temp_c"] if out["venue_temp_c"] is not None else out["hko_temp_c"]
        if out["rain_mm"] and out["rain_mm"] >= 2.0:
            out["impact"] = "wet_alert"
        elif out["rh_pct"] and int(out["rh_pct"]) >= 88:
            out["impact"] = "humid"
        out["summary"] = f"{target_station} {t_disp}°C ／ RH {out['rh_pct']}% ／ {rain_district}雨量 {out['rain_mm']}mm"
    except Exception as exc:
        out["error"] = str(exc)
    return out


# ==================== HKJC RACECARD & LIVE ODDS FETCHER ====================

def detect_and_fetch_racecard(target_date: Optional[str] = None, target_venue: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """
    Fetches official HKJC local racecard for target_date (YYYY-MM-DD) or active local meeting.
    Returns None if no local HKJC meeting (HV or ST) matches target_date when specified.
    """
    if target_date and target_venue:
        slash_date = target_date.replace("-", "/")
        first_url = f"https://racing.hkjc.com/racing/information/Chinese/Racing/RaceCard.aspx?RaceDate={slash_date}&Racecourse={target_venue}&RaceNo=1"
    elif target_date:
        slash_date = target_date.replace("-", "/")
        first_url = f"https://racing.hkjc.com/racing/information/Chinese/Racing/RaceCard.aspx?RaceDate={slash_date}"
    else:
        first_url = "https://racing.hkjc.com/racing/information/Chinese/Racing/RaceCard.aspx"

    html1 = http_get_text(first_url)
    m_date = re.search(r"(\d{4})年(\d{1,2})月(\d{1,2})日,\s*星期[^,]+,\s*(跑馬地|沙田)", html1)
    if not m_date:
        return None

    yyyy, mm, dd, venue_ch = m_date.group(1), int(m_date.group(2)), int(m_date.group(3)), m_date.group(4)
    found_date = f"{yyyy}-{mm:02d}-{dd:02d}"
    venue_code = "HV" if "跑馬地" in venue_ch else "ST"

    if target_date and found_date != target_date:
        return None

    # Determine total number of local races on this card
    slash_date = found_date.replace("-", "/")
    race_nos = sorted({
        int(x) for x in re.findall(
            rf"RaceCard\.aspx\?RaceDate={slash_date}&(?:amp;)?Racecourse={venue_code}&(?:amp;)?RaceNo=(\d+)",
            html1,
        )
    })
    if not race_nos:
        race_nos = list(range(1, 10 if venue_code == "HV" else 11))
    total_races = max(race_nos)

    # Also query GraphQL runner status (scratches, apprentice allowances, standby) & exotic jackpots if meeting is active
    gql_runners_by_race: Dict[int, Dict[int, Dict[str, Any]]] = {}
    jp_by_race: Dict[int, Dict[str, float]] = {}
    try:
        g_res = hkjc_gql("racing", GQL_MEETING_RUNNERS, {"date": found_date, "venueCode": venue_code})
        meetings = (g_res.get("data") or {}).get("raceMeetings") or []
        if meetings:
            for r_obj in meetings[0].get("races") or []:
                r_no = int(r_obj.get("no") or 0)
                rmap = {}
                for ru in r_obj.get("runners") or []:
                    if ru.get("standbyNo"):
                        continue
                    try:
                        no_int = int(ru.get("no"))
                        rmap[no_int] = ru
                    except Exception:
                        pass
                gql_runners_by_race[r_no] = rmap
            for jp in meetings[0].get("jpEsts") or []:
                r_arr = (jp.get("leg") or {}).get("races") or []
                jp_val = float(jp.get("jackpot") or 0.0)
                if r_arr and jp_val > 0:
                    jp_by_race.setdefault(int(r_arr[0]), {})[str(jp.get("oddsType") or "")] = jp_val
    except Exception:
        pass

    def _fetch_one(r_no: int) -> Dict[str, Any]:
        use_cached_r1 = (r_no == 1 and bool(re.search(r"第\s*1\s*場", html1)))
        r_html = html1 if use_cached_r1 else http_get_text(
            f"https://racing.hkjc.com/racing/information/Chinese/Racing/RaceCard.aspx?RaceDate={slash_date}&Racecourse={venue_code}&RaceNo={r_no}"
        )
        parsed_race = parse_single_race_html(r_html, r_no, venue_code, int(yyyy), gql_runners_by_race.get(r_no, {}))
        r_jp = jp_by_race.get(r_no, {})
        parsed_race["has_tce_jackpot"] = bool(r_jp.get("TCE", 0) > 0)
        parsed_race["has_qtt_jackpot"] = bool(r_jp.get("QTT", 0) > 0)
        parsed_race["has_ff_jackpot"] = bool(r_jp.get("FF", 0) > 0)
        pools = fetch_race_live_pools(found_date, venue_code, r_no)
        attach_pools_to_race(parsed_race, pools)
        return parsed_race

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        races = list(ex.map(_fetch_one, range(1, total_races + 1)))
    races.sort(key=lambda x: x["race_no"])

    first_post = races[0]["post_time"] if races else "18:40"
    is_night = int(first_post.split(":")[0]) >= 16
    weather = fetch_hko_weather(venue_code)
    r0 = races[0] if races else {}
    course_sum = (
        f"全天候泥地 · {r0.get('going', '標準')}"
        if r0.get("surface") == "AWT"
        else f"草地 \"{r0.get('rail', 'A')}\" 賽道 · {r0.get('going', '好地')}"
    )

    return {
        "racedate": found_date,
        "venue": venue_code,
        "venue_name": venue_ch,
        "is_night": is_night,
        "first_race": first_post,
        "total_races": len(races),
        "course_summary": course_sum,
        "going_summary": r0.get("going", "好地"),
        "weather": weather,
        "races": races,
    }


def parse_single_race_html(
    r_html: str,
    race_no: int,
    venue_code: str,
    season_year: int,
    gql_map: Dict[int, Dict[str, Any]],
) -> Dict[str, Any]:
    hdr_block = ""
    m_hdr = re.search(r"<div class=\"f_fs13[^\"]*\"([\s\S]{0,1800}?)</div>", r_html)
    if m_hdr:
        hdr_block = strip_tags(m_hdr.group(0))

    m_name = re.search(rf"第\s*{race_no}\s*場\s*-\s*([^\s|]+(?:\s*（讓賽）)?)", hdr_block)
    race_name = m_name.group(1).strip() if m_name else f"第 {race_no} 場"

    m_time = re.search(r",\s*(\d{1,2}:\d{2})", hdr_block)
    post_time = m_time.group(1) if m_time else ("18:40" if venue_code == "HV" else "12:45")

    m_dist = re.search(r"(\d{3,4})\s*米", hdr_block)
    distance = int(m_dist.group(1)) if m_dist else 1200

    is_awt = ("全天候" in hdr_block) or ("泥地" in hdr_block)
    surface = "AWT" if is_awt else "TURF"

    m_rail = re.search(r"\"([A-Z0-9+]+)\"\s*賽道", hdr_block)
    rail = m_rail.group(1) if m_rail else ("AWT" if is_awt else "A")

    going = "好地"
    for g_cand in ["好至快地", "好至黏地", "黏地", "軟地", "大爛地", "快地", "濕慢地", "濕快地", "好地", "標準"]:
        if g_cand in hdr_block:
            going = g_cand
            break

    race_class_num = 4
    race_class_ch = "第四班"
    class_map = [("第一班", 1), ("第二班", 2), ("第三班", 3), ("第四班", 4), ("第五班", 5), ("級際賽", 1), ("一級賽", 1), ("二級賽", 1), ("三級賽", 1), ("四歲", 2), ("新馬", 4)]
    for cname, cnum in class_map:
        if cname in hdr_block:
            race_class_ch = cname
            race_class_num = cnum
            break

    m_band = re.search(r"評分:\s*([0-9+\-]+)", hdr_block)
    rating_band = m_band.group(1) if m_band else ""

    # Parse starter table
    starter_tbl = None
    for tbl in re.findall(r"<table[\s\S]*?</table>", r_html):
        if "馬匹編號" in tbl and "騎師" in tbl and len(tbl) < 160000:
            starter_tbl = tbl
            break

    runners = []
    scratched_list = []
    if starter_tbl:
        trs = re.findall(r"<tr[\s\S]*?</tr>", starter_tbl)
        col_idx: Dict[str, int] = {}
        for tr in trs:
            cells = [strip_tags(td) for td in re.findall(r"<t[dh][\s\S]*?</t[dh]>", tr)]
            if not cells:
                continue
            if "馬匹編號" in cells[0] or "馬名" in cells:
                for idx, cname in enumerate(cells):
                    col_idx[cname] = idx
                continue
            if not cells[0].isdigit():
                continue

            no = int(cells[0])
            def get_c(key: str, default: str = "") -> str:
                for k, i in col_idx.items():
                    if key == k or key in k:
                        if i < len(cells):
                            return cells[i]
                return default

            name_ch = get_c("馬名")
            form_str = get_c("6次近績")
            brand = get_c("烙號")
            wt_str = get_c("負磅")
            jockey_raw = get_c("騎師")
            draw_str = get_c("檔位")
            trainer = get_c("練馬師")
            rating_str = col_idx.get("評分")
            rating_val = cells[rating_str] if (rating_str is not None and rating_str < len(cells)) else ""
            rtg_delta_str = get_c("評分+/-")
            body_wt_str = col_idx.get("排位體重")
            body_wt_val = cells[body_wt_str] if (body_wt_str is not None and body_wt_str < len(cells)) else ""
            body_delta_str = get_c("排位體重+/-")
            dsl_str = get_c("上賽距今日數")
            gear_str = get_c("配備")

            gql_ru = gql_map.get(no, {})
            gql_status = str(gql_ru.get("status") or "").upper()
            if "SCRATCH" in gql_status or "退出" in draw_str or "退出" in jockey_raw or wt_str == "-":
                scratched_list.append(f"#{no} {name_ch}")
                continue

            # Parse apprentice claim from jockey string e.g. (-7) or GraphQL allowance
            claim = 0
            m_cl = re.search(r"\(-(\d+)\)", jockey_raw)
            if m_cl:
                claim = int(m_cl.group(1))
            elif gql_ru.get("allowance"):
                try:
                    claim = abs(int(gql_ru.get("allowance")))
                except Exception:
                    claim = 0

            def to_int(val: str, fallback: int = 0) -> int:
                m_i = re.search(r"[+\-]?\d+", str(val))
                return int(m_i.group(0)) if m_i else fallback

            draw = to_int(draw_str, 7)
            handicap_wt = to_int(wt_str, 126)
            rating = to_int(rating_val, 52)
            rating_delta = to_int(rtg_delta_str, 0)
            body_wt = to_int(body_wt_val, 1100)
            body_delta = to_int(body_delta_str, 0)
            dsl = to_int(dsl_str, 28) if dsl_str and dsl_str != "-" else 0

            # Parse recent 6 finishes (most recent run on the RIGHT in HKJC RaceCard e.g. "9/7/13/5/8/1" or check order!)
            # Wait: let's check HKJC 6次近績 order empirically!
            # In HKJC RaceCard Chinese table ("9/7/13/5/8/1"), left-to-right is oldest-to-newest OR newest-to-oldest?
            # Let's check: in 2026-12-16 user_brief.md line 28:
            # R3 #4 靖哥哥: "近績 1/1/2/2，跑馬地 1200 連勝兩仗"! "1/1/2/2" -> newest is on the LEFT (1, 1)!
            # Wait: let's also check 2026-12-16 summary.json R1 #5 競駿勇士 ("1/2/6/7/12/7" after winning R2 on 12-02!) -> YES!! Index 0 (LEFTMOST) is the MOST RECENT RUN!!
            raw_parts = [p.strip() for p in re.split(r"[/\-]", form_str) if p.strip()]
            finishes: List[int] = []
            for p in raw_parts:
                m_f = re.match(r"^(\d+)", p)
                if m_f:
                    finishes.append(int(m_f.group(1)))

            # Years in HK from brand prefix letter (e.g. K290 -> K -> 2024 -> season_year - 2024)
            brand_letter = brand[0].upper() if brand and brand[0].isalpha() else "J"
            import_yr = BRAND_YEAR_MAP.get(brand_letter, season_year - 2)
            yrs_in_hk = max(0, season_year - import_yr)

            # Estimate career starts from brand seniority + recorded runs (v10.1 bugfix: yrs<=1 with 6 runs stays in 6-15 neutral bucket)
            if not finishes:
                est_starts = 0
            elif yrs_in_hk <= 1:
                est_starts = len(finishes) if len(finishes) <= 5 else 8
            elif yrs_in_hk == 2:
                est_starts = max(len(finishes), 9)
            elif yrs_in_hk == 3:
                est_starts = 16
            elif yrs_in_hk == 4:
                est_starts = 24
            else:
                est_starts = 32

            runners.append({
                "no": no,
                "name": name_ch,
                "name_en": str(gql_ru.get("name_en") or ""),
                "brand": brand,
                "jockey": jockey_raw,
                "claim": claim,
                "trainer": trainer,
                "draw": draw,
                "handicap_wt": handicap_wt,
                "rating": rating,
                "rating_delta": rating_delta,
                "body_wt": body_wt,
                "body_delta": body_delta,
                "dsl": dsl,
                "gear": gear_str,
                "form_str": form_str,
                "finishes": finishes,
                "yrs_in_hk": yrs_in_hk,
                "est_starts": est_starts,
                "win_odds": None,
                "place_odds": None,
                "win_drop_pct": 0.0,
                "pla_drop_pct": 0.0,
                "hot_fav": False,
            })

    return {
        "race_no": race_no,
        "name": race_name,
        "post_time": post_time,
        "distance": distance,
        "surface": surface,
        "rail": rail,
        "going": going,
        "class_num": race_class_num,
        "class_ch": race_class_ch,
        "rating_band": rating_band,
        "track_desc": f"{'全天候泥地' if is_awt else f'草地 {rail} 賽道'} · {distance}米 · {going}",
        "runners": runners,
        "scratched": scratched_list,
        "qin_odds": {},
        "qpl_odds": {},
        "odds_updated_at": "",
    }


def fetch_race_live_pools(date_str: str, venue_code: str, race_no: int) -> List[Dict[str, Any]]:
    try:
        res = hkjc_gql(
            "sp4e_racing_pmPool",
            GQL_PM_POOL,
            {"date": date_str, "venueCode": venue_code, "oddsTypes": ["WIN", "PLA", "QIN", "QPL"], "raceNo": race_no},
        )
        meetings = (res.get("data") or {}).get("raceMeetings") or []
        if meetings:
            return meetings[0].get("pmPools") or []
    except Exception:
        pass
    return []


def attach_pools_to_race(race: Dict[str, Any], pools: List[Dict[str, Any]]) -> None:
    by_no = {r["no"]: r for r in race["runners"]}
    for p in pools:
        otype = p.get("oddsType")
        upd = p.get("oddsLastUpdateTime") or p.get("lastUpdateTime") or ""
        if upd:
            race["odds_updated_at"] = upd
        for node in p.get("oddsNodes") or []:
            comb = str(node.get("combString") or "").strip()
            val_str = str(node.get("oddsValue") or "").strip()
            if not comb or val_str in ("", "---", "SCR"):
                if val_str == "SCR" and comb.isdigit():
                    no_i = int(comb)
                    if no_i in by_no:
                        race["scratched"].append(f"#{no_i} {by_no[no_i]['name']}")
                        race["runners"] = [x for x in race["runners"] if x["no"] != no_i]
                        by_no.pop(no_i, None)
                continue
            try:
                odd_val = float(val_str)
            except ValueError:
                continue
            drop_val = float(node.get("oddsDropValue") or 0.0)
            if otype == "WIN" and comb.isdigit():
                ru = by_no.get(int(comb))
                if ru:
                    ru["win_odds"] = odd_val
                    ru["win_drop_pct"] = drop_val
                    ru["hot_fav"] = bool(node.get("hotFavourite"))
            elif otype == "PLA" and comb.isdigit():
                ru = by_no.get(int(comb))
                if ru:
                    ru["place_odds"] = odd_val
                    ru["pla_drop_pct"] = drop_val
            elif otype in ("QIN", "QPL") and "," in comb:
                parts = comb.split(",")
                if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
                    a, b = sorted((int(parts[0]), int(parts[1])))
                    key = f"{a}-{b}"
                    if otype == "QIN":
                        race["qin_odds"][key] = odd_val
                    else:
                        race["qpl_odds"][key] = odd_val


# ==================== LAYER 1–4: GERRI WIN MONEY v10 QUANT ENGINE ====================

def hv_draw_log_prior(distance: int, draw: int) -> float:
    """Empirical Happy Valley Turf log(win_rate / mean_rate) by draw 1..12."""
    d = max(1, min(14, draw))
    if distance <= 1050:
        table = {1: 0.36, 2: 0.31, 3: 0.22, 4: 0.14, 5: 0.06, 6: -0.02, 7: -0.08, 8: -0.15, 9: -0.22, 10: -0.32, 11: -0.42, 12: -0.52}
    elif distance <= 1300:
        table = {1: 0.34, 2: 0.28, 3: 0.20, 4: 0.13, 5: 0.05, 6: -0.01, 7: -0.07, 8: -0.13, 9: -0.20, 10: -0.30, 11: -0.39, 12: -0.48}
    elif distance <= 1700:
        table = {1: 0.30, 2: 0.25, 3: 0.18, 4: 0.12, 5: 0.05, 6: 0.00, 7: -0.06, 8: -0.12, 9: -0.19, 10: -0.29, 11: -0.38, 12: -0.46}
    else:
        table = {1: 0.22, 2: 0.18, 3: 0.13, 4: 0.09, 5: 0.04, 6: 0.00, 7: -0.04, 8: -0.09, 9: -0.14, 10: -0.21, 11: -0.28, 12: -0.34}
    return table.get(d, -0.50)


def v10_draw_prior(venue: str, surface: str, distance: int, draw: int) -> Tuple[float, float, str]:
    """
    Returns (draw_weight, draw_log_score, draw_tag) using 4 separated empirical tables
    from 2,530 modern ST races + 10y HV priors.
    """
    d = max(1, min(14, draw))
    if venue == "HV":
        sc = hv_draw_log_prior(distance, d)
        tag = "黃金內檔" if d <= 3 else ("外檔蝕位" if d >= 10 else "")
        return 0.55, sc, tag

    # Sha Tin All-Weather Dirt (ST AWT) — 1200m Draw 1-4 is +10.23% blind Win ROI!
    if surface == "AWT":
        if distance <= 1300:
            if d <= 4:
                return 0.58, 0.35 - 0.03 * (d - 1), "🔥泥地黃金1-4檔(+10.2%ROI)"
            elif d <= 8:
                return 0.58, 0.01 - 0.02 * (d - 5), ""
            else:
                return 0.58, -0.36 - 0.04 * (d - 9), "泥地外檔重扣"
        else:
            sc = 0.22 if d <= 4 else (0.0 if d <= 8 else -0.24)
            return 0.45, sc, ("泥地內檔" if d <= 4 else "")

    # Sha Tin 1000m Turf Straight — Draws 6-9 (+0.52% ROI) & 10-14 (26.3% Top3) beat inner 1-5 (-40.1% ROI)!
    if distance == 1000:
        if 6 <= d <= 9:
            return 0.48, 0.24, "🔥直路黃金6-9檔"
        elif d >= 10:
            return 0.48, 0.20, "直路外欄好檔"
        else:
            return 0.48, -0.26 + 0.03 * (d - 1), "直路內檔吃虧"

    # Sha Tin >= 1600m Turf Mile / Route — Draws 1-4 beat 10-14 by +74% win rate!
    if distance >= 1600:
        if d <= 4:
            return 0.46, 0.28 - 0.03 * (d - 1), "🔥一哩內欄黃金1-4檔"
        elif d <= 9:
            return 0.46, 0.02 - 0.025 * (d - 5), ""
        else:
            return 0.46, -0.30 - 0.03 * (d - 10), "一哩大外檔重蝕"

    # Sha Tin 1200m / 1400m Turf Turn
    if d <= 4:
        return 0.38, 0.20 - 0.025 * (d - 1), "沙田內檔"
    elif d <= 9:
        return 0.38, 0.02 - 0.02 * (d - 5), ""
    else:
        return 0.38, -0.20 - 0.025 * (d - 10), "外檔偏蝕"


def softmax_with_cap(scores: List[float], temp: float = 1.0, cap: Optional[float] = None) -> List[float]:
    if not scores:
        return []
    scaled = [s / temp for s in scores]
    m = max(scaled)
    exps = [math.exp(x - m) for x in scaled]
    tot = sum(exps) or 1.0
    probs = [e / tot for e in exps]
    if cap is not None and len(probs) > 1:
        # Iterative water-filling cap & normalize
        for _ in range(8):
            over = [i for i, p in enumerate(probs) if p > cap + 1e-9]
            if not over:
                break
            under = [i for i, p in enumerate(probs) if p <= cap + 1e-9]
            if not under:
                probs = [1.0 / len(probs)] * len(probs)
                break
            rem_mass = 1.0 - len(over) * cap
            under_sum = sum(probs[i] for i in under)
            for i in over:
                probs[i] = cap
            if under_sum > 0:
                for i in under:
                    probs[i] = probs[i] / under_sum * rem_mass
            else:
                for i in under:
                    probs[i] = rem_mass / len(under)
    return probs


def power_devig(odds_list: List[float]) -> List[float]:
    """
    Solves sum_i (1 / O_i)^k = 1 for k > 0 using bisection so Favourite-Longshot bias is removed.
    """
    inv = [1.0 / max(1.01, o) for o in odds_list]
    if sum(inv) <= 1.0001:
        s = sum(inv) or 1.0
        return [x / s for x in inv]
    lo, hi = 0.5, 4.0
    for _ in range(45):
        mid = 0.5 * (lo + hi)
        val = sum(x ** mid for x in inv)
        if val > 1.0:
            lo = mid
        else:
            hi = mid
    k = 0.5 * (lo + hi)
    probs = [x ** k for x in inv]
    s = sum(probs) or 1.0
    return [p / s for p in probs]


def discounted_harville(
    probs: List[float],
    gamma2: float = 0.93,
    gamma3: float = 0.87,
) -> Tuple[List[float], Dict[Tuple[int, int], float], Dict[Tuple[int, int], float]]:
    """
    Computes exact Top-3 (or Top-2 for <=6 runners) Place probabilities,
    Quinella P_Q(i,j), and Quinella Place P_QP(i,j) using empirically calibrated
    HKJC Stern-Harville tail exponents (gamma2=0.93, gamma3=0.87).
    """
    n = len(probs)
    top_k = 3 if n >= 7 else 2
    p2_w = [max(1e-9, p) ** gamma2 for p in probs]
    p3_w = [max(1e-9, p) ** gamma3 for p in probs]

    place_p = [0.0] * n
    qin_p: Dict[Tuple[int, int], float] = {}
    qpl_p: Dict[Tuple[int, int], float] = {}

    sum_w2_all = sum(p2_w)
    sum_w3_all = sum(p3_w)

    for i in range(n):
        p_i = probs[i]
        place_p[i] += p_i  # 1st place
        denom2 = sum_w2_all - p2_w[i]
        if denom2 <= 0:
            continue
        for j in range(n):
            if j == i:
                continue
            p_ij = p_i * (p2_w[j] / denom2)  # i=1st, j=2nd
            place_p[j] += p_ij
            a, b = (i, j) if i < j else (j, i)
            qin_p[(a, b)] = qin_p.get((a, b), 0.0) + p_ij
            if top_k == 2:
                qpl_p[(a, b)] = qpl_p.get((a, b), 0.0) + p_ij
            else:
                denom3 = sum_w3_all - p3_w[i] - p3_w[j]
                if denom3 <= 0:
                    continue
                for m in range(n):
                    if m == i or m == j:
                        continue
                    p_ijm = p_ij * (p3_w[m] / denom3)  # i=1st, j=2nd, m=3rd
                    place_p[m] += p_ijm
                    # Triplet {i, j, m} hits QP for pairs (i,j), (i,m), and (j,m)!
                    for u, v in ((i, j), (i, m), (j, m)):
                        x, y = (u, v) if u < v else (v, u)
                        qpl_p[(x, y)] = qpl_p.get((x, y), 0.0) + p_ijm

    place_p = [min(0.96, max(0.005, x)) for x in place_p]
    return place_p, qin_p, qpl_p


def score_race_v9_and_v10(
    race: Dict[str, Any],
    venue: str,
    baseline_snap: Optional[Dict[int, Dict[str, float]]] = None,
    apply_false_fav_guard: bool = True,
) -> None:
    """
    Runs BOTH legacy live_v9 and Gerri Win Money (v10.1) on `race` in-place,
    computing p_v9, p_v10, Discounted Harville W/P/Q/QP Fair Odds & EV%, Intraday Whale/Drifter flags,
    and v10.1 False-Favourite fundamental weakness guard.
    """
    runners = race["runners"]
    if len(runners) < 2:
        return

    dist = race["distance"]
    surf = race["surface"]
    cnum = race["class_num"]

    raw_v4_scores = []
    raw_v10_base_scores = []

    for ru in runners:
        fin = ru["finishes"]
        # Recent form score (up to 6 runs, index 0 = most recent)
        f_sum = 0.0
        for idx, pos in enumerate(fin[:6]):
            pts = max(0.0, 14.0 - float(pos))
            f_sum += pts * (1.0 / (1.0 + 0.35 * idx))
        form_sc = 8.0 * math.log(1.0 + f_sum / 8.0)

        # Distance/consistency proxy from top-4 strike rate
        top4_rate = (sum(1 for pos in fin[:6] if pos <= 4) / len(fin[:6])) if fin else 0.22
        dist_sc = (top4_rate - 0.25) * 1.4

        claim_bonus = min(0.28, 0.10 * (ru["claim"] / 2.0)) if ru["claim"] > 0 else 0.0

        # Risk penalties
        risk_v4 = 0.08 if abs(ru["body_delta"]) >= 20 else 0.0
        risk_v10 = 0.10 if abs(ru["body_delta"]) >= 22 else (0.05 if abs(ru["body_delta"]) >= 15 else 0.0)

        # v4 legacy draw (HV prior * 0.55 on HV, * 0.30 on ST)
        hv_prior = hv_draw_log_prior(dist, ru["draw"])
        w_v4 = 0.55 if venue == "HV" else 0.30
        sc_v4 = 0.10 * form_sc + w_v4 * hv_prior + claim_bonus + 0.15 * dist_sc - risk_v4
        raw_v4_scores.append(sc_v4)

        # v10 separated 4-track draw prior
        w_v10, prior_v10, draw_tag = v10_draw_prior(venue, surf, dist, ru["draw"])
        ru["draw_tag"] = draw_tag
        sc_v10 = 0.10 * form_sc + w_v10 * prior_v10 + claim_bonus + 0.15 * dist_sc - risk_v10
        raw_v10_base_scores.append(sc_v10)

    p_v4 = softmax_with_cap(raw_v4_scores, temp=0.60, cap=0.28)
    p_base_v10 = softmax_with_cap(raw_v10_base_scores, temp=0.60, cap=0.28)

    # Layer 2: Conditional Logit (v9 vs v10)
    logit_v9 = []
    logit_v10 = []
    for i, ru in enumerate(runners):
        fin = ru["finishes"]
        feats: List[str] = []
        if not fin:
            feats.append("cd:na|na")
        else:
            last_win = (fin[0] == 1)
            # Class promotion detection from rating delta >= +5 or bottom of handicap weight <= 119 after win/placing
            promoted = (ru["rating_delta"] >= 5) or (last_win and ru["handicap_wt"] <= 121)
            if promoted:
                feats.append("cd:up_w|same" if last_win else "cd:up_nw|same")

        # Weight delta proxy via rating_delta (1 rating pt == 1 lb handicap weight within same class!)
        wt_chg = ru["rating_delta"]
        if wt_chg >= 8:
            feats.append(f"wt:gain_big:{venue}")
        elif 3 <= wt_chg <= 7:
            feats.append(f"wt:gain:{venue}")
        elif wt_chg <= -3:
            feats.append(f"wt:drop:{venue}")

        dsl = ru["dsl"]
        if 0 < dsl < 15:
            feats.append("dsl:<15")
        elif 60 <= dsl < 180:
            feats.append("dsl:60-180")
        elif dsl >= 180:
            feats.append("dsl:180+")

        if 15 <= dsl < 60 and len(fin) == 1:
            feats.append("camp:2nd_up")
        elif 15 <= dsl < 60 and len(fin) == 2:
            feats.append("camp:3rd_up")

        st_cnt = ru["est_starts"]
        if 1 <= st_cnt <= 5:
            feats.append("starts:1-5")
        elif 16 <= st_cnt <= 30:
            feats.append("starts:16-30")
        elif st_cnt >= 31:
            feats.append("starts:31+")

        yrs = 0 if not fin else ru["yrs_in_hk"]
        if yrs <= 1:
            feats.append("yrs:0-1")
        elif yrs == 4:
            feats.append("yrs:4")
        elif yrs >= 5:
            feats.append("yrs:5+")

        if len(fin) >= 3 and all(pos >= 5 for pos in fin[:3]):
            feats.append("form_cold3")

        # Draw 10+ handling: v9 vs v10 fix
        feats_v9 = list(feats)
        feats_v10 = list(feats)
        if ru["draw"] >= 10:
            feats_v9.append(f"draw10+:{venue}")
            if wt_chg >= 3:
                feats_v9.append(f"draw10+xgain:{venue}")
            if venue == "ST" and dist > 1600:
                feats_v9.append("draw10+:ST:route")

            # In v10: Layer 1 already uses accurate venue/surface priors!
            # Only keep HV compensation for Layer-1 HV steepness, and apply route/dirt outer penalty on ST >=1600m & ST AWT 1200m!
            if venue == "HV":
                feats_v10.append("draw10+:HV")
                if wt_chg >= 3:
                    feats_v10.append("draw10+xgain:HV")
            elif venue == "ST":
                if (surf == "TURF" and dist >= 1600) or (surf == "AWT" and dist <= 1300):
                    # Net -0.2420 outer-draw penalty without false +0.3341 boost
                    feats_v10.append("draw10+:ST")
                    feats_v10.append("draw10+:ST:route")

        ru["v10_features"] = feats_v10
        s9 = COEF_V10["log_p_base"] * math.log(max(1e-6, p_v4[i])) + sum(COEF_V10.get(f, 0.0) for f in feats_v9)
        s10 = COEF_V10["log_p_base"] * math.log(max(1e-6, p_base_v10[i])) + sum(COEF_V10.get(f, 0.0) for f in feats_v10)
        logit_v9.append(s9)
        logit_v10.append(s10)

    p_mod_v9 = softmax_with_cap(logit_v9, temp=1.0, cap=None)
    p_mod_v10 = softmax_with_cap(logit_v10, temp=1.0, cap=None)

    all_have_odds = all((ru["win_odds"] is not None and ru["win_odds"] > 1.01) for ru in runners)
    race["odds_complete"] = all_have_odds

    if all_have_odds:
        odds_vec = [float(ru["win_odds"]) for ru in runners]
        # v9 linear de-vig + 0.1311 / 1.0406
        inv_lin = [1.0 / o for o in odds_vec]
        s_lin = sum(inv_lin)
        p_mkt_lin = [x / s_lin for x in inv_lin]
        blend_v9 = [0.1311 * math.log(max(1e-6, p_mod_v9[i])) + 1.0406 * math.log(max(1e-6, p_mkt_lin[i])) for i in range(len(runners))]
        p_final_v9 = softmax_with_cap(blend_v9, temp=1.0, cap=0.45)

        # v10 Power De-vig + Class-Adaptive Blend + 35%-42% Heavy-Fav Damping
        p_mkt_pow = power_devig(odds_vec)
        if cnum <= 2:
            w_mod, w_mkt = 0.13, 1.04
        elif cnum == 3:
            w_mod, w_mkt = 0.18, 0.99
        elif cnum == 4:
            w_mod, w_mkt = 0.24, 0.95
        else:
            w_mod, w_mkt = 0.15, 1.00

        blend_v10 = [w_mod * math.log(max(1e-6, p_mod_v10[i])) + w_mkt * math.log(max(1e-6, p_mkt_pow[i])) for i in range(len(runners))]
        p_pre_cal = softmax_with_cap(blend_v10, temp=1.0, cap=0.45)

        # Heavy-favourite 34%-42% false-banker damping when pure model < 22%
        damped = []
        for i, p_val in enumerate(p_pre_cal):
            if 0.34 <= p_val <= 0.425 and p_mod_v10[i] < 0.22:
                p_val = 0.82 * p_val + 0.18 * p_mod_v10[i]
            damped.append(p_val)
        tot_d = sum(damped) or 1.0
        p_final_v10 = [x / tot_d for x in damped]
        # Re-enforce 45% cap
        p_final_v10 = softmax_with_cap([math.log(max(1e-7, x)) for x in p_final_v10], temp=1.0, cap=0.45)
    else:
        p_mkt_pow = [1.0 / len(runners)] * len(runners)
        p_final_v9 = softmax_with_cap([math.log(max(1e-7, x)) for x in p_mod_v9], temp=1.0, cap=0.45)
        p_final_v10 = softmax_with_cap([math.log(max(1e-7, x)) for x in p_mod_v10], temp=1.0, cap=0.45)

    # Layer 4: Discounted Harville (gamma2=0.93, gamma3=0.87) Place, QIN, QPL probabilities
    p_place_vec, qin_prob_map, qpl_prob_map = discounted_harville(p_final_v10, gamma2=0.93, gamma3=0.87)

    # Layer 5: Intraday Drift & Whale Place Smash Detection
    has_whale_in_race = False
    for i, ru in enumerate(runners):
        ru["p_base_pct"] = round(p_base_v10[i] * 100, 2)
        ru["p_model_pct"] = round(p_mod_v10[i] * 100, 2)
        ru["p_mkt_pct"] = round(p_mkt_pow[i] * 100, 2) if all_have_odds else None
        ru["p_v9_pct"] = round(p_final_v9[i] * 100, 2)
        ru["p_v10_pct"] = round(p_final_v10[i] * 100, 2)
        ru["p_place_pct"] = round(p_place_vec[i] * 100, 2)
        ru["fair_win_odds"] = round(1.0 / max(1e-4, p_final_v10[i]), 2)
        ru["fair_place_odds"] = round(1.0 / max(1e-4, p_place_vec[i]), 2)

        ev_w = (ru["win_odds"] * p_final_v10[i] - 1.0) * 100 if ru["win_odds"] else None
        ev_p = (ru["place_odds"] * p_place_vec[i] - 1.0) * 100 if (ru["place_odds"] and ru["place_odds"] > 1.0) else None
        ru["ev_win_pct"] = round(ev_w, 1) if ev_w is not None else None
        ru["ev_place_pct"] = round(ev_p, 1) if ev_p is not None else None

        # Compare against stored baseline snapshot if available
        win_drift_pct = 0.0
        pla_change_pct = 0.0
        if baseline_snap and ru["no"] in baseline_snap:
            b_w = baseline_snap[ru["no"]].get("win_odds")
            b_p = baseline_snap[ru["no"]].get("place_odds")
            if b_w and ru["win_odds"] and b_w > 1.0:
                win_drift_pct = (ru["win_odds"] / b_w - 1.0) * 100.0
            if b_p and ru["place_odds"] and b_p > 1.0:
                pla_change_pct = (ru["place_odds"] / b_p - 1.0) * 100.0

        ru["win_drift_pct"] = round(win_drift_pct, 1)
        ru["pla_change_pct"] = round(pla_change_pct, 1)
        ru["is_drifter"] = win_drift_pct > 15.0

        # Whale Place Smash: strictly genuine INTRADAY place plunge >=25% with lagging win (per Backtest Section 6.2)
        intraday_whale = (pla_change_pct <= -25.0 and win_drift_pct > -12.0)
        hkjc_box_whale = (ru["pla_drop_pct"] >= 25.0 and (ru["pla_drop_pct"] - ru["win_drop_pct"]) >= 12.0)
        ru["is_whale_place"] = bool(intraday_whale or hkjc_box_whale)
        if ru["is_whale_place"]:
            has_whale_in_race = True

    # Reverse Place Overlay tag (EV_P >= +20% and non-drifter, especially potent when a whale distorts the pool)
    for ru in runners:
        ru["is_reverse_place_overlay"] = bool(
            ru["ev_place_pct"] is not None
            and ru["ev_place_pct"] >= 20.0
            and not ru["is_drifter"]
            and ru["p_v10_pct"] >= 7.5
        )

    # Full pairwise QIN & QPL EV lookup + top contenders pair table
    idx_by_no = {ru["no"]: i for i, ru in enumerate(runners)}
    ranked_v10 = sorted(runners, key=lambda r: r["p_v10_pct"], reverse=True)
    ranked_v9 = sorted(runners, key=lambda r: r["p_v9_pct"], reverse=True)

    all_pair_lookup: Dict[str, Dict[str, Any]] = {}
    for a_i in range(len(ranked_v10)):
        for b_i in range(a_i + 1, len(ranked_v10)):
            no_a, no_b = ranked_v10[a_i]["no"], ranked_v10[b_i]["no"]
            ia, ib = idx_by_no[no_a], idx_by_no[no_b]
            k_idx = (ia, ib) if ia < ib else (ib, ia)
            key_str = f"{min(no_a, no_b)}-{max(no_a, no_b)}"
            pq = qin_prob_map.get(k_idx, 0.0)
            pqp = qpl_prob_map.get(k_idx, 0.0)
            mkt_q = race["qin_odds"].get(key_str)
            mkt_qp = race["qpl_odds"].get(key_str)
            ev_q = round((mkt_q * pq - 1.0) * 100, 1) if mkt_q else None
            ev_qp = round((mkt_qp * pqp - 1.0) * 100, 1) if mkt_qp else None
            all_pair_lookup[key_str] = {
                "pair": key_str,
                "horses": [f"{no_a} {runners[ia]['name']}", f"{no_b} {runners[ib]['name']}"],
                "p_qin_pct": round(pq * 100, 2),
                "fair_qin": round(1.0 / max(1e-4, pq), 1),
                "mkt_qin": mkt_q,
                "ev_qin_pct": ev_q,
                "p_qpl_pct": round(pqp * 100, 2),
                "fair_qpl": round(1.0 / max(1e-4, pqp), 1),
                "mkt_qpl": mkt_qp,
                "ev_qpl_pct": ev_qp,
            }

    top_nos = [r["no"] for r in ranked_v10[:6]]
    pair_analytics = []
    for a_i in range(len(top_nos)):
        for b_i in range(a_i + 1, len(top_nos)):
            key_str = f"{min(top_nos[a_i], top_nos[b_i])}-{max(top_nos[a_i], top_nos[b_i])}"
            if key_str in all_pair_lookup:
                pair_analytics.append(all_pair_lookup[key_str])

    def classify_shape(sorted_r: List[Dict[str, Any]], key: str) -> Tuple[str, float, float]:
        p1 = sorted_r[0][key]
        p2 = sorted_r[1][key] if len(sorted_r) > 1 else 0.0
        p3 = sorted_r[2][key] if len(sorted_r) > 2 else 0.0
        gap = round(p1 - p2, 2)
        top3 = round(p1 + p2 + p3, 2)
        if gap < 3.0 or (gap < 4.0 and top3 < 38.0):
            return "flat", gap, top3
        if gap >= 8.0:
            return "clear", gap, top3
        return "moderate", gap, top3

    shape_v10, gap_v10, top3_v10 = classify_shape(ranked_v10, "p_v10_pct")
    shape_v9, gap_v9, top3_v9 = classify_shape(ranked_v9, "p_v9_pct")

    # Compute GWM v10 Edge Score for Smart Race Selection
    base_edge = (40.0 + min(20.0, gap_v10)) if shape_v10 == "clear" else (
        (25.0 + min(15.0, gap_v10)) if shape_v10 == "moderate" else 10.0
    )
    edge_notes = []
    if cnum == 5:
        base_edge -= 35.0
        edge_notes.append("五班高雜訊(-35)")
    elif cnum <= 2 and shape_v10 == "clear":
        base_edge += 12.0
        edge_notes.append("二班高勝率大熱(+12)")
    elif cnum == 4:
        if "starts:1-5" in ranked_v10[0]["v10_features"]:
            base_edge += 8.0
            edge_notes.append("四班質新馬首選(+8)")

    if venue == "ST" and surf == "AWT" and dist <= 1300 and ranked_v10[0]["draw"] <= 4:
        base_edge += 14.0
        edge_notes.append("沙田泥1200黃金1-4檔(+14)")
    elif ranked_v10[0].get("draw_tag", "").startswith("🔥"):
        base_edge += 6.0
        edge_notes.append("首選黃金檔位(+6)")

    if ranked_v10[0]["is_drifter"]:
        base_edge -= 30.0
        edge_notes.append("🚨首選回飛>+15%(-30)")

    # v10.1 Two-Season Validated Guard: penalize public false-favourites lacking pure-model fundamental backing
    is_false_fav_risk = False
    if len(ranked_v10) >= 4:
        avg_p = 100.0 / len(ranked_v10)
        r1_f, r2_f = ranked_v10[0], ranked_v10[1]
        is_false_fav_risk = bool(
            r1_f["p_model_pct"] < avg_p * 1.15
            and ("form_cold3" in r1_f["v10_features"] or r2_f["p_model_pct"] < avg_p * 1.10)
        )
        if apply_false_fav_guard and is_false_fav_risk:
            base_edge -= 18.0
            edge_notes.append("假大熱基本面弱(-18)")
    race["is_false_fav_risk"] = is_false_fav_risk

    top12_key = f"{min(ranked_v10[0]['no'], ranked_v10[1]['no'])}-{max(ranked_v10[0]['no'], ranked_v10[1]['no'])}"
    top12_pair = all_pair_lookup.get(top12_key)
    if top12_pair and top12_pair["ev_qin_pct"] is not None:
        if top12_pair["ev_qin_pct"] >= 15.0:
            base_edge += 8.0
            edge_notes.append(f"連贏正溢價+{top12_pair['ev_qin_pct']}%(+8)")
        elif top12_pair["ev_qin_pct"] <= -30.0:
            base_edge -= 10.0
            edge_notes.append(f"主連贏過熱{top12_pair['ev_qin_pct']}%(-10)")

    race["ranked_v10"] = ranked_v10
    race["ranked_v9"] = ranked_v9
    race["pair_analytics"] = pair_analytics
    race["all_pair_lookup"] = all_pair_lookup
    race["has_whale_place"] = has_whale_in_race
    race["v10_metrics"] = {
        "shape": shape_v10,
        "gap12_pp": gap_v10,
        "top3_pct": top3_v10,
        "edge_score": round(base_edge, 2),
        "edge_notes": edge_notes,
    }
    race["v9_metrics"] = {
        "shape": shape_v9,
        "gap12_pp": gap_v9,
        "top3_pct": top3_v9,
    }


# ==================== LAYER 6–8: LOW-DRAG Q+QP ALLOCATOR & COUNTER RULES ====================

def is_real_short_place(p_odds: Optional[float], w_odds: Optional[float]) -> bool:
    """True if Place < 1.35 and NOT a 1.0 placeholder anomaly."""
    if p_odds is None:
        return False
    if abs(p_odds - 1.0) < 1e-6 and (w_odds is None or w_odds >= 2.2):
        return False  # 1.0 placeholder flag — do not auto-cancel per Rule 8.2
    return p_odds < 1.35


def has_place_value(cand: Dict[str, Any], min_odds: float = 1.45, strict_ev: bool = True) -> bool:
    """
    v10.1 Single-Place Breakage Gate: HKJC rounds Place dividends down to $0.50 per $10 (2-4% breakage drag).
    Only bet single Place when Place >= min_odds, non-drifter, and EV_P >= +2.0% (or reverse overlay).
    """
    p_odds = cand.get("place_odds")
    if p_odds is None or p_odds < min_odds or cand.get("is_drifter"):
        return False
    if is_real_short_place(p_odds, cand.get("win_odds")):
        return False
    if not strict_ev:
        return True
    ev_p = cand.get("ev_place_pct")
    return bool(cand.get("is_reverse_place_overlay") or (ev_p is not None and ev_p >= 2.0))


def compute_race_merit_stake_v102(
    race: Dict[str, Any],
    c4_min_ev: float = 4.0,
    allow_c4_ev: bool = True,
) -> int:
    """
    v10.2 Dynamic Merit-Earned Race Budget (HK$0 to HK$150; daily cap <= HK$500, never force-padded):
      - Class 5 / flat / drifter / false-favourite weakness: $0 (100% skip)
      - Class 1–3 clear: Edge >= 56 -> $150; Edge >= 46 -> $120; Edge >= 36 -> $90
      - Class 1–3 moderate: Edge >= 34 or Whale Place -> $80
      - Class 4 clear: ONLY when Edge >= 48 and (max(EV_Q, EV_QP) >= c4_min_ev or Whale Place) -> $70
      - Class 4 moderate: $0 (two-season OOS ROI -31.6%)
    """
    rk = race.get("ranked_v10") or []
    if len(rk) < 2 or race["class_num"] == 5 or rk[0]["is_drifter"] or race.get("is_false_fav_risk"):
        return 0
    vm = race["v10_metrics"]
    sh, edge, cn = vm["shape"], vm["edge_score"], race["class_num"]
    if sh == "flat":
        return 0
    if cn <= 3:
        if sh == "clear":
            return 150 if edge >= 56.0 else (120 if edge >= 46.0 else (90 if edge >= 36.0 else 0))
        return 80 if (edge >= 34.0 or race.get("has_whale_place")) else 0
    if sh == "clear" and edge >= 48.0:
        if race.get("has_whale_place"):
            return 70
        if allow_c4_ev:
            k12 = f"{min(rk[0]['no'], rk[1]['no'])}-{max(rk[0]['no'], rk[1]['no'])}"
            p12 = (race.get("all_pair_lookup") or {}).get(k12, {})
            best_ev = max(
                p12.get("ev_qin_pct") if p12.get("ev_qin_pct") is not None else -99.0,
                p12.get("ev_qpl_pct") if p12.get("ev_qpl_pct") is not None else -99.0,
            )
            if best_ev >= c4_min_ev:
                return 70
    return 0


def build_meeting_stakes_v10(
    meeting: Dict[str, Any],
    mode: str = "final",
    remaining_only: bool = False,
    jackpot_only_exotic25: bool = True,
    strict_place_ev: bool = True,
    false_fav_guard: bool = True,
    qin_tilt_55: bool = False,
    min_edge_floor: float = 0.0,
    persist_lock: bool = True,
    dynamic_cap: bool = True,
    c4_min_ev: float = 4.0,
    allow_c4_ev: bool = True,
) -> Dict[str, Any]:
    """
    Selects up to 4 merit-qualified races with a daily ceiling of HK$500 (v10.2 dynamic_cap=True:
    can spend < $500 or $0 when fewer races offer real edge; dynamic_cap=False emulates fixed-$500 v10.1/v10.0),
    preserving pre-race locked tickets for already-started races when remaining_only=True.
    """
    total_budget = 100 if mode == "preview" else 500
    races = meeting["races"]
    now_min = now_hkt().hour * 60 + now_hkt().minute
    is_today = (meeting["racedate"] == now_hkt().strftime("%Y-%m-%d"))

    completed_races = []
    for r in races:
        pts = r["post_time"].split(":")
        r_min = int(pts[0]) * 60 + int(pts[1])
        is_past = bool(remaining_only and is_today and now_min > r_min + 2)
        r["is_completed"] = is_past
        if is_past:
            completed_races.append(r["race_no"])

    # Load and preserve pre-race locked tickets for already-completed races in remaining_only live mode
    lock_file = OUT_DIR / meeting["racedate"] / "locked_pre_race_stakes.json"
    locked_by_race: Dict[str, List[Dict[str, Any]]] = {}
    if remaining_only and mode == "final" and lock_file.exists():
        try:
            locked_by_race = json.loads(lock_file.read_text(encoding="utf-8")) or {}
        except Exception:
            locked_by_race = {}

    locked_tickets: List[Dict[str, Any]] = []
    locked_budget_used = 0
    locked_completed_rnos: List[int] = []
    if remaining_only and mode == "final":
        for rno_c in completed_races:
            lt = locked_by_race.get(str(rno_c)) or []
            if lt:
                locked_tickets.extend(lt)
                locked_budget_used += sum(int(t["stake"]) for t in lt)
                locked_completed_rnos.append(rno_c)

    rem_budget = max(0, total_budget - locked_budget_used) if (remaining_only and mode == "final") else total_budget
    max_slots = max(0, 4 - len(locked_completed_rnos)) if (remaining_only and mode == "final") else 4

    chosen: List[Dict[str, Any]] = []
    race_budgets: Dict[int, int] = {}

    if mode != "preview" and dynamic_cap:
        # v10.2 Dynamic Cap <= HK$500: each uncompleted race earns its own merit budget ($0 or $70..$150)
        merit_cands = []
        for r in races:
            if r.get("is_completed"):
                continue
            wb = compute_race_merit_stake_v102(r, c4_min_ev=c4_min_ev, allow_c4_ev=allow_c4_ev)
            if wb > 0:
                merit_cands.append((wb, r["v10_metrics"]["edge_score"], r))
        merit_cands.sort(key=lambda x: (x[0], x[1]), reverse=True)
        used_dyn = 0
        for want_b, _, r in merit_cands[:max_slots]:
            avail = rem_budget - used_dyn
            if avail < 40:
                break
            alloc = min(want_b, (avail // 10) * 10)
            if alloc >= 40:
                chosen.append(r)
                race_budgets[r["race_no"]] = alloc
                used_dyn += alloc
        if remaining_only and mode == "final":
            chosen_rnos = {r["race_no"] for r in chosen}
            for r in races:
                if not r.get("is_completed") and r["race_no"] not in chosen_rnos:
                    locked_by_race.pop(str(r["race_no"]), None)
    else:
        eligible = []
        for r in races:
            if r.get("is_completed"):
                continue
            if len(r.get("ranked_v10", [])) < 2:
                continue
            m = r["v10_metrics"]
            if mode == "final" and m["shape"] == "flat" and not remaining_only:
                continue
            eligible.append(r)

        non_c5 = [r for r in eligible if r["class_num"] != 5 and not r["ranked_v10"][0]["is_drifter"]]
        pool = non_c5 if len(non_c5) >= 2 else eligible
        pool_sorted = sorted(pool, key=lambda x: x["v10_metrics"]["edge_score"], reverse=True)
        chosen = pool_sorted[:max_slots] if (rem_budget > 0 and max_slots > 0) else []
        if min_edge_floor > 0 and len(chosen) >= 3:
            filtered = [r for r in chosen if r["v10_metrics"]["edge_score"] >= min_edge_floor]
            chosen = filtered if len(filtered) >= 2 else chosen[:2]

        if not chosen and races and rem_budget > 0 and max_slots > 0:
            avail = [r for r in races if not r.get("is_completed")] or races
            chosen = sorted(avail, key=lambda x: x["v10_metrics"]["edge_score"], reverse=True)[:min(max_slots, len(avail))]

        n_ch = len(chosen)
        if n_ch > 0 and rem_budget > 0:
            if mode != "preview" and rem_budget == 500 and n_ch == 4:
                for i, v in enumerate([150, 130, 120, 100]):
                    race_budgets[chosen[i]["race_no"]] = v
            elif mode != "preview" and rem_budget == 500 and n_ch == 3:
                for i, v in enumerate([180, 170, 150]):
                    race_budgets[chosen[i]["race_no"]] = v
            elif mode != "preview" and rem_budget == 500 and n_ch == 2:
                for i, v in enumerate([260, 240]):
                    race_budgets[chosen[i]["race_no"]] = v
            else:
                base_u = (rem_budget // 10) // n_ch
                rem_u = (rem_budget // 10) - base_u * n_ch
                for i, r in enumerate(chosen):
                    race_budgets[r["race_no"]] = (base_u + (1 if i < rem_u else 0)) * 10

    all_tickets: List[Dict[str, Any]] = list(locked_tickets)
    counter_logs: List[str] = []
    qpl_races_played: List[int] = [t["race_no"] for t in locked_tickets if t["bet_type"] == "位置Q"]
    tce_races_played: List[int] = [t["race_no"] for t in locked_tickets if t["bet_type"] == "三重彩"]
    qtt_ff_races_played: List[int] = [t["race_no"] for t in locked_tickets if t["bet_type"] in ("四重彩", "四連環")]

    for r in sorted(chosen, key=lambda x: x["race_no"]):
        rno = r["race_no"]
        bgt = race_budgets[rno]
        rk = r["ranked_v10"]
        r1, r2 = rk[0], rk[1]
        r3 = rk[2] if len(rk) > 2 else None
        r4 = rk[3] if len(rk) > 3 else None
        r5 = rk[4] if len(rk) > 4 else None
        cnum = r["class_num"]
        shape = r["v10_metrics"]["shape"]
        gap12 = r["v10_metrics"]["gap12_pp"]
        top4_sum = sum(x["p_v10_pct"] for x in rk[:4])

        pair_map = r.get("all_pair_lookup") or {x["pair"]: x for x in r["pair_analytics"]}
        pair12_key = f"{min(r1['no'], r2['no'])}-{max(r1['no'], r2['no'])}"
        q12_odds = r["qin_odds"].get(pair12_key)
        qp12_odds = r["qpl_odds"].get(pair12_key)
        p12_obj = pair_map.get(pair12_key, {})
        race_tickets: List[Dict[str, Any]] = []

        has_tce_jp = bool(r.get("has_tce_jackpot"))
        has_qtt_jp = bool(r.get("has_qtt_jackpot"))
        has_ff_jp = bool(r.get("has_ff_jackpot") or has_qtt_jp)

        # v10.1 Two-Season Validated Exotic Gate: 25%-takeout TCE/QTT/FF strictly unlocked ONLY when Jackpot seeds +EV
        if jackpot_only_exotic25:
            qualifies_qtt = bool(
                mode == "final" and has_qtt_jp and bgt >= 130 and len(rk) >= 5
                and shape == "clear" and r1["p_v10_pct"] >= 28.0 and top4_sum >= 62.0 and not r1["is_drifter"]
            )
            qualifies_tce = bool(
                mode == "final" and has_tce_jp and bgt >= 110 and len(rk) >= 4
                and shape == "clear" and r1["p_v10_pct"] >= 25.0 and top4_sum >= 58.0 and not r1["is_drifter"]
            )
            qualifies_ff = bool(
                mode == "final" and has_ff_jp and bgt >= 110 and len(rk) >= 4
                and not qualifies_qtt and shape == "clear" and top4_sum >= 60.0 and not r1["is_drifter"]
            )
        else:
            qualifies_qtt = bool(
                mode == "final" and bgt >= 130 and len(rk) >= 5
                and shape == "clear" and r1["p_v10_pct"] >= 33.0 and gap12 >= 15.0 and top4_sum >= 65.0
                and not r1["is_drifter"]
            )
            qualifies_tce = bool(
                mode == "final" and bgt >= 110 and len(rk) >= 4
                and shape == "clear" and r1["p_v10_pct"] >= 29.0 and gap12 >= 11.0 and top4_sum >= 61.0
                and not r1["is_drifter"]
            )
            qualifies_ff = bool(
                mode == "final" and bgt >= 110 and len(rk) >= 4
                and not qualifies_qtt and top4_sum >= 64.0 and shape == "clear" and not r1["is_drifter"]
            )

        exotic_reserve = 0
        exotic_tickets: List[Dict[str, Any]] = []
        if qualifies_qtt and r3 and r4 and r5:
            exotic_reserve = 60
            tce_races_played.append(rno)
            qtt_ff_races_played.append(rno)
            counter_logs.append(
                f"R{rno}: 多寶加持＋超強單膽 #{r1['no']} {r1['name']}（估勝 {r1['p_v10_pct']}% · 四強 {top4_sum:.1f}%）→ 解鎖三重彩($36)＋四重彩$1靈活玩($24)！"
            )
            exotic_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "三重彩",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}", f"{r3['no']} {r3['name']}", f"{r4['no']} {r4['name']}"],
                "combo": f"膽 {r1['no']} {r1['name']} 拖 {r2['no']},{r3['no']},{r4['no']}（6注×$6）",
                "stake": 36, "unit_stake": 6, "banker_no": r1["no"], "leg_nos": [r2["no"], r3["no"], r4["no"]],
                "mkt_odds": None, "fair_odds": None, "ev_pct": None,
                "reason": f"🔥 多寶強膽 ({r1['p_v10_pct']}%) 1膽拖3腳靈活玩",
            })
            exotic_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "四重彩",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}", f"{r3['no']} {r3['name']}", f"{r4['no']} {r4['name']}", f"{r5['no']} {r5['name']}"],
                "combo": f"膽 {r1['no']} {r1['name']} 拖 {r2['no']},{r3['no']},{r4['no']},{r5['no']}（24注×$1）",
                "stake": 24, "unit_stake": 1, "banker_no": r1["no"], "leg_nos": [r2["no"], r3["no"], r4["no"], r5["no"]],
                "mkt_odds": None, "fair_odds": None, "ev_pct": None,
                "reason": "🎰 多寶場啟用馬會 $1 四重彩刀仔鋸大樹",
            })
        elif qualifies_tce and r3 and r4:
            ff_add = 10 if qualifies_ff else 0
            exotic_reserve = 30 + ff_add
            tce_races_played.append(rno)
            exotic_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "三重彩",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}", f"{r3['no']} {r3['name']}", f"{r4['no']} {r4['name']}"],
                "combo": f"膽 {r1['no']} {r1['name']} 拖 {r2['no']},{r3['no']},{r4['no']}（6注×$5）",
                "stake": 30, "unit_stake": 5, "banker_no": r1["no"], "leg_nos": [r2["no"], r3["no"], r4["no"]],
                "mkt_odds": None, "fair_odds": None, "ev_pct": None,
                "reason": f"🔥 多寶強膽 ({r1['p_v10_pct']}%) 1膽拖3腳靈活玩",
            })
            if ff_add > 0:
                qtt_ff_races_played.append(rno)
                exotic_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "四連環",
                    "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}", f"{r3['no']} {r3['name']}", f"{r4['no']} {r4['name']}"],
                    "combo": f"{r1['no']},{r2['no']},{r3['no']},{r4['no']} 四匹複式單注",
                    "stake": 10, "unit_stake": 10, "box_nos": sorted([r1["no"], r2["no"], r3["no"], r4["no"]]),
                    "mkt_odds": None, "fair_odds": None, "ev_pct": None,
                    "reason": f"🎯 多寶四強佔 {top4_sum:.1f}% 勝率，$10 四連環",
                })
            counter_logs.append(
                f"R{rno}: 多寶強膽 #{r1['no']} {r1['name']}（{r1['p_v10_pct']}%）達標 → 加入三重彩 $30" + ("＋四連環 $10！" if ff_add else "！")
            )
        elif jackpot_only_exotic25 and qualifies_ff and r3 and r4:
            exotic_reserve = 10
            qtt_ff_races_played.append(rno)
            exotic_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "四連環",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}", f"{r3['no']} {r3['name']}", f"{r4['no']} {r4['name']}"],
                "combo": f"{r1['no']},{r2['no']},{r3['no']},{r4['no']} 四匹複式單注",
                "stake": 10, "unit_stake": 10, "box_nos": sorted([r1["no"], r2["no"], r3["no"], r4["no"]]),
                "mkt_odds": None, "fair_odds": None, "ev_pct": None,
                "reason": f"🎯 多寶四強佔 {top4_sum:.1f}% 勝率，$10 四連環",
            })

        core_bgt = bgt - exotic_reserve

        # Check if #1-#2 Q is severely overbet while another top-5 contender offers +EV Q with #1
        alt_val_leg = None
        alt_val_pair = None
        if (p12_obj.get("ev_qin_pct") or 0.0) <= -24.0:
            best_ev_q = -999.0
            for cand in rk[2:5]:
                if cand["is_drifter"] or cand["p_v10_pct"] < 8.0:
                    continue
                k_alt = f"{min(r1['no'], cand['no'])}-{max(r1['no'], cand['no'])}"
                po_alt = pair_map.get(k_alt)
                if po_alt and po_alt.get("ev_qin_pct") is not None and po_alt["ev_qin_pct"] >= 5.0 and po_alt["ev_qin_pct"] > best_ev_q:
                    best_ev_q = po_alt["ev_qin_pct"]
                    alt_val_leg = cand
                    alt_val_pair = po_alt

        if abs((r1["place_odds"] or 0) - 1.0) < 1e-6:
            counter_logs.append(f"R{rno}: #{r1['no']} {r1['name']} 位置報 1.0（FLAG 異常／佔位值，按規則唔誤當短賠取消）")

        # Preview compact allocation ($20-$30 per race)
        if core_bgt <= 30:
            q_s = 10 if core_bgt >= 20 else 0
            qp_s = core_bgt - q_s
            if q_s > 0:
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                    "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": q_s,
                    "mkt_odds": q12_odds, "fair_odds": p12_obj.get("fair_qin"), "ev_pct": p12_obj.get("ev_qin_pct"),
                    "reason": "早盤預覽連贏主軸",
                })
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": qp_s,
                "mkt_odds": qp12_odds, "fair_odds": p12_obj.get("fair_qpl"), "ev_pct": p12_obj.get("ev_qpl_pct"),
                "reason": "早盤預覽位置Q保險",
            })
            qpl_races_played.append(rno)
            all_tickets.extend(race_tickets)
            continue

        # FINAL (<= $500 dynamic cap -> $70..$150 core_bgt per race) Gerri Win Money v10.2 Matrix
        whale_runners = [x for x in rk[:4] if x["is_whale_place"] and not x["is_drifter"]]
        p1_short = is_real_short_place(r1["place_odds"], r1["win_odds"])
        qpl_races_played.append(rno)

        if whale_runners:
            wh = whale_runners[0]
            partner = r1 if wh["no"] != r1["no"] else r2
            alt_partner = next((x for x in rk if x["no"] not in (wh["no"], partner["no"]) and not x["is_drifter"]), r3)
            k_wp = f"{min(wh['no'], partner['no'])}-{max(wh['no'], partner['no'])}"
            p_wp_obj = pair_map.get(k_wp, {})
            counter_logs.append(
                f"R{rno}: 偵測到大戶壓位置 #{wh['no']} {wh['name']}（獨 {wh['win_odds']}/位 {wh['place_odds']}）→ 禁買其獨贏及低水P，改鎖定做位置Q膽！"
            )
            qp1_stk = max(20, (round(core_bgt * 0.42 / 10)) * 10)
            qp2_stk = 20 if (alt_partner and core_bgt >= 100) else (10 if (alt_partner and core_bgt >= 60) else 0)
            q_stk = 20 if core_bgt >= 90 else 10
            rem = core_bgt - qp1_stk - qp2_stk - q_stk
            if rem < 0:
                qp1_stk = max(10, qp1_stk + rem)
                rem = 0
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                "horses": [f"{wh['no']} {wh['name']}", f"{partner['no']} {partner['name']}"],
                "combo": f"{wh['no']} {wh['name']}＋{partner['no']} {partner['name']}", "stake": qp1_stk,
                "mkt_odds": r["qpl_odds"].get(k_wp), "fair_odds": p_wp_obj.get("fair_qpl"), "ev_pct": p_wp_obj.get("ev_qpl_pct"),
                "reason": f"🐋 大戶位置膽 #{wh['no']} (歷史入圍40.7%) 配首選",
            })
            if alt_partner and qp2_stk > 0:
                k_wa = f"{min(wh['no'], alt_partner['no'])}-{max(wh['no'], alt_partner['no'])}"
                p_wa_obj = pair_map.get(k_wa, {})
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                    "horses": [f"{wh['no']} {wh['name']}", f"{alt_partner['no']} {alt_partner['name']}"],
                    "combo": f"{wh['no']} {wh['name']}＋{alt_partner['no']} {alt_partner['name']}", "stake": qp2_stk,
                    "mkt_odds": r["qpl_odds"].get(k_wa), "fair_odds": p_wa_obj.get("fair_qpl"), "ev_pct": p_wa_obj.get("ev_qpl_pct"),
                    "reason": "🐋 大戶位置膽拖第三強防冷",
                })
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                "horses": [f"{partner['no']} {partner['name']}", f"{wh['no']} {wh['name']}"],
                "combo": f"{partner['no']} {partner['name']}＋{wh['no']} {wh['name']}", "stake": q_stk,
                "mkt_odds": r["qin_odds"].get(k_wp), "fair_odds": p_wp_obj.get("fair_qin"), "ev_pct": p_wp_obj.get("ev_qin_pct"),
                "reason": "低磨損連贏進攻",
            })
            if rem >= 10:
                rev_cand = next((x for x in rk[:4] if x["is_reverse_place_overlay"]), None)
                p_pick = rev_cand if rev_cand else (partner if has_place_value(partner, 1.45, strict_place_ev) else None)
                if p_pick:
                    p_unit = min(30, rem)
                    race_tickets.append({
                        "race_no": rno, "post_time": r["post_time"], "bet_type": "位置",
                        "horses": [f"{p_pick['no']} {p_pick['name']}"],
                        "combo": f"{p_pick['no']} {p_pick['name']}", "stake": p_unit,
                        "mkt_odds": p_pick["place_odds"], "fair_odds": p_pick["fair_place_odds"], "ev_pct": p_pick["ev_place_pct"],
                        "reason": "💎 反向位置溢價" if rev_cand else "正溢價穩健位置",
                    })
                    if rem - p_unit > 0:
                        race_tickets[0]["stake"] += (rem - p_unit)
                else:
                    race_tickets[0]["stake"] += rem
            race_tickets.extend(exotic_tickets)
            if remaining_only and mode == "final" and not r.get("is_completed"):
                locked_by_race[str(rno)] = race_tickets
            all_tickets.extend(race_tickets)
            continue

        if p1_short:
            counter_logs.append(
                f"R{rno}: 主推 #{r1['no']} {r1['name']} 位置 {r1['place_odds']} < 1.35（真實低水）→ 取消主推位置，拆入低磨損連贏 Q + 位置 Q！"
            )
            p2_ok = has_place_value(r2, 1.75, strict_place_ev)
            p2_stk = 20 if (p2_ok and core_bgt >= 90) else (10 if (p2_ok and core_bgt >= 50) else 0)
            rem = core_bgt - p2_stk
            q_stk = (round(rem * 0.55 / 10) * 10) if qin_tilt_55 else ((rem // 20) * 10)
            qp_stk = rem - q_stk
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": q_stk,
                "mkt_odds": q12_odds, "fair_odds": p12_obj.get("fair_qin"), "ev_pct": p12_obj.get("ev_qin_pct"),
                "reason": f"clear 主推低水轉連贏核心 ({r1['p_v10_pct']}%+{r2['p_v10_pct']}%)",
            })
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": qp_stk,
                "mkt_odds": qp12_odds, "fair_odds": p12_obj.get("fair_qpl"), "ev_pct": p12_obj.get("ev_qpl_pct"),
                "reason": "位置Q雙重三甲保險（防一冠一季全失）",
            })
            if p2_stk > 0:
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "位置",
                    "horses": [f"{r2['no']} {r2['name']}"],
                    "combo": f"{r2['no']} {r2['name']}", "stake": p2_stk,
                    "mkt_odds": r2["place_odds"], "fair_odds": r2["fair_place_odds"], "ev_pct": r2["ev_place_pct"],
                    "reason": "Soft-cover 次選正溢價位置",
                })
            race_tickets.extend(exotic_tickets)
            if remaining_only and mode == "final" and not r.get("is_completed"):
                locked_by_race[str(rno)] = race_tickets
            all_tickets.extend(race_tickets)
            continue

        avg_p = 100.0 / len(rk)
        weak_fav = bool(false_fav_guard and r1["p_model_pct"] < avg_p * 1.15 and "form_cold3" in r1["v10_features"])

        allow_win = (
            shape == "clear"
            and not weak_fav
            and (r1["win_odds"] is None or r1["win_odds"] >= 2.1)
            and not r1["is_drifter"]
            and (
                cnum <= 2
                or (r1["ev_win_pct"] is not None and r1["ev_win_pct"] >= 3.0)
                or (meeting["venue"] == "ST" and r["surface"] == "AWT" and r["distance"] <= 1300 and r1["draw"] <= 4)
            )
        )
        if shape == "clear" and cnum == 3 and not (r1["ev_win_pct"] is not None and r1["ev_win_pct"] >= 8.0):
            allow_win = False
            counter_logs.append(f"R{rno}: 三班賽禁買無強溢價大熱獨贏（歷史三班大熱 W ROI -28.4%），資金轉配 Q + QP！")

        if shape == "clear" and allow_win:
            w_stk = 20 if core_bgt >= 80 else 10
            best_p = r2 if ((r2["ev_place_pct"] or -99) > (r1["ev_place_pct"] or -99) + 6 and (r2["place_odds"] or 0) >= 1.6) else r1
            p_stk = (20 if core_bgt >= 100 else 10) if (core_bgt >= 60 and has_place_value(best_p, 1.45 if strict_place_ev else 1.35, strict_place_ev)) else 0
            rem_q_qp = core_bgt - w_stk - p_stk
            qp_stk = max(10, (rem_q_qp // 30) * 10 if rem_q_qp >= 30 else 10)
            q_stk = max(10, rem_q_qp - qp_stk)
            if w_stk + p_stk + qp_stk + q_stk > core_bgt:
                qp_stk = max(10, core_bgt - w_stk - p_stk - q_stk)
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "獨贏",
                "horses": [f"{r1['no']} {r1['name']}"], "combo": f"{r1['no']} {r1['name']}", "stake": w_stk,
                "mkt_odds": r1["win_odds"], "fair_odds": r1["fair_win_odds"], "ev_pct": r1["ev_win_pct"],
                "reason": f"強結構/正溢價首選 ({r1['p_v10_pct']}%)",
            })
            if alt_val_leg and alt_val_pair and q_stk >= 20:
                val_q = max(10, (q_stk // 20) * 10)
                main_q = q_stk - val_q
                counter_logs.append(
                    f"R{rno}: 主連贏 {pair12_key} 過熱（EV {p12_obj.get('ev_qin_pct')}%），連贏拆注配正溢價冷腳 #{alt_val_leg['no']} {alt_val_leg['name']}（EV +{alt_val_pair['ev_qin_pct']}%）！"
                )
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                    "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": main_q,
                    "mkt_odds": q12_odds, "fair_odds": p12_obj.get("fair_qin"), "ev_pct": p12_obj.get("ev_qin_pct"),
                    "reason": "低磨損雙強核心連贏",
                })
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                    "horses": [f"{r1['no']} {r1['name']}", f"{alt_val_leg['no']} {alt_val_leg['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{alt_val_leg['no']} {alt_val_leg['name']}", "stake": val_q,
                    "mkt_odds": alt_val_pair["mkt_qin"], "fair_odds": alt_val_pair["fair_qin"], "ev_pct": alt_val_pair["ev_qin_pct"],
                    "reason": f"💎 跨池正溢價連贏冷腳 (+{alt_val_pair['ev_qin_pct']}%)",
                })
            else:
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                    "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": q_stk,
                    "mkt_odds": q12_odds, "fair_odds": p12_obj.get("fair_qin"), "ev_pct": p12_obj.get("ev_qin_pct"),
                    "reason": "低磨損連贏主軸 (-4.3% 池磨損)",
                })
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": qp_stk,
                "mkt_odds": qp12_odds, "fair_odds": p12_obj.get("fair_qpl"), "ev_pct": p12_obj.get("ev_qpl_pct"),
                "reason": "位置Q三甲保護墊",
            })
            if p_stk > 0:
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "位置",
                    "horses": [f"{best_p['no']} {best_p['name']}"], "combo": f"{best_p['no']} {best_p['name']}", "stake": p_stk,
                    "mkt_odds": best_p["place_odds"], "fair_odds": best_p["fair_place_odds"], "ev_pct": best_p["ev_place_pct"],
                    "reason": "正溢價單位置 (EV>=+2%)",
                })
        elif shape == "clear":
            p_cand = r2 if ((r2["ev_place_pct"] or -99) > (r1["ev_place_pct"] or -99) and (r2["place_odds"] or 0) >= 1.55) else r1
            p_stk = (20 if core_bgt >= 100 else 10) if (core_bgt >= 60 and has_place_value(p_cand, 1.45 if strict_place_ev else 1.40, strict_place_ev)) else 0
            rem = core_bgt - p_stk
            q_stk = (round(rem * 0.55 / 10) * 10) if qin_tilt_55 else ((rem // 20) * 10)
            qp_stk = rem - q_stk
            if alt_val_leg and alt_val_pair and q_stk >= 20:
                val_q = max(10, (q_stk // 20) * 10)
                main_q = q_stk - val_q
                counter_logs.append(
                    f"R{rno}: 主連贏 {pair12_key} 過熱（EV {p12_obj.get('ev_qin_pct')}%），連贏拆注配正溢價冷腳 #{alt_val_leg['no']} {alt_val_leg['name']}（EV +{alt_val_pair['ev_qin_pct']}%）！"
                )
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                    "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": main_q,
                    "mkt_odds": q12_odds, "fair_odds": p12_obj.get("fair_qin"), "ev_pct": p12_obj.get("ev_qin_pct"),
                    "reason": f"clear 雙強核心連贏 (gap {gap12}pp)",
                })
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                    "horses": [f"{r1['no']} {r1['name']}", f"{alt_val_leg['no']} {alt_val_leg['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{alt_val_leg['no']} {alt_val_leg['name']}", "stake": val_q,
                    "mkt_odds": alt_val_pair["mkt_qin"], "fair_odds": alt_val_pair["fair_qin"], "ev_pct": alt_val_pair["ev_qin_pct"],
                    "reason": f"💎 跨池正溢價連贏冷腳 (+{alt_val_pair['ev_qin_pct']}%)",
                })
            else:
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                    "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": q_stk,
                    "mkt_odds": q12_odds, "fair_odds": p12_obj.get("fair_qin"), "ev_pct": p12_obj.get("ev_qin_pct"),
                    "reason": f"clear 低磨損連贏主軸 (gap {gap12}pp)",
                })
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": qp_stk,
                "mkt_odds": qp12_odds, "fair_odds": p12_obj.get("fair_qpl"), "ev_pct": p12_obj.get("ev_qpl_pct"),
                "reason": "clear 位置Q高命中鎖利",
            })
            if p_stk > 0:
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "位置",
                    "horses": [f"{p_cand['no']} {p_cand['name']}"], "combo": f"{p_cand['no']} {p_cand['name']}", "stake": p_stk,
                    "mkt_odds": p_cand["place_odds"], "fair_odds": p_cand["fair_place_odds"], "ev_pct": p_cand["ev_place_pct"],
                    "reason": "正溢價單位置 (EV>=+2%)",
                })
        else:
            qp12_stk = max(20, (round(core_bgt * 0.4 / 10)) * 10)
            q12_stk = max(10, (round(core_bgt * 0.25 / 10)) * 10)
            qp13_stk = 20 if (r3 and not r3["is_drifter"] and core_bgt >= 100) else (10 if (r3 and not r3["is_drifter"] and core_bgt >= 60) else 0)
            rem = core_bgt - qp12_stk - q12_stk - qp13_stk
            if rem < 0:
                qp12_stk = max(10, qp12_stk + rem)
                rem = 0
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": qp12_stk,
                "mkt_odds": qp12_odds, "fair_odds": p12_obj.get("fair_qpl"), "ev_pct": p12_obj.get("ev_qpl_pct"),
                "reason": "moderate 雙強位置Q核心",
            })
            race_tickets.append({
                "race_no": rno, "post_time": r["post_time"], "bet_type": "連贏",
                "horses": [f"{r1['no']} {r1['name']}", f"{r2['no']} {r2['name']}"],
                "combo": f"{r1['no']} {r1['name']}＋{r2['no']} {r2['name']}", "stake": q12_stk,
                "mkt_odds": q12_odds, "fair_odds": p12_obj.get("fair_qin"), "ev_pct": p12_obj.get("ev_qin_pct"),
                "reason": "moderate 連贏增值",
            })
            if r3 and qp13_stk > 0:
                k13 = f"{min(r1['no'], r3['no'])}-{max(r1['no'], r3['no'])}"
                p13_obj = pair_map.get(k13, {})
                race_tickets.append({
                    "race_no": rno, "post_time": r["post_time"], "bet_type": "位置Q",
                    "horses": [f"{r1['no']} {r1['name']}", f"{r3['no']} {r3['name']}"],
                    "combo": f"{r1['no']} {r1['name']}＋{r3['no']} {r3['name']}", "stake": qp13_stk,
                    "mkt_odds": r["qpl_odds"].get(k13), "fair_odds": p13_obj.get("fair_qpl"), "ev_pct": p13_obj.get("ev_qpl_pct"),
                    "reason": "主推拖第三強防冷腳",
                })
            if rem >= 10:
                p_pick = r1 if not is_real_short_place(r1["place_odds"], r1["win_odds"]) else r2
                if has_place_value(p_pick, 1.45 if strict_place_ev else 1.35, strict_place_ev):
                    p_unit = min(20, rem)
                    race_tickets.append({
                        "race_no": rno, "post_time": r["post_time"], "bet_type": "位置",
                        "horses": [f"{p_pick['no']} {p_pick['name']}"], "combo": f"{p_pick['no']} {p_pick['name']}", "stake": p_unit,
                        "mkt_odds": p_pick["place_odds"], "fair_odds": p_pick["fair_place_odds"], "ev_pct": p_pick["ev_place_pct"],
                        "reason": "正溢價單位置護航",
                    })
                    if rem - p_unit > 0:
                        race_tickets[0]["stake"] += (rem - p_unit)
                else:
                    race_tickets[0]["stake"] += rem
        race_tickets.extend(exotic_tickets)
        if remaining_only and mode == "final" and not r.get("is_completed"):
            locked_by_race[str(rno)] = race_tickets
        all_tickets.extend(race_tickets)

    if persist_lock and mode == "final" and (all_tickets or dynamic_cap):
        try:
            lock_file.parent.mkdir(parents=True, exist_ok=True)
            if not remaining_only:
                by_r_init: Dict[str, List[Dict[str, Any]]] = {}
                for tk in all_tickets:
                    by_r_init.setdefault(str(tk["race_no"]), []).append(tk)
                lock_file.write_text(json.dumps(by_r_init, ensure_ascii=False, indent=2), encoding="utf-8")
            else:
                lock_file.write_text(json.dumps(locked_by_race, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass

    qpl_total = sum(t["stake"] for t in all_tickets if t["bet_type"] == "位置Q")
    tce_total = sum(t["stake"] for t in all_tickets if t["bet_type"] == "三重彩")
    qtt_ff_total = sum(t["stake"] for t in all_tickets if t["bet_type"] in ("四重彩", "四連環"))

    exotic_strategy = {
        "qpl": {
            "play_today": qpl_total > 0,
            "races": sorted(set(qpl_races_played)),
            "total_stake": qpl_total,
            "verdict": "✅ 今日主力出擊 位置Q" if qpl_total > 0 else "⛔ 今日暫不買 位置Q",
            "summary": (
                f"鎖定 {'/'.join('R'+str(x) for x in sorted(set(qpl_races_played)))}（共 HK${qpl_total}）— 低磨損三甲回血核心底盤"
                if qpl_total > 0 else "今期缺乏達標三甲集中場次（留起彈藥免戰）"
            ),
        },
        "tce": {
            "play_today": tce_total > 0,
            "races": sorted(set(tce_races_played)),
            "total_stake": tce_total,
            "verdict": "✅ 多寶場出擊 三重彩" if tce_total > 0 else "⛔ 無多寶跳過 三重彩（免 25% 抽水）",
            "summary": (
                f"多寶強膽 {'/'.join('R'+str(x) for x in sorted(set(tce_races_played)))}（共 HK${tce_total}，1膽拖3腳靈活玩）"
                if tce_total > 0 else "雙季回測鐵律：無三重彩多寶時保留 100% 彈藥於連贏／位置Q"
            ),
        },
        "qtt_ff": {
            "play_today": qtt_ff_total > 0,
            "races": sorted(set(qtt_ff_races_played)),
            "total_stake": qtt_ff_total,
            "verdict": "✅ 多寶場出擊 四重彩／四連環" if qtt_ff_total > 0 else "⛔ 無多寶跳過 四重彩（免 25% 抽水）",
            "summary": (
                f"多寶精選 {'/'.join('R'+str(x) for x in sorted(set(qtt_ff_races_played)))}（共 HK${qtt_ff_total}，$1 四重彩靈活玩／$10 四連環）"
                if qtt_ff_total > 0 else "雙季回測鐵律：無四重彩／四連環多寶時嚴禁落注（避開 25% 高抽水陷阱）"
            ),
        },
    }

    v9_cand = [
        r for r in races
        if len(r.get("ranked_v9", [])) >= 2
        and r["v9_metrics"]["shape"] in ("clear", "moderate")
        and not is_real_short_place(r["ranked_v9"][0]["place_odds"], r["ranked_v9"][0]["win_odds"])
    ]
    v9_sorted = sorted(
        v9_cand,
        key=lambda x: (1 if x["v9_metrics"]["shape"] == "clear" else 0, x["v9_metrics"]["gap12_pp"]),
        reverse=True,
    )[:4]

    full_budgets: Dict[str, int] = {}
    for tk in all_tickets:
        rk_s = str(tk["race_no"])
        full_budgets[rk_s] = full_budgets.get(rk_s, 0) + int(tk["stake"])
    all_stake_races = sorted(int(k) for k in full_budgets.keys())
    stakes_sum = sum(t["stake"] for t in all_tickets)

    if mode != "preview" and dynamic_cap:
        if stakes_sum == 0:
            counter_logs.insert(0, "🛡️ 彈性預算上限閘 (≤$500)：今期無任何場次達到高班穩健或四班正 EV 門檻，全期 HK$0 免戰留彈藥！")
        elif stakes_sum < total_budget:
            counter_logs.insert(
                0,
                f"💰 彈性預算上限閘 (≤$500)：今期精選 {len(all_stake_races)} 場實投 HK${stakes_sum}，自動留起 HK${total_budget - stakes_sum} 現金（唔硬湊四／五班低價值場）！",
            )

    return {
        "algo": "gerri_win_money_v10.2" if dynamic_cap else "gerri_win_money_v10.1",
        "mode": mode,
        "dynamic_cap": dynamic_cap,
        "max_budget": total_budget,
        "remaining_only": remaining_only,
        "completed_races": completed_races,
        "budget": total_budget,
        "stakes_total": stakes_sum,
        "unspent_saved": max(0, total_budget - stakes_sum),
        "stake_races": all_stake_races,
        "watch_races": [r["race_no"] for r in races if r["race_no"] not in all_stake_races and not r.get("is_completed")],
        "race_budgets": full_budgets,
        "exotic_strategy": exotic_strategy,
        "stakes": all_tickets,
        "counter_logs": counter_logs,
        "v9_comparison_races": [r["race_no"] for r in v9_sorted],
    }


# ==================== SNAPSHOTS, SETTLEMENT & BRIEF GENERATOR ====================

def save_odds_snapshot(meeting: Dict[str, Any], tag: str) -> Path:
    day_dir = SNAP_DIR / meeting["racedate"]
    day_dir.mkdir(parents=True, exist_ok=True)
    ts_str = now_hkt().strftime("%H%M%S")
    snap_data: Dict[str, Dict[str, Dict[str, Optional[float]]]] = {}
    for r in meeting["races"]:
        snap_data[str(r["race_no"])] = {
            str(ru["no"]): {"win_odds": ru["win_odds"], "place_odds": ru["place_odds"]}
            for ru in r["runners"]
        }
    out_p = day_dir / f"snap_{ts_str}_{tag}.json"
    out_p.write_text(json.dumps({"ts": now_hkt().isoformat(), "tag": tag, "races": snap_data}, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_p


def load_earliest_intraday_snapshot(racedate: str) -> Dict[int, Dict[int, Dict[str, float]]]:
    day_dir = SNAP_DIR / racedate
    if not day_dir.exists():
        return {}
    files = sorted(day_dir.glob("snap_*.json"))
    if not files:
        return {}
    try:
        raw = json.loads(files[0].read_text(encoding="utf-8"))
        out: Dict[int, Dict[int, Dict[str, float]]] = {}
        for r_k, r_map in (raw.get("races") or {}).items():
            out[int(r_k)] = {int(h_k): h_v for h_k, h_v in r_map.items()}
        return out
    except Exception:
        return {}


def settle_meeting_results(racedate: str, venue: str) -> Optional[Dict[str, Any]]:
    """
    Reads official HKJC LocalResults.aspx dividends for each staked race in output/YYYY-MM-DD/final_stake.json
    and appends official return & ROI to data/ledger.json.
    """
    day_out = OUT_DIR / racedate
    stake_file = day_out / "final_stake.json"
    if not stake_file.exists():
        return None

    plan = json.loads(stake_file.read_text(encoding="utf-8"))
    tickets = plan.get("stakes") or []
    if not tickets:
        return None

    slash_date = racedate.replace("-", "/")
    divs_by_race: Dict[int, Dict[str, Dict[str, float]]] = {}

    for rno in sorted({int(t["race_no"]) for t in tickets}):
        url = f"https://racing.hkjc.com/racing/information/Chinese/Racing/LocalResults.aspx?RaceDate={slash_date}&Racecourse={venue}&RaceNo={rno}"
        html = http_get_text(url)
        if "派彩" not in html:
            continue
        r_divs: Dict[str, Dict[str, float]] = {"獨贏": {}, "位置": {}, "連贏": {}, "位置Q": {}, "三重彩": {}, "四連環": {}, "四重彩": {}}
        for tbl in re.findall(r"<table[\s\S]*?</table>", html):
            if "彩池" in tbl and "勝出組合" in tbl:
                cur_pool = ""
                for tr in re.findall(r"<tr[\s\S]*?</tr>", tbl):
                    cells = [strip_tags(td) for td in re.findall(r"<t[dh][\s\S]*?</t[dh]>", tr)]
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
                        key = ",".join(str(x) for x in nums)  # exact finishing order!
                    elif cur_pool == "四連環":
                        key = ",".join(str(x) for x in sorted(nums[:4]))
                    elif len(nums) == 1:
                        key = str(nums[0])
                    else:
                        key = f"{min(nums[0], nums[1])}-{max(nums[0], nums[1])}"
                    r_divs[cur_pool][key] = div_val
        if any(r_divs.values()):
            divs_by_race[rno] = r_divs

    if not divs_by_race:
        return None

    settled_rows = []
    tot_stake = 0.0
    tot_ret = 0.0
    for t in tickets:
        rno = int(t["race_no"])
        if rno not in divs_by_race:
            continue
        btype = t["bet_type"]
        stk = float(t["stake"])
        div10 = 0.0
        ret = 0.0
        if btype in ("三重彩", "四重彩") and t.get("banker_no") and t.get("leg_nos"):
            need_len = 3 if btype == "三重彩" else 4
            b_no = int(t["banker_no"])
            legs_set = {int(x) for x in t["leg_nos"]}
            unit_s = float(t.get("unit_stake") or 1.0)
            for win_comb_str, d_val in divs_by_race[rno].get(btype, {}).items():
                w_nums = [int(x) for x in win_comb_str.split(",") if x.isdigit()]
                if len(w_nums) >= need_len and w_nums[0] == b_no and set(w_nums[1:need_len]).issubset(legs_set):
                    div10 = d_val
                    ret += round(unit_s * (d_val / 10.0), 2)
        elif btype == "四連環" and t.get("box_nos"):
            k_ff = ",".join(str(x) for x in sorted(int(n) for n in t["box_nos"]))
            div10 = divs_by_race[rno].get("四連環", {}).get(k_ff, 0.0)
            ret = round(stk * (div10 / 10.0), 2) if div10 > 0 else 0.0
        else:
            h_nums = [int(re.match(r"^(\d+)", h).group(1)) for h in t["horses"]]
            k = str(h_nums[0]) if len(h_nums) == 1 else f"{min(h_nums[0], h_nums[1])}-{max(h_nums[0], h_nums[1])}"
            div10 = divs_by_race[rno].get(btype, {}).get(k, 0.0)
            ret = round(stk * (div10 / 10.0), 2) if div10 > 0 else 0.0
        tot_stake += stk
        tot_ret += ret
        settled_rows.append({**t, "div_per_10": div10, "return": round(ret, 2), "hit": ret > 0})

    if (stakes and not settled_rows) or (not stakes and not divs_by_race):
        return None

    pnl = round(tot_ret - tot_stake, 2)
    roi = round((pnl / tot_stake) * 100, 2) if tot_stake > 0 else 0.0
    close_obj = {
        "racedate": racedate,
        "venue": venue,
        "algo": plan.get("algo", "gerri_win_money_v10.2"),
        "settled_at": now_hkt().isoformat(timespec="seconds"),
        "stake": tot_stake,
        "return": round(tot_ret, 2),
        "pnl": pnl,
        "roi_pct": roi,
        "tickets": settled_rows,
    }
    (day_out / "day_close.json").write_text(json.dumps(close_obj, ensure_ascii=False, indent=2), encoding="utf-8")

    # Update cumulative ledger
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    ledger = {"days": []}
    if LEDGER_PATH.exists():
        try:
            ledger = json.loads(LEDGER_PATH.read_text(encoding="utf-8"))
        except Exception:
            ledger = {"days": []}
    days = [d for d in ledger.get("days", []) if d.get("racedate") != racedate]
    days.append({
        "racedate": racedate, "venue": venue, "stake": tot_stake,
        "return": round(tot_ret, 2), "pnl": pnl, "roi_pct": roi,
    })
    days.sort(key=lambda x: x["racedate"])
    cum_s = sum(d["stake"] for d in days)
    cum_r = round(sum(d["return"] for d in days), 2)
    ledger_out = {
        "algo": "gerri_win_money_v10.2",
        "updated_at": now_hkt().isoformat(timespec="seconds"),
        "cum_stake": cum_s,
        "cum_return": cum_r,
        "cum_pnl": round(cum_r - cum_s, 2),
        "cum_roi_pct": round(((cum_r - cum_s) / cum_s) * 100, 2) if cum_s > 0 else 0.0,
        "days": days,
    }
    LEDGER_PATH.write_text(json.dumps(ledger_out, ensure_ascii=False, indent=2), encoding="utf-8")
    return close_obj


def render_cantonese_brief(meeting: Dict[str, Any], plan: Dict[str, Any]) -> str:
    max_b = plan.get("max_budget", 500)
    saved_b = max(0, max_b - plan["stakes_total"])
    mode_lbl = "早上預覽 ($100)" if plan["mode"] == "preview" else f"彈性定稿 (實投 HK${plan['stakes_total']} / 上限 ${max_b})"
    w = meeting["weather"]
    ts_now = now_hkt().strftime("%Y-%m-%d %H:%M HKT")
    stake_r_str = "／".join(f"R{r}" for r in plan["stake_races"]) or "全期免戰 ($0)"
    watch_r_str = "／".join(f"R{r}" for r in plan["watch_races"]) or "無"
    v9_r_str = "／".join(f"R{r}" for r in plan["v9_comparison_races"]) or "無"
    saved_note = f"（自動留起 **HK${saved_b}** 現金唔硬湊低價值場）" if (plan["mode"] != "preview" and saved_b > 0) else ""

    lines = [
        f"# 💰 Gerri Win Money (v10.2)｜{meeting['venue_name']}{'夜賽' if meeting['is_night'] else '日賽'} {mode_lbl}",
        "",
        f"- **賽日／場地**：`{meeting['racedate']}` · **{meeting['venue_name']} ({meeting['venue']})** · {meeting['course_summary']} · 首場 `{meeting['first_race']}`（共 {meeting['total_races']} 場）",
        f"- **定稿時間**：`{ts_now}` ｜ **天文台實時**：{w.get('summary', '中性')}（影響：`{w.get('impact', 'neutral')}`）",
        f"- **Gerri Win Money v10.2 主力注場**：**{stake_r_str}**（合共 **HK${plan['stakes_total']}** / 上限 `HK${max_b}`{saved_note}）｜觀望 `$0`：{watch_r_str}",
        f"- **對比舊版 `live_v9` 原揀場**：{v9_r_str}（`v10.2` 嚴守上限 `$500` 彈性落注：聚焦一至三班高勝率場，過濾四／五班無溢價混戰及假熱陷阱）",
        "",
        f"## 🎯 注單地圖｜今期實投 **HK${plan['stakes_total']}**（每日上限 `HK${max_b}`）",
        "",
        "| 場次 | 開跑 | 玩法 | 組合 | 注碼 | 即場賠率 | v10 公平賠率 | 期望值 EV% | 戰術依據 |",
        "|---|---|---|---|---:|---:|---:|---:|---|",
    ]

    for t in plan["stakes"]:
        m_o = f"{t['mkt_odds']}" if t.get("mkt_odds") is not None else "待開"
        f_o = f"{t['fair_odds']}" if t.get("fair_odds") is not None else "-"
        ev_s = f"{t['ev_pct']:+.1f}%" if t.get("ev_pct") is not None else "-"
        lines.append(
            f"| **R{t['race_no']}** | {t['post_time']} | **{t['bet_type']}** | {t['combo']} | **${t['stake']}** | {m_o} | {f_o} | `{ev_s}` | {t['reason']} |"
        )
    lines.append(f"| | | | **合計** | **${plan['stakes_total']}** | | | | |")
    if plan.get("completed_races"):
        comp_str = "／".join(f"R{r}" for r in plan["completed_races"])
        lines.insert(4, f"- **已開跑場次**：{comp_str}（注碼已自動鎖定分配落今晚餘下未開跑場次）")
    lines.append("")

    if plan["counter_logs"]:
        lines.append("## 🛡️ 櫃檯與大戶異動閘口紀錄")
        for lg in plan["counter_logs"]:
            lines.append(f"- {lg}")
        lines.append("")

    lines.append("## 📊 全日各場 `Gerri Win Money v10` 量化拆解")
    lines.append("")
    for r in meeting["races"]:
        rk = r.get("ranked_v10") or []
        if len(rk) < 2:
            continue
        m = r["v10_metrics"]
        r1, r2 = rk[0], rk[1]
        r3 = rk[2] if len(rk) > 2 else None
        is_staked = r["race_no"] in plan["stake_races"]
        if r.get("is_completed"):
            badge = "⏱️ 已開跑"
        else:
            badge = f"★ 主力注場 (${plan['race_budgets'].get(str(r['race_no']), 0)})" if is_staked else "觀望 ($0)"
        k12 = f"{min(r1['no'], r2['no'])}-{max(r1['no'], r2['no'])}"
        q_o = r["qin_odds"].get(k12, "-")
        qp_o = r["qpl_odds"].get(k12, "-")
        notes_str = " · ".join(m["edge_notes"]) if m["edge_notes"] else "標準格局"

        lines.append(
            f"### R{r['race_no']} ({r['post_time']}) {r['name']}｜{r['class_ch']} · {r['distance']}m｜**{badge}**"
        )
        lines.append(
            f"- **格局**：`{m['shape']}`（Gap `{m['gap12_pp']}pp` · Top3 `{m['top3_pct']}%` · GWM Edge `{m['edge_score']}`：{notes_str}）｜即場 `{k12}` 連贏 `{q_o}` ／ 位置Q `{qp_o}`"
        )
        for idx_h, h in enumerate(rk[:3], 1):
            role = "主推" if idx_h == 1 else ("備選" if idx_h == 2 else "第三選")
            flags = []
            if h.get("draw_tag"):
                flags.append(h["draw_tag"])
            if h["is_whale_place"]:
                flags.append("🐋大戶壓位置")
            if h["is_drifter"]:
                flags.append(f"🚨回飛+{h['win_drift_pct']}%")
            if h["is_reverse_place_overlay"]:
                flags.append(f"💎反向位置EV+{h['ev_place_pct']}%")
            if abs(h["body_delta"]) >= 15:
                flags.append(f"體重{h['body_delta']:+d}磅")
            fl_str = f" ｜ {' / '.join(flags)}" if flags else ""
            lines.append(
                f"  - **{role} #{h['no']} {h['name']}**（{h['jockey']} · {h['draw']}檔 · {h['handicap_wt']}磅 · 近績 `{h['form_str'] or '初出'}`）："
                f"**v10 估勝 `{h['p_v10_pct']}%`**（純模型 `{h['p_model_pct']}%` / v9 `{h['p_v9_pct']}%`）｜入位率 `{h['p_place_pct']}%`｜"
                f"獨 `{h['win_odds']}`（公平 `{h['fair_win_odds']}`）· 位 `{h['place_odds']}`（公平 `{h['fair_place_odds']}`）{fl_str}"
            )
        lines.append("")

    lines.append("---")
    lines.append("*客觀量化模型與試水分配參考，唔保證派彩，絕不自動代客投注。*")
    return "\n".join(lines)


def export_outputs(meeting: Dict[str, Any], plan: Dict[str, Any], brief_md: str) -> Dict[str, Path]:
    day_dir = OUT_DIR / meeting["racedate"]
    day_dir.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    suffix = "_preview" if plan["mode"] == "preview" else ""
    brief_path = day_dir / f"gerri_win_money_brief{suffix}.md"
    stake_path = day_dir / f"final_stake{suffix}.json"
    full_path = day_dir / f"full_card{suffix}.json"

    brief_path.write_text(brief_md, encoding="utf-8")
    stake_path.write_text(json.dumps(plan, ensure_ascii=False, indent=2), encoding="utf-8")

    ledger = {"cum_stake": 0, "cum_return": 0, "cum_pnl": 0, "cum_roi_pct": 0.0, "days": []}
    if LEDGER_PATH.exists():
        try:
            ledger = json.loads(LEDGER_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass

    latest_rev = None
    rev_candidates = [day_dir / "post_race_review.json", DATA_DIR / "latest_review.json"]
    for rp in rev_candidates:
        if rp.exists():
            try:
                latest_rev = json.loads(rp.read_text(encoding="utf-8"))
                break
            except Exception:
                pass

    plan_fullday = (
        build_meeting_stakes_v10(meeting, mode="final", remaining_only=False, persist_lock=False)
        if plan["mode"] == "final" else None
    )

    bundle = {
        "generated_at": now_hkt().isoformat(timespec="seconds"),
        "algo": "gerri_win_money_v10.2",
        "meeting": meeting,
        "plan": plan,
        "plan_fullday": plan_fullday,
        "ledger": ledger,
        "post_race_review": latest_rev,
    }
    full_json_str = json.dumps(bundle, ensure_ascii=False, indent=2)
    full_path.write_text(full_json_str, encoding="utf-8")
    LATEST_WEB_JSON.write_text(full_json_str, encoding="utf-8")
    (DATA_DIR / "latest_card.js").write_text(f"window.GWM_LATEST_BUNDLE = {full_json_str};\n", encoding="utf-8")

    return {"brief": brief_path, "stake": stake_path, "full": full_path}


def sync_bundle_after_review(racedate: str, review_obj: Optional[Dict[str, Any]]) -> None:
    """
    Embeds official Top-3 finishers, official dividends, updated ledger, and post-raceday backtest review
    directly into output/<racedate>/full_card.json, data/latest_card.json, and data/latest_card.js
    so the dashboard displays 100% settled results & backtest audit 24/7 even on non-matchdays.
    """
    day_dir = OUT_DIR / racedate
    full_path = day_dir / "full_card.json"
    target_bundle = None
    if full_path.exists():
        try:
            target_bundle = json.loads(full_path.read_text(encoding="utf-8"))
        except Exception:
            target_bundle = None
    elif LATEST_WEB_JSON.exists():
        try:
            cand = json.loads(LATEST_WEB_JSON.read_text(encoding="utf-8"))
            if (cand.get("meeting") or {}).get("racedate") == racedate:
                target_bundle = cand
        except Exception:
            target_bundle = None

    # Load archived official results for `racedate` from hkjc_local_results_cache.jsonl if available
    hist_mtg = None
    hist_cache = DATA_DIR / "hkjc_local_results_cache.jsonl"
    if hist_cache.exists():
        for line in hist_cache.read_text(encoding="utf-8").splitlines():
            if f'"{racedate}"' in line:
                try:
                    obj = json.loads(line)
                    if obj.get("racedate") == racedate:
                        hist_mtg = obj
                        break
                except Exception:
                    pass

    if target_bundle and hist_mtg:
        hist_by_rno = {int(r["race_no"]): r for r in hist_mtg.get("races", [])}
        divs_by_race: Dict[str, Any] = {}
        for r in (target_bundle.get("meeting") or {}).get("races", []):
            rno = int(r["race_no"])
            hr = hist_by_rno.get(rno)
            if not hr:
                continue
            r["is_completed"] = True
            r["gql_status"] = "OFFICIAL"
            pos_by_no = {int(x["no"]): int(x["pos"]) for x in hr.get("runners", [])}
            for ru in r.get("runners", []):
                if int(ru["no"]) in pos_by_no:
                    ru["final_pos"] = pos_by_no[int(ru["no"])]
            for rk_list_key in ("ranked_v10", "ranked_v9"):
                for ru in r.get(rk_list_key, []):
                    if int(ru["no"]) in pos_by_no:
                        ru["final_pos"] = pos_by_no[int(ru["no"])]
            top3 = sorted(
                [{"pos": int(x["pos"]), "no": int(x["no"]), "name": x["name"], "dead_heat": bool(x.get("dead_heat"))}
                 for x in hr.get("runners", []) if 1 <= int(x["pos"]) <= 3],
                key=lambda z: (z["pos"], z["no"]),
            )
            r["top3_finishers"] = top3
            divs_by_race[str(rno)] = hr.get("divs", {})
        target_bundle["settled_divs_by_race"] = divs_by_race

    if target_bundle:
        if (day_dir / "final_stake.json").exists():
            try:
                st_plan = json.loads((day_dir / "final_stake.json").read_text(encoding="utf-8"))
                target_bundle["plan"] = st_plan
                if not st_plan.get("remaining_only"):
                    target_bundle["plan_fullday"] = st_plan
            except Exception:
                pass
        if LEDGER_PATH.exists():
            try:
                target_bundle["ledger"] = json.loads(LEDGER_PATH.read_text(encoding="utf-8"))
            except Exception:
                pass
        if review_obj:
            target_bundle["post_race_review"] = review_obj
        target_bundle["generated_at"] = now_hkt().isoformat(timespec="seconds")
        full_str = json.dumps(target_bundle, ensure_ascii=False, indent=2)
        if full_path.parent.exists():
            full_path.write_text(full_str, encoding="utf-8")
        if not LATEST_WEB_JSON.exists() or (json.loads(LATEST_WEB_JSON.read_text(encoding="utf-8")).get("meeting") or {}).get("racedate") == racedate:
            LATEST_WEB_JSON.write_text(full_str, encoding="utf-8")
            (DATA_DIR / "latest_card.js").write_text(f"window.GWM_LATEST_BUNDLE = {full_str};\n", encoding="utf-8")
    elif LATEST_WEB_JSON.exists() and review_obj:
        # Even if `racedate` was an older date while LATEST_WEB_JSON holds a newer meeting, attach latest_review
        try:
            cur_b = json.loads(LATEST_WEB_JSON.read_text(encoding="utf-8"))
            cur_b["post_race_review"] = review_obj
            s_cur = json.dumps(cur_b, ensure_ascii=False, indent=2)
            LATEST_WEB_JSON.write_text(s_cur, encoding="utf-8")
            (DATA_DIR / "latest_card.js").write_text(f"window.GWM_LATEST_BUNDLE = {s_cur};\n", encoding="utf-8")
        except Exception:
            pass


def infer_completed_meeting_venue(racedate: str, explicit_venue: Optional[str] = None) -> Optional[str]:
    if explicit_venue in ("HV", "ST"):
        return explicit_venue
    fc = OUT_DIR / racedate / "full_card.json"
    if fc.exists():
        try:
            v = (json.loads(fc.read_text(encoding="utf-8")).get("meeting") or {}).get("venue")
            if v in ("HV", "ST"):
                return v
        except Exception:
            pass
    slash = racedate.replace("-", "/")
    try:
        html = http_get_text(f"https://racing.hkjc.com/racing/information/Chinese/Racing/LocalResults.aspx?RaceDate={slash}&RaceNo=1", timeout=12)
        m_v = re.search(r"賽事日期:\s*(\d{2})/(\d{2})/(\d{4})\s*(跑馬地|沙田)", strip_tags(html))
        if m_v and f"{m_v.group(3)}-{m_v.group(2)}-{m_v.group(1)}" == racedate:
            return "HV" if "跑馬地" in m_v.group(4) else "ST"
    except Exception:
        pass
    return None


def determine_auto_action(meeting: Dict[str, Any]) -> str:
    """Decides which matchday phase to run automatically based on current HKT clock and race post times."""
    now = now_hkt()
    hhmm = now.hour * 60 + now.minute
    is_night = meeting["is_night"]

    # Check if any race is starting in 6..18 minutes -> T-10m check (re-runs final with baseline drift comparison)
    for r in meeting["races"]:
        pts = r["post_time"].split(":")
        r_min = int(pts[0]) * 60 + int(pts[1])
        if 5 <= (r_min - hhmm) <= 18:
            return "t10"

    if not is_night:
        if hhmm < 11 * 60 + 15:
            return "preview"
        if hhmm < 11 * 60 + 48:
            return "snapshot"
        if hhmm < 18 * 60 + 15:
            return "final"
        return "settle"
    else:
        if hhmm < 16 * 60 + 15:
            return "preview"
        if hhmm < 16 * 60 + 48:
            return "snapshot"
        if hhmm < 22 * 60 + 55:
            return "final"
        return "settle"


def main() -> int:
    ap = argparse.ArgumentParser(description="Gerri Win Money (live_v10.1) Autonomous HKJC Matchday Engine")
    ap.add_argument("--mode", choices=["auto", "preview", "snapshot", "final", "t10", "settle", "review"], default="auto")
    ap.add_argument("--date", default=None, help="Target date YYYY-MM-DD (defaults to today HKT in auto mode)")
    ap.add_argument("--venue", choices=["HV", "ST"], default=None)
    ap.add_argument("--remaining-only", action="store_true", help="Allocate budget strictly across upcoming unstarted races")
    args = ap.parse_args()

    today_str = args.date or now_hkt().strftime("%Y-%m-%d")

    # Direct post-raceday settle / review path (works even after HKJC rolls RaceCard.aspx over to the next meeting!)
    if args.mode in ("settle", "review"):
        v_code = infer_completed_meeting_venue(today_str, args.venue)
        if not v_code:
            print(f"[{now_hkt().isoformat(timespec='seconds')}] Quiet skip: 指定日期 ({today_str}) 未找到已完成本地賽果。")
            return 0
        settled_res = None
        if args.mode == "settle" or not (OUT_DIR / today_str / "day_close.json").exists():
            settled_res = settle_meeting_results(today_str, v_code)
        import post_race_review as prr
        rev_obj = prr.run_end_of_raceday_review_and_backtest(today_str, v_code)
        sync_bundle_after_review(today_str, rev_obj)
        print(json.dumps({
            "action": args.mode,
            "racedate": today_str,
            "venue": v_code,
            "settled": settled_res is not None,
            "review_verdict": ((rev_obj or {}).get("backtest_gate") or {}).get("verdict_title"),
        }, ensure_ascii=False, indent=2))
        return 0

    meeting = detect_and_fetch_racecard(target_date=(args.date or (today_str if args.mode == "auto" else None)), target_venue=args.venue)

    if not meeting:
        # Handle late-night post-meeting rollover in auto mode: HKJC may redirect RaceCard.aspx to next meeting right after R9/R10 ends!
        if args.mode == "auto" and (OUT_DIR / today_str / "final_stake.json").exists() and not (OUT_DIR / today_str / "post_race_review.json").exists():
            v_code = infer_completed_meeting_venue(today_str, args.venue)
            if v_code:
                settled_res = settle_meeting_results(today_str, v_code)
                import post_race_review as prr
                rev_obj = prr.run_end_of_raceday_review_and_backtest(today_str, v_code)
                sync_bundle_after_review(today_str, rev_obj)
                print(json.dumps({
                    "action": "auto_post_rollover_settle_and_review",
                    "racedate": today_str,
                    "venue": v_code,
                    "settled": settled_res is not None,
                    "review_verdict": ((rev_obj or {}).get("backtest_gate") or {}).get("verdict_title"),
                }, ensure_ascii=False, indent=2))
                return 0

        # In morning auto mode, also check if tomorrow has an early published racecard for morning preview
        if args.mode == "auto" and now_hkt().hour < 12 and not args.date:
            tmr = (now_hkt() + dt.timedelta(days=1)).strftime("%Y-%m-%d")
            meeting = detect_and_fetch_racecard(target_date=tmr, target_venue=args.venue)
            if meeting:
                action = "preview"
            else:
                print(f"[{now_hkt().isoformat(timespec='seconds')}] Quiet skip: 今日及明日均無本地賽事排位。")
                return 0
        else:
            print(f"[{now_hkt().isoformat(timespec='seconds')}] Quiet skip: 指定日期 ({args.date or today_str}) 無香港本地賽事。")
            return 0
    else:
        action = determine_auto_action(meeting) if args.mode == "auto" else args.mode

    racedate = meeting["racedate"]
    venue = meeting["venue"]

    if action == "settle":
        res = settle_meeting_results(racedate, venue)
        import post_race_review as prr
        rev_obj = prr.run_end_of_raceday_review_and_backtest(racedate, venue)
        sync_bundle_after_review(racedate, rev_obj)
        print(json.dumps({
            "action": "settle_and_review",
            "racedate": racedate,
            "settled": res is not None,
            "result": res,
            "review_verdict": ((rev_obj or {}).get("backtest_gate") or {}).get("verdict_title"),
        }, ensure_ascii=False, indent=2))
        return 0

    baseline_by_race = load_earliest_intraday_snapshot(racedate)
    save_odds_snapshot(meeting, action)

    if action == "snapshot":
        print(f"[{now_hkt().isoformat(timespec='seconds')}] Saved T-30m baseline odds snapshot for {racedate} ({venue}).")
        return 0

    for r in meeting["races"]:
        score_race_v9_and_v10(r, venue, baseline_snap=baseline_by_race.get(r["race_no"]))

    calc_mode = "preview" if action == "preview" else "final"
    rem_flag = bool(args.remaining_only or action == "t10")
    plan = build_meeting_stakes_v10(meeting, mode=calc_mode, remaining_only=rem_flag)
    brief_md = render_cantonese_brief(meeting, plan)
    paths = export_outputs(meeting, plan, brief_md)

    print(f"✅ Gerri Win Money (v10.1) [{action.upper()}] completed for {racedate} ({venue})!")
    print(f"   Staked Races: {plan['stake_races']} | Total: HK${plan['stakes_total']} | v9 would have picked: {plan['v9_comparison_races']}")
    print(f"   Brief: {paths['brief']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
