/* 買った行を「今日買ったもの」の束へしまう（docs/roadmap-2.0.md の V17、docs/shopping.md）。
   - 束が開いているとき：✓した行は薄れて消えずに、束の中の席へ滑っていく
     （途中で一度も見えなくならない・束の中で動いている瞬間がある）
   - 束が閉じているとき：行が束の頭へ縮んで入り、数が一つ増える
   - 動きを減らす設定：その場で組み直す（買った印は付く）
   - S2（11月12日）：店で絞っているあいだ、丸を押した行に値段の欄が一拍だけ。打てば その店・今日の値段
   - 買った日時（12月16日）：知らせの［日時］で日・時・分。値段の日も一緒に動き、元に戻すで戻る。紙にも「買った」
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/shop-tuck.js */
const { open, checker, toShop } = require("./lib.js");

(async () => {
  const t = checker("shop-tuck");
  const { browser, page, errors } = await open();
  await page.evaluate(() => KN.store.loadSample());
  await page.waitForTimeout(300);
  await toShop(page);
  await page.waitForTimeout(900);

  /* いちばん上の、まだ買っていない行の id。 */
  const firstId = () => page.evaluate(() => {
    const w = document.querySelector("#screen-list .item-wrap:not(.day-bought .item-wrap)");
    return w ? w.dataset.flip : null;
  });
  /* その行を毎フレーム見張る：いちばん薄かった濃さ、束の中で動いていたか。 */
  const watch = (id) => page.evaluate((i) => {
    window.__tuck = { min: 1, moving: false, on: true };
    const tick = () => {
      if (!window.__tuck.on) return;
      const w = document.querySelector(`#screen-list .item-wrap[data-flip="${i}"]`);
      if (w) {
        const it = w.querySelector(".item");
        const op = Number(getComputedStyle(w).opacity) * (it ? Number(getComputedStyle(it).opacity) : 1);
        window.__tuck.min = Math.min(window.__tuck.min, op);
        if (w.closest(".day-bought") && getComputedStyle(w).transform !== "none") window.__tuck.moving = true;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, id);
  const stop = () => page.evaluate(() => { window.__tuck.on = false; return window.__tuck; });
  const checked = (id) => page.evaluate((i) => !!(KN.store.get().items.find((x) => x.id === i) || {}).checked, id);
  const tapCheck = (id) => page.click(`#screen-list .item-wrap[data-flip="${id}"] .check`);

  /* ---- 開いた束へ ---- */
  const a = await firstId();
  t.check("買っていない行がある", !!a);
  await watch(a);
  await tapCheck(a);
  await page.waitForTimeout(1800);
  const ra = await stop();
  t.check("開いた束：買った印が付く", await checked(a));
  t.check("開いた束：行は束の中にある", await page.evaluate((i) =>
    !!document.querySelector(`#screen-list .day-bought .item-wrap[data-flip="${i}"]`), a));
  t.check("開いた束：途中で薄れて消えない", ra.min >= 0.3, String(ra.min));
  t.check("開いた束：束の中の席へ滑っていく", ra.moving);

  /* ---- 閉じた束へ ---- */
  await page.click("#screen-list .day-bought-toggle");
  await page.waitForTimeout(400);
  t.check("束を閉じた", await page.evaluate(() =>
    document.querySelector("#screen-list .day-bought-toggle").getAttribute("aria-expanded") === "false"));
  const count = () => page.evaluate(() =>
    Number(document.querySelector("#screen-list .day-bought-toggle .cat-head-count").textContent));
  const before = await count();
  const b = await firstId();
  await tapCheck(b);
  /* 線を引き終わって（最長 620ms）縮み始めたところで、行が頭のほうへ動いている。 */
  const shrink = await page.waitForFunction((i) => {
    const w = document.querySelector(`#screen-list .item-wrap[data-flip="${i}"]`);
    if (!w) return null;
    const an = w.getAnimations().find((x) => x.playState === "running");
    if (!an) return null;
    const head = document.querySelector("#screen-list .day-bought-toggle").getBoundingClientRect();
    const last = an.effect.getKeyframes().pop().transform || "";
    return { last, below: head.top > w.getBoundingClientRect().top };
  }, b, { timeout: 2000 }).then((h) => h.jsonValue()).catch(() => null);
  t.check("閉じた束：行が縮む", !!shrink && /scale\(0?\.2\)/.test(shrink.last), JSON.stringify(shrink));
  await page.waitForTimeout(1200);
  t.check("閉じた束：買った印が付く", await checked(b));
  t.check("閉じた束：数が一つ増える", (await count()) === before + 1, `${before} → ${await count()}`);
  t.check("閉じた束：行は描かれない", await page.evaluate((i) =>
    !document.querySelector(`#screen-list .item-wrap[data-flip="${i}"]`), b));

  /* ---- 動きを減らす設定 ---- */
  await page.click("#screen-list .day-bought-toggle");
  await page.waitForTimeout(400);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const c = await firstId();
  await tapCheck(c);
  await page.waitForTimeout(900);
  t.check("動きを減らす：買った印が付く", await checked(c));
  t.check("動きを減らす：束の中にある", await page.evaluate((i) =>
    !!document.querySelector(`#screen-list .day-bought .item-wrap[data-flip="${i}"]`), c));
  await page.emulateMedia({ reducedMotion: "no-preference" });

  /* ---- S2 済ませたその場で値段（docs/shopping.md「S1〜S4」）：店で絞っているあいだ、丸を押した行に値段の欄が一拍だけ ---- */
  const shopId = await page.evaluate(() => {
    ["値段の無い品1", "値段の無い品2"].forEach((n) => KN.store.addItem(KN.store.addProduct({ name: n }).id));
    return KN.store.addStore("試しの店S2").id;
  });
  await page.waitForTimeout(400);
  await page.locator("#screen-list .shop-stores .chip", { hasText: "試しの店S2" }).click();
  await page.waitForTimeout(500);
  const prices = (i) => page.evaluate(([i, st]) => {
    const it = KN.store.get().items.find((x) => x.id === i);
    return KN.store.getProduct(it.productId).prices.filter((p) => p.storeId === st).map((p) => p.price);
  }, [i, shopId]);
  const d = await firstId();
  await tapCheck(d);
  const ask = await page.waitForSelector(`#screen-list .item-wrap[data-flip="${d}"] .item-price-in`, { timeout: 2000 }).then(() => true).catch(() => false);
  t.check("S2：絞っているあいだ、丸を押した行に値段の欄が出る", ask);
  await page.waitForTimeout(3200);
  t.check("S2：打たなければ欄は消え、買った印だけ（値段は増えない）", await checked(d) && (await prices(d)).length === 0
    && !(await page.$("#screen-list .item-price-in")));
  const e = await firstId();
  await tapCheck(e);
  await page.waitForSelector(`#screen-list .item-wrap[data-flip="${e}"] .item-price-in`, { timeout: 2000 });
  await page.click(`#screen-list .item-wrap[data-flip="${e}"] .item-price-in`);
  await page.waitForTimeout(500);
  for (const k of ["2", "9", "8"]) await page.locator(".keypad .js-grid .key", { hasText: new RegExp(`^${k}$`) }).click();
  await page.waitForTimeout(3000);
  t.check("S2：鍵盤を開いているあいだは待つ", !(await checked(e)));
  await page.click(".keypad .js-ok");
  await page.waitForTimeout(1500);
  const day = await page.evaluate(([i, st]) => {
    const it = KN.store.get().items.find((x) => x.id === i);
    const pr = KN.store.getProduct(it.productId).prices.find((p) => p.storeId === st);
    return pr ? KN.util.dayKey(new Date(pr.date)) === KN.util.todayKey() : false;
  }, [e, shopId]);
  t.check("S2：確定でその店・今日の値段になり、買った印も付く", await checked(e) && JSON.stringify(await prices(e)) === "[298]" && day,
    JSON.stringify(await prices(e)));
  /* 今日買ったとは限らない（12月16日）：買った知らせの［日時］→ 日・時・分の車輪で昨日へ。値段の日も一緒に。 */
  const days = (i) => page.evaluate(([i, st]) => {
    const it = KN.store.get().items.find((x) => x.id === i);
    const pr = KN.store.getProduct(it.productId).prices.find((p) => p.storeId === st);
    const k = (v) => KN.util.dayKey(new Date(v));
    return { item: k(it.checkedAt), price: pr ? k(pr.date) : "", today: KN.util.todayKey(), yest: KN.util.shiftDay(KN.util.todayKey(), -1) };
  }, [i, shopId]);
  await page.locator(".toast .toast-action", { hasText: "日時" }).click();
  await page.waitForSelector(".note-wheels.is-stamp", { timeout: 2000 });
  await page.locator(".note-wheels.is-stamp .note-wheel").first().locator(".note-wheel-row", { hasText: "昨日" }).click();
  await page.waitForTimeout(700);
  await page.click(".note-pop .when-ok");
  await page.waitForTimeout(600);
  const moved = await days(e);
  t.check("日時：買った日を昨日へ・その拍に打った値段の日も昨日へ", moved.item === moved.yest && moved.price === moved.yest, JSON.stringify(moved));
  await page.locator(".toast .toast-action", { hasText: "元に戻す" }).click();
  await page.waitForTimeout(400);
  const back = await days(e);
  t.check("日時：元に戻すで今日へ戻る", back.item === back.today && back.price === back.today, JSON.stringify(back));
  await page.click(`#screen-list .item-wrap[data-flip="${e}"] .item-body`);
  await page.waitForTimeout(700);
  const row = await page.evaluate(() => { const r = document.querySelector(".sheet .js-row-bought .js-bought-v"); return r ? r.textContent : null; });
  t.check("日時：買った行の紙に「買った」の欄（あとからも直せる）", /^今日 \d+:\d\d$/.test(row || ""), String(row));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  /* 点検（11月26日）：下の方の行の欄は、鍵盤の上へ送られる（直す前は欄ごと鍵盤の下に隠れて打っていた）。 */
  await page.evaluate(() => ["品L1", "品L2", "品L3", "品L4", "品L5", "品L6", "品L7", "品L8", "品L9", "品L10"]
    .forEach((n) => KN.store.addItem(KN.store.addProduct({ name: n }).id)));
  await page.waitForTimeout(600);
  const low = await page.evaluate(() => {
    const ws = [...document.querySelectorAll("#screen-list .item-wrap:not(.day-bought .item-wrap)")]
      .filter((w) => { const r = w.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight - 120; });
    const w = ws[ws.length - 1];
    return w && { id: w.dataset.flip, bottom: Math.round(w.getBoundingClientRect().bottom) };
  });
  await tapCheck(low.id);
  await page.waitForSelector(`#screen-list .item-wrap[data-flip="${low.id}"] .item-price-in`, { timeout: 2000 });
  await page.click(`#screen-list .item-wrap[data-flip="${low.id}"] .item-price-in`);
  await page.waitForTimeout(900);
  const shown = await page.evaluate((id) => ({
    field: Math.round(document.querySelector(`#screen-list .item-wrap[data-flip="${id}"] .item-price-in`).getBoundingClientRect().bottom),
    pad: Math.round(document.querySelector(".keypad.is-open").getBoundingClientRect().top),
  }), low.id);
  t.check("点検：下の方の行の値段の欄は、鍵盤の上へ送られる", low.bottom > shown.pad && shown.field <= shown.pad, JSON.stringify({ low, shown }));
  await page.click(".keypad .js-ok");
  await page.waitForTimeout(600);

  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
