/* V27 買うものの＋の紙（docs/shopping.md の末の節）。2026年10月5日、利用者が選んだ六つ。

   - ＋を押すと、そのまま名前の欄（キーボード）。紙は＋から育ち、閉じれば＋へ帰る（fab-home と同じ）
   - 打つ前は、よく買う物（いまリストに無いもの）の札。押せばそのまま足し、紙は開いたまま
   - 打つと候補は名前の下に横一列の札。リストにあるものは薄い。押すと選ぶ
   - カテゴリとメモは札一列。メモは札を押すと欄が出る
   - 改行キー：足して紙は開いたまま空になる（次を打てる）
   - 「追加」：閉じて、紙の頭がその行へ飛んで入り、行が光る。トーストは出さない。紙は＋へ帰る（U17）
   - 記録の形は変えない（足した行は前と同じ欄）
   - 何も残っていない面：「買うものはありません」と、よく買う物の札（押せば足し、もう一度で外す）

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/shop-add-v27.js */
const fs = require("fs"), path = require("path");
const { open, checker } = require("./lib");

(async () => {
  const t = checker("shop-add-v27");
  const { browser, page, errors } = await open();

  await page.evaluate(() => {
    const S = KN.store;
    S.update((s) => { s.items = []; });
    /* よく買う物：納豆（3日）・バナナ（2日）・卵（1日）。牛乳はリストにある。 */
    const buy = (name, n) => {
      const p = S.findProductByName(name) || S.addProduct({ name });
      for (let k = 0; k < n; k++) {
        const r = S.addItem(p.id);
        S.update((s) => {
          const it = s.items.find((x) => x.id === r.id);
          it.checked = true;
          it.checkedAt = new Date(Date.now() - (k + 1) * 3 * 86400000).toISOString();
        });
      }
      return p;
    };
    buy("納豆", 3); buy("バナナ", 2); buy("卵", 1);
    const milk = buy("牛乳", 2);
    S.addItem(milk.id);
    S.addProduct({ name: "牛すじ" });
    KN.app.showScreen("list");
  });
  await page.waitForTimeout(600);

  const sheet = () => page.evaluate(() => {
    const s = [...document.querySelectorAll(".sheet.is-open")].pop();
    if (!s) return null;
    const chips = [...s.querySelectorAll(".ac-chips .ac-chip")];
    const tops = new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top)));
    return {
      focus: document.activeElement === s.querySelector(".js-name"),
      name: s.querySelector(".js-name").value,
      often: !!s.querySelector(".ac-chips.is-often"),
      chips: chips.map((c) => c.textContent.trim()),
      listed: chips.filter((c) => c.classList.contains("is-listed")).map((c) => c.textContent.trim()),
      oneRow: tops.size <= 1,
      catChip: !!s.querySelector(".pd-chips .js-row-cat"),
      memoChip: !!s.querySelector(".pd-chips .js-memo-chip:not([hidden])"),
      memoShown: !s.querySelector(".js-memo").hidden,
      card: !!s.querySelector(".d-card"),
    };
  });
  const listNames = () => page.evaluate(() => KN.store.get().items.filter((i) => !i.checked)
    .map((i) => KN.store.getProduct(i.productId).name).sort());

  /* ---- 開く ---- */
  await page.click("#dock .add-fab");
  await page.waitForTimeout(150);
  t.check("＋の一拍で名前の欄に入る（キーボード）", (await sheet()).focus);
  t.check("名前とメモの欄は一語（例：…を書かない。RS）", await page.evaluate(() =>
    [...document.querySelector(".sheet.is-open").querySelectorAll("[placeholder]")].every((e) => !/例|…/.test(e.placeholder))));
  t.check("紙は＋から育つ", await page.evaluate(() => document.querySelector(".sheet.is-open").classList.contains("is-from-origin")));
  t.check("＋の紙は窓の底と左右の端に着く", await page.evaluate(async () => {
    const el = document.querySelector(".sheet.is-open");
    await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {})));   // 育ち終えた箱で見る
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return el.classList.contains("is-fab-card") && Math.abs(r.left) < 1 && Math.abs(innerWidth - r.right) < 1 && Math.abs(innerHeight - r.bottom) < 1
      && parseFloat(cs.borderBottomLeftRadius) === 0 && parseFloat(cs.borderTopLeftRadius) === 0;
  }));
  await page.waitForTimeout(600);
  const s0 = await sheet();
  t.check("打つ前は、よく買う物の札（多い順・リストにあるものは出さない）",
    s0.often && JSON.stringify(s0.chips) === JSON.stringify(["納豆", "バナナ", "卵"]), JSON.stringify(s0.chips));
  t.check("カテゴリとメモは札一列（枠の二段ではない）", s0.catChip && s0.memoChip && !s0.memoShown && !s0.card, JSON.stringify(s0));

  /* ---- よく買う物を一押し ---- */
  await page.locator(".sheet.is-open .ac-chip", { hasText: "納豆" }).click();
  await page.waitForTimeout(400);
  const s1 = await sheet();
  t.check("よく買う物の札を押すと、そのまま足して紙は開いたまま",
    s1 && (await listNames()).includes("納豆") && !s1.chips.includes("納豆"), JSON.stringify(s1 && s1.chips));

  /* ---- 打つと候補は横一列 ---- */
  await page.fill(".sheet.is-open .js-name", "牛");
  await page.waitForTimeout(300);
  const s2 = await sheet();
  t.check("打つと候補は名前の下に横一列の札", !s2.often && s2.chips.includes("牛すじ") && s2.chips.includes("牛乳") && s2.oneRow, JSON.stringify(s2));
  t.check("リストにあるものは薄い", JSON.stringify(s2.listed) === JSON.stringify(["牛乳"]), JSON.stringify(s2.listed));
  t.check("候補に「価格の記録なし」の段を出さない", await page.evaluate(() =>
    !/価格の記録なし/.test(document.querySelector(".sheet.is-open .ac-chips").textContent)));

  /* ---- メモの札 ---- */
  await page.click(".sheet.is-open .js-memo-chip");
  await page.waitForTimeout(200);
  const s3 = await sheet();
  t.check("メモの札を押すと欄が出る", s3.memoShown && !s3.memoChip && await page.evaluate(() =>
    document.activeElement === document.querySelector(".sheet.is-open .js-memo")));

  /* ---- 改行で足して続ける ---- */
  await page.fill(".sheet.is-open .js-name", "しょうゆ");
  await page.fill(".sheet.is-open .js-memo", "濃口");
  await page.focus(".sheet.is-open .js-name");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  const s4 = await sheet();
  const soy = await page.evaluate(() => {
    const S = KN.store;
    const p = S.findProductByName("しょうゆ");
    const it = p && S.get().items.find((i) => i.productId === p.id && !i.checked);
    return it ? { memo: it.memo, keys: Object.keys(it).sort().join(",") } : null;
  });
  t.check("改行で足し、紙は開いたまま空になる", s4 && s4.name === "" && s4.focus && soy && soy.memo === "濃口", JSON.stringify({ s4, soy }));
  t.check("空に戻るとメモは札に戻り、よく買う物の札が出る", s4.memoChip && !s4.memoShown && s4.often, JSON.stringify(s4));

  /* ---- 「追加」で行へ飛んで入る ---- */
  await page.evaluate(() => { document.querySelectorAll(".toast").forEach((x) => x.remove()); });
  await page.fill(".sheet.is-open .js-name", "みりん");
  await page.click(".sheet.is-open .js-add");
  await page.waitForTimeout(120);
  const fly = await page.evaluate(() => {
    const g = document.querySelector(".land-ghost");
    return { ghost: !!g, text: g ? g.textContent.trim() : "", homing: !!document.querySelector(".sheet.is-homing") };
  });
  t.check("閉じると紙の頭が飛び、紙は＋へ縮んで帰る（U17）", fly.ghost && fly.text === "みりん" && fly.homing, JSON.stringify(fly));
  await page.waitForTimeout(700);
  const landed = await page.evaluate(() => {
    const S = KN.store;
    const p = S.findProductByName("みりん");
    const it = p && S.get().items.find((i) => i.productId === p.id && !i.checked);
    const w = it && document.querySelector(`.item-wrap[data-item-id="${it.id}"]`);
    return {
      row: !!w, flash: !!w && w.classList.contains("is-flash"),
      visible: !!w && getComputedStyle(w.querySelector(".item") || w).visibility === "visible",
      ghost: !!document.querySelector(".land-ghost"),
      sheet: !!document.querySelector(".sheet.is-open"),
      toast: [...document.querySelectorAll(".toast")].map((x) => x.textContent).join(" "),
    };
  });
  t.check("着くと行が光り、写しは片づく", landed.row && landed.flash && landed.visible && !landed.ghost && !landed.sheet, JSON.stringify(landed));
  t.check("「追加」ではトーストを出さない", !/追加しました/.test(landed.toast), landed.toast);

  /* ---- 動きを減らす ---- */
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.click("#dock .add-fab");
  await page.waitForTimeout(400);
  await page.fill(".sheet.is-open .js-name", "酢");
  await page.click(".sheet.is-open .js-add");
  await page.waitForTimeout(120);
  t.check("動きを減らす設定では飛ばない（光るだけ）", !(await page.evaluate(() => !!document.querySelector(".land-ghost"))));
  await page.emulateMedia({ reducedMotion: "no-preference" });

  t.check("足した行の欄は前と同じ（形を変えない）", soy && !/fly|land|often/.test(soy.keys), soy && soy.keys);
  /* 買い終えて何も残っていない面：真っ白にしない。よく買う物の札は押せば足し、もう一度で外す。足しても札の場所は動かず、席を離れたら片づく。
     記録を丸ごと置き換える釦（前の「サンプルを入れて試す」）は、どの画面にも無い。 */
  const bare = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const chips = () => [...document.querySelectorAll("#screen-list .empty-chips .chip")];
    const at = () => chips().map((c) => { const r = c.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}`; }).join(" ");
    const live = () => S.get().items.filter((i) => !i.checked).length;
    S.update((s) => { s.items.forEach((i) => { if (!i.checked) { i.checked = true; i.checkedAt = new Date(Date.now() - 86400000).toISOString(); } }); });
    await wait(500);
    const o = { title: document.querySelector("#screen-list .empty-title").textContent, n: chips().length, before: at() };
    chips()[1].click(); await wait(300);
    o.added = live(); o.same = at() === o.before; o.on = chips()[1].getAttribute("aria-pressed"); o.row = document.querySelectorAll("#screen-list .item-wrap").length;
    chips()[1].click(); await wait(300);
    o.back = live(); chips()[0].click(); await wait(300);
    KN.app.showScreen("diet"); await wait(400); KN.app.showScreen("list"); await wait(500);
    o.later = [live(), chips().length].join();
    return o;
  });
  t.check("何も残っていない買うもの：「買うものはありません」とよく買う物の札", bare.title === "買うものはありません" && bare.n >= 3, JSON.stringify(bare));
  t.check("札を押すと足せて、札の場所は動かない・もう一度で外れる", bare.added === 1 && bare.row === 1 && bare.same && bare.on === "true" && bare.back === 0, JSON.stringify(bare));
  t.check("席を離れて戻れば、足した行だけ（札は片づく）", bare.later === "1,0", bare.later);
  const fresh = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    S.update((s) => { s.items.forEach((i) => { if (!i.checked) { i.checked = true; i.checkedAt = new Date().toISOString(); } }); });
    await wait(500);
    const now = S.get().items.filter((i) => KN.util.dayKey(new Date(i.checkedAt)) === KN.util.todayKey()).map((i) => S.getProduct(i.productId).name);
    const chips = [...document.querySelectorAll("#screen-list .empty-chips .chip")].map((c) => c.textContent.trim());
    return { now, chips };
  });
  t.check("今日買ったばかりの物は、よく買う物に出さない", fresh.now.length === 1 && fresh.chips.length >= 1 && !fresh.chips.some((c) => fresh.now.includes(c)), JSON.stringify(fresh));
  /* 足す紙でも絵を押して選べる。選んだ鍵は、足すとき品物に残る（次の品へは持ち越さない）。 */
  await page.click("#dock .add-fab");
  await page.waitForTimeout(700);
  const art = await page.evaluate(async () => {
    const S = KN.store, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const top = () => [...document.querySelectorAll(".sheet.is-open")].pop();
    const add = top(), name = add.querySelector(".js-name"), mark = () => add.querySelector(".pd-hero .hero-node").innerHTML;
    const type = (v) => { name.value = v; name.dispatchEvent(new Event("input", { bubbles: true })); };
    type("クエン酸てすと");
    const before = mark();
    add.querySelector(".pd-hero .js-icon-pick").click(); await wait(800);
    const cell = [...top().querySelectorAll(".icon-cell")].find((c) => c.querySelector(".icon-cell-mark").innerHTML !== before && !c.classList.contains("is-on"));
    const key = cell.dataset.key; cell.click(); await wait(700);
    type("クエン酸てすと2");
    const kept = mark() !== before;
    name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await wait(300);
    const first = S.findProductByName("クエン酸てすと2").icon;
    type("重曹てすと");
    name.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await wait(300);
    const next = S.findProductByName("重曹てすと").icon || null;
    add.querySelector(".js-close").click(); await wait(600);
    return { key, first, kept, next };
  });
  t.check("足す紙で絵を選べる：打ち直しても残り、品物に保存し、次の品へは持ち越さない", art.first === art.key && art.kept && art.next === null, JSON.stringify(art));
  const wipe = fs.readdirSync(path.join(__dirname, "../js")).filter((f) => f !== "store.js" && /\bloadSample\(|\b(?:store|S|S\(\))\.reset\(/.test(fs.readFileSync(path.join(__dirname, "../js", f), "utf8")));
  t.check("記録を丸ごと置き換える釦が、どの画面にも無い", !wipe.length, wipe.join());
  t.check("絵文字なし", await page.evaluate(() => !/\p{Extended_Pictographic}/u.test(document.body.innerText)));
  t.check("ページのエラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  t.done();
})();
