/* 試験の共通の手つき。台本はどれもこれを使う（tests/README.md）。

   - ローカルサーバー（8765）が落ちていたら、ここで立ち上げる。
   - 文脈は serviceWorkers: "block" で作る——初めて開くと Service Worker が
     入れ替わって一度読み直し、試験の途中で画面が組み直されるので。
   - 立ち上げを待ってから 300ms 置く（CLAUDE.md の「テストの回し方」）。 */
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn, spawnSync } = require("child_process");
const zlib = require("zlib");

const PORT = Number(process.env.KN_PORT) || 8765;  // KN_PORT：別の置き場の写しを、手元の編集とぶつからずに試す（tools/rig/snap.sh）
const ROOT = path.resolve(__dirname, "..");
const URL = `http://localhost:${PORT}/index.html`;

function alive() {
  return new Promise((ok) => {
    const req = http.get(URL, (res) => { res.resume(); ok(res.statusCode === 200); });
    req.on("error", () => ok(false));
    req.setTimeout(1000, () => { req.destroy(); ok(false); });
  });
}

/** 生き残った別の写しの配り口（ここが立てたもの）に当てない——新しい台本が古いアプリを見て、どちらの結果も当てにならなくなる。 */
function mine() {
  const ps = spawnSync("pgrep", ["-af", `http.server ${PORT} --directory`], { encoding: "utf8" }).stdout || "";
  const at = (ps.match(/--directory (\S+)$/m) || [])[1];
  if (at && path.resolve(at) !== ROOT) throw new Error(`${PORT} は別の写し（${at}）を配っている。それを止めるか、KN_PORT を替える`);
}

async function ensureServer() {
  if (await alive()) return mine();
  spawn("python3", ["-m", "http.server", String(PORT), "--directory", ROOT],
    { detached: true, stdio: "ignore" }).unref();
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 100));
    if (await alive()) return;
  }
  throw new Error(`サーバーが立ち上がらない（${PORT}）`);
}

/** 頁の中で走る：CSS.supports が field-sizing だけ偽を返す（KN.util.fitFields が偽になり、
    html に fit-fields が付かない＝伸びる欄の CSS も当たらない）。 */
function noFit() {
  const s = CSS.supports.bind(CSS);
  CSS.supports = (...a) => !/field-sizing/.test(a.join(" ")) && s(...a);
}

/** 頁の中で走る：どの器でもスクロールの錨を働かせない（iOS 26 までの Safari と同じ。roadmap-3.1 の S1）。 */
function noAnchor() {
  const sh = new CSSStyleSheet();
  sh.replaceSync("*, *::before, *::after { overflow-anchor: none !important; }");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh];
}

/** 頁の中で走る：押しても欄からカーソルが動かない（iOS の Safari。ボタン・行を押しても、打っている欄は
    フォーカスを持ったまま——キーボードも上がったまま）。Chromium は押したボタンへフォーカスを移すので、
    「押した瞬間にはもう打っていない」を前提にした書き方が、ここでは通ってしまう。 */
function iosFocus() {
  const typing = (el) => el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable
    || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|reset|file|range|color)$/.test(el.type)));
  document.addEventListener("mousedown", (e) => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t || typing(t) || t.closest("label")) return;
    if (typing(document.activeElement)) e.preventDefault();
  }, true);
}

/** "HH:MM[:SS]" → 今日のその時刻（手元の時間帯）。一つの台本の頁はみな一本の時計に：最初に決めた時刻から、そのあと
    経った時間だけ進めて始める（あとで開いた二台めの時計が一台めより遅れて、「あと」の直しが古く見えた。
    10月17日、T1 の notes-sync）。 */
let clock0 = null;
function clockAt(hms) {
  if (!clock0) {
    const [h, m, s] = hms.split(":").map(Number);
    const d = new Date();
    d.setHours(h, m || 0, s || 0, 0);
    clock0 = { at: d.getTime(), real: Date.now() };
  }
  return new Date(clock0.at + (Date.now() - clock0.real));
}

/** WebKit は、台本が止めた・偽物が返した Dropbox への要求を「access control checks」の頁のエラーとして出すことがある。それは数えない
    （文中の URL は「https: /…」と崩れて届く。形に頼らず二語で見る）。「ResizeObserver loop」も数えない——アプリが困ったときの記録から外す無害な知らせ（js/errlog.js）に物差しを揃える。 */
