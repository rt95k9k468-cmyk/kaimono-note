/* お酒の紙の「よく飲むもの」の札と −/＋（2026年9月30日、docs/health.md の「よく飲むもの」）。

   - 札は固定の10（ビール・糖質ゼロ・ビール4%・ビール6%・焼酎・焼酎半分・ワイン・ワイン半分・ウイスキー50%の30ml／15ml）。記録があっても増えない。
   - 並びは縦に同じ種類（ビール/糖質ゼロ、ビール4%/6%、焼酎/焼酎半分、ワイン/ワイン半分）。ウイスキーは3段目に横長で二つ。札に絵がある。
   - ウイスキーの kcal は度数に比例（50%の30mlで89・15mlで44）。
   - 札を押すと一本、もう一度押すか ＋ で二本。− で 0 になれば行ごと消える。
   - 保存は今までと同じ一件の形。純アルコールは ml × 度数 ÷ 100 × 0.8。
   - raw を読み直すと同じ中身になる（「直す」の紙は raw を読み直すので）。一行に二種類なら raw は一つずつ。
   - 糖質ゼロ・焼酎・ワインの量と純アルコール、raw の読み直し。既存の記録は変わらない。
   - 札も −/＋ も指の的は44px以上。横にはみ出さない。絵文字なし・例外なし。
   - 紙は背いっぱいの丸角カード（.is-card）。押して行が増えても札は動かない（10月11日）。 */
const { open, checker } = require("./lib");

