/* 日記を取り込む（D7）の上掛け（2026年9月30日）。docs/storage.md の「日記を取り込む」。

   - 本文の無い日・行の無い日には入れる
   - 同じ本文（空白・改行・全角半角の違いだけ）の日は何もしない
   - 書き足し（くらしノートの文が控えの中にそのままある）の日はファイルの文にする
   - 本文のある日もあれば、はじめに「空いた日だけ」を訊く（選べば本文のある日に一字も触れない）
   - ジャーナルの zip・簡単日記の .txt を設定からそのまま（道具を通さない・いつも空いた日だけ・いくつでも）
   - 日記の重なり：後ろの日に前の日の文がそっくり入った日を日付だけ・「重なりを外す」で後ろの日から外す
   - 中身の変わった日は、日付を見せて訊く。「くらしノートのまま」ならそのまま、
     「ファイルの文にする」なら置き換える
   - 本文を外した行（memoOut）は、どのときも触れない
   - 控えにない日には触れない。置き換えても「作成」「更新」は動かない
   - 取り込み前の自動バックアップにくらしノートの文が残る
   - 日記の抜けを探す：前後の日に繋がった見出しの日・写しに無い日・書いた期間で本文の無い日を、日付だけ。「書く」でその日の紙

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/diary-import.js */
const { open, checker } = require("./lib");
const zlib = require("zlib");

