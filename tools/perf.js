/* 速さと重さを測る道具（総点検 2026年12月）。アプリ本体には入らない。

     NODE_PATH=/opt/node22/lib/node_modules node tools/perf.js seed          作り物の一年ぶんの記録を作る（約180万字。利用者の記録は使わない）
     NODE_PATH=/opt/node22/lib/node_modules node tools/perf.js measure [倍率]  起動・席の移り・放置・保存・重い関数（倍率＝CPU を何倍遅く。既定 4）
     NODE_PATH=/opt/node22/lib/node_modules node tools/perf.js writes        起動・席の移り・読み直しで、何をどれだけ書くか

   見本は OS の一時置き場（kn-perf/seed.json）。measure の全部の数は同じ所の out-<倍率>.json。
   数は機械の速さで変わる。比べるのは同じ機械で前後を測ったときだけ。 */
const fs = require("fs"), os = require("os"), path = require("path");
const { open, ensureServer, URL } = require("../tests/lib");
const DIR = path.join(os.tmpdir(), "kn-perf"), SEED = path.join(DIR, "seed.json");
fs.mkdirSync(DIR, { recursive: true });
const mode = process.argv[2] || "measure";

async function seed() {
  const { browser, page, errors } = await open();
  const r = await page.evaluate(() => {
    const S = KN.store, U = KN.util, t0 = performance.now();
    const words = "あさ ひる よる さんぽ かいもの そうじ せんたく ほん えいが りょうり でんしゃ あめ はれ くもり しごと やすみ".split(" ");
    const txt = (n) => { let s = ""; while (s.length < n) s += words[(s.length * 7) % words.length] + "。"; return s; };
    const today = U.todayKey();
    const prods = [];
    for (let i = 0; i < 150; i++) { const p = S.addProduct({ name: "品物" + i, categoryId: (S.get().categories[i % 9] || {}).id }); if (p) prods.push(p.id || p); }
    for (let d = 365; d >= 0; d--) {
      const day = U.shiftDay(today, -d);
      ["morning", "noon", "evening"].forEach((slot, j) => S.addMeal({ day, time: ["07:30", "12:15", "19:00"][j], slot, items: [{ name: "ごはん", kcal: 250 }, { name: "みそしる", kcal: 60 }], memo: "" }));
      S.addWeight({ day, time: "07:00", kg: 60 + (d % 7) / 10 });
      S.addDrink({ day, time: "10:00", name: "コーヒー", ml: 200 });
      S.addDrink({ day, time: "15:00", name: "おちゃ", ml: 300 });
      S.setDayLog(day, { memo: txt(1800), wake: "06:30", sleep: "23:10" });
      S.addEntry({ date: day, type: "done", title: "読書 " + d, memo: txt(80) });
      for (let k = 0; k < 4; k++) S.addTodo({ title: "用事" + d + "-" + k, due: day, time: k ? null : "09:00", done: d > 0, doneAt: d > 0 ? day + "T10:00:00" : null });
      if (d % 3 === 0 && prods.length) S.addPrice(prods[d % prods.length], { price: 100 + d, date: day });
    }
    for (let i = 0; i < 60; i++) S.addItem(prods[i]);
    S.saveNow && S.saveNow();
    const raw = localStorage.getItem("kaimono-note-v2");
    const s = S.get();
    return { ms: Math.round(performance.now() - t0), chars: raw.length, todos: s.todos.length, meals: s.diet.meals.length, days: s.archive.days.length, entries: s.archive.entries.length, prices: (s.products||[]).length, others: Object.keys(localStorage).map(k => k + ":" + localStorage.getItem(k).length).join(" ") };
  });
  console.log(JSON.stringify(r));
  const dump = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
  fs.writeFileSync(SEED, JSON.stringify(dump));
  console.log("errors", errors.slice(0, 5));
  await browser.close();
}

