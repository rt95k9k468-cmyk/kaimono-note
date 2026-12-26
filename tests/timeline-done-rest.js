/* 今日の紙の並びと送り（docs/todo-timeline.md）。時計を 16:53 に止める。
   - 並びは 一日の帯（選んだときだけ）→ 済ませた印 → 板 → 日付なし。入ると紙の頭から（帯を出さない・下・上の三つ）
   - 板の用事を済ませると、板の頭も印の丈も動かず、印が一つ増える
   - 印を開いた行で ✓ を外すと板へ帰る。送りは動かない。席を離れて戻ると畳んである
   - 週 → 今日 と戻っても紙の頭から。自分で送った所は、すぐ戻れば同じ場所・3分たてば頭から
   - 前日までのやることは板の中、時刻のある用事のあと・今日の時刻なしの前
   - 今日の記録（起床・体重・食事・日記）と「1日の終わりを…過ぎます」は出さない

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/timeline-done-rest.js */
const { open, checker, toShop } = require("./lib");

const DAY = "2026-10-28";

(async () => {
  const c = checker("timeline-done-rest");
  const { browser, page, errors } = await open({ viewport: { width: 390, height: 700 },   // 低い画面で（送りを確かめるだけの長さが要る）
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 28, 16, 53)); },
  });
  const ids = await page.evaluate((day) => {
    const s = KN.store;
    const at = (h, m) => new Date(2026, 9, 28, h, m).toISOString();
    const done = (t, h, m) => { s.update((st) => { const x = st.todos.find((y) => y.id === t.id); x.done = true; x.doneAt = at(h, m); }); return t.id; };
    const out = {
      a: done(s.addTodo({ title: "朝の支度", due: day, time: "08:30", minutes: 30 }), 9, 8),
      b: done(s.addTodo({ title: "見学", due: day, time: "10:30", minutes: 45 }), 11, 15),
      c: done(s.addTodo({ title: "下ごしらえ", due: day, minutes: 10 }), 12, 12),
      d: done(s.addTodo({ title: "洗濯", due: day, time: "13:17", minutes: 60 }), 14, 17),
      e: s.addTodo({ title: "片づけ", due: day, time: "17:00", minutes: 30 }).id,
      f: s.addTodo({ title: "夕ごはん", due: day, time: "19:00", minutes: 60 }).id,
      g: s.addTodo({ title: "ゴミ出し", due: day, time: "21:00", minutes: 30 }).id,
    };
    ["本棚の整理", "冬服を出す", "写真の整理"].forEach((t) => s.addTodo({ title: t }));
    return out;
  }, DAY);

  /** ほかの席から入り直す（onEnter → toNow）。 */
  const enter = async () => {
    await toShop(page);
    await page.waitForFunction(() => document.querySelector("#screen-list.is-active"), null, { timeout: 5000 });
    await page.click('.tab[data-tab="todo"]');
    await page.waitForFunction(() => !document.querySelector(".screen.is-m-arrive"), null, { timeout: 5000 });
    await page.waitForTimeout(400);
  };
  /* 測る：面の名の下のきわと、印・板・帯・前日までの升の上下（画面の y）。 */
  const read = () => page.evaluate(() => {
    const scr = document.querySelector("#screen-todo");
    const sc = KN.app.scrollerOf(scr);
    const box = (sel) => { const e = scr.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
    return {
      top: sc.scrollTop, band: box(".wk-faces").bottom,
      marks: box(".tl-marks"), list: box(".tl-list"), road: box(".day-strip"), prev: box(".tl-row.is-prev"),
      n: scr.querySelectorAll(".tl-mark").length, rows: scr.querySelectorAll(".tl-done-row").length,
      titles: [...scr.querySelectorAll(".tl-list > li")].map((x) => (x.matches(".tl-now") ? "―" : x.matches(".tl-free") ? "空" : (x.querySelector(".item-name") || {}).textContent)).join(" "),
      order: [...scr.querySelector(".day-slide").children]
        .map((x) => ["todo-day", "tk-side"].find((k) => x.classList.contains(k)) || "?").join(">"),
    };
  });
  const near = (a, b, tol = 1.5) => a != null && b != null && Math.abs(a - b) <= tol;
  /* 行の滑り（FLIP）が終わるまで——終わると行の style の transition が空に戻る（ui.js の flipRows）。 */
  const still = () => page.waitForFunction(() => ![...document.querySelectorAll("#screen-todo :is(.tl-row, .tl-mark, .tl-done-row)")]
    .some((el) => el.style.transition || el.style.transform), null, { timeout: 5000 });

  /* ---- 道を出さない ---- */
  await enter();
  let r = await read();
  c.check("並びは 印 → 板 → 日付なし。帯は選ばなければ出ない", r.order === "todo-day>tk-side" && r.n === 4 && !r.rows && !r.road && near(r.marks.bottom, r.list.top) && r.marks.bottom - r.marks.top <= 46, JSON.stringify(r));
  c.check("入ると紙の頭から（印が面の名のすぐ下）", r.top === 0 && near(r.marks.top, r.band), JSON.stringify(r));

  /* 自分で送ってから離れ、すぐ戻れば同じ場所。3分たてば「いま」から（docs/todo-timeline.md）。 */
  const sendTo = (y) => page.evaluate((v) => { const sc = KN.app.scrollerOf(document.querySelector("#screen-todo")); sc.scrollTop = v; return sc.scrollTop; }, y);
  const at = await sendTo(180);
  await page.waitForTimeout(200);
  await enter();
  c.check("自分で送ってから席を離れ、すぐ戻ると同じ場所", at > 60 && near((await read()).top, at, 2), `${at} → ${(await read()).top}`);
  await page.evaluate(() => { const n = Date.now; let late = 0; Date.now = () => n() + late; window.__late = (v) => { late = v; }; });
  await toShop(page);
  await page.evaluate(() => window.__late(4 * 60 * 1000));
  await enter();
  c.check("3分を過ぎて戻ると「いま」から", (await read()).top === 0, String((await read()).top));
  await page.evaluate(() => window.__late(0));

  const was = r;
  await page.click(`#screen-todo .tl-list > .tl-row[data-todo-id="${ids.e}"] button.check`);
  await page.waitForFunction((id) => !!document.querySelector(`#screen-todo .tl-mark[data-flip="${id}"]`), ids.e, { timeout: 5000 });
  await still();
  r = await read();
  c.check("済ませても板の頭は動かず、印が一つ増える", r.n === was.n + 1 && near(r.list.top, was.list.top) && r.top === 0, JSON.stringify({ was, r }));

  await page.click("#screen-todo .tl-marks");
  await page.waitForSelector("#screen-todo .tl-done-row", { timeout: 5000 });
  await sendTo(60);
  await page.waitForTimeout(300);
  const top0 = (await read()).top;
  await page.click(`#screen-todo .tl-done-row[data-todo-id="${ids.c}"] button.check`);
  await page.waitForFunction((id) => !!document.querySelector(`#screen-todo .tl-list > .tl-row[data-todo-id="${id}"]`), ids.c, { timeout: 5000 });
  await still();
  r = await read();
  c.check("開いた行の ✓ を外すと板へ帰り、送りは動かない", near(r.top, top0, 2) && r.rows === 4 && r.n === 4, JSON.stringify({ top0, r }));
  await enter();
  r = await read();
  c.check("席を離れて戻ると、開いた一覧は畳んであり、紙の頭から", !r.rows && r.n === 4 && r.top === 0, JSON.stringify(r));

  await page.click('#screen-todo .wk-faces .seg-btn[data-face="week"]');
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .day-slide.wk"), null, { timeout: 5000 });
  await page.click('#screen-todo .wk-faces .seg-btn[data-face="today"]');
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .day-slide .tl-marks"), null, { timeout: 5000 });
  await page.waitForTimeout(400);
  r = await read();
  c.check("週から今日へ戻ると紙の頭から", r.top === 0, JSON.stringify(r));

  /* ---- 道が下 ---- */
  await page.evaluate(() => KN.store.update((st) => { st.settings.todoRoad = true; st.settings.todoRoadAt = "below"; }));
  await enter();
  r = await read();
  c.check("道が下：帯は板の下、入ると紙の頭から", !!r.road && r.road.top > r.list.top && r.top === 0, JSON.stringify(r));

  /* ---- 道が上 ---- */
  await page.evaluate(() => KN.store.update((st) => { delete st.settings.todoRoadAt; }));
  await enter();
  r = await read();
  c.check("道が上：帯が「今日｜週｜月」のすぐ下", !!r.road && r.road.top < r.list.top && r.top === 0 && r.road.top - r.band < 24, JSON.stringify(r));

  /* ---- 前日までのやること ---- */
  await page.evaluate(() => KN.store.update((st) => { delete st.settings.todoRoad; }));
  await page.evaluate(() => KN.store.addTodo({ title: "書類を出す", due: "2026-10-27", minutes: 15 }));
  await enter();
  r = await read();
  c.check("前日までのやることは、時刻のある用事のあと・今日の時刻なしの前", r.titles === "夕ごはん ゴミ出し 書類を出す 下ごしらえ 空" && !!r.prev && r.top === 0, JSON.stringify(r));

  /* ---- 今日の記録は席1 の今日の頁へ。ここには出さず、紙の頭から始まる。一日の終わりを過ぎても、頭に一言を出さない ---- */
  await page.evaluate((day) => { const s = KN.store, W = KN.diaryPosts.TAG;
    s.setDayLog(day, { wake: "07:10", memo: `08:20${W}\n朝の字\n\n13:05${W}\n昼の字` });
    s.addWeight({ day, time: "07:00", kg: 60 });
    s.addMeal({ day, time: null, slot: "lunch", items: [], memo: "おでん" });
    s.addTodo({ title: "夜ふかし", due: day, time: "22:30", minutes: 120 }); }, DAY);
  await enter();
  r = await read();
  const text = await page.evaluate(() => document.querySelector("#screen-todo .day-slide").innerText);
  c.check("記録の行も「過ぎます」も出さず、紙の頭から", r.top === 0 && r.order === "todo-day>tk-side" && /夜ふかし/.test(text) && !/起床|体重|おでん|日記|朝の字|過ぎます/.test(text), JSON.stringify([r.order, r.top, (text.match(/起床|体重|おでん|日記|朝の字|過ぎます/g) || []).join()]));

  c.check("ページのエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  c.done();
})();
