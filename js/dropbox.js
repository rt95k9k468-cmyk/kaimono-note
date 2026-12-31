/* =========================================================
   くらしノート — Dropbox へ自動で送る

   端末が壊れた・なくした日のための、端末の外の控えです。自動の控え
   （backup.js）は端末の中にしか無いので、そこは守れません。

   - 送り先は Dropbox の「アプリ/<アプリ名>」フォルダだけ（App folder の
     権限）。昔の日記の PDF など、ほかのファイルは見えないし触れません。
   - 中身は「バックアップを保存」と同じもの（store.exportJSON）を gzip に縮めたもの
     （名前は .json のまま。読む側は unpack で見分ける）。そのまま
     「バックアップから復元」で読めます。暗号にはしません。
   - `kurashi-latest.json` … 送るたびに**上書き**。いつも一つ。
   - `daily/kurashi-YYYY-MM-DD.json` … その日**はじめて**送った中身。
     あとから上書きしません（mode "add"）——その日に何かを消しても、日付の
     控えまで道連れにしないため。新しいほうから KEEP 個と、月の背骨（各月で
     最初の一つを MONTHS か月ぶん）と年の背骨（各年で最初の一つ）を残して、
     ほかの古いものは消します。消すのは
     この名前の形のものだけ。
   - 送るのは一台だけ（下の「控えを送る端末は一台だけ」）。ほかの端末はノートの画像だけ。
   - いつ送るか：開いたとき・前に出てきたとき・書き換えてから SOON のあと・
     隠れるとき。中身が前回送ったものと同じなら送りません。閉じているあいだは
     動けません（iPhone のホーム画面アプリに、その仕組みが無い）——が、記録が
     変わるのも開いているあいだだけです。

   鍵（refresh token）は store の外、自分の localStorage のキーに置きます。
   書き出し・自動の控え・「すべて削除」のどれにも乗りません。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const store = KN.store;
  const { dayKey } = KN.util;

  const KEY = "kaimono-note-dropbox";
  const LATEST = "/kurashi-latest.json";
  const DAILY_DIR = "/daily";
  const DAILY_RE = /^kurashi-(\d{4}-\d{2}-\d{2})\.json$/;
  /* ノートの画像（docs/image-design.md）。一枚ずつ一度だけ、上書きしない形で。 */
  const IMG_DIR = "/images";
  const IMG_RE = /^([0-9a-f]{16})\.jpg$/;
  /* ノートのファイル（PDF。note-file.js）。名前＝中身なので、同じく上書きしない形で。 */
  const FILE_DIR = "/files";
  const FILE_RE = /^[0-9a-f]{64}\.[a-z0-9]{1,8}$/;
  const FT_RE = /^[0-9a-f]{64}\.pdf\.txt$/;     // PDF の字（note-file.js）
  const IMPORT_DIR = "/imports";                  // 取り込んだ元のファイル（note-import.js）
  const PART = 32 * 1024 * 1024;                  // 分けて送る一切れ（一度の upload は 150MB まで）
  const KEEP = 30;
  const MONTHS = 12;                 // 月の背骨（docs/log/data-check.md の案A）
  const SOON = 2 * 60 * 1000;        // 書き換えてから送るまで（その間の書き換えはまとめて一度）
  const FIRST = 8 * 1000;            // 開いてすぐは起動の邪魔をしない
  const CALL_WAIT = 2 * 60 * 1000;   // 一つの問い合わせを待つ長さ（大きな控えを遅いつながりで送っても足りる長さ）
  let CHUNK = 4 * 1024 * 1024;       // 大きい最新を分けて送る一切れ（送りかけ part。試験は chunk() で小さく）
  const PART_KEEP = 2 * 86400000;    // 送りかけを続ける長さ（Dropbox の upload_session は7日）

  const API = "https://api.dropboxapi.com";
  const CONTENT = "https://content.dropboxapi.com";
  const AUTH = "https://www.dropbox.com/oauth2/authorize";

  /* ---- 置き場（store の外） ---- */

  function read() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch (err) { return {}; }
  }
  let cfg = read();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (err) { /* 次に送ったときにまた書く */ }
    mirror();
    listeners.forEach((fn) => { try { fn(); } catch (err) { /* 見せる側の都合 */ } });
  }

  /* 設定の写しを大きな保存場所（meta の "dropbox"）にも置きます。iPhone が
     localStorage だけを落とした日に、ここも一緒に消えてつなぎ直しになるので。
     localStorage が空で写しがあれば、写しから戻します。 */
  const MIRROR = "dropbox";
  function mirror() {
    if (!KN.idb || !KN.idb.available()) return;
    const v = JSON.parse(JSON.stringify(cfg));
    KN.idb.run(["meta"], "readwrite", (t) => { t.objectStore("meta").put({ k: MIRROR, v }); })
      .catch(() => { /* 次に書いたときにまた写す */ });
  }
  const recovered = (!KN.idb || !KN.idb.available()) ? Promise.resolve()
    : KN.idb.run(["meta"], "readonly", (t) => {
      const r = t.objectStore("meta").get(MIRROR);
      return () => r.result;
    }).then((got) => {
      const v = got && got.v;
      if (!Object.keys(cfg).length && v && typeof v === "object" && Object.keys(v).length) { cfg = v; save(); }
      else if (Object.keys(cfg).length) mirror();   // 前からの設定も、まず一度写す
    }).catch(() => { /* 写しが読めない日は、localStorage のまま */ });
  const listeners = new Set();
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  const connected = () => !!cfg.refresh;

  /* ---- つなぐ（PKCE・コードを貼る形） ----

     Dropbox の画面へ出ていって戻ってくる形（redirect）は使いません。
     iPhone のホーム画面アプリは、外へ出た先から戻ってくるときに Safari の
     ほうで開くことがあり、置き場（localStorage）が別になります。コードを
     貼る形なら、アプリは一度も離れません。

     押した流れの中で window.open を呼ぶために、合言葉（verifier）と、その
     指紋（challenge）は**先に**作っておきます（crypto.subtle は約束で返る
     ので、押してから作ると「人が押した」流れから外れます）。 */

  function b64url(bytes) {
    let s = "";
    bytes.forEach((b) => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function prepare() {
    if (!cfg.appKey || connected() || (cfg.pending && cfg.pending.challenge)) return;
    if (!(window.crypto && crypto.subtle)) return;
    const raw = new Uint8Array(48);
    crypto.getRandomValues(raw);
    const verifier = b64url(raw);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    cfg.pending = { verifier, challenge: b64url(new Uint8Array(digest)) };
    save();
  }

  function setAppKey(v) {
    const key = String(v || "").trim();
    if (key === (cfg.appKey || "")) return;
    cfg.appKey = key;
    delete cfg.pending;
    save();
    prepare();
  }

  /** ゆるす画面の URL。用意ができていなければ null。 */
  function authUrl() {
    if (!cfg.appKey || !cfg.pending) return null;
    const q = new URLSearchParams({
      client_id: cfg.appKey,
      response_type: "code",
      code_challenge: cfg.pending.challenge,
      code_challenge_method: "S256",
      token_access_type: "offline",
    });
    return `${AUTH}?${q}`;
  }

  async function form(path, fields) {
    const res = await fetch(API + path, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });
    let body = null;
    try { body = await res.json(); } catch (err) { body = null; }
    return { res, body };
  }

  /** Dropbox の画面に出たコードで、鍵を受け取る。 */
  async function finish(code) {
    const c = String(code || "").trim();
    if (!c) throw new Error("コードが空です");
    if (!cfg.appKey || !cfg.pending) throw new Error("先に App key を入力してください");
    const { res, body } = await form("/oauth2/token", {
      code: c,
      grant_type: "authorization_code",
      code_verifier: cfg.pending.verifier,
      client_id: cfg.appKey,
    });
    if (!res.ok || !body || !body.refresh_token) {
      throw new Error((body && (body.error_description || body.error)) || `Dropbox からエラー ${res.status} が返されました`);
    }
    cfg.refresh = body.refresh_token;
    cfg.access = body.access_token;
    cfg.expires = Date.now() + (Number(body.expires_in) || 0) * 1000;
    delete cfg.pending;
    delete cfg.error;
    delete cfg.needsAuth;
    /* 前につないでいた口の覚えは捨てます（別のフォルダかもしれないので）。 */
    delete cfg.lastHash;
    delete cfg.lastDay;
    save();
    return sync({ now: true });
  }

  async function disconnect() {
    const token = cfg.access;
    ["refresh", "access", "expires", "lastHash", "lastDay", "lastAt", "error", "errorAt", "needsAuth", "pending", "sender", "latestRev", "tryHash", "tryHashes", "sent"]
      .forEach((k) => { delete cfg[k]; });
    part = null;
    keepPart();
    save();
    prepare();
    /* 鍵を Dropbox 側でも無効に。届かなくても、こちらはもう持っていない。 */
    if (token) {
      try {
        await fetch(API + "/2/auth/token/revoke", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      } catch (err) { /* 届かなくてよい */ }
    }
  }

  /* ---- 呼ぶ ---- */

  async function accessToken(force) {
    if (!force && cfg.access && Date.now() < (cfg.expires || 0) - 60 * 1000) return cfg.access;
    const { res, body } = await form("/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: cfg.refresh,
      client_id: cfg.appKey,
    });
    if (!res.ok || !body || !body.access_token) {
      /* 鍵そのものが効かない（利用者が Dropbox の側で外した等）。持っていても
         二度と通らないので捨てて、つなぎ直しを頼みます。 */
      if (body && body.error === "invalid_grant") {
        delete cfg.refresh; delete cfg.access; delete cfg.expires;
        cfg.needsAuth = true;
        save();
        prepare();
        throw new Error("Dropbox との接続が解除されました。もう一度接続してください");
      }
      throw new Error((body && (body.error_description || body.error)) || `Dropbox からエラー ${res.status} が返されました`);
    }
    cfg.access = body.access_token;
    cfg.expires = Date.now() + (Number(body.expires_in) || 0) * 1000;
    save();
    return cfg.access;
  }

  /* 隠れている間に始めた問い合わせ。iPhone は閉じた拍の送りを止めたまま返事を返さず、前に出ても CALL_WAIT が
     切れるまで次の送りがその後ろで待つ。前に出たら待たずに切る——送る回は失敗で終わり、sync の again で送り直す。 */
  const asleep = new Set();
  function wake() { asleep.forEach((c) => { c.shown = true; c.ctl.abort(); }); asleep.clear(); }

  /** 一度呼んで、鍵が古いと言われたら取り直してもう一度。`raw` は中身を読む呼び出し
      （download）：通れば res をそのまま返す（中身は呼ぶ側が text() で）。 */
  async function call(host, path, { arg, body, json, raw } = {}) {
    for (let tries = 0; tries < 2; tries++) {
      const token = await accessToken(tries > 0);
      const headers = { Authorization: `Bearer ${token}` };
      if (arg) {
        /* 頭書きは ASCII だけ（日本語の名前は \uXXXX に。Dropbox の決まり）。 */
        headers["Dropbox-API-Arg"] = JSON.stringify(arg).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
        if (!raw) headers["Content-Type"] = "application/octet-stream";
      } else if (json) {
        headers["Content-Type"] = "application/json";
      }
      /* 返事が来ないまま待ち続けない：iPhone で閉じた拍に出た問い合わせが戻らないと、送る回が
         終わらず、あとの送る回が全部その後ろで待って、控えが黙って止まる。切れば失敗として覚え、次の回で送る。 */
      const ctl = typeof AbortController === "function" ? new AbortController() : null;
      const cut = ctl ? setTimeout(() => ctl.abort(), CALL_WAIT) : 0;
      const slot = ctl && document.visibilityState === "hidden" ? { ctl, shown: false } : null;
      if (slot) asleep.add(slot);
      const done = () => { clearTimeout(cut); if (slot) asleep.delete(slot); };
      const began = Date.now();
      let res;
      try {
        res = await fetch(host + path, {
          method: "POST", headers, signal: ctl ? ctl.signal : undefined,
          body: arg ? body : json ? JSON.stringify(json) : undefined,
        });
      } catch (err) {
        done();
        /* 困ったときの記録へ：どの送りか（決まった名前の頭だけ。取り込んだファイルの名前は出さない）と、待った長さ。 */
        const to = String((arg && arg.path) || (json && json.path) || "").split("/")[1] || "";
        const where = [`${path.split("/").pop()} ${to}`.trim(), slot && "バックグラウンドで開始",
          slot && slot.shown ? "画面に戻ったため中断" : "", `${Math.round((Date.now() - began) / 1000)}秒`].filter(Boolean).join("・");
        const out = ctl && ctl.signal.aborted ? new Error("Dropbox から応答がありませんでした") : err;
        try { out.where = where; } catch (_) { /* 書けない例外はそのまま */ }
        throw out;
      }
      if (res.status === 401 && tries === 0) { done(); continue; }
      if (raw && res.ok) { if (slot) asleep.delete(slot); return { res, body: null }; }   // 中身を読み終えるまで切る時計は残す
      let out = null;
      try { out = await res.json(); } catch (err) { out = null; }
      done();
      return { res, body: out };
    }
    return { res: { ok: false, status: 401 }, body: null };
  }

  const summary = (r) => (r.body && (r.body.error_summary || r.body.error)) || `Dropbox からエラー ${r.res.status} が返されました`;

  async function upload(path, text, mode) {
    const r = await call(CONTENT, "/2/files/upload", {
      arg: { path, mode, autorename: false, mute: true },
      body: new Blob([text], { type: "application/octet-stream" }),
    });
    /* 版を覚えるのは最新だけ：開いた拍に glance.json などと同時に送ると、あとから戻った
       ほかの版で上書きされ、次の update が断られて黙って降りる。 */
    if (r.res.ok) { if (path === LATEST) lastRev = (r.body && r.body.rev) || ""; return "ok"; }
    /* 日付の控えがもう在る（同じ日にほかの端末・前の版が置いた）。上書き
       しないのが決まりなので、それでよい。 */
    if (mode === "add" && r.res.status === 409 && /conflict/.test(summary(r))) return "exists";
    throw new Error(summary(r));
  }

  /** 日付の控え（この名前の形のものだけ）。フォルダがまだ無ければ空。 */
  async function dailyFiles() {
    const out = [];
    let r = await call(API, "/2/files/list_folder", { json: { path: DAILY_DIR, limit: 2000 } });
    for (let guard = 0; guard < 20; guard++) {
      if (!r.res.ok) {
        if (r.res.status === 409 && /not_found/.test(summary(r))) break;
        throw new Error(summary(r));
      }
      (r.body.entries || []).forEach((e) => {
        if (e[".tag"] === "file" && DAILY_RE.test(e.name)) out.push(e);
      });
      if (!r.body.has_more) break;
      r = await call(API, "/2/files/list_folder/continue", { json: { cursor: r.body.cursor } });
    }
    return out;
  }

  /** 残す日付の控え（`names` は名前の順＝日付の順）。新しいほうから KEEP 個と、
      月の背骨：各月で最初の一つを、控えのある月の新しいほうから MONTHS か月ぶん。
      気づくのが KEEP 日より遅れた消失も戻せるように。月は時計ではなく控えで
      数える（時計が狂っても、開かない月があっても、背骨は減らない）。
      年の背骨：各年で最初の一つは、ずっと残す（これも名前で数える）。 */
  function keepers(names) {
    const keep = new Set(names.slice(Math.max(0, names.length - KEEP)));
    const firsts = new Map();        // "YYYY-MM" → その月で最初の名前
    const years = new Map();         // "YYYY" → その年で最初の名前
    names.forEach((n) => {
      const month = DAILY_RE.exec(n)[1].slice(0, 7);
      if (!firsts.has(month)) firsts.set(month, n);
      if (!years.has(month.slice(0, 4))) years.set(month.slice(0, 4), n);
    });
    [...firsts.values()].slice(-MONTHS).forEach((n) => keep.add(n));
    years.forEach((n) => keep.add(n));
    return keep;
  }

  /** 日付の控えを、keepers のほかは消す。 */
  async function prune() {
    const names = (await dailyFiles()).map((e) => e.name);
    names.sort();
    const keep = keepers(names);
    const old = names.filter((n) => !keep.has(n));
    for (const name of old) {
      const d = await call(API, "/2/files/delete_v2", { json: { path: `${DAILY_DIR}/${name}` } });
      if (!d.res.ok && d.res.status !== 409) throw new Error(summary(d));
    }
    return old.length;
  }

  async function sha(text) {
    if (!(window.crypto && crypto.subtle)) return "";
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return b64url(new Uint8Array(d));
  }

  /** Dropbox の content_hash（4MiB ごとの SHA-256 を並べた SHA-256・16進）。置き場の中身が自分の送ったものか見る。 */
  async function dbxHash(text) {
    if (!(window.crypto && crypto.subtle)) return "";
    const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text, B = 4194304, parts = [];
    for (let i = 0; i < bytes.length; i += B) parts.push(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.subarray(i, i + B))));
    const all = new Uint8Array(parts.length * 32);
    parts.forEach((p, i) => all.set(p, i * 32));
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", all))].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /* 指紋用の書き出し。キーを並べてから——reconcile() は開くたびに欄を決まった順に
     並べ直すので、そのままだと同じ中身でも「変わった」と数えて送り直してしまう。 */
  function canon(v) {
    if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : canon(x))).join(",")}]`;
    if (v && typeof v === "object") {
      return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined)
        .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
    }
    return JSON.stringify(v);
  }

  /* ---- 送る ---- */

  let running = null;
  let again = false;
  let timer = null;
  let dirty = false;
  let lastRev = "";

  /* 写しの端末と、写しから替えてこの端末でも編集する端末（docs/sync.md 対2）：設定がどうあれ、控えを送る役にならない。 */
  const guest = () => store.replica() || !!(KN.replica && KN.replica.guest());

  /* ---- 控えを送る端末は一台だけ（docs/notes-unify.md「守り」。ノートの同期の前に） ----

     ノートのために iPad・パソコンをつなぐと、記録の空に近い端末が kurashi-latest.json を
     上書きし、その日の daily/ を先取りしうる。送るのは `cfg.sender` の端末だけ。

     - 前から送っていた端末（lastAt がある＝今の iPhone）はそのまま送る。
     - はじめてつなぐ端末は、Dropbox に kurashi-latest.json が在れば送らない。無ければ
       "add" で置き、置けた端末が送る役（二台が同時でも一台だけ）。
     - 送る役は、最後に置いた版（rev）を覚えて `update` で上書きする。間にほかの端末が
       置いていたら断られる → 送る役を降りる（あとから「この端末から送る」と決めた端末が勝つ。
       古い端末が古い記録で上書きし続けない）。
     - 役を移すのは利用者が設定で押したときだけ（`claim`）。 */
  async function role() {
    if (cfg.sender === true || cfg.sender === false) return cfg.sender;
    if (cfg.lastAt) { cfg.sender = true; save(); return true; }
    const m = await call(API, "/2/files/get_metadata", { json: { path: LATEST } });
    if (m.res.ok && ownCopy(m.body, tried(cfg))) { cfg.sender = true; save(); return true; }
    if (m.res.ok) { cfg.sender = false; save(); return false; }
    if (/not_found/.test(summary(m))) return "first";
    throw new Error(summary(m));
  }

  /* 置き場の最新が、この端末が前に送ろうとした中身そのものか（届いたのに返事が戻らなかった）。
     iPhone は閉じた拍の送りの返事を失い、CALL_WAIT でも切る——覚えた版が古いまま次の update が断られ、
     ほかの端末が置いたと見て黙って降りる。中身が同じなら自分の版として覚え直す（違えば前と同じく降りる）。
     印は直近の TRIED 回ぶん：閉じた拍が続くと、届いた回のあとに届かなかった回が重なり、一回ぶんでは見分けられない。 */
  const TRIED = 8;
  function tried(v) {
    const list = Array.isArray(v.tryHashes) ? v.tryHashes : [];
    return v.tryHash && !list.includes(v.tryHash) ? [v.tryHash, ...list] : list;
  }
  function ownCopy(meta, hashes) {
    if (!meta || !meta.rev || !hashes.includes(meta.content_hash)) return false;
    cfg.latestRev = meta.rev;
    return true;
  }

  /** 送る役を降りる（ほかの端末が kurashi-latest.json を置いた）。 */
  function stepDown() {
    cfg.sender = false;
    delete cfg.latestRev;
    delete cfg.error;
    delete cfg.errorAt;
    save();
    return "other";
  }

  /* ---- 大きい最新は一切れずつ（12月16日） ----
     約2,000万バイトの最新を一度に送ると、開いている短い間に送り切れず、閉じると iPhone が止め、毎回はじめから
     送り直して終わらなかった。CHUNK を越えたら upload_session で一切れずつ送り、送れた位置を送りかけ（part）に
     覚えて、次の回は続きから——中身は送り始めたときのもの（書き換えが続く日も、まず一つ届ける）。置くファイルは同じ形。
     part は下の IndexedDB にも持つ。 */
  let part = null;   // { bytes, hash, state, at, began, id, offset }

  /* 送りかけは読み直しても続ける（12月17日）：版の更新や、iPhone が裏で閉じ切るたびに part（記憶）が消え、
     約2,000万バイトをまた0から送っていた。中身は始めに一度、位置は一切れごとに IndexedDB `kaimono-note-dropbox-part` へ。
     届いた・捨てた・切ったら消す。store の外で、書き出し・控え・復元のどれにも乗らない。持てない日は記憶だけ（前と同じ）。 */
  const PART_DB = "kaimono-note-dropbox-part";
  let partDb = null, partSaved = null, partBack = null;
  function partStore(mode, fn, retried) {
    if (!partDb) partDb = new Promise((ok, ng) => {
      let q;
      try { q = indexedDB.open(PART_DB, 1); } catch (err) { ng(err); return; }
      q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains("p")) q.result.createObjectStore("p"); };
      q.onsuccess = () => {
        const d = q.result;
        d.onversionchange = () => { try { d.close(); } catch (_) { /* もう閉じている */ } partDb = null; };
        d.onclose = () => { partDb = null; };
        ok(d);
      };
      q.onerror = () => ng(q.error || new Error("開けませんでした"));
      q.onblocked = () => ng(new Error("開けませんでした"));
    });
    return partDb.then((d) => new Promise((ok, ng) => {
      const t = d.transaction("p", mode);
      const out = fn(t.objectStore("p"));
      t.oncomplete = () => ok(typeof out === "function" ? out() : undefined);
      t.onerror = t.onabort = () => ng(t.error || new Error("保存できませんでした"));
    })).catch((err) => {
      partDb = null;   // iOS が裏でつなぎを閉じた：開き直して一度だけ
      if (retried) throw err;
      return partStore(mode, fn, true);
    });
  }
  /* 空きが中身の10倍無い日・測れない日は、送りかけを持たない（記録の書き込みに場所を残す。記憶だけで続ける）。 */
  async function roomFor(n) {
    try {
      if (!(navigator.storage && navigator.storage.estimate)) return false;
      const e = await navigator.storage.estimate();
      return !!(e && e.quota) && e.quota - (e.usage || 0) >= n * 10;
    } catch (err) { return false; }
  }
  /** 今の part を持つ（無ければ消す。持たないと決めた part も消す）。中身は part が替わったときだけ書く。待たない（順は取引の順）。 */
  function keepPart() {
    const p = part && !part.noKeep ? part : null;
    if (typeof indexedDB === "undefined" || (!p && partSaved === null)) return;
    const withBytes = p && partSaved !== p;
    partSaved = p;
    const pos = p && { hash: p.hash, state: p.state, at: p.at, began: p.began, id: p.id || "", offset: p.offset || 0, size: p.bytes.length, raw: p.raw || 0 };
    partStore("readwrite", (s) => {
      if (!p) { s.delete("bytes"); s.delete("pos"); return; }
      if (withBytes) s.put(p.bytes, "bytes");
      s.put(pos, "pos");
    }).catch(() => { /* 持てなければ記憶だけ（読み直したら0から） */ });
  }
  /** 開いて最初の送る回で一度：持っていた送りかけを読む。中身の印が合わない・古いものは消す。 */
  function partLoad() {
    if (!partBack) partBack = (async () => {
      if (part || typeof indexedDB === "undefined") return;
      partSaved = undefined;   // 何か残っていれば、合わないとき keepPart で消す
      try {
        const [pos, raw] = await partStore("readonly", (s) => { const a = s.get("pos"), b = s.get("bytes"); return () => [a.result, b.result]; });
        if (part) return;   // 読むあいだに始まった
        const B = raw instanceof Uint8Array ? raw : raw instanceof ArrayBuffer ? new Uint8Array(raw) : null;
        if (pos && B && B.length === pos.size && Date.now() - pos.began <= PART_KEEP && await dbxHash(B) === pos.hash) {
          if (part) return;
          part = { ...pos, bytes: B, text: null };
          partSaved = part;
          return;
        }
        if (!pos && !raw) { partSaved = null; return; }
      } catch (err) { /* 読めなければ0から */ }
      if (!part) keepPart();
    })();
    return partBack;
  }
  const nearBy = (r) => {
    const e = r.body && r.body.error;
    const o = e && (e.correct_offset != null ? e.correct_offset : e.lookup_failed && e.lookup_failed.correct_offset);
    return typeof o === "number" ? o : null;
  };
  /* 隠れているあいだは一切れも始めない（12月17日）：閉じた拍に始めた一切れは iPhone が止めたまま返事を返さず、
     前に出て切るまで「返事が来ませんでした」が残り、困ったときの記録も毎回埋まった。位置は part にあり、前に出たら sync で続きから。 */
  function holdIfHidden() {
    if (document.visibilityState !== "hidden") return;
    const e = new Error("バックグラウンドでは分割して送信しません");
    e.paused = true;
    throw e;
  }
  async function sendBig(load, mode) {
    if (partSaved !== load && load.noKeep == null) load.noKeep = !(await roomFor(load.bytes.length));
    part = load;
    load.text = null;
    keepPart();
    const B = load.bytes, piece = (a, b) => new Blob([B.subarray(a, b)], { type: "application/octet-stream" });
    for (let fix = 0; fix < 4; fix++) {
      holdIfHidden();
      if (!load.id) {
        const r = await call(CONTENT, "/2/files/upload_session/start", { arg: { close: false }, body: piece(0, Math.min(CHUNK, B.length)) });
        if (!r.res.ok) throw new Error(summary(r));
        load.id = r.body.session_id;
        load.offset = Math.min(CHUNK, B.length);
        keepPart();
      }
      let r = null;
      while (B.length - load.offset > CHUNK) {
        holdIfHidden();
        r = await call(CONTENT, "/2/files/upload_session/append_v2",
          { arg: { cursor: { session_id: load.id, offset: load.offset }, close: false }, body: piece(load.offset, load.offset + CHUNK) });
        if (!r.res.ok) break;
        load.offset += CHUNK;
        keepPart();
        r = null;
      }
      if (!r) {
        holdIfHidden();
        r = await call(CONTENT, "/2/files/upload_session/finish", {
          arg: { cursor: { session_id: load.id, offset: load.offset }, commit: { path: LATEST, mode, autorename: false, mute: true } },
          body: piece(load.offset, B.length) });
        if (r.res.ok) { part = null; keepPart(); lastRev = (r.body && r.body.rev) || ""; return "ok"; }
      }
      /* 受け取ったのに返事を落とした一切れ：Dropbox の言う位置から続ける。 */
      const at = nearBy(r);
      if (at != null && at > 0 && at <= B.length) { load.offset = at; continue; }
      const why = summary(r);
      if (/lookup_failed|not_found|closed/.test(why) && !/conflict/.test(why)) {
        /* 締めたのに返事を落とした（置けている）か、切れが古くなった。置けていればそれで済み、でなければはじめから。 */
        const m = await call(API, "/2/files/get_metadata", { json: { path: LATEST } });
        if (m.res.ok && m.body && m.body.content_hash === load.hash) { part = null; keepPart(); lastRev = m.body.rev || ""; return "ok"; }
        load.id = ""; load.offset = 0;
        keepPart();
        continue;
      }
      /* 混んでいる（429）・Dropbox の側の不具合（5xx）：送りかけは捨てず、次の回に同じ位置から。 */
      if (r.res.status === 429 || r.res.status >= 500) throw new Error(why);
      part = null;   // 断られた（版が違う等）：この切れは捨て、置き直すならはじめから
      keepPart();
      load.id = ""; load.offset = 0;
      if (mode === "add" && r.res.status === 409 && /conflict/.test(why)) return "exists";
      throw new Error(why);
    }
    part = null;
    keepPart();
    load.id = ""; load.offset = 0;
    throw new Error("Dropbox に分割して送信できませんでした");
  }

  /** 送る役として kurashi-latest.json を置く。ほかの端末が置いていたら false。
      load は { text, at, state }（送りかけ part ならそのまま続ける）。 */
  async function putLatest(load, first) {
    if (!load.hash) {
      /* 覚えるのはこの一欄だけ（save() で丸ごと書くと、同じ端末のほかの窓が進めた版を古い版で潰し、siblingRev が効かない）。 */
      const plain = new TextEncoder().encode(load.text);
      load.raw = plain.length;
      load.bytes = await gzip(plain);   // 保1 ⑤：送るのは gzip（名前はそのまま。読む側は unpack で見分ける）
      load.hash = await dbxHash(load.bytes);
      cfg.tryHashes = [...new Set([load.hash, ...tried(read()), ...tried(cfg)])].slice(0, TRIED);
      delete cfg.tryHash;
      try {
        const v = read();
        if (v.refresh) { v.tryHashes = cfg.tryHashes; delete v.tryHash; localStorage.setItem(KEY, JSON.stringify(v)); }
      } catch (err) { /* 覚えられなければ、返事を失った日は前と同じく降りる */ }
    }
    for (let i = 0; i < 2; i++) {
      const triedRev = cfg.latestRev;
      const mode = first ? "add" : triedRev ? { ".tag": "update", update: triedRev } : "overwrite";
      let put = true;
      try {
        const big = load.text == null || load.bytes.length > CHUNK;   // 送りかけ（読み直しで持ち越したものも）は分けて
        if ((big ? await sendBig(load, mode) : await upload(LATEST, load.bytes, mode)) === "exists") put = false;
      } catch (err) {
        if (!/conflict/.test(String(err && err.message))) throw err;
        put = false;
      }
      if (put) {
        cfg.sender = true;
        if (lastRev) cfg.latestRev = lastRev;
        save();
        return true;
      }
      if (!siblingRev(triedRev)) {
        const m = await call(API, "/2/files/get_metadata", { json: { path: LATEST } });
        /* 確かめが通らないだけなら降りない（失敗として次の回に）。 */
        if (!m.res.ok && !/not_found/.test(summary(m))) throw new Error(summary(m));
        if (!(m.res.ok && m.body.rev !== triedRev && ownCopy(m.body, cfg.tryHashes))) return false;
        save();
      }
      first = false;
    }
    return false;
  }

  /* 同じ端末のほかの窓（タブ二つ）が先に送ると、進んだ版はその窓と置き場にだけあり、この窓の記憶は古い。
     断られたら降りる前に置き場を読み直し、ほかの窓が進めた版ならそれを覚え直す。ノートだけ直した日は
     記録の読み直し（app.js の storage）が起きないので、ここで拾う（tests/desk-windows.js）。 */
  function siblingRev(tried) {
    const v = read();
    if (v.sender !== true || !v.latestRev || v.latestRev === tried) return null;
    cfg.sender = true;
    cfg.latestRev = v.latestRev;
    return v.latestRev;
  }

  /** この端末から控えを送る（設定で押したとき）。次に送るとき上書きして役を取る。 */
  function claim() {
    cfg.sender = true;
    delete cfg.latestRev;
    delete cfg.lastHash;
    save();
    return sync();
  }

  /** 送るべきなら送る。重なったら、いま走っているのが済んでからもう一度。 */
  function sync(opts) {
    if (running) { again = true; return running; }
    running = run(opts || {}).finally(() => {
      running = null;
      if (again) { again = false; sync(); }
    });
    return running;
  }

  async function run() {
    await recovered;
    if (!connected() || !cfg.appKey) return "off";
    clearTimeout(timer);
    timer = null;
    /* 写しの端末（js/replica.js）は控えを送らない——記憶の state は iPhone の写し。ノートの画像だけ。この端末でも編集する端末も同じ（送るのは iPhone だけ）。 */
    if (guest()) { dirty = false; await sendImages(); return "other"; }
    /* 記録が見当たらない日（backup.js）は、空に近い中身で kurashi-latest.json を
       上書きしてしまうので、戻すか「このまま始める」まで送りません。 */
    if (KN.backup && KN.backup.lost) {
      await KN.backup.checked();
      if (KN.backup.lost()) {
        dirty = true;
        cfg.error = "データが見つからないため、上書きを保留しています";
        cfg.errorAt = new Date().toISOString();
        save();
        await sendImages();   // 上書きしない形なので、送ってよい
        return "held";
      }
    }
    /* 日記の写しの突き合わせが済む前は、写しから戻るはずの本文がまだ記録に
       入っていないことがあります（「バックアップを保存」が断るのと同じ門）。 */
    if (KN.diaryIdb && KN.diaryIdb.ready) {
      try { await KN.diaryIdb.ready(); } catch (err) { /* 読めない日でも、下の門で見る */ }
    }
    /* 本文を記録から外した日（memoOut）が残っているのは、写しから本文を
       戻せなかったとき。そのまま送ると、本文の無い中身で上書きしてしまう。 */
    const days = ((store.get().archive || {}).days || []);
    if (store.memoOut && days.some(store.memoOut)) {
      cfg.error = "日記の本文を読み込めていないため、上書きを保留しています";
      cfg.errorAt = new Date().toISOString();
      save();
      return "held";
    }
    /* 元から外した過去のやること（印）が記録へ戻っていないうちも、送らない（R26 の罠b）。 */
    if (store.todoOut && store.todoOut().length) {
      if (KN.todoPast) { try { await KN.todoPast.ready(); } catch (err) { /* 下で見る */ } }
      if (store.todoOut().length) {
        cfg.error = "過去のやることを読み込めていないため、上書きを保留しています";
        cfg.errorAt = new Date().toISOString();
        save();
        return "held";
      }
    }
    /* からだの過去の印（保2）も同じ。 */
    if (store.dietOut && store.dietOut().length) {
      if (KN.dietPast) { try { await KN.dietPast.ready(); } catch (err) { /* 下で見る */ } }
      if (store.dietOut().length) {
        cfg.error = "過去のからだの記録を読み込めていないため、上書きを保留しています";
        cfg.errorAt = new Date().toISOString();
        save();
        return "held";
      }
    }
    /* ノート（docs/notes.md）も読み終えるのを待ちます。中身は記録とは別の
       一番上の鍵 noteBook。「前と同じなら送らない」にも数えます。 */
    if (KN.notes) {
      try { await KN.notes.ready(); } catch (err) { /* 読めない日は noteBook を付けずに */ }
    }
    const extra = KN.notes ? KN.notes.forExport() : {};
    /* 記録もノートも空なら送らない（B2）。新しい端末でつないだ直後に、空の中身で
       kurashi-latest.json と今日の日付の控えを埋めないため——その端末へは、
       Dropbox の控えから戻す（下の backups / download）。 */
    if (store.isBlank(store.get()) && !(extra.noteBook && extra.noteBook.notes.length)) return "empty";
    let mine;
    try { mine = await role(); } catch (err) { return failed(err); }
    if (mine === false) { dirty = false; await sendImages(); return "other"; }
    dirty = false;
    const hash = await sha(canon(store.get())
      + (extra.noteBook ? canon(extra.noteBook) : ""));
    const day = dayKey(new Date());
    const same = hash && hash === cfg.lastHash;
    await partLoad();
    if (part && Date.now() - part.began > PART_KEEP) { part = null; keepPart(); }
    if (!part && same && cfg.lastDay === day) { await sendImages(); return "same"; }

    /* 送りかけ（大きい最新）があれば、その中身を先に送り切る。 */
    const at = new Date().toISOString();
    const load = part || { text: store.exportJSON(at, extra, true), at, state: hash, began: Date.now() };
    try {
      /* 中身が同じでも日が変われば置き直す：写しの端末は置いた時刻で古さを見るので、iPhone が
         動いていることが毎日届く。置くのは覚えた版への update なので、ほかの端末が置いていれば前と同じく降りる。 */
      const ok = await putLatest(load, mine === "first");
      if (!ok) { await sendImages(); return stepDown(); }
      if (cfg.lastDay !== day) {
        await putDaily(`${DAILY_DIR}/kurashi-${day}.json`, load);
        cfg.lastDay = day;
        save();
        await prune();
      }
      cfg.lastHash = load.state;
      cfg.lastAt = load.at;
      cfg.sent = { at: new Date().toISOString(), bytes: load.bytes ? load.bytes.length : 0, raw: load.raw || 0 };   // 届いた時刻と大きさ・元の字の大きさ（困ったときの記録の頭に）
      delete cfg.error;
      delete cfg.errorAt;
      save();
      if (load.state !== hash) soon();   // 届けたのは送りかけの中身：今の中身はあとで
      await sendImages();
      return "sent";
    } catch (err) {
      if (err && err.paused) { dirty = true; return "paused"; }   // 前に出たら続きから（visibilitychange の sync）
      return failed(err);
    }
  }

  /** 日付の控え。小さい中身はそのまま送り、大きい中身（送りかけで送ったもの）は置いた最新を Dropbox の中で写す
      （同じ中身をもう一度送らない）。もう在れば "exists"。 */
  async function putDaily(path, load) {
    if (typeof load.text === "string") return upload(path, load.bytes || load.text, "add");
    const r = await call(API, "/2/files/copy_v2", { json: { from_path: LATEST, to_path: path, autorename: false } });
    if (r.res.ok) return "ok";
    if (r.res.status === 409 && /conflict/.test(summary(r))) return "exists";
    throw new Error(summary(r));
  }

  function failed(err) {
    dirty = true;
    const msg = String((err && err.message) || err);
    /* 困ったときの記録にも（理由が変わったとき・切ったときだけ。同じ理由が続く日に50件の枠を埋めない）。 */
    const mb = (n) => Math.round(n / 1e5) / 10;
    const where = [(err && err.where) || "", part && part.bytes ? `送信済み ${mb(part.offset || 0)}/${mb(part.bytes.length)}MB` : ""].filter(Boolean).join("・");
    if (KN.errlog && (msg !== cfg.error || /中断/.test(where))) {
      KN.errlog.note("dropbox", `Dropbox に送信できませんでした：${msg}${where ? `（${where}）` : ""}`, { file: "dropbox.js" });
    }
    cfg.error = msg;
    cfg.errorAt = new Date().toISOString();
    save();
    return "failed";
  }

  /** JSON のあとに、まだ送っていない画像を一枚ずつ `images/<id>.jpg`（mode "add"）。同じ名前が
      もう在れば送れた扱い。落ちたら次の回（JSON の「前と同じなら送らない」には入れない）。
      ノートのファイル（PDF）も同じ形で `files/<id>`。 */
  async function sendImages() {
    for (const [M, path] of [[KN.noteImg, (id) => `${IMG_DIR}/${id}.jpg`], [KN.noteFile, (id) => `${FILE_DIR}/${id}`]]) {
      if (!M) continue;
      try {
        for (const id of await M.unsent()) {
          const rec = await M.get(id);
          if (!rec || !rec.bytes) continue;
          await upload(path(id), rec.bytes, "add");
          const ft = M.textOf && M.textOf(id);
          if (ft) await upload(`${path(id)}.txt`, ft, "add");
          await M.markSent(id);
        }
      } catch (err) {
        console.warn("images not sent", err);
      }
    }
  }

  /* ---- Dropbox の控えから戻す ----

     端末ごと失った日のために。読むのは送るときと同じ二つの名前の形だけ。 */

  /** 戻せる控え。最新（`latest: true`）が先、あとは日付の新しい順に
      `{ path, day, at, size }`。 */
  async function backups() {
    await recovered;
    if (!connected() || !cfg.appKey) throw new Error("Dropbox に接続していません");
    const out = (await dailyFiles())
      .map((e) => ({ path: `${DAILY_DIR}/${e.name}`, day: DAILY_RE.exec(e.name)[1], at: e.server_modified || "", size: e.size || 0 }))
      .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
    const m = await call(API, "/2/files/get_metadata", { json: { path: LATEST } });
    if (m.res.ok && m.body && m.body[".tag"] === "file") {
      out.unshift({ path: LATEST, latest: true, at: m.body.server_modified || "", size: m.body.size || 0 });
    } else if (!m.res.ok && !/not_found/.test(summary(m))) {
      throw new Error(summary(m));
    }
    return out;
  }

  /** 控えの中身（字）。上の二つの形の名前だけ読む。三つめの形 `images/<id>.jpg` と
      四つめの `files/<id>`（ノートのファイル）は中身を ArrayBuffer で。PDF の字 `files/<id>.txt` は字。 */
  async function download(path) {
    const p = String(path || "");
    const img = (p.startsWith(`${IMG_DIR}/`) && IMG_RE.test(p.slice(IMG_DIR.length + 1)))
      || (p.startsWith(`${FILE_DIR}/`) && FILE_RE.test(p.slice(FILE_DIR.length + 1)));
    const ft = p.startsWith(`${FILE_DIR}/`) && FT_RE.test(p.slice(FILE_DIR.length + 1));
    if (!img && !ft && p !== LATEST && !(p.startsWith(`${DAILY_DIR}/`) && DAILY_RE.test(p.slice(DAILY_DIR.length + 1)))) {
      throw new Error("復元できるバックアップの名前ではありません");
    }
    await recovered;
    if (!connected() || !cfg.appKey) throw new Error("Dropbox に接続していません");
    const r = await call(CONTENT, "/2/files/download", { arg: { path: p }, raw: true });
    if (!r.res.ok) throw new Error(summary(r));
    return img ? r.res.arrayBuffer() : ft ? r.res.text() : unpack(await r.res.arrayBuffer());
  }

  /** 送る最新を縮める（保1 ⑤）。縮められない端末・縮めそこねたときは今までどおり字のまま。 */
  async function gzip(plain) {
    if (typeof CompressionStream !== "function") return plain;
    try {
      return new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    } catch (err) { return plain; }
  }

  /** 控えの字。頭が gzip（1f 8b）なら解いてから、ほかは今までどおり字に。読む側の見分けは外さない
      （送る側を戻しても、Dropbox と手元のファイルに縮めた控えが残る）。 */
  async function unpack(buf) {
    let b = new Uint8Array(buf);
    if (b.length > 1 && b[0] === 0x1f && b[1] === 0x8b) {
      if (typeof DecompressionStream !== "function") throw new Error("この端末では圧縮されたバックアップを読み込めません");
      b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    }
    return new TextDecoder().decode(b);
  }

  /** 書き換えがあった。SOON のあとに一度だけ送る（その間の書き換えはまとめる）。 */
  function soon() {
    if (!connected()) return;
    dirty = true;
    if (timer) return;
    timer = setTimeout(() => { timer = null; sync(); }, SOON);
  }

  /* ---- ショートカットの小窓へ写す glance.json（docs/todo-items.md 段4）----
     今日の予定と今週の印のやることだけ。フォルダ直下に一つ、いつも上書き。バックアップ（kurashi-latest.json）
     とは別で、復元・日付の控えには入らない。書けなくても控えの error には出さない（控えの邪魔をしない）。 */
  const GLANCE = "/glance.json";
  const GLANCE_GAP = 5 * 60 * 1000;   // 開き直すたびに書かない
  let glanceTimer = null, glanceBody = "", glanceAt = 0;

  function glanceData(now) {
    const s = store.get();
    const day = dayKey(now);
    const mine = (t) => s.settings.glanceWork === false || t.side === "work";
    const todos = s.todos.filter((t) => t && !t.archived && !t.trace && mine(t));
    const events = todos
      .filter((t) => t.kind === "event" && (t.endDay ? t.due <= day && day <= t.endDay : store.fallsOn(t, day)))
      .sort((a, b) => ((a.time || "99") < (b.time || "99") ? -1 : (a.time || "99") > (b.time || "99") ? 1 : 0))
      .map((t) => ({ time: t.time || "", name: t.title, side: t.side === "work" ? "work" : "life", ...ref(t) }));
    const marked = todos.filter((t) => t.kind !== "event" && !t.done && store.inWeek(t, day));
    /* PC から戻す道の宛先。marks は名前のまま（小窓が読む）、todo に id と見た日。
       later は今週の外のやること（棚の無いもの・くり返さないもの・日の早い順に 20 件まで）。 */
    const later = todos.filter((t) => t.kind !== "event" && !t.done && !t.repeat && !t.shelf && !store.inWeek(t, day))
      .sort((a, b) => ((a.due || "~") < (b.due || "~") ? -1 : (a.due || "~") > (b.due || "~") ? 1 : (a.order || 0) - (b.order || 0)))
      .slice(0, 20).map((t) => ({ name: t.title, ...ref(t) }));
    return { v: 1, day, workOnly: s.settings.glanceWork !== false, events, marks: marked.map((t) => t.title),
      todo: marked.map((t) => ({ name: t.title, ...ref(t) })), later };
  }
  /** 写しの一件の宛先。due は「見た日」（命令が当たるのは、iPhone の記録がまだこの日のときだけ）。 */
  function ref(t) {
    const r = { id: t.id, due: t.due || null };
    if (t.repeat || t.endDay) r.rep = true;
    return r;
  }

  async function glance(force) {
    await recovered;
    if (!connected() || !cfg.appKey || store.get().settings.glance !== true || guest()) return "off";
    if (store.isBlank(store.get())) return "empty";
    const now = new Date();
    const data = glanceData(now);
    const body = JSON.stringify(data);
    if (!force && body === glanceBody) return "same";
    if (force && body === glanceBody && Date.now() - glanceAt < GLANCE_GAP) return "same";
    try {
      await upload(GLANCE, JSON.stringify({ ...data, at: now.toISOString() }), "overwrite");
      glanceBody = body;
      glanceAt = Date.now();
      return "sent";
    } catch (err) { return "failed"; }
  }

  /** 用事を直した。SOON のあとに一度だけ（その間はまとめる）。 */
  function glanceSoon() {
    if (!connected() || store.get().settings.glance !== true || glanceTimer) return;
    glanceTimer = setTimeout(() => { glanceTimer = null; glance(); }, SOON);
  }

  /* ---- 職場の「足すだけ」受け箱 inbox/（docs/todo-items.md 段4の③）----
     PC が＋の一行を一件ずつ置き（inboxPut・mode "add"）、控えを送る端末（iPhone）が開いたとき取り込んで消す。
     取り込みは週の面の一行と同じ読み（weekAdd）で、仕事の用事として。PC は iPhone の記録を消せない。
     命令は op-<時刻>-<乱数>.json——古い版は名前の型が違うので触らない（読まずに消さない）。 */
  const INBOX = "/inbox";
  const INBOX_RE = /^\d{13}-[0-9a-f]{6}\.json$/;
  const OP_RE = /^op-\d{13}-[0-9a-f]{6}\.json$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const taken = new Set();
  let taking = false;
  const stamp = () => `${Date.now()}-${Math.random().toString(16).slice(2, 8).padEnd(6, "0")}`;

  async function inboxPut(text) {
    text = String(text || "").trim().slice(0, 500);
    if (!text) return "empty";
    await recovered;
    if (!connected() || !cfg.appKey) throw new Error("Dropbox に接続していません");
    return upload(`${INBOX}/${stamp()}.json`, JSON.stringify({ v: 1, text }), "add");
  }

  /** PC から写しの一件へ命令を置く（done・day・week）。返すのは置いた道（取り消しに使う）。 */
  async function inboxOp(op, item, day) {
    if (!item || typeof item.id !== "string" || !["done", "day", "week"].includes(op)) throw new Error("送信先がありません");
    if (op === "day" && !DAY_RE.test(day || "")) throw new Error("日付がありません");
    await recovered;
    if (!connected() || !cfg.appKey) throw new Error("Dropbox に接続していません");
    const path = `${INBOX}/op-${stamp()}.json`;
    const o = { v: 2, op, id: item.id, seen: item.due || null };
    if (op === "day") o.day = day;
    await upload(path, JSON.stringify(o), "add");
    return path;
  }
  /** 置いたばかりの命令を、iPhone が取り込む前に引っ込める。消せたら true（もう届いていれば false）。 */
  async function inboxDrop(path) {
    path = String(path || "");
    if (!path.startsWith(`${INBOX}/`) || !OP_RE.test(path.slice(INBOX.length + 1))) return false;
    try {
      const r = await call(API, "/2/files/delete_v2", { json: { path } });
      return r.res.ok;
    } catch (_) { return false; }
  }
  /* iPhone で命令を当てる。PC が見たときと記録が変わっていれば（日が違う・済んだ・無い）当てない——
     iPhone で直したほうが勝つ。済ませるは済ませるだけ（戻さない）。くり返し・またがる予定の日は動かさない。 */
  function applyOp(o) {
    const t = o && o.v === 2 && typeof o.id === "string" ? store.getTodo(o.id) : null;
    if (!t || t.archived || t.trace || t.done || (t.due || null) !== (o.seen || null)) return false;
    if (o.op === "done" && t.kind !== "event") { store.toggleTodo(t.id); return true; }
    if (o.op === "day" && DAY_RE.test(o.day || "") && !t.repeat && !t.endDay) { store.updateTodo(t.id, { due: o.day }); return true; }
    if (o.op === "week" && t.kind !== "event" && !t.repeat) { store.pickWeek(t.id, false); return true; }
    return false;
  }

  async function inboxTake() {
    if (taking) return 0;
    await recovered;
    if (!connected() || !cfg.appKey || store.get().settings.inboxPost === true || cfg.sender === false || guest()) return 0;
    const todo = KN.screens && KN.screens.todo;
    if (!todo || !todo.weekAdd) return 0;
    taking = true;
    let n = 0;
    try {
      const r = await call(API, "/2/files/list_folder", { json: { path: INBOX, limit: 200 } });
      if (!r.res.ok) return 0;
      // 足す一行と命令は、置いた時刻の順に（命令の頭の op- を外して並べる）。
      const when = (s) => s.replace(/^op-/, "");
      const names = (r.body.entries || []).filter((e) => e[".tag"] === "file" && (INBOX_RE.test(e.name) || OP_RE.test(e.name)))
        .map((e) => e.name).sort((a, b) => (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0));
      /* 当てたのに消せなかった（通信が切れた・断られた）名前は、開き直しても二度当てない。
         cfg に覚え、次に消す。受け箱から消えたら忘れる。 */
      const gone = new Set();
      const left = () => names.filter((x) => taken.has(x) && !gone.has(x));
      (cfg.inboxTaken || []).forEach((x) => { if (names.includes(x)) taken.add(x); });
      try {
        for (const name of names) {
          if (!taken.has(name)) {
            const d = await call(CONTENT, "/2/files/download", { arg: { path: `${INBOX}/${name}` }, raw: true });
            if (!d.res.ok) continue;
            let o = null;
            try { o = JSON.parse(await d.res.text()); } catch (_) { o = null; }
            if (OP_RE.test(name)) { if (applyOp(o)) n++; }
            else {
              const text = String((o && o.text) || "").trim();
              if (text) { todo.weekAdd(text, { side: "work", quiet: true }); n++; }
            }
            taken.add(name);
            cfg.inboxTaken = left();
            save();
          }
          const del = await call(API, "/2/files/delete_v2", { json: { path: `${INBOX}/${name}` } });
          if (del.res.ok || del.res.status === 409) gone.add(name);
        }
      } finally {
        const keep = left();
        if (String(keep) !== String(cfg.inboxTaken || [])) {
          if (keep.length) cfg.inboxTaken = keep; else delete cfg.inboxTaken;
          save();
        }
      }
    } catch (_) { /* 黙る。次に開いたとき */ } finally { taking = false; }
    return n;
  }

  /* PC で見る。iPhone が書いた glance.json を読むだけ（書かない・消さない）。
     受け箱へ置く端末（inboxPost 入）だけが読み、読めなければ null（黙る）。 */
  let seen = null, seenAt = 0;
  async function glanceRead(force) {
    if (!force && Date.now() - seenAt < 60000) return seen;
    await recovered;
    if (!connected() || !cfg.appKey || store.get().settings.inboxPost !== true) return null;
    seenAt = Date.now();
    try {
      const r = await call(CONTENT, "/2/files/download", { arg: { path: GLANCE }, raw: true });
      if (!r.res.ok) return (seen = null);
      const d = JSON.parse(await r.res.text());
      const ok = d && d.v === 1 && Array.isArray(d.events) && Array.isArray(d.marks);
      return (seen = ok ? d : null);
    } catch (_) { return (seen = null); }
  }

  function status() {
    return {
      appKey: cfg.appKey || "",
      connected: connected(),
      ready: !!cfg.pending,
      needsAuth: !!cfg.needsAuth,
      lastAt: cfg.lastAt || "",
      sent: cfg.sent || null,                                                   // { at, bytes } 最後に最新が届いた
      part: part && part.bytes ? { offset: part.offset || 0, size: part.bytes.length } : null,   // 送りかけの位置
      /* false … 控えはほかの端末が送っている（この端末はノートの画像だけ） */
      sender: cfg.sender !== false && !guest(),
      /* 控えを送る役と決まった（主の一台。写しの端末の受け箱を取りこむ。js/desk-inbox.js） */
      main: cfg.sender === true && !guest(),
      /* 送っていたのに、役を降りた（ほかの端末が kurashi-latest.json を置いた）。stepDown は error を消すので、
         降りたことは黙って残る——設定の頭に知らせる（settings-backup.js の senderAlert）。 */
      stepped: connected() && !!cfg.lastAt && cfg.sender === false && !guest(),
      error: cfg.error || "",
      errorAt: cfg.errorAt || "",
      keep: KEEP,
    };
  }

  store.subscribe(soon);
  store.subscribe(glanceSoon);
  document.addEventListener("visibilitychange", () => {
    if (!connected()) return;
    if (document.visibilityState === "visible") { wake(); glance(true); inboxTake(); }
    /* 隠れるときは書き換えの残りだけ（途中で切られることがある）。前に出て
       きたときは、ほかで変わっていないかも含めて見る。 */
    if (document.visibilityState === "hidden") { if (dirty) sync(); }
    else sync();
  });
  setTimeout(() => { prepare(); sync(); glance(true); inboxTake(); }, FIRST);

  /* `soon` はノートを書いたとき（js/notes-idb.js）。ノートは store を通らないので。 */
  /* `api` はノートの同期（js/notes-sync.js）が呼ぶ口。鍵の取り直しはこちらに任せる。 */
  const api = { call, summary, API, CONTENT, ready: () => recovered.then(() => connected() && !!cfg.appKey) };

  /* 3台の同期の鍵（js/sync.js。docs/sync.md「鍵」）。`sync-key.json` を一度置いたら上書きしない（"add"）。
     読む：字 / 置いていない null / つながっていない undefined。置く："ok" / 先に在った "exists"。 */
  const SYNC_KEY = "/sync-key.json";
  async function syncKeyGet() {
    await recovered;
    if (!connected() || !cfg.appKey) return undefined;
    const r = await call(CONTENT, "/2/files/download", { arg: { path: SYNC_KEY }, raw: true });
    if (r.res.ok) return r.res.text();
    if (r.res.status === 409 && /not_found/.test(summary(r))) return null;
    throw new Error(summary(r));
  }
  async function syncKeyPut(text) {
    await recovered;
    if (!connected() || !cfg.appKey) return undefined;
    const r = await call(CONTENT, "/2/files/upload", {
      arg: { path: SYNC_KEY, mode: "add", autorename: false, mute: true },
      body: new Blob([text], { type: "application/octet-stream" }),
    });
    if (r.res.ok) return "ok";
    if (r.res.status === 409 && /conflict/.test(summary(r))) return "exists";
    throw new Error(summary(r));
  }
  /** 取り込んだ元のファイル（.enex・zip）を `imports/<日>/<名前>` へそのまま。同じ名前で中身が違えば
      Dropbox が番号を足す（同じ中身なら置いた扱い）。大きいものは分けて送る。429 は retry_after だけ待つ。 */
  async function putImport(day, file) {
    await recovered;
    if (!connected() || !cfg.appKey) throw new Error("Dropbox に接続していません");
    const name = String(file.name || "").normalize("NFC").replace(/[\\/:*?"<>|]/g, "_").replace(/^[\s.]+|[\s.]+$/g, "") || "file";
    const commit = { path: `${IMPORT_DIR}/${day}/${name}`, mode: "add", autorename: true, mute: true };
    const post = async (path, arg, body) => {
      for (let tries = 0; ; tries++) {
        const r = await call(CONTENT, path, { arg, body });
        if (r.res.ok) return r.body;
        const wait = r.res.status === 429 && r.body && r.body.error && r.body.error.retry_after;
        if (!wait || tries >= 3) throw new Error(summary(r));
        await new Promise((ok) => setTimeout(ok, wait * 1000));
      }
    };
    if (file.size <= PART) { await post("/2/files/upload", commit, file); return; }
    const { session_id } = await post("/2/files/upload_session/start", { close: false }, file.slice(0, PART));
    let at = PART;
    for (; at + PART < file.size; at += PART) {
      await post("/2/files/upload_session/append_v2", { cursor: { session_id, offset: at }, close: false }, file.slice(at, at + PART));
    }
    await post("/2/files/upload_session/finish", { cursor: { session_id, offset: at }, commit }, file.slice(at));
  }

  /* 試験の口：分けて送る一切れの大きさ（台本が小さな中身で一切れずつを確かめる）。 */
  const chunk = (n) => { if (n > 0) CHUNK = n; return CHUNK; };

  KN.dropbox = { status, chunk, putImport, setAppKey, authUrl, prepare, finish, disconnect, sync, soon, claim, onChange, backups, download, unpack, glance, glanceRead, inboxPut, inboxOp, inboxDrop, inboxTake, KEEP, api, syncKeyGet, syncKeyPut };
})();
