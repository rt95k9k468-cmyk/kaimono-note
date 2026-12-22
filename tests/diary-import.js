/* 日記を取り込む（D7）の上掛け（2026年9月30日）。docs/storage.md の「日記を取り込む」。

   - 本文の無い日・行の無い日には入れる
   - 同じ本文（空白・改行・全角半角の違いだけ）の日は何もしない
   - 書き足し（くらしノートの文が控えの中にそのままある）の日はファイルの文にする
   - 本文のある日もあれば、はじめに「空いた日だけ」を訊く（選べば本文のある日に一字も触れない）
   - 中身の変わった日は、日付を見せて訊く。「くらしノートのまま」ならそのまま、
     「ファイルの文にする」なら置き換える
   - 本文を外した行（memoOut）は、どのときも触れない
   - 控えにない日には触れない。置き換えても「作成」「更新」は動かない
   - 取り込み前の自動バックアップにくらしノートの文が残る
   - 日記の抜けを探す：前後の日に繋がった見出しの日・写しに無い日・書いた期間で本文の無い日を、日付だけ。「書く」でその日の紙

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/diary-import.js */
const { open, checker } = require("./lib");

const PW = "test pass";
const DAYS = {
  add: "2026-04-01",     // 行が無い
  same: "2026-04-02",    // 改行と全角だけ違う
  grow: "2026-04-03",    // 書き足し
  differ: "2026-04-04",  // 中身が変わった
  out: "2026-04-05",     // 本文を外した行
  keep: "2026-04-06",    // 控えに無い
};
const MINE = {
  same: "一行目\n二行目 ABC",
  grow: "朝に散歩した。",
  differ: "昼に本を読んだ。",
  keep: "くらしノートにだけある日",
};
const THEIRS = {
  add: "新しく入る日",
  same: "一行目二行目　ＡＢＣ",
  grow: "朝に散歩した。\n夜にも少し書き足した。",
  differ: "昼に本を読み終えた。",
  out: "外した行へは入らない",
};

