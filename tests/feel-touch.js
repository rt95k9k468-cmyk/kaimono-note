/* iPhone の震え（js/feel.js）と、本物の指。前半は重ねておくつまみ（FEEL）、後半（feels）は頼んだ震えがどの手つきでも届くか。
   - 手順の丸を押すと、指を受けたつまみが**DOM に居るまま** click を出す
     （前は pointerup で行ごと描き直され、震える前に外れていた）。一度だけ済む。
     すぐ押し直せば戻る・長押しは「できなかった」だけ（済みにならない）。
   - 丸（済ませる・手順）の上から指を滑らせて送ったら、離しても押したことに
     しない。iPhone のつまみは送ったあとも click を出すので、試験ではその
     click を手で出して真似る（Chromium のつまみは送ったら click を出さない）。
     当たり判定：その指で本当に送る器が動いたこと。
   - 見張りの三つの印のうち、指の動き（touchmove）だけでも止まる・指先の
     震え（SLOP 以内）なら押したことになる。
   - スイッチ：つまみを押す・払うで、一度だけ切り替わる。
   - 押さえてから動かす手つきの口は、触れる前から「送りを止められる見張り」の下に居る（motion.js の holdable）。
   iPhone の振りは UA と navigator.vibrate を消すことで。本物のタッチは CDP。 */
const { open, checker, switchModel } = require("./lib");

const DAY = "2026-09-27";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

