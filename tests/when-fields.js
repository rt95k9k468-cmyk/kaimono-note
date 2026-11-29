/* 日付と時刻の欄（roadmap-unify の U8・ui.js の whenFields）。画面を開いて欄ごとに。

   端末の日付欄・時刻欄をやめ、見えるのはボタン、値は隠した <input> に持つ。紙を閉じたときの書きかけの
   保存（makeGuard）は欄の value しか見ないので、そこが落ちていないかを見る（roadmap-unify の 3節の罠）：
   - 体重・食事：日だけ変えて閉じる → 保存／時刻だけ変えて閉じる → 保存／何も変えずに閉じる → 聞かれない
   - お酒：時刻だけ変えて閉じる → 保存
   - 目標日（遠い日＝年月日のドラム）：回して閉じる → 保存／何も変えずに閉じる → 聞かれない／× で外す → 保存
   - 用事の「日付」：暦で選ぶ → 日付の紙が閉じ、保存すると その日
   - 見える字：今日は「今日 10/7(水)」、時刻は頭の0を落とす（7:05）。「なし」で空へ戻せる欄は「--:--」
   時計は 2026年10月7日 9:00 に止める。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/when-fields.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("when-fields");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 7, 9, 0)); },
  });
  const S = ".sheet.is-open";
  const wait = (ms = 300) => page.waitForTimeout(ms);
  const sheets = () => page.locator(S).count();
  const btnOf = (sel) => page.locator(`${S} ${sel} + .when-btn, .note-pop ${sel} + .when-btn`).last();
  const coverClose = async () => { await page.locator(".note-pop-cover").last().click({ position: { x: 5, y: 5 } }); await wait(250); };
  const closeSheet = async () => { await page.locator(`${S} .js-close`).last().click(); await wait(500); };
  const pickDay = async (sel, key) => {
    await btnOf(sel).click(); await wait(250);
    await page.locator(`.note-pop .pop-cal-day[data-day="${key}"]`).click(); await wait(250);
  };
  /* 車輪は行の高さで回す（止まった行で決まる）。閉じたときに読む。 */
  const spin = (idx) => page.evaluate((idx) => {
    const pop = [...document.querySelectorAll(".note-pop")].pop();
    const cols = pop.querySelectorAll(".note-wheel");
    idx.forEach((v, i) => { const el = cols[i]; const r = [...el.children].findIndex((x) => Number(x.dataset.v) === v); el.scrollTop = r * KN.gesture.WHEEL_ROW; });
  }, idx);
  const pickTime = async (sel, h, m) => { await btnOf(sel).click(); await wait(250); await spin([h, m]); await coverClose(); };

  await page.evaluate(() => KN.app.showScreen("diet"));
  await wait(400);

  /* ---- 体重 ---- */
  const wid = await page.evaluate(() => KN.store.addWeight({ day: "2026-10-07", time: "07:05", kg: 60.2, source: "manual" }).id);
  const weight = () => page.evaluate((id) => JSON.stringify(KN.store.get().diet.weights.find((w) => w.id === id)), wid);
  const openW = async () => {
    await page.evaluate((id) => KN.screens.diet.openWeightSheet(KN.store.get().diet.weights.find((w) => w.id === id)), wid);
    await page.waitForSelector(S); await wait(400);
  };
  await openW();
  const face = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .when-btn")].map((b) => b.textContent));
  t.check("体重：日付は「今日 10/7(水)」、時刻は「7:05」", face[0] === "今日 10/7(水)" && face[1] === "7:05", JSON.stringify(face));
  t.check("体重：端末の日付欄・時刻欄が無い", await page.locator(`${S} input[type=date], ${S} input[type=time]`).count() === 0);
  const w0 = await weight();
  await closeSheet();
  t.check("体重：何も変えずに閉じる → 聞かれない・変わらない", (await sheets()) === 0 && (await weight()) === w0);

  await openW();
  await pickDay(".js-day", "2026-10-05");
  t.check("体重：暦で選ぶと字が変わる", (await btnOf(".js-day").textContent()) === "10/5(月)");
  t.check("読み上げの名も値を言う（「日付 10/5(月)」。名だけだと値が読まれない）", (await btnOf(".js-day").getAttribute("aria-label")) === "日付 10/5(月)",
    await btnOf(".js-day").getAttribute("aria-label"));
  await closeSheet();
  let w = JSON.parse(await weight());
  t.check("体重：日だけ変えて閉じる → 保存", (await sheets()) === 0 && w.day === "2026-10-05" && w.time === "07:05", JSON.stringify(w));

  await openW();
  await pickTime(".js-time", 6, 30);
  t.check("体重：車輪で選ぶと字が変わる", (await btnOf(".js-time").textContent()) === "6:30");
  await closeSheet();
  w = JSON.parse(await weight());
  t.check("体重：時刻だけ変えて閉じる → 保存", (await sheets()) === 0 && w.time === "06:30" && w.day === "2026-10-05", JSON.stringify(w));
  /* RS 2回目：記録の日は暦の上に 今日・昨日・おととい の札。頭の小さな字（いつ）が追う。 */
  await openW();
  await btnOf(".js-day").click(); await wait(250);
  const wc = await page.evaluate(() => [...document.querySelectorAll(".note-pop.is-open .pop-cal-chips .chip")].map((c) => c.textContent.trim()).join());
  t.check("体重：日付の小窓に 今日・昨日・おととい", wc === "今日,昨日,おととい", wc);
  await page.locator(".note-pop.is-open .pop-cal-chips .chip", { hasText: "昨日" }).click(); await wait(500);
  const cap = (await page.locator(`${S} .js-hero-cap`).textContent()).replace(/\s+/g, " ").trim();   // 頭の字は組みの空白を持つ
  t.check("体重：札で決めると頭の いつ が追う", /^昨日/.test(cap) && cap.includes("6:30"), cap);
  await closeSheet();
  w = JSON.parse(await weight());
  t.check("体重：札（昨日）で決めて閉じる → 保存", w.day === "2026-10-06", JSON.stringify(w));

  /* ---- 食事 ---- */
  const mid = await page.evaluate(() => KN.store.addMeal({ day: "2026-10-07", time: "12:00", slot: "lunch", items: [{ name: "おにぎり", kcal: 180 }] }).id);
  const meal = () => page.evaluate((id) => JSON.stringify(KN.store.get().diet.meals.find((m) => m.id === id)), mid);
  const openM = async () => {
    await page.evaluate((id) => KN.screens.diet.openMealSheet(KN.store.get().diet.meals.find((m) => m.id === id)), mid);
    await page.waitForSelector(S); await wait(400);
  };
  await openM();
  const m0 = await meal();
  await closeSheet();
  t.check("食事：何も変えずに閉じる → 聞かれない・変わらない", (await sheets()) === 0 && (await meal()) === m0);
  await openM();
  await pickDay(".js-day", "2026-10-06");
  await closeSheet();
  let m = JSON.parse(await meal());
  t.check("食事：日だけ変えて閉じる → 保存", m.day === "2026-10-06" && m.time === "12:00", JSON.stringify(m));
  await page.evaluate(() => KN.ui.toast(""));
  await openM();
  await pickTime(".js-time", 13, 15);
  await closeSheet();
  m = JSON.parse(await meal());
  t.check("食事：時刻だけ変えて閉じる → 保存", m.time === "13:15" && m.day === "2026-10-06", JSON.stringify(m));

  /* ---- お酒 ---- */
  const did = await page.evaluate(() => {
    const d = KN.store.addDrink({ ...KN.drinks.parse("ビール350ml").items[0], day: "2026-10-07", time: "20:00", raw: "ビール350ml" });
    return d && d.id;
  });
  if (did) {
    await page.evaluate((id) => KN.screens.diet.openDrinkSheet("2026-10-07", id), did);
    await page.waitForSelector(S); await wait(400);
    await pickTime(".js-time", 21, 40);
    await closeSheet();
    const d = await page.evaluate((id) => KN.store.get().diet.drinks.find((x) => x.id === id), did);
    t.check("お酒：時刻だけ変えて閉じる → 保存", (await sheets()) === 0 && d && d.time === "21:40", JSON.stringify(d));
  } else {
    t.check("お酒：記録を一件つくれた", false);
  }

  /* ---- 目標日（年月日のドラム） ---- */
  const goal = () => page.evaluate(() => KN.store.get().diet.goal.targetDay || null);
  const openG = async () => { await page.evaluate(() => KN.screens.diet.openGoalSheet()); await page.waitForSelector(S); await wait(400); };
  await openG();
  t.check("目標日：空は「--/--/--」", (await btnOf(".js-td").textContent()) === "--/--/--");
  await closeSheet();
  t.check("目標日：何も変えずに閉じる → 聞かれない", (await sheets()) === 0 && (await goal()) === null);
  await openG();
  await btnOf(".js-td").click(); await wait(250);
  t.check("目標日：年月日のドラムが出る", await page.locator(".note-pop .note-wheel").count() === 3);
  await spin([2027, 3, 31]);
  await coverClose();
  await closeSheet();
  t.check("目標日：回して閉じる → 保存", (await goal()) === "2027-03-31", String(await goal()));
  await openG();
  await page.locator(`${S} .js-td-clear`).click(); await wait(200);
  await closeSheet();
  t.check("目標日：× で外して閉じる → 保存", (await goal()) === null, String(await goal()));

  /* ---- 用事の「日付」 ---- */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await wait(400);
  const tid = await page.evaluate(() => KN.store.addTodo({ title: "日付の試し", due: "2026-10-07" }).id);
  await page.evaluate((id) => KN.screens.todo.open(id), tid);
  await page.waitForSelector(S); await wait(400);
  await page.locator(`${S} .js-row-due`).click(); await wait(300);
  /* RS（11月12日）：日付の行から札と暦の一つの小窓（今日・明日・明後日・なし＋月の暦）。小窓は重ならず、説明の一言も無い。 */
  const dp = await page.evaluate(() => {
    const pops = [...document.querySelectorAll(".note-pop.is-open")];
    const p = pops[pops.length - 1];
    return { n: pops.length, cal: !!p && p.matches(".is-cal"), chips: p ? [...p.querySelectorAll(".pop-cal-chips .chip")].map((c) => c.textContent.trim()) : [],
      days: p ? p.querySelectorAll(".pop-cal-day").length : 0, hint: !!document.querySelector(".js-due-hint, .js-notify-on") };
  });
  t.check("用事：日付は札と暦の一つの小窓（今日・明日・明後日・なし）", dp.n === 1 && dp.cal && dp.chips.join() === "今日,明日,明後日,なし" && dp.days >= 28 && !dp.hint, JSON.stringify(dp));
  await page.locator('.note-pop.is-cal .pop-cal-day[data-day="2026-10-20"]').click();   // 暦は用事の日の月（10月）で開く
  await wait(300);
  t.check("用事：暦で選ぶと小窓が閉じる", await page.locator(".note-pop.is-open").count() === 0);
  t.check("用事：札の行がその日になる", (await page.locator(`${S} .js-row-due .d-label`).textContent()).includes("10月20日"));
  await page.locator(`${S} .js-save`).last().click(); await wait(500);
  const td = await page.evaluate((id) => KN.store.getTodo(id).due, tid);
  t.check("用事：保存すると その日", td === "2026-10-20", td);
  /* 札を押して、保存を押さずに閉じても残る（前は日付だけ変えて閉じると黙って捨てた） */
  await page.evaluate((id) => KN.screens.todo.open(id), tid);
  await page.waitForSelector(S); await wait(400);
  await page.locator(`${S} .js-row-due`).click(); await wait(300);
  await page.evaluate(() => [...document.querySelectorAll(".note-pop.is-cal .chip")].find((c) => c.textContent.trim() === "明日").click());
  await wait(500);
  await page.keyboard.press("Escape"); await wait(700);
  const tm = await page.evaluate((id) => [KN.store.getTodo(id).due, (() => { const d = new Date(); d.setDate(d.getDate() + 1); return KN.util.dayKey(d); })()], tid);
  t.check("用事：札（明日）で決めて閉じる → 保存", tm[0] === tm[1], JSON.stringify(tm));

  /* ---- 空へ戻す（data-clear） ---- */
  await page.evaluate(() => KN.app.showScreen("diet"));
  await wait(300);
  await openW();
  await btnOf(".js-time").click(); await wait(250);
  t.check("「なし」の口がある", await page.locator(".note-pop .when-none").count() === 1);
  t.check("「なし」と「OK」が一列", await page.locator(".note-pop .when-foot > .when-none + .when-ok").count() === 1);
  await page.locator(".note-pop .when-none").click(); await wait(250);
  t.check("「なし」で空は「--:--」", (await btnOf(".js-time").textContent()) === "--:--");
  await closeSheet();
  w = JSON.parse(await weight());
  t.check("体重：時刻を外して閉じる → 保存（時刻なし）", w.time == null, JSON.stringify(w));

  /* ---- OK で決まる・寄せが消えても行の途中で止まらない（2026年10月8日） ---- */
  await openW();
  await btnOf(".js-time").click(); await wait(250);
  /* iPhone で寄せ（smooth）が scroll を出さずに消えたのと同じ形：scrollTo を効かなくして、行の途中へ。 */
  const stuck = await page.evaluate(async () => {
    const el = [...document.querySelectorAll(".note-pop")].pop().querySelectorAll(".note-wheel")[1];
    el.scrollTo = () => {};
    el.scrollTop = KN.gesture.WHEEL_ROW * 20.4;
    await new Promise((r) => setTimeout(r, 800));
    return el.scrollTop / KN.gesture.WHEEL_ROW;
  });
  t.check("寄せが消えても行に戻る", stuck === 20, String(stuck));
  /* 指で回すと行をまたぐたびに音（音の口は偽物に差しかえて数える）。消音スイッチに従う ambient。 */
  const ticks = await page.evaluate(async () => {
    let n = 0;
    class FakeCtx {
      constructor() { this.state = "running"; this.sampleRate = 44100; this.destination = {}; }
      resume() {}
      createBuffer(c, len) { const d = new Float32Array(len); return { getChannelData: () => d }; }
      createGain() { return { gain: {}, connect: (x) => x }; }
      createBufferSource() { n++; return { connect: (g) => g, start() {} }; }
    }
    window.AudioContext = FakeCtx;
    const el = [...document.querySelectorAll(".note-pop")].pop().querySelectorAll(".note-wheel")[0];
    const touch = (type) => {
      const r = el.getBoundingClientRect();
      const p = new Touch({ identifier: 1, target: el, clientX: r.left + 10, clientY: r.top + 100 });
      el.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === "touchend" ? [] : [p], changedTouches: [p] }));
    };
    touch("touchstart");
    for (let k = 1; k <= 3; k++) {
      el.scrollTop = el.scrollTop + KN.gesture.WHEEL_ROW;
      await new Promise((r) => setTimeout(r, 60));
    }
    touch("touchend");
    await new Promise((r) => setTimeout(r, 300));
    return n;
  });
  t.check("指で三行回すと音が三つ", ticks === 3, String(ticks));
  await spin([8, 45]);
  await page.locator(".note-pop .when-ok").click(); await wait(250);
  t.check("OK で小窓が閉じ、時刻が決まる", (await page.locator(".note-pop.is-open").count()) === 0 && (await btnOf(".js-time").textContent()) === "8:45");
  await closeSheet();
  w = JSON.parse(await weight());
  t.check("体重：OK で決めた時刻が保存", w.time === "08:45", JSON.stringify(w));

  /* 当たりは 44px、字は欄の中の span（redesign 11節。欄に overflow を置くと当たりも切れる）。 */
  await page.evaluate(() => KN.screens.diet.openDrinkSheet(KN.util.todayKey()));
  await page.waitForTimeout(700);
  const hb = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .when-btn")].map((b) => ({
    hit: parseFloat(getComputedStyle(b, "::after").height), clip: getComputedStyle(b).overflow, span: !!b.querySelector(":scope > span") })));
  t.check("欄の当たりは 44px 以上・字は中の span", hb.length && hb.every((x) => x.hit >= 44 && x.clip === "visible" && x.span), JSON.stringify(hb));

  /* 点検27：体重は全角でも読む（「６３．５」→ 63.5・「６３０」→ 63.0）。 */
  const wide = [];
  for (const v of ["６３．５", "６３０"]) {
    await page.evaluate(() => KN.screens.diet.openWeightSheet(null, "2026-01-05"));
    await page.waitForSelector(`${S} .js-kg`);
    await page.evaluate((v) => { const i = document.querySelector(".sheet.is-open .js-kg"); i.value = v; }, v);
    await page.locator(`${S} .js-save`).last().click(); await page.waitForTimeout(500);
    wide.push(await page.evaluate(() => (KN.store.get().diet.weights.find((w) => w.day === "2026-01-05") || {}).kg));
    await page.evaluate(() => KN.store.update((s) => { s.diet.weights = s.diet.weights.filter((w) => w.day !== "2026-01-05"); }));
  }
  t.check("点検27：体重は全角の「６３．５」「６３０」も読む", wide[0] === 63.5 && wide[1] === 63, JSON.stringify(wide));
  t.check("エラーが出ない", !errors.length, errors.join("\n"));
  await browser.close();
  t.done();
})();