const abortNoise = (e) => /ResizeObserver loop/i.test(String(e)) ||
  (process.env.KN_BROWSER === "webkit" && /dropbox(api)?\.com/.test(String(e)) && /access control checks/.test(String(e)));

/** 新しい文脈で開いて、立ち上がるまで待つ。{ browser, ctx, page, errors }
    before(ctx, page) は開く前に呼ぶ（CPU を遅くする・見張りを仕込む、など）。
    unfold：畳んだ面（js/util.js の FOLDED）のうち、開いて確かめるものの名前。読み直しても開いたまま。
    stamps：時計を止めても、事象の時刻（e.timeStamp）は本物のまま（CDP の timestamp が届く）。playwright の時計は
    e.timeStamp を「頁が初めて読んだ時刻」にすり替えるので、重い機械では指の速さが読み違えられる（tests/README.md）。 */
async function open({ viewport = { width: 390, height: 844 }, before, touch = false, timezoneId, nudge = false, moment = false, bookFirst = false, weekFirst = false, live = false, unfold = [], scrollbars = false, stamps = false, disk = false } = {}) {
  await ensureServer();
  /* playwright はここで読む——ブラウザの要らない台本（registry）が、playwright の
     無いところでも走れるように。 */
  /* KN_BROWSER=webkit：WebKit で開く（毎朝の全部の二つ目の列。roadmap-3.2 の G3）。CDP・page.coverage は Chromium だけ。 */
  /* scrollbars：送り棒が場所を取る（Windows の形）。試験の Chromium は既定で棒を隠すので、その引数を外して開く。 */
  const webkit = process.env.KN_BROWSER === "webkit";
  /* 外へは出られない（試験は外に触れない）：外の宛先は空き口を代理にして、つながらずに落ちる。台本の route は先に当たる。
     route は頁が去る瞬間に始まった要求を素通しする（lost-record の鍵の取り直し）——それもここで止まる。WebKit は手元で確かめられないので Chromium だけ。
     KN_NET_GUARD：数えるときは、宛先を書き留めて断る代理をここに渡す。 */
  const engine = require("playwright")[webkit ? "webkit" : "chromium"];
  const launch = webkit ? {} : { proxy: { server: process.env.KN_NET_GUARD || "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" },
    ...(scrollbars ? { ignoreDefaultArgs: ["--hide-scrollbars"] } : {}) };
  /* KN_TZ=Asia/Tokyo：頁の時間帯（台本が timezoneId を渡していれば、そちらが勝つ）。機械と門は UTC なので、
     日本の朝（0〜9時。UTC ではまだ前の日）にだけ出る取り違えは、ふだんの回し方では見えない。
     台本の側の日付も揃えるなら、node にも同じ TZ を渡す（`TZ=Asia/Tokyo KN_TZ=Asia/Tokyo KN_CLOCK=07:30`）。 */
  const tz = timezoneId || process.env.KN_TZ;
  const cx = { serviceWorkers: "block", viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}), ...(tz ? { timezoneId: tz } : {}) };
  /* disk：端末と同じく、置き場をディスクに持つ文脈で開く（既定の使い捨ては、置き場をメモリに持つ）。 */
  const dir = disk ? fs.mkdtempSync(path.join(os.tmpdir(), "kn-")) : null;
  const ctx = dir ? await engine.launchPersistentContext(dir, { ...launch, ...cx }) : await (await engine.launch(launch)).newContext(cx);
  const browser = dir ? { close: async () => { await ctx.close(); fs.rmSync(dir, { recursive: true, force: true }); } } : ctx.browser();
  const page = (dir && ctx.pages()[0]) || await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!abortNoise(e)) errors.push(String(e)); });
  /* CSP（R29）が何かを止めたら、それもエラーとして数える——iPhone で黙って
     動かなくなる種類なので。 */
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) errors.push(`CSP: ${m.text().slice(0, 200)}`);
  });
  /* 週に一度の控えのトースト（settings-backup.js）は、ほかの台本の邪魔をしないよう
     止めておく。確かめる台本だけ `nudge: true`。 */
  if (!nudge) await ctx.addInitScript(() => { try { localStorage.setItem("kn-export-nudge", "9999-12-31"); } catch (_) {} });
  /* 暦の日の一度きり（js/moment.js）も同じく止めておく。確かめる台本だけ `moment: true`。 */
  if (!moment) await ctx.addInitScript(() => { try { localStorage.setItem("kn-moment-seen", "9999-12-31"); } catch (_) {} });
  /* 案内（js/tour.js）も見た印を付けておく。確かめる台本は印を消してから（tests/social.js）。 */
  await ctx.addInitScript(() => { try { localStorage.setItem("kn-tour", "social"); } catch (_) {} });
  /* ＋の新しいノートは先にノートブックの小窓（2026年10月15日）。確かめる台本だけ `bookFirst: true`。 */
  if (!bookFirst) await ctx.addInitScript(() => { try { sessionStorage.setItem("kn-book-first", "off"); } catch (_) {} });
  /* ノートの本文は、ほかの台本では印の書く欄（.js-text）で打つ（見たままは 2026年10月21日から既定。js/note-live.js）。
     見たままを確かめる台本だけ `live: true`（tests/note-live.js）。 */
  if (!live) await ctx.addInitScript(() => { try { localStorage.setItem("kn-note-marks", "1"); } catch (_) {} });
  /* やることは開いたときは今日の面（2026年10月20日。以前は週）。ほかの台本は席の二度押しが何もしない。週の面から始める台本だけ `weekFirst: true`。 */
  await ctx.addInitScript((f) => { try { sessionStorage.setItem("kn-todo-face", f); } catch (_) {} }, weekFirst ? "week" : "today");
  /* 今日の面の一日の道は畳んだ帯から（R3、2026年11月11日）。道を見る台本は `road: true` で、ひらいた姿から（前の台本をそのまま回す）。 */
  /* 畳んだ面を開く：util.js が KN.util を置いた瞬間に、その名前を FOLDED から外す（アプリに試験の口を作らない）。 */
  if (unfold.length) await ctx.addInitScript((names) => {
    const KN = (window.KN = window.KN || {});
    let u;
    Object.defineProperty(KN, "util", { configurable: true, enumerable: true, get: () => u,
      set: (v) => { u = v; if (v && v.FOLDED) names.forEach((n) => v.FOLDED.delete(n)); } });
  }, unfold);
  /* KN_NO_FIT=1：伸びる欄を、field-sizing の効かない端末の道（JS が測る）で回す（roadmap-3.1 の S2）。 */
  if (process.env.KN_NO_FIT) await ctx.addInitScript(noFit);
  /* KN_NO_ANCHOR=1：スクロールの錨の無い端末（iOS 26 まで）の道で回す（roadmap-3.1 の S1）。 */
  if (process.env.KN_NO_ANCHOR) await ctx.addInitScript(noAnchor);
  /* KN_IOS_FOCUS=1：押しても欄からカーソルが動かない端末（iOS の Safari）の道で回す（iosFocus）。 */
  if (process.env.KN_IOS_FOCUS) await ctx.addInitScript(iosFocus);
  /* KN_PAIRS=ファイル：残した器と、捨てたほうの器の手の違いを書き出す（下の keepPairs）。 */
  if (process.env.KN_PAIRS) await keepPairs(ctx, (line) => fs.appendFileSync(process.env.KN_PAIRS, `${path.basename(process.argv[1] || "", ".js")}｜${line}\n`));
  /* KN_CLOCK=23:59:55：今日のその時刻から時計を進めて回す（日付の境目で落ちる台本を洗う。
     roadmap-seamless の N10）。台本が自分で時計を止めていれば、そちらが勝つ。 */
  if (stamps) await ctx.addInitScript(() => { window.__knStamp = [Object.getOwnPropertyDescriptor(Event.prototype, "timeStamp"), performance.now.bind(performance)]; });
  if (process.env.KN_CLOCK) await page.clock.install({ time: clockAt(process.env.KN_CLOCK) });
  if (before) await before(ctx, page);
  /* 時計が差し替えたあとで本物へ戻す。頁の performance.now（作り物）との差は最初に一度だけ測って足す。 */
  if (stamps) await ctx.addInitScript(() => {
    const [d, now] = window.__knStamp || [];
    if (!d || !d.get) return;
    let off = null;
    Object.defineProperty(Event.prototype, "timeStamp", { configurable: true, enumerable: d.enumerable,
      get() { if (off === null) off = performance.now() - now(); return d.get.call(this) + off; } });
  });
  if (process.env.KN_CSS_COVER) await coverCSS(browser, page, process.env.KN_CSS_COVER);
  await page.goto(URL);
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  return { browser, ctx, page, errors };
}

