/* 復元の練習の穴（P6b、2026年11月1日。docs/storage.md「守りの地図」）。restore-practice（ファイル・新品の端末・
   いちばん新しい自動の控え）・break（置き場が一つずつ消える）・dropbox（切る・外される）に無い場面だけ。
   Dropbox は台本が偽の返事をする（二つの端末で分け合う）。

   1. 機種を替える／Safari のデータが消える：空の端末で Dropbox の最新の控えから戻す → 件数・中身・日記の本文・
      ノートの本文が元の端末と同じ。読み直しても残る。空の端末は控えを送らない
   2. 前の控えへ：Dropbox の日付の控え（古いほう）→ その日の中身。あとで足したノートは消えず、直した本文は前の版に
      自動の控え：いちばん新しくない一つへ戻す → その時点の中身。新しいほうの控えも残り、そこへやり直せる
   3. IndexedDB が壊れる：開けない日も記録は書けて残り、直れば写しが追いつく／写しの中身が途中で切れていても
      元が勝ち、次の書き込みで写しが直る
   4. 空の端末で記録の枠を越える控え：断り → 日記を記録から外す → 復元 → 本文が一字も違わない → 最新を上書きせず
      役が決まる前から「この端末から送る」が出る（守2。「いま送る」は送らずに役を「ほか」にし14日黙る）
   5. 部品から組み直す（案C）：記録もノートも取ったときと一字違わず同じ・丸ごとは最新と前日の二つ・古い形の控えは
      見出しも中身も変えない・同じ部品は一度だけ・部品だけの控えへ戻せて、読み直しても組み直せる
   6. 背骨を延ばす（保3）：40日たっても週の控えが一つ残り、組み直して戻せる
   7. 温めはゆっくり割る：答えは同じ・見えている間は主の糸を一続きで止めない・隠れたら全速・控えを取る道は一息
   8. 三つ目の置き場（保4）：日に一度 Cache Storage へ記録まるごと（日記の本文・ノート込み・gzip）・3件・URL は載らない・
      入れ物と元が消えた端末で「予備から戻す」→ 元と同じ

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/restore-drill.js */
const { open, checker, fakeDropbox, URL: APP } = require("./lib");

/* 元にあった値が、一つも消えず・変わらない（restore-practice と同じ物差し。足された欄は見ない）。 */
const LOST = `window.__lost = function lost(a, b, p) {
  if (a === b || a === null || a === undefined) return [];
  if (typeof a === "object" && b && typeof b === "object") {
    let out = [];
    for (const k of Object.keys(a)) out = out.concat(lost(a[k], b[k], p + "." + k));
    return out;
  }
  return [p + ": " + JSON.stringify(a) + " -> " + JSON.stringify(b)];
};`;

