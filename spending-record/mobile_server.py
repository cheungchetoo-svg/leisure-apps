#!/usr/bin/env python3
"""
🐧 Positive Penguin Credit Card & Miles Mobile Cloud Server
- Serves PIN-protected mobile Web App (`Index.html` with ZERO embedded financial data before PIN auth)
- Runs automatic 1-hour background Gmail sync (`gmail readonly read`)
- Handles live iPhone Apple Pay Shortcuts webhook (`POST /` or `POST /webhook/apple_pay`)
- Persists state locally (`penguin_db.json` + `preview.html`) AND syncs back to Google Sheet (`<YOUR_GOOGLE_SHEET_ID>`)
"""
import base64
import datetime
import email.utils
import hashlib
import hmac
import html.parser
import http.server
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import threading
import time

APP_DIR = pathlib.Path(os.environ.get("PENGUIN_DATA_DIR", "/Users/aaron/Documents/antigravity/programmer/sync-and-ops/credit-card-tracker"))
STATIC_DIR = pathlib.Path(os.environ.get("PENGUIN_STATIC_DIR", str(APP_DIR)))
DB_FILE = APP_DIR / "penguin_db.json"
INIT_JS = APP_DIR / "initial_data.js"
WEBHOOK_INFO = APP_DIR / "webhook_info.json"
INDEX_HTML = (STATIC_DIR / "Index.html") if (STATIC_DIR / "Index.html").exists() else (APP_DIR / "Index.html")
PREVIEW_HTML = APP_DIR / "preview.html"
STATUS_FILE = pathlib.Path(os.environ.get("PENGUIN_TUNNEL_STATUS", "/Users/aaron/.gemini/antigravity/penguin_phone_tunnel.json"))
GSHEET_ID = os.environ.get("KOUPEN_GSHEET_ID", "")
PORT = int(os.environ.get("PENGUIN_PORT", "8795"))

FX = {"HKD": 1.0, "USD": 7.78, "JPY": 0.052, "EUR": 8.46, "GBP": 9.85, "AUD": 5.05, "CNY": 1.08, "TWD": 0.24}
MONTHS = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12}
DB_LOCK = threading.Lock()


