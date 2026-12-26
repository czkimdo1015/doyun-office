(() => {
  const $ = (sel, root = document) => root.querySelector(sel);

  const state = { data: null, visitors: {}, schedFilter: "all" };

  /* ---------- helpers ---------- */
  const p2 = (n) => String(n).padStart(2, "0");

  // 시각 표시는 어느 기기 시간대에서 열어도 항상 KST(Asia/Seoul) 기준으로 맞춘다
  const fmtTime = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return kstTimeStr(d);
  };

  const fmtFull = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    const [y, m, day] = kstDateStr(d).split("-");
    return `${y}-${m}-${day} ${kstTimeStr(d)}`;
  };

  // "2026-12-18" 같은 달력 날짜는 시간대 변환 없이 그대로 월/일로 자른다
  const mmdd = (iso) => {
    const s = String(iso ?? "").trim();
    const ym = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (ym) return `${Number(ym[2])}/${Number(ym[3])}`;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    const [, m, day] = kstDateStr(d).split("-");
    return `${Number(m)}/${Number(day)}`;
  };

  // "12/03" | "2027-01-04" -> 해당 달력 날짜의 UTC 자정 Date (기기 시간대와 무관하게 날짜 차이만 계산)
  const parseWhen = (str, baseISO) => {
    if (!str) return null;
    const s = String(str).trim();
    const ym = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (ym) return new Date(Date.UTC(Number(ym[1]), Number(ym[2]) - 1, Number(ym[3])));
    const m = /^(\d{1,2})\/(\d{1,2})$/.exec(s);
    if (!m) return null;
    const base = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(baseISO || "").trim());
    const now = new Date();
    const baseYear = base ? Number(base[1]) : now.getUTCFullYear();
    const baseMs = base
      ? Date.UTC(baseYear, Number(base[2]) - 1, Number(base[3]))
      : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    let d = new Date(Date.UTC(baseYear, Number(m[1]) - 1, Number(m[2])));
    if (d.getTime() - baseMs < -86400000 * 180) {
      d = new Date(Date.UTC(baseYear + 1, Number(m[1]) - 1, Number(m[2])));
    }
    return d;
  };

  const dday = (str, baseISO) => {
    const d = parseWhen(str, baseISO);
    if (!d) return "";
    const b = parseWhen(String(baseISO || "").slice(0, 10), null);
    if (!b) return "";
    const diff = Math.round((d - b) / 86400000);
    if (diff === 0) return "오늘";
    if (diff === 1) return "내일";
    if (diff > 1) return `D-${diff}`;
    return `${-diff}일 전`;
  };

  const el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );

  const CHEV = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>`;

  const sum = (list, key) => list.reduce((s, x) => s + (Number(x[key]) || 0), 0);
  const isLive = (ch) => (ch.state || "live") === "live";

  // 채널의 오늘 발행 시각 목록 (늦은 시각부터)
  const postTimes = (ch) =>
    (Array.isArray(ch.posts) ? ch.posts : [])
      .map((p) => String(p?.time || "").trim())
      .filter(Boolean)
      .sort((a, b) => b.localeCompare(a));

  // 게시물 시각(YYYY-MM-DD + HH:MM, KST)을 밀리초 타임스탬프로 변환
  const postMs = (p, today) => {
    const t = String(p?.time || "").trim();
    const m = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (!m) return null;
    const raw = String(p?.date || "").trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return null;
    const ms = new Date(`${date}T${m[1].padStart(2, "0")}:${m[2]}:00+09:00`).getTime();
    return Number.isNaN(ms) ? null : ms;
  };

  // 채널에서 가장 최근에 발행한 글의 타임스탬프(ms)
  const latestPostMs = (ch, today) => {
    let best = null;
    for (const p of Array.isArray(ch.posts) ? ch.posts : []) {
      const ms = postMs(p, today);
      if (ms != null && (best == null || ms > best)) best = ms;
    }
    return best;
  };

  // 경과 시간: 1분 미만 '방금 전', 60분 미만 'N분 전', 60분부터 'N시간 전'
  const fmtAgo = (ms, now = Date.now()) => {
    if (ms == null) return null;
    const diffMin = Math.max(0, Math.floor((now - ms) / 60000));
    if (diffMin < 1) return "방금 전";
    if (diffMin < 60) return `${diffMin}분 전`;
    return `${Math.floor(diffMin / 60)}시간 전`;
  };

  // 화면에 그려진 '최신 글' 경과 시간 텍스트만 주기적으로 갱신
  const tickRelativeTimes = (now = Date.now()) => {
    document.querySelectorAll(".time-mini[data-latest-ms]").forEach((node) => {
      const raw = node.dataset.latestMs;
      if (!raw) return;
      const ms = Number(raw);
      if (!Number.isFinite(ms)) return;
      const text = fmtAgo(ms, now);
      if (text && node.textContent !== text) node.textContent = text;
    });
  };

  /* ---------- 오늘 방문자 수 ---------- */
  // 네이버 모바일 블로그 공개 HTML에 들어 있는 dayVisitorCount(오늘 방문자)만 읽는다 (비로그인 공개 페이지)
  const visitorKey = (ch) => ch.rss || ch.id || "";

  const parseTodayVisitor = (html) => {
    const m = /\\*"dayVisitorCount\\*"\s*:\s*\\*"?([\d,]+)/.exec(String(html || ""));
    if (!m) return null;
    const n = Number(m[1].replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  };

  const fmtNum = (n) => Number(n).toLocaleString("ko-KR");

  const visitorInfo = (key) => {
    const v = state.visitors[key];
    const todayStr = kstDateStr(new Date());
    if (v && Number.isFinite(v.today) && v.date === todayStr) return { today: v.today };
    if (v && v.failed && v.date === todayStr) return { failed: true };
    return {};
  };

  const visitorText = (key) => {
    const info = visitorInfo(key);
    if (Number.isFinite(info.today)) return `오늘 방문 <b>${fmtNum(info.today)}명</b>`;
    if (info.failed) return "오늘 방문 <b>—</b>";
    return "오늘 방문 확인 중…";
  };

  const visitorChip = (ch) => {
    const key = visitorKey(ch);
    const info = visitorInfo(key);
    const cls = Number.isFinite(info.today) ? "" : info.failed ? " failed" : " pending";
    return `<span class="visitor-chip${cls}" data-visitor-key="${esc(key)}">${visitorText(key)}</span>`;
  };

  const applyVisitors = () => {
    document.querySelectorAll(".visitor-chip[data-visitor-key]").forEach((node) => {
      const key = node.dataset.visitorKey || "";
      const info = visitorInfo(key);
      const ok = Number.isFinite(info.today);
      node.classList.toggle("pending", !ok && !info.failed);
      node.classList.toggle("failed", !ok && !!info.failed);
      node.innerHTML = visitorText(key);
    });
  };

  /* ---------- 애드포스트 수익 ---------- */
  const wonText = (n) => {
    if (n == null || n === "" || !Number.isFinite(Number(n))) return "—";
    return `${fmtNum(Number(n))}원`;
  };

  const adpostMonthLabel = (ap) => {
    const m = /^(\d{4})-(\d{2})/.exec(String(ap?.month || ap?.latestDate || ""));
    return m ? `${Number(m[2])}월` : "이번 달";
  };

  const adpostAccount = (d, ch) => {
    const accounts = d?.adpost?.accounts;
    if (!accounts || typeof accounts !== "object") return null;
    for (const k of [ch?.rss, ch?.id]) {
      if (k && accounts[k]) return accounts[k];
    }
    return null;
  };

  // 상단 KPI: 6개 계정 애드포스트 수익 총합
  const adpostKpi = (d) => {
    const ap = d.adpost && typeof d.adpost === "object" ? d.adpost : null;
    if (!ap) return { cls: "wood", label: "수익 총합", value: "—", sub: "수익 데이터 없음" };
    const t = ap.total || {};
    const monthLabel = adpostMonthLabel(ap);
    const parts = [];
    if (t.month != null) parts.push(`${monthLabel} 누적 ${wonText(t.month)}`);
    if (t.cumulative != null && t.cumulative !== t.month) parts.push(`전체 ${wonText(t.cumulative)}`);
    return {
      cls: "wood",
      label: ap.latestDate ? `수익 총합 (${mmdd(ap.latestDate)})` : "수익 총합",
      value: t.yesterday != null ? `${fmtNum(Number(t.yesterday))}<small>원</small>` : "—",
      sub: parts.join(" · ") || "—",
      title: [ap.source, ap.updatedAt ? `업데이트 ${fmtFull(ap.updatedAt)}` : "", ap.note]
        .filter(Boolean)
        .join(" · "),
    };
  };

  /* ---------- render ---------- */
  function renderKPIs(d) {
    const box = $("#kpis");
    box.innerHTML = "";

    const channels = d.channels || [];
    const totalToday = sum(channels, "today_count");
    const byState = channels.reduce((m, c) => {
      const k = c.state || "live";
      m[k] = (m[k] || 0) + 1;
      return m;
    }, {});
    const stateParts = [];
    if (byState.live) stateParts.push(`운영 ${byState.live}`);
    if (byState.initializing) stateParts.push(`초기화 ${byState.initializing}`);
    if (byState.prep) stateParts.push(`준비 ${byState.prep}`);

    const activeToday = channels
      .filter((c) => (c.today_count || 0) > 0)
      .sort((a, b) => (b.today_count || 0) - (a.today_count || 0))
      .map((c) => `${c.name} ${c.today_count}`);
    const todaySub = activeToday.length ? activeToday.slice(0, 2).join(" · ") : "아직 발행 전";

    const schedule = (d.schedule || [])
      .slice()
      .sort((a, b) => (parseWhen(a.date, d.today)?.getTime() || 0) - (parseWhen(b.date, d.today)?.getTime() || 0));
    const next = schedule[0];

    const items = [
      {
        cls: "",
        label: "운영 채널",
        value: `${channels.length}<small>개</small>`,
        sub: stateParts.join(" · ") || "—",
      },
      {
        cls: "green",
        label: "오늘 발행",
        value: `${totalToday}<small>편</small>`,
        sub: todaySub,
      },
      adpostKpi(d),
      {
        cls: "",
        label: "다음 일정",
        value: `${next ? esc(dday(next.date, d.today)) : "—"}`,
        sub: next ? esc(next.label) : "등록된 일정 없음",
      },
    ];

    for (const it of items) {
      const card = el("div", `kpi ${it.cls}`);
      if (it.title) card.title = it.title;
      card.append(el("div", "label", esc(it.label)), el("div", "value", it.value), el("div", "sub", it.sub));
      box.append(card);
    }

    $("#todayNote").textContent = `${mmdd(d.today)} 기준 · 오늘 총 ${totalToday}편 발행`;
  }

  function postsHTML(ch) {
    const list = ch.posts || [];
    if (!list.length) return "";
    return list
      .map(
        (p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">
          <span class="time">${esc(p.time)}</span>
          <span class="post-title">${esc(p.title)}</span></a></li>`
      )
      .join("");
  }

  function channelCard(ch, d) {
    const accent = ch.accent || "green";
    const card = el("article", "card");
    card.dataset.accent = accent;
    card.dataset.id = ch.id || "";

    const todayCount = ch.today_count || 0;
    const failed = !!ch.refresh_failed;
    const label = failed ? "확인 실패" : isLive(ch) ? `오늘 ${todayCount}편` : ch.state_label || "준비 중";
    const handleText = ch.handle || ch.handle_label || "블로그 주소 준비 중";
    const times = postTimes(ch);
    const latestMs = latestPostMs(ch, d.today);
    const latestAgo = latestMs != null ? fmtAgo(latestMs) : null;

    const timesRow = times.length
      ? `<span class="time-chips">${times.map((t) => `<span class="time-chip">${esc(t)}</span>`).join("")}</span>`
      : `<span class="times-empty">${
          failed ? "응답 없음" : isLive(ch) ? "오늘 발행 전" : esc(ch.state_note || ch.theme || "")
        }</span>`;

    // 애드포스트 수익: 승인 계정은 어제·월 누적, 승인 전 계정은 은은하게 한 줄만
    const apAccount = adpostAccount(d, ch);
    const apMonthLabel = adpostMonthLabel(d.adpost);
    let revenueRow = "";
    if (apAccount && apAccount.status === "승인") {
      revenueRow = `<span class="revenue-row">
          <span class="revenue-chip"><em>어제</em><b>${esc(wonText(apAccount.yesterday))}</b></span>
          <span class="revenue-chip"><em>${esc(apMonthLabel)} 누적</em><b>${esc(wonText(apAccount.month))}</b></span>
        </span>`;
    } else if (apAccount) {
      revenueRow = `<span class="revenue-row">
          <span class="revenue-chip muted">애드포스트 ${esc(apAccount.status || "승인 전")}</span>
        </span>`;
    } else if (d.adpost) {
      revenueRow = `<span class="revenue-row">
          <span class="revenue-chip muted">애드포스트 정보 없음</span>
        </span>`;
    }

    const head = el("button", "card-head");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    head.innerHTML = `
      <span class="dot" aria-hidden="true"></span>
      <span class="card-id">
        <span class="name">${esc(ch.name)}${ch.name_en ? `<em>${esc(ch.name_en)}</em>` : ""}</span>
        <span class="meta">${esc(handleText)} · ${esc(ch.theme)}</span>
        <span class="times-row" aria-label="오늘 발행 시각">${timesRow}</span>
        <span class="visitor-row">${visitorChip(ch)}</span>
        ${revenueRow}
      </span>
      <span class="head-right">
        <span class="count-pill">${esc(label)}</span>
        <span class="time-mini"${latestMs != null ? ` data-latest-ms="${latestMs}"` : ""}>${
          failed ? "—" : latestAgo != null ? esc(latestAgo) : "발행 전"
        }</span>
      </span>
      <span class="chev" aria-hidden="true">${CHEV}</span>`;

    const body = el("div", "card-body");
    body.hidden = true;
    body.id = `body-${ch.id || Math.random().toString(36).slice(2)}`;
    head.setAttribute("aria-controls", body.id);
    const postList = postsHTML(ch);
    body.innerHTML = `
      <div class="subhead">오늘 발행 <span>${todayCount}편</span></div>
      ${
        postList
          ? `<ul class="posts">${postList}</ul>`
          : failed
            ? `<p class="state-note">블로그 응답이 없어 이 채널은 확인하지 못했어요. 잠시 후 새로고침을 다시 눌러 주세요.</p>`
            : `<p class="state-note">${esc(ch.state_note || "아직 오늘 발행된 글이 없어요.")}</p>`
      }
      <p class="hint">제목을 누르면 블로그 글로 이동해요</p>`;

    head.addEventListener("click", () => {
      const open = card.classList.toggle("open");
      body.hidden = !open;
      head.setAttribute("aria-expanded", String(open));
    });

    card.append(head, body);
    return card;
  }

  function renderChips(d) {
    const box = $("#heroChips");
    if (!box) return;
    box.innerHTML = "";
    (d.channels || []).forEach((ch) => {
      const chip = el("span", "chip");
      chip.dataset.accent = ch.accent || "green";
      const count = ch.refresh_failed ? "<b>—</b>" : isLive(ch) ? `<b>${ch.today_count || 0}</b>` : "";
      chip.innerHTML = `<i aria-hidden="true"></i>${esc(ch.name)}${count}`;
      box.append(chip);
    });
  }

  function renderChannels(d) {
    const box = $("#channels");
    box.innerHTML = "";
    (d.channels || []).forEach((ch) => box.append(channelCard(ch, d)));
  }

  function renderSchedule(d) {
    const box = $("#schedule");
    const items = (d.schedule || []).slice().sort((a, b) => {
      const da = parseWhen(a.date, d.today);
      const db = parseWhen(b.date, d.today);
      return (da?.getTime() || 0) - (db?.getTime() || 0);
    });
    const rows = items
      .map((s) => {
        const dd = dday(s.date, d.today);
        const soon = /^D-[0-3]$|^오늘$|^내일$/.test(dd);
        let dateText = s.date;
        let note = s.time || "";
        const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.date || "");
        if (iso) {
          dateText = `${Number(iso[2])}/${iso[3]}`;
          const baseYear = String(d.today || "").slice(0, 4);
          if (String(baseYear) !== iso[1]) note = [iso[1], s.time].filter(Boolean).join(" · ");
        }
        return `<li class="${soon ? "soon" : ""}">
          <span class="tl-date">${esc(dateText)}${note ? `<em>${esc(note)}</em>` : ""}</span>
          <span class="tl-body"><span class="tl-label">${esc(s.label)}</span></span>
          <span class="tl-dday">${esc(dd)}</span>
        </li>`;
      })
      .join("");
    box.innerHTML = `<ul class="tl">${rows || `<li class="loading-note">등록된 일정이 없어요.</li>`}</ul>`;
    const next = items[0];
    let nextText = "";
    if (next) {
      const iso = /^\d{4}-(\d{2})-(\d{2})$/.exec(next.date || "");
      nextText = `다음 ${iso ? `${Number(iso[1])}/${Number(iso[2])}` : next.date}`;
    }
    $("#scheduleNote").textContent = nextText;
  }

  /* ---------- 예약발행 ---------- */
  const channelByKey = (d, key) => (d.channels || []).find((c) => c.rss === key || c.id === key);

  // 제목 비교용 정규화: 유니코드 정규화 후 공백·따옴표·문장부호·기호(♥, ·, ., … 등)를 모두 지우고
  // 소문자 영문·한글·숫자만 남긴다 (구형 WebView에서도 돌도록 유니코드 속성 이스케이프는 쓰지 않는다)
  const normalizeTitle = (s) =>
    String(s ?? "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^a-z0-9가-힣ㄱ-ㅎㅏ-ㅣ]+/g, "");

  // 예약발행 제목과 실제 발행된 글 제목이 같은 글인지 판정
  const sameSchedTitle = (a, b) => {
    const na = normalizeTitle(a);
    const nb = normalizeTitle(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    const shorter = Math.min(na.length, nb.length);
    // 둘 다 12자 이상이면 한쪽이 다른 쪽을 포함(말줄임·부제 차이)해도 같은 글로 본다
    if (shorter >= 12 && (na.includes(nb) || nb.includes(na))) return true;
    // 앞 14자가 그대로 같으면(부호·말줄임 차이만 있는 경우) 같은 글로 본다
    if (shorter >= 14 && na.slice(0, 14) === nb.slice(0, 14)) return true;
    return false;
  };

  // 예약발행 글이 실시간 RSS 발행 목록에 이미 올라왔는지 판정한다.
  // 해당 채널(item.key)의 글 중 scheduledPosts.date 이상 KST 날짜 글만 대상으로 삼는다
  const isSchedPublished = (item, st = state) => {
    const d = st?.data;
    const sp = d?.scheduledPosts;
    const key = item?.key;
    if (!d || !sp || !key || !String(item?.title || "").trim()) return false;
    const ch = channelByKey(d, key);
    if (!ch) return false;
    const schedDate = String(sp.date || "").trim();
    const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(schedDate);
    for (const list of [ch.recent, ch.posts]) {
      if (!Array.isArray(list)) continue;
      for (const p of list) {
        const title = String(p?.title || "").trim();
        if (!title) continue;
        const pd = String(p?.date || "").trim();
        if (hasDate && pd && pd < schedDate) continue;
        if (sameSchedTitle(item.title, title)) return true;
      }
    }
    return false;
  };

  // 예약 시각("HH:MM", KST)을 scheduledPosts.date 기준 밀리초로 변환
  const schedMs = (item, sp) => {
    const date = String(sp?.date || "").trim();
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(item?.time || "").trim());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !m) return null;
    const ms = Date.parse(`${date}T${m[1].padStart(2, "0")}:${m[2]}:00+09:00`);
    return Number.isNaN(ms) ? null : ms;
  };

  // 지난 시각은 흐리게, 다음으로 돌아올 첫 예약 1건은 강조한다
  const updateSchedTimes = (now = Date.now()) => {
    const box = $("#scheduled");
    if (!box) return;
    let nextSet = false;
    box.querySelectorAll(".sched-item").forEach((li) => {
      const raw = li.dataset.ms || "";
      const ms = Number(raw);
      const has = raw !== "" && Number.isFinite(ms);
      const past = has && ms < now;
      li.classList.toggle("past", past);
      let isNext = false;
      if (has && !past && !nextSet && !li.hidden) {
        isNext = true;
        nextSet = true;
      }
      li.classList.toggle("next", isNext);
    });
  };

  const applySchedFilter = () => {
    const box = $("#scheduled");
    if (!box) return;
    const f = state.schedFilter || "all";
    let shown = 0;
    box.querySelectorAll(".sched-item").forEach((li) => {
      li.hidden = f !== "all" && li.dataset.key !== f;
      if (!li.hidden) shown += 1;
    });
    const empty = box.querySelector(".sched-filter-empty");
    if (empty) empty.hidden = !(f !== "all" && shown === 0);
    updateSchedTimes();
  };

  function renderScheduled(d) {
    const box = $("#scheduled");
    if (!box) return;
    const sp = d.scheduledPosts;
    if (!sp || !Array.isArray(sp.items) || !sp.items.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;

    // 이미 발행된 글은 실시간 RSS 발행 목록과 대조해 목록에서 빼고, 건수도 남은 글만 센다
    const items = sp.items.filter((it) => !isSchedPublished(it, state));
    const total = items.length;
    const stamp = `${mmdd(sp.date)} · ${total}건`;
    const upd = /(\d{1,2}:\d{2})/.exec(String(sp.updatedAt || ""));
    const stampBasis = upd ? `${upd[1]} 기준` : "";

    // 칩 순서는 data.json의 counts(채널 순서)를 유지하고, 건수는 남은 항목에서 다시 센다
    const counts = sp.counts && typeof sp.counts === "object" ? sp.counts : {};
    const keys = Object.keys(counts).filter((k) => channelByKey(d, k));
    for (const it of items) {
      const k = it?.key;
      if (k && !keys.includes(k) && channelByKey(d, k)) keys.push(k);
    }
    const remain = {};
    for (const k of keys) remain[k] = 0;
    for (const it of items) {
      if (it?.key && Object.prototype.hasOwnProperty.call(remain, it.key)) remain[it.key] += 1;
    }
    if (state.schedFilter !== "all" && !keys.includes(state.schedFilter)) state.schedFilter = "all";

    const chip = (key, label, count, accent) =>
      `<button type="button" class="sched-filter" data-key="${esc(key)}" data-accent="${esc(accent)}" aria-pressed="${
        (state.schedFilter || "all") === key
      }"><i aria-hidden="true"></i>${esc(label)} <b>${esc(String(count))}</b></button>`;

    const chips = [
      chip("all", "전체", total, "all"),
      ...keys.map((k) => {
        const ch = channelByKey(d, k);
        return chip(k, ch?.name || k, remain[k], ch?.accent || "green");
      }),
    ].join("");

    const rows = items
      .map((it) => {
        const ch = channelByKey(d, it.key);
        const accent = ch?.accent || "green";
        const account = it.account || ch?.name || it.key || "";
        const ms = schedMs(it, sp);
        return `<li class="sched-item" data-key="${esc(it.key || "")}" data-accent="${esc(accent)}"${
          ms != null ? ` data-ms="${ms}"` : ""
        }>
          <span class="sched-time">${esc(it.time || "—")}</span>
          <span class="sched-body">
            <span class="sched-tag"><span class="sched-acct">${esc(account)}</span><span class="sched-next">다음 예약</span></span>
            <span class="sched-title-text">${esc(it.title || "")}</span>
          </span>
        </li>`;
      })
      .join("");

    const checks = Array.isArray(sp.checks) ? sp.checks.filter(Boolean) : [];
    const checksHTML = total && checks.length
      ? `<details class="sched-checks">
          <summary><span>확인할 점 (${checks.length})</span><span class="chev" aria-hidden="true">${CHEV}</span></summary>
          <ul class="sched-check-list">${checks.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
        </details>`
      : "";

    const bodyHTML = total
      ? `<div class="sched-filters" role="group" aria-label="예약발행 채널 필터">${chips}</div>
      <ul class="sched-list">${rows}</ul>
      <p class="sched-empty sched-filter-empty" hidden>이 채널의 예약발행 글은 모두 발행됐어요.</p>`
      : `<p class="sched-empty">오늘 예약발행 글이 모두 발행됐어요!</p>`;

    box.innerHTML = `
      <div class="sched-head">
        <h2 class="sched-title">📅 예약발행</h2>
        <span class="sched-badge">${esc(stamp)}</span>
        ${stampBasis ? `<span class="sched-stamp">${esc(stampBasis)}</span>` : ""}
      </div>
      ${bodyHTML}
      ${checksHTML}
      ${sp.note ? `<p class="sched-note">${esc(sp.note)}</p>` : ""}`;

    box.querySelectorAll(".sched-filter").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.schedFilter = btn.dataset.key || "all";
        box.querySelectorAll(".sched-filter").forEach((b) =>
          b.setAttribute("aria-pressed", String((b.dataset.key || "all") === state.schedFilter))
        );
        applySchedFilter();
      });
    });
    applySchedFilter();
  }

  function render(d) {
    state.data = d;
    $("#pickleLine").textContent = d.hero_message || d.pickle_line || "오늘도 화이팅이에요!";
    $("#liveTime").textContent = `${fmtTime(d.generated_at)} 기준`;
    $("#footTime").textContent = `마지막 업데이트 ${fmtFull(d.generated_at)}`;
    $("#hero").classList.remove("skeleton");
    renderKPIs(d);
    renderChips(d);
    renderChannels(d);

    const apNote = $("#adpostNote");
    if (apNote) {
      const ap = d.adpost && typeof d.adpost === "object" ? d.adpost : null;
      if (ap) {
        const bits = ["애드포스트 수익"];
        if (ap.updatedAt) bits.push(`${fmtFull(ap.updatedAt)} 업데이트`);
        if (ap.note) bits.push(ap.note);
        apNote.textContent = bits.join(" · ");
        apNote.hidden = false;
      } else {
        apNote.textContent = "";
        apNote.hidden = true;
      }
    }

    renderScheduled(d);
    renderSchedule(d);
    tickRelativeTimes();
    updateSchedTimes();
  }

  function showError(msg) {
    const main = $("#main");
    const old = $(".err", main);
    if (old) old.remove();
    const box = el("div", "err", `데이터를 불러오지 못했어요.<br><span class="muted">${esc(msg)}</span>`);
    main.prepend(box);
  }

  async function load(bust) {
    const url = `data.json${bust ? `?t=${Date.now()}` : ""}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function kstDateStr(dateObj) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Seoul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(dateObj);
  }

  function kstTimeStr(dateObj) {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Seoul",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(dateObj);
  }

  function kstIsoNow() {
    const now = new Date();
    const d = kstDateStr(now);
    const t = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Seoul",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(now);
    return `${d}T${t}+09:00`;
  }

  const fetchText = async (url, timeoutMs = 8000) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { cache: "no-store", signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  };

  // 네이버 공개 RSS XML을 브라우저에서 직접 파싱한다
  const parseXmlFeed = (text) => {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (!doc || doc.querySelector("parsererror")) throw new Error("xml_parse_error");
    return Array.from(doc.querySelectorAll("item"))
      .map((node) => ({
        title: (node.querySelector("title")?.textContent || "").trim(),
        link: (node.querySelector("link")?.textContent || "").trim(),
        ms: Date.parse((node.querySelector("pubDate")?.textContent || "").trim()),
      }))
      .filter((it) => it.title && it.link && Number.isFinite(it.ms));
  };

  const parseRss2json = (text) => {
    const json = JSON.parse(text);
    if (json.status !== "ok") throw new Error(json.message || "rss_error");
    return (json.items || [])
      .map((it) => {
        const rawPub = String(it.pubDate || "").trim();
        return {
          title: String(it.title || "").trim(),
          link: String(it.link || "").trim(),
          // rss2json은 UTC 시각을 타임존 표기 없이 돌려준다
          ms: rawPub ? Date.parse(rawPub.replace(" ", "T") + "Z") : NaN,
        };
      })
      .filter((it) => it.title && it.link && Number.isFinite(it.ms));
  };

  const parseBioflow = (text) => {
    const json = JSON.parse(text);
    return (json.items || [])
      .map((it) => ({
        title: String(it.title || "").trim(),
        link: String(it.link || it.url || "").trim(),
        ms: Date.parse(it.publishedAt || it.pubDate || ""),
      }))
      .filter((it) => it.title && it.link && Number.isFinite(it.ms));
  };

  // 공개 RSS를 받아 오는 경로. 앞의 두 곳은 캐시 없이 원본 XML을 그대로 전달하는 CORS 프록시라
  // 방금 올라온 글까지 바로 받는다. 뒤의 두 곳은 캐시가 있을 수 있는 예비 경로다.
  const RSS_SOURCES = [
    { name: "cors.dev", url: (feed) => `https://proxy.cors.dev/${feed}`, parse: parseXmlFeed, allowEmpty: true },
    {
      name: "syndicate",
      url: (feed) => `https://syndicate.fallible.net/feed_cors_proxy/${encodeURIComponent(feed)}`,
      parse: parseXmlFeed,
      allowEmpty: true,
    },
    {
      name: "rss2json",
      url: (feed) => `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feed)}&count=30`,
      parse: parseRss2json,
    },
    {
      name: "bioflow",
      url: (feed) => `https://getbioflow.com/api/tools/feed?url=${encodeURIComponent(feed)}&limit=10`,
      parse: parseBioflow,
    },
  ];

  async function fetchChannelRss(blogId) {
    // 주소가 매번 달라야 중간 캐시에 걸리지 않는다 (네이버 RSS는 쿼리를 무시하고 항상 최신을 준다)
    const feedUrl = `https://rss.blog.naver.com/${blogId}.xml?t=${Date.now()}`;
    const run = async (src) => {
      const text = await fetchText(src.url(feedUrl));
      const items = src.parse(text);
      // 원본 XML이 정상인데 item이 0개면 글이 아직 없는 블로그이므로 실패가 아닌 0편으로 인정한다
      if (!items.length && !src.allowEmpty) throw new Error("empty_feed");
      return items;
    };
    // 1차: 캐시 없는 원본 XML 경로 두 곳을 동시에 호출해 먼저 성공한 결과를 쓴다
    try {
      return await Promise.any(RSS_SOURCES.slice(0, 2).map(run));
    } catch (e) {
      /* 둘 다 실패하면 예비 경로로 넘어간다 */
    }
    // 2차: 캐시가 있을 수 있는 예비 경로
    return await Promise.any(RSS_SOURCES.slice(2).map(run));
  }

  // cors.dev 프록시로 네이버 모바일 블로그 공개 HTML을 받아 오늘 방문자만 파싱한다
  const VISITOR_TIMEOUT = 6000;
  const visitorUrl = (blogId) =>
    `https://proxy.cors.dev/https://m.blog.naver.com/${encodeURIComponent(blogId)}?t=${Date.now()}`;

  async function fetchTodayVisitor(blogId) {
    const once = async () => {
      const html = await fetchText(visitorUrl(blogId), VISITOR_TIMEOUT);
      const n = parseTodayVisitor(html);
      if (n == null) throw new Error("visitor_not_found");
      return n;
    };
    try {
      return await once();
    } catch (e) {
      // 간헐적으로 다른 안내 페이지가 오는 경우가 있어 한 번만 더 시도한다
      await new Promise((r) => setTimeout(r, 400));
      return await once();
    }
  }

  async function refreshVisitors(data) {
    const todayStr = kstDateStr(new Date());
    const targets = ((data || state.data)?.channels || []).filter((c) => visitorKey(c));
    const results = await Promise.allSettled(targets.map((ch) => fetchTodayVisitor(visitorKey(ch))));
    let okCount = 0;
    targets.forEach((ch, idx) => {
      const key = visitorKey(ch);
      const r = results[idx];
      if (r.status === "fulfilled" && Number.isFinite(r.value)) {
        state.visitors[key] = { today: r.value, date: todayStr, failed: false };
        okCount += 1;
      } else {
        const prev = state.visitors[key];
        // 실패한 채널은 0으로 덮지 않고, 같은 날 이전에 받아 둔 값이 있으면 그대로 유지한다
        if (prev && Number.isFinite(prev.today) && prev.date === todayStr) return;
        state.visitors[key] = { today: null, date: todayStr, failed: true };
      }
    });
    applyVisitors();
    return { okCount, total: targets.length };
  }

  async function refreshLive(baseData) {
    const data = JSON.parse(JSON.stringify(baseData));
    const todayStr = kstDateStr(new Date());
    const sameDayBase = baseData.today === todayStr;
    data.today = todayStr;

    const targets = (data.channels || []).filter((c) => c.rss);
    const results = await Promise.allSettled(targets.map((c) => fetchChannelRss(c.rss)));

    let okCount = 0;
    const failedNames = [];
    targets.forEach((ch, idx) => {
      const r = results[idx];
      delete ch.refresh_failed;
      if (r.status !== "fulfilled") {
        failedNames.push(ch.name);
        // 확인에 실패한 채널: 오늘 날짜의 기존 데이터가 있을 때만 유지하고, 어제 글이 '오늘'로 섞이지 않게 한다
        const keep =
          sameDayBase && Array.isArray(ch.posts) ? ch.posts.filter((p) => !p.date || p.date === todayStr) : [];
        ch.posts = keep;
        ch.today_count = keep.length;
        ch.post_label = `오늘 ${keep.length}편`;
        if (!keep.length) ch.refresh_failed = true;
        return;
      }
      okCount += 1;

      const parsed = r.value
        .map((it) => {
          const dt = new Date(it.ms);
          if (Number.isNaN(dt.getTime())) return null;
          return {
            date: kstDateStr(dt),
            time: kstTimeStr(dt),
            ts: it.ms,
            title: String(it.title || "").trim(),
            url: String(it.link || "").split("?")[0].trim(),
          };
        })
        .filter(Boolean)
        .sort((a, b) => b.ts - a.ts);

      // 예약발행 목록과 대조할 수 있게 RSS에서 받은 최근 글 전체(KST 날짜 포함)를 남긴다
      ch.recent = parsed.map(({ date, time, title, url }) => ({ date, time, title, url }));

      const todayPosts = parsed.filter((it) => it.date === todayStr);
      const nonTodayKeys = new Set(
        parsed
          .filter((it) => it.date !== todayStr)
          .flatMap((it) => [it.url, it.title].filter(Boolean))
      );
      const liveToday = todayPosts.map(({ date, time, title, url }) => ({ date, time, title, url }));
      const baseToday =
        sameDayBase && Array.isArray(ch.posts)
          ? ch.posts.filter(
              (p) =>
                (!p.date || p.date === todayStr) &&
                !nonTodayKeys.has(p.url) &&
                !nonTodayKeys.has(p.title)
            )
          : [];
      const seen = new Set();
      const merged = [];
      for (const p of [...liveToday, ...baseToday]) {
        const key = (p.url || p.title || "").trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push(p);
      }
      merged.sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")));
      ch.posts = merged;
      ch.today_count = merged.length;
      ch.post_label = `오늘 ${merged.length}편`;
    });

    if (okCount > 0) {
      data.generated_at = kstIsoNow();
      const totalToday = sum(data.channels || [], "today_count");
      data.pickle_line = `실시간 확인 완료! 오늘 ${(data.channels || []).length}개 채널 총 ${totalToday}편 발행됐어요.`;
    } else if (!sameDayBase) {
      // 날짜가 넘어간 뒤 아직 한 곳도 확인하지 못하면, 어제 발행 문구가 오늘 것처럼 남지 않게 바꿔 둔다
      data.pickle_line = "오늘 발행 현황을 아직 확인하지 못했어요. 새로고침을 눌러 다시 확인해 주세요.";
    }
    return { data, okCount, total: targets.length, failedNames };
  }

  async function boot() {
    const btn = $("#refresh");
    const btnLabel = btn.querySelector("span");
    const note = $("#refreshNote");
    const setNote = (text, bad) => {
      if (!note) return;
      note.textContent = text || "";
      note.classList.toggle("bad", !!bad);
    };

    let lastLiveAt = 0;
    let busy = false;

    const partialText = (okCount, total, failedNames) =>
      `일부 채널만 확인됐어요 (${okCount}/${total})${
        failedNames && failedNames.length ? ` · ${failedNames.join("·")} 응답 없음` : ""
      }`;

    const applyLive = (res) => {
      if (res.okCount > 0) {
        render(res.data);
        lastLiveAt = Date.now();
        if (res.okCount === res.total) {
          setNote(`${fmtTime(res.data.generated_at)} 기준 · 실시간으로 최신 글을 확인했어요`);
        } else {
          setNote(partialText(res.okCount, res.total, res.failedNames), true);
        }
      } else {
        // 하나도 확인하지 못했어도 날짜가 넘어간 화면이 남지 않도록, 오늘 기준으로 다시 그린다
        render(res.data);
        setNote("지금은 블로그 응답이 없어요. 아래 새로고침을 눌러 다시 확인해 주세요.", true);
      }
      return res;
    };

    // 화면으로 돌아오거나 포커스가 올 때, 마지막 확인 후 60초가 지났으면 조용히 다시 확인한다
    const autoRefresh = () => {
      if (document.hidden || busy || Date.now() - lastLiveAt < 60000) return;
      busy = true;
      load(true)
        .then((base) =>
          Promise.allSettled([
            refreshLive(base).then((res) => applyLive(res)),
            refreshVisitors(base),
          ])
        )
        .catch(() => {})
        .finally(() => {
          busy = false;
        });
    };

    try {
      const initial = await load(false);
      render(initial);
      busy = true;
      const live = refreshLive(initial)
        .then((res) => applyLive(res))
        .catch(() => {});
      const visitors = refreshVisitors(initial).catch(() => {});
      Promise.allSettled([live, visitors]).finally(() => {
        busy = false;
      });
    } catch (e) {
      showError(e.message);
    }

    // 경과 시간 텍스트는 30초마다, 화면으로 돌아올 때마다 새로 계산한다
    setInterval(() => {
      tickRelativeTimes();
      updateSchedTimes();
    }, 30000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        tickRelativeTimes();
        updateSchedTimes();
        autoRefresh();
      }
    });
    window.addEventListener("focus", () => {
      tickRelativeTimes();
      updateSchedTimes();
      autoRefresh();
    });

    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      const before = state.data ? sum(state.data.channels || [], "today_count") : 0;
      btn.disabled = true;
      btnLabel.textContent = "블로그 실시간 확인 중…";
      setNote("블로그 공개 RSS를 다시 받아 오는 중이에요");
      busy = true;
      try {
        const base = await load(true);
        const [res] = await Promise.all([refreshLive(base), refreshVisitors(base)]);
        const { data, okCount, total, failedNames } = res;
        if (okCount > 0) {
          render(data);
          lastLiveAt = Date.now();
        }
        if (okCount === total) {
          const totalToday = sum(data.channels || [], "today_count");
          const added = Math.max(0, totalToday - before);
          btnLabel.textContent = "실시간 업데이트 완료!";
          setNote(
            `${fmtTime(data.generated_at)} 확인 · 오늘 ${totalToday}편 발행${added ? ` · 새 글 ${added}편 반영` : " · 새 글 없음"}`
          );
        } else if (okCount > 0) {
          btnLabel.textContent = `일부 채널만 확인됐어요 (${okCount}/${total})`;
          setNote(
            `${fmtTime(data.generated_at)} 부분 확인 · ${failedNames.join("·")} 응답이 없어 어제 글이 섞이지 않게 비워 뒀어요`,
            true
          );
        } else {
          render(data);
          btnLabel.textContent = "실시간 확인 실패";
          setNote("블로그 응답이 없어요. 인터넷 연결을 확인하고 잠시 후 다시 눌러 주세요.", true);
        }
      } catch (e) {
        showError(e.message);
        btnLabel.textContent = "다시 시도";
        setNote(`확인에 실패했어요 (${e.message})`, true);
      } finally {
        busy = false;
      }
      setTimeout(() => {
        btn.disabled = false;
        btnLabel.textContent = "새로고침";
      }, 1800);
    });
  }

  boot();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
