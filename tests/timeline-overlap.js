/* 時刻を決めた用事どうしの重なり（docs/todo-timeline.md の「重なり」）。
   - 20:00〜22:00 の「夜のルーティン」（毎晩）の途中、20:55 に「テスト」。重なりは列が言う：始まりの早いルーティンが左、
     テストが右。始まりと終わりは横の線にそろう（テストの頭はルーティンの頭より下、尻は上）。
   - 時刻の字は左の列へ、始まりの線の高さに。同じ時刻は一度だけ。いまの駒は最中の一件（最後に始まったもの）の時刻のすぐ下
   - 4件重なると3列まで、あふれた用事は「＋n」にまとまり、押すと一覧の紙。
   `SHOTS=<置き場>` で撮る。 */
const { open, checker } = require("./lib");

const DAY = "2026-09-29";

(async () => {
  const c = checker("timeline-overlap");
  const { browser, page, errors } = await open({
    before: async (ctx, p) => { await p.clock.setFixedTime(new Date(2026, 8, 29, 20, 57)); },
  });

  /* 立ち上げは tasks（2026年10月3日〜）。この試験は daily から やること へ来る道で
     書いたので、その道のままにする。 */
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(400);
  await page.evaluate((day) => {
    const s = KN.store;
    s.addTodo({ title: "夜のルーティン", due: day, part: "dusk", repeat: "daily",
                time: "20:00", minutes: 120 });
    s.addTodo({ title: "テスト", due: day, time: "20:55" });
  }, DAY);
  await page.click('.tab[data-tab="todo"]');
  /* 開いた拍は過ぎたぶんの色が上から流れる（U16）。着いてから読む。 */
  await page.waitForFunction(() => !document.querySelector(".screen.is-m-arrive"), null, { timeout: 5000 });

  const read = () => page.evaluate(() => {
    const list = document.querySelector("#screen-todo .day-slide:not(.is-peek) .tl-list");
    const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, r: r.right, y: r.top, b: r.bottom }; };
    return {
      now: !!list.querySelector(":scope > .tl-now"),
      rows: [...list.querySelectorAll(".tl-pack .tl-row")].map((li) => ({
        title: li.querySelector(".item-name").textContent, ...box(li), live: li.classList.contains("is-live"), past: li.classList.contains("is-past"),
        weight: getComputedStyle(li.querySelector(".item-name")).fontWeight, nameX: box(li.querySelector(".item-name")).x, check: box(li.querySelector(".check")),
        time: (() => { const t = li.querySelector(".tl-item > .tl-time"); return getComputedStyle(t).opacity === "0" ? null : { ...box(t), text: t.textContent }; })(),
        chip: li.querySelector(".tl-chip") ? { ...box(li.querySelector(".tl-chip")), text: li.querySelector(".tl-chip").textContent.trim() } : null,
        more: (li.querySelector(".tl-more") || {}).textContent || "",
      })),
    };
  });
  let r = await read();
  const find = (w) => r.rows.find((x) => x.title.includes(w)) || {};
  const night = find("夜のルーティン"), test = find("テスト");

  c.check("重なった二件は2列：ルーティンが左、テストが右", r.rows.length === 2 && night.r <= test.x + 0.5, JSON.stringify(r.rows));
  c.check("二つの列は同じ幅", Math.abs((night.r - night.x) - (test.r - test.x)) < 1, JSON.stringify([night, test]));
  c.check("あとに始まるものは頭が下、先に終わるものは尻が上", test.y - night.y >= 20 && night.b - test.b >= 20, JSON.stringify([night, test]));
  c.check("最中は、最後に始まった一件だけ（太い題・駒）。先の一件は灰にしない", test.live && test.weight === "700" && test.chip.text === "20:57" && !night.live && !night.past && night.weight === "400" && !r.now, JSON.stringify(r));
  const left = [night.time, test.time, test.chip];
  c.check("時刻の字と駒は左の列に縦に並び、重ならない", left.every((x) => x && x.r <= night.nameX) && left.every((x, i) => !i || x.y >= left[i - 1].b - 0.5), JSON.stringify(left));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/overlap.png` });

  /* 4件目からは「＋n」。 */
  await page.evaluate((day) => {
    const s = KN.store;
    /* 列は本当の時間の重なりで数えるので、テストと同じ 20:55 に二件。 */
    s.addTodo({ title: "電話", due: day, time: "20:55", minutes: 30 });
    s.addTodo({ title: "風呂", due: day, time: "20:55", minutes: 30 });
  }, DAY);
  await page.waitForFunction(() => document.querySelectorAll("#screen-todo .tl-pack .tl-row").length === 3
    && document.querySelector("#screen-todo .tl-more"), null, { timeout: 5000 });
  r = await read();
  const xs = [...new Set(r.rows.map((x) => Math.round(x.x)))].sort((a, b) => a - b);
  c.check("列は3まで（三件が三つの列に）", r.rows.length === 3 && xs.length === 3, JSON.stringify(r.rows));
  c.check("同じ時刻の字は一度だけ", r.rows.filter((x) => x.time).map((x) => x.time.text).sort().join() === "20:00,20:55", JSON.stringify(r.rows.map((x) => x.time)));
  const more = r.rows.find((x) => x.more);
  c.check("あふれた一件は、3列目の「＋1」", more && Math.round(more.x) === xs[2] && more.more.trim() === "＋1", JSON.stringify(r.rows));
  await page.evaluate(() => KN.store.addTodo({ title: "ふつうの行", due: KN.util.todayKey() }));
  await page.waitForTimeout(400);
  const ends = await page.evaluate(() => { const x = (e) => Math.round(e.getBoundingClientRect().right); return [Math.max(...[...document.querySelectorAll("#screen-todo .tl-pack .check")].map(x)), x(document.querySelector("#screen-todo .tl-list > .tl-row .check"))]; });
  c.check("いちばん右の丸は、ほかの行の丸とそろう", Math.abs(ends[0] - ends[1]) <= 1, JSON.stringify(ends));
  await page.click("#screen-todo .tl-more");
  await page.waitForSelector(".sheet.is-open .tl-more-row", { timeout: 5000 });
  const listed = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .tl-more-row .item-name")].map((x) => x.textContent));
  c.check("「＋n」を押すと、入りきらなかった用事の一覧の紙", listed.length === 1 && !r.rows.some((x) => x.title.includes(listed[0])),
    JSON.stringify({ listed, rows: r.rows.map((x) => x.title.trim()) }));

  /* 中身があふれても題の頭は欠けない（2026年11月26日：二列の 30分の用事に手順・メモを付けると、真ん中寄せのまま題の頭が上で切れた）。
     日付なしの行の URL の題も箱の外へ出ない。 */
  await page.keyboard.press("Escape");
  const LONG = "とても長い題の用事でどこまでも続いていく名前", URL = "https://example.com/very/long/path/that/never/breaks/index.html?q=aaaaaaaaaaaa";
  await page.evaluate(([day, L, U]) => {
    const s = KN.store;
    s.addTodo({ title: L, due: day, time: "10:00", minutes: 30, subs: [{ title: "a" }] });
    s.addTodo({ title: U, due: day, time: "10:00", minutes: 30, subs: [{ title: "a" }] });
    s.addTodo({ title: L + L, due: day, time: "13:00", minutes: 30, subs: [{ title: "a" }], memo: "メモ" });
    s.addTodo({ title: U });
  }, [DAY, LONG, URL]);
  await page.waitForTimeout(600);
  const fit = await page.evaluate(() => {
    const cards = [...document.querySelectorAll("#screen-todo .tl-list .tl-row > .tl-item")].filter((it) => /とても長い|example/.test(it.textContent));
    const cut = cards.map((it) => { const r = it.getBoundingClientRect(), n = it.querySelector(".item-name").getBoundingClientRect(); return n.top < r.top - 1 ? `${it.textContent.slice(0, 8)} ${Math.round(n.top - r.top)}` : ""; }).filter(Boolean);
    const any = document.querySelector("#screen-todo .tl-any"), name = [...document.querySelectorAll("#screen-todo .tl-any .item-name")].find((x) => /example/.test(x.textContent));
    return { n: cards.length, cut, out: name && any ? Math.round(name.getBoundingClientRect().right - any.getBoundingClientRect().right) : null };
  });
  c.check("一列でも二列でも題の頭が欠けない（手順・メモ付き）", fit.n === 3 && !fit.cut.length, JSON.stringify(fit));
  c.check("日付なしの URL の題は箱の中で折れる", fit.out !== null && fit.out <= 0, JSON.stringify(fit));

  /* 重なりの中の手順は、列に押しこまず下へ頁の幅で開く（丸の柱はどの行とも同じ）。 */
  const packOf = () => page.evaluate((L) => {
    const li = [...document.querySelectorAll("#screen-todo .tl-pack")].find((x) => x.textContent.includes(L)), ol = li.querySelector(":scope > .tl-subs");
    const mid = (e) => { const r = e.getBoundingClientRect(); return Math.round(r.left + r.width / 2); }, wide = (e) => Math.round(e.getBoundingClientRect().width);
    return { lanes: Math.round(li.firstElementChild.getBoundingClientRect().height), of: ol && ol.firstElementChild.textContent, x: ol && mid(ol.querySelector(".check")),
      full: ol && wide(ol) === wide(li.closest(".tl-list")), col: mid(document.querySelector("#screen-todo .tl-list > .tl-row > .tl-item > .check")) };
  }, LONG);
  const p0 = await packOf();
  await page.click(`#screen-todo .tl-pack .tl-row:has-text("${LONG}") .tl-subs-chip`);
  await page.waitForTimeout(500);
  const p1 = await packOf();
  c.check("重なりの中の手順は、重なりの下へ頁の幅で開く（列の丈は変わらず、丸はほかの行と同じ柱、頭に用事の題）",
    !p0.of && p1.of === LONG && p1.full && p1.lanes === p0.lanes && p1.x === p1.col, JSON.stringify([p0, p1]));

  c.check("エラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  c.done();
})();
