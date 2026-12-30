/* 電波なしで開けるか（R21）。

   ほかの台本はどれも Service Worker を止めて開く（lib.js）。だから「電波の無いときに
   開けるか」は、どれも見ていなかった。ここだけ止めずに開く。

   **アプリを開かずに Service Worker だけを入れる**（manifest の頁から register する）。
   アプリを先に開くと、Service Worker が「ネットで取ったものも控えに足す」ので、
   ASSETS に足し忘れたファイルも最初の読み直しで埋まり、足し忘れが見えなくなる
   （一度そうして通ってしまった）。入れたばかりの控え＝ ASSETS ぶんだけで、
   ctx.setOffline(true) → アプリを開く → js・css がどれも控えから・4タブが出る・
   エラー0・書いて読み直しても残る。

   sw.js の install は `Promise.allSettled` で入れるので、ASSETS に在るのに取れない
   ファイルがあっても黙って飛ばす。控えの中身も一つずつ突き合わせる。

   電波の切り方：ctx.setOffline(true) だけでは、Service Worker 自身の fetch は外へ出て
   しまう（足し忘れのファイルを、電波なしのはずがネットから取ってきて通った）。だから
   この台本だけ**自分のサーバー**（ほかの台本と別の origin）を立て、切るときは
   サーバーごと落とす。 */
const fs = require("fs");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const { chromium } = require("playwright");
const { checker, ROOT } = require("./lib");

const PORT = (Number(process.env.KN_PORT) || 8765) + 1000;   // 並べて回した門どうしが、互いの配り口を止めないように
const APP = `http://localhost:${PORT}/index.html`;
function alive() {
  return new Promise((ok) => {
    const req = http.get(APP, (res) => { res.resume(); ok(res.statusCode === 200); });
    req.on("error", () => ok(false));
    req.setTimeout(1000, () => { req.destroy(); ok(false); });
  });
}
async function startServer() {
  const srv = spawn("python3", ["-m", "http.server", String(PORT), "--directory", ROOT], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    await new Promise((r) => setTimeout(r, 100));
    if (await alive()) return srv;
  }
  srv.kill();
  throw new Error(`サーバーが立ち上がらない（${PORT}）`);
}

const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const assets = [...read("sw.js").match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
const index = read("index.html");
/* index.html が開くときに読むもの（apple-touch-icon はホーム画面に置くときだけ）。 */
const needs = [
  ...[...index.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]),
  ...[...index.matchAll(/<link rel="(?:stylesheet|icon|manifest)" href="([^"]+)"/g)].map((m) => m[1]),
];

const TABS = ["archive", "todo", "list", "diet"];

