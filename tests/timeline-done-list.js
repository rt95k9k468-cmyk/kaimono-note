/* 今日の済ませたものは板を出て、頭の印へ（docs/todo-timeline.md「済ませたもの」）。時計を 16:53 に止める。
   - 済ませた二件は板に居ず、板の頭に絵の印だけ（.tl-marks。済ませた順）。押すと、すぐ下に一行ずつ・済ませた時刻。もう一度で畳む
   - 板はまだの二件だけで、頭は次の一件（いまの所）
   - 開いた行の ✓ で元に戻すと板へ帰る。題を押すと詳細の紙
   - みな済ませたら、板は一枚だけ（中身は timeline-all-done.js）
   - ほかの日（昨日）の済ませたものは、灰の升で板の中
   - 続けて✓：今日・一覧・週の面で、狙ったものだけが済む（その場に残り、一拍おいてまとめてしまう）
   - 送っても「今日｜週｜月」の帯は紙の頭に貼りつく
   - 時刻を過ぎた予定（social も）は板に残る（しまわない。記録は書かない）。最中の升が画面の外なら、そこまで送る */
const { open, checker } = require("./lib");

const DAY = "2026-10-28";

(async () => {
  const c = checker("timeline-done-list");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 28, 16, 53)); },
  });
  const ids = await page.evaluate((day) => {
    const s = KN.store;
    const at = (d, h, m) => new Date(2026, 9, d, h, m).toISOString();
    const done = (t, d, h, m) => { s.update((st) => { const x = st.todos.find((y) => y.id === t.id); x.done = true; x.doneAt = at(d, h, m); }); return t.id; };
    return {
      a: done(s.addTodo({ title: "見学", due: day, time: "10:30", minutes: 45 }), 28, 11, 15),
      b: done(s.addTodo({ title: "洗濯", due: day, time: "13:17", minutes: 60 }), 28, 14, 17),
      c: s.addTodo({ title: "夕ごはん", due: day, time: "19:00", minutes: 60 }).id,
      d: s.addTodo({ title: "ゴミ出し", due: day, time: "21:00", minutes: 30 }).id,
      y: done(s.addTodo({ title: "昨日の用事", due: "2026-10-27", time: "09:00", minutes: 30 }), 27, 9, 20),
    };
  }, DAY);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForFunction(() => !document.querySelector(".screen.is-m-arrive"), null, { timeout: 5000 });
  await page.waitForTimeout(300);

  const read = () => page.evaluate(() => {
    const scr = document.querySelector("#screen-todo");
    const list = scr.querySelector(".tl-list"), marks = scr.querySelector(".tl-marks"), B = (e) => e.getBoundingClientRect();
    return {
      marks: marks ? marks.querySelectorAll(".tl-mark").length : 0, open: marks ? marks.getAttribute("aria-expanded") : null, name: marks ? marks.getAttribute("aria-label") : "",
      bare: !marks || !marks.innerText.replace(/\s/g, ""), head: !!marks && B(marks).bottom <= B(list).top + 0.5,
      done: [...scr.querySelectorAll(".tl-done > .tl-done-row")].map((li) =>
        `${li.querySelector(".tl-doneat").textContent.trim()} ${li.querySelector(".item-name").textContent.trim()}`),
      ruler: [...list.querySelectorAll(":scope > .tl-row .item-name")].map((x) => x.textContent.trim()),
      next: (list.querySelector(":scope > .tl-tile.is-next .tl-time") || { textContent: "" }).textContent.trim(),
      rest: list.querySelectorAll(":scope > .tl-rest").length,
    };
  });
  let r = await read();
  c.check("済ませた二件は板の頭の印（絵だけ。数も題も字にしない）。初めは畳んである", r.marks === 2 && r.bare && r.head && r.open === "false" && !r.done.length, JSON.stringify(r));
  c.check("板にはまだの二件だけ", r.ruler.join("/") === "夕ごはん/ゴミ出し", JSON.stringify(r.ruler));
  c.check("次の一件の升", r.next === "19:00", JSON.stringify(r));
  await page.click("#screen-todo .tl-marks"); await page.waitForTimeout(500);
  r = await read();
  c.check("印を押すと、すぐ下に一行ずつ（済ませた順・済ませた時刻）", r.done.join("/") === "11:15 見学/14:17 洗濯" && r.open === "true" && r.head, JSON.stringify(r));
  await page.click("#screen-todo .tl-marks"); await page.waitForTimeout(500);
  c.check("もう一度押すと畳む", !(await read()).done.length);
  await page.click("#screen-todo .tl-marks"); await page.waitForTimeout(500);

  /* 開いた行の ✓ で元に戻す → 板へ帰る。 */
  await page.click(`#screen-todo .tl-done-row[data-todo-id="${ids.b}"] button.check`);
  await page.waitForFunction((id) => !!document.querySelector(`#screen-todo .tl-row[data-todo-id="${id}"]`), ids.b, { timeout: 5000 });
  r = await read();
  c.check("✓で元に戻すと板へ（印は一つ）",
    r.done.join("/") === "11:15 見学" && r.marks === 1 && r.ruler.includes("洗濯") && !(await page.evaluate((id) => KN.store.getTodo(id).done, ids.b)),
    JSON.stringify(r));

  /* 題を押すと詳細の紙。 */
  await page.click(`#screen-todo .tl-done-row[data-todo-id="${ids.a}"] .tl-open`);
  const sheet = await page.waitForSelector(".sheet", { timeout: 5000 }).then(() => true, () => false);
  c.check("題を押すと詳細の紙", sheet);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 5000 }).catch(() => {});

  /* みな済ませたら、板は一枚だけ。 */
  await page.evaluate((list) => {
    KN.store.update((st) => list.forEach((id) => { const x = st.todos.find((y) => y.id === id); x.done = true; x.doneAt = new Date().toISOString(); }));
  }, [ids.b, ids.c, ids.d]);
  await page.waitForFunction(() => !document.querySelector("#screen-todo .tl-list > .tl-row"), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  r = await read();
  c.check("みな済ませたら、板は一枚だけ（印は四つ）", r.marks === 4 && !r.ruler.length && r.rest === 1, JSON.stringify(r));

  /* 送っても 今日｜週｜月 の帯は紙の頭に貼りつく（紙の掴み手は無くなった。docs/redesign.md 5節）。 */
  await page.evaluate(() => {
    KN.store.update((st) => st.todos.forEach((x) => { if (x.due === "2026-10-28") { x.done = false; x.doneAt = null; } }));
    for (let i = 0; i < 15; i++) KN.store.addTodo({ title: `用事${i}`, due: "2026-10-28", time: `${17 + (i % 6)}:30`, minutes: 20 });
  });
  await page.waitForTimeout(400);
  const stick = await page.evaluate(() => {
    const scr = document.querySelector("#screen-todo");
    const sc = KN.app.scrollerOf(scr);
    sc.scrollTop = 300;
    const f = scr.querySelector(".wk-faces").getBoundingClientRect();
    const s = sc.getBoundingClientRect();
    const hit = document.elementFromPoint(f.left + 40, f.top + f.height / 2);
    return { scrolled: sc.scrollTop, top: f.top - s.top, seen: !!(hit && hit.closest(".wk-faces")), grip: !!scr.querySelector(".tl-grip") };
  });
  c.check("送っても 今日｜週｜月 の帯は紙の頭に貼りついて見える（紙に掴み手は無い）",
    stick.scrolled > 100 && Math.abs(stick.top) <= 1 && stick.seen && !stick.grip, JSON.stringify(stick));

  /* ほかの日（昨日）の済ませたものは、板の中。 */
  await page.evaluate(() => { KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop = 0; });
  await page.click('#head .cal-day[data-day="2026-10-27"]');
  await page.waitForFunction(() => document.querySelector('#screen-todo .todo-day[data-day="2026-10-27"]'), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const past = await page.evaluate((id) => ({
    ruler: !!document.querySelector(`#screen-todo .tl-list > .tl-row.is-done[data-todo-id="${id}"]`),
    marks: !!document.querySelector("#screen-todo .day-slide:not(.is-peek) :is(.tl-done, .tl-marks)"),
  }), ids.y);
  c.check("昨日の済ませたものは板の中（印は出さない）", past.ruler && !past.marks, JSON.stringify(past));

  /* 続けて✓（motion.md「✓は、続けて押せる」）：今日・一覧・週の面。初めに見えた丸の場所を、見ずに続けて突く。
     二つ目はくり返し：もう一度押せば、次の日へ進んだぶんも記録も戻る。 */
  await page.click(`#head .cal-day[data-day="${DAY}"]`);
  await page.waitForTimeout(500);
  for (const [name, face] of [["今日", "today"], ["一覧", "list"], ["週の面", "week"]]) {
    await page.evaluate(([day, f]) => {
      const s = KN.store;
      s.update((st) => { st.todos = []; st.settings.todoTimeline = f !== "list"; });
      ["え", "う", "い", "あ"].forEach((x, i) => s.addTodo({ title: `続け${x}`, due: day, ...(f === "today" ? { time: `${20 - i}:00`, minutes: 20 } : f === "week" ? { deadline: day } : {}),
        ...(x === "い" ? { repeat: "daily" } : {}) }));
      KN.app.showScreen("archive"); KN.app.showScreen("todo");
    }, [DAY, face]);
    await page.waitForTimeout(600);
    const seg = await page.$(`.wk-faces .seg-btn[data-face="${face === "week" ? "week" : "today"}"]`);
    if (seg) { await seg.click(); await page.waitForTimeout(600); }
    const rows = () => page.evaluate(() => [...document.querySelectorAll("#screen-todo :is(.tl-row, .todo-wrap, .wk-row[data-id])")].filter((r) => /続け/.test(r.textContent) && !r.closest(".wk-later")).map((r) => {
      const b = r.querySelector(".check").getBoundingClientRect();
      return { t: /続け./.exec(r.textContent)[0], id: r.dataset.todoId || r.dataset.id, x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };
    }));
    if (face === "week") {
      await page.evaluate(() => { const r = document.querySelector("#screen-todo .wk-row[data-id]"), s = KN.app.scrollerOf(document.querySelector("#screen-todo")); s.scrollTop += r.getBoundingClientRect().top - 420; });
      await page.waitForTimeout(300);
    }
    const was = await rows(), of = (x) => was.find((r) => r.t === `続け${x}`);
    const hit = async (x) => { await page.mouse.click(of(x).x, of(x).y); };
    const state = () => page.evaluate((day) => { const T = KN.store.get().todos; return { done: T.filter((x) => x.done).map((x) => x.title + (x.trace ? "跡" : "")).sort().join(), due: T.find((x) => x.repeat).due === day }; }, DAY);
    await hit("あ");
    const at0 = await state();
    await page.waitForTimeout(430);
    await hit("い");
    await page.waitForTimeout(430);
    const still = JSON.stringify(await rows()) === JSON.stringify(was), two = await state();
    await hit("い");
    await page.waitForTimeout(100);
    const back = await state();
    await hit("う");
    await page.waitForFunction(() => ![...document.querySelectorAll("#screen-todo :is(.tl-row, .todo-wrap, .wk-row)")].some((r) => /続けう/.test(r.textContent) && !r.closest('[aria-hidden="true"]')), null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(700);
    const end = await state(), left = (await rows()).map((r) => r.t).sort().join();
    c.check(`続けて✓（${name}）：書くのは押した拍・行は動かない・もう一度押せば取り消し（くり返しも）・狙ったものだけが済む`,
      was.length === 4 && at0.done === "続けあ" && still && !two.due && two.done === "続けあ,続けい跡" && back.due && back.done === "続けあ"
        && end.done === "続けあ,続けう" && end.due && left === "続けい,続けえ",
      JSON.stringify({ n: was.length, at0, still, two, back, end, left }));
  }

  {
    const { page: p, browser: br, errors: errs } = await open({ before: async (cx, q) => { await q.clock.setFixedTime(new Date(2026, 9, 28, 16, 53)); } });
    await p.evaluate((day) => {
      const s = KN.store;
      s.addTodo({ title: "面談", due: day, time: "13:00", minutes: 60, kind: "event" });
      s.social.add("interactions", { date: day, personIds: [], planned: true, summary: "約束", time: "15:00" });
      for (let h = 5; h < 17; h++) s.addTodo({ title: `朝の用事${h}`, due: day, time: `${String(h).padStart(2, "0")}:00`, minutes: 5 });
      s.addTodo({ title: "いまの作業", due: day, time: "16:30", minutes: 60 });
    }, DAY);
    const rec = () => p.evaluate(() => JSON.stringify(KN.store.get().todos.map((t) => [t.title, t.due, t.time, t.done, !!t.archived])));
    const before = await rec();
    /* 開き直し（起動の道）でも寄ること */
    await p.waitForTimeout(600);
    await p.reload();
    await p.waitForFunction(() => window.KN && KN.screens.todo && document.querySelector("#screen-todo .tl-tile.is-live") && !document.querySelector(".screen.is-m-arrive"), null, { timeout: 8000 });
    await p.waitForTimeout(500);
    const look = () => p.evaluate(() => {
      const scr = document.querySelector("#screen-todo"), live = scr.querySelector(".tl-tile.is-live"), bar = document.getElementById("tabbar").getBoundingClientRect();
      const r = live && live.getBoundingClientRect(), faces = scr.querySelector(".wk-faces").getBoundingClientRect();
      return { board: [...scr.querySelectorAll(".tl-list > .tl-tile .item-name")].map((e) => e.textContent).filter((t) => /面談|約束/.test(t)),
        marks: scr.querySelector(".tl-marks") && scr.querySelector(".tl-marks").getAttribute("aria-label"),
        seen: !!r && r.top >= faces.bottom - 1 && r.bottom <= bar.top + 1, moved: KN.app.scrollerOf(scr).scrollTop > 0 };
    });
    const x = await look();
    c.check("時刻を過ぎた予定と social の約束も板に残る（完了を押すまでしまわない・記録は書かない）", x.board.join() === "面談,約束" && !x.marks
      && before === await rec(), JSON.stringify(x));
    c.check("最中の升が画面の外なら、そこまで送る", x.moved && x.seen, JSON.stringify(x));
    const rows = await p.evaluate(() => [...document.querySelectorAll("#screen-todo .tl-list > .tl-tile")].map((li) => [li.querySelector(".item-name").textContent, li.querySelectorAll(".check").length]).filter((r) => /面談|約束/.test(r[0])));
    c.check("板の升：予定も social の約束も丸で済ませられる", JSON.stringify(rows) === '[["面談",1],["約束",1]]', JSON.stringify(rows));
    /* 約束の丸：頭の印へ・記録は「会った」・知らせから外れる・一覧の✓で元に戻る */
    const S = "#screen-todo .day-slide:not(.is-peek)";
    const soc = () => p.evaluate((S) => { const L = KN.store.social, r = L.list("interactions")[0], t = KN.util.todayKey(), scr = document.querySelector(S), m = scr.querySelector(".tl-marks");
      return [!!scr.querySelector(".tl-list > .is-social"), m ? m.getAttribute("aria-label") : "", KN.socialLog.future(t).length, KN.socialLog.past(t).length, KN.socialDaily.alarms(t).length, !!r.doneAt].join("|"); }, S);
    const seen = (q) => p.waitForSelector(`${S} ${q}`, { timeout: 4000 }).catch(() => {});
    const s0 = await soc();
    await p.click(`${S} .tl-list > .is-social .check`);
    await seen(".tl-marks");
    const s1 = await soc();
    await p.click(`${S} .tl-marks`);
    await p.click(`${S} .tl-done-row.is-social .check`);
    await seen(".tl-list > .is-social");
    const s2 = await soc();
    c.check("social の約束の丸：頭の印へ・「会った」になる・知らせから外れる・✓で元に戻る", s0 === "true||1|0|1|false" && s1 === "false|完了済み：約束|0|1|0|true" && s2 === s0, JSON.stringify([s0, s1, s2]));
    const later = await p.evaluate(() => { const t = KN.util.todayKey(), n = KN.util.shiftDay(t, 1), doneAt = new Date().toISOString(), A = KN.socialLog.ahead;
      return [A({ date: t, planned: true, doneAt }, t), A({ date: n, planned: true, doneAt }, n)].join(); });
    c.check("済ませたあと先の日へ動かした約束は、また これから", later === "false,true", later);
    /* 帰省・記念日・命日・束も丸で退く。帰省は今日のぶんだけ（あすはまた出る）・元に戻せる */
    await p.evaluate(() => { const L = KN.store.social, t = KN.util.todayKey(), md = t.slice(4), D = (n) => KN.util.shiftDay(t, n);
      L.remove("interactions", L.list("interactions")[0].id);
      L.add("trips", { name: "試験の帰省", start: t, end: D(2) }); L.add("people", { displayName: "試験の故人", deathDate: `2015${md}` });
      L.setSettings({ annivs: [{ id: "an_t", label: "試験の記念日", date: `2020${md}` }] }); });
    await p.click(`${S} .sd-card .js-home`);
    await seen(".sd-row[data-own='trip'] .check");
    const own = () => p.evaluate((S) => [...document.querySelectorAll(`${S} .sd-row[data-own]`)].map((e) => e.dataset.own + (e.querySelector(".check") ? "○" : "")).sort().join(), S);
    const o0 = await own();
    for (const k of ["trip", "anniv", "death"]) { await p.click(`${S} .sd-row[data-own='${k}'] .check`); await p.waitForSelector(`${S} .sd-row[data-own='${k}']`, { state: "detached", timeout: 4000 }).catch(() => {}); }
    const o1 = await own(), kept = await p.evaluate(() => { const t = KN.util.todayKey(), n = KN.util.shiftDay(t, 1), G = KN.socialLog, trip = G.future(n).find((x) => x.kind === "trip");
      return [KN.socialDaily.metToday().length, G.future(t).filter((x) => x.date === t).length, !!trip && !G.dayDone(trip, n)].join(); });
    c.check("social の帰省・記念日・命日も丸で今日から退く。予定の記録はそのまま、帰省はあすまた出る", o0 === "anniv○,death○,trip○" && o1 === "" && kept === "3,3,true", JSON.stringify([o0, o1, kept]));
    await p.evaluate(() => KN.socialDaily.metToday().forEach((x) => x.undo()));
    await seen(".sd-row[data-own='trip']");
    c.check("元に戻すと、また並ぶ", await own() === o0, await own());
    c.check("（送りの窓）エラーなし", !errs.length, errs.join(" / "));
    await br.close();
  }

  c.check("ページのエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  c.done();
})();
