/* =========================================================
   くらしノート — ことばカード（先哲）：data/cards/ から一枚を引く紙と、考えたいのノート
   仕様は docs/cards-spec.md。一枚ずつ、原文だけ大きく →「考えたい」で解説（読み・意味・背景・身近な例・別の見方・問い。心理の束は例と問いなしで、用語の隣に年と提唱者 by）→「ノートで考える」でノート。ほかは「見送る」（30日出にくく）と「次へ」（印なし）。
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
  /* 机と紙は別々の出会い（visit）で h を持つ——書く前に端末の今の履歴と合わせる（片方が他方の「ノートにした」を消さないように）。 */
  function sync(h) {
    const cur = hist();
    h.s = { ...cur.s, ...h.s };
    h.t = { ...cur.t, ...h.t };
    h.r = [...new Set(h.r.concat(cur.r))];
    return h;
  }
  function keep(h) {
    sync(h);
    const now = Date.now();
    Object.keys(h.s).forEach((k) => { if (!(now - h.s[k] < SKIP_DAYS * DAY)) delete h.s[k]; });
    h.r = h.r.slice(0, RECENT);
    try { localStorage.setItem(KEY, JSON.stringify(h)); } catch (_) { /* 書けなければ覚えないだけ */ }
  }

  /** 一枚を引く：考えたいにしたもの・この紙で出したものは引かない。最近出したものは避ける（出尽くしたら避けない）。
      見送って30日のうちは重さ 1/10。 */
  function pick(all0, h, avoid) {
    const now = Date.now();
    const list = full(all0);
    sync(h);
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

  /* 解説（docs/cards-spec.md「決めたこと」）：読み（読めないものだけ）・意味・背景・身近な例・別の見方・考えるための問い。
     前の形（note だけ）は意味として読む。欄の無いものは出さない。 */
  const EX = [["yomi", "読み"], ["mean", "意味"], ["ctx", "背景"], ["ex", "身近な例"], ["alt", "別の見方"]];
  const exOf = (c) => ({ yomi: c.yomi || "", mean: c.mean || c.note || "", ctx: c.ctx || "", ex: c.ex || "", alt: c.alt || "",
    qs: Array.isArray(c.qs) ? c.qs.filter((q) => typeof q === "string" && q.trim()) : [] });
  /* 解説がそろった一枚（問いのあるもの、または例・問いを置かず by のある形）。一枚でもあれば、そろったものだけを引く（薄い解説を出さない）。 */
  const full = (list) => { const f = list.filter((c) => exOf(c).qs.length || c.by); return f.length ? f : list; };

  /* 「ノートで考える」のノートの本文：原文／— 出典／（空行）読み：・意味：・背景：・身近な例：・別の見方：・問い：（一つ一行）／
     （空行）日付。自分の行は、このほかの中身のある行（その下に書く）。問いは「？」で始めない（問いの面に混ぜない）。 */
  const DATE = /^\d{1,2}月\d{1,2}日\([日月火水木金土]\)$/;
  const MINE_NOT = /^(— |読み：|意味：|背景：|文脈：|身近な例：|別の見方：|問い：)/;
  const dateLine = () => { const k = U.todayKey(); const d = U.dayDate(k); return `${d.getMonth() + 1}月${d.getDate()}日(${U.weekdayJa(k)})`; };
  function bodyOf(c) {
    const ex = exOf(c);
    const head = [c.text, c.source ? `— ${c.source}` : ""].filter(Boolean).join("\n");
    const lines = EX.filter(([k]) => ex[k]).map(([k, w]) => `${w}：${ex[k]}`).concat(ex.qs.map((q) => `問い：${q}`)).join("\n");
    return [head, lines, dateLine()].filter(Boolean).join("\n\n");
  }
  const headOf = (n) => (n.body.split("\n").find((l) => l.trim()) || "").trim();
  const isSage = (n) => !!n && Array.isArray(n.tags) && n.tags.includes(TAG);
  /** 自分の行を足したか（原文・出典・解説・日付だけの行のほかに中身があるか）。 */
  function own(n) {
    const lines = String(n.body || "").split("\n").map((l) => l.trim()).filter(Boolean);
    return lines.slice(1).some((l) => !MINE_NOT.test(l) && !DATE.test(l)) || (!!String(n.title || "").trim() && n.title.trim() !== lines[0]);
  }

  /* 一度の出会い（visit）：開いたとき（読み込み・2分より長く離れて戻る・紙を開く）に新しく。見送りはここで数える（画面に出さない）。
     open＝「考えたい」で解説を開いた。開いたあとの押し口は「ノートで考える」。 */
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
  /** 見送る（解説を開く前でも後でも）：30日は出にくく。次へ（mark なし）は印をつけず次の一枚だけ。どちらも上限に数え、達したら終わり（end）。 */
  function skip(list, v, mark = true) {
    if (v.cur && mark) { v.h.s[v.cur.id] = Date.now(); keep(v.h); }
    v.skips += 1;
    if (v.skips >= limit()) { v.cur = null; v.end = true; return null; }
    return next(list, v);
  }
  const openNoteOf = (id) => {
    if (KN.app.activeScreen && KN.app.activeScreen() !== "notes") KN.app.showScreen("notes");
    KN.screens.notes.open(id);
  };
  /** ノートで考える：冊 thinking・タグ先哲のノート（既存のノートの保存のまま）。同じ原文の先哲があれば作らず開く口だけ。 */
  async function take(v, onTake) {
    const N = KN.notes, c = v.cur;
    if (!c || !N || N.state() !== "on") return;
    v.cur = null;
    v.end = true;
    /* 使った印は、ノートに置けてから。置けなければ、その一枚が机に戻る。 */
    const used = () => { v.h.t[c.id] = Date.now(); keep(v.h); };
    const no = () => { v.cur = c; v.end = false; KN.ui.toast("ノートに保存できませんでした"); };
    const had = N.list().find((n) => isSage(n) && headOf(n) === c.text);
    if (had) { used(); KN.ui.toast("「先哲の言葉」に追加済みです", { action: { label: "開く", onClick: () => openNoteOf(had.id) } }); return; }
    const n = N.draft();
    n.notebook = THINK;
    n.tags = [TAG];
    n.body = bodyOf(c);
    if (!N.put(n)) { no(); return; }
    await N.flush();
    if (N.pending(n.id)) { no(); return; }
    used();
    if (onTake) onTake(n);
    KN.ui.toast("「先哲の言葉」に追加しました", { action: { label: "開く", onClick: () => openNoteOf(n.id) } });
  }

  /** 一枚を押さえたとき（js/ui.js の pressMenu）。 */
  function menuOf(v, done) {
    const c = v.cur, text = [c.text, c.by, c.source && `— ${c.source}`].filter(Boolean).join("\n");
    return [
      { icon: "copy", label: "コピー", onPick: () => U.copy(text).then((ok) => KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした")) },
      navigator.share && { icon: "upload", label: "共有", onPick: () => { navigator.share({ text }).catch(() => {}); } },
      { icon: "notes", label: "ノートに追加", onPick: () => { const t = take(v); done(); return t.then(done); } },
      { icon: "rows", label: "先哲の言葉の一覧", line: true, onPick: () => { KN.app.showScreen("notes"); KN.screens.notes.sages(); } },
    ].filter(Boolean);
  }

  /* 一枚の中身（紙と机で同じ組み）：原文だけ → 「考えたい」で解説と出典が下に開く（その場で広げる）。 */
  const cardHtml = (cls) => html`
    <div class="kc-card ${cls || ""}">
      <p class="kc-text"><span class="js-kc-text"></span><span class="kc-by js-kc-by"></span></p>
      <div class="kc-more"><div class="kc-in">
        <dl class="kc-ex">
          ${EX.map(([k, w]) => html`<div class="kc-ex-row js-kc-${k}"><dt>${w}</dt><dd></dd></div>`)}
          <div class="kc-ex-row js-kc-qs"><dt>考えるための問い</dt><dd><ul class="kc-qs"></ul></dd></div>
        </dl>
        <p class="kc-src js-kc-src"></p>
      </div></div>
    </div>`;
  /** box … 一枚と押し口を含む器。押し口の字は、開く前「考えたい」・開いたあと「ノートで考える」。 */
  function paintCard(box, v) {
    const c = v.cur;
    if (!c) return;
    const ex = exOf(c);
    const card = box.querySelector(".kc-card");
    card.classList.toggle("is-open", v.open);
    card.classList.toggle("is-long", [...c.text].length > 24);
    box.querySelector(".js-kc-text").textContent = c.text;
    const by = box.querySelector(".js-kc-by");
    /* 頭の年は紙では左の列に立つ（css の .kc-y）。 */
    const y = /^(前?\d{1,4}(?:年?頃?)?)\s+(.+)$/.exec(c.by || "");
    if (y) by.replaceChildren(node(html`<i class="kc-y">${y[1]}</i>`), ` ${y[2]}`); else by.textContent = c.by || "";
    by.hidden = !c.by;
    EX.forEach(([k]) => {
      const row = box.querySelector(`.js-kc-${k}`);
      row.hidden = !ex[k];
      row.querySelector("dd").textContent = ex[k];
    });
    const qs = box.querySelector(".js-kc-qs");
    qs.hidden = !ex.qs.length;
    qs.querySelector("ul").replaceChildren(...ex.qs.map((q) => { const li = document.createElement("li"); li.textContent = q; return li; }));
    box.querySelector(".js-kc-src").textContent = c.source ? `— ${c.source}` : "";
    box.querySelector(".kc-more").setAttribute("aria-hidden", String(!v.open));
    const t = box.querySelector(".js-kc-take-t");
    if (t) t.textContent = v.open ? "ノートで考える" : "考える";
  }

  /** 先哲の紙（ノートの先哲の面の「一枚ひく」）。o.from … 膨らむ元のカード、o.onTake … ノートを置けたあと（面の組み直し）。 */
  function open(o) {
    const N = KN.notes;
    if (!N || N.state() !== "on") return;
    load().then((list) => {
      if (!list.length) { KN.ui.toast("カードを読み込めませんでした"); return; }
      const v = visit();
      const box = node(html`<div class="kc">${cardHtml()}</div>`);
      const foot = node(html`<div class="kc-acts"><button type="button" class="btn btn-soft js-kc-skip">スキップ</button><button type="button" class="btn btn-soft js-kc-next">次へ</button><button type="button" class="btn btn-primary js-kc-take"><span class="js-kc-take-t">考える</span></button></div>`);
      const paint = () => paintCard(sh.el, v);
      const onSkip = (mark) => () => {
        KN.motion.fire("select");
        skip(list, v, mark);
        if (v.end) { sh.close(); KN.ui.toast("今はここまで"); return; }
        paint();
      };
      foot.querySelector(".js-kc-skip").addEventListener("click", onSkip(true));
      foot.querySelector(".js-kc-next").addEventListener("click", onSkip(false));
      foot.querySelector(".js-kc-take").addEventListener("click", () => {
        if (!v.cur) return;
        KN.motion.fire("select");
        if (!v.open) { v.open = true; paint(); return; }
        const t = take(v, o && o.onTake);
        sh.close();
        return t;
      });
      const sh = KN.ui.sheet({
        title: "先哲の言葉",
        content: box,
        clear: true,
        guard: false,
        grow: o && o.from && o.from.isConnected ? { from: o.from, back: () => (o.from.isConnected ? o.from : null) } : null,
        footer: foot,
      });
      if (!next(list, v)) { sh.close(); return; }
      paint();
    });
  }

  /* ---- 今日の机（archive の席1。日記の一行と今日の問いのあいだ。docs/cards-spec.md） ----
     読み込み・2分より長く離れて戻ると新しい一枚（今日の問いと同じ）。机は store が変わるたびに組み直すので、
     出会いはここに持つ（組み直しでは替えない）。見送りの上限・ノートで考えるで「今はここまで」、次に開くまでそのまま。
     daily は評価しない（tests/daily-rules.js）——その言葉を含む一枚は机に出さない（先哲の紙には出る）。 */
  const NOT_DAILY = /目標|連続|達成|割合|先月|前月|平均|記録更新|ストリーク|サボ|がんば|頑張|未記入|書いていない|空白|できなかった/;
  const forDesk = (list) => list.filter((c) => !NOT_DAILY.test([c.text, c.by, c.source, c.note, c.yomi, c.mean, c.ctx, c.ex, c.alt].concat(c.qs || []).join("")));
  let deskV = null, deskEl = null, away = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { away = Date.now(); return; }
    if (away && Date.now() - away > 2 * 60 * 1000) { deskV = null; const el = document.querySelector("#screen-archive .kc-desk"); if (el) paintDesk(el); }
    away = 0;
  });
  function paintDesk(el) {
    if (!all) return;
    const list = forDesk(all);
    if (!deskV) { deskV = visit(); next(list, deskV); }
    const end = deskV.end || !deskV.cur;
    el.hidden = !list.length;
    el.querySelector(".kc-card").hidden = end;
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
        <span class="kc-desk-t">先哲の<wbr>言葉</span>
        ${cardHtml("is-desk")}
        <p class="kc-end js-kc-end" hidden>今はここまで</p>
        <div class="kc-desk-acts">
          <button type="button" class="think-today-go js-kc-take">${U.icon("quote")}<span class="js-kc-take-t">考える</span></button>
          <button type="button" class="think-today-other js-kc-next">次へ</button>
          <button type="button" class="think-today-other js-kc-skip">スキップ</button>
        </div>
      </section>`);
    deskEl = el;
    const onSkip = (mark) => () => {
      if (!deskV || !all) return;
      KN.motion.fire("select");
      skip(forDesk(all), deskV, mark);
      paintDesk(el);
    };
    el.querySelector(".js-kc-skip").addEventListener("click", onSkip(true));
    el.querySelector(".js-kc-next").addEventListener("click", onSkip(false));
    el.querySelector(".js-kc-take").addEventListener("click", () => {
      if (!deskV || !deskV.cur) return;
      KN.motion.fire("select");
      if (!deskV.open) { deskV.open = true; paintDesk(el); return; }
      const t = take(deskV);
      paintDesk(el);
      return t.then(() => paintDesk(el));
    });
    KN.ui.pressMenu(el.querySelector(".kc-card"), () => (deskV && deskV.cur ? menuOf(deskV, () => paintDesk(el)) : []));
    if (all) paintDesk(el);
    else load().then(() => { if (el.isConnected || el === deskEl) paintDesk(el); });
    return KN.keep.row(el);
  }

  KN.cards = { open, desk, load, own, isSage, TAG, limit, FILES, KEY };
})();
