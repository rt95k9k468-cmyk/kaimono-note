/* 問い・種（思考のホーム。docs/thinking.md）。
   - 問いは独り立ちの入力にしない：行の中身が「？」で始まるノートの行と、タグ「問い」のノート。日記の「？」の行は引かない
   - ノートのホームに「問い」の行 → 一覧（数は出さない）。押すと元のノートのその行へ／その日の daily へ
   - 読むときは「？」の行の字だけ主色（印は打ったまま。保存の形は変わらない）
   - タグの小窓に、まだ使っていなくても「種」「問い」
   - 「⋯」に種をまく・読んだところは無い（どちらも外した）
   - ノートのホームの「問い」から問いの面へ（daily の札は「思考」に替えた。tests/diary-chat.js）
   - 問いの面の「まだの問い」（今日の問いの元のうち書いていないもの）→ 答える紙（問いは欄の外）→ 「？問い」を頭にした
     ノート（thinking へ）。同じ問いは同じノートの終わりに日付と時刻の行をはさんで。打たずに閉じれば書かない
   - 問いの面：続きから考える（最後に書いた順・前の答えを読んで続きを足す）・＋問いをつくる（同じ問いはつくらない）・
     一区切り（畳んだ段・消さない・読み込み直しても・再開）・空で閉じても変わらない
   - 今日の問い（席1 の今日・候の札の下の机。11月16日）：前の日に書いた問いは引かない・一区切りは引かない・ノートに書いた「？」の問いが「あなたの問い」で混ざり、押すとそのノートへ。日記の「？」は混ざらない
   日記の本文は試験用の無難な字だけ。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/asks.js */
const { open, checker, ASKS } = require("./lib");

