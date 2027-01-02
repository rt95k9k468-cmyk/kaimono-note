/* 今日の用事をみな済ませた日（docs/todo-timeline.md「済ませたもの」）。
   板は空にせず、いまの所に一枚（screen-todo.js の restRow・.tl-rest）。時計を 22:20 に止める。
   - 題「すべて完了しました」と時間帯の絵・ひとこと（夜は月「おやすみなさい」）。数（件数・割合）は出さない
   - いまの駒（時刻と筆）は一枚の中、題のすぐ上
   - 昼は日「あとは、ごゆっくり」、夕方は日の入り「おつかれさまでした」（時計を替えて入り直す）
   - 開いただけでは咲かない。印を開いて一件戻すと一枚は消えて升が戻り、その升を済ませると一枚が咲く（is-fresh）・輪が一度
   - 日付なしの用事をここへ運ぶと、物差しの札が言う時刻で今日に入り、一枚は消える
   - ほかの日（昨日）をみな済ませていても札は出ない。やめた（archived）だけの日も出ない

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/timeline-all-done.js */
const { open, checker, toShop } = require("./lib");

const DAY = "2026-10-28";

(async () => {
  const c = checker("timeline-all-done");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 28, 22, 20)); },
  });
  const ids = await page.evaluate((day) => {
    const s = KN.store;
    const done = (t, d, h, m) => {
      s.update((st) => { const x = st.todos.find((y) => y.id === t.id); x.done = true; x.doneAt = new Date(2026, 9, d, h, m).toISOString(); });
      return t.id;
    };
    return {
      a: done(s.addTodo({ title: "見学", due: day, time: "10:30", minutes: 45 }), 28, 11, 15),
      b: done(s.addTodo({ title: "洗濯", due: day, time: "13:17", minutes: 60 }), 28, 14, 17),
      c: done(s.addTodo({ title: "ゴミ出し", due: day, minutes: 10 }), 28, 20, 4),
      y: done(s.addTodo({ title: "昨日の用事", due: "2026-10-27", time: "09:00", minutes: 30 }), 27, 9, 20),
      s: s.addTodo({ title: "本棚の整理" }).id,
    };
  }, DAY);

  /** ほかの席から入り直す（組み直し）。 */
  const enter = async () => {
    await toShop(page);
    await page.waitForFunction(() => document.querySelector("#screen-list.is-active"), null, { timeout: 5000 });
    await page.click('.tab[data-tab="todo"]');
    await page.waitForFunction(() => !document.querySelector(".screen.is-m-arrive"), null, { timeout: 5000 });
    await page.waitForTimeout(300);
  };
  const read = () => page.evaluate(() => {
    const scr = document.querySelector("#screen-todo");
    const slide = scr.querySelector(".day-slide:not(.is-peek)");
    const list = slide.querySelector(".todo-day .tl-list");
    const rest = list && list.querySelector(":scope > .tl-rest");
    const art = rest && rest.querySelector(".tl-rest-art svg");
    return {
      rest: !!rest, fresh: !!(rest && rest.classList.contains("is-fresh")), tl: !!slide.querySelector(".todo-day > .tl.is-rest"),
      title: rest ? rest.querySelector(".tl-rest-title").textContent.trim() : "",
      say: rest ? rest.querySelector(".tl-rest-say").textContent.trim() : "",
      art: art ? art.dataset.ico : "",
      digits: rest ? /[0-9０-９]/.test(rest.textContent) : null,
      pen: !!scr.querySelector(".wk-pen"), free: !!slide.querySelector(".tl-free"),
      rows: list ? list.querySelectorAll(":scope > .tl-row").length : 0,
      done: slide.querySelectorAll(".tl-marks > .tl-mark").length,
    };
  });

  await enter();
  let r = await read();
  c.check("みな済ませたら、板に一枚（まだの升は無い。済ませた三つは印）", r.rest && r.tl && !r.rows && r.done === 3, JSON.stringify(r));
  c.check("札は「ぜんぶ済みました」と、夜は月「おやすみなさい」。数は出さない",
    r.title === "すべて完了しました" && r.say === "おやすみなさい" && r.art === "moon" && r.digits === false, JSON.stringify(r));
  c.check("いまの時刻も空きも言わない。札の行に日記の筆は無い", r.digits === false && !r.free && !r.pen, JSON.stringify(r));
  c.check("開いただけでは咲かない（咲くのは arrive）", !r.fresh, JSON.stringify(r));

  /* 時間帯のひとこと：昼・夕方。 */
  await page.clock.setFixedTime(new Date(2026, 9, 28, 14, 5));
  await enter();
  r = await read();
  c.check("昼は日「あとはごゆっくり」", r.rest && r.say === "あとはごゆっくり" && r.art === "sun", JSON.stringify(r));
  await page.clock.setFixedTime(new Date(2026, 9, 28, 18, 40));
  await enter();
  r = await read();
  c.check("夕方は日の入り「おつかれさまでした」", r.rest && r.say === "おつかれさまでした" && r.art === "sunrise", JSON.stringify(r));
  await page.clock.setFixedTime(new Date(2026, 9, 28, 22, 20));
  await enter();

  /* 「仕事」で絞った姿は、済ませた印も「すべて完了」も仕事だけで見る。 */
  const work = async () => { await page.click("#screen-todo .wk-work"); await page.waitForTimeout(350); return read(); };
  r = await work();
  c.check("仕事の無い日に「仕事」で絞っても、印も一枚も出ない", !r.rest && !r.done, JSON.stringify(r));
  r = await work();
  c.check("絞りを解けば元どおり（咲かない）", r.rest && r.done === 3 && !r.fresh, JSON.stringify(r));

  /* 印を開いて一件戻す → 一枚は消えて升が戻る。その升を済ませる → 一枚が咲いて、輪が一度。 */
  await page.click("#screen-todo .tl-marks");
  await page.waitForSelector("#screen-todo .tl-done-row", { timeout: 5000 });
  await page.click(`#screen-todo .tl-done-row[data-todo-id="${ids.c}"] button.check`);
  await page.waitForFunction((id) => !!document.querySelector(`#screen-todo .tl-list > .tl-row[data-todo-id="${id}"]`), ids.c, { timeout: 5000 });
  r = await read();
  c.check("一件戻すと一枚は消え、板にまだの升", !r.rest && r.rows === 1 && !r.tl, JSON.stringify(r));
  await page.evaluate((id) => KN.store.update((s) => { s.todos.find((t) => t.id === id).side = "work"; }), ids.a);
  r = await work();
  c.check("まだのものが仕事でなければ、仕事はみな済み。絞っただけでは咲かない", r.rest && r.done === 1 && !r.fresh, JSON.stringify(r));
  r = await work();
  c.check("解けば、まだの升が戻る", !r.rest && r.rows === 1, JSON.stringify(r));
  await page.evaluate(() => { window.__burst = 0; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains("kn-burst")) window.__burst++; }))).observe(document.body, { childList: true }); });
  await page.click(`#screen-todo .tl-list > .tl-row[data-todo-id="${ids.c}"] button.check`);
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .tl-list > .tl-rest"), null, { timeout: 5000 });
  r = await read();
  const before = await page.evaluate(() => window.__burst);
  await page.waitForFunction((n) => window.__burst > n, before, { timeout: 3000 }).catch(() => {});
  const after = await page.evaluate(() => window.__burst);
  c.check("最後の一件を済ませると札が咲き（is-fresh）、絵から輪が一度", r.rest && r.fresh && after > before, JSON.stringify({ r, before, after }));

  /* 日付なしの用事をここへ運ぶ → 物差しの札が言う時刻で今日に入り、一枚は消える。 */
  const g = await page.evaluate((id) => {
    const row = document.querySelector(`#screen-todo .tl-someday-sec .tl-row[data-todo-id="${id}"] .tl-open`);
    row.scrollIntoView({ block: "center" });
    const b = row.getBoundingClientRect(), r = document.querySelector("#screen-todo .day-slide:not(.is-peek) .tl-rest").getBoundingClientRect();
    return { x: b.left + 40, y: b.top + b.height / 2, tx: r.left + 200, ty: Math.max(r.top + r.height / 2, 260) };
  }, ids.s);
  await page.mouse.move(g.x, g.y);
  await page.mouse.down();
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .tl-row.is-lifted"), null, { timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(60);
  for (let k = 1; k <= 8; k++) {
    await page.mouse.move(g.tx, g.y + (g.ty - g.y) * k / 8);
    await page.waitForTimeout(30);
  }
  const aim = await page.evaluate(() => { const f = document.querySelector(".tl-rule .is-up > .tl-rule-flag"); return f ? f.textContent : ""; });
  await page.mouse.up();
  await page.waitForTimeout(700);
  const moved = await page.evaluate((id) => { const t = KN.store.getTodo(id); return { due: t.due, time: t.time }; }, ids.s);
  r = await read();
  c.check("日付なしの用事を運ぶと、物差しの札が言う時刻で今日に入り、一枚は消える",
    moved.due === DAY && /^\d{1,2}:\d\d$/.test(aim) && moved.time === aim.padStart(5, "0") && !r.rest && r.rows === 1, JSON.stringify({ moved, aim, r }));

  /* やめた（archived）だけの日は札を出さない。 */
  await page.evaluate((day) => KN.store.update((st) => st.todos.forEach((x) => {
    if (x.due === day) { x.done = false; x.doneAt = null; x.archived = true; }
  })), DAY);
  await page.waitForTimeout(400);
  r = await read();
  c.check("やめただけの日は札を出さない", !r.rest, JSON.stringify(r));

  /* ほかの日（昨日）をみな済ませていても、札は出ない（済ませたものは板の中）。 */
  await page.evaluate(() => { KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop = 0; });
  await page.click('#head .cal-day[data-day="2026-10-27"]');
  await page.waitForFunction(() => document.querySelector('#screen-todo .todo-day[data-day="2026-10-27"]'), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const past = await page.evaluate((id) => ({
    rest: !!document.querySelector("#screen-todo .day-slide:not(.is-peek) .tl-rest"),
    card: !!document.querySelector(`#screen-todo .tl-list > .tl-row.is-done[data-todo-id="${id}"]`),
  }), ids.y);
  c.check("昨日をみな済ませていても札は出ない（済ませたものは板の中）", !past.rest && past.card, JSON.stringify(past));

  c.check("ページのエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  c.done();
})();