/** 描き直しで残した器（js/keep.js の box）と、捨てたほうの器の手を見比べ、違えば say に一行。姿によって手が付いたり付かなかったりする
    器は、残すと手が足りない（畳んだ姿で組んだ頭に、開いたあとの長押しが無かった）。keep.js は頁へ配る字の上でだけ書きかえる（アプリに試験の口を作らない）。 */
async function keepPairs(ctx, say) {
  await ctx.addInitScript(() => {
    const hands = new WeakMap(), own = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, opt) {
      if (this instanceof Element && fn) { if (!hands.has(this)) hands.set(this, []); hands.get(this).push(`${type} ${String(fn.handleEvent || fn).replace(/\s+/g, " ").slice(0, 90)}`); }
      return own.call(this, type, fn, opt);
    };
    const seen = new Set(), of = (e) => (hands.get(e) || []).slice().sort();
    window.__pair = (o, n) => {
      const a = of(o), b = of(n);
      if (a.join("\n") === b.join("\n")) return;
      const line = `${o.nodeName.toLowerCase()}.${(o.getAttribute("class") || "").trim().replace(/\s+/g, ".")}｜残した器に無い手：${b.filter((x) => !a.includes(x)).join(" ／ ") || "-"}｜残した器だけの手：${a.filter((x) => !b.includes(x)).join(" ／ ") || "-"}`;
      if (!seen.has(line)) { seen.add(line); window.__pairSay(line); }
    };
  });
  await ctx.exposeBinding("__pairSay", (_, line) => say(line));
  await ctx.route(/\/js\/keep\.js/, (route) => route.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(ROOT, "js/keep.js"), "utf8")
    .replace("boxes.get(o).now = now(n);   //", "__pair(o, n), boxes.get(o).now = now(n);   //").replace("  function into(o, n, quiet) {", "  function into(o, n, quiet) {\n    __pair(o, n);") }));
}

