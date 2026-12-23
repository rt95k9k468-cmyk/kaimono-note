/* 記録の写し（js/live-idb.js、docs/storage.md の「記録の写し」、2026年10月6日）。

   - 開くと元（localStorage）の一本が写し（IndexedDB meta "live"）へ入る。書くたびに追う。
   - localStorage だけを丸ごと消して開く → 訊かずに写しから戻る（閉じる直前の一字まで）。
     印（lost）は立たず、Dropbox も見合わせない。開いた記録に "restored"。
   - 元の保存が落ちていた（写しのほうが番号が大きい）→ 写しが勝つ。戻す前の記憶は
     控え「写しから戻す前」へ。
   - 元に番号が無い（直に書いた）→ 元が勝つ（写しへ）。
   - 一度に大きく減る保存 → 減る前の元が控え「大きく減る前」に。すべて削除では取らない
     （「削除前」がある）。
   - 使っているうちに元が消えた → 次の保存で元が戻り、開いた記録に "vanished"。
     そこで読み直し（引っぱって更新）をしても、空を読み込まない。
   - 開いた記録を読み終える前の note()（start 前・starting）も残り、前の記録も消えない。
   - 写しへ書いている最中に隠れても、次の一拍が時計を待たずに届く（隠れた窓の時計を止めて見る）。
   - 間引く控え（now）が見比べより先に鎖へ入っても、写しの立ち上がりの控えと待ちあわない。
   Dropbox への通信は全部止めてある。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/live-idb.js */
const { open, checker, URL } = require("./lib");

const KEY = "kaimono-note-v2";

