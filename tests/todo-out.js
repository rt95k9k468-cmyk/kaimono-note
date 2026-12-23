/* R26 の段2b：過去のやることを記録から外す（終わりに保2 の 2b：からだの過去も同じ形で）（2026年10月26日、docs/storage.md「R26 の案」。js/todo-past.js）。見るもの：
     - 設定「過去のやることを記録から外す」→ 準備する（読み比べ・控え「やることを外す前」）→「書き出して外す」→
       保存できたら外す（大きな保存場所の meta の todoOut に記録。state には置かない）
     - 外したあと：元には過去の行が無く、id は印（todoOut）に。記憶・書き出しは全件
     - 直した過去の行・新しく過去になった行は、棚に届いてから元から外れる。消した行は棚からも消える
     - 開き直すと棚から戻る（食い違いに数えない）。元は外したまま
     - 外したあとの復元は、過去の行を棚へ先に届けてから置き換える（罠e）
     - 棚を読めない日：印は持ち越す・書き出しは紙「一部が入りません」→ ファイル名「一部なし」・確かめると言う・
       設定の頭に一行
     - 「過去のやることを記録に戻す」で元に全件が戻り、外した記録が消える */
const fs = require("fs");
const { open, checker } = require("./lib");

const KEY = "kaimono-note-v2";
const NOW = new Date(2026, 9, 15, 12, 30);   // 過去の線は 2026-09-15

