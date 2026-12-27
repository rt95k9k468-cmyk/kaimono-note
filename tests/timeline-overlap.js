/* 時刻を決めた用事どうしの重なりと、長い題（docs/todo-timeline.md の「升」「物差し」）。
   - 20:00〜22:00 の「夜のルーティン」（毎晩）の途中、20:55 に「テスト」。板では重なりを言わず、升がそれぞれ立つ：最中は最後に始まった一件だけ、
     先に始まってまだ続く一件は灰にしない
   - 運ぶと開く物差しでは、重なる塊が列に分かれる（始まりの早いものが左・同じ幅・高さは時刻と長さ）
   - 長い題・URL の題も升の外へ出ず、上も切れない。開いた手順は、升の下に板の幅で、頭に用事の題。升と 2px の枠でひと続き（中も升の地）。開くのは一つ・頭を押すと閉じる
   `SHOTS=<置き場>` で撮る。 */
const { open, checker } = require("./lib");

const DAY = "2026-09-29";

(async () => {
  const c = checker("timeline-overlap");
  const { browser, page, errors } = await open({
    before: async (ctx, p) => { await p.clock.setFixedTime(new Date(2026, 8, 29, 20, 57)); },
  });

  /* 立ち上げは tasks。この試験は daily から やること へ来る道で書いたので、その道のままにする。 */
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(400);
  await page.evaluate((day) => {
    const s = KN.store;
    s.addTodo({ title: "夜のルーティン", due: day, part: "dusk", repeat: "daily",
                time: "20:00", minutes: 120 });
    s.addTodo({ title: "テスト", due: day, time: "20:55" });
  }, DAY);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForFunction(() => !document.querySelector(".screen.is-m-arrive"), null, { timeout: 5000 });

  const S = "#screen-todo .day-slide:not(.is-peek)";
  const read = () => page.evaluate((S) => [...document.querySelectorAll(`${S} .tl-list > .tl-tile`)].map((li) => ({
    title: li.querySelector(".item-name").textContent, live: li.matches(".is-live"), past: li.matches(".is-past"),
    time: (li.querySelector(".tl-time.is-fixed") || { textContent: "" }).textContent, left: (li.querySelector(".tl-left") || { textContent: "" }).textContent })), S);
  let r = await read();
  const find = (w) => r.find((x) => x.title.includes(w)) || {};
  c.check("最中は、最後に始まった一件だけ。先に始まってまだ続く一件は灰にしない", find("テスト").live && r.filter((x) => x.live).length === 1 && !find("夜の").live && !find("夜の").past && find("夜の").time === "20:00", JSON.stringify(r));
  c.check("長さを決めていない最中の一件は、始まりだけを言う（残りを言わない）", find("テスト").time === "20:55から" && !find("テスト").left, JSON.stringify(find("テスト")));

  /* 運ぶ：物差しの塊。同じ 20:55 にもう二件。 */
  await page.evaluate((day) => {
    const s = KN.store;
    s.addTodo({ title: "電話", due: day, time: "20:55", minutes: 30 });
    s.addTodo({ title: "風呂", due: day, time: "20:55", minutes: 30 });
    s.addTodo({ title: "電球", due: day });
  }, DAY);
  await page.waitForTimeout(700);
  const g = await page.evaluate((S) => { const e = [...document.querySelectorAll(`${S} .tl-tile`)].find((x) => /電球/.test(x.textContent)); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + 40, y: r.top + 60 }; }, S);
  await page.mouse.move(g.x, g.y); await page.mouse.down();
  await page.waitForFunction((S) => !!document.querySelector(`${S} .tl-row.is-lifted`), S, { timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(60);
  await page.mouse.move(g.x, g.y - 30, { steps: 4 }); await page.waitForTimeout(700);
  const rb = await page.evaluate(() => {
    const R = document.querySelector(".tl-rule"), W = R.getBoundingClientRect(), hour = [...R.querySelectorAll(".tl-rule-h")].find((x) => x.textContent === "20").getBoundingClientRect().top;
    return { axis: Math.round([...R.querySelectorAll(".tl-rb.is-up")][0].getBoundingClientRect().left - W.left), w: Math.round(W.width),
      b: [...R.querySelectorAll(".tl-rb:not(.is-up)")].map((x) => { const q = x.getBoundingClientRect(); return { t: x.textContent.trim(), x: Math.round(q.left - W.left), w: Math.round(q.width), top: Math.round(q.top - hour), h: Math.round(q.height) }; }) };
  });
  await page.keyboard.press("Escape"); await page.mouse.move(g.x, g.y, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(700);
  const of = (w) => rb.b.find((x) => x.t === w) || {}, night = of("夜のルーティン"), lanes = [...new Set(rb.b.map((x) => x.x))].sort((a, b) => a - b);
  c.check("物差しでは、重なる四件が四つの列に。始まりの早いものが左、幅はみな同じ", rb.b.length === 4 && lanes.length === 4 && night.x === lanes[0] && night.x === rb.axis && new Set(rb.b.map((x) => x.w)).size === 1, JSON.stringify(rb));
  c.check("塊の頭は始まりの時刻、丈は長さ（1分＝1px）", night.top === 0 && night.h === 118 && of("電話").top === 55 && of("風呂").h === 28, JSON.stringify(rb.b));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/overlap.png` });

  /* 長い題・URL の題（手順・メモ付き）。升の外へ出ない・頭が切れない・となりへかからない。日付なしの行の URL も箱の中で折れる。 */
  await page.evaluate(() => document.querySelectorAll(".toast button").forEach((b) => b.closest(".toast").remove()));
  const LONG = "とても長い題の用事でどこまでも続いていく名前", URL = "https://example.com/very/long/path/that/never/breaks/index.html?q=aaaaaaaaaaaa";
  await page.evaluate(([day, L, U]) => {
    const s = KN.store;
    s.addTodo({ title: L, due: day, time: "10:00", minutes: 30, subs: [{ title: "a" }] });
    s.addTodo({ title: U, due: day, time: "21:30", minutes: 30, subs: [{ title: "a" }] });
    s.addTodo({ title: L + L, due: day, time: "13:00", minutes: 30, subs: [{ title: "a" }], memo: "メモ" });
    s.addTodo({ title: U });
  }, [DAY, LONG, URL]);
  await page.waitForTimeout(700);
  const fit = await page.evaluate((S) => {
    const B = (e) => e.getBoundingClientRect(), tiles = [...document.querySelectorAll(`${S} .tl-list > .tl-tile`)].filter((x) => /とても長い|example/.test(x.textContent));
    const bad = tiles.map((t) => { const r = B(t), i = t.querySelector(".item-name"), n = B(i), k = B(t.querySelector(".check")), p = B(t.querySelector(".tl-ico"));
      return n.top < p.bottom - 1 || n.right > r.right + 0.5 || n.bottom > r.bottom || (k.bottom > n.top && k.left < n.right) ? `${i.textContent.slice(0, 8)} ${[n.top - p.bottom, n.right - r.right].map(Math.round)}` : ""; }).filter(Boolean);
    const any = document.querySelector("#screen-todo .tl-any"), name = [...any.querySelectorAll(".item-name")].find((x) => /example/.test(x.textContent));
    return { n: tiles.length, next: tiles.some((t) => t.matches(".is-next")), bad, out: name ? Math.round(B(name).right - B(any).right) : null };
  }, S);
  c.check("長い題・URL の題も升の中におさまり、絵にも丸にもかからない（次の升でも）", fit.n === 3 && fit.next && !fit.bad.length, JSON.stringify(fit));
  c.check("日付なしの URL の題は箱の中で折れる", fit.out !== null && fit.out <= 0, JSON.stringify(fit));

  /* 狭い升の手順は、升に押しこまず下へ板の幅で開く（丸の柱はどの手順とも同じ）。題は文節で折る。 */
  await page.click(`${S} .tl-tile:has-text("${LONG}") .tl-subs-chip >> nth=0`);
  await page.waitForTimeout(600);
  const un = await page.evaluate((S) => { const u = document.querySelector(`${S} .tl-list > .tl-under`), l = u.parentElement, B = (e) => e.getBoundingClientRect(); return { of: u.querySelector(".tl-subs-title").textContent, full: Math.abs(B(u).width - B(l).width) < 1, n: u.querySelectorAll(".tl-sub").length }; }, S);
  c.check("狭い升の手順は、下へ板の幅で開く（頭に用事の題）", un.full && un.of.startsWith(LONG) && un.n === 1, JSON.stringify(un));
  const look = () => page.evaluate((S) => {
    const us = [...document.querySelectorAll(`${S} .tl-list > .tl-under`)], u = us[0];
    if (!u) return { n: 0 };
    const tile = u.parentElement.querySelector(".tl-tile.is-open"), f = tile.querySelector(".tl-frame"), B = (e) => e.getBoundingClientRect();
    const fs = getComputedStyle(f), us0 = getComputedStyle(u), fill = getComputedStyle(f, "::after");
    return { n: us.length, of: u.querySelector(".tl-subs-title").textContent, art: !!u.querySelector(".tl-subs-ico > *"), chev: !!u.querySelector(".tl-subs-of .ui-ico"),
      line: [fs.borderTopWidth, fs.borderLeftWidth, fs.borderBottomWidth, us0.borderTopWidth, us0.borderBottomWidth].join(), ink: fs.borderTopColor === us0.borderTopColor,
      join: Math.round(B(f).bottom - B(u).top), same: us0.backgroundColor === fill.backgroundColor && us0.backgroundColor === getComputedStyle(tile.querySelector(".tl-item")).backgroundColor };
  }, S);
  const k1 = await look();
  c.check("升と板は 2px の枠でひと続き（升の下の縁は開く・隙間は升の地・中も升の地）。頭は絵・題・⌃",
    k1.n === 1 && k1.line === "2px,2px,0px,2px,2px" && k1.ink && k1.join === 2 && k1.same && k1.art && k1.chev, JSON.stringify(k1));
  await page.click(`${S} .tl-tile:has(.item-name:text-is("${URL}")) .tl-subs-chip`);
  await page.waitForTimeout(600);
  const k2 = await look();
  c.check("開くのは一度に一つ", k2.n === 1 && k2.of === URL, JSON.stringify(k2));
  await page.click(`${S} .tl-under .tl-subs-of > button`);
  await page.waitForTimeout(600);
  c.check("頭のどこを押しても閉じる", (await look()).n === 0 && !(await page.$(`${S} .tl-frame`)));
  await page.evaluate((day) => { KN.store.addTodo({ title: "保険の書類を出す", due: day }); }, DAY); await page.waitForTimeout(500);
  await page.setViewportSize({ width: 375, height: 812 }); await page.waitForTimeout(500);
  const fold = await page.evaluate((S) => { const n = [...document.querySelectorAll(`${S} .tl-tile .item-name`)].find((x) => x.textContent === "保険の書類を出す"), out = {}; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) for (let i = 0; i < w.currentNode.length; i++) { const r = document.createRange(); r.setStart(w.currentNode, i); r.setEnd(w.currentNode, i + 1); const y = Math.round(r.getBoundingClientRect().top); out[y] = (out[y] || "") + w.currentNode.data[i]; }
    return Object.values(out).join("／"); }, S);
  c.check("狭い升の題は文節で折る（一字だけ落とさない）", fold === "保険の書類を／出す", fold);

  c.check("エラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  c.done();
})();
