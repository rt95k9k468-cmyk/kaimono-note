/* 身ぶりの表（roadmap-2.0 の V13、docs/screens-nav.md の「身ぶりと紙の表」）。

   紙の横払いは、どの画面でも「日を移る」。やることを一覧で見ているとき
   （時間割オフ・タイル）だけ、行の横払いが「右で今日に・左でアーカイブ」
   だったのを揃えた（2026年10月4日）。

   - 一覧で見ているやことに、行の払いの裏地が無い。棚は紙の中の一枚（.tl-shelves）。
   - 行の上を本物のタッチで右へ払うと、題の日が一日戻る。用事の日付も
     アーカイブも変わらない。左へ払うと戻る。中身にずれ（transform）が残らない。
   - アーカイブは用事の紙の ⋯ に：「アーカイブする」→ しまわれる、
     もう一度開くと「アーカイブから戻す」→ 戻る。
   - 行の払いが残るのは価格だけ（日を持たない地。表の「例外」）。 */
const { open, checker } = require("./lib.js");
const touch = (cdp) => async (x, y, dx) => {
  const pts = (px) => [{ x: px, y, radiusX: 12, radiusY: 12, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(x) });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(x + dx * i / 12) });
    await new Promise((ok) => setTimeout(ok, 16));
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};

