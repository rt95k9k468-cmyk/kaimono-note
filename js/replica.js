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
  const on = store.replica();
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
     設定は印に残す（次に入れたときのため）。 */
  function setOn(v) {
    const cur = readMark();
    const settings = (cur && cur.settings) || store.get().settings;
    localStorage.setItem(store.REPLICA_KEY, JSON.stringify({ on: !!v, settings }));
    try { if (v) localStorage.setItem(OK_KEY, new Date().toISOString()); else localStorage.removeItem(OK_KEY); } catch (_) { /* 印が無くても動く */ }
    const gone = !v && KN.idb && KN.idb.available()
      ? KN.idb.run(["meta"], "readwrite", (t) => { t.objectStore("meta").delete(META); }).catch(() => {})
      : null;
    const notes = KN.notes && KN.notes.flush ? KN.notes.flush() : null;
    Promise.race([Promise.all([gone, notes]).catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))])
      .then(() => (KN.app && KN.app.reloadHere ? KN.app.reloadHere() : location.reload()));
  }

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

  function hold() {
    const done = () => Promise.resolve();
    const nop = () => {};
    const no = () => Promise.reject(new Error("この操作は iPhone で行ってください"));
    const put = (M, over) => { if (M) Object.assign(M, over); };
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
      offDeviceStale: () => null, exportDue: () => false,
      init: nop, ready: done, snapshot: done, take: done, maybeDaily: done, maybeHourly: done, maybeEvery: done,
      prune: done, restore: no, clear: no, markExported: nop, settleLost: nop, mergeNotes: no,
      lost: () => null, doubt: () => null, checked: done,
    });
    const off = () => Promise.resolve({ ok: false, off: true, error: "この操作は iPhone で行ってください", added: 0, updated: 0, skipped: 0 });
    put(KN.healthRelay, { watch: nop, pull: off, pullAndImport: off, pullNow: off, takeInbox: off });
    put(KN.bell, { init: nop, sync: done, flush: nop, start: done, absorb: nop, noteRung: nop, active: () => false });
    put(KN.notify, { init: nop, tick: nop });
  }

  /* iPhone だけの操作。薄くするのは css/screens.css の「写しの端末」（同じ並び）。
     やること・買うもの・daily の＋は薄くせず、受け箱へ足す紙を開く（js/desk-inbox.js）。 買うもの・やること・からだの直しは依頼になる（edit）ので除く（くり返し・手順は除かない）。
     くり返しの ✓ は、やることを部屋へ書くあいだ（KN.sync.writes("todos")。html の is-room-todos）だけ押せる。 */
  const ADD = 'html:is([data-screen="todo"], [data-screen="list"], [data-screen="archive"]) #dock .add-fab';
  const ONLY = [
    '.screen:not(#screen-notes):not(#screen-settings):not(#screen-list):not(#screen-todo) :is(.check, .sub-check, .tl-tick, .fav), #screen-todo :is(.sub-check, .check.is-trace)',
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
    return put();
  }
  /* 紙が開いているあいだは当てない（打っている一件が描き直しで動かないように）。閉じてから。 */
  function put() {
    clearTimeout(sheetTimer);
    if (!roomLast) return false;
    if (KN.ui && KN.ui.sheetsOpen && KN.ui.sheetsOpen()) { sheetTimer = setTimeout(put, WAIT_SHEET); return false; }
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

  if (on) { hold(); start(); }

  KN.replica = {
    on: () => on,
    /** 写しの元が Dropbox に置かれた時刻（ISO。まだ無ければ ""）。 */
    at: () => (info && info.at) || "",
    trouble,
    /** 出どころ：部屋を望むか・いま部屋の中身を見せているか。 */
    from: () => ({ want: fromOn(), room: fromRoom }), setFrom, room,
    refresh, redraw, onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    enable: () => setOn(true), disable: () => setOn(false),
  };
})();
