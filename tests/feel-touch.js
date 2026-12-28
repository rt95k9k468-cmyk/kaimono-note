/* iPhone の震えるつまみ（motion.js の FEEL・C1）と、本物の指（2026年9月27日）。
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
const { open, checker } = require("./lib");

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
  c.done();
})().catch((e) => { console.error(e); process.exit(1); });
