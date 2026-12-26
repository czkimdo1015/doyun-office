# 도윤 오피스 · Doyun Office

김도윤 님 전용 대시보드. **이슈킷 · 팝킷 · 라이프킷 · 필드픽 · 쇼비즈픽 · 옷도감 6개 채널**의 오늘 발행 시각과 편수,
애드포스트 수익 현황, 최신 글, 다가오는 운영 일정, 네이버 예약발행 목록을 한 화면에서 봅니다. 모바일은 한 줄 카드, PC는 2열 카드로 보입니다.

- 주소: https://czkimdo1015.github.io/doyun-office/
- 홈 화면에 추가하면 앱처럼 전체 화면으로 열립니다.

## 채널 구성

| # | 채널 | 주제 | 블로그 아이디 | 상태 |
| - | --- | --- | --- | --- |
| 1 | 이슈킷 IssueKit | 방송·연예 이슈 | `doyykim` | 운영 중 |
| 2 | 팝킷 PopKit | 셀럽 패션·뷰티 | `doyy_k_` | 운영 중 |
| 3 | 라이프킷 LifeKit | 생활·트렌드 이슈 | `bong_life` | 운영 중 |
| 4 | 필드픽 FieldPick | 스포츠 핫이슈 | `sssssun_1004` | 운영 중 |
| 5 | 쇼비즈픽 ShowbizPick | 방송·드라마·스타 | `opallove1004` | 운영 중 |
| 6 | 옷도감 Otdogam | 여성 스타 패션 아이템 | `hdi_doy_k` | 운영 중 |

## 구조

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 뼈대. `data.json`을 fetch 해서 렌더링 |
| `data.json` | **표시하는 모든 수치·글·일정.** 이 파일만 갱신해 푸시하면 대시보드가 바뀝니다 |
| `app.js` | 렌더링·토글·새로고침·오늘 방문자 수 조회 로직 |
| `styles.css` | 디자인 (모바일 우선, 680px에서 KPI 4열, 940px에서 히어로 가로 배치·채널 2열). 채널 색상은 `data-accent`(green·pink·wood·blue·violet·wine) |
| `manifest.json`, `sw.js` | PWA 설정과 오프라인 캐시 (캐시 버전은 배포 때마다 올립니다) |
| `hero-pickle.png/.jpg` | 피끄리 캐릭터 일러스트 (원본 PNG, 화면용 JPG) |
| `icon-*.png`, `apple-touch-icon.png` | 홈 화면 아이콘 |
| `scripts/refresh_from_rss.py` | 네이버 블로그 RSS로 채널별 최신 글·오늘 발행 수를 `data.json`에 자동 반영 |

## data.json 갱신 방법

### 1) 블로그 글 자동 반영

```bash
python3 scripts/refresh_from_rss.py           # data.json 덮어쓰기
python3 scripts/refresh_from_rss.py --dry-run # 바뀔 내용만 미리 보기
```

네이버 로그인 없이 공개 RSS(`rss.blog.naver.com/<아이디>.xml`)만 읽습니다.
카드의 `오늘 방문 N명`은 cors.dev 프록시로 `m.blog.naver.com/<아이디>` 공개 HTML의 `dayVisitorCount`(오늘 방문자)만 읽어 표시하며, 누적 방문자는 표시하지 않습니다.
`rss` 값이 없는 채널(블로그 개설 전)은 건너뛰고, RSS가 비어 있는 초기화 채널은 발행 0편으로 정리합니다.

### 2) 일정 · 피끄리 한마디

`data.json`에서 직접 고칩니다.

- `channels[].rss` : RSS로 조회할 네이버 블로그 아이디. 블로그가 없으면 `null`
- `channels[].state` : `live`(운영 중) · `initializing`(초기화 중) · `prep`(개설 준비)
- `channels[].state_note` : 카드 안에 보여 줄 상태 설명
- `channels[].posts` : 오늘 발행된 글 `[{ "date": "2026-12-17", "time": "08:58", "title": "…", "url": "…" }]` (늦은 시각부터)
- `schedule` : `{ "date": "12/22", "time": "09:00", "label": "…" }` (`2027-06-06`처럼 연도가 바뀌면 연도까지)
- `adpost` : 애드포스트 수익 현황 `{ "latestDate": "2026-12-26", "month": "2026-12", "updatedAt": "2026-12-27T08:23:36+09:00", "source": "애드포스트_수익현황.xlsx", "note": "…", "total": { "yesterday": 4134, "month": 317135, "cumulative": 317135 }, "accounts": { "<블로그 아이디>": { "status": "승인"|"승인 전", "yesterday": 3435, "month": 315089, "cumulative": 315089 } } }` — 상단 KPI '수익 총합' 카드와 채널 카드의 어제·월 누적 수익에 표시하며, 승인 전 계정은 회색 `승인 전` 칩으로 보입니다. 매일 09:10 `💰 도윤 오피스 애드포스트 수익 자동 업데이트`가 이 필드를 갱신합니다
- `scheduledPosts` : 네이버 예약발행 목록 `{ "date": "2026-12-25", "updatedAt": "2026-12-25 01:25", "note": "…", "total": 25, "counts": { "<블로그 아이디>": 8, … }, "checks": ["…"], "items": [{ "time": "07:10", "account": "필드픽", "key": "sssssun_1004", "title": "…" }] }` (시간순, 지난 시각은 흐리게·다음 예약 1건은 강조). 페이지가 실시간 RSS를 받아 오면 같은 제목의 발행 글이 `date` 이후 날짜로 올라온 항목은 목록·건수·채널 칩에서 자동으로 빠지고, 전부 발행되면 빈 상태 문구를 보여 줍니다
- `pickle_line` : 히어로 말풍선 문구 (`pickle_line_manual`이 있으면 스크립트가 그 문구를 씁니다)
- `generated_at` : 갱신 시각 (ISO 8601, +09:00)

수정 후 푸시하면 1~2분 안에 GitHub Pages에 반영됩니다.

## 배포

GitHub Pages — `main` 브랜치 루트(`/`)에서 제공. `.nojekyll`로 Jekyll 처리를 건너뜁니다.

## 표시하지 않는 것

전화번호, 생년월일, 계정 비밀번호, Google Drive 폴더 ID, 원고 본문은 이 저장소에 넣지 않습니다.
공개된 블로그 정보와 블로그 운영 정보(글 제목·발행 시각, 운영 일정)만 담습니다.
