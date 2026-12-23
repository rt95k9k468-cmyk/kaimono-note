/* 壊し方の試験（docs/storage.md の「立て直しの計画」B5、2026年10月6日）。
   置き場を一つずつ壊して開き直し、記録とノートが黙って戻るか・何も失わないかを一本で見る。

   1. localStorage だけ消える      → 写しから訊かずに戻る（閉じる直前まで）。設定に「記録の写し：…の状態」（B1）
   2. 大きな保存場所だけ消える    → 記録はそのまま、写しは作り直す、印も点検の行も出ない
   3. ノートの入れ物だけ消える    → 控えにノートが入っている（B3）→ 設定の頭に一行（B4）→ 押すと合わせて戻る
   4. 元が写しより大きく少ない    → 設定の頭に一行（B4）→ 控えへ戻すと消える
   5. 容量（元に書けない）        → 写しには届き、開き直すと写しが勝つ
   6. 二つの画面                  → 互いの書いたものが残り、消えても最後の一件まで戻る
   7. 書く途中で閉じる            → 元に入ったものは残り、写しが追いつく
   8. 両方消える（新しい端末と同じ）→ 空で始まり、訊かない・Dropbox に空を送らない
   9. 容量・過去のやることを外したあと（R26）→ 元に書けない日も失わず外したまま・戻すのは書けて枠に入るときだけ
  10. 控えの部品（案C）→ 欠けた・印が合わない控えへは戻さず記録も変えない・印の合わない部品は外す・次に取ると
      同じ中身は書き直される・入れ物ごと消えても最新の丸ごとへ戻せる・どこからも引かれない部品だけ外す・
      いちばん新しい削除前は、あとの控えが来ても丸ごとを持ち、入れ物が消えてもそこへ戻せる（保3）
   Dropbox への通信は全部止めてある。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/break.js */
const { open, checker, URL, abortNoise } = require("./lib");

const KEY = "kaimono-note-v2";
const AWAY = URL.replace("index.html", "manifest.webmanifest");

