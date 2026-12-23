/* 3台の同期・端末の側（docs/sync.md 段2・js/sync.js）。門に入れる。

   偽の部屋：本物の sync/room.mjs を node:sqlite の上で動かし、page.route でつなぐ（外には出ない）。
   - 記録の欄はみな「送る／端末だけ」に分けてある（知らない欄があれば止まる＝新しい欄はどちらかへ書く）
   - 合言葉は端末が作る。鍵は Dropbox の sync-key.json へ一度だけ（二度目は上書きしない）
   - つないだだけでは最初の中身を送らない（訊く）。「送る」で全部が一件ずつ届く
   - 部屋に見えるのは暗号文とハッシュだけ（素の字・日付・設定・中継所の URL が無い）
   - 直すと版が上がる・消すは印・読み直しても送り直さない
   - 送る途中で切れても、同じ操作の番号で送り直して二度当てない
   - 消しすぎは止まって訊き、「送る」で sure つきで届く
   - 照らす：一日に一度、ずれ 0・一件を開いて読み比べる
   - 部屋の約束が上がった（古い版）→ 送るのを止め、歯車の点
   - 三方 merge3（段4）：欄ごとに変えたほう・両方なら部屋・消すと直すは直す
   - 取りこむ（段4の②）：既定は切る。開ければ控えを取って当て、送り返さない。紙のあいだは当てず 409 は待つ。
     無い品物を指す一件は持ち越す。多く変わるなら訊く。同じ品物の未チェックは寄せる。持ち越しに送り待ちが付いても照らす・
     7日で点・「捨てる」で iPhone の版へ。取りこまない棚でもほかの端末の版を上書きしない（点で訊く）
   段3・読む側（写しの端末が部屋から読む。二つ目の窓）：
   - 二台めの合言葉でつなぐ。出どころは切ったまま（Dropbox の写し）。入れれば部屋の中身（並びも同じ）
   - 知らせ（WebSocket）で続きだけ取る。紙を開いているあいだは当てず、閉じてから
   - 作り直された（ahead）・鍵が無い → Dropbox の写しへ黙って戻る。切れば元どおり
   - そのあいだ、端末の前からの記録（kaimono-note-v2）に触れない・印が無ければ部屋へ送らない
   - 書く（段4の③）：印を開ければ品の直しを部屋へ・409 は三方・切れば送り待ちを依頼に。iPhone の取りこみを切るときは訊く。
     見えている版が古くても触れない欄は戻さない・送るあいだに読んでも届く・読むあいだに直しても消えない・届いた直しは読み直すまで重ねたまま・iPhone の取りこむ印が無ければ書かない・端末を切るときも依頼へ
   - 書く（段4・やること。t-td*）：済み・題・メモ・旗・日・しまう・単発の消す・くり返しの済みは部屋へ（跡は回の日ごとに一つ・due は遅いほう）。
     メモは行ごと・題は字ごとの三方（写しの 409 と iPhone の取りこみ）。足す・くり返しの消す・手順・時刻は書かない。済み・消すが送り待ちなら切れない。くり返しの ✓ は書くあいだだけ押せる */
const path = require("path");
const { pathToFileURL } = require("url");
const { open, checker, fakeDropbox, ROOT } = require("./lib");

const HOST = "https://kurashi-sync.test.workers.dev";
const RELAY = "https://relay.example.workers.dev/kn-relay-secret";
/* 中継所は偽の URL。外へ出さない（試験は外に触れない）。 */
const noRelay = (ctx) => ctx.route(/relay\.example\.workers\.dev/, (r) => r.abort());

async function fakeRoom() {
  const { DatabaseSync } = require("node:sqlite");
  const { Room } = await import(pathToFileURL(path.join(ROOT, "sync", "room.mjs")).href);
  const db = new DatabaseSync(":memory:");
  const core = new Room({
    sql: (q, ...b) => db.prepare(q).all(...b).map((r) => ({ ...r })),
    tx: (fn) => { db.exec("BEGIN"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } },
    io: { list: () => [] },
  });
  return { db, core, rows: (q, ...b) => db.prepare(q).all(...b).map((r) => ({ ...r })) };
}

