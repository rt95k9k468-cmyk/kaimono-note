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

/** 押さえる・小窓から選ぶ。出た・落ち着いたら先へ（決め打ちで待つと、この台本だけで二分かかっていた）。 */
function hands(page, cdp) {
  const calm = () => page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === "running" && a.effect.getComputedTiming().endTime < 2000), null, { timeout: 900 }).catch(() => {});
  const holdAt = async (sel) => {
    await calm();   // 行が滑っているあいだに測ると、押す所がずれる
    const b = await page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.left + Math.min(60, r.width / 2), y: r.top + Math.min(14, r.height / 2) }; });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: b.x, y: b.y, radiusX: 12, radiusY: 12, force: 1 }] });
    await page.waitForTimeout(await page.evaluate(() => KN.gesture.HOLD) + 150);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForFunction(() => document.querySelector(".note-pop-item"), null, { timeout: 450 }).catch(() => {});
    await page.waitForTimeout(80);
    return page.evaluate(() => [...document.querySelectorAll(".note-pop-item")].filter((e) => e.offsetWidth).map((e) => e.textContent.trim()));
  };
  const choose = async (label) => {
    await page.locator(".note-pop-item", { hasText: label }).first().click();
    await page.waitForTimeout(300);
    await calm();
    await page.waitForTimeout(60);
  };
  return { holdAt, choose };
}

