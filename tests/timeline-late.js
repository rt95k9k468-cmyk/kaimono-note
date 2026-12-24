/* 過ぎてもまだの用事と、手順の小窓（docs/todo-timeline.md）。時計を 7:33 に止める。
   - 5:00〜5:20 の水やりと 6:00〜7:00 の朝のルーティンがまだ：灰の字で、最中のメール（7:20〜）の上に。線・橙・評価の言葉は無い
   - 手順の小窓：済ませてもその場に残り、小窓は動かない。開き直すと「済み n」に畳む。ぜんぶ済むと閉じる
   - 済ませると表を出て下の一覧へ（2026年10月28日）
   - 始まりより前に済ませた用事（9:00 のしたく）は、一覧の行が済ませた時刻（7:33）。記録はそのまま */
const { open, checker } = require("./lib");

const DAY = "2026-09-30";

(async () => {
  const c = checker("timeline-late");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 8, 30, 7, 33)); },
  });

  const ids = await page.evaluate((day) => {
    const s = KN.store;
    return {
      water: s.addTodo({ title: "水やり", due: day, time: "05:00", minutes: 20 }).id,
      routine: s.addTodo({ title: "朝のルーティン", due: day, time: "06:00", minutes: 60 }).id,
      mail: s.addTodo({ title: "メール", due: day, time: "07:20", minutes: 30 }).id,
      prep: s.addTodo({ title: "したく", due: day, time: "09:00", minutes: 45,
        subs: [{ title: "着替え" }, { title: "かばん" }, { title: "鍵" }] }).id,
    };
  }, DAY);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForFunction(() => !document.querySelector(".screen.is-m-arrive"), null, { timeout: 5000 });

  /* 位置は一覧の頭から（ひらく押しで画面が送られても揺れない）。 */
  const read = () => page.evaluate((ids) => {
    const scr = document.querySelector("#screen-todo"), list = scr.querySelector(".tl-list"), o = list.getBoundingClientRect().top;
    const probe = document.createElement("i"); probe.style.color = "var(--c-text-3)"; document.body.append(probe);
    const gray = getComputedStyle(probe).color; probe.remove();
    const row = (id) => {
      const li = scr.querySelector(`.tl-row[data-todo-id="${id}"]`);
      if (!li) return null;   // 済ませたものは表に居ない（下の一覧）
      const r = li.getBoundingClientRect();
      return { y: r.top - o, h: r.height, past: li.classList.contains("is-past"), live: li.classList.contains("is-live"), gray: getComputedStyle(li.querySelector(".item-name")).color === gray };
    };
    return { water: row(ids.water), routine: row(ids.routine), mail: row(ids.mail), prep: row(ids.prep),
      doneRows: [...scr.querySelectorAll(".tl-done-row .item-name")].map((x) => x.textContent.trim()), text: scr.querySelector(".tl").textContent };
  }, ids);

  let r = await read();
  c.check("過ぎてもまだの二件は灰の字で、最中の一件の上に", [r.water, r.routine].every((x) => x.past && x.gray && !x.live) && r.water.y < r.routine.y && r.routine.y < r.mail.y, JSON.stringify(r));
  c.check("最中の一件と先の用事は灰にしない", r.mail.live && !r.mail.past && !r.mail.gray && !r.prep.past && !r.prep.gray, JSON.stringify([r.mail, r.prep]));

  /* 手順は小窓に出す（2026年10月21日）。行は伸びず、上端も高さも動かない。閉じると畳んだまま。 */
  const shut = r.prep;
  await page.click(`#screen-todo .tl-row[data-todo-id="${ids.prep}"] .tl-subs-chip`);
  await page.waitForSelector(".note-pop.is-subs.is-open .tl-sub", { timeout: 5000 });
  r = await read();
  c.check("手順をひらいても行は伸びない（小窓に出る）",
    Math.abs(r.prep.h - shut.h) < 1 && Math.abs(r.prep.y - shut.y) < 1, JSON.stringify([shut, r.prep]));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  /* 手順を済ませても、行はその場に残り、小窓も動かない（2026年10月25日）。閉じて開き直すと「済み 1」に畳む。 */
  const popTop = () => page.$eval(".note-pop.is-subs", (el) => Math.round(el.getBoundingClientRect().top));
  await page.waitForTimeout(600);   // ふくらみ終わってから測る
  const top0 = await popTop();
  await page.click(".note-pop.is-subs .tl-sub:first-child button.check");
  await page.waitForTimeout(1500);
  const stay = await page.evaluate(() => ({
    shown: document.querySelectorAll(".note-pop.is-subs .tl-sub:not([hidden])").length,
    first: document.querySelector(".note-pop.is-subs .tl-sub:first-child").classList.contains("is-done"),
    more: !!document.querySelector(".note-pop.is-subs .tl-subs-more"),
  }));
  c.check("済ませた手順はその場に残る（三つとも見え、畳みは出ない）",
    stay.shown === 3 && stay.first && !stay.more, JSON.stringify(stay));
  c.check("済ませても小窓は動かない", Math.abs((await popTop()) - top0) < 1, `${top0} → ${await popTop()}`);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".note-pop.is-subs"), null, { timeout: 5000 });
  await page.click(`#screen-todo .tl-row[data-todo-id="${ids.prep}"] .tl-subs-chip`);
  await page.waitForSelector(".note-pop.is-subs.is-open .tl-sub", { timeout: 5000 });
  const refold = await page.evaluate(() => ({
    shown: document.querySelectorAll(".note-pop.is-subs .tl-sub:not([hidden])").length,
    more: (document.querySelector(".note-pop.is-subs .tl-subs-more") || {}).textContent || "",
  }));
  c.check("開き直すと、済ませた手順は「済み 1」に畳まれ、残りは二つ",
    refold.shown === 2 && /完了 1/.test(refold.more), JSON.stringify(refold));
  /* 他のタブへ移れば、手順の小窓は閉じる（帯は覆いより手前なので、覆いでは閉じない）。 */
  await page.evaluate(() => KN.app.showScreen("notes"));
  await page.waitForFunction(() => !document.querySelector(".note-pop.is-subs"), null, { timeout: 5000 });
  /* 滑りこむ途中の面で札を押しても、器（.screens）は横へ送られず、小窓は残る（11月14日。hidden の器がフォーカスで
     送られ、戻る送りで小窓が閉じた——重い CI で Playwright の click がこの時に当たり、下の「続けて押す」が落ちていた）。 */
  const race = await page.evaluate(async (id) => {
    KN.app.showScreen("todo");
    await new Promise((r) => setTimeout(r, 1));
    const chip = document.querySelector(`#screen-todo .tl-row[data-todo-id="${id}"] .tl-subs-chip`);
    chip.focus(); chip.click();
    const sl = document.getElementById("screens").scrollLeft;
    /* 開くまで待つ（混んだ機械では 900ms の決め打ちで開ききらず落ちていた。総点検 3b）。開いたら、戻る送りで閉じないかを一拍見る。 */
    const isOpen = () => !!document.querySelector(".note-pop.is-subs.is-open");
    for (let t0 = performance.now(); !isOpen() && performance.now() - t0 < 3000;) await new Promise((r) => setTimeout(r, 50));
    const opened = isOpen();
    await new Promise((r) => setTimeout(r, 600));
    return { sl, opened, open: isOpen(), slAfter: document.getElementById("screens").scrollLeft };
  }, ids.prep);
  c.check("滑りこむ途中で札を押しても、画面の器は横へ送られず、手順の小窓は残る", race.sl === 0 && race.slAfter === 0 && race.opened && race.open, JSON.stringify(race));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".note-pop.is-subs"), null, { timeout: 5000 });
  /* 残りを続けて済ませると、ずれずに押せて、ぜんぶ済んだら小窓は自分で閉じる。 */
  await page.click(`#screen-todo .tl-row[data-todo-id="${ids.prep}"] .tl-subs-chip`);
  await page.waitForSelector(".note-pop.is-subs.is-open .tl-sub", { timeout: 5000 });
  await page.waitForTimeout(600);
  const boxes = await page.$$eval(".note-pop.is-subs .tl-sub:not([hidden]) button.check", (bs) =>
    bs.map((b) => { const q = b.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }));
  for (const b of boxes) { await page.mouse.click(b.x, b.y); await page.waitForTimeout(120); }
  const allSubs = await page.evaluate((id) => {
    const t = KN.store.getTodo(id);
    return t.subs.every((x) => KN.store.subStatus(t, x, KN.util.todayKey()).done);
  }, ids.prep);
  c.check("残りの手順を続けて押すと、どれも済む（行がずれない）", allSubs && boxes.length === 2, JSON.stringify(boxes));
  const shutSelf = await page.waitForFunction(() => !document.querySelector(".note-pop.is-subs"), null, { timeout: 4000 })
    .then(() => true, () => false);
  c.check("手順がぜんぶ済んだら、小窓は自分で閉じる", shutSelf);

  /* 済ませると、表を出て下の一覧へ（2026年10月28日）。 */
  const done = async (id) => {
    await page.click(`#screen-todo .tl-row[data-todo-id="${id}"] button.check`);
    await page.waitForFunction((id) => !!document.querySelector(`#screen-todo .tl-done-row[data-todo-id="${id}"]`)
      && !document.querySelector(`#screen-todo .tl-row[data-todo-id="${id}"]`), id, { timeout: 5000 });
    return read();
  };
  await done(ids.water);
  r = await done(ids.routine);
  /* したくは手順をぜんぶ済ませたときに済んでいる（親も済む）。三件とも 7:33 なので、並びは予定の順。 */
  c.check("済ませると表を出て、下の一覧へ", !r.water && !r.routine && r.doneRows.join() === "水やり,朝のルーティン,したく", JSON.stringify(r.doneRows));

  /* 9:00 のしたくは 7:33 に済んだ（始まりより前）→ 下の一覧の行は済ませた時刻。記録は書き換えない。 */
  const early = await page.evaluate((id) => {
    const li = document.querySelector(`#screen-todo .tl-done-row[data-todo-id="${id}"]`);
    const t = KN.store.get().todos.find((x) => x.id === id);
    return { time: li.querySelector(".tl-doneat").textContent.trim(), rec: t.time + "/" + t.minutes };
  }, ids.prep);
  c.check("始まりより前に済ませたら、一覧の行は済ませた時刻（記録はそのまま）",
    early.time === "7:33" && early.rec === "09:00/45", JSON.stringify(early));

  c.check("評価の言葉を出さない", !/遅れ|予定通り|達成|未達|超過/.test(r.text), r.text);
  c.check("ページのエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  c.done();
})();
