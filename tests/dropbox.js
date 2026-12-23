/* Dropbox へ自動で送る（2026年9月28日、docs/storage.md の「Dropbox へ送る」）。

   本物の Dropbox には繋がない。api.dropboxapi.com / content.dropboxapi.com を
   page.route で受けて、Dropbox のふりをする。 */
const crypto = require("crypto");
const zlib = require("zlib");
const { open, checker } = require("./lib");

(async () => {
  const t = checker("Dropbox へ送る");
  const { browser, page, errors } = await open();

  const files = new Map();       // path → 中身
  const revs = new Map();        // path → 版（rev）
  let revN = 0;
  const bump = (path) => { revs.set(path, `r${++revN}`); return revs.get(path); };
  const calls = [];              // { path, arg, body }
  let tokenBodies = [];
  let expireNext = false;        // 次の upload で 401 を返す
  let refreshDead = false;       // refresh を invalid_grant で断る
  let accessN = 0;
  let loseNext = false;          // 次の upload は置いたのに返事を落とす（iPhone で閉じた拍）
  let dropNext = false;          // 次の upload は置き場に届かない（閉じた拍に出る前に切れた）
  let metaFailNext = false;      // 次の get_metadata を一度だけ 500 に（断られたあとの確かめが通らない）
  let hangNext = false;          // 次の最新の upload は返事を返さない（閉じた拍に始めた送りを iPhone が止めた）
  let hung = 0;
  const sessions = new Map();    // 分けて送る（upload_session）：id → 受け取ったバイト
  const sessionCalls = [];       // { kind, offset, n }
  let sN = 0, appendN = 0;
  let busyAppendAt = 0;          // n 番目の append_v2 は混んでいると断る（429。受け取らない）
  let hideAtAppend = 0;          // n 番目の append_v2 を受け取る途中で隠れる（その一切れは届く）
  let loseAppendAt = 0;          // n 番目の append_v2 は受け取ったのに返事を落とす
  const dbxHash = (buf) => {     // Dropbox の content_hash
    const parts = [];
    for (let i = 0; i < buf.length; i += 4194304) parts.push(crypto.createHash("sha256").update(buf.subarray(i, i + 4194304)).digest());
    return crypto.createHash("sha256").update(Buffer.concat(parts)).digest("hex");
  };
  /* 保1 ⑤：最新・日付の控えは gzip で届く。files は解いた字（今までの照らしのまま）、raws は届いたバイト列そのもの
     （大きさ・content_hash・読み出しはこちら）。台本が files に直に置いた字は、そのままのバイト列として扱う。 */
  const unz = (buf) => {   // 分けて送る一切れ（gzip の途中）は解けないので、字のまま
    if (buf.length > 1 && buf[0] === 0x1f && buf[1] === 0x8b) { try { return zlib.gunzipSync(buf).toString("utf8"); } catch (_) { /* 途中 */ } }
    return buf.toString("utf8");
  };
  const raws = new Map();
  const put = (p, buf) => { const text = unz(buf); raws.set(p, { buf, text }); files.set(p, text); };
  const rawOf = (p) => {
    const v = files.get(p), r = raws.get(p);
    return r && r.text === v ? r.buf : Buffer.isBuffer(v) ? v : Buffer.from(v, "utf8");
  };

  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const json = (route, status, obj) =>
    route.fulfill({ status, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify(obj) });

  await page.route(/https:\/\/(api|content)\.dropboxapi\.com\/.*/, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors, body: "" });
    const u = new URL(req.url());
    const h = req.headers();
    if (u.pathname === "/oauth2/token") {
      const f = Object.fromEntries(new URLSearchParams(req.postData() || ""));
      tokenBodies.push(f);
      if (f.grant_type === "refresh_token" && refreshDead) return json(route, 400, { error: "invalid_grant" });
      accessN++;
      const out = { access_token: `acc-${accessN}`, expires_in: 14400, token_type: "bearer" };
      if (f.grant_type === "authorization_code") out.refresh_token = "ref-1";
      return json(route, 200, out);
    }
    calls.push({ path: u.pathname, auth: h.authorization, arg: h["dropbox-api-arg"] ? JSON.parse(h["dropbox-api-arg"]) : null, body: unz(req.postDataBuffer() || Buffer.alloc(0)) });
    if (u.pathname === "/2/files/upload") {
      if (expireNext) { expireNext = false; return json(route, 401, { error_summary: "expired_access_token/" }); }
      if (dropNext) { dropNext = false; return route.abort("failed"); }
      const arg = JSON.parse(h["dropbox-api-arg"]);
      if (hangNext && arg.path === "/kurashi-latest.json") { hangNext = false; hung++; return; }   // 置かず、返事もしない
      if (arg.mode === "add" && files.has(arg.path)) return json(route, 409, { error_summary: "path/conflict/file/.." });
      if (arg.mode && arg.mode[".tag"] === "update" && revs.get(arg.path) !== arg.mode.update) {
        return json(route, 409, { error_summary: "path/conflict/file/.." });
      }
      put(arg.path, req.postDataBuffer() || Buffer.alloc(0));
      if (loseNext) { loseNext = false; bump(arg.path); return route.abort("failed"); }
      return json(route, 200, { name: arg.path.split("/").pop(), rev: bump(arg.path) });
    }
    if (u.pathname.startsWith("/2/files/upload_session/")) {
      const arg = JSON.parse(h["dropbox-api-arg"]);
      const buf = req.postDataBuffer() || Buffer.alloc(0);
      const kind = u.pathname.split("/").pop();
      sessionCalls.push({ kind, offset: arg.cursor ? arg.cursor.offset : 0, n: buf.length });
      if (kind === "start") { const id = `s${++sN}`; sessions.set(id, buf); return json(route, 200, { session_id: id }); }
      const s = sessions.get(arg.cursor.session_id);
      if (!s) return json(route, 409, { error_summary: "lookup_failed/not_found/..", error: { ".tag": "lookup_failed", lookup_failed: { ".tag": "not_found" } } });
      if (arg.cursor.offset !== s.length) {
        const e = { ".tag": "incorrect_offset", correct_offset: s.length };
        return json(route, 409, kind === "finish"
          ? { error_summary: "lookup_failed/incorrect_offset/..", error: { ".tag": "lookup_failed", lookup_failed: e } }
          : { error_summary: "incorrect_offset/..", error: e });
      }
      if (kind === "append_v2") {
        appendN++;
        if (busyAppendAt === appendN) { busyAppendAt = 0; return json(route, 429, { error_summary: "too_many_requests/..", error: { reason: { ".tag": "too_many_requests" }, retry_after: 1 } }); }
        if (hideAtAppend === appendN) {
          hideAtAppend = 0;
          await page.evaluate(() => {
            Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
            document.dispatchEvent(new Event("visibilitychange"));
          });
        }
        sessions.set(arg.cursor.session_id, Buffer.concat([s, buf]));
        if (loseAppendAt === appendN) { loseAppendAt = 0; return route.abort("failed"); }
        return json(route, 200, null);
      }
      const c = arg.commit;
      if (c.mode === "add" && files.has(c.path)) return json(route, 409, { error_summary: "path/conflict/file/.." });
      if (c.mode && c.mode[".tag"] === "update" && revs.get(c.path) !== c.mode.update) return json(route, 409, { error_summary: "path/conflict/file/.." });
      sessions.delete(arg.cursor.session_id);
      put(c.path, Buffer.concat([s, buf]));
      return json(route, 200, { name: c.path.split("/").pop(), rev: bump(c.path) });
    }
    if (u.pathname === "/2/files/copy_v2") {
      const { from_path: from, to_path: to } = JSON.parse(req.postData());
      if (files.has(to)) return json(route, 409, { error_summary: "to/conflict/file/.." });
      if (!files.has(from)) return json(route, 409, { error_summary: "from_lookup/not_found/.." });
      if (raws.has(from)) raws.set(to, raws.get(from));
      files.set(to, files.get(from));
      return json(route, 200, { metadata: { ".tag": "file", name: to.split("/").pop(), rev: bump(to) } });
    }
    if (u.pathname === "/2/files/list_folder") {
      const entries = [...files.keys()].filter((p) => p.startsWith("/daily/"))
        .map((p) => ({ ".tag": "file", name: p.slice(7), server_modified: "2026-10-05T03:00:00Z", size: rawOf(p).length }));
      return json(route, 200, { entries, has_more: false, cursor: "c" });
    }
    if (u.pathname === "/2/files/get_metadata") {
      const { path } = JSON.parse(req.postData());
      if (metaFailNext) { metaFailNext = false; return json(route, 500, { error_summary: "internal_error/" }); }
      if (!files.has(path)) return json(route, 409, { error_summary: "path/not_found/.." });
      return json(route, 200, { ".tag": "file", name: path.slice(1), rev: revs.get(path), server_modified: "2026-10-06T03:00:00Z", size: rawOf(path).length, content_hash: dbxHash(rawOf(path)) });
    }
    if (u.pathname === "/2/files/download") {
      const arg = JSON.parse(h["dropbox-api-arg"]);
      if (!files.has(arg.path)) return json(route, 409, { error_summary: "path/not_found/.." });
      return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/octet-stream" }, body: rawOf(arg.path) });
    }
    if (u.pathname === "/2/files/delete_v2") {
      const { path } = JSON.parse(req.postData());
      files.delete(path);
      raws.delete(path);
      return json(route, 200, {});
    }
    if (u.pathname === "/2/auth/token/revoke") return json(route, 200, {});
    return json(route, 404, { error_summary: "unknown" });
  });

  await page.route(/https:\/\/(relay|ai)-test\.example\/.*/, (route) => route.fulfill({ status: 404, headers: cors, body: "" }));
  const uploads = () => calls.filter((c) => c.path === "/2/files/upload");

  // 1. つなぐ前は何も送らない・紙に三行
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForTimeout(500);
  /* Dropbox の一枚は根っこの頭の一行から（2026年12月17日。前は 控え › Dropbox へ自動で送る）。 */
  await page.locator(".set-layer:last-child .set-row", { hasText: "Dropbox" }).first().click();
  await page.waitForTimeout(400);
  const rows = await page.locator(".set-layer:last-child .set-row").allTextContents();
  t.check("つなぐ前の紙に「Dropbox でゆるす」「出てきたコードを貼る」",
    rows.some((r) => r.includes("Dropbox で許可")) && rows.some((r) => r.includes("表示されたコードを貼り付け")), rows.join(" / "));
  t.check("つなぐ前は送らない", (await page.evaluate(() => KN.dropbox.sync())) === "off" && calls.length === 0);

  // 2. App key を入れると、ゆるす URL（PKCE・offline）ができる
  await page.evaluate(() => KN.dropbox.setAppKey("testkey123"));
  await page.waitForFunction(() => !!KN.dropbox.authUrl());
  const auth = new URL(await page.evaluate(() => KN.dropbox.authUrl()));
  t.check("ゆるす URL は client_id・S256・offline・redirect なし",
    auth.origin === "https://www.dropbox.com" && auth.searchParams.get("client_id") === "testkey123"
      && auth.searchParams.get("code_challenge_method") === "S256"
      && auth.searchParams.get("token_access_type") === "offline"
      && !auth.searchParams.has("redirect_uri"), auth.toString());

  // 3. コードを貼る → 鍵を受け取る。記録が空なら送らない（B2：新しい端末で空の中身を送らない）
  const r0 = await page.evaluate(() => KN.dropbox.finish("  the-code  "));
  t.check("記録が空ならつないでも送らない", r0 === "empty" && uploads().length === 0, r0);
  // 中身ができたら、最初の控えを送る
  await page.evaluate(() => KN.store.addTodo({ title: "Dropbox の試験のやること" }));
  // 中継所・AI の窓口の URL は資格情報——外へ出る控えに乗せない（総点検 2026-10-27 の P1）
  const URLS = { healthRelayUrl: "https://relay-test.example/k-relay", dietAiUrl: "https://ai-test.example/k-ai" };
  await page.evaluate((u) => KN.store.update((s) => Object.assign(s.settings, u)), URLS);
  const r1 = await page.evaluate(() => KN.dropbox.sync());
  const tb = tokenBodies[0] || {};
  const want = crypto.createHash("sha256").update(tb.code_verifier || "").digest("base64url");
  t.check("コードの交換：合言葉の指紋が URL の challenge と合う",
    tb.code === "the-code" && tb.client_id === "testkey123" && want === auth.searchParams.get("code_challenge"));
  t.check("つないだら送る（sent）", r1 === "sent", r1);
  t.check("はじめての端末で Dropbox が空なら、最新も日付も add で、同じ中身",
    uploads().length === 2 && uploads()[0].arg.path === "/kurashi-latest.json" && uploads()[0].arg.mode === "add"
      && /^\/daily\/kurashi-\d{4}-\d{2}-\d{2}\.json$/.test(uploads()[1].arg.path) && uploads()[1].arg.mode === "add"
      && uploads()[0].body === uploads()[1].body, JSON.stringify(uploads().map((u) => u.arg)));
  const sent = JSON.parse(files.get("/kurashi-latest.json"));
  const inspect = await page.evaluate((txt) => { const r = KN.store.inspectBackup(txt); return !!(r && r.ok !== false); }, files.get("/kurashi-latest.json"));
  t.check("送った中身は「バックアップを保存」と同じ形（復元で読める）", sent.app === "kaimono-note" && !!sent.exportedAt && inspect);
  /* 保1 ③（12月17日）：Dropbox へ送る中身だけ字下げを外す（約−25%）。読み直せば書き出しと同じ。手の書き出しは人が読む形のまま。 */
  const tight = await page.evaluate((txt) => {
    const a = JSON.parse(txt), b = JSON.parse(KN.store.exportJSON(a.exportedAt, KN.notes ? KN.notes.forExport() : null));
    return { same: JSON.stringify(a) === JSON.stringify(b), hand: KN.store.exportJSON().includes("\n  ") };
  }, files.get("/kurashi-latest.json"));
  t.check("Dropbox へ送る中身は字下げなし・読み直せば書き出しと同じ。手の書き出しは字下げ付きのまま",
    !/\n/.test(files.get("/kurashi-latest.json")) && tight.same && tight.hand, JSON.stringify(tight));
  /* 保1 ⑤：最新も日付の控えも gzip で届く（名前は .json のまま）。届いた大きさと元の字の大きさを覚える。 */
  const rawL = rawOf("/kurashi-latest.json"), rawD = rawOf(uploads()[1].arg.path);
  const plainN = Buffer.byteLength(files.get("/kurashi-latest.json"));
  const sentSt = await page.evaluate(() => KN.dropbox.status().sent);
  t.check("最新も日付の控えも gzip で届き、字より小さい。届いた大きさと元の大きさを覚える",
    rawL[0] === 0x1f && rawL[1] === 0x8b && rawD[0] === 0x1f && rawD[1] === 0x8b && rawL.length < plainN
      && sentSt.bytes === rawL.length && sentSt.raw === plainN, `${rawL.length}/${plainN} ${JSON.stringify(sentSt)}`);
  const leak = await page.evaluate(() => {
    const live = localStorage.getItem("kaimono-note-v2") || "";
    return live.includes("ref-1") || KN.store.exportJSON().includes("ref-1");
  });
  t.check("鍵は記録にも書き出しにも乗らない", !leak && !files.get("/kurashi-latest.json").includes("ref-1"));
  const urlOut = await page.evaluate(() => KN.store.exportJSON());
  t.check("中継所・AI の URL は Dropbox にも書き出しにも乗らない",
    uploads().every((u) => !u.body.includes("k-relay") && !u.body.includes("k-ai"))
      && !urlOut.includes("k-relay") && !urlOut.includes("k-ai"));
  t.check("日付の名前はローカルの今日", uploads()[1].arg.path.includes(await page.evaluate(() => KN.util.todayKey())));

  /* 保1（12月17日）：届いたことは困ったときの記録の頭（端末の事実）に一行。件数には数えない。 */
  const seenText = await page.evaluate(() => ({ text: KN.errlog.text(), n: KN.errlog.unseen().length }));
  const sentLine = seenText.text.split("\n").find((l) => l.startsWith("Dropbox | 送信済み ")) || "";
  t.check("届いた時刻と大きさは困ったときの記録の頭に一行（件数は増えない）",
    /送信済み \d{4}-\d{2}-\d{2} \d{2}:\d{2} \d+(\.\d)?(MB|KB)（元 \d+(\.\d)?(MB|KB)）/.test(sentLine) && seenText.n === 0, `${sentLine} ${seenText.n}`);

  // 4. 変わっていなければ送らない
  const r2 = await page.evaluate(() => KN.dropbox.sync());
  t.check("同じ中身なら送らない", r2 === "same" && uploads().length === 2, r2);

  // 5. 書き換えたら、最新だけ送る（日付の控えは上書きしない）
  const dayBody = files.get(uploads()[1].arg.path);
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 1; }));
  const r3 = await page.evaluate(() => KN.dropbox.sync());
  t.check("書き換えたら最新だけ送る", r3 === "sent" && uploads().length === 3 && uploads()[2].arg.path === "/kurashi-latest.json", r3);
  t.check("最新は覚えた版で上書き（update）", uploads()[2].arg.mode[".tag"] === "update" && uploads()[2].arg.mode.update === "r1",
    JSON.stringify(uploads()[2].arg.mode));
  t.check("日付の控えはその日はじめての中身のまま", files.get(uploads()[1].arg.path) === dayBody);
  // 縮められない端末（CompressionStream が無い）は、今までどおり字のまま送る（保1 ⑤。読む側はどちらも読める）
  await page.evaluate(() => { window.__cs = window.CompressionStream; delete window.CompressionStream; });
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 22; }));
  const rPlain = await page.evaluate(() => KN.dropbox.sync());
  const rawP = rawOf("/kurashi-latest.json");
  await page.evaluate(() => { window.CompressionStream = window.__cs; });
  t.check("縮められない端末は字のまま送る", rPlain === "sent" && rawP[0] === 0x7b && files.get("/kurashi-latest.json").includes('"dropboxTestMark":22'),
    `${rPlain} ${rawP.subarray(0, 2).toString("hex")}`);

  // 6. 日が変わる：日付の控えを足し、新しい30個と月の背骨（各月で最初の一つを12か月）と年の背骨（各年で最初の一つ）を残す（ほかの名前は消さない）
  for (let i = 0; i < 34; i++) {
    const d = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    files.set(`/daily/kurashi-${d}.json`, "{}");
  }
  // 背骨の試し：2023年12月〜2024年12月の13か月に、5日と20日の二つずつ
  const months = [];
  for (let i = 0; i < 13; i++) {
    const m = new Date(Date.UTC(2023, 11 + i, 1)).toISOString().slice(0, 7);
    months.push(m);
    files.set(`/daily/kurashi-${m}-05.json`, "{}");
    files.set(`/daily/kurashi-${m}-20.json`, "{}");
  }
  // 年の背骨の試し：2020〜2022年の三年に、3月10日と8月15日の二つずつ
  const oldYears = ["2020", "2021", "2022"];
  oldYears.forEach((y) => { files.set(`/daily/kurashi-${y}-03-10.json`, "{}"); files.set(`/daily/kurashi-${y}-08-15.json`, "{}"); });
  files.set("/daily/my-notes.json", "{}");
  await page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem("kaimono-note-dropbox"));
    v.lastDay = "2000-01-01";
    localStorage.setItem("kaimono-note-dropbox", JSON.stringify(v));
  });
  // モジュールは置き場を開いたときに一度だけ読むので、読み直して覚えさせる
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.dropbox && KN.store);
  await page.waitForTimeout(300);
  const before = uploads().length;
  const r4 = await page.evaluate(() => KN.dropbox.sync());
  const dailyNames = [...files.keys()].filter((p) => /^\/daily\/kurashi-/.test(p)).sort();
  t.check("日が変わると、中身が同じでも最新を置き直し（覚えた版へ update）、日付の控えを足す",
    r4 === "sent" && uploads().length === before + 2 && uploads()[before].arg.path === "/kurashi-latest.json"
      && uploads()[before].arg.mode[".tag"] === "update" && uploads()[before + 1].arg.mode === "add", `${r4} ${uploads().length - before}`);
  const has = (d) => files.has(`/daily/kurashi-${d}.json`);
  const recent = [];
  for (let i = 5; i < 34; i++) recent.push(new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10));
  t.check("新しい30個は残る（今日の控えがいちばん新しい）", recent.every(has)
    && dailyNames[dailyNames.length - 1].includes(await page.evaluate(() => KN.util.todayKey())), dailyNames.slice(-2).join(" "));
  // 控えのある月は 2023年12月〜2024年12月・2025年1〜2月・今日の月の16か月。新しい12か月は2024年4月から
  const spine = months.slice(4).map((m) => `${m}-05`).concat("2025-01-01");
  t.check("月の背骨：各月で最初の一つが、新しい12か月ぶん残る（30個の外でも）", spine.every(has),
    spine.filter((d) => !has(d)).join(" "));
  // 年の最初：2020〜2022年の3月10日、2023年は12月5日、2024年は1月5日（月12の外でも）
  const yearSpine = oldYears.map((y) => `${y}-03-10`).concat(`${months[0]}-05`, `${months[1]}-05`);
  t.check("年の背骨：各年で最初の一つが、月12の外でもずっと残る", yearSpine.every(has),
    yearSpine.filter((d) => !has(d)).join(" "));
  const gone = months.slice(4).map((m) => `${m}-20`)
    .concat(...months.slice(0, 4).map((m) => [`${m}-20`]), months.slice(2, 4).map((m) => `${m}-05`))
    .concat(oldYears.map((y) => `${y}-08-15`))
    .concat(["2025-01-02", "2025-01-03", "2025-01-04", "2025-01-05"]);
  t.check("ほかは消える：月の二つ目・12か月より前の月（年の最初でないもの）・年の二つ目・30個の外", !gone.some(has), gone.filter(has).join(" "));
  t.check("日付の控えは30個＋月の背骨10個＋年の背骨5個・ほかの名前は残る", dailyNames.length === 45 && files.has("/daily/my-notes.json"),
    dailyNames.length + " " + dailyNames[0]);

  // 7. 前の版から上がった端末（送ったことはあるが、役も版も覚えていない＝今の iPhone）は、送る役のまま
  await page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem("kaimono-note-dropbox"));
    delete v.sender; delete v.latestRev;
    localStorage.setItem("kaimono-note-dropbox", JSON.stringify(v));
  });
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.dropbox && KN.store);
  await page.waitForTimeout(300);
  // 鍵が古い（401）→ 取り直してもう一度
  expireNext = true;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 2; }));
  const nTok = tokenBodies.length;
  const r5 = await page.evaluate(() => KN.dropbox.sync());
  t.check("401 なら鍵を取り直して送る", r5 === "sent" && tokenBodies.length === nTok + 1
    && tokenBodies[nTok].grant_type === "refresh_token" && tokenBodies[nTok].refresh_token === "ref-1", r5);
  t.check("前の版から上がった送る端末は送り続ける（最初は上書き、そこから版を覚える）",
    uploads()[uploads().length - 1].arg.mode === "overwrite" && (await page.evaluate(() => KN.dropbox.status().sender)),
    JSON.stringify(uploads()[uploads().length - 1].arg.mode));

  // 8. 本文を外した日が残っているあいだは、上書きしない
  const n8 = uploads().length;
  const r6 = await page.evaluate(() => {
    const keep = KN.store.memoOut;
    KN.store.update((s) => { s.settings.dropboxTestMark = 3; });
    const days = KN.store.get().archive.days;
    days.push({ date: "2020-01-01", memo: "", memoOut: true });
    return KN.dropbox.sync().then((r) => { days.pop(); return r; });
  });
  t.check("本文の無い日が残っていれば送らない", r6 === "held" && uploads().length === n8, r6);

  // 9. Dropbox の側で外された（invalid_grant）→ 鍵を捨てて、つなぎ直しを頼む
  refreshDead = true;
  expireNext = true;
  const r7 = await page.evaluate(() => KN.dropbox.sync());
  const st = await page.evaluate(() => KN.dropbox.status());
  t.check("invalid_grant で鍵を捨て、つなぎ直しを頼む", r7 === "failed" && !st.connected && st.needsAuth,
    JSON.stringify(st));
  t.check("送れなかったあとも記録はそのまま", (await page.evaluate(() => KN.store.get().settings.dropboxTestMark)) === 3);

  // 10. つなぎ直して、切る：鍵を捨て、Dropbox のファイルは残す
  refreshDead = false;
  await page.waitForFunction(() => !!KN.dropbox.authUrl());
  await page.evaluate(() => KN.dropbox.finish("code-2"));
  const kept = files.size;
  await page.evaluate(() => KN.dropbox.disconnect());
  const raw = await page.evaluate(() => localStorage.getItem("kaimono-note-dropbox"));
  t.check("切ると鍵は残らず、ファイルは消さない", !raw.includes("ref-1") && files.size === kept
    && calls.some((c) => c.path === "/2/auth/token/revoke"));
  t.check("切ったあとは送らない", (await page.evaluate(() => KN.dropbox.sync())) === "off");

  // 11. 「すべて削除」相当の reset でも、つながりの覚え（App key）は store の外
  t.check("App key は store の外に残る", (await page.evaluate(() => KN.dropbox.status().appKey)) === "testkey123");

  // 12. Dropbox の控えから戻す（B2）：並び（最新が先・日付は新しい順・ほかの名前は出ない）→ 読む → 確かめて戻す
  await page.waitForFunction(() => !!KN.dropbox.authUrl());
  const backupsSent = () => uploads().filter((u) => /^\/(kurashi-latest|daily\/)/.test(u.arg.path)).length;
  const n12 = backupsSent();
  const r12 = await page.evaluate(() => KN.dropbox.finish("code-3"));
  t.check("二台め：Dropbox に最新の控えが在れば、つないでも控えを送らない",
    r12 === "other" && backupsSent() === n12 && (await page.evaluate(() => KN.dropbox.status().sender)) === false, r12);
  const list = await page.evaluate(() => KN.dropbox.backups());
  const nList = 1 + [...files.keys()].filter((p) => /^\/daily\/kurashi-/.test(p)).length;   // 最新＋日付の控え（背骨も）
  t.check("控えの並び：最新が先、日付の控えは新しい順、ほかの名前は出ない",
    list.length === nList && nList === 46 && list[0].latest && list[0].path === "/kurashi-latest.json"
      && list.slice(1).every((f, i, a) => !i || a[i - 1].day > f.day) && !list.some((f) => /my-notes/.test(f.path)),
    JSON.stringify(list.slice(0, 3)));
  const dl = await page.evaluate(() => KN.dropbox.download("/kurashi-latest.json"));
  t.check("控えを読める（送った中身のまま）", dl === files.get("/kurashi-latest.json"));
  const plainLatest = files.get("/kurashi-latest.json");   // 保1 ⑤：gzip の控えも、解いて同じ字で
  files.set("/kurashi-latest.json", require("zlib").gzipSync(Buffer.from(plainLatest)));
  const dlGz = await page.evaluate(() => KN.dropbox.download("/kurashi-latest.json")).catch((e) => String(e));
  files.set("/kurashi-latest.json", plainLatest);
  t.check("gzip の控えも解いて同じ字で読める", dlGz === plainLatest, String(dlGz).slice(0, 80));
  const bad = await page.evaluate(() => KN.dropbox.download("/daily/my-notes.json").then(() => "ok", (e) => e.message));
  t.check("二つの形の名前のほかは読まない", bad !== "ok", bad);
  const before12 = await page.evaluate(() => KN.store.get().todos.length);
  await page.evaluate(() => KN.store.addTodo({ title: "戻すと消えるやること" }));
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForTimeout(400);
  /* 戻す道は全部バックアップの一枚（2026年12月17日。前は Dropbox の紙の「Dropbox の控えから戻す」）。 */
  await page.locator(".set-layer:last-child .set-row", { hasText: "バックアップ" }).first().click();
  await page.waitForTimeout(400);
  await page.locator(".set-layer:last-child .set-row", { hasText: "Dropbox から復元" }).first().click();
  await page.waitForTimeout(500);
  const sheetRows = await page.locator(".set-layer:last-child .row-title").allTextContents();
  t.check("紙に控えが並び、頭の一行に「最新」", sheetRows.length === nList && /最新/.test(sheetRows[0]) && !/最新/.test(sheetRows[1] || ""), sheetRows.slice(0, 2).join(" / "));
  await page.locator(".set-layer:last-child button.row").first().click();
  await page.waitForSelector(".js-ok", { timeout: 4000 });
  const ask = await page.evaluate(() => document.body.innerText);
  t.check("戻す前に中身を見せて訊く", /復元しますか/.test(ask) && /現在のデータ/.test(ask), "");
  await page.locator(".js-ok").last().click();
  await page.waitForTimeout(800);
  const after12 = await page.evaluate(() => ({
    n: KN.store.get().todos.length,
    gone: !KN.store.get().todos.some((x) => x.title === "戻すと消えるやること"),
    kept: KN.backup.list().some((s) => s.reason === "復元前"),
  }));
  t.check("戻すと Dropbox の中身になり、戻す前は控えに", after12.n === before12 && after12.gone && after12.kept, JSON.stringify(after12));
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 4; }));
  t.check("二台め：書き換えても控えは送らない", (await page.evaluate(() => KN.dropbox.sync())) === "other" && backupsSent() === n12);
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForTimeout(400);
  await page.locator(".set-layer:last-child .set-row", { hasText: "Dropbox" }).first().click();
  await page.waitForTimeout(400);
  const rows13 = await page.locator(".set-layer:last-child .set-row").allTextContents();
  t.check("二台めの紙は「いま送る」の代わりに「この端末から送る」",
    rows13.some((r) => r.includes("この端末から送信")) && !rows13.some((r) => r.includes("今すぐ送信")), rows13.join(" / "));

  // 13. 役を取る：最新を上書きし、覚えた版で送り続ける
  const latestBefore = files.get("/kurashi-latest.json");
  const r13 = await page.evaluate(() => KN.dropbox.claim());
  t.check("この端末から送ると決めたら、最新を上書きして役を取る",
    r13 === "sent" && uploads().some((u) => u.arg.path === "/kurashi-latest.json" && u.arg.mode === "overwrite")
      && files.get("/kurashi-latest.json") !== latestBefore && (await page.evaluate(() => KN.dropbox.status().sender)), r13);

  t.check("役を取っていれば、降りた知らせの印は立たない", (await page.evaluate(() => KN.dropbox.status().stepped)) === false);

  // 13b. 最新は Dropbox に届いたのに返事が戻らなかった（閉じた拍・返事待ちを切った）→ 次の回は置き場の中身が
  //      自分の送ったものなので降りない。その版を覚え直して送り続ける（11月30日・iPhone がしょっちゅう降りていた）
  loseNext = true;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 6; }));
  const r13b = await page.evaluate(() => KN.dropbox.sync());
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 7; }));
  const r13c = await page.evaluate(() => KN.dropbox.sync());
  t.check("返事を失った自分の最新では降りず、覚え直して上書きを続ける",
    r13b === "failed" && r13c === "sent" && files.get("/kurashi-latest.json").includes("\"dropboxTestMark\":7")
      && (await page.evaluate(() => KN.dropbox.status().sender)) === true
      && (await page.evaluate(() => KN.dropbox.status().stepped)) === false, `${r13b} ${r13c}`);

  // 13c. 閉じた拍が続く：届いたのに返事を失った回のあと、届かなかった回が重なる → 届いた自分の版をまだ見分けて降りない（12月2日）
  loseNext = true;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 8; }));
  const r13d = await page.evaluate(() => KN.dropbox.sync());
  dropNext = true;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 9; }));
  const r13e = await page.evaluate(() => KN.dropbox.sync());
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 10; }));
  const r13f = await page.evaluate(() => KN.dropbox.sync());
  t.check("閉じた拍が二度続いても降りず、届いた自分の版から送り続ける",
    r13d === "failed" && r13e === "failed" && r13f === "sent" && files.get("/kurashi-latest.json").includes("\"dropboxTestMark\":10")
      && (await page.evaluate(() => KN.dropbox.status().stepped)) === false, `${r13d} ${r13e} ${r13f}`);

  // 13d. 断られたあとの確かめ（get_metadata）が通らなかっただけでは降りない（失敗として次の回に）
  loseNext = true;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 11; }));
  const r13g = await page.evaluate(() => KN.dropbox.sync());
  metaFailNext = true;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 12; }));
  const r13h = await page.evaluate(() => KN.dropbox.sync());
  const r13i = await page.evaluate(() => KN.dropbox.sync());
  t.check("確かめが通らなかっただけでは降りず、次の回に送る",
    r13g === "failed" && r13h === "failed" && r13i === "sent" && files.get("/kurashi-latest.json").includes("\"dropboxTestMark\":12")
      && (await page.evaluate(() => KN.dropbox.status().sender)) === true, `${r13g} ${r13h} ${r13i}`);

  // 13e. 閉じた拍に始めた送りを iPhone が止めた（返事が来ない）→ 前に出たら CALL_WAIT（2分）を待たずに切って送り直す。
  //      理由は困ったときの記録へ（12月16日・「Dropbox から返事が来ませんでした」で止まっていた）
  const seen = (v) => page.evaluate((v) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
    document.dispatchEvent(new Event("visibilitychange"));
  }, v);
  await page.evaluate(() => localStorage.removeItem("kaimono-note-errors"));
  hangNext = true;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 13; }));
  await seen("hidden");
  for (let i = 0; i < 50 && !hung; i++) await page.waitForTimeout(100);
  const back = Date.now();
  await seen("visible");
  const mark13 = () => (files.get("/kurashi-latest.json") || "").includes("\"dropboxTestMark\":13");
  while (!mark13() && Date.now() - back < 10000) await page.waitForTimeout(200);
  t.check("隠れている間に始めて返事の来ない送りは、前に出たら待たずに切って送り直す",
    hung === 1 && mark13() && (await page.evaluate(() => KN.dropbox.status().error)) === ""
      && (await page.evaluate(() => KN.dropbox.status().sender)) === true, `${hung} ${mark13()} ${Date.now() - back}ms`);
  const why = await page.evaluate(() => KN.errlog.list().filter((r) => r.kind === "dropbox").map((r) => r.msg));
  t.check("送れなかった理由（どの送り・隠れて始めた・前に出て切った）は困ったときの記録に残る",
    why.length === 1 && /応答がありませんでした/.test(why[0]) && /kurashi-latest/.test(why[0]) && /画面に戻った/.test(why[0]), why.join(" / "));
  await page.evaluate(() => { delete document.visibilityState; });

  // 13f. 大きい最新は一切れずつ（upload_session）。隠れているあいだは一切れも始めず、一切れの途中で隠れたら
  //      その一切れで止まる。前に出たら続きから（はじめから送り直さない）。中身は送り始めたときのもの。
  //      日付の控えは送り直さず、置いた最新を Dropbox の中で写す（12月16日・約2,000万バイトの最新が、開いている
  //      短い間に送り切れず、毎回はじめからだった。12月17日・閉じた拍に始めた一切れが止められ、毎回「返事が来ませんでした」）。
  const latestNow = () => files.get("/kurashi-latest.json") || "";
  const markIn = (n) => latestNow().includes(`"dropboxTestMark":${n},`) || latestNow().includes(`"dropboxTestMark":${n}}`);
  const bigOn = () => page.evaluate(() => (KN.dropbox.chunk ? KN.dropbox.chunk(4096) : 0));
  const settle = async () => { let n = -1; while (n !== sessionCalls.length) { n = sessionCalls.length; await page.waitForTimeout(600); } };
  await bigOn();
  await page.evaluate(() => localStorage.removeItem("kaimono-note-errors"));
  const s0 = sessionCalls.length, hung14 = hung;
  await seen("hidden");
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestBig = Array.from({ length: 12000 }, () => String.fromCharCode(0x4e00 + Math.floor(Math.random() * 4000))).join(""); s.settings.dropboxTestMark = 14; }));
  const r14a = await page.evaluate(() => KN.dropbox.sync());
  const hidden14 = sessionCalls.length - s0;
  hideAtAppend = appendN + 2;
  await seen("visible");
  for (let i = 0; i < 50 && hideAtAppend; i++) await page.waitForTimeout(100);
  await settle();
  const mid14 = sessionCalls.slice(s0).map((c) => c.kind[0] + c.offset).join(",");
  const stopped14 = !markIn(14) && sessionCalls.slice(s0).filter((c) => c.kind === "append_v2").length === 2;
  await seen("visible");
  const back14 = Date.now();
  while (!markIn(14) && Date.now() - back14 < 10000) await page.waitForTimeout(200);
  const ses14 = sessionCalls.slice(s0);
  let parsed14 = false;
  try { parsed14 = JSON.parse(latestNow()).settings.dropboxTestBig.length === 12000; } catch (err) { parsed14 = false; }
  const why14 = await page.evaluate(() => KN.errlog.list().filter((r) => r.kind === "dropbox").length);
  t.check("大きい最新：隠れているあいだは一切れも始めず、途中で隠れたらその一切れで止まり、前に出たら続きから",
    r14a === "paused" && hidden14 === 0 && stopped14 && markIn(14) && parsed14 && hung === hung14
      && ses14.filter((c) => c.kind === "start").length === 1 && ses14.filter((c) => c.kind === "finish").length === 1
      && ses14.every((c) => c.n <= 4096) && why14 === 0 && (await page.evaluate(() => KN.dropbox.status().error)) === "",
    `${r14a} ${hidden14} ${stopped14} ${markIn(14)} ${parsed14} ${why14} | ${mid14} | ${ses14.map((c) => c.kind[0] + c.offset).join(",")}`);
  await page.evaluate(() => { delete document.visibilityState; });

  // 受け取ったのに返事を落とした一切れ：次の回は Dropbox が言う位置から続ける。途中で書き換えても、まず送りかけを届ける。
  const s1 = sessionCalls.length;
  loseAppendAt = appendN + 2;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 15; }));
  const r15a = await page.evaluate(() => KN.dropbox.sync());
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 16; }));
  const r15b = await page.evaluate(() => KN.dropbox.sync());
  const mid15 = markIn(15) && !markIn(16);
  const r15c = await page.evaluate(() => KN.dropbox.sync());
  const ses15 = sessionCalls.slice(s1);
  t.check("返事を落とした一切れは Dropbox の言う位置から続け、送りかけ（15）を届けてから今の中身（16）",
    r15a === "failed" && r15b === "sent" && mid15 && r15c === "sent" && markIn(16)
      && ses15.filter((c) => c.kind === "start").length === 2,
    `${r15a} ${r15b} ${mid15} ${r15c} ${ses15.map((c) => c.kind[0] + c.offset).join(",")}`);

  // 読み直しても送りかけの続きから（12月17日・版の更新や iPhone が閉じ切るたびに、約2,000万バイトをまた0から送っていた）。
  //   中身は送り始めたときのもの（18）。届いたら送りかけ（IndexedDB）を消し、今の中身（19）はそのあと。
  const partLeft = () => page.evaluate(() => new Promise((ok) => {
    const q = indexedDB.open("kaimono-note-dropbox-part");
    q.onsuccess = () => {
      const d = q.result;
      if (!d.objectStoreNames.contains("p")) { d.close(); ok(0); return; }
      const t = d.transaction("p"), g = t.objectStore("p").count();
      t.oncomplete = () => { d.close(); ok(g.result); };
    };
    q.onerror = () => ok(-1);
  }));
  /* 混んだ機械では、前の段（前に出た・開いて8秒）が始めた送りがまだ走っていて、sync() はそれに相乗りして
     その回の答え（"same"）を返す。二度続けて "same" になるまで済ませてから始める。 */
  const drain = async () => { for (let i = 0, same = 0; i < 8 && same < 2; i++) same = (await page.evaluate(() => KN.dropbox.sync())) === "same" ? same + 1 : 0; };
  /* 送りかけは待たずに IndexedDB へ書く（keepPart）。決め打ちの ms でなく、数が揃うまで待つ（上限5秒）。 */
  const partUntil = async (n) => { let v = -1; for (const end = Date.now() + 5000; Date.now() < end; await page.waitForTimeout(100)) if ((v = await partLeft()) === n) break; return v; };
  await drain();
  loseAppendAt = appendN + 2;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 18; }));
  const r18a = await page.evaluate(() => KN.dropbox.sync());
  const kept18 = await partUntil(2);
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.dropbox && KN.store);
  await page.waitForTimeout(300);
  await bigOn();
  const s18 = sessionCalls.length;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 19; }));
  const r18b = await page.evaluate(() => KN.dropbox.sync());
  const ses18 = sessionCalls.slice(s18);
  const mid18 = markIn(18) && !markIn(19);
  const left18 = await partUntil(0);
  const r18c = await page.evaluate(() => KN.dropbox.sync());
  t.check("読み直しても送りかけ（18）の続きから送り（はじめからでない）、届いたら送りかけを消して今の中身（19）",
    r18a === "failed" && kept18 === 2 && r18b === "sent" && mid18 && ses18.length > 0 && ses18[0].kind !== "start"
      && left18 === 0 && r18c === "sent" && markIn(19),
    `${r18a} ${kept18} ${r18b} ${mid18} ${left18} ${r18c} | ${ses18.map((c) => c.kind[0] + c.offset).join(",")}`);

  // 日が変わった最初の回：日付の控えは送り直さず、置いた最新を写す（copy_v2）
  const today = await page.evaluate(() => KN.util.todayKey());
  files.delete(`/daily/kurashi-${today}.json`);
  await page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem("kaimono-note-dropbox"));
    v.lastDay = "2000-01-02";
    localStorage.setItem("kaimono-note-dropbox", JSON.stringify(v));
  });
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.dropbox && KN.store);
  await page.waitForTimeout(300);
  await bigOn();
  const c0 = calls.length;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 17; }));
  const r17 = await page.evaluate(() => KN.dropbox.sync());
  const round17 = calls.slice(c0);
  t.check("大きい最新の日は、日付の控えを Dropbox の中で写す（もう一度は送らない）",
    r17 === "sent" && markIn(17) && files.get(`/daily/kurashi-${today}.json`) === latestNow()
      && round17.some((c) => c.path === "/2/files/copy_v2") && !round17.some((c) => c.path === "/2/files/upload" && /daily/.test(c.arg.path)),
    `${r17} ${round17.map((c) => c.path.split("/").pop()).join(",")}`);

  // 混んでいる（429）・5xx で断られた一切れは、送りかけを捨てずに同じ位置から（12月17日）。
  const s20 = sessionCalls.length;
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 20; }));
  busyAppendAt = appendN + 2;
  const r20a = await page.evaluate(() => KN.dropbox.sync());
  const r20b = await page.evaluate(() => KN.dropbox.sync());
  const ses20 = sessionCalls.slice(s20);
  t.check("混んでいる（429）と断られた一切れは、送りかけを捨てずに同じ位置から",
    r20a === "failed" && r20b === "sent" && markIn(20) && ses20.filter((c) => c.kind === "start").length === 1
      && ses20.filter((c) => c.kind === "append_v2" && c.offset === 8192).length === 2,
    `${r20a} ${r20b} ${markIn(20)} ${ses20.map((c) => c.kind[0] + c.offset).join(",")}`);

  // 空きが中身の10倍無い日は送りかけを持たない（記録の書き込みに場所を残す）。記憶だけで続ける。
  await page.evaluate(() => { navigator.storage.estimate = async () => ({ quota: 1000, usage: 0 }); });
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 21; }));
  loseAppendAt = appendN + 2;
  const r21a = await page.evaluate(() => KN.dropbox.sync());
  await page.waitForTimeout(300);
  const kept21 = await partLeft();
  const s21 = sessionCalls.length;
  const r21b = await page.evaluate(() => KN.dropbox.sync());
  const ses21 = sessionCalls.slice(s21);
  await page.evaluate(() => { delete navigator.storage.estimate; });
  t.check("空きが乏しい日は送りかけを持たず、記憶だけで続きから",
    r21a === "failed" && kept21 === 0 && r21b === "sent" && markIn(21) && ses21.length > 0 && ses21[0].kind !== "start",
    `${r21a} ${kept21} ${r21b} ${markIn(21)} ${ses21.map((c) => c.kind[0] + c.offset).join(",")}`);

  // 14. ほかの端末が役を取った（最新の版が変わった）→ 上書きせずに降りる
  files.set("/kurashi-latest.json", "{\"app\":\"kaimono-note\",\"other\":1}");
  bump("/kurashi-latest.json");
  await page.evaluate(() => KN.store.update((s) => { s.settings.dropboxTestMark = 5; }));
  const r14 = await page.evaluate(() => KN.dropbox.sync());
  t.check("ほかの端末が最新を置いていたら、上書きせずに送る役を降りる",
    r14 === "other" && files.get("/kurashi-latest.json").includes("\"other\":1")
      && (await page.evaluate(() => KN.dropbox.status().sender)) === false, r14);
  /* 送ったことのある端末（lastAt あり）が降りたあとも、役を取り戻す口が出る（前は「いま送る」だけで、押しても
     「ほかの端末から」と出て取り戻せず、受け箱の取り込みも黙って止まったままだった。11月27日・iPhone）。 */
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForTimeout(400);
  /* 降りたことは黙って残らない：設定の頭に一行。押すと Dropbox の紙（取り戻す口）。 */
  const alertRow = () => page.locator(".set-layer:last-child .set-row.is-alert-row", { hasText: "この端末からバックアップが送信されていません" });
  t.check("降りた端末は、設定の頭に「この端末からバックアップを送っていません」が出る",
    (await page.evaluate(() => KN.dropbox.status().stepped)) === true && (await alertRow().count()) === 1);
  await alertRow().first().click();
  await page.waitForTimeout(400);
  t.check("その知らせを押すと Dropbox の紙が開く（取り戻す口がある）",
    (await page.locator(".set-layer:last-child .set-row", { hasText: "この端末から送信" }).count()) === 1);
  await page.evaluate(() => KN.settingsParts.back());
  await page.waitForTimeout(400);
  /* 知らせを経ずに、根っこの頭の Dropbox からも同じ一枚（道は一本：根っこ → Dropbox）。 */
  const dbRow = page.locator(".set-layer:last-child .set-row.is-entry", { hasText: "Dropbox" }).first();
  t.check("降りた端末の頭の Dropbox の値は「別の端末で送信」", (await dbRow.locator(".set-val").innerText()).trim() === "別の端末で送信",
    await dbRow.innerText());
  await dbRow.click();
  await page.waitForTimeout(400);
  const rows14 = await page.locator(".set-layer:last-child .set-row").allTextContents();
  t.check("送っていた端末が降りたら「いま送る」でなく「この端末から送る」",
    rows14.some((r) => r.includes("この端末から送信")) && !rows14.some((r) => r.includes("今すぐ送信")), rows14.join(" / "));

  // 15. 戻すとき：控えに URL の欄が無ければ、今の端末の値を残す（空で上書きしない）
  const urlKept = await page.evaluate(async () => {
    const S = KN.store;
    const f = JSON.parse(S.exportJSON());
    delete f.settings.healthRelayUrl; delete f.settings.dietAiUrl;   // 前の版の書き出しでも同じに
    const file = JSON.stringify(f);
    S.importJSON(file);
    const a = { ...S.get().settings };
    await S.importBackup(file);
    const b = { ...S.get().settings };
    return [a.healthRelayUrl, a.dietAiUrl, b.healthRelayUrl, b.dietAiUrl];
  });
  t.check("URL の無い控えを戻しても、端末の URL は消えない（importJSON・importBackup）",
    JSON.stringify(urlKept) === JSON.stringify([URLS.healthRelayUrl, URLS.dietAiUrl, URLS.healthRelayUrl, URLS.dietAiUrl]), JSON.stringify(urlKept));
  const auto = await page.evaluate(() => JSON.stringify(KN.store.get()).includes("k-relay"));
  t.check("端末の中の記録（自動の控えの元）には URL が残る", auto);

  t.check("ページのエラーが無い", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
