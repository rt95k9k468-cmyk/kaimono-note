/* =========================================================
   くらしノート — 写しの端末（docs/desk.md「段15 の設計」。パソコン・iPad）

   主の一台（iPhone）が Dropbox に置く今の控え `kurashi-latest.json` を読み、
   データの欄だけを記憶の state に差し替えて見せます。入れるのは設定で
   （「iPhone の写しを見る」。この端末だけの印 store.REPLICA_KEY）。

   - 写しは記録にしない。字は大きな保存場所の meta の "replica" に置く（棚は足さない＝版を上げない）。
     記録（kaimono-note-v2）は store が書かない。
   - 写しのあいだは、自動の控え・記録の写し・日記の写し・過去のやることの棚・中継所・鳴らす役・通知を
     動かさない（ここで口を差し替える。中身には触れない）。控えは Dropbox へ送らない。ノートは今の同期。
   - 版（rev）が変わったときだけ読む：開いた・前に出た・見えているあいだ EVERY おき・引いて読み直す。
   - iPhone だけの操作（やることの済みほか）は薄く、押せば「iPhoneで操作できます」。
     ほかの道からの書き換えは store の update が写しへ戻す。
   - 困ったときだけ歯車に点（trouble。設定の頭に一行）：読めない（fail）・届かないまま3日（far）・
     写しの元が置かれてから3日（old）。数は出さない。確かめた時刻は OK_KEY（印は store が書き直すので別）。
   - 段3（docs/sync.md）：出どころを部屋に（FROM が "room" で、部屋につないであるときだけ。既定は切ったまま）。
     Dropbox の控えは戻る先と inboxSeen（受け箱の重ねを外す印。部屋には無い欄）・並びの目安に使う。取れない・
     鍵が無い・作り直されたときは Dropbox の写しへ黙って戻る。紙が開いているあいだは当てず、15秒おきに待つ。
   - 対2（docs/sync.md「対等にする」）：この端末でも編集する（写しをやめて、部屋の中身で始める）・閲覧専用へ戻る。
     下の「この端末でも編集」。始められなければ写しへ戻す。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const store = KN.store;
  const LATEST = "/kurashi-latest.json";
  const META = "replica";
  const EVERY = 3 * 60 * 1000;
  const OK_KEY = "kn-replica-ok";
  const FROM = "kn-replica-from";   // "room" なら部屋から（記録の外。kn-replica は store が書き直すので別）
  const WAIT_SHEET = 15000;
  const DAY = 86400000;
  const STUCK = 3;     // 送れないまま3日（backup.js の REMIND_STUCK_DAYS・notes-sync の STUCK）と同じ
  const MOVE = "kn-move";     // 写しから替える途中（"1"。読み直しをまたぐ）
  const GUEST = "kn-guest";   // 部屋の中身で始めた、iPhone でない端末（"1"）：中継所・鳴らす・控えを送るのは iPhone だけ
  const WHY = "kn-move-why";  // 始められなかったわけ（読み直したあとの一言。sessionStorage）
  const mine = (k) => { try { return localStorage.getItem(k) === "1"; } catch (_) { return false; } };
  const on = store.replica();
  const moving = !on && mine(MOVE), guest = !on && mine(GUEST);
  const listeners = new Set();
  let info = null;     // { rev, at }（at は Dropbox に置かれた時刻）
  let text0 = "";      // いま見せている控えの字（足した依頼を重ね直すため）
  let n0 = 0;          // それが部屋の写しなら、組んだ数（KN.sync.read の n。届いた直しを重ねるかの目安）
  let busy = null;
  let failed = "";     // "" | "far"（届かない）| "fail"（届いたが読めない）。いちばん新しい一回
  let need = false;    // Dropbox がつながっていない（待っても直らない）
  let dbText = "";     // Dropbox の写しの字（部屋から見せているあいだも、戻る先として持つ）
  let fromRoom = false; // いま見せているのが部屋の中身
  let roomBusy = null, roomAgain = false, sheetTimer = 0, roomLast = null, roomN = 0;

  function readMark() {
    try {
      const v = JSON.parse(localStorage.getItem(store.REPLICA_KEY) || "null");
      return v && typeof v === "object" ? v : null;
    } catch (_) { return null; }
  }

  /* 入れる・切る。どちらも読み直して始め直す（記録には触れない。切れば前からの記録のまま開く）。
     設定は印に残す（次に入れたときのため）。編集していた端末は、いまの設定を持っていく。 */
  function setOn(v, now) {
    const cur = readMark();
    const settings = now || (on && store.get().settings) || (cur && cur.settings) || store.get().settings;   // 写しのあいだは記憶のほうが新しい（印へはあとから書く）
    localStorage.setItem(store.REPLICA_KEY, JSON.stringify({ on: !!v, settings }));
    if (v) unmark();
    try { if (v) localStorage.setItem(OK_KEY, new Date().toISOString()); else localStorage.removeItem(OK_KEY); } catch (_) { /* 印が無くても動く */ }
    const gone = !v && KN.idb && KN.idb.available()
      ? KN.idb.run(["meta"], "readwrite", (t) => { t.objectStore("meta").delete(META); }).catch(() => {})
      : null;
    const notes = KN.notes && KN.notes.flush ? KN.notes.flush() : null;
    Promise.race([Promise.all([gone, notes]).catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))])
      .then(() => (KN.app && KN.app.reloadHere ? KN.app.reloadHere() : location.reload()));
  }

  function unmark() { [MOVE, GUEST].forEach((k) => { try { localStorage.removeItem(k); } catch (_) { /* 次に */ } }); }

  /* ---- この端末でも編集（docs/sync.md 対2） ----
     ready（合うかを見て、件数を返す。何も書かない）→ 設定が件数と控えの名を言って訊く → moveIn（印を置いて読み直す）→
     move（覆いの下で KN.sync.seed()：控え「同期を始める前」→ 部屋の中身。だめなら写しへ戻す）。戻るのは moveOut。 */
  const say = (m) => new Error(m);
  const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));

  /** iPhone が Dropbox に置いた今の控えの字。 */
  async function latest() {
    const db = KN.dropbox && KN.dropbox.api;
    try {
      if (db && await db.ready()) {
        const d = await db.call(db.CONTENT, "/2/files/download", { arg: { path: LATEST }, raw: true });
        if (d.res.ok) return await KN.dropbox.unpack(await d.res.arrayBuffer());
      }
    } catch (_) { /* 下で言う */ }
    throw say("Dropbox から iPhone のバックアップを読み込めませんでした");
  }

  /** 始めてよいか：受け箱と送り待ちが空・部屋の中身が iPhone の控えと一件も違わない。よければ { room, own }（件数。own は隠れている前からの記録、無ければ null）。
      だめなら、わけを投げる（far … 棚ごとの違う件数）。 */
  async function ready() {
    const I = KN.deskInbox, sync = KN.sync;
    if (on) {
      if (I) await I.send();
      await refresh();
      if (sync.status().out) await sync.now();
    }
    if ((I && I.waiting()) || (on && sync.status().out)) throw say("この端末での変更が、まだ iPhone に取り込まれていません。iPhone でアプリを開いてください");
    const { s, far, n } = await sync.survey(await latest());
    if (n) throw Object.assign(say("サーバーと iPhone のバックアップが一致していません"), { far });
    let raw = null;
    try { raw = localStorage.getItem(store.KEY); } catch (_) { throw say("この端末のデータを読み込めていません"); }
    const own = raw ? store.countsOf(store.peek(raw)) : null;
    return { room: store.countsOf(s), own: own && Object.values(own).some(Boolean) ? own : null };
  }

  function moveIn() {
    localStorage.setItem(MOVE, "1");
    if (!/iPhone/.test(navigator.userAgent || "")) localStorage.setItem(GUEST, "1");
    setOn(false);
  }

  /** 写しで使っていた設定（替える途中だけ。seed が引く）。 */
  const lookOf = () => { const m = moving ? readMark() : null; return (m && m.settings) || null; };

  async function move() {
    const el = KN.util.node(KN.util.html`<div class="move-cover" role="status"><p>iPhone のデータを読み込んでいます</p></div>`);
    document.body.appendChild(el);
    try {
      const st = () => KN.sync.status(), t0 = Date.now();
      while (!KN.sync || /^(idle|loading)$/.test(st().phase)) { if (Date.now() - t0 > 30000) throw say("この端末では使えません"); await nap(100); }
      /* 起動の突き合わせが済んで、この窓が回す役になるまで。ほかの窓が終えたら、読み直して合わせる。 */
      while (!st().lock) {
        if (!mine(MOVE)) { reload(); return; }
        if (!st().joined || st().phase === "off" || Date.now() - t0 > 60000) throw say("ほかのウィンドウを閉じてから、もう一度お試しください");
        await nap(100);
      }
      if (!st().seeded) await KN.sync.seed().catch((err) => { if (!st().seeded) throw err; });   // 途中で閉じた続きは、同期の側が先に始めていることがある
    } catch (err) {
      try { sessionStorage.setItem(WHY, (err && err.message) || "始められませんでした"); } catch (_) { /* 言えなくても戻す */ }
      setOn(true);
      return;
    }
    try { localStorage.removeItem(MOVE); } catch (_) { /* 次に開いたとき、seeded を見て外す */ }
    el.remove();
    if (KN.ui) KN.ui.toast("この端末でも編集できるようになりました");
  }

  /** 閲覧専用へ戻る。送り切れなければ false（force … 切り残しがあっても戻る。記録はこの端末に残る）。 */
  async function moveOut(force) {
    if (!(await KN.sync.drain()) && !force) return false;
    try { localStorage.setItem(FROM, "room"); } catch (_) { /* Dropbox の写しから */ }   // iPhone の控えには、この端末で足した分がまだ無いことがある
    setOn(true, store.get().settings);
    return true;
  }
  const reload = () => (KN.app && KN.app.reloadHere ? KN.app.reloadHere() : location.reload());

  /* ほかの窓が写しを入れた・切った：この窓も同じ側で開き直す（前の側のまま書くと、同期の覚えを二つの窓が別々に進める）。 */
  window.addEventListener("storage", (e) => {
    if (e.key !== store.REPLICA_KEY) return;
    const m = readMark();
    if (!!(m && m.on === true) !== on) reload();
  });

  /* 足した依頼（js/desk-inbox.js）を写しの上に重ねて見せる。 */
  function show(text, n) {
    store.showReplica(text, (s) => { if (KN.sync) KN.sync.lay(s, n); if (KN.deskInbox) KN.deskInbox.lay(s); });
    text0 = text;
    n0 = n || 0;
  }
  function redraw() { if (on && text0) { try { show(text0, n0); } catch (err) { console.warn("replica redraw", err); } } }

  function changed() { listeners.forEach((fn) => { try { fn(); } catch (err) { console.error(err); } }); }

  /* 最後に Dropbox の今の控えと突き合わせられた時刻（入れたときから数える）。 */
  function okAt() { try { return localStorage.getItem(OK_KEY) || ""; } catch (_) { return ""; } }
  function seen() { try { localStorage.setItem(OK_KEY, new Date().toISOString()); } catch (_) { /* 次に */ } }
  const ago = (iso, now) => { const t = iso ? new Date(iso).getTime() : NaN; return isFinite(t) ? Math.floor((now - t) / DAY) : null; };

  /** 困ったときだけ "fail" | "far" | "old"、ふだんは null（歯車の点・設定の頭の一行）。 */
  function trouble(now) {
    if (!on) return null;
    const t = now || Date.now();
    if (failed === "fail") return "fail";
    if (need) return "far";
    if (failed === "far") { const d = ago(okAt(), t); if (d !== null && d >= STUCK) return "far"; }
    const d = ago(info && info.at, t);
    return d !== null && d >= STUCK ? "old" : null;
  }
  function ended(kind, lack) {
    const was = trouble();
    failed = kind;
    need = !!lack;
    if (!kind) seen();
    if (trouble() !== was) changed();
  }

  function keep(v) {
    if (!KN.idb || !KN.idb.available()) return Promise.resolve();
    return KN.idb.run(["meta"], "readwrite", (t) => { t.objectStore("meta").put({ k: META, v }); })
      .catch((err) => console.warn("replica not kept", err));
  }

  /** 版が変わっていれば読む。読めたら true。 */
  function refresh() {
    if (!on) return Promise.resolve(false);
    if (busy) return busy;
    busy = look().finally(() => { busy = null; });
    return busy;
  }
  async function look() {
    const db = KN.dropbox && KN.dropbox.api;
    let text = null;
    let got = false;   // 中身まで届いた（あとで解けない・読めないのは fail）
    try {
      if (!db || !(await db.ready())) { ended("far", true); return false; }
      const m = await db.call(db.API, "/2/files/get_metadata", { json: { path: LATEST } });
      const rev = m.res.ok && m.body && m.body.rev;
      if (!rev) { ended("far"); return false; }
      if (info && info.rev === rev) { ended(""); return false; }
      const d = await db.call(db.CONTENT, "/2/files/download", { arg: { path: LATEST }, raw: true });
      if (!d.res.ok) { ended("far"); return false; }
      const buf = await d.res.arrayBuffer();
      got = true;
      text = await KN.dropbox.unpack(buf);   // gzip の最新も（保1 ⑤）
      if (fromRoom && roomLast) { JSON.parse(text); dbText = text; show(compose(roomLast), roomN); }
      else { show(text); dbText = text; }
      info = { rev, at: m.body.server_modified || "" };
      await keep({ ...info, text });
      failed = "";
      need = false;
      seen();
      changed();
      return true;
    } catch (err) {
      console.warn("replica not read", err);
      /* 字まで届いて写せなかった（壊れた控え）は待っても直らない。届かないのは3日待つ。 */
      ended(got ? "fail" : "far");
      return false;
    }
  }

  /* ---- 写しのあいだ、記録まわりの口を動かないものに ---- */

  const done = () => Promise.resolve(), nop = () => {};
  const put = (M, over) => { if (M) Object.assign(M, over); };
  /* 中継所を見に行く・鳴らす・端末の外の控えの見張りは iPhone だけ（写しの端末も、この端末でも編集する端末も）。 */
  function holdPhone() {
    const off = () => Promise.resolve({ ok: false, off: true, error: "この操作は iPhone で行ってください", added: 0, updated: 0, skipped: 0 });
    put(KN.healthRelay, { watch: nop, pull: off, pullAndImport: off, pullNow: off, takeInbox: off });
    put(KN.bell, { init: nop, sync: done, flush: nop, start: done, absorb: done, noteRung: nop, available: () => false, active: () => false });
    put(KN.backup, { offDeviceStale: () => null, exportDue: () => false });
  }

  function hold() {
    const no = () => Promise.reject(new Error("この操作は iPhone で行ってください"));
    put(KN.liveIdb, { start: done, ready: done, afterWrite: nop, note: nop, flush: done });
    const shelf = {
      start: done, ready: done, settled: () => true, retry: nop, afterWrite: nop, reloaded: nop,
      isOut: () => false, forLive: (s) => s, delivered: () => false,
      prepare: no, markOut: no, putBack: no, deliver: no,
    };
    put(KN.diaryIdb, { ...shelf, body: () => "ok" });
    put(KN.todoPast, shelf);
    put(KN.dietPast, shelf);
    /* この端末は控えを送らないので、端末の外の控えの見張り（歯車の点）は写しの trouble が受け持つ。 */
    put(KN.backup, {
      init: nop, ready: done, snapshot: done, take: done, maybeDaily: done, maybeHourly: done, maybeEvery: done,
      prune: done, restore: no, clear: no, markExported: nop, settleLost: nop, mergeNotes: no,
      lost: () => null, doubt: () => null, checked: done,
    });
    holdPhone();
    put(KN.notify, { init: nop, tick: nop });
  }

  /* iPhone だけの操作。薄くするのは css/screens.css の「写しの端末」（同じ並び）。
     やること・買うもの・daily の＋は薄くせず、受け箱へ足す紙を開く（js/desk-inbox.js）。 買うもの・やること・からだの直しは依頼になる（edit）ので除く（くり返し・手順は除かない）。
     くり返しの ✓ は、やることを部屋へ書くあいだ（KN.sync.writes("todos")。html の is-room-todos）だけ押せる。 */
  const ADD = 'html:is([data-screen="todo"], [data-screen="list"], [data-screen="archive"]) #dock .add-fab';
  const ONLY = [
    '.screen:not(#screen-notes):not(#screen-settings):not(#screen-list):not(#screen-todo) :is(.check, .sub-check, .fav), #screen-todo :is(.sub-check, .check.is-trace)',
    'html:not(.is-room-todos) #screen-todo .check.is-repeat',
    'html:not([data-screen="notes"]):not([data-screen="diet"]):not([data-screen="todo"]):not([data-screen="list"]):not([data-screen="archive"]) #dock .add-fab',
  ].join(", ");
  const mark = () => document.documentElement.classList.toggle("is-room-todos", !!(KN.sync && KN.sync.writes("todos")));
  function guard() {
    const stop = (e) => {
      mark();
      const t = e.target && e.target.closest ? e.target : null;
      const add = t && t.closest(ADD);
      if (!add && !(t && t.closest(ONLY))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type !== "click") return;
      const I = KN.deskInbox;
      if (add && I) {
        const scr = document.documentElement.dataset.screen;
        if (scr === "todo") I.addTodo();
        else if (scr === "list") I.addItem();
        else I.post(KN.util.todayKey(), null, "", "今日");
        return;
      }
      KN.ui.toast("この操作は iPhone で行ってください");
    };
    ["pointerdown", "click"].forEach((t) => document.addEventListener(t, stop, true));
  }

  async function start() {
    document.documentElement.classList.add("is-replica");
    guard();
    if (!okAt()) seen();   // 前の版で入れた端末は、ここから数える
    try {
      const got = KN.idb && KN.idb.available()
        ? await KN.idb.run(["meta"], "readonly", (t) => { const r = t.objectStore("meta").get(META); return () => r.result; })
        : null;
      const v = got && got.v;
      if (v && typeof v.text === "string") {
        show(v.text);
        dbText = v.text;
        info = { rev: v.rev || "", at: v.at || "" };
        changed();
      }
    } catch (err) { console.warn("replica not loaded", err); }
    refresh();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { refresh(); room(); } });
    window.addEventListener("online", () => room());
    setInterval(() => { if (document.visibilityState === "visible") refresh(); }, EVERY);
    listeners.add(mark);
    whenSync(() => { mark(); KN.sync.onChange(mark); if (wantRoom()) { room(); KN.sync.watch(() => room()); } });
  }

  /* ---- 部屋から ---- */

  function wantRoom() {
    let v = "";
    try { v = localStorage.getItem(FROM) || ""; } catch (_) { /* 印が読めなければ今までどおり */ }
    const st = v === "room" && KN.sync ? KN.sync.status() : null;
    return !!(st && st.phase === "on" && st.reader && st.joined);
  }
  /* sync.js は app.js が始める（この台本より後に読まれる）。始まってから一度だけ。 */
  function whenSync(fn) {
    let done = false;
    const go = () => {
      if (done || !KN.sync || KN.sync.status().phase === "idle" || KN.sync.status().phase === "loading") return;
      done = true;
      fn();
    };
    const wait = () => { if (KN.sync) { KN.sync.onChange(go); go(); } else setTimeout(wait, 200); };
    wait();
  }
  /* 部屋の中身に、Dropbox の写しの inboxSeen を重ねた字（受け箱の重ねを外す印は部屋に無い）。 */
  function compose(state) {
    let seen = {};
    try { const d = dbText ? JSON.parse(dbText) : null; if (d && d.inboxSeen && typeof d.inboxSeen === "object") seen = d.inboxSeen; } catch (_) { /* 印なし */ }
    return JSON.stringify({ ...state, inboxSeen: seen });
  }
  /** 部屋から取って見せる。取れなければ Dropbox の写しへ黙って戻る。 */
  function room() {
    if (!on) return Promise.resolve(false);
    if (roomBusy) { roomAgain = true; return roomBusy; }
    roomBusy = roomNow().finally(() => {
      roomBusy = null;
      if (roomAgain) { roomAgain = false; room(); }
    });
    return roomBusy;
  }
  async function roomNow() {
    if (!wantRoom()) { back(); return false; }
    let ref = null;
    try { ref = dbText ? JSON.parse(dbText) : null; } catch (_) { ref = null; }
    let r;
    try { r = await KN.sync.read(ref); } catch (err) { r = { why: "fail" }; }
    if (!r || !r.state || !wantRoom()) { back(); return false; }
    roomLast = r.state;
    roomN = r.n || 0;
    return paste();
  }
  /* 紙が開いているあいだは当てない（打っている一件が描き直しで動かないように）。閉じてから。 */
  function paste() {
    clearTimeout(sheetTimer);
    if (!roomLast) return false;
    if (KN.ui && KN.ui.sheetsOpen && KN.ui.sheetsOpen()) { sheetTimer = setTimeout(paste, WAIT_SHEET); return false; }
    const text = compose(roomLast);
    if (fromRoom && text === text0) { n0 = roomN; return false; }
    try { show(text, roomN); } catch (err) { console.warn("replica room not shown", err); back(); return false; }
    fromRoom = true;
    changed();
    return true;
  }
  /** Dropbox の写しへ戻す（部屋が取れない・切った）。 */
  function back() {
    clearTimeout(sheetTimer);
    roomLast = null;
    if (!fromRoom) return;
    fromRoom = false;
    if (dbText) { try { show(dbText); } catch (err) { console.warn("replica back", err); } }
    changed();
  }
  /** 出どころを部屋に（true）／Dropbox に。記録には触れない。 */
  function setFrom(v) {
    try { if (v) localStorage.setItem(FROM, "room"); else localStorage.removeItem(FROM); } catch (_) { /* 書けなければ今までどおり */ }
    if (!on || !KN.sync) return Promise.resolve(false);
    if (v && wantRoom()) { KN.sync.watch(() => room()); return room(); }
    KN.sync.watch(null);
    back();
    return Promise.resolve(false);
  }
  function fromOn() { try { return localStorage.getItem(FROM) === "room"; } catch (_) { return false; } }

  if (on) {
    hold();
    start();
    unmark();
    try {
      const why = sessionStorage.getItem(WHY);
      if (why) { sessionStorage.removeItem(WHY); setTimeout(() => { if (KN.ui) KN.ui.toast(why, { long: true }); }, 800); }
    } catch (_) { /* 言えないだけ */ }
  } else if (guest) holdPhone();
  if (moving) move();

  KN.replica = {
    on: () => on, guest: () => guest, ready, moveIn, moveOut, look: lookOf,
    /** 写しの元が Dropbox に置かれた時刻（ISO。まだ無ければ ""）。 */
    at: () => (info && info.at) || "",
    trouble,
    /** 出どころ：部屋を望むか・いま部屋の中身を見せているか。 */
    from: () => ({ want: fromOn(), room: fromRoom }), setFrom, room,
    refresh, redraw, onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    enable: () => setOn(true, guest ? store.get().settings : null), disable: () => setOn(false),
  };
})();