/** CSS の当たりを集める（docs/roadmap-2.0.md の V3。tools/css-unused.js が KN_CSS_COVER に
    置き場を渡したときだけ）。読み直しをまたいで足し、browser.close() の前に一つの JSON に書く。
    見るのは open() の開いた頁だけ（台本があとで開く頁は数えない）。 */
let coverN = 0;
async function coverCSS(browser, page, dir) {
  await page.coverage.startCSSCoverage({ resetOnNavigation: false });
  const close = browser.close.bind(browser);
  browser.close = async (...a) => {
    try {
      const out = (await page.coverage.stopCSSCoverage())
        .filter((e) => /\/css\/[^/]+\.css/.test(e.url))
        .map((e) => ({ url: e.url, ranges: e.ranges }));
      fs.mkdirSync(dir, { recursive: true });
      const name = path.basename(process.argv[1] || "x", ".js");
      fs.writeFileSync(path.join(dir, `${name}-${process.pid}-${coverN++}.json`), JSON.stringify(out));
    } catch (e) { /* 頁がもう閉じている——その回は数えない */ }
    return close(...a);
  };
}

/** 数えるだけの小さな見張り。最後に done() で結果を出し、落ちたら終了コード 1。
    通った行は KN_VERBOSE=1 のときだけ出す（2026年10月4日。出力は毎回の会話に載るので、
    ふだんは NG の行と「題: 通った/数えた」だけ）。 */
function checker(title) {
  const fails = [];
  const verbose = !!process.env.KN_VERBOSE;
  let n = 0;
  return {
    check(name, ok, detail) {
      n++;
      if (ok) { if (verbose) console.log(`  ok  ${name}`); }
      else { fails.push(name); console.log(`  NG  ${name}${detail ? `\n      ${detail}` : ""}`); }
    },
    done() {
      console.log(`${title}: ${n - fails.length}/${n}`);
      if (fails.length) process.exitCode = 1;
    },
  };
}

/* 試験用の問いの元（store.asks）。本物は利用者の端末にだけあり、配る器には無い（docs/thinking.md）。
   page.evaluate((a) => KN.store.setAsks(a), ASKS) で入れる。字は無難なものだけ。 */