(async () => {
  const c = checker("feel-touch");
  const { browser, ctx, page, errors } = await open({
    before: async (ctx, p) => {
      await p.clock.setFixedTime(new Date(2026, 8, 27, 9, 4));
      await p.addInitScript((ua) => {
        Object.defineProperty(Navigator.prototype, "userAgent", { get: () => ua });
        delete Navigator.prototype.vibrate;
        /* 指を受けた要素と、click を受けた要素（とそのとき DOM に居たか）を控える。 */
        window.__feel = { starts: [], clicks: [] };
        addEventListener("touchstart", (e) => { __feel.starts.push(e.target); }, true);
        addEventListener("click", (e) => {
          __feel.clicks.push({ el: e.target, sw: e.target.classList.contains("feel-switch"),
                               live: e.target.isConnected });
        }, true);
      }, UA);
    },
  });

  const ids = await page.evaluate((day) => {
    const s = KN.store;
    const a = s.addTodo({ title: "朝のしたく", due: day, time: "07:00", minutes: 60,
                          subs: ["顔", "歯", "着替え", "水"].map((x) => ({ title: x })) });
    const rest = [];
    for (let i = 0; i < 18; i++) {
      const h = String(8 + Math.floor(i / 2)).padStart(2, "0");
      rest.push(s.addTodo({ title: `用事${i}`, due: day, time: `${h}:${i % 2 ? "30" : "00"}` }).id);
    }
    return { a: a.id, subs: a.subs.map((x) => x.id), rest };
  }, DAY);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(600);
  await page.evaluate((id) => {
    const li = [...document.querySelectorAll("#screen-todo .tl-row")]
      .find((r) => r.querySelector(".tl-subs-chip") && r.textContent.includes("朝のしたく"));
    li.querySelector(".tl-subs-chip").click();
  }, ids.a);
  await page.waitForTimeout(700);

  const cdp = await ctx.newCDPSession(page);
  const pts = (x, y) => [{ x, y, radiusX: 12, radiusY: 12, force: 1 }];
  /* 手順の丸を押すあいだは、ページの時計を止めて runFor で進める（長押しの 500ms も同じ時計で数える）。 */
  let paused = false;
  const wait = (ms) => (paused ? page.clock.runFor(ms) : page.waitForTimeout(ms));
  const tap = async (x, y, hold = 60) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(x, y) });
    await wait(hold);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await wait(250);
  };
  const drag = async (x, y0, dy) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(x, y0) });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(x, y0 + (dy * i) / 10) });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(250);
  };
  const subBox = (i) => page.evaluate((i) => {
    const b = document.querySelectorAll("#screen-todo .tl-sub .check.is-sub")[i];
    if (!b) return null;
    b.scrollIntoView({ block: "center" });
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, i);
  const subSt = (i) => page.evaluate(([id, sid, day]) => {
    const t = KN.store.getTodo(id);
    const st = KN.store.subStatus(t, t.subs.find((x) => x.id === sid), day);
    return { done: !!st.done, skipped: !!st.skipped };
  }, [ids.a, ids.subs[i], DAY]);
  const reset = () => page.evaluate(() => { __feel.starts = []; __feel.clicks = []; });

  /* つまみが付いている */
  const has = await page.evaluate(() => ({
    sub: !!document.querySelector("#screen-todo .tl-sub .check.is-sub > feel-pad > .feel-switch"),
    main: !!document.querySelector("#screen-todo .tl-row .check:not(.is-sub) > feel-pad > .feel-switch"),
  }));
  c.check("iPhone の振り：手順の丸・済ませる丸につまみ", has.sub && has.main, JSON.stringify(has));

  /* 1. 手順の丸を押す：指を受けたつまみが、DOM に居るまま click を出す */
  await page.waitForTimeout(500);
  await page.clock.pauseAt(new Date(2026, 8, 27, 9, 4));
  paused = true;
  let p = await subBox(0);
  await reset();
  await tap(p.x, p.y);
  const tap1 = await page.evaluate(() => {
    const s0 = __feel.starts[0];
    const hit = __feel.clicks.find((k) => k.el === s0);
    return { startSw: !!s0 && s0.classList.contains("feel-switch"),
             clicked: !!hit, live: !!(hit && hit.live), n: __feel.clicks.length };
  });
  c.check("手順の丸：指はつまみに当たる", tap1.startSw, JSON.stringify(tap1));
  c.check("手順の丸：そのつまみが DOM に居るまま click を出す（＝iPhone で震える）",
    tap1.clicked && tap1.live, JSON.stringify(tap1));
  c.check("手順の丸：一度押して済む", (await subSt(0)).done === true, JSON.stringify(await subSt(0)));

  /* すぐ押し直せば戻る（新しい指は落とさない） */
  await wait(150);
  p = await subBox(0);
  await tap(p.x, p.y);
  c.check("手順の丸：すぐ押し直すと戻る", (await subSt(0)).done === false, JSON.stringify(await subSt(0)));

  /* 長押しは「できなかった」だけ */
  await wait(150);
  p = await subBox(1);
  await tap(p.x, p.y, 750);
  const held = await subSt(1);
  c.check("手順の丸：長押しは「できなかった」だけ（済みにならない）",
    held.skipped === true && held.done === false, JSON.stringify(held));
  await page.clock.resume();
  paused = false;

  /* 2. 丸の上から送る。iPhone のつまみの「離したら click」を手で真似る */
  const scrollFrom = async (sel, label, state) => {
    /* 一日の道（約400px）が時間割の上に載ったので、上端のままでは丸が画面の外。
       最初の丸を画面の中ほど（y 400）へ送ってから掴む。 */
    await page.evaluate((sel) => {
      const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
      sc.scrollTop = 0;
      const b = document.querySelector(sel);
      if (b) sc.scrollTop += b.getBoundingClientRect().top - 400;
    }, sel);
    await page.waitForTimeout(200);
    const box = await page.evaluate((sel) => {
      const b = [...document.querySelectorAll(sel)].find((x) => {
        const r = x.getBoundingClientRect();
        return r.top > 260 && r.bottom < 700;
      });
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, sel);
    if (!box) { c.check(`${label}：画面の中に丸がある`, false); return; }
    const before = await state();
    await reset();
    const top0 = await page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop);
    await drag(box.x, box.y, -180);
    const r = await page.evaluate(() => {
      const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
      const sw = __feel.starts[0];
      const out = { top: sc.scrollTop, sw: !!sw && sw.classList.contains("feel-switch"),
                    live: !!sw && sw.isConnected };
      if (sw && sw.isConnected) sw.click();   // iPhone は送ったあとも click を出す
      return out;
    });
    await page.waitForTimeout(1500);   // 済ませる丸は線を引き終えてから store へ（tick）
    const after = await state();
    c.check(`${label}：当たり判定（指はつまみ・送る器が動いた）`, r.sw && r.top > top0 + 40,
      JSON.stringify({ ...r, top0 }));
    c.check(`${label}：送ったあとの click は押したことにしない`,
      JSON.stringify(before) === JSON.stringify(after), JSON.stringify({ before, after }));
  };
  await scrollFrom("#screen-todo .tl-sub .check", "手順の丸から送る", () => Promise.all([0, 1, 2, 3].map(subSt)));
  await scrollFrom("#screen-todo .tl-row .check:not(.is-sub)", "済ませる丸から送る",
    () => page.evaluate((rest) => rest.map((id) => !!KN.store.getTodo(id).done), ids.rest));

  /* 3. 見張りの印を一つずつ：指の動きだけ（pointercancel も scroll も無し）で止まる・
        SLOP 以内の震えなら押したことになる */
  const synth = (dy) => page.evaluate((dy) => {
    const all = [...document.querySelectorAll("#screen-todo .tl-row .check:not(.is-sub)")];
    const first = all.find((x) => x.getAttribute("aria-checked") === "false");
    const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
    if (first) sc.scrollTop += first.getBoundingClientRect().top - 400;   // 道の下にあるので中ほどへ
    const b = all
      .find((x) => x.getAttribute("aria-checked") === "false"
        && x.getBoundingClientRect().top > 100 && x.getBoundingClientRect().bottom < 700);
    const sw = b.querySelector(".feel-switch");
    const r = sw.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const t = (yy) => new Touch({ identifier: 7, target: sw, clientX: x, clientY: yy });
    sw.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: x, clientY: y, pointerId: 7 }));
    sw.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t(y)], changedTouches: [t(y)] }));
    sw.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, touches: [t(y + dy)], changedTouches: [t(y + dy)] }));
    sw.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t(y + dy)] }));
    sw.click();
    return b.getAttribute("aria-label");
  }, dy);
  const doneCount = () => page.evaluate(() => KN.store.get().todos.filter((t) => t.done).length);
  await page.waitForTimeout(1500);   // 上の送りの惰性が止まるまで（止まらないと scroll の印が立つ）
  let n0 = await doneCount();
  await synth(40);
  await page.waitForTimeout(1500);
  c.check("指が 40px 動いたら（ほかの印なし）押したことにしない", (await doneCount()) === n0);
  n0 = await doneCount();
  await synth(4);
  await page.waitForTimeout(1500);
  c.check("指先の震え（4px）なら押したことになる", (await doneCount()) === n0 + 1);

  /* やること本体の丸の長押し＝「できなかった」（−）で終わる（記録に skipped で残る・すぐ押し直し＝済み）。 */
  await page.evaluate(() => KN.app.showScreen("diet")); await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(600);
  const boxOf = (title) => page.evaluate((title) => {
    const r = [...document.querySelectorAll("#screen-todo .tl-row")].find((x) => x.querySelector(".item-name") && x.querySelector(".item-name").textContent === title);
    if (!r) return null;
    const b = r.querySelector("button.check");
    b.scrollIntoView({ block: "center" });
    const q = b.getBoundingClientRect();
    return { x: q.x + q.width / 2, y: q.y + q.height / 2 };
  }, title);
  const stOf = (title) => page.evaluate((title) => { const t = KN.store.get().todos.find((x) => x.title === title); return t && { done: t.done, skipped: !!t.skipped }; }, title);
  await page.waitForTimeout(400);
  let bx = await boxOf("用事3");
  /* 押した行は − になってその場に残り、下の行も動かない（✓と同じ待ち）。もう一度押せば元の丸へ。 */
  const seen = (title) => page.evaluate((title) => { const r = [...document.querySelectorAll("#screen-todo .tl-row")].find((x) => x.querySelector(".item-name") && x.querySelector(".item-name").textContent === title);
    return r ? { y: Math.round(r.getBoundingClientRect().top), on: r.querySelector(".check").getAttribute("aria-checked"), ico: r.querySelector(".check svg").innerHTML.length } : null; }, title);
  const wasNext = await seen("用事4"), was3 = await seen("用事3");
  await tap(bx.x, bx.y, 750);   // 決まるのは 500ms、行が残るのはそこから約1.1秒（app.js の REST）。tap の後ろの 250ms のほかに待つと、混んだとき二度目が間に合わない
  c.check("やることの丸：長押しは −（できなかった）で終わる", JSON.stringify(await stOf("用事3")) === '{"done":true,"skipped":true}', JSON.stringify(await stOf("用事3")));
  const now3 = await seen("用事3"), nowNext = await seen("用事4");
  c.check("やることの丸：長押しした行は − でその場に残り、下の行も動かない", !!now3 && now3.y === was3.y && now3.on === "true" && now3.ico !== was3.ico && nowNext.y === wasNext.y, JSON.stringify({ was3, now3, wasNext, nowNext }));
  await tap(bx.x, bx.y, 60);
  await page.waitForTimeout(500);
  const back3 = await seen("用事3");
  c.check("やることの丸：すぐもう一度押せば元の丸に戻る", JSON.stringify(await stOf("用事3")) === '{"done":false,"skipped":false}' && !!back3 && back3.on === "false" && back3.ico === was3.ico && back3.y === was3.y, JSON.stringify({ st: await stOf("用事3"), back3 }));
  bx = await boxOf("用事3");
  await tap(bx.x, bx.y, 750);
  await page.waitForTimeout(2200);
  c.check("やることの丸：手が止まれば片づく", !(await seen("用事3")) && JSON.stringify(await stOf("用事3")) === '{"done":true,"skipped":true}', JSON.stringify(await seen("用事3")));
  bx = await boxOf("用事4");
  await tap(bx.x, bx.y, 60);
  await page.waitForTimeout(1200);
  c.check("やることの丸：短く押せば済み（−ではない）", JSON.stringify(await stOf("用事4")) === '{"done":true,"skipped":false}', JSON.stringify(await stOf("用事4")));

  /* 実機の指は押さえるあいだ揺れる（touchmove が出る）。許容内の揺れなら長押しは決まる。 */
  bx = await boxOf("用事5");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(bx.x, bx.y) });
  await page.waitForTimeout(150);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(bx.x + 3, bx.y + 2) });
  await page.waitForTimeout(700);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
  c.check("やることの丸：指が少し揺れても長押しは −", JSON.stringify(await stOf("用事5")) === '{"done":true,"skipped":true}', JSON.stringify(await stOf("用事5")));

  /* スイッチ：見えないつまみが重なっていても、押す・払うで一度ずつ。 */
  const openSet = async (id) => {
    await page.evaluate(() => KN.app.showScreen("todo")); await page.waitForTimeout(150);
    await page.evaluate(() => KN.app.showScreen("settings")); await page.waitForTimeout(450);
    await page.evaluate((i) => document.querySelector(`#screen-settings .set-row[data-page="${i}"]`).click(), id); await page.waitForTimeout(650);
  };
  await openSet("look");
  /* 器だけを送る。scrollIntoView は頁ごと動かし、「時計の帯を押すと上へ」が働いてつまみが逃げる。 */
  const knobAt = (bring) => page.evaluate((bring) => {
    const b = [...document.querySelectorAll('[role="switch"]')].find((e) => e.textContent.trim() === "カレンダー" && e.getClientRects().length);
    if (bring) b.closest(".set-scroll").scrollTop += b.getBoundingClientRect().top - innerHeight / 2;
    const p = b.querySelector(".toggle"), r = p.getBoundingClientRect();
    return { on: b.getAttribute("aria-checked") === "true", sw: !!p.querySelector(":scope > feel-pad > .feel-switch"), x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, bring);
  const point = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await knobAt(true); await page.waitForTimeout(300);
  const k0 = await knobAt();
  await point("touchStart", k0.x, k0.y); await page.waitForTimeout(40); await point("touchEnd"); await page.waitForTimeout(500);
  const k1 = await knobAt();
  await point("touchStart", k1.x, k1.y);
  for (const d of [8, 18, 30]) { await point("touchMove", k1.x + (k1.on ? -d : d), k1.y); await page.waitForTimeout(16); }
  await point("touchEnd"); await page.waitForTimeout(500);
  const k2 = await knobAt();
  c.check("スイッチ：つまみを押すと一度、払っても一度だけ切り替わる", k0.sw && k0.on !== k1.on && k1.on !== k2.on, JSON.stringify([k0, k1, k2]));

  /* iPhone は、持ち上げてから足した見張りの preventDefault を聞かない。先に居るか、touch-action: none で送らないか。 */
  const ready = async (sel) => {
    const n = await page.evaluate((s) => {
      const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length), a = [];
      for (let q = e; q && q.nodeType === 1; q = q.parentElement) { if (getComputedStyle(q).touchAction === "none") return -1; a.push(q); }
      window.__path = a; return a.length;
    }, sel);
    if (n < 1) return n === -1;
    for (let i = 0; i < n; i++) {
      const { result } = await cdp.send("Runtime.evaluate", { expression: `__path[${i}]` });
      const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
      if (listeners.some((l) => l.type === "touchmove" && !l.passive)) return true;
    }
    return false;
  };
  await openSet("tasks");
  const early = { 設定の値: await ready("#screen-settings .set-pick") };
  await page.evaluate(() => { const N = KN.notes; N.put(Object.assign(N.draft({}), { title: "見本", md: "# 見本" })); KN.app.showScreen("notes"); }); await page.waitForTimeout(600);
  early.ノートの行 = await ready("#screen-notes .note-open");
  await page.evaluate(() => KN.app.showScreen("todo")); await page.waitForTimeout(500);
  early.やること = await ready("#screen-todo .tl-open");
  c.check("押さえてから動かす口は、触れる前から送りを止められる", Object.values(early).every(Boolean), JSON.stringify(early));

  /* 電卓のキー：つまみが載っていても、押せば一つ、少しずれても一つ、隣へずれたら離した所の一つ。 */
  await page.evaluate(() => { KN.app.showScreen("todo"); const i = document.createElement("input"); i.id = "pad-try"; i.style.cssText = "position:fixed;top:120px;left:20px;z-index:9999"; document.body.append(i); i.focus(); KN.keypad.open(i, {}); }); await page.waitForTimeout(500);
  const keyMid = (k) => page.evaluate((s) => { const e = [...document.querySelectorAll(".keypad .js-grid .key")].find((x) => x.textContent.trim() === s), r = e.getBoundingClientRect(); return { sw: !!e.querySelector(":scope > feel-pad > .feel-switch"), x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, k);
  const typed = async (a, b) => {
    await page.evaluate(() => { const i = document.querySelector("#pad-try"); i.value = ""; i.setSelectionRange(0, 0); });
    await point("touchStart", a.x, a.y); for (let i = 1; i <= 6; i++) { await point("touchMove", a.x + (b.x - a.x) * i / 6, a.y + (b.y - a.y) * i / 6); await page.waitForTimeout(16); } await point("touchEnd"); await page.waitForTimeout(250);
    return page.evaluate(() => document.querySelector("#pad-try").value);
  };
  const k5 = await keyMid("5"), k6 = await keyMid("6"), keys = { 押す: await typed(k5, k5), ずれ: await typed(k5, { x: k5.x + 20, y: k5.y }), 隣: await typed(k5, k6) };
  c.check("電卓のキー：押せば一つ・少しずれても一つ・隣へずれたら離した所の一つ", k5.sw && keys.押す === "5" && keys.ずれ === "5" && keys.隣 === "6", JSON.stringify([k5.sw, keys]));
  await page.evaluate(() => { KN.keypad.close(); document.querySelector("#pad-try").remove(); }); await page.waitForTimeout(300);

  c.check("ページのエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  await feels(c);
  c.done();
})().catch((e) => { console.error(e); process.exit(1); });

/* 頼んだ震えが届くか。数えるのは __sw.ticks（lib.js の switchModel）。押さえた指の揺れは作りもの（Chromium は 15px 以内の動きを頁へ渡さない）。 */
async function feels(c) {
  const { browser, ctx, page, errors } = await open({ touch: true, viewport: { width: 428, height: 926 }, before: async (_, p) => { await p.addInitScript(switchModel, UA); } });
  const cdp = await ctx.newCDPSession(page), wait = (ms) => page.waitForTimeout(ms), J = JSON.stringify;
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, radiusX: 1, radiusY: 1, force: 1 }] });
  const shake = (x, y) => page.evaluate(([x, y]) => {
    const el = __sw.starts[__sw.starts.length - 1], q = new Touch({ identifier: 0, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
    el.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, cancelable: true, touches: [q], targetTouches: [q], changedTouches: [q] }));
  }, [x, y]);
  /* 押さえる：指を置いて、ms のあいだ少し揺らす。離さない。 */
  const rest = async (p, ms) => { await touch("touchStart", p.x, p.y); for (let t = 0; t < ms; t += 60) { await wait(50); await shake(p.x + (t % 120 ? 0 : 1.5), p.y); } };
  const press = async (p, ms = 45) => { await touch("touchStart", p.x, p.y); await wait(ms); await touch("touchEnd"); await wait(260); };
  const at = (sel, i = 0) => page.evaluate(([s, i]) => {
    const W = innerWidth, H = innerHeight, b = [...document.querySelectorAll(s)].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 2 && r.top > 40 && r.bottom <= H + 1 && r.left >= 0 && r.right <= W + 1 && x.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })[i];
    if (!b) return null;
    const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height, w: r.width };
  }, [sel, i]);
  const zero = () => page.evaluate(() => { __sw.ticks.length = __sw.clicks.length = 0; });
  const got = () => page.evaluate(() => ({ n: __sw.ticks.length, on: __sw.ticks.map((t) => `${t.why} ${t.on}`).join(), hold: __sw.cap && `${__sw.cap.isConnected} ${__sw.cap.hasAttribute("switch")} ${(__sw.cap.closest("[feel]") || {}).className}`, cap: !!__sw.cap, left: document.querySelectorAll(".feel-tap").length, clicks: __sw.clicks.filter((k) => k.trusted).length }));
  const show = async (id, ms = 900) => { await page.evaluate((s) => KN.app.showScreen(s), id); await wait(ms); };
  const shut = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press("Escape"); await wait(280); } };

  await page.evaluate(() => {
    const S = KN.store, day = KN.util.todayKey();
    ["あさ", "ひる", "よる"].forEach((t, i) => S.addTodo({ title: `用事${t}`, due: day, time: `${10 + i}:00`, minutes: 30 }));
    for (let i = 0; i < 24; i++) S.addItem(S.addProduct({ name: `品物${i}`, categoryId: "" }).id);
    const N = KN.notes; N.put(Object.assign(N.draft({}), { title: "見本", md: "# 見本\n\n字" }));
    S.flush();
  });

  /* 0. 押し所の地図：つまみを重ねても、どの点がどの釦に当たるかは変わらない（隣の広げた押し所を食わない・升の余白も押せる） */
  const map = () => page.evaluate(() => {
    const own = () => { const v = []; for (let y = 3; y < innerHeight; y += 5) for (let x = 3; x < innerWidth; x += 5) { const e = KN.feel.host(document.elementFromPoint(x, y)); v.push(e && e.closest("button, a[href], input:not(.feel-switch), textarea, [role=button]")); } return v; };
    let area = 0, held = 0;    // つまみを付けた釦の押し所のうち、つまみが指を受ける所
    for (let y = 3; y < innerHeight; y += 5) for (let x = 3; x < innerWidth; x += 5) { const e = document.elementFromPoint(x, y), h = KN.feel.host(e), b = h && h.closest("button, [role=button]"); if (b && b.querySelector(":scope > feel-pad")) { area++; if (KN.feel.isSwitch(e)) held++; } }
    const pads = [...document.querySelectorAll("feel-pad")], based = [...document.querySelectorAll("[feel]")].map((n) => [n, n.getAttribute("feel")]), a = own();
    pads.forEach((p) => { p.style.display = "none"; }); based.forEach(([n]) => n.removeAttribute("feel"));
    const b = own(); pads.forEach((p) => { p.style.display = ""; }); based.forEach(([n, v]) => n.setAttribute("feel", v));
    const odd = a.map((x, i) => x !== b[i] && `${b[i] && b[i].className} → ${x && x.className}`).filter(Boolean);
    return { pads: pads.length, n: odd.length, eg: odd[0], reach: +(held / area).toFixed(3) };
  });
  const maps = [];
  for (const s of ["todo", "list", "prices"]) { await show(s, 1100); maps.push(await map()); }
  await page.evaluate(() => { const t = KN.store.addTodo({ title: "手順の用事", due: KN.util.todayKey(), minutes: 30, subs: ["一", "二"].map((x) => ({ title: x })) }); KN.app.showScreen("todo"); KN.screens.todo.open(t.id); });
  await wait(1200); await page.evaluate(() => document.querySelector(".sheet.is-open .js-sub-check").scrollIntoView({ block: "center" })); await wait(700);
  maps.push({ ...await map(), sub: !!await at(".sheet.is-open .js-sub-check") }); await shut();
  c.check("つまみを重ねても、押し所の地図は一点も変わらない（やること・買うもの・価格・用事の紙）", maps.every((m) => m.pads > 5 && m.n === 0) && maps[3].sub, J(maps));
  c.check("つまみを付けた釦は、どこを押さえてもほぼつまみが指を受ける（暦の日の数の上も）", maps.every((m) => m.reach > .98), J(maps));

  /* 0.5 やることの詳細を開く的には何も重ねない（つまみも label も）。指はそのまま題の釦に当たり、押せば開く */
  await show("todo", 900);
  const bare = await page.evaluate(() => document.querySelectorAll("#screen-todo .tl-open feel-pad").length);
  const q0 = await page.evaluate(() => { const r = document.querySelector("#screen-todo .day-slide:not(.is-peek) .tl-tile .tl-ico").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await touch("touchStart", q0.x, q0.y); await wait(120);
  const on0 = await page.evaluate(([x, y]) => [document.elementFromPoint(x, y).className, document.querySelectorAll(".feel-tap").length], [q0.x, q0.y]);
  await touch("touchEnd"); await wait(900);
  const open0 = await page.evaluate(() => document.querySelectorAll(".sheet.is-open").length);
  c.check("升の絵を押すと指は題の釦に当たり、詳細が開く（間に何も重ねない）", bare === 0 && on0[0] === "tl-open" && on0[1] === 0 && open0 === 1, J([bare, on0, open0]));
  await shut();

  /* 1. 押す：つまみの無い釦でも、頼まれた拍に一度。label は残らない */
  await show("todo");
  await zero(); await press(await at(".tab-notes")); await wait(100);
  let g = await got();
  c.check("押す：下の帯の席で一度だけ震え、label もマウスの印も残らない", g.n === 1 && !g.left && !g.cap && await page.evaluate(() => document.documentElement.dataset.screen === "notes"), J(g));
  await show("settings"); await zero(); await press(await at("#screen-settings .set-row[data-page]")); await wait(300);
  g = await got();
  c.check("移るだけ（設定の行）は震えない", g.n === 0 && g.clicks === 1, J(g));

  /* 2. 長押しの「−」：決まった拍に一度、離しても増えない */
  await show("todo");
  const row = await at("#screen-todo .tl-row .check:not(.is-sub)");
  await zero(); await rest(row, 640); const on = await got(); await touch("touchEnd"); await wait(300); g = await got();
  c.check("丸の長押し「−」：決まった拍に一度だけ震える（離しても増えない）", on.n === 1 && g.n === 1 && !g.cap && await page.evaluate(() => KN.store.get().todos.some((t) => t.skipped)), J([on, g]));
  await wait(1500);

  /* 3. 長押しの小窓：出る拍に一度、なぞって行をまたぐたびに一度。離したあとの一押しは、押した物に届く */
  await zero(); await rest(await at(".tab-todo"), 1000);   // 小窓が出きるまで
  const items = await page.evaluate(() => [...document.querySelectorAll(".note-pop .note-pop-item")].map((b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }));
  const open1 = await got();
  for (const q of items.slice(0, 2).reverse()) { await touch("touchMove", q.x, q.y); await wait(90); await touch("touchMove", q.x + 1, q.y); await wait(90); }
  const over = await got();
  await touch("touchMove", 214, 420); await wait(60); await touch("touchEnd"); await wait(200);
  c.check("長押しの小窓：出る拍に一度、行をまたぐたびに一度", items.length > 1 && open1.n === 1 && over.n === 3, J([items.length, open1, over]));
  await shut(); await zero(); await press(await at(".tab-social")); await wait(300);
  g = await got();
  c.check("手つきのあとの一押しは、前のつまみに奪われない", !g.cap && g.n === 1 && await page.evaluate(() => document.documentElement.dataset.screen === "social"), J(g));

  /* 4. 持ち上げて運ぶ：持ち上がった拍と、またぐたびに一度。震わせる一回だけ、送りを止めるのをやめる——iPhone は一度止めた指では
        もう送らないが、Chromium はそこで送りはじめるので、ここだけ touch-action で止めておく */
  await show("list");
  await page.addStyleTag({ content: "#screen-list .item-wrap { touch-action: none; }" }).then((h) => h.evaluate((e) => { e.id = "no-pan"; }));
  const it = await at("#screen-list .item-body", 1);
  await page.evaluate(() => { __sw.moves = { all: 0, free: 0 }; addEventListener("touchmove", (e) => { __sw.moves.all++; if (!e.defaultPrevented) __sw.moves.free++; }); });
  await zero(); await rest(it, 430);
  const up = await got(); await page.evaluate(() => { __sw.moves.all = __sw.moves.free = 0; });
  for (let i = 1; i <= 26; i++) { await touch("touchMove", it.x, it.y + i * (it.h * 2.4) / 26); await wait(22); }
  const run = await got(), mv = await page.evaluate(() => __sw.moves);
  await touch("touchEnd"); await wait(700);
  c.check("持ち上げて運ぶ：持ち上がった拍と、行をまたぐたびに震える", up.n === 1 && run.n >= 3 && !(await got()).cap, J([up, run]));
  c.check("運ぶあいだ、送りを止めるのをやめるのは震わせる一回だけ", mv.all > 15 && mv.free <= run.n, J([mv, run.n]));

  await page.evaluate(() => document.querySelector("#no-pan").remove());

  /* 5. 送る：重ねたつまみの上から払っても、震えず・押したことにならず・送れる */
  await zero(); const s0 = await page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-list")).scrollTop), q = await at("#screen-list .item-body", 4);
  await touch("touchStart", q.x, q.y); for (let i = 1; i <= 10; i++) { await touch("touchMove", q.x, q.y - i * 22); await wait(16); } await touch("touchEnd"); await wait(700);
  g = await got();
  const s1 = await page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-list")).scrollTop);
  c.check("行の上から送る：送れて、震えず、押したことにならない", s1 > s0 + 40 && g.n === 0 && g.clicks === 0 && !g.cap, J([s0, s1, g]));
  /* 済ませる丸の上から、すばやく払う（つまみが指を追いはじめる前に離す） */
  const ck = await at("#screen-list .check"); await zero();
  await touch("touchStart", ck.x, ck.y); for (let i = 1; i <= 5; i++) await touch("touchMove", ck.x, ck.y + i * 20); await touch("touchEnd"); await wait(600);
  g = await got();
  c.check("丸の上からすばやく払っても、つまみは次の一押しを握らない", !g.cap && g.n === 0, J(g));

  /* 5b. 長押しの小窓だけの行（social のリスト）：少し休めてから送りはじめても送れる。つまみは追いはじめた指の動きを自分で使うので
         （WebKit。ここでは止めて真似る）、送る面の行には居ないこと。長押しの小窓は出る */
  await page.evaluate(() => { for (let i = 0; i < 16; i++) KN.store.social.add("lists", { list: "見本の棚", text: `品${i}`, memo: "見本の一言" }); });
  await show("social"); await page.evaluate(() => { KN.screens.social.toFace("lists"); KN.screens.social.openList("見本の棚"); }); await wait(1300);
  await page.evaluate(() => { window.__eat = (e) => { if (e.cancelable && e.target.matches("input[switch]")) e.preventDefault(); }; addEventListener("touchmove", __eat, { passive: false }); });
  const li = await at("#screen-social .sc-list .sc-row-hit", 4), rolled = [];
  for (const ms of [0, 280]) {
    await page.evaluate(() => { KN.app.scrollerOf(document.querySelector("#screen-social")).scrollTop = 0; }); await wait(350);
    await touch("touchStart", li.x, li.y); await wait(ms);
    for (let i = 1; i <= 10; i++) { await touch("touchMove", li.x, li.y - i * 14); await wait(16); }
    await touch("touchEnd"); await wait(400);
    rolled.push(await page.evaluate(() => [KN.app.scrollerOf(document.querySelector("#screen-social")).scrollTop, document.querySelectorAll(".sheet.is-open, .note-pop").length]));
  }
  c.check("リストの行：休めてから送りはじめても送れて、何も開かない", rolled.every(([y, n]) => y > 60 && n === 0), J(rolled));
  await page.evaluate(() => { removeEventListener("touchmove", __eat); KN.app.scrollerOf(document.querySelector("#screen-social")).scrollTop = 0; }); await wait(350);
  await rest(li, 900); const lp = await page.evaluate(() => document.querySelectorAll(".note-pop").length); await touch("touchEnd"); await wait(200);
  c.check("リストの行：長押しの小窓は出る", lp === 1, J(lp));
  await shut();

  /* 6. ＋：立つ拍と、行き先をまたぐたび */
  await show("todo"); await shut();
  const fab = await at("#dock .add-fab"); await zero(); await rest(fab, 900);
  const rose = await got(), to = await at("#dock .fab-menu-b", 0);
  if (to) { await touch("touchMove", to.x, to.y); await wait(90); await touch("touchMove", to.x + 1, to.y); await wait(90); }
  const hot = await got();
  c.check("＋を押さえる：立つ拍と、行き先に乗った拍に震える", !!to && rose.n === 1 && hot.n === 2, J([!!to, rose, hot]));
  /* 行き先の上で離す：＋はここで離した知らせを止める（preventDefault）。つまみが指を追うのをやめないと、次の一押しがそれに吸われる。
     Chromium は通した一回のあと、離した知らせを止めさせないので、止めたことにする */
  await page.evaluate(() => addEventListener("touchend", (e) => Object.defineProperty(e, "defaultPrevented", { get: () => true }), { capture: true, once: true }));
  await touch("touchEnd"); await wait(900);
  const went = await page.evaluate(() => document.activeElement.matches(".js-search")); g = await got();   // 一つめは「検索」
  await shut(); await wait(400); await zero(); await press(await at(".tab-notes")); await wait(300);
  const next = await got();
  c.check("行き先の上で離しても、次の一押しは押した物に届く", went && !g.cap && !next.cap && next.n === 1 && await page.evaluate(() => document.documentElement.dataset.screen === "notes"), J([went, g, next]));

  /* 同じ所を続けて触る：前の指で置いた label が残っていて、次の指がそれに当たっても、指の知らせは頁へ届き続ける
     （外すと、紙を引き直す・日を続けてめくる、が丸ごと失われる） */
  await page.evaluate(() => {
    const b = document.createElement("button"); b.id = "again-try"; b.textContent = "見本"; b.style.cssText = "position:fixed;left:60px;top:300px;width:300px;height:200px;z-index:99999";
    document.body.append(b); window.__t = []; ["touchstart", "touchmove", "touchend"].forEach((n) => b.addEventListener(n, () => __t.push(n.slice(5))));
  });
  const pull = async (ms) => { await touch("touchStart", 200, 340); for (let i = 1; i <= 6; i++) { await touch("touchMove", 200, 340 + i * 15); await wait(12); } await touch("touchEnd"); await wait(ms); return page.evaluate(() => { const v = __t.splice(0); return [v[0], v.filter((x) => x === "move").length, v[v.length - 1]].join(); }); };
  const p1 = await pull(60), p2 = await pull(60);
  await touch("touchStart", 200, 340); await wait(900); await touch("touchEnd"); await wait(60);   // 動かさず長く押さえる：click は来ないが、まだ押すつもりの指
  const rest1 = await page.evaluate(() => { __t.length = 0; return [document.elementFromPoint(200, 340).className, document.querySelectorAll("#again-try > .feel-tap").length]; });
  const p3 = await pull(800);
  c.check("同じ所からすぐ引き直しても、指の知らせは頁へ届く", [p1, p2, p3].every((v) => /^start,[2-6],end$/.test(v)) && rest1[0] === "feel-tap" && !(await got()).left, J([p1, p2, rest1, p3, await got()]));
  await page.evaluate(() => document.querySelector("#again-try").remove());

  /* 流れている面と一押し：よその面（回っている車輪）が流れていても OK は効く。押した物ごと流れているなら、止めただけの指 */
  await page.evaluate(() => {
    const box = document.createElement("div"); box.id = "flow-try"; box.style.cssText = "position:fixed;left:20px;top:200px;width:380px;z-index:99999;background:var(--c-bg)";
    box.innerHTML = '<div class="other" style="height:120px;overflow:auto"><div style="height:9000px"></div></div><div class="mine" style="height:160px;overflow:auto"><div style="height:60px"></div><button type="button" class="btn btn-primary in" style="position:sticky;top:20px">中</button><div style="height:9000px"></div></div><button type="button" class="btn btn-primary out">外</button>';
    document.body.append(box); window.__p = []; box.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) __p.push(b.textContent); });
    window.__flow = (sel) => { const el = box.querySelector(sel); let n = 0; const f = () => { el.scrollTop += 3; if (n++ < 40) requestAnimationFrame(f); }; f(); };
  });
  await wait(500);
  const flow = []; for (const [sel, b] of [[".other", ".out"], [".mine", ".in"]]) { const q = await at(`#flow-try ${b}`); await page.evaluate((s) => __flow(s), sel); await wait(60); await press(q, 60); await wait(700); flow.push(await page.evaluate(() => __p.splice(0).join())); }
  c.check("よその面が流れていても一押しは効き、押した物ごと流れていれば効かない", flow.join("｜") === "外｜", J(flow));
  await page.evaluate(() => document.querySelector("#flow-try").remove());

  /* 7. なぞる札・払うスイッチ・回すドラム */
  await shut(); await page.evaluate(() => {
    const box = document.createElement("div"); box.id = "feel-try"; box.style.cssText = "position:fixed;left:20px;top:200px;width:380px;z-index:99999;background:var(--c-bg)";
    box.innerHTML = '<div class="seg"><button class="seg-btn" aria-pressed="true">一</button><button class="seg-btn" aria-pressed="false">二</button><button class="seg-btn" aria-pressed="false">三</button></div>'
      + '<button type="button" class="set-row" role="switch" aria-checked="false"><span class="set-title">見本</span><span class="toggle"><span class="toggle-knob"></span></span></button>';
    const col = KN.ui.drum(document.createElement("div"), 40); col.className = "note-wheel"; col.style.cssText = "height:200px;overflow:auto";
    for (let i = 0; i < 40; i++) col.insertAdjacentHTML("beforeend", `<div class="note-wheel-row" role="option">${i}</div>`);
    box.append(col); document.body.append(box); col.scrollTop = 400;
  });
  await wait(700);
  const drag = async (a, dx, dy, n = 14) => { await touch("touchStart", a.x, a.y); for (let i = 0; i < 4; i++) { await wait(60); await shake(a.x, a.y); } for (let i = 1; i <= n; i++) { await touch("touchMove", a.x + dx * i / n, a.y + dy * i / n); await wait(24); } const r = await got(); await touch("touchEnd"); await wait(350); return r; };
  await zero(); const sg = await drag(await at("#feel-try .seg-btn", 0), 250, 0);
  c.check("札をなぞる：札をまたぐたびに震える", sg.n === 2, J(sg));
  await zero(); const tg = await drag(await at("#feel-try .toggle"), 30, 0);
  c.check("スイッチを払う：替わった拍に一度", tg.n === 1 && !(await got()).cap, J([tg, await got()]));
  await zero(); const dr = await drag(await at("#feel-try .note-wheel"), 0, -130, 20);
  c.check("ドラムを回す：指が触れているあいだ、行をまたぐたびに震える", dr.n >= 2 && dr.n <= 4, J(dr));
  await page.evaluate(() => document.querySelector("#feel-try").remove());

  /* 7b. 押した拍に消える釦（食事の候補の札）：label がつまみへ渡す二度目の click で、もう一度押されない */
  await page.evaluate(() => { const U = KN.util; [1, 2, 3].forEach((n) => KN.store.setSlotMemo(U.shiftDay(U.todayKey(), -n), "breakfast", "納豆")); });
  await show("diet");
  await press(await at('#screen-diet .diet-slot-view[data-slot="breakfast"]')); await wait(500);
  await zero(); await press(await at(".diet-slot-cands .chip"));
  const memo = await page.evaluate(() => document.querySelector(".diet-slot-edit textarea").value), mk = await got();
  c.check("食事の候補を一度押すと、入るのも震えるのも一度", memo === "納豆 " && mk.n === 1, J([memo, mk]));
  await page.keyboard.press("Escape"); await page.evaluate(() => document.activeElement.blur()); await wait(500);

  /* 8. 安全弁：端末が click をよこさなければ、行は motion.js が押す。すっと押した一押しで三度続いたら、label も押さえるつまみもやめる。
        流れている面を止めた指は数えない（click が来ないのがふつう） */
  await show("list");
  const pads = () => page.evaluate(() => document.querySelectorAll("feel-pad.is-grip").length), p0 = await pads(), lost = [];
  await page.evaluate(() => { __sw.lose = true; });
  const tryOnce = async () => { await press(await at("#screen-list .item-body", 2)); await wait(800); lost.push([await page.evaluate(() => document.querySelectorAll(".sheet.is-open").length), await pads() > 0]); await page.evaluate(() => { const b = [...document.querySelectorAll(".sheet-backdrop.is-open")].pop(); if (b) b.click(); }); await wait(700); };
  await tryOnce();
  for (let i = 0; i < 3; i++) { await page.evaluate(() => { KN.app.scrollerOf(document.querySelector("#screen-list")).scrollTop += 2; }); await wait(40); const q = await at("#screen-list .shelf-head, #screen-list .item-body", 1); await touch("touchStart", q.x, q.y); await wait(40); await touch("touchEnd"); await wait(800); await shut(); }
  const calm = await pads() > 0;
  await tryOnce(); await tryOnce(); await page.evaluate(() => { __sw.lose = false; });
  const q8 = await at("#screen-list .item-body", 2); await touch("touchStart", q8.x, q8.y); await wait(40); const laid = await page.evaluate(() => document.querySelectorAll(".feel-tap").length); await touch("touchEnd"); await wait(900);
  c.check("端末が click をよこさなくても行は開き、三度続けば label もつまみもやめて元の釦に戻る", p0 > 5 && lost.every(([n]) => n === 1) && lost[1][1] && !lost[2][1] && calm && laid === 0 && await page.evaluate(() => document.querySelectorAll(".sheet.is-open").length === 1), J([p0, lost, calm, laid]));

  c.check("震えの試験でもエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
}
