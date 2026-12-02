(() => {
  const $ = (sel, root = document) => root.querySelector(sel);

  const state = { data: null };

  /* ---------- helpers ---------- */
  const fmtTime = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    const p = (n) => String(n).padStart(2, "0");
    return `${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  const fmtFull = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  const mmdd = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return `${d.getMonth() + 1}/${d.getDate()}`;
  };

  // "12/01" | "2027-01-04" -> Date (자정 기준)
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

  /* ---------- render ---------- */
  function renderKPIs(d) {
    const box = $("#kpis");
    box.innerHTML = "";

    const totalToday = d.channels.reduce((s, c) => s + (c.today_count || 0), 0);
    const totalPending = d.channels.reduce((s, c) => s + (c.pending_count || 0), 0);
    const pick = (id) => d.channels.find((c) => c.id === id);
    const dog = pick("doyykim");
    const pop = pick("doyy_k_");

    const items = [
      {
        cls: "",
        label: "운영 채널",
        value: `${d.channels.length}<small>+${d.planned ? 1 : 0}</small>`,
        sub: d.planned ? `운영 ${d.channels.length} · ${d.planned.open_date_label}` : `운영 ${d.channels.length}`,
      },
      {
        cls: "green",
        label: "오늘 이슈킷 발행",
        value: `${dog?.today_count ?? 0}<small>건</small>`,
        sub: dog?.posts?.[0] ? `최근 ${esc(dog.posts[0].time)}` : "",
      },
      {
        cls: "pink",
        label: "오늘 팝킷 발행",
        value: `${pop?.today_count ?? 0}<small>건</small>`,
        sub: pop?.posts?.[0] ? `최근 ${esc(pop.posts[0].time)}` : "",
      },
      {
        cls: "",
        label: "대기 원고",
        value: `${totalPending}<small>편</small>`,
        sub: `이슈킷 ${dog?.pending_count ?? 0} · 팝킷 ${pop?.pending_count ?? 0}`,
      },
    ];

    for (const it of items) {
      const card = el("div", `kpi ${it.cls}`);
      card.append(
        el("div", "label", esc(it.label)),
        el("div", "value", it.value),
        el("div", "sub", it.sub)
      );
      box.append(card);
    }

    $("#todayNote").textContent = `${mmdd(d.today)} 기준 · 합계 ${totalToday}편`;
  }

  function postsHTML(ch, limit) {
    const list = (ch.posts || []).slice(0, limit || ch.posts.length);
    return list
      .map(
        (p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">
          <span class="time">${esc(p.time)}</span>
          <span class="post-title">${esc(p.title)}</span></a></li>`
      )
      .join("");
  }

  function pendingHTML(ch, todayISO) {
    if (!ch.pending?.length) return `<p class="hint">대기 중인 원고가 없어요.</p>`;
    const items = ch.pending
      .map((p) => {
        const t = parseWhen(p.when, todayISO);
        const isToday = t && t.getTime() === new Date(new Date(todayISO).getFullYear(), new Date(todayISO).getMonth(), new Date(todayISO).getDate()).getTime();
        return `<li><span class="when ${isToday ? "today" : ""}">${esc(p.when)}</span><span>${esc(p.name)}</span></li>`;
      })
      .join("");
    return `<ul class="pending">${items}</ul>`;
  }

  function channelCard(ch, d) {
    const accent = ch.accent || "green";
    const card = el("article", "card");
    card.dataset.id = ch.id;

    const preview = ch.posts?.[0] ? `${ch.posts[0].time} · ${ch.posts[0].title}` : ch.theme || "";

    const head = el("button", "card-head");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    head.innerHTML = `
      <span class="dot ${accent}"></span>
      <span class="card-id">
        <span class="name">${esc(ch.name)}</span>
        <span class="meta">${esc(ch.handle)} · ${esc(ch.theme)}</span>
        <span class="meta preview" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(preview)}</span>
      </span>
      <span class="count-pill ${accent}">${esc(ch.post_label || `오늘 ${ch.today_count}편`)}</span>
      <span class="chev">${CHEV}</span>`;

    const body = el("div", "card-body");
    body.hidden = true;
    body.innerHTML = `
      <ul class="posts">${postsHTML(ch)}</ul>
      <div class="subhead">대기 원고 <span>${ch.pending_count ?? ch.pending?.length ?? 0}편</span></div>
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

  function plannedCard(p) {
    const card = el("article", "card");
    const head = el("button", "card-head");
    head.type = "button";
    head.setAttribute("aria-expanded", "false");
    head.innerHTML = `
      <span class="dot wood"></span>
      <span class="card-id">
        <span class="name">${esc(p.name)}</span>
        <span class="meta">${esc(p.theme)} · ${esc(p.open_date_label)}</span>
      </span>
      <span class="count-pill">예정</span>
      <span class="chev">${CHEV}</span>`;

    const body = el("div", "card-body");
    body.hidden = true;
    body.innerHTML = `
      <div class="planned-note">
        <b>${esc(p.open_date_label)}</b><br>
        ${(p.notes || []).map((n) => esc(n)).join("<br>")}
      </div>`;

    head.addEventListener("click", () => {
      const open = card.classList.toggle("open");
      body.hidden = !open;
      head.setAttribute("aria-expanded", String(open));
    });

    card.append(head, body);
    return card;
  }

  function renderChannels(d) {
    const box = $("#channels");
    box.innerHTML = "";
    d.channels.forEach((ch) => box.append(channelCard(ch, d)));
    if (d.planned) box.append(plannedCard(d.planned));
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
      nextText = `다음 ${iso ? `${Number(iso[1])}/${iso[2]}` : next.date}`;
    }
    $("#scheduleNote").textContent = nextText;
  }

  function render(d) {
    state.data = d;
    $("#pickleLine").textContent = d.pickle_line || "오늘도 화이팅이에요!";
    $("#liveTime").textContent = `${fmtTime(d.generated_at)} 기준`;
    $("#footTime").textContent = `마지막 업데이트 ${fmtFull(d.generated_at)}`;
    $("#hero").classList.remove("skeleton");
    renderKPIs(d);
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