(async () => {
  const t = checker("同期・端末の側");
  const room = await fakeRoom();
  const calls = [];
  let cutNext = false;          // 次の push は部屋が受け取ったあとで切る
  let stopPush = false;         // push を部屋に届けない（写しの端末が送れないまま）
  let slowPush = 0;             // push を部屋に届けるまで待つ（ms。送るあいだに読む）
  let whoPush = false;          // push に 401（部屋から切られた端末）
  const files = new Map(), uploads = [];
  const readerCalls = [];
  const roomRoute = (log) => async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    calls.push(`${req.method()} ${u.pathname}`);
    if (log) log.push(`${req.method()} ${u.pathname}${u.search}`);
    const headers = { ...req.headers() };
    delete headers["content-length"]; delete headers.host;
    if (stopPush && u.pathname === "/push") return route.abort("connectionrefused");
    if (whoPush && u.pathname === "/push") return route.fulfill({ status: 401, headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }, body: "{}" });
    if (slowPush && u.pathname === "/push") await new Promise((ok) => setTimeout(ok, slowPush));
    const body = ["GET", "HEAD", "OPTIONS"].includes(req.method()) ? undefined : req.postData();
    if (body) calls.push(body);
    const res = await room.core.handle(new Request(req.url(), { method: req.method(), headers, body }));
    const text = await res.text();
    if (cutNext && u.pathname === "/push") { cutNext = false; return route.abort("connectionreset"); }
    return route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: text });
  };

  const { browser, page } = await open({
    before: async (ctx) => {
      await fakeDropbox(ctx, files, uploads);
      await noRelay(ctx);
      await ctx.route(`${HOST}/**`, roomRoute(null));
      await ctx.addInitScript(() => {
        if (sessionStorage.getItem("__seeded")) return;
        sessionStorage.setItem("__seeded", "1");
        localStorage.setItem("kaimono-note-dropbox", JSON.stringify({ appKey: "k", refresh: "r", access: "a", expires: Date.now() + 864e5, sender: true }));
      });
    },
  });
  const tick = () => page.evaluate(() => KN.sync.now());
  const st = () => page.evaluate(() => KN.sync.status());

  /* ---- 記録を作る（無難な字だけ） ---- */
  await page.evaluate((relay) => {
    KN.store.loadSample();
    for (let i = 0; i < 15; i++) KN.store.addTodo({ title: `試験の用事${i}`, due: "2026-11-10" });
    KN.store.update((s) => {
      s.archive.days.push({ date: "2025-12-31", memo: "試験の日記の一" });
      s.archive.days.push({ date: "2026-11-01", memo: "試験の日記の二" });
      s.settings.healthRelayUrl = relay;
    });
    KN.store.saveNow();
  }, RELAY);
  /* 読み直して、欄の既定を埋めた形にしておく（埋まる分は一度だけ送り直しになる——害は無いが、下の数が揺れる）。 */
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().phase === "on");

  const unknown = await page.evaluate(() => { KN.sync.shelvesOf(KN.store.get()); return KN.sync.unknown(); });
  t.check("記録の欄はみな「送る／端末だけ」に分けてある", !unknown.length, unknown.join(","));
  const shelves = await page.evaluate(() => [...KN.sync.shelvesOf(KN.store.get()).keys()]);
  t.check("設定は棚に無い・日記は年で分かれる", !shelves.some((s) => /settings/.test(s))
    && shelves.includes("archive.days:2025") && shelves.includes("archive.days:2026"), shelves.join(","));

  /* ---- 三方（段4） ---- */
  const m3 = await page.evaluate(() => {
    const m = KN.sync.merge3, j = (x) => JSON.stringify(x);
    const b = { id: "a", name: "牛乳", qty: 1, star: false, memo: "" };
    return [
      j(m(b, { ...b, qty: 2 }, { ...b, star: true })) === j({ id: "a", name: "牛乳", qty: 2, star: true, memo: "" }),
      m(b, { ...b, qty: 2 }, { ...b, qty: 3 }).qty === 3,
      m(b, { ...b, memo: "x" }, b).memo === "x" && m(b, b, { ...b, memo: "y" }).memo === "y",
      m(b, null, b) === null && m(b, b, null) === null && m(b, null, null) === null,
      m(b, null, { ...b, qty: 5 }).qty === 5 && m(b, { ...b, qty: 5 }, null).qty === 5,
      m(null, { id: "n", a: 1 }, null).a === 1 && m(null, null, { id: "n", b: 2 }).b === 2,
      j(m(null, { id: "n", a: 1, c: 1 }, { id: "n", b: 2, c: 2 })) === j({ id: "n", b: 2, c: 2, a: 1 }),
      !("memo" in m(b, { ...b, memo: undefined }, b)) && m(b, { ...b, memo: undefined }, { ...b, memo: "z" }).memo === "z",
      m(1, 2, 1) === 2 && m(1, 1, 3) === 3 && m(1, 2, 3) === 3,
      j(m(b, { ...b, tags: [1, 2] }, b).tags) === "[1,2]" && j(m({ t: [1] }, { t: [1, 2] }, { t: [0, 1] }).t) === "[0,1]",
    ];
  });
  t.check("三方：欄ごとに変えたほう・両方なら部屋・消すと直すは直す", m3.every(Boolean), JSON.stringify(m3));
  /* やること（t-td*）：メモは行ごと（同じ行は部屋の下に自分・消すと直すは直す）、題は字ごと（重なれば部屋）、くり返しの due は遅いほう。 */
  const m3t = await page.evaluate(() => {
    const m = (b, x, y, sh = "todos") => KN.sync.merge3(b, x, y, sh), M = (s) => ({ memo: s }), T = (s) => ({ title: s });
    const r = (d) => ({ repeat: "daily", due: d });
    return [
      m(M("a\nb\nc"), M("A\nb\nc"), M("a\nb\nC")).memo === "A\nb\nC",
      m(M("a\nb\nc"), M("a\nB1\nc"), M("a\nB2\nc")).memo === "a\nB2\nB1\nc",
      m(M("a\nb\nc"), M("a\nc"), M("a\nB\nc")).memo === "a\nB\nc" && m(M("a\nb\nc"), M("a\nB\nc"), M("a\nc")).memo === "a\nB\nc",
      m(T("あいうえお"), T("かあいうえお"), T("あいうえおき")).title === "かあいうえおき",
      m(T("あいうえお"), T("あいXえお"), T("あいYえお")).title === "あいYえお" && m(T("同じ所"), T("同じ場所"), T("同じところ")).title === "同じところ",
      m(r("2026-01-01"), r("2026-01-03"), r("2026-01-02")).due === "2026-01-03" && m({ due: "2026-01-01" }, { due: "2026-01-03" }, { due: "2026-01-02" }).due === "2026-01-02",
      m(M("a"), M("b"), M("c"), "items").memo === "c" && KN.sync.merge3(M("a\nb"), M("A\nb"), M("a\nB")).memo === "a\nB",
      m(T("a b"), T(" b"), T("a ")).title === "a ",
    ];
  });
  t.check("三方（やること）：メモは行ごと・題は字ごと（空白だけになれば部屋）・くり返しの due は遅いほう（ほかの棚は欄ごと）", m3t.every(Boolean), JSON.stringify(m3t));

  /* ---- 設定の紙（バックアップ → 同期の部屋） ---- */
  const topText = () => page.evaluate(() => {
    const ls = [...document.querySelectorAll("#screen-settings .set-layer")].filter((e) => e.getClientRects().length);
    return ls.length ? ls[ls.length - 1].textContent : "";
  });
  await page.click(".js-settings");
  await page.waitForTimeout(600);
  await page.evaluate(() => KN.settingsParts.go("links")); await page.waitForTimeout(600);
  t.check("連携の一枚に「端末間の同期」の行（2026年12月17日。前は「同期」の一枚）", (await topText()).includes("端末間の同期"));
  await page.evaluate(() => KN.settingsParts.go("sync")); await page.waitForTimeout(600);
  const paper = await topText();
  t.check("つなぐ前の紙：URL・合言葉をコピー・つなぐ", /サーバーの URL/.test(paper) && /合言葉をコピー/.test(paper) && /接続/.test(paper), paper.slice(0, 200));

  /* ---- つなぐ ---- */
  const code = await page.evaluate(() => KN.sync.setupCode());
  t.check("合言葉は端末が作る（20字以上）", typeof code === "string" && code.length >= 20);
  room.core.setup = code;
  const bad = await page.evaluate((h) => KN.sync.join(h, "ちがう合言葉ちがう合言葉ちがう合言葉").then(() => "ok", (e) => e.message), HOST);
  t.check("合言葉が違えばつながない", bad === "合言葉が一致しません", bad);
  const joined = await page.evaluate(async (h) => { if (!KN.sync.status().joined) await KN.sync.join(h, await KN.sync.setupCode()); return KN.sync.status().joined; }, HOST);
  t.check("つながる", joined);
  await page.waitForFunction(() => KN.sync.status().lock);
  await tick();
  t.check("鍵を Dropbox へ置いた", files.has("/sync-key.json") && uploads.filter((p) => p === "/sync-key.json").length === 1, uploads.join(","));

  /* ---- 最初の中身は訊いてから ---- */
  let s = await st();
  t.check("つないだだけでは送らない（最初の中身を訊く）", s.ask && s.ask.kind === "first" && s.ask.n > 20
    && !calls.some((c) => c === "POST /push"), JSON.stringify(s.ask));
  t.check("紙に「最初のデータを送信」", /最初のデータを送信/.test(await topText()));
  await page.evaluate(() => KN.sync.go());
  await tick();
  s = await st();
  const n0 = await page.evaluate(() => { let n = 0; KN.sync.shelvesOf(KN.store.get()).forEach((m) => { n += m.size; }); return n; });
  const recs = room.rows("SELECT shelf, item, ver, del, body FROM rec");
  t.check("「送る」で全部が一件ずつ届く", !s.ask && s.out === 0 && recs.length === n0, `${recs.length}/${n0} out=${s.out}`);

  const all = JSON.stringify(room.rows("SELECT * FROM rec")) + JSON.stringify(room.rows("SELECT * FROM log"));
  const plain = ["試験の用事", "試験の日記", "2025-12-31", "2026-11", "kn-relay-secret", "relay.example", "settings", "todos", "archive"]
    .filter((w) => all.includes(w));
  t.check("部屋に素の字が無い（記録・日付・棚の名前・中継所の URL）", !plain.length, plain.join(","));
  const sent = calls.filter((c) => c.startsWith("{")).join("");
  t.check("送った字にも素の字が無い", !["試験の用事", "kn-relay-secret", "2025-12-31"].some((w) => sent.includes(w)));

  /* ---- 照らす ---- */
  s = await st();
  t.check("照らす：一日に一度、ずれ 0・一件を開いて合う", s.checks.length === 1 && s.checks[0].miss === 0
    && s.checks[0].extra === 0 && s.checks[0].body === true, JSON.stringify(s.checks));
  await tick();
  t.check("同じ日に二度は照らさない", (await st()).checks.length === 1);

  /* ---- 直す・消す ---- */
  const head0 = Number(room.rows("SELECT v FROM meta WHERE k='head'")[0].v);
  await page.evaluate(() => {
    const t0 = KN.store.get().todos.find((x) => x.title === "試験の用事0");
    KN.store.updateTodo(t0.id, { title: "試験の用事0を直した" });
  });
  await tick();
  const vers = room.rows("SELECT ver FROM rec WHERE ver > 1");
  t.check("直した一件だけが届き、版が上がる", vers.length === 1 && vers[0].ver === 2
    && Number(room.rows("SELECT v FROM meta WHERE k='head'")[0].v) === head0 + 1);

  /* ---- 送る途中で切れる ---- */
  cutNext = true;
  await page.evaluate(() => {
    const t1 = KN.store.get().todos.find((x) => x.title === "試験の用事1");
    KN.store.updateTodo(t1.id, { title: "試験の用事1を直した" });
  });
  await tick();
  t.check("切れたら送り待ちに残る", (await st()).out === 1);
  await tick();
  const v2 = room.rows("SELECT ver FROM rec WHERE ver > 1").map((r) => r.ver).sort();
  t.check("同じ操作の番号で送り直し、二度当てない", (await st()).out === 0 && JSON.stringify(v2) === "[2,2]", JSON.stringify(v2));

  /* ---- 読み直しても送り直さない ---- */
  const pushes = calls.filter((c) => c === "POST /push").length;
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().lock);
  await tick();
  t.check("読み直しても前に合わせた中身を覚えている（送り直さない）", calls.filter((c) => c === "POST /push").length === pushes
    && (await st()).out === 0);

  /* ---- 消しすぎは訊く ---- */
  await page.evaluate(() => {
    const ids = KN.store.get().todos.filter((x) => /^試験の用事/.test(x.title)).slice(0, 12).map((x) => x.id);
    KN.store.update((st2) => { st2.todos = st2.todos.filter((x) => !ids.includes(x.id)); });
  });
  await tick();
  s = await st();
  t.check("消しすぎは止まって訊く（送らない）", s.ask && s.ask.kind === "many" && s.ask.n === 12
    && !room.rows("SELECT 1 FROM rec WHERE del = 1").length, JSON.stringify(s.ask));
  const dot = await page.waitForFunction(() => document.querySelector(".js-settings").dataset.dot === "sync", null, { timeout: 3000 })
    .then(() => "sync", () => page.evaluate(() => document.querySelector(".js-settings").dataset.dot));
  t.check("訊いているあいだは歯車の点", dot === "sync", dot);
  await page.evaluate(() => KN.sync.go());
  await tick();
  t.check("「送る」で消しが届く（印だけ・前の中身は残る）", room.rows("SELECT 1 FROM rec WHERE del = 1 AND body IS NOT NULL").length === 12
    && (await st()).out === 0);

  /* ---- 丸ごと入れ替えたら訊く ---- */
  const backup = await page.evaluate(() => KN.store.exportJSON());
  await page.evaluate(() => KN.store.addTodo({ title: "試験の入れ替え前の用事", due: "2026-11-12" }));
  await tick();
  const before = (await st()).out;
  await page.evaluate((text) => KN.store.importBackup(text), backup);
  await tick();
  s = await st();
  /* n：消えた一件と、入れ替えで並び（order）が詰め直された分。 */
  t.check("復元のあとは送る前に訊く", before === 0 && s.ask && s.ask.kind === "bulk" && s.ask.n >= 1, JSON.stringify(s.ask));
  await page.evaluate(() => KN.sync.go());
  await tick();
  t.check("「送る」で届く", !(await st()).ask && (await st()).out === 0);

  /* ---- 部屋から取りこむ（段4の②）。ほかの端末の代わりに、iPhone の鍵と札で部屋の品物を書く ---- */
  const other = (edits, shelf = "items") => page.evaluate(async ([host, edits, shelf]) => {
    const m = await new Promise((ok) => { const q = indexedDB.open("kaimono-note-sync"); q.onsuccess = () => { const g = q.result.transaction("meta").objectStore("meta").getAll(); g.onsuccess = () => { q.result.close(); ok(Object.fromEntries(g.result.map((r) => [r.k, r.v]))); }; }; });
    const enc = new TextEncoder(), un = (x) => Uint8Array.from(atob(x.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const b64 = (u) => btoa(String.fromCharCode(...u)), b64u = (u) => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const ikm = await crypto.subtle.importKey("raw", un(m.key), "HKDF", false, ["deriveKey"]);
    const d = (info, alg, use) => crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode("kurashi-sync"), info: enc.encode(info) }, ikm, alg, false, use);
    const body = await d("body", { name: "AES-GCM", length: 256 }, ["encrypt"]), name = await d("name", { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign"]);
    const h = async (x) => b64u(new Uint8Array(await crypto.subtle.sign("HMAC", name, enc.encode(x))));
    const auth = { Authorization: `Bearer ${m.token}`, "Content-Type": "application/json" };
    const pulled = (await (await fetch(`${host}/pull?since=0&limit=1000`, { headers: auth })).json()).items;
    const changes = [];
    for (const [id, rec] of edits) {
      const sh = await h("s\n" + shelf), ih = await h("i\n" + shelf + "\nid:" + id);
      const cur = pulled.filter((x) => x.shelf === sh && x.item === ih).pop();
      const c = { op: b64u(crypto.getRandomValues(new Uint8Array(12))), shelf: sh, item: ih, base: cur ? cur.ver : 0 };
      if (rec === null) c.del = true;
      else {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(sh + "." + ih) }, body, enc.encode(JSON.stringify({ s: shelf, i: "id:" + id, d: rec }))));
        const o = new Uint8Array(13 + ct.length); o[0] = 1; o.set(iv, 1); o.set(ct, 13); c.body = b64(o);
      }
      changes.push(c);
    }
    const r = await fetch(`${host}/push`, { method: "POST", headers: auth, body: JSON.stringify({ schema: 1, changes }) });
    return (await r.json()).results.every((x) => x.ok);
  }, [HOST, edits, shelf]);
  const items = () => page.evaluate(() => KN.store.get().items.map((x) => ({ ...x })));
  const itemOf = async (id) => (await items()).find((x) => x.id === id);
  const memo = (id, text) => page.evaluate(([i, v]) => KN.store.update((s2) => { s2.items.find((x) => x.id === i).memo = v; }), [id, text]);
  const pushN = () => calls.filter((c) => c === "POST /push").length;
  const [A, B, C, D] = await items();
  const wrote = await other([[A.id, { ...A, qty: 9 }]]);
  await tick();
  t.check("既定は切る：ほかの端末の版を当てない", wrote && (await itemOf(A.id)).qty === A.qty && !(await st()).take.length);
  await page.evaluate(() => KN.sync.takeFrom(["items"]));
  const k0 = calls.length;
  await tick();
  const sentN = calls.slice(k0).filter((c) => c.startsWith("{")).reduce((n, c) => n + JSON.parse(c).changes.length, 0);
  t.check("開ければ取りこむ・先に控え・送り返さない（送るのは取りこむ印の一件だけ）", (await itemOf(A.id)).qty === 9 && (await st()).out === 0 && sentN === 1
    && await page.evaluate(() => KN.backup.list().some((x) => x.reason === "部屋からの取りこみ前")));
  await memo(A.id, "試験のメモ");
  await other([[A.id, { ...A, qty: 3 }]]);
  await tick();
  let a1 = await itemOf(A.id);
  t.check("三方：iPhone の直しと部屋の直しを欄ごとに合わせて送る", a1.qty === 3 && a1.memo === "試験のメモ" && (await st()).out === 0, JSON.stringify(a1));

  /* 紙を開いているあいだは当てない。そのあいだの送りの 409 は上書きせず、閉じて取りこんでから。 */
  await page.evaluate(() => KN.ui.sheet({ title: "試験の紙", as: "dialog", content: document.createElement("div") }));
  await page.waitForFunction(() => KN.ui.sheetsOpen() > 0, null, { timeout: 3000 }).catch(() => {});
  await other([[B.id, { ...B, qty: 4 }]]);
  await memo(B.id, "紙のあいだのメモ");
  await tick();
  const b1 = await itemOf(B.id), w1 = (await st()).out;
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !KN.ui.sheetsOpen(), null, { timeout: 3000 }).catch(() => {});
  await tick();
  const b2 = await itemOf(B.id);
  t.check("紙のあいだは当てず、409 は待って、閉じてから合わせる", b1.qty === B.qty && w1 === 1 && b2.qty === 4 && b2.memo === "紙のあいだのメモ"
    && (await st()).out === 0, JSON.stringify([b1.qty, w1, b2]));

  /* 消すと直すは直すが勝つ。無い品物を指す一件は持ち越す。 */
  await memo(D.id, "残すメモ");
  const nai = { id: "t-nai", productId: "p-nai", qty: 1, memo: "", checked: false, fav: false, addedAt: "2026-11-28" };
  await other([[C.id, null], [D.id, null], [nai.id, nai]]);
  await tick();
  const its = await items();
  t.check("部屋で消した一件は消え、iPhone で直した一件は残る", !its.some((x) => x.id === C.id) && its.some((x) => x.id === D.id && x.memo === "残すメモ")
    && (await st()).out === 0);
  t.check("無い品物を指す一件は持ち越す", !its.some((x) => x.id === nai.id) && (await st()).held === 1);
  await page.evaluate(() => KN.store.update((s2) => { s2.products.push({ id: "p-nai", name: "試験の品物", categoryId: s2.categories[0].id, order: null, amount: null, unit: "", note: "", prices: [] }); }));
  await tick();
  t.check("品物が来れば次の回に当てる", !!(await itemOf(nai.id)) && (await st()).held === 0);

  /* 多く変わるなら訊く。 */
  await other(Array.from({ length: 25 }, (_, i) => [`t-m${i}`, { ...nai, id: `t-m${i}`, productId: A.productId, checked: true }]));
  await tick();
  s = await st();
  t.check("多く変わるなら止めて訊く（当てない・送らない）", s.ask && s.ask.kind === "room" && s.ask.n === 25 && !(await itemOf("t-m0")), JSON.stringify(s.ask));
  await page.evaluate(() => KN.sync.go());
  await tick();
  t.check("「取りこむ」で当たる", !(await st()).ask && (await items()).filter((x) => /^t-m/.test(x.id)).length === 25 && (await st()).out === 0);

  /* 同じ品物の未チェックは一つに寄せる（受け箱の putItem と同じ。足さずに、部屋の一件を消す）。 */
  /* 端末の入れ物を直に（k があれば base の一件を読む。無ければ照らした日を戻し、持ち越しを8日前にする）。 */
  const idb = (k) => page.evaluate((a) => new Promise((ok) => {
    const q = indexedDB.open("kaimono-note-sync");
    q.onsuccess = () => {
      const tx = q.result.transaction(["base", "meta"], "readwrite"), m = tx.objectStore("meta");
      let r = null;
      if (a) { const g = tx.objectStore("base").get(a); g.onsuccess = () => { r = g.result || null; }; } else {
        m.put({ k: "checkDay", v: "2000-01-01" });
        const g = m.get("held"); g.onsuccess = () => m.put({ k: "held", v: ((g.result || {}).v || []).map((x) => ({ ...x, at: Date.now() - 8 * 864e5 })) });
      }
      tx.oncomplete = () => { q.result.close(); ok(r); };
    };
  }), k);
  const E = (await items()).find((x) => !x.checked && x.productId);
  await other([["t-dup", { ...nai, id: "t-dup", productId: E.productId }]]);
  await tick();
  await tick();
  const dupBase = await idb("items\nid:t-dup");
  t.check("同じ品物の未チェックは一つに寄せる（部屋の一件も消す）", !(await itemOf("t-dup")) && (await st()).out === 0
    && (await items()).filter((x) => x.productId === E.productId && !x.checked).length === 1 && !!dupBase && dupBase.json === null, JSON.stringify(dupBase));

  /* 品物の無い一件（held）に iPhone の送り待ちが付いても、照らすは回る。7日を越えたら点、「捨てる」で iPhone の版へ。 */
  await page.evaluate(() => KN.store.update((s2) => {
    s2.products.push({ id: "p-f", name: "試験の消す品物", categoryId: s2.categories[0].id, order: null, amount: null, unit: "", note: "", prices: [] });
    s2.items.push({ id: "t-f", productId: "p-f", qty: 1, memo: "", checked: false, fav: false, addedAt: "2026-11-28" });
  }));
  await tick();
  const F = await itemOf("t-f");
  await other([["t-f", { ...F, memo: "ほかの端末で直した" }]]);
  await page.evaluate(() => KN.store.update((s2) => { s2.items = s2.items.filter((x) => x.id !== "t-f"); s2.products = s2.products.filter((x) => x.id !== "p-f"); }));
  await tick();
  await tick();
  const c0 = (await st()).checks.length;
  await idb();
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.sync && KN.sync.status().lock);
  await tick();
  s = await st();
  const lastC = s.checks[s.checks.length - 1] || {};
  t.check("品物の無い一件に送り待ちが付いても照らす（ずれに数えない）", s.held === 1 && s.out === 1 && s.checks.length === c0 + 1
    && lastC.miss === 0 && !lastC.extra, JSON.stringify([s.held, s.out, lastC]));
  t.check("品物の無い一件が7日を越えたら歯車の点", s.trouble === "held", String(s.trouble));
  await page.evaluate(() => KN.sync.drop());
  await tick();
  s = await st();
  const fBase = await idb("items\nid:t-f");
  t.check("「捨てる」で iPhone の版へ（部屋の一件も消す）", !s.trouble && !s.held && !s.out && !(await itemOf("t-f")) && fBase && fBase.json === null,
    JSON.stringify([s.trouble, s.held, s.out, fBase && fBase.json]));

  /* ---- 読む側（段3）：写しの端末（二つ目の窓） ---- */
  const LATEST = "/kurashi-latest.json";
  await page.evaluate(() => KN.store.addTodo({ title: "試験の読む用事", due: "2026-11-12" }));
  await tick();
  const latest = await page.evaluate(() => KN.store.exportJSON());
  files.set(LATEST, latest);
  const pc = await page.evaluate(() => KN.sync.pair());
  t.check("二台めの合言葉を出せる（つないだ端末で）", typeof pc === "string" && pc.length === 10, String(pc));
  const sockets = [];
  const R = await open({
    viewport: { width: 1280, height: 860 },
    before: async (ctx) => {
      await fakeDropbox(ctx, files, uploads);
      await noRelay(ctx);
      await ctx.route(`${HOST}/**`, roomRoute(readerCalls));
      await ctx.routeWebSocket(/\/ws$/, (ws) => { sockets.push(ws); ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
      await ctx.addInitScript(() => {
        if (sessionStorage.getItem("__seeded")) return;
        sessionStorage.setItem("__seeded", "1");
        localStorage.setItem("kaimono-note-dropbox", JSON.stringify({ appKey: "k", refresh: "r", access: "a", expires: Date.now() + 864e5 }));
      });
    },
  });
  const rp = R.page;
  /* 端末の前からの記録（写しにしても触れずに残る）。 */
  await rp.evaluate(() => { KN.store.addTodo({ title: "この端末の前からの用事", due: "2026-11-09" }); KN.store.saveNow(); });
  const own = await rp.evaluate(() => localStorage.getItem("kaimono-note-v2"));
  await rp.evaluate(() => localStorage.setItem("kn-replica", JSON.stringify({ on: true })));
  await rp.reload();
  await rp.waitForFunction(() => window.KN && KN.replica && KN.replica.on() && KN.store.get().todos.some((x) => x.title === "試験の読む用事")
    && KN.sync && KN.sync.status().phase === "on");
  const rs = () => rp.evaluate(() => KN.sync.status());
  t.check("写しの端末は読む側（送らない）", (await rs()).reader && !(await rs()).joined);
  const jr = await rp.evaluate(([h, c]) => KN.sync.join(h, c).then(() => "ok", (e) => e.message), [HOST, pc]);
  t.check("二台めの合言葉でつなぐ", jr === "ok" && (await rs()).joined, jr);
  await rp.waitForTimeout(300);
  t.check("つないでも出どころは切ったまま（部屋を読まない）", !readerCalls.some((c) => c.startsWith("GET /pull"))
    && !(await rp.evaluate(() => KN.replica.from().room)), readerCalls.join(","));

  /* iPhone が直す（Dropbox の控えはまだ前のまま）。 */
  await page.evaluate(() => {
    const t2 = KN.store.get().todos.find((x) => x.title === "試験の読む用事");
    KN.store.updateTodo(t2.id, { title: "試験の読む用事を部屋で" });
  });
  await tick();
  files.set(LATEST, latest);
  /* 字の形をそろえて比べる（欄の順は reconcile が変える）。 */
  const view = (pg) => pg.evaluate(() => {
    const c = (v) => (v && typeof v === "object" ? (Array.isArray(v) ? "[" + v.map(c).join(",") + "]"
      : "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + c(v[k])).join(",") + "}") : JSON.stringify(v));
    const out = [];
    KN.sync.shelvesOf(KN.store.get()).forEach((m, sh) => m.forEach((v, k) => out.push(sh + "|" + k + "|" + c(v))));
    return { all: out.sort().join("\n"), todos: KN.store.get().todos.map((x) => x.id).join(","), items: KN.store.get().items.map((x) => x.id).join(",") };
  });
  await rp.evaluate(() => KN.replica.setFrom(true));
  const a = await view(page), b = await view(rp);
  t.check("入れると部屋から取る（Dropbox にまだ無い直しが見える）", await rp.evaluate(() => KN.replica.from().room
    && KN.store.get().todos.some((x) => x.title === "試験の読む用事を部屋で")));
  t.check("部屋から見せた中身は iPhone の記録と同じ（並びも）", a.all === b.all && a.todos === b.todos && a.items === b.items,
    a.all === b.all ? "並び" : "中身");
  t.check("写しのあいだ、前からの記録に触れない", own === await rp.evaluate(() => localStorage.getItem("kaimono-note-v2")));

  /* 知らせで続きだけ取る。 */
  await rp.waitForFunction(() => true);
  const seq0 = (await rs()).seq;
  t.check("開いているあいだは知らせを受ける（WebSocket）", sockets.length >= 1, String(sockets.length));
  await page.evaluate(() => KN.store.addTodo({ title: "試験の知らせの用事", due: "2026-11-13" }));
  await tick();
  const head1 = Number(room.rows("SELECT v FROM meta WHERE k='head'")[0].v);
  sockets[sockets.length - 1].send(JSON.stringify({ head: head1 }));
  await rp.waitForFunction(() => KN.store.get().todos.some((x) => x.title === "試験の知らせの用事"), null, { timeout: 5000 }).catch(() => {});
  const lastPull = readerCalls.filter((c) => c.startsWith("GET /pull")).pop() || "";
  t.check("知らせで続きだけ取る（読んだ番号の続き）", await rp.evaluate(() => KN.store.get().todos.some((x) => x.title === "試験の知らせの用事"))
    && lastPull.includes(`since=${seq0}&`) && seq0 > 0 && (await rs()).seq === head1, `${lastPull} seq0=${seq0}`);

  /* 紙を開いているあいだは当てない。 */
  await rp.evaluate(() => KN.app.showScreen("todo"));
  await rp.waitForTimeout(300);
  await rp.evaluate(() => { KN.deskInbox.addTodo(); });
  await rp.waitForFunction(() => KN.ui.sheetsOpen() > 0, null, { timeout: 3000 }).catch(() => {});
  const sheet = await rp.evaluate(() => KN.ui.sheetsOpen());
  await page.evaluate(() => KN.store.addTodo({ title: "試験の紙のあいだの用事", due: "2026-11-14" }));
  await tick();
  sockets[sockets.length - 1].send(JSON.stringify({ head: head1 + 50 }));
  await rp.waitForTimeout(1200);
  const during = await rp.evaluate(() => KN.store.get().todos.some((x) => x.title === "試験の紙のあいだの用事"));
  await rp.keyboard.press("Escape");
  await rp.waitForFunction(() => !KN.ui.sheetsOpen(), null, { timeout: 3000 }).catch(() => {});
  const after = await rp.waitForFunction(() => KN.store.get().todos.some((x) => x.title === "試験の紙のあいだの用事"), null, { timeout: 20000 })
    .then(() => true, () => false);
  t.check("紙を開いているあいだは当てず、閉じてから当てる", sheet > 0 && !during && after, `sheet=${sheet} during=${during} after=${after}`);

  /* 作り直された部屋（ahead）→ Dropbox の写しへ黙って戻り、次は頭から読む。 */
  await rp.evaluate(() => new Promise((ok) => {
    const q = indexedDB.open("kaimono-note-sync");
    q.onsuccess = () => { const tx = q.result.transaction("meta", "readwrite"); tx.objectStore("meta").put({ k: "seq", v: 999999 }); tx.oncomplete = () => { q.result.close(); ok(); }; };
  }));
  await rp.evaluate(() => KN.replica.room());
  t.check("作り直された部屋（ahead）は Dropbox の写しへ黙って戻る", await rp.evaluate(() => !KN.replica.from().room
    && KN.store.get().todos.some((x) => x.title === "試験の読む用事") && !KN.store.get().todos.some((x) => x.title === "試験の読む用事を部屋で")
    && document.querySelector(".js-settings").dataset.dot !== "sync"));
  await rp.evaluate(() => KN.replica.room());
  t.check("次は頭から読み直して部屋へ", await rp.evaluate(() => KN.replica.from().room
    && KN.store.get().todos.some((x) => x.title === "試験の紙のあいだの用事")));

  /* 鍵が無い → 黙って戻る。 */
  const key = files.get("/sync-key.json");
  files.delete("/sync-key.json");
  await rp.evaluate(() => new Promise((ok) => {
    const q = indexedDB.open("kaimono-note-sync");
    q.onsuccess = () => { const tx = q.result.transaction("meta", "readwrite"); tx.objectStore("meta").delete("key"); tx.oncomplete = () => { q.result.close(); ok(); }; };
  }));
  await rp.reload();
  await rp.waitForFunction(() => window.KN && KN.sync && KN.sync.status().phase === "on" && KN.store.get().todos.length > 0);
  await rp.waitForTimeout(800);
  t.check("鍵が無ければ Dropbox の写しのまま（点も出さない）", await rp.evaluate(() => KN.replica.from().want && !KN.replica.from().room
    && !KN.store.get().todos.some((x) => x.title === "試験の読む用事を部屋で") && document.querySelector(".js-settings").dataset.dot !== "sync"));
  files.set("/sync-key.json", key);
  await rp.evaluate(() => KN.replica.room());
  t.check("鍵が戻れば部屋から", await rp.evaluate(() => KN.replica.from().room));

  /* ---- 書く（段4の③）：写しの端末が items を部屋へ。iPhone は取りこむを開けたまま ---- */
  const isPush = (c) => /^POST \/push/.test(c);
  t.check("読む側は印が無ければ部屋へ送らない", !readerCalls.some(isPush));
  const rItem = (id) => rp.evaluate((i) => KN.store.get().items.find((x) => x.id === i), id);
  const rSet = (id, k, v) => rp.evaluate(([i, kk, vv]) => KN.store.update((s2) => { s2.items.find((x) => x.id === i)[kk] = vv; }), [id, k, v]);
  const rNow = () => rp.evaluate(() => KN.sync.now());
  await rp.evaluate(() => KN.sync.writeTo(["items"]));
  await rSet(A.id, "qty", 7);
  const shown7 = (await rItem(A.id)).qty === 7;
  await rNow();
  await tick();
  t.check("印を開ければ品の直しは部屋へ（すぐ重ねて見せ、iPhone が取りこむ）", shown7 && readerCalls.some(isPush) && (await rs()).out === 0
    && (await itemOf(A.id)).qty === 7, JSON.stringify([shown7, (await rs()).out, (await itemOf(A.id)).qty]));
  await memo(A.id, "iPhone のメモ");
  await tick();
  await rSet(A.id, "fav", !A.fav);
  await rNow();
  await tick();
  await rp.evaluate(() => KN.replica.room());
  const a2 = await itemOf(A.id), r2 = await rItem(A.id);
  t.check("409 は部屋の版と三方で送り直す（両方の直しが残る）", [a2, r2].every((x) => x.memo === "iPhone のメモ" && x.fav === !A.fav && x.qty === 7)
    && (await rs()).out === 0, JSON.stringify([a2, r2]));
  /* 消す：iPhone で消せば写しから消え、写しで消せば iPhone から消える。 */
  await page.evaluate(() => KN.store.update((s2) => { s2.items = s2.items.filter((x) => x.id !== "t-m2"); }));
  await tick();
  await rp.evaluate(() => KN.replica.room());
  t.check("iPhone で消した品は写しからも消える", !(await rItem("t-m2")), JSON.stringify(await rItem("t-m2")));
  await rp.evaluate(() => KN.store.update((s2) => { s2.items = s2.items.filter((x) => x.id !== "t-m1"); }));
  const gone1 = !(await rItem("t-m1"));
  await rNow();
  await tick();
  await rp.evaluate(() => KN.replica.room());
  t.check("写しで消した品は消えたまま、iPhone からも消える", gone1 && !(await rItem("t-m1")) && !(await itemOf("t-m1")) && (await rs()).out === 0,
    JSON.stringify([gone1, !!(await rItem("t-m1")), !!(await itemOf("t-m1")), (await rs()).out]));
  stopPush = true;
  await rSet(B.id, "memo", "写しのメモ");
  await rNow();
  const out1 = (await rs()).out, off = await rp.evaluate(() => KN.sync.writeTo([]));
  const held = await rp.evaluate(() => JSON.parse(localStorage.getItem("kn-desk-held") || "[]"));
  stopPush = false;
  t.check("印を切れば送り待ちを依頼に作り直す（見え方はそのまま）", out1 === 1 && off === true && (await rs()).out === 0
    && held.some((h) => h.o.kind === "shop" && h.o.shop.ops.some((op) => op.id === B.id && op.set && op.set.memo === "写しのメモ"))
    && (await rItem(B.id)).memo === "写しのメモ", JSON.stringify([out1, off, held.length]));

  /* 紙を開いたまま（見えている版が部屋より古い）直しても、触れていない欄は戻さない。 */
  await rp.evaluate(() => KN.sync.writeTo(["items"]));
  const q5 = D.qty + 10;
  await page.evaluate(([i, q]) => KN.store.update((s2) => { s2.items.find((x) => x.id === i).qty = q; }), [D.id, q5]);
  await tick();
  await rp.evaluate(() => KN.ui.sheet({ title: "試験の紙", as: "dialog", content: document.createElement("div") }));
  await rp.waitForFunction(() => KN.ui.sheetsOpen() > 0, null, { timeout: 3000 }).catch(() => {});
  await rp.evaluate(() => KN.replica.room());
  const q0 = (await rItem(D.id)).qty;
  await rSet(D.id, "memo", "紙の下のメモ");
  await rp.keyboard.press("Escape");
  await rp.waitForFunction(() => !KN.ui.sheetsOpen(), null, { timeout: 3000 }).catch(() => {});
  await rNow();
  await tick();
  const d1 = await itemOf(D.id);
  t.check("見えている版が古くても、触れていない欄は戻さない", q0 !== q5 && d1.qty === q5 && d1.memo === "紙の下のメモ" && (await rs()).out === 0,
    JSON.stringify([q0, d1.qty, d1.memo]));

  /* 送るあいだに読んでも、そのあいだの直しは届く（送るのは読む鍵の中で）。 */
  slowPush = 1500;
  await rSet(D.id, "memo", "送るあいだの一");
  const sending = rp.evaluate(() => KN.sync.now());
  await rp.waitForTimeout(300);
  const reading = rp.evaluate(() => KN.replica.room());
  await rp.waitForTimeout(300);
  await rSet(D.id, "memo", "送るあいだの二");
  await sending;
  await reading;
  slowPush = 0;
  await rNow();
  await tick();
  t.check("送るあいだに読んでも、そのあいだの直しは届く", (await itemOf(D.id)).memo === "送るあいだの二" && (await rs()).out === 0,
    JSON.stringify([(await itemOf(D.id)).memo, (await rs()).out]));

  /* 読む（load）のあいだに直しても消えない：記憶の送り待ちを IDB の古い写しで置き換えず、次の直しも前の直しを上書きしない。 */
  stopPush = true;
  await rp.evaluate((i) => new Promise((ok) => {
    const tx0 = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (names, mode) {
      const t2 = tx0.apply(this, arguments);
      if (Array.isArray(names) && names.length === 3 && mode === "readonly") {
        IDBDatabase.prototype.transaction = tx0;
        KN.store.update((s2) => { s2.items.find((x) => x.id === i).memo = "読むあいだのメモ"; });
      }
      return t2;
    };
    KN.replica.room().then(ok, ok);
  }), D.id);
  const o4 = (await rs()).out, m4 = (await rItem(D.id)).memo, q4 = (await rItem(D.id)).qty + 1;
  await rSet(D.id, "qty", q4);
  stopPush = false;
  await rNow();
  await tick();
  const d4 = await itemOf(D.id);
  t.check("読むあいだに直しても消えない（次の直しで上書きしない）", o4 === 1 && m4 === "読むあいだのメモ" && d4.memo === "読むあいだのメモ"
    && d4.qty === q4 && (await rs()).out === 0, JSON.stringify([o4, m4, d4.memo, d4.qty, q4]));

  /* iPhone が取りこまないあいだは部屋へ書かない（印が部屋に無い：口を出さない・送り待ちは依頼へ）。 */
  t.check("iPhone が取りこむ印は部屋に置かれ、写しの端末に見える", ((await rs()).writable || []).includes("items"), JSON.stringify((await rs()).writable));
  stopPush = true;
  await rSet(D.id, "memo", "印の消える前");
  await rNow();
  stopPush = false;
  const out3 = (await rs()).out;
  await page.evaluate(() => KN.sync.takeFrom([]));
  await tick();
  await rp.evaluate(() => KN.replica.room());
  await rSet(D.id, "fav", !D.fav);
  const held3 = await rp.evaluate(() => JSON.parse(localStorage.getItem("kn-desk-held") || "[]"));
  s = await rs();
  t.check("印が消えれば部屋へ書かず、送り待ちは依頼に作り直す", out3 === 1 && !s.writable.includes("items") && !s.write.length && !s.out
    && held3.some((h) => h.o.kind === "shop" && h.o.shop.ops.some((op) => op.id === D.id && op.set && op.set.memo === "印の消える前"))
    && held3.some((h) => h.o.kind === "shop" && h.o.shop.ops.some((op) => op.id === D.id && op.set && op.set.fav === !D.fav)), JSON.stringify([out3, s.writable, s.write, s.out]));
  await page.evaluate(() => KN.sync.takeFrom(["items"]));
  await tick();
  await rp.evaluate(() => KN.replica.room());

  /* ---- 書く（段4・やること）：写しの端末が todos を部屋へ・iPhone が取りこむ。id は t-td* ---- */
  const dayOf = (n) => page.evaluate((k) => KN.util.shiftDay(KN.util.todayKey(), k), n);
  const [Dm1, D0, D1, D2] = [await dayOf(-1), await dayOf(0), await dayOf(1), await dayOf(2)];
  const td = (pg, id) => pg.evaluate((i) => { const x = KN.store.get().todos.find((y) => y.id === i); return x ? JSON.parse(JSON.stringify(x)) : null; }, id);
  const tdSet = (pg, id, p) => pg.evaluate(([i, q]) => KN.store.update((s2) => { Object.assign(s2.todos.find((x) => x.id === i), q); }), [id, p]);
  const tdMany = (pg, map) => pg.evaluate((mp) => KN.store.update((s2) => { Object.keys(mp).forEach((i) => Object.assign(s2.todos.find((x) => x.id === i), mp[i])); }), map);
  const trOf = (pg, title) => pg.evaluate((tt) => KN.store.get().todos.filter((x) => x.trace && x.title === tt).map((x) => x.due).sort().join(","), title);
  const rRead = () => rp.evaluate(() => KN.replica.room());
  const heldN = () => rp.evaluate(() => JSON.parse(localStorage.getItem("kn-desk-held") || "[]").length);
  const both = async (id, k) => [(await td(page, id) || {})[k], (await td(rp, id) || {})[k]];
  const outs = async () => [(await rs()).out, (await st()).out];
  await page.evaluate(([d0, d1]) => KN.store.update((s2) => {
    const mk = (id, o) => Object.assign(KN.store.buildTodo(o), { id }), memo = "一行め\n二行め\n三行め";
    s2.todos.push(
      mk("t-td1", { title: "試験の済ませる用事", due: d0 }), mk("t-td2", { title: "試験の題の用事", due: d0 }),
      mk("t-td3", { title: "試験のメモと旗の用事", due: d0 }), mk("t-td4", { title: "試験の日の用事", due: d1, time: "21:30" }),
      mk("t-td5", { title: "試験のしまう用事", due: d0 }), mk("t-td6", { title: "試験の消す用事", due: d0 }),
      mk("t-td7", { title: "試験の写しで消す用事", due: d0 }), mk("t-td8", { title: "試験のiPhoneで直す用事", due: d0 }),
      mk("t-td9", { title: "試験の毎日の用事", due: d0, repeat: "daily" }),
      mk("t-td10", { title: "試験の済ませてからの用事", due: d0, repeat: "after", repeatEvery: 3 }),
      mk("t-td11", { title: "試験のメモ一", due: d0, memo }), mk("t-td12", { title: "試験のメモ二", due: d0, memo }),
      mk("t-td13", { title: "試験のメモ三", due: d0, memo }), mk("t-td14", { title: "試験のメモ四", due: d0, memo }),
      mk("t-td15", { title: "試験の題のちがう所", due: d0 }), mk("t-td16", { title: "試験の題の同じ所", due: d0 }),
      mk("t-td17", { title: "試験の写しでできない用事", due: d0, repeat: "weekly" }),
      mk("t-td18", { title: "試験の切る前の用事", due: d0, repeat: "daily" }),
      Object.assign(mk("t-td19", { title: "試験の同じ題の水やり", due: d0, repeat: "daily" }), { createdAt: "2026-01-01" }),
      Object.assign(mk("t-td20", { title: "試験の同じ題の水やり", due: d0, repeat: "daily" }), { createdAt: "2026-02-01" }),
      mk("t-td21", { title: "試験の写しで押すくり返し", due: d0, repeat: "daily" }), mk("t-td22", { title: "試験の切って押すくり返し", due: d0, repeat: "daily" }));
  }), [D0, D1]);
  await page.evaluate(() => KN.sync.takeFrom(["items", "todos"]));
  await tick();
  await rRead();
  t.check("iPhone がやることも取りこむ印が写しに見える", ((await rs()).writable || []).includes("todos") && !!(await td(rp, "t-td18")), JSON.stringify((await rs()).writable));
  await rp.evaluate(() => KN.sync.writeTo(["items", "todos"]));

  /* 済み・題・メモ・旗・日・しまう・単発の消す：すぐ重なり、依頼にせず部屋へ、iPhone が取りこむ。 */
  const h1 = await heldN();
  await rp.evaluate((d2) => {
    const S = KN.store;
    S.toggleTodo("t-td1");
    S.updateTodo("t-td2", { title: "試験の題を写しで" });
    S.update((s2) => { s2.todos.find((x) => x.id === "t-td3").memo = "写しのメモ"; });
    S.update((s2) => { s2.todos.find((x) => x.id === "t-td3").flagged = true; });
    S.updateTodo("t-td4", { due: d2 });
    S.archiveTodo("t-td5", true);
    S.removeTodo("t-td6");
  }, D2);
  const look1 = (pg) => pg.evaluate(() => {
    const g = (i) => KN.store.get().todos.find((x) => x.id === i) || {};
    return JSON.stringify([g("t-td1").done, g("t-td2").title, g("t-td3").memo, g("t-td3").flagged, g("t-td4").due, g("t-td5").archived, !g("t-td6").id]);
  });
  const v1 = await look1(rp), o1 = (await rs()).out;
  await rNow();
  await tick();
  t.check("写しで済み・題・メモ・旗・日・しまう・単発の消す：すぐ重なり、依頼にせず部屋へ、iPhone が取りこむ",
    v1 === JSON.stringify([true, "試験の題を写しで", "写しのメモ", true, D2, true, true]) && await look1(page) === v1 && o1 > 0
    && (await heldN()) === h1 && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([v1, await look1(page), o1, await outs()]));
  const bellOcc = await page.evaluate(() => KN.bell.plan().filter((x) => x.id === "t-td4").map((x) => x.occ).join(","));
  t.check("写しで日を動かせば、iPhone が中継所へ送る列も新しい日", bellOcc.includes(D2) && !bellOcc.includes(D1), bellOcc);

  /* 届けたあと読み直さずに別の直し：届いた直しは、部屋の写しが追いつくまで重ねたまま（品物も）。 */
  await rSet(D.id, "memo", "届いた品のメモ");
  await rNow();
  await rp.evaluate(() => KN.store.updateTodo("t-td3", { memo: "写しのメモ\n届いたあと" }));
  const v1b = await look1(rp), m1b = (await rItem(D.id)).memo;
  t.check("届けたあと読み直さずに別の直し：届いた直しは見えたまま（やること・品物）",
    v1b === JSON.stringify([true, "試験の題を写しで", "写しのメモ\n届いたあと", true, D2, true, true]) && m1b === "届いた品のメモ", JSON.stringify([v1b, m1b]));

  /* 写しの画面のくり返しの ✓：やることを部屋へ書くあいだは押せて部屋へ（切れば薄く「iPhoneで操作できます」。下の「印を切る」）。 */
  const rck = (title) => rp.locator(`#screen-todo .check.is-repeat[aria-label^="${title} "]`).first();
  const rOp = (title) => rck(title).evaluate((el) => getComputedStyle(el).opacity).catch(() => "none");
  await rp.evaluate(() => KN.app.showScreen("todo"));
  await rp.waitForTimeout(500);
  const op21 = await rOp("試験の写しで押すくり返し");
  await rck("試験の写しで押すくり返し").click().catch(() => {});
  await rp.waitForTimeout(800);
  const d21 = (await td(rp, "t-td21") || {}).due;
  await rNow();
  await tick();
  t.check("やることを部屋へ書くあいだ、写しの画面でくり返しの ✓ を押せて部屋へ・iPhone が取りこむ", op21 === "1" && d21 === D1
    && JSON.stringify(await both("t-td21", "due")) === JSON.stringify([D1, D1]) && await trOf(page, "試験の写しで押すくり返し") === D0, JSON.stringify([op21, d21, await both("t-td21", "due")]));

  /* 消すと直す：直したほうが残る（写しで消す → iPhone が取りこむ前に直す／iPhone で直す → 前の版を見た写しで消す＝409）。 */
  await rp.evaluate(() => KN.store.removeTodo("t-td7"));
  await rNow();
  await tdSet(page, "t-td7", { memo: "iPhone で直した" });
  await tick();
  await tdSet(page, "t-td8", { memo: "iPhone で先に直した" });
  await tick();
  await rp.evaluate(() => KN.store.removeTodo("t-td8"));
  await rNow();
  await tick();
  await rRead();
  const d7 = await both("t-td7", "memo"), d8 = await both("t-td8", "memo");
  t.check("写しで消す・iPhone で直す（逆も）：直したほうが残る", d7.every((x) => x === "iPhone で直した") && d8.every((x) => x === "iPhone で先に直した")
    && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([d7, d8, await outs()]));

  /* くり返しを二台で同じ回に済ませる：iPhone は取りこむ前に（通知の紙で済ませたのと同じ）／写しは前の回のまま（409）。 */
  const T9 = "試験の毎日の用事";
  await rp.evaluate(() => KN.store.toggleTodo("t-td9"));
  const r9 = await td(rp, "t-td9");
  await rNow();
  await page.evaluate(() => KN.store.toggleTodo("t-td9"));
  await tick();
  await tick();
  await rRead();
  const a9 = [await trOf(page, T9), await trOf(rp, T9), ...(await both("t-td9", "due"))];
  t.check("くり返しを二台で同じ回に（iPhone は取りこむ前に済ませる）：跡は一つ・due は一回ぶん・部屋の跡も消える",
    a9[0] === D0 && a9[1] === D0 && a9[2] === r9.due && a9[3] === r9.due && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([a9, r9.due, await outs()]));
  await page.evaluate(() => KN.store.toggleTodo("t-td9"));
  await tick();
  const i9 = await td(page, "t-td9");
  await rp.evaluate(() => KN.store.toggleTodo("t-td9"));
  await rNow();
  await tick();
  await tick();
  await rRead();
  const b9 = [await trOf(page, T9), await trOf(rp, T9), ...(await both("t-td9", "due"))];
  t.check("くり返しを二台で同じ回に（写しは前の版を見て済ませる＝409）：跡は一つ・due は一回ぶん",
    b9[0].split(",").length === 2 && b9[0] === b9[1] && b9[2] === i9.due && b9[3] === i9.due && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([b9, i9.due, await outs()]));
  /* 写しは古い回、iPhone は先の回まで。 */
  await page.evaluate(() => { KN.store.toggleTodo("t-td9"); KN.store.toggleTodo("t-td9"); });
  await tick();
  const i9b = await td(page, "t-td9");
  await rp.evaluate(() => KN.store.toggleTodo("t-td9"));
  const r9b = await td(rp, "t-td9");
  await rNow();
  await tick();
  await tick();
  await rRead();
  const c9 = [await trOf(page, T9), await trOf(rp, T9), ...(await both("t-td9", "due"))], c9l = c9[0].split(",");
  t.check("写しは古い回・iPhone は先の回まで：due は遅いほう・跡は回の日ごと", r9b.due < i9b.due && c9[2] === i9b.due && c9[3] === i9b.due
    && c9l.length === 4 && new Set(c9l).size === 4 && c9[0] === c9[1] && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([c9, r9b.due, i9b.due]));
  /* 「済ませてから3日」を違う日に：iPhone は昨日（跡は昨日・次は昨日から3日）、写しは今日（跡は今日・次は今日から3日）。 */
  const T10 = "試験の済ませてからの用事";
  await page.evaluate((dm1) => KN.store.update((s2) => {
    const o = s2.todos.find((x) => x.id === "t-td10");
    s2.todos.push({ ...o, id: "t-td10a", due: dm1, repeat: null, repeatEvery: null, done: true, doneAt: dm1, trace: true });
    o.due = KN.util.shiftDay(dm1, 3);
  }), Dm1);
  await tick();
  await rp.evaluate(() => KN.store.toggleTodo("t-td10"));
  const r10 = await td(rp, "t-td10");
  await rNow();
  await tick();
  await tick();
  await rRead();
  const a10 = [await trOf(page, T10), await trOf(rp, T10), ...(await both("t-td10", "due"))];
  t.check("「済ませてから◯日」を違う日に：due は遅いほう・跡は回の日ごと", r10.due > D1 && a10[2] === r10.due && a10[3] === r10.due
    && a10[0] === `${Dm1},${D0}` && a10[1] === a10[0] && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([a10, r10.due]));

  /* 同じ題・区分のくり返し二つを、写しと iPhone が同じ日に一つずつ：跡は寄せずに二つ（元から写る作った日で見分ける）。 */
  const T19 = "試験の同じ題の水やり";
  await rp.evaluate(() => KN.store.toggleTodo("t-td19"));
  await rNow();
  await page.evaluate(() => KN.store.toggleTodo("t-td20"));
  await tick();
  await tick();
  await rRead();
  const a19 = [await trOf(page, T19), await trOf(rp, T19)];
  t.check("同じ題・区分のくり返し二つを別の端末で同じ日に済ませても、跡は二つ", a19[0] === `${D0},${D0}` && a19[1] === a19[0]
    && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([a19, await outs()]));

  /* 文の三方。iPhone の取りこみ：写しが先に送り、iPhone が取りこむ前に直す。 */
  await tdMany(rp, { "t-td11": { memo: "一行めを写しで\n二行め\n三行め" }, "t-td12": { memo: "一行め\n二行めを写しで\n三行め" },
    "t-td15": { title: "新しい試験の題のちがう所" }, "t-td16": { title: "試験の題の同じところ" } });
  await rNow();
  await tdMany(page, { "t-td11": { memo: "一行め\n二行め\n三行めをiPhoneで" }, "t-td12": { memo: "一行め\n二行めをiPhoneで\n三行め" },
    "t-td15": { title: "試験の題のちがう所を急ぐ" }, "t-td16": { title: "試験の題の同じ場所" } });
  await tick();
  await rRead();
  const p11 = [...(await both("t-td11", "memo")), ...(await both("t-td12", "memo"))], p15 = [...(await both("t-td15", "title")), ...(await both("t-td16", "title"))];
  t.check("メモの違う行・同じ行（iPhone の取りこみ）：両方の行が入る／部屋の行の下に自分の行", p11[0] === "一行めを写しで\n二行め\n三行めをiPhoneで" && p11[1] === p11[0]
    && p11[2] === "一行め\n二行めを写しで\n二行めをiPhoneで\n三行め" && p11[3] === p11[2], JSON.stringify(p11));
  t.check("題の違う所・同じ所：両方入る／部屋（先に着いたほう）", p15[0] === "新しい試験の題のちがう所を急ぐ" && p15[1] === p15[0]
    && p15[2] === "試験の題の同じところ" && p15[3] === p15[2], JSON.stringify(p15));
  /* 写しの 409：iPhone が先に送り、前の版を見た写しが直す。 */
  await tdMany(page, { "t-td13": { memo: "一行めをiPhoneで\n二行め\n三行め" }, "t-td14": { memo: "一行めをiPhoneで\n二行め\n三行め" } });
  await tick();
  await tdMany(rp, { "t-td13": { memo: "一行め\n二行め\n三行めを写しで" }, "t-td14": { memo: "一行めを写しで\n二行め\n三行め" } });
  await rNow();
  await tick();
  await rRead();
  const p13 = [...(await both("t-td13", "memo")), ...(await both("t-td14", "memo"))];
  t.check("メモの違う行・同じ行（写しの 409）：両方の行が入る／部屋の行の下に自分の行", p13[0] === "一行めをiPhoneで\n二行め\n三行めを写しで" && p13[1] === p13[0]
    && p13[2] === "一行めをiPhoneで\n一行めを写しで\n二行め\n三行め" && p13[3] === p13[2] && JSON.stringify(await outs()) === "[0,0]", JSON.stringify([p13, await outs()]));

  /* 足す・くり返しの消す・手順・時刻・くり返しの題は部屋へ書かない（受け箱の依頼にもならない＝「iPhoneで操作できます」のまま）。 */
  const shape = () => rp.evaluate(() => KN.store.get().todos.map((x) => [x.id, x.title, x.due, x.time, (x.subs || []).length].join("|")).join("\n"));
  const s8 = await shape(), h8 = await heldN();
  await rp.evaluate(() => {
    const S = KN.store;
    S.addTodo({ title: "試験の写しで足す用事", due: KN.util.todayKey() });
    S.removeTodo("t-td17");
    S.update((s2) => { const x = s2.todos.find((y) => y.id === "t-td17"); if (x) x.subs = [{ id: "t-tds", title: "試験の手順", done: false }]; });
    S.updateTodo("t-td17", { title: "試験のくり返しの題を写しで" });
    S.updateTodo("t-td1", { time: "08:00" });
  });
  t.check("足す・くり返しの消す・手順・時刻・くり返しの題は部屋へ書かない（依頼にもしない）", (await rs()).out === 0 && (await heldN()) === h8 && s8 === await shape());

  /* 印を切る：くり返しの済みが送り待ちなら届くまで切れない。届けば切れて、残りの直しは依頼に作り直す。 */
  stopPush = true;
  await rp.evaluate(() => KN.store.toggleTodo("t-td18"));
  await rNow();
  const o9 = (await rs()).out, off9 = await rp.evaluate(() => KN.sync.writeTo(["items"])), w9 = (await rs()).write;
  stopPush = false;
  await rNow();
  const o9b = (await rs()).out;
  stopPush = true;
  await rp.evaluate(() => KN.store.updateTodo("t-td2", { title: "試験の切る前の題" }));
  await rNow();
  const off9b = await rp.evaluate(() => KN.sync.writeTo(["items"]));
  const held9 = await rp.evaluate(() => JSON.parse(localStorage.getItem("kn-desk-held") || "[]"));
  stopPush = false;
  const op22 = await rOp("試験の切って押すくり返し");
  await rck("試験の切って押すくり返し").click().catch(() => {});
  await rp.waitForTimeout(800);
  t.check("「部屋へ書く」を切れば、くり返しの ✓ は薄く押しても変わらない", op22 === "0.35" && (await td(rp, "t-td22")).due === D0 && (await rs()).out === 0,
    JSON.stringify([op22, (await td(rp, "t-td22")).due]));
  t.check("くり返しの済みが送り待ちなら「部屋へ書く」は切れない・届けば切れて、直しは依頼に作り直す", o9 >= 2 && off9 === false && w9.includes("todos")
    && o9b === 0 && off9b === true && (await rs()).out === 0 && (await td(rp, "t-td2")).title === "試験の切る前の題"
    && held9.some((h) => h.o.kind === "shop" && h.o.shop.ops.some((op) => op.s === "todos" && op.id === "t-td2" && op.set && op.set.title === "試験の切る前の題")),
    JSON.stringify([o9, off9, w9, o9b, off9b]));
  await rp.evaluate(() => KN.sync.writeTo(["items", "todos"]));

  /* 設定の紙：Dropbox の紙に畳んだ入口 → 同期の部屋に「部屋から読む」。 */
  await rp.click(".js-settings");
  await rp.waitForTimeout(600);
  await rp.evaluate(() => KN.settingsParts.go("dropbox")); await rp.waitForTimeout(500);
  /* 道は一つ（2026年12月17日）：写しの端末でも、同期の部屋は連携から。Dropbox の紙に畳んだ入口は置かない。 */
  const dp = await rp.evaluate(() => { const d = [...document.querySelectorAll("#screen-settings details.set-more")].find((e) => /端末間の同期/.test(e.textContent)); return d ? !d.open : null; });
  t.check("写しの端末の Dropbox の紙に「同期の部屋」は無い（連携から）", dp === null, String(dp));
  await rp.evaluate(() => KN.settingsParts.go("links")); await rp.waitForTimeout(500);
  t.check("写しの端末の連携に「同期の部屋」", await rp.evaluate(() => [...document.querySelectorAll("#screen-settings .set-layer:last-child .set-row")].some((r) => /端末間の同期/.test(r.textContent))));
  await rp.evaluate(() => KN.settingsParts.go("sync")); await rp.waitForTimeout(500);
  const rpaper = await rp.evaluate(() => { const ls = [...document.querySelectorAll("#screen-settings .set-layer")].filter((e) => e.getClientRects().length); return ls.length ? ls[ls.length - 1].textContent : ""; });
  t.check("端末間の同期に「サーバーから読み込む」「買うもの／やることをサーバーに書き込む」", /サーバーから読み込む/.test(rpaper) && /買うものをサーバーに書き込む/.test(rpaper) && /やることをサーバーに書き込む/.test(rpaper)
    && !/送信待ち|照合/.test(rpaper), rpaper.slice(0, 160));

  /* 送り待ちのまま「この端末を切る」：直しは依頼に作り直してから切る。部屋から切られて（401）くり返しの済みが届かないなら、
     捨てるかを訊き、捨てれば切れる（依頼にできる直しは依頼へ）。 */
  stopPush = true;
  await rSet(B.id, "memo", "切る前のメモ");
  await rp.evaluate(() => KN.store.toggleTodo("t-td19"));   // t-td18 は届けたあと読み直していない（写しの表示が前の回）
  await rNow();
  const out2 = (await rs()).out;
  stopPush = false; whoPush = true;
  await rNow();
  const who2 = (await rs()).trouble, left0 = await rp.evaluate(() => KN.sync.leave());
  const okN = async () => { await rp.waitForSelector(".js-ok", { timeout: 4000 }).catch(() => {}); const n = await rp.locator(".js-ok").count(); await rp.locator(".js-ok").last().click().catch(() => {}); await rp.waitForTimeout(500); return n; };
  await rp.locator("#screen-settings button.is-danger", { hasText: "この端末の接続を解除" }).last().click();
  await okN();
  const ask2 = await rp.evaluate(() => document.body.textContent.includes("未送信の変更を破棄して解除しますか？"));
  await okN();
  await rp.waitForFunction(() => !KN.sync.status().joined, null, { timeout: 4000 }).catch(() => {});
  const held2 = await rp.evaluate(() => JSON.parse(localStorage.getItem("kn-desk-held") || "[]"));
  whoPush = false;
  t.check("送り待ちのまま切っても、直しは依頼に作り直す（切られて届かない済みは、訊いて捨てる）", out2 >= 3 && who2 === "who" && left0 === false && ask2
    && !(await rs()).joined && (await rs()).out === 0
    && held2.some((h) => h.o.kind === "shop" && h.o.shop.ops.some((op) => op.id === B.id && op.set && op.set.memo === "切る前のメモ")), JSON.stringify([out2, who2, left0, ask2, held2.length, (await rs()).joined, (await rs()).out]));

  /* 切れば元どおり。 */
  await rp.evaluate(() => KN.replica.setFrom(false));
  t.check("出どころを切れば Dropbox の写しへ", await rp.evaluate(() => !KN.replica.from().room
    && !KN.store.get().todos.some((x) => x.title === "試験の読む用事を部屋で")));
  await rp.evaluate(() => KN.replica.disable());
  await rp.waitForFunction(() => window.KN && KN.replica && !KN.replica.on() && KN.store.get().todos.length > 0, null, { timeout: 8000 });
  t.check("写しを切れば、前からの記録のまま", own === await rp.evaluate(() => localStorage.getItem("kaimono-note-v2"))
    && await rp.evaluate(() => KN.store.get().todos.some((x) => x.title === "この端末の前からの用事")));
  t.check("読む側の頁にエラーが無い", !R.errors || !R.errors.length, (R.errors || []).join(" / ").slice(0, 300));
  await R.browser.close();

  /* iPhone：「買うものを部屋から取りこむ」を切るときは訊く。 */
  if (await page.evaluate(() => KN.app.activeScreen() !== "settings")) { await page.click(".js-settings"); await page.waitForTimeout(600); }
  await page.evaluate(() => KN.settingsParts.go("sync")); await page.waitForTimeout(500);
  const tk = await topText();
  const swOff = async (title) => {
    await page.locator("#screen-settings button.is-sw", { hasText: title }).last().click();
    await page.waitForSelector(".js-ok", { timeout: 4000 }).catch(() => {});
    const n = await page.locator(".js-ok").count();
    await page.locator(".js-ok").last().click().catch(() => {});
    await page.waitForTimeout(400);
    return n;
  };
  const asked = await swOff("買うものをサーバーから取り込む"), asked2 = await swOff("やることをサーバーから取り込む");
  t.check("iPhone の紙に「買うもの／やることをサーバーから取り込む」・切るときは訊く", /買うものをサーバーから取り込む/.test(tk) && /やることをサーバーから取り込む/.test(tk)
    && asked > 0 && asked2 > 0 && !(await st()).take.length, tk.slice(0, 160));

  /* 取りこまないあいだも、ほかの端末の版を上書きしない（歯車の点で訊く）。「取りこむ」で合わせる。 */
  await other([[A.id, { ...(await itemOf(A.id)), memo: "ほかの端末のメモ" }]]);
  await other([["t-td3", { ...(await td(page, "t-td3")), memo: "ほかの端末のやることのメモ" }]], "todos");
  await memo(A.id, "上書きしないメモ");
  await tdSet(page, "t-td3", { memo: "上書きしないやることのメモ" });
  await tick();
  s = await st();
  const dot2 = await page.waitForFunction(() => document.querySelector(".js-settings").dataset.dot === "sync", null, { timeout: 3000 })
    .then(() => "sync", () => page.evaluate(() => document.querySelector(".js-settings").dataset.dot));
  t.check("取りこまない棚でも、ほかの端末の版を上書きせず点で訊く（品・やること）", s.trouble === "over" && s.out === 2 && dot2 === "sync", JSON.stringify([s.trouble, s.out, dot2]));
  await page.evaluate(() => KN.sync.takeFrom(["items", "todos"]));
  await tick();
  s = await st();
  t.check("「取りこむ」で合わせる（両方が直した欄は部屋・やることのメモは部屋の行の下に自分の行）", !s.trouble && s.out === 0 && (await itemOf(A.id)).memo === "ほかの端末のメモ"
    && (await td(page, "t-td3")).memo === "ほかの端末のやることのメモ\n上書きしないやることのメモ", JSON.stringify([s.trouble, s.out, (await td(page, "t-td3")).memo]));

  /* ---- 古い版 ---- */
  room.db.prepare("UPDATE meta SET v = '9' WHERE k = 'schema'").run();
  await page.evaluate(() => KN.store.addTodo({ title: "試験の新しい用事", due: "2026-11-11" }));
  await tick();
  s = await st();
  t.check("部屋の約束が上なら送るのを止める（古い版）", s.trouble === "old" && s.out >= 1, JSON.stringify(s));

  /* ---- 切る ---- */
  await page.evaluate(() => KN.sync.leave());
  s = await st();
  t.check("切ると部屋の覚えを忘れる（鍵は残す）", !s.joined && s.out === 0 && s.live === 0
    && await page.evaluate(() => new Promise((r) => { const q = indexedDB.open("kaimono-note-sync"); q.onsuccess = () => { const g = q.result.transaction("meta").objectStore("meta").get("key"); g.onsuccess = () => r(!!g.result); }; })));

  await browser.close();
  t.done();
})().catch((e) => { console.log("  NG  台本が落ちた\n      " + (e && e.stack || e)); process.exitCode = 1; setTimeout(() => process.exit(1), 500); });   // 窓が残っても待たない
