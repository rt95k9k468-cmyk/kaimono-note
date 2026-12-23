/* ノートを6つに分ける（docs/notes.md「6つの棚」）。

   表のとおりに冊と親だけ付け替える（本文・作った日・直した日は動かない）／子は親の冊についていく／
   授業7つは teaching の一番上・【自身の保険・投資について】は living／Evernote の5冊は題に「(Evernote)」／
   reading に空の「論文」を一つ作り中へ／冊の並びは6つが頭／
   ホーム（R7）：本棚は6つの棚が先・表紙は棚の色と柄・題箋は名前だけ・札は すべて・★・問い・先哲・ホームに木は無い／
   一冊の面は棚の色のカード・冊の行は閉じず＋で書く／
   使っていない冊を消す（残りは archive へ・冊は並びから外す）／前の整理の記録は戻すと戻る／
   戻すと冊・親・題・並びが元どおり・作った「論文」は消した印／二度目は分けるものが無い／
   設定の行（分ける → 戻す）。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/notes-six.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("notes-six");
  const { browser, page, errors } = await open();

  await page.evaluate(() => KN.notes.ready());
  await page.waitForFunction(() => KN.notes.state() === "on");
  await page.evaluate(async () => {
    let i = 0;
    const L = [];
    const mk = (title, notebook, parent, extra) => {
      i += 1;
      const at = `2024-01-01T00:00:${String(i).padStart(2, "0")}.000Z`;
      const n = Object.assign({ id: `n-t${i}`, title, body: `本文${i}`, notebook, tags: [], fav: false,
        createdAt: at, updatedAt: at, deletedAt: null }, parent ? { parent } : {}, extra || {});
      L.push(n);
      return n.id;
    };
    const old = { at: "2026-10-13T00:00:00.000Z", nb: "Notion" };
    const pw = mk("🔸philosophy&work", "Notion", null, { org: old });
    mk("【語彙】", "Notion", pw);
    const kids = mk("【子どもの様子】", "Notion", pw);
    mk("★R7.六年生の三人との一年間", "Notion", kids);
    const edu = mk("【教育全般】", "Notion", pw);
    ["授業【国語】", "授業【算数】", "活動【社会見学】", "授業【自立活動】", "授業【体育】", "授業【総合】"].forEach((x) => mk(x, "Notion", edu));
    const sp = mk("授業【特別活動】", "Notion", edu);
    mk("スマホ・情報モラル", "Notion", sp);
    mk("板書の構想", "Notion", edu);
    const ling = mk("【言語学】", "Notion", pw);
    mk("【用法基盤モデル】", "Notion", ling);
    const ldb = mk("【learningDB】", "Notion", null);
    mk("『Deep skill』石川明", "Notion", ldb);
    const ins = mk("【自身の保険・投資について】", "Notion", ldb);
    mk("投資哲学", "Notion", ins);
    const whole = mk("全体構想", "Notion", null);
    mk("言語学領域と1-6年単元の対応表", "Notion", whole);
    mk("A30歳anniversaryディナー候補", "private", null);
    const msg = mk("✉️Messages✉️", "private", null);
    mk("思いやりとは", "private", msg);
    mk("2026, 生成AIで変わる言語教育の未来", "論文", null);
    mk("【国語】初発の考えからの単元計画", "論文", null);
    const study = mk("学習用", "Evernote", null, { org: { at: "2026-10-12T00:00:00.000Z", made: true } });
    mk("B", "Evernote", study);
    ["教員職務", "教採対策", "思考", "修士論文"].forEach((x) => mk(x, "Evernote", null));
    L.push({ id: "n-tsumiage", title: "積み上げ（〜2026年10月）", body: "x", notebook: "Evernote", tags: [], fav: false,
      createdAt: "2025-01-01T00:00:00.000Z", updatedAt: "2025-01-01T00:00:00.000Z", deletedAt: null });
    ["アファーマティブアクションについて", "一日ひとつの成長を", "メタファーの遍在性", "学びのモジュール化", "拾い物言説",
      "能力主義を超えて", "【もっと学びたいこと】", "読みたい本"].forEach((x) => mk(x, "思考・読書", null));
    const done = mk("読了まとめ", "思考・読書", null);
    mk("1984 (角川文庫)", "思考・読書", done);
    mk("無題のノート", "Evernote", mk("思考の中", "Evernote", null));
    await KN.notes.addMany(L);
    KN.notes.setBooks(["Notion", "private", "論文", "Evernote", "思考・読書"]);
  });
  const snap = () => page.evaluate(() => KN.notes.list().concat(KN.notes.trash())
    .map((n) => ({ id: n.id, title: n.title, body: n.body, notebook: n.notebook, parent: n.parent || "", pos: n.pos || "",
      createdAt: n.createdAt, updatedAt: n.updatedAt, deletedAt: n.deletedAt || null, org: JSON.stringify(n.org || null) }))
    .sort((a, b) => a.id.localeCompare(b.id)));
  const before = await snap();

  const p = await page.evaluate(() => { const p = KN.noteOrganize.sixPlan(); return { moved: p.moved, missing: p.missing, by: p.by }; });
  t.check("見つからないものは無い", p.missing.length === 0, p.missing.join(" / "));
  t.check("6つの冊に数が出る", Object.keys(p.by).join() === "thinking,reading,teaching,learning,living,archive", JSON.stringify(p.by));
  await page.evaluate(() => KN.noteOrganize.sixApply(KN.noteOrganize.sixPlan()));

  const r = await page.evaluate(() => {
    const t = KN.notes.tree();
    const g = (id) => KN.notes.get(id);
    const byT = (title) => KN.notes.list().find((n) => n.title === title);
    const tops = (nb) => t.tops(nb).map((n) => n.title);
    const paper = byT("論文");
    return {
      books: KN.notes.notebooks().slice(0, 6).join(),
      thinking: tops("thinking").join(), reading: tops("reading").join(), teaching: tops("teaching").join(),
      learning: tops("learning").join(), living: tops("living").join(), archive: tops("archive").join(),
      deep: [g("n-t4").notebook, g("n-t4").parent, g("n-t13").notebook, g("n-t13").parent].join(),
      edu: t.kids("n-t5").map((n) => n.title).join(),
      paper: paper ? [paper.notebook, paper.body, t.kids(paper.id).map((n) => n.title).join()].join("|") : "",
      ins: [g("n-t19").notebook, g("n-t19").parent || "", g("n-t20").notebook].join(),
      pw: [g("n-t1").notebook, t.kids("n-t1").length].join(),
      left: KN.notes.notebooks().filter((nb) => KN.noteOrganize.SHELVES.indexOf(nb) < 0).join(),
    };
  });
  t.check("冊の並びは6つが頭", r.books === "thinking,reading,teaching,learning,living,archive", r.books);
  t.check("thinking", r.thinking === "アファーマティブアクションについて,一日ひとつの成長を,メタファーの遍在性,学びのモジュール化,拾い物言説,能力主義を超えて", r.thinking);
  t.check("reading（論文は終わり）", r.reading === "読了まとめ,読みたい本,論文", r.reading);
  t.check("teaching：授業7つは一番上", r.teaching === "【子どもの様子】,【教育全般】,授業【国語】,授業【算数】,活動【社会見学】,授業【自立活動】,授業【特別活動】,授業【体育】,授業【総合】", r.teaching);
  t.check("【教育全般】には板書の構想だけ残る", r.edu === "板書の構想", r.edu);
  t.check("learning", r.learning === "【語彙】,【言語学】,【learningDB】,【もっと学びたいこと】", r.learning);
  t.check("living（保険・投資も）", r.living === "A30歳anniversaryディナー候補,✉️Messages✉️,【自身の保険・投資について】", r.living);
  t.check("archive：Evernote の5冊は題に (Evernote)", r.archive === "学習用(Evernote),教員職務(Evernote),教採対策(Evernote),思考(Evernote),修士論文(Evernote),積み上げ（〜2026年10月）,全体構想", r.archive);
  t.check("子は親についていく（★・スマホ）", r.deep === "teaching,n-t3,teaching,n-t12", r.deep);
  t.check("論文：reading の空のノート・中に2件", r.paper === "reading||2026, 生成AIで変わる言語教育の未来,【国語】初発の考えからの単元計画", r.paper);
  t.check("保険・投資は living の一番上・中もついていく", r.ins === "living,,living", r.ins);
  t.check("philosophy&work は Notion に空で残る", r.pw === "Notion,0", r.pw);
  t.check("旧い冊は消さない（中の残る Notion・Evernote）", /Notion/.test(r.left) && /Evernote/.test(r.left), r.left);

  const mid = await snap();
  const same = (k) => before.filter((b) => { const m = mid.find((x) => x.id === b.id); return !m || m[k] !== b[k]; }).map((b) => b.id);
  t.check("本文は動かない", !same("body").length, same("body").join());
  t.check("作った日は動かない", !same("createdAt").length, same("createdAt").join());
  t.check("直した日は動かない", !same("updatedAt").length, same("updatedAt").join());
  t.check("題が変わるのは Evernote の5冊だけ", same("title").length === 5, same("title").join());
  t.check("二度目は分けるものが無い", (await page.evaluate(() => KN.noteOrganize.sixPlan().moved)) === 0);

  /* 本棚（ホーム。R7）と一冊の面 */
  await page.click('.tab[data-tab="notes"]');
  await page.waitForFunction(() => document.querySelector("#screen-notes .nt-bks"));
  const shelf = await page.$$eval("#screen-notes .nt-bks .nt-bk", (bs) => bs.map((b) => b.dataset.nb));
  t.check("本棚は6つの棚が先・この順", shelf.slice(0, 6).join() === "thinking,reading,teaching,learning,living,archive", shelf.join());
  const look = await page.evaluate(() => {
    const cv = document.querySelector('#screen-notes .nt-bk[data-nb="thinking"]');
    const body = document.querySelector("#screen-notes .js-body");
    const gates = document.querySelector("#screen-notes .notes-books.nt-gates");
    const other = document.querySelector('#screen-notes .nt-bk[data-nb="reading"]'), mark = (e) => getComputedStyle(e, "::before").backgroundColor;
    return { dot: mark(cv), dot2: mark(other), label: cv.innerText.trim(),
      newBook: !!document.querySelector("#screen-notes .js-new-book"), heading: /ノートブック/.test(body.innerText),
      gates: gates ? gates.innerText.replace(/\s+/g, " ").trim() : "", tree: !!document.querySelector("#screen-notes [role=tree]") };
  });
  t.check("棚の行は棚の色の四角と名前だけ（意4b）", look.dot !== "rgba(0, 0, 0, 0)" && look.dot !== look.dot2 && look.label === "thinking", JSON.stringify(look));
  t.check("棚の見出しは「ノートブック」・その＋は無い・ホームに木は無い", !look.newBook && look.heading && !look.tree, JSON.stringify(look));
  t.check("札は すべて・★・問い・先哲（★は絵。字は読み上げの「★の付いたノート」。点検29）", look.gates === "すべて スター付きのノート 問い 先哲の言葉", look.gates);
  await page.click('#screen-notes .nt-bk[data-nb="thinking"]');
  await page.waitForSelector('#screen-notes .nt-shelf[data-shelf="thinking"]');
  const face = await page.evaluate(() => {
    const g = document.querySelector('#screen-notes .nt-shelf[data-shelf="thinking"]');
    const head = g.querySelector(":scope > .nt-row");
    return { bg: getComputedStyle(g).backgroundColor, ink: getComputedStyle(head).color, twist: !!head.querySelector(".nt-twist"),
      add: !!head.querySelector(".nt-add"), rows: g.querySelectorAll(".nt-row").length - 1 };
  });
  t.check("一冊の面は地なし・冊の行は墨・閉じない・＋でその冊に書く", face.bg === "rgba(0, 0, 0, 0)" && face.ink === "rgb(21, 23, 26)"
    && !face.twist && face.add && face.rows > 0, JSON.stringify(face));
  await page.click("#head .js-notes-home");

  /* 設定の行 */
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForFunction(() => document.querySelector(".set-layer .set-row"));
  /* ノートの行は根っこの入口「notes」の先（2026年11月5日）。 */
  await page.evaluate(() => KN.settingsParts.go("notes"));
  await page.waitForFunction(() => document.querySelectorAll(".set-layer").length >= 2 && !document.querySelector(".set-layer.is-edge-lift"));
  const rows = await page.locator(".set-layer:last-child").innerText();
  t.check("設定：分けたあとは「戻す」だけ", /6つの分類を元に戻す/.test(rows) && !/6つのノートブックに分類\n/.test(rows + "\n"), rows);

  /* 使っていない冊を消す：残りのノートは archive の終わりへ・冊は並びから外す */
  t.check("設定：「使っていない冊を片付ける」", /使っていないノートブックを整理/.test(rows), rows);
  await page.waitForTimeout(5);
  const old = await page.evaluate(async () => {
    const O = KN.noteOrganize;
    const p = O.oldPlan();
    const books = p.books.join();
    await O.oldApply(O.oldPlan());
    const t = KN.notes.tree();
    return { books, tops: t.tops("archive").map((n) => n.title).join(), pw: KN.notes.get("n-t1").notebook,
      left: KN.notes.notebooks().join(), again: O.oldPlan().books.length, runs: O.sixRuns().length };
  });
  t.check("消す冊", old.books === "Notion,private,論文,Evernote,思考・読書", old.books);
  t.check("残っていたノートは archive の終わりへ", /全体構想,🔸philosophy&work,思考の中$/.test(old.tops) && old.pw === "archive", old.tops);
  t.check("冊の一覧は6つだけ", old.left === "thinking,reading,teaching,learning,living,archive" && !old.again, old.left);
  t.check("戻せる回は二つ", old.runs === 2, String(old.runs));

  /* 戻す（新しい回から） */
  await page.evaluate(() => KN.notes.reshape([], KN.noteOrganize.undoPlan(KN.noteOrganize.sixRuns()[0])));
  await page.evaluate(() => KN.notes.reshape([], KN.noteOrganize.undoPlan(KN.noteOrganize.sixRuns()[0])));
  const after = await snap();
  const diff = before.filter((b) => {
    const a = after.find((x) => x.id === b.id);
    return !a || ["title", "body", "notebook", "parent", "pos", "createdAt", "updatedAt", "deletedAt", "org"].some((k) => a[k] !== b[k]);
  }).map((b) => b.id);
  t.check("戻すと元どおり（冊・親・題・並び・前の整理の記録）", !diff.length, diff.join());
  const paper = after.find((x) => x.title === "論文");
  t.check("作った「論文」は消した印", !!paper && !!paper.deletedAt, JSON.stringify(paper));
  t.check("戻したあとはまた分けられる", (await page.evaluate(() => KN.noteOrganize.sixPlan().moved)) > 0);

  t.check("エラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  t.done();
})();
