/* =========================================================
   困ったときの記録——エラーの控え
   =========================================================

   iPhone だけで起きる不具合を、iPhone の上で拾う（Mac のウェブインスペクタ無しで）。
   `window` の `error`・`unhandledrejection` と、保存の
   失敗（store.js の `save failed`）を、**store の外の鍵**に控えます。
   設定 → 一般 →「困ったときの記録」で一覧とコピー。次のセッションに貼るための控え。

   - 鍵は localStorage `kaimono-note-errors`（Dropbox の鍵と同じ置き方）。記録
     （`kaimono-note-v2`）の外なので、書き出し・自動の控え・Dropbox には乗らない。
     新しい50件だけ残り、古いものは押し出される。
   - 30日より古いものは読むときに捨てる（片付いたものが居座らない）。
   - コピーした時刻を別の鍵（`kaimono-note-errors-seen`）に覚える。それより新しいものだけを「件数」に数え、
     コピーにもそれだけを載せる（無ければ全部）。写したものは一覧の下に分けて出す。
   - 新しい50件まで。持つのは時刻・版・画面・短い文（200字まで）・ファイルと行だけ。
   - エラーの文に利用者の字が混ざることは理屈ではありうる（品名を含む例外など）。
     短く切り、コピーの前に一覧で見える形にする。**日記の保存の道**（diary の
     名のファイル）で起きたものは、文ではなく種類（TypeError など）だけ残す。
   - 同じものが続けて起きたら（毎フレーム投げる、など）一件にまとめて数を足す。
   - どの scripts より先に読む（index.html の先頭）。読み込みの途中で落ちたものも拾う。
     ここで何が起きても、アプリを止めない（どこも try で包む）。 */