const ASKS = [
  ["考える", 1, "試験の出典A", "試験の文脈A", "いま気になっている本の一文を一つ。"],
  ["考える", 2, "試験の出典B", "試験の文脈B", "最近、考えが変わったことは何か？"],
  ["考える", 3, "試験の出典C", "試験の文脈C", "十年後に読み返したい問いは何か？"],
  ["暮らし", 1, "試験の出典D", "試験の文脈D", "今週いちばん静かだった時間はいつか？"],
  ["暮らし", 2, "試験の出典E", "試験の文脈E", "部屋の中で手放せるものは何か？"],
  ["暮らし", 3, "試験の出典F", "試験の文脈F", "暮らしの中で守りたい決まりは何か？"],
  ["働く", 1, "試験の出典G", "試験の文脈G", "今日の仕事で楽しかった場面は？"],
  ["働く", 2, "試験の出典H", "試験の文脈H", "人に教えるとき大事にしていることは？"],
  ["働く", 3, "試験の出典I", "試験の文脈I", "仕事は人生の中の何なのか？"],
].map(([g, w, from, hint, q]) => ({ g, w, from, hint, q }));

/* 見直しの小窓を開く。頭の一行は週の面の選ぶ紙へ移った（docs/todo-items.md の段3）：週 → 選ぶ → 一件ずつ。
   見直すものが無ければ false（開いた小窓は閉じる）。 */
async function openReview(page) {
  await page.locator('#screen-todo .wk-faces .seg-btn[data-face="week"]').first().click();
  await page.waitForTimeout(500);
  const pick = page.locator("#screen-todo .wk-pick");
  if (!(await pick.count())) return false;
  await pick.first().click();
  await page.waitForTimeout(600);
  const one = page.locator(".note-pop.is-choose.is-open .pk-review");
  if (!(await one.count())) { await page.keyboard.press("Escape"); await page.waitForTimeout(300); return false; }
  await one.click();
  await page.waitForTimeout(700);
  return true;
}

/* 今日を書く紙を開く（daily の札の行に書く口は無い。quick.js の「日記を書く」と同じ呼び方で）。 */
async function pen(page) {
  await page.evaluate(() => { KN.screens.archive.goDay(KN.util.todayKey()); KN.app.showScreen("todo"); });
  await page.waitForTimeout(400);
  await page.evaluate(() => KN.screens.archive.pen(KN.util.todayKey()));
}

/** 届いた本文を字に。Dropbox へ送る控えは gzip（保1 ⑤）なので解いてから。分けて送る途中の切れなど解けないものは字のまま。 */
function unzText(buf) {
  if (!buf) return "";
  if (buf.length > 1 && buf[0] === 0x1f && buf[1] === 0x8b) { try { return zlib.gunzipSync(buf).toString("utf8"); } catch (_) { /* 途中 */ } }
  return Buffer.from(buf).toString("utf8");
}

/** 偽の Dropbox（tests/restore-drill.js・desk-windows.js）。`on` は page か context（窓二つで分け合う）。
    files（path → 中身）は端末をまたいで一つ渡す。uploads に置いた path を足す。 */