/* ジャーナルの zip を作る（tests/diary-import-tool.js と同じ）。 */
function zipOf(files) {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const loc = [], cen = [];
  let at = 0;
  files.forEach(([name, text, deflate]) => {
    const raw = Buffer.from(text, "utf8");
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const nm = Buffer.from(name, "utf8");
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(deflate ? 8 : 0, 8);
    h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(deflate ? 8 : 0, 10);
    c.writeUInt32LE(crc(raw), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28);
    c.writeUInt32LE(at, 42);
    loc.push(h, nm, data);
    cen.push(c, nm);
    at += 30 + nm.length + data.length;
  });
  const cd = Buffer.concat(cen);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...loc, cd, e]);
}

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

  /* 日記の抜けを探す：書いた期間で本文の無い日と、写しに無い日。日付だけ・新しい順。 */
  const gaps = await page.evaluate(() => KN.settingsParts.diaryGaps([
    { date: "2023-04-17", memo: "一" },
    { date: "2023-04-20", memo: "二" },
    { date: "2023-04-22", memo: "", memoOut: true },
    { date: "2023-04-23", memo: "  " },
    { date: "2023-04-24", memo: "三" },
  ], KN.store.memoOut).map((g) => g.day + (g.out ? "*" : "")));
  t.check("抜け：書いた期間で本文の無い日（空白だけも）と写しに無い日（*）・新しい順",
    gaps.join() === "2023-04-23,2023-04-22*,2023-04-21,2023-04-19,2023-04-18", gaps.join());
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

  /* ジャーナルの zip を設定からそのまま（道具を通さない）。空いた日だけなら本文のある日に触れない。 */
  if (only) {
    await page.locator(".sheet.is-open", { hasText: "日記の抜け" }).locator(".js-close").last().click();
    await page.waitForTimeout(400);
    const page1 = (day, text) => `<html><body><div class="pageHeader">${day}</div><p>${text}</p><div class="assetGrid"><div class="gridItem">写真の字</div></div></body></html>`;
    const zip = zipOf([
      ["Journal/index.html", "<html><body>一覧</body></html>"],
      ["Journal/Entries/2026-04-10.html", page1("2026年4月10日", "ジャーナルの一日"), true],
      ["Journal/Entries/2026-04-10_1.html", page1("2026年4月10日", "ふたつめ")],
      ["Journal/Entries/2026-04-02.html", page1("2026年4月2日", "ジャーナルで違う文")],
      ["Journal/Entries/memo.html", "<html><body><p>日付の無いもの</p></body></html>"],
      ["Journal/Entries/2026-04-15.html", page1("2026年4月14日", "翌朝に書いた前の日")],   // 書いた日のファイル名・見出しは前の日
    ]);
    /* 簡単日記の .txt（日付だけの行で切る。曜日の無い日付の行も）。zip と一緒に選ぶ。 */
    const txt = ["2026年4月11日 土曜日", "12:31", "簡単の一日", "", "2026年4月12日", "曜日の無い日付の日", "2026年4月2日 木曜日", "簡単で違う文"].join("\r\n");
    await page.locator(".set-layer:last-child .js-diary-file").setInputFiles([
      { name: "journal.zip", mimeType: "application/zip", buffer: zip },
      { name: "簡単日記.txt", mimeType: "text/plain", buffer: Buffer.from(txt, "utf8") },
      /* UTF-16（頭の印つき。小さい順・大きい順）と、印の無い Shift_JIS も同じに読む。 */
      { name: "le.txt", mimeType: "text/plain", buffer: Buffer.from("\ufeff2026年4月16日\n十六の小さい順", "utf16le") },
      { name: "be.txt", mimeType: "text/plain", buffer: Buffer.from("\ufeff2026年4月17日\n十六の大きい順", "utf16le").swap16() },
      { name: "sjis.txt", mimeType: "text/plain", buffer: Buffer.concat([Buffer.from("2026"), Buffer.from([0x94, 0x4e]), Buffer.from("4"), Buffer.from([0x8c, 0x8e]), Buffer.from("18"), Buffer.from([0x93, 0xfa]), Buffer.from("\n"), Buffer.from([0x93, 0xfa, 0x8b, 0x4c])]) },
    ]);
    const z2 = page.locator(".sheet, [role=dialog]", { hasText: "日記を取り込みますか" }).last();
    await z2.waitFor({ timeout: 15000 });
    const asked = await page.locator(".sheet.is-open", { hasText: "本文のある日もあります" }).count();
    const z2text = await z2.innerText();
    await z2.locator(".js-ok").click();
    await page.waitForTimeout(800);
    const zgot = await page.evaluate(() => Object.fromEntries(["2026-04-10", "2026-04-11", "2026-04-12", "2026-04-02"].map((d) => [d, (KN.store.dayLog(d) || {}).memo || ""])));
    t.check("ほかのアプリの日記はいつも空いた日だけ（訊かない）", !asked && !z2text.includes("ファイルの文にします"), z2text.slice(0, 160));
    t.check("zip：空いた日に入る（同じ日の二つは空行で繋ぐ・写真の字と見出しは入れない）",
      zgot["2026-04-10"].split("\n\n").sort().join() === ["ジャーナルの一日", "ふたつめ"].sort().join() && !/写真の字|4月10日/.test(zgot["2026-04-10"]), JSON.stringify(zgot["2026-04-10"]));
    t.check(".txt：日付だけの行で切る（曜日が無くても前の日に繋がらない）",
      zgot["2026-04-11"] === "12:31\n簡単の一日" && zgot["2026-04-12"] === "曜日の無い日付の日", JSON.stringify([zgot["2026-04-11"], zgot["2026-04-12"]]));
    const enc = await page.evaluate(() => ["16", "17", "18"].map((d) => (KN.store.dayLog(`2026-04-${d}`) || {}).memo || "").join());
    t.check(".txt：UTF-16 と Shift_JIS でも化けない", enc === "十六の小さい順,十六の大きい順,日記", enc);
    const late = await page.evaluate(() => [(KN.store.dayLog("2026-04-14") || {}).memo || "", (KN.store.dayLog("2026-04-15") || {}).memo || ""]);
    t.check("zip：日付はファイル名より見出し（ジャーナルで見える日付）", late[0] === "翌朝に書いた前の日" && !late[1], JSON.stringify(late));
    t.check("本文のある日はそのまま（zip にも .txt にも違う文があっても）", zgot["2026-04-02"] === MINE.same, zgot["2026-04-02"]);
    t.check("日付の読めないものがあったと言う", z2text.includes("読めなかったものがありました"), z2text.slice(0, 160));

    /* 日記の重なり：後ろの日に前の日の文がそっくり（空白・改行の違いは見ない）。短い文・同じ文だけの日は出さない。 */
    const E = "翌朝に書いた前の日の記事の文です。\nここまでがその記事の終わりの行です。";
    await page.evaluate((E) => {
      [["2026-05-01", E], ["2026-05-02", `${E.replace("\n", " ")}\n\nその日の文`], ["2026-05-05", "短い文"], ["2026-05-06", "短い文と、その日"],
        ["2026-05-08", E], ["2026-05-09", E]].forEach(([d, memo]) => KN.store.setDayLog(d, { memo }));
    }, E);
    const ov = await page.evaluate(() => KN.settingsParts.diaryOverlaps(KN.store.get().archive.days));
    t.check("重なり：後ろの日だけ・外したあとの文（空白の違い・短い文・同じ文だけの日は見ない）",
      JSON.stringify(ov) === JSON.stringify([{ day: "2026-05-02", from: "2026-05-01", cut: "その日の文" }]), JSON.stringify(ov));
    await page.locator(".set-layer:last-child .set-row", { hasText: "日記の重なりを探す" }).click();
    const ovSheet = page.locator(".sheet.is-open", { hasText: "日記の重なり" }).last();
    await ovSheet.waitFor({ timeout: 5000 });
    const ovText = await ovSheet.innerText();
    t.check("重なりの紙は日付だけ（本文を出さない）", ovText.includes("5月1日と重なり") && !ovText.includes("記事の文"), ovText.slice(0, 120));
    await ovSheet.locator(".js-cut").click();
    const ovAsk = page.locator(".sheet.is-open", { hasText: "重なりを外しますか" }).last();
    await ovAsk.waitFor({ timeout: 5000 });
    await ovAsk.locator(".js-ok").click();
    await page.waitForTimeout(800);
    const ovGot = await page.evaluate(() => ["2026-05-01", "2026-05-02", "2026-05-09"].map((d) => (KN.store.dayLog(d) || {}).memo || ""));
    t.check("「重なりを外す」：後ろの日から前の日の文だけ外れる・前の日と同じ文だけの日は触れない",
      ovGot[0] === E && ovGot[1] === "その日の文" && ovGot[2] === E, JSON.stringify(ovGot));
  }

  t.check("ページのエラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  t.done();
}

(async () => {
  await run("くらしノートのまま");
  await run("ファイルの文にする");
  await run("空いた日だけ");
})();
