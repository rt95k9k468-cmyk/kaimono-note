/* =========================================================
   くらしノート — ことばカード（先哲）：data/cards/ から一枚を引く紙と、考えたいのノート
   仕様は docs/cards-spec.md。一枚ずつ、本文だけ大きく → 押すと出典と説明。押せるのは「見送る」「考えたい」だけ。
   数・連続・既読・共有・通知・演出は置かない（考える入口で、長く触らせない）。
   履歴は端末だけ（localStorage `kn-cards`。kaimono-note-v2 の外＝控え・同期に乗らない。消えても害はない）：
   s＝見送った時刻（30日で落とす。そのあいだは出にくい）、t＝考えたいにした時刻（もう引かない）、r＝最近出した id（新しい順）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const U = KN.util;
  const { html, node } = U;

  const FILES = ["philosophy", "language", "education", "psychology", "society", "science", "east", "west", "proverbs"];
  const KEY = "kn-cards";
  /* 考えたいのノート：冊 thinking・タグ「先哲」。棚に並べず、ノートのホームの札「先哲」の面に（問いの答えと同じ）。
     タグを「種」にしないのは、前からの #種 のノートを棚から消さないため。 */
  const TAG = "先哲";
  const THINK = "thinking";
  const DAY = 864e5;
  const SKIP_DAYS = 30;
  const SKIP_W = 0.1;
  const RECENT = 60;

  let all = null;
  let loading = null;
  /** 九つの束を一度だけ読む（sw.js の ASSETS にあるので、つながらなくても出る）。読めなかった束は飛ばす。 */
  function load() {
    if (all) return Promise.resolve(all);
    /* 一枚の版（build-standalone.js）は束を焼きこんである。 */
    if (Array.isArray(window.KN_CARDS) && window.KN_CARDS.length) { all = window.KN_CARDS.filter((c) => c && c.id && c.text); return Promise.resolve(all); }
    if (!loading) {
      loading = Promise.all(FILES.map((f) => fetch(`data/cards/${f}.json`).then((r) => (r.ok ? r.json() : [])).catch(() => [])))
        .then((lists) => {
          const seen = new Set();
          const out = [];
          lists.forEach((l) => (Array.isArray(l) ? l : []).forEach((c) => {
            if (c && c.id && c.text && !seen.has(c.id)) { seen.add(c.id); out.push(c); }
          }));
          all = out.length ? out : null;   // 一枚も読めなければ次に開いたときに読み直す
          loading = null;
          return out;
        });
    }
    return loading;
  }

  const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
  function hist() {
    try {
      const h = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
      return { s: obj(h.s), t: obj(h.t), r: Array.isArray(h.r) ? h.r : [] };
    } catch (_) { return { s: {}, t: {}, r: [] }; }
  }
  function keep(h) {
    const now = Date.now();
    Object.keys(h.s).forEach((k) => { if (!(now - h.s[k] < SKIP_DAYS * DAY)) delete h.s[k]; });
    h.r = h.r.slice(0, RECENT);
    try { localStorage.setItem(KEY, JSON.stringify(h)); } catch (_) { /* 書けなければ覚えないだけ */ }
  }

  /** 一枚を引く：考えたいにしたもの・この紙で出したものは引かない。最近出したものは避ける（出尽くしたら避けない）。
      見送って30日のうちは重さ 1/10。 */
  function pick(list, h, avoid) {
    const now = Date.now();
    let pool = list.filter((c) => !h.t[c.id] && !avoid.has(c.id));
    if (!pool.length) pool = list.filter((c) => !avoid.has(c.id));
    const fresh = pool.filter((c) => !h.r.includes(c.id));
    if (fresh.length) pool = fresh;
    if (!pool.length) return null;
    const w = pool.map((c) => (now - (h.s[c.id] || 0) < SKIP_DAYS * DAY ? SKIP_W : 1));
    let x = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x < 0) return pool[i]; }
    return pool[pool.length - 1];
  }

  /** 一度に見送れる枚数（設定 cardSkips。reconcile に足さず読むところで既定 3、1〜5）。 */
  function limit() {
    const v = Math.round(Number((KN.store.get().settings || {}).cardSkips));
    return v >= 1 && v <= 5 ? v : 3;
  }

  /* 考えたいのノートの本文：本文／— 出典／日付。自分の行は、この三つのほかの中身のある行。 */
  const DATE = /^\d{1,2}月\d{1,2}日\([日月火水木金土]\)$/;
  const dateLine = () => { const k = U.todayKey(); const d = U.dayDate(k); return `${d.getMonth() + 1}月${d.getDate()}日(${U.weekdayJa(k)})`; };
  const bodyOf = (c) => [c.text, c.source ? `— ${c.source}` : "", dateLine()].filter(Boolean).join("\n");
  const headOf = (n) => (n.body.split("\n").find((l) => l.trim()) || "").trim();
  const isSage = (n) => !!n && Array.isArray(n.tags) && n.tags.includes(TAG);
  /** 自分の行を足したか（頭の行・「— 」の行・日付だけの行のほかに中身があるか）。 */
  function own(n) {
    const lines = String(n.body || "").split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.slice(1).some((l) => !/^— /.test(l) && !DATE.test(l)) || !!String(n.title || "").trim() && n.title.trim() !== lines[0];
  }

  /* 一度の出会い（visit）：開いたとき（読み込み・2分より長く離れて戻る・紙を開く）に新しく。見送りはここで数える（画面に出さない）。 */
  const visit = () => ({ h: hist(), avoid: new Set(), skips: 0, cur: null, open: false, end: false });
  function next(list, v) {
    v.cur = pick(list, v.h, v.avoid);
    v.open = false;
    if (!v.cur) { v.end = true; return null; }
    v.avoid.add(v.cur.id);
    v.h.r = [v.cur.id].concat(v.h.r.filter((x) => x !== v.cur.id));
    keep(v.h);
    return v.cur;
  }
  /** 見送る：30日は出にくく。上限に達したら終わり（end）。 */
  function skip(list, v) {
    if (v.cur) { v.h.s[v.cur.id] = Date.now(); keep(v.h); }
    v.skips += 1;
    if (v.skips >= limit()) { v.cur = null; v.end = true; return null; }
    return next(list, v);
  }
  const openNoteOf = (id) => {
    if (KN.app.activeScreen && KN.app.activeScreen() !== "notes") KN.app.showScreen("notes");
    KN.screens.notes.open(id);
  };
  /** 考えたい：冊 thinking・タグ先哲のノート（既存のノートの保存のまま）。同じ本文の先哲があれば作らず開く口だけ。 */
  async function take(v, onTake) {
    const N = KN.notes, c = v.cur;
    if (!c || !N || N.state() !== "on") return;
    v.h.t[c.id] = Date.now();
    keep(v.h);
    v.cur = null;
    v.end = true;
    const had = N.list().find((n) => isSage(n) && headOf(n) === c.text);
    if (had) { KN.ui.toast("先哲にあります", { action: { label: "開く", onClick: () => openNoteOf(had.id) } }); return; }
    const n = N.draft();
    n.notebook = THINK;
    n.tags = [TAG];
    n.body = bodyOf(c);
    if (!N.put(n)) { KN.ui.toast("ノートに保存できませんでした"); return; }
    await N.flush();
    if (N.pending(n.id)) { KN.ui.toast("ノートに保存できませんでした"); return; }
    if (onTake) onTake(n);
    KN.ui.toast("先哲に置きました", { action: { label: "開く", onClick: () => openNoteOf(n.id) } });
  }

  /* 一枚の中身（紙と机で同じ組み）：本文を押すと出典と説明。 */
  const cardHtml = (cls) => html`
    <button type="button" class="kc-card ${cls || ""} js-kc-flip" aria-expanded="false">
      <span class="kc-text js-kc-text"></span>
      <span class="kc-more"><span class="kc-in"><span class="kc-src js-kc-src"></span><span class="kc-note js-kc-note"></span></span></span>
    </button>`;
  function paintCard(box, v) {
    const card = box.querySelector(".js-kc-flip");
    if (!v.cur) return;
    card.classList.toggle("is-open", v.open);
    card.setAttribute("aria-expanded", String(v.open));
    card.classList.toggle("is-long", [...v.cur.text].length > 24);
    box.querySelector(".js-kc-text").textContent = v.cur.text;
    box.querySelector(".js-kc-src").textContent = v.cur.source || "";
    box.querySelector(".js-kc-note").textContent = v.cur.note || "";
  }
  function flipOn(box, v) {
    const card = box.querySelector(".js-kc-flip");
    card.addEventListener("click", () => {
      v.open = !v.open;
      card.classList.toggle("is-open", v.open);
      card.setAttribute("aria-expanded", String(v.open));
    });
  }

  /** 先哲の紙（ノートの先哲の面の「一枚ひく」）。o.from … 膨らむ元のカード、o.onTake … ノートを置けたあと（面の組み直し）。 */
  function open(o) {
    const N = KN.notes;
    if (!N || N.state() !== "on") return;
    load().then((list) => {
      if (!list.length) { KN.ui.toast("カードを読めませんでした"); return; }
      const v = visit();
      const box = node(html`<div class="kc">${cardHtml()}</div>`);
      const foot = node(html`<div class="kc-acts"><button type="button" class="btn js-kc-skip">見送る</button><button type="button" class="btn btn-primary js-kc-take">考えたい</button></div>`);
      flipOn(box, v);
      foot.querySelector(".js-kc-skip").addEventListener("click", () => {
        KN.motion.fire("select");
        skip(list, v);
        if (v.end) { sh.close(); KN.ui.toast("今はここまで"); return; }
        paintCard(box, v);
      });
      foot.querySelector(".js-kc-take").addEventListener("click", () => {
        if (!v.cur) return;
        KN.motion.fire("select");
        const t = take(v, o && o.onTake);
        sh.close();
        return t;
      });
      const sh = KN.ui.sheet({
        title: "先哲",
        content: box,
        clear: true,
        guard: false,
        grow: o && o.from && o.from.isConnected ? { from: o.from, back: () => (o.from.isConnected ? o.from : null) } : null,
        footer: foot,
      });
      if (!next(list, v)) { sh.close(); return; }
      paintCard(box, v);
    });
  }

  /* ---- 今日の机（archive の席1。日記の一行と今日の問いのあいだ。docs/cards-spec.md） ----
     読み込み・2分より長く離れて戻ると新しい一枚（今日の問いと同じ）。机は store が変わるたびに組み直すので、
     出会いはここに持つ（組み直しでは替えない）。見送りの上限・考えたいで「今はここまで」、次に開くまでそのまま。
     daily は評価しない（tests/daily-rules.js）——その言葉を含む一枚は机に出さない（先哲の紙には出る）。 */
  const NOT_DAILY = /目標|連続|達成|割合|先月|前月|平均|記録更新|ストリーク|サボ|がんば|頑張|未記入|書いていない|空白|できなかった/;
  const forDesk = (list) => list.filter((c) => !NOT_DAILY.test(`${c.text}${c.source || ""}${c.note || ""}`));
  let deskV = null, deskEl = null, away = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { away = Date.now(); return; }
    if (away && Date.now() - away > 2 * 60 * 1000) { deskV = null; if (deskEl && deskEl.isConnected) paintDesk(deskEl); }
    away = 0;
  });
  function paintDesk(el) {
    if (!all) return;
    const list = forDesk(all);
    if (!deskV) { deskV = visit(); next(list, deskV); }
    const end = deskV.end || !deskV.cur;
    el.hidden = !list.length;
    el.querySelector(".js-kc-flip").hidden = end;
    el.querySelector(".kc-desk-acts").hidden = end;
    el.querySelector(".js-kc-end").hidden = !end;
    if (!end) paintCard(el, deskV);
  }
  /** 机の一枚（ノートが開けて、鍵で隠れていないときだけ）。 */
  function desk() {
    const N = KN.notes;
    if (!N || N.state() !== "on" || (KN.lock && KN.lock.hides && KN.lock.hides("notes"))) return null;
    const el = node(html`
      <section class="kc-desk" hidden>
        <span class="kc-desk-t">先哲</span>
        ${cardHtml("is-desk")}
        <p class="kc-end js-kc-end" hidden>今はここまで</p>
        <div class="kc-desk-acts">
          <button type="button" class="think-today-go js-kc-take">${U.icon("quote")}<span>考えたい</span></button>
          <button type="button" class="think-today-other js-kc-skip">見送る</button>
        </div>
      </section>`);
    deskEl = el;
    el.querySelector(".js-kc-flip").addEventListener("click", () => {
      if (!deskV) return;
      deskV.open = !deskV.open;
      paintCard(el, deskV);
    });
    el.querySelector(".js-kc-skip").addEventListener("click", () => {
      if (!deskV || !all) return;
      KN.motion.fire("select");
      skip(forDesk(all), deskV);
      paintDesk(el);
    });
    el.querySelector(".js-kc-take").addEventListener("click", () => {
      if (!deskV || !deskV.cur) return;
      KN.motion.fire("select");
      const t = take(deskV);
      paintDesk(el);
      return t;
    });
    if (all) paintDesk(el);
    else load().then(() => { if (el.isConnected || el === deskEl) paintDesk(el); });
    return el;
  }

  KN.cards = { open, desk, load, own, isSage, TAG, limit, FILES, KEY };
})();
