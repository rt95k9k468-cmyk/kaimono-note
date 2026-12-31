/* 純正になりきれない原因を数で見る（docs/usability.md「なりきれない原因」）。どれも1分以内。純1・純3 で tests/ へ移して消す。
     node shots/native/measure.js 残る        … 一手のあと、居た要素の何割が同じ物のまま残るか
     node shots/native/measure.js 流れ [席…]  … 流れている最中に裏で記録が変わると、そのあと何 px 流れるか（0＝止まった）
     node shots/native/measure.js 小窓 [席…]  … 短く押しただけなのに、長押しの小窓が開く所（二席ずつ回す）
   頭に FIX=1 を付けると仮の直しを頁の中だけで当てる（残る＝器と行を残す・流れ＝待って描く・小窓＝離した知らせを届ける）。
   見本は架空。一回ごとに新しい文脈で開く（前の一押しの跡が残ると、押す丸が無くなって読み違える）。試験のブラウザ（Chromium）の数で、iPhone ではない。 */
process.env.NODE_PATH = process.env.NODE_PATH || "/opt/node22/lib/node_modules"; require("module").Module._initPaths();
const rig = require("../../tools/rig/rig.js");
const what = process.argv[2] || "流れ", want = process.argv.slice(3), FIX = !!process.env.FIX;

/* 仮の直し（純3 の形）：描き直しのとき、送る器と、作った字が前と同じ行は、前の物を残す。 */
const keep = () => {
  const ROW = ".item,.item-wrap,.tl-row,.sc-row,.diet-slot,li,.hl-hero,.hl-cell,.tl-free,.arc-row,.sc-event,figure,.arc-photo";
  const built = new WeakMap(), note = (r) => { r.querySelectorAll("*").forEach((e) => { if (e.matches(ROW)) built.set(e, e.outerHTML); }); };
  const sigOf = (e) => e.tagName + "." + (e.getAttribute("class") || "").split(/\s+/).filter((k) => !/^(is|has|m)-/.test(k)).sort().join(".");
  const graft = (o, n) => {
    if (o.matches(ROW)) { if (built.get(o) === built.get(n)) return o; return n; }
    if (sigOf(o) !== sigOf(n)) return n;
    if (!n.querySelector(ROW)) { if (o.isEqualNode(n)) return o; return n; }
    for (const a of [...n.attributes]) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
    const olds = [...o.childNodes], news = [...n.childNodes]; let p = 0; const out = [];
    for (const c of news) {
      if (c.nodeType !== 1) { const q = olds[p]; if (q && q.nodeType === c.nodeType && q.data === c.data) { out.push(q); p++; } else out.push(c); continue; }
      let hit = -1; for (let k = p; k < Math.min(olds.length, p + 12); k++) { const q = olds[k]; if (q.nodeType !== 1) continue; if (c.matches(ROW) ? q.matches(ROW) && built.get(q) === built.get(c) : sigOf(q) === sigOf(c)) { hit = k; break; } }
      if (hit < 0) out.push(c); else { out.push(graft(olds[hit], c)); p = hit + 1; }
    }
    let at = o.firstChild; for (const c of out) { if (c === at) at = at.nextSibling; else o.insertBefore(c, at); } while (at) { const z = at.nextSibling; o.removeChild(at); at = z; }
    return o;
  };
  for (const id of ["todo", "diet", "social", "archive", "list", "notes"]) {
    const scr = KN.screens[id]; if (!scr) continue; const own = scr.render;
    scr.render = function (...a) {
      const root = document.getElementById("screen-" + id), S0 = root && root.querySelector(".tl-sheet");
      if (!S0 || !S0.parentNode) { const r = own.apply(this, a); const s = root && root.querySelector(".tl-sheet"); if (s) note(s); return r; }
      const P = S0.parentNode, rm = S0.remove, add = P.append, H = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
      S0.remove = () => {}; P.append = function (...n) { for (const x of n) P.insertBefore(x, S0); };
      Object.defineProperty(P, "innerHTML", { configurable: true, get: () => H.get.call(P), set: (v) => { [...P.childNodes].forEach((c) => { if (c !== S0) P.removeChild(c); }); } });
      let r; try { r = own.apply(this, a); } finally { delete S0.remove; delete P.append; delete P.innerHTML; }
      const N = [...P.children].find((c) => c !== S0 && c.matches(".tl-sheet"));
      if (N) { note(N); const top = S0.scrollTop; graft(S0, N); N.remove(); if (S0.scrollTop !== top) S0.scrollTop = top; }
      return r;
    };
  }
};
/* 仮の直し（純1 の形）：裏から届いた変更は、指が離れ送りが止まるまで描かない。on が偽なら、裏で変える口（__poke）だけ置く。 */
const wait = (on) => {
  window.__bg = false; window.__drawn = 0; window.__late = 0; let down = 0, moved = -1e9, going = false;
  for (const t of ["touchstart", "touchend", "touchcancel"]) document.addEventListener(t, (e) => { down = e.touches.length; }, { capture: true, passive: true });
  /* 止まったかは「送り終わった」の合図（scrollend）で見る。最後に動いてからの時間で見ると、機械が混んだときに流れの途中を止まったと読む。
     合図が来なかったときのために、1秒動かなければ止まったことにする。 */
  document.addEventListener("scroll", () => { going = true; moved = performance.now(); }, { capture: true, passive: true });
  document.addEventListener("scrollend", () => { going = false; }, { capture: true, passive: true });
  const busy = () => down > 0 || (going && performance.now() - moved < 1000);
  for (const s of Object.keys(KN.screens)) { const own = KN.screens[s].render; let w = 0; KN.screens[s].render = function (...a) { if (on && window.__bg && busy()) { __late++; const go = () => { if (busy()) { w = setTimeout(go, 100); return; } w = 0; __drawn++; own.call(KN.screens[s]); }; if (!w) w = setTimeout(go, 100); return; } if (window.__bg) __drawn++; return own.apply(this, a); }; }
  window.__poke = () => { __bg = true; try { KN.store.update((s) => { const t = s.todos.find((x) => !x.done); if (t) t.memo = (t.memo || "") + "."; }); } finally { __bg = false; } };
};
const tell = () => { /* 仮の直し2：指の下の物が外されていたら、離した知らせをその物にも届ける（長押しの時計がそこで止まる） */
  let path = []; window.addEventListener("pointerdown", (e) => { path = e.composedPath().filter((n) => n.nodeType === 1); }, true);
  for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, () => { for (const n of path) if (!n.isConnected) n.dispatchEvent(new PointerEvent("pointercancel")); path = []; }, true); };
