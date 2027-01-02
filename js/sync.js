/* =========================================================
   くらしノート — 3台の同期・端末の側（docs/sync.md 段2）
   =========================================================

   段2は**影の運用**：部屋につないだ一台（iPhone）だけが送る。段3：写しの端末（js/replica.js）は部屋から読める
   （下の「読む」。印 kn-replica-from が "room" のときだけ。書くのは受け箱か、開けた棚は部屋へ＝下の「書く」）。
   記録の形・書く道（store.update ほか）には触れない。部屋の約束は sync/README.md「約束の形」。

   - 入れ物：IndexedDB `kaimono-note-sync`（版1の決め打ち。今の棚の版を上げない）。
     meta（鍵・部屋・番号）・base（部屋が受け取った一件ずつの中身と版）・out（送り待ち。一件に一つ）。
   - 比べる：保存のあと、記録を棚に分け、前に合わせた中身（base に送り待ちを重ねたもの）と一件ずつ。
     棚の字がそのままなら一件ずつは見ない（過去の年はめったに変わらない）。**起動の途中は比べない**
     （日記の写し・過去のやることが揃う前の記録は欠けて見える。欠けを消したと送らない）。
   - 送る前に訊く（設定の「同期の部屋」）：最初の中身／消しすぎ（部屋と同じ決まり）／丸ごと入れ替えたあと
     （復元・すべて削除・写しから戻す。store.replaced()。欄の既定が埋まって全部が変わって見えるのは訊かない）。
   - 鍵：32バイトの元から HKDF で二つ（中身の AES-GCM・名前の HMAC）。元はこの入れ物と Dropbox の
     `sync-key.json`（利用者に打たせない）。部屋に見えるのは版・順・消した印・大きさ・時刻だけ。
   - 照らす：一日に一度、部屋の版を全部と、一件の中身を開いて読み比べる（残すのは数だけ）。
   - 対等の道（meta.peer。既定は無い）：iPhone も iPad・Surface も同じに回す——全部の棚を取りこみ、比べて送る。下の「対等の道」。
   - 同期は一つの窓だけ（Web Locks）。本文・棚の名前・部屋の URL・鍵を書き出さない（console・errlog に出さない）。 */
