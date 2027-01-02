/* 指の重さ（roadmap-unify の U4、docs/motion.md の「指の重さは一か所」）。
   並べ替え（reorder.js）と左端から戻る（edge-back.js）には専用の試験が無かったので、ここで見る。
   どちらも試しの器に付けて、KN.gesture の数どおりに動くかを見る。

   - 並べ替え：HOLD より前に離せば持ち上がらない・HOLD 押さえれば持ち上がる・その前に
     HOLD_SLOP より動けば送り（持ち上がらない）・持ち上げて下へ運べば onDrop(0, 2)。
     買うものの行も HOLD で持ち上がる。二本の指で別の行を押さえても持ち上がるのは一行で、離せば何も残らない。
     価格の棚は、検索で絞ったまま並べ替えても隠れた商品の席が動かない。
   - どこからでも戻る面（設定・social・ノート）・動いている途中の面と紙をつかむ、押す（捨てない・跳ばない）。
   - 箱の札（期間ほか）は、押したままなぞっても選べる。外れて離せば元のまま。
   - 押さえたまま止まれば小窓が出る：行は動かせば引っ込んで運べ、⋯ とノートの行はなぞって離した行に決まる。
   - 釦は、24px 滑っても・別の指が触れていても一度だけ効く。紙や暦を動かした指・休めていた指・二本の送りでは効かない。
   - ‹ を押さえると来た道の一覧（設定・social）。早く離せば一つ前。
   - 面が替わったばかりの同じ所への二度目・送りを止めた指は、押したことにしない（‹ の続け押し・別の所は効く）。
   - 裏で記録が変わっても、流れている面は止まらない・押さえていた行から小窓が勝手に開かない。
   - 連絡の釦は、押さえると写せる（電話へは行かない）。
   - スイッチは払っても切り替わる（戻る払いに取られない・指を戻せば元のまま）。押すとつまみが滑る（行が組み直されても跳ばない）。
   - 左端から：EDGE より内側から始めた指は取らない・ゆっくり少し引いて離すと戻らない・
     同じ長さでも速く払えば戻る・速くても FLING_MIN に届かなければ戻らない・
     ゆっくりでも幅の 1/4 引けば戻る。 */