async function fakeDropbox(on, files, uploads) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization, Content-Type, Dropbox-API-Arg, *", "Access-Control-Allow-Methods": "POST, OPTIONS" };
  /* WebKit の傍受は Blob の本文を見せない（postData が null）。WebKit のときだけ、Dropbox へ送る Blob を字にしてから送らせる。 */
  if (process.env.KN_BROWSER === "webkit") await on.addInitScript(() => {
    const f = window.fetch;
    window.fetch = async (u, init) => {
      if (init && init.body instanceof Blob && /dropboxapi\.com/.test(String(u))) {
        const headers = new Headers(init.headers || {});
        if (!headers.has("Content-Type") && init.body.type) headers.set("Content-Type", init.body.type);
        let blob = init.body;
        /* 縮めた控え（保1 ⑤）は字に戻して見せる（字にすると gzip のバイト列が崩れる）。 */
        const h2 = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
        if (h2[0] === 0x1f && h2[1] === 0x8b) {
          try { blob = await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).blob(); } catch (_) { /* 途中の切れ */ }
        }
        init = { ...init, headers, body: await blob.text() };
      }
      return f.call(window, u, init);
    };
  });
  const text = (req) => { const b = req.postDataBuffer(); return b ? b.toString("utf8") : ""; };
  /* files.revs を渡せば、同じ files を分け合う端末どうしで版も一つ（ほかの端末が置いたのが、版の違いで分かる）。 */
  const revs = files.revs || new Map();
  let own = 0;
  const next = () => (files.revs ? `r${(files.n = (files.n || 0) + 1)}` : `r${++own}`);
  const json = (route, status, obj) => route.fulfill({ status, headers: { ...cors, "Content-Type": "application/json" }, body: JSON.stringify(obj) });
  await on.route(/https:\/\/(api|content|notify)\.dropboxapi\.com\/.*/, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors, body: "" });
    const u = new globalThis.URL(req.url());   // この器の URL は頁の住所（字）
    const h = req.headers();
    const arg = h["dropbox-api-arg"] ? JSON.parse(h["dropbox-api-arg"]) : null;
    if (u.pathname === "/oauth2/token") {
      const f = Object.fromEntries(new URLSearchParams(text(req)));
      return json(route, 200, { access_token: "acc", expires_in: 14400, token_type: "bearer", ...(f.grant_type === "authorization_code" ? { refresh_token: "ref" } : {}) });
    }
    if (u.pathname === "/2/files/upload") {
      if (arg.mode === "add" && files.has(arg.path)) return json(route, 409, { error_summary: "path/conflict/file/.." });
      if (arg.mode && arg.mode[".tag"] === "update" && revs.get(arg.path) !== arg.mode.update) return json(route, 409, { error_summary: "path/conflict/file/.." });
      files.set(arg.path, unzText(req.postDataBuffer()));
      uploads.push(arg.path);
      revs.set(arg.path, next());
      return json(route, 200, { name: arg.path.split("/").pop(), rev: revs.get(arg.path) });
    }
    if (u.pathname === "/2/files/list_folder") {
      const entries = [...files.keys()].filter((p) => p.startsWith("/daily/"))
        .map((p) => ({ ".tag": "file", name: p.slice(7), server_modified: `${(/(\d{4}-\d\d-\d\d)/.exec(p) || [0, "2026-10-01"])[1]}T03:00:00Z`, size: files.get(p).length }));
      return json(route, 200, { entries, has_more: false, cursor: "c" });
    }
    if (u.pathname === "/2/files/get_metadata") {
      const { path } = JSON.parse(text(req));
      if (!files.has(path)) return json(route, 409, { error_summary: "path/not_found/.." });
      if (!revs.has(path)) revs.set(path, next());
      return json(route, 200, { ".tag": "file", name: path.slice(1), rev: revs.get(path), server_modified: "2026-10-31T03:00:00Z", size: files.get(path).length });
    }
    if (u.pathname === "/2/files/download") {
      if (!files.has(arg.path)) return json(route, 409, { error_summary: "path/not_found/.." });
      return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "application/octet-stream" }, body: files.get(arg.path) });
    }
    if (u.pathname === "/2/files/delete_v2") return json(route, 200, {});
    return json(route, 409, { error_summary: "path/not_found/.." });
  });
}

/* 買うもの・価格は帯に席が無い：daily の頭の行のかごから（docs/shopping.md「daily のかご」）。 */
async function toShop(page, { to = "list", tap = false } = {}) {
  const press = (sel) => (tap ? page.tap(sel) : page.click(sel));
  const shop = ["list", "prices"];
  const now = () => page.evaluate(() => KN.app.activeScreen());
  if (!shop.includes(await now())) {
    if (await now() !== "todo") {
      await press('#tabbar .tab[data-tab="todo"]');
      await page.waitForFunction(() => KN.app.activeScreen() === "todo");
    }
    await press("#screen-todo .wk-cart");
    await page.waitForFunction((shop) => shop.includes(KN.app.activeScreen()), shop);
  }
  if (await now() === to) return;
  await press(`.screen.is-active .shop-faces [data-face="${to}"]`);
  await page.waitForFunction((to) => KN.app.activeScreen() === to, to);
}

/* iPhone のふり：WebKit の `<input type="checkbox" switch>` の指の扱い（CheckboxInputType.cpp・HTMLLabelElement.cpp・EventHandler.cpp）を写す。
   震えた拍を __sw.ticks に、つまみが握ったままのマウスの行き先を __sw.cap に。app より先に登録するので、init script で入れる（js/feel.js の試験）。 */