async function run(choice) {
  const t = checker(`日記の取り込み（上掛け・変わった日は「${choice}」）`);
  const { browser, page, errors } = await open();
  await page.waitForFunction(() => KN.diaryIdb && KN.diaryIdb.settled());

  /* くらしノート側の本文を置く。本文を外した行は元を直に作る（2a と同じ）。 */
  await page.evaluate(({ DAYS, MINE }) => {
    Object.entries(MINE).forEach(([k, memo]) => KN.store.setDayLog(DAYS[k], { memo }));
    KN.store.update((s) => {
      s.archive.days.push({ date: DAYS.out, memo: "", memoOut: true, wake: null, sleep: null,
        wakeSource: "manual", sleepSource: "manual", createdAt: "2026-04-05T00:00:00.000Z", updatedAt: "2026-04-05T00:00:00.000Z" });
    });
  }, { DAYS, MINE });
  const before = await page.evaluate((d) => KN.store.dayLog(d), DAYS.grow);

  /* 控えを作る（取り込み道具と同じ形）。 */
  const sealed = await page.evaluate(async ({ DAYS, THEIRS, PW }) => {
    const X = KN.diaryCrypto;
    const made = await X.makeLock(PW);
    const days = [];
    for (const [k, body] of Object.entries(THEIRS)) {
      const b = await X.seal(made.key, body);
      days.push({ date: DAYS[k], iv: b.iv, ct: b.ct, at: new Date().toISOString() });
    }
    return JSON.stringify({ app: "kaimono-note", kind: "diary-sealed", v: 1, lock: made.lock, days, at: new Date().toISOString() });
  }, { DAYS, THEIRS, PW });

  /* 見積もり（dry）だけで分け方を見る。 */
  const plan = await page.evaluate(({ DAYS, THEIRS }) => KN.store.importDiary(
    Object.entries(THEIRS).map(([k, body]) => ({ date: DAYS[k], body })), { dry: true, replace: "grow" }), { DAYS, THEIRS });
  t.check("見積もり：足す1・同じ1・書き足し1・変わった1（その日付）・そのまま2",
    plan.add === 1 && plan.same === 1 && plan.grow === 1 && plan.differ === 1
      && plan.differDays.join() === DAYS.differ && plan.kept === 2 && plan.replaced === 1,
    JSON.stringify(plan));
  const plain = await page.evaluate(({ DAYS, THEIRS }) => KN.store.importDiary(
    Object.entries(THEIRS).map(([k, body]) => ({ date: DAYS[k], body })), { dry: true }), { DAYS, THEIRS });
  t.check("replace を渡さなければ、本文のある日には触れない（これまでどおり）",
    plain.replaced === 0 && plain.kept === 3, JSON.stringify(plain));

  /* 画面から：設定 → daily → 日記を取り込む（2026年11月5日まで バックアップの一枚。同じ行が データ・同期 → 取り込み にも）。 */
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForFunction(() => KN.app.activeScreen() === "settings" && document.querySelector(".set-layer .set-row"));
  await page.waitForTimeout(250);
  await page.locator(".set-layer:last-child .set-row", { hasText: "archive" }).first().click();
  await page.waitForFunction(() => document.querySelectorAll(".set-layer").length >= 2 && !document.querySelector(".set-layer.is-edge-lift"));
  await page.waitForTimeout(400);
  await page.locator(".set-layer:last-child .js-diary-file").setInputFiles({ name: "kurashi-diary.json", mimeType: "application/json", buffer: Buffer.from(sealed) });
  await page.locator(".js-input").waitFor();
  await page.locator(".js-input").fill(PW);
  await page.locator(".sheet .js-ok, .js-ok").last().click();

  const only = choice === "空いた日だけ";
  const first = page.locator(".sheet, [role=dialog]", { hasText: "本文のある日もあります" }).last();
  await first.waitFor({ timeout: 15000 });
  await first.locator(only ? ".js-ok" : ".js-cancel").click();
  if (!only) {
    const ask = page.locator(".sheet, [role=dialog]", { hasText: "中身の変わった日があります" }).last();
    await ask.waitFor({ timeout: 15000 });
    const askText = await ask.innerText();
    t.check("変わった日は日付で訊く（4月4日）。本文は出さない",
      askText.includes("4月4日") && !askText.includes(MINE.differ) && !askText.includes(THEIRS.differ), askText.slice(0, 200));
    await ask.locator(choice === "ファイルの文にする" ? ".js-ok" : ".js-cancel").click();
  } else {
    await page.waitForTimeout(300);
    t.check("空いた日だけなら、変わった日を訊かない", !(await page.locator(".sheet.is-open", { hasText: "中身の変わった日があります" }).count()));
  }

  const final = page.locator(".sheet, [role=dialog]", { hasText: "日記を取り込みますか" }).last();
  await final.waitFor();
  await final.locator(".js-ok").click();
  await page.waitForFunction(() => [...document.querySelectorAll(".toast-msg")].some((e) => e.textContent.includes("取り込みました")), null, { timeout: 15000 });

  const got = await page.evaluate((DAYS) => Object.fromEntries(Object.entries(DAYS).map(([k, d]) => [k, KN.store.dayLog(d)])), DAYS);
  const memo = (k) => (got[k] && got[k].memo) || "";
  t.check("行の無い日には入る", memo("add") === THEIRS.add);
  t.check("空白・全角半角だけ違う日は、くらしノートの文のまま", memo("same") === MINE.same, memo("same"));
  t.check(only ? "空いた日だけ：書き足しの日もくらしノートの文のまま" : "書き足しの日はファイルの文になる", memo("grow") === (only ? MINE.grow : THEIRS.grow), memo("grow"));
  t.check("書き足しで置き換えても「作成」「更新」は動かない",
    got.grow.createdAt === before.createdAt && got.grow.updatedAt === before.updatedAt);
  t.check(`変わった日は「${choice}」のとおり`,
    memo("differ") === (choice === "ファイルの文にする" ? THEIRS.differ : MINE.differ), memo("differ"));
  t.check("本文を外した行には入らない", memo("out") === "" && !JSON.stringify(got.out).includes(THEIRS.out));
  t.check("控えに無い日には触れない", memo("keep") === MINE.keep);

  const snapOk = await page.evaluate((text) => KN.idb.run(["snapBodies"], "readonly", (tx) => {
    const r = tx.objectStore("snapBodies").getAll();
    return () => (r.result || []).some((x) => JSON.stringify(x).includes(text));
  }), MINE.grow);
  t.check("取り込み前の自動バックアップに、くらしノートの文が残る", snapOk);

  /* 写しにも同じ本文が入る（二重に持つ時期。docs/storage.md）。 */
  await page.waitForTimeout(600);
  const copy = await page.evaluate((d) => KN.idb.run(["diary"], "readonly", (tx) => {
    const r = tx.objectStore("diary").get(d);
    return () => (r.result ? r.result.memo : null);
  }), DAYS.grow);
  t.check("大きな保存場所の写しも同じ文", copy === (only ? MINE.grow : THEIRS.grow), String(copy));

  /* 日記の抜けを探す：前後の書いた日のあいだの日付の見出し（年・和暦・年なし。どちら側に繋がっても）、写しに無い日、
     書いた期間で本文の無い日（続く日は一行）。日付だけ・新しい順。 */
  const gaps = await page.evaluate(() => KN.settingsParts.diaryGaps([
    { date: "2023-04-17", memo: "一\n2023年4月18日\n火曜日\n二\n２０２３年４月１９日 水曜日\n三" },
    { date: "2023-04-20", memo: "2021年8月2日\n2023年4月21日は雨\n2023年5月1日 引っ越し" },
    { date: "2023-04-25", memo: "2023.4.26（水）\n四" },
    { date: "2023-04-27", memo: "", memoOut: true },
    { date: "2023-04-28", memo: "五" },
    { date: "2023-04-30", memo: "六\n5月1日(月)\n七" },
    { date: "2023-05-03", memo: "令和5年5月2日 火曜日\n八" },
  ], KN.store.memoOut));
  t.check("抜け：繋がった見出しの日（前後とも）・写しに無い日・本文の無い日（文の中の日付・遠い日付は拾わない）",
    JSON.stringify(gaps) === JSON.stringify([{ day: "2023-05-02", in: "2023-05-03" }, { day: "2023-05-01", in: "2023-04-30" },
      { day: "2023-04-29", empty: true }, { day: "2023-04-27", out: true }, { day: "2023-04-26", in: "2023-04-25" },
      { day: "2023-04-21", empty: true, to: "2023-04-24" }, { day: "2023-04-19", in: "2023-04-17" }, { day: "2023-04-18", in: "2023-04-17" }]),
    JSON.stringify(gaps));
  await page.evaluate(() => KN.store.setDayLog("2026-04-08", { memo: "試験の後の日" }));   // 4月7日が空く
  await page.locator(".set-layer:last-child .set-row", { hasText: "日記の抜けを探す" }).click();
  const gapSheet = page.locator(".sheet, [role=dialog]", { hasText: "日記の抜け" }).last();
  await gapSheet.waitFor({ timeout: 5000 });
  const gapText = await gapSheet.innerText();
  t.check("抜けの紙は日付だけ（月の見出しと、左の列の日。本文を出さない）", /^2026年\s*4月$/m.test(gapText) && await page.locator(".js-gaps [data-day='2026-04-05'] .sc-dblock b").innerText() === "5" && !gapText.includes(THEIRS.out), gapText.slice(0, 120));
  t.check("写しに無い日には「書く」が無い", await page.locator(".js-gaps .js-write[data-day='2026-04-05']").count() === 0);
  /* 「書く」でその日の log の紙が上に重なる。打って閉じると、その行が消えて一覧に戻る（daily へ移らない）。 */
  await page.locator(".js-gaps .js-write[data-day='2026-04-07']").click();
  const memoBox = page.locator(".sheet .js-memo").last();
  await memoBox.waitFor({ timeout: 5000 });
  await memoBox.fill("試験で書いた日");
  await page.locator(".sheet.is-open .js-ok").last().click();
  await page.waitForTimeout(600);
  const wrote = await page.evaluate(() => ({ memo: (KN.store.dayLog("2026-04-07") || {}).memo || "", row: !!document.querySelector(".js-gaps [data-day='2026-04-07']"),
    open: !!document.querySelector(".sheet.is-open .js-gaps"), screen: KN.app.activeScreen() }));
  t.check("「書く」：その日に入り、行が消え、一覧は開いたまま・設定のまま",
    wrote.memo.includes("試験で書いた日") && !wrote.row && wrote.open && wrote.screen === "settings", JSON.stringify(wrote));

  t.check("ページのエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  t.done();
}

(async () => {
  await run("くらしノートのまま");
  await run("ファイルの文にする");
  await run("空いた日だけ");
})();
