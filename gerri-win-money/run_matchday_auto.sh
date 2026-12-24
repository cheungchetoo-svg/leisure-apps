#!/bin/zsh
# Gerri Win Money (v10) — Automatic Every-Matchday Right-Before-Race Runner
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(cd "$APP_DIR/.." && pwd)"
DATA_DIR="$APP_DIR/data"
LOG_FILE="$DATA_DIR/auto_matchday.log"
mkdir -p "$DATA_DIR"

export TZ="Asia/Hong_Kong"
export GWM_APP_DIR="$APP_DIR"
export GWM_REPO_DIR="$REPO_DIR"

/usr/bin/python3 - << 'PYEOF' >> "$LOG_FILE" 2>&1
import datetime as dt
import json
import os
import subprocess
import sys
from pathlib import Path

APP_DIR = Path(os.environ["GWM_APP_DIR"])
REPO_DIR = Path(os.environ["GWM_REPO_DIR"])
DATA_DIR = APP_DIR / "data"
sys.path.insert(0, str(APP_DIR))
import gerri_win_money as gwm

now = gwm.now_hkt()
today = now.strftime("%Y-%m-%d")
hhmm = now.hour * 60 + now.minute
state_file = DATA_DIR / f"day_schedule_{today}.json"

state = None
if state_file.exists():
    try:
        state = json.loads(state_file.read_text(encoding="utf-8"))
    except Exception:
        state = None

if state is None:
    card = gwm.detect_and_fetch_racecard(target_date=today)
    if not card:
        state = {"date": today, "is_matchday": False, "checked_at": now.isoformat(timespec="seconds")}
        state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[{now.isoformat(timespec='seconds')}] Non-matchday ({today}) — cached quiet skip.")
        sys.exit(0)
    state = {
        "date": today,
        "is_matchday": True,
        "venue": card["venue"],
        "venue_name": card["venue_name"],
        "is_night": card["is_night"],
        "races": [{"race_no": r["race_no"], "post_time": r["post_time"]} for r in card["races"]],
        "done_preview": False,
        "done_baseline": False,
        "done_t10_races": [],
        "done_settle": False,
    }
    state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

if not state.get("is_matchday"):
    sys.exit(0)

venue = state["venue"]
races = state.get("races") or []
first_pts = races[0]["post_time"].split(":")
last_pts = races[-1]["post_time"].split(":")
first_min = int(first_pts[0]) * 60 + int(first_pts[1])
last_min = int(last_pts[0]) * 60 + int(last_pts[1])

def notify_mac(title: str, subtitle: str, body: str) -> None:
    if not Path("/usr/bin/osascript").exists():
        return
    esc = lambda s: s.replace("\\", "\\\\").replace('"', '\\"')
    script = f'display notification "{esc(body)}" with title "{esc(title)}" subtitle "{esc(subtitle)}"'
    subprocess.run(["/usr/bin/osascript", "-e", script], check=False)

def push_web_snapshot(commit_msg: str) -> None:
    try:
        subprocess.run(
            ["git", "add", "gerri-win-money/data/latest_card.json", "gerri-win-money/data/latest_card.js", "gerri-win-money/output/"],
            cwd=str(REPO_DIR), check=False
        )
        for extra_f in ("ledger.json", "latest_review.json", "hkjc_local_results_cache.jsonl"):
            if (DATA_DIR / extra_f).exists():
                subprocess.run(["git", "add", f"gerri-win-money/data/{extra_f}"], cwd=str(REPO_DIR), check=False)
        diff_rc = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=str(REPO_DIR)).returncode
        if diff_rc != 0:
            subprocess.run(["git", "commit", "-m", commit_msg], cwd=str(REPO_DIR), check=False)
            subprocess.run(["git", "push", "origin", "main"], cwd=str(REPO_DIR), check=False)
    except Exception as exc:
        print("Git sync note:", exc)

# 1) Morning preview
if not state.get("done_preview") and 9 * 60 <= hhmm <= first_min - 90:
    subprocess.run([sys.executable, str(APP_DIR / "gerri_win_money.py"), "--mode", "preview", "--date", today, "--venue", venue], check=True)
    state["done_preview"] = True
    state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    push_web_snapshot(f"chore(gwm): {today} {venue} morning preview")
    notify_mac("Gerri Win Money v10.1", f"{today} {state['venue_name']}早盤預覽就緒", "已生成 $100 早盤預覽卡並同步網頁。")
    sys.exit(0)

