/* 余白の物差し（docs/redesign.md「格子」）。左右の余白は --gut の 20px の一種類、字の頭は --gut ＋ --col ＝ 72px、
   区切りの線は右の端まで抜ける。箱・影・札の間は持たない。
   - 電話（393）：どの席も、字の左の端は 20px・行の題は 72px・行の線は右の端まで。今日の升は紙の端まで敷き、字は升の縁から 12px（いっぱいの升の絵は 20px）。
   - 広い幅（820・1032・1440・1920）：左の端は一本。頭の数字・面の名・中身が、どの面でも紙の端から 20px の縦にそろう
     （寄せない。余りは右に空ける：--pad-r・--pad-one）。横に流れない。
   - 設定の右の一枚（1024px〜は二面）：見出しの字の左の余白と、値の字の右の余白がそろう。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/gutters.js */
const { open, checker, toShop } = require("./lib");

const near = (a, b, n = 1) => Math.abs(a - b) <= n;
/** 見えている字の左右の端（席の左の端から・右の端まで）と、箱を持っている要素。 */
const measure = ([sel, root, skip]) => {
  const rr = document.querySelector(root).getBoundingClientRect(), L = [], R = [], boxed = [];
  for (const e of document.querySelectorAll(sel)) {
    if (!e.getClientRects().length) continue;
    const cs = getComputedStyle(e);
    if (cs.boxShadow !== "none" || cs.borderLeftStyle !== "none" && parseFloat(cs.borderLeftWidth)) boxed.push(e.className);
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (!n.data.trim() || skip && n.parentElement.closest(skip)) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      for (const b of g.getClientRects()) if (b.width > 1 && b.height > 1 && b.right > rr.left && b.left < rr.right) { L.push(b.left - rr.left); R.push(rr.right - b.right); }
    }
  }
  return { l: Math.round(Math.min(...L)), r: Math.round(Math.min(...R)), n: L.length, boxed: [...new Set(boxed)].slice(0, 4), wide: document.documentElement.scrollWidth - innerWidth };
};