async function measure(RATE) {
  await ensureServer();
  const browser = await require("playwright").chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });
  const seed = JSON.parse(fs.readFileSync(SEED, "utf8"));
  await ctx.addInitScript((seed) => {
    if (!sessionStorage.getItem("seeded")) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
      localStorage.setItem("kn-export-nudge", "9999-12-31"); localStorage.setItem("kn-moment-seen", "9999-12-31"); localStorage.setItem("kn-tour", "social"); sessionStorage.setItem("seeded", "1"); }
    const P = (window.__p = { lt: [], raf: 0, iv: 0, to: 0, ev: {}, mo: 0, ro: 0, io: 0 });
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => P.lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: "longtask", buffered: true }); } catch (_) {}
    const raf = window.requestAnimationFrame; window.requestAnimationFrame = function (f) { P.raf++; return raf.call(this, f); };
    const si = window.setInterval; window.setInterval = function () { P.iv++; return si.apply(this, arguments); };
    const st = window.setTimeout; window.setTimeout = function () { P.to++; return st.apply(this, arguments); };
    const ae = EventTarget.prototype.addEventListener; EventTarget.prototype.addEventListener = function (t) { P.ev[t] = (P.ev[t] || 0) + 1; return ae.apply(this, arguments); };
    for (const [n, k] of [["MutationObserver", "mo"], ["ResizeObserver", "ro"], ["IntersectionObserver", "io"]]) { const C = window[n]; if (!C) continue; window[n] = class extends C { constructor(cb) { super(cb); P[k]++; } }; }
  }, seed);
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 200))); page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text().slice(0, 160)); });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: RATE });
  await cdp.send("Performance.enable");
  await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 500 }); await cdp.send("Profiler.start");
  await page.coverage.startJSCoverage({ resetOnNavigation: false });
  const met = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const t0 = Date.now();
  await page.goto(URL);
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  const tReady = Date.now() - t0;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const tPaint = Date.now() - t0;
  const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; const p = Object.fromEntries(performance.getEntriesByType("paint").map((e) => [e.name, Math.round(e.startTime)])); return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), ...p, res: performance.getEntriesByType("resource").length, resKB: Math.round(performance.getEntriesByType("resource").reduce((a, e) => a + (e.decodedBodySize || 0), 0) / 1024) }; });
  await page.waitForTimeout(1500);
  const m0 = await met();
  const startup = { tReady, tPaint, ...nav, script: +(m0.ScriptDuration * 1000).toFixed(0), layout: +(m0.LayoutDuration * 1000).toFixed(0), style: +(m0.RecalcStyleDuration * 1000).toFixed(0), task: +(m0.TaskDuration * 1000).toFixed(0), heapMB: +(m0.JSHeapUsedSize / 1048576).toFixed(1), nodes: m0.Nodes, listeners: m0.JSEventListeners };
  const p0 = await page.evaluate(() => ({ ...window.__p, lt: window.__p.lt.length, ltSum: window.__p.lt.reduce((a, b) => a + b[1], 0), ltMax: Math.max(0, ...window.__p.lt.map((b) => b[1])) }));
  // タブを二周
  const tabs = await page.$$eval(".tab[data-tab]", (b) => b.map((x) => x.dataset.tab));
  const sw = [];
  for (let round = 0; round < 2; round++) for (const t of [...tabs.slice(1), tabs[0]]) {
    const before = await met();
    const ms = await page.evaluate((t) => new Promise((res) => { const a = performance.now(); document.querySelector(`.tab[data-tab="${t}"]`).click(); requestAnimationFrame(() => requestAnimationFrame(() => res(Math.round(performance.now() - a)))); }), t);
    await page.waitForTimeout(800);
    const after = await met();
    sw.push({ round, t, frame: ms, script: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000), style: Math.round((after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000), layout: Math.round((after.LayoutDuration - before.LayoutDuration) * 1000), nodes: after.Nodes });
  }
  // 放置5秒（今日の席に戻して）
  await page.click(`.tab[data-tab="${tabs[0]}"]`); await page.waitForTimeout(1500);
  const r0 = await page.evaluate(() => window.__p.raf), i0 = await met();
  await page.waitForTimeout(5000);
  const r1 = await page.evaluate(() => window.__p.raf), i1 = await met();
  const idle = { tab: tabs[0], rafPerSec: +((r1 - r0) / 5).toFixed(1), scriptMs: Math.round((i1.ScriptDuration - i0.ScriptDuration) * 1000), taskMs: Math.round((i1.TaskDuration - i0.TaskDuration) * 1000), styleMs: Math.round((i1.RecalcStyleDuration - i0.RecalcStyleDuration) * 1000), layoutMs: Math.round((i1.LayoutDuration - i0.LayoutDuration) * 1000) };
  // 保存一回・一つの書き換え
  const save = await page.evaluate(() => { const S = KN.store; let a = performance.now(); const j = JSON.stringify(S.get()); const str = Math.round(performance.now() - a); a = performance.now(); S.saveNow(); const sv = Math.round(performance.now() - a); a = performance.now(); S.update((s) => { s.settings._probe = 1; }); const up = Math.round(performance.now() - a); S.update((s) => { delete s.settings._probe; }); S.saveNow(); return { chars: j.length, stringifyMs: str, saveNowMs: sv, updateEmitMs: up, listeners: null }; });
  const p1 = await page.evaluate(() => ({ raf: window.__p.raf, iv: window.__p.iv, to: window.__p.to, mo: window.__p.mo, ro: window.__p.ro, io: window.__p.io, lt: window.__p.lt.length, ltMax: Math.max(0, ...window.__p.lt.map((b) => b[1])), topEv: Object.entries(window.__p.ev).sort((a, b) => b[1] - a[1]).slice(0, 12) }));
  // 重い関数（自分の時間）
  const { profile } = await cdp.send("Profiler.stop");
  const self = new Map(), byFile = new Map(); const dt = profile.timeDeltas; const idx = new Map(profile.nodes.map((n, i) => [n.id, n]));
  const cnt = new Map(); profile.samples.forEach((id, i) => cnt.set(id, (cnt.get(id) || 0) + (dt[i] || 0)));
  for (const [id, us] of cnt) { const n = idx.get(id); const cf = n.callFrame; const f = cf.url ? path.basename(cf.url) : "(" + cf.functionName + ")"; const k = `${f}:${cf.lineNumber + 1} ${cf.functionName || "(anon)"}`; self.set(k, (self.get(k) || 0) + us); byFile.set(f, (byFile.get(f) || 0) + us); }
  const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, us]) => [k, Math.round(us / 1000)]);
  const files = [...byFile].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, us]) => [k, Math.round(us / 1000)]);
  // 実行されたコードの割合
  const cov = await page.coverage.stopJSCoverage();
  const covOut = cov.filter((e) => /\/js\//.test(e.url)).map((e) => { const len = e.source.length; const c = new Uint8Array(len).fill(1); const fns = [...e.functions].sort((a, b) => a.ranges[0].startOffset - b.ranges[0].startOffset || b.ranges[0].endOffset - a.ranges[0].endOffset); const all = []; fns.forEach((f) => f.ranges.forEach((r) => all.push(r))); all.sort((a, b) => a.startOffset - b.startOffset || (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset)); for (const r of all) c.fill(r.count ? 1 : 0, r.startOffset, r.endOffset); let un = 0; for (let i = 0; i < len; i++) if (!c[i]) un++; return [path.basename(e.url), Math.round(len / 1024), Math.round(100 * un / len)]; }).sort((a, b) => b[1] * b[2] - a[1] * a[2]);
  const totKB = covOut.reduce((a, b) => a + b[1], 0), unKB = Math.round(covOut.reduce((a, b) => a + b[1] * b[2] / 100, 0));
  const out = { RATE, startup, p0, sw, idle, save, p1, top, files, cov: { totKB, unKB, worst: covOut.slice(0, 30) }, errors: [...new Set(errors)].slice(0, 20) };
  fs.writeFileSync(path.join(DIR, `out-${RATE}.json`), JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ startup, p0, idle, save, sw: sw.filter((s) => s.round === 1).map((s) => [s.t, s.frame, s.script, s.style, s.layout]), sw0: sw.filter((s) => s.round === 0).map((s) => [s.t, s.frame, s.script, s.style, s.layout]), p1, errors: out.errors }));
  await browser.close();
}

