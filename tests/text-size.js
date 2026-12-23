/* 文字の大きさ（B11）。設定 → 外観 → 文字の大きさ。
   - 既定は「標準」で、いままでと同じ大きさ（--fs-k を書かない）
   - 押したその場で字が変わる・読み直しても残る
   - 知らない値は「標準」へ戻る（reconcile）
   - 特大でも、横にはみ出して読めなくなる字が増えない（四つの席と設定）
   - 時間割の札：題が二行に折れても、題と長さの字が札の下で切れない（標準・特大）
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/text-size.js
   SHOTS=<置き場> を付けると、特大の各画面をそこへ撮る（リポジトリの外に）。 */
const path = require("path");
const { open, checker } = require("./lib");

(async () => {
  const t = checker("text-size");
  const { browser, page, errors } = await open();

  const k = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--fs-k").trim());
  /* --fs-md は calc() のまま返るので、字を一つ置いて測る。 */
  const bodyPx = () => page.evaluate(() => {
    const p = document.createElement("span");
    p.style.fontSize = "var(--fs-md)"; p.textContent = "あ";
    document.body.append(p);
    const px = parseFloat(getComputedStyle(p).fontSize);
    p.remove();
    return px;
  });

  t.check("既定は標準", (await page.evaluate(() => KN.store.get().settings.textSize)) === "std");
  t.check("標準では倍率を書かない", !(await page.evaluate(() => document.documentElement.style.getPropertyValue("--fs-k"))));
  const base = await bodyPx();
  t.check("標準の本文は 15px", Math.abs(base - 15) < 0.01, String(base));

  /* 横にはみ出して切れている字の数（見えている画面の中だけ）。 */
  const clipped = () => page.evaluate(() => {
    const scr = document.querySelector(".screen.is-active") || document.body;
    let n = 0; const who = [];
    scr.querySelectorAll("*").forEach((el) => {
      if (!el.childNodes.length || el.children.length) return;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") return;
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflow !== "visible" && cs.textOverflow !== "ellipsis") {
        n++; who.push(el.className || el.tagName);
      }
    });
    return { n, who: who.slice(0, 5) };
  });

  await page.evaluate(() => {
    const due = KN.util.todayKey();
    [["年末の大掃除の道具と洗剤を買い足す", "19:00", 60], ["子どもの歯科検診の予約の電話をかける", "20:30", 15], ["会議の資料をまとめる", "21:30", 30]]
      .forEach(([title, time, minutes]) => KN.store.addTodo({ title, due, time, minutes }));
  });
  const cards = () => page.evaluate(async () => {
    KN.app.showScreen("todo");
    await new Promise((r) => setTimeout(r, 500));
    const xs = [...document.querySelectorAll("#screen-todo .tl-row > .tl-item")].filter((e) => e.getClientRects().length);
    const cut = xs.filter((e) => [...e.querySelectorAll(".item-name, .tl-facts")]
      .some((x) => x.getClientRects().length && x.getBoundingClientRect().bottom > e.getBoundingClientRect().bottom + 1));
    const head = document.querySelector("#screen-todo .strip-next");
    return { n: xs.length, cut: cut.map((e) => e.textContent.replace(/\s+/g, "")), head: head && getComputedStyle(head).fontSize };
  });
  const std = await cards();
  t.check("時間割の札：標準で、題と長さの字が切れない", std.n >= 3 && !std.cut.length, JSON.stringify(std));

  const tabs = ["daily", "todo", "list", "diet"];
  const before = {};
  for (const id of tabs) {
    await page.evaluate((id) => KN.app.showScreen(id), id);
    await page.waitForTimeout(400);
    before[id] = await clipped();
  }

  /* 設定 → 外観 → 特大 を指で押す。 */
  await page.evaluate(() => KN.app.showScreen("settings"));
  await page.waitForTimeout(500);
  await page.locator(".set-layer:last-child .set-row", { hasText: "表示と操作" }).first().click();
  await page.waitForTimeout(600);
  /* 文字の大きさは段のある滑り棒（2026年10月24日。前は四つの札）。右端の段へ動かして離す。 */
  const range = page.locator(".set-layer:last-child .js-size");
  t.check("滑り棒は三段・いまは標準（左端）", (await range.getAttribute("max")) === "2" && (await range.inputValue()) === "0");
  await range.evaluate((r) => {
    r.value = "2";
    r.dispatchEvent(new Event("input", { bubbles: true }));
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(250);
  t.check("特大で倍率 1.25", (await k()) === "1.25", await k());
  t.check("特大の本文は 18.75px", Math.abs((await bodyPx()) - 18.75) < 0.01);
  t.check("記録も特大・組み直した棒も右端（読み上げは「特大」）",
    (await page.evaluate(() => KN.store.get().settings.textSize)) === "xl"
      && (await page.locator(".set-layer:last-child .js-size").inputValue()) === "2"
      && (await page.locator(".set-layer:last-child .js-size").getAttribute("aria-valuetext")) === "特大");
  /* 「iPhone に合わせる」を入れると棒はしまう（端末に任せているあいだ、段は効かない）。 */
  await page.locator(".set-layer:last-child .set-row.is-sw", { hasText: "iPhone の設定に合わせる" }).click();
  await page.waitForTimeout(250);
  t.check("「iPhone に合わせる」で記録は auto・棒は出ない",
    (await page.evaluate(() => KN.store.get().settings.textSize)) === "auto"
      && (await page.locator(".set-layer:last-child .js-size").count()) === 0);
  await page.locator(".set-layer:last-child .set-row.is-sw", { hasText: "iPhone の設定に合わせる" }).click();
  await page.waitForTimeout(250);
  await page.locator(".set-layer:last-child .js-size").evaluate((r) => {
    r.value = "2";
    r.dispatchEvent(new Event("input", { bubbles: true }));
    r.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForTimeout(250);
  const setFs = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".set-layer:last-child .set-title")).fontSize));
  t.check("設定の字も大きくなる（17 → 21.25）", Math.abs(setFs - 21.25) < 0.01, String(setFs));
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, "text-size-settings.png") });

  for (const id of tabs) {
    await page.evaluate((id) => KN.app.showScreen(id), id);
    await page.waitForTimeout(400);
    const c = await clipped();
    t.check(`${id}：特大でも切れる字が増えない（${before[id].n} → ${c.n}）`, c.n <= before[id].n, c.who.join(", "));
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `text-size-${id}.png`) });
  }

  const xl = await cards();
  t.check("時間割の札：特大でも、題と長さの字が切れない", xl.n >= 3 && !xl.cut.length, JSON.stringify(xl));

  /* 読み直しても残る。 */
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  t.check("読み直しても特大のまま", (await k()) === "1.25");

  /* いちばん狭い画面（320px＝拡大表示の iPhone SE）に特大：頭の曜日が虫めがねの下へ入らず、紙の行の名は切れない（足りなければ右の値が折れる）。 */
  const full = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 568 });
  const tight = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
    KN.app.showScreen("todo"); await wait(500);
    const day = document.querySelector("#head .day-w").getBoundingClientRect(), find = document.querySelector("#head .js-search-btn svg, .js-search-btn svg").getBoundingClientRect();
    out.gap = Math.round(find.left - day.right);
    const cut = async (open) => { open(); await wait(700); const sh = [...document.querySelectorAll(".sheet.is-open")].pop();
      const r = [...sh.querySelectorAll(".d-label")].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
      out.wide = Math.max(out.wide || 0, sh.scrollWidth - sh.clientWidth); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await wait(500); return r; };
    out.todo = await cut(() => KN.screens.todo.open(KN.store.addTodo({ title: "泊まりの研修", due: KN.util.shiftDay(KN.util.todayKey(), 9), endDay: KN.util.shiftDay(KN.util.todayKey(), 11), kind: "event" }).id));
    out.goods = await cut(() => KN.productSheet.open(KN.store.addProduct({ name: "ほうれん草", categoryId: KN.store.guessCategory("ほうれん草") }).id));
    return out;
  });
  t.check("320px に特大：曜日が虫めがねにかからない・紙の行の名が切れない・横へはみ出さない", tight.gap >= 2 && !tight.todo.length && !tight.goods.length && tight.wide <= 0, JSON.stringify(tight));
  await page.setViewportSize(full);

  /* 端末に合わせる：Chromium は -apple-system-body を知らないので 1。 */
  await page.evaluate(() => { KN.store.update((s) => { s.settings.textSize = "auto"; }); KN.app.applyTextSize("auto"); });
  t.check("端末（この試験のブラウザ）では標準と同じ", (await k()) === "1" && Math.abs((await bodyPx()) - 15) < 0.01, await k());

  /* 知らない値は標準へ。 */
  await page.evaluate(() => KN.store.update((s) => { s.settings.textSize = "huge"; }));
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  t.check("知らない値は標準へ戻る", (await page.evaluate(() => KN.store.get().settings.textSize)) === "std");

  t.check("エラーが出ない", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})();