# 2) T-45m baseline snapshot + full card FINAL ($500)
if not state.get("done_baseline") and (first_min - 65) <= hhmm <= (first_min - 20):
    subprocess.run([sys.executable, str(APP_DIR / "gerri_win_money.py"), "--mode", "final", "--date", today, "--venue", venue], check=True)
    state["done_baseline"] = True
    state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    push_web_snapshot(f"chore(gwm): {today} {venue} baseline final card")
    notify_mac("Gerri Win Money v10.1", f"{state['venue_name']}全日 $500 定稿完成", "已鎖定基準快照，每場開跑前 10 分鐘自動複檢。")
    sys.exit(0)

# 3) RIGHT BEFORE EACH RACE (T-13m to T-3m)
for r in races:
    rno = int(r["race_no"])
    if rno in (state.get("done_t10_races") or []):
        continue
    pts = r["post_time"].split(":")
    r_min = int(pts[0]) * 60 + int(pts[1])
    if 3 <= (r_min - hhmm) <= 13:
        subprocess.run([
            sys.executable, str(APP_DIR / "gerri_win_money.py"),
            "--mode", "final", "--date", today, "--venue", venue, "--remaining-only"
        ], check=True)
        state.setdefault("done_t10_races", []).append(rno)
        state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        push_web_snapshot(f"chore(gwm): {today} {venue} R{rno} pre-race T-10m update")

        bundle = json.loads((DATA_DIR / "latest_card.json").read_text(encoding="utf-8"))
        r_obj = next((x for x in bundle["meeting"]["races"] if x["race_no"] == rno), None)
        tks = [t for t in bundle["plan"]["stakes"] if int(t["race_no"]) == rno]
        if r_obj:
            rk = r_obj.get("ranked_v10") or []
            top_line = " / ".join(f"#{h['no']}{h['name']}({h['win_odds']})" for h in rk[:3])
            tk_line = ("出擊: " + ", ".join(f"{t['bet_type']}${t['stake']}({t['combo']})" for t in tks)) if tks else f"觀望($0) · {top_line}"
            day_out = APP_DIR / "output" / today
            day_out.mkdir(parents=True, exist_ok=True)
            (day_out / f"R{rno}_prerace_t10m.json").write_text(
                json.dumps({"race_no": rno, "checked_at": now.isoformat(timespec="seconds"), "tickets": tks, "top3": rk[:3]}, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
            notify_mac(f"🏇 GWM R{rno} ({r['post_time']}) 開跑前定稿", f"{state['venue_name']} · 距開跑 {r_min - hhmm} 分鐘", tk_line[:160])
        print(f"[{now.isoformat(timespec='seconds')}] Completed right-before-race T-10m update for R{rno} ({r['post_time']}).")
        sys.exit(0)

# 4) Post-meeting official HKJC dividend settlement + Full Post-Raceday Review & Two-Season Backtest Gate
if not state.get("done_settle") and (last_min + 22) <= hhmm <= (23 * 60 + 58):
    subprocess.run([sys.executable, str(APP_DIR / "gerri_win_money.py"), "--mode", "settle", "--date", today, "--venue", venue], check=True)
    if (APP_DIR / "output" / today / "day_close.json").exists():
        dc = json.loads((APP_DIR / "output" / today / "day_close.json").read_text(encoding="utf-8"))
        bt_note = ""
        rev_p = APP_DIR / "output" / today / "post_race_review.json"
        if rev_p.exists():
            rv = json.loads(rev_p.read_text(encoding="utf-8"))
            bt_note = " · " + (((rv.get("backtest_gate") or {}).get("verdict_title")) or "")
        state["done_settle"] = True
        state_file.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        push_web_snapshot(f"chore(gwm): {today} {venue} day-close official settlement & backtest review")
        notify_mac(
            "🔬 Gerri Win Money 賽後結算 & 回測檢驗",
            f"{today} {state['venue_name']}",
            f"投入 ${dc['stake']:.0f} · 收回 ${dc['return']:.1f} · 淨利 {dc['pnl']:+.1f} (ROI {dc['roi_pct']:+.1f}%){bt_note[:70]}"
        )
PYEOF
