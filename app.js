(() => {
  const $ = (sel, root = document) => root.querySelector(sel);

  const state = { data: null };

  /* ---------- helpers ---------- */
  const p2 = (n) => String(n).padStart(2, "0");

  const fmtTime = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };

  const fmtFull = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };

  const mmdd = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };

  // "12/03" | "2027-01-04" -> Date (자정 기준)
  const parseWhen = (str, baseISO) => {
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return new Date(str + "T00:00:00");
    const m = str.match(/^(\d{1,2})\/(\d{1,2})$/);
    if (!m) return null;
    const base = new Date(baseISO);
    const year = base.getFullYear();
    let d = new Date(year, Number(m[1]) - 1, Number(m[2]));
    if (d.getTime() - base.getTime() < -1000 * 60 * 60 * 24 * 180) {
      d = new Date(year + 1, Number(m[1]) - 1, Number(m[2]));
    }
    return d;
  };

  const dday = (str, baseISO) => {
    const d = parseWhen(str, baseISO);
    if (!d) return "";
    const base = new Date(baseISO);
    const b = new Date(base.getFullYear(), base.getMonth(), base.getDate());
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
  const pendingLen = (ch) => (Array.isArray(ch.pending) ? ch.pending.length : 0);
  const isLive = (ch) => (ch.state || "live") === "live";

  const nextPendingLabel = (channels) => {
    const items = channels.flatMap((c) => (c.pending || []).map((p) => p.when)).filter(Boolean);
    if (!items.length) return "";
    const sorted = items
      .map((w) => ({ w, d: parseWhen(w, state.data?.today) }))
      .filter((x) => x.d)
      .sort((a, b) => a.d - b.d);
    return sorted[0]?.w || items[0];
  };

  /* ---------- render ---------- */
  function renderKPIs(d) {
    const box = $("#kpis");
    box.innerHTML = "";

    const channels = d.channels || [];
    const totalToday = sum(channels, "today_count");
    const totalPending = channels.reduce((s, c) => s + pendingLen(c), 0);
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

    const pendingLabel = nextPendingLabel(channels);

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
      {
        cls: "wood",
        label: "대기 원고",
        value: `${totalPending}<small>편</small>`,
        sub: pendingLabel ? `${pendingLabel} 발행분` : "대기 없음",
      },
      {
        cls: "",
        label: "다음 일정",
        value: `${next ? esc(dday(next.date, d.today)) : "—"}`,
        sub: next ? esc(next.label) : "등록된 일정 없음",
      },
    ];

    for (const it of items) {
      const card = el("div", `kpi ${it.cls}`);
      card.append(el("div", "label", esc(it.label)), el("div", "value", it.value), el("div", "sub", it.sub));
      box.append(card);
    }

    $("#todayNote").textContent = `${mmdd(d.today)} 기준 · 오늘 ${totalToday}편 · 대기 ${totalPending}편`;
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

  function pendingHTML(ch, todayISO) {
    if (!ch.pending?.length) return `<p class="empty">대기 중인 원고가 없어요.</p>`;
    const items = ch.pending
      .map((p) => {
        const t = parseWhen(p.when, todayISO);
        const base = new Date(todayISO);
        const isToday =
          t &&
          t.getTime() === new Date(base.getFullYear(), base.getMonth(), base.getDate()).getTime();
        return `<li><span class="when ${isToday ? "today" : ""}">${esc(p.when)}</span><span>${esc(p.name)}</span></li>`;
      })
      .join("");
    return `<ul class="pending">${items}</ul>`;
  }

  function channelCard(ch, d) {
    const accent = ch.accent || "green";
    const card = el("article", "card");
    card.dataset.accent = accent;
    card.dataset.id = ch.id || "";

    const label = ch.post_label || (isLive(ch) ? `오늘 ${ch.today_count || 0}편` : ch.state_label || "준비 중");
    const pendingCount = ch.pending_count ?? pendingLen(ch);
    const handleText = ch.handle || ch.handle_label || "블로그 주소 준비 중";

    const preview = ch.posts?.[0] ? `${ch.posts[0].time} · ${ch.posts[0].title}` : ch.state_note || ch.theme || "";

    const head = el("button", "card-head");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    head.innerHTML = `
      <span class="dot" aria-hidden="true"></span>
      <span class="card-id">
        <span class="name">${esc(ch.name)}${ch.name_en ? `<em>${esc(ch.name_en)}</em>` : ""}</span>
        <span class="meta">${esc(handleText)} · ${esc(ch.theme)}</span>
        <span class="meta preview">${esc(preview)}</span>
      </span>
      <span class="head-right">
        <span class="count-pill">${esc(label)}</span>
        <span class="pending-mini">대기 ${pendingCount}</span>
      </span>
      <span class="chev" aria-hidden="true">${CHEV}</span>`;

    const body = el("div", "card-body");
    body.hidden = true;
    body.id = `body-${ch.id || Math.random().toString(36).slice(2)}`;
    head.setAttribute("aria-controls", body.id);
    const postList = postsHTML(ch);
    body.innerHTML = `
      ${
        postList
          ? `<div class="subhead">최근 발행 <span>오늘 ${ch.today_count || 0}편</span></div><ul class="posts">${postList}</ul>`
          : `<p class="state-note">${esc(ch.state_note || "아직 공개된 글이 없어요.")}</p>`
      }
      <div class="subhead">대기 원고 <span>${pendingCount}편</span></div>
      ${pendingHTML(ch, d.today)}
      <p class="hint">제목을 누르면 블로그 글로 이동해요 · 대기 원고는 Google Drive 발행 준비 폴더 기준</p>`;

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
      const count = isLive(ch) ? `<b>${ch.today_count || 0}</b>` : "";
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
          const baseYear = new Date(d.today).getFullYear();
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

  function render(d) {
    state.data = d;
    $("#pickleLine").textContent = d.hero_message || d.pickle_line || "오늘도 화이팅이에요!";
    $("#liveTime").textContent = `${fmtTime(d.generated_at)} 기준`;
    $("#footTime").textContent = `마지막 업데이트 ${fmtFull(d.generated_at)}`;
    $("#hero").classList.remove("skeleton");
    renderKPIs(d);
    renderChips(d);
    renderChannels(d);
    renderSchedule(d);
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

  async function boot() {
    try {
      render(await load(false));
    } catch (e) {
      showError(e.message);
    }
    const btn = $("#refresh");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.querySelector("span").textContent = "불러오는 중…";
      try {
        render(await load(true));
        btn.querySelector("span").textContent = "최신 상태로 업데이트했어요";
      } catch (e) {
        showError(e.message);
        btn.querySelector("span").textContent = "다시 시도";
      }
      setTimeout(() => {
        btn.disabled = false;
        btn.querySelector("span").textContent = "새로고침";
      }, 1600);
    });
  }

  boot();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
})();
