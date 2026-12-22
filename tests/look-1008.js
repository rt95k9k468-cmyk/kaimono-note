/* 見た目の三つ（2026年12月22日の「日めくり」に合わせて書き直した。docs/look.md・docs/redesign.md）。

   - 数を読ませる所（体重の大きな数・買うものの値段）は同梱の詰まった数字（--font-num・--font-num-xl）。本文の書体を替えても数字は替わらない
   - 買うものは棚ごとの表：箱は持たず、頭に棚の名前と品数、行の間に細い罫（言葉の頭から右の端まで）
   - archive の「あの日」は地も角も持たない（年と本文だけ）。候の写真は字の後ろに敷かない
   日記の本文は試験用の無難な字だけ。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/look-1008.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("look-1008");
  const { browser, page, errors } = await open({
    before: async (ctx, pg) => {
      await pg.clock.setFixedTime(new Date(2026, 9, 8, 10, 0));
      await ctx.addInitScript(() => {
        if (sessionStorage.getItem("__seeded")) return;
        sessionStorage.setItem("__seeded", "1");
        localStorage.setItem("kaimono-note-v2", JSON.stringify({
          schema: 2, settings: { theme: "light" },
          archive: { entries: [], days: [
            { date: "2024-10-08", memo: "試験の一行（その一）", createdAt: "2024-10-08" },
            { date: "2025-10-08", memo: "試験の一行（その二）", createdAt: "2025-10-08" },
          ] },
        }));
      });
    },
  });

  await page.evaluate(() => {
    const s = KN.store;
    [["試験の野菜", "c-veg"], ["試験の牛乳", "c-cold"], ["試験の卵", "c-cold"]].forEach(([name, categoryId]) => {
      const p = s.addProduct({ name, categoryId }); s.addItem(p.id || p);
    });
    s.addWeight({ day: "2026-10-08", time: "07:10", kg: 61.5 });
  });
  await page.waitForTimeout(400);

  // 買うもの：棚ごとの表
  await page.evaluate(() => KN.app.showScreen("list"));
  await page.waitForTimeout(500);
  const shelf = await page.$$eval("#screen-list .cat-group.is-run", (gs) => gs.map((g) => {
    const cs = getComputedStyle(g), h = g.querySelector(":scope > .shelf-head");
    /* 頭は 名前・品数（.shelf-n）。 */
    const n = h && h.querySelector(".shelf-n");
    return { r: parseFloat(cs.borderTopLeftRadius), bg: cs.backgroundColor, head: h && h.textContent.replace(n ? n.textContent : "", "").trim(), n: n && n.textContent, rows: g.querySelectorAll(".item-wrap").length };
  }));
  t.check("棚は二つ（野菜・冷蔵）。箱（角・地の色）を持たない",
    shelf.length === 2 && shelf.every((g) => g.r === 0 && g.bg === "rgba(0, 0, 0, 0)"), JSON.stringify(shelf));
  t.check("棚の頭に名前と品数", shelf.length === 2 && shelf[0].head === "野菜・くだもの" && shelf[1].head === "冷蔵・冷凍"
    && shelf.every((g) => g.n === String(g.rows)), JSON.stringify(shelf));
  t.check("二つ目の行から細い罫（言葉の頭から右の端まで）", await page.$eval("#screen-list .cat-group.is-run:nth-child(n) .item-wrap + .item-wrap", (w) => {
    const has = [w, ...w.querySelectorAll(".item")].map((e) => getComputedStyle(e)).find((cs) => /gradient/.test(cs.backgroundImage) || cs.borderTopWidth === "1px");
    return !!has;
  }));

  // health：体重の数は同梱の数字。題の月日は本文と同じ書体
  await page.evaluate(() => KN.app.showScreen("diet"));
  await page.waitForTimeout(500);
  const fam = () => page.evaluate(() => [".diet-hero-value b", ".topbar-title"].map((q) => {
    const el = document.querySelector(q); return el ? getComputedStyle(el).fontFamily : "";
  }));
  const f1 = await fam();
  t.check("体重の数は同梱の数字・題は本文と同じゴシック", /^"?KN Num/.test(f1[0]) && !/Mincho/.test(f1[1]), f1.join(" / "));
  await page.evaluate(() => document.documentElement.setAttribute("data-font", "mincho"));
  const f2 = await fam();
  t.check("明朝を選んでも、数字は同じ書体のまま", /^"?KN Num/.test(f2[0]) && /Mincho/.test(f2[1]), f2.join(" / "));
  await page.evaluate(() => document.documentElement.removeAttribute("data-font"));

  // archive：あの日は地も角も持たない
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(500);
  const glass = await page.$eval("#screen-archive .arc-then", (el) => {
    const cs = getComputedStyle(el);
    return { bf: cs.backdropFilter || cs.webkitBackdropFilter || "none", bg: cs.backgroundColor, r: parseFloat(cs.borderTopLeftRadius),
      sh: cs.boxShadow };
  });
  t.check("あの日は地・角・影を持たない（ぼかさない）",
    !/blur/.test(glass.bf) && glass.bg === "rgba(0, 0, 0, 0)" && glass.r === 0 && glass.sh === "none", JSON.stringify(glass));
  const photo = await page.waitForSelector("#screen-archive[data-season-img]", { timeout: 8000 }).then(() => true).catch(() => false);
  if (photo) {
    const where = await page.evaluate(() => ({
      sheet: getComputedStyle(document.querySelector("#screen-archive .tl-sheet.is-daily")).backgroundImage,
      then: getComputedStyle(document.querySelector("#screen-archive .arc-then")).backgroundImage,
      art: getComputedStyle(document.querySelector("#screen-archive .arc-season-art"), "::before").backgroundImage }));
    t.check("候の写真は名の下の一枚だけ（紙の地・あの日の後ろには敷かない）", where.sheet === "none" && !/url\(/.test(where.then) && /url\(/.test(where.art), JSON.stringify(where).slice(0, 200));
  } else t.check("候の写真が読めた", false);

  t.check("エラーが無い", errors.length === 0, errors.join("\n"));
  t.done();
  await browser.close();
})();