(async () => {
  const t = checker("過去のやることを記録から外す（R26 の段2b）");
  const { browser, ctx, page, errors } = await open({
    before: async (c, p) => {
      await c.route(/dropbox(api)?\.com/, (r) => r.abort());
      await p.clock.install({ time: NOW });
      await c.addInitScript(() => {
        if (sessionStorage.getItem("kn-test-idb-off") === "1") {
          IDBFactory.prototype.open = function () { throw new Error("試験：開けない"); };
        }
      });
    },
  });
  const ready = async () => {
    await page.waitForFunction(() => window.KN && KN.store && KN.app && KN.liveIdb && KN.todoPast);
    await page.waitForTimeout(300);
    await page.evaluate(() => Promise.all([KN.liveIdb.ready(), KN.diaryIdb.ready(), KN.todoPast.ready()]));
  };
  const idle = () => page.waitForFunction(() => !KN.todoPast.status().busy);
  const save = async () => { await page.evaluate(() => KN.store.saveNow()); await idle(); };
  const raw = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const liveIds = async () => (await raw()).todos.map((x) => x.id).sort().join(",");
  const marks = async () => ((await raw()).todoOut || []).slice().sort().join(",");
  const box = () => page.evaluate(() => KN.idb.run(["todoPast", "meta"], "readonly", (x) => {
    const r = x.objectStore("todoPast").getAll();
    const o = x.objectStore("meta").get("todoOut");
    return () => ({
      rows: Object.fromEntries((r.result || []).map((row) => [row.id, row])),
      out: o.result ? o.result.v : null,
    });
  }));
  const reopen = async (opts) => {
    await page.evaluate(() => KN.store.flush());
    await page.waitForTimeout(150);
    if (opts && opts.idbOff) await page.evaluate(() => sessionStorage.setItem("kn-test-idb-off", "1"));
    else await page.evaluate(() => sessionStorage.removeItem("kn-test-idb-off"));
    await page.reload();
    await ready();
  };
  /* 元が外した形に書き直されるのを待つ（届いたあと saveSoon）。 */
  const liveLacks = (ids) => page.waitForFunction(({ k, ids }) => {
    const p = JSON.parse(localStorage.getItem(k) || "null");
    return !!p && ids.every((id) => !p.todos.some((x) => x.id === id) && (p.todoOut || []).includes(id));
  }, { k: KEY, ids }, { timeout: 10000 }).then(() => true, () => false);
  const waitToast = (text) => page.waitForFunction(
    (s) => [...document.querySelectorAll(".toast-msg")].some((e) => e.textContent.includes(s)), text, { timeout: 20000 });
  const dialog = (text) => page.locator(".sheet, [role=dialog]", { hasText: text }).last();
  const rowTexts = () => page.locator(".set-layer:last-child .set-row").allTextContents();
  const tapRow = (text) => page.locator(".set-layer:last-child .set-row", { hasText: text }).first().click();
  const openBackup = async () => {
    await page.evaluate(() => KN.app.showScreen("settings"));
    await page.waitForFunction(() => KN.app.activeScreen() === "settings" && document.querySelector(".set-layer .set-row"));
    await page.waitForTimeout(250);
    await tapRow("バックアップ");   // 「この端末」はバックアップの一枚の先（2026年12月17日）
    await page.waitForTimeout(400);
    await tapRow("ストレージ");
    await page.waitForTimeout(400);
  };
  const rootTexts = async () => {
    await page.evaluate(() => KN.app.showScreen("archive"));
    await page.waitForTimeout(200);
    await page.evaluate(() => KN.app.showScreen("settings"));
    await page.waitForFunction(() => KN.app.activeScreen() === "settings" && document.querySelector(".set-layer .set-row"));
    await page.waitForTimeout(250);
    return page.locator(".set-layer:first-child .set-row").allTextContents();
  };
  await ready();

  /* 記録：過去になるもの三つ（済ませた・片づけた・くり返しのやった記録）と、ならないもの。 */
  await page.evaluate(() => {
    const S = KN.store;
    S.reset();
    const base = (id, o) => ({ id, title: "試験 " + id, createdAt: "2026-06-01T00:00:00.000Z", ...o });
    S.update((s) => {
      s.todos = [
        base("p1", { done: true, doneAt: "2026-08-01T03:00:00.000Z", order: 5, memo: "一" }),
        base("p2", { archived: true, archivedAt: "2026-07-01T03:00:00.000Z", order: 6 }),
        base("tr", { done: true, doneAt: "2026-08-15T03:00:00.000Z", due: "2026-08-15", trace: true, order: 7 }),
        base("rp", { repeat: "daily", due: "2026-10-15", done: true, doneAt: "2026-08-01T03:00:00.000Z", order: 1 }),
        base("op", { due: "2026-08-01", order: 2 }),
        base("nd", { done: true, doneAt: null, order: 3 }),
        base("rc", { done: true, doneAt: "2026-10-10T03:00:00.000Z", order: 4 }),
      ];
    });
  });
  await save();
  await reopen();

  /* ---- 外す：準備する → 書き出して外す ---- */
  await openBackup();
  t.check("設定に「過去のやることを移動」", (await rowTexts()).some((x) => x.includes("過去のやることを移動")));
  await tapRow("過去のやることを移動");
  const ask = dialog("過去のやることを移動しますか");
  await ask.waitFor();
  await ask.locator(".js-ok").click();
  await waitToast("準備ができました");
  await page.waitForTimeout(300);
  t.check("準備すると「やることを外す前」の控えが取れる",
    await page.evaluate(() => KN.backup.list().some((s) => s.reason === "やることを外す前")));
  t.check("準備しただけでは外さない", (await liveIds()) === "nd,op,p1,p2,rc,rp,tr" && !(await box()).out);
  t.check("「書き出して移動」が出る", (await rowTexts()).some((x) => x.includes("書き出して移動")));

  const dl = page.waitForEvent("download");
  await tapRow("書き出して移動");
  const file = await dl;
  const ok = dialog("保存できましたか");
  await ok.waitFor();
  await ok.locator(".js-ok").click();
  await waitToast("過去のやることを移動しました");
  await page.waitForTimeout(400);
  {
    const text = fs.readFileSync(await file.path(), "utf8");
    t.check("外す前の書き出しには過去の行が入っている", text.includes("試験 p1") && !file.suggestedFilename().includes("一部なし"), file.suggestedFilename());
    const r = await raw();
    const b = await box();
    t.check("外したあと：元に過去の行が無い", (await liveIds()) === "nd,op,rc,rp", await liveIds());
    t.check("外した id は元の印に", (await marks()) === "p1,p2,tr", await marks());
    t.check("外したと、大きな保存場所に記録", !!(b.out && b.out.at && b.out.exportedAt), JSON.stringify(b.out));
    t.check("記録の state には置かない", !JSON.stringify(r).includes("exportedAt"));
    const mem = await page.evaluate(() => ({ n: KN.store.get().todos.length, out: KN.store.todoOut().length, ex: KN.store.exportJSON() }));
    t.check("記憶は全件・印なし（控え・Dropbox は待たずに全件）", mem.n === 7 && mem.out === 0, JSON.stringify({ n: mem.n, out: mem.out }));
    t.check("書き出しは全件", mem.ex.includes("試験 tr") && !mem.ex.includes("todoOut"));
    t.check("外したあとは「過去のやることを元の場所に戻す」が出る", (await rowTexts()).some((x) => x.includes("過去のやることを元の場所に戻す")));
    t.check("困ったときの記録に外したと出る", (await page.evaluate(() => KN.todoPast.text())).includes("\"isOut\":true"));
  }

  /* ---- 外したあと：直す・新しく過去になる・消す ---- */
  /* 書いた瞬間は棚に届いていないので元にも書き、届いたら書き直して外す。 */
  const inLive = (id) => page.evaluate(({ k, id }) => JSON.parse(localStorage.getItem(k)).todos.some((x) => x.id === id), { k: KEY, id });
  await page.evaluate(() => { KN.store.updateTodo("p1", { memo: "二" }); KN.store.saveNow(); });
  t.check("直した過去の行は、届く前は元にも書く", await inLive("p1"));
  t.check("直した過去の行は、棚に届いてから元から外れる", await liveLacks(["p1"]));
  t.check("棚は直した字", JSON.parse((await box()).rows.p1.json).memo === "二");
  await page.evaluate(() => {
    KN.store.update((s) => { const x = s.todos.find((y) => y.id === "op"); x.done = true; x.doneAt = "2026-08-02T03:00:00.000Z"; });
    KN.store.saveNow();
  });
  t.check("新しく過去になった行は、届く前は元に", await inLive("op"));
  t.check("新しく過去になった行も、棚に届いてから外れる", await liveLacks(["op"]) && !!(await box()).rows.op);
  await page.evaluate(() => KN.store.removeTodo("p2"));
  await save();
  await page.waitForTimeout(300);
  t.check("消した過去の行は棚からも印からも消える", !(await box()).rows.p2 && !(await marks()).includes("p2"), await marks());

  /* ---- 開き直す：棚から戻る。元は外したまま ---- */
  await reopen();
  {
    const st = await page.evaluate(() => ({ s: KN.todoPast.status(), p1: (KN.store.getTodo("p1") || {}).memo, out: KN.store.todoOut().length }));
    t.check("開き直すと棚から戻る", st.p1 === "二" && st.out === 0 && st.s.last.back === 3, JSON.stringify(st.s.last));
    t.check("戻したのは食い違いに数えない", st.s.last.fixed === 0 && st.s.last.added === 0, JSON.stringify(st.s.last));
    await page.evaluate(() => KN.store.saveNow());
    await page.waitForTimeout(300);
    t.check("開き直しても元は外したまま", (await liveIds()) === "nd,rc,rp" && (await marks()) === "op,p1,tr", `${await liveIds()} / ${await marks()}`);
  }

  /* ---- 外したあとの復元：棚へ先に届けてから（罠e） ---- */
  {
    const text = await page.evaluate(() => {
      const s = JSON.parse(KN.store.exportJSON());
      for (let i = 0; i < 40; i++) {
        s.todos.push({ id: `q${i}`, title: `戻す ${i}`, createdAt: "2026-05-01T00:00:00.000Z", done: true, doneAt: "2026-07-10T03:00:00.000Z", order: 100 + i, memo: "z".repeat(500) });
      }
      return JSON.stringify(s);
    });
    const r = await page.evaluate((x) => KN.store.inspectBackup(x), text);
    t.check("確かめると、過去の行の字数が分かる", r.ok && r.past > 40 * 500 && !r.pastBare, JSON.stringify({ past: r.past, bare: r.pastBare }));
    await page.evaluate((x) => KN.store.importBackup(x), text);
    await idle();
    await page.waitForTimeout(400);
    const b = await box();
    const lv = await raw();
    t.check("復元した過去の行は棚にある", Array.from({ length: 40 }, (_, i) => `q${i}`).every((id) => !!b.rows[id]));
    t.check("復元しても元には書かない", !lv.todos.some((x) => /^q/.test(x.id)) && (lv.todoOut || []).includes("q39"), String(lv.todos.length));
    t.check("記憶には入る", await page.evaluate(() => !!KN.store.getTodo("q0") && !!KN.store.getTodo("p1")));
  }

  /* ---- 棚を読めない日 ---- */
  await reopen({ idbOff: true });
  {
    const st = await page.evaluate(() => ({ phase: KN.todoPast.status().phase, p1: !!KN.store.getTodo("p1"), out: KN.store.todoOut().length }));
    t.check("読めない日は off・外した行は記憶に無い", st.phase === "off" && !st.p1 && st.out >= 43, JSON.stringify(st));
    await page.evaluate(() => KN.store.updateTodo("rc", { memo: "読めない日に書いた" }));
    await page.evaluate(() => KN.store.saveNow());
    t.check("読めない日も印は持ち越す", (await marks()).split(",").length >= 43 && !(await liveIds()).includes("p1"));
    t.check("設定の頭に一行", (await rootTexts()).some((x) => x.includes("過去のやることを読み込めません")));
    await tapRow("バックアップ");
    await page.waitForTimeout(400);
    await tapRow("ストレージ");
    await page.waitForTimeout(400);
    t.check("読めない日は外す・戻すを出さない", !(await rowTexts()).some((x) => x.includes("過去のやることを記録")));
    await page.evaluate(() => KN.settingsParts.go("keep"));
    await page.waitForTimeout(400);
    await tapRow("バックアップを保存");
    const bare = dialog("一部の記録は含まれません");
    await bare.waitFor();
    /* 付けた名前は a.download から見る（試験の Chromium は日本語の名前を「download」にする）。 */
    await page.evaluate(() => {
      window.__dlNames = [];
      const orig = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dlNames.push(this.download); return orig.call(this); };
    });
    const dl2 = page.waitForEvent("download");
    await bare.locator(".js-ok").click();
    const f2 = await dl2;
    const named = await page.evaluate(() => window.__dlNames.join());
    t.check("書き出しのファイル名に「一部なし」", named.includes("一部なし") && named.endsWith(".json"), named);
    const saved = dialog("保存できましたか");
    await saved.waitFor();
    const before = await page.evaluate(() => KN.backup.lastExportAt());
    await saved.locator(".js-ok").click();
    await page.waitForTimeout(300);
    t.check("前回の書き出しに数えない", (await page.evaluate(() => KN.backup.lastExportAt())) === before);
    const r = await page.evaluate((x) => KN.store.inspectBackup(x), fs.readFileSync(await f2.path(), "utf8"));
    t.check("確かめると「入っていない過去のやること」", r.ok && r.pastBare);
  }

  /* ---- 読めた日：戻す ---- */
  await reopen();
  await openBackup();
  t.check("読めた日は頭の一行が消える", !(await rootTexts()).some((x) => x.includes("過去のやること")));
  await tapRow("バックアップ");
  await page.waitForTimeout(400);
  await tapRow("ストレージ");
  await page.waitForTimeout(400);
  await tapRow("過去のやることを元の場所に戻す");
  const back = dialog("過去のやることを元の場所に戻しますか");
  await back.waitFor();
  await back.locator(".js-ok").click();
  await waitToast("過去のやることを元の場所に戻しました");
  await page.waitForTimeout(300);
  {
    const lv = await raw();
    t.check("戻すと元に全件", lv.todos.some((x) => x.id === "p1") && lv.todos.some((x) => x.id === "q39") && !lv.todoOut, String(lv.todos.length));
    t.check("戻すと外した記録が消える", !(await box()).out);
    t.check("読めない日に書いたものも残る", (await page.evaluate(() => (KN.store.getTodo("rc") || {}).memo)) === "読めない日に書いた");
    await reopen();
    t.check("戻したあと開き直しても元に全件", (await raw()).todos.some((x) => x.id === "tr"));
  }

  /* ======== 保2 の 2b：過去のからだの記録を外す（js/diet-past.js・shots/ho2-plan-2026-12-17.md） ========
     30日より前の食事（AI の原文ごと）・お酒・飲みたいを、やることと同じ二回で元から外す。体重は外さない。 */
  const dbox = () => page.evaluate(() => KN.idb.run(["dietPast", "meta"], "readonly", (x) => {
    const r = x.objectStore("dietPast").getAll();
    const o = x.objectStore("meta").get("dietOut");
    return () => ({ rows: Object.fromEntries((r.result || []).map((row) => [row.id, row])), out: o.result ? o.result.v : null });
  }));
  const dIdle = () => page.waitForFunction(() => !KN.dietPast.status().busy);
  const dMarks = async () => ((await raw()).dietOut || []).slice().sort().join(",");
  const dHas = async (kind, id) => (((await raw()).diet || {})[kind] || []).some((r) => r.id === id);
  const dLacks = (pairs) => page.waitForFunction(({ k, pairs }) => {
    const p = JSON.parse(localStorage.getItem(k) || "null");
    return !!p && pairs.every(([kind, id]) => !(p.diet[kind] || []).some((r) => r.id === id) && (p.dietOut || []).includes(`${kind}:${id}`));
  }, { k: KEY, pairs }, { timeout: 10000 }).then(() => true, () => false);
  const D = await page.evaluate(() => {
    const S = KN.store;
    const m1 = S.addMeal({ day: "2026-08-01", slot: "lunch", time: "12:00", memo: "からだの昼", ai: { kcal: 600, raw: "からだの原文" } });
    const m2 = S.addMeal({ day: "2026-10-10", slot: "lunch", time: "12:00", memo: "近い昼" });
    const d1 = S.addDrink({ day: "2026-07-01", kind: "beer", volumeMl: 350 });
    const u1 = S.addUrge({ day: "2026-06-01", before: 3 });
    S.addWeight({ day: "2026-07-01", time: "07:00", kg: 60 });
    return { m1: m1.id, m2: m2.id, d1: d1.id, u1: u1.id };
  });
  const OUT3 = [`drinks:${D.d1}`, `meals:${D.m1}`, `urges:${D.u1}`].sort().join(",");
  await save();
  await reopen();
  await page.evaluate(() => KN.dietPast.ready());
  await dIdle();

  await openBackup();
  t.check("からだ：設定に「過去のからだの記録を移動」", (await rowTexts()).some((x) => x.includes("過去のからだの記録を移動")));
  await tapRow("過去のからだの記録を移動");
  const dAsk = dialog("過去のからだの記録を移動しますか");
  await dAsk.waitFor();
  await dAsk.locator(".js-ok").click();
  await waitToast("準備ができました");
  await page.waitForTimeout(300);
  t.check("からだ：準備すると「からだを外す前」の控え（間引かない）",
    await page.evaluate(() => KN.backup.list().some((s) => s.reason === "からだを外す前")));
  t.check("からだ：準備しただけでは外さない", (await dHas("meals", D.m1)) && !(await dbox()).out);
  const ddl = page.waitForEvent("download");
  await tapRow("書き出して移動");
  const dfile = await ddl;
  const dok = dialog("保存できましたか");
  await dok.waitFor();
  await dok.locator(".js-ok").click();
  await waitToast("過去のからだの記録を移動しました");
  await page.waitForTimeout(400);
  {
    const text = fs.readFileSync(await dfile.path(), "utf8");
    t.check("からだ：外す前の書き出しに AI の原文まで入っている", text.includes("からだの原文"));
    const r = await raw();
    const b = await dbox();
    t.check("からだ：外したあと、元に30日より前の食事・お酒・飲みたいが無い",
      !(await dHas("meals", D.m1)) && !(await dHas("drinks", D.d1)) && !(await dHas("urges", D.u1)) && !JSON.stringify(r).includes("からだの原文"));
    t.check("からだ：近い食事と体重は元に残る", (await dHas("meals", D.m2)) && r.diet.weights.length === 1);
    t.check("からだ：外した行は元の印に（種類:id）", (await dMarks()) === OUT3, await dMarks());
    t.check("からだ：外したと大きな保存場所に記録・state には置かない", !!(b.out && b.out.at && b.out.exportedAt) && !JSON.stringify(r).includes("exportedAt"), JSON.stringify(b.out));
    const mem = await page.evaluate(() => ({ n: KN.store.get().diet.meals.length, out: KN.store.dietOut().length, ex: KN.store.exportJSON() }));
    t.check("からだ：記憶は全件・印なし・書き出しは全件", mem.n === 2 && mem.out === 0 && mem.ex.includes("からだの原文") && !mem.ex.includes("dietOut"), JSON.stringify({ n: mem.n, out: mem.out }));
    t.check("からだ：外したあとは「過去のからだの記録を元の場所に戻す」が出る", (await rowTexts()).some((x) => x.includes("過去のからだの記録を元の場所に戻す")));
    t.check("からだ：困ったときの記録に外したと出る", (await page.evaluate(() => KN.dietPast.text())).includes("\"isOut\":true"));
  }
  /* 直した過去の行は、届く前は元にも書き、届いたら外れる。 */
  await page.evaluate((id) => { KN.store.updateMeal(id, { memo: "直した昼" }); KN.store.saveNow(); }, D.m1);
  t.check("からだ：直した過去の食事は、届く前は元にも書く", await dHas("meals", D.m1));
  t.check("からだ：棚に届いてから元から外れる", await dLacks([["meals", D.m1]]));
  t.check("からだ：棚は直した字", JSON.parse((await dbox()).rows[`meals:${D.m1}`].json).memo === "直した昼");
  /* 開き直す：棚から戻る。元は外したまま。 */
  await reopen();
  await page.evaluate(() => KN.dietPast.ready());
  await dIdle();
  {
    const st = await page.evaluate((id) => ({ s: KN.dietPast.status(), memo: ((KN.store.get().diet.meals.find((r) => r.id === id)) || {}).memo, out: KN.store.dietOut().length }), D.m1);
    t.check("からだ：開き直すと棚から戻る（食い違いに数えない）", st.memo === "直した昼" && st.out === 0 && st.s.last.back === 3 && st.s.last.fixed === 0 && st.s.last.added === 0, JSON.stringify(st.s.last));
    await page.evaluate(() => KN.store.saveNow());
    t.check("からだ：開き直しても元は外したまま", await dLacks([["meals", D.m1], ["drinks", D.d1], ["urges", D.u1]]), await dMarks());
  }
  /* 外したあとの復元：棚へ先に届けてから置き換える。 */
  {
    const text = await page.evaluate(() => {
      const s = JSON.parse(KN.store.exportJSON());
      for (let i = 0; i < 30; i++) s.diet.meals.push({ id: `dq${i}`, day: "2026-07-10", time: "12:00", slot: "lunch", memo: `戻す昼 ${i}`, items: [] });
      return JSON.stringify(s);
    });
    await page.evaluate((x) => KN.store.importBackup(x), text);
    await dIdle();
    await page.waitForTimeout(400);
    const b = await dbox();
    t.check("からだ：復元した過去の食事は棚にある", Array.from({ length: 30 }, (_, i) => `meals:dq${i}`).every((id) => !!b.rows[id]));
    t.check("からだ：復元しても元には書かない", !(await dHas("meals", "dq0")) && (await dMarks()).includes("meals:dq29"));
    t.check("からだ：記憶には入る", await page.evaluate(() => KN.store.get().diet.meals.some((r) => r.id === "dq0")));
  }
  /* 棚を読めない日：印は持ち越す・頭に一行・書き出しは「一部が入りません」。 */
  await reopen({ idbOff: true });
  {
    const st = await page.evaluate((id) => ({ phase: KN.dietPast.status().phase, m1: KN.store.get().diet.meals.some((r) => r.id === id), out: KN.store.dietOut().length }), D.m1);
    t.check("からだ：読めない日は off・外した行は記憶に無い", st.phase === "off" && !st.m1 && st.out >= 33, JSON.stringify(st));
    await page.evaluate(() => KN.store.saveNow());
    t.check("からだ：読めない日も印は持ち越す", (await dMarks()).split(",").length >= 33);
    t.check("からだ：設定の頭に一行", (await rootTexts()).some((x) => x.includes("過去のからだの記録を読み込めません")));
    await page.evaluate(() => KN.settingsParts.go("keep"));
    await page.waitForTimeout(400);
    await tapRow("バックアップを保存");
    const bare = dialog("一部の記録は含まれません");
    await bare.waitFor({ timeout: 5000 }).catch(() => {});
    t.check("からだ：書き出す前に「一部が入りません」", await bare.isVisible());
    if (await bare.isVisible()) await bare.locator(".js-cancel").click();
  }
  /* 読めた日：戻す。 */
  await reopen();
  await page.evaluate(() => KN.dietPast.ready());
  await openBackup();
  await tapRow("過去のからだの記録を元の場所に戻す");
  const dBack = dialog("過去のからだの記録を元の場所に戻しますか");
  await dBack.waitFor();
  await dBack.locator(".js-ok").click();
  await waitToast("過去のからだの記録を元の場所に戻しました");
  await page.waitForTimeout(300);
  t.check("からだ：戻すと元に全件・印なし", (await dHas("meals", D.m1)) && (await dHas("meals", "dq29")) && (await dHas("urges", D.u1)) && !(await raw()).dietOut);
  t.check("からだ：戻すと外した記録が消える", !(await dbox()).out);
  /* 外したあと、からだの棚だけ消える：印は捨てずに持ち越し、頭で言う（戻すのはバックアップから）。 */
  {
    const out2 = await page.evaluate(async () => (await KN.dietPast.prepare()) && (await KN.dietPast.markOut(null)));
    await page.waitForTimeout(300);
    t.check("からだ：もう一度外せる", out2 && !(await dHas("meals", D.m1)), String(out2));
    await page.evaluate(() => KN.idb.run(["dietPast"], "readwrite", (x) => { x.objectStore("dietPast").clear(); }));
    await reopen();
    await page.evaluate(() => KN.dietPast.ready());
    const st = await page.evaluate(() => ({ last: KN.dietPast.status().last, out: KN.store.dietOut().length }));
    t.check("からだ：棚だけ消えると、印は記憶に残り missing に数える", st.out >= 33 && st.last.missing >= 33, JSON.stringify(st));
    await page.evaluate(() => KN.store.saveNow());
    t.check("からだ：棚だけ消えても印は元に持ち越す", (await dMarks()).split(",").length >= 33);
    t.check("からだ：棚だけ消えたら設定の頭に一行", (await rootTexts()).some((x) => x.includes("過去のからだの記録が見つかりませんでした")));
  }

  t.check("エラーが出ない", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})().catch((err) => { console.error(err); process.exit(1); });
