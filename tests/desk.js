/* パソコン・幅の広い画面（docs/desk.md）。ほかの台本はみな電話の幅で開くので、広い幅の崩れはここだけが見る。
   - 電話の幅：帯は下（変えていない）
   - 840px〜：帯は窓の背いっぱいの平らな左の列（幅 --rail-w。段5）、席は絵の右に名前の横長の行で縦に並び、印は縦に滑る。
     中身は帯の右から窓の右端まで
   - 読む幅：買うものの棚は 760px まで
   - 1440px：やることの今日は道が時間割の左（中身の幅 768px〜）、週の面は日の行が左・これからが右（1200px〜）、からだのカードは二段以上に並ぶ
   - ノートの左の木は左の列の中、席の行の下（840px でも出る）
   - 1280px〜：ノートの席で開いたノートは右の段（木と一覧の右・上の帯の下・窓の右端まで）。覆いは無く、
     一覧のほかのノートを押せば入れ替わる（開いているのは一枚）。＋は左の列の底（W5）。ほかの席へ移ると閉じる
   - 1280px〜（段7）：ホームは木｜本文の二列（真ん中の一覧なし、★・問い は木に、＋は左の列の底）。
     P2：左の列に木があればホームは最近直したの札（題・頭・日付。1100px も）、列を畳むと木のホームへ
     すべてのノート・問い・さがすときだけ真ん中に一覧。さがしているあいだも左の列は残る
   - 書く紙（日記）は読む幅（760px）・窓のほぼいっぱいの背
   - 買うもの（R5・11月11日）：左にリスト、右に選んだ品の値段（押した行の品）。リスト｜価格 はどの幅もめくる（1280px〜の左右並びは外した）
   - 右クリック：買うもの・価格の行の払う操作を小窓で。⌘\\・Ctrl+\\ と列の下の口で左の列を畳む（段6）
   - 広い幅から電話の幅へ縮めると、帯と印は下へ戻る
   - 段3（js/keys.js）：1〜4 で席・→ で次の日・t で今日・Shift+→ で次の週・, で設定・/ と Ctrl+K（⌘K）でさがす欄（欄で打つ字は席を動かさない）。
     トラックパッドの横払い（wheel の deltaX）は紙の上で日、暦の上で週を送る
   - 段8：設定は 1280px〜 見出しごとに二段（電話・1280px 未満はまとめない）。「›」は 32px ずらして薄く入れ替える
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/desk.js */
const { open, checker, pen, toShop } = require("./lib");

