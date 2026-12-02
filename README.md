# 도윤 오피스 · Doyun Office

김도윤 님 전용 모바일 대시보드. 이슈킷 IssueKit · 팝킷 PopKit의 오늘 발행 수와 최신 글,
Google Drive에 준비된 대기 원고, 다가오는 운영 일정을 한 화면에서 봅니다.

- 주소: https://czkimdo1015.github.io/doyun-office/
- 홈 화면에 추가하면 앱처럼 전체 화면으로 열립니다.

## 구조

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 뼈대. `data.json`을 fetch 해서 렌더링 |
| `data.json` | **표시하는 모든 수치·글·일정.** 이 파일만 갱신해 푸시하면 대시보드가 바뀝니다 |
| `app.js` | 렌더링·토글·새로고침 로직 |
| `styles.css` | 디자인 (모바일 우선, 최대 폭 520px) |
| `manifest.json`, `sw.js` | PWA 설정과 오프라인 캐시 |
| `hero-pickle.png/.jpg` | 피끄리 캐릭터 일러스트 (원본 PNG, 화면용 JPG) |
| `icon-*.png`, `apple-touch-icon.png` | 홈 화면 아이콘 |
| `scripts/refresh_from_rss.py` | 네이버 블로그 RSS로 최신 글·오늘 발행 수를 `data.json`에 자동 반영 |

## data.json 갱신 방법

### 1) 블로그 글 자동 반영

```bash
python3 scripts/refresh_from_rss.py           # data.json 덮어쓰기
python3 scripts/refresh_from_rss.py --dry-run # 바뀔 내용만 미리 보기
```

네이버 로그인 없이 공개 RSS(`rss.blog.naver.com/<아이디>.xml`)만 읽습니다.

### 2) 대기 원고 · 일정 · 피끄리 한마디

`data.json`에서 직접 고칩니다.

- `channels[].pending` : `{ "name": "폴더 이름 풀어쓴 제목", "when": "12/01" }`
- `channels[].pending_count` : `pending` 개수와 맞추기
- `schedule` : `{ "date": "12/04", "time": "09:30", "label": "…" }` (`2027-01-04`처럼 연도가 바뀌면 연도까지)
- `pickle_line` : 히어로 말풍선 문구
- `generated_at` : 갱신 시각 (ISO 8601, +09:00)

수정 후 푸시하면 1~2분 안에 GitHub Pages에 반영됩니다.

## 배포

GitHub Pages — `main` 브랜치 루트(`/`)에서 제공. `.nojekyll`로 Jekyll 처리를 건너뜁니다.

## 표시하지 않는 것

전화번호, 생년월일, 계정 비밀번호, 개인 문서는 이 저장소에 넣지 않습니다.
공개된 블로그 정보와 블로그 운영 정보(대기 원고 폴더 이름, 운영 일정)만 담습니다.
