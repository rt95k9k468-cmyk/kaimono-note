/* 指の重さ（roadmap-unify の U4、docs/motion.md の「指の重さは一か所」）。
   並べ替え（reorder.js）と左端から戻る（edge-back.js）には専用の試験が無かったので、ここで見る。
   どちらも試しの器に付けて、KN.gesture の数どおりに動くかを見る。

   - 並べ替え：HOLD より前に離せば持ち上がらない・HOLD 押さえれば持ち上がる・その前に
     HOLD_SLOP より動けば送り（持ち上がらない）・持ち上げて下へ運べば onDrop(0, 2)。
     買うものの行も HOLD で持ち上がる。二本の指で別の行を押さえても持ち上がるのは一行で、離せば何も残らない。
     価格の棚は、検索で絞ったまま並べ替えても隠れた商品の席が動かない。
   - 左端から：EDGE より内側から始めた指は取らない・ゆっくり少し引いて離すと戻らない・
     同じ長さでも速く払えば戻る・速くても FLING_MIN に届かなければ戻らない・
     ゆっくりでも幅の 1/4 引けば戻る。 */
const { open, checker } = require("./lib.js");

(async () => {
  const c = checker("gesture-weight");
  const { browser, page, errors } = await open();
  await page.evaluate(() => KN.store.loadSample());
  await page.waitForTimeout(300);
  const G = await page.evaluate(() => ({ ...KN.gesture }));
  const wait = (ms) => page.waitForTimeout(ms);
  const active = () => page.evaluate(() => KN.reorder.isActive());

  /* ---------- 並べ替え ---------- */
  await page.evaluate(() => {
    const box = document.createElement("div");
    box.id = "t-reorder";
    box.style.cssText = "position:fixed;left:0;top:120px;width:300px;z-index:99999;background:#fff";
    for (let i = 0; i < 3; i++) {
      const r = document.createElement("div");
      r.className = "t-row"; r.dataset.i = i; r.textContent = "行" + i;
      r.style.cssText = "height:50px;user-select:none";
      box.append(r);
    }
    document.body.append(box);
    window.__drops = [];
    KN.reorder.attach(box, { item: ".t-row", onDrop: (f, t) => window.__drops.push([f, t]) });
  });
  const row0 = { x: 100, y: 145 };

  await page.mouse.move(row0.x, row0.y);
  await page.mouse.down();
  await wait(G.HOLD - 160);
  await page.mouse.up();
  await wait(200);
  c.check("HOLD より前に離せば持ち上がらない", !(await active()) && !(await page.evaluate(() => __drops.length)));

  await page.mouse.move(row0.x, row0.y);
  await page.mouse.down();
  await page.mouse.move(row0.x, row0.y + G.HOLD_SLOP + 4, { steps: 3 });
  await wait(G.HOLD + 150);
  c.check("その前に HOLD_SLOP より動けば、ただの送り", !(await active()));
  await page.mouse.up();
  await wait(100);

  await page.mouse.move(row0.x, row0.y);
  await page.mouse.down();
  await wait(G.HOLD + 120);
  c.check("HOLD 押さえれば持ち上がる", await active());
  await page.mouse.move(row0.x, row0.y + 110, { steps: 12 });
  await wait(120);
  await page.mouse.up();
  await page.waitForFunction(() => __drops.length, null, { timeout: 3000 }).catch(() => {});
  await wait(400);   // 離したあとのクリックを食べる間（350ms）が過ぎるまで
  c.check("持ち上げて下へ運ぶと onDrop(0, 2)",
    await page.evaluate(() => JSON.stringify(__drops) === "[[0,2]]"), await page.evaluate(() => JSON.stringify(__drops)));

  /* 二本の指が別の行を押さえたまま：持ち上がるのは先の一本だけ。前は後の指が先の持ち上げを上書きし、
     先の行と影が持ち上がったまま残った。 */
  const two = (type, id, i) => page.evaluate(([type, id, i]) => {
    const at = i == null ? document : document.querySelectorAll("#t-reorder .t-row")[i];
    const r = i == null ? { left: 0, top: 0 } : at.getBoundingClientRect();
    at.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: "touch",
      clientX: r.left + 50, clientY: r.top + 25 }));
  }, [type, id, i]);
  await two("pointerdown", 11, 0);
  await wait(40);
  await two("pointerdown", 12, 2);
  await wait(G.HOLD + 150);
  c.check("二本の指で押さえても、持ち上がるのは一行", await page.evaluate(() =>
    document.querySelectorAll("#t-reorder .reorder-ghost, #t-reorder .reorder-lift").length === 2));
  await two("pointerup", 12);
  await two("pointerup", 11);
  await page.waitForFunction(() => !KN.reorder.isActive(), null, { timeout: 3000 }).catch(() => {});
  await wait(400);
  c.check("離せば、持ち上がった行も影も残らない", await page.evaluate(() =>
    !document.querySelector("#t-reorder .reorder-ghost, #t-reorder .reorder-lift, #t-reorder.is-reordering")));
  await page.evaluate(() => document.getElementById("t-reorder").remove());

  /* 買うものの行（本物の画面）。 */
  await page.click('.tab[data-tab="list"]');
  await wait(600);
  const item = await page.evaluate(() => {
    const w = [...document.querySelectorAll("#screen-list .item-wrap")]
      .find((x) => x.parentElement.querySelectorAll(":scope > .item-wrap").length > 1);
    if (!w) return null;
    const r = w.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  c.check("買うものに並べ替えられる行がある", !!item);
  if (item) {
    await page.mouse.move(item.x, item.y);
    await page.mouse.down();
    await wait(G.HOLD + 120);
    c.check("買うものの行も HOLD で持ち上がる", await active());
    /* 持っているあいだに一覧が変わっても（ほかの窓が同じ欄の行を消した）、運んで離して行が消えたり空が入ったりしない
       （11月26日の点検。前は ids と席の数が食い違い、行が一つ消えて undefined が入った）。 */
    const gone = await page.evaluate(({ x, y }) => {
      /* 持っている行のすぐ下（欄の二つ目）を消す。最後の行だと、前の書き方でも害の無い所に当たって見えない。 */
      const w = document.elementFromPoint(x, y).closest(".item-wrap");
      const sibs = w ? [...w.parentElement.querySelectorAll(":scope > .item-wrap")] : [];
      const sib = sibs.length > 2 ? sibs[sibs.indexOf(w) + 1] : null;
      const id = sib && sib.dataset.itemId;
      const n = KN.store.get().items.length;
      if (id) KN.store.update((s) => { s.items = s.items.filter((i) => i.id !== id); });
      return { id, n };
    }, item);
    c.check("持っている欄に行が三つ以上ある（消して運ぶ試しのため）", !!gone.id);
    await page.mouse.move(item.x, item.y + 70, { steps: 8 });
    await wait(200);
    await page.mouse.up();
    await page.waitForFunction(() => !KN.reorder.isActive(), null, { timeout: 3000 }).catch(() => {});
    await wait(300);
    if (gone.id) {
      const after = await page.evaluate(() => KN.store.get().items.map((i) => (i && i.id) || null));
      c.check("持っているあいだに行が消えても、離したあと空の行は無く数も合う",
        !after.includes(null) && after.length === gone.n - 1 && !after.includes(gone.id), JSON.stringify([gone.n, after.length]));
    }
  }

  /* やることの一覧の面（時間割を切ったとき）でも同じ：持っているあいだに二つ目の用事が消えても、空も欠けも出ない。 */
  await page.evaluate(() => {
    const S = KN.store, d = KN.util.todayKey();
    S.update((s) => { s.settings.todoTimeline = false; });
    ["並べ替え一", "並べ替え二", "並べ替え三", "並べ替え四"].reverse().forEach((title) => S.addTodo({ title, due: d }));
  });
  await page.click('.tab[data-tab="todo"]');
  await wait(800);
  const trow = await page.evaluate(() => {
    const w = [...document.querySelectorAll("#screen-todo .item-wrap")].find((x) => /並べ替え一/.test(x.textContent));
    if (!w) return null;
    const r = w.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
  });
  c.check("やることの一覧に並べ替えの行がある", !!trow);
  if (trow) {
    await page.mouse.move(trow.x, trow.y);
    await page.mouse.down();
    await wait(G.HOLD + 120);
    const tgone = await page.evaluate(() => {
      const t = KN.store.get().todos.find((x) => x.title === "並べ替え二");
      const n = KN.store.get().todos.length;
      KN.store.update((s) => { s.todos = s.todos.filter((x) => x.id !== t.id); });
      return { id: t.id, n };
    });
    await page.mouse.move(trow.x, trow.y + trow.h * 1.6, { steps: 8 });
    await wait(200);
    await page.mouse.up();
    await page.waitForFunction(() => !KN.reorder.isActive(), null, { timeout: 3000 }).catch(() => {});
    await wait(400);
    const tafter = await page.evaluate(() => KN.store.get().todos.map((t) => (t && t.title) || null));
    c.check("やることも、持っているあいだに消えた用事のせいで空も欠けも出ない",
      !tafter.includes(null) && tafter.length === tgone.n - 1 && ["並べ替え一", "並べ替え三", "並べ替え四"].every((x) => tafter.includes(x)),
      JSON.stringify(tafter));
  }
  await page.evaluate(() => KN.store.update((s) => { s.settings.todoTimeline = true; }));

  /* ---------- 左端から戻る ---------- */
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "t-edge";
    host.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fff;touch-action:pan-y";
    const top = document.createElement("div");
    top.style.cssText = "position:absolute;inset:0";
    host.append(top);
    document.body.append(host);
    window.__edge = [];
    window.__mv = [];   // 届いた pointermove の時刻（edge-back と同じ performance.now）
    host.addEventListener("pointermove", () => __mv.push(performance.now()), true);
    KN.edgeBack.wire({
      el: host,
      begin: () => {
        __edge.push("begin");
        return { top, under: null, commit: () => __edge.push("commit"), cancel: () => __edge.push("cancel") };
      },
    });
  });
  const W = 390, Y = 400;
  const ended = () => page.waitForFunction(() => /commit|cancel/.test(__edge[__edge.length - 1] || ""), null, { timeout: 3000 })
    .then(() => true).catch(() => false);
  const last = () => page.evaluate(() => { const l = __edge.slice(); __edge.length = 0; return l.join(","); });
  /* 引く：from から dx だけ、n 回に分けて、一回ごとに gap ms 置く。 */
  const pull = async (from, dx, n, gap) => {
    await page.mouse.move(from, Y);
    await page.mouse.down();
    for (let i = 1; i <= n; i++) {
      await page.mouse.move(from + dx * i / n, Y);
      if (gap) await wait(gap);
    }
    await page.mouse.up();
  };

  await pull(40, 80, 8, 0);   // EDGE は 24
  await wait(300);
  c.check("端（EDGE）より内側から始めた指は取らない", (await last()) === "");

  await pull(4, 60, 10, 40);   // 60px を 400ms：0.15px/ms
  c.check("ゆっくり少し引いて離すと戻らない", (await ended()) && (await last()) === "begin,cancel");

  /* 速く払う：60px を 30px ずつ二回。速さは最後の二つの move の間で測るので、混んだ CI で
     その間が 30/FLING_V ms を越えた回は、速く払えていない——数えずに払い直す
     （2026年11月8日、6本ずつの全部で 15px ずつ四回が遅れて落ちた）。 */
  const flick = async () => {
    for (let k = 0; k < 3; k++) {
      await page.evaluate(() => { __mv.length = 0; });
      await pull(4, 60, 2, 0);
      const done = await ended();
      const got = await last();
      const gap = await page.evaluate(() => __mv.length >= 2 ? __mv[__mv.length - 1] - __mv[__mv.length - 2] : Infinity);
      if (gap < 30 / G.FLING_V) return done && got === "begin,commit";
      await wait(300);
    }
    return false;
  };
  c.check("同じ長さでも速く払えば戻る", await flick());

  await pull(4, G.FLING_MIN - 2, 2, 2);
  c.check("速くても FLING_MIN に届かなければ戻らない", (await ended()) && (await last()) === "begin,cancel");

  await pull(4, Math.ceil(W / 4) + 12, 20, 40);
  c.check("ゆっくりでも幅の 1/4 引けば戻る", (await ended()) && (await last()) === "begin,commit");
  await page.evaluate(() => document.getElementById("t-edge").remove());

  /* 価格の棚：検索で絞ったまま並べ替えても、見えていない商品の席は動かない（12月の精読）。
     前は見えている分だけに 0,1,… を振り直し、隠れた商品と番号が重なって棚が崩れた。 */
  await page.evaluate(() => KN.app.showScreen("prices"));
  await wait(600);
  const shelf = await page.evaluate(async () => {
    const S = KN.store;
    const cat = S.sortedCategories()[0].id;
    const names = ["棚松一", "棚竹二", "棚松三", "棚竹四", "棚松五"];
    names.forEach((name) => S.addProduct({ name, categoryId: cat }));
    const ids = names.map((n) => S.findProductByName(n).id);
    const rest = S.get().products.filter((p) => p.categoryId === cat && !p.archived && !ids.includes(p.id)).map((p) => p.id);
    S.reorderProducts(ids.concat(rest));
    const got = [];
    const attach = KN.reorder.attach;
    KN.reorder.attach = (el, o) => { got.push({ el, o }); return attach(el, o); };
    const input = document.querySelector("#screen-prices .js-search");
    input.value = "棚松";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((r) => setTimeout(r, 300));
    KN.reorder.attach = attach;
    const hit = got.find(({ el }) => el.isConnected && el.querySelector(`[data-product-id="${ids[4]}"]`));
    if (!hit) return null;
    const seen = [...hit.el.children].map((w) => w.dataset.productId);
    hit.o.onDrop(seen.indexOf(ids[4]), 0);
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const order = S.sortProductsInCategory(S.get().products.filter((p) => p.categoryId === cat && !p.archived)).map((p) => p.id);
    return { seen: seen.length, at: ids.map((id) => order.indexOf(id)) };
  });
  c.check("価格：検索で三つに絞れて、並べ替えの手が付く", !!shelf && shelf.seen === 3, JSON.stringify(shelf));
  c.check("価格：絞ったまま並べ替えても、隠れた商品の席は動かない（松五が先頭・竹は 1 と 3 のまま）",
    !!shelf && shelf.at[4] === 0 && shelf.at[1] === 1 && shelf.at[3] === 3 && shelf.at[0] === 2 && shelf.at[2] === 4,
    JSON.stringify(shelf && shelf.at));

  c.check("エラーが無い", !errors.length, errors.join(" | "));
  await browser.close();
  c.done();
})();
