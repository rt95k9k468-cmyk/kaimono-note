/* 最安の王冠は比べたときだけ（docs/log/design-review.md の Y8。2026年10月21日）。
   - 値段が一つの店だけの品物：買うものの行・価格の行と升に王冠は無く、店の名前だけ。紙の頭に「最安」と言わない
   - 二つの店に値段がある品物：安いほうの店に王冠。紙の頭は「最安 店 値段」
   F5（11月12日）：店で絞る札（S1）・鍵盤の税抜と率（S3）・前回との差とこれまでの最安（S4）も。
   点検14（11月25日）：価格の棒の店名は7字（ドラッグストア）まで切れない。
   - 足した値段の知らせ（12月16日）：［日付］で暦から昨日へ・元に戻すで今日へ
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/crown.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("crown");
  const { browser, page, errors } = await open();
  const ids = await page.evaluate(() => {
    const S = KN.store;
    const [a, b] = ["試しの店A", "試しの店B"].map((n) => S.addStore(n));
    const one = S.addProduct({ name: "食パン" });
    const two = S.addProduct({ name: "牛乳" });
    S.addPrice(one.id, { storeId: a.id, price: 158, amount: 1 });
    S.addPrice(two.id, { storeId: a.id, price: 215, amount: 1 });
    S.addPrice(two.id, { storeId: b.id, price: 198, amount: 1 });
    S.addItem(one.id); S.addItem(two.id);
    return { one: one.id, two: two.id };
  });
  /* 行・升の中の店の名前と王冠。名前で行を探す。 */
  const rows = (sel) => page.evaluate((sel) => [...document.querySelectorAll(`.screen.is-active ${sel}`)].map((r) => ({
    text: r.textContent.replace(/\s+/g, " ").trim(),
    crown: !!r.querySelector(".crown"),
  })), sel);
  const find = (list, name) => list.find((r) => r.text.includes(name));

  /* 買うものの升は店の名前を出さない（値段だけ）ので、行だけ見る。 */
  for (const [layout, screen, sel] of [["rows", "list", ".item"], ["rows", "prices", ".product"]]) {
    await page.evaluate((l) => KN.store.update((st) => { st.settings.layout = l; }), layout);
    await page.evaluate((id) => KN.app.showScreen(id), screen);
    await page.waitForTimeout(600);
    const list = await rows(sel);
    const one = find(list, "食パン"), two = find(list, "牛乳");
    t.check(`${layout}・${screen}：一つの店の品物に王冠が無い`, !!one && !one.crown && one.text.includes("試しの店A"), JSON.stringify(one));
    t.check(`${layout}・${screen}：二つの店の品物は安いほうに王冠`, !!two && two.crown && two.text.includes("試しの店B"), JSON.stringify(two));
  }
  /* 点検14：棒の店名の列は7字が入る（7em では「ドラッグス…」）。 */
  const cut = await page.evaluate(() => {
    const S = KN.store, st = S.addStore("ドラッグストア"), p = S.get().products.find((x) => x.name === "牛乳");
    S.addPrice(p.id, { storeId: st.id, price: 230, amount: 1 });
    return new Promise((r) => setTimeout(() => {
      const s = [...document.querySelectorAll("#screen-prices .pbar-s")].find((e) => e.textContent === "ドラッグストア");
      r(s ? { w: s.clientWidth, need: s.scrollWidth } : null);
    }, 500));
  });
  t.check("点検14：価格の棒の店名「ドラッグストア」は切れない", !!cut && cut.need <= cut.w, JSON.stringify(cut));
  /* 棒が 0 から伸びるのは面に入ったときだけ。書くたびに組み直しても、動くのは長さの変わった棒だけ。 */
  const grow = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms)), of = (n) => S.get().products.find((x) => x.name === n);
    const moving = async () => { await wait(60); return [...document.querySelectorAll("#screen-prices .pbar")].filter((b) => b.querySelector("i").getAnimations().length).map((b) => b.querySelector(".pbar-s").textContent).join(); };
    await wait(1600);     // 面に入った合図（.is-m-arrive）が切れてから
    S.addPrice(of("食パン").id, { storeId: of("食パン").prices[0].storeId, price: 160, amount: 1 });
    const other = await moving(); await wait(500);
    const m = of("牛乳"); S.addPrice(m.id, { storeId: S.currentPrices(m)[0].storeId, price: 150, amount: 1 });
    return { other, own: await moving() };
  });
  t.check("ほかの品の値段を書いても棒は伸び直さない・値段が変わった棒だけ動く", grow.other === "" && grow.own === "試しの店B", JSON.stringify(grow));
  const cap = async (id) => {
    await page.evaluate((id) => { KN.productSheet.open(id); }, id);
    await page.waitForTimeout(700);
    const c = await page.evaluate(() => {
      const s = [...document.querySelectorAll(".sheet.is-open")].pop();
      return {
        known: s && (s.querySelector(".pd-hero .js-cap") || {}).textContent || "",
        crowns: s ? s.querySelectorAll(".price-row .crown").length : -1,
        press: s && s.querySelector(".price-main") ? getComputedStyle(s.querySelector(".price-main")).transitionProperty : "",
      };
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(600);
    return c;
  };
  const c1 = await cap(ids.one);
  t.check("紙：一つの店なら「最安」と言わず、王冠も無い", !/最安/.test(c1.known) && /試しの店A/.test(c1.known) && c1.crowns === 0, JSON.stringify(c1));
  const c2 = await cap(ids.two);
  t.check("紙：二つの店なら「最安 試しの店B」と王冠が一つ", /^最安 試しの店B/.test(c2.known) && c2.crowns === 1, JSON.stringify(c2));
  /* 精読26：押すと縮むのは scale（:active）なので、滑らかにするのも scale。transform を移していて一拍で縮んでいた。 */
  t.check("値段の行を押した縮みは scale が移る", /\bscale\b/.test(c2.press), c2.press);

  /* ---- F5 の S1・S3・S4（docs/shopping.md「S1〜S4」） ---- */
  const wait = (ms) => page.waitForTimeout(ms);
  /* S3 税抜で打って税込で持つ：食パン（店A ¥158）の紙で、店B（まだ値段の無い店）に 100 を税抜で。率の札で 8%⇄10%。 */
  await page.evaluate((id) => { KN.productSheet.open(id); }, ids.one);
  await wait(700);
  const rate0 = await page.evaluate((id) => Math.round(KN.store.taxRate(KN.store.getProduct(id)) * 100), ids.one);
  /* 点検（11月26日）：紙は鍵盤と一緒に上がる。鍵盤の上がりの 15% の所で止めて、紙の下の縁と鍵盤の上の縁のあいだを測る
     （直す前は紙が一拍で鍵盤の上へ跳び、約100px 地と帯が透けた）。 */
  const rise = await page.evaluate(async () => {
    document.querySelector(".sheet.is-open .price-add .js-price").focus();
    await new Promise((r) => requestAnimationFrame(r));
    const pad = document.querySelector(".keypad");
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    const all = [...pad.getAnimations(), ...sh.getAnimations()];
    all.forEach((a) => { a.pause(); a.currentTime = KN.motion.ms("--m-reorder") * 0.15; });
    const gap = Math.round(pad.getBoundingClientRect().top - sh.getBoundingClientRect().bottom);
    all.forEach((a) => a.finish());
    return { gap, n: all.length };
  });
  t.check("点検：鍵盤が上がるあいだ、紙と鍵盤のあいだが透けない", rise.n >= 2 && rise.gap <= 1, JSON.stringify(rise));
  await page.click(".sheet.is-open .price-add .js-price");
  await wait(400);
  const key = (k) => page.locator(".keypad .js-grid .key", { hasText: new RegExp(`^${k}$`) }).click();
  for (const k of ["1", "0", "0"]) await key(k);
  const padKeys = await page.$$eval(".keypad .keypad-actions .key", (x) => x.map((e) => e.textContent.trim()));
  t.check("S3：鍵盤に「税抜」と率の札（前の 税+8%・税+10% は無い）", padKeys[0] === "税抜" && padKeys[1] === `${rate0}%` && !padKeys.some((k) => /\+\d+%/.test(k)), JSON.stringify(padKeys));
  /* 全角で打った式（パソコン・iPad の日本語入力）も同じ答え。前は「／」が消えて「980／2」が 9802 だった（11月26日の点検）。 */
  const wide = await page.evaluate(() => ["980／2", "１２８×３", "３９８－１２％", "１９８＋２５０", "１．５＊２", "980/2"].map((v) => KN.util.calc(v)));
  t.check("全角の式も同じ答え（／ × － ％ ＋ ． ＊）", JSON.stringify(wide) === JSON.stringify([490, 384, 350, 448, 3, 490]), JSON.stringify(wide));
  await page.click(".keypad .js-net");
  await wait(200);
  const out = () => page.$eval(".sheet.is-open .js-calc-out", (e) => e.textContent);
  const taxed = (r) => `税込 ¥${Math.floor(100 * (1 + r / 100))}`;
  const o1 = await out();
  t.check("S3：税抜を押すと読みは税込", o1.includes(taxed(rate0)), o1);
  t.check("S4：入れた値段が前回（店A ¥158）より安いと言う", /前回より ¥\d+ 安い/.test(o1), o1);
  await page.click(".keypad .js-rate");
  await wait(200);
  const rate1 = rate0 === 8 ? 10 : 8;
  const o2 = await out();
  t.check("S3：率の札で率が替わる", o2.includes(taxed(rate1)) && (await page.$eval(".keypad .js-rate", (e) => e.textContent.trim())) === `${rate1}%`, o2);
  /* RS の②④（11月12日）：鍵盤が出ているあいだ主のボタンは鍵盤の上に一つ——確定の札が「追加」で、一押しで足す。欄の横の 追加 は隠れる。 */
  const one = await page.evaluate(() => ({ ok: document.querySelector(".keypad .js-ok").textContent.trim(),
    side: !document.querySelector(".sheet.is-open .price-add .js-add").hidden }));
  t.check("鍵盤の主のボタンは「追加」、欄の横の追加は隠れる", one.ok === "追加" && !one.side, JSON.stringify(one));
  await page.click(".keypad .js-ok");
  await wait(600);
  const saved = await page.evaluate((id) => {
    const S = KN.store, p = S.getProduct(id), b = S.get().stores.find((x) => x.name === "試しの店B");
    const pr = S.priceAt(p, b.id);
    return { price: pr && pr.price, rate: Math.round(S.taxRate(p) * 100), keys: Object.keys(pr || {}).sort().join(",") };
  }, ids.one);
  t.check("S3：保存は税込の一つの数（記録の形は同じ）・品の率は直したほう", saved.price === Math.floor(100 * (1 + rate1 / 100))
    && saved.rate === rate1 && saved.keys === "amount,date,id,price,storeId", JSON.stringify(saved));
  /* 見た日が今日とは限らない（12月16日）：足した知らせの［日付］→ 暦で昨日へ、元に戻すで今日へ。 */
  const bDay = () => page.evaluate((id) => {
    const S = KN.store, b = S.get().stores.find((x) => x.name === "試しの店B");
    const pr = S.getProduct(id).prices.filter((x) => x.storeId === b.id).pop();
    return KN.util.dayKey(new Date(pr.date));
  }, ids.one);
  const today = await page.evaluate(() => KN.util.todayKey());
  const yest = await page.evaluate(() => KN.util.shiftDay(KN.util.todayKey(), -1));
  await page.locator(".toast .toast-action", { hasText: "日付" }).click();
  await wait(400);
  /* 月の頭なら昨日は前の月——‹ で戻してから押す。 */
  const pick = (k) => page.evaluate((k) => { const b = document.querySelector(`.pop-cal [data-day="${k}"]`); if (b) b.click(); return !!b; }, k);
  const onTop = await page.$eval(".pop-cal .js-next", (e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
  t.check("日付：知らせから開く暦は、開いている紙の上に出る", onTop);
  if (!(await pick(yest))) { await page.click(".pop-cal .js-prev"); await wait(200); await pick(yest); }
  await wait(400);
  const moved = await bDay();
  await page.locator(".toast .toast-action", { hasText: "元に戻す" }).click();
  await wait(300);
  t.check("日付：足した値段の日を昨日へ、元に戻すで今日へ", moved === yest && (await bDay()) === today, `${moved} → ${await bDay()}`);
  await page.keyboard.press("Escape");
  await wait(600);
  /* S4 底値の一言：いまの最安と同じ記録ならその行の中で言い（同じ数を二度書かない）、前にもっと安かったら終わりに一行（店・日）。 */
  await page.evaluate((id) => { KN.productSheet.open(id); }, ids.one);
  await wait(700);
  const lows = () => page.$$eval(".sheet.is-open .pd-low", (es) => es.map((e) => {
    const r = e.closest(".price-row");
    return { best: r.classList.contains("is-best"), text: r.textContent.replace(/\s+/g, " ") };
  }));
  const low = await lows();
  t.check("S4：いまがこれまでの最安値なら、その店の行の中で言う", low.length === 1 && low[0].best && low[0].text.includes("これまでの最安値")
    && low[0].text.includes(`¥${saved.price}`) && low[0].text.includes("試しの店B"), JSON.stringify(low));
  await page.evaluate((id) => {
    const S = KN.store, a = S.get().stores.find((x) => x.name === "試しの店A");
    S.update((s) => { s.products.find((x) => x.id === id).prices.unshift({ id: "low0", storeId: a.id, price: 88, amount: null, date: new Date(Date.now() - 40 * 864e5).toISOString() }); });
    KN.productSheet.open(id);
  }, ids.one);
  await wait(700);
  const was = await lows();
  t.check("S4：前にもっと安かったら、行の終わりに店と日", was.some((x) => !x.best && /これまでの最安値.*¥88.*試しの店A・\d+\/\d+/.test(x.text)), JSON.stringify(was));
  await page.keyboard.press("Escape");
  await wait(500);
  await page.evaluate((id) => { KN.store.update((s) => { const p = s.products.find((x) => x.id === id); p.prices = p.prices.filter((x) => x.id !== "low0"); }); }, ids.one);
  /* 店の札の帯は横にだけ送る（11月26日：当たりのはみ出しで縦にも動いていた）。 */
  const wrap = await page.$eval(".sheet.is-open .price-add .chip-wrap", (e) => ({ oy: getComputedStyle(e).overflowY, sh: e.scrollHeight, ch: e.clientHeight }));
  t.check("店の札の帯は縦に送れない", wrap.oy === "hidden" && wrap.sh <= wrap.ch, JSON.stringify(wrap));
  await page.keyboard.press("Escape");
  await wait(600);

  /* 値段の記録（11月26日）：畳んだ一行・店ごとに新しい順と前回との差。前の日の記録は詳細で直しても書き換えず、今日として足す。 */
  const old = await page.evaluate((id) => {
    const S = KN.store, a = S.get().stores.find((s) => s.name === "試しの店A");
    const rec = { id: KN.util.uid("pr"), storeId: a.id, price: 230, amount: null, date: new Date(Date.now() - 10 * 864e5).toISOString() };
    S.update((s) => { s.products.find((p) => p.id === id).prices.unshift(rec); });
    return rec.id;
  }, ids.two);
  await page.evaluate((id) => { KN.productSheet.open(id); }, ids.two);
  await wait(700);
  const hist = await page.evaluate((pid) => {
    const d = document.querySelector(".sheet.is-open .pd-hist");
    if (!d) return null;
    const closed = !d.open;
    d.open = true;
    const g = [...d.querySelectorAll(".pd-hist-st")].map((x) => x.textContent.replace(/\s+/g, " ").trim());
    return { closed, sum: d.querySelector("summary").textContent.trim(), g, n: KN.store.getProduct(pid).prices.length };
  }, ids.two);
  t.check("値段の記録：畳んだ一行に件数", !!hist && hist.closed && hist.sum === `価格の記録（${hist.n}件）`, JSON.stringify(hist));
  t.check("値段の記録：店ごとに新しい順と前回との差", !!hist && hist.g.some((x) => x.startsWith("試しの店A") && /¥215.*−¥15.*¥230/.test(x)), JSON.stringify(hist && hist.g));
  await page.keyboard.press("Escape");
  await wait(600);
  /* 店Aのいまの記録（¥215）を三日前にして、紙の店Aの行から詳細を開いて直す。 */
  const cur = await page.evaluate((pid) => {
    const S = KN.store, p = S.getProduct(pid), a = S.get().stores.find((s) => s.name === "試しの店A");
    const r = S.priceAt(p, a.id);
    S.update((s) => { s.products.find((x) => x.id === pid).prices.find((x) => x.id === r.id).date = new Date(Date.now() - 3 * 864e5).toISOString(); });
    return r.id;
  }, ids.two);
  await page.evaluate((id) => { KN.productSheet.open(id); }, ids.two);
  await wait(700);
  await page.locator(".sheet.is-open .price-row .js-open", { hasText: "試しの店A" }).click();
  await wait(700);
  await page.evaluate(() => {
    const i = [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(".js-price");
    i.value = "240"; i.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await wait(900);
  const after = await page.evaluate(([pid, prid, oid]) => {
    const p = KN.store.getProduct(pid);
    return { n: p.prices.length, cur: (p.prices.find((x) => x.id === prid) || {}).price, old: (p.prices.find((x) => x.id === oid) || {}).price, has240: p.prices.some((x) => x.price === 240) };
  }, [ids.two, cur, old]);
  t.check("詳細で前の日の値段を直すと、今日の記録として足す（前は残る）", after.n === hist.n + 1 && after.cur === 215 && after.old === 230 && after.has240, JSON.stringify(after));
  await page.keyboard.press("Escape");
  await wait(600);
  await page.keyboard.press("Escape");
  await wait(600);

  /* S1 店で絞る：紙の頭に すべて｜店…。店を押すと、その店が最安の品と値段の無い品だけ（数は旅ぜんぶのまま）。 */
  await page.evaluate(() => { const p = KN.store.addProduct({ name: "卵" }); KN.store.addItem(p.id); KN.app.showScreen("list"); });
  await wait(700);
  const names = () => page.$$eval("#screen-list .sh-main .item-wrap .item-name", (x) => x.map((e) => e.textContent.trim()).sort().join(","));
  const chips = await page.$$eval("#screen-list .shop-stores .chip", (x) => x.map((e) => e.textContent.trim()));
  t.check("S1：紙の頭に すべて｜店 の札", chips[0] === "すべて" && chips.includes("試しの店A") && chips.includes("試しの店B"), JSON.stringify(chips));
  /* 札の当たりは 44px（redesign 11節の W8）：上の貼りつく帯にも送る器の頭にも削られない。中心の縦の線を 1px ずつ引いて測る。 */
  const chipHit = await page.$eval("#screen-list .shop-stores .chip", (e) => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    let n = 1;
    for (const s of [-1, 1]) for (let d = 1; d < 30 && document.elementFromPoint(x, y + s * d)?.closest(".chip") === e; d++) n++;
    return n;
  });
  t.check("S1：店の札の当たりは 44px", chipHit >= 44, String(chipHit));
  const chip = async (l) => { await page.locator("#screen-list .shop-stores .chip", { hasText: l }).click(); await wait(500); };
  const left = () => page.$eval("#screen-list .wk-cart", (e) => e.dataset.n);   // かごの右肩の残りの品数
  const n0 = await left();
  await chip("試しの店A");
  const atA = await names();
  await chip("試しの店B");
  const atB = await names();
  const all3 = ["牛乳", "卵", "食パン"].sort().join(",");   // 食パンの最安は上の S3 で店B へ移った
  t.check("S1：店ごとに、その店が最安の品と値段の無い品だけ", atA === "卵" && atB === all3, `${atA} | ${atB}`);
  t.check("S1：絞っても品数は旅ぜんぶ", n0 === "3" && (await left()) === n0, n0);
  await chip("試しの店B");
  await chip("試しの店A");
  await chip("試しの店A");
  t.check("S1：同じ札をもう一度押すと すべて", (await names()) === all3
    && (await page.$eval("#screen-list .shop-stores .chip[aria-pressed=true]", (e) => e.textContent.trim())) === "すべて");
  /* 店で絞ったまま日を払って戻る（dayMoved）：前の日に店の札は出ず、戻ると札と一覧が合う（前は札が店Aのまま一覧は全部）。 */
  await chip("試しの店A");
  await page.evaluate(() => KN.head.shopGo(KN.util.shiftDay(KN.util.todayKey(), -1)));
  await wait(500);
  const pastChips = await page.$$eval("#screen-list .shop-stores .chip", (x) => x.length);
  await page.evaluate(() => KN.head.shopGo(KN.util.todayKey()));
  await wait(500);
  const backOn = await page.$eval("#screen-list .shop-stores .chip[aria-pressed=true]", (e) => e.textContent.trim());
  const backNames = await names();
  t.check("S1：絞ったまま日を払うと前の日に店の札は無く、戻ると札と一覧が合う", pastChips === 0
    && ((backOn === "すべて" && backNames === all3) || (backOn === "試しの店A" && backNames === "卵")), JSON.stringify([pastChips, backOn, backNames]));
  t.check("頁のエラーなし", !errors.length, errors.join(" | "));
  await browser.close();

  /* redesign 11節の案A（11月13日）：広い幅でも、鍵盤が出たら紙は鍵盤の上の空きへ、欄と読みは鍵盤より上。店六つで。 */
  for (const [w, h] of [[1440, 900], [820, 1180]]) {
    const o = await open({ viewport: { width: w, height: h } });
    const pid = await o.page.evaluate(() => {
      const S = KN.store, p = S.addProduct({ name: "試しの牛乳" });
      for (let i = 0; i < 6; i++) S.addPrice(p.id, { storeId: S.addStore("試しの店" + i).id, price: 150 + i * 7 });
      KN.app.showScreen("list");
      return p.id;
    });
    await o.page.waitForTimeout(500);
    await o.page.evaluate((id) => KN.productSheet.open(id), pid);
    await o.page.waitForTimeout(700);
    await o.page.click(".sheet.is-open .price-add .js-price");
    await o.page.locator(".keypad .js-grid .key", { hasText: /^1$/ }).click();
    await o.page.waitForTimeout(1000);
    const m = await o.page.evaluate(() => {
      const s = [...document.querySelectorAll(".sheet.is-open")].pop(), b = (e) => e.getBoundingClientRect();
      return { sheet: b(s).bottom, calc: b(s.querySelector(".js-calc")).bottom, field: b(s.querySelector(".js-price")).top, pad: b(document.querySelector(".keypad")).top };
    });
    t.check(`${w}px：鍵盤が出たら紙・欄・読みは鍵盤の上（案A）`, m.sheet <= m.pad + 1 && m.calc <= m.pad && m.field >= 0, JSON.stringify(m));
    await o.browser.close();
  }
  t.done();
})();