(async () => {
  const c = checker("drink-quick");
  const { browser, page, errors } = await open();

  const favs = () => page.evaluate(() => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    const w = sh.getBoundingClientRect().right;
    return [...sh.querySelectorAll(".js-fav .chip")].map((b) => {
      const r = b.getBoundingClientRect();
      return { label: b.textContent.trim().replace(/\s+/g, " "), on: b.getAttribute("aria-pressed") === "true", h: r.height, out: r.right > w,
        x: Math.round(r.left), y: Math.round(r.top), ico: !!b.querySelector("svg") };
    });
  });
  const tap = (label) => page.evaluate((l) => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    [...sh.querySelectorAll(".js-fav .chip")].find((b) => b.textContent.trim().replace(/\s+/g, " ") === l).click();
  }, label);
  const step = (i, cls) => page.evaluate(([i, cls]) => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    sh.querySelectorAll(".drink-pick")[i].querySelector(cls).click();
  }, [i, cls]);
  const picks = () => page.evaluate(() => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    return [...sh.querySelectorAll(".drink-pick")].map((r) => ({
      name: r.querySelector(".drink-pick-name").textContent.trim(),
      n: r.querySelector(".stepper-value").textContent.trim(),
      h: Math.min(...[...r.querySelectorAll(".stepper-btn")].map((b) => b.getBoundingClientRect().height)),
    }));
  });

  /* 既存の記録（書いて入れたもの）を一つ。中身が変わらないことを後で見る。 */
  const before = await page.evaluate(() => {
    const it = KN.drinks.parse("日本酒1合").items[0];
    const rec = KN.store.addDrink({ ...it, day: KN.util.shiftDay(KN.util.todayKey(), -3), raw: "日本酒1合" });
    return JSON.stringify(rec);
  });
  /* 量は大文字・全角でも読む（前は「500ML」「５００ｍＬ」が読めず一本ぶんの 350ml。11月26日の点検）。 */
  const vols = await page.evaluate(() => ["ビール 500ML", "ビール５００ｍＬ 2本", "ハイボール 1.5Ｌ", "ビール 350ml"]
    .map((s) => KN.drinks.parse(s).items[0].volumeMl).join(","));
  c.check("お酒の量は ML・全角の ｍＬ・Ｌ も読む", vols === "500,1000,1500,350", vols);
  /* ノンアルは量があっても数えない（11月26日、利用者が選んだ）。混ぜて書いた行のお酒は残す。「〜ゼロ」のお酒はお酒。 */
  const na = await page.evaluate(() => ["ノンアルビール 350ml", "ノンアルコールビール2本", "ビール2本とノンアル1本", "ストロングゼロ 500ml", "糖質ゼロ ビール 350ml", "ストロングゼロ", "糖質ゼロビール"]
    .map((s) => { const r = KN.drinks.parse(s); return `${r.items.map((i) => i.volumeMl).join("+") || 0}/${r.unknown}`; }).join(" "));
  c.check("ノンアルは数えない・読めない行にも数えない・お酒の行は残る・数の無い「〜ゼロ」もお酒", na === "0/0 0/0 700/0 500/0 350/0 350/0 350/0", na);

  await page.evaluate(() => KN.app.showScreen("diet"));
  await page.waitForFunction(() => KN.app.activeScreen() === "diet" && document.querySelector("#screen-diet .diet-hero-value"));
  await page.evaluate(() => { KN.screens.diet.openDrinkSheet(KN.util.todayKey()); });
  await page.waitForTimeout(800);

  let f = await favs();
  c.check("札は10", f.length === 10, JSON.stringify(f.map((x) => x.label)));
  c.check("記録が一つあっても、固定の10（字は名前だけ・ウイスキーは量）",
    JSON.stringify(f.map((x) => x.label)) === JSON.stringify(
      ["ビール", "糖質ゼロ", "ビール 4%", "ビール 6%", "焼酎", "焼酎 半分", "ワイン", "ワイン 半分", "ウイスキー 30ml", "ウイスキー 15ml"]),
    JSON.stringify(f.map((x) => x.label)));
  const at = (l) => f.find((x) => x.label === l);
  c.check("縦に同じ種類（同じ列に並び、上がふつう・下が別）",
    at("ビール").x === at("糖質ゼロ").x && at("ビール").y < at("糖質ゼロ").y
    && at("焼酎").x === at("焼酎 半分").x && at("焼酎").y < at("焼酎 半分").y
    && at("ワイン").x === at("ワイン 半分").x && at("ワイン").y < at("ワイン 半分").y
    && at("ビール 4%").x === at("ビール 6%").x && at("ビール 4%").y < at("ビール 6%").y
    && at("ビール").x < at("ビール 4%").x && at("ビール 4%").x < at("焼酎").x && at("焼酎").x < at("ワイン").x
    && at("ビール").y === at("焼酎").y && at("焼酎").y === at("ワイン").y, JSON.stringify(f));
  c.check("ウイスキーは3段目に横並び（左が30ml・右が15ml、上の段より下）",
    at("ウイスキー 30ml").y === at("ウイスキー 15ml").y && at("ウイスキー 30ml").y > at("糖質ゼロ").y
    && at("ウイスキー 30ml").x === at("ビール").x && at("ウイスキー 15ml").x === at("焼酎").x, JSON.stringify(f));
  c.check("どの札にも絵がある", f.every((x) => x.ico), JSON.stringify(f));
  c.check("札の的は44px以上・はみ出さない", f.every((x) => x.h >= 44 && !x.out), JSON.stringify(f));
  /* RS 2回目：札の字は切れない（ビール／4% は二段）。気分は詳細に畳む。時刻は頭の いつ にも。 */
  const rs = await page.evaluate(() => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    return { cut: [...sh.querySelectorAll(".drink-fav-name, .drink-fav-sub")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
      mood: !sh.querySelector(".js-mood").offsetParent, cap: sh.querySelector(".js-hero-cap").textContent, when: sh.querySelector(".js-time + .when-btn").textContent };
  });
  c.check("札の字が切れない・気分は畳む・頭に いつ", !rs.cut.length && rs.mood && rs.cap.endsWith(rs.when) && /^今日/.test(rs.cap), JSON.stringify(rs));

  c.check("背いっぱいの丸角カード", await page.evaluate(() =>
    [...document.querySelectorAll(".sheet.is-open")].pop().classList.contains("is-card")));
  await tap("ビール");
  await page.waitForTimeout(150);
  const moved = (await favs()).filter((x, i) => x.y !== f[i].y || x.x !== f[i].x);
  c.check("押しても札は動かない（続けて押せる）", moved.length === 0, JSON.stringify(moved));
  let p = await picks();
  c.check("押すと一本の行が出る", p.length === 1 && p[0].n === "1本", JSON.stringify(p));
  c.check("−/＋の的は44px以上", p.every((x) => x.h >= 44), JSON.stringify(p));
  await tap("ビール");
  await step(0, ".js-plus");
  await page.waitForTimeout(150);
  p = await picks();
  c.check("もう一度押す・＋ で三本", p[0].n === "3本", JSON.stringify(p));
  await step(0, ".js-minus");
  await tap("ワイン");
  await page.waitForTimeout(150);
  p = await picks();
  c.check("− で二本、ワインが増える", p.length === 2 && p[0].n === "2本" && p[1].n === "1本", JSON.stringify(p));
  f = await favs();
  c.check("選んだ札が点く", f.filter((x) => x.on).map((x) => x.label).join() === "ビール,ワイン", JSON.stringify(f));
  await step(1, ".js-minus");
  await page.waitForTimeout(150);
  p = await picks();
  c.check("0本で行ごと消える", p.length === 1, JSON.stringify(p));

  const read = await page.evaluate(() => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    return sh.querySelector(".js-read").textContent.replace(/\s+/g, " ");
  });
  c.check("合計の行が字のまま出ない（タグが見えない）", !/<div|<span/.test(read), read);
  await tap("ワイン");
  await page.waitForTimeout(150);
  const read2 = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open")].pop()
    .querySelector(".js-read").textContent.replace(/\s+/g, " "));
  c.check("二種類なら合計の行（タグが見えない）", /合計 2種類/.test(read2) && !/<div|<span/.test(read2), read2);
  await step(1, ".js-minus");
  await page.waitForTimeout(150);
  c.check("読み下しが出る（350ml × 2本・約28g）", /350ml × 2本/.test(read) && /約28g/.test(read), read);

  await page.locator(".sheet.is-open .js-save").last().click();
  await page.waitForTimeout(700);
  const saved = await page.evaluate(() => KN.store.drinksOfDay(KN.util.todayKey()));
  const s0 = saved[0] || {};
  c.check("一件で保存・形は今までと同じ",
    saved.length === 1 && s0.kind === "beer" && s0.ml === 350 && s0.count === 2 && s0.unit === "本"
      && s0.volumeMl === 700 && s0.abv === 5 && s0.alcoholG === 28 && s0.kcal === 280 && s0.estimated === true,
    JSON.stringify(s0));
  const again = await page.evaluate((raw) => KN.drinks.parseOne(raw), s0.raw);
  c.check("raw を読み直すと同じ中身", !!again && again.alcoholG === s0.alcoholG && again.volumeMl === s0.volumeMl
    && again.kind === s0.kind && again.estimated === s0.estimated, `${s0.raw} → ${JSON.stringify(again)}`);

  /* 糖質ゼロ・焼酎・ワイン。書き直すと同じ量になる */
  const six = await page.evaluate(() => {
    const fv = KN.drinks.favorites(KN.store.get().diet.drinks);
    return fv.map((t) => {
      const one = KN.drinks.fromFavorite(t, 1);
      const back = KN.drinks.parseOne(one.raw);
      return { label: t.label, kcal: one.kcal, backKcal: back && back.kcal, g: one.alcoholG, raw: one.raw, backG: back && back.alcoholG, backMl: back && back.volumeMl,
        backName: back && back.name, ml: one.volumeMl };
    });
  });
  const g = (l) => six.find((x) => x.label === l);
  c.check("純アルコール：ビール14g・糖質ゼロ14g・4% 11.2g・6% 16.8g・焼酎70ml 14g・半分7g・ワイン700ml 67.2g・半分33.6g",
    g("ビール").g === 14 && g("糖質ゼロ").g === 14 && g("ビール 4%").g === 11.2 && g("ビール 6%").g === 16.8 && g("焼酎").g === 14 && g("焼酎 半分").g === 7
    && g("ワイン").g === 67.2 && g("ワイン 半分").g === 33.6 && g("ウイスキー 30ml").g === 12 && g("ウイスキー 15ml").g === 6, JSON.stringify(six));
  c.check("ウイスキー50%：kcal は度数に比例（30mlで89・15mlで44）、raw は50%を持ち読み直しても同じ",
    g("ウイスキー 30ml").kcal === 89 && g("ウイスキー 15ml").kcal === 44 && g("ウイスキー 30ml").backKcal === 89
    && g("ウイスキー 30ml").raw === "ウイスキー 30ml 50% 1杯", JSON.stringify(six));
  c.check("kcal：糖質ゼロは30・4% は 26kcal/100ml（350mlで105・91）、ふつうのビールは140。読み直しても同じ",
    g("糖質ゼロ").kcal === 105 && g("ビール 4%").kcal === 91 && g("ビール").kcal === 140 && g("ビール 6%").kcal === 140
    && g("糖質ゼロ").backKcal === 105 && g("ビール 4%").backKcal === 91, JSON.stringify(six));
  c.check("どの札も raw を読み直して同じ量・同じ純アルコール",
    six.every((x) => x.backG === x.g && x.backMl === x.ml), JSON.stringify(six));
  c.check("糖質ゼロは名前が残る", g("糖質ゼロ").backName === "糖質ゼロ", JSON.stringify(g("糖質ゼロ")));

  const after = await page.evaluate((id) => JSON.stringify(KN.store.get().diet.drinks.find((d) => d.id === id)), JSON.parse(before).id);
  c.check("既存の記録は変わらない", after === before, `${before}\n${after}`);

  /* 直す紙は一件の話なので、札は出ない */
  await page.evaluate((id) => KN.screens.diet.openDrinkSheet(KN.util.todayKey(), id), s0.id);
  await page.waitForTimeout(700);
  const edit = await page.evaluate(() => {
    const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
    return { fav: sh.querySelectorAll(".js-fav").length, q: sh.querySelector(".js-q").value };
  });
  c.check("直す紙には札が無く、欄に raw", edit.fav === 0 && edit.q === s0.raw, JSON.stringify(edit));

  /* 直す紙の本数（−／＋）：押すと字の欄と合計が変わり、保存でその一件の量が変わる */
  const n0 = s0.count || 1;
  await page.click(".sheet.is-open .js-step .js-plus");
  await page.waitForTimeout(200);
  const stepped = await page.evaluate(() => ({ q: document.querySelector(".sheet.is-open .js-q").value, n: document.querySelector(".sheet.is-open .js-step .js-n").textContent }));
  await page.click(".sheet.is-open .js-save");
  await page.waitForTimeout(500);
  const stepSaved = await page.evaluate((id) => KN.store.get().diet.drinks.find((d) => d.id === id), s0.id);
  c.check("直す紙の＋で本数が増え、保存でその一件の量が変わる（件数は増えない）",
    stepSaved && stepSaved.count === n0 + 1 && stepSaved.volumeMl === Math.round(s0.volumeMl / n0 * (n0 + 1) * 10) / 10, JSON.stringify([stepped, stepSaved && [stepSaved.count, stepSaved.volumeMl], n0, s0.volumeMl]));
  await page.evaluate(() => { KN.app.showScreen("tasks"); KN.app.showScreen("diet"); });
  await page.waitForTimeout(300);

  /* 「今週 純アルコール…・350ml 缶で◯本ぶん」の一行は画面から外した（11月13日。隙間のもと）。 */
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  c.check("週の一行は画面に出ない", await page.evaluate(() => !document.querySelector("#screen-diet .hl-drink-week") && !/350ml 缶で/.test(document.querySelector("#screen-diet").innerText)));

  c.check("絵文字なし", await page.evaluate(() => !/\p{Extended_Pictographic}/u.test(document.body.innerText)));
  /* 一行に二種類：raw はそれぞれ自分のぶん。片方を直す紙で開いて保存しても、増えない・入れ替わらない
     （前は二つとも一行まるごとを持ち、直す紙が二つを読んで足し直していた。12月2日の精読）。 */
  const ids0 = await page.evaluate(() => KN.store.drinksOfDay(KN.util.todayKey()).map((d) => d.id));
  await page.evaluate(() => { KN.screens.diet.openDrinkSheet(KN.util.todayKey()); });
  await page.waitForTimeout(700);
  await page.fill(".sheet.is-open .js-q", "ビール350ml 2本とワイン1杯");
  await page.waitForTimeout(300);
  await page.locator(".sheet.is-open .js-save").last().click();
  await page.waitForTimeout(700);
  const pair = await page.evaluate((ids) => KN.store.drinksOfDay(KN.util.todayKey()).filter((d) => !ids.includes(d.id))
    .map((d) => ({ id: d.id, kind: d.kind, raw: d.raw })), ids0);
  const wine = pair.find((d) => d.kind === "wine") || {};
  await page.evaluate((id) => KN.screens.diet.openDrinkSheet(KN.util.todayKey(), id), wine.id);
  await page.waitForTimeout(700);
  const wineQ = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(".js-q").value);
  await page.locator(".sheet.is-open .js-save").last().click();
  await page.waitForTimeout(700);
  const pair2 = await page.evaluate((ids) => KN.store.drinksOfDay(KN.util.todayKey()).filter((d) => !ids.includes(d.id))
    .map((d) => d.kind).sort().join(), ids0);
  c.check("一行の二種類は raw が別々で、片方を直して保存しても件数・種類が変わらない",
    pair.length === 2 && pair.every((d) => !/と/.test(d.raw)) && !/ビール/.test(wineQ) && pair2 === "beer,wine",
    JSON.stringify({ pair, wineQ, pair2 }));
  /* ノンアルと打ったら「読めませんでした」の警告ではなく、数えないと一言。 */
  await page.evaluate(() => { KN.screens.diet.openDrinkSheet(KN.util.todayKey()); });
  await page.waitForTimeout(700);
  await page.fill(".sheet.is-open .js-q", "ノンアルビール 350ml");
  await page.waitForTimeout(300);
  const naSay = await page.evaluate(() => { const r = [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(".js-read");
    return { t: r.textContent.trim(), warn: !!r.querySelector(".is-warn") }; });
  c.check("ノンアルは「ノンアルコール飲料は集計に含まれません」（警告にしない）", naSay.t === "ノンアルコール飲料は集計に含まれません" && !naSay.warn, JSON.stringify(naSay));
  await page.keyboard.press("Escape");
  c.check("ページの例外なし", errors.length === 0, errors.join("\n"));
  await browser.close();
  c.done();
})();