(async () => {
  if (await alive()) throw new Error(`${PORT} がもう使われている（前の試験の残り？）`);
  const server = await startServer();
  const t = checker("offline");
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // 週に一度の控えのトーストは止める（lib.js の open() と同じ）
  await ctx.addInitScript(() => { try { localStorage.setItem("kn-export-nudge", "9999-12-31"); } catch (_) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) errors.push(`CSP: ${m.text().slice(0, 200)}`);
  });

  /* ---- Service Worker だけを入れる（アプリの頁は開かない） ---- */
  await page.goto(new URL("manifest.webmanifest", APP).href);
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
  });
  const cached = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((n) => n.startsWith("kaimono-note-"));
    const out = [];
    for (const n of names) {
      (await (await caches.open(n)).keys()).forEach((r) => out.push(new URL(r.url).pathname.replace(/^\//, "") || "./"));
    }
    return { names, paths: out };
  });
  t.check("控えは一つ（kaimono-note-…）", cached.names.length === 1, cached.names.join(", "));
  const notCached = assets.filter((a) => !cached.paths.includes(a));
  t.check(`ASSETS（${assets.length}）がどれも控えに入った`, !notCached.length, notCached.join(", "));
  const notNeeded = needs.filter((a) => !cached.paths.includes(a));
  t.check(`index.html が読むもの（${needs.length}）がどれも入れたばかりの控えにある`, !notNeeded.length,
    notNeeded.join(", "));

  /* ---- 電波を切って、初めてアプリを開く ---- */
  server.kill();
  for (let i = 0; i < 30 && await alive(); i++) await new Promise((r) => setTimeout(r, 100));
  await ctx.setOffline(true);
  const served = new Map();
  page.on("response", (r) => {
    const p = new URL(r.url()).pathname.replace(/^\//, "");
    if (/^(js|css)\//.test(p)) served.set(p, `${r.status()}${r.fromServiceWorker() ? "" : " ネットから"}`);
  });
  await page.goto(APP);
  const booted = await page.waitForFunction(() => window.KN && KN.store && KN.app,
    null, { timeout: 15000 }).then(() => true, () => false);
  t.check("電波なしで KN が立ち上がる", booted);
  if (!booted) { t.check("エラー0", !errors.length, errors.join(" / ")); await browser.close(); t.done(); return; }
  await page.waitForTimeout(300);
  t.check("電波が切れている（navigator.onLine が false）", !(await page.evaluate(() => navigator.onLine)));
  t.check("Service Worker の控えから開いた（controller あり）",
    await page.evaluate(() => !!navigator.serviceWorker.controller));
  const need = needs.filter((a) => /^(js|css)\//.test(a));
  const bad = need.filter((a) => served.get(a) !== "200").map((a) => `${a}（${served.get(a) || "来ない"}）`);
  t.check(`js・css（${need.length}）がどれも控えから 200`, !bad.length, bad.join(", "));

  for (const id of TABS) {
    await page.evaluate((x) => KN.app.showScreen(x), id);
    await page.waitForFunction((x) => {
      const s = document.getElementById(`screen-${x}`);
      return s && !s.hidden && s.classList.contains("is-active");
    }, id, { timeout: 5000 }).catch(() => {});
    const r = await page.evaluate((x) => {
      const s = document.getElementById(`screen-${x}`);
      const box = s.getBoundingClientRect();
      return { shown: !s.hidden, kids: s.querySelectorAll("*").length, w: box.width, h: box.height };
    }, id);
    t.check(`電波なしで ${id} が描ける`, r.shown && r.kids > 10 && r.w > 300 && r.h > 300, JSON.stringify(r));
  }

  /* 書いて、電波なしのまま読み直しても残る。 */
  const title = "電波なしの試験の用事";
  await page.evaluate((x) => { KN.store.addTodo({ title: x, due: KN.util.todayKey() }); KN.store.flush(); }, title);
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  t.check("電波なしで書いたものが読み直しても残る",
    await page.evaluate((x) => KN.store.get().todos.some((d) => d.title === x), title));

  /* ---- 起動の顔（js/face.js）：離れたときの画面が、組む前に出る ---- */
  const hidden = (on) => page.evaluate((h) => {
    if (h) Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    else delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  }, on);
  /** その席で離れて、置かれた顔の字を返す。 */
  const leave = async (seat, before) => {
    await page.evaluate((s) => KN.app.showScreen(s), seat);
    await page.waitForTimeout(700);
    if (before) await page.evaluate(before);
    await page.evaluate(() => caches.delete("kurashi-face"));
    await hidden(true);
    await page.waitForFunction(() => caches.open("kurashi-face").then((c) => c.match("js/_face.js")).then((r) => !!r), null, { timeout: 5000 });
    await hidden(false);
    return page.evaluate(() => caches.open("kurashi-face").then((c) => c.match("js/_face.js")).then((r) => r.text()));
  };
  /** 次の起動を、組む手前で止めて見る（KN_LEAVING＝入れ替わる途中と同じ止め方）。later は離れてからの ms。 */
  const nextFace = async ({ later = 0, stop = true, tap = null } = {}) => {
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(String(e)));
    /* 先の時刻にするのは、この頁の Date だけ。p.clock は開いている頁ぜんぶに効き、元の頁の時計が 0.1秒まで先に出る——次の頁が
       速く開いた回は、離れた時刻がまだ来ていないことになり、骨組みの顔に落ちた。 */
    if (later) await p.addInitScript((ms) => { const D = Date; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + ms); } static now() { return D.now() + ms; } }; }, later);
    if (stop) await p.addInitScript(() => { window.KN_LEAVING = true; });
    /* 顔が出ていて、本物がまだ無いうちに押す（tap[0] … 顔の中の相手、tap[1] … 先に書き換える名）。 */
    if (tap) await p.addInitScript(([sel, name]) => {
      const go = () => {
        const b = window.KN_FACE_TAP && document.querySelector(`#kn-face ${sel}`);
        if (!b) return void requestAnimationFrame(go);
        if (name) b.setAttribute("aria-label", name);
        const c = b.getBoundingClientRect(), o = { clientX: c.left + c.width / 2, clientY: c.top + c.height / 2, bubbles: true };
        window.__early = !(window.KN && KN.app && KN.app.activeScreen && document.querySelector("#tabbar .tab"));
        ["pointerdown", "pointerup"].forEach((n) => document.body.dispatchEvent(new PointerEvent(n, o)));
        KN_FACE_TAP.t = Infinity;   // 混んだ機械では組み終わりが遅い。古い一押しを捨てる決まりに触れないように
      };
      go();
    }, tap);
    await p.goto(APP);
    await p.waitForFunction(() => document.readyState === "complete");
    if (!stop) await p.waitForFunction(() => window.KN && KN.app && document.getElementById("tabbar").childElementCount);
    return p;
  };
  const faceOf = (p) => p.evaluate(() => {
    const f = document.getElementById("kn-face");
    if (!f) return { kind: window.KN_FACE || "" };
    const sc = f.querySelector(".screen.is-active .tl-sheet");
    const cs = getComputedStyle(f.querySelector(".head > *") || f);
    return { kind: window.KN_FACE, inert: f.inert, seat: document.documentElement.dataset.screen, top: sc ? sc.scrollTop : -1,
      over: document.elementsFromPoint(200, 300).includes(f), app: document.getElementById("tabbar").childElementCount > 0,
      screens: f.querySelectorAll(".screen").length, tabs: f.querySelectorAll(".tab").length, head: cs.visibility };
  });
  await page.evaluate(() => {
    for (let i = 0; i < 24; i++) { const x = KN.store.addProduct({ name: `試しの品${i}`, categoryId: "" }); KN.store.addItem(x.id); }
    KN.store.setDayLog(KN.util.todayKey(), { memo: "試しの日記の一行" }); KN.store.flush();
  });
  await leave("todo");
  await leave("list", () => { KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop = 160; });
  const shot = await page.screenshot();
  let p2 = await nextFace();
  const f1 = await faceOf(p2);
  t.check("顔：30分以内なら、離れた席がその送り位置のまま、組む前に出る（押しは下へ抜ける）",
    f1.kind === "whole" && f1.seat === "list" && f1.top === 160 && f1.inert && !f1.over && !f1.app, JSON.stringify(f1));
  /* 本物と同じ絵か：違う画素の割合（縁のにじみだけ）。 */
  const shot2 = await p2.screenshot();
  const off = await page.evaluate(async ([a, b]) => {
    const px = async (d) => { const m = await createImageBitmap(new Blob([Uint8Array.from(atob(d), (ch) => ch.charCodeAt(0))], { type: "image/png" }));
      const c = new OffscreenCanvas(m.width, m.height).getContext("2d"); c.drawImage(m, 0, 0); return c.getImageData(0, 0, m.width, m.height).data; };
    const [x, y] = [await px(a), await px(b)];
    if (x.length !== y.length) return 1;
    let n = 0;
    for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 24) n++;
    return n / (x.length / 4);
  }, [shot.toString("base64"), shot2.toString("base64")]).catch((e) => String(e));
  t.check("顔：本物と同じ絵（違う画素は 0.1% まで）", typeof off === "number" && off < 0.001, String(off));
  await p2.close();
  /* 組み終わらなかった回の次は出さない（写しが悪さをしても、続けて二度は起きない）。その次はまた出る。 */
  p2 = await nextFace();
  const f2 = await faceOf(p2);
  await p2.close();
  t.check("顔：組み終わらなかった回の次は出さない", f2.kind === "", JSON.stringify(f2));
  /* 日の終わりの31分は、進めた先が次の日になる（その日は字を伏せるのが正しい。下の f4 と同じ）。 */
  const over = new Date(Date.now() + 31 * 60 * 1000).getDate() !== new Date().getDate();
  p2 = await nextFace({ later: 31 * 60 * 1000 });
  const f3 = await faceOf(p2);
  await p2.evaluate(() => localStorage.removeItem("kurashi-face-try"));
  await p2.close();
  t.check("顔：30分を越えたら、やることの骨組み（上の帯と下の帯）だけ", f3.kind === "home" && f3.seat === "todo" && f3.screens === 0 && f3.tabs === 5
    && f3.head === (over ? "hidden" : "visible"), JSON.stringify(f3));
  p2 = await nextFace({ later: 25 * 60 * 60 * 1000 });
  const f4 = await faceOf(p2);
  await p2.evaluate(() => localStorage.removeItem("kurashi-face-try"));
  await p2.close();
  t.check("顔：日が替わっていたら、上の帯の字は伏せる", f4.kind === "home" && f4.head === "hidden", JSON.stringify(f4));
  /* 本物が組み上がったら溶けて消え、組んだ画面は顔の無い起動と同じ。 */
  const built = async (p) => {
    await p.waitForFunction(() => !document.getElementById("kn-face") && !window.KN_FACE, null, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(1500);
    return p.evaluate(() => ({ face: !!document.getElementById("kn-face"), tr: localStorage.getItem("kurashi-face-try"), seat: KN.app.activeScreen(),
      kind: (KN.errlog.launches().pop() || {}).face,
      top: KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop,
      root: [...document.documentElement.attributes].map((a) => `${a.name}=${a.value.split(/[ ;]+/).sort().join(" ")}`).sort().join("|"),
      /* 開いたときの動きの札は、顔から溶けて出る回には付かない（もう満ちている）。日の数字の水かさ（--p）は時刻で進むので比べない——二つの起動のあいだに刻みをまたぐ。 */
      dom: document.getElementById("app").outerHTML.replace(/--(lens-[^;"]*|p: ?\d+%);?/g, "").replace(/ ?\b(is-m-arrive|m-in-i)\b/g, "").replace(/ class=""/g, "") }));
  };
  await leave("list", () => { KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop = 160; });
  const place = await page.evaluate(() => localStorage.getItem("kaimono-note-resume"));
  p2 = await nextFace({ stop: false });
  const b1 = await built(p2);
  await p2.close();
  await page.evaluate((x) => { localStorage.setItem("kaimono-note-resume", x); return caches.delete("kurashi-face"); }, place);
  p2 = await nextFace({ stop: false });
  const b2 = await built(p2);
  await p2.close();
  t.check("顔：組み上がったら消え、印も残らない・居た席と送り位置", !b1.face && !b1.tr && b1.seat === "list" && b1.top === 160, JSON.stringify([b1.face, b1.tr, b1.seat, b1.top]));
  t.check("顔：困ったときの記録に、出たか・出なかったかが残る", b1.kind === "whole" && b2.kind === "", JSON.stringify([b1.kind, b2.kind]));
  t.check("顔：組み上がった画面は、顔の無い起動と一字も違わない", b1.dom === b2.dom && b1.root === b2.root,
    b1.root !== b2.root ? `${b1.root} ／ ${b2.root}` : (() => { let i = 0; while (b1.dom[i] === b2.dom[i] && i < b1.dom.length) i++; return `${b1.dom.slice(i - 60, i + 60)} ／ ${b2.dom.slice(i - 60, i + 60)}`; })());
  /* 顔が出ているあいだの一押し：組み終えたら、同じ物だけ押し直す。見えていた物と違えば何もしない。 */
  const early = async (tap) => {
    await leave("list");
    const p = await nextFace({ stop: false, tap });
    await p.waitForFunction(() => !document.getElementById("kn-face") && !window.KN_FACE, null, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(400);
    const at = await p.evaluate(() => ({ early: window.__early, seat: KN.app.activeScreen(), done: KN.store.get().items.filter((x) => x.checked || x.done).length }));
    await p.close();
    return at;
  };
  const e1 = await early(['.tab[data-tab="diet"]']);
  t.check("顔：出ているあいだに押した席が、組み終えたら開く", e1.early && e1.seat === "diet", JSON.stringify(e1));
  await page.evaluate(() => localStorage.removeItem("kaimono-note-resume"));
  const e2 = await early(['.tab[data-tab="diet"]', "ちがう口"]);
  t.check("顔：見えていた物と違えば、押し直さない", e2.early && e2.seat === "list", JSON.stringify(e2));

  /* 写さないもの：鍵のかかる席・紙・字の入った欄。骨組みは前に覚えたものだけ。 */
  const secret = /試しの日記の一行/;
  const wholeOf = (s) => !/"whole":null\}/.test(s);
  const s1 = await leave("archive"), s2 = await leave("notes");
  t.check("顔：archive・ノートは写さない（日記の字も入らない）", !wholeOf(s1) && !wholeOf(s2) && !secret.test(s1) && !secret.test(s2), `${s1.slice(-40)} ／ ${s2.slice(-40)}`);
  const s3 = await leave("list", () => { window.__sheet = KN.ui.sheet({ title: "試し", content: document.createElement("div") }); });
  await page.evaluate(() => window.__sheet.close());
  await page.waitForFunction(() => !document.querySelector(".sheet"));
  t.check("顔：紙が開いているときは写さない", !wholeOf(s3), s3.slice(-40));
  const s4 = await leave("todo", () => { const i = document.createElement("input"); i.id = "face-try"; document.querySelector("#screen-todo").append(i); i.value = "さがす字"; });
  await page.evaluate(() => document.getElementById("face-try").remove());
  t.check("顔：字の入った欄（さがす）があるときは写さない", !wholeOf(s4), s4.slice(-40));

  t.check("エラー0", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => { try { spawn("pkill", ["-f", `http.server ${PORT}`]); } catch (_) {} });