(async () => {
  const t = checker("asks");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 6, 12, 34)); },
  });
  await page.waitForFunction(() => KN.notes && KN.notes.state() === "on", null, { timeout: 5000 });
  /* 問いの元は端末の記録（store.asks）にだけある。初めて開いた端末では空。 */
  t.check("初めて開いた端末に問いの元は無い", await page.evaluate(() => KN.store.get().asks.length === 0 && !KN.askItems));
  /* 前の文の「？」が行頭に残っただけの段落（句読点で始まる・長い）は問いにしない。 */
  t.check("行頭に「？」が残った段落は問いにしない", await page.evaluate(() => {
    const F = KN.noteFormat;
    return F.askOf("？なぜ空は青いのか") === "なぜ空は青いのか" && F.askOf("？。それから駅まで歩いた") === null
      && F.askOf("？、そして") === null && F.askOf("？" + "あ".repeat(120)) === null;
  }));
  await page.evaluate((a) => KN.store.setAsks(a), ASKS);

  const ids = await page.evaluate(() => {
    const N = KN.notes;
    const mk = (title, body, tags) => { const n = N.draft(); n.title = title; n.body = body; n.tags = tags || []; N.put(n); return n.id; };
    const a = mk("本のノート", "一行目\n？ なぜ字は右へ流れるのか\n- 箇条\n普通の行？", []);
    const b = mk("考えごと", "本文だけ", ["問い"]);
    const c = mk("問いの無いノート", "ふつうの本文", []);
    KN.store.setDayLog(KN.util.todayKey(), { memo: "2026.10.06（火）\n\n12:00\n？ 日記の問い" });
    return { a, b, c };
  });
  await page.evaluate(() => KN.notes.flush());

  const asksText = () => page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-asks:not(.is-yet):not(.is-new) .note-row")]
    .map((r) => r.querySelector(".note-t").textContent.trim()));

  /* ---- ノートのホームの「問い」 → 問いの面 ---- */
  await page.evaluate(() => KN.app.showScreen("notes"));
  await page.waitForSelector("#screen-notes .js-asks", { timeout: 5000 });
  await page.click("#screen-notes .js-asks");
  await page.waitForSelector("#screen-notes .notes-asks", { timeout: 5000 });
  const shown = await asksText();
  t.check("問いの面：ノートの「？」の行・問いのタグのノート（日記の「？」の行は引かない）", shown.includes("なぜ字は右へ流れるのか")
    && shown.includes("考えごと") && !shown.includes("日記の問い") && shown.length === 2, JSON.stringify(shown));
  t.check("「？」で終わる行・問いの無いノートは出ない", !shown.some((x) => /普通の行|ふつうの本文/.test(x)));
  const head = await page.evaluate(() => document.getElementById("head").innerText);
  t.check("帯の題は「問い」", /問い/.test(head), head.slice(0, 60));
  const text = await page.evaluate(() => document.getElementById("screen-notes").innerText);
  t.check("数・評価の言葉を出さない", !/\d\s*件|達成|連続|目標/.test(text));

  /* ---- 押すと元のノートのその行へ ---- */
  await page.locator("#screen-notes .notes-asks .note-row", { hasText: "なぜ字は右へ流れるのか" }).locator(".js-open").click();
  await page.waitForSelector(".sheet.is-note.is-open .note-view .is-ask", { timeout: 5000 });
  const view = await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note.is-open");
    const ask = s.querySelector(".note-view .is-ask");
    const plain = s.querySelector('.note-view [data-line="3"]');
    return { line: ask.dataset.line, color: getComputedStyle(ask.querySelector(".nv-t")).color,
      plainColor: getComputedStyle(plain.querySelector(".nv-t")).color, title: s.querySelector(".js-title").value };
  });
  t.check("元のノートが開く・問いの行に印", view.title === "本のノート" && view.line === "1", JSON.stringify(view));
  t.check("問いの行の字はほかと違う色（主色）", view.color !== view.plainColor, JSON.stringify(view));
  const body0 = await page.evaluate((id) => KN.notes.get(id).body, ids.a);
  t.check("開いても本文は変わらない", body0 === "一行目\n？ なぜ字は右へ流れるのか\n- 箇条\n普通の行？");

  /* ---- 「⋯」：種をまく・読んだところは無い（読んだところは2026年11月7日に外した） ---- */
  await page.click(".sheet.is-note.is-open .js-note-more");
  await page.waitForSelector(".note-pop.is-open .note-pop-item");
  const items = await page.$$eval(".note-pop.is-open .note-pop-item", (xs) => xs.map((x) => x.textContent.trim()));
  t.check("「⋯」に種をまく・読んだところは無い", !items.includes("種をまく") && !items.includes("読んだところ"), items.join(","));
  await page.click(".note-pop-cover");
  await page.waitForTimeout(300);

  /* ---- タグの小窓：種・問いがまだ無くても並ぶ ---- */
  await page.click(".sheet.is-note.is-open .note-tag-add");
  await page.waitForSelector(".note-pop.is-pick.is-open .chip");
  const tags = await page.$$eval(".note-pop.is-pick.is-open .chip", (xs) => xs.map((x) => x.textContent.trim()));
  t.check("タグの小窓に「種」「問い」", tags.includes("種") && tags.includes("問い"), tags.join(","));
  await page.locator(".note-pop.is-pick.is-open .chip", { hasText: "種" }).click();
  await page.waitForTimeout(200);
  const tagged = await page.evaluate((id) => KN.notes.get(id).tags, ids.a);
  t.check("押せば「種」が付く", tagged.includes("種"), JSON.stringify(tagged));
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click()));
  await page.waitForTimeout(600);

  /* ---- ノートのホームに「問い」の行 ---- */
  const home = await page.evaluate(async () => {
    KN.screens.notes.again();
    await new Promise((r) => setTimeout(r, 300));
    const b = document.querySelector("#screen-notes .notes-books .js-asks");
    /* 点検29：★の札は絵の★だけ（字の「★」を並べない。名前は読み上げに）。 */
    const f = document.querySelector("#screen-notes .notes-books .js-favs");
    const name = f && f.querySelector(".nt-name");
    return { row: b ? b.textContent.trim() : null,
      fav: f ? { star: !!f.querySelector("svg"), hidden: !!name && name.classList.contains("sr-only"), sr: name && name.textContent } : null };
  });
  const homeRow = home.row;
  t.check("点検29：★の札は絵の★だけ・名前は読み上げに", !home.fav || (home.fav.star && home.fav.hidden && home.fav.sr !== "★"), JSON.stringify(home.fav));
  t.check("ノートのホームに「問い」の行", homeRow === "問い", String(homeRow));

  /* ---- まだの問い → 答える紙 → 「？問い」を頭にしたノート ---- */
  {
    const shape = await page.evaluate(() => {
      const I = KN.store.get().asks;
      return { n: I.length, same: I.length === 9,
        ok: I.every((a) => a.q && a.g && [1, 2, 3].includes(a.w) && typeof a.from === "string" && typeof a.hint === "string"),
        filled: I.every((a) => a.from.trim() && a.hint.trim()),
        uniq: new Set(I.map((a) => a.q)).size === I.length };
    });
    t.check("問いの元：分け・重さ・出典・文脈付き", shape.n > 0 && shape.same && shape.ok && shape.filled && shape.uniq, JSON.stringify(shape));
    const yetText = () => page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-asks.is-yet .note-t")].map((x) => x.textContent.trim()));
    await page.evaluate(() => { KN.app.showScreen("notes"); KN.screens.notes.asks(); });
    await page.waitForSelector("#screen-notes .notes-asks.is-yet", { timeout: 4000 });
    const q = await page.evaluate(() => KN.store.get().asks[0].q);
    const sec = await page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-sec")].map((x) => x.textContent.trim()));
    t.check("問いの面に「これから考える」と「ノート内の問い」", sec.includes("ノート内の問い") && sec.includes("これから考える") && (await yetText()).includes(q), JSON.stringify(sec));
    /* 紙は押したカードから膨らむ（transform。R2）。膨らむ途中は紙そのものが小さいので、膨らみ終えてから押す
       （前は clip-path の窓だけが広がり、紙は最初から開いた場所に居た）。 */
    const grown = () => page.waitForFunction(() => { const e = document.querySelector(".sheet.is-open");
      return !!e && !e.getAnimations().some((a) => a.playState === "running"); }, null, { timeout: 4000 });
    const answerOpen = async () => { await page.waitForSelector(".sheet.is-open .ask-sheet-q", { timeout: 4000 }); await grown(); };
    const ok = async () => {
      await page.click(".sheet.is-open .js-ok");
      await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(400);
    };
    const bodies = () => page.evaluate((q) => KN.notes.list().filter((n) => n.body.startsWith(`？${q}\n`)).map((n) => n.body), q);
    await page.locator("#screen-notes .notes-asks.is-yet .note-row", { hasText: q }).first().locator(".js-answer").click();
    await answerOpen();
    const s = await page.evaluate(() => { const el = document.querySelector(".sheet.is-open"), a = el.querySelector(".js-a");
      const c = el.querySelector(".ask-ctx"), it = KN.store.get().asks[0];
      return { q: el.querySelector(".ask-sheet-q").textContent.trim(), v: a.value, focus: document.activeElement === a, ok: el.querySelector(".js-ok").textContent.trim(),
        ctx: !!c && c.offsetHeight > 0 && c.querySelector(".ask-ctx-from").textContent === it.from && c.querySelector(".ask-ctx-t").textContent === it.hint }; });
    t.check("答える紙：問いは欄の外・欄は空・「保存」（点検32）", s.q === q && s.v === "" && s.focus && s.ok === "保存", JSON.stringify(s));
    t.check("答える紙：問いの下に出典と文脈（畳まない）", s.ctx, JSON.stringify(s));
    await page.keyboard.insertText("答えの字");
    await ok();
    const b1 = await bodies();
    t.check("保存すると「？問い」を頭にしたノート", b1.length === 1 && b1[0] === `？${q}\n答えの字`, JSON.stringify(b1));
    const nb1 = await page.evaluate((q) => KN.notes.list().filter((n) => n.body.startsWith(`？${q}\n`)).map((n) => n.notebook), q);
    t.check("答えの新しいノートは thinking へ", nb1.join() === "thinking", JSON.stringify(nb1));
    const goText = () => page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-asks.is-go .note-t")].map((x) => x.textContent.trim()));
    t.check("答えた問いは「続きから考える」へ移る", (await goText())[0] === q && !(await yetText()).includes(q), JSON.stringify(await goText()));
    await page.evaluate((q) => KN.screens.notes.answer(q), q);
    await answerOpen();
    await page.keyboard.insertText("二度めの字");
    await ok();
    const b2 = await bodies();
    t.check("同じ問いは同じノートの終わりに、日付と時刻の行をはさんで", b2.length === 1
      && b2[0] === `？${q}\n答えの字\n\n10月6日(火) 12:34\n二度めの字`, JSON.stringify(b2));
    const n0 = await page.evaluate(() => KN.notes.list().length);
    await page.evaluate(() => KN.screens.notes.answer(KN.store.get().asks[1].q));
    await answerOpen();
    await ok();
    t.check("打たずに閉じれば書かない", (await page.evaluate(() => KN.notes.list().length)) === n0);

    /* ---- 続きから考える：開くと前の答え、続きは終わりに足す。最後に書いた問いが上 ---- */
    const q1 = await page.evaluate(() => KN.store.get().asks[1].q);
    await page.clock.setFixedTime(new Date(2026, 9, 6, 12, 35));
    await page.evaluate((x) => KN.screens.notes.answer(x), q1);
    await answerOpen();
    await page.keyboard.insertText("べつの答え");
    await ok();
    t.check("最後に書いた問いが「続きから考える」の一番上", (await goText()).slice(0, 2).join() === [q1, q].join(), JSON.stringify(await goText()));
    await page.locator("#screen-notes .notes-asks.is-go .note-row", { hasText: q }).locator(".js-open").click();
    await answerOpen();
    const pastIn = await page.evaluate(() => { const el = document.querySelector(".sheet.is-open"); const p = el.querySelector(".js-past");
      return { past: p ? p.textContent : null, v: el.querySelector(".js-a").value, rest: el.querySelector(".js-rest").textContent.trim() }; });
    t.check("続きから開くと前の答えが読める・欄は空・「一区切り」", pastIn.past === "答えの字\n\n10月6日(火) 12:34\n二度めの字" && pastIn.v === "" && pastIn.rest === "区切りをつける", JSON.stringify(pastIn));
    const upd0 = await page.evaluate((q) => KN.notes.list().find((n) => n.body.startsWith(`？${q}\n`)).updatedAt, q);
    await ok();
    t.check("空のまま閉じても変わらない（並び・本文）", (await page.evaluate((q) => KN.notes.list().find((n) => n.body.startsWith(`？${q}\n`)).updatedAt, q)) === upd0
      && (await goText())[0] === q1);

    /* ---- 一区切り → 畳んだ段・消さない → 再読み込みでも → 再開 ---- */
    const before = (await bodies())[0];
    await page.evaluate((x) => KN.screens.notes.answer(x), q);
    await answerOpen();
    await page.click(".sheet.is-open .js-rest");
    await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 4000 });
    await page.waitForTimeout(400);
    const restIn = () => page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-rest .note-t")].map((x) => x.textContent.trim()));
    t.check("一区切り：続きから外れ、畳んだ段へ", !(await goText()).includes(q) && (await restIn()).includes(q)
      && (await page.evaluate(() => !document.querySelector("#screen-notes .notes-rest").open)), JSON.stringify(await restIn()));
    t.check("一区切りでも答えは消えない・変わらない", (await bodies())[0] === before);
    await page.reload();
    await page.waitForFunction(() => window.KN && KN.notes && KN.notes.state() === "on", null, { timeout: 5000 });
    await page.evaluate(() => { KN.app.showScreen("notes"); KN.screens.notes.asks(); });
    await page.waitForSelector("#screen-notes .notes-asks", { timeout: 4000 });
    t.check("一区切りは読み込み直しても残る", (await restIn()).includes(q) && !(await goText()).includes(q));
    await page.evaluate(() => { document.querySelector("#screen-notes .notes-rest").open = true; });
    await page.locator("#screen-notes .notes-rest .note-row", { hasText: q }).locator(".js-open").click();
    await answerOpen();
    t.check("一区切りの問いも開ける・「再開する」", (await page.textContent(".sheet.is-open .js-rest")).trim() === "再開する");
    await page.click(".sheet.is-open .js-rest");
    await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 4000 });
    await page.waitForTimeout(400);
    t.check("再開すると続きから考えるへ戻る", (await goText()).includes(q) && !(await restIn()).includes(q)
      && (await page.evaluate(() => Object.keys(KN.store.get().settings.askRest || {}).length)) === 0);

    /* ---- ＋問いをつくる：まだの問いの頭・同じ問いはつくらない・答えると続きへ ---- */
    const mk = async (text) => {
      await page.click("#screen-notes .js-ask-new");
      await page.waitForSelector(".sheet.is-open .js-q", { timeout: 4000 });
      await grown();
      await page.keyboard.insertText(text);
      await ok();
    };
    const n1 = await page.evaluate(() => KN.notes.list().length);
    /* 点検32：問いをつくる紙は中身の背（画面いっぱいにしない）・主のボタンは「追加」。 */
    await page.click("#screen-notes .js-ask-new");
    await page.waitForSelector(".sheet.is-open .js-q", { timeout: 4000 });
    await grown();
    const mkSheet = await page.evaluate(() => { const el = document.querySelector(".sheet.is-open");
      return { h: Math.round(el.getBoundingClientRect().height), H: innerHeight, ok: el.querySelector(".js-ok").textContent.trim() }; });
    t.check("点検32：問いをつくる紙は中身の背・ボタンは「追加」", mkSheet.h < mkSheet.H * 0.6 && mkSheet.ok === "追加", JSON.stringify(mkSheet));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    await mk("試験でつくった問い");
    /* ノートは書き込みを待って増える（IndexedDB）。並べて回すと読むのが先になる（2026年11月11日、6本ずつの回）。 */
    await page.waitForFunction(() => KN.notes.list().some((n) => n.body === "？試験でつくった問い"), null, { timeout: 4000 }).catch(() => {});
    await page.waitForSelector("#screen-notes .notes-asks.is-made .note-t", { timeout: 4000 }).catch(() => {});
    const madeNb = await page.evaluate(() => KN.notes.list().filter((n) => n.body === "？試験でつくった問い").map((n) => n.notebook));
    t.check("つくった問いのノートも thinking へ", madeNb.join() === "thinking", JSON.stringify(madeNb));
    const made = madeNb.length;
    const madeText = () => page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-asks.is-made .note-t")].map((x) => x.textContent.trim()));
    t.check("つくった問いは「？問い」だけのノート、まだの問いの頭", made === 1 && (await madeText())[0] === "試験でつくった問い"
      && (await page.evaluate(() => KN.notes.list().length)) === n1 + 1, JSON.stringify(await madeText()));
    await mk("？ 試験でつくった問い");
    await mk(q);
    t.check("同じ問い（今日の問いの元も）はつくらない", (await page.evaluate(() => KN.notes.list().length)) === n1 + 1);
    await page.reload();
    await page.waitForFunction(() => window.KN && KN.notes && KN.notes.state() === "on", null, { timeout: 5000 });
    await page.evaluate(() => { KN.app.showScreen("notes"); KN.screens.notes.asks(); });
    await page.waitForSelector("#screen-notes .notes-asks", { timeout: 4000 });
    t.check("つくった問いは読み込み直しても残る", (await madeText())[0] === "試験でつくった問い");
    await page.clock.setFixedTime(new Date(2026, 9, 6, 12, 36));
    await page.locator("#screen-notes .notes-asks.is-made .note-row").first().locator(".js-open").click();
    await answerOpen();
    await page.keyboard.insertText("つくった問いの答え");
    await ok();
    await page.waitForFunction(() => KN.notes.list().some((n) => n.body.endsWith("つくった問いの答え")), null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(300);
    const mb = await page.evaluate(() => KN.notes.list().filter((n) => n.body.startsWith("？試験でつくった問い")).map((n) => n.body));
    t.check("つくった問いに答えると同じノートの終わりへ・続きの一番上", mb.length === 1 && mb[0] === "？試験でつくった問い\n\n10月6日(火) 12:36\nつくった問いの答え"
      && (await goText())[0] === "試験でつくった問い" && !(await madeText()).length, JSON.stringify([mb, await goText(), await madeText()]));

    /* ---- 考えない：まだの問いの×で畳んだ段へ（字と系統を覚える）・戻すで戻る・答えのノートは消さない ---- */
    const it5 = await page.evaluate(() => KN.store.get().asks[5]);
    const nBefore = await page.evaluate(() => KN.notes.list().length);
    await page.locator("#screen-notes .notes-asks.is-yet .note-row", { hasText: it5.q }).first().locator(".js-ask-no").click();
    await page.waitForTimeout(400);
    const noIn = () => page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-rest.is-no .note-t")].map((x) => x.textContent.trim()));
    const noSet = await page.evaluate(() => Object.values(KN.store.get().settings.askNo || {}));
    t.check("考えない：まだの問いから外れ、畳んだ段「考えない」へ（字と系統を覚える）", !(await yetText()).includes(it5.q) && (await noIn()).includes(it5.q)
      && noSet.length === 1 && noSet[0].q === it5.q && noSet[0].g === it5.g, JSON.stringify(noSet));
    t.check("考えない：ノートは増えも減りもしない", (await page.evaluate(() => KN.notes.list().length)) === nBefore);
    await page.click("#screen-notes .notes-rest.is-no > summary");
    await page.locator("#screen-notes .notes-rest.is-no .note-row", { hasText: it5.q }).locator(".js-ask-back").click();
    await page.waitForTimeout(400);
    t.check("戻すと、まだの問いへ戻る", (await yetText()).includes(it5.q) && !(await noIn()).length
      && (await page.evaluate(() => Object.keys(KN.store.get().settings.askNo || {}).length)) === 0);

    /* ---- 問いの答えは thinking に並べず（入口は上の「問い」）、最近直したにも出さない（見せ方だけ） ---- */
    /* 最近（ホームの表紙のカード）と thinking の一冊の面（R7）。 */
    const recent = await page.evaluate(async () => {
      KN.screens.notes.again();
      await new Promise((r) => setTimeout(r, 400));
      return [...document.querySelectorAll("#screen-notes .nt-recent .note-t")].map((x) => x.textContent.trim());
    });
    await page.click('#screen-notes .nt-bk[data-nb="thinking"]');
    await page.waitForFunction(() => /thinking/.test(document.querySelector("#head .head-name").textContent), null, { timeout: 4000 });
    const home = await page.evaluate((recent) => {
      const s = document.querySelector("#screen-notes .js-body");
      const names = s ? [...s.querySelectorAll(".nt-row .nt-name")].map((x) => x.textContent.trim()) : [];
      const ans = KN.notes.list().filter((n) => n.notebook === "thinking" && /^？/.test(n.body)).length;
      return { names, recent, ans, face: !!s };
    }, recent);
    await page.evaluate(() => KN.screens.notes.again());
    t.check("thinking：答えのノートも「問いの答え」の行も並べない", home.face && home.ans > 0 && !home.names.includes("問いの答え") && !home.names.some((x) => /^？/.test(x)), JSON.stringify(home));
    t.check("最近直したに問いの答えは出ない", !home.recent.some((x) => /^？/.test(x)), JSON.stringify(home.recent));
    await page.click("#screen-notes .js-asks");
    await page.waitForSelector("#screen-notes .notes-asks.is-go", { timeout: 4000 });
    t.check("上の「問い」から答えへ", (await goText()).length > 0);
  }

  /* ---- 今日の問い：前の日に「？問い」を書いた問いは引かない・自分で書いた問いも混ざる ---- */
  const yest = await page.evaluate(() => {
    const U = KN.util, b = U.dayDate(U.todayKey());
    const y = new Date(b.getFullYear(), b.getMonth(), b.getDate() - 1);
    return `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
  });
  const { left, past: pastNote } = await page.evaluate((y) => {
    const all = KN.store.get().asks.map((a) => a.q), N = KN.notes, n = N.draft(), at = `${y}T03:00:00.000Z`;
    n.title = "前の日の問い"; n.body = all.slice(1).map((q) => `？${q}`).join("\n"); n.createdAt = at; n.updatedAt = at; N.put(n);
    KN.screens.archive.goDay(KN.util.todayKey()); KN.app.showScreen("archive");
    return { left: all[0], past: n.id };
  }, yest);
  await page.waitForTimeout(500);
  const qs = [];
  for (let i = 0; i < 3; i++) {
    qs.push(await page.textContent("#screen-archive .js-think-q"));
    await page.click("#screen-archive .js-think-other");
  }
  t.check("前の日に書いた問いは引かず、残りの問いだけ", qs.every((x) => x === left), JSON.stringify(qs));
  await page.evaluate((q) => { const k = String(q).normalize("NFKC").replace(/\s+/g, ""); KN.store.update((s) => { s.settings.askRest = { [k]: "x" }; }); }, left);
  await page.waitForTimeout(400);
  const qr = [];
  for (let i = 0; i < 3; i++) {
    qr.push(await page.textContent("#screen-archive .js-think-q"));
    await page.click("#screen-archive .js-think-other");
  }
  t.check("一区切りの問いは今日の問いに引かない", !qr.includes(left), JSON.stringify(qr));
  await page.evaluate(() => KN.store.update((s) => { s.settings.askRest = {}; }));
  await page.waitForTimeout(400);
  const ctx = await page.evaluate(() => {
    const c = document.querySelector("#screen-archive .think-today .js-think-ctx"), it = KN.store.get().asks[0];
    return { shown: !!c && !c.hidden && c.offsetHeight > 0, from: c && c.querySelector(".js-think-from").textContent === it.from,
      hint: c && c.querySelector(".js-think-hint").textContent === it.hint,
      big: parseFloat(getComputedStyle(document.querySelector("#screen-archive .js-think-q")).fontWeight) >= 600 };
  });
  t.check("今日の問い：問いは太く、下に出典と文脈（畳まない）", ctx.shown && ctx.from && ctx.hint && ctx.big, JSON.stringify(ctx));

  /* 今日の問いの×（考えない）：別の問いに替わり、二度と引かない。元に戻せる（ほかを押すと「元に戻す」は下がる）。 */
  const q0 = await page.textContent("#screen-archive .js-think-q");
  const noCount = () => page.evaluate(() => Object.keys(KN.store.get().settings.askNo || {}).length);
  await page.click("#screen-archive .js-think-no");
  await page.waitForTimeout(400);
  const n1 = await noCount();
  const undone = await page.evaluate(() => { const b = [...document.querySelectorAll(".toast .toast-action")].pop(); if (b) b.click(); return b ? b.textContent : null; });
  await page.waitForTimeout(300);
  t.check("今日の問いの×のあと「元に戻す」で外れる", n1 === 1 && (await noCount()) === 0, JSON.stringify([n1, undone]));
  for (let i = 0; i < 20 && (await page.textContent("#screen-archive .js-think-q")) !== q0; i++) await page.click("#screen-archive .js-think-other");
  await page.click("#screen-archive .js-think-no");
  await page.waitForTimeout(400);
  const qn = [await page.textContent("#screen-archive .js-think-q")];
  for (let i = 0; i < 6; i++) { await page.click("#screen-archive .js-think-other"); qn.push(await page.textContent("#screen-archive .js-think-q")); }
  const noKeys = await page.evaluate(() => Object.values(KN.store.get().settings.askNo || {}).map((x) => x.q));
  t.check("今日の問いの×：その問いは二度と引かない（覚える）", q0 === left && !qn.includes(q0) && noKeys.join() === q0, JSON.stringify([q0, qn, noKeys]));
  /* 設定の「考えない問いをコピー」は、この考えない問いのまま確かめる（あとで）。 */

  /* 日記の「？」の行は「あなたの問い」に混ざらない。 */
  await page.evaluate((y) => { KN.store.setDayLog(y, { memo: "12:00\n？ 試験の日記の問い" }); }, yest);
  await page.waitForTimeout(500);
  const fromDiary = [];
  for (let i = 0; i < 9; i++) {
    fromDiary.push(await page.textContent("#screen-archive .js-think-q"));
    await page.click("#screen-archive .js-think-other");
  }
  t.check("日記の「？」の行は今日の問いに引かない", !fromDiary.includes("試験の日記の問い"), JSON.stringify(fromDiary));
  await page.evaluate((id) => { const n = KN.notes.get(id); KN.notes.edit(id, { body: `${n.body}\n？ 試験の自分の問い` }); }, pastNote);
  await page.evaluate(() => { KN.app.showScreen("archive"); KN.screens.archive.goDay(KN.util.todayKey()); });
  await page.waitForTimeout(500);
  let mine = null;
  for (let i = 0; i < 9 && !mine; i++) {
    const got = await page.evaluate(() => {
      const h = document.querySelector("#screen-archive .think-today");
      return { t: h.querySelector(".js-think-t").textContent, q: h.querySelector(".js-think-q").textContent, ctx: !h.querySelector(".js-think-ctx").hidden };
    });
    if (got.t === "あなたの問い") mine = got;
    else await page.click("#screen-archive .js-think-other");
  }
  t.check("自分で書いた問いが「あなたの問い」として出る（出典・文脈は無い）", !!mine && mine.q === "試験の自分の問い" && !mine.ctx, JSON.stringify(mine));
  const bodyBefore = await page.evaluate((id) => KN.notes.get(id).body, pastNote);
  await page.click("#screen-archive .js-think-today");
  await page.waitForTimeout(500);
  const after = await page.evaluate((id) => ({ body: KN.notes.get(id).body,
    screen: document.querySelector(".screen.is-active").dataset.screen }), pastNote);
  t.check("自分の問いは写さず、書いたノートへ", after.screen === "notes" && after.body === bodyBefore, after.screen);
  await page.evaluate(() => document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click()));
  await page.waitForTimeout(400);
  await page.evaluate((y) => { KN.app.showScreen("archive"); KN.screens.archive.goDay(y); }, yest);
  await page.waitForTimeout(600);
  const past = await page.evaluate(() => {
    const s = [...document.querySelectorAll("#screen-archive .day-slide")].find((x) => { const r = x.getBoundingClientRect(); return r.width && Math.abs(r.left) < 5; });
    return s ? { home: !!s.querySelector(".think-home"), ask: !!s.querySelector(".think-today") } : null;
  });
  t.check("前の日は札も問いも出さない（今日の問いは今日だけ。ノート・思考の札は notes の＋へ・構4b）", !!past && !past.home && !past.ask, JSON.stringify(past));

  /* ---- 設定 → daily →「問いの元を取り込む」（2026年11月5日まで バックアップの一枚。同じ行が データ・同期 → 取り込み にも）：
     違うファイルは何も変えない・入れ替える前に聞く ---- */
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForFunction(() => KN.app.activeScreen() === "settings" && document.querySelector(".set-layer .set-row"));
  await page.waitForTimeout(250);
  await page.locator(".set-layer:last-child .set-row", { hasText: "archive" }).first().click();
  await page.waitForFunction(() => document.querySelectorAll(".set-layer").length >= 2 && !document.querySelector(".set-layer.is-edge-lift"));
  await page.waitForTimeout(400);
  const pick = (obj) => page.locator(".js-asks-file").setInputFiles({ name: "asks.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(obj)) });
  await pick({ app: "kaimono-note", days: [] });
  await page.waitForTimeout(400);
  t.check("問いの元でないファイルは何も変えない", (await page.evaluate(() => KN.store.get().asks.length)) === ASKS.length);
  await pick({ app: "kaimono-note", kind: "asks", asks: ASKS.slice(0, 3).concat([{ q: "" }, ASKS[0]]) });
  await page.locator(".sheet.is-open .js-ok, .js-ok").last().click();
  await page.waitForTimeout(600);
  const got = await page.evaluate(() => KN.store.get().asks.map((a) => a.q));
  t.check("取り込むと入れ替わる（空・同じ本文は落とす）", got.join("|") === ASKS.slice(0, 3).map((a) => a.q).join("|"), JSON.stringify(got));
  const copyRow = await page.locator(".set-layer:last-child .set-row", { hasText: "非表示の問いをコピー" }).count();
  t.check("設定 → daily に「考えない問いをコピー」（考えない問いがあるとき）", copyRow === 1, String(copyRow));

  /* ---- 先哲（ことばカード。docs/cards-spec.md）：束の形 → ホームの札 → 一枚ひく → 見送る（上限で終わる）→ 考えたい ---- */
  const fs = require("fs"), path = require("path");
  const dir = path.join(__dirname, "../data/cards");
  const KINDS = ["名言", "格言", "用語", "概念", "思考実験"];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();
  t.check("束のファイルは cards.js の FILES と同じ", files.join() === (await page.evaluate(() => KN.cards.FILES.slice().sort().join())), files.join());
  const bad = [], seenId = new Set(), seenText = new Set();
  files.forEach((f) => JSON.parse(fs.readFileSync(path.join(dir, `${f}.json`), "utf8")).forEach((c) => {
    const len = (x) => [...(x || "")].length;
    const m = len(c.mean), x = len(c.ctx);
    if (!c.id || !c.text || !c.source || !KINDS.includes(c.kind) || c.note) bad.push(`${f}:${c.id} 欄`);
    if (len(c.yomi) > 120) bad.push(`${c.id} 読み`);
    /* そろった形（問いのあるもの。docs/cards-spec.md「決めたこと」）・例と問いを置かない形（by のあるもの）と、書き直し前の薄い形（意味・文脈だけ）。 */
    if (c.by !== undefined) {
      const a = len(c.alt), all = m + x + a;
      if (c.ex || c.qs || !/^前?\d{1,4}頃? \S/.test(c.by) || len(c.by) > 24 || m < 120 || m > 260 || x < 100 || x > 260 || a < 80 || a > 220
        || all < 380 || all > 650) bad.push(`${c.id} 解説${m}/${x}/${a}・${c.by}`);
    } else if (Array.isArray(c.qs)) {
      const e = len(c.ex), a = len(c.alt), q = c.qs.map(len), all = m + x + e + a + q.reduce((s, n) => s + n, 0);
      if (m < 80 || m > 200 || x < 60 || x > 200 || e < 40 || e > 160 || a < 40 || a > 160 || q.length < 2 || q.length > 3
        || q.some((n) => n < 8 || n > 60) || all < 380 || all > 650) bad.push(`${c.id} 解説${m}/${x}/${e}/${a}/${q.join(",")}`);
    } else if (m < 20 || m > 120 || x < 20 || x > 120 || m + x < 70 || m + x > 220) bad.push(`${c.id} 解説${m}+${x}字`);
    if (seenId.has(c.id)) bad.push(`${c.id} id重複`);
    if (seenText.has(c.text)) bad.push(`${c.id} 本文重複`);
    seenId.add(c.id); seenText.add(c.text);
  }));
  t.check("束の形（欄・kind・解説の字数・id と本文の重複なし）", !bad.length, bad.slice(0, 8).join(" "));

  await page.evaluate(() => { localStorage.removeItem("kn-cards"); KN.app.showScreen("notes"); KN.screens.notes.again(); });
  await page.waitForSelector("#screen-notes .js-sages", { timeout: 5000 });
  await page.click("#screen-notes .js-sages");
  await page.waitForSelector("#screen-notes .js-card-draw", { timeout: 5000 });
  t.check("帯の題は「先哲の言葉」", /先哲の言葉/.test(await page.evaluate(() => document.getElementById("head").innerText)));
  const drawOpen = async () => {
    await page.click("#screen-notes .js-card-draw");
    await page.waitForFunction(() => { const e = document.querySelector(".sheet.is-open .js-kc-text"); return e && e.textContent.trim(); }, null, { timeout: 5000 });
    await page.waitForTimeout(300);
  };
  const cardNow = () => page.evaluate(() => document.querySelector(".sheet.is-open .js-kc-text").textContent);
  const sheetGone = () => page.waitForFunction(() => !document.querySelector(".sheet.is-open .kc"), null, { timeout: 5000 });
  await drawOpen();
  const hiddenFirst = await page.evaluate(() => getComputedStyle(document.querySelector(".sheet.is-open .kc-more")).visibility === "hidden");
  const btns = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .kc-acts button")].map((b) => b.textContent.trim()));
  t.check("一枚ひく：原文だけ（解説は畳む）・押せるのは見送る｜次へ｜考えたい", hiddenFirst && btns.join("|") === "スキップ|次へ|考える", btns.join("|"));
  const notesBefore = await page.evaluate(() => KN.notes.list().length);
  await page.click(".sheet.is-open .js-kc-take");
  await page.waitForTimeout(400);
  const opened = await page.evaluate(() => ({ vis: getComputedStyle(document.querySelector(".sheet.is-open .kc-more")).visibility,
    mean: document.querySelector(".sheet.is-open .js-kc-mean dd").textContent.trim(), ctx: document.querySelector(".sheet.is-open .js-kc-ctx dd").textContent.trim(),
    src: document.querySelector(".sheet.is-open .js-kc-src").textContent.trim(), go: document.querySelector(".sheet.is-open .js-kc-take").textContent.trim(), notes: KN.notes.list().length,
    ex: document.querySelector(".sheet.is-open .js-kc-ex dd").textContent.trim(), alt: document.querySelector(".sheet.is-open .js-kc-alt dd").textContent.trim(),
    qs: document.querySelectorAll(".sheet.is-open .js-kc-qs li").length,
    by: (() => { const b = document.querySelector(".sheet.is-open .js-kc-by"); return b && !b.hidden ? b.textContent.trim() : ""; })() }));
  t.check("考えたい：解説（意味・背景・身近な例・別の見方・問い）と出典が開き、押し口は「ノートで考える」（まだノートにしない）。解説のそろった一枚だけ引く",
    opened.vis === "visible" && opened.mean && opened.ctx && opened.alt && opened.src
    && (opened.by ? /^前?\d{1,4}頃? /.test(opened.by) && !opened.ex && !opened.qs : opened.ex && opened.qs >= 2)
    && opened.go === "ノートで考える" && opened.notes === notesBefore, JSON.stringify(opened));
  /* 見張るのは紙の枠の言葉。カードの本文（共有地の悲劇・「三度に一度」など）は除く——引いた一枚しだいで赤くならないように。 */
  const sheetText = await page.evaluate(() => { const s = document.querySelector(".sheet.is-open"); return s.innerText.replace(s.querySelector(".kc-card").innerText, ""); });
  t.check("数・評価・共有の言葉を出さない", !/\d+\s*(枚目|件|回)|連続|達成|既読|共有|シェア/.test(sheetText), sheetText.slice(0, 80));
  const seenCards = [await cardNow()];
  await page.click(".sheet.is-open .js-kc-next"); await page.waitForTimeout(250); seenCards.push(await cardNow());
  t.check("次へ：次の一枚・見送りの印はつけない", seenCards[0] !== seenCards[1]
    && await page.evaluate(() => !Object.keys(JSON.parse(localStorage.getItem("kn-cards") || "{}").s || {}).length), seenCards.join(" / "));
  await page.click(".sheet.is-open .js-kc-skip"); await page.waitForTimeout(250); seenCards.push(await cardNow());
  t.check("見送ると次の一枚（同じ紙で同じものは出ない）", new Set(seenCards).size === 3, seenCards.join(" / "));
  await page.click(".sheet.is-open .js-kc-skip");
  await sheetGone();
  t.check("次へ・見送るあわせて三枚で「今はここまで」で終わる", /今はここまで/.test(await page.evaluate(() => document.body.innerText)));
  const h1 = await page.evaluate(() => ({ s: JSON.parse(localStorage.getItem("kn-cards")).s, inStore: JSON.stringify(KN.store.get()).includes("phil-") }));
  t.check("見送った履歴は端末の別の鍵（kn-cards）にだけ", Object.keys(h1.s).length === 2 && !h1.inStore, JSON.stringify(h1));

  await page.waitForTimeout(500);
  await drawOpen();
  const took = await cardNow();
  await page.click(".sheet.is-open .js-kc-take");
  await page.waitForTimeout(300);
  await page.click(".sheet.is-open .js-kc-take");
  await sheetGone();
  await page.waitForTimeout(500);
  const made = await page.evaluate((txt) => KN.notes.list().filter((n) => n.tags.includes("先哲")).map((n) => ({ id: n.id, nb: n.notebook, body: n.body, head: n.body.split("\n")[0] })).find((n) => n.head === txt), took);
  t.check("ノートで考える：冊 thinking・タグ先哲・原文／— 出典／解説（意味・背景・身近な例・別の見方・問い：。by の形は例・問いなし）／日付のノート", !!made && made.nb === "thinking"
    && /^[^\n]+\n— .+\n\n(読み：.+\n)?意味：.+\n背景：.+\n(身近な例：.+\n別の見方：.+(\n問い：[^？?\n].+){2,3}|別の見方：.+)\n\n10月6日\(火\)$/.test(made.body), made && made.body);
  const face = () => page.evaluate(() => [...document.querySelectorAll("#screen-notes .notes-sec, #screen-notes .is-sage .note-t")].map((e) => e.textContent.trim()));
  const f1 = await face();
  t.check("先哲の面の「これから考える」に並ぶ", f1.indexOf("これから考える") >= 0 && f1.indexOf(took) > f1.indexOf("これから考える"), f1.join("|"));
  await page.evaluate(() => KN.screens.notes.again());
  await page.waitForTimeout(400);
  const homeText = await page.evaluate(() => document.getElementById("screen-notes").innerText);
  t.check("先哲のノートは最近・棚に出ない", !homeText.includes(took), homeText.slice(0, 120));
  await page.evaluate((id) => { const n = KN.notes.get(id); KN.notes.edit(id, { body: n.body + "\n\n自分の一行" }); return KN.notes.flush(); }, made.id);
  await page.click("#screen-notes .js-sages");
  await page.waitForSelector("#screen-notes .is-sage", { timeout: 5000 });
  const f2 = await face();
  t.check("自分の行を足すと「続きから考える」へ", f2[0] === "続きから考える" && f2[1] === took && !f2.includes("これから考える"), f2.join("|"));
  t.check("考えたいにした一枚は履歴で引かない", await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("kn-cards")).t).length === 1));

  await page.evaluate(() => KN.store.update((s) => { s.settings.cardSkips = 1; }));
  await page.waitForTimeout(300);
  await drawOpen();
  await page.click(".sheet.is-open .js-kc-skip");
  await sheetGone();
  t.check("見送れる枚数は設定（cardSkips）で変わる", true);

  /* ---- 先哲の一枚を今日の机にも（日記の一行と今日の問いのあいだ）。組み直しでは替えない・上限で「今はここまで」 ---- */
  await page.evaluate(() => { localStorage.removeItem("kn-cards"); KN.store.update((s) => { delete s.settings.cardSkips; }); KN.app.showScreen("archive"); KN.screens.archive.goDay(KN.util.todayKey()); });
  await page.waitForFunction(() => { const e = document.querySelector(".day-slide:not(.is-past) .kc-desk:not([hidden]) .js-kc-text"); return e && e.textContent.trim(); }, null, { timeout: 8000 });
  const deskSel = ".kc-desk:not([hidden])";
  const order = await page.evaluate((sel) => { const d = document.querySelector(sel).closest(".arc-desk"); return [...d.children].map((c) => c.className.split(" ")[0]); }, deskSel);
  t.check("机の順：日記の一行 → 先哲 → 今日の問い", order.join(">") === "arc-desk-row>kc-desk>think-home", order.join(">"));
  const deskText = () => page.evaluate((sel) => document.querySelector(`${sel} .js-kc-text`).textContent, deskSel);
  const d0 = await deskText();
  t.check("机の一枚：出典と説明は畳む", await page.evaluate((sel) => getComputedStyle(document.querySelector(`${sel} .kc-more`)).visibility === "hidden", deskSel));
  await page.click(`${deskSel} .js-kc-take`);
  await page.waitForTimeout(400);
  await page.evaluate(() => KN.store.update((s) => { s.settings.cardSkips = 3; }));
  await page.waitForTimeout(400);
  t.check("組み直しても同じ一枚・開いたまま", (await deskText()) === d0
    && await page.evaluate((sel) => getComputedStyle(document.querySelector(`${sel} .kc-more`)).visibility === "visible", deskSel));
  const deskSeen = [d0];
  await page.click(`${deskSel} .js-kc-next`); await page.waitForTimeout(200); deskSeen.push(await deskText());
  await page.click(`${deskSel} .js-kc-skip`); await page.waitForTimeout(200); deskSeen.push(await deskText());
  await page.click(`${deskSel} .js-kc-skip`);
  await page.waitForTimeout(200);
  const ended = await page.evaluate((sel) => { const d = document.querySelector(sel); return { end: !d.querySelector(".js-kc-end").hidden, card: d.querySelector(".kc-card").hidden, acts: d.querySelector(".kc-desk-acts").hidden }; }, deskSel);
  t.check("机：次へ・見送るあわせて三枚で「今はここまで」（一枚と押し口は隠れる）", new Set(deskSeen).size === 3 && ended.end && ended.card && ended.acts, JSON.stringify({ deskSeen, ended }));
  const deskAll = await page.evaluate(() => document.querySelector(".day-slide:not(.is-past) .arc-desk").innerText);
  t.check("机に数・評価の言葉を出さない", !/\d+\s*(枚目|件|回)|連続|達成|既読|目標|平均/.test(deskAll), deskAll.slice(0, 80));
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.notes && KN.notes.state() === "on", null, { timeout: 8000 });
  await page.evaluate(() => { KN.app.showScreen("archive"); KN.screens.archive.goDay(KN.util.todayKey()); });
  await page.waitForFunction(() => { const e = document.querySelector(".day-slide:not(.is-past) .kc-desk:not([hidden]) .js-kc-text"); return e && e.textContent.trim(); }, null, { timeout: 8000 });
  const d1 = await deskText();
  await page.click(`${deskSel} .js-kc-take`);
  await page.waitForTimeout(300);
  t.check("机：考えたいで解説が開き、押し口は「ノートで考える」", await page.evaluate((sel) => document.querySelector(`${sel} .js-kc-take`).textContent.trim() === "ノートで考える"
    && getComputedStyle(document.querySelector(`${sel} .kc-more`)).visibility === "visible", deskSel));
  /* ノートに置けなかったら、その一枚は使ったことにせず、机に残る。 */
  const notPut = await page.evaluate(async (sel) => {
    const put = KN.notes.put, used = () => Object.keys(JSON.parse(localStorage.getItem("kn-cards") || "{}").t || {}).length, n0 = used();
    KN.notes.put = () => false;
    document.querySelector(`${sel} .js-kc-take`).click();
    await new Promise((r) => setTimeout(r, 300));
    KN.notes.put = put;
    return { text: (document.querySelector(`${sel} .js-kc-text`) || {}).textContent, used: used() - n0, end: !document.querySelector(".kc-desk:not([hidden]) .js-kc-end").hidden, go: document.querySelector(`${sel} .js-kc-take`).textContent.trim() };
  }, deskSel);
  t.check("机：ノートに置けなければ、その一枚は残る（使ったことにしない）", notPut.text === d1 && !notPut.used && !notPut.end, JSON.stringify(notPut));
  if (notPut.go === "考える") { await page.click(`${deskSel} .js-kc-take`); await page.waitForTimeout(300); }
  await page.click(`${deskSel} .js-kc-take`);
  await page.waitForTimeout(800);
  const deskTook = await page.evaluate((txt) => ({ note: KN.notes.list().some((n) => n.tags.includes("先哲") && n.body.split("\n")[0] === txt && n.notebook === "thinking"),
    end: !document.querySelector(".kc-desk:not([hidden]) .js-kc-end").hidden }), d1);
  t.check("開き直すと新しい一枚・机の考えたいも先哲のノートに（そのあと「今はここまで」）", deskTook.note && deskTook.end, JSON.stringify(deskTook));

  /* 問いの行の長押しの候補（js/note-menus.js）。 */
  {
    await page.evaluate(() => { KN.notes.put({ ...KN.notes.draft(), id: "n-askm", notebook: "thinking", body: "？朝はなぜ静かか\n人が少ないから。" }); KN.app.showScreen("notes"); KN.screens.notes.asks(); });
    await page.waitForTimeout(900);
    const at = () => page.locator('#screen-notes .note-row.is-ask[data-ask]', { hasText: "朝はなぜ静かか" }).first();
    const menu = async () => { await at().click({ button: "right" }); await page.waitForSelector(".note-pop.is-open .note-pop-item"); return page.$$eval(".note-pop.is-open .note-pop-item", (xs) => xs.map((x) => x.textContent.trim()).join()); };
    const rest = () => page.evaluate(() => Object.keys(KN.store.get().settings.askRest || {}).length);
    const r0 = await rest(), one = await menu();
    t.check("問いの行：区切り・ノート・コピー・削除", one === "区切りをつける,ノートを開く,コピー,削除", one);
    await page.locator(".note-pop.is-open .note-pop-item", { hasText: "区切りをつける" }).click();
    await page.waitForTimeout(400);
    const r1 = await rest();
    await page.evaluate(() => [...document.querySelectorAll(".toast-action")].pop().click());
    await page.waitForTimeout(400);
    t.check("区切りをつける・元に戻す", r1 === r0 + 1 && (await rest()) === r0, `${r0} → ${r1} → ${await rest()}`);
  }

  t.check("ページのエラーなし", errors.length === 0, errors.join(" | "));
  await browser.close();
  t.done();
})();