(async () => {
  const c = checker("gesture-map");
  const later = second();   // 後半は別の窓で並べて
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
  const { holdAt, choose } = hands(page, cdp);
  const m1 = await holdAt(`#screen-todo .item-wrap[data-todo-id="${id}"] .item-body`);
  const rest = m1.filter((x) => !/\d+\/\d+$/.test(x));
  c.check("一覧：長押しで小窓（近い日は横一列・日付・時刻・手順／写す・アーカイブ／消す）", m1[0].startsWith("今日") && m1[1].startsWith("明日") && rest.join() === "日付,時刻を設定,手順を追加,複製,複数を選択,アーカイブ,削除", m1.join());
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
  /* 長さの輪：同じ小窓の右の列。長さだけ変えても時刻は動かず、元に戻すと長さも戻る。 */
  await holdAt(`#screen-todo .tl-row[data-todo-id="${t2}"] .tl-open`);
  await pickIn("時刻を変更");
  const wheel = page.locator('.note-pop .note-wheel[aria-label="長さ"]');
  const len0 = await wheel.locator('[aria-selected="true"]').textContent();
  const cap = await page.evaluate(() => { const a = document.querySelector(".note-pop .note-wheels-cap"), b = document.querySelector('.note-pop .note-wheel[aria-label="長さ"]'); if (!a) return null; const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return [a.textContent, Math.round(p.left - q.left), Math.round(q.top - p.bottom)]; });
  await wheel.locator(".note-wheel-row", { hasText: /^30分$/ }).click();
  await page.waitForFunction(() => { const r = document.querySelector('.note-pop [aria-label="長さ"] [aria-selected="true"]'); return r && r.textContent === "30分"; }, null, { timeout: 3000 }).catch(() => {});
  await page.locator(".note-pop .when-ok").click();
  await page.waitForTimeout(500);
  const got30 = await page.evaluate((i) => { const x = KN.store.getTodo(i); return [x.time, x.minutes, (document.querySelector(".toast") || {}).textContent]; }, t2);
  await undo();
  await page.waitForTimeout(400);
  c.check("時刻を変更：右の列で長さも（なし → 30分。時刻はそのまま・元に戻せる）", len0 === "なし" && String(cap) === "長さ,0,0" && got30[0] === "10:00" && got30[1] === 30 && /30分に変更しました/.test(got30[2])
    && await page.evaluate((i) => KN.store.getTodo(i).minutes == null && KN.store.getTodo(i).time === "10:00", t2), JSON.stringify([len0, cap, got30]));
  await holdAt(`#screen-todo .tl-row[data-todo-id="${t2}"] .tl-open`);
  await pickIn("手順を追加");
  c.check("手順を追加：紙が開いて、手順の欄に", !!(await page.$(".sheet.is-open")) && await page.evaluate(() => { const e = document.activeElement; return !!e && !!e.closest(".sheet") && /手順/.test(e.getAttribute("aria-label") || e.placeholder || ""); }),
    await page.evaluate(() => { const e = document.activeElement; return e ? e.outerHTML.slice(0, 160) : ""; }));
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector(".sheet.is-open .js-close, .sheet.is-open .js-cancel").click(); });
  await page.waitForTimeout(800);
  await page.evaluate((i) => KN.store.toggleTodo(i), t2);
  await page.waitForTimeout(700);
  await page.evaluate(() => { const m = document.querySelector("#screen-todo .tl-marks"); if (m.getAttribute("aria-expanded") !== "true") m.click(); });   // 済ませたものは板の頭の印。押すと一行ずつ
  await page.waitForTimeout(500);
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
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(700);
  const near = { archive: "日記を書く", notes: "新しいノート", todo: "やることを追加", social: "贈り物・会った記録", diet: "食事を記録" };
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

  /* social（js/social-menus.js）：同じ「行」でも、物の性質で中身が違う。 */
  {
  await page.evaluate(() => { const L = KN.store.social, t = KN.util.todayKey(), at = (n) => KN.util.shiftDay(t, n);
    const p = L.add("people", { displayName: "見本の友", groups: ["友人"], contacts: [{ kind: "tel", value: "000-0000-0000" }, { kind: "mail", value: "a@example.com" }] });
    window.soc = { p: p.id, g: L.add("gifts", { direction: "received", personIds: [p.id], occasion: "お歳暮", item: "見本の品", date: t, thanks: "none", returnPolicy: "required" }).id,
      f: L.add("gifts", { direction: "planned", personIds: [p.id], occasion: "その他", item: "見本の菓子", date: at(3) }).id, li: L.add("lists", { list: "見本の棚", text: "見本の一行" }).id };
    L.add("lists", { list: "もう一つ", text: "別の一行" });
    KN.app.showScreen("social"); KN.screens.social.toFace("people"); });
  await page.waitForTimeout(900);
  const got = (f, a) => page.evaluate(`(${f})(KN.store.social, window.soc, ${JSON.stringify(a || null)})`);
  const undo = async () => { await page.evaluate(() => [...document.querySelectorAll(".toast-action")].filter((x) => x.textContent === "元に戻す").pop().click()); await page.waitForTimeout(350); };
  const who = await holdAt('#screen-social .sc-people .sc-faces [data-id]');
  /* 画面の左半分を押さえたら、小窓の左の端は押した物の左の端に揃う（右半分なら右の端。popOver の near）。 */
  const side = await page.evaluate(() => [".note-pop.is-open", "#screen-social .sc-people .sc-faces [data-id]"].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
  c.check("人：連絡は横一列・今日会った・会う予定・贈り物・話すこと・近況・編集", who.join() === "電話,メッセージ,メール,今日会った,会う予定を追加,贈り物を記録,話すことを追加,近況を記録,編集", who.join());
  c.check("左半分で押さえたら、小窓は押した物の左の端に揃って出る", side[1][0] < 195 && Math.abs(side[0][0] - side[1][0]) <= 12, JSON.stringify(side));   // 12 … 押されて縮んだ札の端で揃う
  await choose("今日会った");
  const met = () => got((L, s) => L.list("interactions").filter((x) => x.date === KN.util.todayKey() && x.personIds.includes(s.p)).length);
  c.check("「今日会った」：その場で一件", (await met()) === 1);
  await undo();
  c.check("元に戻すで消える", (await met()) === 0);
  const again = await got((L, s) => { L.add("interactions", { date: KN.util.todayKey(), personIds: [s.p] }); return KN.socialMenus.person(s.p).map((x) => x.label || ""); });
  c.check("もう今日の記録があれば「今日会った」は出さない", again.length === 6 && !again.includes("今日会った"), again.join());
  await page.evaluate(() => KN.screens.social.toFace("log")); await page.waitForTimeout(500);
  const recv = await holdAt('#screen-social .sc-row[data-dir="received"] .sc-row-hit');
  await choose("お礼をした");
  c.check("もらった物：お礼をした・お返しをした（済んだものは出さない）", recv.includes("お返しをした") && await got((L, s) => L.get("gifts", s.g).thanks === "done"), recv.join());
  await undo();
  c.check("お礼も元に戻せる", await got((L, s) => L.get("gifts", s.g).thanks === "none"));
  const logTab = await holdAt('#screen-social .sc-tab[data-id="log"]'); await esc();
  await page.evaluate(() => KN.app.showScreen("todo")); await page.waitForTimeout(700);
  const goodsTab = await holdAt("#screen-todo .wk-cart"); await esc();
  await page.evaluate(() => KN.app.showScreen("social")); await page.waitForTimeout(700);
  c.check("上の札：その面に足す物（面は替わらない）", logTab.join() === "もらった物を記録,あげた物を記録,会ったことを記録,近況を記録" && goodsTab[0] === "買うものを追加" && await page.evaluate(() => KN.app.activeScreen() === "social" && KN.screens.social.face() === "log"), logTab.concat(goodsTab).join());
  await page.evaluate(() => { KN.screens.social.toFace("lists"); KN.screens.social.openList("見本の棚"); }); await page.waitForTimeout(700);
  await holdAt('#screen-social .sc-list .sc-row-hit');
  await choose("別のリストへ移動"); await choose("もう一つ");
  c.check("リストの一行：別のリストへ移動", await got((L, s) => L.get("lists", s.li).list === "もう一つ"));
  /* どの物にも：七つまで・字のある候補だけ・最後は赤。 */
  const all = await page.evaluate(() => { const L = KN.store.social, M = KN.socialMenus, s = window.soc, G = (id) => ({ kind: "gift", id, rec: L.get("gifts", id), date: L.get("gifts", id).date });
    const sp = L.add("spots", { name: "見本の宿", kind: "stay" }), ag = L.add("agenda", { text: "見本の相談" }), de = L.add("decisions", { text: "見本の決めごと" }), inf = L.add("info", { kind: "emergency", label: "見本", value: "03-0000-0000" }), ho = L.add("holds", { text: "見本", resurfaceOn: "2030-01-01" }), ib = L.add("inbox", { text: "見本" });
    const o = { 人: M.person(s.p), もらった: M.fact(G(s.g)), 渡す: M.fact(G(s.f)), 一行: M.listItem(L.get("lists", s.li)), リスト: M.listName("もう一つ"), 所: M.spot(sp), 相談: M.agenda(ag), 決めた: M.decision(de), 連絡先: M.info(inf), あとで: M.hold(ho), メモ: M.memo(ib) };
    for (const id of ["home", "log", "people", "lists", "shop", "prices", "more"]) o[id] = M.tab(id);
    return Object.entries(o).filter(([, xs]) => !xs.length || xs.length > 7 || xs.some((x) => !(x.cells ? x.cells.every((y) => y.label && y.onPick) : x.label && x.onPick)) || xs.slice(0, -1).some((x) => x.danger)).map(([k]) => k); });
  c.check("どの物の小窓も、七つまで・字と働きが揃い、消すのは最後", all.length === 0, all.join());
  }

  c.check("ページのエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  await later;
  c.done();

  async function second() {
  const { browser, ctx, page, errors } = await open(), cdp = await ctx.newCDPSession(page), { holdAt, choose } = hands(page, cdp);
  await page.evaluate(() => KN.store.loadSample()); await page.waitForTimeout(300);
  /* まとめて選ぶ（js/pick-many.js）：行の「複数を選択」→ 左の列が丸に、下の帯の場所に道具。一つ使えば終わり、元に戻すは一回で全部。 */
  {
  const bar = () => page.evaluate(() => { const b = document.querySelector(".pickbar:not(.is-off)"); return b ? { n: b.querySelector(".pickbar-n").textContent, do: [...b.querySelectorAll(".pickbar-do")].map((x) => x.textContent.trim()).join(), off: [...b.querySelectorAll(".pickbar-do")].filter((x) => x.disabled).length, on: document.querySelectorAll(".is-picked").length, rows: document.querySelectorAll(".pick-row").length } : null; });
  const tool = async (label) => { await page.locator(".pickbar:not(.is-off) button", { hasText: label }).first().click(); await page.waitForTimeout(450); };
  const back = async () => { await page.evaluate(() => [...document.querySelectorAll(".toast-action")].filter((x) => x.textContent === "元に戻す").pop().click()); await page.waitForTimeout(400); };
  const tapAt = async (sel, i, x) => { const q = await page.evaluate(([sel, i, x]) => { const e = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length)[i], r = e.getBoundingClientRect(); return { x: x == null ? r.left + Math.min(150, r.width / 2) : x, y: r.top + r.height / 2 }; }, [sel, i, x]); await page.mouse.click(q.x, q.y); await page.waitForTimeout(120); };
  const ids = await page.evaluate(() => { const S = KN.store, t = KN.util.todayKey(); KN.app.showScreen("todo"); S.update((s) => { s.todos = []; });
    const a = ["あれ", "これ", "それ"].map((title) => S.addTodo({ title, due: t }).id); a.push(S.addTodo({ title: "毎日の", due: t, repeat: "daily" }).id); KN.screens.todo.openDay ? KN.screens.todo.openDay(t) : 0; return a; });
  await page.waitForTimeout(900);
  const TR = '#screen-todo .tl-row[data-todo-id]:not(.is-done)';
  await holdAt(`${TR} .tl-open`);
  await choose("複数を選択");
  const b0 = await bar();
  c.check("やること：押さえた行が選ばれて始まる。「すべて選択」は置かない", b0.n === "1件を選択中" && b0.do === "日付,完了,アーカイブ,削除" && b0.rows === 4 && !(await page.$(".pickbar .js-all")), JSON.stringify(b0));
  const due = () => page.evaluate((ids) => ids.map((i) => { const t = KN.store.getTodo(i); return t ? (t.due || "なし") + (t.done ? "済" : "") + (t.archived ? "蔵" : "") : "無い"; }).join(), ids);
  const order = () => page.evaluate((ids) => KN.store.get().todos.map((t) => ids.indexOf(t.id)).join(), ids);
  const d0 = await due(), o0 = await order();
  for (let i = 1; i < 4; i++) await tapAt(TR, i);
  c.check("行のどこを押しても選ぶだけ（紙は開かない・丸を押しても済まない）", (await bar()).on === 4 && !(await page.$(".sheet.is-open")) && await due() === d0, JSON.stringify(await bar()));
  await tool("日付");
  await page.locator(".note-pop.is-cal .pop-cal-chips button", { hasText: "明日" }).click(); await page.waitForTimeout(500);
  const say = await page.evaluate(() => document.querySelector(".toast") ? document.querySelector(".toast").textContent : "");
  const next = await page.evaluate(() => KN.util.shiftDay(KN.util.todayKey(), 1));
  c.check("日付：くり返さないものだけ明日へ。くり返しは動かさず、そう言う。選ぶのは終わる", (await due()) === `${next},${next},${next},${today}` && /3件を明日に変更しました（繰り返しの1件はそのまま）/.test(say) && !(await bar()), `${await due()} ${say}`);
  await back();
  c.check("元に戻すは一回で全部", (await due()) === d0, await due());
  await holdAt(`${TR} .tl-open`); await choose("複数を選択"); await tapAt(TR, 1);
  await tool("完了");
  c.check("完了：二件とも（くり返しは次の日へ）", (await due()).split(",").filter((x, i) => x !== d0.split(",")[i]).length === 2, await due());
  await back();
  await holdAt(`${TR} .tl-open`); await choose("複数を選択"); await tapAt(TR, 1);
  await tool("削除");
  await page.locator(".sheet.is-open .btn", { hasText: "削除" }).click(); await page.waitForTimeout(600);
  const gone = await due();
  await back();
  c.check("削除：確かめてから。元に戻すで、同じ並びに戻る", gone.split("無い").length === 3 && (await due()) === d0 && (await order()) === o0, `${gone} ／ ${await due()} ／ ${await order()}`);

  /* 終日の一行：丸は絵の場所に（題に重ねない） */
  await page.evaluate(() => { const S = KN.store; S.update((s) => { s.todos = []; }); S.addTodo({ title: "終日の用", due: KN.util.todayKey(), kind: "event" }); });
  await page.waitForTimeout(400);
  await holdAt("#screen-todo .day-slide:not(.is-peek) .tl-row.is-whole .tl-open"); await choose("複数を選択");
  const ring = await page.evaluate(() => { const r = document.querySelector("#screen-todo .day-slide:not(.is-peek) .tl-row.is-whole.is-picked"); if (!r) return null; const c = getComputedStyle(r, "::after"), l = r.getBoundingClientRect().left;
    return [Math.round(l + parseFloat(c.left) + parseFloat(c.width)), Math.round(r.querySelector(".item-name").getBoundingClientRect().left), getComputedStyle(r.querySelector(".tl-ico")).visibility]; });
  c.check("終日の一行：丸は絵の場所に出て、題に重ならない", !!ring && ring[0] <= ring[1] && ring[2] === "hidden", JSON.stringify(ring));
  await page.locator(".pickbar:not(.is-off) button", { hasText: "キャンセル" }).click(); await page.waitForTimeout(450);

  /* 週の面：丸は行の箱の左の余白に出る。丸を押しても、なぞっても選べる */
  await page.evaluate(() => { const S = KN.store, w = KN.util.weekOf(KN.util.todayKey()).from; S.update((s) => { s.todos = []; }); ["い", "ろ", "は"].forEach((title) => S.addTodo({ title, weekMark: w })); });
  await page.locator('#screen-todo .seg-btn[data-face="week"]').click(); await page.waitForTimeout(800);
  const WR = "#screen-todo .wk-row[data-id]";
  await page.evaluate((s) => { const e = document.querySelector(s), sc = KN.app.scrollerOf(e); sc.scrollTop += e.getBoundingClientRect().top - 420; }, WR); await page.waitForTimeout(300);
  await holdAt(`${WR} .wk-name`); await choose("複数を選択");
  await tapAt(WR, 1, 33);
  const w1 = (await bar()).on;
  const wy = await page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }), WR);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 33, y: wy[1] }] });
  for (let k = 1; k <= 6; k++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 33, y: wy[1] + (wy[2] - wy[1]) * k / 6 }] }); await page.waitForTimeout(16); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(150);
  c.check("週の面：丸を押せば選べ、選んだ丸からなぞれば外れる", w1 === 2 && (await bar()).on === 1, `${w1} ${(await bar()).on}`);
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);

  /* 買うもの：丸の列をなぞる・すべて・買うものから外す */
  await page.evaluate(() => { KN.store.loadSample(); KN.app.showScreen("list"); }); await page.waitForTimeout(900);
  const LR = "#screen-list .cat-group .item-wrap";
  /* 暦を畳んで測る（週の暦が出ていると五件目が下の端に入り、なぞると端の自動送りが始まる）。 */
  await page.evaluate(() => KN.store.setCalPref(null, { shown: false, open: false }));
  await page.waitForTimeout(700);
  await holdAt(`${LR} .item-name`); await choose("複数を選択");
  await page.keyboard.press("Escape"); await page.waitForTimeout(350);
  c.check("Escape でやめる（印は残らない）", !(await bar()) && !(await page.$(".pick-row, .is-picked")));
  await holdAt(`${LR} .item-name`); await choose("複数を選択"); await tapAt(LR, 0);
  c.check("一つも選んでいなければ、道具は押せない", await bar().then((b) => b.n === "項目を選択" && b.off === b.do.split(",").length));
  const spots = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return { x: 33, y: r.top + r.height / 2 }; }), LR);
  const y0 = await page.evaluate(() => KN.app.scrollerOf(document.getElementById("screen-list")).scrollTop);
  const put = (type, p) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p.x, y: p.y, radiusX: 12, radiusY: 12, force: 1 }] : [] });
  await put("touchStart", spots[0]);
  for (let i = 0; i < 4; i++) for (let k = 1; k <= 4; k++) { await put("touchMove", { x: 33, y: spots[i].y + (spots[i + 1].y - spots[i].y) * k / 4 }); await page.waitForTimeout(16); }
  const five = (await bar()).on;
  await put("touchMove", spots[2]); await page.waitForTimeout(60);
  const three = (await bar()).on;
  await put("touchEnd"); await page.waitForTimeout(200);
  c.check("丸の列をなぞると続けて選べ、戻れば外れる。頁は送られない", five === 5 && three === 3 && (await bar()).on === 3 && await page.evaluate((y) => KN.app.scrollerOf(document.getElementById("screen-list")).scrollTop === y, y0), `${five} ${three}`);
  await page.evaluate(() => KN.store.setCalPref(null, { shown: true, open: false }));
  await page.waitForTimeout(700);
  const items = () => page.evaluate(() => KN.store.get().items.map((i) => i.id + (i.checked ? "済" : "") + (i.fav ? "★" : "")).join());
  const i0 = await items();
  await tool("すべて選択");
  const every = await bar();
  await tool("買うものから外す");
  const none = await items();
  await back();
  c.check("すべて選択 → 買うものから外す → 元の並びで戻る", every.on === every.rows && none === "" && (await items()) === i0, `${every.on}/${every.rows}`);
  await holdAt(`${LR} .item-name`); await choose("複数を選択"); await tapAt(LR, 1);
  const cats = () => page.evaluate(() => KN.store.get().products.map((p) => `${p.categoryId}${p.catManual ? "手" : ""}`).join());
  const c0 = await cats();
  await tool("カテゴリ");
  await page.locator(".note-pop.is-open .chip").last().click(); await page.waitForTimeout(700);
  const c1 = await cats();
  await back();
  c.check("カテゴリ：二品を同じ棚へ、元に戻せる", c1 !== c0 && (await cats()) === c0 && !(await bar()));

  /* ノート：タグ・移動・削除（子ノートは親と一緒） */
  await page.evaluate(async () => { const N = KN.notes; KN.app.showScreen("notes"); await new Promise((r) => setTimeout(r, 400));
    [["pk1", "手帖", ["甲"]], ["pk2", "", ["甲", "乙"]], ["pk3", "", []]].forEach(([id, notebook, tags]) => N.put({ ...N.draft(), id, title: `選ぶ${id}`, body: "本文", notebook, tags }));
    N.put({ ...N.draft(), id: "pk4", title: "選ぶ子", body: "本文", parent: "pk2" }); await new Promise((r) => setTimeout(r, 200)); KN.screens.notes.render(); });
  await page.waitForTimeout(400);
  await holdAt("#screen-notes .js-all"); await choose("複数を選択"); await page.waitForTimeout(500);
  c.check("「すべて」の札からも：一覧へ移って、何も選ばずに始まる", (await bar()).n === "項目を選択");
  const rowOf = (id) => `#screen-notes .notes-list .note-row[data-id="${id}"]`;
  for (const id of ["pk1", "pk2", "pk4"]) await tapAt(rowOf(id), 0);
  const notes = () => page.evaluate(() => ["pk1", "pk2", "pk3", "pk4"].map((id) => { const n = KN.notes.get(id); return `${n.notebook || "-"}:${n.tags.join("")}:${n.parent || ""}${n.deletedAt ? "消" : ""}${n.fav ? "★" : ""}`; }).join(" "));
  const n0 = await notes(), upd = await page.evaluate(() => KN.notes.get("pk1").updatedAt);
  await tool("タグ");
  await page.locator(".note-pop.is-open .chip", { hasText: "乙" }).click(); await page.waitForTimeout(150);
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  const n1 = await notes();
  c.check("タグ：選んだぜんぶに付く（前からのタグは残る。直した日は動かない）", n1 === "手帖:甲乙: -:甲乙: -:: -:乙:pk2" && !(await bar()) && await page.evaluate((u) => KN.notes.get("pk1").updatedAt === u, upd), n1);
  await back();
  c.check("タグも一回で戻る", (await notes()) === n0, await notes());
  await holdAt(`${rowOf("pk2")} .note-t`); await choose("複数を選択"); await tapAt(rowOf("pk4"), 0); await tapAt(rowOf("pk3"), 0);
  await tool("移動");
  await page.locator(".note-pop.is-open .chip", { hasText: "手帖" }).click(); await page.waitForTimeout(500);
  const n2 = await notes();
  await back();
  c.check("移動：親を選べば、子は親の中のまま一緒に。元に戻せる", n2 === "手帖:甲: 手帖:甲乙: 手帖:: 手帖::pk2" && (await notes()) === n0, n2);
  await holdAt(`${rowOf("pk2")} .note-t`); await choose("複数を選択"); await tapAt(rowOf("pk3"), 0);
  await tool("削除");
  const n3 = await notes();
  await back();
  c.check("削除：確かめずに「最近削除した項目」へ。元に戻せる", (n3.match(/消/g) || []).length === 3 && (await notes()) === n0, n3);
  await holdAt(`${rowOf("pk1")} .note-t`); await choose("複数を選択");
  await page.click('.tab[data-tab="diet"]', { force: true, timeout: 1500 }).catch(() => {});
  await page.evaluate(() => KN.app.showScreen("diet")); await page.waitForTimeout(700);
  c.check("席を移ると、選ぶのは終わる", !(await bar()) && !(await page.evaluate(() => KN.pickMany.isOn())));
  }

  /* 日付・カテゴリ・設定の行にも。お店とカテゴリは、消しても価格・棚ごと戻る */
  {
  const names = () => page.evaluate(() => [...document.querySelectorAll(".note-pop .note-pop-item .note-pop-main > span:first-child")].map((b) => b.textContent.trim()).join());
  const close = async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(300); };
  await page.evaluate(() => { KN.store.loadSample(); KN.app.showScreen("todo"); }); await page.waitForTimeout(700);
  await page.locator('#screen-todo .seg-btn[data-face="week"]').click(); await page.waitForTimeout(700);
  await page.$eval("#screen-todo .wk-day.is-today", (e) => e.scrollIntoView({ block: "center" })); await page.waitForTimeout(200);   // 日曜は週のいちばん下で、下の帯に隠れる
  await holdAt("#screen-todo .wk-day.is-today"); const d1 = await names(); await close();
  /* 升（運べる）は持ち上げる側が長押しを受けるが、本物の指でも同じ小窓。運ばずにすぐ払えば週送り。 */
  const up = await page.evaluate(() => { const d = KN.util.weekOf(KN.util.todayKey()).to; return [KN.store.addTodo({ title: "升の試し", due: d }).id, d]; }); await page.waitForTimeout(500);
  const upSel = `#screen-todo .day-slide:not(.is-peek) .wk-ev[data-id="${up[0]}"]`;
  await page.$eval(upSel, (e) => e.scrollIntoView({ block: "center" })); await page.waitForTimeout(200);
  await holdAt(upSel); const d0 = await names(); await close();
  const p0 = await page.$eval(upSel, (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }), w0 = await page.evaluate(() => KN.util.weekOf(KN.screens.todo.day()).from);
  await touch(cdp)(p0[0] + 60, p0[1], -160); await page.waitForTimeout(900);
  const w1 = await page.evaluate((i) => [KN.util.weekOf(KN.screens.todo.day()).from, KN.store.getTodo(i).due], up[0]);
  c.check("週の升：指で押さえると升の小窓（時刻・複製…）。すぐ払えば次の週で、升は動かない", /時刻を設定/.test(d0) && /複製/.test(d0) && w1[0] > w0 && w1[1] === up[1], JSON.stringify([d0, w0, w1]));
  c.check("週の日付：暦の日と同じ候補", d1 === "やることを追加,この日の日記,この日の健康,この日の買い物", d1);
  await page.evaluate(() => KN.app.showScreen("prices")); await page.waitForTimeout(700);
  await holdAt("#screen-prices .chip-row .chip:nth-child(2)"); const d2 = await names(); await close();
  c.check("価格のカテゴリの札：その棚に足す・設定", /^商品を追加(,一覧を共有)?,カテゴリの設定$/.test(d2), d2);
  await page.evaluate(() => KN.store.update((s) => s.products.forEach((p) => p.prices.forEach((q) => { delete q.id; }))));   // 印の無い古い価格も、残らず戻る
  const all = () => page.evaluate(() => { const s = KN.store.get(); return JSON.stringify([s.stores, s.categories, s.products.map((p) => [p.id, p.categoryId, p.prices])]); });
  for (const [id, want] of [["stores", "地図で開く,削除"], ["cats", "商品を表示,削除"]]) {
    await page.evaluate((id) => { KN.app.showScreen("settings"); KN.screens.settings.goTo([{ id: "" }, { id: "tasks" }, { id }]); }, id); await page.waitForTimeout(800);
    const was = await all(); await holdAt(".manage-row"); const got = await names();
    await choose("削除"); await page.locator(".sheet.is-open button", { hasText: /^削除$/ }).last().click(); await page.waitForTimeout(500);
    const gone = await all(); await page.locator("#toast-root .toast-action").last().click(); await page.waitForTimeout(400);
    c.check(`設定の${id}：押さえて止まると候補。消しても元どおり戻る`, got === want && gone !== was && (await all()) === was, `${got} ${gone !== was}`);
  }
  }

  c.check("ページのエラーなし（後半）", errors.length === 0, errors.join("\n"));
  await browser.close();
  }
})();