(async () => {
  const c = checker("gesture-map");
  const { browser, ctx, page, errors } = await open();
  const id = await page.evaluate(() => {
    KN.store.loadSample();
    KN.store.update((s) => { s.settings.todoTimeline = false; });
    return KN.store.addTodo({ title: "払いの試し", due: KN.util.todayKey() }).id;
  });
  await page.waitForTimeout(300);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(700);

  c.check("一覧で見ているとき、棚は紙の中の一枚に入る",
    await page.evaluate(() => !!document.querySelector("#screen-todo .tl-sheet > .tl-shelves .todo-group")));
  c.check("やることの行に払いの裏地（今日にする／アーカイブ）が無い",
    await page.$$eval("#screen-todo .swipe-yes, #screen-todo .swipe-arch", (xs) => xs.length === 0));

  const today = await page.evaluate(() => KN.util.todayKey());
  const yk = await page.evaluate(() => KN.util.shiftDay(KN.util.todayKey(), -1));
  const before = await page.evaluate((id) => {
    const t = KN.store.getTodo(id);
    return { due: t.due, archived: !!t.archived, done: !!t.done };
  }, id);
  const at = async () => page.evaluate((id) => {
    const w = document.querySelector(`#screen-todo .item-wrap[data-todo-id="${id}"]`);
    const r = w.querySelector(".item-body").getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, id);
  const flick = touch(await ctx.newCDPSession(page));

  let p = await at();
  await flick(p.x - 60, p.y, 160);
  await page.waitForTimeout(800);
  c.check("行の上を右へ払うと、題の日が一日戻る",
    await page.evaluate((k) => KN.screens.todo.day() === k, yk),
    await page.evaluate(() => KN.screens.todo.day()));
  const after = await page.evaluate((id) => {
    const t = KN.store.getTodo(id);
    return { due: t.due, archived: !!t.archived, done: !!t.done };
  }, id);
  c.check("払っても用事の日付もアーカイブも変わらない",
    JSON.stringify(after) === JSON.stringify(before), JSON.stringify(after));
  c.check("払ったあと、中身にずれが残らない", await page.evaluate(() => {
    const s = document.querySelector("#screen-todo .tl-shelves");
    return !!s && !s.style.transform && getComputedStyle(s).transform === "none";
  }));
  c.check("紙そのものには横の transform を書かない", await page.evaluate(() => {
    const s = document.querySelector("#screen-todo .tl-sheet");
    return !/translate3d\((?!0px)/.test(s.style.transform || "");
  }));

  p = await at();
  await flick(p.x + 60, p.y, -160);
  await page.waitForTimeout(800);
  c.check("左へ払うと、今日へ戻る",
    await page.evaluate((k) => KN.screens.todo.day() === k, today));

  // アーカイブは用事の紙の ⋯ に
  const pick = async (label) => {
    await page.evaluate((id) => KN.screens.todo.open(id), id);
    await page.waitForTimeout(500);
    await page.click(".sheet .js-menu");
    await page.waitForTimeout(300);
    const items = await page.$$eval(".note-pop-item", (xs) => xs.map((x) => x.textContent.trim()));
    const ok = items.includes(label);
    if (ok) {
      await page.click(`.note-pop-item:has-text("${label}")`);
      await page.waitForTimeout(700);
    }
    return { ok, items };
  };
  const a1 = await pick("アーカイブ");
  c.check("用事の紙の ⋯ に「アーカイブする」", a1.ok, JSON.stringify(a1.items));
  c.check("押すとしまわれる", await page.evaluate((id) => !!KN.store.getTodo(id).archived, id));
  const a2 = await pick("アーカイブを解除");
  c.check("しまったものの ⋯ には「アーカイブから戻す」", a2.ok, JSON.stringify(a2.items));
  c.check("押すと戻る", await page.evaluate((id) => !KN.store.getTodo(id).archived, id));

  // 行の払いが残るのは価格だけ
  c.check("行の払いの裏地は、価格のほかに無い", await page.evaluate(() =>
    [...document.querySelectorAll(".swipe-yes, .swipe-arch")].every((e) => e.closest("#screen-prices"))));

  /* X3：長押しで持ち上げて、その場で離す＝行の小窓（本物のタッチ）。動かせば運ぶのは今まで。一覧と時間割の両方。 */
  const cdp = await ctx.newCDPSession(page);
  const holdAt = async (sel) => {
    const b = await page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left + Math.min(60, r.width / 2), y: r.top + Math.min(14, r.height / 2) }; });
    const pts = [{ x: b.x, y: b.y, radiusX: 12, radiusY: 12, force: 1 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts });
    await page.waitForTimeout(await page.evaluate(() => KN.gesture.HOLD) + 150);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(450);
    return page.evaluate(() => [...document.querySelectorAll(".note-pop-item")].filter((e) => e.offsetWidth).map((e) => e.textContent.trim()));
  };
  const m1 = await holdAt(`#screen-todo .item-wrap[data-todo-id="${id}"] .item-body`);
  const rest = m1.filter((x) => !/\d+\/\d+$/.test(x));
  c.check("一覧：長押しで小窓（近い日は横一列・日付・時刻・手順／写す・アーカイブ／消す）", m1[0].startsWith("今日") && m1[1].startsWith("明日") && rest.join() === "日付を選択,時刻を設定,手順を追加,複製,アーカイブ,削除", m1.join());
  c.check("小窓が出ても用事の紙は開かない", !(await page.$(".sheet.is-open")));
  await page.locator(".note-pop-item", { hasText: "明日" }).click();
  await page.waitForTimeout(400);
  c.check("「明日へ」で日が明日に", await page.evaluate((i) => KN.store.getTodo(i).due === KN.util.shiftDay(KN.util.todayKey(), 1), id));
  const t2 = await page.evaluate(() => {
    KN.store.update((s) => { s.settings.todoTimeline = true; });
    return KN.store.addTodo({ title: "時間割の試し", due: KN.util.todayKey(), time: "10:00" }).id;
  });
  await page.waitForTimeout(700);
  const m2 = await holdAt(`#screen-todo .tl-row[data-todo-id="${t2}"] .tl-open`);
  c.check("時間割：長押しで同じ小窓", m2.includes("複製") && m2.some((x) => x.startsWith("明日")), m2.join());
  const n0 = await page.evaluate(() => KN.store.get().todos.length);
  await page.locator(".note-pop-item", { hasText: "複製" }).click();
  await page.waitForTimeout(400);
  c.check("「写す」で同じ題がもう一つ", await page.evaluate((n) => KN.store.get().todos.length === n + 1
    && KN.store.get().todos.filter((x) => x.title === "時間割の試し").length === 2, n0));
  /* 行の小窓のほかの手（js/todo-menus.js） */
  const undo = () => page.evaluate(() => [...document.querySelectorAll(".toast-action")].filter((x) => x.textContent === "元に戻す").pop().click());
  const pickIn = async (label) => { await page.locator(".note-pop-item", { hasText: label }).first().click(); await page.waitForTimeout(500); };
  await holdAt(`#screen-todo .tl-row[data-todo-id="${t2}"] .tl-open`);
  await pickIn("時刻を変更");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  c.check("時刻を変更：回る列が出て、変えなければ何も書かない", await page.evaluate((i) => KN.store.getTodo(i).time === "10:00", t2));
  await holdAt(`#screen-todo .tl-row[data-todo-id="${t2}"] .tl-open`);
  await pickIn("手順を追加");
  c.check("手順を追加：紙が開いて、手順の欄に", !!(await page.$(".sheet.is-open")) && await page.evaluate(() => { const e = document.activeElement; return !!e && !!e.closest(".sheet") && /手順/.test(e.getAttribute("aria-label") || e.placeholder || ""); }),
    await page.evaluate(() => { const e = document.activeElement; return e ? e.outerHTML.slice(0, 160) : ""; }));
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector(".sheet.is-open .js-close, .sheet.is-open .js-cancel").click(); });
  await page.waitForTimeout(800);
  await page.evaluate((i) => KN.store.toggleTodo(i), t2);
  await page.waitForTimeout(700);
  await page.evaluate((i) => { const e = document.querySelector(`#screen-todo [data-todo-id="${i}"] .tl-open, #screen-todo [data-id="${i}"]`), sc = KN.app.scrollerOf(e); sc.scrollTop += e.getBoundingClientRect().top - 400; }, t2);
  await page.waitForTimeout(300);
  const got = await holdAt(`#screen-todo [data-todo-id="${t2}"] .tl-open`);
  c.check("済んだ行：未完了に戻す・完了時刻・もう一度・アーカイブ・削除", got.join() === "未完了に戻す,完了時刻を変更,今日のやることに追加,アーカイブ,削除", got.join());
  await pickIn("未完了に戻す");
  await page.waitForTimeout(500);
  c.check("未完了に戻る", await page.evaluate((i) => !KN.store.getTodo(i).done, t2));
  const wk = await holdAt('#screen-todo .seg-btn[data-face="week"]');
  await pickIn("来週");
  c.check("「週」の長押し：先週・今週・来週。選べば、その週の面", wk.length === 3 && await page.evaluate(() => !!document.querySelector('#screen-todo .seg-btn[data-face="week"][aria-pressed="true"]')
    && KN.util.weekOf(KN.screens.todo.day()).from === KN.util.weekOf(KN.util.shiftDay(KN.util.todayKey(), 7)).from), `${wk.join()} ${await page.evaluate(() => KN.screens.todo.day())}`);
  await holdAt('#screen-todo .seg-btn[data-face="month"]');
  await pickIn("先月");
  await page.waitForTimeout(500);
  c.check("「月」の長押し：先月の面へ", await page.evaluate(() => !!document.querySelector('#screen-todo .seg-btn[data-face="month"][aria-pressed="true"]')
    && KN.screens.todo.day().slice(0, 7) === KN.quick.hop(KN.util.todayKey(), -1).slice(0, 7)), await page.evaluate(() => KN.screens.todo.day()));
  await holdAt('#screen-todo .seg-btn[data-face="today"]');
  await pickIn("今日");
  await page.waitForTimeout(500);
  c.check("「今日」の長押し：今日へ", await page.evaluate(() => KN.screens.todo.day() === KN.util.todayKey() && !!document.querySelector('#screen-todo .seg-btn[data-face="today"][aria-pressed="true"]')));

  /* どの席にもある物の長押し（js/quick.js・docs/screens-nav.md「長押しの候補」）。 */
  const esc = async () => { await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".note-pop, .note-pop-cover")); await page.waitForTimeout(100); };
  const now = () => page.evaluate(() => KN.app.activeScreen());
  const choose = async (label) => { await page.locator(".note-pop-item", { hasText: label }).first().click(); await page.waitForTimeout(900); };
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(700);
  const near = { archive: "日記を書く", notes: "新しいノート", todo: "やることを追加", social: "買うもの", diet: "食事を記録" };
  for (const id of Object.keys(near)) {
    const xs = await holdAt(`.tab[data-tab="${id}"]`);
    c.check(`帯の席の近道（${id}）：四つまで、指に近い下がいちばん使うもの・席は移らない`, xs.length >= 2 && xs.length <= 4 && xs[xs.length - 1] === near[id] && await now() === "archive", xs.join());
    await esc();
  }
  await holdAt('.tab[data-tab="diet"]');
  await choose("体重を記録");
  c.check("近道の「体重を記録」：席は移らず、紙だけ開く", await now() === "archive" && !!(await page.$(".sheet.is-open")));
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector(".sheet.is-open .js-close, .sheet.is-open .js-cancel").click(); });
  await page.waitForTimeout(700);
  await holdAt('.tab[data-tab="archive"]');
  await choose("昨日の日記");
  c.check("近道の「昨日の日記」で、昨日の頁", await page.evaluate((k) => KN.app.activeScreen() === "archive" && KN.screens.archive.day() === k, yk));
  const far = await holdAt("#head .js-day-title");
  c.check("題の長押し：今日・1週間前・1か月前・1年前（いる日は出さない）", ["今日", "1週間前", "1か月前", "1年前"].every((x) => far.some((y) => y.startsWith(x))) && !far.some((x) => x.startsWith("昨日")), far.join());
  await choose("1年前");
  c.check("「1年前」で、同じ月日の一年前へ", await page.evaluate((k) => KN.screens.archive.day() === k, `${+yk.slice(0, 4) - 1}${yk.slice(4)}`), await page.evaluate(() => KN.screens.archive.day()));
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(900);
  await holdAt("#head .js-day-title");
  await choose("今日");
  c.check("離れた日の題の長押し：「今日」で今日へ", await page.evaluate((k) => KN.screens.todo.day() === k, today));
  const cellSel = "#head .cal-day.is-today";
  const cellAt = await holdAt(cellSel);
  c.check("暦の日の長押し：その日に足す・同じ日をほかの席で（日は移らない）", cellAt.join() === "やることを追加,この日の日記,この日の健康,この日の買い物", cellAt.join());
  await choose("この日の健康");
  c.check("「この日の健康」で、同じ日の health", await now() === "diet" && await page.evaluate((k) => KN.screens.diet.day() === k, today));
  await holdAt("#head .js-search-btn");
  await choose("日付を選択");
  c.check("虫めがねの長押し：日付を選択で暦の小窓", !!(await page.$(".note-pop.is-cal.is-open")));
  await esc();
  await holdAt("#head .js-settings");
  await choose("ダーク");
  c.check("歯車の長押し：外観をその場で", await page.evaluate(() => KN.store.get().settings.theme === "dark" && document.documentElement.dataset.theme === "dark"));
  const gear = await holdAt("#head .js-settings");
  c.check("歯車の長押し：いまの外観に印", await page.$eval('.note-pop-item[aria-checked="true"]', (e) => e.textContent.trim() === "ダーク"), gear.join());
  await choose("health の設定");
  c.check("歯車の長押し：この席の設定の一枚へ", await now() === "settings" && await page.evaluate(() => JSON.stringify(KN.screens.settings.where()).includes('"health"')), await page.evaluate(() => JSON.stringify(KN.screens.settings.where())));

  /* 席の中の物：指で押さえる（中身は shop-tuck・diet の右クリックで）。 */
  await page.evaluate(() => { KN.store.loadSample(); const S = KN.store, b = S.get().products.find((p) => p.prices.length); S.addItem(b.id); const n = S.addItem(b.id); S.update((s) => { const i = s.items.find((x) => x.id === n.id); i.checked = true; i.checkedAt = new Date().toISOString(); }); KN.app.showScreen("list"); });
  await page.waitForTimeout(1200);
  const line = await holdAt("#screen-list .cat-group .item-wrap .item-name"); await esc();
  const tick = await holdAt("#screen-list .cat-group .item-wrap .check"); await esc();
  c.check("買うもの：行と丸で、別の小窓（丸は「どう買ったか」）", line.includes("今回買う") && !line.includes("売り切れ") && tick.includes("売り切れ") && !tick.includes("アーカイブ"), `${line.join()} ／ ${tick.join()}`);
  await page.evaluate(() => { const sc = KN.app.scrollerOf(document.getElementById("screen-list")); sc.scrollTop = sc.scrollHeight; });
  await page.waitForTimeout(600);
  const had = await holdAt("#screen-list .day-bought .item-wrap .item-name"); await esc();
  c.check("買うもの：買った行も押さえられる", had.includes("未購入に戻す"), had.join());
  c.check("押さえただけでは、何も買わない・戻さない", await page.evaluate(() => KN.store.get().items.filter((i) => i.checked).length === 1));

  c.check("ページのエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  c.done();
})();