async function writes() { await ensureServer(); const b = await require("playwright").chromium.launch();
  const ctx = await b.newContext({ serviceWorkers: "block", viewport: { width: 393, height: 852 } });
  const seed = JSON.parse(fs.readFileSync(SEED, "utf8"));
  await ctx.addInitScript((seed) => { if (!sessionStorage.getItem("s")) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); sessionStorage.setItem("s", 1); }
    const W = (window.__w = []); const si = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (this === localStorage) W.push([k, String(v).length, Math.round(performance.now()), (new Error().stack.split("\n")[2] || "").trim().replace(/.*\/js\//, "").slice(0, 60)]); return si.call(this, k, v); };
    const op = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v) { let n = 0; try { n = JSON.stringify(v).length; } catch (_) {} W.push(["idb:" + this.name, n, Math.round(performance.now()), (new Error().stack.split("\n")[2] || "").trim().replace(/.*\/js\//, "").slice(0, 60)]); return op.apply(this, arguments); };
  }, seed);
  const p = await ctx.newPage(); await p.goto(URL); await p.waitForFunction(() => window.KN && KN.app); await p.waitForTimeout(4000);
  const a = await p.evaluate(() => window.__w.splice(0)); console.log("STARTUP writes >10k chars:"); a.filter((x) => x[1] > 10000).forEach((x) => console.log(" ", x.join(" | "))); const g={};a.filter(x=>x[1]<=10000).forEach(x=>{const k=x[0].replace(/[0-9-]{6,}/g,"N")+" @"+x[3];g[k]=(g[k]||0)+1;});console.log("  small:",JSON.stringify(Object.entries(g).sort((a,b)=>b[1]-a[1]).slice(0,10)));
  for (const t of ["notes", "todo", "social", "diet", "archive"]) { await p.click(`.tab[data-tab="${t}"]`); await p.waitForTimeout(1200); const w = await p.evaluate(() => window.__w.splice(0)); console.log("TAB", t, w.filter((x) => x[1] > 10000).map((x) => x[0] + ":" + x[1] + " " + x[3]).join(", ") || "-", "small", w.length); }
  await p.reload(); await p.waitForFunction(() => window.KN && KN.app); await p.waitForTimeout(4000); const r = await p.evaluate(() => window.__w.splice(0)); console.log("RELOAD big:", r.filter((x) => x[1] > 10000).map((x) => x[0] + ":" + x[1] + " " + x[3]).join(", ") || "-", "small", r.length);
  await b.close(); }

({ seed, measure: () => measure(Number(process.argv[3] || 4)), writes })[mode]();
