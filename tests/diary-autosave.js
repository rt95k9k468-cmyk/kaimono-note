/* 日記の紙の自動保存（2026年10月7日・利用者「運転しながら音声入力で書く。落ちても消えないように」）。
   - 手が止まらずに字が増え続けても（音声入力）、3 秒おきには保存される
   - 保存待ちの途中で裏へ回る（visibilitychange）・閉じられる（pagehide）と、その場で保存される
   - 何も打たずに裏へ回っても、記録はできない
   日記の本文は試験用の無難な字だけ。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/diary-autosave.js */
const { open, checker, pen } = require("./lib");

(async () => {
  const c = checker("diary-autosave");
  const { browser, page, errors } = await open({ viewport: { width: 390, height: 844 } });

  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(500);
  const day = await page.evaluate(() => KN.util.todayKey());
  const memo = () => page.evaluate((d) => (KN.store.dayLog(d) || {}).memo || "", day);
  const raw = () => page.evaluate(() => localStorage.getItem("kaimono-note-v2") || "");
  const hidden = (on) => page.evaluate((v) => {
    Object.defineProperty(document, "visibilityState", { get: () => (v ? "hidden" : "visible"), configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, on);

  // 何も打たずに裏へ回っても記録はできない
  await pen(page);   // 今日を書く口は席3 の「いま」の筆（構4b）
  await page.waitForTimeout(700);
  const before = await page.evaluate((d) => KN.store.dayLog(d), day);
  await hidden(true); await hidden(false);
  c.check("開いて裏へ回っただけでは記録しない",
    JSON.stringify(await page.evaluate((d) => KN.store.dayLog(d), day)) === JSON.stringify(before));

  // 話し続ける：200ms おきに一語ずつ。手が 500ms 止まることはない
  await page.focus(".sheet.is-card .js-memo");
  await page.keyboard.press("End");
  const t0 = Date.now();
  let savedAt = 0;
  for (let i = 0; i < 25; i++) {
    await page.keyboard.insertText(` さんぽ${i}`);
    await page.waitForTimeout(200);
    if (!savedAt && (await memo()).includes("さんぽ0")) savedAt = Date.now() - t0;
  }
  c.check("話し続けていても数秒のうちに保存される", savedAt > 0 && savedAt < 4000, `${savedAt}ms`);

  // 保存待ちのうちに裏へ回る → その場で保存・書き出し
  await page.keyboard.insertText(" うらへ");
  await hidden(true);
  c.check("裏へ回った瞬間に保存される", (await memo()).includes("うらへ"));
  c.check("…端末にも書き出される", (await raw()).includes("うらへ"));
  await hidden(false);

  // 保存待ちのうちに閉じられる（pagehide）
  await page.keyboard.insertText(" とじる");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  c.check("pagehide の瞬間に保存される", (await memo()).includes("とじる"));

  /* 打っているあいだ、元へ書くのは2秒に一度まで（守4。12/19 は14分で529回＝一回が記録ぜんぶ）。
     一語ずつ 600ms おき（日記の欄は手が 0.5 秒止まるたびに store へ）に 8 秒 → 前は 13 回ほど書いていた。 */
  await page.evaluate(() => {
    window.__writes = 0;
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === "kaimono-note-v2") window.__writes++; return set.call(this, k, v); };
  });
  await page.focus(".sheet.is-card .js-memo");
  await page.keyboard.press("End");
  for (let i = 0; i < 13; i++) { await page.keyboard.insertText(` あるく${i}`); await page.waitForTimeout(600); }
  const typed = await page.evaluate(() => window.__writes);
  c.check("打っているあいだ、元へ書くのは2秒に一度まで", typed >= 2 && typed <= 6, `${typed}回／8秒`);
  // store が待っているうちに裏へ回る → 待たずに最後の一語まで
  await page.keyboard.insertText(" まちかけ");
  await page.waitForTimeout(700);
  await hidden(true);
  c.check("打っている途中で裏へ回ると、待たずに最後の一語まで元へ", (await raw()).includes("まちかけ"));
  await hidden(false);
  // 打っていないとき（欄から手を離して）の書き換えは、これまでどおりすぐ
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.waitForTimeout(1600);
  await page.evaluate(() => KN.store.addTodo({ title: "うたないときの一件" }));
  await page.waitForTimeout(500);
  c.check("打っていないときの書き換えは 0.5 秒のうちに元へ", (await raw()).includes("うたないときの一件"));
  await page.focus(".sheet.is-card .js-memo");

  // 閉じたあとは、裏へ回っても何も起きない（聞き手は外れている）
  await page.click(".sheet .js-ok");
  await page.waitForTimeout(500);
  const after = await memo();
  await hidden(true); await hidden(false);
  c.check("閉じたあとは書き換えない", (await memo()) === after);

  c.check("エラー0", errors.length === 0, errors.join(" / "));
  await browser.close();
  c.done();
})();