(function () {
  "use strict";
  const KN = window.KN;
  const store = KN.store;

  const DB = "kaimono-note-sync";
  /* 約束の版（部屋に名乗る）。棚の分け方・中身の形を変えたら上げる（部屋は下げない＝古い端末は書けない）。 */
  const SCHEMA = 1;
  const WAIT = 4000;              // 保存のあと比べるまで
  const BATCH = 200;              // 一回の送りの件数（部屋は 500 まで）
  const BATCH_CHARS = 3000000;    // 一回の送りの字数（部屋は 4MB まで）
  const STALE = 3 * 86400000;     // 送れないままこれだけ経ったら歯車の点
  const CALL_WAIT = 30000;
  const HELD = 7 * 86400000;      // 品物の無い一件を持ち越してこれだけ経ったら歯車の点
  const PEER_WAIT = 500;          // 対等の端末：保存のあと比べるまで
  /* 対等の iPhone が部屋に置く印（"*"＝どの棚も取りこむ＝ほかの端末が始めてよい）。前の版の写しの端末は items・todos だけを読む。
     **版で変えない**——版の違う端末どうしが書き直しあう。 */
  const PEERS = ["items", "todos", "*"];

  /* 棚：送るもの／この端末だけのもの。**記録に新しい欄を足したら、どちらかに書く**（tests/sync-device.js が
     見張る）。archive・diet は入れ物で、中の欄ごとに決める。設定は下の PREFS だけ（中継所の URL・鍵は決して送らない）。 */
  const SEND = new Set([
    "categories", "stores", "products", "items", "sets", "todos", "learned", "asks", "iconOverrides", "iconReports",
    "archive.entries", "archive.days", "archive.quiet",
    "diet.weights", "diet.meals", "diet.foods", "diet.health", "diet.drinks", "diet.urges", "diet.goal",
    /* social（docs/social/data.md）。部屋へ送るだけ——ほかの端末で受けて合わせる（TAKE）のは画面ができてから。 */
    "social.households", "social.people", "social.gifts", "social.events", "social.interactions", "social.suggestions",
    "social.customs", "social.decisions", "social.areas", "social.inbox", "social.words", "social.playbooks", "social.holds", "social.trips", "social.agenda", "social.info", "social.spots", "social.lists",
  ]);
  /* social.ai はブリーフの全文で大きい（Phase 8 で件数の上限）。social.settings は設定なので端末ごと。 */
  const LOCAL = new Set(["schema", "settings", "inboxSeen", "todoOut", "dietOut", "diet.sync", "social.settings", "social.ai"]);
  const BOXES = new Set(["archive", "diet", "social"]);
  const MAPS = new Set(["learned", "iconOverrides", "settings"]);   // 鍵ごとに一件
  /* 設定のうち、どの端末でも同じにする好み（対等の道だけ。棚 "settings"・鍵ごと）。**ここに無い設定は決して送らない**——つなぎ先の URL・鍵・
     知らせ・字の大きさ・列の幅・畳み・取りこみ済みの印は端末ごと。 */
  const PREFS = ["taxPct", "theme", "ink", "leaf", "font", "sky", "showSeason", "notesSeasonArt", "todoTimeline", "todoRoad", "todoRoadAt", "dayStart", "dayEnd", "fillGap", "fillGuess",
    "reviewDays", "reviewSekki", "showLow", "showUpcoming", "showInsight", "logFull", "logLines", "notesOrder", "cardSkips", "aiChat"];
  const isPref = (k) => k.startsWith("settings\nk:") && PREFS.includes(k.slice(11));

  const enc = new TextEncoder(), dec = new TextDecoder();

  let phase = "idle";             // idle → loading → on | off
  let meta = {};
  let base = new Map();           // k → { k, ver, json|null }（対等の道は、部屋で書かれた時刻 at・暗号文の頭 sig も）
  let out = new Map();            // k → { k, shelf, key, op, base, json|null, tried, sure, bad }
  const fresh = new Map();        // k → write() が IDB へ書きかけの数（load が記憶の out を置き換えるときに残す）
  const sent = new Map();         // k → { shelf, key, json, at }：写しの端末で届いた直し。at より後に組んだ部屋の写しが見えるまで lay で重ねる
  let built = 0;                  // read が組んだ部屋の写しの数
  let view = new Map();           // shelf → Map key → json（base に送り待ちを重ねたもの。生きているものだけ）
  const shown = new Map();        // shelf → 前に比べた棚の字（同じなら一件ずつは見ない）
  let seenVer = -1;               // 全部を比べ終えたときの store.version()（対等の道。同じなら比べない）
  let keys = null;
  const names = new Map();        // 名前のハッシュの覚え
  const back = new Map();         // その逆：ハッシュ（棚.鍵）→ k（部屋の消した一件は中身が無く、ハッシュしか来ない）
  let ask = null;                 // { kind: "first"|"bulk"|"many", n }
  let allow = null;               // 訊いて「送る」と決まったもの（次の一回だけ）
  let replaced = null;            // 前に比べたときの store.replaced()（丸ごと入れ替わったら訊く）
  let lockHeld = false, begun = false;
  let timer = 0, running = false, again = false;
  let fails = 0;
  let unknown = [];
  const listeners = new Set();

  /* ---------------- 入れ物 ---------------- */

  let dbP = null;
  function openDb() {
    if (dbP) return dbP;
    dbP = new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(DB, 1); } catch (err) { reject(err); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const n of ["meta", "base", "out"]) if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: "k" });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbP = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error("開けませんでした"));
    });
    dbP.catch(() => { dbP = null; });
    return dbP;
  }
  function run(names2, mode, fn) {
    return openDb().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(names2, mode);
      let res;
      try { res = fn(t); } catch (err) { reject(err); return; }
      t.oncomplete = () => resolve(typeof res === "function" ? res() : res);
      t.onerror = t.onabort = () => reject(t.error || new Error("取り消されました"));
    }));
  }
  const all = (t, n) => {
    const out2 = [];
    t.objectStore(n).openCursor().onsuccess = (e) => {
      const c = e.target.result;
      if (c) { out2.push(c.value); c.continue(); }
    };
    return () => out2;
  };
  async function load() {
    const got = await run(["meta", "base", "out"], "readonly", (t) => {
      const a = all(t, "meta"), b = all(t, "base"), c = all(t, "out");
      return () => ({ meta: a(), base: b(), out: c() });
    });
    meta = {};
    got.meta.forEach((r) => { meta[r.k] = r.v; });
    base = new Map(got.base.map((r) => [r.k, r]));
    const mine = out;
    out = new Map(got.out.map((r) => [r.k, r]));
    fresh.forEach((_, k) => { if (mine.has(k)) out.set(k, mine.get(k)); });   // IDB へ書きかけの直し（write）は古い写しで置き換えない
    view = new Map();
    base.forEach((r) => { if (r.json !== null) viewSet(r.k, r.json); });
    out.forEach((e) => viewSet(e.k, e.json));
  }
  const putMeta = (patch) => {
    Object.assign(meta, patch);
    return run(["meta"], "readwrite", (t) => {
      const s = t.objectStore("meta");
      Object.keys(patch).forEach((k) => (patch[k] === undefined ? s.delete(k) : s.put({ k, v: patch[k] })));
    });
  };
  const splitK = (k) => { const i = k.indexOf("\n"); return [k.slice(0, i), k.slice(i + 1)]; };
  function viewSet(k, json) {
    const [shelf, key] = splitK(k);
    let m = view.get(shelf);
    if (json === null) { if (m) { m.delete(key); if (!m.size) view.delete(shelf); } return; }
    if (!m) view.set(shelf, m = new Map());
    m.set(key, json);
  }

  /* ---------------- 鍵 ---------------- */

  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  const b64 = (bytes) => { let s = ""; for (const x of bytes) s += String.fromCharCode(x); return btoa(s); };
  const b64u = (bytes) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const newOp = () => b64u(random(12));

  function keyText(raw) {
    return JSON.stringify({ app: "kaimono-note", kind: "sync-key", v: 1, key: raw, at: new Date().toISOString() });
  }
  function keyOf(text) {
    try {
      const o = JSON.parse(text);
      return o && o.kind === "sync-key" && typeof o.key === "string" && unb64(o.key).length === 32 ? o.key : null;
    } catch (_) { return null; }
  }
  async function deriveKeys(raw) {
    const ikm = await crypto.subtle.importKey("raw", unb64(raw), "HKDF", false, ["deriveKey"]);
    const salt = enc.encode("kurashi-sync");
    const d = (info, alg, use) => crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode(info) }, ikm, alg, false, use);
    return {
      body: await d("body", { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]),
      name: await d("name", { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign"]),
    };
  }
  /** 鍵の元。この端末に無ければ Dropbox から。どちらにも無ければ作る（Dropbox へは keyOut で）。
      make が false（読む端末）なら作らず null。 */
  async function ensureKey(make = true) {
    if (keys) return keys;
    if (!meta.key) {
      let got;
      try { got = KN.dropbox ? await KN.dropbox.syncKeyGet() : undefined; }
      catch (_) { throw new Error("Dropbox から暗号化キーを読み込めませんでした"); }
      const there = got ? keyOf(got) : null;
      if (got && !there) throw new Error("Dropbox の暗号化キーの形式が正しくありません");
      if (!there && !make) return null;
      await putMeta({ key: there || b64u(random(32)), keyOut: !!there });
    }
    keys = await deriveKeys(meta.key);
    return keys;
  }
  /** 鍵を Dropbox へ（まだなら）。先に別の鍵が置かれていたら止める（二つの鍵で書かない）。 */
  async function keyOut() {
    if (meta.keyOut || !meta.key || !KN.dropbox) return;
    try {
      const r = await KN.dropbox.syncKeyPut(keyText(meta.key));
      if (r === "ok") await putMeta({ keyOut: true });
      else if (r === "exists") {
        const there = keyOf(await KN.dropbox.syncKeyGet());
        if (there === meta.key) await putMeta({ keyOut: true });
        else await putMeta({ trouble: "key" });
      }
    } catch (_) { /* 次の回で */ }
  }
  async function hmac(s) {
    const sig = await crypto.subtle.sign("HMAC", keys.name, enc.encode(s));
    return b64u(new Uint8Array(sig));
  }
  async function nameOf(shelf, key) {
    const k = shelf + "\n" + key;
    if (!names.has(k)) {
      const n = [await hmac("s\n" + shelf), await hmac("i\n" + k)];
      names.set(k, n);
      back.set(n.join("."), k);
    }
    return names.get(k);
  }
  /* 中身：版1の印・IV・暗号文。棚と鍵（素の名前）も中に入れる——部屋のハッシュからは戻せないので、
     新しい端末が読むときに要る。名前のハッシュを AAD にして、部屋が中身を入れ替えても開けないように。 */
  async function seal(shelf, key, json, sh, ih, p, op) {
    const text = `{"s":${JSON.stringify(shelf)},"i":${JSON.stringify(key)},"d":${json}${p ? `,"p":"${p}"` : ""}}`, pt = enc.encode(text);
    /* 対等の道（op）：IV を操作の番号と中身から作り、同じ操作の送り直しは同じ暗号文にする——返事が届かなかった送りでも、部屋にある中身の印（sigOf）が分かる。
       番号か中身が違えば IV も違う（同じ IV で違う中身を封じない）。 */
    const iv = op ? new Uint8Array(await crypto.subtle.sign("HMAC", keys.name, enc.encode(`v\n${op}\n${text}`))).slice(0, 12) : random(12);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(sh + "." + ih) }, keys.body, pt));
    const o = new Uint8Array(13 + ct.length);
    o[0] = 1; o.set(iv, 1); o.set(ct, 13);
    return b64(o);
  }
  async function unseal(body, sh, ih) {
    const b = unb64(body);
    if (b[0] !== 1) throw new Error("form");
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(1, 13), additionalData: enc.encode(sh + "." + ih) }, keys.body, b.slice(13));
    return JSON.parse(dec.decode(pt));
  }

  /* ---------------- 棚に分ける ---------------- */

  /* 一件の字は欄の名前の順に並べる（読み直すと reconcile が欄の順を変える＝中身は同じでも字が違って見える）。 */
  function canon(v) {
    if (v === null || typeof v !== "object") return v === undefined || typeof v === "function" ? "null" : JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    const ks = Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== "function").sort();
    return "{" + ks.map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";
  }
  /** 三方（docs/sync.md「書く」）。元・自分・部屋の一件（null＝無い・消した）。欄ごとに変えたほうを取り、両方が違う値なら部屋
      （先に着いたほう）。消すと直すは直すが勝つ。欄の中（配列・入れ子）は分けない。やること（shelf "todos"）だけ、両方が違えば
      題・メモは文の三方（text3）、くり返しの due は遅いほう（済んだ回をもう一度出さない）。
      deep（対等の道）は欄の中まで分ける（field3）。どの端末でも同じ答えになること。 */
  const same = (x, y) => canon(x) === canon(y);
  function merge3(b, mine, room, shelf, deep) {
    if (mine == null || room == null) {
      const left = mine == null ? room : mine;
      return left == null || (b != null && same(left, b)) ? null : left;
    }
    const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
    if (!obj(mine) || !obj(room)) return same(mine, b) || !same(room, b) ? room : mine;
    if (deep && b == null && String(mine.updatedAt || "") > String(room.updatedAt || "")) [mine, room] = [room, mine];   // 元が分からない二つは、後に直したほうの値
    const o = {}, bo = obj(b) ? b : {};
    for (const k of new Set([...Object.keys(room), ...Object.keys(mine), ...Object.keys(bo)])) {
      const m = mine[k], r = room[k], x = bo[k];
      let v = same(m, x) || !same(r, x) ? r : m;
      if (shelf === "todos" && !same(m, x) && !same(r, x) && !same(m, r)) {
        if (k === "title" || k === "memo") v = text3(x, m, r, k === "memo");
        else if (k === "due" && (mine.repeat || room.repeat) && typeof m === "string" && typeof r === "string") v = m > r ? m : r;
        else if (deep) v = field3(k, x, m, r, shelf, room);
      } else if (deep && !same(m, x) && !same(r, x) && !same(m, r)) v = field3(k, x, m, r, shelf, room);
      if (v !== undefined) o[k] = v;
    }
    if (deep && shelf === "archive.days") {
      /* 起きた・寝た時刻は、手で打ったほう（取り込みは手の時刻を上書きしない）。出どころの印も、残した時刻と同じ側から。 */
      for (const [k, w] of [["wake", "wakeSource"], ["sleep", "sleepSource"]]) {
        if (same(mine[k], room[k])) continue;
        const both = !same(mine[k], bo[k]) && !same(room[k], bo[k]);
        const s1 = both && mine[k] && mine[w] === "manual" && room[w] !== "manual" ? mine : same(o[k], room[k]) ? room : mine;
        for (const f of [k, w]) { if (s1[f] === undefined) delete o[f]; else o[f] = s1[f]; }
      }
    }
    /* social の「消す」は印（deletedAt）。片方が消し、もう片方が直していたら残す（ほかの棚の「直すが勝つ」と同じ。統合で隠した一件は除く）。 */
    if (deep && obj(b) && /^social\./.test(shelf || "") && o.deletedAt && !bo.deletedAt && !o.mergedInto && !(mine.deletedAt && room.deletedAt)) {
      const alive = mine.deletedAt ? room : mine;
      if ([...new Set([...Object.keys(alive), ...Object.keys(bo)])].some((k) => k !== "updatedAt" && !same(alive[k], bo[k]))) o.deletedAt = null;
    }
    return o;
  }
  /* 欄の中の三方（対等の道。両方が違う値にした欄だけ）。x … 前に合わせた値、m … 自分、r … 部屋、rec … 部屋の一件。 */
  const blank = (v) => v == null || v === "" || (typeof v === "object" && !Object.keys(v).length);
  const isMap = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const NEST = new Set(["subState", "flags", "days"]);   // 鍵ごとに独立した入れ子。ほかの入れ子は一組の値なので分けない
  function field3(k, x, m, r, shelf, rec) {
    if (blank(r) && blank(x)) return m;   // 部屋の空は「書いた」に数えない（開いただけで置かれる今日の空の行が、書いた日記に勝たないように）
    if (shelf === "archive.days" && k === "memo") return memo3(x, m, r, rec.date);
    if (typeof m === "string" && typeof r === "string") {
      if (k === "updatedAt") return m > r ? m : r;
      return shelf !== "items" && (k === "memo" || /\n/.test(m + r)) ? text3(x, m, r, true) : r;
    }
    if (Array.isArray(m) && Array.isArray(r)) return list3(Array.isArray(x) ? x : [], m, r);
    return NEST.has(k) && isMap(m) && isMap(r) ? map3(isMap(x) ? x : {}, m, r) : r;
  }
  /** 並び：id のあるもの（値段・手順）は一件ずつ、ほかは足した分と外した分を部屋の並びへ当てる。数の並び（曜日）は一組の値なので部屋。 */
  function list3(b, m, r) {
    const all3 = [b, m, r];
    if (all3.some((l) => l.some((y) => typeof y === "number"))) return r;
    if (all3.every((l) => l.every((y) => y && typeof y === "object" && typeof y.id === "string"))) {
      const [B, M, R] = all3.map((l) => new Map(l.map((y) => [y.id, y]))), g = (mp, id) => (mp.has(id) ? mp.get(id) : null);
      const one = (id) => merge3(g(B, id), g(M, id), g(R, id), "", true);
      return [...R.keys(), ...[...M.keys()].filter((id) => !R.has(id))].map(one).filter((y) => y !== null);
    }
    const [B, M] = [b, m].map((l) => new Set(l.map(canon)));
    const res = r.filter((y) => !(B.has(canon(y)) && !M.has(canon(y)))), have = new Set(res.map(canon));
    return res.concat(m.filter((y) => !B.has(canon(y)) && !have.has(canon(y))));
  }
  function map3(b, m, r) {
    const o = {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(m), ...Object.keys(b)])) {
      const [x, p, q] = [b[k], m[k], r[k]];
      const v = same(p, x) ? q : same(q, x) ? p : isMap(p) && isMap(q) ? map3(isMap(x) ? x : {}, p, q) : q === undefined ? p : q;
      if (v !== undefined) o[k] = v;
    }
    return o;
  }
  /** 日記の本文：時刻の行で一件ずつ（js/diary-posts.js の merge3）。頭の地の文は行ごと。 */
  function memo3(x, m, r, day) {
    const b = typeof x === "string" ? x : "";
    if (typeof m !== "string" || typeof r !== "string") return r;
    if (m === b || m === r) return r;
    if (r === b) return m;
    return KN.diaryPosts.merge3(x == null ? null : b, m, r, day, (h, p, q) => text3(h || undefined, p, q, true));
  }
  /** 元 a から b への違い（最長の共通部分で）：[{ s, e, l }]＝元の s〜e を l に。 */
  function hunks(a, b) {
    const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1)), res = [];
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0, s = 0, t = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { if (s < i || t < j) res.push({ s, e: i, l: b.slice(t, j) }); s = ++i; t = ++j; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else j++;
    }
    if (s < n || t < m) res.push({ s, e: n, l: b.slice(t) });
    return res;
  }
  /** 直していない所だけ（二つに共通の行）。 */
  function kept(a, hs) {
    const res = [];
    let p = 0;
    hs.forEach((h) => { res.push(...a.slice(p, h.s)); p = h.e; });
    return res.concat(a.slice(p));
  }
  /** 文の三方（元・自分・部屋）。重ならない直しは両方入れる。メモ（lines）は行ごと：同じ行を両方が違う字にしたら部屋の行の下に
      自分の行（片方の字がもう片方を含めば、含むほうだけ——途中で落ちて二度合わせても増えない）、片方が消した行をもう片方が直していたら直したほう。
      元が無ければ（両方で新しい・覚えを失くした）、二つに共通の行を元とみなす。題は字ごと（触れ合うだけでも重なり）、重なったら部屋。 */
  function text3(b, mine, room, lines) {
    if (typeof mine !== "string" || typeof room !== "string") return room;
    const o = typeof b === "string" ? b : "";
    if (mine === o || mine === room) return room;
    if (room === o) return mine;
    const sp = (s) => (lines ? s.split("\n") : Array.from(s)), X = sp(mine), Y = sp(room), bare = lines && typeof b !== "string";
    if (Math.max(bare ? 0 : sp(o).length, bare ? X.length : 0) * Math.max(X.length, Y.length) > 250000) return lines ? room + "\n" + mine : room;   // 長すぎる：丸ごと重なりとして
    const A = bare ? kept(X, hunks(X, Y)) : sp(o);
    const has = (l, p) => { let i = 0; l.forEach((y) => { if (i < p.length && y === p[i]) i++; }); return i === p.length; };
    const pick = (m, r) => (!lines || has(r, m) ? r : has(m, r) ? m : r.concat(m));
    const hs = hunks(A, X).map((h) => ({ ...h, w: 0 })).concat(hunks(A, Y).map((h) => ({ ...h, w: 1 }))).sort((p, q) => p.s - q.s || p.e - q.e);
    const res = [];
    let at = 0;
    for (let k = 0; k < hs.length;) {
      const s = hs[k].s, grp = [hs[k++]];
      let e = grp[0].e;
      const hits = (h) => (lines ? h.s < e || (s === e && h.s === s && h.e === s) : h.s <= e);
      while (k < hs.length && hits(hs[k])) { e = Math.max(e, hs[k].e); grp.push(hs[k++]); }
      const side = (w) => {
        const r = [];
        let p = s;
        grp.filter((h) => h.w === w).forEach((h) => { r.push(...A.slice(p, h.s), ...h.l); p = h.e; });
        return r.concat(A.slice(p, e));
      };
      res.push(...A.slice(at, s), ...(grp.every((h) => h.w === grp[0].w) ? side(grp[0].w) : pick(side(0), side(1))));
      at = e;
    }
    const v = res.concat(A.slice(at)).join(lines ? "\n" : "");
    return lines || v.trim() ? v : room;   // 題が空白だけになるなら部屋
  }

  const yearOf = (x) => {
    const d = x && (x.date || x.day);
    return typeof d === "string" && /^\d{4}-/.test(d) ? d.slice(0, 4) : "";
  };
  /** 並びの一行ずつの [棚, 鍵]。同じ鍵の二つめからは「#2」（前の版の控え由来の、同じ日付の二行）。 */
  function rowKeys(path, rows) {
    const used = new Set();
    return rows.map((x) => {
      const y = yearOf(x), shelf = y ? `${path}:${y}` : path, obj = x && typeof x === "object";
      const key = obj && (typeof x.id === "string" || typeof x.id === "number") ? "id:" + x.id
        : obj && typeof x.date === "string" ? "date:" + x.date : "v:" + JSON.stringify(x);
      let k = key, n = 1;
      while (used.has(shelf + "\n" + k)) k = `${key}#${++n}`;
      used.add(shelf + "\n" + k);
      return [shelf, k];
    });
  }
  /** 記録を棚へ。Map 棚 → Map 鍵 → 値。id か日付のある配列は一件ずつ・年で棚を分ける。 */
  function shelvesOf(s) {
    const res = new Map();
    const miss = [];
    const put = (shelf, key, v) => {
      let m = res.get(shelf);
      if (!m) res.set(shelf, m = new Map());
      m.set(key, v);
    };
    const split = (path, v) => {
      if (Array.isArray(v)) {
        rowKeys(path, v).forEach(([shelf, key], i) => put(shelf, key, v[i]));
      } else if (MAPS.has(path) && v && typeof v === "object") {
        Object.keys(v).forEach((k) => put(path, "k:" + k, v[k]));
      } else if (v !== undefined) put(path, "_", v);
    };
    for (const top of Object.keys(s || {})) {
      if (BOXES.has(top) && s[top] && typeof s[top] === "object") {
        for (const sub of Object.keys(s[top])) {
          const p = `${top}.${sub}`;
          if (SEND.has(p)) split(p, s[top][sub]);
          else if (!LOCAL.has(p)) miss.push(p);
        }
      } else if (SEND.has(top)) split(top, s[top]);
      else if (!LOCAL.has(top)) miss.push(top);
    }
    /* 決めていない好みは {}（無い鍵のままだと「消した」に見え、あとから決めたのも分からない）。 */
    if (peer() && s && s.settings) PREFS.forEach((f) => { const v = s.settings[f]; put("settings", "k:" + f, v === undefined || v === null ? {} : v); });
    unknown = miss;
    return res;
  }

  /** 比べてよいか。起動の途中・読めなかった日・写しの端末・外した印が残っているあいだは比べない。 */
  function settled() {
    if (store.loadError() || store.replica()) return false;
    if (KN.diaryIdb && KN.diaryIdb.status().phase !== "on") return false;
    if (KN.todoPast && KN.todoPast.status().phase !== "on") return false;
    if (store.todoOut().length) return false;
    if (KN.dietPast && KN.dietPast.status().phase !== "on") return false;
    if (store.dietOut().length) return false;
    if (KN.backup && KN.backup.lost && KN.backup.lost()) return false;
    const days = (store.get().archive || {}).days || [];
    return !days.some((d) => store.memoOut(d));
  }

  /* ---------------- 比べる ---------------- */

  /** 消しすぎ（一つの棚で、生きている size 件のうち n 件）。部屋の many と同じ数え方。 */
  const tooMany = (n, size) => n > 100 || (n > 10 && n * 5 > size);

  async function compare() {
    if (!settled()) return false;
    if (peer()) {
      /* まだ端末に書けていない記録は送らない：送ったあとで落ちると、次に開いたとき前の中身が「直した」に見えて、部屋ごと巻き戻る。 */
      if (store.saveError() || meta.realign || known !== store.loadInfo()) return false;
      if (store.pending()) { soon(150); return false; }
      if (seenVer === store.version() && !allow && !ask) return true;   // 前に比べてから、記録が動いていない
    }
    const ver0 = store.version(), cur = shelvesOf(store.get());
    /* 取りこむ印（写しの端末は見えたときだけ書く。対等なら始めた一台だけが置き、ほかは読むだけ）。 */
    if (peer()) {
      if (!meta.seeded) cur.set("take", new Map([["_", PEERS]]));
      const o = orderOf(store.get(), mark());
      if (o) cur.set("order", new Map([["items", o]]));
    } else if (takes().size || view.has("take")) cur.set("take", new Map([["_", [...takes()]]]));
    const puts = [], dels = [], texts = new Map();
    const rep = store.replaced();
    if (replaced === null) replaced = rep;
    for (const shelf of new Set([...cur.keys(), ...view.keys()])) {
      if (shelf === "take" && !cur.has("take")) continue;
      if (shelf === "settings" && !peer()) continue;
      const m = cur.get(shelf) || new Map();
      const text = JSON.stringify([...m]);
      if (shown.get(shelf) === text) continue;
      texts.set(shelf, text);
      const was = view.get(shelf) || new Map();
      for (const [key, v] of m) {
        const j = canon(v);
        if (shelf === "settings" && meta.seeded && !was.has(key)) continue;   // 好みを初めに置くのは iPhone（あとから始めた端末の既定で塗りかえない）
        if (was.get(key) !== j) puts.push({ shelf, key, json: j, fresh: !was.has(key) });
      }
      if (shelf !== "settings") for (const key of was.keys()) if (!m.has(key)) dels.push({ shelf, key, json: null });   // 好みは消さない（無いのは、この版の知らない好み）
    }
    if (!puts.length && !dels.length) {
      texts.forEach((t, n) => shown.set(n, t)); replaced = rep; seenVer = ver0;
      if (meta.swap) await putMeta({ swap: undefined });
      if (peer() && ask && /^(bulk|many)$/.test(ask.kind) && ![...out.values()].some((e) => e.json === null && !e.sure)) setAsk(null);   // 戻し直して、違いが無くなった
      return true;
    }

    const ok = allow;
    if (ok !== "room" && ok !== "held" && ok !== "gone") allow = null;
    if (!meta.firstDone) {
      if (ok !== "first") return hold({ kind: "first", n: puts.length });
    } else {
      /* 復元・すべて削除・写しから戻す（利用者の選んだ入れ替え）のあとは、直した・消した分を送る前に訊く。 */
      const changed = puts.filter((p) => !p.fresh).length + dels.length;
      if (ok !== "bulk" && (rep !== replaced || meta.swap) && changed) {
        if (peer() && !meta.swap) await putMeta({ swap: true });   // 答える前に開き直しても、訊く（黙って送ると、ほかの端末まで古い控えに替わる）
        return hold({ kind: "bulk", n: changed });
      }
      if (ok !== "bulk" && ok !== "many") {
        const per = new Map();
        dels.forEach((d) => per.set(d.shelf, (per.get(d.shelf) || 0) + 1));
        for (const [shelf, n] of per) {
          if (tooMany(n, (view.get(shelf) || new Map()).size)) return hold({ kind: "many", n: dels.length });
        }
      }
    }
    if (!(ask && ask.kind === "gone")) setAsk(null);   // 受ける側の問いは、答えるまで残す
    replaced = rep;

    const sure = ok === "many" || ok === "bulk";
    const skipped = new Set(), puts2 = [], gone = [];
    for (const c of puts.concat(dels)) {
      const k = c.shelf + "\n" + c.key;
      const e = out.get(k);
      if (e && e.tried && !e.bad) { skipped.add(c.shelf); again = true; continue; }   // 送っている途中のものは、返事のあとで
      const b = base.get(k);
      viewSet(k, c.json);
      if (b ? b.json === c.json : c.json === null) { if (e) { out.delete(k); gone.push(k); } continue; }
      const n = e || { k, shelf: c.shelf, key: c.key, op: newOp(), base: b ? b.ver : 0, tried: false };
      if (n.bad) Object.assign(n, { bad: false, tried: false, op: newOp() });   // 部屋が預かれなかった一件も、直せばもう一度
      n.json = c.json;
      n.sure = sure && c.json === null;
      n.at = Date.now();
      out.set(k, n);
      puts2.push(n);
    }
    await run(["out", "meta"], "readwrite", (t) => {
      const s = t.objectStore("out");
      puts2.forEach((e) => s.put(e));
      gone.forEach((k) => s.delete(k));
      if (!meta.firstDone) t.objectStore("meta").put({ k: "firstDone", v: Date.now() });
      t.objectStore("meta").delete("swap");
    });
    if (!meta.firstDone) meta.firstDone = Date.now();
    delete meta.swap;
    texts.forEach((t, n) => { if (!skipped.has(n)) shown.set(n, t); });
    if (!skipped.size) seenVer = ver0;
    tell();
    return true;
  }
  function hold(a) { setAsk(a); return false; }
  function setAsk(a) {
    if (JSON.stringify(a) === JSON.stringify(ask)) return;
    ask = a;
    tell();
  }

  /* ---------------- 部屋へ ---------------- */

  async function call(method, path, body) {
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const cut = ctl ? setTimeout(() => ctl.abort(), CALL_WAIT) : 0, token = meta.token;
    try {
      const headers = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (body) headers["Content-Type"] = "application/json";
      const res = await fetch(meta.url + path, {
        method, headers, body: body ? JSON.stringify(body) : undefined,
        signal: ctl ? ctl.signal : undefined, cache: "no-store", credentials: "omit",
      });
      let b = null;
      try { b = await res.json(); } catch (_) { b = null; }
      /* 外した・つなぎ直したあとに来た、前の鍵への「切られた」は、いまの鍵の話ではない。 */
      return { status: res.status === 401 && token !== meta.token ? 0 : res.status, body: b || {} };
    } finally { clearTimeout(cut); }
  }

  async function push() {
    if (!meta.token || meta.trouble || meta.realign || !out.size || !(await ensureKey(!reader))) return;
    for (let guard = 0; guard < 200; guard++) {
      /* 部屋が断った消しは、利用者が答えるまで送り直さない（対等の道。ほかの直しは送る）。 */
      const many = peer() && !!ask && ask.kind === "many";
      const loop = peer() && [...out.values()].some((e) => looping(e.k));
      const ready = [...out.values()].filter((e) => !e.bad && !(e.wait > e.base) && !(many && e.json === null && !e.sure) && !(loop && looping(e.k)));
      if (!ready.length) { if (loop) soon(LOOP_REST); return; }
      /* 訊いて決めた消し（sure）は、それだけで一回に（部屋は sure を消しの数ちょうどで受ける）。 */
      const sures = ready.filter((e) => e.sure);
      const pick = sures.length ? sures : ready;
      const batch = [];
      let chars = 0;
      for (const e of pick) {
        if (batch.length >= BATCH) break;
        const [sh, ih] = await nameOf(e.shelf, e.key), b = base.get(e.k), p = peer() && b && b.ver === e.base ? lineOf(b) : undefined;
        const c = { op: e.op, shelf: sh, item: ih, base: e.base };
        if (e.json === null) c.del = true;
        else c.body = await seal(e.shelf, e.key, e.json, sh, ih, p, peer() ? e.op : null);
        const len = (c.body || "").length + 200;
        if (batch.length && chars + len > BATCH_CHARS) break;
        chars += len;
        batch.push([e, c, e.json, p]);
      }
      const marks = batch.filter(([e]) => !e.tried).map(([e]) => e);
      marks.forEach((e) => { e.tried = true; });
      if (marks.length) await run(["out"], "readwrite", (t) => { marks.forEach((e) => t.objectStore("out").put(e)); });
      const body = { schema: SCHEMA, changes: batch.map((x) => x[1]) };
      if (sures.length) body.sure = batch.filter(([e]) => e.json === null).length;
      let r;
      try { r = await call("POST", "/push", body); } catch (_) { failed(); return; }
      const why = r.body.why;
      if (r.status === 200 && Array.isArray(r.body.results)) {
        await took(batch, r.body.results);
        if (peer()) {
          batch.forEach(([e]) => turns.set(e.k, { n: (turns.get(e.k) || { n: 0 }).n + 1, at: Date.now() }));
          await ownSeq(batch, r.body);
          if (meta.realign) return;   // 部屋の版が戻っていた：合わせ直してから
        }
        continue;
      }
      if (r.status === 409 && why === "many") {
        setAsk({ kind: "many", n: [...out.values()].filter((e) => e.json === null).length });
        if (!peer()) return;
        batch.forEach(([e]) => { e.tried = false; });   // 部屋は一件も受け取っていない（断りはひとまとまり）
        if (batch.every(([e]) => e.json === null)) return;
        continue;
      }
      if (r.status === 401) { await putMeta({ trouble: "who" }); tell(); return; }
      if (r.status === 426) { await putMeta({ trouble: "old" }); tell(); return; }
      if (r.status === 400 && why === "form" && Number.isInteger(r.body.at) && batch[r.body.at]) {
        const e = batch[r.body.at][0];   // 部屋が預かれない一件（大きすぎる）。数えて、ほかは送る
        e.bad = true;
        await run(["out"], "readwrite", (t) => { t.objectStore("out").put(e); });
        continue;
      }
      failed();
      return;
    }
  }
  /* 歯止め：同じ一件を送り続けているなら（版の違う二台の整えが互いに直し合う、など）、その一件は間をあける。部屋の一日の回数には限りがある。 */
  const LOOP = 2000, LOOP_REST = 10 * 60000, turns = new Map();   // 一件ごとに、この起動のあいだに送った回数と時刻
  const looping = (k) => { const x = turns.get(k); return !!x && x.n >= LOOP && Date.now() - x.at < LOOP_REST; };
  /* 部屋の一件の印：暗号文の頭（IV。操作ごとに違う）・消した印。同じ番号・同じ版でも、巻き戻ったあとに書かれた別の中身を見分ける。
     今までの道の送り直しの返事（again）は、部屋にあるのが前の回の暗号文なので、分からないことにする。 */
  const sigOf = (x) => (x.del ? "x" : typeof x.body === "string" ? x.body.slice(0, 18) : undefined);
  /* 一件の続きがら：送るとき、それまでの版の印（新しい 40）を中身に添える。受けた端末は、前に合わせた版がその列に居るかで、続きか、途切れた部屋で
     書かれた別の枝かを見分ける（版と番号が先へ進んでいても分かる）。40 より離れていれば分からない＝続きとみなす。 */
  const bit = (sig) => (!sig ? "?" : sig === "x" ? "x" : sig.slice(2, 10));
  const lineOf = (b) => [...(b.p ? b.p.split(".") : []), bit(b.sig)].slice(-40).join(".");
  function kin(b, x, p) {
    const l = p ? p.split(".") : [], w = l[l.length - (x.ver - b.ver)];
    return !w || w === "?" || !b.sig || w === bit(b.sig);
  }
  const sentOf = (r, c) => ({ ver: r.ver, ...(r.again && !peer() ? {} : { del: c.del, body: c.body }) });
  /** 読んだ番号の先が自分の送った分だけなら、番号を進める（自分の送った分を取り直さない）。読んだ番号より前の番号が振られたら、巻き戻った部屋。 */
  async function ownSeq(batch, body) {
    const at = meta.takeSeq || 0;
    if (body.results.some((x) => x.ok && x.seq <= at && (batch.find((y) => y[1].op === x.op) || [0, 0, null])[2] !== null)) { again = true; await putMeta({ realign: true, fork: true }); return; }
    const mine = new Map(body.results.filter((x) => x.ok && x.seq > at).map((x) => [x.seq, x])), x = mine.get(body.head);
    const e = x && batch.find((y) => y[1].op === x.op);
    if (e && body.head - at === mine.size) await putMeta({ takeSeq: body.head, tail: { h: e[1].shelf + "." + e[1].item, ver: x.ver, sig: sigOf(sentOf(x, e[1])) } });
  }
  /** 返事を当てる。受け取った → 前に合わせた中身へ（送るあいだに直した分は続けて）。版が違った → 写しの端末は部屋の版と三方で、
      取りこめる棚は取りこんでから三方で（wait。取りこまないあいだも上書きせず点で訊く＝over）、ほかの棚は書くのはこの一台なので、
      今の版の上に送り直す。 */
  async function took(batch, results) {
    const byOp = new Map(results.map((r) => [r.op, r]));
    const done = [], redo = [];
    let back0 = false;   // 部屋の版が、前に合わせた版より古い（巻き戻し・作り直し）
    const fix = (e, c, x, json, next, p) => {
      const ver = x.ver, b = { ...base.get(e.k), k: e.k, ver, json, at: Date.now(), sig: sigOf(x), p };
      if (reader) b.h = c.shelf + "." + c.item;
      base.set(e.k, b); done.push(b);
      if (reader && TAKE.has(e.shelf)) sent.set(e.k, { shelf: e.shelf, key: e.key, json, at: built });
      if (next === json) out.delete(e.k);
      else { Object.assign(e, { base: ver, from: json, json: next, op: newOp(), tried: false }); redo.push(e); }
    };
    for (const [e, c, j, p] of batch) {
      const r = byOp.get(e.op);
      if (!r) continue;
      if (r.ok) fix(e, c, sentOf(r, c), j, e.json, p);
      else if (r.why === "ver" && r.cur) {
        if (e.json === null && r.cur.del && !(peer() && /:\d{4}$/.test(e.shelf))) fix(e, c, r.cur, null, null);   // 年の棚は、両方が動かしたのかを取りこみで見る（planAll）
        else if (reader) {
          let d = null;
          if (r.cur.body) { try { d = (await unseal(r.cur.body, c.shelf, c.item)).d; } catch (_) { continue; } }
          const p = (x) => (x == null ? null : JSON.parse(x)), v = merge3(p(e.from), p(e.json), d, e.shelf);
          fix(e, c, r.cur, d === null ? null : canon(d), v === null ? null : canon(v));
        } else if (peer() ? e.shelf !== "take" : TAKE.has(e.shelf)) {
          Object.assign(e, { wait: r.cur.ver, op: newOp(), tried: false });
          redo.push(e);
          again = true;
          if (peer() && r.cur.ver < e.base) back0 = true;
        } else {
          Object.assign(e, { base: r.cur.ver, op: newOp(), tried: false });
          redo.push(e);
        }
      }
    }
    await run(["base", "out", "meta"], "readwrite", (t) => {
      done.forEach((b) => { t.objectStore("base").put(b); t.objectStore("out").delete(b.k); });
      redo.forEach((e) => t.objectStore("out").put(e));
      t.objectStore("meta").put({ k: "sentAt", v: Date.now() });
      t.objectStore("meta").put({ k: "failSince", v: 0 });
      if (peer()) t.objectStore("meta").put({ k: "recSeq", v: meta.recSeq = store.lsSeq() });
    });
    meta.sentAt = Date.now();
    meta.failSince = 0;
    if (redo.length) await putMeta({ redo: (meta.redo || 0) + redo.length });
    if (back0) await putMeta({ realign: true, fork: true });
    fails = 0;
    tell();
  }
  function failed() {
    fails++;
    if (!meta.failSince) putMeta({ failSince: Date.now() }).catch(() => {});
    soon(peer() ? Math.min(2500 * 2 ** Math.min(fails, 8), 10 * 60000) : Math.min(30000 * 2 ** Math.min(fails, 6), 30 * 60000));
    tell();
  }

  /* ---------------- 取りこむ（iPhone） ----------------
     開けた棚（meta.take。既定は無い）の、ほかの端末の版を merge3(元, 今, 部屋) で記録へ。受け箱と同じ時だけ・先に控え・
     20件か1/5（5件より多い）を越えて変わるなら訊く。無い品物を指す一件は持ち越す（held。7日で点、「捨てる」で iPhone の版へ）。
     同じ品物の未チェックは一つに寄せる（受け箱の putItem と同じ。足さずに置けば、比べが部屋の一件を消す）。送りの 409 は取りこんでから（wait）。
     やることのくり返しの跡は「元＋その回の日」（題・区分・日＋元から写る作った日・時刻。違えば寄せずに残す）で一つに寄せる（品物と同じ道）。 */
  const TAKE = new Set(["items", "todos"]);
  const takes = () => new Set((meta.take || []).filter((x) => TAKE.has(x)));
  function putRec(s, shelf, key, v) {
    const l = s[shelf] = Array.isArray(s[shelf]) ? s[shelf] : [], i = l.findIndex((y) => y && "id:" + y.id === key);
    if (v === null) { if (i >= 0) l.splice(i, 1); } else if (i >= 0) l[i] = v; else l.unshift(v);
  }
  const busy = () => !!(KN.ui && KN.ui.sheetsOpen && KN.ui.sheetsOpen() > 0);
  function plan(s, recs, drop) {
    const cur = shelvesOf(s), prods = new Set((s.products || []).map((p) => p.id)), res = [], held = [];
    const un = new Set((s.items || []).filter((i) => !i.checked).map((i) => i.productId));
    const tr = (x) => [x.title, x.part || "", x.due, x.createdAt || "", x.time || ""].join("\n"), traced = new Set((s.todos || []).filter((x) => x && x.trace).map(tr));
    for (const r of recs) {
      const b = base.get(r.k), [shelf, key] = splitK(r.k), mine = (cur.get(shelf) || new Map()).get(key), it = shelf === "items";
      let v = merge3(b && b.json !== null ? JSON.parse(b.json) : null, mine === undefined ? null : mine, r.d, shelf);
      if (it && v && v.productId != null && !prods.has(v.productId)) {
        if (!drop) { held.push(r.x); continue; }
        v = mine === undefined ? null : mine;
      }
      if (it && v && mine === undefined && !v.checked) { if (un.has(v.productId)) v = null; else un.add(v.productId); }
      if (shelf === "todos" && v && mine === undefined && v.trace) { if (traced.has(tr(v))) v = null; else traced.add(tr(v)); }
      res.push({ ...r, shelf, key, v, json: v === null ? null : canon(v), was: mine === undefined ? null : canon(mine) });
    }
    return { res, held, n: res.filter((c) => c.json !== c.was).length };
  }
  async function take() {
    if (peer()) return takeAll();
    const open = takes();
    if (!open.size || !meta.firstDone || !settled() || [...out.values()].some((e) => e.tried && open.has(e.shelf))) return true;
    if (busy()) { soon(15000); return true; }
    if (KN.diaryIdb && KN.diaryIdb.body() !== "ok") return true;
    await ensureKey();
    const sh = new Map(), byH = new Map();
    for (const x of open) sh.set(await hmac("s\n" + x), x);
    const add = (x) => { const h = x.shelf + "." + x.item; if (!((byH.get(h) || {}).ver >= x.ver)) byH.set(h, x); };
    (meta.held || []).forEach(add);
    let since = meta.takeSeq || 0;
    for (let guard = 0; guard < 1000; guard++) {
      let r;
      try { r = await call("GET", `/pull?since=${since}&limit=1000`); } catch (_) { return true; }
      if (r.status === 409 && r.body.why === "ahead") { await putMeta({ takeSeq: 0, held: [] }); return true; }
      if (r.status !== 200 || !Array.isArray(r.body.items) || r.body.schema > SCHEMA) return true;
      r.body.items.filter((x) => sh.has(x.shelf)).forEach(add);
      since = Number.isInteger(r.body.next) ? r.body.next : since;
      if (!r.body.more) break;
    }
    const ih = new Map(), recs = [];
    for (const b of base.values()) { const [s0, k0] = splitK(b.k); if (open.has(s0)) ih.set((await nameOf(s0, k0))[1], b.k); }
    for (const x of byH.values()) {
      let k = ih.get(x.item), d = null;
      if (!x.del) {
        let o;
        try { o = await unseal(x.body, x.shelf, x.item); } catch (_) { return true; }
        if (!o || o.s !== sh.get(x.shelf) || !/^id:[^#]*$/.test(o.i)) continue;
        k = o.s + "\n" + o.i; d = o.d;
      }
      const b = k && base.get(k);
      if (k && !(b && b.ver >= x.ver)) recs.push({ k, x, d, room: d === null ? null : canon(d) });
    }
    const ok = allow === "room", drop = allow === "held";
    if (ok || drop) allow = null;
    let p = plan(store.get(), recs, drop);
    if (p.n) {
      let live = 0;
      open.forEach((x) => { live += (store.get()[x] || []).length; });
      if (!ok && (p.n > 20 || (p.n > 5 && p.n * 5 > live))) return hold({ kind: "room", n: p.n });
      if (KN.backup && KN.backup.take) {
        const r = await KN.backup.take("部屋からの取りこみ前", { force: true });
        if (r !== "taken" && r !== "same") return true;
      }
      if (busy() || !settled()) { soon(15000); return true; }
      p = plan(store.get(), recs, drop);
      store.update((s) => p.res.forEach((c) => { if (c.json !== c.was) putRec(s, c.shelf, c.key, c.v); }));
      if (store.saveNow() === false) return true;
    }
    const ups = [];
    p.res.forEach((c) => {
      base.set(c.k, { k: c.k, ver: c.x.ver, json: c.room });
      const e = out.get(c.k);
      if (e) { Object.assign(e, { base: c.x.ver, op: newOp() }); ups.push(e); }
      viewSet(c.k, e ? e.json : c.room);
      shown.delete(c.shelf);
    });
    await run(["base", "out", "meta"], "readwrite", (t) => {
      p.res.forEach((c) => t.objectStore("base").put(base.get(c.k)));
      ups.forEach((e) => t.objectStore("out").put(e));
      t.objectStore("meta").put({ k: "takeSeq", v: since });
      t.objectStore("meta").put({ k: "held", v: p.held });
    });
    Object.assign(meta, { takeSeq: since, held: p.held });
    if (ask && ask.kind === "room") setAsk(null);
    return true;
  }
  /* ---------------- 対等の道（docs/sync.md「対等にする」） ----------------
     meta.peer の端末（既定は無い）は、iPhone も iPad・Surface も同じ：全部の棚を部屋から取りこみ（三方は欄の中まで）、比べて、送る。
     知らせ（WebSocket）はどの端末でも受ける。
     - 二つの一件にまたがる決まり（同じ品・同じ跡・同じ名の新しい品物）は、**どの端末で計算しても同じ答え**に（twins）。片方だけの決まりだと、
       互いに相手の一件を消し合って両方なくなる。
     - 控えは一日に一度と、20件を越えて変わる前だけ。消しすぎ（送る側と同じ数え方）は受ける側でも止めて訊く。
     - 読み飛ばしがあれば頭から合わせ直す（align）。途切れた部屋（fork。巻き戻った・作り直した）では、前に合わせた中身を元にしない。
     - 始めるのは seed（前からの記録を控えに残し、部屋の中身で始める）か、もう送っている一台を setPeer。 */
  const peer = () => !reader && !!meta.peer;
  const J = (t) => (t == null ? null : JSON.parse(t));
  const pathOf = (k) => splitK(k)[0].replace(/:\d{4}$/, "");
  const ours = (k) => k === MARK || k === ORDER || SEND.has(pathOf(k)) || isPref(k);
  const KNOW = [...SEND, ...PREFS].sort().join();   // この版の知っている棚。変わったら頭から読み直す（前の版が飛ばした棚を拾う）
  const baseOf = (c) => ({ k: c.k, ver: c.x.ver, json: c.room, at: c.x.at, sig: sigOf(c.x), p: c.p });
  const inFlight = () => [...out.values()].some((e) => e.tried && !e.bad);
  const waiting = () => [...out.values()].some((e) => e.wait > e.base);
  /* いま当てると手元が動く：指が触れている・面が流れている・字を打っている最中（手が止まって1秒まで。当てて書く一拍で字が遅れる）・
     紙の外の、記録を書く欄にいる（検索は除く）・書いている一件を名乗らない紙が開いている（KN.ui.penned）。離した知らせの来ない指もあるので、5秒動かなければ離れたとみなす。 */
  let down = 0, rolled = 0, keyed = 0, ime = false, felt = false;
  const touching = () => Date.now() - down < 5000 || Date.now() - rolled < 250;
  function feel() {
    if (felt) return;
    felt = true;
    const on = (n, fn) => document.addEventListener(n, fn, { capture: true, passive: true });
    on("pointerdown", () => { down = Date.now(); });
    on("pointermove", () => { if (down) down = Date.now(); });
    on("pointerup", () => { down = 0; });
    on("pointercancel", () => { down = 0; });
    on("scroll", () => { rolled = Date.now(); });
    on("input", () => { keyed = Date.now(); });
    on("compositionstart", () => { ime = true; });
    on("compositionend", () => { ime = false; keyed = Date.now(); });
  }
  const penned = () => (KN.ui && KN.ui.penned ? KN.ui.penned() : null);
  function handsOn() {
    if (touching() || ime || Date.now() - keyed < 1000) return true;
    if (busy() && (!penned() || document.querySelector(".note-pop"))) return true;
    const a = document.activeElement;
    return !!a && !(busy() && a.closest(".sheet")) && !a.matches(".search-input") && (a.isContentEditable || a.tagName === "TEXTAREA"
      || (a.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|file|range|color)$/.test(a.type)));
  }
  /** 開いている紙が書いている一件か。そこだけは、紙が閉じるまで持ち越す（閉じたら、いつもの三方）。 */
  const inPen = (k) => (penned() || []).some(([p, id]) => pathOf(k) === p && /^(id|date):/.test(splitK(k)[1]) && splitK(k)[1].replace(/^\w+:|#\d+$/g, "") === String(id));
  let wet = [];        // 紙が閉じるのを待たせている一件

  /* 部屋から当てた一件の控え（「元に戻す」のため。この起動のあいだ・30分・500件まで）：{ t, k, was } の was は当てる前の字。 */
  let came = [];
  function noteCame(list) {
    const t = Date.now();
    came = came.filter((c) => t - c.t < 1800000).concat(list.map((c) => ({ t, k: c.k, was: c.was }))).slice(-500);
  }
  /** 「元に戻す」を走らせる（at … その知らせを出した時刻）。戻すのは自分の一手だけ：at のあとに届いた一件は、戻した姿と、いまの姿を三方で合わせる
      （元＝届く前）。消した一件をほかの端末が直していたら、戻して二つになった行も一つに。 */
  function undo(at, fn) {
    const was = new Map();
    if (peer()) came.forEach((c) => { if (c.t >= at && !was.has(c.k)) was.set(c.k, c.was); });
    if (!was.size) return fn();
    const get = (m, k) => { const [sh, key] = splitK(k), v = (m.get(sh) || new Map()).get(key); return v === undefined ? null : canon(v); };
    const s0 = shelvesOf(store.get()), now = new Map([...was.keys()].map((k) => [k, get(s0, k)]));
    const r = fn(), s1 = shelvesOf(store.get()), list = [];
    was.forEach((w, k) => {
      const mine = get(s1, k), two = get(s1, k + "#2"), room = now.get(k);
      if (two !== null) list.push({ k: k + "#2", v: null });
      if (mine === room && two === null) return;
      const v = two === null ? merge3(J(w), J(mine), J(room), pathOf(k), true) : J(room);   // 二つになった：ほかの端末が直したほう
      if ((v === null ? null : canon(v)) !== mine) list.push({ k, v });
    });
    if (list.length) store.absorb((s) => putAll(s, list));
    return r;
  }
  /** since より後を全部。{ items, next, room, tail, cut }・部屋の番号のほうが古ければ { ahead }・取れなければ null。
      cut … 途切れた部屋（巻き戻った）。番号が追いつくと続きに見えて、間を取りこぼすので、読んだ番号の一件（meta.tail）から取り、
      それがそのまま居るか、もっと後の版で居ることを確かめる。 */
  async function pullFrom(since) {
    const items = [], at = meta.takeSeq || 0, tail = at ? meta.tail : null, hash = (x) => x.shelf + "." + x.item;
    let next = since && tail ? since - 1 : since, room = "";
    for (let guard = 0; guard < 1000; guard++) {
      let r;
      try { r = await call("GET", `/pull?since=${next}&limit=1000`); } catch (_) { return null; }
      if (r.status === 401) { await putMeta({ trouble: "who" }); tell(); return null; }
      if (r.status === 409 && r.body.why === "ahead") return { ahead: true };
      if (r.status !== 200 || !Array.isArray(r.body.items)) return null;
      if (r.body.schema > SCHEMA) { await putMeta({ trouble: "old" }); tell(); return null; }
      room = r.body.room || "";
      items.push(...r.body.items);
      next = Number.isInteger(r.body.next) ? r.body.next : next;
      if (r.body.more) continue;
      const cut = !!tail && !items.some((x) => hash(x) === tail.h && (x.seq === at ? x.ver === tail.ver && (!tail.sig || tail.sig === sigOf(x)) : x.seq > at && x.ver > tail.ver));
      const x = items[items.length - 1];
      return { items, next, room, cut, tail: x ? { h: hash(x), ver: x.ver, sig: sigOf(x) } : undefined };
    }
    return null;
  }

  /* 取りこめないまま（記録を読めない・控えを取れない）の印。3日続けば歯車の点（trouble）。 */
  const stopped = async () => { if (!meta.blockAt) await putMeta({ blockAt: Date.now() }); return true; };

  /* 記録（localStorage の一本）と同期の覚え（IndexedDB）が続いているか。記録だけが落ちて控えから戻った・巻き戻った日は、覚えのほうが新しい。
     そのまま比べると、古い中身を「直した」と読んで、ほかの端末まで巻き戻す。読みこむたび（store.loadInfo が替わる）に一度、書いた回数と合い札
     （記録と一緒に落ちる）で見る。記録の写し（js/live-idb.js）から戻ったなら、合い札は無くても続いている。 */
  const TAG = "kn-sync-tag";
  const tagOf = () => { try { return localStorage.getItem(TAG) || ""; } catch (_) { return meta.tag; } };
  let known = null;   // 確かめた読みこみ
  async function tie() {
    const tag = meta.tag || newOp();
    known = store.loadInfo();
    try { localStorage.setItem(TAG, tag); } catch (_) { return; }
    await putMeta({ tag, recSeq: store.lsSeq() });
  }
  async function sound() {
    const info = store.loadInfo(), cut = tagOf() !== meta.tag, copy = KN.liveIdb && KN.liveIdb.status().did === "restored";
    const old = known !== info && (info.seq < (meta.recSeq || 0) || (cut && !copy));
    if (old && !(await heal())) return false;
    if (old || cut) await tie();
    known = store.loadInfo();
    return true;
  }
  /** 覚え（前に合わせた中身に送り待ちを重ねたもの）へ記録を戻す。先に控え。記録のほうが後に直された一件（updatedAt）と送り待ちの一件は、どちらの字も残す
      （元の無い二つとして合わせる。送りかけの一件への続きの直しは、覚えに無い）。記録にだけある一件は残し（比べが送る）、消したと覚えている一件は消す。 */
  async function heal() {
    const cur = shelvesOf(store.get()), list = [], at = (v) => String((isMap(v) && v.updatedAt) || "");
    const add = (sh, key, v) => { if (SEND.has(sh.replace(/:\d{4}$/, "")) || sh === "settings") list.push({ k: sh + "\n" + key, v }); };
    view.forEach((m, sh) => m.forEach((json, key) => {
      const v = (cur.get(sh) || new Map()).get(key), w = JSON.parse(json);
      if (v !== undefined && canon(v) === json) return;
      const u = v !== undefined && (at(v) > at(w) || out.has(sh + "\n" + key)) ? merge3(null, v, w, pathOf(sh + "\n"), true) : w;
      if (v === undefined || !same(u, v)) add(sh, key, u);
    }));
    cur.forEach((m, sh) => m.forEach((v, key) => {
      const k = sh + "\n" + key, b = base.get(k);
      if ((b || out.has(k)) && !(view.get(sh) || new Map()).has(key) && !(Date.parse(at(v)) > ((b && b.at) || 0))) add(sh, key, null);
    }));
    if (!list.length) return true;
    const r = KN.backup && KN.backup.take ? await KN.backup.take("部屋からの取りこみ前", { force: true }) : "failed";
    if (!["taken", "same", "empty"].includes(r)) return false;
    store.absorb((s) => { putAll(s, list); arrange(s, mark()); });
    shown.clear(); seenVer = -1;
    return store.saveNow() !== false;
  }

  async function takeAll() {
    if (!settled() || (KN.diaryIdb && KN.diaryIdb.body() !== "ok") || !(await sound())) return stopped();
    if (!(meta.firstDone || meta.realign) || meta.trouble) return true;
    if (inFlight() && !meta.realign) return true;   // 送りかけの返事が先（round がもう一度呼ぶ）。頭から合わせ直すなら、待たない（返事より部屋の今の中身）
    if (handsOn()) { soon(touching() ? 300 : 1500); return true; }
    let align = !!meta.realign, fork = !!meta.fork;   // fork … 途切れた部屋（巻き戻った・作り直した）
    const again0 = meta.know !== KNOW, calm = linked && wsHead <= (meta.takeSeq || 0) && Date.now() - pulledAt < CALM;
    /* 持ち越しと待ちが、まだ開いている紙の一件だけなら、取りに行かずに紙を待つ。 */
    const pen = wet.length > 0 && wet.every(inPen), held0 = (meta.held || []).length;
    if (calm && !align && !again0 && !allow && ![...out.values()].some((e) => e.wait > e.base && !(pen && wet.includes(e.k))) && (!held0 || (pen && wet.length === held0))) {   // 知らせがつながっていて、読んだ番号の先が無い
      if (meta.blockAt) await putMeta({ blockAt: undefined });
      if (pen) soon(1500);
      return true;
    }
    await ensureKey();
    const wsWas = ws && ws.readyState === 1 ? ws : null;   // 取り始める前から開いていたか（取るあいだに開いたなら、その前の変更の知らせは来ない）
    let got = await pullFrom(align || again0 ? 0 : meta.takeSeq || 0);
    if (got && (got.ahead || got.cut || (meta.room && got.room !== meta.room))) {
      if (!align && !again0) got = await pullFrom(0);
      align = fork = true;
    }
    if (!got || got.ahead) return true;

    /* 一件ずつ開く。消した一件は中身が無いので、名前のハッシュから戻す（この端末が知らない一件なら、することは無い）。 */
    const byH = new Map(), alien = new Set(align || again0 ? [] : meta.alien || []);
    const add = (x) => { const h = x.shelf + "." + x.item; if (!((byH.get(h) || {}).ver >= x.ver)) byH.set(h, x); };
    if (!align) (meta.held || []).forEach(add);
    got.items.forEach(add);
    if (align && ![...byH.values()].some((x) => !x.del)) {
      /* 空の部屋（作り直した最初の一台）：全部を送るのは訊いてから。それまで、前に合わせた中身は捨てない。 */
      if (allow !== "first") return hold({ kind: "first", n: [...shelvesOf(store.get()).values()].reduce((n, m) => n + m.size, 0) });
      allow = null;
      await run(["base", "out", "meta"], "readwrite", (t) => {
        t.objectStore("base").clear(); t.objectStore("out").clear();
        const m = t.objectStore("meta");
        ["realign", "fork", "held", "alien", "tail"].forEach((k) => m.delete(k));
        m.put({ k: "firstDone", v: Date.now() }); m.put({ k: "takeSeq", v: got.next }); m.put({ k: "room", v: got.room }); m.put({ k: "know", v: KNOW });
      });
      await load();
      shown.clear(); seenVer = -1; setAsk(null);
      return true;
    }
    const recs = [], quiet = [], seen = new Set(), came0 = new Set(got.items), opened = [];   // came0 … いま届いた分（持ち越しは除く）
    let mapped = false, turn = null, torn = false;   // turn … 届いた並びの印
    for (const [h, x] of byH) {
      let k = null, d = null, p;
      if (x.del) {
        if (!back.has(h) && !mapped) { mapped = true; for (const b of base.values()) await nameOf(...splitK(b.k)); }
        k = back.get(h);
        if (!k) continue;
      } else {
        let o;
        try { o = await unseal(x.body, x.shelf, x.item); } catch (_) { await putMeta({ trouble: "key" }); tell(); return true; }
        k = `${o && o.s}\n${o && o.i}`;
        if (!o || typeof o.s !== "string" || typeof o.i !== "string" || !ours(k)) { alien.add(h); continue; }   // 新しい版の棚：数えず、知る版になってから
        back.set(h, k);
        d = o.d;
        p = typeof o.p === "string" ? o.p : undefined;
      }
      seen.add(k);
      const b = base.get(k), c = { k, x, d, p, room: d === null ? null : canon(d) };
      opened.push(c);
      /* 前に合わせた版より古い・同じ版で中身が違う・続きの列に前に合わせた版が居ない：途切れた部屋。 */
      if (b && b.json !== c.room && came0.has(x) && (x.ver < b.ver || (x.ver === b.ver ? !!b.sig && b.sig !== sigOf(x) : !kin(b, x, p)))) torn = true;
    }
    if (torn && !align) { again = true; await putMeta({ realign: true, fork: true }); return false; }   // 頭から合わせ直す
    if (torn) fork = true;
    for (const c of opened) {
      const { k, x, d } = c, b = base.get(k);
      if (b && b.json === c.room && (align || b.ver >= x.ver)) { if (align ? b.ver !== x.ver || b.sig !== sigOf(x) : b.ver === x.ver && !b.sig) quiet.push(c); continue; }   // 中身は同じ：版と印だけ
      /* 新しい版か。続いている部屋なら版で。途切れた部屋では版が当てにならないので、この端末が合わせたあとに書かれたかを時刻で見る：
         前からの版ならこの端末の中身を送り直す。あとの版でも、書いた端末がこちらより遅れていたかもしれない（前に合わせた中身を元にすると、
         向こうが知らないだけの字を「消した」と読む）ので、元の無い二つとして合わせる（bare）。 */
      const news = !b || (fork ? x.at > (b.at || meta.sentAt || 0) : x.ver > b.ver);
      if (!news && !align) continue;
      c.bare = fork;
      if (k === MARK || !news) quiet.push(c);
      else if (k === ORDER) { quiet.push(c); turn = { b: J((b || {}).json), d }; }
      else recs.push(c);
    }

    const ok = allow === "gone", drop = allow === "held";
    /* 当てたらどうなるか。並び（to）は欄と同じ三方：届いた印が替わっていればその並び、いまの印どおりなら当てたあとも印どおり、
       自分だけが動かしていれば触らない（undefined）。 */
    const look = () => {
      const s = store.get(), now = idsOf(openItems(s)), as = (l) => same(now, idsOf(lined(s, l)));
      const to = turn && !same(turn.d, turn.b) ? turn.d : as(mark()) ? mark() : undefined;
      return { ...planAll(s, recs, drop), to, turned: to !== undefined && !as(to) };
    };
    /* 紙が書いている一件は持ち越す。ほかの一件を当てると、そこまで動くとき（同じ名の品物を寄せる、など）も、紙が閉じるまで待つ。 */
    const late0 = recs.filter((c) => inPen(c.k));
    late0.forEach((c) => recs.splice(recs.indexOf(c), 1));
    wet = late0.map((c) => c.k);
    let p = look();
    const hit = () => p.res.some((c) => c.json !== c.was && inPen(c.k));
    if (hit()) { soon(1500); return true; }
    if (p.n || p.turned) {
      if (!ok && p.mass) { setAsk({ kind: "gone", n: p.mass }); return true; }   // 当てずに訊く。自分の直しは送り続ける
      const day = KN.util.todayKey();
      if (p.n > 20 || meta.snapDay !== day) {
        const r = KN.backup && KN.backup.take ? await KN.backup.take("部屋からの取りこみ前") : "failed";
        if (!["taken", "same", "empty"].includes(r)) return stopped();
        await putMeta({ snapDay: day });
        if (handsOn() || !settled()) { soon(touching() ? 300 : 1500); return true; }
        p = look();   // 控えを取るあいだに直された分も数える
        if (hit()) { soon(1500); return true; }   // そのあいだに、その一件の紙が開いた
      }
      const news = p.res.filter((c) => c.json !== c.was);
      store.absorb((s) => {
        putAll(s, news);
        if (p.to !== undefined) arrange(s, p.to);
      });
      noteCame(news);
      if (news.some((c) => isPref(c.k))) wear();
      await new Promise((r) => setTimeout(r));   // 描くのと書くのを一息にしない
      if (store.saveNow() === false) return stopped();   // 端末に書けなければ、合わせたことにしない（次にもう一度）
    }
    if (ok || drop) allow = null;

    /* 部屋の版を覚える。中身・送り待ち・読んだ番号は、ひとまとまりで書く（番号だけ進むと、その分を永く取りこぼす）。 */
    const gone = align ? [...base.keys()].filter((k) => !seen.has(k)) : [], ups = [], cut = [];
    gone.forEach((k) => { base.delete(k); viewSet(k, null); });   // 部屋に無い一件：消したとは扱わない（比べが、新しい一件として送る）
    if (align) { cut.push(...out.keys()); out.clear(); shown.clear(); }
    const rows = quiet.concat(p.res.filter((c) => c.x)).map(baseOf);
    rows.forEach((b) => {
      base.set(b.k, b);
      const e = out.get(b.k);
      if (e && e.json === b.json) { out.delete(b.k); cut.push(b.k); }
      else if (e) { Object.assign(e, { base: b.ver, op: newOp(), tried: false, wait: 0 }); ups.push(e); }
      viewSet(b.k, out.has(b.k) ? e.json : b.json);
      shown.delete(splitK(b.k)[0]);
    });
    if (align) { view = new Map(); base.forEach((b) => { if (b.json !== null) viewSet(b.k, b.json); }); }   // 送り待ちは比べが組み直す
    if (rows.length || align) seenVer = -1;
    const held = p.held.concat(late0.map((c) => c.x));
    const put = { takeSeq: got.next, tail: got.tail, held, alien: [...alien], know: KNOW, room: got.room, recSeq: store.lsSeq(), ...(align ? { firstDone: meta.firstDone || Date.now() } : {}) };
    await run(["base", "out", "meta"], "readwrite", (t) => {
      gone.forEach((k) => t.objectStore("base").delete(k));
      rows.forEach((b) => t.objectStore("base").put(b));
      cut.forEach((k) => t.objectStore("out").delete(k));
      ups.forEach((e) => t.objectStore("out").put(e));
      Object.keys(put).forEach((k) => t.objectStore("meta").put({ k, v: put[k] }));
      ["blockAt", ...(align ? ["realign", "fork"] : [])].forEach((k) => t.objectStore("meta").delete(k));
    });
    Object.assign(meta, put);
    if (align) { delete meta.realign; delete meta.fork; }
    delete meta.blockAt;
    pulledAt = Date.now();
    linked = !!wsWas && ws === wsWas;
    /* 部屋の新しい版を待っている直し（wait）に、その版が来なかった：どこかで読み飛ばしている。頭から合わせ直す（持ち越した一件は除く）。 */
    const late = new Set(held.map((x) => back.get(x.shelf + "." + x.item)));
    if (late0.length) soon(1500);
    if ([...out.values()].some((e) => e.wait > e.base && !late.has(e.k))) { again = true; await putMeta({ realign: true }); }
    if (ask && ["gone", "room", "first"].includes(ask.kind)) setAsk(null);
    if (rows.length) tell();
    return true;
  }

  /* 始める・戻る（口は設定から。対2）。 */

  /** もう部屋へ送っている一台（iPhone）を対等の道へ／今までの道へ。記録には触れない。 */
  async function setPeer(on) {
    if (phase !== "on" || reader) throw say("この端末では使えません");
    if (on && (!meta.firstDone || meta.copy)) throw say("先に最初のデータを送信してください");
    /* 部屋の中身で始めた端末は、今までの道（この一台だけが書く前提で、ほかの端末の版の上に送る）では回さない。 */
    if (!on && meta.seeded) throw say("この端末の接続を解除してください");
    await alone();
    await putMeta(on ? { peer: true, takeSeq: 0, held: [] } : { peer: undefined, seeded: undefined, realign: undefined, fork: undefined, takeSeq: 0, held: [] });
    if (on) await tie(); else watch(null);
    linked = false; seenVer = -1; shown.clear();
    listen();
    soon(0);
    tell();
  }
  /** 届いた好み（刷り色・紙の色・明暗・書体）を画面に当てる。 */
  function wear() {
    const s = store.get().settings, a = KN.app || {};
    if (a.applyTheme) a.applyTheme(s.theme || "auto");
    if (a.applyFont) a.applyFont(s.font);
    if (a.applyLook) a.applyLook(s);
  }
  /** 二台めから：この端末を部屋の中身で始める。**前からの記録は先に控え「同期を始める前」へ**（間引かない）。控えが取れない・部屋を開けない・
      中身が一件でも合わないなら、記録に触れずに投げる。設定（字の大きさ・URL ほか、送らない欄）はこの端末のまま、共有する好み（PREFS）は iPhone のもの。 */
  async function seed() {
    if (phase !== "on" || reader || !meta.token) throw say("先にこの端末を接続してください");
    if (peer()) throw say("すでに始めています");
    await alone();
    running = true;
    try { return await seedNow(); } finally { running = false; again = false; soon(0); }
  }
  const say = (m) => new Error(m);
  /** 回しているのがこの窓だけになるまで待つ（ほかの窓が回しているなら、覚えが食い違うので断る）。 */
  async function alone() {
    for (let i = 0; !lockHeld && i < 100; i++) await new Promise((r) => setTimeout(r, 30));
    if (!lockHeld) throw say("ほかのウィンドウを閉じてから、もう一度お試しください");
    while (running) await new Promise((r) => setTimeout(r, 30));
  }
  /** 部屋を頭から開く：{ got, rows, recs … 記録の一件ずつ, turn … 並びの印 }。取れない・開けない・iPhone が入れていなければ投げる。 */
  async function opened() {
    const got = await pullFrom(0);
    if (!got || got.ahead) throw say(meta.trouble === "who" ? "サーバーとの接続が解除されています" : "サーバーに接続できませんでした");
    let rows = null;
    try { rows = (await ensureKey(false)) && await openAll(got.items); } catch (_) { rows = null; }
    if (!rows && !meta.firstDone) {
      /* まだ何も送っていない端末が別の鍵を持っている（つないだときに Dropbox を読めず、自分で作った）：Dropbox の鍵で開き直す。 */
      keys = null; names.clear(); back.clear();
      await putMeta({ key: undefined, keyOut: undefined });
      try { rows = (await ensureKey(false)) && await openAll(got.items); } catch (_) { rows = null; }
    }
    if (!rows) throw say("暗号化キーが Dropbox のものと一致しません");
    const mark = rows.find((c) => c.k === MARK), turn = rows.find((c) => c.k === ORDER), recs = rows.filter((c) => c !== mark && c !== turn);
    if (!mark || !mark.d.includes("*")) throw say("先に iPhone で「別の端末での編集を許可」をオンにしてください");
    return { got, rows, recs, turn };
  }
  const formOf = (recs, turn) => {
    const s = { schema: store.SCHEMA };
    putAll(s, recs.map((c) => ({ k: c.k, v: c.d })));
    arrange(s, turn && turn.d);
    return s;
  };
  /** 始める前の下調べ：部屋の中身を、iPhone が Dropbox に置いた控え（text）と一件ずつ比べる。記録にも覚えにも書かない。
      { s … 部屋の中身の形, far … 棚ごとの違う件数, n … その合計 }。両方をこの版の整え（reconcile）に通してから比べる（空の欄の有る無しは問わない）。 */
  async function survey(text) {
    if (phase !== "on" || !meta.token) throw say("先にこの端末を接続してください");
    if (peer()) throw say("すでに始めています");
    const { recs, turn } = await opened(), keep = unknown, s = store.peek(JSON.stringify(formOf(recs, turn)));
    const flat = (x) => new Map([...shelvesOf(x)].flatMap(([sh, m]) => [...m].map(([key, v]) => [sh + "\n" + key, v])));
    const a = flat(s), b = flat(store.peek(text)), far = {};
    unknown = keep;
    const alike = (v, w) => (isMap(v) && isMap(w) ? [...new Set([...Object.keys(v), ...Object.keys(w)])].every((f) => (blank(v[f]) && blank(w[f])) || same(v[f], w[f])) : same(v, w));
    let n = 0;
    new Set([...a.keys(), ...b.keys()]).forEach((k) => {
      if (a.has(k) && b.has(k) && alike(a.get(k), b.get(k))) return;
      far[pathOf(k)] = (far[pathOf(k)] || 0) + 1;
      n++;
    });
    return { s, far, n };
  }
  /** 始めた記録を書く。書けたら true。記録の枠（localStorage。Safari はサイトごとに約5MB で、端末の空き容量とは別）に入らなければ、日記の本文・過去のやること・
      からだの順に、大きな保存場所へ移した形で書く（設定の「日記を移動」と同じ部品。読み比べて一字も違わないときだけ）。先に移してある iPhone の記録は、
      iPhone の枠には入っていても、全文では入らない。moved … ここで移したもの。 */
  async function fit(moved) {
    if (store.saveNow() !== false) return true;
    for (const P of [KN.diaryIdb, KN.todoPast, KN.dietPast]) {
      if (!P || !P.markOut || P.isOut()) continue;
      try {
        if (!(await P.prepare())) continue;
        moved.push(P);
        if (await P.markOut(null)) return true;
      } catch (_) { /* 次の棚で */ }
    }
    return false;
  }
  async function seedNow() {
    if (!settled()) throw say("この端末のデータを読み込めていません");
    const { got, rows, recs, turn } = await opened();

    /* この端末のものは残す：設定（写しから替えるなら、写しで使っていた設定）と、送らない欄（下ごしらえの字だけ。記録はまだ書かない）。 */
    const own = store.get(), s = formOf(recs, turn), look = KN.replica && KN.replica.look ? KN.replica.look() : null;
    LOCAL.forEach((p) => {
      const [a, b] = p.split("."), v = p === "settings" && look ? { ...own.settings, ...look } : b ? (own[a] || {})[b] : own[a];
      if (v === undefined || ["schema", "todoOut", "dietOut"].includes(a)) return;
      if (b) (s[a] = s[a] || {})[b] = v; else s[a] = v;
    });
    s.settings = { ...s.settings };
    putAll(s, recs.filter((c) => isPref(c.k)).map((c) => ({ k: c.k, v: c.d })));
    const text = JSON.stringify(s), made = new Map();
    shelvesOf(store.peek(text)).forEach((m, sh) => m.forEach((v, key) => made.set(sh + "\n" + key, v)));
    /* 読みこむ整え（reconcile）を通しても、部屋の一件ずつがそのまま残るか：欠けた欄が補われるのはよい。消える・増える・値が変わるなら始めない。 */
    const odd = recs.filter((c) => {
      if (isPref(c.k)) return false;
      const v = made.get(c.k);
      made.delete(c.k);
      return v === undefined || (isMap(c.d) ? !isMap(v) || Object.keys(c.d).some((f) => !blank(c.d[f]) && !same(c.d[f], v[f])) : !same(c.d, v));
    }).length + made.size;
    if (odd) throw say(`${odd} 件のデータが iPhone と一致しません。アプリを最新にしてから、もう一度お試しください`);

    /* 控えを取るあいだに直されたら、取り直す（控えに無い直しを置き換えない）。始める途中で閉じた続き（seeding）でも、そのあいだの直しがあれば取る。 */
    const old = JSON.stringify(own);
    for (let i = 0; ; i++) {
      const v0 = store.version(), r = KN.backup && KN.backup.take ? await KN.backup.take("同期を始める前", { force: !meta.seeding }) : "failed";
      if (!["taken", "same", "empty"].includes(r)) throw say("現在の状態をバックアップに保存できませんでした");
      if (!meta.seeding) await putMeta({ seeding: true });
      if (store.version() === v0) break;
      if (i > 4) { await putMeta({ seeding: undefined }); throw say("変更中のため始められませんでした"); }
    }
    const moved = [];
    await store.importBackup(text);
    if (!(await fit(moved))) {
      await store.importBackup(old);
      store.saveNow();
      for (const P of moved.reverse()) await P.putBack().catch(() => {});   // 枠に戻しきれなければ、移した形のまま（失うものは無い）
      await putMeta({ seeding: undefined });
      throw say("アプリの保存領域に入りきりませんでした");
    }
    const bs = rows.map(baseOf);
    const put = { peer: true, seeded: true, firstDone: Date.now(), takeSeq: got.next, tail: got.tail, room: got.room, held: [], alien: rows.alien, know: KNOW };
    await run(["base", "out", "meta"], "readwrite", (t) => {
      const b = t.objectStore("base"), m = t.objectStore("meta");
      b.clear(); t.objectStore("out").clear();
      bs.forEach((r) => b.put(r));
      ["seeding", "realign", "fork", "seq", "n", "readRoom", "readAt", "checkDay", "checks", "failSince", "take", "write", "copy"].forEach((k) => m.delete(k));
      Object.keys(put).forEach((k) => m.put({ k, v: put[k] }));
    });
    await load();
    await tie();
    sent.clear(); shown.clear(); seenVer = -1; setAsk(null); fails = 0;
    replaced = store.replaced();
    listen();
    tell();
    return { n: recs.length };
  }
  /** 部屋の一件ずつを開く（消した印は飛ばす）。知らない棚の名は alien に。 */
  async function openAll(items) {
    const byH = new Map(), rows = [];
    items.forEach((x) => byH.set(x.shelf + "." + x.item, x));
    rows.alien = [];
    for (const [h, x] of byH) {
      if (x.del) continue;
      const o = await unseal(x.body, x.shelf, x.item), k = `${o.s}\n${o.i}`;
      if (!ours(k)) { rows.alien.push(h); continue; }
      back.set(h, k);
      rows.push({ k, x, d: o.d, room: canon(o.d), p: o.p });
    }
    return rows;
  }

  /** 届いた一件ずつ（recs）を記録に当てた形。res … 変える一件（x のあるものは部屋から届いた分）、held … 品物がまだ無い一件、n … 変わる数、
      mass … 消しすぎに当たる数（送る側の many と同じ数え方。棚ごと）。 */
  function planAll(s, recs, drop) {
    const cur = shelvesOf(s), next = new Map(), from = new Map(recs.map((r) => [r.k, r])), held = [];
    const here = (k) => { const [sh, key] = splitK(k), m = cur.get(sh); return m && m.has(key) ? m.get(key) : null; };
    recs.forEach((r) => next.set(r.k, merge3(r.bare && r.d !== null && here(r.k) !== null ? null : J((base.get(r.k) || {}).json), here(r.k), r.d, pathOf(r.k), true)));
    const came = (k) => from.has(k) && next.get(k) !== null && here(k) === null;   // この端末に無かった一件
    const rows = (shelf) => [...(cur.get(shelf) || new Map())].map(([key, v]) => [shelf + "\n" + key, v]).filter(([k]) => !next.has(k))
      .concat([...next].filter(([k, v]) => v !== null && splitK(k)[0] === shelf));
    /* 日を年またぎで動かした一件は、棚を替えて届く（前の年から消す・新しい年に足す）。もう片方が前の年のまま直していれば「直すが勝つ」で前の年にも残って
       二つになるので、直しを動いた先へ移す（動かした端末か、直しをまだ送っていない端末だけ）。両方が別の年へ動かしていれば、前の年を後から消しに行った端末だけが
       新しく直したほうへ寄せる。**見ているだけの端末は、二つ見えても触らない**——どちらが動いた先かは分からず、端末ごとに違うほうを消すと両方なくなる。 */
    const val = (k) => (next.has(k) ? next.get(k) : here(k));
    const years = new Map();
    [...cur.keys(), ...[...next.keys()].map((k) => splitK(k)[0])].forEach((sh) => { const p = sh.replace(/:\d{4}$/, ""); if (p !== sh) years.set(p, (years.get(p) || new Set()).add(sh)); });
    recs.forEach(({ k, d }) => {
      const [sh, key] = splitK(k), path = pathOf(k), b = J((base.get(k) || {}).json), mine = here(k);
      if (sh === path || !b || !key.startsWith("id:") || (d !== null && mine !== null)) return;
      const l = [...years.get(path)].map((y) => y + "\n" + key).filter((q) => q !== k && val(q));
      if (!l.length || (!val(k) && (d !== null || mine !== null || l.length < 2))) return;
      const to = latest(l.map((q) => [q, val(q)])), all = l.filter((q) => here(q) !== null).concat(l.filter((q) => here(q) === null)).map(val);
      const v = (mine ? [mine] : []).concat(all, d === null ? [] : [d]).reduce((x, w) => merge3(b, x, w, path, true));
      l.concat(k).forEach((q) => next.set(q, null));
      next.set(to[0], onDay(v, to[1]));
    });
    /* 別々の端末で足した同じもの（of の答えが同じ）を一つに。残すのは first の順で頭の一件＝id の小さい（先に作った）ほう。join(残す, 消す) が残す一件の中身。 */
    const byId = (p, q) => (String(p.id) < String(q.id) ? -1 : 1);
    const twins = (shelf, of, join, first = byId) => {
      const by = new Map();
      if (![...next.keys()].some((k) => splitK(k)[0] === shelf && came(k))) return;
      rows(shelf).forEach(([k, v]) => { const t = of(v); if (t != null) by.set(t, [...(by.get(t) || []), [k, v]]); });
      by.forEach((l) => {
        if (l.length < 2 || !l.some(([k]) => came(k))) return;
        l.sort((p, q) => first(p[1], q[1]));
        const v = l.slice(1).reduce((a, [k, w]) => { const r = join(a, w); next.set(k, null); return r; }, l[0][1]);
        next.set(l[0][0], v);
      });
    };
    const fill = (a, b, ks) => { const o = { ...a }; ks.forEach((k) => { if (blank(o[k]) && !blank(b[k])) o[k] = b[k]; }); return o; };

    /* 同じ名の新しい品物（store.addProduct と同じ「名が同じなら同じ品物」）：値段は両方のぶん、品はみな残したほうを指す。 */
    const nm = (p) => String((p && p.name) || "").trim().toLowerCase() || null;
    const turn = (old, now) => rows("items").forEach(([k, v]) => { if (v.productId === old) next.set(k, { ...v, productId: now }); });
    twins("products", nm, (a, b) => {
      turn(b.id, a.id);
      const o = fill(a, b, ["amount", "unit", "note", "icon", "order"]), ids = new Set((a.prices || []).map((x) => x.id));
      o.prices = (a.prices || []).concat((b.prices || []).filter((x) => !ids.has(x.id)));
      if (a.archived && !b.archived) o.archived = false;
      return o;
    });
    /* 品物の無い品：片方で消した品物を、もう片方の品がまだ指している——品物を残す（直したほうが勝つ。同じ名の品物があれば、品をそちらへ）。
       どこにも無い品物の品は、届くまで持ち越す。 */
    const goods = new Map(rows("products").map(([, v]) => [v.id, v]));
    rows("items").forEach(([k, v]) => {
      if (v.productId == null || goods.has(v.productId)) return;
      const pk = "products\nid:" + v.productId, w = here(pk) || J((base.get(pk) || {}).json), twin = w && [...goods.values()].find((p) => nm(p) === nm(w));
      if (twin) next.set(k, { ...v, productId: twin.id });
      else if (w) { next.set(pk, w); goods.set(w.id, w); }
      else if (drop) next.set(k, here(k));
      else if (from.has(k)) { held.push(from.get(k).x); next.delete(k); from.delete(k); }
    });
    /* リストの同じ品（まだ買っていないもの）は一つ。 */
    twins("items", (x) => (x.checked || x.productId == null ? null : String(x.productId)),
      (a, b) => ({ ...fill(a, b, ["memo"]), qty: Math.max(a.qty || 1, b.qty || 1), fav: !!(a.fav || b.fav) }));
    /* くり返しの同じ回の跡は一つ（元から写る作った日・時刻で、同じ題の別の用事と見分ける）。 */
    twins("todos", (x) => (x.trace ? [x.title, x.part || "", x.due, x.createdAt || "", x.time || ""].join("\n") : null), (a) => a);
    /* からだの一日に一つの値は、手で直したほう・新しく取り込んだほう。 */
    new Set([...next.keys()].filter((k) => pathOf(k) === "diet.health").map((k) => splitK(k)[0])).forEach((sh) =>
      twins(sh, (x) => (x.externalId ? "x" + x.externalId : x.type !== "workout" ? x.type + "\n" + x.day : null), (a) => a,
        (p, q) => (q.source === "manual") - (p.source === "manual") || String(q.importedAt || "").localeCompare(String(p.importedAt || "")) || byId(p, q)));

    const res = [...next].map(([k, v]) => {
      const w = here(k), r = from.get(k);
      return { ...(r || {}), k, v, json: v === null ? null : canon(v), was: w === null ? null : canon(w) };
    });
    const per = new Map();
    res.forEach((c) => { if (c.json === null && c.was !== null) { const sh = splitK(c.k)[0]; per.set(sh, (per.get(sh) || 0) + 1); } });
    let mass = 0;
    per.forEach((n, sh) => { if (tooMany(n, cur.get(sh).size)) mass += n; });
    return { res, held, n: res.filter((c) => c.json !== c.was).length, mass };
  }

  /* 同じ一件が二つの年にあるとき：後に直したほう（どの端末でも同じ答え）と、その日に置いた中身。 */
  const latest = (l) => l.slice().sort(([p, v], [q, w]) => { const x = String(v.updatedAt || ""), y = String(w.updatedAt || ""); return x !== y ? (x > y ? -1 : 1) : p > q ? -1 : 1; })[0];
  const onDay = (v, to) => ({ ...v, ...(to.date !== undefined ? { date: to.date } : {}), ...(to.day !== undefined ? { day: to.day } : {}) });
  /** 照らして合ったあとに：巻き戻った部屋のあとなど、同じ一件が二つの年に残っていたら、後に直したほうの年へ寄せる（文は両方）。 */
  function tidy() {
    const by = new Map(), list = [];
    shelvesOf(store.get()).forEach((m, sh) => {
      if (/:\d{4}$/.test(sh)) m.forEach((v, key) => { if (/^id:[^#]*$/.test(key)) { const p = pathOf(sh + "\n") + "\n" + key; by.set(p, (by.get(p) || []).concat([[sh + "\n" + key, v]])); } });
    });
    by.forEach((l, p) => {
      if (l.length < 2) return;
      const to = latest(l);
      l.forEach(([k]) => { if (k !== to[0]) list.push({ k, v: null }); });
      list.push({ k: to[0], v: onDay(l.map(([, v]) => v).reduce((x, w) => merge3(null, x, w, splitK(p)[0], true)), to[1]) });
    });
    if (list.length) { store.absorb((s) => putAll(s, list)); again = true; }
  }

  /** 一件ずつを記録へ（shelvesOf の逆）。[{ k, v }]、v が null なら消す。**行は年の棚まで見て探す**——日を年またぎで動かした一件は「新しい年に
      足す」「前の年から消す」の二つで届くので、id だけで探すと、足したほうを消してしまう。 */
  function putAll(s, list) {
    const by = new Map();
    list.forEach((c) => { const p = pathOf(c.k); if (by.has(p)) by.get(p).push(c); else by.set(p, [c]); });
    by.forEach((cs, path) => {
      const dot = path.indexOf("."), f = dot < 0 ? path : path.slice(dot + 1);
      const box = dot < 0 ? s : (s[path.slice(0, dot)] = s[path.slice(0, dot)] || {});
      if (MAPS.has(path)) {
        const m = box[f] = isMap(box[f]) ? box[f] : {};
        cs.forEach((c) => {
          const n = splitK(c.k)[1].slice(2), none = path === "settings" && n !== "taxPct" && isMap(c.v) && !Object.keys(c.v).length;   // 決めていない好み
          if (c.v === null || none) delete m[n]; else m[n] = c.v;
        });
        return;
      }
      const one = cs.find((c) => splitK(c.k)[1] === "_");
      if (one) { if (one.v === null) delete box[f]; else box[f] = one.v; return; }
      const rows = Array.isArray(box[f]) ? box[f].slice() : [], at = new Map(rowKeys(path, rows).map((k, i) => [k.join("\n"), i]));
      const dead = new Set(), adds = [];
      cs.forEach((c) => {
        const i = at.get(c.k);
        if (c.v === null) { if (i !== undefined) dead.add(i); } else if (i !== undefined) rows[i] = c.v; else adds.push(c);
      });
      box[f] = weave(path, rows.filter((_, i) => !dead.has(i)), adds);
    });
  }
  /* 買うものの行を持って動かすと、変わるのは配列の順だけ（一件ずつの中身は同じ）で、比べても見えない。手で動かしたときだけ、まだ買っていない品の
     id の並びを一つの印（棚 "order"）として送る。記録の形は変えない。両方で動かしていれば、部屋（先に着いたほう）の並び。
     **印どおりに並んでいれば送らない**（印に無い品は weave の入る所、印にあって手元に無い品は飛ばす）——いまの並びをそのまま送ると、持っている品が
     違う二台が、互いの印を直し合って止まらない。 */
  const ORDER = "order\nitems";
  const openItems = (s) => (s.items || []).filter((x) => x && !x.checked), idsOf = (l) => l.map((x) => String(x.id));
  const mark = () => J((view.get("order") || new Map()).get("items"));   // いまの印（null＝新しい順）
  /** まだ買っていない品を、印（l）どおりに。 */
  function lined(s, l) {
    const open = openItems(s), by = new Map(open.map((x) => [String(x.id), x])), on = new Set((l || []).filter((id) => by.has(id)));
    return weave("items", [...on].map((id) => by.get(id)), open.filter((x) => !on.has(String(x.id))).map((v) => ({ v, k: "" })));
  }
  /** 送る印：印どおりならそのまま（印の品がもう一つも無ければ消す）。手で動かしてあれば、いまの並び。新しい順へ戻したなら null。 */
  function orderOf(s, l) {
    const now = idsOf(openItems(s));
    if (same(now, idsOf(lined(s, l)))) return l && l.some((id) => now.includes(id)) ? l : null;
    return same(now, idsOf(lined(s, null))) ? null : now;
  }
  /** 印どおりに並べる。買った品の行は動かさない。 */
  function arrange(s, l) {
    const res = lined(s, l);
    let i = 0;
    s.items = (s.items || []).map((x) => (x && !x.checked ? res[i++] : x));
  }
  /** 新しい行の入る所。やることは並びの値の順（同じなら新しい順）、買うものは新しい順、売り場・店は並びの値の順、ほかは古い順。**どの端末でも同じ所へ**——届いた順に足すと、並びの値が同じ行が
      端末ごとに違う順で見える。 */
  function weave(path, rows, add) {
    const id = (x) => String((x && (x.id != null ? x.id : x.date)) || ""), n = (x) => (x && typeof x.order === "number" ? x.order : 0);
    const top = path === "items" || path === "todos", byN = path === "todos" || path === "categories" || path === "stores";
    const lt = (a, b) => (byN && n(a) !== n(b) ? n(a) < n(b) : top ? id(a) > id(b) : id(a) < id(b));
    const xs = add.slice().sort((a, b) => (lt(a.v, b.v) ? -1 : lt(b.v, a.v) ? 1 : id(a.v) && a.k !== b.k ? (a.k < b.k ? -1 : 1) : 0)).map((c) => c.v);
    if (top) {
      let i = 0;
      xs.forEach((v) => { while (i < rows.length && !lt(v, rows[i])) i++; rows.splice(i++, 0, v); });
    } else {
      let i = rows.length;
      xs.reverse().forEach((v) => { while (i > 0 && lt(v, rows[i - 1])) i--; rows.splice(i, 0, v); });
    }
    return rows;
  }

  /** 取りこむ棚を決める（既定は切る）。開け直すと頭から読む（自分の送った版は飛ばす）。 */
  async function takeFrom(list) {
    await putMeta({ take: (list || []).filter((x) => TAKE.has(x)), takeSeq: 0, held: [] });
    tell();
    soon(0);
  }

  /* ---------------- 書く（写しの端末） ----------------
     開けた棚（meta.write。既定は無い）の直しを、受け箱の依頼の代わりに一件ずつ送り待ちへ（from＝そのときの部屋の版）。
     写しに重ねて見せ（lay。届いた直しも、部屋の写しが追いつくまで）、409 は部屋の版と三方（took）。印を切れば送り待ちを依頼に作り直す（作れなければ切らない）。
     iPhone の取りこむ印が見えて、部屋を見せているときだけ（印が消えれば依頼に作り直す）。見えている版は部屋より古いことがある（紙のあいだに読んだ・受け箱の依頼を重ねた）ので、触れた欄だけを動かす。 */
  const MARK = "take\n_", marks = () => JSON.parse((base.get(MARK) || {}).json || "[]");   // iPhone が取りこむ棚
  const writes = (x) => phase === "on" && reader && !!meta.token && !meta.trouble && (meta.write || []).includes(x) && marks().includes(x)
    && !!(KN.replica && KN.replica.from().room);
  /** js/desk-inbox.js の edit から：棚（items・todos）の前と後を一件ずつ。 */
  function write(shelf, b, a) {
    if (!TAKE.has(shelf)) return;
    const m = (l) => new Map((l || []).map((x) => [shelf + "\nid:" + x.id, canon(x)]));
    const was = m(b), now = m(a), es = [], p = (x) => (x == null ? null : JSON.parse(x)), g = (mp, k) => (mp.has(k) ? mp.get(k) : null);
    for (const k of new Set([...was.keys(), ...now.keys()])) {
      const bb = base.get(k), bj = bb && bb.json !== null ? canon(p(bb.json)) : null, cur = out.has(k) ? out.get(k).json : bj;
      /* 触れた欄は後の値、ほかは部屋（送り待ち）の値。後が三つ目なので、題の重なりは後・メモの重なりは後の行が上。 */
      const v = merge3(p(g(was, k)), p(cur), p(g(now, k)), shelf), j = v === null ? null : canon(v);
      if (j === cur) continue;
      const e = out.get(k) || { k, shelf, key: k.slice(shelf.length + 1), op: newOp(), base: bb ? bb.ver : 0, from: bj, tried: false };
      Object.assign(e, { json: j, at: Date.now() });
      out.set(k, e); es.push(e);
    }
    es.forEach((e) => fresh.set(e.k, (fresh.get(e.k) || 0) + 1));
    run(["out"], "readwrite", (t) => es.forEach((e) => t.objectStore("out").put(e))).catch(() => {})
      .then(() => es.forEach((e) => { const n = fresh.get(e.k) - 1; if (n > 0) fresh.set(e.k, n); else fresh.delete(e.k); }));
    if (KN.replica) KN.replica.redraw();
    soon(0);
  }
  /** n：見せる部屋の写しを組んだ数（read の n。Dropbox の写しは無し）。届いた直しは、それより後に組んだ写しが見えるまで重ねる。 */
  function lay(s, n) {
    if (!reader) return;
    const put = (e) => putRec(s, e.shelf, e.key, e.json === null ? null : JSON.parse(e.json));
    sent.forEach((e, k) => { if (n > e.at) sent.delete(k); else put(e); });
    out.forEach((e) => { if (TAKE.has(e.shelf)) put(e); });
  }
  /** 書く棚を決める。切る棚の送り待ちは依頼に作り直す（くり返しの済み・消すは依頼にできない＝届くまで切れない。false）。
      drop（切られて届かない端末を切るとき・訊いてから）：依頼にできない直し（やることの足す・消す・くり返しと跡）は捨てる。 */
  async function writeTo(list, drop) {
    while (running) await new Promise((r) => setTimeout(r, 30));
    return lockRead(async () => {
      const next = (list || []).filter((x) => TAKE.has(x)), es = [...out.values()].filter((e) => !next.includes(e.shelf)), was = meta.write;
      const a = JSON.parse(JSON.stringify(store.get())), b = JSON.parse(JSON.stringify(a)), p = (x) => (x == null ? null : JSON.parse(x));
      const lost = (e) => drop && e.shelf === "todos" && (e.from === null || e.json === null || !!(p(e.from).repeat || p(e.from).trace));
      es.forEach((e) => { if (!lost(e)) { putRec(a, e.shelf, e.key, p(e.json)); putRec(b, e.shelf, e.key, p(e.from)); } });
      meta.write = next;
      const moved = es.some((e) => canon(a[e.shelf]) !== canon(b[e.shelf]));
      if (moved && !(KN.deskInbox && KN.deskInbox.edit(b, a))) { meta.write = was; return false; }
      es.forEach((e) => out.delete(e.k));
      await run(["out", "meta"], "readwrite", (t) => { es.forEach((e) => t.objectStore("out").delete(e.k)); t.objectStore("meta").put({ k: "write", v: next }); });
      if (KN.replica) KN.replica.redraw();
      tell();
      return true;
    });
  }

  /* ---------------- 照らす（一日に一度） ---------------- */

  async function check() {
    const day = KN.util.todayKey();
    if (!meta.firstDone || meta.checkDay === day || meta.trouble) return;
    await ensureKey();
    const room = new Map(), read = meta.takeSeq || 0;
    let since = 0;
    for (let guard = 0; guard < 1000; guard++) {
      let r;
      try { r = await call("GET", `/pull?since=${since}&limit=1000`); } catch (_) { return; }
      if (r.status === 409 && r.body.why === "ahead") break;   // 作り直された部屋：下で全部ずれとして数える
      if (r.status !== 200 || !Array.isArray(r.body.items)) return;
      r.body.items.forEach((x) => room.set(x.shelf + "." + x.item, x));
      if (!r.body.more) break;
      since = r.body.next;
    }
    /* 送り待ちの鍵・持ち越した一件は数えない（届くまで部屋と違って当たり前。待ちが永くても照らす）。 */
    const skip = new Set((meta.held || []).map((x) => x.shelf + "." + x.item));
    for (const e of out.values()) skip.add((await nameOf(e.shelf, e.key)).join("."));
    /* 対等の端末：まだ読んでいない版（ほかの端末がいま書いた分）・この版の知らない棚・この端末の知らない消した印も数えない。 */
    if (peer()) {
      (meta.alien || []).forEach((h) => skip.add(h));
      for (const b of base.values()) await nameOf(...splitK(b.k));
      room.forEach((x, h) => { if (x.seq > read || (x.del && !base.has(back.get(h)))) skip.add(h); });
    }
    let miss = 0, n = 0;
    const live = [];
    for (const b of base.values()) {
      const [shelf, key] = splitK(b.k);
      const [sh, ih] = await nameOf(shelf, key);
      const x = room.get(sh + "." + ih);
      room.delete(sh + "." + ih);
      if (skip.has(sh + "." + ih)) continue;
      n++;
      if (!x || x.ver !== b.ver || !!x.del !== (b.json === null) || (peer() && b.sig && b.sig !== sigOf(x))) miss++;
      else if (b.json !== null) live.push([b, x, sh, ih, shelf, key]);
    }
    /* 一件だけ開いて読み比べる（中身・棚・鍵が合うか）。 */
    let body = null;
    if (live.length) {
      const [b, x, sh, ih, shelf, key] = live[Math.floor(Math.random() * live.length)];
      try {
        const o = await unseal(x.body, sh, ih);
        body = o.s === shelf && o.i === key && canon(o.d) === b.json;   // 欄の順はほかの端末で違ってよい
      } catch (_) { body = false; }
    }
    skip.forEach((h) => room.delete(h));
    const row = { day, n, miss, extra: room.size, body };
    if (peer() && meta.mendDay !== day && (miss || room.size || body === false)) {   // ずれていたら、合わせ直してからもう一度照らす（一日に一度）
      await putMeta({ mendDay: day, realign: true });
      again = true;
      return;
    }
    await putMeta({ checkDay: day, checks: (meta.checks || []).concat([row]).slice(-30) });
    if (peer() && !handsOn()) tidy();
    tell();
  }

  /* ---------------- 回す ---------------- */

  function soon(ms) {
    clearTimeout(timer);
    timer = setTimeout(round, ms === undefined ? (peer() ? PEER_WAIT : WAIT) : ms);
  }
  async function round() {
    if (phase !== "on" || !meta.token || !(lockHeld || reader)) return;
    if (running) { again = true; return; }
    running = true;
    try {
      if (reader) await lockRead(push);   // 読む（load）と重ねない：返事が古い入れ物に当たる
      else if (meta.seeding) await seedNow();   // 始める途中で閉じた：続きから
      else if (meta.copy) { /* 写しをやめただけの端末：部屋には iPhone の中身が居る。「最初のデータを送信」を出さず、seed() まで待つ */ }
      else {
        const stuck = peer() && inFlight();
        if ((await keyOut(), await take()) && await compare()) {
          await push();
          await check();
        }
        if (stuck && !inFlight()) again = true;   // 送りかけの返事を当てた：飛ばした「取る」をもう一度
      }
    } catch (err) {
      if (KN.errlog) KN.errlog.note("sync", new Error(String((err && err.name) || "error")), { file: "sync.js" });
    } finally {
      running = false;
      if (again) {
        again = false;
        /* 対等の端末はすぐ次へ。届かない・訊いている・困っているあいだは回り続けない（送り直しの間隔・利用者の答えを待つ）。 */
        if (!peer()) soon();
        else if (!fails && !(ask && ask.kind !== "gone") && !meta.trouble) soon(0);
      }
    }
  }

  function begin() {
    if (begun || !meta.token) return;
    begun = true;
    store.subscribe(() => soon());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") soon(0);
      else { linked = false; soon(peer() ? 0 : 1000); }   // 隠れているあいだの知らせは届いていないかもしれない：一度読む
    });
    window.addEventListener("online", () => { linked = false; soon(0); });
    /* ほかの窓が回していて、あとから引き継いだとき（late）：覚え（前に合わせた中身・番号）を読み直してから。 */
    const go = async (late) => {
      if (late) { try { await load(); shown.clear(); seenVer = -1; } catch (_) { /* 前の覚えのまま：食い違いは版が見つける */ } }
      lockHeld = true;
      listen();
      soon(0);
    };
    /* 起動の途中は比べない：日記の写し・過去のやること・記録の点検が済んでから。 */
    const wait = [KN.diaryIdb && KN.diaryIdb.ready(), KN.todoPast && KN.todoPast.ready(),
      KN.dietPast && KN.dietPast.ready(),
      KN.backup && KN.backup.checked && KN.backup.checked()].filter(Boolean);
    Promise.all(wait).catch(() => {}).then(() => {
      if (navigator.locks && navigator.locks.request) {
        const t0 = Date.now();
        navigator.locks.request("kaimono-note-sync", () => { go(Date.now() - t0 > 1000); return new Promise(() => {}); }).catch(() => {});
      } else go();
    });
  }

  /* 写しとして開いた端末の印（copy）。書いていた端末が写しに戻ったなら、その覚え（前に合わせた中身・番号）も捨てる
     ——残すと、写しの読んだ中身を元に、隠れていた前の記録を「直した」と送ってしまう。 */
  async function copied() {
    if (!meta.peer && !meta.firstDone) { if (meta.token && !meta.copy) await putMeta({ copy: true }); return; }
    const keep = ["url", "token", "device", "room", "joinedAt", "key", "keyOut", "setup", "trouble"];
    await run(["base", "out", "meta"], "readwrite", (t) => {
      const m = t.objectStore("meta");
      t.objectStore("base").clear(); t.objectStore("out").clear();
      Object.keys(meta).filter((k) => !keep.includes(k)).forEach((k) => m.delete(k));
      m.put({ k: "copy", v: true });
    });
    await load();
  }

  async function start() {
    if (phase !== "idle") return;
    if (!window.indexedDB || !window.crypto || !crypto.subtle) { phase = "off"; return; }
    reader = store.replica();
    phase = "loading";
    try { await load(); if (reader) await copied(); phase = "on"; } catch (_) { phase = "off"; tell(); return; }
    /* 古い版で止まっていた：開き直した今の版で、もう一度確かめる（まだ古ければ部屋がまた断る）。 */
    if (meta.trouble === "old") await putMeta({ trouble: undefined }).catch(() => {});
    if (!reader) begin();
    else if (out.size) soon(0);
    tell();
  }

  /* ---------------- 読む（写しの端末だけ） ----------------
     照らすと同じ部品（鍵・名前のハッシュ・番号の続き）で、読んだ番号の続きだけを取り、base に置く
     （記録ではない。部屋から作り直せる写し）。比べない・送らない。並びは Dropbox の写し（ref）に合わせ、
     そこに無いものは届いた順。取れない・鍵が無い・作り直された（ahead）・部屋の約束が上なら state なし
     （js/replica.js が Dropbox の写しへ黙って戻る）。切られた（401）だけは歯車の点。 */
  let reader = false;
  const lockRead = (fn) => (navigator.locks && navigator.locks.request
    ? navigator.locks.request("kaimono-note-sync-read", fn) : fn());
  async function read(ref) {
    if (phase !== "on" || !reader || !meta.token || meta.trouble) return { why: "off" };
    const res = await lockRead(async () => {
      await load();   // ほかの窓が進めた分
      if (meta.trouble) return { why: "off" };
      if (base.size && !meta.readRoom && ![...base.values()].some((b) => b.h)) await forget();   // 対等だった端末の覚え（写しのものではない）
      try { if (!(await ensureKey(false))) return { why: "key" }; } catch (_) { return { why: "key" }; }
      const items = [];
      let since = meta.seq || 0, room = "";
      for (let guard = 0; guard < 1000; guard++) {
        let r;
        try { r = await call("GET", `/pull?since=${since}&limit=1000`); } catch (_) { return { why: "far" }; }
        if (r.status === 401) { await putMeta({ trouble: "who" }); tell(); return { why: "who" }; }
        if (r.status === 409 && r.body.why === "ahead") { await forget(); return { why: "ahead" }; }
        if (r.status !== 200 || !Array.isArray(r.body.items)) return { why: "far" };
        if (r.body.schema > SCHEMA) return { why: "old" };
        room = r.body.room || "";
        if (meta.readRoom && room && room !== meta.readRoom) { await forget(); return { why: "ahead" }; }
        items.push(...r.body.items);
        since = Number.isInteger(r.body.next) ? r.body.next : since;
        if (!r.body.more) break;
      }
      const byHash = new Map();
      base.forEach((b) => { if (b.h) byHash.set(b.h, b); });
      const put = new Map();
      let n = meta.n || 0;
      for (const x of items) {
        const h = x.shelf + "." + x.item;
        const was = put.get(h) || byHash.get(h);
        if (x.del) { if (was) put.set(h, { ...was, ver: x.ver, json: null }); continue; }
        let o;
        try { o = await unseal(x.body, x.shelf, x.item); } catch (_) { return { why: "key" }; }
        if (!o || typeof o.s !== "string" || typeof o.i !== "string") return { why: "key" };
        put.set(h, { k: o.s + "\n" + o.i, ver: x.ver, json: JSON.stringify(o.d), h, n: was ? was.n : ++n });
      }
      if (put.size || since !== meta.seq || room !== meta.readRoom) {
        await run(["base", "meta"], "readwrite", (t) => {
          const s = t.objectStore("base");
          put.forEach((b) => { if (b.json === null) s.delete(b.k); else s.put(b); });
          const m = t.objectStore("meta");
          m.put({ k: "seq", v: since }); m.put({ k: "n", v: n }); m.put({ k: "readRoom", v: room }); m.put({ k: "readAt", v: Date.now() });
        });
        put.forEach((b) => { if (b.json === null) base.delete(b.k); else base.set(b.k, b); });
        Object.assign(meta, { seq: since, n, readRoom: room, readAt: Date.now() });
      }
      const live = [...base.values()].filter((b) => b.json !== null && SEND.has(pathOf(b.k)));
      if (!live.length) return { why: "empty" };
      tell();
      return { state: stateOf(live, ref), seq: since, n: ++built };
    });
    const w = (meta.write || []).filter((x) => marks().includes(x));   // iPhone が取りこみを切った：送り待ちを依頼へ
    if (w.length < (meta.write || []).length) await writeTo(w).catch(() => false);
    return res;
  }
  /** 作り直された部屋：読んだ覚えを捨てる（次は頭から読む）。 */
  async function forget() {
    await run(["base", "meta"], "readwrite", (t) => {
      t.objectStore("base").clear();
      ["seq", "n", "readRoom", "readAt"].forEach((k) => t.objectStore("meta").delete(k));
    });
    base = new Map();
    sent.clear();
    ["seq", "n", "readRoom", "readAt"].forEach((k) => { delete meta[k]; });
  }
  /** 一件ずつを記録の形へ戻す（shelvesOf の逆）。並びは ref（Dropbox の写し）の中の位置、無ければ届いた順。 */
  function stateOf(recs, ref) {
    const rank = new Map();
    if (ref && typeof ref === "object") {
      let i = 0;
      const keep = unknown;
      shelvesOf(ref).forEach((m, shelf) => m.forEach((_, key) => rank.set(shelf + "\n" + key, i++)));
      unknown = keep;
    }
    const at = (b) => (rank.has(b.k) ? rank.get(b.k) : Infinity);
    const list = recs.slice().sort((a, b) => (at(a) - at(b)) || ((a.n || 0) - (b.n || 0)));
    const s = { schema: (store.get() && store.get().schema) || 2 };
    for (const b of list) {
      const [shelf, key] = splitK(b.k);
      const path = shelf.replace(/:\d{4}$/, "");
      const dot = path.indexOf(".");
      const box = dot < 0 ? s : (s[path.slice(0, dot)] = s[path.slice(0, dot)] || {});
      const f = dot < 0 ? path : path.slice(dot + 1);
      const v = JSON.parse(b.json);
      if (key === "_") box[f] = v;
      else if (key.startsWith("k:") && MAPS.has(path)) (box[f] = box[f] && !Array.isArray(box[f]) ? box[f] : {})[key.slice(2)] = v;
      else (box[f] = Array.isArray(box[f]) ? box[f] : []).push(v);
    }
    return s;
  }

  /* 開いているあいだは WebSocket で知らせを受ける（{"head":N} だけ）。読んだ番号より先なら fn。
     閉じたら、見えているときに間をあけてつなぎ直す（つないだら一度読む＝閉じていたあいだの分）。 */
  let ws = null, wsFn = null, wsTimer = 0, wsTries = 0;
  /* 対等の端末：つながっていて、読んだ番号の先に何も無いと分かっているあいだ（linked）は、直しを送る前に取りに行かない（往復が一つ減る。
     ぶつかれば版で分かる）。知らせの来ないまま切れていることがあるので、CALM を越えたら一度読む。 */
  let linked = false, wsHead = 0, pulledAt = 0, beatTimer = 0, beatOk = null;
  const CALM = 5 * 60000, BEAT = 25000, PONG = 8000;
  const listen = () => { if (peer() && lockHeld) { feel(); watch(() => soon(0)); } };
  function watch(fn) {
    wsFn = fn;
    if (!fn) { clearTimeout(wsTimer); hangUp(); return; }
    connect();
  }
  function hangUp() {
    linked = false;
    clearTimeout(beatTimer);
    if (ws) { const w = ws; ws = null; try { w.close(); } catch (_) { /* もう閉じている */ } }
  }
  /* 生きているか：見えているあいだ ping を送る（部屋は眠ったまま pong を返す）。返らなければつなぎ直す——電波が替わると、閉じた知らせが来ないまま
     切れていることがある。 */
  function beat(ms) {
    clearTimeout(beatTimer);
    const w = ws;
    if (!w || !peer()) return;
    beatTimer = setTimeout(() => {
      if (ws !== w) return;
      if (document.visibilityState === "hidden") { beat(BEAT); return; }
      let ok = false;
      beatOk = () => { ok = true; };
      try { w.send("ping"); } catch (_) { /* 下で返事が無いとみなす */ }
      beatTimer = setTimeout(() => {
        if (ws !== w) return;
        if (ok) { beat(BEAT); return; }
        hangUp();
        connect();
      }, PONG);
    }, ms);
  }
  function connect() {
    clearTimeout(wsTimer);
    if (ws || !wsFn || !(reader || peer()) || !meta.token || !meta.url || meta.trouble || typeof WebSocket !== "function") return;
    if (document.visibilityState === "hidden") return;
    let w;
    try { w = new WebSocket(meta.url.replace(/^http/, "ws") + "/ws", ["kn-sync", meta.token]); } catch (_) { return; }
    ws = w;
    wsHead = 0;
    w.onopen = () => { wsTries = 0; beat(BEAT); if (wsFn) wsFn(); };
    w.onmessage = (e) => {
      if (e.data === "pong") { if (beatOk) beatOk(); return; }
      let m = null;
      try { m = JSON.parse(e.data); } catch (_) { return; }
      if (!m || !Number.isInteger(m.head)) return;
      wsHead = m.head;
      if (m.head > ((peer() ? meta.takeSeq : meta.seq) || 0) && wsFn) wsFn();
    };
    w.onclose = () => {
      if (ws !== w) return;
      ws = null;
      linked = false;
      if (!wsFn) return;
      /* 対等の端末は、つなぎ直すたびに一度読む（WebSocket だけを通さない網でも、見えているあいだは一分おきに追いつく）。 */
      if (peer()) wsTimer = setTimeout(() => { connect(); if (document.visibilityState !== "hidden") soon(0); }, Math.min(3000 * 2 ** Math.min(wsTries++, 6), 60000));
      else wsTimer = setTimeout(connect, Math.min(5000 * 2 ** Math.min(wsTries++, 6), 10 * 60000));
    };
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { connect(); beat(0); } });
  window.addEventListener("online", () => { wsTries = 0; if (peer()) hangUp(); connect(); });

  /* ---------------- 設定から ---------------- */

  function deviceName() {
    const ua = navigator.userAgent || "";
    if (/iPhone/.test(ua)) return "iPhone";
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
    if (/Windows/.test(ua)) return "Surface";
    return "端末";
  }
  /** 部屋の合言葉（ROOM_SETUP）。この端末が作り、つなぐまで持つ（Cloudflare へ貼るのは利用者）。 */
  async function setupCode() {
    if (phase !== "on") throw new Error("この端末では同期を使えません");
    if (!meta.setup) await putMeta({ setup: b64u(random(24)) });
    return meta.setup;
  }
  /** つなぐ。url は https の部屋。code は ROOM_SETUP（二台めからは /pair の合言葉）。 */
  async function join(url, code) {
    if (phase !== "on") throw new Error("この端末では同期を使えません");
    if (meta.token) throw new Error("すでに接続しています");
    let u;
    try { u = new URL(String(url || "").trim()); } catch (_) { throw new Error("URL の形式が正しくありません"); }
    if (u.protocol !== "https:") throw new Error("https:// で始まる URL を入力してください");
    if (!reader) await ensureKey();
    else { try { await ensureKey(false); } catch (_) { /* 鍵はあとで（読むときに Dropbox から） */ } }
    const prev = meta.url, was = meta.room;
    meta.url = u.origin;
    let r;
    try { r = await call("POST", "/join", { code: String(code || "").trim(), name: deviceName(), schema: SCHEMA }); }
    catch (_) { meta.url = prev; throw new Error("サーバーに接続できませんでした"); }
    if (r.status !== 200 || !r.body.token) {
      meta.url = prev;
      const why = r.body.why;
      throw new Error(why === "code" ? "合言葉が一致しません" : why === "wait" ? "しばらく待ってから、もう一度お試しください" : why === "old" ? "アプリのバージョンが古くなっています" : "接続できませんでした");
    }
    await putMeta({ url: u.origin, token: r.body.token, device: r.body.device, room: r.body.room, joinedAt: Date.now(), setup: undefined, copy: reader || undefined,
      ...(peer() && was !== r.body.room ? { realign: true, fork: true } : {}) });   // 作り直した部屋：三方で合わせ直してから。同じ部屋なら続きから
    if (reader) { tell(); return true; }
    begin();
    listen();
    soon(0);
    tell();
    return true;
  }
  /** 二台めをつなぐ合言葉（/pair。10字・10分・一回だけ）。つないである端末で。 */
  async function pair() {
    if (phase !== "on" || !meta.token) throw new Error("先にこの端末を接続してください");
    let r;
    try { r = await call("POST", "/pair"); } catch (_) { throw new Error("サーバーに接続できませんでした"); }
    if (r.status !== 200 || !r.body.code) throw new Error("合言葉を作成できませんでした");
    return r.body.code;
  }
  /** 品物の無い一件（held）を捨てて iPhone の版へ（歯車の点から）。 */
  function drop() { allow = "held"; soon(0); }
  /** 訊いたことに「送る」。最初の中身・丸ごと・消しすぎ。 */
  async function go() {
    if (!ask) return;
    if (ask.kind === "many" && meta.firstDone) {
      /* 部屋が断った消し（送り待ちにある）にも印を付けて送り直す。 */
      const dels = [...out.values()].filter((e) => e.json === null);
      if (dels.length) {
        dels.forEach((e) => { e.sure = true; e.tried = false; e.op = newOp(); });
        await run(["out"], "readwrite", (t) => { dels.forEach((e) => t.objectStore("out").put(e)); });
      }
    }
    allow = ask.kind;
    setAsk(null);
    shown.clear();
    soon(0);
  }
  /** この端末を切る（部屋からも外してみる）。鍵の元は残す（Dropbox と同じ鍵のまま、つなぎ直せる）。
      写しの端末の送り待ちは直しの唯一の写し：依頼に作り直してから（作れなければ切らずに false）。 */
  async function leave(drop) {
    if (reader && out.size && !(await writeTo([], drop))) return false;
    watch(null);
    while (peer() && running) await new Promise((r) => setTimeout(r, 30));
    const keep = peer();   // 対等の端末は、前に合わせた中身と読んだ番号を残す：つなぎ直せば続きから、作り直した部屋なら合わせ直す（送り待ちは記録との比べで出る）
    if (keep) running = true;   // 外し終えるまで回さない
    try {
      if (meta.token) { try { await call("DELETE", `/devices/${encodeURIComponent(meta.device || "")}`); } catch (_) { /* 部屋に届かなくても、こちらは忘れる */ } }
      await run(["meta", "base", "out"], "readwrite", (t) => {
        ["url", "token", "device", "joinedAt", "failSince", "checkDay", "checks", "trouble", "redo",
          "seq", "n", "readRoom", "readAt", "take", "write", "blockAt", "seeding", "copy", ...(keep ? [] : ["room", "firstDone", "takeSeq", "held", "sentAt"])]
          .forEach((k) => t.objectStore("meta").delete(k));
        if (!keep) t.objectStore("base").clear();
        t.objectStore("out").clear();
      });
      await load();
    } finally { if (keep) running = false; }
    seenVer = -1;
    shown.clear();
    ask = null;
    tell();
    return true;
  }

  const turnNow = async () => {
    clearTimeout(timer);
    while (running) await new Promise((r) => setTimeout(r, 30));
    return round();
  };
  /** 手元の直しを部屋へ送り切る（写しへ戻る前）。切り残しがあれば false。 */
  async function drain() {
    for (let i = 0; i < 6; i++) {
      store.saveNow();
      await turnNow();
      if (!out.size && !ask && !meta.trouble && !(meta.held || []).length && !store.pending() && seenVer === store.version()) return true;
    }
    return false;
  }

  /** 困ったときだけ（歯車の点）：切られた who・古い版 old・鍵が二つ key・ほかの端末の版を待つ over・品物の無い一件 held・送れないまま stale・照らしてずれ far。 */
  function trouble() {
    if (phase !== "on" || !meta.token) return null;
    if (meta.trouble) return meta.trouble;
    if (!peer() && [...out.values()].some((e) => e.wait > e.base && !takes().has(e.shelf))) return "over";
    if ((meta.held || []).some((x) => Date.now() - x.at > HELD && !wet.includes(back.get(x.shelf + "." + x.item)))) return "held";
    if (meta.failSince && Date.now() - meta.failSince > STALE) return "stale";
    /* 対等の端末：比べられないまま（過去の記録・日記を読めない）3日・部屋が預かれない一件（大きすぎる）も、送れていないのと同じ。 */
    if (peer() && ((meta.blockAt && Date.now() - meta.blockAt > STALE) || [...out.values()].some((e) => e.bad))) return "stale";
    const last = (meta.checks || [])[(meta.checks || []).length - 1];
    if (last && (last.miss || last.extra || last.body === false)) return "far";
    return null;
  }
  function status() {
    let live = 0;
    view.forEach((m) => { live += m.size; });
    return {
      phase, reader, joined: !!meta.token, seq: meta.seq || 0, lock: lockHeld, ask, trouble: trouble(), out: out.size, bad: [...out.values()].filter((e) => e.bad).length,
      live, sentAt: meta.sentAt || 0, checks: (meta.checks || []).slice(), keyOut: !!meta.keyOut, firstDone: !!meta.firstDone,
      redo: meta.redo || 0, take: [...takes()], held: (meta.held || []).length, write: (meta.write || []).slice(), writable: marks(),
      over: [...new Set([...out.values()].filter((e) => e.wait > e.base).map((e) => e.shelf))],
      peer: peer(), seeded: !!meta.seeded, seeding: !!meta.seeding, copy: !!meta.copy, linked,
    };
  }
  function tell() { listeners.forEach((fn) => { try { fn(); } catch (_) { /* 聞き手の失敗は回すほうへ持ちこまない */ } }); }
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  KN.sync = {
    start, status, trouble, onChange, setupCode, join, go, drop, leave, pair, read, watch, takeFrom, writes, write, lay, writeTo, setPeer, seed, survey, drain, undo, SCHEMA,
    /* 試験と門のため（棚の分け方・送らない欄・知らない欄）。 */
    shelvesOf, putAll, merge3, unknown: () => unknown.slice(), SEND, LOCAL, PREFS, now: turnNow,
  };
})();