class HTMLTextExtractor(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.out, self.skip = [], False
    def handle_starttag(self, t, a):
        if t in ("style", "script"): self.skip = True
        elif t in ("br", "p", "tr", "div", "li", "td"): self.out.append("\n")
    def handle_endtag(self, t):
        if t in ("style", "script"): self.skip = False
    def handle_data(self, d):
        if not self.skip and d.strip(): self.out.append(d.strip() + " ")


def load_db() -> dict:
    if DB_FILE.exists():
        return json.loads(DB_FILE.read_text(encoding="utf-8"))
    raw = INIT_JS.read_text(encoding="utf-8")
    prefix = "window.__PENGUIN_INITIAL_DATA__ = "
    data = json.loads(raw[len(prefix):].rstrip().rstrip(";"))
    winfo = json.loads(WEBHOOK_INFO.read_text()) if WEBHOOK_INFO.exists() else {}
    data.setdefault("settings", {})["app_pin"] = winfo.get("app_pin", "1098")
    data.setdefault("rules", [])
    DB_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def save_db(data: dict, push_sheet: bool = False):
    data["updated_at"] = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    data["transactions"].sort(key=lambda x: (x.get("date", ""), x.get("timestamp_hkt", "")), reverse=True)
    DB_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    # Update local preview snapshot (excluding PIN field from public preview object)
    safe_copy = json.loads(json.dumps(data))
    safe_copy.get("settings", {}).pop("app_pin", None)
    INIT_JS.write_text("window.__PENGUIN_INITIAL_DATA__ = " + json.dumps(safe_copy, ensure_ascii=False) + ";\n", encoding="utf-8")
    idx_txt = INDEX_HTML.read_text(encoding="utf-8")
    PREVIEW_HTML.write_text(
        idx_txt.replace("<script>\n/* ---- Embedded", '<script src="initial_data.js"></script>\n<script>\n/* ---- Embedded'),
        encoding="utf-8"
    )
    if push_sheet:
        threading.Thread(target=sync_to_google_sheet_bg, args=(safe_copy,), daemon=True).start()


def compute_stmt_cycle(date_str: str, cutoff_day: int) -> str:
    parts = str(date_str or "").split("-")
    if len(parts) < 3:
        return str(date_str or "")[:7]
    try:
        y, m, d = int(parts[0]), int(parts[1]), int(parts[2])
        if d > int(cutoff_day or 31):
            m += 1
            if m > 12:
                m = 1
                y += 1
        return f"{y:04d}-{m:02d}"
    except Exception:
        return str(date_str)[:7]


def sync_to_google_sheet_bg(snapshot: dict):
    try:
        cmd_script = """
import json, sys, openpyxl
data = json.loads(sys.stdin.read())
wb = openpyxl.Workbook()
ws = wb.active; ws.title = "Transactions"
hdrs = ["id","timestamp_hkt","date","month","stmt_cycle","bank","card_last4","clean_merchant","raw_merchant","channel","currency","amount","amount_hkd","category","is_subscription","status","rc_earned","miles_earned","reward_note","source","note"]
ws.append(hdrs)
for t in data.get("transactions", []):
    ws.append([t.get(h, "") for h in hdrs])
wc = wb.create_sheet("Cards_Config")
wc.append(["last4","nickname","preset","cutoff_day","red_hot_cat","miles_per_rc","monthly_target_hkd"])
for c in data.get("cards", []):
    wc.append([c.get("last4"), c.get("nickname"), c.get("preset"), c.get("cutoff_day", 10), c.get("red_hot_cat","dining"), c.get("miles_per_rc",10), c.get("monthly_target_hkd",8000)])
wb.save("/tmp/penguin_sync_push.xlsx")
"""
        subprocess.run(
            ["/Users/aaron/.local/bin/uv", "run", "--with", "openpyxl", "python3", "-c", cmd_script],
            input=json.dumps(snapshot, ensure_ascii=False), text=True, timeout=25, check=True
        )
        subprocess.run(
            ["gdrive", "mutate", "update", GSHEET_ID, "/tmp/penguin_sync_push.xlsx"],
            capture_output=True, text=True, timeout=30
        )
        os.remove("/tmp/penguin_sync_push.xlsx")
    except Exception as e:
        sys.stderr.write(f"[SheetSync] warning: {e}\n")


def clean_and_categorize(raw_m: str, rules: list, preset_cat: str = "", preset_ch: str = ""):
    m = re.sub(r"\s+", " ", raw_m).strip()
    u = m.upper()
    is_return = u.startswith("RETURN:")
    body = re.sub(r"^(?:SALES:\s*|RETURN:\s*)", "", m, flags=re.I).strip()
    bu = body.upper()

    ch = preset_ch or "網上 / 直接簽賬"
    clean = body

    if not preset_ch:
        if is_return:
            ch = "商戶退款 (Refund)"
        elif "DCC FEE-NON-HK MERCHANT" in u:
            ch = "銀行手續費"
        elif "OCTOPUS" in bu:
            ch = "八達通 AAVS"
        elif bu.startswith("APPLEPAY "):
            ch = "Apple Pay 拍卡"
            clean = re.sub(r"^APPLEPAY\s+", "", body, flags=re.I).strip()
        elif bu.startswith("ALIPAYHK"):
            ch = "AlipayHK"
            clean = re.sub(r"^AlipayHK[\s\*_-]*", "", body, flags=re.I).strip()
        elif bu.startswith("PAYPAL"):
            ch = "PayPal"
            clean = re.sub(r"^PAYPAL[\s\*_-]*", "", body, flags=re.I).strip()
        elif "WECHAT PAY" in bu:
            ch = "WeChat Pay HK"
            clean = "WeChat Pay HK 商戶消費"
        elif "PAYME" in bu:
            ch = "PayMe"
            clean = "PayMe 錢包增值"
        elif "APPLE.COM/BILL" in bu:
            ch = "Apple 帳單"
            clean = "Apple App Store / iCloud"

    if "DCC FEE-NON-HK MERCHANT" in u: clean = "1% 跨境港幣手續費 (CBF/DCC)"
    elif "APPLE.COM/BILL" in u:
        ch = "Apple 帳單" if ch == "Apple Pay 拍卡" else ch
        clean = "Apple App Store / iCloud"
    elif "UBER *ONE" in u or "UBER ONE" in u: clean = "Uber One 會員月費"
    elif "UBER" in u or "UBR PENDING" in u:
        clean = "Uber 差額退款" if is_return else ("Uber 乘車 (預授權)" if "PENDING" in u else "Uber 乘車")
    elif "OCTOPUS" in u:
        ch = "八達通 AAVS"
        clean = "八達通增值 (Apple Pay)" if "APPLEPAY" in u else "八達通自動增值 (Octopus AAVS)"
    elif "PAYME" in u: clean = "PayMe 錢包增值"
    elif "WECHAT PAY" in u: clean = "WeChat Pay HK 商戶退款" if is_return else "WeChat Pay HK 商戶消費"
    elif re.search(r"ALIPAYHK[\s\*]+ALIPAY\b", u): clean = "AlipayHK 轉帳 / 商戶付款"
    elif "TRIP.COM" in u or "TRIP COM" in u: clean = "Trip.com 機酒預訂"
    elif "MINISTRY OF VILLAS" in u: clean = "Ministry of Villas (北海道別墅住宿)"
    elif "CHOW TAI FOOK" in u: clean = "周大福 Chow Tai Fook"
    elif "SUKIYA" in u: clean = "Sukiya すき家"
    elif "GENKI SUSHI" in u: clean = "元氣壽司 Genki Sushi"
    elif "SEN RYO" in u or "SEN-RYO" in u: clean = "千両 sen-ryo"
    elif "SUSHIRO" in u: clean = "壽司郎 Sushiro"
    elif "PIZZA HUT" in u: clean = "Pizza Hut 必勝客"
    elif "INNODUCTION" in u: clean = "牛角集團 (Innoduction / Kabu)"
    elif "FOODVILLE" in u: clean = "FoodVille 超市 (優品360)"
    elif "TAMSSHOP" in u or "TAMJAI" in u: clean = "譚仔雲南米線 (Tam's Shop)"
    elif "SAKA SAKA" in u: clean = "雲湧遊戲 Saka Saka (卡牌/TCG)"
    elif "YATA SUPERMARKET" in u or "YATA " in u: clean = "一田超市 YATA"
    elif "FOOD PANDA" in u or "FOODPANDA" in u: clean = "foodpanda 外賣"
    elif "MCDONALD" in u: clean = "McDonald's 麥當勞"
    elif "MOS BURGER" in u: clean = "MOS Burger"
    elif "PEPPER LUNCH" in u: clean = "Pepper Lunch"
    elif "TAI HING" in u: clean = "太興 Tai Hing"
    elif "DISNEYPLUS" in u: clean = "Disney+ 月費"
    elif "NETFLIX" in u: clean = "Netflix 月費"
    elif "SPOTIFY" in u: clean = "Spotify 月費"
    elif "GROK XAI" in u: clean = "xAI Grok 訂閱"
    elif "KAHOOT" in u: clean = "Kahoot! 教學訂閱"
    elif "CANVAPTYLIM" in u or "CANVA" in u: clean = "Canva Pro 設計訂閱"
    elif "ADOBE" in u: clean = "Adobe Creative Cloud"
    elif "GOOGLE*ONE" in u or "GOOGLE ONE" in u: clean = "Google One 雲端月費"
    elif "GOOGLE*CLOUD" in u: clean = "Google Cloud 雲端服務"
    elif "GOOGLE" in u: clean = "Google One / Play 訂閱"
    elif "U7BUY" in u: clean = "U7BUY 遊戲平台"
    elif "MARVELSNAP" in u: clean = "Marvel Snap (Xsolla 遊戲)"
    elif "XSOLLA" in u: clean = "Xsolla 遊戲平台"
    elif "EASYSBC" in u: clean = "EasySBC 遊戲工具訂閱"
    elif "NAMCO" in u: clean = "NAMCO 康城娛樂"
    elif "JUMPIN GYM" in u: clean = "美國冒險樂園 Jumpin Gym"
    elif "PLAYSTATION" in u: clean = "PlayStation Store"
    elif "NINTENDO" in u: clean = "Nintendo eShop"
    elif "NOW TV" in u: clean = "Now TV 訂閱"
    elif "SEVEN ELEVE" in u: clean = "7-Eleven 便利店"
    elif "HKTVMALL" in u or "HKTV MALL" in u: clean = "HKTVmall 網購"
    elif "FUN TO READ" in u: clean = "Fun To Read 書店"
    elif "HOMELESS" in u: clean = "HOMELESS 啟德家品"
    elif "MAXSCENE" in u: clean = "Maxscene Wine Shop 美酒專門店"
    elif "THE PEARL" in u: clean = "The Pearl 尖沙咀西餐廳"
    elif "HONG KONG TELE" in u or "HONG KONG T" in u: clean = "HKT 香港電訊"
    elif "KONGGUESS" in u: clean = "Kongguess 消費"
    elif "SMART PARKING" in u: clean = "Smart Parking 停車場"
    elif "SUN HUNG KAI" in u: clean = "新鴻基商場 / 停車場"
    elif "TRANSPORT DEPARTMENT" in u: clean = "運輸署 (Transport Dept)"

    cat = preset_cat
    if not cat:
        for r in (rules or []):
            pat = str(r.get("pattern", "")).upper()
            if pat and (pat in u or pat in clean.upper()):
                cat = r["category"]
                break
    if not cat:
        if "PAYME" in u:
            cat = "payme_topup"
        elif "DCC FEE-NON-HK MERCHANT" in u:
            cat = "fx_fees"
        elif "WECHAT PAY" in u or re.search(r"ALIPAYHK[\s\*]+ALIPAY\b", u):
            cat = "wechat_alipay"
        elif "OCTOPUS" in u or any(k in u for k in ["MTR", "KMB", "CITYBUS", "FERRY"]):
            cat = "octopus_transit"
        elif "UBER *ONE" in u or "UBER ONE" in u:
            cat = "subscriptions"
        elif any(k in u for k in ["UBER", "UBR ", "PARKING", "SUN HUNG KAI", "TRANSPORT DEPARTMENT", "TAXI", "SHELL", "ESSO", "CALTEX", "AUTOTOLL", "HKEV"]):
            cat = "uber_drive"
        elif any(k in u for k in ["SAKA SAKA", "U7BUY", "XSOLLA", "MARVELSNAP", "NAMCO", "JUMPIN GYM", "PLAYSTATION", "NINTENDO", "STEAM", "APPLE.COM/BILL", "BANDAI", "POP MART", "TOYSRUS"]):
            cat = "games_hobby"
        elif any(k in u for k in ["DISNEY", "NETFLIX", "SPOTIFY", "GROK", "KAHOOT", "CANVA", "ADOBE", "EASYSBC", "GOOGLE", "NOW TV", "YOUTUBE", "OPENAI", "CLAUDE", "PATREON"]):
            cat = "subscriptions"
        elif any(k in u for k in ["FOODVILLE", "MAXSCENE", "YATA", "CHOW TAI FOOK", "HKTVMALL", "HKTV MALL", "FUN TO READ", "HOMELESS", "SEVEN ELEVE", "CIRCLE K", "KONGGUESS", "TAOBAO", "PARKNSHOP", "WELLCOME", "FUSION", "TASTE", "MARKET PLACE", "UNIQLO", "AEON", "DONKI", "MANNINGS", "WATSONS", "IKEA", "DECATHLON", "LOG-ON", "SOGO"]):
            cat = "shopping"
        elif any(k in u for k in ["SUKIYA", "GENKI SUSHI", "SEN RYO", "SEN-RYO", "SUSHIRO", "PIZZA HUT", "INNODUCTION", "TAMSSHOP", "THE PEARL", "FOOD PANDA", "FOODPANDA", "MCDONALD", "MOS BURGER", "PEPPER LUNCH", "TAI HING", "CAFE", "RESTAURANT", "STARBUCKS", "PACIFIC COFFEE", "TAMJAI", "KEETA", "MAXIM", "FAIRWOOD"]):
            cat = "dining"
        elif any(k in u for k in ["CATHAY", "HK EXPRESS", "TRIP.COM", "TRIP COM", "MINISTRY OF VILLAS", "AGODA", "BOOKING.COM", "EXPEDIA", "AIRBNB", "HERTZ", "KLOOK", "KKDAY", "GETYOURGUIDE", "JAPAN", "HOTEL"]):
            cat = "travel"
        elif any(k in u for k in ["HONG KONG T", "HKT", "CLP", "HK ELECTRIC", "WATER SUPPLIES", "CSL", "SMARTONE", "3HK", "CHINA MOBILE", "ZURICH", "CTF LIFE", "AIA", "PRUDENTIAL", "BUPA"]):
            cat = "bills_family"
        else:
            cat = "other"

    is_sub = (cat == "subscriptions")
    status = "已退款" if is_return else ("預授權 (Pending)" if "PENDING" in u else "已入帳")
    return clean, ch, cat, is_sub, status


def calc_rewards(tx: dict, card_cfg: dict):
    u = tx["raw_merchant"].upper()
    hkd = float(tx["amount_hkd"] or 0)
    if hkd <= 0:
        return 0.0, 0, "0% (商戶退款 / 沖銷)"
    if "DCC FEE-NON-HK MERCHANT" in u:
        return 0.0, 0, "0% (1% 跨境港幣手續費不計回贈)"
    if tx["category"] == "payme_topup" or "TRANSPORT DEPARTMENT" in u or re.search(r"ALIPAYHK[\s\*]+ALIPAY\b", u):
        return 0.0, 0, "0% (轉帳/政府繳費不計回贈)"
    preset = (card_cfg or {}).get("preset", "everymile")
    if preset == "everymile":
        if any(k in u for k in ["UBER", "UBR ", "NETFLIX", "DISNEY", "SPOTIFY", "CATHAY", "HK EXPRESS", "STARBUCKS", "PACIFIC COFFEE"]):
            rc = round(hkd * 0.025, 2)
            return rc, int(round(rc * 20)), "2.5% $RC ($2/里 指定商戶)"
        elif "OCTOPUS" in u or tx["channel"] in ("AlipayHK", "WeChat Pay HK"):
            rc = round(hkd * 0.004, 2)
            return rc, int(round(rc * 20)), "0.4% $RC ($12.5/里 基本)"
        else:
            rc = round(hkd * 0.01, 2)
            return rc, int(round(rc * 20)), "1.0% $RC ($5/里 一般零售)"
    elif preset == "visa_signature":
        if "OCTOPUS" in u or tx["channel"] in ("AlipayHK", "WeChat Pay HK"):
            rc = round(hkd * 0.004, 2)
            return rc, int(round(rc * 10)), "0.4% $RC (電子錢包/八達通基本)"
        elif tx["currency"] != "HKD" or tx["category"] == (card_cfg or {}).get("red_hot_cat", "dining"):
            rc = round(hkd * 0.036, 2)
            return rc, int(round(rc * 10)), "3.6% $RC ($2.78/里 最紅自主 9X)"
        else:
            rc = round(hkd * 0.016, 2)
            return rc, int(round(rc * 10)), "1.6% $RC (最紅其他類別 4X)"
    rc = round(hkd * 0.004, 2)
    return rc, int(round(rc * 10)), "0.4% $RC (基本回贈)"


def sync_gmail_now(days: int = 14) -> int:
    q = f'from:notification.hsbc.com.hk "Credit Card Transaction Notification" newer_than:{days}d'
    r = subprocess.run(["gmail", "readonly", "read", q, "--max", "50"], capture_output=True, text=True, timeout=45)
    if r.returncode != 0:
        return 0
    chunks = re.split(r"^--- Message \d+ ---\s*$", r.stdout, flags=re.M)
    added = 0
    with DB_LOCK:
        db = load_db()
        existing_ids = {t["id"] for t in db["transactions"]}
        cards_map = {str(c["last4"]): c for c in db.get("cards", [])}
        rules = db.get("rules", [])

        for ch in chunks[1:]:
            hdr, sep, body = ch.partition("\n---\n")
            if not sep: continue
            date_h = ""
            for ln in hdr.splitlines():
                if ln.startswith("Date:"): date_h = ln[5:].strip()
            ex = HTMLTextExtractor(); ex.feed(body)
            txt = "\n".join(re.sub(r"\s+", " ", l).strip() for l in "".join(ex.out).splitlines() if l.strip())
            cm = re.search(r"(?:Ending with|結尾數字)\s*(\d{4})", txt, re.I)
            mm = re.search(r"(?:Merchant|商戶)\s+([^\n]+)", txt)
            dm = re.search(r"\bDate\s+(\d{1,2}\s+[A-Za-z]{3})\b", txt)
            am = re.search(r"(?:Amount|金額)\s*([A-Z]{3}|HK\$|US\$)\s*([\d,]+(?:\.\d{1,2})?)", txt)
            if not am: continue
            dt = email.utils.parsedate_to_datetime(date_h).astimezone(datetime.timezone(datetime.timedelta(hours=8)))
            tx_date = dt.strftime("%Y-%m-%d")
            if dm:
                d_num, m_str = dm.group(1).split()
                mon = MONTHS.get(m_str.lower()[:3], dt.month)
                yr = dt.year - (1 if dt.month == 1 and mon == 12 else 0)
                try: tx_date = datetime.date(yr, mon, int(d_num)).strftime("%Y-%m-%d")
                except ValueError: pass
            card = cm.group(1) if cm else "0001"
            merch = re.split(r"\s+(?:Date|日期|Amount|金額)\b", mm.group(1).strip())[0].strip() if mm else "HSBC Spend"
            curr = am.group(1).upper().replace("HK$", "HKD").replace("US$", "USD")
            amt = float(am.group(2).replace(",", ""))
            ts_str = dt.strftime("%Y-%m-%d %H:%M:%S")
            # Skip emails already superseded by verified HSBC Online Banking ledger snapshot
            card_cfg = cards_map.get(card) or {}
            synced_until = str(card_cfg.get("official_synced_until", ""))
            synced_from = str(card_cfg.get("official_synced_from", "2026-11-11"))
            if synced_until and synced_from <= tx_date <= synced_until[:10] and ts_str <= synced_until:
                continue
            uid = "em_" + hashlib.sha1(f"{dt.strftime('%Y-%m-%dT%H:%M:%S')}|{card}|{merch}|{curr}|{amt:.2f}".encode()).hexdigest()[:14]
            if uid in existing_ids:
                continue
            hkd = round(amt * FX.get(curr, 1.0), 2)
            # Also skip if already matched by an official bank / Apple Pay / statement record within ±1 day
            tx_dt_obj = datetime.date.fromisoformat(tx_date)
            already_verified = False
            for ex in db["transactions"]:
                if str(ex.get("card_last4")) == card and not str(ex.get("id", "")).startswith("em_"):
                    try:
                        if abs((tx_dt_obj - datetime.date.fromisoformat(ex["date"])).days) <= 1 and abs(float(ex.get("amount_hkd", 0)) - hkd) <= 0.6:
                            already_verified = True
                            break
                    except Exception:
                        pass
            if already_verified:
                continue
            existing_ids.add(uid)
            clean, channel, cat, is_sub, status = clean_and_categorize(merch, rules)
            cutoff_day = int(card_cfg.get("cutoff_day", 10 if card == "0001" else 1))
            tx = {
                "id": uid,
                "timestamp_hkt": ts_str,
                "date": tx_date,
                "month": tx_date[:7],
                "stmt_cycle": compute_stmt_cycle(tx_date, cutoff_day),
                "bank": "HSBC",
                "card_last4": card,
                "clean_merchant": clean,
                "raw_merchant": merch,
                "channel": channel,
                "currency": curr,
                "amount": amt,
                "amount_hkd": hkd,
                "category": cat,
                "is_subscription": is_sub,
                "status": status,
                "source": "Gmail 電郵自動",
                "note": ""
            }
            rc, miles, rnote = calc_rewards(tx, card_cfg)
            tx["rc_earned"], tx["miles_earned"], tx["reward_note"] = rc, miles, rnote
            db["transactions"].append(tx)
            added += 1

        if added > 0:
            save_db(db, push_sheet=True)
    return added


VISION_OCR_BIN = APP_DIR / "vision_ocr"

RECEIPT_KEYWORDS_RE = re.compile(
    r"(RECEIPT|INVOICE|SUBTOTAL|SUB-TOTAL|GRAND\s*TOTAL|\bTOTAL\b|AMOUNT\s*DUE|NET\s*AMOUNT|"
    r"SERVICE\s*CHARGE|10%\s*SVC|\bCHANGE\b|\bCASH\b|\bVISA\b|MASTERCARD|APPLE\s*PAY|CONTACTLESS|"
    r"AUTH\s*CODE|APPROVAL|TERMINAL|\bTID\b|\bMID\b|CUSTOMER\s*COPY|THANK\s*YOU|DINE\s*IN|TAKEAWAY|"
    r"收據|單據|發票|總計|合計|總額|小計|應付|實收|實付|找贖|加一|服務費|堂食|外賣|多謝惠顧|謝謝光臨|"
    r"交易金額|簽賬|授權碼|卡號|八達通|領収書|お会計|税込|お預り|お釣り)",
    re.I
)

KNOWN_BRANDS = [
    ("SUKIYA", "Sukiya すき家"), ("すき家", "Sukiya すき家"),
    ("SUSHIRO", "壽司郎 Sushiro"), ("壽司郎", "壽司郎 Sushiro"),
    ("GENKI SUSHI", "元氣壽司 Genki Sushi"), ("元氣壽司", "元氣壽司 Genki Sushi"),
    ("YATA", "一田超市 YATA"), ("一田", "一田超市 YATA"),
    ("PARKNSHOP", "百佳超級市場"), ("百佳", "百佳超級市場"), ("FUSION", "百佳 Fusion"), ("TASTE", "百佳 TASTE"),
    ("WELLCOME", "惠康超級市場"), ("惠康", "惠康超級市場"),
    ("SEVEN ELEVEN", "7-Eleven 便利店"), ("7-ELEVEN", "7-Eleven 便利店"),
    ("CIRCLE K", "OK 便利店"),
    ("MOS BURGER", "MOS Burger"),
    ("MCDONALD", "McDonald's 麥當勞"), ("麥當勞", "McDonald's 麥當勞"),
    ("PEPPER LUNCH", "Pepper Lunch"),
    ("TAI HING", "太興 Tai Hing"), ("太興", "太興 Tai Hing"),
    ("CAFE DE CORAL", "大家樂"), ("大家樂", "大家樂"),
    ("FAIRWOOD", "大快活"), ("大快活", "大快活"),
    ("TAMJAI", "譚仔雲南米線"), ("譚仔", "譚仔雲南米線"),
    ("STARBUCKS", "Starbucks Coffee"),
    ("PACIFIC COFFEE", "Pacific Coffee"),
    ("FOOD PANDA", "foodpanda 外賣"), ("FOODPANDA", "foodpanda 外賣"),
    ("KEETA", "Keeta 外賣"),
    ("UBER", "Uber 乘車"),
    ("HKTVMALL", "HKTVmall 網購"), ("HKTV MALL", "HKTVmall 網購"),
    ("CHOW TAI FOOK", "周大福 Chow Tai Fook"), ("周大福", "周大福 Chow Tai Fook"),
    ("UNIQLO", "UNIQLO"), ("AEON", "AEON 百貨"), ("DONKI", "DON DON DONKI"),
    ("MANNINGS", "萬寧 Mannings"), ("萬寧", "萬寧 Mannings"),
    ("WATSONS", "屈臣氏 Watsons"), ("屈臣氏", "屈臣氏 Watsons"),
    ("SHELL", "Shell 油站"), ("ESSO", "Esso 油站"), ("CALTEX", "Caltex 油站"),
]


def run_vision_ocr_on_bytes(img_bytes: bytes, suffix: str = ".jpg") -> dict:
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tf:
        tf.write(img_bytes)
        tmp_path = tf.name
    try:
        r = subprocess.run([str(VISION_OCR_BIN), tmp_path], capture_output=True, text=True, timeout=15)
        if r.returncode == 0 and r.stdout.strip():
            return json.loads(r.stdout)
        return {"ok": False, "error": r.stderr or "OCR_EXEC_ERROR"}
    finally:
        try:
            os.remove(tmp_path)
        except Exception:
            pass


def parse_bank_statement_lines(lines: list) -> tuple[list, str]:
    detected_card = ""
    full_txt = "\n".join(lines)
    cm = re.search(r"(?:Card ending in|Ending with|尾號|結尾數字)\s*(\d{4})", full_txt, re.I)
    if cm and cm.group(1) in ("0001", "0002"):
        detected_card = cm.group(1)
    elif re.search(r"\b0001\b", full_txt):
        detected_card = "0001"
    elif re.search(r"\b0002\b", full_txt):
        detected_card = "0002"

    rows = []
    cur_yr = datetime.date.today().year
    for idx, raw_ln in enumerate(lines):
        ln = re.sub(r"\s+", " ", raw_ln).strip()
        if not ln:
            continue
        # Pattern A: HSBC Online Banking row e.g. "11 Dec 2026 CHEUNG ... APPLEPAY SUKIYAHK HK HK 117.00 HKD"
        ma = re.match(r"^(\d{1,2})\s+([A-Za-z]{3})\s+(20\d{2})\s+(.+?)\s+(-?[\d,]+\.\d{2})\s*(?:HKD|HK\$)?(?:\s*[<|v⌄©C].*)?$", ln, re.I)
        if ma:
            dd = int(ma.group(1))
            mon = MONTHS.get(ma.group(2).lower()[:3], 12)
            yr = int(ma.group(3))
            desc = ma.group(4).strip()
            # Strip cardholder name prefix before known HSBC transaction prefixes
            mp = re.search(r"\b(APPLEPAY\s+.+|SALES:\s*.+|RETURN:\s*.+|DCC FEE.+)$", desc, re.I)
            if mp:
                desc = mp.group(1).strip()
            # Append continuation merchant fragment on next line if present
            if idx + 1 < len(lines):
                nxt = re.sub(r"\s+", " ", lines[idx + 1]).strip()
                if "Card ending in" in nxt:
                    nxt_clean = re.sub(r"Card ending in\s*\d{4}", "", nxt, flags=re.I)
                    nxt_clean = re.sub(r"[©C]?\s*Pending", "", nxt_clean, flags=re.I).strip()
                    if nxt_clean and len(nxt_clean) <= 32 and not re.search(r"\d+\.\d{2}", nxt_clean):
                        desc = f"{desc} {nxt_clean}".strip()
            amt = float(ma.group(5).replace(",", ""))
            if desc.upper().startswith("RETURN:") and amt > 0:
                amt = -amt
            try:
                d_iso = datetime.date(yr, mon, dd).isoformat()
                rows.append({"date": d_iso, "merchant": desc, "amount": amt})
                continue
            except ValueError:
                pass

        # Pattern B: HSBC PDF eStatement row "08 DEC 09 DEC SUSHIRO HK 342.00" or "150.00CR"
        mb = re.match(r"^(\d{1,2})\s+([A-Za-z]{3})(?:\s+\d{1,2}\s+[A-Za-z]{3})?\s+(.+?)\s+([\d,]+\.\d{2})\s*(CR)?(?:\s*HKD)?$", ln, re.I)
        if mb and not re.search(r"BALANCE|BROUGHT FORWARD|PAYMENT\s*-\s*THANK\s*YOU", mb.group(3), re.I):
            dd = int(mb.group(1))
            mon = MONTHS.get(mb.group(2).lower()[:3], 12)
            amt = float(mb.group(4).replace(",", ""))
            if mb.group(5) or mb.group(3).upper().startswith("RETURN:"):
                amt = -amt
            try:
                d_iso = datetime.date(cur_yr, mon, dd).isoformat()
                rows.append({"date": d_iso, "merchant": mb.group(3).strip(), "amount": amt})
                continue
            except ValueError:
                pass

    # Pattern C: Chinese HSBC HK Mobile App 交易紀錄 & 待處理 screenshots
    if not rows and re.search(r"(交易紀錄|結賬周期|待處理|202\d年\d{1,2}月\d{1,2}日)", full_txt):
        cur_date = ""
        in_pending = False
        merch_buf = []
        pending_amt = None
        skip_ui = re.compile(r"^(?:搜尋|全部|轉數快|結賬周期.*|銀行卡|轉賬|財富|保險|分期付款.*|\d{1,2}:\d{2}.*|5G.*|<|←)$")
        date_hdr_re = re.compile(r"(202\d)年(\d{1,2})月(\d{1,2})日")
        amt_re = re.compile(r"([+-])\s*([\d,]+\.\d{2})\s*(HKD|USD|JPY|EUR|GBP|AUD)\b", re.I)

        def flush_row(d_str, m_parts, sign_amt, is_pend):
            desc = re.sub(r"\s+", " ", " ".join(m_parts)).strip()
            if not d_str or not desc or sign_amt is None:
                return
            if re.search(r"PAYMENT\s*-\s*THANK\s*YOU", desc, re.I):
                return
            sign, val, curr = sign_amt
            if curr.upper() != "HKD":
                return
            amt_val = val if sign == "-" else -val
            rows.append({
                "date": d_str,
                "merchant": desc,
                "amount": amt_val,
                "status": "預授權 (Pending)" if is_pend else "月結單已核對"
            })

        for raw_ln in lines:
            ln = re.sub(r"\s+", " ", raw_ln).strip()
            if not ln or skip_ui.match(ln):
                continue
            if ln.startswith("待處理"):
                in_pending = True
                merch_buf, pending_amt = [], None
                continue
            if ln == "交易紀錄":
                in_pending = False
                merch_buf, pending_amt = [], None
                continue
            dm = date_hdr_re.search(ln)
            if dm and not amt_re.search(ln):
                d_iso = f"{int(dm.group(1)):04d}-{int(dm.group(2)):02d}-{int(dm.group(3)):02d}"
                if in_pending and pending_amt is not None and merch_buf:
                    flush_row(d_iso, merch_buf, pending_amt, True)
                    merch_buf, pending_amt = [], None
                else:
                    if cur_date and pending_amt is not None and merch_buf:
                        flush_row(cur_date, merch_buf, pending_amt, False)
                    cur_date = d_iso
                    merch_buf, pending_amt = [], None
                continue

            am = amt_re.search(ln)
            if am:
                curr_tok = am.group(3).upper()
                if curr_tok != "HKD" and pending_amt is not None:
                    # Foreign currency sub-line e.g. "- 11.99 USD" beneath HKD line
                    continue
                if not in_pending and cur_date and pending_amt is not None and merch_buf:
                    flush_row(cur_date, merch_buf, pending_amt, False)
                    merch_buf = []
                left_merch = ln[:am.start()].strip()
                if left_merch:
                    merch_buf.append(left_merch)
                pending_amt = (am.group(1), float(am.group(2).replace(",", "")), curr_tok)
            else:
                if pending_amt is not None and not in_pending and re.match(r"^(?:APPLEPAY|SALES:|RETURN:|DCC FEE|PAYMENT)", ln, re.I):
                    if cur_date:
                        flush_row(cur_date, merch_buf, pending_amt, False)
                    merch_buf = [ln]
                    pending_amt = None
                else:
                    merch_buf.append(ln)

        if not in_pending and cur_date and pending_amt is not None and merch_buf:
            flush_row(cur_date, merch_buf, pending_amt, False)

    return rows, (detected_card or "0001")


def extract_date_from_receipt(full_txt: str) -> str:
    # 1. YYYY-MM-DD or YYYY/MM/DD or YYYY年MM月DD日
    m1 = re.search(r"\b(202\d)[-/年\.](\d{1,2})[-/月\.](\d{1,2})日?\b", full_txt)
    if m1:
        try:
            return datetime.date(int(m1.group(1)), int(m1.group(2)), int(m1.group(3))).isoformat()
        except ValueError:
            pass
    # 2. DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (HK standard)
    m2 = re.search(r"\b(\d{1,2})[-/\.](\d{1,2})[-/\.](202\d|\d{2})\b", full_txt)
    if m2:
        d, mo, y = int(m2.group(1)), int(m2.group(2)), int(m2.group(3))
        if y < 100:
            y += 2000
        if 1 <= mo <= 12 and 1 <= d <= 31:
            try:
                return datetime.date(y, mo, d).isoformat()
            except ValueError:
                pass
    # 3. DD MMM YYYY (e.g. 11 Dec 2026)
    m3 = re.search(r"\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(202\d)\b", full_txt, re.I)
    if m3:
        mo = MONTHS.get(m3.group(2).lower()[:3], 12)
        try:
            return datetime.date(int(m3.group(3)), mo, int(m3.group(1))).isoformat()
        except ValueError:
            pass
    return datetime.date.today().isoformat()


def classify_and_extract_ocr(lines: list, db: dict) -> dict:
    clean_lines = [re.sub(r"\s+", " ", l).strip() for l in (lines or []) if str(l).strip()]
    full_txt = "\n".join(clean_lines)
    if not clean_lines:
        return {
            "doc_type": "not_receipt",
            "is_receipt": False,
            "confidence_label": "未能讀取文字",
            "reason": "相片入面未偵測到任何清晰文字，請拍近少少或確保光線充足～",
            "raw_text": ""
        }

    # 1. Check if it is a multi-row Bank Statement / HSBC Online Banking Screenshot
    stmt_rows, stmt_card = parse_bank_statement_lines(clean_lines)
    has_bank_hdr = bool(re.search(r"(Transaction date|Amount out|Card ending in|eStatement|月結單|結單總額|hsbc\.com\.hk/online)", full_txt, re.I))
    if len(stmt_rows) >= 2 or (len(stmt_rows) == 1 and has_bank_hdr):
        # Preview duplicate check against existing DB
        used = set()
        fresh, dup, settle = 0, 0, 0
        for r in stmt_rows:
            r_dt = datetime.date.fromisoformat(r["date"])
            hit = False
            for ex in db.get("transactions", []):
                if ex["id"] in used or str(ex["card_last4"]) != stmt_card:
                    continue
                diff = abs((r_dt - datetime.date.fromisoformat(ex["date"])).days)
                if diff <= 2 and abs(float(ex["amount_hkd"]) - r["amount"]) <= 0.6:
                    used.add(ex["id"]); dup += 1; hit = True; break
                if diff <= 2 and "Pending" in str(ex.get("status", "")) and re.search(r"UBER|UBR ", ex["raw_merchant"], re.I) and re.search(r"UBER|UBR ", r["merchant"], re.I):
                    used.add(ex["id"]); settle += 1; hit = True; break
            if not hit:
                fresh += 1
        return {
            "doc_type": "bank_statement",
            "is_receipt": False,
            "confidence_label": f"🏦 銀行簽賬截圖／月結單（共 {len(stmt_rows)} 筆）",
            "reason": f"自動分辨結果：呢張係 HSBC 銀行簽賬列表截圖（尾號 {stmt_card}），並非單張商店收據；已為你抽齊 {len(stmt_rows)} 筆紀錄可直接對數補漏！",
            "card_last4": stmt_card,
            "statement_rows": stmt_rows,
            "reconcile_preview": {"total": len(stmt_rows), "fresh": fresh, "duplicates": dup, "settle_pending": settle},
            "raw_text": full_txt
        }

    # 2. Score Receipt vs Non-Receipt Image
    kw_matches = set(m.upper() for m in RECEIPT_KEYWORDS_RE.findall(full_txt))
    kw_score = min(8, len(kw_matches) * 2)

    # Detect currency
    currency = "HKD"
    if re.search(r"(?:\bJPY\b|￥|¥|税込|お会計|領収書)", full_txt, re.I) and not re.search(r"HK\$|HKD", full_txt, re.I):
        currency = "JPY"
    elif re.search(r"(?:\bEUR\b|€)", full_txt):
        currency = "EUR"
    elif re.search(r"(?:\bUSD\b|US\$)", full_txt):
        currency = "USD"
    elif re.search(r"(?:\bGBP\b|£)", full_txt):
        currency = "GBP"
    elif re.search(r"(?:\bAUD\b|A\$)", full_txt):
        currency = "AUD"

    # Extract Total Amount
    total_label_re = re.compile(
        r"(GRAND\s*TOTAL|TOTAL\s*AMOUNT|NET\s*AMOUNT|AMOUNT\s*DUE|SALE\s*AMOUNT|\bTOTAL\b|"
        r"總計|總額|合計|應付(?:金額)?|實收|實付|交易金額|簽賬金額|税込合計|お会計)",
        re.I
    )
    ignore_line_re = re.compile(r"(SUBTOTAL|SUB-TOTAL|小計|CHANGE|找贖|お釣り|DISCOUNT|折扣|SAVING|POINTS|積分|電話|TEL\b)", re.I)
    amt_token_re = re.compile(r"(?:HK\$|HKD|US\$|USD|EUR|GBP|AUD|\$|¥|￥|€|£)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?")
    dec_price_re = re.compile(r"(?:HK\$|HKD|US\$|USD|EUR|GBP|AUD|\$|€|£)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2}))\b")

    explicit_total = 0.0
    for i in range(len(clean_lines) - 1, -1, -1):
        ln = clean_lines[i]
        if ignore_line_re.search(ln):
            continue
        if total_label_re.search(ln):
            # Look for number on this line (prefer decimal or currency-prefixed)
            decs = dec_price_re.findall(ln)
            if decs:
                val = float(decs[-1].replace(",", ""))
                if 0 < val < 250000:
                    explicit_total = val
                    break
            if currency == "JPY":
                ints = amt_token_re.findall(ln)
                if ints:
                    val = float(ints[-1][0].replace(",", ""))
                    if 10 <= val < 2000000:
                        explicit_total = val
                        break
            # Check immediately following line on narrow receipts
            if i + 1 < len(clean_lines) and not ignore_line_re.search(clean_lines[i + 1]):
                decs_next = dec_price_re.findall(clean_lines[i + 1])
                if decs_next:
                    val = float(decs_next[-1].replace(",", ""))
                    if 0 < val < 250000:
                        explicit_total = val
                        break

    # Collect all decimal prices or explicit currency prices across image
    all_dec_prices = []
    for ln in clean_lines:
        if ignore_line_re.search(ln) or re.search(r"\b202\d[-/\.]", ln):
            continue
        for m in re.finditer(r"(?:(HK\$|HKD|US\$|USD|EUR|GBP|AUD|\$|¥|￥|€|£)\s*)?(\d{1,3}(?:,\d{3})*\.\d{2})\b", ln, re.I):
            v = float(m.group(2).replace(",", ""))
            if 0.5 <= v < 150000:
                all_dec_prices.append((v, bool(m.group(1))))

    price_score = 0
    if explicit_total > 0:
        price_score += 3
    if any(has_curr for _, has_curr in all_dec_prices):
        price_score += 2
    elif len(all_dec_prices) >= 2:
        price_score += 2
    elif len(all_dec_prices) == 1:
        price_score += 1

    has_time_or_date = bool(re.search(r"(\b\d{1,2}:\d{2}\b|\b202\d[-/年\.]|\b\d{1,2}/\d{1,2}/202\d)", full_txt))
    date_score = 1 if has_time_or_date else 0

    # Anti-score for non-receipt UI / game / chat screenshots
    anti_score = 0
    if re.search(r"(1P STORY|2P VS|STAGE \d|CHOOSE THE RIGHT|ATK\b|\bDMG\b)", full_txt, re.I):
        anti_score += 6

    total_score = kw_score + price_score + date_score - anti_score
    best_amount = explicit_total if explicit_total > 0 else (max((v for v, _ in all_dec_prices), default=0.0))

    if total_score < 3 or best_amount <= 0:
        return {
            "doc_type": "not_receipt",
            "is_receipt": False,
            "score": total_score,
            "confidence_label": "⚠️ 非消費單據圖片",
            "reason": "自動分辨結果：呢張相唔似係消費收據或信用卡存根（未搵到收據總額／商戶簽賬字眼），已自動攔截避免誤入錯帳！",
            "raw_text": full_txt
        }

    # 3. Valid Receipt! Extract Merchant, Date, Card & Duplicate Check
    merchant = ""
    upper_all = full_txt.upper()
    for pat, clean_brand in KNOWN_BRANDS:
        if pat.upper() in upper_all:
            merchant = clean_brand
            break
    if not merchant:
        skip_hdr = re.compile(r"^(WELCOME|RECEIPT|TAX INVOICE|INVOICE|CUSTOMER COPY|MERCHANT COPY|VISA|MASTERCARD|APPLE PAY|SALE|TEL\b|PHONE|SHOP\b|日期|時間|收據|正式收據|歡迎光臨|多謝惠顧|\d+[-/:\s\d]+)$", re.I)
        for ln in clean_lines[:7]:
            cand = re.sub(r"^[\*\-=~#\s]+|[\*\-=~#\s]+$", "", ln)
            if len(cand) >= 2 and not skip_hdr.match(cand) and not re.search(r"(?:\d{7,}|\$\s*\d+\.\d{2})", cand):
                merchant = cand[:36]
                break
    if not merchant:
        merchant = "實體店單據簽賬"

    tx_date = extract_date_from_receipt(full_txt)
    clean_m, ch, cat, is_sub, _ = clean_and_categorize(merchant, db.get("rules", []), preset_ch="Apple Pay / 實體單據 OCR")

    # Detect printed card last4 (0001 or 0002) or smart-recommend based on merchant category
    card_detected = False
    card_last4 = "0001"
    if re.search(r"(?:\*{2,}|X{2,}|ending|尾號|卡號|\b)0001\b", full_txt, re.I):
        card_last4 = "0001"; card_detected = True
    elif re.search(r"(?:\*{2,}|X{2,}|ending|尾號|卡號|\b)0002\b", full_txt, re.I):
        card_last4 = "0002"; card_detected = True
    else:
        if any(k in upper_all for k in ["STARBUCKS", "PACIFIC COFFEE", "SHELL", "ESSO", "CALTEX", "UBER", "CATHAY", "HK EXPRESS"]):
            card_last4 = "0002"
        else:
            card_last4 = str(db.get("settings", {}).get("default_apple_pay_card", "0001"))

    hkd = round(best_amount * FX.get(currency, 1.0), 2)
    cards_map = {str(c["last4"]): c for c in db.get("cards", [])}
    c_cfg = cards_map.get(card_last4) or {}
    fake_tx = {"raw_merchant": merchant, "amount_hkd": hkd, "category": cat, "channel": ch, "currency": currency}
    rc, miles, rnote = calc_rewards(fake_tx, c_cfg)

    # Check if this receipt is already in the ledger (same date ±1 day & amount within ±$1.00)
    dup_tx = None
    try:
        r_dt = datetime.date.fromisoformat(tx_date)
        for ex in db.get("transactions", []):
            if abs((r_dt - datetime.date.fromisoformat(ex["date"])).days) <= 1 and abs(float(ex.get("amount_hkd", 0)) - hkd) <= 1.0:
                dup_tx = {"date": ex["date"], "merchant": ex["clean_merchant"], "amount_hkd": ex["amount_hkd"], "card_last4": ex["card_last4"], "source": ex["source"]}
                break
    except Exception:
        pass

    conf_pct = min(99, 68 + total_score * 3)
    return {
        "doc_type": "receipt",
        "is_receipt": True,
        "score": total_score,
        "confidence_pct": conf_pct,
        "confidence_label": f"✅ 已確認為消費單據 Receipt（信心度 {conf_pct}%）",
        "reason": f"偵測到收據特徵（{', '.join(list(kw_matches)[:5]) or '價格及商戶格式'}），已自動抽出商戶、日期及總額！",
        "extracted": {
            "date": tx_date,
            "stmt_cycle": compute_stmt_cycle(tx_date, int(c_cfg.get("cutoff_day", 10 if card_last4 == "0001" else 1))),
            "merchant": clean_m,
            "raw_merchant": merchant,
            "currency": currency,
            "amount": best_amount,
            "amount_hkd": hkd,
            "card_last4": card_last4,
            "card_detected_on_slip": card_detected,
            "category": cat,
            "rc_earned": rc,
            "miles_earned": miles,
            "reward_note": rnote
        },
        "duplicate_match": dup_tx,
        "raw_text": full_txt
    }


def hourly_sync_worker():
    if os.environ.get("PENGUIN_DISABLE_GMAIL_BG") == "1":
        return
    while True:
        time.sleep(3600)
        try:
            n = sync_gmail_now(14)
            sys.stderr.write(f"[HourlyAutoSync] synced +{n} new emails\n")
        except Exception as e:
            sys.stderr.write(f"[HourlyAutoSync] err: {e}\n")


def get_public_url() -> str:
    if STATUS_FILE.exists():
        try:
            return json.loads(STATUS_FILE.read_text()).get("url", "")
        except Exception:
            pass
    return ""


def build_client_payload(db: dict) -> dict:
    pub = get_public_url()
    out = json.loads(json.dumps(db))
    out.get("settings", {}).pop("app_pin", None)
    out["webapp_url"] = (pub + "/webhook/apple_pay") if pub else ""
    out["hourly_trigger_active"] = True
    out["sheet_url"] = f"https://docs.google.com/spreadsheets/d/{GSHEET_ID}/edit"
    return out


class PenguinMobileHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write(f"[PenguinApp] {fmt % args}\n")

    def _send_json(self, code: int, obj: dict):
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _check_pin(self, db: dict) -> bool:
        expected = str(db.get("settings", {}).get("app_pin", "1098"))
        got = str(self.headers.get("X-Penguin-Pin", "")).strip()
        if got and hmac.compare_digest(got, expected):
            return True
        self._send_json(401, {"error": "WRONG_PIN"})
        return False

    def do_GET(self):
        clean_path = self.path.split("?", 1)[0]
        if clean_path in ("/apple-touch-icon.png", "/apple-touch-icon-precomposed.png"):
            ic_path = (APP_DIR / "penguins" / "apple_touch_icon.png")
            if not ic_path.is_file():
                ic_path = (STATIC_DIR / "penguins" / "apple_touch_icon.png")
            ic_bytes = ic_path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(ic_bytes)))
            self.end_headers()
            self.wfile.write(ic_bytes)
            return
        if clean_path.startswith("/penguins/"):
            rel = clean_path.lstrip("/")
            for base_dir in (APP_DIR, STATIC_DIR):
                target = (base_dir / rel).resolve()
                if str(target).startswith(str((base_dir / "penguins").resolve())) and target.is_file():
                    raw_b = target.read_bytes()
                    self.send_response(200)
                    self.send_header("Content-Type", "image/webp" if target.suffix == ".webp" else "image/png")
                    self.send_header("Cache-Control", "public, max-age=3600")
                    self.send_header("Content-Length", str(len(raw_b)))
                    self.end_headers()
                    self.wfile.write(raw_b)
                    return
            self._send_json(404, {"error": "Not found"})
            return
        if clean_path == "/health":
            self._send_json(200, {"ok": True})
            return
        # Local loopback-only direct preview (only when not forwarded through an external tunnel)
        is_local_req = self.client_address[0] in ("127.0.0.1", "::1") and not self.headers.get("CF-Connecting-IP") and not self.headers.get("X-Forwarded-For")
        if is_local_req and clean_path == "/initial_data.js" and INIT_JS.is_file():
            js_b = INIT_JS.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(js_b)))
            self.end_headers()
            self.wfile.write(js_b)
            return
        if is_local_req and clean_path in ("/preview", "/preview.html") and PREVIEW_HTML.is_file():
            p_bytes = PREVIEW_HTML.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(p_bytes)))
            self.end_headers()
            self.wfile.write(p_bytes)
            return
        # Serve Index.html shell (contains ZERO transaction data until PIN verified via /api/payload!)
        html_bytes = INDEX_HTML.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(html_bytes)))
        self.end_headers()
        self.wfile.write(html_bytes)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        try:
            body = json.loads(raw)
        except Exception:
            self._send_json(400, {"error": "Invalid JSON"})
            return

        # Unauthenticated PIN-independent Apple Pay Webhook (guarded by 144-bit apple_pay_webhook_key!)
        if self.path.startswith("/webhook/apple_pay") or body.get("action") == "apple_pay":
            with DB_LOCK:
                db = load_db()
                expected_key = str(db.get("settings", {}).get("apple_pay_webhook_key", ""))
                if not expected_key or not hmac.compare_digest(str(body.get("key", "")), expected_key):
                    self._send_json(401, {"ok": False, "error": "Invalid webhook key"})
                    return
                amt_str = str(body.get("amount", "0")).replace(",", "")
                m_num = re.search(r"-?\d+(?:\.\d+)?", amt_str)
                amt = float(m_num.group(0)) if m_num else 0.0
                if not amt:
                    self._send_json(400, {"ok": False, "error": "Zero amount"})
                    return
                cm = re.search(r"(HKD|HK\$|USD|US\$|JPY|EUR|GBP|AUD)", amt_str, re.I)
                curr = str(body.get("currency") or (cm.group(1) if cm else "HKD")).upper().replace("HK$", "HKD").replace("US$", "USD")
                card = re.sub(r"\D", "", str(body.get("card") or body.get("card_last4") or "0001"))[-4:] or "0001"
                merch = str(body.get("merchant") or "Apple Pay 實體店簽賬").strip()
                now_dt = datetime.datetime.now()
                clean, ch, cat, is_sub, _ = clean_and_categorize(merch, db.get("rules", []), preset_ch="Apple Pay 拍卡")
                hkd = round(amt * FX.get(curr, 1.0), 2)
                cards_map = {str(c["last4"]): c for c in db.get("cards", [])}
                c_cfg = cards_map.get(card) or {}
                d_iso = now_dt.strftime("%Y-%m-%d")
                tx = {
                    "id": f"ap_{int(time.time()*1000)}",
                    "timestamp_hkt": now_dt.strftime("%Y-%m-%d %H:%M:%S"),
                    "date": d_iso,
                    "month": now_dt.strftime("%Y-%m"),
                    "stmt_cycle": compute_stmt_cycle(d_iso, int(c_cfg.get("cutoff_day", 10 if card == "0001" else 1))),
                    "bank": "HSBC",
                    "card_last4": card,
                    "clean_merchant": clean,
                    "raw_merchant": merch,
                    "channel": ch,
                    "currency": curr,
                    "amount": amt,
                    "amount_hkd": hkd,
                    "category": cat,
                    "is_subscription": is_sub,
                    "status": "已入帳",
                    "source": "📱 Apple Pay 自動捷徑",
                    "note": ""
                }
                cards_map = {str(c["last4"]): c for c in db.get("cards", [])}
                tx["rc_earned"], tx["miles_earned"], tx["reward_note"] = calc_rewards(tx, cards_map.get(card))
                db["transactions"].append(tx)
                save_db(db, push_sheet=True)
            self._send_json(200, {"ok": True, "praise": f"🐧 記好咗 {merch} HK${hkd:.0f} (+{tx['miles_earned']}里)！超叻叻 💮", "transaction": tx})
            return

        with DB_LOCK:
            db = load_db()
            if not self._check_pin(db):
                return

        if self.path == "/api/payload":
            with DB_LOCK:
                self._send_json(200, build_client_payload(load_db()))
            return

        if self.path == "/api/sync":
            added = sync_gmail_now(int(body.get("days", 14)))
            with DB_LOCK:
                self._send_json(200, {"ok": True, "added": added, "payload": build_client_payload(load_db())})
            return

        if self.path == "/api/manual":
            with DB_LOCK:
                db = load_db()
                curr = str(body.get("currency", "HKD")).upper()
                amt = float(body.get("amount", 0))
                hkd = round(amt * FX.get(curr, 1.0), 2)
                merch = str(body.get("raw_merchant", "實體店簽賬")).strip()
                card = str(body.get("card_last4", "0001"))
                clean, ch, cat, is_sub, _ = clean_and_categorize(merch, db.get("rules", []), preset_cat=body.get("category", ""), preset_ch=body.get("channel", "Apple Pay / 實體拍卡"))
                d_str = str(body.get("date") or datetime.date.today().isoformat())
                cards_map = {str(c["last4"]): c for c in db.get("cards", [])}
                c_cfg = cards_map.get(card) or {}
                tx = {
                    "id": f"mn_{int(time.time()*1000)}",
                    "timestamp_hkt": f"{d_str} 12:00:00",
                    "date": d_str,
                    "month": d_str[:7],
                    "stmt_cycle": compute_stmt_cycle(d_str, int(c_cfg.get("cutoff_day", 10 if card == "0001" else 1))),
                    "bank": "HSBC",
                    "card_last4": card,
                    "clean_merchant": clean,
                    "raw_merchant": merch,
                    "channel": ch,
                    "currency": curr,
                    "amount": amt,
                    "amount_hkd": hkd,
                    "category": cat,
                    "is_subscription": is_sub,
                    "status": "已入帳",
                    "source": body.get("source", "➕ 手動補記拍卡"),
                    "note": body.get("note", "")
                }
                cards_map = {str(c["last4"]): c for c in db.get("cards", [])}
                tx["rc_earned"], tx["miles_earned"], tx["reward_note"] = calc_rewards(tx, cards_map.get(card))
                db["transactions"].append(tx)
                save_db(db, push_sheet=True)
                self._send_json(200, build_client_payload(db))
            return

        if self.path == "/api/categorize":
            with DB_LOCK:
                db = load_db()
                tx_id = body.get("txId")
                new_cat = body.get("newCat")
                target_raw = ""
                for t in db["transactions"]:
                    if t["id"] == tx_id:
                        t["category"] = new_cat
                        target_raw = t["raw_merchant"]
                if body.get("remember") and target_raw:
                    pat = re.sub(r"\d{4,}", "", target_raw).strip()[:24]
                    if pat:
                        db.setdefault("rules", []).append({"pattern": pat, "category": new_cat})
                        for t in db["transactions"]:
                            if pat.upper() in t["raw_merchant"].upper():
                                t["category"] = new_cat
                save_db(db, push_sheet=True)
                self._send_json(200, build_client_payload(db))
            return

        if self.path == "/api/reconcile":
            with DB_LOCK:
                db = load_db()
                card = str(body.get("card_last4", "0001"))
                rows = body.get("rows", [])
                cards_map = {str(c["last4"]): c for c in db.get("cards", [])}
                used = set()
                added, settled, skipped = 0, 0, 0
                for r in rows:
                    r_date = str(r.get("date", ""))
                    r_amt = float(r.get("amount", 0))
                    r_merch = str(r.get("merchant", "")).strip()
                    if not r_date or not r_amt or not r_merch:
                        continue
                    r_dt = datetime.date.fromisoformat(r_date)
                    hit = False
                    for ex in db["transactions"]:
                        if ex["id"] in used or str(ex["card_last4"]) != card:
                            continue
                        ex_dt = datetime.date.fromisoformat(ex["date"])
                        diff = abs((r_dt - ex_dt).days)
                        if diff <= 2 and abs(float(ex["amount_hkd"]) - r_amt) <= 0.6:
                            used.add(ex["id"]); skipped += 1; hit = True; break
                        if diff <= 2 and "Pending" in str(ex.get("status", "")) and re.search(r"UBER|UBR ", ex["raw_merchant"], re.I) and re.search(r"UBER|UBR ", r_merch, re.I):
                            used.add(ex["id"]); settled += 1; hit = True
                            ex["amount"] = r_amt; ex["amount_hkd"] = r_amt; ex["status"] = "已對數結算"
                            ex["rc_earned"], ex["miles_earned"], ex["reward_note"] = calc_rewards(ex, cards_map.get(card))
                            break
                    if not hit:
                        clean, ch, cat, is_sub, _ = clean_and_categorize(r_merch, db.get("rules", []), preset_ch="商戶退款 (Refund)" if r_amt < 0 else "")
                        c_cfg = cards_map.get(card) or {}
                        tx = {
                            "id": "st_" + hashlib.sha1(f"{card}|{r_date}|{r_merch}|{r_amt:.2f}".encode()).hexdigest()[:14],
                            "timestamp_hkt": f"{r_date} 12:00:00",
                            "date": r_date,
                            "month": r_date[:7],
                            "stmt_cycle": compute_stmt_cycle(r_date, int(c_cfg.get("cutoff_day", 10 if card == "0001" else 1))),
                            "bank": "HSBC",
                            "card_last4": card,
                            "clean_merchant": clean,
                            "raw_merchant": r_merch,
                            "channel": ch,
                            "currency": "HKD",
                            "amount": r_amt,
                            "amount_hkd": r_amt,
                            "category": cat,
                            "is_subscription": is_sub,
                            "status": "已退款" if r_amt < 0 else "月結單已核對",
                            "source": "📄 月結單補漏對數",
                            "note": ""
                        }
                        tx["rc_earned"], tx["miles_earned"], tx["reward_note"] = calc_rewards(tx, cards_map.get(card))
                        db["transactions"].append(tx)
                        added += 1
                save_db(db, push_sheet=True)
                self._send_json(200, {"ok": True, "added": added, "settledPending": settled, "skippedDuplicates": skipped, "payload": build_client_payload(db)})
            return

        if self.path == "/api/ocr":
            img_b64 = str(body.get("image_base64", ""))
            lines_in = body.get("lines")
            if img_b64:
                if "," in img_b64:
                    hdr_part, img_b64 = img_b64.split(",", 1)
                    ext = ".png" if "png" in hdr_part.lower() else ".jpg"
                else:
                    ext = ".jpg"
                try:
                    img_bytes = base64.b64decode(img_b64)
                except Exception:
                    self._send_json(400, {"ok": False, "error": "INVALID_BASE64"})
                    return
                ocr_res = run_vision_ocr_on_bytes(img_bytes, suffix=ext)
                if not ocr_res.get("ok"):
                    self._send_json(500, ocr_res)
                    return
                ocr_lines = ocr_res.get("lines", [])
            elif isinstance(lines_in, list):
                ocr_lines = [str(x) for x in lines_in]
            else:
                self._send_json(400, {"ok": False, "error": "NO_IMAGE_OR_LINES"})
                return
            with DB_LOCK:
                db = load_db()
                analysis = classify_and_extract_ocr(ocr_lines, db)
            analysis["ok"] = True
            analysis["engine"] = "Apple Vision Neural OCR (中/英/日)" if img_b64 else "Browser OCR"
            self._send_json(200, analysis)
            return

        if self.path == "/api/settings":
            with DB_LOCK:
                db = load_db()
                if "settings" in body:
                    db["settings"].update(body["settings"])
                if "cards" in body:
                    old_map = {str(c["last4"]): c for c in db.get("cards", [])}
                    merged_cards = []
                    for nc in body["cards"]:
                        prev = dict(old_map.get(str(nc.get("last4")), {}))
                        prev.update(nc)
                        merged_cards.append(prev)
                    db["cards"] = merged_cards
                    cards_map = {str(c["last4"]): c for c in db["cards"]}
                    for t in db["transactions"]:
                        c_cfg = cards_map.get(str(t["card_last4"])) or {}
                        t["stmt_cycle"] = compute_stmt_cycle(t["date"], int(c_cfg.get("cutoff_day", 10 if str(t["card_last4"]) == "0001" else 1)))
                        t["rc_earned"], t["miles_earned"], t["reward_note"] = calc_rewards(t, c_cfg)
                save_db(db, push_sheet=True)
                self._send_json(200, build_client_payload(db))
            return

        self._send_json(404, {"error": "Unknown route"})


if __name__ == "__main__":
    load_db()
    threading.Thread(target=hourly_sync_worker, daemon=True).start()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), PenguinMobileHandler)
    print(f"Penguin Mobile Server running on http://127.0.0.1:{PORT}", flush=True)
    srv.serve_forever()
