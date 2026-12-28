/* 過ぎてもまだの用事と、手順（docs/todo-timeline.md）。時計を 7:33 に止める。
   - 5:00〜5:20 の水やりと 6:00〜7:00 の朝のルーティンがまだ：濃い題・茶の時刻「過ぎ」の小さい升で、最中のメール（7:20〜）の下、次のしたくの右に。線・橙・評価の言葉は無い
   - 手順：済ませた段はその場に残る。開き直す・席へ戻ると「完了 n」に畳む。ぜんぶ済むと親も済む
   - 済ませると板を出て、頭の印へ（押すと一行ずつ）
   - 始まりより前に済ませた用事（9:00 のしたく）は、印を開いた行が済ませた時刻（7:33）。記録はそのまま */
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
    const probe = document.createElement("i"); document.body.append(probe);
    const tone = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; }, ink = tone("--c-text"), brown = tone("--c-past"); probe.remove();
    const row = (id) => {
      const li = scr.querySelector(`.tl-row[data-todo-id="${id}"]`);
      if (!li) return null;   // 済ませたものは板に居ない（頭の印）
      const r = li.getBoundingClientRect();
      return { y: Math.round(r.top - o), x: Math.round(r.left), w: Math.round(r.width / list.getBoundingClientRect().width * 3), past: li.classList.contains("is-past"), live: li.classList.contains("is-live"), ink: getComputedStyle(li.querySelector(".item-name")).color === ink, time: (li.querySelector(".tl-time") || { textContent: "" }).textContent,
        brown: !!li.querySelector(".tl-time") && getComputedStyle(li.querySelector(".tl-time")).color === brown };
    };
    return { water: row(ids.water), routine: row(ids.routine), mail: row(ids.mail), prep: row(ids.prep),
      marks: [...scr.querySelectorAll(".tl-marks > .tl-mark")].map((x) => Object.keys(ids).find((k) => ids[k] === x.dataset.flip)).join(), text: scr.querySelector(".tl").textContent };
  }, ids);

  let r = await read();
  c.check("過ぎてもまだの二件は濃い題・茶の「過ぎ」で、時刻の席のまま。大きさはどれも同じ", [r.water, r.routine].every((x) => x.past && x.ink && x.brown && / 過ぎ$/.test(x.time) && !x.live && x.w === 1) && [r.mail, r.prep].every((x) => x.w === 1)
    && r.water.y === r.routine.y && r.routine.y === r.mail.y && r.water.x < r.routine.x && r.routine.x < r.mail.x && r.prep.y > r.water.y, JSON.stringify(r));
  c.check("最中の一件と先の用事に「過ぎ」は付けない", r.mail.live && !r.mail.past && !r.mail.brown && !/過ぎ/.test(r.mail.time) && !r.prep.past && !r.prep.brown && !/過ぎ/.test(r.prep.time), JSON.stringify([r.mail, r.prep]));

  /* 手順は升の下に開く。済ませた段はその場に残り、開き直すと「完了 1」に畳む。 */
  const chip = `#screen-todo .tl-row[data-todo-id="${ids.prep}"] .tl-subs-chip`;
  const subs = () => page.evaluate(() => ({ rows: [...document.querySelectorAll("#screen-todo .tl-sub")].map((e) => (e.classList.contains("is-done") ? "✓" : "") + e.textContent.trim()).join(),
    more: (document.querySelector("#screen-todo .tl-subs-more") || {}).textContent || "" }));
  await page.click(chip);
  await page.waitForSelector("#screen-todo .tl-sub", { timeout: 5000 });
  await page.click("#screen-todo .tl-sub button.check >> nth=0");
  await page.waitForTimeout(1500);
  const stay = await subs();
  c.check("済ませた手順はその場に残る（三つとも見え、畳みは出ない）", stay.rows === "✓着替え,かばん,鍵" && !stay.more, JSON.stringify(stay));
  await page.click(chip);
  await page.waitForFunction(() => !document.querySelector("#screen-todo .tl-sub"), null, { timeout: 5000 });
  await page.click(chip);
  await page.waitForSelector("#screen-todo .tl-sub", { timeout: 5000 });
  const refold = await subs();
  c.check("開き直すと、済ませた手順は「完了 1」に畳まれ、残りは二つ", refold.rows === "かばん,鍵" && refold.more === "完了 1", JSON.stringify(refold));
  await page.click("#screen-todo .tl-subs-more");
  await page.waitForTimeout(300);
  const unfold = await subs();
  c.check("「完了 1」を押すと、元の並びで出る", unfold.rows === "✓着替え,かばん,鍵" && !unfold.more, JSON.stringify(unfold));
  /* 押した手順は、席を離れて戻ると畳まれている。 */
  await page.click("#screen-todo .tl-sub >> nth=1");
  await page.evaluate(() => KN.app.showScreen("notes"));
  await page.waitForTimeout(400);
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(900);
  const back = await subs();
  c.check("席へ戻ると、済んだぶんは畳まれている（開いたまま）", back.rows === "鍵" && back.more === "完了 2", JSON.stringify(back));
  await page.click("#screen-todo .tl-subs-more");
  await page.waitForTimeout(300);
  await page.click("#screen-todo .tl-sub >> nth=1");   // かばんを戻す
  await page.waitForTimeout(400);
  /* 残りを続けて押しても、ずれずにどれも済み、親も済んで板を出る。 */
  const at = await page.$$eval("#screen-todo .tl-sub:not(.is-done) .check", (bs) => bs.map((b) => { const q = b.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }));
  for (const b of at) { await page.mouse.click(b.x, b.y); await page.waitForTimeout(120); }
  const allSubs = await page.evaluate((id) => {
    const t = KN.store.getTodo(id);
    return t.done && t.subs.every((x) => KN.store.subStatus(t, x, KN.util.todayKey()).done);
  }, ids.prep);
  c.check("残りの手順を続けて押すと、どれも済み、親も済む", allSubs && at.length === 2, JSON.stringify(at));

  /* 済ませると、板を出て頭の印へ。 */
  const done = async (id) => {
    await page.click(`#screen-todo .tl-row[data-todo-id="${id}"] button.check`);
    await page.waitForFunction((id) => !!document.querySelector(`#screen-todo .tl-mark[data-flip="${id}"]`)
      && !document.querySelector(`#screen-todo .tl-row[data-todo-id="${id}"]`), id, { timeout: 5000 });
    return read();
  };
  await done(ids.water);
  r = await done(ids.routine);
  /* したくは手順をぜんぶ済ませたときに済んでいる（親も済む）。三件とも 7:33 なので、並びは予定の順。 */
  c.check("済ませると板を出て、頭の印へ", !r.water && !r.routine && r.marks === "water,routine,prep", r.marks);

  /* 9:00 のしたくは 7:33 に済んだ（始まりより前）→ 印を開いた行は済ませた時刻。記録は書き換えない。 */
  await page.click("#screen-todo .tl-marks");
  await page.waitForSelector("#screen-todo .tl-done-row", { timeout: 5000 });
  const early = await page.evaluate((id) => {
    const li = document.querySelector(`#screen-todo .tl-done-row[data-todo-id="${id}"]`);
    const t = KN.store.get().todos.find((x) => x.id === id);
    return { time: li.querySelector(".tl-doneat").textContent.trim(), rec: t.time + "/" + t.minutes };
  }, ids.prep);
  c.check("始まりより前に済ませたら、開いた行は済ませた時刻（記録はそのまま）",
    early.time === "7:33" && early.rec === "09:00/45", JSON.stringify(early));

  c.check("評価の言葉を出さない", !/遅れ|予定通り|達成|未達|超過/.test(r.text), r.text);
  c.check("ページのエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  c.done();
})();