(async () => {
  const t = checker("live-idb");
  const { browser, page, errors } = await open({
    before: async (c) => {
      await c.route(/dropbox(api)?\.com/, (r) => r.abort());
      await c.addInitScript(() => {
        if (sessionStorage.getItem("__seeded")) return;
        sessionStorage.setItem("__seeded", "1");
        const d = "2026-10-06";
        localStorage.setItem("kaimono-note-v2", JSON.stringify({
          schema: 2,
          todos: Array.from({ length: 30 }, (_, i) => ({ id: "t" + i, title: "試験のやること" + i, due: d, done: false, archived: false, createdAt: d, order: i })),
        }));
        localStorage.setItem("kaimono-note-dropbox", JSON.stringify({ appKey: "試験の鍵", refresh: "試験の更新札" }));
      });
    },
  });

  const ready = async () => {
    await page.waitForFunction(() => window.KN && KN.store && KN.app && KN.liveIdb);
    await page.waitForTimeout(300);
    await page.evaluate(() => Promise.all([KN.liveIdb.ready(), KN.backup.checked(), KN.diaryIdb.ready()]));
  };
  const copy = () => page.evaluate(() => KN.liveIdb.flush().then(() => KN.idb.run(["meta"], "readonly", (t) => {
    const r = t.objectStore("meta").get("live");
    return () => (r.result ? r.result.v : null);
  })));
  const lsRaw = () => page.evaluate((K) => localStorage.getItem(K), KEY);
  const todos = () => page.evaluate(() => KN.store.get().todos.length);
  const reasons = () => page.evaluate(() => KN.backup.list().map((s) => s.reason));
  const lastOpen = () => page.evaluate(() => KN.liveIdb.journal().filter((e) => e.kind === "open").pop() || null);
  const lostDialog = () => page.locator(".sheet-title, [class*=title]").filter({ hasText: "データが見つかりませんでした" });
  /* 別の頁へ離れてから、localStorage だけを消して戻る（大きな保存場所は残る）。 */
  const wipeLs = async () => {
    await page.goto(URL + "#away");
    await page.evaluate(() => KN.store.flush());
    await page.evaluate(() => KN.liveIdb.flush());
    await page.goto(URL.replace("index.html", "manifest.webmanifest"));
    /* 消え残った鍵が一つある形（12/19 は keys 4）。名は開いた記録の left に出る。中身は出さない。 */
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("kn-left-probe", "消え残った中身"); });
    await page.goto(URL);
    await ready();
  };

  /* 1. 開くと写しができ、書くたびに追う。 */
  await ready();
  let v = await copy();
  t.check("開くと写しができる", !!(v && v.json), JSON.stringify(v && { seq: v.seq }));
  await page.evaluate(() => KN.store.addTodo({ title: "閉じる直前に足したやること" }));
  await page.waitForTimeout(300);
  v = await copy();
  const raw1 = await lsRaw();
  t.check("書くたびに写しが元と同じ中身になる", v && v.json === raw1, `copy ${v && v.json.length} / ls ${raw1 && raw1.length}`);
  t.check("写しの番号は元の番号", v && v.seq === JSON.parse(raw1).lsSeq, `${v && v.seq} / ${JSON.parse(raw1).lsSeq}`);

  /* 2. localStorage だけが消えた → 訊かずに写しから戻る。 */
  await wipeLs();
  const s2 = await page.evaluate(async () => ({
    todos: KN.store.get().todos.length,
    last: KN.store.get().todos.some((x) => x.title === "閉じる直前に足したやること"),
    lost: KN.backup.lost(),
    sent: await KN.dropbox.sync(),
    dbx: KN.dropbox.status().connected,
  }));
  t.check("消えても写しから戻る（31件）", s2.todos === 31, `todos=${s2.todos}`);
  t.check("閉じる直前の一件まで戻る", s2.last);
  t.check("印は立たない", s2.lost === null);
  t.check("訊かない", (await lostDialog().count()) === 0);
  t.check("Dropbox は見合わせない", s2.sent !== "held", s2.sent);
  t.check("Dropbox の設定も戻る", s2.dbx);
  t.check("元にも書き戻る", JSON.parse((await lsRaw()) || "{}").todos.length === 31);
  t.check("開いた記録に restored", ((await lastOpen()) || {}).did === "restored", JSON.stringify(await lastOpen()));
  const J2 = await page.evaluate(() => KN.liveIdb.journal().filter((e) => e.kind === "open"));
  const left2 = (J2[J2.length - 1] || {}).left;
  t.check("戻したときは、開いたときに残っていた鍵の名を記録へ（名だけ・元の鍵は無い）",
    Array.isArray(left2) && left2.includes("kn-left-probe") && !left2.includes(KEY) && !JSON.stringify(left2).includes("消え残った"), JSON.stringify(left2));
  t.check("ふだんの開いた記録に鍵の名は付かない", J2.length > 1 && J2.slice(0, -1).every((e) => !("left" in e)), JSON.stringify(J2.map((e) => e.did)));

  /* 3. 元の保存が落ちていた（写しが新しい）→ 写しが勝つ。 */
  await page.evaluate((K) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, val) {
      if (k === K) throw new DOMException("試験：いっぱい", "QuotaExceededError");
      return set.call(this, k, val);
    };
    KN.store.addTodo({ title: "元に書けなかったやること" });
  }, KEY);
  await page.waitForTimeout(400);
  const v3 = await copy();
  t.check("元が書けなくても写しには届く", v3.json.includes("元に書けなかったやること"));
  await page.reload();
  await ready();
  t.check("写しが新しい：写しが勝つ（32件）", (await todos()) === 32, `todos=${await todos()}`);
  t.check("写しが新しい：元にも書き戻る", ((await lsRaw()) || "").includes("元に書けなかったやること"));
  t.check("戻す前の記憶は控え「写しから戻す前」に", (await reasons()).includes("写しから戻す前"), JSON.stringify(await reasons()));
  t.check("開いた記録に older", ((await lastOpen()) || {}).did === "older");

  /* 4. 元に番号が無い（直に書いた）→ 元が勝つ。 */
  await page.evaluate((K) => {
    KN.store.flush();
    const p = JSON.parse(localStorage.getItem(K));
    delete p.lsSeq;
    p.todos = p.todos.slice(0, 31);
    localStorage.setItem(K, JSON.stringify(p));
  }, KEY);
  await page.reload();
  await ready();
  t.check("元に番号が無い：元が勝つ（31件）", (await todos()) === 31, `todos=${await todos()}`);
  const v4 = await copy();
  t.check("元に番号が無い：写しは元に合わせる", JSON.parse(v4.json).todos.length === 31);

  /* 5. 一度に大きく減る → 減る前が控えに。 */
  const before5 = (await reasons()).filter((r) => r === "大きく減る前").length;
  await page.evaluate(() => KN.store.update((s) => { s.todos = s.todos.slice(0, 3); }));
  await page.waitForTimeout(600);
  const after5 = (await reasons()).filter((r) => r === "大きく減る前").length;
  t.check("一度に大きく減ると「大きく減る前」の控え", after5 === before5 + 1, `${before5} → ${after5}`);
  const kept = await page.evaluate(async () => {
    const h = KN.backup.list().find((s) => s.reason === "大きく減る前");
    return h && h.summary ? h.summary.todos : null;
  });
  t.check("「大きく減る前」には減る前の数", kept === 31, `todos=${kept}`);
  await page.evaluate(() => KN.store.update((s) => { s.todos.pop(); }));
  await page.waitForTimeout(400);
  t.check("一つ消すだけでは取らない", (await reasons()).filter((r) => r === "大きく減る前").length === after5);

  /* 6. 使っているうちに元が消えた → 次の保存で戻る。読み直しでも空を読まない。 */
  await page.evaluate((K) => localStorage.removeItem(K), KEY);
  await page.evaluate(() => KN.store.reload());
  await page.waitForTimeout(400);
  t.check("消えたあとの読み直しで空を読まない", (await todos()) === 2, `todos=${await todos()}`);
  t.check("消えたあとの読み直しで元が戻る", JSON.parse((await lsRaw()) || "{}").todos.length === 2);
  await page.evaluate((K) => localStorage.removeItem(K), KEY);
  await page.evaluate(() => KN.store.addTodo({ title: "消えたあとに足したやること" }));
  await page.waitForTimeout(400);
  t.check("消えたあとの保存で元が戻る", JSON.parse((await lsRaw()) || "{}").todos.length === 3);
  const kinds = await page.evaluate(() => KN.liveIdb.journal().map((e) => e.kind));
  t.check("開いた記録に vanished", kinds.filter((k) => k === "vanished").length >= 2, JSON.stringify(kinds));

  /* 7. すべて削除は「大きく減る前」を取らない（「削除前」がある）。写しも空に合わせる。 */
  const before7 = (await reasons()).filter((r) => r === "大きく減る前").length;
  await page.evaluate(() => KN.store.reset());
  await page.waitForTimeout(500);
  t.check("すべて削除では「大きく減る前」を取らない", (await reasons()).filter((r) => r === "大きく減る前").length === before7);
  const v7 = await copy();
  t.check("すべて削除は写しも空に", JSON.parse(v7.json).todos.length === 0);

  /* 8. 開いた記録を読み終える前の note() も残り、前の記録も消えない（idle・starting の両方）。 */
  const journalIdb = () => page.evaluate(() => KN.idb.run(["meta"], "readonly", (t) => {
    const r = t.objectStore("meta").get("journal");
    return () => (r.result ? r.result.v : []);
  }));
  const j8 = await journalIdb();
  await page.context().addInitScript(() => {
    if (!sessionStorage.getItem("__early")) return;
    const K = (window.KN = window.KN || {});
    let v;
    Object.defineProperty(K, "liveIdb", {
      configurable: true, enumerable: true,
      get() { return v; },
      set(x) {
        v = x;
        x.note({ kind: "early-idle" }, true);
        for (const name of ["start", "ready"]) {
          const f = x[name];
          x[name] = function () {
            const was = x.status().phase;
            const r = f.apply(this, arguments);
            if (was === "idle" && x.status().phase === "starting") x.note({ kind: "early-starting" }, true);
            return r;
          };
        }
      },
    });
  });
  const t8 = new Date().toISOString();
  await page.evaluate(() => sessionStorage.setItem("__early", "1"));
  await page.reload();
  await ready();
  await page.evaluate(() => sessionStorage.removeItem("__early"));
  await page.waitForFunction((T) => KN.liveIdb.journal().some((e) => e.kind === "open" && e.at > T), t8);
  await page.waitForTimeout(300);
  const mem8 = (await page.evaluate(() => KN.liveIdb.journal())).map((e) => e.kind);
  const idb8 = await journalIdb();
  const kept8 = new Set(idb8.map((e) => JSON.stringify(e)));
  t.check("読み終える前の note() が記憶に残る", mem8.includes("early-idle") && mem8.includes("early-starting"), JSON.stringify(mem8));
  t.check("読み終える前の note() が棚に残る", idb8.some((e) => e.kind === "early-idle") && idb8.some((e) => e.kind === "early-starting"), JSON.stringify(idb8.map((e) => e.kind)));
  t.check("それまでの開いた記録も消えない", j8.length > 0 && j8.every((e) => kept8.has(JSON.stringify(e))), `${j8.length} → ${idb8.length}`);

  /* 9. 写しへ書いている最中に隠れても、次の一拍は時計を待たずに届く（iPhone は隠れた窓の時計を止めうる）。 */
  await page.evaluate(() => KN.liveIdb.flush());
  await page.waitForTimeout(1100);
  const r9 = await page.evaluate(async () => {
    const realST = window.setTimeout;
    const run = KN.idb.run;
    KN.idb.run = (names, mode, fn, retried) => (mode === "readwrite"
      ? new Promise((r) => realST(r, 300)).then(() => run(names, mode, fn, retried))
      : run(names, mode, fn, retried));
    KN.store.addTodo({ title: "隠れる前に書いているやること" });
    KN.store.flush();
    const writingA = !KN.liveIdb.status().waiting;
    KN.store.addTodo({ title: "隠れる直前に足したやること" });
    KN.store.flush();
    const held = [];
    window.setTimeout = (fn, ms, ...a) => { held.push([fn, ms, a]); return 0; };
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => realST(r, 1500));
    const live = await run(["meta"], "readonly", (t) => {
      const q = t.objectStore("meta").get("live");
      return () => (q.result ? q.result.v : null);
    });
    window.setTimeout = realST;
    delete document.visibilityState;
    KN.idb.run = run;
    held.forEach(([fn, ms, a]) => realST(fn, ms, ...a));
    document.dispatchEvent(new Event("visibilitychange"));
    return { writingA, got: !!(live && live.json.includes("隠れる直前に足したやること")) };
  });
  t.check("隠れる前の書き込みが走っていた", r9.writingA);
  t.check("書いている最中に隠れても、次の一拍が時計を待たずに写しへ", r9.got);

  t.check("開いた記録をコピーの字にできる", (await page.evaluate(() => KN.liveIdb.journalText())).includes("\"kind\":\"open\""));

  /* 10. 間引く控え（now）が見比べより先に鎖へ入っても、写しの立ち上がりの控え（写しを置き換える前）と待ちあわない。 */
  await page.goto(URL.replace("index.html", "manifest.webmanifest"));
  await page.evaluate((K) => new Promise((res, rej) => {
    const d = "2026-10-06";
    const big = { schema: 2, lsSeq: 1, todos: Array.from({ length: 40 }, (_, i) => ({ id: "w" + i, title: "写しのやること" + i, due: d, done: false, archived: false, createdAt: d, order: i })) };
    localStorage.setItem(K, JSON.stringify({ schema: 2, todos: [{ id: "w0", title: "元のやること", due: d, done: false, archived: false, createdAt: d, order: 0 }] }));
    sessionStorage.setItem("__wait10", "1");
    const q = indexedDB.open("kaimono-note");
    q.onerror = () => rej(q.error);
    q.onsuccess = () => {
      const tx = q.result.transaction(["meta"], "readwrite");
      tx.objectStore("meta").put({ k: "live", v: { seq: 1, at: new Date().toISOString(), json: JSON.stringify(big) } });
      tx.oncomplete = () => { q.result.close(); res(); };
      tx.onerror = () => rej(tx.error);
    };
  }), KEY);
  await page.context().addInitScript(() => {
    if (!sessionStorage.getItem("__wait10")) return;
    sessionStorage.removeItem("__wait10");
    const K = (window.KN = window.KN || {});
    let v;
    Object.defineProperty(K, "backup", {
      configurable: true, enumerable: true,
      get() { return v; },
      set(x) {
        v = x;
        const init = x.init;
        x.init = function () {
          const r = init.apply(this, arguments);
          window.__notesTake = "待ち";
          x.take("ノートを合わせる前", { now: true }).then((s) => { window.__notesTake = s; }, () => { window.__notesTake = "err"; });
          return r;
        };
      },
    });
  });
  await page.goto(URL);
  await page.waitForFunction(() => window.KN && KN.liveIdb && KN.backup);
  const on10 = await page.waitForFunction(() => KN.liveIdb.status().phase === "on" && window.__notesTake !== "待ち", null, { timeout: 4000 })
    .then(() => true, () => false);
  const r10 = await page.evaluate(() => ({ phase: KN.liveIdb.status().phase, notes: window.__notesTake, reasons: KN.backup.list().map((s) => s.reason) }));
  t.check("先に鎖へ入った控えと、写しの立ち上がりが待ちあわない", on10, JSON.stringify({ phase: r10.phase, notes: r10.notes }));
  t.check("写しのほうが多い日は「写しを置き換える前」が取れる", r10.reasons.includes("写しを置き換える前"), JSON.stringify(r10.reasons.slice(-4)));

  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