function switchModel(ua) {
  Object.defineProperty(Navigator.prototype, "userAgent", { get: () => ua });
  delete Navigator.prototype.vibrate;
  const W = (window.__sw = { ticks: [], starts: [], clicks: [], lose: false });
  const S = new WeakMap(), st = (el) => { if (!S.has(el)) S.set(el, {}); return S.get(el); };
  const isSw = (el) => !!el && el.nodeName === "INPUT" && el.type === "checkbox" && el.hasAttribute("switch");
  const drawn = (el) => el.isConnected && el.getClientRects().length > 0;
  const name = (el) => { const h = el && el.closest && (el.closest("feel-pad") || el).parentElement; return h ? `${h.nodeName.toLowerCase()}.${String(h.className).split(" ").filter(Boolean).slice(0, 2).join(".")}` : "(離れた)"; };
  const ch = new MessageChannel(), q = [];
  ch.port1.onmessage = () => { const f = q.shift(); if (f) f(); };
  const after = (f) => { q.push(f); ch.port2.postMessage(0); };      // 既定の動き：見張りがぜんぶ走ったあと
  /* つまみが指を追いはじめると、以後のマウスの出来事は全部そのつまみへ行く（EventHandler の capturing element）。 */
  W.cap = null;
  const stop = (el) => { const s = st(el); s.track = s.changed = false; if (W.cap === el) W.cap = null; };
  const C = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked");
  Object.defineProperty(HTMLInputElement.prototype, "checked", { ...C, set(v) { if (isSw(this) && C.get.call(this) !== !!v) stop(this); C.set.call(this, v); } });
  const tick = (why, el) => W.ticks.push({ why, on: name(el), t: performance.now() });
  const local = (el, x) => { const r = el.getBoundingClientRect(); return { x: x - r.left, w: r.width, h: r.height }; };
  addEventListener("touchstart", (e) => {
    const el = e.target; W.starts.push(el);
    if (!(el instanceof HTMLInputElement)) return;
    const n = e.targetTouches.length, x = e.changedTouches[0].clientX;
    after(() => {
      const s = st(el);
      if (e.defaultPrevented) return;
      if (!isSw(el) || el.disabled || !drawn(el)) { stop(el); return; }
      if (n !== 1) return;
      clearTimeout(s.tm);
      s.tm = setTimeout(() => { if (!isSw(el) || !drawn(el)) return; s.track = true; W.cap = el; s.changed = false; s.vis = el.checked; s.start = local(el, x).x; }, 200);
    });
  }, { capture: true, passive: true });
  addEventListener("touchmove", (e) => {
    const el = e.target; if (!(el instanceof HTMLInputElement)) return;
    const x = [...e.targetTouches].map((t) => t.clientX)[0];
    after(() => {
      const s = st(el);
      if (e.defaultPrevented) return;
      if (!isSw(el) || !drawn(el)) { stop(el); return; }
      if (!s.track || x == null) return;
      const g = local(el, x), left = !s.vis; let mid = g.w / 2;
      if (!s.changed) { const no = g.w - g.h, off = g.w * .4; if (left && s.start > no) mid = s.start + off; else if (!left && s.start < no) mid = s.start - off; }
      if ((g.x < mid) !== left) { s.changed = true; s.vis = !s.vis; tick("またぐ", el); }
    });
  }, { capture: true, passive: true });
  ["touchend", "touchcancel"].forEach((n) => addEventListener(n, (e) => {
    const el = e.target; if (!(el instanceof HTMLInputElement)) return;
    after(() => { const s = st(el); if (e.defaultPrevented) return; if (isSw(el) && drawn(el)) { clearTimeout(s.tm); s.skip = s.track && s.changed; } stop(el); });
  }, { capture: true, passive: true }));
  /* click：本物だけ。 */
  addEventListener("click", (e) => {
    const el = e.target;
    if (W.lose && e.isTrusted) { e.stopImmediatePropagation(); e.preventDefault(); return; }   // 端末が click をよこさなかったことに
    W.clicks.push({ el, trusted: e.isTrusted, live: el.isConnected, sw: !!(el.classList && el.classList.contains("feel-switch")) });
    if (!isSw(el) || !e.isTrusted) return;
    const s = st(el), skip = s.skip || (s.track && s.changed);
    s.skip = false; stop(el);
    if (!skip) tick("押す", el);
  }, { capture: true });
}

module.exports = { switchModel, toShop, abortNoise, fakeDropbox, unzText, open, checker, ensureServer, noFit, noAnchor, openReview, pen, URL, ROOT, ASKS };
