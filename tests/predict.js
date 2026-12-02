/* 打つときの予測：前に書いた題の札（やること。T3：手順・予定｜やること・仕事｜くらしも借り、手順は×で外せる）・変換前の平仮名で漢字の言葉を引く（js/yomi.js）・
   言い切った時刻は早く欄へ移す（screen-todo.js の liveWait）・変換中に札を押しても打てる（KN.util.putText）・題を書いた日はローカル（日本時間）。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/predict.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("predict");
  const { browser, page, errors } = await open();

  /* 覚える：data-yomi の欄で「びょういん」→「病院」と変換した、を出来事で再現。 */
  const learned = await page.evaluate(() => {
    const el = document.createElement("textarea");
    el.setAttribute("data-yomi", "");
    document.body.append(el);
    const fire = (type, data) => el.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
    fire("compositionstart", ""); fire("compositionupdate", "びょう"); fire("compositionupdate", "びょういん"); fire("compositionend", "病院");
    const other = document.createElement("textarea");
    document.body.append(other);
    other.dispatchEvent(new CompositionEvent("compositionstart", { data: "", bubbles: true }));
    other.dispatchEvent(new CompositionEvent("compositionupdate", { data: "ひみつ", bubbles: true }));
    other.dispatchEvent(new CompositionEvent("compositionend", { data: "秘密", bubbles: true }));
    el.remove(); other.remove();
    return {
      head: KN.yomi.hit("病院へ行く", "びょう"),
      none: KN.yomi.hit("病院へ行く", "かい"),
      mixed: KN.yomi.hit("病院へ行く", "びょういんへ"),
      notMine: KN.yomi.hit("秘密", "ひみ"),
      kept: JSON.parse(localStorage.getItem("kaimono-note-yomi") || "{}")["病院"],
    };
  });
  t.check("変換前の平仮名で頭が合う", learned.head === 0, JSON.stringify(learned));
  t.check("合わない言葉は出ない", learned.none === -1);
  t.check("覚えた漢字の先へ続けて打っても引ける", learned.mixed === 0);
  t.check("data-yomi の無い欄の変換は覚えない", learned.notMine === -1);
  t.check("読みは記録の外の控えに", learned.kept === "びょういん");

  /* やることの足す紙：前に書いた題の札。 */
  await page.evaluate(() => {
    const d = (n) => KN.util.shiftDay(KN.util.todayKey(), -n);
    KN.store.update((s) => {
      s.todos = [];
      [1, 3, 8].forEach((n, i) => s.todos.push({ id: "p" + i, title: "病院へ行く", due: d(n), done: true, minutes: 30, icon: null, repeat: null,
        kind: i ? null : "event", side: i ? null : "work",
        subs: i ? [] : [{ id: "a", title: "保険証", done: true }, { id: "b", title: "薬手帳", done: true }] }));
      s.todos.push({ id: "q1", title: "ゴミ袋を買う", due: d(40), done: true, repeat: null, subs: [] });
      s.todos.push({ id: "r1", title: "ゴミ出し", due: KN.util.todayKey(), done: false, repeat: "daily", subs: [] });
      s.todos.push({ id: "r2", title: "ゴミ出し", due: d(1), done: true, trace: true, repeat: null, subs: [] });
    });
    KN.app.showScreen("todo");
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('button[aria-label="やることを追加"]').click());
  await page.waitForSelector(".js-title");
  await page.waitForTimeout(300);
  const chips = () => page.$$eval(".js-cands .chip", (bs) => bs.map((b) => b.textContent));
  const first = await chips();
  t.check("打つ前は、くり返し書く題だけ", first.length === 1 && first[0] === "病院へ行く", JSON.stringify(first));
  const title = page.locator(".js-title");
  await title.click();
  await page.keyboard.type("びょう");
  t.check("平仮名で打ちかけても漢字の題が出る", (await chips()).includes("病院へ行く"));
  await page.fill(".js-title", "");
  await page.keyboard.type("ごみ");
  const gomi = await chips();
  t.check("続いているくり返しは出さない", !gomi.includes("ゴミ出し"), JSON.stringify(gomi));
  t.check("めったに書かない題も、打てば出る（片仮名も平仮名で）", gomi.includes("ゴミ袋を買う"));
  await page.fill(".js-title", "");
  await page.keyboard.type("びょう");
  await page.click(".js-cands .chip");
  t.check("押すと題がその言葉に", await title.inputValue() === "病院へ行く", await title.inputValue());
  const lentOut = await page.evaluate(() => ({
    subs: [...document.querySelectorAll(".js-subs .js-sub")].map((x) => x.value),
    on: [...document.querySelectorAll(".js-subs .js-sub-check")].some((b) => b.classList.contains("is-on")),
    kind: document.querySelector('.js-kind [aria-pressed="true"]').dataset.v,
    side: document.querySelector(".js-side").getAttribute("aria-pressed") === "true" ? "work" : "life",
  }));
  t.check("T3：いちばん新しい回の手順（済みの印は借りない）・予定・仕事も付く",
    lentOut.subs.join("|") === "保険証|薬手帳" && !lentOut.on && lentOut.kind === "event" && lentOut.side === "work", JSON.stringify(lentOut));
  await page.click(".js-subs .sub-line:first-child .js-sub-del");
  await page.click(".js-save");
  await page.waitForTimeout(400);
  const made = await page.evaluate(() => KN.store.get().todos.filter((x) => x.title === "病院へ行く" && !x.done)
    .map((x) => ({ subs: (x.subs || []).map((y) => y.title + (y.done ? "+" : "")), side: x.side, kind: x.kind })));
  t.check("T3：借りた手順は×で外せて、残りが入る", made.length === 1 && made[0].subs.join("|") === "薬手帳"
    && made[0].side === "work" && made[0].kind === "event", JSON.stringify(made));
  await page.evaluate(() => document.querySelector('button[aria-label="やることを追加"]').click());
  await page.waitForSelector(".js-title");
  await page.waitForTimeout(300);
  // 仕事の札は一つ。押して外す＝自分で くらし を選んだ
  await page.click(".js-side");
  await page.click(".js-side");
  await title.click();
  await page.keyboard.type("びょう");
  await page.click(".js-cands .chip");
  t.check("T3：自分で選んだ くらし は替えない", await page.evaluate(() =>
    document.querySelector(".js-side").getAttribute("aria-pressed") === "false"));

  /* 言い切った時刻は早く移る。「10時」は少し待つ。 */
  await page.fill(".js-title", "");
  await page.keyboard.type("歯医者 10:30");
  await page.waitForTimeout(450);
  t.check("10:30 は 0.45 秒以内に移る", await title.inputValue() === "歯医者", await title.inputValue());
  await page.fill(".js-title", "");
  await page.keyboard.type("歯医者 10時");
  await page.waitForTimeout(300);
  t.check("「10時」はすぐには移さない（半が続きうる）", await title.inputValue() === "歯医者 10時", await title.inputValue());
  await page.waitForTimeout(400);
  t.check("「10時」も止まれば移る", await title.inputValue() === "歯医者", await title.inputValue());

  /* 変換の途中（下線の字）で札を押しても、そのあと打てる（iPhone で一字も入らなくなった。KN.util.putText）。
     決めてから差し替える＝始まった変換はみな終わっている。CDP の変換は Chromium だけ。やること・食事の枠。 */
  t.check("エラーなし", errors.length === 0, errors.join("|"));
  await browser.close();

  if (process.env.KN_BROWSER !== "webkit") {
    const b2 = await open();
    const p2 = b2.page;
    const cdp = await p2.context().newCDPSession(p2);
    const ime = (text) => cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    await p2.evaluate(() => {
      window.__ime = { start: 0, end: 0 };
      document.addEventListener("compositionstart", () => window.__ime.start++, true);
      document.addEventListener("compositionend", () => window.__ime.end++, true);
      const y = KN.util.todayKey();
      [1, 2, 3].forEach((n) => KN.store.setSlotMemo(KN.util.shiftDay(y, -n), "breakfast", "納豆"));
      KN.store.update((s) => { [1, 3, 8].forEach((n, i) => s.todos.push({ id: "p" + i, title: "病院へ行く", due: KN.util.shiftDay(y, -n), done: true, subs: [] })); });
      KN.yomi.learn("納豆", "なっとう");
      KN.yomi.learn("病院", "びょういん");
    });
    const tryIme = async (name, sel, chip, kana, want) => {
      await ime(kana);
      await p2.waitForTimeout(80);
      await p2.click(chip);
      /* 同じ欄を同じ拍に離して戻しても iPhone には届かない（12月2日の実機）。押した拍は見えない欄が持ち、
         百数十ms後に置いて戻る。 */
      const mid = await p2.evaluate((s) => ({ away: document.activeElement !== document.querySelector(s), held: !!document.querySelector('textarea[aria-hidden="true"]') }), sel);
      t.check(`${name}：変換中に押すと、キーボードを別の欄へ一度渡す`, mid.away && mid.held, JSON.stringify(mid));
      await p2.waitForTimeout(400);
      const at = await p2.evaluate((s) => ({ v: document.querySelector(s).value, on: document.activeElement === document.querySelector(s), left: document.querySelectorAll('textarea[aria-hidden="true"]').length, ...window.__ime }), sel);
      t.check(`${name}：変換中に押しても、変換を決めてから差し替える`, at.v === want && at.on && at.start === at.end && !at.left, JSON.stringify(at));
      await ime("に");
      await cdp.send("Input.insertText", { text: "に" });
      await p2.keyboard.press("Backspace");
      await p2.keyboard.type("を");
      const v = await p2.evaluate((s) => document.querySelector(s).value, sel);
      t.check(`${name}：押したあとも打てる・消せる`, v === want + "を", v);
    };
    await p2.evaluate(() => KN.app.showScreen("diet"));
    await p2.waitForTimeout(700);
    await p2.click('#screen-diet .diet-slot-view[data-slot="breakfast"]');
    await p2.waitForTimeout(300);
    await tryIme("食事の枠", ".diet-slot-edit textarea", ".diet-slot-cands .chip", "なっと", "納豆 ");
    /* 区切りを打ち忘れ、決めた字（ごはん）に続けて変換を始めても、変換の頭から引き、押すと前の字は残る。 */
    await p2.fill(".diet-slot-edit textarea", "");
    await cdp.send("Input.insertText", { text: "ごはん" });
    await ime("なっと");
    await p2.waitForTimeout(80);
    await p2.click(".diet-slot-cands .chip >> text=納豆");
    await p2.waitForTimeout(400);
    await p2.keyboard.type("を");
    const glued = await p2.evaluate(() => document.querySelector(".diet-slot-edit textarea").value);
    t.check("食事の枠：続けて変換した打ちかけで引き、前の字を残して差し替える", glued === "ごはん 納豆 を", glued);
    await p2.evaluate(() => { KN.app.showScreen("todo"); });
    await p2.waitForTimeout(300);
    await p2.evaluate(() => document.querySelector('button[aria-label="やることを追加"]').click());
    await p2.waitForSelector(".sheet.is-open .js-title");
    await p2.waitForTimeout(300);
    await p2.focus(".sheet.is-open .js-title");
    await tryIme("やること", ".sheet.is-open .js-title", ".sheet.is-open .js-cands .chip", "びょう", "病院へ行く");
    t.check("エラーなし（変換）", b2.errors.length === 0, b2.errors.join("|"));
    await b2.browser.close();
  }

  /* 題を書いた日はローカルの日（store.todoTitles。前は createdAt・doneAt の頭10字＝UTC の日で数えていた）。
     日本時間の朝8時と10時に書いた題は一日ぶん＝くり返し書く題ではない。夜23時と翌1時は二日ぶん。 */
  {
    const b3 = await open({ timezoneId: "Asia/Tokyo" });
    const r = await b3.page.evaluate(() => {
      const U = KN.util;
      const at = (back, h) => { const d = U.dayDate(U.shiftDay(U.todayKey(), -back)); d.setHours(h); return d.toISOString(); };
      KN.store.update((s) => {
        s.todos = [
          { id: "m1", title: "朝の題", createdAt: at(1, 8), subs: [] },
          { id: "m2", title: "朝の題", createdAt: at(1, 10), subs: [] },
          { id: "n1", title: "夜の題", createdAt: at(2, 23), subs: [] },
          { id: "n2", title: "夜の題", doneAt: at(1, 1), done: true, subs: [] },
        ];
      });
      const of = (title) => (KN.store.todoTitles().find((e) => e.title === title) || {}).often;
      return { morning: of("朝の題"), night: of("夜の題") };
    });
    t.check("同じ日に二度書いた題は、くり返し書く題にしない（日はローカル）", r.morning === false, JSON.stringify(r));
    t.check("日をまたいで二度書いた題は、くり返し書く題", r.night === true, JSON.stringify(r));
    t.check("エラーなし（日の数え方）", b3.errors.length === 0, b3.errors.join("|"));
    await b3.browser.close();
  }
  t.done();
})();