const settle = (page) => page.evaluate(() => Promise.all([KN.liveIdb.ready(), KN.backup.checked(), KN.diaryIdb.ready(), KN.notes.ready()]));
const connect = (page) => page.evaluate(async () => {
  KN.dropbox.setAppKey("testkey123");
  for (let i = 0; i < 50 && !KN.dropbox.authUrl(); i++) await new Promise((r) => setTimeout(r, 50));
  return KN.dropbox.finish("code-1");
});
/* 記録の中身（その端末の設定は除く）・件数・日記の本文・ノートの本文。 */
const truth = (page) => page.evaluate(() => {
  const st = JSON.parse(JSON.stringify(KN.store.get()));
  delete st.settings;
  return {
    st, counts: KN.store.countsOf(),
    memo: st.archive.days.filter((d) => d.memo).map((d) => `${d.date}:${d.memo}`).sort().join("|"),
    notes: KN.notes.list().map((x) => `${x.id}:${KN.notes.get(x.id).body}`).sort().join("|"),
  };
});
/* 設定 → バックアップ → Dropbox から戻す → 行を押す → 復元する（2026年12月17日。戻す道は全部バックアップの一枚）。 */
async function restoreFromDropbox(page, rowText) {
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForTimeout(400);
  for (const label of ["バックアップ", "Dropbox から戻す"]) {
    await page.locator(".set-layer:last-child .set-row", { hasText: label }).first().click();
    await page.waitForTimeout(450);
  }
  /* 日で選ぶときは行の data-day で（行の字は、左に日の塊「20／10月 火」・まん中に時刻）。 */
  const row = /^\d{4}-/.test(rowText) ? page.locator(`.set-layer:last-child button.row[data-day="${rowText}"]`) : page.locator(".set-layer:last-child button.row", { hasText: rowText });
  await row.first().click({ timeout: 5000 });
  await page.waitForSelector(".js-ok", { timeout: 4000 });
  await page.locator(".js-ok").last().click();
  await page.waitForFunction(() => /復元しました/.test(document.body.innerText), null, { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}

(async () => {
  const t = checker("復元の練習の穴");
  const files = new Map();

  /* ================= 元の端末（A） ================= */
  const upA = [];
  const A = await open({ before: (ctx, p) => fakeDropbox(p, files, upA) });
  await settle(A.page);
  await A.page.evaluate(async () => {
    const S = KN.store;
    S.loadSample();
    S.setDayLog("2026-09-01", { memo: "一日目の本文。", wake: "07:00" });
    S.setDayLog("2026-09-02", { memo: "二日目の本文。" });
    const at = (d) => new Date(Date.now() + d * 864e5).toISOString();
    KN.notes.put({ ...KN.notes.draft(), id: "n-keep", body: "残るノート", createdAt: at(-9), updatedAt: at(-5) });
    KN.notes.put({ ...KN.notes.draft(), id: "n-edit", body: "直す前の本文", createdAt: at(-9), updatedAt: at(-5) });
    await KN.notes.flush();
  });
  /* 前の日の控え（古いほう）：この時点の中身を、日付の控えとして置いておく（その日に送った形）。 */
  const v1 = await truth(A.page);
  files.set("/daily/kurashi-2026-10-20.json", await A.page.evaluate(() => KN.store.exportJSON(undefined, KN.notes.forExport())));
  await A.page.evaluate(async () => {
    const S = KN.store;
    S.addTodo({ title: "あとから足した用事" });
    S.setDayLog("2026-09-02", { memo: "二日目を書き直した。" });
    KN.notes.put({ ...KN.notes.get("n-edit"), body: "直したあとの本文", updatedAt: new Date().toISOString() });
    KN.notes.put({ ...KN.notes.draft(), id: "n-later", body: "あとで足したノート", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    await KN.notes.flush();
  });
  t.check("A は主の一台としてつながる", (await connect(A.page)) !== "other");
  await A.page.evaluate(() => KN.dropbox.sync());
  const v2 = await truth(A.page);
  t.check("材料：Dropbox に最新と古い日付の控え", files.has("/kurashi-latest.json") && files.has("/daily/kurashi-2026-10-20.json")
    && JSON.parse(files.get("/kurashi-latest.json")).noteBook.notes.length === 3);

  /* ================= 1. 機種を替える／Safari のデータが消える（空の端末 B） ================= */
  const upB = [];
  const B = await open({ before: (ctx, p) => fakeDropbox(p, files, upB) });
  await settle(B.page);
  await B.page.evaluate(LOST);
  t.check("1 空の端末は空で始まる", await B.page.evaluate(() => KN.store.isBlank(KN.store.get()) && !KN.notes.list().length));
  const rB = await connect(B.page);
  t.check("1 空の端末は二台めとしてつながり、控えを送らない", ["other", "empty"].includes(rB)
    && !upB.some((p) => /^\/(kurashi-latest|daily\/)/.test(p)), `${rB} ${upB.join(",")}`);
  await restoreFromDropbox(B.page, "最新");
  await B.page.waitForFunction((n) => KN.notes.list().length >= n, 3, { timeout: 5000 }).catch(() => {});
  const b1 = await truth(B.page);
  t.check("1 件数が元の端末と同じ", JSON.stringify(b1.counts) === JSON.stringify(v2.counts), `${JSON.stringify(b1.counts)} / ${JSON.stringify(v2.counts)}`);
  const lost1 = await B.page.evaluate((a) => window.__lost(a, JSON.parse(JSON.stringify(KN.store.get())), ""), v2.st);
  t.check("1 元の端末の値が一つも欠けず・変わらない", lost1.length === 0, lost1.slice(0, 5).join("\n      "));
  t.check("1 日記の本文が同じ", b1.memo === v2.memo, b1.memo);
  t.check("1 ノートの件数と本文が同じ", b1.notes === v2.notes, b1.notes);
  await B.page.reload();
  await B.page.waitForFunction(() => window.KN && KN.store && KN.app && KN.liveIdb);
  await settle(B.page);
  await B.page.evaluate(LOST);
  const b1r = await truth(B.page);
  t.check("1 読み直しても件数・日記・ノートが残る", JSON.stringify(b1r.counts) === JSON.stringify(v2.counts)
    && b1r.memo === v2.memo && b1r.notes === v2.notes);

  /* ================= 2. 前の控えへ ================= */
  /* Dropbox の日付の控え（古いほう）。 */
  await restoreFromDropbox(B.page, "2026-10-20");
  const b2 = await truth(B.page);
  t.check("2 日付の控え：件数がその日と同じ", JSON.stringify(b2.counts) === JSON.stringify(v1.counts), `${JSON.stringify(b2.counts)} / ${JSON.stringify(v1.counts)}`);
  const lost2 = await B.page.evaluate((a) => window.__lost(a, JSON.parse(JSON.stringify(KN.store.get())), ""), v1.st);
  t.check("2 日付の控え：その日の値が一つも欠けず・変わらない", lost2.length === 0, lost2.slice(0, 5).join("\n      "));
  t.check("2 日付の控え：あとから足した用事は無く、日記はその日の本文", b2.memo === v1.memo
    && !(await B.page.evaluate(() => KN.store.get().todos.some((x) => x.title === "あとから足した用事"))), b2.memo);
  const notes2 = await B.page.evaluate(async () => ({
    later: !!KN.notes.get("n-later"),
    edit: KN.notes.get("n-edit").body,
    vers: (await KN.notes.versions("n-edit")).map((v) => v.body),
  }));
  t.check("2 日付の控え：あとで足したノートは消えず、直した本文は新しいほう・古いほうは前の版に",
    notes2.later && notes2.edit === "直したあとの本文" && notes2.vers.includes("直す前の本文"), JSON.stringify(notes2));
  /* 戻す前の中身は控えに残る（「復元前」。同じ中身の控えが先にあれば、それが代わり＝backup.take の "same"）。 */
  const undo2 = await B.page.evaluate(async () => {
    await KN.backup.restore(KN.backup.list()[0].at);
    return { counts: KN.store.countsOf(), has: KN.store.get().todos.some((x) => x.title === "あとから足した用事") };
  });
  t.check("2 日付の控え：戻す前の中身は控えに残り、そこへやり直せる",
    undo2.has && JSON.stringify(undo2.counts) === JSON.stringify(v2.counts), JSON.stringify(undo2));

  /* 自動の控え：いちばん新しくない一つへ。 */
  const auto = await A.page.evaluate(async () => {
    const S = KN.store;
    await KN.backup.take("削除前");
    const older = KN.backup.list().find((s) => s.reason === "削除前");
    const st1 = JSON.parse(JSON.stringify(S.get()));
    delete st1.settings;
    const c1 = S.countsOf();
    await new Promise((r) => setTimeout(r, 30));
    S.addTodo({ title: "控えのあとの用事" });
    S.setDayLog("2026-09-01", { memo: "一日目を控えのあとで直した。" });
    await KN.backup.take("削除前");
    const newer = KN.backup.list().find((s) => s.reason === "削除前" && s.at !== older.at);
    const c2 = S.countsOf();
    await KN.backup.restore(older.at);
    const back = { counts: S.countsOf(), memo: S.get().archive.days.find((d) => d.date === "2026-09-01").memo,
      gone: !S.get().todos.some((x) => x.title === "控えのあとの用事") };
    const newerKept = !!newer && KN.backup.list().some((s) => s.at === newer.at);
    if (newer) await KN.backup.restore(newer.at);
    const again = { counts: S.countsOf(), has: S.get().todos.some((x) => x.title === "控えのあとの用事") };
    return { st1, c1, c2, back, newerKept, again, olderIsNotLatest: !!newer && newer.at > older.at };
  });
  await A.page.evaluate(LOST);
  t.check("2 自動の控え：いちばん新しくない一つを選べる", auto.olderIsNotLatest);
  t.check("2 自動の控え：件数がその時点と同じ・あとの用事は無い・日記はその時点の本文",
    JSON.stringify(auto.back.counts) === JSON.stringify(auto.c1) && auto.back.gone && auto.back.memo === "一日目の本文。", JSON.stringify(auto.back));
  t.check("2 自動の控え：新しいほうの控えは残り、そこへやり直せる",
    auto.newerKept && auto.again.has && JSON.stringify(auto.again.counts) === JSON.stringify(auto.c2), JSON.stringify(auto.again));

  /* 「復元前」を足す間引きが戻す先を落としても、ノートは合わせる（取る前に読む）。間引きは add を包んで作る。 */
  const pruned = await A.page.evaluate(async () => {
    const now = new Date().toISOString();
    KN.notes.put({ ...KN.notes.draft(), id: "n-pruned", body: "間引かれる控えのノート", createdAt: now, updatedAt: now });
    await KN.notes.flush();
    await KN.backup.take("削除前");
    const target = KN.backup.list()[0];
    KN.store.addTodo({ title: "間引きの試験" });   // 「復元前」が同じ中身で省かれないように
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (v) {
      if (this.name === "snaps" && v && v.reason === "復元前") {
        this.transaction.objectStore("snapBodies").delete(target.id);
        this.delete(target.id);
      }
      return add.apply(this, arguments);
    };
    try { return { nb: target.nb, got: await KN.backup.restore(target.at) }; }
    finally { IDBObjectStore.prototype.add = add; }
  });
  t.check("2 戻す先が「復元前」の間引きで落ちても、ノートは合わせる",
    pruned.nb > 0 && pruned.got && pruned.got.notes === "merged", JSON.stringify(pruned));
  t.check("エラーが出ていない（A・B）", !A.errors.length && !B.errors.length, A.errors.concat(B.errors).join(" | "));
  await A.browser.close();
  await B.browser.close();

  /* ================= 3. IndexedDB が壊れる ================= */
  const C = await open({
    before: (ctx) => ctx.addInitScript(() => {
      const orig = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (...a) {
        if (localStorage.getItem("__test_idb_broken")) throw new DOMException("試験で開けなくした", "UnknownError");
        return orig.apply(this, a);
      };
    }),
  });
  const page = C.page;
  const reopen = async () => {
    await page.reload();
    await page.waitForFunction(() => window.KN && KN.store && KN.app && KN.liveIdb);
    await page.waitForTimeout(300);
    await page.evaluate(() => Promise.all([KN.liveIdb.ready(), KN.backup.checked(), KN.diaryIdb.ready()]).catch(() => {}));
  };
  const titles = () => page.evaluate(() => KN.store.get().todos.map((x) => x.title).sort().join("|"));
  const liveCopy = () => page.evaluate(() => Promise.resolve(KN.store.flush()).then(() => KN.liveIdb.flush()).then(() => KN.idb.run(["meta"], "readonly", (tx) => {
    const r = tx.objectStore("meta").get("live");
    return () => (r.result ? r.result.v : null);
  })));
  const lsRaw = () => page.evaluate(() => localStorage.getItem("kaimono-note-v2"));
  await settle(page);
  await page.evaluate(() => KN.store.loadSample());
  await page.waitForTimeout(400);
  const t0 = await titles();

  await page.evaluate(() => localStorage.setItem("__test_idb_broken", "1"));
  await reopen();
  t.check("3 開けない日：写しは止まり、記録はそのまま", (await page.evaluate(() => KN.liveIdb.status().phase)) === "off" && (await titles()) === t0);
  await page.evaluate(() => KN.store.addTodo({ title: "壊れた日の用事" }));
  await page.waitForTimeout(500);
  await reopen();
  const t1 = await titles();
  t.check("3 開けない日に書いたものも、開き直して残る", t1.includes("壊れた日の用事") && t1.split("|").length === t0.split("|").length + 1, t1);
  await page.evaluate(() => localStorage.removeItem("__test_idb_broken"));
  await reopen();
  await page.evaluate(() => KN.store.addTodo({ title: "直った日の用事" }));
  const v3 = await liveCopy();
  t.check("3 直ると写しが元に追いつく（壊れた日の用事も）", !!v3 && v3.json === (await lsRaw()) && v3.json.includes("壊れた日の用事"));

  /* 写しの中身が途中で切れている（番号は元より大きい）。 */
  const raw = await lsRaw();
  await page.evaluate((r) => KN.idb.run(["meta"], "readwrite", (tx) => {
    tx.objectStore("meta").put({ k: "live", v: { seq: JSON.parse(r).lsSeq + 50, at: new Date().toISOString(), json: r.slice(0, Math.floor(r.length / 2)) } });
  }), raw);
  const before4 = await titles();
  await reopen();
  t.check("3 写しが切れていれば元が勝つ（記録はそのまま）", (await titles()) === before4 && (await page.evaluate(() => KN.liveIdb.status().did)) === "adopt-failed");
  await page.evaluate(() => KN.store.addTodo({ title: "写しを直す用事" }));
  const v4 = await liveCopy();
  t.check("3 次の書き込みで写しが直る", !!v4 && v4.json === (await lsRaw()));
  t.check("エラーが出ていない（C）", !C.errors.length, C.errors.join(" | "));
  await C.browser.close();

  /* ================= 4. 空の端末で、記録の枠を越える控え（守2） =================
     断り → 日記を記録から外す（空の書き出しを保存）→ 復元 → 本文が一字も違わない → 役が決まる前から「この端末から控えを送る」。 */
  const files4 = new Map();
  const upE = [];
  const E = await open({ before: (ctx, p) => fakeDropbox(p, files4, upE) });
  const ep = E.page;
  await settle(ep);
  const bodies4 = await ep.evaluate(() => {
    const s = JSON.parse(KN.store.exportJSON());
    const out = {};
    for (let i = 0; i < 280; i++) {
      const date = new Date(Date.UTC(2015, 0, 1 + i)).toISOString().slice(0, 10);
      out[date] = `四の${i}:` + "x".repeat(10000);
      s.archive.days.push({ date, memo: out[date], wake: null, sleep: null, wakeSource: "manual", sleepSource: "manual", createdAt: null, updatedAt: null });
    }
    window.__big4 = JSON.stringify(s);
    return out;
  });
  files4.set("/kurashi-latest.json", await ep.evaluate(() => window.__big4));
  t.check("4 空の端末で始まり、控えは枠を越える", await ep.evaluate(() => KN.store.isBlank(KN.store.get())
    && KN.store.inspectBackup(window.__big4).size > 2600000));
  await connect(ep);
  const dlg = (text) => ep.locator(".sheet, [role=dialog]", { hasText: text }).last();
  const toast4 = (text) => ep.waitForFunction((x) => [...document.querySelectorAll(".toast-msg")].some((e) => e.textContent.includes(x)), text, { timeout: 20000 });
  const openRows = async (labels) => {
    await ep.evaluate(() => KN.app.showScreen("settings"));
    await ep.waitForTimeout(400);
    for (const label of labels) {
      await ep.locator(".set-layer:last-child .set-row", { hasText: label }).first().click();
      await ep.waitForTimeout(450);
    }
  };
  const pickLatest = async () => {
    await openRows(["バックアップ", "Dropbox から戻す"]);
    await ep.locator(".set-layer:last-child button.row", { hasText: "最新" }).first().click({ timeout: 5000 });
  };
  let step4 = "断り";
  try {
    await pickLatest();
    const refuse = dlg("入りきりません");
    await refuse.waitFor({ timeout: 8000 });
    t.check("4 枠を越える控えは断り「先に外す」と言う", (await refuse.innerText()).includes("日記を記録から外す"));
    await refuse.locator(".js-ok").click();
    await ep.waitForTimeout(300);
    t.check("4 断ったときは何も入らない", await ep.evaluate(() => KN.store.isBlank(KN.store.get())));
    await ep.keyboard.press("Escape");
    await ep.keyboard.press("Escape");

    step4 = "外す儀式";
    await openRows(["バックアップ", "この端末", "日記を記録から外す"]);
    await dlg("日記を記録から外しますか").locator(".js-ok").click({ timeout: 8000 });
    await toast4("準備できました");
    await ep.waitForTimeout(300);
    const dl = ep.waitForEvent("download");
    await ep.locator(".set-layer:last-child .set-row", { hasText: "書き出して外す" }).first().click();
    await dl;
    await dlg("保存できましたか").locator(".js-ok").click({ timeout: 8000 });
    await toast4("日記を記録から外しました");
    t.check("4 空の端末でも、日記を記録から外せる", await ep.evaluate(() => KN.diaryIdb.isOut()));
    await ep.keyboard.press("Escape");
    await ep.keyboard.press("Escape");

    step4 = "復元";
    await pickLatest();
    await dlg("復元しますか").locator(".js-ok").click({ timeout: 8000 });
    await ep.waitForFunction(() => /復元しました/.test(document.body.innerText), null, { timeout: 20000 });
    await ep.waitForTimeout(600);
    const diff4 = await ep.evaluate((want) => Object.keys(want).filter((d) => (KN.store.dayLog(d) || {}).memo !== want[d]), bodies4);
    t.check("4 戻した日記の本文が一字も違わない（280日）", diff4.length === 0, diff4.slice(0, 5).join(","));
    t.check("4 元（localStorage）は枠に収まる", (await ep.evaluate(() => (localStorage.getItem("kaimono-note-v2") || "").length)) < 2600000);
    await ep.keyboard.press("Escape");
    await ep.keyboard.press("Escape");

    step4 = "送る役";
    /* 役が決まる前（自動で送る時より先）に開く。「いま送る」を押すと送らずに役が「ほか」になり、14日の点まで黙るので出さない。 */
    await openRows(["Dropbox"]);
    const rows4 = await ep.locator(".set-layer:last-child .set-row").allTextContents();
    t.check("4 戻した直後（役が決まる前）は「いま送る」でなく「この端末から送る」", rows4.some((x) => x.includes("この端末から送る"))
      && !rows4.some((x) => x.includes("いま送る")), rows4.join(" / "));
    await ep.keyboard.press("Escape");
    await ep.keyboard.press("Escape");
    /* 自動で送る時（SOON）を待つ代わりに一度送らせる。Dropbox に最新があるので役は「ほか」になり、上書きしない（決まりは同じ）。 */
    const r4 = await ep.evaluate(() => KN.dropbox.sync());
    t.check("4 戻した空の端末は Dropbox の最新を上書きしない", r4 === "other" && !upE.some((x) => /^\/(kurashi-latest|daily\/)/.test(x)), `${r4} ${upE.join(",")}`);
    await openRows(["Dropbox"]);
    const rows4b = await ep.locator(".set-layer:last-child .set-row").allTextContents();
    t.check("4 役が「ほか」と決まったあとも「この端末から送る」", rows4b.some((x) => x.includes("この端末から送る")), rows4b.join(" / "));
  } catch (err) {
    t.check(`4 通しが「${step4}」で止まらない`, false, String((err && err.message) || err).slice(0, 300));
  }
  t.check("エラーが出ていない（E）", !E.errors.length, E.errors.join(" | "));
  await E.browser.close();

  /* ================= 5. 部品から組み直す（案C） ================= */
  const F = await open({
    before: async (c, p) => {
      await c.route(/dropbox(api)?\.com/, (r) => r.abort());
      await p.clock.setFixedTime(new Date(2026, 11, 15, 12, 30));
    },
  });
  const fp = F.page;
  let tick = new Date(2026, 11, 15, 12, 30).getTime();
  const at5 = async (y, m, d, hh, mm) => { tick = new Date(y, m, d, hh, mm).getTime(); await fp.clock.setFixedTime(new Date(tick)); };
  const bump = async () => { tick += 60e3; await fp.clock.setFixedTime(new Date(tick)); };
  await settle(fp);
  /* 古い形の控え（丸ごと・印なし）を一つ、前からあったものとして置く。 */
  const old5 = await fp.evaluate(async () => {
    const S = KN.store;
    S.loadSample();
    const pad = (n) => String(n).padStart(2, "0");
    for (let i = 1; i <= 40; i++) S.setDayLog(i <= 30 ? `2026-10-${pad(i)}` : `2026-11-${pad(i - 30)}`, { memo: `部品の日記${i}。` });
    /* 端末の記録と同じく、大半は済んで30日たったやること（足すたびに番号が振り直されるのは、まだのものだけ）。 */
    for (let i = 0; i < 80; i++) S.addTodo({ title: `部品のやること${i}` });
    S.update((s) => s.todos.forEach((x) => { if (/^部品のやること/.test(x.title)) { x.done = true; x.doneAt = "2026-09-01T03:00:00.000Z"; } }));
    const payload = JSON.stringify(S.get());
    const head = { at: "2026-12-15T00:00:00.000Z", reason: "自動", summary: S.countsOf(S.get()), size: payload.length, out: 0 };
    const id = await KN.idb.run(["snaps", "snapBodies"], "readwrite", (t) => {
      const r = t.objectStore("snaps").add(head);
      r.onsuccess = () => t.objectStore("snapBodies").put({ id: r.result, payload });
      return () => r.result;
    });
    return { head: { ...head, id }, payload };
  });
  await fp.evaluate(() => Promise.all([KN.store.flush(), KN.liveIdb.flush()]));
  await fp.reload();
  await settle(fp);
  const take5 = async (k, edit) => {
    await bump();
    return fp.evaluate(async ({ k, edit }) => {
      const S = KN.store;
      if (edit === "day") S.setDayLog("2026-10-02", { memo: `部品の日記を直した（${k}）。` });
      if (edit === "todo") S.addTodo({ title: `部品のあとの用事（${k}）` });
      if (edit === "note") {
        const now = new Date().toISOString();
        KN.notes.put({ ...KN.notes.draft(), id: "n-" + k, body: `部品のノート（${k}）`, createdAt: now, updatedAt: now });
        await KN.notes.flush();
      }
      const r = await KN.backup.take("自動");
      return { k, r, at: KN.backup.list()[0].at, text: JSON.stringify(S.get()), notes: JSON.stringify(KN.notes.forExport().noteBook) };
    }, { k, edit });
  };
  const s5 = {};
  s5.a = await take5("a", "note");                 // 12/15（前日）
  await at5(2026, 11, 16, 9, 30);
  s5.b = await take5("b", "day");
  await at5(2026, 11, 16, 10, 30);
  s5.c = await take5("c", "todo");
  await at5(2026, 11, 16, 11, 30);
  s5.d = await take5("d", "note");
  const text5 = (at, o) => fp.evaluate(({ at, o }) => KN.backup.text(at, o).catch((e) => "失敗:" + (e.code || e.message)), { at, o });
  t.check("5 四つとも取れる", Object.values(s5).every((x) => x.r === "taken"), JSON.stringify(Object.values(s5).map((x) => x.r)));
  for (const k of Object.keys(s5)) {
    t.check(`5 ${k}：部品から組み直した記録が、取ったときと一字違わず同じ`, (await text5(s5[k].at, { from: "parts" })) === s5[k].text);
    t.check(`5 ${k}：部品から組み直したノートも同じ`, (await text5(s5[k].at, { from: "parts", notes: true })) === s5[k].notes);
  }
  const heads5 = await fp.evaluate(() => KN.backup.list());
  const wholes = heads5.filter((x) => x.r && x.w).map((x) => x.at).sort();
  t.check("5 丸ごとは最新と前日の二つだけ", JSON.stringify(wholes) === JSON.stringify([s5.a.at, s5.d.at].sort()), JSON.stringify(wholes));
  for (const k of ["a", "d"]) {
    t.check(`5 ${k}：丸ごとと部品が一字違わず同じ`, (await text5(s5[k].at, { from: "whole" })) === s5[k].text
      && (await text5(s5[k].at, { from: "whole", notes: true })) === s5[k].notes);
  }
  /* 古い形は作り替えない */
  const old5now = await fp.evaluate((id) => KN.idb.run(["snaps", "snapBodies"], "readonly", (t) => {
    const h = t.objectStore("snaps").get(id);
    const b = t.objectStore("snapBodies").get(id);
    return () => ({ head: h.result, body: b.result });
  }), old5.head.id);
  t.check("5 古い形の控え：見出しはそのまま（印を足さない）", JSON.stringify(old5now.head) === JSON.stringify(old5.head), JSON.stringify(old5now.head));
  t.check("5 古い形の控え：中身は一字も変えない", !!old5now.body && old5now.body.payload === old5.payload && Object.keys(old5now.body).sort().join() === "id,payload");
  t.check("5 古い形の控えも読める", (await text5(old5.head.at)) === old5.payload);
  /* 同じ部品は一度だけ */
  const store5 = await fp.evaluate(() => KN.idb.run(["snapParts"], "readonly", (t) => {
    const r = t.objectStore("snapParts").getAll();
    return () => ({ chars: (r.result || []).reduce((n, x) => n + x.v.length, 0),
      day: (r.result || []).filter((x) => x.v.includes("部品の日記7。")).length });
  }));
  t.check("5 同じ部品は一度だけ（変わらない日記の一日は一件）", store5.day === 1, JSON.stringify(store5));
  t.check("5 四つ取っても、部品は丸ごと一つの1.5倍より小さい", store5.chars < s5.d.text.length * 1.5 + s5.d.notes.length * 1.5, JSON.stringify(store5));
  /* 部品だけの控えへ戻す・読み直しても同じ */
  await bump();
  const back5 = await fp.evaluate(async (at) => {
    await KN.backup.restore(at);
    return { has: KN.store.get().todos.some((x) => x.title === "部品のあとの用事（c）"),
      day: KN.store.get().archive.days.find((x) => x.date === "2026-10-02").memo, notes: KN.notes.list().map((x) => x.id) };
  }, s5.b.at);
  t.check("5 部品だけの控え（b）へ戻る：あとの用事は無く、日記は b の本文",
    !back5.has && back5.day === "部品の日記を直した（b）。", JSON.stringify(back5));
  t.check("5 b へ戻しても、あとのノートは消さない（合わせる）", back5.notes.includes("n-d"), JSON.stringify(back5.notes));
  await fp.evaluate(() => Promise.all([KN.store.flush(), KN.liveIdb.flush()]));
  await bump();
  await fp.reload();
  await settle(fp);
  t.check("5 読み直しても c を部品から組み直せる", (await text5(s5.c.at, { from: "parts" })) === s5.c.text);

  /* 6. 背骨を延ばす（保3）：40日たっても、12月の週（14日の月曜〜）の控えが一つ残り、部品から組み直して戻せる。
     前は14日で外れていた（Dropbox が止まっていた日の備え）。 */
  const was6 = await fp.evaluate(async () => {
    const out = {};
    for (const h of KN.backup.list()) out[h.at] = await KN.backup.text(h.at).catch(() => null);
    return out;
  });
  await at5(2027, 0, 25, 12, 30);
  const far6 = await fp.evaluate(async () => {
    KN.store.addTodo({ title: "40日あとの用事" });
    const r = await KN.backup.take("自動");
    await KN.backup.settle();
    return { r, heads: KN.backup.list().map((h) => ({ at: h.at, r: !!h.r, reason: h.reason })) };
  });
  const dec6 = far6.heads.filter((h) => h.at < "2026-12-21");
  t.check("6 40日あと：12月の週の控えが一つだけ残る", far6.r === "taken" && dec6.length === 1, JSON.stringify(far6.heads));
  if (dec6[0]) {
    const o6 = dec6[0].r ? { from: "parts" } : undefined;
    t.check("6 残った週の控えは、組み直しても取ったときと一字違わず同じ", !!was6[dec6[0].at] && (await text5(dec6[0].at, o6)) === was6[dec6[0].at]);
    const back6 = await fp.evaluate((at) => KN.backup.restore(at)
      .then(() => JSON.stringify(KN.store.get().todos.map((x) => x.title)), (e) => "失敗:" + (e.code || e.message)), dec6[0].at);
    t.check("6 週の控えへ戻せる（40日あとの用事は無い）", !back6.startsWith("失敗") && !back6.includes("40日あとの用事"), back6.slice(0, 200));
  }
  /* 7. 温めはゆっくり割る（起動4秒後の split。docs/storage.md「控えを部品で持つ」）：答えは一息に割ったときと同じ・
     見えている間は主の糸を一続きで止めない・隠れたら息をつかず全速（離れる前の控えが同じ鎖の後ろで温めを待つので）・
     控えを取る道は今までどおり一息に割る（途中で書かれると、一つの時点の記録にならない）。 */
  const warm7 = await fp.evaluate(async () => {
    const P = KN.snapParts, salt = () => Math.random().toString(36).slice(2);
    const big = (s) => ({ todos: Array.from({ length: 6000 }, (_, i) => ({ id: `w${i}`, title: `温めのやること${s}${i}`, note: "あ".repeat(120) })),
      archive: { days: Array.from({ length: 1500 }, (_, i) => ({ date: `d${i}`, memo: `温めの日記${s}${i}` + "い".repeat(200) })) } });
    /* sync：呼んでから最初に戻るまで。gap：割り終えるまでに主の糸がいちばん長く塞がった間（MessageChannel の拍と拍の間。
       区切りの中に await を挟むだけでは task は分かれない——sync は短く見えても gap は長い）。覚えに無い中身で（salt）。 */
    const run = async (st, b, o) => {
      const ch = new MessageChannel();
      let last = performance.now(), gap = 0, on = true;
      ch.port1.onmessage = () => { const t = performance.now(); gap = Math.max(gap, t - last); last = t; if (on) ch.port2.postMessage(0); };
      ch.port2.postMessage(0);
      const t0 = performance.now(), p = P.split(st, b, o), sync = performance.now() - t0, r = await p;
      on = false;
      gap = Math.max(gap, performance.now() - last);
      ch.port1.close(); ch.port2.close();
      return { sync, gap, all: performance.now() - t0, r };
    };
    const same = (x, y) => x.root === y.root && x.nroot === y.nroot && x.text === y.text && x.notes === y.notes
      && x.put.size === y.put.size && [...x.put].every(([h, v]) => y.put.get(h) === v);
    /* いちばん長い塞がりは一度の止まりで決まる。CI の WebKit はときどき一コマだけ止まる（tests/README.md「動きの長さを壁時計の
       合計で測らない」）。割れていなければ毎回長いので、ゆっくりのほうは三度のうちいちばん短い塞がりで見る。 */
    const whole = await run(big(salt()));
    let soft = null;
    for (let i = 0; i < 3; i++) { const r = await run(big(salt()), null, { gentle: true }); if (!soft || r.gap < soft.gap) soft = r; }
    const hide = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    let hidden;
    try { hidden = await run(big(salt()), null, { gentle: true }); } finally { if (hide) Object.defineProperty(document, "visibilityState", hide); else delete document.visibilityState; }
    /* 途中で隠れる（離れる）：そのとき待っていた一息のあとは、もう息をつかない（一息＝MessageChannel を一つ作る）。 */
    const MC = window.MessageChannel;
    let made = 0, flip = 0;
    window.MessageChannel = class extends MC {
      constructor() {
        super();
        made++;
        if (made === 3) { flip = made; Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); }
      }
    };
    try { await P.split(big(salt()), null, { gentle: true }); } finally { window.MessageChannel = MC; delete document.visibilityState; }
    /* 見えたまま離れる（読み直し＝pagehide）も同じ。戻れば（pageshow）また息をつく。 */
    let made2 = 0, flip2 = 0;
    window.MessageChannel = class extends MC {
      constructor() {
        super();
        made2++;
        if (made2 === 3) { flip2 = made2; dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })); }
      }
    };
    try { await P.split(big(salt()), null, { gentle: true }); } finally { window.MessageChannel = MC; dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false })); }
    const back = await run(big(salt()), null, { gentle: true });
    const s = salt(), a = await run(big(s)), b = await run(big(s), null, { gentle: true });
    const book = KN.notes.forExport().noteBook, c = await run(KN.store.get(), book), d = await run(KN.store.get(), book, { gentle: true });
    const ms = (x) => Math.round(x);
    return { whole: ms(whole.sync), wholeGap: ms(whole.gap), soft: ms(soft.sync), softGap: ms(soft.gap), softAll: ms(soft.all), hidden: ms(hidden.sync),
      sameBig: same(a.r, b.r), sameReal: same(c.r, d.r) && !!d.r.nroot, flip, afterFlip: made - flip, flip2, afterLeave: made2 - flip2, back: ms(back.sync) };
  });
  t.check("7 ゆっくり割っても答えは一息に割ったときと一字違わず同じ（合成の記録・本物の記録とノート帳）", warm7.sameBig && warm7.sameReal, JSON.stringify(warm7));
  t.check("7 見えている間は主の糸を一続きで止めない（初めの一続きは一息の1/3・いちばん長い塞がりは半分より短い）",
    warm7.soft < Math.max(20, warm7.whole / 3) && warm7.softGap < warm7.wholeGap / 2 && warm7.softAll < 10000, JSON.stringify(warm7));
  t.check("7 隠れているときは息をつかず全速で割る", warm7.hidden > warm7.soft * 3, JSON.stringify(warm7));
  t.check("7 途中で隠れたら、そのとき待っていた一息のあとは息をつかない", warm7.flip === 3 && warm7.afterFlip === 0, JSON.stringify(warm7));
  t.check("7 見えたまま離れても（pagehide）同じ・戻れば（pageshow）また区切る", warm7.flip2 === 3 && warm7.afterLeave === 0
    && warm7.back < Math.max(20, warm7.whole / 3), JSON.stringify(warm7));
  /* 起動4秒後の温めだけがゆっくり。控えを取る道（take）は一息。 */
  await fp.reload();
  await settle(fp);
  await fp.evaluate(() => {
    window.__sp = [];
    const real = KN.snapParts.split;
    KN.snapParts.split = (s, b, o) => { window.__sp.push(o && o.gentle ? "gentle" : "whole"); return real.call(KN.snapParts, s, b, o); };
  });
  await fp.waitForFunction(() => window.__sp.length > 0, null, { timeout: 9000 }).catch(() => {});
  const sp7 = await fp.evaluate(async () => {
    const before = window.__sp.slice();
    await KN.backup.take("自動", { force: true });
    return { warm: before, take: window.__sp.slice(before.length) };
  });
  t.check("7 起動4秒後の温めはゆっくり割る", sp7.warm.join() === "gentle", JSON.stringify(sp7));
  t.check("7 控えを取る道は一息に割る", sp7.take.join() === "whole", JSON.stringify(sp7));

  t.check("エラーが出ていない（F）", !F.errors.length, F.errors.join(" | "));
  await F.browser.close();

  /* ================= 8. 三つ目の置き場（保4。shots/ho4-plan-2026-12-19.md） ================= */
  const G = await open({ disk: true, before: (c) => c.route(/dropbox(api)?\.com/, (r) => r.abort()) });
  const gp = G.page;
  const settleG = () => settle(gp).then(() => gp.evaluate(() => KN.spare && KN.spare.ready()));
  await settleG();
  await gp.evaluate(async () => {
    const S = KN.store;
    S.loadSample();
    S.setDayLog("2026-09-01", { memo: "予備の一日目。", wake: "07:00" });
    S.setDayLog("2026-09-02", { memo: "予備の二日目。" });
    S.update((s) => Object.assign(s.settings, { dietAiUrl: "https://ai-test.example/k-ai" }));
    const at = new Date().toISOString();
    KN.notes.put({ ...KN.notes.draft(), id: "n-spare", body: "予備のノート", createdAt: at, updatedAt: at });
    await KN.notes.flush();
    await KN.store.flush();
  });
  const v8 = await truth(gp);
  const has8 = await gp.evaluate(() => !!(window.KN && KN.spare && KN.spare.run && KN.spare.list));
  t.check("8 KN.spare がある（run・list）", has8);
  /* 置き場の中身を読む（名前・鍵・頭の二字・解いた字・見出しの時刻）。 */
  const peek = () => gp.evaluate(async () => {
    const S = KN.spare;
    if (!S) return null;
    const names = await caches.keys();
    const box = await caches.open(S.NAME);
    const out = [];
    for (const req of await box.keys()) {
      const res = await box.match(req);
      const b = new Uint8Array(await res.arrayBuffer());
      const gz = b[0] === 0x1f && b[1] === 0x8b;
      const text = gz ? await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text() : new TextDecoder().decode(b);
      out.push({ url: req.url, gz, text, at: res.headers.get("x-kn-at") });
    }
    return { name: S.NAME, names, list: S.list(), items: out.sort((x, y) => y.url.localeCompare(x.url)) };
  });
  if (has8) {
    const ls0 = await gp.evaluate(() => Object.keys(localStorage).sort().join());
    const r8 = await gp.evaluate(() => KN.spare.run());
    const p8 = await peek();
    const today = await gp.evaluate(() => KN.util.todayKey());
    const it = (p8.items || [])[0] || {};
    let got = null;
    try { got = JSON.parse(it.text); } catch (err) { got = null; }
    t.check("8 その日に一件書く（鍵はローカルの日）", r8 === "kept" && p8.items.length === 1 && it.url.endsWith(`/${today}.json`), `${r8} ${p8.items.map((x) => x.url)}`);
    t.check("8 名前は sw.js の activate が消す形（kaimono-note-*・kurashi-season-*）でない",
      p8.names.includes(p8.name) && !/^(kaimono-note-|kurashi-season-)/.test(p8.name), p8.name);
    t.check("8 gzip で縮めてある", it.gz === true);
    const memo8 = got ? got.archive.days.filter((d) => d.memo).map((d) => `${d.date}:${d.memo}`).sort().join("|") : "";
    const notes8 = got && got.noteBook ? got.noteBook.notes.map((x) => `${x.id}:${x.body}`).sort().join("|") : "";
    t.check("8 中身は記録まるごと：日記の本文・ノートまで一字違わない", got && got.app === "kaimono-note" && memo8 === v8.memo && notes8 === v8.notes
      && JSON.stringify(await gp.evaluate((s) => KN.store.countsOf(JSON.parse(s)), it.text)) === JSON.stringify(v8.counts), `${memo8.length}/${v8.memo.length} ${notes8.length}/${v8.notes.length}`);
    t.check("8 資格情報の URL は載らない", got && !("dietAiUrl" in (got.settings || {})) && !("healthRelayUrl" in (got.settings || {})));
    t.check("8 localStorage に何も足さない", (await gp.evaluate(() => Object.keys(localStorage).sort().join())) === ls0);
    t.check("8 list はその場で返る（新しい順・日と大きさ）", Array.isArray(p8.list) && p8.list.length === 1 && p8.list[0].day === today && p8.list[0].bytes > 0, JSON.stringify(p8.list));
    /* 二度目は書かない（日に一度）。 */
    await gp.evaluate(() => KN.store.addTodo({ title: "予備のあとで足した用事" }));
    const r8b = await gp.evaluate(() => KN.spare.run());
    const p8b = await peek();
    t.check("8 同じ日の二度目は書かない（中身も時刻もそのまま）", r8b !== "kept" && p8b.items.length === 1 && p8b.items[0].at === it.at && p8b.items[0].text === it.text, r8b);
    /* 4日ぶん書くと新しいほうから3件。 */
    const r8c = await gp.evaluate(async () => {
      const out = [];
      for (const day of ["2026-01-01", "2026-01-02", "2026-01-03"]) out.push(await KN.spare.run({ day }));
      return out;
    });
    const p8c = await peek();
    t.check("8 日が替われば書き、新しいほうから3件だけ残す", r8c.join() === "kept,kept,kept" && p8c.items.length === 3
      && p8c.items[0].url.endsWith(`/${today}.json`) && !p8c.items.some((x) => x.url.endsWith("/2026-01-01.json")), `${r8c} ${p8c.items.map((x) => x.url.split("/").pop())}`);

    /* IndexedDB の入れ物と元（localStorage）が消えた日：予備だけが残る。空の端末は予備を書かず、予備から戻る。 */
    await gp.evaluate(() => Promise.all([KN.store.flush(), KN.liveIdb.flush(), KN.notes.flush()]));
    await gp.goto(APP.replace("index.html", "manifest.webmanifest"));
    await gp.evaluate(async () => {
      localStorage.clear();
      const dbs = indexedDB.databases ? await indexedDB.databases() : [{ name: "kaimono-note" }, { name: "kaimono-note-notes" }];
      await Promise.all(dbs.map((d) => new Promise((res) => {
        const r = indexedDB.deleteDatabase(d.name);
        r.onsuccess = r.onerror = r.onblocked = () => res();
        setTimeout(res, 3000);
      })));
    });
    await gp.goto(APP);
    await settleG();
    const blank8 = await gp.evaluate(async () => ({ blank: KN.store.isBlank(KN.store.get()) && !KN.notes.list().length, r: await KN.spare.run(), n: KN.spare.list().length }));
    const p8d = await peek();
    t.check("8 入れ物ごと消えた端末は空で始まり、予備を書かない（3件そのまま）", blank8.blank && blank8.r !== "kept" && blank8.n === 3
      && p8d.items[0].text === p8c.items[0].text, JSON.stringify(blank8));
    await gp.evaluate(() => KN.app.showScreen("settings"));
    await gp.waitForTimeout(400);
    await gp.locator(".set-layer:last-child .set-row", { hasText: "バックアップ" }).first().click();
    await gp.waitForTimeout(450);
    const row8 = gp.locator(".set-layer:last-child .set-row", { hasText: "予備から戻す" }).first();
    t.check("8 設定 → バックアップに「予備から戻す」", (await row8.count()) === 1);
    if (await row8.count()) {
      await row8.click();
      await gp.waitForTimeout(450);
      await gp.locator(".set-layer:last-child button.row", { hasText: /\d{1,2}:\d\d/ }).first().click({ timeout: 5000 }).catch(() => {});
      await gp.waitForSelector(".js-ok", { timeout: 4000 }).catch(() => {});
      await gp.locator(".js-ok").last().click({ timeout: 4000 }).catch(() => {});
      await gp.waitForFunction(() => /復元しました/.test(document.body.innerText), null, { timeout: 6000 }).catch(() => {});
      await gp.waitForFunction((n) => KN.notes.list().length >= n, 1, { timeout: 5000 }).catch(() => {});
      await gp.waitForTimeout(600);
      const back8 = await truth(gp);
      t.check("8 予備から戻すと、件数・日記の本文・ノートが元と同じ", JSON.stringify(back8.counts) === JSON.stringify(v8.counts)
        && back8.memo === v8.memo && back8.notes === v8.notes, `${JSON.stringify(back8.counts)} / ${JSON.stringify(v8.counts)}`);
      await gp.reload();
      await settleG();
      const again8 = await truth(gp);
      t.check("8 読み直しても残る", again8.memo === v8.memo && again8.notes === v8.notes);
    }
  }
  t.check("エラーが出ていない（G）", !G.errors.length, G.errors.join(" | "));
  await G.browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
