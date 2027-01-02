/* 済ませた時刻を直す・食事の枠をその場の小窓で書く（2026年10月3日）。
   - 今日の面で済ませると、トーストに押した時刻と「時刻」「元に戻す」
   - 「時刻」で車輪の小窓が出て、閉じると doneAt の時と分だけが変わる（日はそのまま）
   - 行の ✓ 時刻を押しても同じ小窓が出る
   - 食事の枠を押すと、紙でも浮いた小窓でもなく、その枠がその場で書く欄になる。前に書いた
     言葉が候補に出て、押すと入る。打っても枠の高さは揺れない。ほかのタブを押すと閉じて保存
   - 候補を押しても書いてあったもの・打ちかけは消えない（区切りの打ち忘れも）。書く間の組み直しは預かる */
const { open, checker } = require("./lib");

(async () => {
  const c = checker("done-time");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 3, 14, 7)); },
  });
  const id = await page.evaluate(() => KN.store.addTodo({ title: "洗濯", due: KN.util.todayKey(), time: "09:00" }).id);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(600);
  await page.locator(`.tl-row[data-todo-id="${id}"] button.check:visible`).first().click();
  await page.waitForTimeout(900);
  const toast = await page.evaluate(() => [...document.querySelectorAll(".toast-action")].map((b) => b.textContent.trim()));
  const msg = await page.evaluate(() => (document.querySelector(".toast-msg") || {}).textContent || "");
  c.check("トーストに押した時刻", msg.includes("14:07"), msg);
  c.check("トーストに「時刻」と「元に戻す」", toast.join(",") === "時刻,元に戻す", toast.join(","));

  await page.click(".toast-action");
  await page.waitForTimeout(400);
  c.check("車輪の小窓が出る", await page.evaluate(() => document.querySelectorAll(".note-pop.done-at-pop .note-wheel").length === 2));
  await page.evaluate(() => {
    const [h, m] = document.querySelectorAll(".done-at-pop .note-wheel");
    h.scrollTop = 11 * 40; m.scrollTop = 30 * 40 + 17;   // 行の途中で止める
  });
  await page.waitForTimeout(900);
  const off = await page.evaluate(() => document.querySelectorAll(".done-at-pop .note-wheel")[1].scrollTop % 40);
  c.check("途中で止めても行へ寄る", off === 0, off);
  c.check("小窓に OK", await page.evaluate(() => !!document.querySelector(".done-at-pop .when-ok")));
  /* 覆いの外寄り（真ん中は、トーストから上へ開いた小窓が掛かることがある）。 */
  await page.click(".note-pop-cover", { position: { x: 12, y: 12 } });
  await page.waitForTimeout(400);
  const d = await page.evaluate((i) => { const x = new Date(KN.store.getTodo(i).doneAt); return [x.getDate(), x.getHours(), x.getMinutes()]; }, id);
  c.check("閉じると 11:30 に直り、日はそのまま", d.join() === "3,11,30", d.join());
  const msg2 = await page.evaluate(() => (document.querySelector(".toast-msg") || {}).textContent || "");
  c.check("直したトーストに新しい時刻", msg2.includes("11:30"), msg2);

  await page.waitForTimeout(300);
  await page.evaluate(() => { const m = document.querySelector("#screen-todo .tl-marks"); if (m.getAttribute("aria-expanded") !== "true") m.click(); });   // 済ませたものは板の頭の印。押すと一行ずつ
  const chip = page.locator(`#screen-todo [data-todo-id="${id}"] button.tl-doneat:visible`).first();
  c.check("行に押せる済ませた時刻", (await chip.textContent()).includes("11:30"));
  await chip.click();
  await page.waitForTimeout(400);
  const hm = await page.evaluate(() => [...document.querySelectorAll(".done-at-pop [aria-selected=true]")].map((r) => r.textContent));
  c.check("行から開いた小窓は今の時刻に合っている", hm.join() === "11時,30分", hm.join());
  await page.click(".done-at-pop .when-ok");
  await page.waitForTimeout(300);
  c.check("回さずに閉じれば変わらない", await page.evaluate((i) => new Date(KN.store.getTodo(i).doneAt).getMinutes() === 30, id));
  c.check("詳細の紙は開かない", !(await page.$(".sheet")));

  /* 日付なしの用事も、済ませた日の「済ませたもの」に出る（due が無い） */
  const nd = await page.evaluate(() => { const t = KN.store.addTodo({ title: "日付なし" }); return t.id; });
  await page.evaluate((i) => KN.store.toggleTodo(i), nd);
  await page.waitForTimeout(300);
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(600);
  c.check("日付なしを済ませたら、印と開いた行に出る", await page.locator(`#screen-todo .tl-mark[data-flip="${nd}"]`).count() === 1 && await page.locator(`#screen-todo .tl-done-row[data-todo-id="${nd}"]`).count() === 1);

  /* 食事の枠 */
  await page.evaluate(() => {
    const y = KN.util.shiftDay(KN.util.todayKey(), -1);
    KN.store.setSlotMemo(y, "breakfast", "納豆 ごはん 味噌汁");
    KN.store.setSlotMemo(KN.util.shiftDay(y, -1), "breakfast", "納豆、トースト");
    KN.store.setSlotMemo(KN.util.shiftDay(y, -2), "breakfast", "納豆 トースト");
    KN.store.setSlotMemo(KN.util.shiftDay(y, -3), "breakfast", "機内食");
    KN.store.setSlotMemo(y, "dinner", "カレー");
    KN.store.setSlotMemo(KN.util.shiftDay(y, -1), "dinner", "カレー");
    KN.store.setSlotMemo(KN.util.shiftDay(y, -2), "dinner", "カレー");
    KN.app.showScreen("diet");
  });
  await page.waitForTimeout(700);
  const nameY = () => page.evaluate(() => document.querySelector('#screen-diet .diet-slot[data-slot="breakfast"] .diet-slot-name').getBoundingClientRect().top), y0 = await nameY();
  await page.click('#screen-diet .diet-slot-view[data-slot="breakfast"]');
  await page.waitForTimeout(400);
  const y1 = await nameY();
  c.check("空の枠を開いても、名前はその場のまま（行の高さを変えたら --mid の元も）", Math.abs(y1 - y0) < 1, `${y0} → ${y1}`);
  const pop = await page.evaluate(() => ({
    sheet: !!document.querySelector(".sheet, .note-pop"),
    inPlace: !!document.querySelector('#screen-diet .diet-slots > .diet-slot-edit[data-slot="breakfast"]'),
    h: document.querySelector(".diet-slot-edit").offsetHeight,
    ta: !!document.querySelector(".diet-slot-edit textarea"),
    focus: document.activeElement && document.activeElement.matches(".diet-slot-edit textarea"),
    cands: [...document.querySelectorAll(".diet-slot-cands .chip")].map((b) => b.textContent),
  }));
  c.check("紙も小窓も出さず、その枠がその場で欄になる", !pop.sheet && pop.ta && pop.inPlace, JSON.stringify(pop));
  c.check("欄に focus", pop.focus);
  c.check("前に書いた言葉が候補に（多い順に納豆が先）", pop.cands[0] === "納豆" && pop.cands.includes("トースト"), pop.cands.join(","));
  c.check("一度きり・ほかの枠のものは何も打たなければ出ない", !pop.cands.includes("機内食") && !pop.cands.includes("カレー") && !pop.cands.includes("ごはん"), pop.cands.join(","));
  await page.keyboard.type("機");
  await page.waitForTimeout(100);
  const rare = await page.evaluate(() => [...document.querySelectorAll(".diet-slot-cands .chip")].map((b) => b.textContent));
  c.check("打てばまれなものも出る（機 → 機内食）", rare.join() === "機内食", rare.join());
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(100);
  await page.keyboard.type("と");
  await page.waitForTimeout(100);
  const narrowed = await page.evaluate(() => [...document.querySelectorAll(".diet-slot-cands .chip")].map((b) => b.textContent));
  c.check("打ちかけで絞る（と → トースト）", narrowed.join() === "トースト", narrowed.join());
  const h2 = await page.evaluate(() => document.querySelector(".diet-slot-edit").offsetHeight);
  c.check("候補の数が変わっても枠の高さは同じ", h2 === pop.h, `${pop.h} → ${h2}`);
  await page.click(".diet-slot-cands .chip");
  const val = await page.evaluate(() => document.querySelector(".diet-slot-edit textarea").value);
  c.check("押すと打ちかけが置き換わる", val === "トースト ", JSON.stringify(val));
  const after = await page.evaluate(() => [...document.querySelectorAll(".diet-slot-cands .chip")].map((b) => b.textContent));
  c.check("入れた言葉は候補から外れる", !after.includes("トースト") && after.includes("納豆"), after.join());
  await page.click('#screen-diet .diet-slot-view[data-slot="lunch"]');
  await page.waitForTimeout(300);
  const sw = await page.evaluate(() => ({
    saved: KN.store.slotMemo(KN.util.todayKey(), "breakfast"),
    row: (document.querySelector('#screen-diet .diet-slot-view[data-slot="breakfast"] .diet-slot-text') || {}).textContent || "",
    lunch: !!document.querySelector('#screen-diet .diet-slot-edit[data-slot="lunch"]'),
    n: document.querySelectorAll(".diet-slot-edit").length,
  }));
  c.check("別の枠を押すと、前の枠は保存して一行に戻り、押した枠が開く",
    sw.saved === "トースト" && sw.row.includes("トースト") && sw.lunch && sw.n === 1, JSON.stringify(sw));
  await page.keyboard.type("そば");
  /* 打っているあいだはタブの帯が隠れるので、キーボードを閉じて（blur）から。 */
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(300);
  const blurred = await page.evaluate(() => document.querySelectorAll(".diet-slot-edit").length);
  c.check("キーボードを閉じると枠は一行に戻る", blurred === 0, String(blurred));
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(500);
  const gone = await page.evaluate(() => ({
    edit: document.querySelectorAll(".diet-slot-edit").length,
    pop: document.querySelectorAll(".note-pop").length,
    lunch: KN.store.slotMemo(KN.util.todayKey(), "lunch"),
  }));
  c.check("タブを移ると閉じて保存し、何も残らない", !gone.edit && !gone.pop && gone.lunch === "そば", JSON.stringify(gone));

  /* キーボードの代わりに、見える高さを縮める（app.js の fit が殻を縮める）。 */
  await page.click('.tab[data-tab="diet"]');
  await page.waitForTimeout(600);
  await page.click('#screen-diet .diet-slot-view[data-slot="snack"]');
  await page.waitForTimeout(300);
  const sc0 = await page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-diet")).scrollTop);
  await page.setViewportSize({ width: 390, height: 520 });
  await page.waitForTimeout(1200);
  const up = await page.evaluate(() => {
    const sc = KN.app.scrollerOf(document.querySelector("#screen-diet"));
    const box = document.querySelector(".diet-slot-edit").getBoundingClientRect();
    const room = document.querySelector("#screen-diet .diet-kb-room");
    return { top: sc.scrollTop, room: room ? room.offsetHeight : 0, bottom: box.bottom, vh: document.getElementById("app").getBoundingClientRect().bottom };
  });
  c.check("縮んだら候補の列まで見えるところへ上へ送り、余白を残す",
    up.top > sc0 && up.room > 0 && up.bottom <= up.vh, JSON.stringify({ sc0, ...up }));
  await page.evaluate(() => document.activeElement.blur());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const back = await page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-diet")).scrollTop);
  c.check("キーボードをしまっても紙は下がらない", back === up.top, `${up.top} → ${back}`);

  /* 候補を押しても、書いてあったもの・打ちかけは消さない（打ちかけの続きの言葉だけ差し替える）。 */
  await page.evaluate(() => KN.yomi.learn("納豆", "なっとう"));
  const slotTa = ".diet-slot-edit textarea";
  const chipsNow = () => page.$$eval(".diet-slot-cands .chip", (bs) => bs.map((b) => b.textContent));
  await page.click('#screen-diet .diet-slot-view[data-slot="breakfast"]');   // 「トースト」が入っている
  await page.waitForTimeout(300);
  await page.click(".diet-slot-cands .chip >> text=納豆");
  c.check("書いてある枠を開いて候補を押すと、前の言葉は残り後ろへ足す", await page.inputValue(slotTa) === "トースト 納豆 ",
    JSON.stringify(await page.inputValue(slotTa)));
  await page.fill(slotTa, "");
  await page.keyboard.type("カレーなっ");
  const forgot = await chipsNow();
  await page.click(".diet-slot-cands .chip >> text=納豆");
  c.check("区切りを打ち忘れても（カレーなっ）後ろの打ちかけで引き、押すと前の言葉は残る",
    forgot.includes("納豆") && await page.inputValue(slotTa) === "カレー 納豆 ", `${forgot.join()} → ${await page.inputValue(slotTa)}`);
  await page.keyboard.type("ヨーグルト");
  const none = await chipsNow();
  await page.click(".diet-slot-cands .chip >> text=トースト");
  c.check("当たる候補が無い言葉のあとは、いつもの候補を出し、押すと打った言葉を残して足す",
    none.join() === "トースト" && await page.inputValue(slotTa) === "カレー 納豆 ヨーグルト トースト ", `${none.join()} → ${await page.inputValue(slotTa)}`);
  await page.fill(slotTa, "納豆 機");
  await page.keyboard.press("End");
  const atEnd = await chipsNow();
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(50);
  const moved = await chipsNow();
  c.check("カーソルだけ動かしても、候補はその位置の打ちかけに合う", atEnd.join() === "機内食" && moved.join() === "トースト",
    `${atEnd.join()} → ${moved.join()}`);

  /* 書いているあいだに外から組み直しが来ても（中継所・同期の書き込み、30秒の時計）、欄は消えず打ち続けられる。 */
  await page.keyboard.press("End");
  await page.evaluate(() => {
    KN.store.update((s) => { s.settings.relayInboxAt = Date.now(); });
    KN.screens.diet.render();
  });
  await page.waitForTimeout(100);
  await page.keyboard.type("x");
  const kept = await page.evaluate((s) => ({ on: document.activeElement === document.querySelector(s), v: document.querySelector(s).value }), slotTa);
  c.check("書いているあいだに記録が書かれても、欄は残り続けて打てる", kept.on && kept.v === "納豆 機x", JSON.stringify(kept));
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(300);
  const caught = await page.evaluate(() => ({
    edit: document.querySelectorAll(".diet-slot-edit").length,
    memo: KN.store.slotMemo(KN.util.todayKey(), "breakfast"),
    row: (document.querySelector('#screen-diet .diet-slot-view[data-slot="breakfast"] .diet-slot-text') || {}).textContent || "",
  }));
  c.check("閉じると保存して、預かった組み直しをする", !caught.edit && caught.memo === "納豆 機x" && caught.row.includes("機x"), JSON.stringify(caught));

  /* 前にAIに推した食品の kcal を覚え、数の無い枠のメモに「約」で当てる（保存はしない）。
     名前の括弧は外して引く・その日の枠の言葉と一対一に当たれば書いた言葉でも引く。 */
  const mem = await page.evaluate(() => {
    const U = KN.util, S = KN.store, D = KN.diet, t = U.todayKey(), old = U.shiftDay(t, -5);
    const ai = (name, slot, kcal) => ({ name, slot, kcal, p: 5, f: 3, c: 10, from: "ai", estimated: true });
    S.setSlotMemo(old, "breakfast", "納豆");
    S.setSlotMemo(old, "dinner", "ご飯 みそ汁");
    S.setDayMemo(old, "", [ai("納豆（1パック）", "breakfast", 90), ai("白ご飯（茶碗1杯）", "dinner", 250), ai("味噌汁", "dinner", 40)], { kcal: 380 });
    S.setSlotMemo(t, "dinner", "ご飯、カレー");
    const before = (S.mealsOfDay(t).find((m) => m.slot === "breakfast") || {}).items;
    const st = D.slotTotals(t), tot = D.dayTotals(t);
    const loose = U.shiftDay(t, -6);
    S.setSlotMemo(loose, "breakfast", "納豆");
    S.setDayMemo(loose, "", [{ name: "AI推計", kcal: 500, from: "ai", estimated: true }], { kcal: 500 });
    const after = (S.mealsOfDay(t).find((m) => m.slot === "breakfast") || {}).items;
    return { b: st.breakfast, d: st.dinner, kcal: tot.kcal, est: tot.estimated, p: tot.p,
      kept: JSON.stringify(before) === JSON.stringify(after) && !after.length,
      loose: D.guessedItems(loose).length };
  });
  c.check("覚えた kcal を数の無い枠に当てる（納豆 90・ご飯→白ご飯 250・当たらない言葉は数えない）",
    mem.b === 90 && mem.d === 250 && mem.kcal === 340 && mem.est && mem.p === 10, JSON.stringify(mem));
  c.check("当てた数は記録に書かない", mem.kept, JSON.stringify(mem));
  c.check("一日まるごとの推計がある日は当てない（二度数えない）", mem.loose === 0, JSON.stringify(mem));
  await page.evaluate(() => KN.screens.diet.render());
  await page.waitForTimeout(300);
  const rowK = await page.evaluate(() => (document.querySelector('#screen-diet .diet-slot-view[data-slot="breakfast"] .diet-slot-kcal') || {}).textContent || "");
  c.check("枠の行に覚えた kcal が出る", rowK === "90", rowK);
  const unc = await page.evaluate(() => ["breakfast", "dinner"].map((sl) =>
    [...document.querySelectorAll(`#screen-diet .diet-slot-view[data-slot="${sl}"] .is-uncounted`)].map((e) => e.textContent).join(",")));
  c.check("枠の kcal に入っていない言葉だけ薄く（機x・カレー）", unc[0] === "機x" && unc[1] === "カレー", JSON.stringify(unc));
  await page.click('#screen-diet .diet-slot-view[data-slot="breakfast"]');
  await page.waitForTimeout(300);
  await page.keyboard.press("End");
  await page.keyboard.type(" ご");
  await page.waitForTimeout(100);
  const live = await page.evaluate(() => ({
    chips: [...document.querySelectorAll(".diet-slot-cands .chip")].map((b) => b.textContent),
    head: document.querySelector(".diet-slot-edit .diet-slot-kcal").textContent,
  }));
  c.check("候補の札に覚えた kcal を添える", live.chips.includes("ご飯250"), live.chips.join(","));
  await page.click(".diet-slot-cands .chip >> text=ご飯");
  await page.waitForTimeout(100);
  const head2 = await page.evaluate(() => document.querySelector(".diet-slot-edit .diet-slot-kcal").textContent);
  c.check("打つ・札を押すたびに見出しの kcal を当て直す", live.head === "90" && head2 === "340", `${live.head} → ${head2}`);
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(300);
  const pasted = await page.evaluate(() => {
    const t = KN.util.todayKey();
    KN.store.setDayMemo(t, "", [{ name: "納豆", slot: "breakfast", kcal: 100, from: "ai", estimated: true }], { kcal: 100 });
    return KN.diet.slotTotals(t).breakfast;
  });
  c.check("その日にAIの推計を貼れば、そちらに替わる（貼った納豆は100、数の無いご飯だけ覚えた250）", pasted === 350, String(pasted));
  await page.evaluate(() => {
    const S = KN.store, t = KN.util.todayKey();
    S.setSlotMemo(t, "lunch", "カントリーマーム2枚");
    S.setDayMemo(t, "", [{ name: "カントリーマアム", slot: "lunch", kcal: 96, p: 1, f: 4, c: 14, from: "ai", estimated: true }], { kcal: 96 });
    KN.screens.diet.render();
    return null;
  });
  await page.waitForTimeout(300);
  const uncL = await page.evaluate(() => document.querySelectorAll('#screen-diet .diet-slot-view[data-slot="lunch"] .is-uncounted').length);
  c.check("貼った推計がある枠は、名前が違っても薄くしない", uncL === 0, String(uncL));

  /* 一部の品だけ推計済みの枠（夕食に親子丼の数があり、お菓子は数なし）：覚えたお菓子の数も枠の合計に入る */
  const part = await page.evaluate(() => {
    const U = KN.util, S = KN.store, D = KN.diet, old = U.shiftDay(U.todayKey(), -9), d = U.shiftDay(U.todayKey(), -8);
    const ai = (name, kcal) => ({ name, slot: "dinner", kcal, p: 1, f: 1, c: 1, from: "ai", estimated: true });
    S.setSlotMemo(old, "dinner", "おかし");
    S.setDayMemo(old, "", [ai("おかし", 140)], { kcal: 140 });
    S.setSlotMemo(d, "dinner", "親子丼 おかし");
    S.setDayMemo(d, "", [ai("親子丼", 850)], { kcal: 850 });
    return { dinner: D.slotTotals(d).dinner, day: D.dayTotals(d).kcal };
  });
  c.check("一部だけ数のある枠にも、覚えた言葉の数が合計へ入る（850+140）", part.dinner === 990 && part.day === 990, JSON.stringify(part));

  c.check("ページのエラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  c.done();
})();