(async () => {
  const t = checker("gutters");
  const { browser, page, errors } = await open({ viewport: { width: 393, height: 852 } });
  await page.evaluate(async () => {
    const S = KN.store, a = S.addStore("スーパー");
    ["牛乳", "卵"].forEach((name) => { const p = S.addProduct({ name }); if (p) { S.addItem(p.id); S.addPrice(p.id, { storeId: a.id, price: 100, amount: 1, date: KN.util.todayKey() }); } });
    S.addWeight({ day: KN.util.todayKey(), time: "07:00", kg: 60 });
    S.addTodo({ title: "電球を替える", due: KN.util.todayKey(), time: "20:00", minutes: 60 });
    ["本を返す", "切手を買う", "写真の整理"].forEach((title) => S.addTodo({ title, due: KN.util.todayKey() }));
    const at = (n) => new Date(Date.now() - n * 3600e3).toISOString();
    await KN.notes.addMany(["一", "二", "三", "四", "五", "六", "七"].map((title, i) => ({ id: `n-g${i}`, title, body: "本文", notebook: "private",
      tags: [], fav: false, createdAt: at(i), updatedAt: at(i), deletedAt: null })));
  });
  const seat = async (s) => { await (s === "list" ? toShop(page) : page.click(`.tab-${s}`)); await page.waitForTimeout(500); };
  const M = (sel, root = ".screen.is-active") => page.evaluate(measure, [sel, root, ".tl-tile, .tl-free"]);
  const lefts = (sel) => page.evaluate((q) => [...new Set([...document.querySelectorAll(".screen.is-active " + q)].filter((e) => e.getClientRects().length).map((e) => {
    const g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().left); }))], sel);
  const rule = (sel) => page.evaluate((q) => [...document.querySelectorAll(".screen.is-active " + q)].filter((e) => e.getClientRects().length).map((e) => Math.round(innerWidth - e.getBoundingClientRect().right)), sel);

  /* 1. 電話 */
  for (const [s, name, title, row] of [["diet", "からだ", null, ".js-day-card > .card"], ["list", "買うもの", ".item-name", ".cat-group"], ["notes", "ノート", ".nt-bks .nt-bk b", null], ["todo", "今日", null, null]]) {
    await seat(s);
    const m = await M(".js-body, .tl-sheet");
    t.check(`393 ${name}：字の左の端は 20px・横に流れない・影と縦の枠の箱は無い`, near(m.l, 20) && m.r >= 0 && m.wide <= 0 && !m.boxed.length, JSON.stringify(m));
    if (title) { const x = await lefts(title); t.check(`393 ${name}：行の題は一つの縦の線にそろう`, x.length === 1 && x[0] > 20, JSON.stringify(x)); }
    if (row) { const x = await rule(row); t.check(`393 ${name}：行の線は右の端まで`, x.length > 0 && x.every((v) => v === 0), JSON.stringify(x)); }
    /* 済ませる丸の当たりは画面の端まで（端を外して押すと、済まずに紙が開く）。幅は 56px より広く——店で続けて押す所。 */
    const wide = await page.evaluate(() => [...document.querySelectorAll(".screen.is-active :is(.item, .tl-item, .sc-row) > .check")].filter((e) => {
      const b = e.getBoundingClientRect(); return b.width && b.top > 200 && b.bottom < innerHeight - 100; }).map((e) => {
      const b = e.getBoundingClientRect(), y = b.top + b.height / 2, mine = (x) => { const h = document.elementFromPoint(x, y); return !!h && (h === e || e.contains(h)); };
      return mine(innerWidth - 3) && mine(b.left - 12); }));
    if (wide.length && s !== "todo") t.check(`393 ${name}：済ませる丸の当たりは右の端まで`, wide.every(Boolean), JSON.stringify(wide));
  }

  /* 時刻を過ぎると升の並びが変わる（一枚目と二枚目の間に別の板が入る）ので、隙間は同じ段でいちばん近い二枚で測る。 */
  /* 今日の升：板は紙の端から端まで、隙間は 2px。字は升の縁から 12px。「仕事」の字の右の縁は 20px。 */
  await seat("todo");
  const board = await page.evaluate(() => {
    const S = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), B = (e) => e.getBoundingClientRect(), W = innerWidth, list = B(S.querySelector(".tl-list")), work = document.createRange(); work.selectNodeContents(document.querySelector("#screen-todo .wk-work"));
    const small = [...S.querySelectorAll(".tl-tile")].filter((e) => B(e).width < W / 2), in12 = small.map((e) => Math.round(B(e.querySelector(".item-name")).left - B(e).left));
    return { l: Math.round(list.left), r: Math.round(W - list.right), n: small.length, in12: [...new Set(in12)].join(), gap: Math.min(...small.flatMap((a) => small.filter((b) => Math.abs(B(b).top - B(a).top) < 1 && B(b).left > B(a).left).map((b) => Math.round(B(b).left - B(a).right)))), all: small.length === S.querySelectorAll(".tl-tile").length, work: Math.round(W - work.getBoundingClientRect().right), cart: Math.round(W - B(document.querySelector("#screen-todo .wk-cart svg")).right) };
  });
  t.check("393 今日：板は端から端まで・隙間 2px・どれも同じ幅・字は升の縁から 12px・「仕事」とかごは右へ寄せ、かごの絵の右の縁は 20px", board.l === 0 && board.r === 0 && board.n >= 2 && board.in12 === "12" && board.gap === 2 && board.all && board.cart === 20 && board.work > 44, JSON.stringify(board));

  /* 2. 広い幅：左の端は一本（字は紙の端から 20px、線は右の端まで）。面を替えても動かない。 */
  const line = async (face, sels) => {
    await page.evaluate((f) => { const b = f && [...document.querySelectorAll(".screen.is-active .wk-faces .seg-btn")].find((e) => e.dataset.face === f); if (b) b.click(); }, face);
    await page.waitForTimeout(500);
    return page.evaluate((qs) => { const scr = document.querySelector(".screen.is-active"), x0 = scr.getBoundingClientRect().left;
      return qs.map((q) => { const e = [...scr.querySelectorAll(q)].find((n) => n.getClientRects().length); if (!e) return q;
        const g = document.createRange(); g.selectNodeContents(e); return Math.round(g.getBoundingClientRect().left - x0); }); }, sels);
  };
  for (const w of [820, 1032, 1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(500);
    for (const [s, name, box] of [["diet", "からだ", ".js-day-card"], ["todo", "今日", ".day-slide:not(.is-peek)"]]) {
      await seat(s);
      const b = await page.evaluate((q) => { const e = document.querySelector(".screen.is-active " + q), r = e.getBoundingClientRect(), p = e.closest(".screen").getBoundingClientRect(); return { l: Math.round(r.left - p.left), r: Math.round(p.right - r.right), wide: document.documentElement.scrollWidth - innerWidth }; }, box);
      t.check(`${w} ${name}：中身は左右同じだけ寄せる・横に流れない`, near(b.l, b.r, 2) && b.wide <= 0, JSON.stringify(b));
    }
    const at = {};
    await seat("todo");
    at.today = await line("today", [".wk-faces .seg-btn", ".tl-someday-head .tk-h"]);
    at.week = await line("week", [".wk-faces .seg-btn", ".wk-h"]);
    at.month = await line("month", [".wk-faces .seg-btn"]);
    await line("today", []);
    await seat("list"); at.list = await line("", [".shop-faces .seg-btn", ".shelf-head"]);
    await page.evaluate(() => KN.app.showScreen("prices")); at.prices = await line("", [".shop-faces .seg-btn", ".shelf-head"]);
    await seat("social"); at.social = await line("", [".sc-tab", ".sc-h"]);
    await seat("diet"); at.diet = await line("", [".hl-hero-v"]);
    const off = Object.entries(at).filter(([, v]) => v.some((x) => typeof x !== "number" || !near(x, 20, 2)));
    t.check(`${w}：左の端は一本（面の名も中身も紙の端から 20px）`, !off.length, JSON.stringify(at));
    if (w < 1280) continue;
    await page.keyboard.press(",");
    await page.waitForTimeout(900);
    await page.evaluate(() => KN.settingsParts.go("look"));
    await page.waitForFunction(() => document.querySelectorAll(".set-layer").length >= 2 && !document.querySelector(".set-layer.is-edge-lift"));
    await page.waitForTimeout(400);
    const s = await M(".set-layer:last-child .js-body", ".set-layer:last-child");
    t.check(`${w} 設定の右の一枚：二段に組まず、字の左右の余白がそろう`,
      !(await page.evaluate(() => document.querySelector(".set-layer:last-child.is-duo"))) && s.l >= 20 && near(s.l, s.r, 2), JSON.stringify(s));
    for (let i = 0; i < 2; i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(600); }
  }
  t.check("エラーなし", !errors.length, errors.join(" | "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
