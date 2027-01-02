/* 買った行を「今日買ったもの」の束へしまう（docs/roadmap-2.0.md の V17、docs/shopping.md）。
   - 束が開いているとき：✓した行は薄れて消えずに、束の中の席へ滑っていく
     （途中で一度も見えなくならない・束の中で動いている瞬間がある）
   - 束が閉じているとき：行が束の頭へ縮んで入り、数が一つ増える
   - 続けて✓：書くのは押した拍・下の行は動かない・狙った品だけ・もう一度押せば取り消し・一拍おいてまとめてしまう
     （すぐ下へ送ったあとなら、見ている行は動かない）
   - 動きを減らす設定：その場で組み直す（買った印は付く）
   - S2（11月12日）：店で絞っているあいだ、丸を押した行に値段の欄が一拍だけ。打てば その店・今日の値段
   - 買った日時（12月16日）：知らせの［日時］で日・時・分。値段の日も一緒に動き、元に戻すで戻る。紙にも「買った」
   - 長押しの候補（js/shop-menus.js）：丸＝値段と一緒に・昨日・売り切れ／棚の見出し／買った行／価格の行。元に戻せる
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

  /* ---- 続けて✓（motion.md「✓は、続けて押せる」）：初めに見えた丸の場所を、見ずに続けて突く ---- */
  const open3 = () => page.evaluate(() => [...document.querySelectorAll("#screen-list .item-wrap:not(.day-bought .item-wrap)")].slice(0, 4).map((w) => {
    const b = w.querySelector(".check").getBoundingClientRect();
    return { id: w.dataset.flip, x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }));
  const had = await open3(), n0 = await count();
  await page.mouse.click(had[0].x, had[0].y);
  t.check("続けて✓：押した拍に書く", await checked(had[0].id));
  /* 待つあいだに時計（onMinute）が「時刻の来た用事が増えた」と見ても、裏から記録が届いても、その場で組み直さない。 */
  await page.evaluate(() => {
    const real = KN.store.todosDue;
    KN.store.todosDue = () => ({ length: real().length + 1 });
    KN.app.onMinute();
    KN.store.todosDue = real;
    KN.store.update(() => {});   // 裏から届いた書き込みも、片づけまで待つ
  });
  await page.waitForTimeout(100);
  const ticked = await open3();
  t.check("続けて✓：待つあいだの onMinute・裏から届いた書き込みでも、行は一つも動かない", JSON.stringify(ticked) === JSON.stringify(had), JSON.stringify(ticked));
  await page.waitForTimeout(430);
  await page.mouse.click(had[1].x, had[1].y);
  await page.waitForTimeout(430);
  const mid = await open3();
  t.check("続けて✓：待つあいだ、行は一つも動かない", JSON.stringify(mid) === JSON.stringify(had), JSON.stringify(mid));
  await page.mouse.click(had[2].x, had[2].y);
  await page.waitForTimeout(430);
  await page.mouse.click(had[1].x, had[1].y);   // 二つ目は押しまちがい：もう一度押して取り消す
  t.check("続けて✓：待っている行をもう一度押せば、その拍に取り消し", !(await checked(had[1].id)));
  await page.waitForFunction((i) => !document.querySelector(`#screen-list .item-wrap[data-flip="${i}"]`), had[0].id, { timeout: 5000 });
  await page.waitForTimeout(500);
  const after = await open3();
  t.check("続けて✓：狙った二つだけが束へ、取り消した行は元の姿で残る",
    await checked(had[0].id) && await checked(had[2].id) && !(await checked(had[1].id)) && !(await checked(had[3].id))
      && after[0].id === had[1].id && after[1].id === had[3].id && (await count()) === n0 + 2
      && await page.evaluate((i) => { const w = document.querySelector(`#screen-list .item-wrap[data-flip="${i}"]`);
        return !w.querySelector("s, .is-checked, .is-striking, .is-unstriking") && w.querySelector(".check").getAttribute("aria-checked") === "false"; }, had[1].id),
    JSON.stringify(after.map((x) => x.id)));

  /* ---- 動きを減らす設定 ---- */
  await page.click("#screen-list .day-bought-toggle");
  await page.waitForTimeout(400);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const c = await firstId();
  await tapCheck(c);
  await page.waitForTimeout(1900);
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
  await page.evaluate(() => { KN.app.scrollerOf(document.getElementById("screen-list")).scrollTop = 0; });   // 足した行は見ている所の上に入る（行が残るので、見ている所は動かない）
  await page.waitForTimeout(200);
  const low = await page.evaluate(() => {
    const ws = [...document.querySelectorAll("#screen-list .item-wrap:not(.day-bought .item-wrap)")]
      .filter((w) => { const r = w.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight - 120; });
    const w = ws[ws.length - 1];
    return w && { id: w.dataset.flip, bottom: Math.round(w.getBoundingClientRect().bottom) };
  });
  await tapCheck(low.id);
  await page.waitForSelector(`#screen-list .item-wrap[data-flip="${low.id}"] .item-price-in`, { timeout: 2000 });
  await page.click(`#screen-list .item-wrap[data-flip="${low.id}"] .item-price-in`);
  /* 送りはなめらか（長さは端末まかせ）：欄が鍵盤の上に来るまで待つ。来なければ下の判定が落とす。 */
  await page.waitForFunction((id) => {
    const pad = document.querySelector(".keypad.is-open");
    const f = document.querySelector(`#screen-list .item-wrap[data-flip="${id}"] .item-price-in`);
    return !!pad && !!f && pad.getAnimations().every((a) => a.playState === "finished")
      && f.getBoundingClientRect().bottom <= pad.getBoundingClientRect().top;
  }, low.id, { timeout: 8000 }).catch(() => {});
  const shown = await page.evaluate((id) => ({
    field: Math.round(document.querySelector(`#screen-list .item-wrap[data-flip="${id}"] .item-price-in`).getBoundingClientRect().bottom),
    pad: Math.round(document.querySelector(".keypad.is-open").getBoundingClientRect().top),
  }), low.id);
  t.check("点検：下の方の行の値段の欄は、鍵盤の上へ送られる", low.bottom > shown.pad && shown.field <= shown.pad, JSON.stringify({ low, shown }));
  await page.click(".keypad .js-ok");
  await page.waitForTimeout(600);

  /* ✓してすぐ下へ送る：見えていない所で片づいても、見ている行は動かない（送りを合わせる。flipRows の still）。 */
  await page.locator("#screen-list .shop-stores .chip", { hasText: "すべて" }).click();
  await page.waitForTimeout(500);
  const eye = await page.evaluate(async () => {
    const S = KN.store, root = document.querySelector("#screen-list");
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 20; i++) S.addItem(S.addProduct({ name: `送る品${i}` }).id);
    const sc = KN.app.scrollerOf(root), rows = () => [...root.querySelectorAll(".item-wrap:not(.day-bought .item-wrap)")];
    /* 行が止まった：滑りの仕込み（transform）も動きも無く、同じ居場所が5コマ続く。 */
    let same = 0, prev = "";
    const settled = () => {
      const busy = rows().some((e) => e.style.transform) || root.getAnimations({ subtree: true })
        .some((a) => a.playState !== "finished" && a.effect.getComputedTiming().endTime < 5000);
      const now = rows().map((e) => Math.round(e.getBoundingClientRect().top * 4)).join();
      same = !busy && now === prev ? same + 1 : 0;
      prev = now;
      return same >= 5;
    };
    /* 足した品が席へ滑り終わってから測る（機械が重いと、滑っている途中を元の位置と読む）。 */
    for (const t0 = performance.now(); !settled() && performance.now() - t0 < 8000;) await frame();
    sc.scrollTop = 0;
    const two = rows().slice(0, 2);
    two.forEach((w) => w.querySelector(".check").click());
    sc.scrollTop = rows()[8].offsetTop;
    const seen = rows()[11], id = seen.dataset.flip, at = seen.getBoundingClientRect().top;
    let far = 0, gone = false;
    same = 0;
    /* 片づくのは✓から一拍あと（混むと延びる）：決めた長さでなく、片づいて止まるまで毎コマ見る。 */
    for (const t0 = performance.now(); performance.now() - t0 < 10000;) {
      await frame();
      const e = rows().find((x) => x.dataset.flip === id);
      if (e) far = Math.max(far, Math.abs(e.getBoundingClientRect().top - at));
      gone = two.every((w) => !w.isConnected);
      if (gone && settled()) break;
    }
    return { far, gone };
  });
  t.check("✓してすぐ送る：見えていない所で片づいても、見ている行は動かない", eye.gone && eye.far <= 1, JSON.stringify(eye));

  /* 長押しの候補（js/shop-menus.js）。右クリックで同じ小窓。 */
  {
    await page.evaluate(() => { const S = KN.store; S.update((s) => { s.items = []; });
      const ps = S.get().products.filter((p) => !p.archived && p.prices.length); ps.slice(0, 6).forEach((p) => S.addItem(p.id)); });
    await page.waitForTimeout(700);
    const menu = async (sel) => { await page.locator(sel).first().click({ button: "right" }); await page.waitForSelector(".note-pop.is-open .note-pop-item"); return page.$$eval(".note-pop.is-open .note-pop-item", (xs) => xs.map((x) => (x.querySelector(".note-pop-main span") || x).textContent.trim())); };
    const pick = async (label) => { await page.locator(".note-pop.is-open .note-pop-item", { hasText: label }).first().click(); await page.waitForTimeout(450); };
    const back = async () => { await page.evaluate(() => [...document.querySelectorAll(".toast-action")].filter((x) => x.textContent === "元に戻す").pop().click()); await page.waitForTimeout(450); };
    const id = await page.evaluate(() => document.querySelector("#screen-list .cat-group .item-wrap").dataset.itemId);
    const it = () => page.evaluate((i) => { const x = KN.store.get().items.find((y) => y.id === i); return { ...x, day: x.checkedAt ? KN.util.dayKey(new Date(x.checkedAt)) : "", n: KN.store.getProduct(x.productId).prices.length }; }, id);
    const row = `#screen-list .item-wrap[data-item-id="${id}"]`, box = `${row} .check`;
    await page.evaluate((i) => KN.store.update((s) => { s.items.find((x) => x.id === i).fav = true; }), id);
    await page.waitForTimeout(500);

    const on = await menu(box);
    t.check("丸の長押し：どう買ったか", on.join() === "価格を記録して購入,昨日購入した,日時を指定して購入,売り切れ,買うものから外す", on.join());
    await pick("売り切れ");
    let x = await it();
    t.check("売り切れ：行に出て、今回から外れる（買った印は付かない）", !!x.outAt && !x.fav && !x.checked && /売り切れ・今日/.test(await page.locator(row).innerText()), JSON.stringify(x));
    await back();
    x = await it();
    t.check("元に戻すで、今回買うへ", !("outAt" in x) && x.fav === true, JSON.stringify(x));
    await menu(box); await pick("売り切れ");
    await menu(box); await pick("昨日購入した");
    x = await it();
    const y = await page.evaluate(() => KN.util.shiftDay(KN.util.todayKey(), -1));
    t.check("昨日購入した：日は昨日・売り切れは消える", x.checked && x.day === y && !x.outAt, JSON.stringify(x));
    await back();
    x = await it();
    t.check("元に戻すで未購入", !x.checked && x.checkedAt == null, JSON.stringify(x));

    const n0 = x.n;
    await menu(box); await pick("価格を記録して購入");
    await page.waitForSelector(`${row} .item-price-in`, { timeout: 3000 });
    const typing = await page.evaluate(() => document.activeElement && document.activeElement.classList.contains("item-price-in") && !!document.querySelector(".keypad"));
    await page.waitForTimeout(400);   // 鍵盤が上がりきってから
    for (const k of ["1", "9", "8"]) await page.locator(".keypad .js-grid .key", { hasText: new RegExp(`^${k}$`) }).click();
    await page.click(".keypad .js-ok");
    await page.waitForFunction((i) => KN.store.get().items.find((q) => q.id === i).checked, id, { timeout: 4000 });
    x = await it();
    t.check("価格を記録して購入：すぐ鍵盤、値段と買った印が一緒に付く", typing && x.checked && x.n === n0 + 1, JSON.stringify({ typing, x }));

    await page.waitForTimeout(900);
    const got = await menu(`#screen-list .day-bought .item-wrap[data-item-id="${id}"] .item-name`);
    t.check("買った行：もう一度・日時・価格・未購入・アーカイブ", got.join() === "もう一度買うものに追加,購入日時を変更,価格を記録,未購入に戻す,アーカイブ", got.join());
    await pick("もう一度買うものに追加");
    const twice = await page.evaluate((i) => { const p = KN.store.get().items.find((q) => q.id === i).productId; return KN.store.get().items.filter((q) => q.productId === p).map((q) => q.checked).sort().join(); }, id);
    t.check("もう一度：新しく足し、買った記録は残る", twice === "false,true", twice);

    const heads = await menu("#screen-list .cat-group .shelf-head");
    t.check("棚の見出し：まとめて", heads[0] === "すべて今回買う" && heads[1] === "すべて購入済みにする", heads.join());
    const favs = () => page.evaluate(() => KN.store.get().items.filter((q) => q.fav).length);
    const f0 = await favs();
    await pick("すべて今回買う");
    const f1 = await favs();
    await back();
    t.check("すべて今回買う・元に戻す", f1 > f0 && (await favs()) === f0, `${f0} → ${f1} → ${await favs()}`);
    const shop = await menu('#screen-list .shop-stores .chip:nth-child(2)');
    t.check("お店の札：地図・設定", shop[0] === "地図で開く" && shop[shop.length - 1] === "お店の設定", shop.join());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);

    /* 前の日に買った品を、価格の行から足す：その日の記録は動かさない。 */
    const pid = await page.evaluate((i) => { const S = KN.store, p = S.get().items.find((q) => q.id === i).productId;
      S.update((s) => { s.items = s.items.filter((q) => q.id === i); s.items[0].checked = true; s.items[0].checkedAt = new Date(Date.now() - 3 * 864e5).toISOString(); }); return p; }, id);
    await toShop(page, { to: "prices" });
    await page.waitForFunction(() => document.documentElement.dataset.screen === "prices", null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(700);
    const prow = `#screen-prices .product-wrap[data-product-id="${pid}"] .product-name`;
    const pm = await menu(prow);
    t.check("価格の行：足す・価格・前と同じ・アイコン・アーカイブ", pm.join() === "買うものに追加,価格を記録,前回と同じ価格で記録,アイコンを変更,アーカイブ", pm.join());
    await pick("買うものに追加");
    const kept = await page.evaluate((p) => KN.store.get().items.filter((q) => q.productId === p).map((q) => q.checked).sort().join(), pid);
    t.check("前の日に買った記録は残し、新しく足す", kept === "false,true", kept);
    const cnt = () => page.evaluate((p) => KN.store.getProduct(p).prices.length, pid), c0 = await cnt();
    await menu(prow); await pick("前回と同じ価格で記録");
    const c1 = await cnt();
    await back();
    t.check("前回と同じ価格：一件増え、元に戻せる", c1 === c0 + 1 && (await cnt()) === c0, `${c0} → ${c1} → ${await cnt()}`);
  }

  t.check("エラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})();
