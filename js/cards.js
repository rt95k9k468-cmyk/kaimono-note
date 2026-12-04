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

  /** 先哲の紙。o.from … 膨らむ元のカード、o.onTake … ノートを置けたあと（面の組み直し）。 */
  function open(o) {
    const N = KN.notes;
    if (!N || N.state() !== "on") return;
    load().then((list) => {
      if (!list.length) { KN.ui.toast("カードを読めませんでした"); return; }
      const h = hist();
      const avoid = new Set();
      const max = limit();
      let skips = 0;
      let cur = null;
      const box = node(html`
        <div class="kc">
          <button type="button" class="kc-card js-kc-flip" aria-expanded="false">
            <span class="kc-text js-kc-text"></span>
            <span class="kc-more"><span class="kc-in"><span class="kc-src js-kc-src"></span><span class="kc-note js-kc-note"></span></span></span>
          </button>
        </div>`);
      const card = box.querySelector(".js-kc-flip");
      const foot = node(html`<div class="kc-acts"><button type="button" class="btn js-kc-skip">見送る</button><button type="button" class="btn btn-primary js-kc-take">考えたい</button></div>`);
      const show = () => {
        cur = pick(list, h, avoid);
        if (!cur) { sh.close(); return; }
        avoid.add(cur.id);
        h.r = [cur.id].concat(h.r.filter((x) => x !== cur.id));
        keep(h);
        card.classList.remove("is-open");
        card.setAttribute("aria-expanded", "false");
        card.classList.toggle("is-long", [...cur.text].length > 24);
        box.querySelector(".js-kc-text").textContent = cur.text;
        box.querySelector(".js-kc-src").textContent = cur.source || "";
        box.querySelector(".js-kc-note").textContent = cur.note || "";
      };
      card.addEventListener("click", () => {
        const on = !card.classList.contains("is-open");
        card.classList.toggle("is-open", on);
        card.setAttribute("aria-expanded", String(on));
      });
      foot.querySelector(".js-kc-skip").addEventListener("click", () => {
        KN.motion.fire("select");
        if (cur) { h.s[cur.id] = Date.now(); keep(h); }
        skips += 1;
        if (skips >= max) { sh.close(); KN.ui.toast("今はここまで"); return; }
        show();
      });
      foot.querySelector(".js-kc-take").addEventListener("click", async () => {
        if (!cur) return;
        KN.motion.fire("select");
        const c = cur;
        const had = N.list().find((n) => isSage(n) && headOf(n) === c.text);
        h.t[c.id] = Date.now();
        keep(h);
        sh.close();
        if (had) { KN.ui.toast("先哲にあります", { action: { label: "開く", onClick: () => KN.screens.notes.open(had.id) } }); return; }
        const n = N.draft();
        n.notebook = THINK;
        n.tags = [TAG];
        n.body = bodyOf(c);
        if (!N.put(n)) { KN.ui.toast("ノートに保存できませんでした"); return; }
        await N.flush();
        if (N.pending(n.id)) { KN.ui.toast("ノートに保存できませんでした"); return; }
        if (o && o.onTake) o.onTake(n);
        KN.ui.toast("先哲に置きました", { action: { label: "開く", onClick: () => KN.screens.notes.open(n.id) } });
      });
      const sh = KN.ui.sheet({
        title: "先哲",
        content: box,
        clear: true,
        guard: false,
        grow: o && o.from && o.from.isConnected ? { from: o.from, back: () => (o.from.isConnected ? o.from : null) } : null,
        footer: foot,
      });
      show();
    });
  }

  KN.cards = { open, load, own, isSage, TAG, limit, FILES, KEY };
})();