const spots = (seat) => { const seen = new Set(), out = []; for (const e of document.getElementById("screen-" + seat).querySelectorAll("button,[role=button],a[href],li")) { const r = e.getBoundingClientRect(), k = e.tagName + (e.getAttribute("class") || ""); if (seen.has(k) || r.width < 20 || r.top < 215 || r.bottom > innerHeight - 95 || r.left < 0 || r.right > innerWidth + 1) continue; const x = r.left + Math.min(r.width / 2, 160), y = r.top + r.height / 2, h = document.elementFromPoint(x, y); if (!h || !(e === h || e.contains(h))) continue; seen.add(k); out.push([Math.round(x), Math.round(y), (e.getAttribute("aria-label") || e.textContent).replace(/\s+/g, " ").trim().slice(0, 12)]); } return out.slice(0, 7); };
const TICK = { todo: "#screen-todo .tl-row .check", list: "#screen-list .check", social: "#screen-social .check" };
const touch = async (p) => { const c = await p.context().newCDPSession(p); return (type, x, y) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] }); };
async function start(c, seat, fixes) {
  const p = await rig.mk(c.ctx, c.V, "0", "14:20"); await p.goto(rig.U); await p.waitForFunction(() => window.KN && KN.store && KN.app); await p.waitForTimeout(300);
  for (const [f, a] of fixes) await p.evaluate(f, a);
  await p.evaluate((s) => KN.app.showScreen(s), seat); await p.waitForTimeout(700); return p;
}
async function stay(c, seat, how) {
  const p = await start(c, seat, FIX ? [[keep]] : []); if (FIX) await p.evaluate((s) => KN.screens[s].render(), seat); await p.waitForTimeout(200);
  await p.evaluate((s) => { window.__w = [...document.getElementById("screen-" + s).querySelectorAll("*")]; }, seat);
  if (how === "丸を一つ押す") { const at = await p.evaluate((q) => { const r = [...document.querySelectorAll(q)].map((x) => x.getBoundingClientRect()).find((r) => r.width > 3 && r.top > 60 && r.bottom < innerHeight - 90); return [r.left + r.width / 2, r.top + r.height / 2]; }, TICK[seat]); await p.touchscreen.tap(...at); await p.waitForTimeout(2000); }
  else { await p.evaluate(() => KN.app.showScreen("prices")); await p.waitForTimeout(500); await p.evaluate((s) => KN.app.showScreen(s), seat); await p.waitForTimeout(800); }
  return p.evaluate((s) => { const el = document.getElementById("screen-" + s), n = __w.filter((e) => el.contains(e)).length; return `${Math.round(100 * n / __w.length)}%（${__w.length} のうち ${n}）`; }, seat);
}
async function flow(c, seat) {
  if (seat === "todo") { const q = await start(c, seat, []); await q.evaluate(() => { KN.store.update((s) => { const t = s.todos.find((x) => !x.done && !x.due) || s.todos.find((x) => !x.done); for (let i = 0; i < 45; i++) s.todos.push({ ...JSON.parse(JSON.stringify(t)), id: "rig" + i, title: "試しの用事 " + i, order: 1000 + i }); }); KN.store.flush(); }); await q.waitForTimeout(300); await q.close(); }
  const p = await start(c, seat, [[wait, FIX]]); await p.addStyleTag({ content: ".screen.is-active .tl-sheet,.screen.is-active>*:last-child{padding-bottom:3200px!important}" }); await p.waitForTimeout(400);
  /* 流れている最中だけを数える：指の速さが届かず勢いの付かなかった回は「止まった」ではないので、捨ててやり直す（flow の外）。 */
  await p.evaluate(() => { const g = () => KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop; window.__r = {}; document.addEventListener("touchend", () => { const t = performance.now(); let was = g(); const f = () => { const v = g(), go = v - was; was = v; if (performance.now() - t < 150) return requestAnimationFrame(f); __r.go = go > 2; __r.mid = v; __poke(); setTimeout(() => { __r.end = g(); }, 1400); }; requestAnimationFrame(f); }, { once: true, capture: true }); });
  const T = await touch(p); await T("touchStart", 210, 640); for (let i = 1; i <= 7; i++) { await T("touchMove", 210, 640 - i * 42); await p.waitForTimeout(12); } await T("touchEnd"); await p.waitForTimeout(1750);
  const r = await p.evaluate(() => __r); await p.close(); return r.go ? `${Math.round(r.end - r.mid)}px` : null;
}
async function ghost(c, seat, at, bg) {
  const p = await start(c, seat, [[wait, false], ...(FIX ? [[tell]] : [])]); if (bg) await p.evaluate(() => document.addEventListener("touchstart", () => setTimeout(__poke, 40), { once: true, capture: true }));
  const T = await touch(p); await T("touchStart", at[0], at[1]); await p.waitForTimeout(90); await T("touchEnd"); await p.waitForTimeout(850);
  return p.evaluate(() => document.querySelectorAll(".note-pop.is-open").length);
}
(async () => {
  const b = await rig.launch(), base = await rig.getCtx("plus/light/0/14:20"), snap = await base.ctx.storageState({ indexedDB: true }), jobs = [], out = new Map(); let i = 0;
  const fresh = async () => { const ctx = await b.newContext({ serviceWorkers: "block", viewport: { width: base.V.w, height: base.V.h }, hasTouch: true, isMobile: true, timezoneId: "Asia/Tokyo", storageState: snap });
    await ctx.addInitScript(() => { try { sessionStorage.setItem("kn-book-first", "off"); if (!sessionStorage.getItem("kn-todo-face")) sessionStorage.setItem("kn-todo-face", "today"); } catch (_) {} }); return { ctx, V: base.V }; };
  const put = (k, f) => jobs.push([k, f]);
  if (what === "残る") { for (const s of ["todo", "list", "social"]) put(`丸を一つ押す ${s}`, (c) => stay(c, s, "丸を一つ押す")); for (const s of ["todo", "diet", "social", "archive", "notes"]) put(`離れて戻る ${s}`, (c) => stay(c, s, "離れて戻る")); }
  if (what === "流れ") for (const s of want.length ? want : ["todo", "diet", "social", "archive", "list", "notes"]) for (let n = 0; n < 3; n++) put(s, async (c) => { for (let t = 0; t < 5; t++) { const r = await flow(c, s); if (r) return r; } return "勢いが付かない"; });
  if (what === "小窓") for (const s of want.length ? want : ["archive", "diet"]) { const c = await fresh(), p = await start(c, s, []); for (const at of await p.evaluate(spots, s)) for (const bg of [0, 0, 1]) put(`${s}｜${at[2]}@${at[0]},${at[1]}`, (c2) => ghost(c2, s, at, bg)); await c.ctx.close().catch(() => {}); }
  await Promise.all([0, 1, 2, 3].map(async () => { while (i < jobs.length) { const n = i++, [k, f] = jobs[n], c = await fresh(), r = await f(c).catch((e) => "！" + e.message.slice(0, 60)); if (!out.has(k)) out.set(k, []); out.get(k).push([n, r]); await c.ctx.close().catch(() => {}); } }));
  const rows = [...out].map(([k, v]) => [k, v.sort((x, y) => x[0] - y[0]).map((x) => x[1])]);
  if (what === "小窓") { const plain = rows.filter(([, v]) => !v[0] && !v[1]), bad = plain.filter(([, v]) => v[2]); console.log(`${FIX ? "仮の直し：" : ""}短く押した ${plain.length} か所のうち、小窓が勝手に開く ${bad.length}${bad.length ? `（${bad.map(([k]) => k.replace(/@.*/, "")).join("、")}）` : ""}`); }
  else for (const [k, v] of rows) console.log(`${FIX ? "仮の直し：" : ""}${k}：${v.join(" / ")}`);
  await b.close(); process.exit(0);
})();
