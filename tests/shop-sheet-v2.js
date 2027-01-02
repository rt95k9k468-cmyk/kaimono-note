/* V23 買うものの紙：足す紙と直す紙を、やることの紙と同じ形に（docs/roadmap-2.0.md の V23・
   docs/shopping.md の末の節）。2026年10月4日。V26（10月5日）で既定に。

   - 足す紙も直す紙も、頭（絵・名前・名前の右に小さな★）＋カテゴリの札＋メモ
   - 足す紙：名前からカテゴリと絵を推す（ひらがなの品もカタカナの手がかりに当たる。点検5）・★とメモを付けて足せる
   - 直す紙：★は行の★（R5 から名前の横の小さな印。行にボタンは無い）・カテゴリは小窓で選ぶ（手で選んだ印が付く）・名前を直せる・
     メモが残る・数量を出さない・⋯ の「買うものから外す」（元に戻せる）・値段の欄は下に
   - 絵を押すと絵を選ぶ紙

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/shop-sheet-v2.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("shop-sheet-v2");
  const { browser, page, errors } = await open();

  const toList = async () => {
    await page.evaluate(() => KN.app.showScreen("todo"));
    await page.waitForTimeout(200);
    await page.evaluate(() => KN.app.showScreen("list"));
    await page.waitForTimeout(600);
  };
  const top = () => page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet.is-open")].pop();
    if (!s) return null;
    return {
      hero: !!s.querySelector(".pd-hero"),
      name: !!s.querySelector(".pd-hero .js-name"),
      fav: !!s.querySelector(".pd-hero .pd-fav"),
      cat: !!s.querySelector(".js-row-cat"),
      memo: !!s.querySelector(".js-memo"),
      qty: !!s.querySelector(".js-minus"),
      oldFav: !!s.querySelector(".fav-toggle"),
      price: !!s.querySelector(".price-add .js-price"),
    };
  });
  const closeTop = async () => {
    await page.evaluate(() => { const s = [...document.querySelectorAll(".sheet.is-open")].pop(); if (s) s.querySelector(".js-close").click(); });
    await page.waitForTimeout(500);
  };

  await page.evaluate(() => KN.store.loadSample());
  await toList();

  /* ---- 足す紙 ---- */
  await page.click("#dock .add-fab");
  await page.waitForTimeout(800);
  const a1 = await top();
  t.check("足す紙は頭・名前・★・カテゴリ・メモ", a1 && a1.hero && a1.name && a1.fav && a1.cat && a1.memo && !a1.oldFav && !a1.qty, JSON.stringify(a1));
  const lay = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet.is-open")].pop();
    const n = s.querySelector(".pd-hero .js-name").getBoundingClientRect();
    const f = s.querySelector(".pd-hero .pd-fav").getBoundingClientRect();
    return { right: f.left >= n.right - 1, same: Math.abs((f.top + f.bottom) / 2 - (n.top + n.bottom) / 2) < 12, w: s.querySelector(".pd-hero .pd-fav svg").getBoundingClientRect().width, focus: document.activeElement === s.querySelector(".js-name"), nh: n.height };
  });
  t.check("★は名前の右に小さく", lay.right && lay.same && lay.w <= 24, JSON.stringify(lay));
  t.check("名前の欄の当たりは 44px（redesign 11節）", lay.nh >= 44, JSON.stringify(lay));
  t.check("初めの欄は名前", lay.focus);
  await page.keyboard.type("詰め替え洗剤テスト");
  await page.waitForTimeout(400);
  const guess = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet.is-open")].pop();
    return { cat: s.querySelector(".js-cat-v").textContent, mark: !!s.querySelector(".pd-hero .hero-node svg") };
  });
  t.check("名前からカテゴリと絵を推す", guess.cat === "掃除・洗剤" && guess.mark, JSON.stringify(guess));
  /* 点検5：カタカナの手がかりはひらがなで打った品にも当たる。逆（ひらがなの「とり」→ トリートメント）は当てない。 */
  const kana = await page.evaluate(() => { const g = KN.store.guessCategory; return [g("ばなな"), g("ﾊﾞﾅﾅ"), g("トリートメント")]; });
  t.check("点検5：ばなな・ﾊﾞﾅﾅ は野菜・くだもの、トリートメントは肉に当たらない", kana[0] === "c-veg" && kana[1] === "c-veg" && kana[2] !== "c-meat", JSON.stringify(kana));
  /* 名前から棚：絵の見出しを読み替える（store.js の SECTION_SHELF）。前の言葉の表は、よくある品の半分を「その他」に入れていた。 */
  const shelf = await page.evaluate(() => {
    const X = { veg: "大根 ごぼう ほうれん草 水菜 にんにく オレンジ なす 梨 枝豆 ミニトマト カット野菜 ベビーリーフ", meat: "ささみ さば たこ たらこ ほたて はまぐり カルビ 豚こま 鯛",
      cold: "牛乳 豆腐 厚揚げ こんにゃく キムチ ちくわ プリン 冷凍うどん 冷凍ブロッコリー 冷凍食品 餃子", food: "米 食パン 餅 みりん 料理酒 酢 すし酢 天ぷら粉 桃缶 さば缶 キムチ鍋の素 のり ツナ缶 コンソメ ポテチ せんべい ガム ペンネ ナッツ",
      drink: "水 お茶 コーヒー ビール 玄米茶 シャンパン スーパードライ ポカリスエット", daily: "ラップ 食品ラップ 電池 石けん 綿棒 歯磨き粉 化粧水 猫の砂 犬のおやつ 封筒 フライパン 洗濯ネット",
      clean: "洗剤 食洗機用洗剤 ティッシュ ゴミ袋 重曹 トイレマジックリン アリエール", health: "マスク おむつ おしりふき 目薬 カイロ 湿布 パンパース 痛み止め", other: "ナゾの品" };
    const bad = [], S = KN.store; let n = 0;
    Object.entries(X).forEach(([c, v]) => v.split(" ").forEach((w) => { n++; if (S.guessCategory(w) !== `c-${c}`) bad.push(`${w}→${S.guessCategory(w)}`); }));
    const own = ["お菓子", "お酒", "パン", "ペット用品"].map((name, i) => ({ id: `c-own${i}`, name, emoji: "", color: "", order: 30 + i }));
    S.update((s) => { s.categories.push(...own); });
    const mine = ["ポテチ", "ワイン", "クロワッサン", "猫の砂", "米", "大根"].map((w) => S.getCategory(S.guessCategory(w)).name).join();
    S.update((s) => { s.categories = s.categories.filter((c) => !/^c-own/.test(c.id)); });
    return { n, bad, mine };
  });
  t.check("名前から棚：よくある品がぜんぶ、店の棚どおり", shelf.bad.length === 0, `${shelf.n}品 ${shelf.bad.join(" ")}`);
  t.check("自分で作った棚（お菓子・お酒・パン・ペット用品）があれば、そちらへ", shelf.mine === "お菓子,お酒,パン,ペット用品,食品,野菜・くだもの", shelf.mine);
  await page.click(".sheet.is-open .pd-fav");
  const hop = await page.evaluate(async () => {   // V27：足す紙のメモは札を押すと欄が出る
    const s = document.querySelector(".sheet.is-open"), b = s.querySelector(".sheet-body"); let top = 0;
    s.querySelector(".js-memo-chip").click();
    for (let i = 0; i < 30; i++) { await new Promise((r) => requestAnimationFrame(r)); top = Math.max(top, b.scrollTop); }
    return { top, add: s.querySelector(".js-add").getClientRects().length };
  });
  t.check("メモの欄が開いて紙が伸びるあいだ、中身は跳ね上がらず「追加」も残る", hop.top < 2 && hop.add === 1, JSON.stringify(hop));
  await page.fill(".sheet.is-open .js-memo", "大きいほう");
  await page.click(".sheet.is-open .js-add");
  await page.waitForTimeout(600);
  const added = await page.evaluate(() => {
    const S = KN.store;
    const p = S.get().products.find((x) => x.name === "詰め替え洗剤テスト");
    const it = p && S.get().items.find((i) => i.productId === p.id);
    return p && it ? { cat: S.getCategory(p.categoryId).name, fav: !!it.fav, memo: it.memo, id: it.id } : null;
  });
  t.check("★とメモを付けて足せる", added && added.fav && added.memo === "大きいほう" && added.cat === "掃除・洗剤", JSON.stringify(added));
  /* 前の推しで「その他」に入った品：記録は勝手に変えない。棚の頭の「棚に分ける」を押したときだけ移し、元に戻せる。手で「その他」を選んだ品は動かさない。 */
  const stray = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const put = (name, o) => { const p = S.addProduct({ name, categoryId: "c-other" }); if (o) S.update((s) => { s.products.find((x) => x.id === p.id).catManual = true; }); S.addItem(p.id); return p.id; };
    const ids = [put("だいこん"), put("みりん"), put("ナゾの品"), put("綿棒", 1)], at = () => ids.map((id) => S.getProduct(id).categoryId.slice(2)).join();
    await wait(300); const btn = () => document.querySelector("#screen-list .shelf-sort"), was = at();
    btn().scrollIntoView({ block: "center" }); await wait(200);
    await Promise.all(btn().closest(".shelf-head").getAnimations().map((m) => m.finished.catch(() => 0)));   // 動き（520ms）の終わり際に測ると、丸めで 43.99997 になって時々赤い
    const r = btn().getBoundingClientRect(), hit = [r.top + 1, r.bottom - 2].every((y) => document.elementFromPoint(r.left + r.width / 2, y) === btn());   // 隣の行に覆われず、箱の全部が効く
    btn().click(); await wait(500); const now = at(), gone = !btn();
    [...document.querySelectorAll(".toast button")].pop().click(); await wait(500); const back = at(), again = !!btn();
    S.update((s) => { s.items = s.items.filter((i) => !ids.includes(i.productId)); s.products = s.products.filter((p) => !ids.includes(p.id)); }); await wait(200);
    return { was, now, gone, back, again, h: hit && r.height };
  });
  t.check("「その他」の品は、押したときだけ棚に分かれ、元に戻せる", stray.was === "other,other,other,other" && stray.now === "veg,food,other,other" && stray.gone && stray.back === stray.was && stray.again && stray.h >= 44, JSON.stringify(stray));

  /* 点検4：「トマト 3個 298円」は品名トマト・数はメモ・値段は一言の「298円を記録」から品物の紙の値段の欄へ（店は紙で選ぶ）。 */
  await page.waitForTimeout(400);
  await page.click("#dock .add-fab");
  await page.waitForTimeout(800);
  await page.keyboard.type("トマト 3個 298円");
  await page.click(".sheet.is-open .js-add");
  await page.waitForTimeout(900);
  const tom = await page.evaluate(() => {
    const S = KN.store, p = S.get().products.find((x) => x.name === "トマト");
    const it = p && S.get().items.find((i) => i.productId === p.id && !i.checked);
    const act = [...document.querySelectorAll("#toast-root .toast:not(.is-out) .toast-action")].map((b) => b.textContent);
    return { name: !!p, odd: S.get().products.some((x) => /298円/.test(x.name)), memo: it && it.memo, prices: p ? p.prices.length : -1, act };
  });
  t.check("点検4：品名はトマト・数はメモ・値段は黙って記録しない・一言に「298円を記録」", tom.name && !tom.odd && tom.memo === "3個"
    && tom.prices === 0 && tom.act.includes("298円を記録"), JSON.stringify(tom));
  await page.evaluate(() => [...document.querySelectorAll("#toast-root .toast-action")].find((b) => b.textContent === "298円を記録").click());
  await page.waitForTimeout(900);
  const pv = await page.evaluate(() => { const i = document.querySelector(".sheet.is-open .price-add .js-price"); return i ? i.value : null; });
  t.check("点検4：「298円を記録」で品物の紙の値段の欄に 298", pv === "298", String(pv));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);

  /* ---- 直す紙 ---- */
  await page.evaluate((id) => {
    const it = KN.store.get().items.find((i) => i.id === id);
    KN.productSheet.open(it.productId, { itemId: id });
  }, added.id);
  await page.waitForTimeout(800);
  const e1 = await top();
  t.check("直す紙も同じ形（頭・名前・★・カテゴリ・メモ）", e1 && e1.hero && e1.name && e1.fav && e1.cat && e1.memo, JSON.stringify(e1));
  /* RS の③（11月12日）：直す紙は お店ごとの値段（と値段を足す欄）が先、カテゴリ・内容量・メモのカードはその下 */
  const ord = await page.evaluate(() => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    const pr = sh.querySelector(".js-prices"), card = sh.querySelector(".sheet-detail > .d-card");
    return !!pr && !!card && !!(pr.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING) && !!sh.querySelector(".js-prices .price-add");
  });
  t.check("直す紙は値段が先、カテゴリ・メモのカードはその下", ord);
  t.check("数量を出さない・値段の欄は下にある", !e1.qty && e1.price, JSON.stringify(e1));
  /* 頭は行の続き（地なし）・字は地の字の色。値段を足す欄は枠の箱なし、お店の札は一列。 */
  const look = await page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet.is-open")].pop();
    /* color-mix は color(srgb 0〜1) で、ふつうの色は rgb(0〜255) で返る。 */
    const lum = (c) => { const k = c.startsWith("color(") ? 1 : 255; const m = c.replace(/^color\(srgb/, "").match(/[\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / k; };
    const hero = getComputedStyle(s.querySelector(".pd-hero"));
    const form = s.querySelector(".price-add");
    const chips = [...form.querySelectorAll(".chip")].map((c) => c.getBoundingClientRect().top);
    return { clear: hero.backgroundColor === "rgba(0, 0, 0, 0)", fg: lum(getComputedStyle(s.querySelector(".pd-hero .js-name")).color),
      dashed: getComputedStyle(form).borderStyle.includes("dashed"), oneRow: chips.every((t) => Math.abs(t - chips[0]) < 1), n: chips.length };
  });
  t.check("頭は地なし（紙のまま）に濃い字", look.clear && look.fg < 0.3, JSON.stringify(look));
  t.check("値段を足す欄は枠の箱なし・お店の札は一列", !look.dashed && look.oneRow && look.n >= 2, JSON.stringify(look));
  const favOn = await page.evaluate(() => document.querySelector(".sheet.is-open .pd-fav").getAttribute("aria-pressed"));
  const rowStar = (id) => page.evaluate((id) => {
    const w = document.querySelector(`#screen-list .item-wrap[data-item-id="${id}"]`);
    return { mark: !!(w && w.querySelector(".item-name-row > .item-fav")), button: !!(w && w.querySelector("button.fav")) };
  }, id);
  const on = await rowStar(added.id);
  /* R5：行の左の★ボタンは無く、付いた品の名前の横に小さな★（付け外しは紙と長押し）。 */
  t.check("★は行の★（名前の横の小さな印・行に★のボタンは無い）", favOn === "true" && on.mark && !on.button, JSON.stringify(on));
  await page.click(".sheet.is-open .pd-fav");
  await page.waitForTimeout(400);
  t.check("★を外すと行の★も外れる", await page.evaluate((id) => !KN.store.get().items.find((i) => i.id === id).fav, added.id)
    && !(await rowStar(added.id)).mark);

  await page.click(".sheet.is-open .js-row-cat");
  await page.waitForSelector(".note-pop.is-form .chip");
  await page.locator(".note-pop.is-form .chip", { hasText: "日用品" }).click();
  await page.waitForTimeout(500);
  const cat = await page.evaluate((id) => {
    const S = KN.store;
    const it = S.get().items.find((i) => i.id === id);
    const p = S.getProduct(it.productId);
    return { cat: S.getCategory(p.categoryId).name, manual: !!p.catManual, row: document.querySelector(".sheet.is-open .js-cat-v").textContent, pop: !!document.querySelector(".note-pop.is-open") };
  }, added.id);
  t.check("カテゴリは小窓で選び、手で選んだ印が付く", cat.cat === "日用品" && cat.manual && cat.row === "日用品" && !cat.pop, JSON.stringify(cat));

  await page.fill(".sheet.is-open .pd-hero .js-name", "詰め替え洗剤テスト2");
  await page.fill(".sheet.is-open .js-memo", "小さいほう");
  await page.waitForTimeout(600);
  const ed = await page.evaluate((id) => {
    const S = KN.store;
    const it = S.get().items.find((i) => i.id === id);
    return { name: S.getProduct(it.productId).name, memo: it.memo };
  }, added.id);
  t.check("名前とメモを直せる", ed.name === "詰め替え洗剤テスト2" && ed.memo === "小さいほう", JSON.stringify(ed));

  await page.click(".sheet.is-open .pd-hero .js-icon-pick");
  await page.waitForTimeout(700);
  t.check("絵を押すと絵を選ぶ紙", await page.evaluate(() => /アイコンを検索/.test([...document.querySelectorAll(".sheet.is-open")].pop().innerHTML)));
  await closeTop();

  const delInMenu = await (async () => {
    await page.click(".sheet.is-open .js-menu");
    await page.waitForTimeout(400);
    return page.locator(".pop-menu button, .note-pop button", { hasText: "この商品を削除" }).count();
  })();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.locator(".sheet.is-open .btn-block", { hasText: "買うものから外す" }).first().click();
  await page.waitForTimeout(600);
  const gone = await page.evaluate((id) => ({
    gone: !KN.store.get().items.some((i) => i.id === id),
    toast: [...document.querySelectorAll(".toast")].map((x) => x.textContent).join(" "),
    open: document.querySelectorAll(".sheet.is-open").length,
  }), added.id);
  t.check("紙の下の「買うものから外す」で外れ、元に戻せる。「この商品を消す」は ⋯ の中", delInMenu === 1 && gone.gone && /元に戻す/.test(gone.toast) && gone.open === 0, JSON.stringify(gone));

  /* 価格から開いた（行の無い）紙は★を出さない */
  await page.evaluate(() => { const p = KN.store.get().products[0]; KN.productSheet.open(p.id); });
  await page.waitForTimeout(700);
  const e2 = await top();
  t.check("行の無い品物の紙は★を出さない", e2 && e2.hero && !e2.fav, JSON.stringify(e2));
  await closeTop();

  const txt = await page.evaluate(() => document.body.innerText);
  t.check("絵文字を出さない", !/\p{Extended_Pictographic}/u.test(txt));
  /* 点検16：絵を選ぶ紙——名前は 11px で一字だけ次の行に落ちない（「とうもろこ／し」）・欄の字に例を書かない。 */
  const pick = await page.evaluate(async () => {
    document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click());
    await new Promise((r) => setTimeout(r, 500));
    const p = KN.store.addProduct({ name: "とうもろこし" }); KN.productSheet.open(p.id); await new Promise((r) => setTimeout(r, 700));
    document.querySelector(".sheet.is-open .pd-hero .hero-node").click(); await new Promise((r) => setTimeout(r, 900));
    const ls = [...document.querySelectorAll(".sheet.is-open .icon-cell-label")];
    const lone = ls.filter((e) => {
      const t = e.firstChild; if (!t || t.nodeType !== 3 || t.length < 2) return false;
      const top = (i) => { const rg = document.createRange(); rg.setStart(t, i); rg.setEnd(t, i + 1); return Math.round(rg.getClientRects()[0].top); };
      return top(t.length - 1) !== top(t.length - 2);
    }).map((e) => e.textContent);
    /* 点検16：外来語は片仮名で名乗る（とまと → トマト）。和語は平仮名のまま（きゅうり）。 */
    const names = ls.map((e) => e.textContent.trim());
    return { n: ls.length, fs: parseFloat(getComputedStyle(ls[0]).fontSize), lone: lone.slice(0, 5), ph: document.querySelector(".sheet.is-open .js-q").placeholder,
      kana: ["トマト", "キャベツ", "パン", "テレビ", "きゅうり", "かぼちゃ"].every((w) => names.includes(w)) && !names.includes("とまと") };
  });
  t.check("点検16：絵の名前は 11px 以上・一字だけ落ちない・欄に例なし・外来語は片仮名", pick.n > 100 && pick.fs >= 11 && !pick.lone.length && !/例/.test(pick.ph) && pick.kana, JSON.stringify(pick));
  /* 打ったまま「追加」を押していない値段：保存でも × でも記録される（前は「保存」が値段だけ捨てた）。店が決まらなければ紙に留まる。 */
  const typed = async (how, pick) => {
    await page.evaluate(() => { document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click()); }); await page.waitForTimeout(600);
    await page.evaluate((k) => { const p = KN.store.addProduct({ name: `値段の試し${k}` });
      if (k.endsWith("店なし")) KN.store.get().stores.forEach((x) => KN.store.addPrice(p.id, { storeId: x.id, price: 200 }));
      window.__pid = p.id; window.__n = KN.store.getProduct(p.id).prices.length; KN.productSheet.open(p.id); }, how + (pick || "")); await page.waitForTimeout(800);
    await page.locator(".sheet.is-open .js-price").click(); await page.waitForTimeout(500);
    for (const k of ["1", "4", "8"]) await page.locator(".keypad .key", { hasText: new RegExp(`^${k}$`) }).first().click();
    await page.waitForTimeout(300);
    const main = await page.evaluate(() => { const u = document.querySelector(".sheet.is-open .sheet-ok"); return u ? u.getClientRects().length : 0; });
    await page.evaluate((h) => { const s = document.querySelector(".sheet.is-open"); s.querySelector(h === "×" ? ".js-close" : ".sheet-foot .btn-primary").click(); }, how); await page.waitForTimeout(700);
    return page.evaluate((m) => { const ps = KN.store.getProduct(window.__pid).prices; return { add: ps.length - window.__n, has: ps.some((x) => x.price === 148), open: document.querySelectorAll(".sheet.is-open").length, two: m,
      say: [...document.querySelectorAll(".toast")].map((x) => x.textContent.trim()).join("|") }; }, main);
  };
  const p1 = await typed("保存");
  t.check("値段を打って「保存」＝値段も記録（元に戻すつき）。鍵盤の上に主の釦は一つ", p1.add === 1 && p1.has && !p1.open && /¥148/.test(p1.say) && /元に戻す/.test(p1.say) && !p1.two, JSON.stringify(p1));
  await page.locator(".toast button", { hasText: "元に戻す" }).last().click(); await page.waitForTimeout(300);
  t.check("その「元に戻す」で外れる", await page.evaluate(() => KN.store.getProduct(window.__pid).prices.length === window.__n));
  const p2 = await typed("×");
  t.check("値段を打って × でも記録される", p2.add === 1 && p2.has && !p2.open, JSON.stringify(p2));
  const p3 = await typed("保存", "店なし");
  t.check("店が決まっていなければ、捨てずに紙に留まる", p3.add === 0 && p3.open === 1 && /お店を選択して/.test(p3.say), JSON.stringify(p3));

  t.check("ページのエラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  t.done();
})();