(async () => {
  const t = checker("壊し方");
  let dbxCalls = 0;
  const { browser, ctx, page, errors } = await open({
    before: async (c) => {
      await c.route(/dropbox(api)?\.com/, (r) => { dbxCalls++; return r.abort(); });
      await c.addInitScript(() => {
        if (sessionStorage.getItem("__seeded") || localStorage.getItem("kaimono-note-v2")) return;
        sessionStorage.setItem("__seeded", "1");
        const d = "2026-10-06";
        localStorage.setItem("kaimono-note-v2", JSON.stringify({
          schema: 2,
          todos: Array.from({ length: 30 }, (_, i) => ({ id: "t" + i, title: "試験のやること" + i, due: d, done: false, archived: false, createdAt: d, order: i })),
        }));
      });
    },
  });

  const ready = async (p = page) => {
    await p.waitForFunction(() => window.KN && KN.store && KN.app && KN.liveIdb && KN.notes);
    await p.waitForTimeout(300);
    await p.evaluate(() => Promise.all([KN.liveIdb.ready(), KN.backup.checked(), KN.diaryIdb.ready(), KN.notes.ready()]));
  };
  const titles = (p = page) => p.evaluate(() => KN.store.get().todos.map((x) => x.title));
  const lsRaw = () => page.evaluate((K) => localStorage.getItem(K), KEY);
  const copy = () => page.evaluate(() => KN.liveIdb.flush().then(() => KN.idb.run(["meta"], "readonly", (t) => {
    const r = t.objectStore("meta").get("live");
    return () => (r.result ? r.result.v : null);
  })));
  const lastOpen = () => page.evaluate(() => KN.liveIdb.journal().filter((e) => e.kind === "open").pop() || null);
  /* 書きかけを全部書き切ってから、アプリの外（同じ置き場の別の頁）へ出て fn を走らせ、開き直す。 */
  const reopenAfter = async (fn, arg) => {
    await page.evaluate(() => Promise.all([KN.store.flush(), KN.liveIdb.flush(), KN.notes.flush()]));
    await page.evaluate(() => KN.notes.ready());
    await page.goto(AWAY);
    if (fn) await page.evaluate(fn, arg);
    await page.goto(URL);
    await ready();
  };
  const dropDb = (name) => new Promise((res) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = r.onerror = () => res();
    setTimeout(res, 3000);
  });
  const settingsRoot = async () => {
    await page.evaluate(() => KN.app.showScreen("settings"));
    await page.waitForTimeout(500);
    return page.locator(".set-layer:last-child").innerText();
  };
  const leaveSettings = () => page.evaluate(() => KN.app.showScreen("todo"));

  await ready();

  /* 1. localStorage だけ消える */
  await page.evaluate(() => KN.store.addTodo({ title: "1 閉じる直前のやること" }));
  await page.waitForTimeout(300);
  await reopenAfter(() => localStorage.clear());
  let tt = await titles();
  t.check("1 localStorage だけ消える：写しから戻る（閉じる直前の一件まで）", tt.length === 31 && tt.includes("1 閉じる直前のやること"), `todos=${tt.length}`);
  t.check("1 印も立たず訊かない", (await page.evaluate(() => KN.backup.lost())) === null);
  t.check("1 開いた記録に restored", ((await lastOpen()) || {}).did === "restored");
  await settingsRoot();
  await page.locator(".set-layer:last-child .set-row", { hasText: "バックアップ" }).first().click();   // この端末はバックアップの先
  await page.waitForTimeout(400);
  await page.locator(".set-layer:last-child .set-row", { hasText: "ストレージ" }).first().click();
  await page.waitForTimeout(400);
  const dataText = await page.locator(".set-layer:last-child").innerText();
  t.check("1 設定のバックアップに「記録の写し：…の状態」（B1）", /データの複製：\d+月\d+日 \d+:\d\dの状態/.test(dataText), dataText.slice(0, 200));
  await leaveSettings();

  /* 2. 大きな保存場所だけ消える */
  await page.evaluate(() => KN.store.addTodo({ title: "2 大きな保存場所が消える前" }));
  await page.waitForTimeout(300);
  await reopenAfter(dropDb, "kaimono-note");
  tt = await titles();
  t.check("2 大きな保存場所だけ消える：記録はそのまま", tt.length === 32 && tt.includes("2 大きな保存場所が消える前"), `todos=${tt.length}`);
  const v2 = await copy();
  t.check("2 写しは作り直される（元と同じ）", !!v2 && v2.json === (await lsRaw()));
  t.check("2 開いた記録に first", ((await lastOpen()) || {}).did === "first");
  t.check("2 印も点検の行も出ない", (await page.evaluate(() => [KN.backup.lost(), KN.backup.doubt()])).every((x) => x === null));

  /* 3. ノートの入れ物だけ消える（B3・B4） */
  const nid = await page.evaluate(() => {
    const n = KN.notes.draft();
    n.title = "試験のノート";
    n.body = "消えても戻る本文";
    KN.notes.put(n);
    return n.id;
  });
  await page.evaluate(() => KN.notes.flush());
  const took = await page.evaluate(() => KN.backup.take("試験"));
  const head = await page.evaluate(() => KN.backup.list()[0]);
  const body = await page.evaluate(() => KN.idb.run(["snapBodies"], "readonly", (t) => {
    const r = t.objectStore("snapBodies").getAll();
    return () => r.result.pop();
  }));
  t.check("3 控えにノートが入る（nb・大きさにノートのぶんも）", took === "taken" && head.nb === 1
    && !!body && head.size === body.payload.length + String(body.notes).length, JSON.stringify(head));
  t.check("3 控えの中身の隣に noteBook（記録の形は変えない）",
    !!body && typeof body.notes === "string" && JSON.parse(body.notes).notes.some((n) => n.id === nid) && !JSON.parse(body.payload).noteBook);
  t.check("3 同じなら取らない", (await page.evaluate(() => KN.backup.take("試験"))) === "same");
  await page.evaluate((id) => { KN.notes.begin(id); KN.notes.edit(id, { body: "消えても戻る本文。書き足し" }); }, nid);
  await page.evaluate(() => KN.notes.flush());
  t.check("3 ノートだけ変わっても取る", (await page.evaluate(() => KN.backup.take("試験"))) === "taken");
  await reopenAfter(dropDb, "kaimono-note-notes");
  t.check("3 ノートの入れ物が消えた", (await page.evaluate(() => KN.notes.list().length)) === 0);
  await page.waitForFunction(() => KN.backup.doubt() && KN.backup.doubt().notes, null, { timeout: 5000 }).catch(() => {});
  const root3 = await settingsRoot();
  t.check("3 設定の頭に「ノートがバックアップより少なくなっています」（B4）", root3.includes("ノートがバックアップより少なくなっています"), root3.slice(0, 120));
  await page.locator(".set-layer:last-child .set-row", { hasText: "ノートがバックアップより少なくなっています" }).first().click();
  await page.waitForSelector(".js-ok", { timeout: 4000 });
  await page.locator(".js-ok").last().click();
  await page.waitForTimeout(600);
  const back = await page.evaluate((id) => KN.notes.get(id), nid);
  t.check("3 押すと控えのノートが戻る（書き足した版）", !!back && back.body === "消えても戻る本文。書き足し", JSON.stringify(back));
  t.check("3 戻ったら行は消える", !(await page.locator(".set-layer:last-child").innerText()).includes("ノートがバックアップより少なく"));
  await leaveSettings();

  /* 4. 元が写しより大きく少ない（古い版が空に近い元を書いた、など） */
  await reopenAfter((K) => {
    const p = JSON.parse(localStorage.getItem(K));
    delete p.lsSeq;   // 番号の無い元は元が勝つ
    p.todos = p.todos.slice(0, 5);
    localStorage.setItem(K, JSON.stringify(p));
  }, KEY);
  t.check("4 元が勝つ（5件）", (await titles()).length === 5);
  await page.waitForFunction(() => KN.backup.doubt() && KN.backup.doubt().record, null, { timeout: 5000 }).catch(() => {});
  const root4 = await settingsRoot();
  t.check("4 設定の頭に「記録がバックアップより少なくなっています」（B4）", root4.includes("記録がバックアップより少なくなっています"), root4.slice(0, 120));
  const doubtLog = await page.evaluate(() => KN.liveIdb.journal().some((e) => e.kind === "doubt"));
  t.check("4 開いた記録に doubt", doubtLog);
  await leaveSettings();
  /* 写しの中身は控えにある（同じ中身がいちばん新しい控えにあれば、それ。無ければ「写しを置き換える前」）。 */
  const keepAt = await page.evaluate(() => (KN.backup.list().find((s) => s.summary.todos === 32) || {}).at);
  t.check("4 写しの中身は控えにある", !!keepAt);
  await page.evaluate((at) => KN.backup.restore(at).then(() => KN.store.flush()), keepAt);
  await page.waitForTimeout(300);
  t.check("4 戻すと 32件・行は消える", (await titles()).length === 32 && (await page.evaluate(() => KN.backup.doubt())) === null);

  /* 5. 容量（元に書けない） */
  await page.evaluate((K) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) {
      if (k === K) throw new DOMException("試験：いっぱい", "QuotaExceededError");
      return set.call(this, k, val);
    };
    KN.store.addTodo({ title: "5 元に書けなかったやること" });
  }, KEY);
  await page.waitForTimeout(400);
  t.check("5 保存の失敗を知っている", await page.evaluate(() => !!KN.store.saveError()));
  t.check("5 写しには届く", ((await copy()) || { json: "" }).json.includes("5 元に書けなかったやること"));
  await page.goto(AWAY);
  await page.goto(URL);
  await ready();
  tt = await titles();
  t.check("5 開き直すと写しが勝つ（33件）", tt.length === 33 && tt.includes("5 元に書けなかったやること"), `todos=${tt.length}`);
  t.check("5 元にも書き戻る", ((await lsRaw()) || "").includes("5 元に書けなかったやること"));
  t.check("5 開いた記録に older", ((await lastOpen()) || {}).did === "older");

  /* 6. 二つの画面 */
  const page2 = await ctx.newPage();
  page2.on("pageerror", (e) => { if (!abortNoise(e)) errors.push("2枚目: " + String(e)); });
  await page2.goto(URL);
  await ready(page2);
  await page.evaluate(() => KN.store.addTodo({ title: "6 一枚目で足した" }));
  await page.waitForTimeout(400);
  await page2.waitForTimeout(800);
  await ready(page2);
  t.check("6 二枚目に一枚目の一件が出る", (await titles(page2)).includes("6 一枚目で足した"));
  await page2.evaluate(() => KN.store.addTodo({ title: "6 二枚目で足した" }));
  await page2.waitForTimeout(400);
  await page.waitForTimeout(800);
  await ready();
  tt = await titles();
  t.check("6 一枚目に両方が残る", tt.includes("6 一枚目で足した") && tt.includes("6 二枚目で足した"), `todos=${tt.length}`);
  await page2.evaluate(() => Promise.all([KN.store.flush(), KN.liveIdb.flush()]));
  await page2.close();
  await reopenAfter(() => localStorage.clear());
  tt = await titles();
  t.check("6 そのあと localStorage が消えても、両方戻る", tt.includes("6 一枚目で足した") && tt.includes("6 二枚目で足した"), `todos=${tt.length}`);

  /* 7. 書く途中で閉じる（写しへ書く前に、頁ごと閉じる） */
  await page.evaluate(() => {
    KN.store.addTodo({ title: "7 閉じる直前その一" });
    KN.store.addTodo({ title: "7 閉じる直前その二" });
  });
  await page.waitForTimeout(200);
  const page3 = await ctx.newPage();
  page3.on("pageerror", (e) => { if (!abortNoise(e)) errors.push("3枚目: " + String(e)); });
  await page.close();
  await page3.goto(URL);
  await ready(page3);
  tt = await titles(page3);
  t.check("7 閉じても両方残る", tt.includes("7 閉じる直前その一") && tt.includes("7 閉じる直前その二"), `todos=${tt.length}`);
  const caught = await page3.evaluate((K) => KN.liveIdb.flush().then(() => KN.idb.run(["meta"], "readonly", (t) => {
    const r = t.objectStore("meta").get("live");
    return () => r.result && r.result.v.json === localStorage.getItem(K);
  })), KEY);
  t.check("7 写しが元に追いつく", caught);

  /* 8. 両方消える（新しい端末と同じ）。Dropbox の設定だけは残して、空を送らないかを見る。 */
  await page3.evaluate(() => Promise.all([KN.store.flush(), KN.liveIdb.flush()]));
  await page3.goto(AWAY);
  await page3.evaluate(() => {
    localStorage.clear();
    sessionStorage.setItem("__seeded", "1");
    localStorage.setItem("kaimono-note-dropbox", JSON.stringify({ appKey: "試験の鍵", refresh: "試験の更新札" }));
  });
  for (const name of ["kaimono-note", "kaimono-note-notes"]) await page3.evaluate(dropDb, name);
  const before8 = dbxCalls;
  await page3.goto(URL);
  await ready(page3);
  const s8 = await page3.evaluate(async () => ({
    blank: KN.store.isBlank(KN.store.get()),
    lost: KN.backup.lost(),
    doubt: KN.backup.doubt(),
    sent: await KN.dropbox.sync(),
  }));
  t.check("8 両方消える：空で始まる・訊かない・点検の行なし", s8.blank && s8.lost === null && s8.doubt === null, JSON.stringify(s8));
  t.check("8 Dropbox に空を送らない", s8.sent === "empty" && dbxCalls === before8, `${s8.sent} calls=${dbxCalls - before8}`);

  /* 9. 容量・過去のやることを外したあと（R26 の段2b） */
  const p9 = page3;
  const idle9 = () => p9.waitForFunction(() => !KN.todoPast.status().busy);
  const raw9 = () => p9.evaluate((K) => JSON.parse(localStorage.getItem(K) || "null"), KEY);
  const full = (K) => {
    window.__set9 = window.__set9 || Storage.prototype.setItem;
    const set = window.__set9;
    Storage.prototype.setItem = function (k, val) {
      if (k === K) throw new DOMException("試験：いっぱい", "QuotaExceededError");
      return set.call(this, k, val);
    };
  };
  const unfull = () => { Storage.prototype.setItem = window.__set9; };
  const backupRows = async () => {
    await p9.evaluate(() => KN.app.showScreen("settings"));
    await p9.waitForFunction(() => KN.app.activeScreen() === "settings" && document.querySelector(".set-layer .set-row"));
    await p9.waitForTimeout(250);
    await p9.locator(".set-layer:last-child .set-row", { hasText: "バックアップ" }).first().click();
    await p9.waitForTimeout(400);
    await p9.locator(".set-layer:last-child .set-row", { hasText: "ストレージ" }).first().click();
    await p9.waitForTimeout(400);
    const rows = await p9.locator(".set-layer:last-child .set-row").allTextContents();
    await p9.evaluate(() => KN.app.showScreen("todo"));
    await p9.waitForTimeout(200);
    return rows;
  };
  const reopen9 = async () => {
    await p9.evaluate(() => Promise.all([KN.store.flush(), KN.liveIdb.flush()]));
    await p9.goto(AWAY);
    await p9.goto(URL);
    await ready(p9);
    await p9.evaluate(() => KN.todoPast.ready());
    await idle9();
  };
  await p9.evaluate(() => {
    localStorage.removeItem("kaimono-note-dropbox");
    const base = (id, o) => ({ id, title: "9 " + id, createdAt: "2026-01-01T00:00:00.000Z", ...o });
    KN.store.update((s) => {
      s.todos = [
        base("o1", { done: true, doneAt: "2026-02-01T03:00:00.000Z", order: 1 }),
        base("o2", { done: true, doneAt: "2026-02-02T03:00:00.000Z", order: 2 }),
        base("o3", { archived: true, archivedAt: "2026-02-03T03:00:00.000Z", order: 3 }),
        base("n1", { order: 4 }),
      ];
    });
    KN.store.saveNow();
  });
  await p9.evaluate(() => KN.todoPast.ready());
  await idle9();
  const out9 = await p9.evaluate(async () => (await KN.todoPast.prepare()) && (await KN.todoPast.markOut(null)));
  {
    const lv = await raw9();
    t.check("9 外す：元は n1 だけ・o1〜o3 は印", out9 && lv.todos.map((x) => x.id).join() === "n1" && ["o1", "o2", "o3"].every((id) => (lv.todoOut || []).includes(id)), JSON.stringify(lv && lv.todoOut));
  }

  /* 9a. 元に書けない日に、過去の行を直し、一件足す */
  await p9.evaluate((K) => {
    eval("(" + K.full + ")")(K.key);
    KN.store.updateTodo("o1", { memo: "9 元に書けない日に直した" });
    KN.store.addTodo({ title: "9 元に書けなかったやること" });
  }, { key: KEY, full: full.toString() });
  await p9.waitForTimeout(400);
  await idle9();
  t.check("9a 保存の失敗を知っている", await p9.evaluate(() => !!KN.store.saveError()));
  t.check("9a 足した一件は写しに届く", await p9.evaluate(() => KN.liveIdb.flush().then(() => KN.idb.run(["meta"], "readonly", (x) => {
    const r = x.objectStore("meta").get("live");
    return () => !!r.result && r.result.v.json.includes("9 元に書けなかったやること");
  }))));
  await reopen9();
  {
    const st = await p9.evaluate(() => ({
      added: KN.store.get().todos.some((x) => x.title === "9 元に書けなかったやること"),
      memo: (KN.store.getTodo("o1") || {}).memo,
      past: ["o1", "o2", "o3"].every((id) => !!KN.store.getTodo(id)),
      out: KN.todoPast.isOut(),
    }));
    t.check("9a 開き直すと、足した一件も直した過去の行も残る", st.added && st.memo === "9 元に書けない日に直した" && st.past && st.out, JSON.stringify(st));
    await p9.evaluate(() => KN.store.saveNow());
    await idle9();
    await p9.waitForTimeout(300);
    const lv = await raw9();
    t.check("9a 元は外したまま（書けるようになっても過去の行を書き戻さない）",
      !lv.todos.some((x) => /^o/.test(x.id)) && ["o1", "o2", "o3"].every((id) => (lv.todoOut || []).includes(id)), lv.todos.map((x) => x.id).join());
  }

  /* 9b. 元に書けない日に戻す → 外したまま */
  {
    const r = await p9.evaluate(async (K) => {
      eval("(" + K.full + ")")(K.key);
      const back = await KN.todoPast.putBack();
      const out = KN.todoPast.isOut();
      eval("(" + K.unfull + ")")();
      return { back, out };
    }, { key: KEY, full: full.toString(), unfull: unfull.toString() });
    t.check("9b 元に書けないと戻さない・外したまま", r.back === false && r.out === true, JSON.stringify(r));
    const meta = await p9.evaluate(() => KN.idb.run(["meta"], "readonly", (x) => {
      const o = x.objectStore("meta").get("todoOut");
      return () => !!o.result;
    }));
    t.check("9b 外した記録も残る", meta);
    t.check("9b 戻せる大きさなら「記録に戻す」が出る", (await backupRows()).some((x) => x.includes("過去のやることを元の場所に戻す")));
  }

  /* 9c. 外したあとに大きな過去を戻す（復元）→ 全部を元へ書くと枠を超えるので、戻すを出さない */
  {
    const text = await p9.evaluate(() => {
      const s = JSON.parse(KN.store.exportJSON());
      for (let i = 0; i < 2100; i++) {
        s.todos.push({ id: `b${i}`, title: `9 大きな過去 ${i}`, createdAt: "2026-01-01T00:00:00.000Z", done: true, doneAt: "2026-02-10T03:00:00.000Z", order: 100 + i, memo: "z".repeat(1000) });
      }
      return JSON.stringify(s);
    });
    await p9.evaluate((x) => KN.store.importBackup(x), text);
    await idle9();
    await p9.waitForTimeout(400);
    const c = await p9.evaluate(() => ({ all: KN.store.liveChars({ todosIn: true }), live: KN.store.liveChars() }));
    t.check("9c 全部なら枠（200万字）を超え、外した形なら入る", c.all > 2000000 && c.live < 2000000, JSON.stringify(c));
    t.check("9c 元には大きな過去を書かない", ((await p9.evaluate((K) => localStorage.getItem(K), KEY)) || "").length < 200000);
    t.check("9c 枠を超えるなら「記録に戻す」を出さない", !(await backupRows()).some((x) => x.includes("過去のやることを元の場所に戻す")));
    await reopen9();
    const st = await p9.evaluate(() => ({ b: !!KN.store.getTodo("b2099"), o1: (KN.store.getTodo("o1") || {}).memo, out: KN.todoPast.isOut() }));
    t.check("9c 開き直すと棚から全部戻る・外したまま", st.b && st.o1 === "9 元に書けない日に直した" && st.out, JSON.stringify(st));
  }

  /* 10. 控えの部品（案C。docs/storage.md「控えを部品で持つ」）：欠けた・印が合わない・入れ物ごと消える */
  {
    const P = await open({ before: async (c) => { await c.route(/dropbox(api)?\.com/, (r) => r.abort()); } });
    const p = P.page;
    await p.waitForFunction(() => window.KN && KN.store && KN.backup && KN.liveIdb && KN.notes && KN.diaryIdb);
    await p.evaluate(() => Promise.all([KN.liveIdb.ready(), KN.backup.checked(), KN.diaryIdb.ready(), KN.notes.ready()]));
    const partsOf = () => p.evaluate(() => KN.idb.run(["snapParts"], "readonly", (t) => {
      const r = t.objectStore("snapParts").getAll();
      return () => r.result || [];
    }));
    const putPart = (x) => p.evaluate((x) => KN.idb.run(["snapParts"], "readwrite", (t) => { t.objectStore("snapParts").put(x); }), x);
    const failOf = (at, o) => p.evaluate(({ at, o }) => KN.backup.text(at, o).then(() => "ok", (e) => e.code || String(e.message)), { at, o });
    const textOf = (at, o) => p.evaluate(({ at, o }) => KN.backup.text(at, o).catch((e) => "失敗:" + (e.code || e.message)), { at, o });
    const nowText = () => p.evaluate(() => JSON.stringify(KN.store.get()));
    /* 「削除前」（間引かない）で三つ。A のあと一日目を直し、B のあと用事を一つ足す。 */
    const shot = await p.evaluate(async () => {
      const S = KN.store;
      for (let i = 0; i < 12; i++) S.addTodo({ title: "部品の試験" + i });
      S.setDayLog("2026-12-01", { memo: "部品の一日目。" });
      S.setDayLog("2026-12-02", { memo: "部品の二日目。" });
      const out = {};
      const take = async (k) => {
        await new Promise((r) => setTimeout(r, 30));
        const r = await KN.backup.take("削除前", { force: true });
        out[k] = { r, at: KN.backup.list()[0].at, text: JSON.stringify(S.get()) };
      };
      await take("A");
      S.setDayLog("2026-12-01", { memo: "部品の一日目を直した。" });
      await take("B");
      S.addTodo({ title: "部品のあとの用事" });
      await take("C");
      return out;
    });
    const heads = await p.evaluate(() => KN.backup.list());
    const h = (k) => heads.find((x) => x.at === shot[k].at) || {};
    t.check("10 部品で取れる（三つとも印つき）", ["A", "B", "C"].every((k) => shot[k].r === "taken" && h(k).r), JSON.stringify(heads.slice(0, 3)));
    t.check("10 丸ごとは最新だけ（同じ日）", h("C").w && !h("A").w && !h("B").w, JSON.stringify(heads.slice(0, 3).map((x) => [x.reason, x.w])));
    for (const k of ["A", "B", "C"]) {
      t.check(`10 ${k}：部品から組み直すと、取ったときの中身と一字違わず同じ`, (await textOf(shot[k].at, { from: "parts" })) === shot[k].text);
    }
    t.check("10 C：丸ごとも同じ", (await textOf(shot.C.at, { from: "whole" })) === shot.C.text);

    /* 部品が欠ける：A だけが引く「部品の一日目。」 */
    const onlyA = (await partsOf()).find((x) => x.v.includes("部品の一日目。"));
    t.check("10 A だけが引く部品がある", !!onlyA);
    await p.evaluate((h) => KN.idb.run(["snapParts"], "readwrite", (t) => { t.objectStore("snapParts").delete(h); }), onlyA && onlyA.h);
    const before = await nowText();
    const n0 = heads.length;
    const rA = await p.evaluate((at) => KN.backup.restore(at).then(() => "ok", (e) => e.code || e.message), shot.A.at);
    t.check("10 欠けた控えへは戻さない（part-missing）", rA === "part-missing", rA);
    t.check("10 欠けた控えへ戻そうとしても、記録は変わらず「復元前」も足さない",
      (await nowText()) === before && (await p.evaluate(() => KN.backup.list().length)) === n0);
    t.check("10 ほかの控え（B）は組み直せる", (await textOf(shot.B.at, { from: "parts" })) === shot.B.text);

    /* 印が合わない：B と C が引く「部品の二日目。」の中身を書き換える */
    const shared = (await partsOf()).find((x) => x.v.includes("部品の二日目。"));
    await putPart({ h: shared.h, v: shared.v.replace("部品の二日目。", "部品の二日目？") });
    t.check("10 印が合わない部品は読まない（part-bad）", (await failOf(shot.B.at, { from: "parts" })) === "part-bad");
    t.check("10 印が合わない部品は入れ物から外す", !(await partsOf()).some((x) => x.h === shared.h));
    t.check("10 丸ごとの控え（C）は戻せる中身のまま", (await textOf(shot.C.at, { from: "whole" })) === shot.C.text);
    t.check("10 次に取ると、同じ中身の部品は書き直されて B がまた組み直せる",
      (await p.evaluate(() => KN.backup.take("削除前", { force: true }))) === "taken"
      && (await textOf(shot.B.at, { from: "parts" })) === shot.B.text);

    /* 部品の入れ物ごと消える：丸ごとの控えが退路 */
    await p.evaluate(() => KN.idb.run(["snapParts"], "readwrite", (t) => { t.objectStore("snapParts").clear(); }));
    const newest = (await p.evaluate(() => KN.backup.list()))[0];
    t.check("10 部品が全部消えても、最新の丸ごとは中身を返す", newest.w && (await textOf(newest.at)) === (await nowText()));
    t.check("10 部品が全部消えたら、部品だけの控えは part-missing", (await failOf(shot.B.at)) === "part-missing");
    const rB = await p.evaluate((at) => KN.backup.restore(at).then(() => "ok", (e) => e.code || e.message), newest.at);
    t.check("10 最新の丸ごとへは戻せる", rB === "ok", rB);
    await p.evaluate(() => KN.store.addTodo({ title: "入れ物が消えたあとの用事" }));
    const D = await p.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 30));
      const r = await KN.backup.take("削除前");
      return { r, at: KN.backup.list()[0].at, text: JSON.stringify(KN.store.get()) };
    });
    t.check("10 次に取ると部品がそろい、組み直せる", D.r === "taken" && (await textOf(D.at, { from: "parts" })) === D.text);

    /* どの控えからも引かれない部品だけ外す */
    await putPart({ h: "j1.試験の迷子", v: "1" });
    await p.evaluate(() => KN.backup.settle());
    const left = await partsOf();
    t.check("10 どこからも引かれない部品は外す", !left.some((x) => x.h === "j1.試験の迷子"));
    t.check("10 引かれている部品は残す（D は部品からも丸ごとからも同じ）",
      (await textOf(D.at, { from: "parts" })) === D.text && (await textOf(D.at, { from: "whole" })) === D.text);
    t.check("10 丸ごとは最新だけに戻る（C・E は部品だけ）",
      (await p.evaluate(() => KN.backup.list().filter((x) => x.r && x.w).length)) === 1);

    /* いちばん新しい PINNED（D＝削除前）は、あとの控え（自動）が来ても丸ごとを持つ（保3）——部品の入れ物が壊れた日にも
       消す前へ戻れる。前は次の控えで丸ごとを外されていた。 */
    await p.evaluate(() => KN.store.addTodo({ title: "削除前のあとの用事" }));
    const X = await p.evaluate(async () => {
      await new Promise((r) => setTimeout(r, 30));
      return KN.backup.take("自動", { force: true });
    });
    const w10 = await p.evaluate(() => KN.backup.list().filter((x) => x.r && x.w).map((x) => [x.reason, x.at]));
    t.check("10 あとの自動が来ても、いちばん新しい削除前は丸ごとを持つ（丸ごとは最新と削除前の二つ）",
      X === "taken" && w10.length === 2 && w10.some((x) => x[1] === D.at), `${X} ${JSON.stringify(w10)}`);
    await p.evaluate(() => KN.idb.run(["snapParts"], "readwrite", (t) => { t.objectStore("snapParts").clear(); }));
    t.check("10 部品が全部消えても、削除前の丸ごとは中身を返す", (await textOf(D.at)) === D.text);
    const rD = await p.evaluate((at) => KN.backup.restore(at).then(() => "ok", (e) => e.code || e.message), D.at);
    const tD = await p.evaluate(() => KN.store.get().todos.map((x) => x.title));
    t.check("10 削除前の丸ごとへ戻せる（あとの用事は無い）", rD === "ok" && tD.includes("入れ物が消えたあとの用事")
      && !tD.includes("削除前のあとの用事"), `${rD} ${tD.length}`);
    t.check("10 ページのエラーが無い", P.errors.length === 0, P.errors.join("\n"));
    await P.browser.close();
  }

  t.check("ページのエラーが無い", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
