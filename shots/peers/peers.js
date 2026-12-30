/* 試作：iPhone・iPad・Surface の3台を対等につなぎ、操作・同時の直し・届く速さを見る。偽の部屋は本物の room.mjs。外へは出ない。 */
const path = require("path"), fs = require("fs"), { pathToFileURL } = require("url");
const APP = process.env.APP;   // 試作を当てた写し（run.sh が作る）
const { URL, fakeDropbox } = require(path.join(APP, "tests/lib.js"));
const { chromium } = require("playwright");
const HOST = "https://kurashi-sync.test.workers.dev";
const src = fs.readFileSync(path.join(__dirname, "ops.js"), "utf8");
const OPS = eval(src.slice(src.indexOf("const OPS = [") + 12, src.indexOf("\n];", src.indexOf("const OPS = [")) + 2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PART = process.argv[2] || "ops", WAITMS = Number(process.argv[3]) || 120;
(async () => {
  const { DatabaseSync } = require("node:sqlite");
  const { Room } = await import(pathToFileURL(path.join(APP, "sync/room.mjs")).href);
  const db = new DatabaseSync(":memory:");
  const core = new Room({ sql: (q, ...b) => db.prepare(q).all(...b).map((r) => ({ ...r })), tx: (fn) => { db.exec("BEGIN"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } }, io: { list: () => [] } });
  await new Promise((ok) => { const { spawn } = require("child_process"); spawn("python3", ["-m", "http.server", process.env.KN_PORT, "--directory", APP], { detached: true, stdio: "ignore" }).unref(); setTimeout(ok, 700); });
  const browser = await chromium.launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const files = new Map(), devs = [], errs = [];
  const poke = (me) => devs.forEach((d) => { if (d !== me && !d.off) d.page.evaluate(() => KN.sync.now()).catch(() => {}); });
  const mk = async (name, vp, main) => {
    const c = await browser.newContext({ serviceWorkers: "block", viewport: vp, hasTouch: true });
    const d = { name, off: false };
    await c.addInitScript((w) => { window.__w = w; ["kn-export-nudge", "kn-moment-seen"].forEach((k) => localStorage.setItem(k, "9999-12-31")); localStorage.setItem("kn-tour", "social"); }, WAITMS);
    await fakeDropbox(c, files, []);
    await c.route(HOST + "/**", async (route) => {
      if (d.off) return route.abort("internetdisconnected");
      const req = route.request(), h = { ...req.headers() }; delete h["content-length"]; delete h.host;
      const body = ["GET", "HEAD", "OPTIONS"].includes(req.method()) ? undefined : req.postData();
      await sleep(60);   // 往復ぶんの遅れ
      const res = await core.handle(new Request(req.url(), { method: req.method(), headers: h, body })), text = await res.text();
      await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: text }).catch(() => {});
      if (/\/push$/.test(req.url()) && res.status === 200) setTimeout(() => poke(d), 30);
    });
    const p = await c.newPage(); p.on("pageerror", (e) => errs.push(name + ": " + e.message)); await p.goto(URL);
    await p.waitForFunction(() => window.KN && KN.store && KN.app);
    await p.evaluate((main) => localStorage.setItem("kaimono-note-dropbox", JSON.stringify({ appKey: "k", refresh: "r", access: "a", expires: Date.now() + 9e8, sender: main })), main);
    await p.goto(URL + "?2"); await p.waitForFunction(() => window.KN && KN.sync && KN.sync.status().phase === "on");
    d.page = p; devs.push(d); return d;
  };
  const A = await mk("iPhone", { width: 390, height: 844 }, true);
  const x = await A.page.evaluate(() => {
    const S = KN.store, U = KN.util, day = U.todayKey(), x = { day, next: U.shiftDay(day, 1), prev: U.shiftDay(day, -1), many: [], rep: [] };
    S.loadSample();
    for (let i = 0; i < 30; i++) x.many.push(S.addTodo({ title: "用事" + i, due: day }).id);
    for (let i = 0; i < 4; i++) x.rep.push(S.addTodo({ title: "くり返し" + i, due: day, repeat: "weekly" }).id);
    x.ts = S.addTodo({ title: "手順のある用事", due: day }).id; S.setSubs(x.ts, [{ id: "sub1", title: "一つめ" }]); x.sub = S.getTodo(x.ts).subs[0].id;
    x.td = S.addTodo({ title: "済んだ用事", due: day }).id; S.toggleTodo(x.td);
    const st = S.get(), soap = st.products.find((p) => p.name === "食器用洗剤"), paper = st.products.find((p) => p.name === "トイレットペーパー");
    Object.assign(x, { p1: soap.id, p2: paper.id, price: soap.prices[0].id, store: st.stores[0].id, item: st.items.find((i) => i.productId === soap.id).id });
    const f = S.addProduct({ name: "リストに無い商品", categoryId: "c-food" }); x.pfree = f.id || f;
    S.addEntry({ date: day, type: "study", title: "読む", amount: 10, unit: "分" }); x.entry = S.get().archive.entries.slice(-1)[0].id;
    x.person = S.social.add("people", { name: "見本 太郎" }).id; S.setDayLog(day, { memo: "7:00\n朝のこと" }); S.saveNow(); return x;
  });
  const setup = await A.page.evaluate(() => KN.sync.setupCode()); core.setup = setup;
  await A.page.evaluate(async ([h, c]) => { await KN.sync.join(h, c); await new Promise((r) => setTimeout(r, 300)); for (let i = 0; i < 40 && !KN.sync.status().ask; i++) await KN.sync.now(); await KN.sync.go(); for (let i = 0; i < 20; i++) { await KN.sync.now(); if (KN.sync.status().firstDone && !KN.sync.status().out) break; } }, [HOST, setup]);
  const B = await mk("iPad", { width: 834, height: 1194 }, false), C = await mk("Surface", { width: 1368, height: 912 }, false);
  const seedMs = [];
  for (const d of [B, C]) { const code = await A.page.evaluate(() => KN.sync.pair()); const t = Date.now(); await d.page.evaluate(async ([h, c]) => { await KN.sync.join(h, c); await KN.sync.seed(); await KN.sync.now(); }, [HOST, code]); seedMs.push(Date.now() - t); }
  const dig = (d) => d.page.evaluate(() => {
    const canon = (v) => (v === null || typeof v !== "object" ? JSON.stringify(v === undefined ? null : v) : Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}");
    const o = {}; KN.sync.shelvesOf(KN.store.get()).forEach((m, shelf) => { o[shelf] = [...m].map(([k, v]) => k + "=" + canon(v)).sort().join("\n"); }); return o;
  });
  const diff = async () => { const [a, b, c] = await Promise.all([dig(A), dig(B), dig(C)]); return [...new Set([a, b, c].flatMap((o) => Object.keys(o)))].filter((k) => a[k] !== b[k] || a[k] !== c[k]); };
  const settle = async (ms = 6000) => { const t = Date.now(); let d; do { d = await diff(); if (!d.length) return { ms: Date.now() - t, left: [] }; await sleep(25); } while (Date.now() - t < ms); return { ms: -1, left: d }; };
  const s0 = await settle();
  console.log(`二台め・三台めを部屋から始める: ${seedMs.join("・")}ms、三台の中身が同じ: ${!s0.left.length} ${s0.left.join(",")}`);

  if (PART === "ops") {
    let ok = 0, n = 0; const ng = [], times = []; let it = 0, rp = 0;
    for (const [seat, name, fn] of OPS) {
      if (/税率/.test(name)) continue;   // 設定に入る欄。設定は今の設計では送らない（別に扱う）
      const mine = { ...x, t1: x.many[it++ % 30], tr: x.rep[rp % 4] }; if (/くり返し/.test(name)) rp++;
      const from = n % 2 ? C : B; n++;   // iPad と Surface で交互に
      const was = JSON.stringify(await dig(from));
      const r0 = await from.page.evaluate(([f, x]) => { const S = KN.store, v0 = S.version(); try { eval("(" + f + ")")(S, x); } catch (e) { return "落 " + e.message; } return S.version() !== v0 ? "" : "変わらない"; }, [fn.toString(), mine]);
      const r = r0 || (JSON.stringify(await dig(from)) === was ? "中身が変わらない" : "");
      const z = await settle();
      if (!r && !z.left.length) { ok++; times.push(z.ms); } else ng.push(`${seat}／${name}: ${r} ${z.left.join(",")}`);
    }
    times.sort((a, b) => a - b);
    console.log(`iPad・Surface での操作が三台そろう: ${ok}/${n}。そろうまで 中央値 ${times[times.length >> 1]}ms・最大 ${times[times.length - 1]}ms（保存から比べるまで ${WAITMS}ms・往復 60ms の仮定）`);
    ng.forEach((s) => console.log("  NG", s));
  } else {
    /* 三台とも電波なしで、別々に・同じ一件にも書く → つなぐ → 三台そろい、足したものが一つも消えない */
    let bad = 0, rounds = 0; const lost = [];
    for (let k = 0; k < 8; k++) {
      devs.forEach((d) => { d.off = true; });
      const adds = await Promise.all(devs.map((d, i) => d.page.evaluate(([i, k, x]) => {
        const S = KN.store, t = `${k}-${i}`, out = [];
        S.addTodo({ title: "足" + t, due: x.day }); out.push("足" + t);
        const p = S.addProduct({ name: "品" + t, categoryId: "c-food" }); S.addItem(p.id || p); out.push("品" + t);
        S.social.add("people", { name: "人" + t }); out.push("人" + t);
        S.addMeal({ day: x.day, time: `1${i}:0${k}`, slot: "lunch", items: [{ name: "食" + t, kcal: 100 }] }); out.push("食" + t);
        const memo = (S.dayLog(x.day) || {}).memo || ""; S.setDayLog(x.day, { memo: `${memo}\n\n1${i}:1${k}\n日記${t}` }); out.push("日記" + t);
        const same = x.many[k]; if (i === 0) S.updateTodo(same, { memo: "メモ" + t }); if (i === 1) S.updateTodo(same, { due: x.next }); if (i === 2) S.updateTodo(same, { flagged: true });
        if (i === 0) S.toggleTodo(x.many[k + 10]); if (i === 1) S.removeTodo(x.many[k + 20]);
        S.saveNow(); return out;
      }, [i, k, x])));
      await sleep(WAITMS + 60);
      devs.forEach((d) => { d.off = false; });
      await Promise.all(devs.map((d) => d.page.evaluate(() => KN.sync.now())));
      let z = await settle(5000);
      if (z.left.length) { for (let i = 0; i < 4 && z.left.length; i++) { for (const d of devs) await d.page.evaluate(() => KN.sync.now()); z = await settle(800); } }
      rounds++;
      if (z.left.length) { bad++; console.log(`  回${k}: そろわない ${z.left.join(",")}`); }
      const text = await Promise.all(devs.map((d) => d.page.evaluate(() => JSON.stringify(KN.store.get()))));
      adds.flat().forEach((w) => text.forEach((s, i) => { if (!s.includes(w)) lost.push(`${devs[i].name}:${w}`); }));
      const same = await A.page.evaluate((id) => { const t = KN.store.getTodo(id); return [t.memo, t.due, t.flagged]; }, x.many[k]);
      if (!same[0] || same[1] !== x.next || !same[2]) lost.push(`同じ一件の別の欄 ${k}: ${JSON.stringify(same)}`);
    }
    console.log(`電波なしで三台が同時に書く ${rounds}回: そろわなかった ${bad}回・消えた書きこみ ${lost.length}件（確かめた数 ${rounds * 3 * 5}件×3台）`);
    lost.slice(0, 12).forEach((s) => console.log("  消えた", s));
  }
  console.log("頁のエラー", errs.length, errs.slice(0, 3));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
