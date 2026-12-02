#!/usr/bin/env python3
"""네이버 블로그 공개 RSS로 data.json의 최신 글·오늘 발행 수를 갱신한다.

로그인 없이 공개 RSS만 사용한다. 대기 원고(pending), 일정(schedule),
피끄리 한마디 등 나머지 필드는 그대로 둔다.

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
        if when is None:
            continue
        items.append({"title": title, "url": link, "when": when})
    items.sort(key=lambda x: x["when"], reverse=True)
    return items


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
        blog_id = ch.get("id")
        if not blog_id:
            continue
        try:
            items = fetch_items(blog_id)
        except Exception as exc:  # noqa: BLE001
            print(f"[skip] {blog_id}: {exc}", file=sys.stderr)
            continue
        if not items:
            print(f"[skip] {blog_id}: RSS 항목 없음", file=sys.stderr)
            continue

        today_items = [i for i in items if i["when"].date() == today.date()]
        ch["today_count"] = len(today_items)
        ch["post_label"] = f"오늘 {len(today_items)}편"
        ch["posts"] = [
            {"time": i["when"].strftime("%H:%M"), "title": i["title"], "url": i["url"]}
            for i in items[:LATEST_COUNT]
        ]
        ch["pending_count"] = len(ch.get("pending", []))
        print(f"{ch.get('name', blog_id)}: 오늘 {len(today_items)}편 · 최신 {items[0]['when']:%m-%d %H:%M}")

    data["generated_at"] = datetime.now(KST).replace(microsecond=0).isoformat()

    dog = next((c for c in data.get("channels", []) if c.get("id") == "doyykim"), None)
    pop = next((c for c in data.get("channels", []) if c.get("id") == "doyy_k_"), None)
    if dog and pop:
        tomorrow_label = (today + timedelta(days=1)).strftime("%m/%d")
        today_label = today.strftime("%m/%d")
        tomorrow = [p for c in (dog, pop) for p in c.get("pending", []) if p.get("when") == tomorrow_label]
        today_left = [p for c in (dog, pop) for p in c.get("pending", []) if p.get("when") == today_label]
        data["pickle_line"] = (
            f"이슈킷 {dog.get('today_count', 0)}건·팝킷 {pop.get('today_count', 0)}건 발행 완료! "
            f"오늘 아직 {len(today_left)}편 남았고, {tomorrow_label} 대기 원고 {len(tomorrow)}편 준비됐어요."
        )

    out = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if args.dry_run:
        print(out)
    else:
        DATA.write_text(out, encoding="utf-8")
        print(f"saved {DATA}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
