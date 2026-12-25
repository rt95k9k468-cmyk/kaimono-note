/* ノートの段4「装飾（整った表示・道具の帯・チェック・箇条書きの続き）」。決めごとは docs/notes.md。

   印の読み方（js/note-format.js）／改行の続き（番号は一つ進む・チェックは空で続く・
   空の項目で終わる・段のある空の項目は一段上がる・印の途中では素の改行）／道具の帯で
   付け外し・付け替え・複数行／書く紙は全画面・頭の行に戻る ‹ と ⋯・左上にノートブック・
   右上にタグ／＋から来たら書く欄と帯、開いたノートは整えた姿（キーボードを出さない）／
   取り消す・やり直す／キーボードを閉じると整えた姿／四角を押してチェック（書く欄へ
   入らない）／押した行の終わりにカーソル／本文は印のまま入れ物へ／一覧の冒頭と題は印を
   外す／「⋯」はその場の小窓（★・前の版・消す。紙を重ねない）／カードの★は縦の真ん中／
   localStorage は変わらない。
   段4.3：書く紙は帯のすぐ下からのカード（上が丸角・持ち手・暗幕なし）／一覧のカードから
   膨らみ、閉じると（‹・本物のタッチで払う）先頭へ移ったカードへ縮む／動きを減らす設定。
   リンク（notes-unify 段4の一部）：読む姿は字だけ・中のノートは紙を重ねる・外は新しい窓・見つからなければ開かない・
   押した字にカーソル・題と冒頭は字だけ・探すときは中のノートの id を拾わない。
   F7：「[[」と帯の鎖で題から選ぶリンク・ここへのリンク／マーカー ==字==（読む姿・写し・印を外す）／⋯ の写して新しく／
   ホームの一枚（去年の今ごろ・長く開いていない★）。意3：見出しの隣の空行は低く・電話の紙は端まで・iPad 縦の背は窓の9割以上・口絵・帯の的 40px・広い幅の右の見出し。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/notes-format.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("notes-format");
  const { browser, ctx, page, errors } = await open();

  const active = () => page.evaluate(() => document.querySelector(".screen.is-active").dataset.screen);
  const settled = (id) => page.waitForFunction((i) =>
    document.querySelector(".screen.is-active").dataset.screen === i
    && !document.querySelector(".screen.is-face-front, .screen.is-face-settle"), id, { timeout: 4000 });
  /* 一覧の試験は「すべてのノート」で（段1から最初の面はホーム。docs/notes-unify.md）。 */
  const toList = async () => {
    const all = await page.$("#screen-notes .notes-books .js-all");
    if (!all) return;
    await all.click();
    await page.waitForFunction(() => !document.querySelector("#screen-notes .notes-books"));
  };
  const toNotes = async () => {
    if ((await page.evaluate(() => document.querySelector(".screen.is-active").dataset.screen)) === "notes") return toList();
    await page.click('.tab[data-tab="notes"]');
    await settled("notes");
    await toList();
  };
  const closeSheet = async () => {
    await page.keyboard.press("Escape");
    /* 帰り終えて外れるまで待つ。閉じた紙は指を受けないので（ui.js）すぐ次を開けるが、帰る途中の
       紙が先に並んでいて、下の `.sheet.is-note …` がそちらの欄を掴んでいた。すぐ開き直す道は notes.js。 */
    await page.waitForFunction(() => !document.querySelector(".sheet.is-note"), null, { timeout: 3000 });
  };
  const field = () => page.$eval(".sheet.is-note .js-text", (e) => ({ v: e.value, s: e.selectionStart, e: e.selectionEnd }));
  const tool = (k) => page.click(`.sheet.is-note .note-tool[data-k="${k}"]`);

  await page.evaluate(() => KN.notes.ready());
  /* 立ち上げは tasks（2026年10月3日〜）。まっさらな端末は、最初に daily へ来たときの
     保存が初めての書き込みになるので、先に一度来てから「変わらない」を測る。 */
  await page.evaluate(() => KN.app.showScreen("archive"));
  await settled("archive");
  await page.waitForTimeout(600);
  const lsBefore = await page.evaluate(() => (localStorage.getItem("kaimono-note-v2") || "").length);

  /* ---- 印の読み方・書く手伝い（文字列だけ） ---- */
  const unit = await page.evaluate(() => {
    const F = KN.noteFormat;
    const kinds = ["# 題", "## 小", "- 点", "* 点", "1. 一", "- [ ] 未", "- [x] 済", "> 引", "---", "", "ふつう", "-ふつう", "  - 下"]
      .map((l) => F.parse(l).kind + (F.parse(l).level ? F.parse(l).level : ""));
    const enter = (v, s = v.length) => F.onEnter(v, s, s);
    const ap = (v, r) => (r ? v.slice(0, r.from) + r.text + v.slice(r.to) : null);
    return {
      kinds: kinds.join(","),
      bullet: ap("- 牛乳", enter("- 牛乳")),
      num: ap("3. 三", enter("3. 三")),
      task: ap("- [x] 済み", enter("- [x] 済み")),
      quote: ap("> 引く", enter("> 引く")),
      endList: ap("- 一\n- ", enter("- 一\n- ")),
      outdent: ap("- 一\n  - ", enter("- 一\n  - ")),
      para: enter("ふつうの行"),
      inMark: enter("- 牛乳", 1),
      head: ap("見出し", F.setKind("見出し", 2, 2, "head")),
      headOff: ap("# 見出し", F.setKind("# 見出し", 3, 3, "head")),
      swap: ap("- 牛乳", F.setKind("- 牛乳", 3, 3, "task")),
      many: ap("a\n\nb", F.setKind("a\n\nb", 0, 4, "num")),
      caret: F.setKind("牛乳", 2, 2, "task").s,
      tick: F.toggleTask("a\n- [ ] b", 2),
      untick: F.toggleTask("- [x] b", 0),
      rule: ap("上", F.rule("上", 1)),
      indent: ap("- a", F.shift("- a", 2, 2, 1)),
      plain: ["# 題", "- [x] 済", "1. 一", "---", "> 引"].map(F.plain).join("|"),
    };
  });
  t.check("行の形を読む", unit.kinds === "head1,head2,bullet,bullet,num,task,task,quote,rule,blank,para,para,bullet1", unit.kinds);
  t.check("箇条書きで改行 → 次の行も「- 」", unit.bullet === "- 牛乳\n- ", JSON.stringify(unit.bullet));
  t.check("番号は一つ進む", unit.num === "3. 三\n4. ", JSON.stringify(unit.num));
  t.check("済みのチェックの次は、空のチェック", unit.task === "- [x] 済み\n- [ ] ", JSON.stringify(unit.task));
  t.check("引用も続く", unit.quote === "> 引く\n> ", JSON.stringify(unit.quote));
  t.check("空の項目で改行 → 印が外れて終わる", unit.endList === "- 一\n", JSON.stringify(unit.endList));
  t.check("段のある空の項目は、まず一段上がる", unit.outdent === "- 一\n- ", JSON.stringify(unit.outdent));
  t.check("ふつうの行・印の途中では素の改行", unit.para === null && unit.inMark === null);
  t.check("見出しを付けて、もう一度で外す", unit.head === "# 見出し" && unit.headOff === "見出し", `${unit.head} / ${unit.headOff}`);
  t.check("箇条書き → チェックへ付け替え", unit.swap === "- [ ] 牛乳", unit.swap);
  t.check("複数行の番号は 1. 2.（空の行はそのまま）", unit.many === "1. a\n\n2. b", JSON.stringify(unit.many));
  t.check("付けたあと、カーソルは中身の同じ場所", unit.caret === 8, String(unit.caret));
  t.check("チェックの付け外し", unit.tick === "a\n- [x] b" && unit.untick === "- [ ] b");
  t.check("区切りは行の下に", unit.rule === "上\n---\n", JSON.stringify(unit.rule));
  t.check("一段下げる", unit.indent === "  - a", JSON.stringify(unit.indent));
  t.check("印を外した字（一覧・題）", unit.plain === "題|済|一||引", unit.plain);

  /* ---- ＋：帯のすぐ下からのカード・書く欄と道具の帯 ---- */
  await toNotes();
  await page.click("#dock .add-fab"); await page.click('.fab-menu [data-k="note"]');
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.waitForTimeout(700);
  const box = await page.$eval(".sheet.is-note", (e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, h: r.height / innerHeight, w: r.width / innerWidth };
  });
  /* 意3：上だけ 8px 空け、左右と底は端まで（前は四隅の丸いカード。V19・V26）。 */
  t.check("書く紙は帯のすぐ下から、左右は端まで", box.top <= 9 && box.h >= 0.95 && box.w === 1, JSON.stringify(box));
  const look = await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note");
    const cs = getComputedStyle(s);
    const hd = s.querySelector(".sheet-handle");
    const bd = s.previousElementSibling;
    return { tl: parseFloat(cs.borderTopLeftRadius), tr: parseFloat(cs.borderTopRightRadius),
      bl: parseFloat(cs.borderBottomLeftRadius),
      handle: !!hd && getComputedStyle(hd).display !== "none" && hd.getBoundingClientRect().height > 0,
      scrim: bd.classList.contains("sheet-backdrop") && getComputedStyle(bd).backgroundColor !== "rgba(0, 0, 0, 0)"
        && getComputedStyle(bd).backdropFilter === "none" };
  });
  t.check("角は四つとも 0（丸は済ませる丸だけ）・持ち手がある", look.tl === 0 && look.tr === 0 && look.bl === 0 && look.handle, JSON.stringify(look));
  t.check("後ろは幕（ぼかさない。P2-6）", look.scrim, JSON.stringify(look));
  const head = await page.$eval(".sheet.is-note .sheet-head", (h) => {
    const b = h.querySelector(".js-close");
    const m = h.querySelector(".js-note-more");
    return { back: b.querySelector("[data-ico]").dataset.ico, label: b.getAttribute("aria-label"),
      order: m && b.getBoundingClientRect().left < m.getBoundingClientRect().left };
  });
  t.check("頭の行：左に戻る ‹、右に ⋯", head.back === "chevron-left" && head.label === "戻る" && head.order, JSON.stringify(head));
  const meta = await page.$eval(".sheet.is-note", (s) => {
    const head = s.querySelector(".sheet-head").getBoundingClientRect();
    const back = s.querySelector(".js-close").getBoundingClientRect();
    const nb = s.querySelector(".sheet-head .js-nb").getBoundingClientRect();
    const title = s.querySelector(".note-title-in").getBoundingClientRect();
    const when = s.querySelector(".note-sub .note-when").getBoundingClientRect();
    const tg = s.querySelector(".note-sub .note-tag-add").getBoundingClientRect();
    return { nbNextToBack: nb.left >= back.right && nb.left - back.right < 24 && nb.top >= head.top && nb.bottom <= head.bottom + 1,
      tagWithDate: Math.abs((tg.top + tg.bottom) / 2 - (when.top + when.bottom) / 2) < 4 && tg.left > when.right,
      below: when.top >= title.bottom - 1, gap: Math.round(title.top - head.bottom) };
  });
  t.check("頭の行：‹ の隣にノートブック。題の下の一行に日時とタグ", meta.nbNextToBack && meta.tagWithDate && meta.below && meta.gap < 16, JSON.stringify(meta));
  const start = await page.evaluate(() => ({
    focus: document.activeElement && document.activeElement.classList.contains("note-body-in"),
    tools: getComputedStyle(document.querySelector(".sheet.is-note .note-tools")).display !== "none",
  }));
  t.check("＋から来たら本文にカーソル・道具の帯が出る", start.focus && start.tools, JSON.stringify(start));

  /* ---- 道具の帯と改行の続き ---- */
  await page.keyboard.insertText("買うもの");
  await tool("head");
  t.check("見出しを押すと「# 」", (await field()).v === "# 買うもの");
  t.check("押した印が光る", (await page.$eval('.note-tool[data-k="head"]', (b) => b.getAttribute("aria-pressed"))) === "true");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("牛乳");
  await tool("task");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("卵");
  await page.keyboard.press("Enter");
  let f = await field();
  t.check("チェックの行で改行 → 次もチェック", f.v === "# 買うもの\n- [ ] 牛乳\n- [ ] 卵\n- [ ] ", JSON.stringify(f.v));
  t.check("帯を押してもカーソルは本文のまま", await page.evaluate(() => document.activeElement.classList.contains("note-body-in")));
  await page.keyboard.press("Enter");
  f = await field();
  t.check("空のチェックで改行 → 印が外れる", f.v === "# 買うもの\n- [ ] 牛乳\n- [ ] 卵\n", JSON.stringify(f.v));
  await tool("rule");
  await page.keyboard.insertText("おわり");
  f = await field();
  t.check("区切り", f.v.endsWith("\n---\nおわり"), JSON.stringify(f.v));

  /* 取り消す・やり直す */
  await tool("undo");
  const u1 = (await field()).v;
  t.check("取り消す（打った字）", u1.endsWith("\n---\n") && !u1.includes("おわり"), JSON.stringify(u1));
  await tool("undo");
  const u2 = (await field()).v;
  t.check("もう一度取り消す（区切り）", !u2.includes("---"), JSON.stringify(u2));
  await tool("redo");
  t.check("やり直す", (await field()).v.endsWith("\n---\n"));
  await page.keyboard.insertText("おわり");

  /* ---- 道具の帯：ぜんぶが一列（入らなければ横へ送る。意3 ⑤）・閉じる口は無い・紙の底に貼りつく ---- */
  const bar = await page.$eval(".sheet.is-note", (s) => {
    const tb = s.querySelector(".note-tools").getBoundingClientRect(), sw = s.querySelector(".note-tools").scrollWidth;
    const bs = [...s.querySelectorAll(".note-tool")].map((b) => b.getBoundingClientRect());
    return { n: bs.length, inside: bs.every((r) => r.left >= tb.left - 0.5 && r.right <= tb.left + sw + 0.5),
      oneRow: bs.every((r) => Math.abs(r.top - bs[0].top) < 1), done: !!s.querySelector('[data-k="done"]'),
      gap: Math.round(s.getBoundingClientRect().bottom - tb.bottom),
      side: Math.round(tb.left - s.getBoundingClientRect().left),
      round: parseFloat(getComputedStyle(s.querySelector(".note-tools")).borderTopLeftRadius) > 0,
      solid: (() => { const c = getComputedStyle(s.querySelector(".note-tools")); return !String(c.backdropFilter || "none").includes("blur") && !/rgba\([^)]*,\s*0?\.\d+\)|transparent/.test(c.backgroundColor) && c.backgroundColor !== "rgba(0, 0, 0, 0)"; })(),
      over: getComputedStyle(s.querySelector(".note-tools")).position === "absolute" };
  });
  /* 11 個：取り消す・やり直す・太字（10月7日）・見出し・点・番号・チェック・引用・区切り・上げる・下げる。 */
  /* 12 は段5の画像の絵を足した数（docs/image-design.md）。 */
  t.check("道具の帯はぜんぶ一列（送れば見える）、閉じる口は無い", bar.n === 14 && bar.inside && bar.oneRow && !bar.done, JSON.stringify(bar));
  t.check("道具の帯は底から少し浮く、角の立った塗った一本（ぼかさない）", bar.gap === 8 && bar.side === 8 && !bar.round && bar.solid && bar.over, JSON.stringify(bar));
  /* 右端の＋：縦線で分け、右端に留まる。押すと中に新しいノートが開き、題を付けて閉じるとカーソルの場所へリンクが貼られる。 */
  const plus = await page.$eval(".sheet.is-note", (s) => {
    const tb = s.querySelector(".note-tools").getBoundingClientRect();
    const all = [...s.querySelectorAll(".note-tool")];
    const p = s.querySelector('.note-tool[data-k="child"]').getBoundingClientRect();
    const line = getComputedStyle(s.querySelector(".note-tool-add"), "::before");
    return { last: all[all.length - 1].dataset.k === "child", right: Math.round(tb.right - p.right), line: line.width, bg: line.backgroundColor };
  });
  t.check("＋は帯の右端・縦線で分ける", plus.last && plus.right >= 0 && plus.right <= 12 && plus.line === "1px" && plus.bg !== "rgba(0, 0, 0, 0)", JSON.stringify(plus));
  await page.keyboard.insertText("・");
  const cur0 = (await field()).s;
  await tool("child");
  await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 2);
  await page.keyboard.type("子の題");
  await page.click(".sheet.is-note.is-open:last-of-type .js-close");
  await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 1);
  const kid = await page.evaluate(() => { const n = KN.notes.list().find((x) => x.parent && (x.title || x.body).includes("子の題")); return n && n.id; });
  const body1 = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-note .js-text")].map((e) => e.value).find((v) => v.includes("おわり")) || "");
  t.check("＋で子のノートができ、カーソルの場所へリンクが貼られる", !!kid && body1.slice(cur0).startsWith("[子の題](note:" + kid + ")") && body1.slice(0, cur0).endsWith("・"), body1.slice(-60));
  t.check("上の帯（theme-color）とページの地は変えない（帯は地として見せる）", await page.evaluate(() =>
    !document.documentElement.classList.contains("is-note-full")
    && [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.content).join() === "#ffffff,#0e0f11"));

  /* ---- 欄から出る（キーボードを閉じる）→ 整えた姿 ---- */
  await page.evaluate(() => document.querySelector(".sheet.is-note .js-text").blur());
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note .note-view").hidden);
  const view = await page.$eval(".sheet.is-note", (s) => ({
    h: s.querySelectorAll(".note-view .nv-h1").length,
    tasks: s.querySelectorAll(".note-view .nv-li.is-task").length,
    hr: s.querySelectorAll(".note-view .nv-hr").length,
    text: s.querySelector(".note-view").textContent,
    tools: getComputedStyle(s.querySelector(".note-tools")).display,
    area: s.querySelector(".js-text").hidden,
  }));
  t.check("整えた姿：見出し・チェック2つ・区切り", view.h === 1 && view.tasks === 2 && view.hr === 1, JSON.stringify(view));
  t.check("整えた姿に印の字は出ない", !/[#\[\]]|---|- /.test(view.text), view.text);
  t.check("読むあいだは帯も書く欄も隠れる", view.tools === "none" && view.area, JSON.stringify(view));

  /* 四角を押す → チェック（書く欄へは入らない） */
  await page.click(".sheet.is-note .nv-li.is-task .nv-box");
  await page.waitForTimeout(100);
  const ticked = await page.evaluate(() => ({
    v: document.querySelector(".sheet.is-note .js-text").value,
    done: document.querySelectorAll(".sheet.is-note .nv-li.is-done").length,
    writing: !document.querySelector(".sheet.is-note .js-text").hidden,
  }));
  t.check("四角を押すとチェック（本文は「- [x] 」）", ticked.v.includes("- [x] 牛乳") && ticked.done === 1 && !ticked.writing, JSON.stringify(ticked));
  /* 精読26：済んだ四角の✓は塗りの上の字（--c-text-on）。#fff だと暗い面（明るい朱・モダンは白に近い塗り）で消えた。 */
  const tick = await page.evaluate(() => {
    const root = document.documentElement, was = root.getAttribute("data-theme");
    const out = [];
    for (const th of ["light", "dark"]) {
      root.setAttribute("data-theme", th);
      const probe = document.createElement("i"); probe.style.color = "var(--c-text-on)"; document.body.append(probe);
      const want = getComputedStyle(probe).color; probe.remove();
      out.push([th, getComputedStyle(document.querySelector(".sheet.is-note .nv-li.is-done .nv-box")).color, want]);
    }
    if (was == null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", was);
    return out;
  });
  t.check("済んだ四角の✓は明るい面・暗い面とも --c-text-on", tick.every(([, got, want]) => got === want), JSON.stringify(tick));

  /* 行を押す → 押した字のところにカーソル（字の右寄りなら字のあと） */
  {
    const bx = await page.$eval(".sheet.is-note .nv-li.is-task:nth-of-type(3) .nv-t", (e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; });
    await page.click(".sheet.is-note .nv-li.is-task:nth-of-type(3) .nv-t", { position: { x: bx.w - 2, y: bx.h / 2 } });
  }
  f = await field();
  const egg = f.v.indexOf("卵") + 1;
  t.check("押した字のあとにカーソル", f.s === egg && await page.evaluate(() => document.activeElement.classList.contains("note-body-in")), `${f.s} / ${egg}`);

  const id = await page.evaluate(() => KN.notes.list()[0].id);
  await closeSheet();
  const stored = await page.evaluate((i) => KN.notes.get(i), id);
  t.check("本文は印のまま入れ物へ", stored.body === "# 買うもの\n- [x] 牛乳\n- [ ] 卵\n---\nおわり・[子の題](note:" + kid + ")", JSON.stringify(stored.body));

  /* ---- 一覧：題と冒頭は印を外す・行の背は揃う（意4a） ---- */
  const card = await page.$eval(`#screen-notes .note-row[data-id="${id}"]`, (r) => {
    const c = r.getBoundingClientRect();
    return { t: r.querySelector(".note-t").textContent, x: r.querySelector(".note-x").textContent, h: c.height,
      lines: [...r.querySelectorAll(".note-t, .note-x, .note-foot")].map((e) => Math.round(e.getBoundingClientRect().height)) };
  });
  t.check("一覧の題と冒頭は印を外す", card.t === "買うもの" && !/[#\[\]]|---/.test(card.x) && card.x.startsWith("牛乳"), JSON.stringify(card));
  t.check("行は題・抜粋がどれも一行、添え書きは冊の名前か札があるときだけ・背は 64px から", card.h >= 64 && card.h < 120 && card.lines.length === 3 && card.lines[0] > 0 && card.lines[1] > 0 && card.lines.every((h) => h < 32), JSON.stringify(card));

  /* ---- 開いたノートは整えた姿・「⋯」はその場の小窓 ---- */
  await page.click(`#screen-notes .note-row[data-id="${id}"] .js-open`);
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.waitForTimeout(500);
  const opened = await page.evaluate(() => ({
    view: !document.querySelector(".sheet.is-note .note-view").hidden,
    /* キーボードを出すのは字の欄だけ（パソコンでは紙が ⋯ に印を置くが、それは出さない）。 */
    focus: !!(document.activeElement && document.activeElement.closest(".sheet") && document.activeElement.matches("input, textarea")),
  }));
  t.check("開いたノートは整えた姿（キーボードを出さない）", opened.view && !opened.focus, JSON.stringify(opened));
  await page.click(".sheet.is-note .js-note-more");
  await page.waitForSelector(".note-pop.is-open");
  /* U7 から小窓は押した絵から膨らむ。測るのは膨らみ終えてから（決め打ちで待たない）。 */
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".note-pop.is-open")).transform === "none", null, { timeout: 3000 });
  const pop = await page.evaluate(() => {
    const b = document.querySelector(".sheet.is-note .js-note-more").getBoundingClientRect();
    const p = document.querySelector(".note-pop").getBoundingClientRect();
    return { near: p.top >= b.bottom - 1 && p.top - b.bottom < 24 && Math.abs(p.right - b.right) < 24,
      sheets: document.querySelectorAll(".sheet.is-open").length,
      items: [...document.querySelectorAll(".note-pop-item")].map((x) => x.textContent.trim()).join(",") };
  });
  t.check("「⋯」は押したところの小窓（紙を重ねない）", pop.near && pop.sheets === 1 && pop.items === "スターを付ける,ノート内を検索,以前のバージョン,子ノートを追加,移動,複製,親ノートにまとめる,見たままで編集,削除", JSON.stringify(pop));   // 見たままで書くは印で書く端末だけの戻り口（tests/lib.js は印で回す。js/note-live.js）。読んだところは外した（2026年11月7日）。道に置く（3.0 の A2）は既定で畳む（3.1 の S4）
  await page.click(".note-pop-item:first-child");
  await page.waitForFunction(() => !document.querySelector(".note-pop"), null, { timeout: 3000 }).catch(() => {});   // 縮んで帰ってから消える
  t.check("小窓から★", (await page.evaluate((i) => KN.notes.get(i).fav, id)) && !(await page.$(".note-pop")));
  await closeSheet();

  /* ---- ノート内を検索（js/note-find.js）：件数・前へ・次へ。仮名の違いも当たる。Escape は帯だけ、本文を押せば書く ---- */
  {
    await page.evaluate(async () => {
      KN.notes.put({ ...KN.notes.draft(), id: "find1", title: "さがす元", body: `りんご\n${Array.from({ length: 40 }, (_, i) => `${i} 行`).join("\n")}\nリンゴを二つ\n**りん**ごの木` });
      await new Promise((r) => setTimeout(r, 200));
      KN.screens.notes.open("find1");
    });
    await page.waitForSelector(".sheet.is-note.is-open");
    await page.waitForTimeout(500);
    const ask = async () => { await page.click(".sheet.is-note .js-note-more"); await page.locator(".note-pop.is-open .note-pop-item", { hasText: "ノート内を検索" }).click(); await page.waitForTimeout(250); };
    const now = () => page.evaluate(() => { const size = (n) => (window.CSS && CSS.highlights && CSS.highlights.get(n) || { size: 0 }).size, f = document.querySelector(".note-find"), sc = document.querySelector(".sheet.is-note .sheet-body");
      const b = f && f.getBoundingClientRect(), s = document.querySelector(".sheet.is-note").getBoundingClientRect(), r = [...(CSS.highlights.get("kn-hit-now") || [])][0], y = r && r.getBoundingClientRect(), v = sc.getBoundingClientRect();
      return { n: f ? f.querySelector(".note-find-n").textContent : null, all: size("kn-hit"), one: size("kn-hit-now"), focus: !!document.activeElement.closest(".note-find"), in: !!b && b.left >= s.left && b.right <= s.right && b.bottom <= s.bottom, seen: !!y && y.top >= v.top && y.bottom <= (b ? b.top : v.bottom) }; });
    await ask();
    const at0 = await now();
    await page.keyboard.type("りんご");
    await page.waitForTimeout(300);
    const at1 = await now();
    t.check("ノート内を検索：欄にカーソル・件数・みなに印（片仮名も、太字をまたいでも）", at0.focus && at0.n === "" && at0.in && at1.n === "1/3" && at1.all === 2 && at1.one === 1, JSON.stringify([at0, at1]));
    await page.click(".note-find .js-prev");
    await page.waitForTimeout(250);
    const at2 = await now();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(250);
    const at3 = await now();
    t.check("前へ・次へは端でつながり、当たりは帯に隠れない。欄から出ない", at2.n === "3/3" && at2.seen && at2.focus && at3.n === "1/3" && at3.seen, JSON.stringify([at2, at3]));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const at4 = await now();
    t.check("Escape で閉じるのは帯だけ（印も消える）", at4.n === null && !at4.all && !at4.one && !!(await page.$(".sheet.is-note.is-open")), JSON.stringify(at4));
    await ask();
    t.check("もう一度開くと、前の字のまま", (await now()).n === "1/3" && (await page.inputValue(".note-find .js-q")) === "りんご");
    await page.locator(".sheet.is-note .note-view .nv-t").first().click();
    await page.waitForTimeout(300);
    t.check("本文を押せば、帯は引っこんで書ける", (await now()).n === null && await page.evaluate(() => document.querySelector(".sheet.is-note").classList.contains("is-writing")));
    await closeSheet();
    await page.evaluate(() => KN.screens.notes.open("find1", null, { hit: "行" }));
    await page.waitForSelector(".sheet.is-note.is-open");
    await page.waitForTimeout(500);
    await ask();
    t.check("さがすから来たノートは、その字が入って開く", (await page.inputValue(".note-find .js-q")) === "行" && /^\d+\/40$/.test((await now()).n), JSON.stringify(await now()));
    await page.click(".note-find .js-x");
    await closeSheet();
  }

  /* ---- 書式の出し入れ（js/note-clip.js）：読む姿から写す・記号で書く欄に貼る。見たままの欄は note-live.js ---- */
  {
    const body = "# 見本の題\n- 一つめの行\n  - **太い**中\n1. 番号\n- [x] 済み\n[先](https://example.com/a)の文\n| 名 | 値 |\n| --- | --- |\n| 甲 | 1 |\nおわりの行";
    await page.evaluate(async (body) => { KN.notes.put({ ...KN.notes.draft(), id: "clip1", title: "写す元", body }); await new Promise((r) => setTimeout(r, 200)); KN.screens.notes.open("clip1"); }, body);
    await page.waitForSelector(".sheet.is-note.is-open");
    await page.waitForTimeout(400);
    /* from・to … [行の番, 見える字の数] */
    const copy = (from, to) => page.evaluate(([from, to]) => {
      const rows = [...document.querySelectorAll(".sheet.is-note .note-view > *")], spot = ([i, k]) => { const w = document.createTreeWalker(rows[i], NodeFilter.SHOW_TEXT); let n = w.nextNode(); while (n && k > n.data.length) { k -= n.data.length; n = w.nextNode(); } return [n, k]; };
      getSelection().setBaseAndExtent(...spot(from), ...spot(to));
      const dt = new DataTransfer(), took = !rows[from[0]].dispatchEvent(new ClipboardEvent("copy", { clipboardData: dt, bubbles: true, cancelable: true }));
      return { took, html: dt.getData("text/html"), plain: dt.getData("text/plain"), own: dt.getData("application/x-kurashi-note") };
    }, [from, to]);
    const all = await copy([0, 0], [7, 5]);
    t.check("読む姿から写す：見出し・段の付いた箇条・番号・リンク・表がほかのアプリの書式に", all.own === body && all.html === '<h1>見本の題</h1><ul><li>一つめの行<ul><li><b>太い</b>中</li></ul></li></ul><ol><li>番号</li></ol><ul><li>✓ 済み</li></ul><div><a href="https://example.com/a">先</a>の文</div><table><tr><th>名</th><th>値</th></tr><tr><td>甲</td><td>1</td></tr></table><div>おわりの行</div>', JSON.stringify(all));
    t.check("素の字のほうは共有と同じ（箇条は「・」）", all.plain.startsWith("見本の題\n・一つめの行\n  ・太い中\n1. 番号\n✓ 済み\n先 https://example.com/a の文") || all.plain.startsWith("見本の題\n・一つめの行\n  ・太い中\n1. 番号\n✓ 済み\n先 https://example.com/aの文"), JSON.stringify(all.plain));
    const some = await copy([1, 2], [2, 1]), one = await copy([1, 0], [1, 3]);
    t.check("途中から途中まで：頭の切れた行に印は付けず、切った太字は付け直す。一行の中だけなら字だけ", some.own === "めの行\n  - **太**" && one.own === "一つめ" && one.html === "一つめ", JSON.stringify([some.own, one]));
    await page.evaluate(() => getSelection().removeAllRanges());
    await page.locator(".sheet.is-note .note-view .nv-p .nv-t").last().click();
    await page.waitForFunction(() => document.activeElement === document.querySelector(".sheet.is-note .js-text"));
    const raw = await page.evaluate(() => {
      const el = document.querySelector(".sheet.is-note .js-text"), dt = new DataTransfer();
      el.setSelectionRange(el.value.length, el.value.length);
      dt.setData("text/plain", "一つ\n二つ"); dt.setData("text/html", "<ul><li>一つ</li><li><b>二つ</b></li></ul>");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      return [el.value.slice(-20), el.selectionStart === el.value.length];
    });
    t.check("記号で書く欄にも、書式は印で入る（行の途中なら行を改めて）", raw[0].endsWith("おわりの行\n- 一つ\n- **二つ**") && raw[1], JSON.stringify(raw));
    await closeSheet();
  }

  /* ---- 押した字にカーソル：長い段落の途中を押しても、段落の終わりへ飛ばない・字は同じ高さのまま ---- */
  {
    const longP = `・${"あ".repeat(60)}**太い**${"い".repeat(40)}目${"う".repeat(120)}`;
    await page.click("#dock .add-fab"); await page.click('.fab-menu [data-k="note"]');
    await page.waitForSelector(".sheet.is-note.is-open");
    await page.waitForTimeout(400);
    await page.fill(".sheet.is-note .js-text", `${Array.from({ length: 30 }, (_, i) => `本文${i}`).join("\n")}\n${longP}\nおわり`);
    await page.evaluate(() => document.querySelector(".sheet.is-note .js-text").blur());
    await page.waitForFunction(() => !document.querySelector(".sheet.is-note .note-view").hidden);
    /* 目を、紙の真ん中あたりへ送ってから、その字の左寄りを押す（字の前にカーソル）。 */
    const eye = () => page.evaluate((sel) => {
      const root = document.querySelector(sel);
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.nodeValue.indexOf("目");
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const b = r.getBoundingClientRect();
        return { x: b.left, y: (b.top + b.bottom) / 2, w: b.width };
      }
      return null;
    }, ".sheet.is-note .note-view");
    await page.evaluate(() => {
      const b = document.querySelector(".sheet.is-note .sheet-body");
      b.scrollTop = 0;
      const p = [...document.querySelectorAll(".sheet.is-note .nv-p")].find((e) => e.textContent.includes("目"));
      b.scrollTop = p.getBoundingClientRect().top - b.getBoundingClientRect().top - 120;
    });
    await page.waitForTimeout(100);
    const at = await eye();
    await page.mouse.click(at.x + at.w * 0.25, at.y);
    await page.waitForTimeout(150);
    const got = await field();
    const want = got.v.indexOf("目");
    t.check("押した字のところにカーソル（段落の終わりへ飛ばない）", got.s === want, `${got.s} / ${want}`);
    const inkAt = await page.evaluate(() => {
      const root = document.querySelector(".sheet.is-note .js-ink");
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.nodeValue.indexOf("目");
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        const b = r.getBoundingClientRect();
        return (b.top + b.bottom) / 2;
      }
      return null;
    });
    t.check("押した字は、書く欄でも同じ高さ（画面が飛ばない）", inkAt != null && Math.abs(inkAt - at.y) < 12, `${at.y} → ${inkAt}`);
    await closeSheet();
  }

  /* ---- 長いノートの見出しへ飛ぶ（R32）：三つ以上で出る・二つで出ない・押すと紙の上に来る ---- */
  const filler = Array.from({ length: 30 }, (_, i) => `本文${i}`).join("\n");
  const headItems = async (body) => {
    await page.click("#dock .add-fab"); await page.click('.fab-menu [data-k="note"]');
    await page.waitForSelector(".sheet.is-note.is-open");
    /* 開いて 0.32 秒の、カーソルを入れ直す拍（ui.js の focusNow）を越えてから。 */
    await page.waitForTimeout(400);
    await page.fill(".sheet.is-note .js-text", body);
    await page.evaluate(() => document.querySelector(".sheet.is-note .js-text").blur());
    await page.waitForFunction(() => !document.querySelector(".sheet.is-note .note-view").hidden);
    await page.click(".sheet.is-note .js-note-more");
    await page.waitForSelector(".note-pop.is-open");
    return page.$$eval(".note-pop-item", (xs) => xs.map((x) => x.textContent.trim()));
  };
  const two = await headItems(`# 一\n${filler}\n## 二\n${filler}`);
  t.check("見出しが二つなら、小窓に見出しは出ない", two.join(",") === "スターを付ける,ノート内を検索,以前のバージョン,子ノートを追加,移動,複製,親ノートにまとめる,見たままで編集,削除", two.join(","));
  await page.keyboard.press("Escape");
  await closeSheet();
  const three = await headItems(`# 一\n${filler}\n## 二\n${filler}\n### 三\n${filler}`);
  t.check("見出しが三つなら、小窓に見出しが並ぶ", three.slice(9).join(",") === "一,二,三", three.join(","));
  const lined = await page.$$eval(".note-pop-item.has-line", (xs) => xs.map((x) => x.textContent.trim()).join(","));
  t.check("削除は動作の最後、削除と目次の前に線（P2-8）", three[8] === "削除" && lined === "削除,一", lined);
  await page.click(".note-pop-item:last-child");
  await page.waitForTimeout(300);
  const jumped = await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note");
    const sb = s.querySelector(".sheet-body").getBoundingClientRect();
    const h = s.querySelector(".note-view .nv-h3").getBoundingClientRect();
    return { gap: Math.round(h.top - sb.top), saved: s.querySelector(".js-text").value.includes("### 三") };
  });
  t.check("押すと、その見出しが紙の上に来る", Math.abs(jumped.gap) <= 4 && jumped.saved, JSON.stringify(jumped));
  await closeSheet();

  /* ---- 短いノート：キーボードで見える高さが縮んでも、題は飛ばない（段4.2のあと） ----
     本文の欄は短くても 38vh ある。欄の底を「最後の行」と読んで見せようとすると、
     空いたところを押しただけで題ごと上へ送っていた（2026年10月1日、iPhone）。 */
  await page.click("#dock .add-fab"); await page.click('.fab-menu [data-k="note"]');
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.keyboard.insertText("短い本文");
  await page.fill(".sheet.is-note .js-title", "短い題");
  await page.waitForTimeout(200);
  await closeSheet();
  const shortId = await page.evaluate(() => (KN.notes.list().find((n) => n.title === "短い題") || {}).id);
  await page.click(`#screen-notes .note-row[data-id="${shortId}"] .js-open`);
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.waitForTimeout(500);
  const blankAt = await page.$eval(".sheet.is-note .js-view", (v) => {
    const r = v.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.bottom - 20 };
  });
  await page.mouse.click(blankAt.x, blankAt.y);
  /* キーボードが出て、見えている高さが縮んだ（iOS 26 のホーム画面アプリ：可視は
     縮み、fixed の床は底に残る）。アプリ自身の測り方（app.js の trackKeyboard）に
     通すため、visualViewport の高さを差し替えて resize を送る。 */
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, "height", { configurable: true, get: () => 464 });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForTimeout(800);
  const shortJump = async () => page.$eval(".sheet.is-note", (s) => ({
    top: s.querySelector(".sheet-body").scrollTop,
    writing: document.activeElement === s.querySelector(".js-text"),
    folded: s.classList.contains("is-folded"),
    vvh: document.documentElement.style.getPropertyValue("--vvh"),
  }));
  const sj1 = await shortJump();
  t.check("短い本文の空いたところを押しても、題は上へ飛ばない（見える高さが縮んでも）",
    sj1.writing && sj1.top < 4 && !sj1.folded && sj1.vvh === "464px", JSON.stringify(sj1));
  await page.keyboard.insertText("続き");
  await page.waitForTimeout(300);
  const sj2 = await shortJump();
  t.check("短い本文の最後の行で打っても、題は上へ飛ばない",
    sj2.writing && sj2.top < 4 && !sj2.folded && sj2.vvh === "464px", JSON.stringify(sj2));
  await page.evaluate(() => {
    delete visualViewport.height;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await closeSheet();

  /* ---- 長いノート：押して書き始めても題は飛ばない・下へ送ると頭に題（段4.2） ---- */
  await page.click("#dock .add-fab"); await page.click('.fab-menu [data-k="note"]');
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.keyboard.insertText(Array.from({ length: 60 }, (_, i) => `行${i + 1}`).join("\n"));
  await page.fill(".sheet.is-note .js-title", "長い題");
  await page.waitForTimeout(200);
  await closeSheet();
  const longId = await page.evaluate(() => (KN.notes.list().find((n) => n.title === "長い題") || {}).id);
  t.check("長いノートが残る", !!longId, await page.evaluate(() => JSON.stringify(KN.notes.list().map((n) => n.title))));
  await page.click(`#screen-notes .note-row[data-id="${longId}"] .js-open`);
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.waitForTimeout(500);
  await page.click(".sheet.is-note .note-view > :nth-child(2)");
  await page.waitForTimeout(800);
  const jump = await page.$eval(".sheet.is-note", (s) => ({
    top: s.querySelector(".sheet-body").scrollTop,
    writing: document.activeElement === s.querySelector(".js-text"),
    folded: s.classList.contains("is-folded"),
  }));
  t.check("長い本文の行を押しても、題は上へ飛ばない", jump.writing && jump.top < 4 && !jump.folded, JSON.stringify(jump));
  await page.$eval(".sheet.is-note .sheet-body", (sc) => { sc.scrollTop = sc.scrollHeight; });
  await page.waitForTimeout(300);
  const folded = await page.$eval(".sheet.is-note", (s) => {
    const ht = s.querySelector(".note-head-t");
    const head = s.querySelector(".sheet-head").getBoundingClientRect();
    const nb = s.querySelector(".sheet-head .js-nb").getBoundingClientRect();
    return { on: s.classList.contains("is-folded"), text: ht.textContent, shown: getComputedStyle(ht).display !== "none",
      inHead: nb.bottom <= head.bottom + 1 };
  });
  t.check("下へ送ると、頭の行に題が小さく（ノートブックはその下）", folded.on && folded.text === "長い題" && folded.shown && folded.inHead, JSON.stringify(folded));
  /* 長い本文の最後の行で打つと、その行は帯の上へ（followEnd）。 */
  await page.$eval(".sheet.is-note", (s) => {
    s.querySelector(".sheet-body").scrollTop = 0;
    const ta = s.querySelector(".js-text");
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
  await page.keyboard.insertText("末");
  await page.waitForTimeout(300);
  const endLine = await page.$eval(".sheet.is-note", (s) => {
    const ta = s.querySelector(".js-text").getBoundingClientRect();
    const bar = s.querySelector(".note-tools").getBoundingClientRect();
    return { bottom: Math.round(ta.bottom), barTop: Math.round(bar.top), top: s.querySelector(".sheet-body").scrollTop };
  });
  t.check("長い本文の最後の行で打つと、その行は帯の上に見える",
    endLine.top > 0 && endLine.bottom <= endLine.barTop && endLine.bottom > endLine.barTop - 80, JSON.stringify(endLine));
  await closeSheet();

  /* ---- 段4.3：カードから膨らみ、カードへ縮んで戻る ---- */
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note"), null, { timeout: 3000 });
  /* 紙の箱（カードへ重ねる transform のかかった箱）を、動きの頭／終わりで読む。clip-path は使わない（docs/redesign.md 7節）。 */
  const clipAt = (where) => page.evaluate((w) => {
    const s = document.querySelector(".sheet.is-note");
    const a = s.getAnimations().find((x) => x.effect.getKeyframes().some((k) => /scale\(/.test(k.transform || "")));
    if (!a) return null;
    const t0 = a.currentTime;
    a.pause();
    a.currentTime = w === "start" ? 0 : a.effect.getComputedTiming().duration;
    const r = s.getBoundingClientRect();
    const box = { top: r.top, right: r.right, bottom: r.bottom, left: r.left };
    a.currentTime = t0;   // play() は終わりにいる動きを頭へ巻き戻すので、元の時刻へ
    a.play();
    return box;
  }, where);
  const near = (b, r) => !!b && !!r && ["top", "right", "bottom", "left"].every((k) => Math.abs(b[k] - r[k]) < 1.5);
  const cardBox = (sel) => page.$eval(sel, (e) => {
    const r = e.getBoundingClientRect();
    return { top: r.top, right: r.right, bottom: r.bottom, left: r.left, id: e.dataset.id, hidden: getComputedStyle(e).visibility === "hidden" };
  });
  await page.evaluate(() => KN.app.scrollerOf() && (KN.app.scrollerOf().scrollTop = 0));
  const firstSel = ".notes-list .note-row";

  /* ＋から書いた新しいノートは、閉じたら先頭にできたカードへ収まる。 */
  await page.click("#dock .add-fab"); await page.click('.fab-menu [data-k="note"]');
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.waitForTimeout(600);
  await page.keyboard.insertText("段4.3 一つ目");
  await page.click(".sheet.is-note .js-close");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const plusEnd = await clipAt("end");
  const plusCard = await cardBox(firstSel);
  t.check("＋から書いたノートは、閉じると先頭にできたカードへ縮む", near(plusEnd, plusCard) && plusCard.hidden, JSON.stringify({ plusEnd, plusCard }));
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note"), null, { timeout: 3000 });
  t.check("縮み終えたらカードが見える", !(await cardBox(firstSel)).hidden);

  /* 二番目のカードを押す → そのカードの箱から膨らむ。 */
  const second = ".notes-list .note-row:nth-child(2)";
  const sc = await cardBox(second);
  await page.evaluate((sel) => document.querySelector(`${sel} .js-open`).click(), second);
  const growStart = await clipAt("start");
  const growing = await cardBox(second);
  t.check("押したカードの箱から膨らむ", near(growStart, sc), JSON.stringify({ growStart, sc }));
  t.check("膨らむあいだ、元のカードは隠れている", growing.hidden);
  t.check("紙の中身は、膨らむあとから現れる", await page.$eval(".sheet.is-note .sheet-body", (b) => b.getAnimations().length > 0));
  await page.waitForTimeout(700);
  t.check("膨らみ終えたら窓は紙いっぱい・カードは戻る", await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note");
    return !s.getAnimations().length && getComputedStyle(s).clipPath === "none" && getComputedStyle(s).opacity === "1" && s.style.transition === "";
  }) && !(await cardBox(second)).hidden);

  /* 直す → 先頭へ移ったカードへ縮む（行き先は毎フレーム探し直す）。 */
  await page.click(".sheet.is-note .js-view");
  await page.keyboard.insertText("直した");
  await page.click(".sheet.is-note .js-close");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const backEnd = await clipAt("end");
  const top1 = await cardBox(firstSel);
  t.check("直したノートは、先頭へ移ったカードへ縮んで戻る", top1.id === sc.id && near(backEnd, top1), JSON.stringify({ backEnd, top1, was: sc }));
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note"), null, { timeout: 3000 });

  /* 本物の指で、持ち手を下へ払う。 */
  const cdp = await ctx.newCDPSession(page);
  const pts = (x, y) => [{ x, y, radiusX: 8, radiusY: 8, force: 1 }];
  const drag = async (dist, steps, ms) => {
    const hb = await page.locator(".sheet.is-note .sheet-handle").boundingBox();
    const x = hb.x + hb.width / 2, y = hb.y + hb.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(x, y) });
    for (let i = 1; i <= steps; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(x, y + (dist * i) / steps) });
      await page.waitForTimeout(ms);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const tc = await cardBox(firstSel);
  await page.evaluate((sel) => document.querySelector(`${sel} .js-open`).click(), firstSel);
  await page.waitForTimeout(700);
  await drag(30, 6, 40);
  await page.waitForTimeout(500);
  t.check("持ち手を少しだけ下げて離すと、戻る", await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note.is-open");
    return !!s && Math.abs(s.getBoundingClientRect().top - 8) < 1;
  }));
  await drag(260, 10, 16);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const swipeEnd = await clipAt("end");
  t.check("持ち手を下へ払うと、払った場所からカードへ縮んで閉じる", near(swipeEnd, tc), JSON.stringify({ swipeEnd, tc }));
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note"), null, { timeout: 3000 });
  t.check("払って閉じたあと、カードは見えている", !(await cardBox(firstSel)).hidden);

  /* 動きを減らす設定では動かさない。 */
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate((sel) => document.querySelector(`${sel} .js-open`).click(), firstSel);
  t.check("動きを減らす設定では、膨らまない", await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note");
    return !s.getAnimations().some((x) => x.effect.getKeyframes().some((k) => /scale\(/.test(k.transform || "")))
      && !document.querySelector(".notes-list .note-row[style*='hidden']");
  }));
  await page.waitForTimeout(400);
  await page.click(".sheet.is-note .js-close");
  t.check("動きを減らす設定では、縮まない", await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-note");
    return !s || !s.getAnimations().some((x) => x.effect.getKeyframes().some((k) => /scale\(/.test(k.transform || "")));
  }));
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note"), null, { timeout: 3000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });

  /* ---- リンク（段4の一部）：読む姿は字だけ・押すと開く・押した字にカーソル・題と冒頭は印を外す ---- */
  const lk = await page.evaluate(() => {
    const F = KN.noteFormat;
    const line = "前の字[リンク先](note:abc)後ろ目";
    return {
      at: [F.sourceAt(line, 9), F.sourceAt(line, 4), F.sourceAt("**太**[a](https://e.com/x)b", 2)].join(),
      plain: F.plain("- [題](note:x) と **太** と ![絵](https://e.com/p.png)"),
      search: F.searchable("[題](note:n-zzz) と [外](https://e.com/q)"),
    };
  });
  t.check("リンク：押した字の位置（印を外した数え方 → 本文の位置）", lk.at === "21,5,7", lk.at);
  t.check("リンク：題と冒頭は字だけ（画像の形は字のまま）", lk.plain === "題 と 太 と ![絵](https://e.com/p.png)", lk.plain);
  t.check("リンク：探すときは中のノートの id を拾わない（外の先は探せる）", lk.search === "題 と [外](https://e.com/q)", lk.search);
  const target = await page.evaluate(() => { const n = KN.notes.draft(); n.title = "リンクの先"; n.body = "先の本文"; KN.notes.put(n); return n.id; });
  const src = await page.evaluate((id) => {
    const n = KN.notes.draft();
    n.title = "リンクの元";
    n.body = `前の字[リンク先](note:${id})後ろ目\n[外の頁](https://example.com/a)\n[消えた](note:n-none)`;
    KN.notes.put(n);
    return n.id;
  }, target);
  await page.evaluate((id) => KN.screens.notes.open(id), src);
  await page.waitForSelector(".sheet.is-note.is-open .nv-link");
  const links = await page.$$eval(".sheet.is-note.is-open .nv-link", (r) => r.map((e) => ({ t: e.textContent, note: e.dataset.note || "", href: e.getAttribute("href") || "", tg: e.target })));
  t.check("リンク：読む姿は字だけ（中は data-note、外は新しい窓）", links.length === 3 && links[0].t === "リンク先" && links[0].note === target
    && links[1].href === "https://example.com/a" && links[1].tg === "_blank" && !links[0].href
    && !(await page.$eval(".sheet.is-note.is-open .note-view", (e) => e.textContent.includes("note:"))), JSON.stringify(links));
  await page.click('.sheet.is-note.is-open .nv-link:has-text("リンク先")');
  await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 2);
  t.check("リンク：中のノートは紙を重ねて開く（書く欄へは入らない）", (await page.$$eval(".sheet.is-note.is-open .js-title", (r) => r.map((e) => e.value))).join() === "リンクの元,リンクの先"
    && !(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("note-body-in"))));
  /* N1：開いた先の足もとに「ここへのリンク」（本文から引く）。 */
  const backs = await page.$$eval(".sheet.is-note.is-open", (r) => [...r.pop().querySelectorAll(".js-back .note-row .note-t")].map((e) => e.textContent));
  t.check("ここへのリンク：先の紙の足もとに元のノート", backs.join() === "リンクの元", JSON.stringify(backs));
  await page.locator(".sheet.is-note.is-open .js-close").last().click();
  await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 1);
  t.check("ここへのリンク：リンクの無いノートには出ない", await page.$eval(".sheet.is-note.is-open .js-back", (e) => !e.children.length));
  await page.click('.sheet.is-note.is-open .nv-link:has-text("消えた")');
  await page.waitForTimeout(300);
  t.check("リンク：見つからないノートは紙を開かない", (await page.$$eval(".sheet.is-note.is-open", (r) => r.length)) === 1);
  /* 字のまま書いた URL・メールも、読む姿で押せば開く（純正のメモと同じ）。本文は変えない。 */
  {
    const body = "前 https://example.com/a_(b)、次 a@example.com。\n普通の行";
    await page.evaluate((b) => { window.__go = []; window.__open = window.open; window.open = (u) => { window.__go.push(u); return null; }; const n = KN.notes.draft(); n.title = "字のままの先"; n.body = b; KN.notes.put(n); window.__bare = n.id; KN.screens.notes.open(n.id); }, body);
    await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 2); await page.waitForTimeout(600);
    const at = (x) => page.evaluate((x) => { const w = document.createTreeWalker([...document.querySelectorAll(".sheet.is-note.is-open .note-view:not([hidden])")].pop(), NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(x); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + x.length); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, (b.top + b.bottom) / 2]; } return null; }, x);
    const writing = () => page.evaluate(() => document.activeElement.classList.contains("note-body-in"));
    await page.mouse.click(...await at("example.com/a")); await page.waitForTimeout(200);
    const went = [await page.evaluate(() => window.__go.join()), await writing()].join(" ");
    await page.mouse.click(...await at("普通")); await page.waitForTimeout(400);
    const wrote = await writing();
    t.check("字のままの URL：押すと開き（書く欄へは入らない）、ほかの字を押せば書く", went === "https://example.com/a_(b) false" && wrote && await page.evaluate(() => KN.notes.get(window.__bare).body) === body, JSON.stringify([went, wrote]));
    const cut = await page.evaluate(() => KN.noteFormat.bares("(https://example.com/x). a@example.com、http://e.com/?q=1&r=2#s！ https://").map((x) => x.href).join(" "));
    t.check("字のままの URL・メールの切れ目（句読点・開きの無いかっこは外）", cut === "https://example.com/x mailto:a@example.com http://e.com/?q=1&r=2#s", cut);
    await page.evaluate(() => { window.open = window.__open; });
    await page.locator(".sheet.is-note.is-open .js-close").last().click();
    await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 1);
  }
  /* 字のまま書いた電話番号は、読む姿で下線が付いて押せる。日付・郵便番号・URL の中は拾わない。本文は変えない。 */
  {
    const got = await page.evaluate(() => KN.noteFormat.tels("電話03-1234-5678、09012345678。TEL:0120-123-456 +81 90-1234-5678／2026-12-25 〒100-0001 a09012345678 090123456789 https://e.com/0312345678 ¥0.0312345678").map((x) => x.href).join(" "));
    t.check("電話番号の拾い方", got === "tel:0312345678 tel:09012345678 tel:0120123456 tel:+819012345678", got);
    const body = "連絡 03-1234-5678 と **090-1234-5678**\n普通の行";
    await page.evaluate((b) => { const n = KN.notes.draft(); n.title = "番号"; n.body = b; KN.notes.put(n); window.__tel = n.id; KN.screens.notes.open(n.id); }, body);
    await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 2); await page.waitForTimeout(600);
    const links = await page.evaluate(() => [...[...document.querySelectorAll(".sheet.is-note.is-open .note-view:not([hidden])")].pop().querySelectorAll("a.nv-link")]
      .map((a) => [a.getAttribute("href"), a.textContent, getComputedStyle(a).textDecorationLine].join()));
    t.check("読む姿の電話番号は下線の付いた tel: の口（太字の中も）",
      links.join(" ") === "tel:0312345678,03-1234-5678,underline tel:09012345678,090-1234-5678,underline", JSON.stringify(links));
    await page.evaluate(() => { window.__hit = ""; document.addEventListener("click", (e) => { const a = e.target.closest('a[href^="tel:"]'); if (a) { window.__hit = a.getAttribute("href"); e.preventDefault(); } }, { capture: true, once: true }); });
    await page.locator('.sheet.is-note.is-open a[href="tel:0312345678"]').last().click();
    await page.waitForTimeout(300);
    t.check("電話番号を押しても書く欄へは入らない・本文は変わらない", await page.evaluate((b) => window.__hit === "tel:0312345678"
      && !document.activeElement.classList.contains("note-body-in") && KN.notes.get(window.__tel).body === b, body));
    await page.locator(".sheet.is-note.is-open .js-close").last().click();
    await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 1);
  }
  {
    const eyeAt = await page.evaluate(() => {
      const root = document.querySelector(".sheet.is-note.is-open .note-view");
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.nodeValue.indexOf("目");
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i); r.setEnd(n, i + 1);
        const b = r.getBoundingClientRect();
        return { x: b.left + 1, y: (b.top + b.bottom) / 2 };
      }
      return null;
    });
    await page.mouse.click(eyeAt.x, eyeAt.y);
  }
  await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains("note-body-in"));
  const lf = await field();
  t.check("リンクのある行でも、押した字のところにカーソル", lf.s === lf.v.indexOf("目"), `${lf.s} / ${lf.v.indexOf("目")}`);
  /* N1：印で書くときも「[[」で選ぶ紙（自分は並ばない）→ [題](note:id)、カーソルはその後ろで書く欄へ戻る。 */
  const pickSel = '.sheet.is-open[aria-label="リンク先を選択"]';
  await page.keyboard.type("[[");
  await page.waitForSelector(`${pickSel} .note-ver`, { timeout: 3000 });
  const listed = await page.$$eval(`${pickSel} .note-ver`, (r) => r.map((e) => e.dataset.id));
  await page.click(`${pickSel} .note-ver[data-id="${target}"]`);
  await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains("note-body-in"), null, { timeout: 3000 });
  const lkf = await field();
  const want = `後ろ[リンクの先](note:${target})`;   // カーソルは押した「目」の前
  t.check("リンクを書く：「[[」→ 題で選ぶ → [題](note:id)・自分は並ばない", lkf.v.includes(want) && lkf.s === lkf.v.indexOf(want) + want.length && !listed.includes(src) && listed.includes(target),
    JSON.stringify({ v: lkf.v.slice(0, 80), s: lkf.s, self: listed.includes(src) }));
  /* 道具の帯の鎖：選んだ字はそのまま見せる字に。 */
  await page.evaluate(() => { const e = document.querySelector(".sheet.is-note .js-text"); const i = e.value.indexOf("前の字"); e.setSelectionRange(i, i + 3); });
  await tool("link");
  await page.waitForSelector(`${pickSel} .note-ver`, { timeout: 3000 });
  await page.click(`${pickSel} .note-ver[data-id="${target}"]`);
  await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains("note-body-in"), null, { timeout: 3000 });
  t.check("リンクを書く：道具の帯の鎖・選んだ字が見せる字", (await field()).v.startsWith(`[前の字](note:${target})[リンク先]`), (await field()).v.slice(0, 60));
  await closeSheet();

  /* N3：マーカー「==字==」。読む姿は <mark>（山吹の淡い面）・書くときの写しも面だけ・題や冒頭は字だけ・往復しない形は拾わない。 */
  const hl = await page.evaluate(() => {
    const F = KN.noteFormat;
    const box = document.createElement("div");
    F.render("前==大事==後\n- ==点==\na == b ==\n======\n**==重ね==**", box);
    const ink = document.createElement("div");
    F.ink("x==印==y", ink);
    return { marks: [...box.querySelectorAll("mark.nv-m")].map((e) => e.textContent).join(), plain: F.plain("前==大事==後"),
      src: F.sourceAt("前==大事==後", 2), ink: [...ink.querySelectorAll(".nh-hl")].map((e) => e.textContent).join(), inkText: ink.textContent };
  });
  t.check("マーカー：==字== は <mark>・「a == b ==」「======」は字のまま・太字と重なれば太字", hl.marks === "大事,点", JSON.stringify(hl));
  t.check("マーカー：印を外した字・押した字の位置・書くときの写しは字を足し引きしない", hl.plain === "前大事後" && hl.src === 4 && hl.ink === "印" && hl.inkText === "x==印==y", JSON.stringify(hl));
  await page.evaluate((id) => KN.screens.notes.open(id), target);
  await page.waitForSelector(".sheet.is-note.is-open");
  await page.click(".sheet.is-note .nv-p");
  await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains("note-body-in"));
  await page.keyboard.press("Control+End");
  await page.keyboard.type("と==黄色==");
  await page.evaluate(() => document.querySelector(".sheet.is-note .js-text").blur());
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note .note-view").hidden);
  const mkv = await page.$eval(".sheet.is-note .note-view", (v) => { const m = v.querySelector("mark.nv-m"); return m && { t: m.textContent, bg: getComputedStyle(m).backgroundColor, c: getComputedStyle(m).color === getComputedStyle(v).color }; });
  t.check("マーカー：打って閉じると読む姿は山吹の面（字の色は変えない）", !!mkv && mkv.t === "黄色" && mkv.bg !== "rgba(0, 0, 0, 0)" && mkv.c, JSON.stringify(mkv));
  await closeSheet();

  /* N5：⋯ の「写して新しく」——題・本文・冊・タグを写した新しいノートを重ねて開く。★は写さない・元はそのまま。 */
  {
    const before = await page.evaluate(() => KN.notes.list().length);
    const orig = await page.evaluate((id) => { const n = KN.notes.get(id); return JSON.stringify([n.title, n.body, n.updatedAt]); }, src);
    await page.evaluate((id) => { KN.notes.setFav(id, true); KN.screens.notes.open(id); }, src);
    await page.waitForSelector(".sheet.is-note.is-open");
    await page.click(".sheet.is-note .js-note-more");
    await page.waitForSelector(".note-pop.is-open");
    await page.click('.note-pop-item:has-text("複製")');
    await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 2, null, { timeout: 3000 });
    const cp = await page.evaluate((id) => {
      const o = KN.notes.get(id);
      const c = KN.notes.list().find((n) => n.id !== id && n.title === o.title);
      return c && { same: c.body === o.body && c.notebook === o.notebook && c.tags.join() === o.tags.join(), fav: c.fav, n: KN.notes.list().length,
        top: [...document.querySelectorAll(".sheet.is-note.is-open .js-title")].pop().value };
    }, src);
    t.check("写して新しく：同じ中身の新しいノートを重ねて開く・★は写さない", !!cp && cp.same && !cp.fav && cp.n === before + 1 && cp.top === "リンクの元", JSON.stringify(cp));
    await page.locator(".sheet.is-note.is-open .js-close").last().click();
    await page.waitForFunction(() => document.querySelectorAll(".sheet.is-note.is-open").length === 1);
    await closeSheet();
    t.check("写して新しく：元の本文と更新日はそのまま", (await page.evaluate((id) => { const n = KN.notes.get(id); return JSON.stringify([n.title, n.body, n.updatedAt]); }, src)) === orig);
  }

  /* N4：ホームに一枚——去年の今ごろ直したノート、無ければ長く開いていない★。数も促しも出さない・開いた★は端末だけに覚える。 */
  {
    const ago = new Date(); ago.setFullYear(ago.getFullYear() - 1); ago.setDate(ago.getDate() + 2);
    const old = new Date(Date.now() - 200 * 864e5).toISOString();
    await page.evaluate(([a, o]) => KN.notes.addMany([
      { id: "n-meet-year", title: "一年前の紙", body: "去年", notebook: "", tags: [], fav: false, createdAt: a, updatedAt: a, deletedAt: null },
      { id: "n-meet-fav", title: "しまった★", body: "星", notebook: "", tags: [], fav: true, createdAt: o, updatedAt: o, deletedAt: null },
    ]).then(() => KN.notes.flush()), [ago.toISOString(), old]);
    const meet = () => page.evaluate(() => {
      KN.screens.notes.again() || KN.screens.notes.render();
      const s = [...document.querySelectorAll("#screen-notes .notes-sec")].find((x) => /去年の今ごろ|しばらく開いていないノート/.test(x.textContent));
      const card = s && s.nextElementSibling;
      return s ? { label: s.textContent.trim(), ids: [...card.querySelectorAll(".note-row")].map((r) => r.dataset.id) } : null;
    });
    const m1 = await meet();
    t.check("N4：去年の今ごろ直したノートを一枚（数は出さない）", !!m1 && m1.label === "去年の今ごろ" && m1.ids.join() === "n-meet-year" && !/\d/.test(m1.label), JSON.stringify(m1));
    t.check("N4：組み直しても同じ一枚", JSON.stringify(await meet()) === JSON.stringify(m1));
    await page.evaluate(() => KN.notes.remove("n-meet-year"));
    const m2 = await meet();
    t.check("N4：無ければ長く開いていない★", !!m2 && m2.label === "しばらく開いていないノート" && m2.ids.join() === "n-meet-fav", JSON.stringify(m2));
    await page.evaluate(() => KN.screens.notes.open("n-meet-fav"));
    await page.waitForSelector(".sheet.is-note.is-open");
    await closeSheet();
    const seen = await page.evaluate(() => JSON.parse(localStorage.getItem("kn-note-seen") || "{}"));
    t.check("N4：開いた★はもう出ない（開いた時刻は端末だけ。★のものだけ覚える）", (await meet()) === null && !!seen["n-meet-fav"]
      && (await page.evaluate((ks) => ks.every((k) => KN.notes.get(k).fav), Object.keys(seen)))
      && (await page.evaluate(() => KN.notes.get("n-meet-fav").updatedAt)) === old, JSON.stringify(seen));
  }

  /* 意3：見出し・箇条書きの隣の空行は低く（段落→見出しの字 30px 以下）／電話の紙は左右と底まで／iPad 縦の紙の背は窓の 9割以上 */
  {
    const at = new Date().toISOString();
    await page.evaluate((a) => KN.notes.addMany([{ id: "n-i3", title: "意3", body: "段落。\n\n## 見出し\n\n- 一\n\n段落。\n\n## 二\n\n## 三", notebook: "", tags: [], fav: false, createdAt: a, updatedAt: a, deletedAt: null }]).then(() => KN.notes.flush()), at);
    const look = async () => {
      await page.evaluate(() => KN.screens.notes.open("n-i3"));
      await page.waitForSelector(".sheet.is-note.is-open .note-view .nv-h");
      await page.waitForTimeout(700);
      const r = await page.evaluate(() => {
        const s = document.querySelector(".sheet.is-note.is-open"), b = s.getBoundingClientRect(), v = s.querySelector(".note-view");
        const toc = s.querySelector(".note-toc-in");
        return { x: b.x, w: b.width, h: b.height, bottom: b.bottom, win: [innerWidth, innerHeight],
          gap: v.querySelector(".nv-h").getBoundingClientRect().top - v.querySelector(".nv-p").getBoundingClientRect().bottom, /* 行の器で。字の器は端末の字で 2px 動く */
          cover: s.querySelector(".js-cover").getBoundingClientRect().height,
          toc: getComputedStyle(toc).display === "none" ? 0 : toc.children.length };
      });
      /* ⑤ 書く姿の道具の帯：的は 40px 以上、入らなければ横へ送る。 */
      await page.click(".sheet.is-note.is-open .note-view .nv-p");
      await page.waitForSelector(".sheet.is-note.is-open.is-writing .note-tools", { state: "visible" });
      r.tools = await page.evaluate(() => {
        const bar = document.querySelector(".sheet.is-note.is-open .note-tools");
        const bs = [...bar.querySelectorAll(".note-tool:not([hidden])")].map((e) => e.getBoundingClientRect());
        return { n: bs.length, big: bs.filter((e) => e.width >= 40 && e.height >= 40).length, slides: bar.scrollWidth > bar.clientWidth };
      });
      await closeSheet();
      return r;
    };
    const ph = await look();
    t.check("意3：段落→見出しの空き 30px 以下", ph.gap <= 30, JSON.stringify(ph));
    t.check("意3：電話の紙は左右と底の端まで", ph.x === 0 && ph.w === ph.win[0] && Math.abs(ph.bottom - ph.win[1]) < 1, JSON.stringify(ph));
    t.check("意3：画像の無いノートに口絵は無い・電話に右の見出しは無い", ph.cover === 0 && ph.toc === 0, JSON.stringify(ph));
    t.check("意3：道具の帯は 40px 以上・電話では横へ送る", ph.tools.n >= 12 && ph.tools.big === ph.tools.n && ph.tools.slides, JSON.stringify(ph.tools));
    await page.setViewportSize({ width: 820, height: 1180 });
    const pad = await look();
    t.check("意3：iPad 縦の紙の背は窓の 9割以上・幅は読む列のまま", pad.h >= pad.win[1] * 0.9 && pad.w < pad.win[0], JSON.stringify(pad));
    t.check("意3：iPad 縦は帯が送らずに入る（40px 以上）", pad.tools.big === pad.tools.n && !pad.tools.slides, JSON.stringify(pad.tools));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(300);
    const desk = await look();
    t.check("意3：広い幅は右の余白に見出し（「⋯」の目次と同じ三つ）", desk.toc === 3, JSON.stringify(desk));
    await page.setViewportSize({ width: 393, height: 852 });
  }

  t.check("localStorage は変わらない", (await page.evaluate(() => (localStorage.getItem("kaimono-note-v2") || "").length)) === lsBefore);
  t.check("ページのエラーが無い", !errors.length, errors.join(" | "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
