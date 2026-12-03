#!/usr/bin/env python3
"""네이버 블로그 공개 RSS로 data.json의 채널별 최신 글·오늘 발행 수를 갱신한다.

로그인 없이 공개 RSS(`rss.blog.naver.com/<아이디>.xml`)만 읽는다.

- `rss` 값이 있는 채널만 조회한다. 아직 블로그가 없는 채널(`rss: null`)은 건너뛴다.
- RSS가 비어 있는 초기화 채널(`state: "initializing"`)은 상태 라벨 그대로 발행 0편으로 정리한다.
- 개설 직후처럼 글이 0편인 운영 채널은 `오늘 0편`으로 정리한다.
- 대기 원고(`pending`)·일정(`schedule`)·채널 이름/색은 이 스크립트가 건드리지 않는다.
- `pickle_line_manual` 값이 있으면 히어로 문구는 그 문구를 쓴다.

사용:
    python3 scripts/refresh_from_rss.py [--dry-run] [--today YYYY-MM-DD]
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data.json"
LATEST_COUNT = 5


def fetch_items(blog_id: str):
    url = f"https://rss.blog.naver.com/{blog_id}.xml"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (doyun-office)"})
    with urllib.request.urlopen(req, timeout=30) as res:
        raw = res.read()
    root = ET.fromstring(raw)
    items = []
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").split("?")[0].strip()
        pub = it.findtext("pubDate")
        when = parsedate_to_datetime(pub).astimezone(KST) if pub else None
        if when is None or not link:
            continue
        items.append({"title": title, "url": link, "when": when})
    items.sort(key=lambda x: x["when"], reverse=True)
    return items


def hero_line(channels, today: datetime) -> str:
    live = [c for c in channels if (c.get("state") or "live") == "live"]
    init = [c for c in channels if c.get("state") == "initializing"]
    prep = [c for c in channels if c.get("state") == "prep"]

    today_parts = [f"{c['name']} {c.get('today_count', 0)}편" for c in live if c.get("today_count")]
    total_pending = sum(len(c.get("pending") or []) for c in channels)
    whens = [p.get("when") for c in channels for p in (c.get("pending") or []) if p.get("when")]
    next_when = min(whens) if whens else ""

    if today_parts:
        head = "오늘 " + "·".join(today_parts) + " 발행 완료!"
    else:
        head = "오늘은 아직 발행 전이에요."

    body = f"{next_when} 대기 원고 {total_pending}편 준비됐고, " if total_pending else ""
    notes = []
    if init:
        notes.append("·".join(c["name"] for c in init) + "은 초기화 중")
    if prep:
        notes.append("·".join(c["name"] for c in prep) + "은 블로그 개설 준비 중")
    if len(notes) == 2:
        tail = f"{notes[0]}이고, {notes[1]}이에요."
    elif notes:
        tail = f"{notes[0]}이에요."
    else:
        tail = "다음 발행도 화이팅이에요!"
    return f"{head} {body}{tail}".replace("  ", " ").strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 미리보기")
    ap.add_argument("--today", help="기준 날짜 (YYYY-MM-DD). 기본: 오늘")
    args = ap.parse_args()

    data = json.loads(DATA.read_text(encoding="utf-8"))
    today = (
        datetime.strptime(args.today, "%Y-%m-%d").replace(tzinfo=KST)
        if args.today
        else datetime.now(KST)
    )
    data["today"] = today.strftime("%Y-%m-%d")

    for ch in data.get("channels", []):
        name = ch.get("name") or ch.get("id") or "?"
        blog_id = ch.get("rss")
        if not blog_id or ch.get("state") == "prep":
            print(f"[skip] {name}: RSS 미연결 (블로그 개설 전)")
            continue
        try:
            items = fetch_items(blog_id)
        except Exception as exc:  # noqa: BLE001
            print(f"[skip] {name} ({blog_id}): {exc}", file=sys.stderr)
            continue

        if not items:
            # 글이 아직 없는 채널: 초기화 중이면 상태 라벨, 그 외(신규 개설)는 '오늘 0편'.
            ch["today_count"] = 0
            ch["posts"] = []
            if ch.get("state") == "initializing":
                ch["post_label"] = ch.get("state_label") or "초기화 중"
                print(f"{name}: RSS 비어 있음 (초기화 중) → 발행 0편")
            else:
                ch["post_label"] = "오늘 0편"
                print(f"{name}: RSS 비어 있음 → 오늘 0편")
            ch["pending_count"] = len(ch.get("pending") or [])
            continue

        today_items = [i for i in items if i["when"].date() == today.date()]
        ch["state"] = "live"
        ch["today_count"] = len(today_items)
        ch["post_label"] = f"오늘 {len(today_items)}편"
        ch["posts"] = [
            {
                "date": i["when"].strftime("%Y-%m-%d"),
                "time": i["when"].strftime("%H:%M"),
                "title": i["title"],
                "url": i["url"],
            }
            for i in today_items
        ]
        ch["pending_count"] = len(ch.get("pending") or [])
        print(f"{name}: 오늘 {len(today_items)}편 · 최신 {items[0]['when']:%m-%d %H:%M}")

    for ch in data.get("channels", []):
        if ch.get("state") != "prep":
            ch["pending_count"] = len(ch.get("pending") or [])

    data["pickle_line"] = data.get("pickle_line_manual") or hero_line(data["channels"], today)
    data["generated_at"] = datetime.now(KST).replace(microsecond=0).isoformat()

    out = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if args.dry_run:
        print(out)
    else:
        DATA.write_text(out, encoding="utf-8")
        print(f"saved {DATA}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