const { open, checker, toShop } = require("./lib.js");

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
  await toShop(page);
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
  await page.waitForFunction(() => [...document.querySelectorAll("#screen-todo .item-wrap")].some((x) => /並べ替え一/.test(x.textContent)), null, { timeout: 5000 }).catch(() => {});
  await wait(800);
  const trow = await page.evaluate(() => {
    const w = [...document.querySelectorAll("#screen-todo .item-wrap")].find((x) => /並べ替え一/.test(x.textContent));
    if (!w) return null;
    const r = w.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
  });
  c.check("やることの一覧に並べ替えの行がある", !!trow, trow ? "" : await page.evaluate(() => JSON.stringify({ at: (document.querySelector(".tab[aria-current], .tab.is-active") || {}).textContent, drag: KN.reorder.isActive(), tl: KN.store.get().settings.todoTimeline, rows: [...document.querySelectorAll("#screen-todo .item-wrap")].length, sheets: document.querySelectorAll(".sheet.is-open").length })));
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

  /* ---------- どこからでも戻る・動いている途中でもつかめる、押せる（edge-back.js の頭） ----------
     時刻で落ちないように、途中の姿は頁の中で同じ拍に読む（遅い機械では着いたあとになり、そのまま通る）。 */
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "t-any";
    host.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fff;touch-action:pan-y;overflow-y:auto";
    host.innerHTML = `<div class="t-top" style="position:absolute;inset:0">
      <input type="range" style="position:absolute;left:100px;top:40px;width:200px;height:40px;margin:0">
      <div style="position:absolute;left:100px;top:140px;width:200px;height:40px;overflow-x:auto"><i style="display:block;width:900px;height:20px"></i></div>
      <div data-sideways style="position:absolute;left:100px;top:240px;width:200px;height:40px">払って済ませる行</div>
      <div style="position:absolute;left:100px;top:340px;width:200px;height:40px;touch-action:pan-y">ただの行</div></div>`;
    document.body.append(host);
    window.__edge = [];
    KN.edgeBack.wire({ el: host, edge: Infinity, slant: 1,
      begin: () => { __edge.push("begin"); return { top: host.firstElementChild, under: null, commit: () => { __edge.push("commit"); KN.edgeBack.clear(host.firstElementChild); }, cancel: () => __edge.push("cancel") }; } });
  });
  const from = async (x, y, dx, dy) => {
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 10 }); await page.mouse.up(); await wait(420);
    return last();
  };
  c.check("端でなくても、中身のどこから右へ払っても戻る（行の上からも）",
    (await from(150, 520, 160, 10)) + (await from(150, 360, 160, 10)) === "begin,commitbegin,commit");
  c.check("縦が勝つ斜めは、送る指（戻らない）", (await from(150, 420, 70, 150)) === "");
  c.check("つまみ・横に送れる中身・払って済ませる行の上からは取らない",
    (await from(150, 60, 120, 0)) + (await from(150, 160, 120, 0)) + (await from(150, 260, 120, 0)) === "");
  await page.evaluate(() => document.getElementById("t-any").remove());

  await page.evaluate(() => KN.app.showScreen("settings"));
  await wait(700);
  const nav = (f, arg) => page.evaluate(async ([src, a]) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const layers = () => [...document.querySelectorAll("#screen-settings .set-layer")];
    const rows = (L) => [...L.querySelectorAll(".set-row.is-nav")];
    const x = (el) => Math.round(el.getBoundingClientRect().left);
    /* その行の真ん中を指で突いたとき、本当にその行に当たるか。 */
    const hits = (r) => { const b = r.getBoundingClientRect(), at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!at && r.contains(at); };
    return (new Function("wait", "layers", "rows", "x", "hits", "a", `return (${src})()`))(wait, layers, rows, x, hits, a);
  }, [String(f), arg]);
  const mid = await nav(async () => {
    rows(layers()[0])[2].click(); await wait(130);
    const L = layers().pop(), was = x(L);
    L.querySelector(".js-back").click();
    const now = x(L), can = hits(rows(layers()[0])[3]);
    await wait(700);
    return { was, now, can, n: layers().length, at: x(layers()[0]) };
  });
  c.check("入る途中で‹を押すと、その場から引き返す（捨てない・跳ばない）",
    mid.n === 1 && mid.at === 0 && Math.abs(mid.now - mid.was) <= 2, JSON.stringify(mid));
  c.check("引き返した拍に、下の面の行がもう押せる", mid.can, JSON.stringify(mid));
  const next = await nav(async () => {
    rows(layers()[0])[2].click(); await wait(700);
    layers().pop().querySelector(".js-back").click(); await wait(90);
    rows(layers()[0])[3].click(); await wait(60);
    const three = layers().length;
    await wait(800);
    return { three, n: layers().length, at: layers().map(x), inert: layers().map((l) => l.inert) };
  });
  c.check("戻る途中で別の行を押すと、そのまま入る（面は二枚・上が押せる）",
    next.n === 2 && next.at[1] === 0 && next.inert[0] && !next.inert[1], JSON.stringify(next));
  const twice = await nav(async () => {
    layers().pop().querySelector(".js-back").click(); await wait(700);
    const r = rows(layers()[0])[2]; r.click(); r.click(); await wait(800);
    return layers().length;
  });
  c.check("同じ行を続けて二度押しても、入るのは一枚", twice === 2, String(twice));
  await page.mouse.move(150, 520); await page.mouse.down();
  await page.mouse.move(150 + Math.ceil(W / 3), 524, { steps: 8 }); await page.mouse.up();
  const gone = await nav(async () => ({ can: hits(rows(layers()[0])[3]) }));
  await wait(700);
  c.check("設定：まん中から払って戻り、離した拍に下の行が押せる",
    gone.can && (await nav(() => layers().length)) === 1, JSON.stringify(gone));

  /* 紙：離して戻る途中をつかむと、いま見えている所から指に付く（前は一拍で上まで跳び、そのあと指から遅れた）。 */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await wait(500);
  const grab = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const box = document.createElement("div");
    box.style.height = "300px";
    const h = KN.ui.sheet({ title: "試し", content: box });
    await wait(700);
    const bar = h.el.querySelector(".sheet-handle"), top = () => h.el.getBoundingClientRect().top;
    const send = (type, y) => bar.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true,
      touches: type === "touchend" ? [] : [new Touch({ identifier: 1, target: bar, clientX: 195, clientY: y })] }));
    const home = top();
    send("touchstart", 500);
    for (let y = 505; y <= 550; y += 5) { send("touchmove", y); await wait(16); }
    await wait(60); send("touchmove", 550); send("touchend");
    await wait(50);
    const was = top(); send("touchstart", 520);
    const now = top(); send("touchmove", 550);
    const by = top() - now;
    await wait(450);                          // 戻りの後始末の時計が鳴るはずだった頃
    const a = top(); send("touchmove", 560);
    const late = top() - a;
    send("touchend"); await wait(500);
    const rest = top();
    h.close();
    return { home, was, now, by, late, rest };
  });
  c.check("紙：戻る途中をつかむと、いま見えている所から指に付く",
    Math.abs(grab.now - grab.was) <= 3 && Math.abs(grab.by - 30) <= 1, JSON.stringify(grab));
  c.check("紙：つかみ直したあとも遅れず、離せば元の所へ戻る",
    Math.abs(grab.late - 10) <= 1 && Math.abs(grab.rest - grab.home) <= 1, JSON.stringify(grab));

  /* 価格の棚：組み終えたあとに増えた（まだ棚に出ていない）商品の席は、並べ替えても動かない。
     前は見えている分だけに 0,1,… を振り直し、隠れた商品と番号が重なって棚が崩れた。 */
  /* 棚の器は、はじめて組んだ物が絞っても残る（js/keep.js）ので、手は席に入る前から聞いておく。 */
  await page.evaluate(() => { const got = (window.__got = []), attach = KN.reorder.attach; KN.reorder.attach = (el, o) => { got.push({ el, o }); return attach(el, o); }; window.__unhear = () => { KN.reorder.attach = attach; }; KN.app.showScreen("prices"); });
  await wait(600);
  const shelf = await page.evaluate(async () => {
    const S = KN.store;
    const cat = S.sortedCategories()[0].id;
    const names = ["棚松一", "棚竹二", "棚松三", "棚竹四", "棚松五"];
    names.forEach((name) => S.addProduct({ name, categoryId: cat }));
    const ids = names.map((n) => S.findProductByName(n).id);
    const rest = S.get().products.filter((p) => p.categoryId === cat && !p.archived && !ids.includes(p.id)).map((p) => p.id);
    S.reorderProducts(ids.concat(rest));
    await new Promise((r) => setTimeout(r, 300));
    __unhear();
    const hit = __got.find(({ el }) => el.isConnected && el.querySelector(`[data-product-id="${ids[4]}"]`));
    if (!hit) return null;
    [...hit.el.children].forEach((w) => { if (![ids[0], ids[2], ids[4]].includes(w.dataset.productId)) w.remove(); });   // 竹は、まだ出ていないことに
    const seen = [...hit.el.children].map((w) => w.dataset.productId);
    hit.o.onDrop(seen.indexOf(ids[4]), 0);
    const order = S.sortProductsInCategory(S.get().products.filter((p) => p.categoryId === cat && !p.archived)).map((p) => p.id);
    return { seen: seen.length, at: ids.map((id) => order.indexOf(id)) };
  });
  c.check("価格：棚に三つ出ていて、並べ替えの手が付く", !!shelf && shelf.seen === 3, JSON.stringify(shelf));
  c.check("価格：並べ替えても、棚に出ていない商品の席は動かない（松五が先頭・竹は 1 と 3 のまま）",
    !!shelf && shelf.at[4] === 0 && shelf.at[1] === 1 && shelf.at[3] === 3 && shelf.at[0] === 2 && shelf.at[2] === 4,
    JSON.stringify(shelf && shelf.at));

  /* ---------- 箱の札は、なぞって選べる ---------- */
  const t = await open({ touch: true, viewport: { width: 428, height: 879 } }), tp = t.page, cdp = await tp.context().newCDPSession(tp);
  await tp.evaluate(() => { for (let i = 0; i < 9; i++) KN.store.addWeight({ day: KN.util.dayKey(new Date(Date.now() - i * 864e5)), time: "07:00", kg: 60 + i / 10 }); KN.app.showScreen("diet"); });
  await wait(900);
  const spot = (i) => tp.evaluate((i) => { const b = document.querySelectorAll("#screen-diet .js-range .seg-btn")[i]; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, i);
  const lit = () => tp.evaluate(() => [[...document.querySelectorAll("#screen-diet .js-range .seg-btn")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.id).join(), KN.store.get().settings.dietRange || 7, document.querySelector("#head .topbar-dayrow").dataset.dayKey === KN.util.todayKey()].join(" "));
  const slide = async (b) => { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...b, id: 1 }] }); await wait(30); };
  const until = async (want) => { let v; for (let i = 0; i < 20 && (v = await lit()) !== want; i++) await wait(50); return v; };   // 重い拍では、指より一拍遅れて付く
  await spot(0); await wait(200);
  const s0 = await spot(0), s2 = await spot(2);
  const before = await lit();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...s0, id: 1 }] });
  for (let i = 1; i <= 8; i++) await slide({ x: s0.x + (s2.x - s0.x) * i / 8, y: s0.y });
  const half = await until("90 7 true");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await wait(500);
  const after = await lit();
  c.check("箱の札：なぞると選んだ地が指に付いてきて、離した札に決まる（日はめくれない）", before === "7 7 true" && half === "90 7 true" && after === "90 90 true", JSON.stringify({ before, half, after }));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...s2, id: 1 }] });
  for (let i = 1; i <= 6; i++) await slide({ x: s2.x - 16 * i, y: s2.y });
  const over = await lit();
  for (let i = 1; i <= 6; i++) await slide({ x: s2.x - 96, y: s2.y - 14 * i });
  const out = await until("90 90 true");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await wait(400);
  c.check("箱の札：上へ外れて離せば、元の札のまま", over !== "90 90 true" && out === "90 90 true" && (await lit()) === "90 90 true", JSON.stringify({ over, out, end: await lit() }));

  /* ---------- 押さえたままで小窓が出る ---------- */
  const T = (type, q) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: q ? [{ ...q, id: 1 }] : [] });
  const spotOf = (sel, i = 0) => tp.evaluate(([s, i]) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length)[i], r = e && e.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, [sel, i]);
  const menu = () => tp.evaluate(() => { const b = [...document.querySelectorAll(".note-pop.is-open .note-pop-item")]; return { n: b.length, over: b.findIndex((x) => x.classList.contains("is-over")) }; });
  const trail = async (a, b) => { for (let i = 1; i <= 8; i++) { await T("touchMove", { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }); await wait(20); } };
  await tp.evaluate(() => { KN.store.loadSample(); KN.store.addTodo({ title: "押さえる用事", due: KN.util.todayKey(), time: "17:30", minutes: 30 }); [["見本一"], ["見本二"]].forEach(([x]) => { const n = KN.notes.draft(); n.title = x; n.body = x; KN.notes.put(n); }); KN.app.showScreen("list"); });
  await wait(900);
  let q = await spotOf("#screen-list .item-wrap .item-body", 2);
  await T("touchStart", q); await wait(900);
  const held = await menu();
  await trail(q, { x: q.x, y: q.y + 60 }); await wait(150);
  const carried = { ...(await menu()), drag: await tp.evaluate(() => KN.reorder.isActive()) };
  await T("touchEnd"); await wait(600);
  c.check("行の長押し：押さえたまま小窓が出て、動かせば引っ込んで運べる", held.n > 2 && carried.n === 0 && carried.drag, JSON.stringify({ held, carried }));
  q = await spotOf("#screen-list .item-wrap .item-body", 1);
  await T("touchStart", q); await wait(1400); await T("touchEnd"); await wait(700);
  c.check("行の長押し：長く押さえて離しても、小窓は開いたまま", (await menu()).n > 2);
  await tp.keyboard.press("Escape"); await wait(400);
  /* 途中で指を取り上げられても（通知・電話）、次の一押しは効く。 */
  await T("touchStart", q); await wait(900);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] }); await wait(300);
  await tp.keyboard.press("Escape"); await wait(500);
  await T("touchStart", q); await wait(40); await T("touchEnd"); await wait(700);
  c.check("行の長押し：指を取り上げられたあとの一押しも効く", await tp.evaluate(() => document.querySelectorAll(".sheet.is-open").length === 1));
  await tp.evaluate(() => { const b = document.querySelector(".sheet.is-open .js-close"); if (b) b.click(); }); await wait(600);
  await tp.evaluate(() => KN.app.showScreen("todo")); await wait(700);
  await tp.evaluate(() => [...document.querySelectorAll(".tl-open")].find((x) => x.textContent.includes("押さえる用事")).click()); await wait(900);
  await tp.evaluate(() => { KN.notify = Object.assign({}, KN.notify, { supported: () => true, blocked: () => true }); });   // 決まった行の働きは、出る一言で見る（許しの紙は出さない）
  q = await spotOf(".sheet.is-open .js-menu");
  await T("touchStart", q); await wait(500);
  const opened = await menu();
  await trail(q, await spotOf(".note-pop.is-open .note-pop-item", 0));
  const lined = await menu();
  await T("touchEnd"); await wait(600);
  const said = await tp.evaluate(() => [...document.querySelectorAll(".toast-msg")].map((x) => x.textContent).join());
  c.check("⋯：押さえたままでも開き、なぞって離した行に決まる（紙は動かない）", opened.n > 3 && lined.over === 0 && (await menu()).n === 0 && /通知がオフ/.test(said), JSON.stringify({ opened, lined, said }));
  await T("touchStart", q); await wait(60); await T("touchEnd"); await wait(500);
  c.check("⋯：ただ押せば、今までどおり開いて残る", (await menu()).n > 3);
  /* 開いた小窓の行から行へ滑らせて選ぶ。触れた行のままなら、その行。 */
  const i0 = await spotOf(".note-pop.is-open .note-pop-item", 0), i3 = await spotOf(".note-pop.is-open .note-pop-item", 3);
  await tp.evaluate(() => { window.__hit = []; document.addEventListener("click", window.__stop = (e) => { const b = e.target.closest(".note-pop-item"); if (b) { e.stopPropagation(); e.preventDefault(); window.__hit.push([...b.parentElement.querySelectorAll(".note-pop-item")].indexOf(b)); } }, true); });
  await T("touchStart", i3); await wait(60); await trail(i3, i0); await T("touchEnd"); await wait(200);
  await T("touchStart", i3); await wait(60); await T("touchEnd"); await wait(400);
  const hit = await tp.evaluate(() => { document.removeEventListener("click", window.__stop, true); return window.__hit.join(); });
  c.check("小窓の中：滑らせれば離した行、ただ押せばその行が一度だけ", hit === "0,3", hit);
  await tp.keyboard.press("Escape"); await wait(300); await tp.keyboard.press("Escape"); await wait(600);
  await tp.evaluate(() => KN.app.showScreen("notes")); await wait(800);
  q = await spotOf("#screen-notes .note-row .js-open, #screen-notes .js-open");
  if (q) { await T("touchStart", q); await wait(900); }
  const nt = q && await menu();
  if (nt && nt.n) await trail(q, await spotOf(".note-pop.is-open .note-pop-item", 0));
  const ntOver = q && await menu();
  if (q) { await T("touchEnd"); await wait(600); }
  c.check("ノートの行：押さえたまま出た小窓を、なぞって選べる", !!nt && nt.n > 1 && ntOver.over === 0 && (await menu()).n === 0, JSON.stringify({ q, nt, ntOver }));

  /* 運ばない一覧：週の面の一行と、人の顔。離したあとの click で紙や頁が開かない。 */
  const FACE = "#screen-social .sc-people .sc-faces [data-id]";
  await tp.evaluate(() => {
    KN.store.addTodo({ title: "押さえる予定", due: KN.util.todayKey(), time: "10:00", minutes: 30 });
    KN.store.social.add("people", { displayName: "見本の人", groups: ["友人"], contacts: [{ kind: "mail", value: "a@example.com" }] });
    KN.app.showScreen("todo");
  });
  await wait(500);
  const press1 = async (at) => {
    if (!at) return null;
    await T("touchStart", at); await wait(900); const m = await menu(); await T("touchEnd"); await wait(400);
    const r = await tp.evaluate(() => ({ stays: document.querySelectorAll(".note-pop.is-open").length, sheets: document.querySelectorAll(".sheet.is-open").length,
      say: [...document.querySelectorAll(".note-pop.is-open .note-pop-item")].map((e) => e.textContent.trim()).join("・") }));
    await tp.keyboard.press("Escape"); await wait(400);
    return { n: m.n, ...r };
  };
  await tp.evaluate(() => document.querySelector('#screen-todo .wk-faces [data-face="week"]').click()); await wait(700);
  const line = await press1(await tp.evaluate(() => { const e = [...document.querySelectorAll("#screen-todo .wk-ev")].find((x) => x.textContent.includes("押さえる予定") && x.getClientRects().length), r = e && e.getBoundingClientRect(); return r && { x: r.x + 60, y: r.y + r.height / 2 }; }));
  await tp.evaluate(() => document.querySelector('#screen-todo .wk-faces [data-face="today"]').click()); await wait(500);
  await tp.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("people"); }); await wait(700);
  const who = await press1(await spotOf(FACE));
  const upped = await tp.evaluate(() => !!document.querySelector("#screen-social .js-up"));   // 人の頁へ入ってしまった
  await tp.evaluate(() => { const U = KN.util, t = U.todayKey(); const q = KN.store.social.add("people", { displayName: "見本の子", groups: ["友人"], birthDate: `1990${t.slice(4)}`, contacts: [{ kind: "tel", value: "000-0000-0000" }] }); KN.store.social.add("gifts", { direction: "given", occasion: "誕生日", item: "見本の本", date: `${+t.slice(0, 4) - 1}${t.slice(4)}`, personIds: [q.id] }); KN.app.showScreen("todo"); }); await wait(700);   // 贈り合う相手だけ準備の行になる
  await tp.evaluate(() => { const h = document.querySelector('#screen-todo .sd-card .js-home[aria-expanded="false"]'); if (h) h.click(); }); await wait(500);   // 電話では頭の一行に畳まれている
  await tp.evaluate(() => { const r = document.querySelector("#screen-todo .sd-row[data-prep] .sd-hit"); if (r) r.scrollIntoView({ block: "center" }); }); await wait(400);   // 上の表が長い日は、行が画面の下に出る
  const born = await press1(await spotOf("#screen-todo .sd-row[data-prep] .sd-hit"));
  /* 自分で入れた会う予定：今日の板の升（時刻のあるもの）でも、social の記録の行でも同じ小窓。 */
  const mine = await tp.evaluate(() => { const U = KN.util, L = KN.store.social, p = L.list("people").find((x) => x.displayName === "見本の子"); return [L.add("interactions", { date: U.todayKey(), time: "23:30", planned: true, personIds: [p.id], summary: "見本の食事" }), L.add("interactions", { date: U.shiftDay(U.todayKey(), -1), personIds: [p.id], summary: "見本の散歩" })].map((x) => (x && x.id) || x); });
  await tp.evaluate(() => KN.app.showScreen("todo")); await wait(700);
  const meet = await press1(await spotOf("#screen-todo .tl-row.is-social .tl-open"));
  await tp.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("log"); }); await wait(800);
  const walk = await press1(await spotOf('#screen-social .sc-row[data-kind="meet"] .sc-row-hit'));
  c.check("会う予定・会った記録の行：押さえたままで小窓（予定は話すこと、記録は次の予定と贈り物）", [meet, walk].every((m) => m && m.stays === 1 && !m.sheets)
    && meet.say === "電話・メッセージ・話すことを追加・日付を変更・編集・削除" && walk.say === "電話・メッセージ・会う予定を追加・贈り物を記録・日付を変更・編集・削除", JSON.stringify({ mine, meet, walk }));
  c.check("今日の面の誕生日（準備の行）も、押さえたままで小窓が出て残る（電話・完了・日時）", !!born && born.stays === 1 && !born.sheets && /^電話・メッセージ・完了・日時を決める/.test(born.say), JSON.stringify(born));
  await tp.evaluate(() => KN.app.showScreen("prices")); await wait(700);
  const price = await press1(await spotOf("#screen-prices .product-wrap"));
  c.check("価格の行も、押さえたままで小窓が出て残る", !!price && price.n > 1 && price.stays === 1 && !price.sheets, JSON.stringify(price));
  c.check("運ばない一覧（週の一行・人の顔）も、押さえたままで小窓が出て残る", !!line && line.n > 2 && line.stays === 1 && !line.sheets && !!who && who.stays === 1 && who.say === "メール・今日会った・会う予定を追加・贈り物を記録・話すことを追加・近況を記録・編集"
    && !upped, JSON.stringify({ line, who, upped }));

  /* 時刻の車輪：離すと一段でぴったり行に着く・触れれば止まる・回っている途中で決めても行き先の値。 */
  await tp.evaluate(() => { KN.app.showScreen("todo"); window.__at = null; KN.ui.popTime(document.querySelector("#screen-todo .seg-btn"), { value: "11:20", onPick: (v) => { window.__at = v; } }); }); await wait(600);
  const wheel = async (i) => tp.evaluate((i) => { const e = document.querySelectorAll(".note-pop .note-wheel")[i], r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: e.scrollTop }; }, i);
  /* 回す速さは、重い機械でも変わらないよう、手つきの時刻を台本が決める（車輪は e.timeStamp で測る）。 */
  const roll = async (q, dy) => { const t0 = Date.now() / 1000, ev = (type, y, k) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y == null ? [] : [{ x: q.x, y, id: 1 }], timestamp: t0 + k * 0.02 });
    await ev("touchStart", q.y, 0); for (let i = 1; i <= 8; i++) { await ev("touchMove", q.y + dy * i / 8, i); await wait(20); } await ev("touchEnd", null, 8.5); };
  const w1 = await wheel(1);
  await tp.evaluate(() => { const e = document.querySelectorAll(".note-pop .note-wheel")[1]; window.__track = []; const f = () => { window.__track.push(e.scrollTop - (parseFloat(e.style.getPropertyValue("--wheel-off")) || 0)); if (e.isConnected) requestAnimationFrame(f); }; f(); });
  await roll(w1, -90); await wait(1800);
  const ran = await tp.evaluate(() => { const p = window.__track, end = p[p.length - 1]; let back = 0; for (let i = 1; i < p.length; i++) if (p[i] < p[i - 1] - 0.5) back++; return { from: p[0], end, back, off: document.querySelectorAll(".note-pop .note-wheel")[1].style.getPropertyValue("--wheel-off") }; });
  c.check("車輪：離すと、行き過ぎも寄り直しもなく、一段で行に着く", ran.end > ran.from + 80 && ran.end % 40 === 0 && ran.back === 0 && ran.off === "", JSON.stringify(ran));
  await roll(w1, 170); await wait(120); await T("touchStart", w1); await wait(30); const held1 = (await wheel(1)).top; await wait(250); const held2 = (await wheel(1)).top; await T("touchEnd"); await wait(500);
  const nearRow = (await wheel(1)).top;
  c.check("車輪：回っている途中で触れると止まり、離すと近い行へ", Math.abs(held1 - held2) < 1 && nearRow % 40 === 0 && Math.abs(nearRow - held2) <= 20, JSON.stringify({ held1, held2, nearRow }));
  await roll(await wheel(0), -180); const okAt = await spotOf(".note-pop .when-ok"); await T("touchStart", okAt); await wait(30); await T("touchEnd"); await wait(500);
  const hourAt = await tp.evaluate(() => window.__at);
  c.check("車輪：回っている途中で OK を押すと、止まるはずの行の値", !!hourAt && +hourAt.slice(0, 2) >= 14 && !(await menu()).n, hourAt);

  /* 下に出る一言：払えば下がり、「元に戻す」の上から払っても戻さない。少しだけなら元の所へ。 */
  const say = (n) => tp.evaluate((n) => { window.__undo = 0; KN.ui.toast(`完了にしました${n}`, { action: { label: "元に戻す", onClick: () => { window.__undo++; } } }); }, n);
  const toastNow = () => tp.evaluate(() => { const e = document.querySelector(".toast"); return { n: document.querySelectorAll(".toast").length, undo: window.__undo, y: e ? Math.round(e.getBoundingClientRect().y) : null }; });
  await say(1); await wait(400); const t0 = await toastNow(), b0 = await spotOf(".toast-action");
  await T("touchStart", b0); await trail(b0, { x: b0.x, y: b0.y + 14 }); await wait(120); await T("touchEnd"); await wait(500); const t1 = await toastNow();
  await T("touchStart", b0); await trail(b0, { x: b0.x, y: b0.y + 80 }); await T("touchEnd"); await wait(600); const t2 = await toastNow();
  await say(2); await wait(400); const b1 = await spotOf(".toast-msg"); await T("touchStart", b1); await trail(b1, { x: b1.x + 130, y: b1.y + 4 }); await T("touchEnd"); await wait(600); const t3 = await toastNow();
  c.check("下に出る一言：少しだけなら戻り、下か横へ払えば下がる（元に戻すは押されない）", t1.n === 1 && t1.y === t0.y && !t1.undo && !t2.n && !t2.undo && !t3.n && !t3.undo, JSON.stringify({ t0, t1, t2, t3 }));

  /* 打っている最中に、読み返す指が鍵盤の上の端まで来たら、鍵盤をしまう（途中では しまわない）。鍵盤は見立て（上の端 500px）。 */
  await tp.evaluate(() => {
    const box = document.createElement("div"); box.id = "kb-try"; box.style.cssText = "position:fixed;inset:0;overflow:auto;background:#fff;z-index:9999";
    box.innerHTML = '<textarea style="position:sticky;top:20px;height:60px;font-size:16px"></textarea><div style="height:3000px"></div>';
    document.body.append(box); box.scrollTop = 900; box.firstChild.focus({ preventScroll: true });
    window.__vv = Object.getOwnPropertyDescriptor(window, "visualViewport");
    Object.defineProperty(window, "visualViewport", { configurable: true, get: () => ({ offsetTop: 0, height: 500, width: 428, scale: 1, addEventListener() {}, removeEventListener() {} }) });
  });
  await wait(300);
  const typing = () => tp.evaluate(() => ({ kb: document.documentElement.classList.contains("kb-open"), on: document.activeElement === document.querySelector("#kb-try textarea") }));
  const kb0 = await typing(), kq = { x: 200, y: 260 };
  await T("touchStart", kq); await trail(kq, { x: 200, y: 470 }); await wait(80); const kb1 = await typing(); await trail({ x: 200, y: 470 }, { x: 200, y: 540 }); await wait(80); const kb2 = await typing(); await T("touchEnd"); await wait(200);
  await tp.evaluate(() => { document.querySelector("#kb-try").remove(); if (window.__vv) Object.defineProperty(window, "visualViewport", window.__vv); else delete window.visualViewport; }); await wait(200);
  c.check("打っている最中：読み返す指では しまわず、鍵盤の上の端まで来たら しまう", kb0.kb && kb0.on && kb1.on && !kb2.on, JSON.stringify({ kb0, kb1, kb2 }));

  /* 奥へ入った顔は縮んだまま待ち、払って戻るあいだも見え、戻ればすっと元の大きさ（設定の行と同じ）。 */
  await tp.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("people"); window.__came = 0; new MutationObserver((ms) => ms.forEach((m) => { if (m.target.classList && m.target.classList.contains("is-came")) window.__came++; })).observe(document.querySelector("#screen-social"), { subtree: true, attributes: true, attributeFilter: ["class"] }); }); await wait(700);
  const sunk = () => tp.evaluate(() => [...document.querySelectorAll("#screen-social .is-went")].map((e) => `${e.closest(".sc-ghost") ? "後ろ" : "前"}:${e.dataset.id}:${getComputedStyle(e).scale !== "none"}`).join("|"));
  const kid = await spotOf(FACE);
  const kidId = await tp.evaluate((s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length).dataset.id, FACE);
  await T("touchStart", kid); await wait(60); await T("touchEnd"); await wait(120); const goes = await sunk(); await wait(900);
  const mid0 = { x: 90, y: 520 }, mid1 = { x: 300, y: 524 };
  await T("touchStart", mid0); await trail(mid0, mid1); await wait(80); const drags = await sunk(); await T("touchEnd"); await wait(900);
  const rests = await tp.evaluate(() => ({ came: window.__came, left: document.querySelectorAll("#screen-social :is(.is-went, .is-came)").length, up: !!document.querySelector("#screen-social .js-up") }));
  c.check("social：奥へ入った顔は縮んで待ち、払って戻るあいだも見え、戻ればすっと元の大きさ", goes === `後ろ:${kidId}:true` && drags === `後ろ:${kidId}:true` && rests.came > 0 && !rests.left && !rests.up, JSON.stringify({ kidId, goes, drags, rests }));

  /* 日を選ぶ小窓：横に払えば隣の月が指についてきてめくれ、途中で戻せばそのまま。続けて払え、日は選ばれず、小窓の高さは変わらない。 */
  await tp.evaluate(() => { KN.app.showScreen("todo"); window.__day = []; window.__cal = KN.ui.popCalendar(document.querySelector("#head button") || document.body, { value: "2026-12-14", onPick: (k) => window.__day.push(k) }); }); await wait(600);
  const calAt = () => tp.evaluate(() => { const b = document.querySelector(".note-pop.is-cal"), r = b.querySelector(".mp-pane").getBoundingClientRect(); return { ym: b.querySelector(".js-ym").textContent, h: Math.round(b.getBoundingClientRect().height), n: b.querySelectorAll(".pop-cal-day").length, x: r.x, w: r.width, y: r.y + r.height / 2 }; });
  const c0 = await calAt(), cr = { x: c0.x + c0.w - 40, y: c0.y }, cl = { x: c0.x + 60, y: c0.y }, cm = { x: cr.x - 90, y: c0.y };
  await T("touchStart", cr); await trail(cr, cm); await wait(60); const cHalf = await calAt(); await trail(cm, { x: cr.x - 20, y: c0.y }); await wait(120); await T("touchEnd"); await wait(500); const cBack = await calAt();
  for (let i = 0; i < 2; i++) { await T("touchStart", cr); await trail(cr, cl); await T("touchEnd"); await wait(120); } await wait(500); const cTwo = await calAt();
  await T("touchStart", cl); await trail(cl, cr); await T("touchEnd"); await wait(500); const cPrev = await calAt();
  await tp.evaluate(() => document.querySelector(".note-pop.is-cal .js-up").click()); await wait(350);
  const cYear = await tp.evaluate(() => { const b = document.querySelector(".note-pop.is-cal"), o = { ym: b.querySelector(".js-ym").textContent, n: b.querySelectorAll(".mp-cell").length, h: Math.round(b.getBoundingClientRect().height) }; b.querySelectorAll(".mp-cell")[2].click(); return o; }); await wait(400);
  const cMar = await calAt(), picked = await tp.evaluate(() => window.__day.length);
  await tp.evaluate(() => document.querySelector('.note-pop.is-cal [data-day="2027-03-09"]').click()); await wait(400);
  const got = await tp.evaluate(() => ({ day: window.__day.join(), left: document.querySelectorAll(".note-pop.is-cal").length }));
  c.check("日を選ぶ小窓：払えば隣の月・途中で戻せばそのまま・続けて払える。題を押せば月の一覧から選べ、高さは変わらない",
    c0.ym === "2026年12月" && cHalf.n === 62 && cBack.ym === c0.ym && cBack.n === 31 && cTwo.ym === "2027年2月" && cPrev.ym === "2027年1月" && cYear.ym === "2027年" && cYear.n === 12 && cMar.ym === "2027年3月"
      && [cTwo.h, cPrev.h, cYear.h, cMar.h].every((h) => h === c0.h) && picked === 0 && got.day === "2027-03-09" && !got.left, JSON.stringify({ c0, cHalf, cBack, cTwo, cPrev, cYear, cMar, picked, got }));

  /* 押し続けると続けて効く：＋は数が、⌫ は字が。離した指の click は余計に効かず、釦ごと消えたら止まる。 */
  const midOf = (sel) => tp.evaluate((s) => { const e = [...document.querySelectorAll(s)].filter((x) => x.getClientRects().length).pop(), r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  const press = async (sel, ms) => { await T("touchStart", await midOf(sel)); await wait(ms); await T("touchEnd"); await wait(260); };
  await tp.evaluate(() => KN.screens.diet.openDrinkSheet(KN.util.todayKey())); await wait(700);
  await tp.evaluate(() => document.querySelector("#sheet-root .drink-fav .chip").click()); await wait(300);
  const cups = () => tp.evaluate(() => { const v = document.querySelector("#sheet-root .drink-pick .stepper-value"); return v ? parseInt(v.textContent, 10) : 0; });
  const nTap = [await cups()]; await press("#sheet-root .drink-pick .js-plus", 60); nTap.push(await cups());
  await press("#sheet-root .drink-pick .js-plus", 1150); const nHold = await cups(); await wait(400); const nRest = await cups();
  await press("#sheet-root .drink-pick .js-minus", 500 + 160 * (nHold + 3)); const nGone = await cups();
  c.check("＋を押し続けると続けて増え、離せば止まる。−は無くなれば止まる", nTap[1] === nTap[0] + 1 && nHold >= nTap[1] + 3 && nHold <= nTap[1] + 6 && nRest === nHold && nGone === 0, JSON.stringify({ nTap, nHold, nRest, nGone }));
  await tp.keyboard.press("Escape"); await wait(700);
  await tp.evaluate(() => { const i = document.createElement("input"); i.id = "pad-try"; i.className = "input"; i.value = "1234567890"; i.style.cssText = "position:fixed;top:120px;left:20px;z-index:9999"; document.body.append(i); i.focus(); KN.keypad.open(i, {}); i.setSelectionRange(10, 10); }); await wait(500);
  const typed = () => tp.evaluate(() => document.querySelector("#pad-try").value.length);
  await press(".keypad .js-back", 60); const del1 = await typed(); await press(".keypad .js-back", 900); const del2 = await typed(); await wait(300); const del3 = await typed();
  /* 隣へずれたら離した所のキー、キーの中のずれは落とさない、両手の親指が重なっても載せた順に二つとも入る。 */
  const keyMid = async (k) => tp.evaluate((s) => { const r = [...document.querySelectorAll(".keypad .js-grid .key")].find((e) => e.textContent.trim() === s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, k);
  const fresh = () => tp.evaluate(() => { const i = document.querySelector("#pad-try"); i.value = ""; i.setSelectionRange(0, 0); }), shown = () => tp.evaluate(() => document.querySelector("#pad-try").value);
  const k5 = await keyMid("5"), k6 = await keyMid("6"), k1 = await keyMid("1"), k2 = await keyMid("2"), slips = {};
  await fresh(); await T("touchStart", k5); await trail(k5, { x: k5.x + 24, y: k5.y + 4 }); await T("touchEnd"); await wait(200); slips.中 = await shown();
  await fresh(); await T("touchStart", k5); await trail(k5, k6); await wait(60); slips.光る = await tp.evaluate(() => [...document.querySelectorAll(".keypad .key.is-under")].map((e) => e.textContent.trim()).join()); await T("touchEnd"); await wait(200); slips.隣 = await shown();
  const TT = (type, ps) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: ps });
  await fresh(); await TT("touchStart", [{ ...k1, id: 1 }]); await wait(30); await TT("touchStart", [{ ...k1, id: 1 }, { ...k2, id: 2 }]); await wait(30); await TT("touchEnd", [{ ...k2, id: 2 }]); await wait(30); await TT("touchEnd", []); await wait(300); slips.両手 = await shown();
  /* 遅れて来た click で二重に入らない・同じキーに親指が二つ載っても二つ・離した知らせの来なかった指は、あとから入らない。 */
  const both = async (a, b) => { await fresh(); await TT("touchStart", [{ ...a, id: 1 }]); await wait(30); await TT("touchStart", [{ ...a, id: 1 }, { ...b, id: 2 }]); await wait(30); await TT("touchEnd", [{ ...b, id: 2 }]); await wait(30); await TT("touchEnd", []); };
  await both(k1, k2); await wait(90);
  for (const type of ["mousePressed", "mouseReleased"]) await cdp.send("Input.dispatchMouseEvent", { type, ...k2, button: "left", clickCount: 1 });
  await wait(200); slips.遅れ = await shown();
  await both(k1, { x: k1.x + 6, y: k1.y + 6 }); await wait(300); slips.同じ = await shown();
  await fresh(); await tp.evaluate(() => [...document.querySelectorAll(".keypad .js-grid .key")].find((e) => e.textContent.trim() === "9").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 99, pointerType: "touch", isPrimary: true })));
  await wait(1100); await T("touchStart", k1); await wait(40); await T("touchEnd"); await wait(250); slips.居ない指 = await shown();
  c.check("電卓：遅れて来た click で二重に入らず、同じキーに二つ載れば二つ、居なくなった指のキーは入らない", slips.遅れ === "12" && slips.同じ === "11" && slips.居ない指 === "1", JSON.stringify(slips));
  c.check("電卓：キーの中のずれは落とさず、隣へずれたら離した所のキー、両手の親指が重なっても載せた順に二つとも入る", slips.中 === "5" && slips.光る === "6" && slips.隣 === "6" && slips.両手 === "12", JSON.stringify(slips));
  await tp.evaluate(() => { KN.keypad.close(); document.querySelector("#pad-try").remove(); }); await wait(400);
  c.check("⌫ を押し続けると続けて消え、離せば止まる（軽く押せば一字だけ）", del1 === 9 && del2 <= 6 && del2 >= 3 && del3 === del2, JSON.stringify({ del1, del2, del3 }));

  /* からだの推移：なぞると、いちばん近い日の値が出る（日はめくれない）。 */
  await tp.evaluate(() => { const S = KN.store, U = KN.util; for (let i = 6; i >= 0; i--) S.addWeight({ day: U.shiftDay(U.todayKey(), -i), kg: 70 + i / 10, meal: "before" }); KN.app.showScreen("diet"); });
  await wait(900);
  await tp.evaluate(() => document.querySelector('#screen-diet .js-range [data-id="7"]').click()); await wait(500);
  const plot = await tp.evaluate(() => { const e = document.querySelector("#screen-diet .js-chart"), s = KN.app.scrollerOf(e.closest(".screen")); s.scrollTop += e.getBoundingClientRect().top - 300; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; });
  const read = () => tp.evaluate(() => { const g = document.querySelector("#screen-diet .diet-graph"); return { on: g.classList.contains("is-reading"), v: g.querySelector(".hl-read-v b") && g.querySelector(".hl-read-v b").textContent, sel: document.querySelector("#screen-diet .cal .is-sel, #screen-diet .is-picked") ? 1 : 0, top: KN.app.scrollerOf(g.closest(".screen")).scrollTop }; });
  const px = (f, dy = 0) => ({ x: plot.x + plot.w * f, y: plot.y + 90 + dy });
  await wait(300);
  await T("touchStart", px(.95)); await wait(30); await trail(px(.95), px(.55)); await wait(80); const midv = await read(); await trail(px(.55), px(.1, 70)); await wait(80); const endv = await read(); await T("touchEnd"); await wait(250); const freed = await read();
  c.check("推移：横へなぞると近い日の値、下へずれても頁は動かず、離すと消える", midv.on && +midv.v > 70 && +midv.v < 70.6 && endv.v === "70.6" && endv.top === midv.top && !freed.on, JSON.stringify({ midv, endv, freed }));
  await T("touchStart", px(.95)); await wait(60); await T("touchEnd"); await wait(200); const tapv = await read(); await wait(1900); const later = await read();
  await T("touchStart", px(.5)); await wait(20); await trail(px(.5), px(.5, 90)); await T("touchEnd"); await wait(500); const pan = await read();
  c.check("推移：軽く押すと読めるあいだ残る。縦に動かせば頁の送り", tapv.on && tapv.v === "70.0" && !later.on && !pan.on && pan.top < later.top, JSON.stringify({ tapv, later, pan }));

  /* スイッチ（設定の「カレンダー」）：払って切り替える・押すとつまみが滑る。 */
  await tp.evaluate(() => KN.app.showScreen("settings")); await wait(500);
  await tp.evaluate(() => document.querySelector('#screen-settings .set-row[data-page="look"]').click()); await wait(700);
  const sw = (center) => tp.evaluate((center) => {
    const b = [...document.querySelectorAll('[role="switch"]')].find((e) => e.textContent.trim() === "カレンダー" && e.getClientRects().length);
    if (!b) return { gone: true };
    if (center) b.scrollIntoView({ block: "center" });
    const p = b.querySelector(".toggle"), k = p.querySelector(".toggle-knob"), r = p.getBoundingClientRect();
    return { on: b.getAttribute("aria-checked") === "true", x: r.x + r.width / 2, y: r.y + r.height / 2, knob: Math.round(k.getBoundingClientRect().x - r.x), layers: document.querySelectorAll("#screen-settings .set-layer").length };
  }, center);
  await sw(true); await wait(300);
  const sw0 = await sw(), swipeSw = async (dxs) => { const s = await sw(); await T("touchStart", s); await wait(20); for (const d of dxs) { await T("touchMove", { x: s.x + d, y: s.y }); await wait(16); } await T("touchEnd"); await wait(700); return sw(); };
  const swL = await swipeSw([-10, -20, -30, -40]), swBack = await swipeSw([10, 20, 30, 16, 2]), swR = await swipeSw([15, 40, 80, 120]);
  c.check("スイッチ：左へ払えば切・行って戻せばそのまま・右へ払えば入（前の画面へは戻らない）",
    sw0.on === true && swL.on === false && swBack.on === false && swR.on === true && swR.layers === sw0.layers, JSON.stringify({ sw0, swL, swBack, swR }));
  await tp.evaluate(() => {
    window.__knob = [];
    const go = () => {
      const b = [...document.querySelectorAll('[role="switch"]')].find((e) => e.textContent.trim() === "カレンダー" && e.getClientRects().length), k = b && b.querySelector(".toggle-knob");
      if (k) window.__knob.push(Math.round(k.getBoundingClientRect().x - k.parentElement.getBoundingClientRect().x));
      if (window.__knob.length < 60) requestAnimationFrame(go);
    };
    document.addEventListener("click", () => setTimeout(() => requestAnimationFrame(go), 20), { once: true, capture: true });
  });
  const sp = await sw(); await T("touchStart", sp); await wait(40); await T("touchEnd"); await wait(900);
  const slid = await tp.evaluate(() => [...new Set(window.__knob)]);
  c.check("スイッチ：押すとつまみが滑る（組み直された行でも跳ばない）", (await sw()).on === false && slid.length >= 4, JSON.stringify(slid));

  /* 釦は、指が少し滑っても・別の指が画面に触れていても、ちょうど一度効く（純正の釦と同じ。motion.js の downs）。
     面や紙を動かした指・二本で送った指・休めていた指では効かない。 */
  {
    await tp.evaluate(() => {
      window.__hits = [];
      document.addEventListener("click", (e) => { const b = e.target.closest("button, a"); window.__hits.push(b ? b.dataset.tab || b.getAttribute("aria-label") || b.textContent.trim().slice(0, 12) : "-"); }, true);
      KN.app.showScreen("list");
    });
    await wait(700);
    const hits = async () => tp.evaluate(() => window.__hits.splice(0).join()), here = () => tp.evaluate(() => (document.querySelector('.tab[aria-selected="true"]') || { dataset: {} }).dataset.tab);
    const sheetsNow = () => tp.evaluate(() => document.querySelectorAll(".sheet.is-open").length), tabAt = (n) => spotOf(`.tab[data-tab="${n}"]`);
    const blank = () => tp.evaluate(() => { for (let y = 200; y < 700; y += 12) for (let x = 6; x < innerWidth; x += 40) { const e = document.elementFromPoint(x, y); if (e && !e.closest("button, a, input, textarea, [role='button'], .sheet, .cal, [data-todo-id], .item-wrap")) return { x, y }; } return { x: 4, y: 300 }; });
    const by = (a, dx, dy) => ({ x: a.x + dx, y: a.y + dy }), P = (a, id) => ({ ...a, id });
    const slipTo = async (a, b) => { await T("touchStart", a); await trail(a, b); const on = await tp.evaluate(() => [...document.querySelectorAll(".tab.is-held")].map((e) => e.dataset.tab).join()); await T("touchEnd"); await wait(500); return on; };
    /* 二本目の指で押す。一本目は、何も無い所に休める。 */
    const second = async (a, ms = 60) => { const r = await blank(); await TT("touchStart", [P(r, 1)]); await wait(700); await TT("touchStart", [P(r, 1), P(a, 2)]); await wait(ms); await TT("touchEnd", [P(a, 2)]); await wait(250); const h = await hits(); await TT("touchEnd", []); await wait(450); return `${h}${await hits() ? "＋" : ""}`; };
    const tapN = await tabAt("notes"), held1 = await slipTo(tapN, by(tapN, 24, 4)), slip1 = [held1, await hits(), await here()].join(" ");
    const tapS = await tabAt("social"), held2 = await slipTo(tapS, by(tapS, 0, -110)), slip2 = [held2, await hits(), await here()].join(" ");
    c.check("釦の滑り：24px なら効き（席はふくらんだまま）、大きく外れれば効かない", slip1 === "notes notes notes" && slip2 === "  notes", JSON.stringify([slip1, slip2]));
    const two1 = `${await second(await tabAt("todo"))} ${await here()}`;
    await tp.evaluate(() => { KN.app.showScreen("list"); window.__hits = []; }); await wait(700);
    const rowAt = await spotOf("#screen-list .item-wrap .item-body", 1), two2 = [(await second(rowAt)).split(",").length, await sheetsNow()].join();
    const xAt = await spotOf(".sheet.is-open .js-close");
    await T("touchStart", xAt); for (let i = 1; i <= 8; i++) { await T("touchMove", by(xAt, 0, 3 * i)); await wait(40); } await wait(120); await T("touchEnd"); await wait(500);
    const pulled = [await hits(), await sheetsNow()].join(" ");
    await slipTo(xAt, by(xAt, -24, 3)); await wait(300);
    const shut = [(await hits()).split(",").length, await sheetsNow()].join(" ");
    c.check("別の指が触れていても、席も一覧の行も、ちょうど一度効く", two1 === "todo todo" && two2 === "1,1", JSON.stringify([two1, two2]));
    c.check("紙の ×：横へ滑っても閉じ、下へ引いた指では閉じない（紙が付いてきて戻る）", pulled === " 1" && shut === "1 0", JSON.stringify([pulled, shut]));
    const idle = await second(rowAt, 800), scr0 = await tp.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-list")).scrollTop);
    const r1 = rowAt, r2 = by(rowAt, 60, 90);
    await TT("touchStart", [P(r1, 1)]); await wait(20); await TT("touchStart", [P(r1, 1), P(r2, 2)]);
    for (let i = 1; i <= 6; i++) { await TT("touchMove", [P(by(r1, 0, -12 * i), 1), P(by(r2, 0, -12 * i), 2)]); await wait(16); }
    await TT("touchEnd", []); await wait(500);
    const both2 = [await hits(), await sheetsNow()].join(" ");
    c.check("休めていた指・二本で送った指を離しても、行は開かない", idle === "" && both2 === " 0", JSON.stringify([idle, both2, scr0]));
    await tp.evaluate(() => KN.app.showScreen("diet")); await wait(700);
    await tp.evaluate(() => { if (![...document.querySelectorAll("#head .cal-day")].some((e) => e.getClientRects().length)) document.querySelector("#head .js-day-title").click(); }); await wait(900);   // 畳んであれば開く
    await hits();
    const dayAt = await spotOf("#head .cal-day", 4), wk0 = await tp.evaluate(() => document.querySelector("#head .cal-day").dataset.day || document.querySelector("#head .cal-day").getAttribute("aria-label"));
    await T("touchStart", dayAt); await trail(dayAt, by(dayAt, -24, 2)); await wait(120);
    const tabT = await tabAt("todo");   // 暦を払っている最中の、別の指
    await TT("touchStart", [P(by(dayAt, -24, 2), 1), P(tabT, 2)]); await wait(50); await TT("touchEnd", [P(tabT, 2)]); await wait(120); await TT("touchEnd", []); await wait(700);
    const swiped = [await hits(), await here(), wk0 === await tp.evaluate(() => document.querySelector("#head .cal-day").dataset.day || document.querySelector("#head .cal-day").getAttribute("aria-label"))].join(" ");
    c.check("暦を払いかけて戻した指では日を選ばず、払っている最中の別の指でも席は替わらない", swiped === " diet true", swiped);
  }

  /* ‹ を押さえると、来た道が近い順に出て、選べばそこまで一度に戻る（純正の戻る釦と同じ）。早く離せば、いつもの一つ前。 */
  {
    const names = () => tp.evaluate(() => [...document.querySelectorAll(".note-pop.is-open .note-pop-item")].map((e) => e.textContent.trim()).join("/"));
    const setNow = () => tp.evaluate(() => { const l = [...document.querySelectorAll("#screen-settings .set-layer")]; return [KN.app.activeScreen(), l.length, l[l.length - 1].querySelector(".js-nav-title").textContent].join(" "); });
    const deep = async () => { await tp.evaluate(() => { KN.app.showScreen("diet"); KN.app.showScreen("settings"); KN.screens.settings.goTo([{ id: "" }, { id: "keep" }, { id: "device" }, { id: "dropbox" }]); }); await wait(700); return spotOf("#screen-settings .set-layer:last-child .js-back"); };
    const b1 = await deep();
    await T("touchStart", b1); await wait(80); await T("touchEnd"); await wait(800);
    const short = await setNow();
    await T("touchStart", b1); await wait(900);
    const list = await names();
    await trail(b1, await spotOf(".note-pop.is-open .note-pop-item", 1)); await T("touchEnd"); await wait(900);
    const slid = await setNow();
    await deep(); await T("touchStart", b1); await wait(900); await T("touchEnd"); await wait(300);
    const stays = await names();
    const last = await spotOf(".note-pop.is-open .note-pop-item", 3); await T("touchStart", last); await wait(60); await T("touchEnd"); await wait(900);
    const out = await tp.evaluate(() => KN.app.activeScreen());
    c.check("設定の ‹：早く離せば一つ前、押さえると来た道（近い順）、なぞって離した所まで一度に戻る", short === "settings 3 ストレージ" && list === "バックアップ/Settings/health" && slid === "settings 1 Settings", JSON.stringify([short, list, slid]));
    c.check("設定の ‹：指を離しても一覧は残り、いちばん下は歯車を押した画面", stays === "ストレージ/バックアップ/Settings/health" && out === "diet", JSON.stringify([stays, out]));
    await tp.evaluate(() => { const L = KN.store.social, p = L.list("people").find((x) => x.displayName === "見本の道") || L.add("people", { displayName: "見本の道", groups: ["友人"] }); KN.app.showScreen("social"); KN.screens.social.toFace("people"); KN.screens.social.openPerson(p.id || p); }); await wait(700);
    await tp.evaluate(() => KN.screens.social.toFace("tree")); await wait(900);
    const up = await spotOf("#screen-social .sc-sheet:not(.sc-ghost) .js-up"); await T("touchStart", up); await wait(900);
    const road = [await names(), await tp.evaluate(() => document.querySelectorAll(".note-pop.is-open").length)].join(" ");
    await T("touchEnd"); await wait(200); await tp.keyboard.press("Escape"); await wait(300);
    c.check("social の ‹ も同じ（一覧の長押しと重ならず、小窓は一つ）", road === "見本の道/人物 1", road);
  }

  /* 面が替わったばかりの、同じ所への素早い二度目は、押したことにしない（純正は、面が替わるあいだ押せない）。人の顔の二度押しが
     頁の「電話」に、× の二度押しが下の一覧の札に落ちていた。 */
  {
    await tp.evaluate(() => { window.__on = []; window.addEventListener("click", (e) => { const b = e.target.closest("a[href], button"); if (e.target.closest('a[href]:not([href^="#"])')) e.preventDefault(); if (e.isTrusted) window.__on.push(b && b.getAttribute("href") ? b.getAttribute("href").split(":")[0] : "押"); }, true);
      const L = KN.store.social; for (let i = 0; i < 150; i++) L.add("people", { displayName: "見本の列" + i, groups: ["友人"], contacts: [{ kind: "tel", value: "000-0000-0000" }] }); });
    const hits = () => tp.evaluate(() => window.__on.splice(0).join()), press = async (p, gap = 0) => { await T("touchStart", p); await wait(40); await T("touchEnd"); await wait(gap); };
    const twice = async (p, gap = 110) => { await hits(); await press(p, gap); await press(p, 900); return hits(); };
    const now = () => tp.evaluate(() => [document.querySelectorAll(".sheet.is-open").length, document.querySelectorAll("#screen-settings .set-layer").length, KN.app.activeScreen(), /INPUT|TEXTAREA/.test(document.activeElement.tagName) ? "欄" : "-"].join(" "));
    const seat = async (id, ms = 700) => { await tp.evaluate((id) => { KN.app.showScreen("diet"); KN.app.showScreen(id); }, id); await wait(ms); };

    await seat("list"); const row = await spotOf("#screen-list .item-wrap .item-body", 1), l1 = [await twice(row), await now()].join(" ");
    const shut = await spotOf(".sheet.is-open .js-close"), l2 = [await twice(shut, 200), await now()].join(" ");
    c.check("行・紙の × を素早く二度押しても、二度目は開いた紙の欄にも、下の一覧の札にも落ちない", l1.startsWith("押 1 ") && l1.endsWith("list -") && l2.startsWith("押 0 ") && l2.endsWith("list -"), JSON.stringify([l1, l2]));

    await seat("social"); await tp.evaluate(() => KN.screens.social.toFace("people")); await wait(700);
    const ps = await tp.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }).filter((q) => q.y > 200 && q.y < innerHeight - 90), FACE);
    const calls = []; for (const q of ps.slice(0, 5)) { calls.push(await twice(q, 90)); await tp.evaluate(() => KN.screens.social.toFace("people")); await wait(500); }
    c.check("人の顔を素早く二度押しても、頁の「電話」には落ちない", ps.length > 3 && calls.every((x) => x === "押" || x === ""), JSON.stringify(calls));

    await seat("settings"); await tp.evaluate(() => KN.screens.settings.goTo([{ id: "" }, { id: "keep" }, { id: "device" }, { id: "dropbox" }])); await wait(700);
    const up = await spotOf("#screen-settings .set-layer:last-child .set-back"), s1 = [await twice(up), (await now()).split(" ")[1]].join(" ");
    const into = await spotOf("#screen-settings .set-layer:last-child .set-row"); await hits(); await press(into, 90); await press(up, 900);
    const s2 = [await hits(), (await now()).split(" ")[1]].join(" ");
    c.check("‹ を続けて押せば二つ戻り、開きかけの面の ‹（別の所）もすぐ効く", s1 === "押,押 2" && s2 === "押,押 2", JSON.stringify([s1, s2]));

    /* こちらが送っている面（席をもう一度押して頭へ）も、指で流した面も、触れた所で止まり、その指では何も始まらない。 */
    const topOf = () => tp.evaluate(() => Math.round(KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop)), pops = () => tp.evaluate(() => document.querySelectorAll(".note-pop").length);
    await seat("social"); await tp.evaluate(() => KN.screens.social.toFace("people")); await wait(700);
    await tp.evaluate(() => { const e = KN.app.scrollerOf(document.querySelector(".screen.is-active")); e.scrollTop = e.scrollHeight; }); await wait(400);
    const deep = await topOf(), mid = { x: 150, y: 480 };
    await tp.evaluate(() => KN.app.glideToTop(KN.app.scrollerOf(document.querySelector(".screen.is-active")))); await wait(90); await hits();
    await T("touchStart", mid); await wait(60); const g1 = await topOf(); await wait(800); const g2 = await topOf(), held = await pops(); await T("touchEnd"); await wait(400);
    c.check("頭へ送る途中で触れると、その場で止まる（行は開かず、休めても小窓は出ない）", deep > 300 && g1 > 0 && g1 < deep && Math.abs(g2 - g1) < 2 && !held && await hits() === "" && Math.abs(await topOf() - g1) < 2, JSON.stringify([deep, g1, g2, held]));
    /* 払いの速さは、重い機械でも変わらないよう、手つきの時刻を台本が決める。流れているのを見てから触る。 */
    const flick = async () => { const t0 = Date.now() / 1000 - 0.1, ev = (type, y, k) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 150, y, id: 1 }] : [], timestamp: t0 + k * 0.012 });
      await tp.evaluate(() => { KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop = 0; }); await wait(300);
      await ev("touchStart", 640, 0); for (let i = 1; i <= 6; i++) await ev("touchMove", 640 - 50 * i, i); await ev("touchEnd", 0, 7);
      const a = await topOf(); await wait(40); return await topOf() > a; };
    let flows = false; for (let i = 0; i < 4 && !flows; i++) flows = await flick();
    const f0 = await topOf(); await T("touchStart", mid); await wait(60); const f1 = await topOf(); await wait(800); const f2 = await topOf(), rest = await pops(); await T("touchEnd"); await wait(400);
    c.check("流れている一覧を止めた指を休めても、小窓は出ない", flows && f1 >= f0 && f2 === f1 && !rest && await hits() === "", JSON.stringify([flows, f0, f1, f2, rest]));
    /* 流れている最中に裏で記録が変わる（からだの便・ほかの端末）：面は止まらず、止まってから一度だけ組む。 */
    let ran = null;
    for (let i = 0; i < 4 && !ran; i++) if (await flick()) ran = await tp.evaluate(() => new Promise((ok) => {
      const sc = () => KN.app.scrollerOf(document.querySelector(".screen.is-active")), scr = KN.screens.social, own = scr.render, from = sc().scrollTop;
      let n = 0, at = null;
      scr.render = function (...a) { n++; at = sc().scrollTop; return own.apply(this, a); };
      KN.store.update(() => {});
      const now = n;
      setTimeout(() => { scr.render = own; ok({ now, n, ran: Math.round((at == null ? from : at) - from), kept: Math.abs(sc().scrollTop - at) < 2 }); }, 2500);
    }));
    c.check("流れている最中に裏で記録が変わっても流れ続け、止まってから一度だけ組む（位置はそのまま）", !!ran && ran.now === 0 && ran.n === 1 && ran.ran > 20 && ran.kept, JSON.stringify(ran));
    /* 押さえているあいだに席が組み直される（行も器も別の物になり、離した知らせがその行へ届かない）：短く押しただけなら、小窓は開かない。 */
    await seat("diet"); const ghosts = [];
    for (const q of ["#screen-diet .diet-slot-view", "#screen-diet .hl-cell, #screen-diet .hl-hero"]) {
      const at = await spotOf(q); if (!at) { ghosts.push(`${q} 無い`); continue; }
      await T("touchStart", at); await wait(90); await tp.evaluate(() => KN.screens.diet.render()); await wait(30); await T("touchEnd"); await wait(900);
      if (await pops()) ghosts.push(q);
      await tp.evaluate(() => { KN.ui.closePops(); KN.ui.closeSheets(); if (document.activeElement) document.activeElement.blur(); }); await wait(400);
    }
    c.check("押さえているあいだに組み直された行から、小窓は開かない", !ghosts.length, ghosts.join(" ｜ "));
    await seat("social"); await tp.evaluate(() => KN.screens.social.toFace("people")); await wait(700); await hits();

    await tp.evaluate(() => { window.__put = []; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (x) => { window.__put.push(x); return Promise.resolve(); } } }); KN.app.scrollerOf(document.querySelector(".screen.is-active")).scrollTop = 0; }); await wait(300);
    const who = await tp.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => /見本の列/.test(x.textContent)); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, FACE); await wait(300);
    await press(who, 900); const tel = await spotOf('#screen-social .sc-reach-b[href^="tel:"]'); await hits();
    await T("touchStart", tel); await wait(900); const label = await tp.evaluate(() => [...document.querySelectorAll(".note-pop.is-open .note-pop-item")].map((e) => e.textContent.trim()).join("/")); await T("touchEnd"); await wait(200);
    await press(await spotOf(".note-pop.is-open .note-pop-item"), 400); const put = [await hits(), await tp.evaluate(() => window.__put.join())].join(" "); await press(tel, 200);
    c.check("連絡の釦：押さえると写せて電話へは行かず、押せば電話", label === "番号をコピー" && !/tel/.test(put) && put.endsWith(" 000-0000-0000") && await hits() === "tel", JSON.stringify([label, put]));

    /* パソコン：一覧を二度押しする癖でも、開いた紙は閉じず、名の欄にも入らない。 */
    await page.evaluate(() => { document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click()); KN.app.showScreen("diet"); KN.app.showScreen("list"); }); await wait(700);
    const m = await page.evaluate(() => { const r = document.querySelectorAll("#screen-list .item-wrap .item-body")[1].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.click(m.x, m.y); await wait(110); await page.mouse.click(m.x, m.y); await wait(800);
    const dbl = await page.evaluate(() => [document.querySelectorAll(".sheet.is-open").length, /INPUT|TEXTAREA/.test(document.activeElement.tagName) ? "欄" : "-"].join(" "));
    c.check("マウスの二度押しも同じ", dbl === "1 -", dbl);
  }

  errors.push(...t.errors);
  await t.browser.close();

  c.check("エラーが無い", !errors.length, errors.join(" | "));
  await browser.close();
  c.done();
})();