(function () {
  "use strict";
  window.KN = window.KN || {};

  const KEY = "kaimono-note-errors";
  const MAX = 50;
  const TEXT_MAX = 200;
  const SAME_MS = 2000;
  const KEEP_MS = 30 * 864e5;
  const SEEN_KEY = "kaimono-note-errors-seen";

  /* 版：配るときに stamp-build.js が index.html の `<meta name="kn-build">` に commit を入れる
     （css/js の `?v=` は各ファイルの中身の印——roadmap-seamless の N3）。手元・単体版では "dev"。 */
  const version = (() => {
    try {
      const m = document.querySelector('meta[name="kn-build"]');
      return (m && m.content) ? m.content.slice(0, 12) : "dev";
    } catch (_) { return "dev"; }
  })();

  function read() {
    try {
      const a = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (!Array.isArray(a)) return [];
      const from = Date.now() - KEEP_MS;
      return a.filter((r) => r && Date.parse(r.at) >= from);
    } catch (_) { return []; }
  }
  function write(list) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); } catch (_) { /* 枠がいっぱい：控えは諦める */ }
  }

  const baseName = (f) => String(f || "").split("?")[0].split("#")[0].split("/").pop();
  function screenNow() {
    try { return (KN.app && KN.app.activeScreen && KN.app.activeScreen()) || ""; } catch (_) { return ""; }
  }

  /** 控える。kind は "error" / "promise" / "save"。 */
  function note(kind, err, where) {
    try {
      const w = where || {};
      const file = baseName(w.file || (err && err.fileName));
      const name = (err && err.name) || "Error";
      let msg = err && err.message != null ? String(err.message) : String(err == null ? "" : err);
      if (err && err.name && msg && msg.indexOf(err.name) !== 0) msg = `${err.name}: ${msg}`;
      /* 日記の保存の道は、種類だけ（本文が文に混ざりうるので）。 */
      if (/diary/i.test(file) || w.diary) msg = name;
      msg = msg.replace(/\s+/g, " ").trim().slice(0, TEXT_MAX);
      const rec = { at: new Date().toISOString(), ver: version, screen: screenNow(), kind,
        msg, file, line: Number(w.line) || null };
      const list = read();
      const last = list[list.length - 1];
      if (last && last.msg === rec.msg && last.file === rec.file && last.line === rec.line
          && Date.now() - Date.parse(last.at) < SAME_MS) {
        last.n = (last.n || 1) + 1;
        last.at = rec.at;
      } else {
        list.push(rec);
      }
      write(list);
    } catch (_) { /* 控えで落ちない */ }
  }

  window.addEventListener("error", (e) => {
    /* 読み込めなかった絵などは ErrorEvent ではない（ここへは泡で来ない）。 */
    if (!e || !(e instanceof ErrorEvent)) return;
    /* ブラウザの無害な知らせ（ResizeObserver が一コマで追いつかなかった）。控えると、
       ほんとうのエラーが50件の枠から押し出される。 */
    if (/ResizeObserver loop/i.test(String(e.message || ""))) return;
    note("error", e.error || e.message, { file: e.filename, line: e.lineno });
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e && e.reason;
    const stack = (r && r.stack) || "";
    const m = /([^\s/()]+\.js)(?:\?[^:\s)]*)?:(\d+)/.exec(stack);
    note("promise", r, m ? { file: m[1], line: m[2] } : {});
  });

  function list() { return read().slice().reverse(); }
  function clear() {
    try { localStorage.removeItem(KEY); localStorage.removeItem(SEEN_KEY); } catch (_) { /* 読めない端末 */ }
  }
  function seenAt() { try { return localStorage.getItem(SEEN_KEY) || ""; } catch (_) { return ""; } }
  /** まだコピーしていないもの（新しい順）。続けて起きて数が増えたものは、時刻が進むのでまた出る。 */
  function unseen() { const s = seenAt(); return list().filter((r) => !s || r.at > s); }
  function markSeen() { try { localStorage.setItem(SEEN_KEY, new Date().toISOString()); } catch (_) { /* 諦める */ } }
  /** 端末の時刻で「2026-11-14 12:45」。 */
  function local(iso) {
    const d = new Date(iso);
    if (!isFinite(d)) return String(iso || "");
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  /* ---------------- 端末の事実 ----------------
     コピーの頭に数行：版・ホーム画面か・persisted・効く機能と、**最後の5回の起動**
     （入口がネットか控えか・入口まで・組み終わりまで・読み直したか）。残すのは時間だけ——
     回数・日付・どの画面かは残さない。鍵は記録の外（`kaimono-note-launches`、上の控えと同じ置き方）。 */
  const LAUNCH_KEY = "kaimono-note-launches";
  const LAUNCH_MAX = 5;
  let persisted = null;
  try { navigator.storage.persisted().then((p) => { persisted = p; }, () => {}); } catch (_) { /* 無い端末 */ }

  function launches() {
    try {
      const a = JSON.parse(localStorage.getItem(LAUNCH_KEY) || "[]");
      return Array.isArray(a) ? a : [];
    } catch (_) { return []; }
  }

  /* 入口を出したのはネットか控えか：Service Worker が覚えている（sw.js の `kn-opened`）。
     Service Worker がいなければネット。答えが来なければ「?」。 */
  function openedFrom() {
    return new Promise((resolve) => {
      try {
        const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
        if (!sw) { resolve("net"); return; }
        const ch = new MessageChannel();
        const t = setTimeout(() => resolve("?"), 1000);
        ch.port1.onmessage = (e) => { clearTimeout(t); resolve((e.data && e.data.from) || "?"); };
        sw.postMessage({ type: "kn-opened" }, [ch.port2]);
      } catch (_) { resolve("?"); }
    });
  }

  /* 読み込んだときに残っていた localStorage の鍵の名（名だけ・中身は読まない・メモリだけ）。いちばん先に
     読むので、この起動で書いた鍵は混ざらない。live-idb が写しから戻したとき、開いた記録の left へ。 */
  let keysAtStart = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k != null) keysAtStart.push(String(k).slice(0, 40));
    }
    keysAtStart = keysAtStart.sort().slice(0, 30);
  } catch (_) { /* 読めない端末 */ }

  /* 隠れていた時間（描画から引く）。rAF は隠れているあいだ来ないので、裏で起動すると
     見えるまでが丸ごと描画に入る（2506662ms の一行）。読み込んだときもう隠れていれば最初から。 */
  let hidMs = 0;
  let hidAt = null;
  try {
    if (document.visibilityState === "hidden") hidAt = 0;
    document.addEventListener("visibilitychange", () => {
      const now = performance.now();
      if (document.visibilityState === "hidden") { if (hidAt == null) hidAt = now; }
      else if (hidAt != null) { hidMs += now - hidAt; hidAt = null; }
    });
  } catch (_) { /* 測れなければ引かない */ }

  /* 押してから絵が変わるまでが遅かった一押し（端末が 104ms 以上だけ知らせる。Event Timing）。一押しに何度か届くので番号で
     まとめる。ms と席だけ・メモリだけ。 */
  const slow = new Map();
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => {
      if (!e.interactionId) return;
      const was = slow.get(e.interactionId);
      slow.set(e.interactionId, [Math.max(e.duration, was ? was[0] : 0), document.documentElement.dataset.screen || "?"]);
      if (slow.size > 200) slow.delete(slow.keys().next().value);
    })).observe({ type: "event", durationThreshold: 104, buffered: true });
  } catch (_) { /* 測れない端末 */ }

  /* ---------------- 手ざわりを、アプリが測る ----------------
     送りと動きの途切れ・押しても返事の無かった一押し・鍵盤のあとのずれ。**この起動のあいだだけ、数と席の名だけ**を持つ
     （保存しない・何を押したかは残さない）。読み方は docs/iphone-check.md の「貼るだけ」。 */
  const LATE = 34;       // コマの間がこれより空いたら途切れ（省電力の 30コマ/秒 は数えない）
  const meter = { roll: { n: 0, late: 0, max: 0, at: "" }, move: { n: 0, late: 0, max: 0, at: "" }, dead: [], off: 0 };
  const seatNow = () => document.documentElement.dataset.screen || "?";
  {
    let run = null;      // 数えている一続き：{ m, until, last }
    const step = (now) => {
      const r = run;
      if (!r) return;
      if (document.hidden) { run = null; return; }
      if (r.last) {
        const gap = now - r.last;
        r.m.n++;
        if (gap > LATE) { r.m.late++; if (gap > r.m.max) { r.m.max = gap; r.m.at = seatNow(); } }
      }
      r.last = now;
      if (now > r.until) run = null; else requestAnimationFrame(step);
    };
    /** kind（roll … 送り・move … 押したあとの動き）を ms のあいだ数える。続けば延ばす。送りが勝つ。 */
    const count = (kind, ms) => {
      const until = performance.now() + ms, m = meter[kind];
      if (run) { run.until = Math.max(run.until, until); if (kind === "roll") run.m = m; return; }
      run = { m, until, last: 0 };
      requestAnimationFrame(step);
    };
    const on = (names, fn) => names.split(" ").forEach((k) => window.addEventListener(k, (e) => { try { fn(e, performance.now()); } catch (_) { /* 測るだけ */ } }, { capture: true, passive: true }));
    let rolled = -1e9;
    on("scroll", (_, t) => { rolled = t; count("roll", 120); });
    /* 押した拍の仕事そのもの（100ms超 の行）は入れない：絵が出た次のコマから。 */
    on("click", (e) => { if (press(e)) tap = null; requestAnimationFrame(() => requestAnimationFrame(() => count("move", 450))); });
    /* 釦を短く押して離したのに、どの釦にも click が来ない（純正なら必ず効く一押し）。送りを止めるための一押しと、手つきが受け取った指は数えない。 */
    let tap = null;
    const press = (e) => e.target.closest && e.target.closest("button, a[href], summary, [role=button]");
    on("pointerdown", (e, t) => {
      const b = e.isPrimary && e.pointerType === "touch" && press(e);
      tap = b && !b.disabled && t - rolled > 250 ? { x: e.clientX, y: e.clientY, t, end: null } : null;
    });
    on("pointermove", (e) => { if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null; });
    on("pointercancel", () => { tap = null; });
    on("touchend", (e) => { if (tap) tap.end = e; });
    on("pointerup", (_, t) => {
      const me = tap;
      if (me && t - me.t < 350) setTimeout(() => { if (tap === me && !(me.end && me.end.defaultPrevented)) { meter.dead.push(seatNow()); tap = null; } }, 700);
    });
    /* 鍵盤をしまったあとも、画面がずれたまま。 */
    on("focusout", () => setTimeout(() => {
      const a = document.activeElement, v = window.visualViewport;
      if (!(a && a.matches("input, textarea, [contenteditable]")) && (window.scrollY > 1 || (v && v.scale === 1 && v.offsetTop > 1))) meter.off++;
    }, 900));
  }
  /** 触った感じの二行：遅かった一押し（遅い順に三つ）・返事の無かった一押し・待たせた回数（app.js の waits）と、途切れ。 */
  function touchLines() {
    const w = KN.app && KN.app.waits, a = [...slow.values()].sort((x, y) => y[0] - x[0]), d = meter.dead;
    const all = performance.eventCounts ? performance.eventCounts.get("click") || 0 : "?";
    const gaps = (m) => `${m.n}コマ中 遅延 ${m.late}${m.late ? `（最長 ${m.at} ${Math.round(m.max)}ms）` : ""}`;
    return [`操作 | タップ ${all}回 | 100ms超 ${a.length}回${a.length ? `（${a.slice(0, 3).map(([ms, at]) => `${at} ${Math.round(ms)}ms`).join("・")}）` : ""}`
      + ` | 反応なし ${d.length}回${d.length ? `（${[...new Set(d)].join("・")}）` : ""}` + (w ? ` | 表示の待機 ${w.n}回${w.n ? `（最長 ${w.max}ms）` : ""}` : ""),
      `描画 | スクロール ${gaps(meter.roll)} | 操作後 ${gaps(meter.move)} | 画面のずれ ${meter.off}回`].join("\n");
  }

  /** app.js の boot() の終わりで一度。 */
  let launched = false;
  function ready() {
    if (launched) return;
    launched = true;
    try {
      const built = Math.round(performance.now());
      const nav = performance.getEntriesByType("navigation")[0];
      const entry = nav ? Math.round(nav.responseEnd) : null;
      const reload = !!(nav && nav.type === "reload");
      /* 関所（sw.js の gate）が版を確かめ終えた時と、最初の絵（顔か、組んだ画面）が出た時。 */
      const at = (e, k) => (e ? Math.round(e[k]) : null);
      const check = at(performance.getEntriesByType("resource").find((e) => /\/_gate\.js/.test(e.name)), "responseEnd");
      const face = window.KN_FACE || "";   // 起動の顔（js/face.js）が出たか。組んだあと消えるので、いま読む
      openedFrom().then((from) => {
        try {
          const a = launches();
          a.push({ from, entry, check, built, reload, face, paint: null, first: null });
          localStorage.setItem(LAUNCH_KEY, JSON.stringify(a.slice(-LAUNCH_MAX)));
          /* 最初の画面を描き終えた時（二度目の rAF）。隠れていた時間は数えず、その秒を hid に残す。 */
          requestAnimationFrame(() => requestAnimationFrame(() => {
            try {
              const now = performance.now();
              const hid = hidMs + (hidAt == null ? 0 : now - hidAt);
              const paint = Math.round(now - hid);
              const b = launches();
              const last = b[b.length - 1];
              if (last && last.built === built && last.paint == null) {
                last.paint = paint;
                last.first = at(performance.getEntriesByName("first-contentful-paint")[0], "startTime");
                if (hid >= 1000) last.hid = Math.round(hid / 1000);
                localStorage.setItem(LAUNCH_KEY, JSON.stringify(b));
              }
            } catch (_) { /* 控えは諦める */ }
          }));
        } catch (_) { /* 控えは諦める */ }
      });
    } catch (_) { /* 控えで落ちない */ }
  }

  function facts() {
    const yes = (b) => (b ? "○" : "×");
    let home = false, sizing = false, autospace = false;
    try { home = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch (_) { /* 無い */ }
    try { sizing = CSS.supports("field-sizing", "content"); autospace = CSS.supports("text-autospace", "normal"); } catch (_) { /* 無い */ }
    const head = `バージョン ${version} | ホーム画面 ${yes(home)} | persisted ${persisted == null ? "?" : yes(persisted)}`
      + ` | field-sizing ${yes(sizing)} | text-autospace ${yes(autospace)}`;
    /* 寸法（題のぼやけの切り分け。端数があれば層が半端な画素に乗っている）。 */
    let size = "";
    try {
      const vv = window.visualViewport;
      const bar = document.querySelector("#head > .topbar");
      const r = bar ? bar.getBoundingClientRect() : null;
      const n = (v) => (v == null ? "?" : Math.round(v * 100) / 100);
      size = `画面サイズ | dpr ${n(window.devicePixelRatio)} | scrollY ${n(window.scrollY)} | inner ${n(window.innerHeight)}`
        + ` | vv ${vv ? `${n(vv.offsetTop)}+${n(vv.height)}×${n(vv.scale)}` : "?"}`
        + ` | ヘッダー ${r ? `${n(r.left)},${n(r.top)} ${n(r.width)}×${n(r.height)}` : "?"}`
        + ` | ${bar ? getComputedStyle(bar).position : "?"}`;
    } catch (_) { /* 測れない */ }
    const from = { net: "ネットワーク", kept: "キャッシュ" };
    const rows = launches().slice().reverse().map((l) => `起動 ${from[l.from] || "?"} | 初期化 ${l.entry == null ? "?" : l.entry + "ms"}`
      + (l.check == null ? "" : ` | 確認 ${l.check}ms`)
      + ` | 初回描画 ${l.paint == null ? "?" : l.paint + "ms"}${l.hid ? `（非表示${l.hid}秒を除く）` : ""}`
      + ` | 構築完了 ${l.built}ms${l.first == null ? "" : ` | 最初の画像 ${l.first}ms`}${l.reload ? " | 再読み込み" : ""}`
      + (l.face == null ? "" : ` | 起動画面 ${{ whole: "全体", home: "枠のみ" }[l.face] || "なし"}`));
    /* 鍵盤の寸法が届いた時（app.js の kbLog）：出＝欄に入った・入＝離れた。ms・可視の高さ・窓のずれ。 */
    const keys = ((KN.app && KN.app.kbLog) || []).filter((r) => r.length > 1)
      .map((r) => `${r[0]} ${r.slice(1, 9).map(([t, h, o]) => `${t}ms ${h}${o ? "+" + o : ""}`).join("・")}`).join(" ／ ");
    /* 記録の大きさと、大きい棚（鍵の名前と字数だけ。中身は出さない）。枠は iPhone でおよそ260万字。 */
    let parts = "";
    try {
      const raw = KN.store && localStorage.getItem(KN.store.KEY);
      if (raw) {
        const o = JSON.parse(raw);
        const top = Object.keys(o).map((k) => [k, JSON.stringify(o[k] ?? null).length]).sort((a, b) => b[1] - a[1]).slice(0, 5);
        parts = `データ ${raw.length}文字 | ` + top.map(([k, n]) => `${k} ${n}`).join(" | ");
      }
    } catch (_) { /* 測れない */ }
    /* 枠を分け合う鍵の合計（記録・自動の控え・そのほか）。読むだけ。 */
    let room = "";
    try {
      let all = 0, snap = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const n = k.length + (localStorage.getItem(k) || "").length;
        all += n;
        if (k === "kaimono-note-snapshots") snap = n;
      }
      room = `使用量 計 ${all}文字 | 自動バックアップ ${snap}文字`;
    } catch (_) { /* 測れない */ }
    /* Dropbox に届いているか（保1）：最後に届いた時刻と大きさ・送りかけの位置・止まっている理由。件数には数えない。 */
    let dbx = "";
    try {
      const d = KN.dropbox && KN.dropbox.status();
      if (d && d.connected) {
        const mb = (n) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}MB` : `${Math.round(n / 1e3)}KB`);
        dbx = `Dropbox | 送信済み ${d.sent ? `${local(d.sent.at)} ${mb(d.sent.bytes)}${d.sent.raw ? `（元 ${mb(d.sent.raw)}）` : ""}` : "-"}`
          + (d.part ? ` | 送信途中 ${mb(d.part.offset)}/${mb(d.part.size)}` : "") + (d.sender ? "" : " | この端末からは送信しない")
          + (d.error ? ` | ${d.error}` : "");
      }
    } catch (_) { /* 測れない */ }
    let hand = "";
    try { hand = touchLines(); } catch (_) { /* 測れない */ }
    return [head, dbx, size, parts, room, snapLine, ...rows, hand, keys && `キーボード | ${keys}`].filter(Boolean).join("\n");
  }

  /* ---------------- 控え一件の内訳（総点検 B2 の案C を決める物差し） ----------------
     いちばん新しい自動の控えを、日記の日・ノート・そのほかの記録（鍵ごと）に割って数と字数。いちばん古い控えと
     同じ中身のものの数も（同じ中身を一度だけ持つ形にしたら、どれだけ減るかの見当）。**読むだけ。** 出すのは数と
     鍵の名前だけ——中身・題・日付は出さない。重いので、困ったときの記録を開いたときだけ（settings-look.js）。 */
  let snapLine = "", snapAt = 0, snapRun = null;
  function snapSplit(b) {
    if (!b || typeof b.payload !== "string") return null;
    const st = JSON.parse(b.payload) || {};
    const arc = st.archive || {};
    const rest = new Map();
    const put = (k, v) => rest.set(k, JSON.stringify(v === undefined ? null : v));
    Object.keys(st).forEach((k) => { if (k !== "archive") put(k, st[k]); });
    Object.keys(arc).forEach((k) => { if (k !== "days") put(`archive.${k}`, arc[k]); });
    let notes = [];
    if (typeof b.notes === "string") {
      const book = JSON.parse(b.notes) || {};
      notes = (book.notes || []).map((n) => JSON.stringify(n));
      Object.keys(book).forEach((k) => { if (k !== "notes") put(`noteBook.${k}`, book[k]); });
    }
    return { days: (arc.days || []).map((d) => JSON.stringify(d)), notes, rest,
      payload: b.payload.length, nb: typeof b.notes === "string" ? b.notes.length : 0 };
  }
  function snapParts() {
    if (snapRun && Date.now() - snapAt < 60e3) return snapRun;
    snapAt = Date.now();
    snapRun = (async () => {
      try {
        if (!KN.backup || !KN.idb || !KN.idb.available()) return "";
        await KN.backup.ready();
        const heads = KN.backup.list().filter((h) => !h.ls && h.id != null);   // 新しい順
        if (!heads.length) { snapLine = "最新のバックアップ なし"; return snapLine; }
        const nw = heads[0], old = heads[heads.length - 1];
        /* 部品の形（案C）の控えは組み直して読む（KN.backup.text）。 */
        const bodyAt = async (h) => ({ payload: await KN.backup.text(h.at).catch(() => null),
          notes: h.nb != null ? await KN.backup.text(h.at, { notes: true }).catch(() => null) : null });
        const A = snapSplit(await bodyAt(nw));
        if (!A) { snapLine = "最新のバックアップ 読み込み不可"; return snapLine; }
        const B = old === nw ? null : snapSplit(await bodyAt(old));
        const sum = (a) => a.reduce((n, s) => n + s.length, 0);
        const max = (a) => a.reduce((n, s) => Math.max(n, s.length), 0);
        const same = (a, b) => { if (!b) return 0; const s = new Set(b); return a.filter((x) => s.has(x)).length; };
        const ago = B ? Math.round((Date.parse(nw.at) - Date.parse(old.at)) / 864e5 * 10) / 10 : 0;
        const row = (name, a, b) => ` ${name} ${a.length}件 ${sum(a)}文字 最大 ${max(a)}${B ? ` | 同一 ${same(a, b)}件` : ""}`;
        const keys = [...A.rest].map(([k, v]) => [k, v.length, !!B && B.rest.get(k) === v]).sort((x, y) => y[1] - x[1]);
        /* 違う鍵は全部（変わるものの大きさ）、同じ鍵は大きい6つ。比べる控えが無ければ大きい8つ。 */
        const shown = B ? keys.filter((k) => !k[2]).concat(keys.filter((k) => k[2]).slice(0, 6)) : keys.slice(0, 8);
        snapLine = [
          `最新のバックアップ 計 ${A.payload + A.nb}文字（データ ${A.payload}・ノート ${A.nb}）| 保存数 ${heads.length}件 | `
            + (B ? `比較対象 ${ago}日前` : "比較対象 なし"),
          row("日記", A.days, B && B.days),
          row("ノート", A.notes, B && B.notes),
          ` 分割形式 ${heads.filter((h) => h.r).length}件（完全なデータもあり ${heads.filter((h) => h.r && h.w).length}件）| 分割データ ${heads.reduce((n, h) => n + (h.add || 0), 0)}文字`,
          ` その他 ${keys.length}項目 ${keys.reduce((n, k) => n + k[1], 0)}文字 | ${B ? `同一 ${keys.filter((k) => k[2]).length}項目 | ` : ""}`
            + shown.map(([k, n, s]) => `${k} ${n}${B ? `（${s ? "同一" : "相違"}）` : ""}`).join("・"),
        ].join("\n");
      } catch (_) { snapLine = "最新のバックアップ 測定不可"; }
      return snapLine;
    })();
    return snapRun;
  }

  /** コピーする字。端末の事実のあとに、いちばん新しいものから。 */
  function text() {
    const fresh = unseen();
    return [facts(), ...(fresh.length ? fresh : list()).map((r) => [local(r.at), r.ver, r.screen || "-", r.kind, r.file ? `${r.file}:${r.line || "?"}` : "-",
      r.n ? `×${r.n}` : "", r.msg].filter(Boolean).join(" | "))].join("\n");
  }

  KN.errlog = { note, list, unseen, markSeen, clear, text, ready, launches, snapParts, KEY, LAUNCH_KEY, version,
    keysAtStart: () => keysAtStart.slice() };
})();
