/* 過ぎてもまだは、背骨に一本だけ「いま」まで（2026年10月6日、物差しに合わせて書き直し・一本に 2026年10月20日。
   docs/todo-timeline.md の「過ぎてもまだは背骨に一本」）。時計を 7:33 に止める。
   - 5:00〜5:20 の水やりと 6:00〜7:00 の朝のルーティンがまだ。棒は札の高さのまま、線（.tl-late-line）は
     いちばん早く終わるはずだった水やりの下端から y(いま) まで一本（色は変えない。橙は道だけ）。押すと一覧の紙
   - 手順の小窓：済ませてもその場に残り、小窓は動かない。開き直すと「済み n」に畳む。ぜんぶ済むと閉じる
   - 済ませると物差しを出て上の一覧へ（2026年10月28日）、その一件ぶん線が縮む／全部済ませると消える
   - 時刻は1時間ごとに振る。用事の時刻・「いま」と同じ高さの字は出さない
   - 手順は小窓に出す（札は伸びない・2026年10月21日）
   - 始まりより前に済ませた用事（9:00 のしたく）は、一覧の行が済ませた時刻（7:33）。記録はそのまま */
const { open, checker } = require("./lib");

const DAY = "2026-09-30";
const PX_MIN = 1.2;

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
    const scr = document.querySelector("#screen-todo");
    const o = scr.querySelector(".tl-list").getBoundingClientRect().top;
    const row = (id) => scr.querySelector(`.tl-row[data-todo-id="${id}"]`);
    const box = (id) => {
      if (!row(id)) return null;   // 済ませたものは物差しに居ない（上の一覧）
      const li = row(id), nd = li.querySelector(".tl-node"), r = nd.getBoundingClientRect();
      const card = li.getBoundingClientRect();
      return { top: r.top - o, bottom: r.bottom - o, h: r.height, cardTop: card.top - o, cardH: card.height,
        dataH: Number(li.dataset.h), late: li.classList.contains("is-late"),
        bg: getComputedStyle(nd).backgroundImage };
    };
    const now = scr.querySelector(".tl-now");
    const nr = now ? now.getBoundingClientRect() : null;
    const subs = row(ids.prep) && row(ids.prep).querySelector(".tl-sub-list");
    const sr = subs ? subs.getBoundingClientRect() : { bottom: 0 };   // 小窓が開いているあいだは札に居ない
    const ln = scr.querySelector(".tl-list > .tl-late-line");
    const lr = ln ? ln.getBoundingClientRect() : null;
    const hours = [...scr.querySelectorAll(".tl-tick")].filter((t) => getComputedStyle(t.querySelector(".tl-hour")).visibility !== "hidden")
      .map((t) => t.textContent.trim());
    return { line: lr ? { top: lr.top - o, bottom: lr.bottom - o, w: lr.width } : null, hours,
      water: box(ids.water), routine: box(ids.routine), mail: box(ids.mail), prep: box(ids.prep),
      now: nr ? nr.top - o : null, subsBottom: sr.bottom - o, subsHidden: subs ? subs.hidden : true,
      doneRows: [...scr.querySelectorAll(".tl-done-row .item-name")].map((x) => x.textContent.trim()),
      text: scr.querySelector(".tl").textContent };
  }, ids);

  let r = await read();
  c.check("過ぎてもまだの区間は is-late、色は橙にしない", r.routine.late && !/240, 163, 94|f0a35e/i.test(r.routine.bg),
    JSON.stringify([r.routine.late, r.routine.bg]));
  /* 頁の左の端の一本：いちばん上のまだの用事の頭から、「いま」の札の頭まで（途中で切れない）。 */
  c.check("線は一本、水やりの頭から「いま」の札まで",
    (r.line && Math.abs(r.line.top - r.water.cardTop) < 2 && Math.abs(r.line.bottom - r.now) < 2),
    JSON.stringify([r.line, r.water.cardTop, r.now]));
  c.check("棒は伸ばさない：札の高さのまま（60分＝72px・短い札は最低の高さ）",
    Math.abs(r.routine.h - 60 * PX_MIN) < 2 && Math.abs(r.routine.cardH - 60 * PX_MIN) < 1 && Math.abs(r.water.h - r.water.dataH) < 2,
    JSON.stringify([r.routine, r.water]));
  c.check("次の札（7:20〜7:50）は y(7:20) のまま。進んでいるので、時刻の字の下に「いま」の札が入る高さ（48 → 65px）",
    !r.mail.late && Math.abs(r.mail.cardTop - (r.routine.cardTop + 80 * PX_MIN)) < 1 && Math.abs(r.mail.cardH - 65) < 1
      && r.now >= r.mail.cardTop + 31 && r.now + 22 <= r.mail.cardTop + r.mail.cardH, JSON.stringify([r.mail, r.now]));
  c.check("時刻は1時間ごと。用事の時刻（5:00・6:00・9:00）と「いま」のそばは出さない",
    r.hours.includes("8:00") && r.hours.includes("7:00") && !r.hours.includes("6:00") && !r.hours.includes("9:00") && !r.hours.includes("5:00"),
    JSON.stringify(r.hours));
  await page.click("#screen-todo .tl-late-line");
  await page.waitForSelector(".tl-more-row", { timeout: 3000 });
  const rows = await page.$$eval(".tl-more-row", (bs) => bs.map((b) => b.textContent));
  c.check("線を押すと、まだの二件の一覧", rows.length === 2 && /水やり/.test(rows[0]) && /朝のルーティン/.test(rows[1]), JSON.stringify(rows));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".tl-more-row"), null, { timeout: 3000 });
  c.check("まだ終わっていない用事は is-late にならない", !r.prep.late && !r.mail.late, JSON.stringify([r.prep, r.mail]));

  /* 手順は小窓に出す（2026年10月21日）。札は伸びず、上端も高さも動かない。閉じると畳んだまま。 */
  const shut = r.prep;
  await page.click(`#screen-todo .tl-row[data-todo-id="${ids.prep}"] .tl-subs-chip`);
  await page.waitForSelector(".note-pop.is-subs.is-open .tl-sub", { timeout: 5000 });
  r = await read();
  c.check("手順をひらいても札は伸びない（小窓に出る）",
    Math.abs(r.prep.h - shut.h) < 1 && Math.abs(r.prep.cardTop - shut.cardTop) < 1, JSON.stringify([shut, r.prep]));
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
    refold.shown === 2 && /済み 1/.test(refold.more), JSON.stringify(refold));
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
  r = await read();
  c.check("閉じても45分＝54px（一行に収まる札は比例のまま）", Math.abs(r.prep.h - 54) < 2, JSON.stringify(r.prep));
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

  /* 済ませると、物差しを出て上の一覧へ（2026年10月28日）。その一件ぶん線が縮み、全部済ませると消える。 */
  const done = async (id) => {
    await page.click(`#screen-todo .tl-row[data-todo-id="${id}"] button.check`);
    await page.waitForFunction((id) => !!document.querySelector(`#screen-todo .tl-done-row[data-todo-id="${id}"]`)
      && !document.querySelector(`#screen-todo .tl-row[data-todo-id="${id}"]`), id, { timeout: 5000 });
    return read();
  };
  await done(ids.water);
  /* 組み直したあと、線は次の「いま」の描き直しで置き直される。 */
  await page.waitForFunction((id) => {
    const scr = document.querySelector("#screen-todo");
    const ln = scr.querySelector(".tl-list > .tl-late-line");
    const nd = scr.querySelector(`.tl-row[data-todo-id="${id}"] .tl-node`);
    return ln && nd && Math.abs(ln.getBoundingClientRect().top - nd.getBoundingClientRect().top) < 2;
  }, ids.routine, { timeout: 3000 }).catch(() => {});
  r = await read();
  c.check("水やりを済ませると、物差しを出て、線はルーティンの頭から",
    r.line && !r.water && Math.abs(r.line.top - r.routine.cardTop) < 2, JSON.stringify([r.line, r.routine]));
  r = await done(ids.routine);
  /* したくは手順をぜんぶ済ませたときに済んでいる（親も済む）。三件とも 7:33 なので、並びは予定の順。 */
  c.check("全部済ませると線が消える（済ませたものは上の一覧）",
    !r.routine && !r.line && r.doneRows.join() === "水やり,朝のルーティン,したく", JSON.stringify([r.line, r.doneRows]));

  /* 9:00 のしたくは 7:33 に済んだ（始まりより前）→ 上の一覧の行は済ませた時刻。記録は書き換えない。 */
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