(async () => {
  const t = checker("desk");
  const { browser, page, errors } = await open({ viewport: { width: 390, height: 844 } });
  const wait = (ms) => page.waitForTimeout(ms);
  const box = (sel) => page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) };
  }, sel);

  await page.evaluate(async () => {
    const S = KN.store;
    const a = S.addStore("スーパー");
    ["牛乳", "卵", "食パン"].forEach((name) => { const p = S.addProduct({ name }); if (p) { S.addItem(p.id); S.addPrice(p.id, { storeId: a.id, price: 100, amount: 1, date: KN.util.todayKey() }); } });
    S.addTodo({ title: "試しの予定", due: KN.util.todayKey(), time: "10:00", minutes: 30 });
    S.addWeight({ day: KN.util.todayKey(), time: "07:00", kg: 60 });
    const at = (n) => new Date(Date.now() - n * 3600e3).toISOString();
    await KN.notes.addMany(["一つめ", "二つめ", "三つめ"].map((title, i) => ({ id: `n-desk${i}`, title, body: "試しの本文",
      notebook: "private", tags: [], fav: false, createdAt: at(i), updatedAt: at(i), deletedAt: null })));
  });

  /* 電話の幅：帯は下の横一列。 */
  const phoneBar = await box("#tabbar");
  const a1 = await box(".tab-archive"), a2 = await box(".tab-notes");
  t.check("電話の幅：帯は下で、席は横に並ぶ", phoneBar.b >= 844 - 1 && a1.t === a2.t && a2.l > a1.l, JSON.stringify({ phoneBar, a1, a2 }));

  /* 広い幅。 */
  await page.setViewportSize({ width: 1440, height: 900 });
  await wait(400);
  const bar = await box("#tabbar");
  const d1 = await box(".tab-archive"), d2 = await box(".tab-notes");
  const ico = await box(".tab-archive .tab-ico"), lab = await box(".tab-archive .tab-label");
  t.check("広い幅：帯は窓の背いっぱいの左の列（幅 256px）、席は縦に並ぶ横長の行（絵の右に名前）",
    bar.l === 0 && bar.w === 256 && bar.t === 0 && bar.b === 900 && d1.l === d2.l && d2.t > d1.t && d1.w > 180 && d1.h <= 44
    && ico.r <= lab.l && Math.abs((ico.t + ico.b) / 2 - (lab.t + lab.b) / 2) <= 3, JSON.stringify({ bar, d1, d2, ico, lab }));
  const app = await box("#app"), scr = await box("#screens");
  t.check("中身は帯の右から窓の右端まで", app.w === 1440 && scr.l === 256 && scr.r === 1440, JSON.stringify({ app, scr }));
  const rail = await page.evaluate(() => { const e = document.getElementById("tabbar"), cs = getComputedStyle(e); return { pic: getComputedStyle(e, "::before").content, bg: cs.backgroundColor, sh: cs.boxShadow, r: cs.borderRadius }; });
  t.check("左の列は平らな地（重ねた面・影・角なし）", rail.pic === "none" && /^rgb\(/.test(rail.bg) && rail.sh === "none" && rail.r === "0px", JSON.stringify(rail));

  const lensAt = async (id) => {
    await page.click(`.tab-${id}`);
    await page.waitForFunction((i) => document.documentElement.dataset.screen === i, id);
    await wait(700);
    const l = await box(".tab-lens"), tab = await box(`.tab-${id}`);
    return Math.abs((l.t + l.b) / 2 - (tab.t + tab.b) / 2) <= 2 && l.l >= tab.l && l.r <= tab.r && l.h <= tab.h;
  };
  t.check("印は席から席へ縦に滑る（いつも押した席の上、行からはみ出さない）", (await lensAt("notes")) && (await lensAt("diet")) && (await lensAt("todo")));

  /* 段3：キーボードとトラックパッド（js/keys.js）。打っていないときだけ。 */
  const scrId = () => page.evaluate(() => document.documentElement.dataset.screen);
  const todoDay = () => page.evaluate(() => KN.screens.todo.day());
  const today = await page.evaluate(() => KN.util.todayKey());
  const tomorrow = await page.evaluate(() => KN.util.shiftDay(KN.util.todayKey(), 1));
  await page.keyboard.press("1");
  await page.waitForFunction(() => document.documentElement.dataset.screen === "archive", null, { timeout: 3000 }).catch(() => {});
  const k1 = await scrId();
  await page.keyboard.press("3");
  await page.waitForFunction(() => document.documentElement.dataset.screen === "todo", null, { timeout: 3000 }).catch(() => {});
  t.check("1〜4 で席を移る", k1 === "archive" && (await scrId()) === "todo", k1);
  await wait(600);
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((d) => KN.screens.todo.day() === d, tomorrow, { timeout: 3000 }).catch(() => {});
  const kr = await todoDay();
  await wait(400);
  await page.keyboard.press("t");
  await page.waitForFunction((d) => KN.screens.todo.day() === d, today, { timeout: 3000 }).catch(() => {});
  t.check("→ で次の日、t で今日へ", kr === tomorrow && (await todoDay()) === today, JSON.stringify({ kr, today: await todoDay() }));
  await wait(600);
  /* 週の頭＝選んだ日（.is-here）の行の先頭。盤は月ぶん並ぶので、先頭のマスでは同じ月の中の週送りが見えない。 */
  const weekOf = () => page.evaluate(() => {
    const cs = [...document.querySelectorAll("#head .cal-day[data-day]")], i = cs.findIndex((c) => c.classList.contains("is-here"));
    return i < 0 ? null : cs[i - (i % 7)].dataset.day;
  });
  const weekIs = (pred) => page.waitForFunction(([w, eq]) => {
    const cs = [...document.querySelectorAll("#head .cal-day[data-day]")], i = cs.findIndex((c) => c.classList.contains("is-here"));
    return i >= 0 && (cs[i - (i % 7)].dataset.day === w) === eq;
  }, pred, { timeout: 3000 }).catch(() => {});
  const w0 = await weekOf();
  await page.keyboard.press("Shift+ArrowRight");
  await weekIs([w0, false]);
  const w1 = await weekOf();
  t.check("Shift+→ で暦が次の週へ", !!w0 && !!w1 && w1 > w0, JSON.stringify({ w0, w1 }));
  await page.keyboard.press("Shift+ArrowLeft");
  await weekIs([w0, true]);
  await wait(500);
  /* トラックパッドの横払い：紙の上なら日、暦の上なら週。 */
  const paper = await box("#screen-todo .tl-sheet");
  await page.mouse.move(paper.l + 300, paper.t + 300);
  await page.mouse.wheel(120, 4);
  await page.waitForFunction((d) => KN.screens.todo.day() === d, tomorrow, { timeout: 3000 }).catch(() => {});
  const wr = await todoDay();
  await wait(500);
  await page.keyboard.press("t");
  await page.waitForFunction((d) => KN.screens.todo.day() === d, today, { timeout: 3000 }).catch(() => {});
  await wait(500);
  const calBox = await box("#head .head-cal");
  await page.mouse.move(calBox.l + 200, calBox.t + calBox.h / 2);
  await page.mouse.wheel(120, 0);
  await weekIs([w0, false]);
  const ww = await weekOf();
  t.check("トラックパッドの横払い：紙の上で次の日、暦の上で次の週", wr === tomorrow && ww > w0, JSON.stringify({ wr, ww, w0 }));
  await page.mouse.wheel(-120, 0);
  await weekIs([w0, true]);
  await wait(500);
  await page.keyboard.press(",");
  await page.waitForFunction(() => document.documentElement.dataset.screen === "settings", null, { timeout: 3000 }).catch(() => {});
  const ks = await scrId();
  await page.keyboard.press("3");
  await page.waitForFunction(() => document.documentElement.dataset.screen === "todo", null, { timeout: 3000 }).catch(() => {});
  t.check(", で設定、設定から 3 でやることへ", ks === "settings" && (await scrId()) === "todo", ks);
  await wait(600);
  await page.keyboard.press("/");
  await wait(500);
  const found = await page.evaluate(() => { const a = document.activeElement; return !!(a && a.matches("input")); });
  await page.keyboard.press("2");
  await wait(400);
  t.check("/ でさがす欄へ、欄で打つ字は席を動かさない", found && (await scrId()) === "todo");
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.waitForFunction(() => !document.querySelector(".sheet-backdrop"), null, { timeout: 3000 }).catch(() => {});
  await wait(400);
  /* 段5：⌘K・Ctrl+K でもさがす欄へ。 */
  await page.keyboard.press("Control+k");
  await wait(500);
  t.check("Ctrl+K（⌘K）でさがす欄へ", await page.evaluate(() => { const a = document.activeElement; return !!(a && a.matches("input.js-search")); }));
  await page.keyboard.press("Escape");
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await wait(400);

  /* やることの今日：道が時間割の左。 */
  // R3：左に帯と時間割、右に時刻なしと今週（docs/redesign.md 6節）。
  const road = await box("#screen-todo .tk-day > .todo-day"), tl = await box("#screen-todo .tk-day > .tk-side");
  const face = await page.evaluate(() => document.getElementById("screen-todo").dataset.face);
  t.check("やることの今日：帯と時間割（左）の右に時刻なしと今週", face === "today" && road && tl && road.r <= tl.l && Math.abs(road.t - tl.t) < 40,
    JSON.stringify({ face, road, tl }));
  /* 週の面：左に日の行、右に期限・やること・これから（段4）。 */
  await page.click('#screen-todo .wk-faces .seg-btn[data-face="week"]');
  await page.waitForFunction(() => document.getElementById("screen-todo").dataset.face === "week", null, { timeout: 3000 }).catch(() => {});
  await wait(700);
  const wkMain = await box("#screen-todo .wk.is-two > .wk-main"), wkSide = await box("#screen-todo .wk.is-two > .wk-side");
  const later = await page.evaluate(() => !!document.querySelector("#screen-todo .wk-side .wk-later, #screen-todo .wk-side .wk-later-h, #screen-todo .wk-side [class*='later']"));
  t.check("週の面：日の行は左、これからは右に並ぶ", wkMain && wkSide && wkMain.r <= wkSide.l && Math.abs(wkMain.t - wkSide.t) < 30 && later,
    JSON.stringify({ wkMain, wkSide, later }));
  await page.click('#screen-todo .wk-faces .seg-btn[data-face="today"]');
  await page.waitForFunction(() => document.getElementById("screen-todo").dataset.face === "today", null, { timeout: 3000 }).catch(() => {});
  await wait(600);

  /* からだ：段組み（R4：推移のカードが体重の横に）。 */
  await page.click(".tab-diet");
  await wait(700);
  const tops = await page.evaluate(() => {
    const d = document.querySelector("#screen-diet .js-day-card"), kg = d.querySelector(".hl-hero.is-kg").getBoundingClientRect();
    const ch = d.querySelector(".hl-chart").getBoundingClientRect();
    return [Math.round(kg.top), Math.round(ch.top), ch.left > kg.right];
  });
  t.check("からだ：カードは横にも並ぶ（推移が体重の横）", tops[2] && Math.abs(tops[0] - tops[1]) < 2, JSON.stringify(tops));
  const dietPaper = await page.evaluate(() => { const s = document.querySelector("#screen-diet .tl-sheet"), r = s.getBoundingClientRect();
    return { bg: getComputedStyle(s).backgroundColor, b: Math.round(r.bottom) }; });
  t.check("からだ：紙は窓の底まで地を持つ（段に並んだカードの束の下で切れない）", dietPaper.bg !== "rgba(0, 0, 0, 0)" && dietPaper.b === 900,
    JSON.stringify(dietPaper));

  /* R5：左にリスト、右に選んだ品の値段（docs/redesign.md。前は 1280px〜で買うもの｜価格を左右に並べた）。 */
  await toShop(page);
  await wait(700);
  const two = await page.evaluate(() => {
    const m = document.querySelector("#screen-list .sh-main"), c = document.querySelector("#screen-list .sh-cmp");
    const r = (e) => e && e.getBoundingClientRect();
    return { m: m && Math.round(r(m).right), c: c && Math.round(r(c).left), shown: !!c && getComputedStyle(c).display !== "none",
      prices: document.getElementById("screen-prices").hidden !== false, fabs: document.querySelectorAll("#dock .add-fab").length };
  });
  t.check("買うもの：左にリスト、右に選んだ品の値段（価格は隠れたまま・＋は一つ）", two.shown && two.c >= two.m && two.prices && two.fabs === 1,
    JSON.stringify(two));
  await page.click("#screen-list .item-wrap:nth-child(2) .item-name");
  await wait(500);
  await page.keyboard.press("Escape");
  await wait(500);
  t.check("行を押すと、右の段はその品（紙を閉じても）", await page.evaluate(() => {
    const c = document.querySelector("#screen-list .sh-cmp"), w = document.querySelectorAll("#screen-list .item-wrap")[1];
    return !!c && c.dataset.productId === KN.store.get().items.find((i) => i.id === w.dataset.itemId).productId;
  }));
  await toShop(page, { to: "prices" });
  await page.waitForFunction(() => document.documentElement.dataset.screen === "prices", null, { timeout: 3000 }).catch(() => {});
  t.check("広い幅でも頭の「価格」で価格へ", await page.evaluate(() => document.documentElement.dataset.screen === "prices"));
  /* W3：価格も買うものと同じ棚のカードと棚の名前（R5 からどの幅も。見出しは名前だけ）。 */
  const shelf = await page.evaluate(() => {
    const R = document.querySelector("#screen-prices .cat-group.is-run");
    const c = R && getComputedStyle(R);
    return { r: c && [c.backgroundColor, c.borderTopWidth, c.borderTopLeftRadius].join(" "), head: ((R && R.querySelector(".shelf-head") || {}).textContent || "").trim() };
  });
  t.check("価格も棚のカードと棚の名前（W3）", !!shelf.r && shelf.head, JSON.stringify(shelf));
  t.check("窓の題は 価格", (await page.title()) === "価格 — くらしノート", await page.title());
  await toShop(page);
  await page.waitForFunction(() => document.documentElement.dataset.screen === "list", null, { timeout: 3000 }).catch(() => {});
  await wait(500);
  t.check("窓の題に席の名前（W4）", (await page.title()) === "買うもの — くらしノート", await page.title());
  /* W4：マウスで指した行は薄く塗る（動きは足さない）。 */
  const tint = async () => page.evaluate(() => getComputedStyle(document.querySelector("#screen-list .item-wrap .item")).backgroundImage);
  const before = await tint();
  await page.hover("#screen-list .item-wrap .item-name");
  await wait(100);
  const over = await tint();
  await page.mouse.move(600, 880);
  await wait(100);
  t.check("指した行は薄く塗り、離れれば戻る（W4）", before === "none" && /gradient/.test(over) && (await tint()) === "none", JSON.stringify({ before, over }));
  /* 置いたアプリでは、押せる物の上でも矢印のまま（手の形はウェブの頁のしるし）。形は --cur 一つで決まる。 */
  const hands = await page.evaluate(() => {
    const root = document.documentElement, on = () => [...document.querySelectorAll("body *")].filter((e) => !e.closest("a[href]") && getComputedStyle(e).cursor === "pointer").map((e) => e.className || e.tagName);
    const web = on().length; root.style.setProperty("--cur", "default"); const app = on(); root.style.removeProperty("--cur");
    const rule = [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((r) => r.conditionText === "(display-mode: standalone)" && /--cur:\s*default/.test(r.cssText)); } catch (_) { return false; } });
    return { web: web > 10, app: app.slice(0, 4), rule };
  });
  t.check("置いたアプリでは、押せる物の上でも矢印のまま", hands.web && !hands.app.length && hands.rule, JSON.stringify(hands));

  /* 置いたアプリでは、何もない所の右クリックでブラウザの小窓を出さない。書く欄・選んだ字の上は、そのまま。 */
  const right = await page.evaluate(() => {
    const real = window.matchMedia, ask = (sel) => { const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 5 }); document.querySelector(sel).dispatchEvent(e); return e.defaultPrevented; };
    const web = ask("#head"); window.matchMedia = (q) => (q === "(display-mode: standalone)" ? { matches: true } : real.call(window, q));
    const i = document.body.appendChild(document.createElement("input")); i.id = "t-in";
    const app = ask("#head"), field = ask("#t-in"); getSelection().selectAllChildren(document.querySelector("#screen-list .item-name")); const picked = ask("#head");
    getSelection().removeAllRanges(); i.remove(); window.matchMedia = real;
    return { web, app, field, picked };
  });
  t.check("置いたアプリ：何もない所の右クリックでブラウザの小窓を出さない", JSON.stringify(right) === JSON.stringify({ web: false, app: true, field: false, picked: false }), JSON.stringify(right));

  /* 右クリック：行の払う操作を小窓で。 */
  await page.click("#screen-list .item-wrap .item-name", { button: "right" });
  await wait(300);
  const listMenu = await page.evaluate(() => [...document.querySelectorAll(".note-pop-item")].map((b) => b.textContent.trim()));
  t.check("右クリック（買うもの）：今回買う・買った・買うものから外す・アーカイブ", listMenu.join() === "今回買う,購入済みにする,価格を記録,メモを追加,買うものから外す,アーカイブ,複数を選択",
    JSON.stringify(listMenu));
  await page.click(".note-pop-item >> text=今回買う");
  await wait(300);
  t.check("右クリック：今回買う で★が付く", await page.evaluate(() => KN.store.get().items.filter((i) => i.fav).length === 1));
  await toShop(page, { to: "prices" });
  await page.waitForFunction(() => document.documentElement.dataset.screen === "prices", null, { timeout: 3000 }).catch(() => {});
  await wait(500);
  await page.click("#screen-prices .product-wrap .product-name", { button: "right" });
  await wait(300);
  const priceMenu = await page.evaluate(() => [...document.querySelectorAll(".note-pop-item")].map((b) => b.textContent.trim()));
  t.check("右クリック（価格）：買うものから外す・アーカイブ", priceMenu[0] === "買うものから外す" && priceMenu[priceMenu.length - 1] === "アーカイブ", JSON.stringify(priceMenu));
  await page.keyboard.press("Escape");
  await wait(300);

  await toShop(page);
  await page.waitForFunction(() => document.documentElement.dataset.screen === "list", null, { timeout: 3000 }).catch(() => {});
  await wait(500);

  /* まとめて選ぶ：Ctrl を押しながらの一押しで始まる。道具の帯は一覧の下だけ（右の段に掛けない）。 */
  await page.locator("#screen-list .item-wrap[data-item-id] .item-body").first().click({ modifiers: ["Control"] });
  await wait(400);
  const strip = () => page.evaluate(() => { const b = document.querySelector(".pickbar:not(.is-off)"), r = document.querySelector("#screen-list .pick-row");
    return b && r ? [b.getBoundingClientRect().left, b.getBoundingClientRect().right, r.getBoundingClientRect().right].map(Math.round) : []; });
  const wide0 = await strip();
  /* 左の列を畳む（⌘\・Ctrl+\）。 */
  await page.keyboard.press("Control+Backslash");
  await wait(500);
  const wide1 = await strip();
  t.check("まとめて選ぶの帯は一覧の下だけ。左の列を畳むと付いて動く", wide0[0] === 256 && wide1[0] === 64 && [wide0, wide1].every((x) => x[1] === x[2]), JSON.stringify([wide0, wide1]));
  await page.keyboard.press("Escape");
  await wait(300);
  const folded = await page.evaluate(() => ({ bar: Math.round(document.getElementById("tabbar").getBoundingClientRect().width),
    scr: Math.round(document.getElementById("screen-list").getBoundingClientRect().left),
    label: getComputedStyle(document.querySelector(".tab-todo .tab-label")).display,
    title: document.querySelector(".tab-todo").title, saved: KN.store.get().settings.railFolded }));
  t.check("Ctrl+\\：列は絵だけの細い列に、中身はその右から", folded.bar === 64 && folded.scr === 64 && folded.label === "none"
    && folded.title === "daily" && folded.saved === true, JSON.stringify(folded));
  await page.click("#rail-fold");
  await wait(500);
  t.check("列の下の口で開く", await page.evaluate(() => Math.round(document.getElementById("tabbar").getBoundingClientRect().width) === 256
    && !document.querySelector(".tab-todo").title));

  /* ノート：左の木は左の列の中、席の行の下。 */
  await page.click(".tab-notes");
  await wait(800);
  const tree = await box(".notes-tree"), lastSeat = await box(".tab-diet"), notesScr = await box("#screen-notes");
  t.check("ノート：左の木は左の列の中（席の行の下）、ノートの画面は列の右から", tree && tree.l === 0 && tree.r <= 256 && tree.t >= lastSeat.b
    && tree.b < 900 && tree.b > 690 && /* 底は＋と思考の丸のぶん空く（P2-6） */ notesScr.l === 256, JSON.stringify({ tree, lastSeat, notesScr }));

  /* 段7・P2 → R7 → W6：ホームは木｜本文（真ん中の一覧は出さない）。本文は電話と同じ一列を全幅に——札・最近（一覧の
     行を三つ。題・冊と日付）・本棚。★・問い は木にも（最近直したは本文にあるので木には出さない）。 */
  const shown = (s) => page.evaluate((q) => { const e = document.querySelector(q); return !!e && getComputedStyle(e).display !== "none"; }, s);
  const homeLook = () => page.evaluate(() => {
    const rows = [...document.querySelectorAll("#screen-notes .nt-home-two .nt-recent .note-row")];
    const bks = document.querySelector("#screen-notes .nt-home-two .nt-bks"), list = document.querySelector("#screen-notes .nt-home-two .nt-recent");
    const b = bks && bks.getBoundingClientRect(), r = list && list.getBoundingClientRect(), c = rows.map((e) => e.getBoundingClientRect());
    return {
      n: rows.length, l: b && Math.round(b.left), side: !!(b && r && b.top >= r.bottom && Math.abs(b.left - r.left) <= 1 && c.length > 1 && c[1].top > c[0].top),
      parts: rows[0] ? [".note-t", ".note-d", ".nt-cv"].map((k) => (rows[0].querySelector(k) ? rows[0].querySelector(k).textContent.trim() || "□" : "")) : [],
      tree: document.querySelectorAll('#screen-notes .notes-books[role="tree"]').length,
      mid: document.documentElement.classList.contains("notes-mid"),
      quick: [...document.querySelectorAll(".notes-tree .nt-quick")].map((e) => e.getAttribute("aria-label")),
    };
  });
  /* 意5：1440px は三面——ホームを挟まず一覧、いちばん新しいノートが一覧の右の段に。＋は左の列の「新しいノート」。 */
  await page.waitForSelector(".sheet.is-note.is-open.is-docked");
  await wait(500);
  const home = await homeLook();
  const pane0 = await box(".sheet.is-note.is-open"), fab0 = await box("#dock");
  const first = await page.evaluate(() => document.querySelector(".sheet.is-note .note-title-in").value);
  const fabTop = await page.evaluate(() => { const r = document.getElementById("dock").getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && !!e.closest("#dock"); });
  t.check("三面：入るとホームを挟まず一覧・いちばん新しいノートが一覧の右に・木は左の列だけ", home.mid && home.n === 0 && home.tree === 0
    && first === "一つめ" && pane0 && pane0.l === 256 + 380 && pane0.r === 1440 && await shown(".notes-tree .js-tree-asks") && !home.quick.includes("最近直した"),
    JSON.stringify({ home, pane0, first }));
  t.check("三面：＋は左の列の「新しいノート」（隠れない）", fab0.r <= 256 && fab0.w > 200 && fabTop, JSON.stringify({ fab0, fabTop }));
  await page.keyboard.press("Control+k");
  await wait(500);
  t.check("さがすと真ん中の一覧が出る・左の列は残る", (await homeLook()).mid && await shown("#screen-notes .search-wrap") && await shown(".tab-archive")
    && Math.round((await box(".sheet.is-note.is-open")).l) >= 256 + 380);
  await page.evaluate(() => document.activeElement.blur());
  await wait(400);
  t.check("空のまま窓を離れても三面は一覧のまま", (await homeLook()).mid);
  await page.evaluate(() => document.querySelector(".notes-tree .js-tree-all").click());
  await wait(600);

  /* 三列（すべてのノート）：開いたノートは右の段。 */
  const openRow = async (title) => {
    await page.evaluate((s) => {
      const r = [...document.querySelectorAll("#screen-notes .note-row .note-open")].find((e) => e.textContent.includes(s));
      r.click();
    }, title);
    await page.waitForFunction((s) => [...document.querySelectorAll(".sheet.is-note.is-open")].some((e) => e.querySelector(".note-title-in") && e.querySelector(".note-title-in").value === s), title);
    await wait(500);
  };
  await openRow("一つめ");
  const pane = await box(".sheet.is-note.is-open");
  const list = await box("#screen-notes .notes-ground");
  const bd = await page.evaluate(() => { const b = document.querySelector(".sheet-backdrop.is-note-cover"); return b ? getComputedStyle(b).display : "none"; });
  t.check("三列：開いたノートは木と一覧の右・窓の右端まで（覆いなし）", pane && list && pane.l >= list.r && pane.r === 1440 && pane.t === 0 && pane.b === 900 /* 頭に写真の帯を残さない（P2-6） */ && bd === "none",
    JSON.stringify({ pane, list, bd }));
  const fab = await box("#dock");
  t.check("三列：＋は左の列の底（右の段・一覧の行にかぶらない。W5）", fab && pane && fab.r <= 256 && fab.b <= 900 && fab.b > 820, JSON.stringify({ fab, pane, list }));
  await openRow("二つめ");
  const n = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-note")].filter((e) => e.isConnected && e.classList.contains("is-open")).length);
  t.check("一覧のほかのノートを押すと入れ替わる（開いているのは一枚）", n === 1, `開いている紙 ${n}`);
  await page.click(".tab-todo");
  await page.waitForFunction(() => !document.querySelector(".sheet.is-note.is-open"), null, { timeout: 3000 }).catch(() => {});
  t.check("ほかの席へ移ると、開いていたノートは閉じる", await page.evaluate(() => !document.querySelector(".sheet.is-note.is-open")));

  /* 書く紙（日記）は広い幅では読む幅の大きな一枚。 */
  await page.click(".tab-archive");
  await wait(800);
  await pen(page);
  await page.waitForSelector(".sheet.is-card.is-open");
  await wait(600);
  const card = await box(".sheet.is-card.is-open");
  t.check("日記の書く紙は幅 760px・窓のほぼいっぱいの背", card && card.w === 760 && card.h >= 900 - 80, JSON.stringify(card));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet.is-card"), null, { timeout: 3000 }).catch(() => {});

  /* 電話の幅へ戻す。 */
  await page.setViewportSize({ width: 390, height: 844 });
  await wait(500);
  const back = await box("#tabbar"), lens = await box(".tab-lens"), todo = await box(".tab-todo");
  t.check("電話の幅へ縮めると、帯と印は下へ戻る", back.b >= 843 && back.w === 390 && Math.abs(lens.t - todo.t) < 20, JSON.stringify({ back, lens, todo }));

  /* 段8・意7c：設定。電話はまとめない。1024px からは二面（幅をまたげば組み直す）。「›」は一面ぶん滑らせず、32px だけずらして薄く入れ替える。 */
  await page.evaluate(() => KN.app.showScreen("settings"));
  await wait(700);
  t.check("設定：電話の幅はまとめない（一列のまま）", await page.evaluate(() => !document.querySelector("#screen-settings .set-sec, #screen-settings .is-duo")));
  await page.setViewportSize({ width: 1440, height: 900 });
  await wait(500);
  /* 意7c：1024px〜は二面。左に根っこ（一列）、右に選んだ一枚。根っこは伏せず、選んだ入口に印。根っこの別の入口は右を入れ替える。 */
  const rootLook = await page.evaluate(() => { const L = document.querySelector("#screen-settings .set-layer");
    return { duo: L.classList.contains("is-duo"), two: L.parentNode.classList.contains("is-two"), w: Math.round(L.getBoundingClientRect().width) }; });
  t.check("設定：1024px〜は二面の左に根っこ（一列）", !rootLook.duo && rootLook.two && rootLook.w >= 320 && rootLook.w <= 420, JSON.stringify(rootLook));
  await page.locator("#screen-settings .set-row", { hasText: "表示と操作" }).first().click();
  await wait(60);
  const mid = await page.evaluate(() => { const L = [...document.querySelectorAll("#screen-settings .set-layer")].pop();
    return { l: Math.round(L.getBoundingClientRect().left), o: +getComputedStyle(L).opacity, n: document.querySelectorAll("#screen-settings .set-layer").length }; });
  t.check("設定：右の一枚は少しずらして薄く現れる", mid.n === 2 && mid.l >= 256 + rootLook.w && mid.l <= 256 + rootLook.w + 32 && mid.o < 1, JSON.stringify(mid));
  await wait(600);
  const pair = () => page.evaluate(() => { const L = [...document.querySelectorAll("#screen-settings .set-layer")];
    return { n: L.length, inert: L[0].inert, tf: L[0].style.transform, on: (L[0].querySelector(".set-row.is-on") || {}).dataset?.page, top: L[L.length - 1].querySelector(".js-nav-title").textContent }; });
  const p1 = await pair();
  await page.locator("#screen-settings .set-row", { hasText: "バックアップ" }).first().click();
  await wait(600);
  const p2 = await pair();
  await page.locator("#screen-settings .set-row", { hasText: "表示と操作" }).first().click();
  await wait(600);
  t.check("設定：二面の根っこは伏せず、選んだ入口に印。別の入口は右を入れ替える",
    p1.n === 2 && !p1.inert && !p1.tf && p1.on === "look" && p2.n === 2 && p2.on === "keep" && p2.top === "バックアップ", JSON.stringify({ p1, p2 }));
  t.check("設定の表示・操作に「1文字のショートカット」（指の細かい端末）", await page.locator("#screen-settings .set-layer:last-child .set-row", { hasText: "1文字のショートカット" }).count() === 1);
  await page.locator("#screen-settings .set-layer:last-child .set-back").click();
  await wait(600);
  t.check("設定：戻ると根っこ一枚が素の姿で残る", await page.evaluate(() => { const L = document.querySelectorAll("#screen-settings .set-layer");
    return L.length === 1 && !L[0].style.transform && getComputedStyle(L[0]).opacity === "1"; }));
  await page.setViewportSize({ width: 1100, height: 800 });
  await wait(500);
  t.check("設定：1280px より狭い desk も二面・まとめない", await page.evaluate(() => !document.querySelector("#screen-settings .is-duo") && document.querySelector("#screen-settings.is-two")));
  /* 読み直しのあと同じ奥へ（goTo）も、左の入口に印（前は次に store が動くまで無かった）。 */
  const placed = await page.evaluate(() => { const S = KN.screens.settings; S.onEnter(); S.goTo([{ id: "", top: 0 }, { id: "keep", top: 0 }, { id: "device", top: 0 }]);
    const L = document.querySelectorAll("#screen-settings .set-layer"); return { n: L.length, on: (L[0].querySelector(".set-row.is-on") || {}).dataset?.page || null }; });
  t.check("設定：読み直して二面の右へ戻ると、左の入口に印", placed.n === 3 && placed.on === "keep", JSON.stringify(placed));
  /* 二面の左の「もどる」は画面ごと（右の「もどる」が一枚めくる。左端から引いて右が一枚のときと同じ）。 */
  await page.locator("#screen-settings .set-layer:first-child .set-back").click();
  await wait(600);
  t.check("設定：二面の左の「もどる」は画面ごと戻る", await page.evaluate(() => KN.app.activeScreen() !== "settings"));

  /* P2：1280px より狭い desk でも、ホームは札（前は左の木と同じ木を二度出していた）。列を畳むと木のホームへ。 */
  await page.click(".tab-notes");
  await wait(700);
  await page.click(".tab-notes");    // 二度押しでホームへ（上で「すべてのノート」へ降りた）
  await wait(500);
  const home11 = await homeLook();
  t.check("1100px：ノートのホームは最近直したの札・木は左の列だけ", home11.n === 3 && home11.side && home11.tree === 0, JSON.stringify(home11));
  await page.keyboard.press("Control+Backslash");
  await wait(600);
  const homeF = await homeLook();
  t.check("列を畳んでも（木が無い）ホームは同じ二段（木は本棚の一冊の中。意5 でもホームを残す）", homeF.n === 3 && homeF.side && homeF.tree === 0, JSON.stringify(homeF));
  await page.keyboard.press("Control+Backslash");
  await wait(400);

  /* X2：↑↓ で行・Space で済ませる・Enter で開く（広い幅）。 */
  const kx = await page.evaluate(() => {
    const U = KN.util;
    return [KN.store.addTodo({ title: "鍵盤の一", due: U.todayKey() }).id, KN.store.addTodo({ title: "鍵盤の二", due: U.todayKey() }).id];
  });
  await page.click(".tab-todo");
  await wait(600);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  const at = () => page.evaluate(() => { const a = document.activeElement; const n = a && a.closest(".item"); return n ? n.textContent.replace(/\s+/g, "") : ""; });
  await page.keyboard.press("ArrowDown");
  const r1 = await at();
  await page.keyboard.press("ArrowDown");
  const r2 = await at();
  t.check("↓ で行へ、もう一度で次の行へ", !!r1 && !!r2 && r1 !== r2, `${r1} / ${r2}`);
  /* 頭で足した「試しの予定」（10:00）は、10時前だと鍵盤の二つより上に並ぶ——鍵盤の行まで↓で進めてから押す。 */
  let r3 = r2;
  for (let i = 0; i < 6 && !r3.includes("鍵盤の"); i++) { await page.keyboard.press("ArrowDown"); r3 = await at(); }
  const which = r3.includes("鍵盤の二") ? kx[1] : r3.includes("鍵盤の一") ? kx[0] : null;
  await page.keyboard.press("Space");
  await wait(500);
  t.check("Space でその行を済ませる", !!which && await page.evaluate((id) => !!KN.store.get().todos.find((x) => x.id === id).done, which), r3);
  await page.keyboard.press("Control+z");
  await wait(400);
  t.check("Ctrl+Z（⌘Z）で、下に出ている「元に戻す」が効く", !!which && await page.evaluate((id) => !KN.store.get().todos.find((x) => x.id === id).done, which));
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".sheet.is-open", { timeout: 3000 }).catch(() => {});
  t.check("Enter で行の紙が開く", !!(await page.$(".sheet.is-open")));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 3000 }).catch(() => {});
  await wait(300);

  /* さがす窓から、打ってすぐ ↓ か Enter で結果の一つ目へ。↑↓ で行と「ほか」を移り、頭で ↑ は窓へ。Space で済ませ、Enter で開く。 */
  const on = () => page.evaluate(() => { const a = document.activeElement; return a.matches(".js-search") ? "窓" : a.matches(".sa-hit") ? a.querySelector(".sa-title").textContent : a.matches(".sa-more") ? "ほか" : a.className; });
  await page.evaluate(() => { for (let i = 0; i < 6; i++) KN.store.addTodo({ title: `ほばしら${i + 1}`, due: KN.util.shiftDay(KN.util.todayKey(), i) }); document.activeElement.blur(); });
  await page.keyboard.press("Control+k");
  await wait(300);
  await page.keyboard.type("ほばしら");
  const go = [];
  for (const k of ["ArrowDown", "ArrowDown", "ArrowUp", "ArrowUp", "Enter", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp"]) { await page.keyboard.press(k); await wait(60); go.push(await on()); }
  t.check("さがす窓から ↓・Enter で結果へ、↑↓ で行と「ほか」、頭で ↑ は窓へ", go.join() === "ほばしら1,ほばしら2,ほばしら1,窓,ほばしら1,ほばしら2,ほばしら3,ほばしら4,ほばしら5,ほか,ほばしら5", go.join());
  await page.keyboard.press("Space");
  await wait(600);
  t.check("結果の行も Space で済ませる（カーソルはその行のまま）", await page.evaluate(() => !!KN.store.get().todos.find((x) => x.title === "ほばしら5").done) && await on() === "ほばしら5", await on());
  await page.keyboard.press("Enter");
  await wait(700);
  t.check("Enter でその日へ着き、結果は伏せる", await page.evaluate(() => KN.screens.todo.day() === KN.util.shiftDay(KN.util.todayKey(), 4) && !document.querySelector("#screen-todo .sa-in")), await page.evaluate(() => `${KN.screens.todo.day()} ${!!document.querySelector("#screen-todo .sa-in")} ${KN.util.dayShare.get()}`));
  await page.evaluate(() => { document.querySelector("#screen-todo .js-search").dispatchEvent(new Event("kn-close")); KN.screens.todo.goDay(KN.util.todayKey()); });
  await wait(400);

  /* 構6：見開き（右の頁の札・右の縁の小口）と J K・N・G。 */
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  const fc = await page.evaluate(() => ({ segs: [...document.querySelectorAll("#screen-todo .tk-facing .seg-btn")].map((b) => b.dataset.facing),
    edge: !!document.querySelector("#screen-todo .tk-side > .sb-edge"), shelf: document.querySelectorAll("#tabbar .rail-shelf .arc-spine").length }));
  t.check("見開き：右の頁に あした の札・右の縁に小口・左の列に棚", fc.segs.includes("next") && fc.edge && fc.shelf >= 1, JSON.stringify(fc));
  await page.click('#screen-todo .tk-facing [data-facing="next"]');
  await wait(400);
  t.check("あした の札で次の日の頁と今週", await page.evaluate(() => !!document.querySelector("#screen-todo .tk-facing .fc-day") && !!document.querySelector("#screen-todo .tk-facing .tk-week")));
  /* あした の札の行：左の列に時刻、時刻が無ければ絵。題は言葉の線でそろう。 */
  await page.evaluate(() => KN.store.addTodo({ title: "ほばしら 朝", due: KN.util.shiftDay(KN.util.todayKey(), 1), time: "08:00" }));
  await wait(400);
  const fcRow = await page.evaluate(() => [...document.querySelectorAll("#screen-todo .tk-facing .fc-row")].map((r) => [r.children[0].matches("time") ? "時刻" : r.children[0].querySelector("svg") ? "絵" : "", Math.round(r.children[1].getBoundingClientRect().left - r.getBoundingClientRect().left)]));
  t.check("あした の行は、時刻か絵が左の列・題は同じ線", fcRow.length > 1 && fcRow.some((x) => x[0] === "時刻") && fcRow.some((x) => x[0] === "絵") && fcRow.every((x) => x[0] && x[1] === 52), JSON.stringify(fcRow));
  const dk = () => page.evaluate(() => { const r = document.querySelector("#head .topbar-dayrow"); return r ? r.dataset.dayKey : ""; });
  const j0 = await dk();
  await page.keyboard.press("j");
  await wait(700);
  const j1 = await dk();
  await page.keyboard.press("k");
  await wait(700);
  const j2 = await dk();
  t.check("j で次の頁・k で戻る", !!j0 && !!j1 && j1 !== j0 && j2 === j0, JSON.stringify({ j0, j1, j2 }));
  for (const [key, sel, what] of [["g", ".sheet.is-open .sb-edge", "g で今年の一冊"], ["n", ".sheet.is-open textarea", "n（daily の席）で書く紙"]]) {
    await page.keyboard.press(key);
    await page.waitForSelector(sel, { timeout: 3000 }).catch(() => {});
    t.check(what, !!(await page.$(sel)));
    /* 意9：広い幅の一冊は一画面——月は十二列の一段・送らずに収まる・下の帯が小口（横）。 */
    if (key === "g") {
      await page.setViewportSize({ width: 1440, height: 900 });
      await wait(400);
      const bk = await page.evaluate(() => {
        const m = [...document.querySelectorAll(".sheet.is-open .sb-month")].map((x) => Math.round(x.getBoundingClientRect().top));
        const b = document.querySelector(".sheet.is-open .sheet-body"), e = document.querySelector(".sheet.is-open .sb-edge").getBoundingClientRect();
        return { n: m.length, row: new Set(m).size, fits: b.scrollHeight <= b.clientHeight + 1, flat: e.width > e.height * 20 };
      });
      t.check("広い幅の一冊は一画面（十二列・送らない・小口は下の帯）", bk.n === 12 && bk.row === 1 && bk.fits && bk.flat, JSON.stringify(bk));
      await page.setViewportSize({ width: 1100, height: 800 });
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 3000 }).catch(() => {});
    await wait(300);
  }

  /* 段11：? で近道の一覧。一文字の近道は切れる（切っても ⌘K・⌘\\ は効く）。 */
  await page.click(".tab-todo");
  await wait(500);
  await page.keyboard.press("?");
  await page.waitForSelector(".sheet.is-open .keys-list", { timeout: 3000 }).catch(() => {});
  t.check("? で近道の一覧", await page.evaluate(() => document.querySelectorAll(".sheet.is-open .keys-list kbd").length >= 10));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 3000 }).catch(() => {});
  await wait(300);
  await page.evaluate(() => KN.keys.setOn(false));
  await page.keyboard.press("2");
  await wait(400);
  const offSeat = await page.evaluate(() => KN.app.activeScreen());
  await page.evaluate(() => KN.keys.setOn(true));
  await page.keyboard.press("2");
  await wait(400);
  const onSeat = await page.evaluate(() => KN.app.activeScreen());
  t.check("一文字の近道を切ると 2 で席が移らない・入れると移る", offSeat === "todo" && onSeat === "notes", JSON.stringify({ offSeat, onSeat }));

  const rowH = () => page.evaluate(() => Math.round(document.querySelector(".tab-todo").getBoundingClientRect().height));
  t.check("マウスの左の列の行は 42px", (await rowH()) === 42, String(await rowH()));
  /* 点検24：archive の今日で右の段（いまごろ）が無ければ、読む幅の一列。左の端は動かさない（docs/desk.md「左の端は一本」）。 */
  const alone = await page.evaluate(async () => {
    KN.app.showScreen("archive"); await new Promise((r) => setTimeout(r, 700));
    const s = document.querySelector("#screen-archive .day-slide.is-front");
    if (!s || s.querySelector(":scope > .arc-then")) return { skip: true };
    const d = s.querySelector(".arc-door, .arc-season, .arc-desk").getBoundingClientRect(), r = s.getBoundingClientRect();
    return { alone: s.classList.contains("is-alone"), left: Math.round(d.left - r.left), w: Math.round(d.width) };
  });
  t.check("点検24：archive の今日は右の段が無ければ読む幅の一列で、左の端は動かない", alone.skip || (alone.alone && Math.abs(alone.left) <= 1 && alone.w <= 760), JSON.stringify(alone));
  t.check("エラーなし", !errors.length, errors.join(" | "));
  await browser.close();

  /* W6：指で触る広い画面（iPad の横）は、左の列の行と畳む口を 44px。 */
  {
    const c = await open({ viewport: { width: 1180, height: 820 }, touch: true });
    const h = await c.page.evaluate(() => ({ coarse: matchMedia("(pointer: coarse)").matches,
      tabs: [...document.querySelectorAll("#tabbar .tab")].map((b) => Math.round(b.getBoundingClientRect().height)),
      fold: Math.round(document.getElementById("rail-fold").getBoundingClientRect().height) }));
    t.check("指の 1180px：左の列の行と畳む口は 44px（W6）", h.coarse && h.tabs.length === 5 && h.tabs.every((x) => x === 44) && h.fold === 44, JSON.stringify(h));
    await c.page.click(".tab-notes");
    await c.page.waitForTimeout(600);
    const tree = await c.page.evaluate(() => {
      const last = [...document.querySelectorAll("#tabbar .tab")].pop().getBoundingClientRect();
      const t = [...document.querySelectorAll(".notes-tree")].find((e) => e.getClientRects().length);
      return { last: Math.round(last.bottom), tree: t ? Math.round(t.getBoundingClientRect().top) : null };
    });
    t.check("指の 1180px：ノートの木は席の行の下から（重ならない）", tree.tree != null && tree.tree >= tree.last, JSON.stringify(tree));
    t.check("指の 1180px：エラーなし", !c.errors.length, c.errors.join(" | "));
    await c.browser.close();
  }
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
