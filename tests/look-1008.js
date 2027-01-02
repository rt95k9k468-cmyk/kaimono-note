/* 見た目の三つ（2026年12月22日の「日めくり」に合わせて書き直した。docs/look.md・docs/redesign.md）。

   - 数を読ませる所（体重の大きな数・買うものの値段）は同梱の詰まった数字（--font-num・--font-num-xl）。本文の書体を替えても数字は替わらない
   - 買うものは棚ごとの表：箱は持たず、頭に棚の名前と品数、行の間に細い罫（言葉の頭から右の端まで）
   - archive の「あの日」は地も角も持たない（年と本文だけ）。候の写真は字の後ろに敷かない
   - 長い一覧は、棚・月の見出しが上に残る（買うもの・価格・すべてのノート・記録。組が替われば入れ替わり、いちばん上では溶かさない）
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
    return { r: parseFloat(cs.borderTopLeftRadius), bg: cs.backgroundColor, head: h && h.textContent.trim(), rows: g.querySelectorAll(".item-wrap").length };
  }));
  t.check("棚は二つ（野菜・冷蔵）。箱（角・地の色）を持たない",
    shelf.length === 2 && shelf.every((g) => g.r === 0 && g.bg === "rgba(0, 0, 0, 0)"), JSON.stringify(shelf));
  t.check("棚の頭は名前だけ（品数は行が言う）", shelf.length === 2 && shelf[0].head === "野菜・くだもの" && shelf[1].head === "冷蔵・冷凍"
    && shelf.every((g) => g.rows > 0), JSON.stringify(shelf));
  t.check("二つ目の行から細い罫（言葉の頭から右の端まで）", await page.$eval("#screen-list .cat-group.is-run:nth-child(n) .item-wrap + .item-wrap", (w) => {
    const has = [w, ...w.querySelectorAll(".item")].map((e) => getComputedStyle(e)).find((cs) => /gradient/.test(cs.backgroundImage) || cs.borderTopWidth === "1px");
    return !!has;
  }));

  // 長い一覧：棚・月の見出しが上に残る
  await page.evaluate(async () => {
    const s = KN.store, L = s.social, me = L.add("people", { displayName: "試験の友人" }), shop = s.get().stores[0] || s.addStore("試験の店");
    for (let i = 0; i < 18; i++) { const p = s.addProduct({ name: `試験の品${i}`, categoryId: i < 9 ? "c-veg" : "c-cold" }); s.addItem(p.id || p); s.addPrice(p.id || p, { storeId: shop.id || shop, price: 100 + i }); }
    for (let i = 0; i < 24; i++) L.add("interactions", { date: i < 12 ? `2026-10-${String(i % 7 + 1).padStart(2, "0")}` : `2026-09-${String(i).padStart(2, "0")}`, type: "meet", summary: `試験の用${i}`, personIds: [me.id], planned: false });
    KN.app.ready("notes"); await KN.notes.ready();
    await KN.notes.addMany(Array.from({ length: 30 }, (_, i) => { const at = new Date(2026, i < 15 ? 9 : 8, i < 15 ? i % 7 + 1 : i, 9).toISOString(); return { id: `n-held${i}`, title: `試験の紙${i}`, body: "本文", createdAt: at, updatedAt: at }; }));
  });
  const held = async (screen, head, go) => {
    await page.evaluate((x) => KN.app.showScreen(x), screen); await page.waitForTimeout(400);
    if (go) { await page.evaluate(go); await page.waitForTimeout(500); }
    return page.evaluate(async ({ screen, head }) => {
      const hs = [...document.querySelectorAll(`#screen-${screen} ${head}`)], sc = KN.hits.scroller(hs[0]), bar = document.querySelector(`#screen-${screen} .wk-faces`);
      const top = bar ? bar.getBoundingClientRect().bottom : sc.getBoundingClientRect().top, rest = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
      const at = async (y) => { sc.scrollTop = y; await rest();
        const on = hs.filter((h) => { const r = h.getBoundingClientRect(); return r.top < top + 1 && r.bottom > top + 8; }).pop();
        if (!on) return null;
        const r = document.createRange(); r.selectNodeContents(on); const q = r.getBoundingClientRect(), b = on.getBoundingClientRect();
        return { t: on.textContent.trim().slice(0, 7), gap: Math.round(q.top - top), low: Math.round(b.bottom - top), melt: +getComputedStyle(on, "::after").opacity, mine: on.contains(document.elementFromPoint(b.left + 30, b.bottom - 6)) }; };
      const y2 = hs[1].getBoundingClientRect().top + sc.scrollTop - top, out = { n: hs.length, rest: await at(0), a: await at(y2 - 200), b: await at(y2 + 60) };
      /* 着いた行は、見出しの裏に入らない（scroll-padding。hits.js の bring も同じ余白を見る）。 */
      const row = hs[1].parentElement.querySelectorAll(".item-wrap, .product-wrap, .note-row, .sc-row")[1]; sc.scrollTop = sc.scrollHeight; await rest(); row.scrollIntoView({ block: "start" }); await rest();
      return { ...out, land: Math.round(row.getBoundingClientRect().top - top), wide: sc.scrollWidth - sc.clientWidth };
    }, { screen, head });
  };
  for (const [name, screen, head, go] of [["買うもの", "list", ".shelf-head"], ["価格", "prices", ".shelf-head"], ["すべてのノート", "notes", ".nt-month", () => document.querySelector("#screen-notes .js-all").click()],
    ["social の記録", "social", ".sc-wk-h.is-year", () => KN.screens.social.toFace("log")]]) {
    const h = await held(screen, head, go), ok = (x) => x && x.gap >= 10 && x.low <= 52 && x.melt === 1 && x.mine;
    t.check(`${name}：送っても見出しが上に残り、組が替われば入れ替わる。着いた行は隠さない`, h.n >= 2 && !(h.rest && h.rest.melt) && ok(h.a) && ok(h.b) && h.a.t !== h.b.t && h.land >= h.b.low && h.wide <= 0, JSON.stringify(h));
  }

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
