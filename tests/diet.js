/* ダイエット（health）の主な筋（R20）。記録する・直す・消す・日をまたぐ、を画面から。

   時計は 2026年9月29日 21:00 に止める（あとで 9月30日 0:05 へ進める）。
   - ＋ →「体重」→ 紙「体重を記録」→ 打って「記録する」：その日の体重になり、頭の枠に出る
   - 読み直しても残る
   - 記録した知らせの［時刻］で時刻を直し、元に戻すで戻る。新しい一件の元に戻すは、その一件を外す
   - 頭の数を押すと「体重を直す」：直すと一件のまま値が変わる（増えない）
   - 紙の ⋯ →「消す」（確かめずに消え、「元に戻す」が付く・U11）：記録が無くなり、頭は「—」
   - 日をまたぐ（時計を進めて、戻ってきた＝visibilitychange）：画面は新しい今日を向き、
     前の日の記録は前の日のまま（動かない・今日の枠に「今日」として出ない）。暦で
     前の日へ戻ると、その記録が出る
   - 食事：＋ →「食事」で一行書くと、その日の食事の記録になる
   - 全角の数（体脂肪・目標・ワークアウト）を読む。AI の返事の「夜食」は間食。取り込みの見本の日は開いた日
   - 席を開いただけではクリップボードを読まない（読むのは「コピーした内容を取り込む」を押したときだけ）
   - 評価の色や言葉を足さない決まりは health の側には無いが、絵文字は出さない（CLAUDE.md） */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("diet");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 8, 29, 21, 0)); },
  });
  const sheet = ".sheet.is-open";
  const heroKg = () => page.evaluate(() => {
    const b = document.querySelector("#screen-diet .diet-hero-value b");
    const l = document.querySelector("#screen-diet .diet-hero-label");
    return { kg: b ? b.textContent.trim() : null, label: l ? l.textContent.trim() : null };
  });
  const plusPick = async (label) => {
    await page.locator(".js-open-add:visible").first().click();
    await page.locator("[role=menuitem], .fab-menu button, .menu-item", { hasText: label }).first().click();
    await page.waitForSelector(sheet);
    await page.waitForTimeout(250);
  };
  const saveSheet = async () => {
    /* 打つと、一拍おいて足もとの帯が隠れ、頭の右に同じ釦が出る（ui.js の topOk）。どちらに居るかが落ち着いてから押す。 */
    for (let was = -1, same = 0; same < 3; await page.waitForTimeout(80)) {
      const up = await page.locator(`${sheet} .sheet-ok:visible`).count();
      same = up === was ? same + 1 : 0;
      was = up;
    }
    await page.locator(`${sheet} .sheet-ok:visible, ${sheet} .js-save:visible`).first().click();
    await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300);
  };

  await page.evaluate(() => KN.app.showScreen("diet"));
  await page.waitForFunction(() => KN.app.activeScreen() === "diet" && document.querySelector("#screen-diet .diet-hero-value"));
  await page.waitForTimeout(300);
  let h = await heroKg();
  t.check("記録の無い日の頭は「—」", h.kg === "—", JSON.stringify(h));
  /* 食品の一行読み：大文字・全角の単位も量として読む（前は「牛乳1L」が量なしの一杯ぶん。11月26日の点検）。 */
  const units = await page.evaluate(() => ["牛乳1L", "水500mL", "牛乳0.5Ｌ", "ご飯150G", "牛乳200ｃｃ", "ご飯150g"].map((s) => {
    const p = KN.foodData.parseLine(s);
    return `${p.name}|${p.qty}|${p.unit}`;
  }).join(" "));
  t.check("食品の一行読みは L・mL・全角の単位も量にする", units === "牛乳|1|l 水|500|ml 牛乳|0.5|l ご飯|150|g 牛乳|200|ml ご飯|150|g", units);
  /* 歩行距離：数に続く m はメートル（前は「50m」を 50km と読んだ）。 */
  const kms = await page.evaluate(() => ["50m", "6100 m", "6.1km", "6.1", "800", "3,200メートル"].map((s) => KN.healthSync.toKm(s)).join(","));
  t.check("歩行距離の m・km・単位なしの読み", kms === "0.05,6.1,6.1,6.1,0.8,3.2", kms);
  /* 取り込みの日付：ショートカットの書式の形を読む。読めない日付は今日へ入れない（前は黙って今日にし、今日の歩数を上書きできた）。 */
  const days = await page.evaluate(() => ["2026-09-27", "2026/9/27", "2026年9月27日 日曜日", "２０２６－０９－２７", "昨日", "2026-09-27T12:30:00+09:00",
    "2026-02-30", "あさって", ""].map((s) => KN.healthSync.dayOf(s) || "×").join(","));
  t.check("取り込みの日付は年月日・スラッシュ・全角・昨日・ISO を読み、無い日は読まない", days === "2026-09-27,2026-09-27,2026-09-27,2026-09-27,2026-09-28,2026-09-27,×,×,×", days);
  const bad = await page.evaluate(() => {
    const H = KN.healthSync, S = KN.store, today = KN.util.todayKey();
    const a = H.importText("day=あさって\nsteps=5000", { auto: true });
    const b = H.importText("day=2026-09-27\nsteps=100\nday=ばつ\nsteps=200");
    const steps = (d) => S.healthOfDay(d, "steps").map((h) => h.value).join("+") || "なし";
    const out = { a: a.ok + "|" + a.error, b: b.ok + "|" + b.skipped, today: steps(today), d27: steps("2026-09-27") };
    S.update((s) => { s.diet.health = s.diet.health.filter((h) => h.type !== "steps"); });
    return out;
  });
  t.check("読めない日付の便は今日の歩数にならず、読めた日の行だけ入る",
    bad.a.startsWith("false|日付を読み取れませんでした") && bad.b === "true|1" && bad.today === "なし" && bad.d27 === "100", JSON.stringify(bad));
  /* AI の返事の「夜食」は間食（前は「夜」が先に当たって夕食に足された。12月2日の精読）。 */
  const late = await page.evaluate(() => {
    const r = KN.screens.diet.readAiReply("食品: おにぎり\nカロリー: 180\n区分: 夜食\n夜食合計: 180\n夕食合計: 600\n摂取カロリー: 780");
    return r.slots;
  });
  t.check("AI の返事の「夜食」は間食、「夕食」は夜", late.snack === 180 && late.dinner === 600, JSON.stringify(late));

  /* ---- 記録する ---- */
  await plusPick("体重");
  t.check("＋ →「体重」で「体重を記録」の紙", (await page.locator(`${sheet} .sheet-title, ${sheet} h2`).first().innerText()).includes("体重を記録"));
  await page.locator(`${sheet} .js-kg`).fill("60.4");
  // 体脂肪を三桁打ち終えたら、鍵盤を閉じる（欄から focus が外れる）
  await page.locator(`${sheet} .js-fat`).focus();
  await page.keyboard.type("215");
  await page.waitForTimeout(200);
  const fatState = await page.evaluate((s) => {
    const el = document.querySelector(`${s} .js-fat`);
    return { v: el.value, focused: document.activeElement === el };
  }, sheet);
  t.check("体脂肪を三桁打つと 21.5 になり、鍵盤が閉じる", fatState.v === "21.5" && !fatState.focused, JSON.stringify(fatState));
  await saveSheet();
  let W = await page.evaluate(() => KN.store.get().diet.weights.map((w) => ({ day: w.day, kg: w.kg, fat: w.fat, source: w.source })));
  t.check("記録すると、その日の体重が一件入る", W.length === 1 && W[0].day === "2026-09-29" && W[0].kg === 60.4 && W[0].fat === 21.5
    && W[0].source === "manual", JSON.stringify(W));
  h = await heroKg();
  t.check("頭の枠に 60.4 と出る", h.kg === "60.4", JSON.stringify(h));
  /* 記録した知らせは［時刻］［元に戻す］（やることの済ませたと同じ形・12月16日）。 */
  const wTime = () => page.evaluate(() => KN.store.get().diet.weights.map((w) => w.time).join(","));
  const said = await page.evaluate(() => [...document.querySelectorAll(".toast")].map((e) => e.textContent).join("|"));
  t.check("記録した知らせに 時刻 と 元に戻す（時刻つき）", /記録しました 21:00/.test(said) && /時刻/.test(said) && /元に戻す/.test(said), said);
  await page.locator(".toast .toast-action", { hasText: "時刻" }).click();
  await page.waitForSelector(".note-wheels.is-time", { timeout: 2000 });
  await page.locator(".note-wheels.is-time .note-wheel").first().locator(".note-wheel-row", { hasText: /^7時$/ }).click();
  await page.waitForTimeout(700);
  await page.click(".note-pop .when-ok");
  await page.waitForTimeout(500);
  const t7 = await wTime();
  await page.locator(".toast .toast-action", { hasText: "元に戻す" }).click();
  await page.waitForTimeout(300);
  t.check("［時刻］で 7:00 に直り、元に戻すで 21:00 へ", t7 === "07:00" && (await wTime()) === "21:00", `${t7} → ${await wTime()}`);

  await page.evaluate(() => KN.store.flush());
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  await page.evaluate(() => KN.app.showScreen("diet"));
  await page.waitForFunction(() => KN.app.activeScreen() === "diet" && document.querySelector("#screen-diet .diet-hero-value"));
  await page.waitForTimeout(300);
  h = await heroKg();
  t.check("読み直しても残る", h.kg === "60.4", JSON.stringify(h));

  /* ---- 直す ---- */
  await page.locator("#screen-diet .js-weight").click();
  await page.waitForSelector(sheet);
  await page.waitForTimeout(250);
  const title2 = await page.locator(`${sheet} .sheet-title, ${sheet} h2`).first().innerText();
  const prefilled = await page.locator(`${sheet} .js-kg`).inputValue();
  t.check("頭の数を押すと「体重を編集」（いまの値が入っている）", title2.includes("体重を編集") && prefilled === "60.4", `${title2} ${prefilled}`);
  await page.locator(`${sheet} .js-kg`).fill("60.1");
  await saveSheet();
  W = await page.evaluate(() => KN.store.get().diet.weights.map((w) => w.kg));
  h = await heroKg();
  t.check("直すと一件のまま値が変わる", W.length === 1 && W[0] === 60.1 && h.kg === "60.1", JSON.stringify({ W, h }));
  /* 全角で打った数も読む（前は体脂肪が黙って消え、目標の紙は保存で空になり、ワークアウトは「時間を入れて」）。 */
  await page.locator("#screen-diet .js-weight").click();
  await page.waitForSelector(sheet);
  await page.waitForTimeout(250);
  await page.locator(`${sheet} .js-fat`).fill("１９．８");
  await saveSheet();
  await page.evaluate(() => KN.screens.diet.openGoalSheet());
  await page.waitForSelector(sheet);
  await page.waitForTimeout(250);
  await page.locator(`${sheet} .js-tw`).fill("５８．５");
  await saveSheet();
  await plusPick("歩数・睡眠");
  await page.locator(`${sheet} .js-wadd`).click();
  await page.waitForTimeout(300);
  const wSheet = page.locator(sheet).last();
  await wSheet.locator(".js-m").fill("４２");
  await wSheet.locator(".js-k").fill("２１０");
  await wSheet.locator(".btn-primary", { hasText: "追加" }).last().click();
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
  const wide = await page.evaluate(() => ({ fat: KN.store.get().diet.weights.map((w) => w.fat),
    goal: KN.store.get().diet.goal.targetKg,
    work: KN.store.healthOfDay("2026-09-29", "workout").map((w) => [w.value, w.kcal]) }));
  t.check("全角の数：体脂肪・目標体重・ワークアウトの分と kcal を読む",
    wide.fat.length === 1 && wide.fat[0] === 19.8 && wide.goal === 58.5 && wide.work.length === 1 && wide.work[0][0] === 42 && wide.work[0][1] === 210,
    JSON.stringify(wide));
  await page.evaluate(() => { KN.store.setGoal({ targetKg: null }); KN.store.update((s) => { s.diet.health = s.diet.health.filter((x) => x.type !== "workout"); }); });
  /* 無い数（null）を 0 にしない：消費の無い運動は「・ 0kcal」と出さない・料金の無い推計は「約$0.0000」と出さない。 */
  const nul = await page.evaluate(() => {
    KN.store.putHealth({ type: "workout", day: "2026-09-29", value: 20, label: "歩く", kcal: null, externalId: "t-null-kcal" });
    const w = KN.store.healthOfDay("2026-09-29", "workout")[0];
    const m = KN.store.addMeal({ day: "2026-09-29", slot: "lunch", memo: "試験",
      ai: { kcal: 500, cost: { usd: null, inputTokens: 1200, outputTokens: null } } });
    const out = { kcal: w && w.kcal, cost: m && m.ai.cost };
    KN.store.removeMeal(m.id);
    KN.store.update((s) => { s.diet.health = s.diet.health.filter((x) => x.type !== "workout"); });
    return out;
  });
  t.check("無い kcal・料金・トークン数は 0 にしない", nul.kcal === null && nul.cost && nul.cost.usd === null
    && nul.cost.inputTokens === 1200 && nul.cost.outputTokens === null, JSON.stringify(nul));

  /* ---- 消す ---- */
  await page.locator("#screen-diet .js-weight").click();
  await page.waitForSelector(`${sheet} .js-menu`);
  await page.waitForTimeout(250);
  await page.locator(`${sheet} .js-menu`).click();
  await page.locator(".note-pop-item.is-danger").click();
  await page.waitForTimeout(500);
  const undoText = await page.evaluate(() => (document.querySelector(".toast") || {}).textContent || "");
  t.check("⋯ の「消す」は確かめずに消え、「元に戻す」が付く（U11）",
    !(await page.locator('[aria-label="この記録を消しますか？"]').count()) && /削除しました/.test(undoText) && /元に戻す/.test(undoText), undoText);
  W = await page.evaluate(() => KN.store.get().diet.weights.length);
  h = await heroKg();
  t.check("消すと記録が無くなり、頭は「—」", W === 0 && h.kg === "—", JSON.stringify({ W, h }));
  /* 「元に戻す」付きの知らせ（30秒）は ＋ の真ん中に重なる（決めた形）。待つと Playwright の30秒と競って、重い機械で
     落ちる（10月17日、T1）。人と同じく知らせの字を押して下げる。 */
  await page.locator(".toast").first().click({ position: { x: 16, y: 16 } });
  await page.waitForFunction(() => !document.querySelector(".toast"), null, { timeout: 3000 });

  /* ---- 食事を一行 ---- */
  await plusPick("食事");
  const mealInput = page.locator(`${sheet} textarea, ${sheet} input[type=text], ${sheet} .input`).first();
  await mealInput.fill("試験のおにぎり");
  await page.locator(`${sheet} .js-save`).first().click().catch(() => {});
  await page.waitForTimeout(500);
  if (await page.locator(sheet).count()) {
    await page.locator(`${sheet} button`, { hasText: /保存|記録|閉じる/ }).first().click().catch(() => {});
    await page.waitForTimeout(400);
  }
  const meals = await page.evaluate(() => KN.store.get().diet.meals.map((m) => ({ day: m.day, memo: m.memo,
    items: (m.items || []).map((i) => i.name) })));
  t.check("＋ →「食事」で書いた一行が、その日の食事になる",
    meals.some((m) => m.day === "2026-09-29" && (String(m.memo).includes("試験のおにぎり") || m.items.some((n) => String(n).includes("試験のおにぎり")))),
    JSON.stringify(meals));

  /* ---- 日をまたぐ ---- */
  await plusPick("体重");
  await page.locator(`${sheet} .js-kg`).fill("60.0");
  await saveSheet();
  await page.clock.setFixedTime(new Date(2026, 8, 30, 0, 5));
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(500);
  const cross = await page.evaluate(() => ({
    day: KN.screens.diet.day(), today: KN.util.todayKey(),
    weights: KN.store.get().diet.weights.map((w) => w.day),
  }));
  h = await heroKg();
  t.check("日をまたぐと、画面は新しい今日（9月30日）を向く", cross.today === "2026-09-30" && cross.day === "2026-09-30", JSON.stringify(cross));
  t.check("前の日の記録は前の日のまま（動かない）", cross.weights.length === 1 && cross.weights[0] === "2026-09-29", JSON.stringify(cross));
  t.check("新しい今日の頭に、前の日の体重を「今日」として出さない", !(h.label || "").startsWith("今日") || h.kg === "—", JSON.stringify(h));
  /* 記録した知らせの［元に戻す］は、入れた一件を外す。 */
  await plusPick("体重");
  await page.locator(`${sheet} .js-kg`).fill("59.8");
  await saveSheet();
  const nW = () => page.evaluate(() => KN.store.get().diet.weights.length);
  const added = await nW();
  await page.locator(".toast .toast-action", { hasText: "元に戻す" }).click();
  await page.waitForTimeout(300);
  t.check("記録した知らせの元に戻すで、入れた一件が外れる", added === 2 && (await nW()) === 1, `${added} → ${await nW()}`);
  /* 帯の暦で前の日を押す（shared-day.js と同じ手） */
  await page.evaluate(() => document.querySelector('#head .cal-day[data-day="2026-09-29"]').click());
  await page.waitForFunction(() => KN.screens.diet.day() === "2026-09-29", null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(400);
  h = await heroKg();
  const backDay = await page.evaluate(() => KN.screens.diet.day());
  t.check("暦で前の日へ戻ると、その記録が出る", backDay === "2026-09-29" && h.kg === "60.0", JSON.stringify({ backDay, h }));

  /* 取り込みの紙の見本の日は、開いた日（前は読み込んだ日のまま）。 */
  await page.evaluate(() => KN.screens.diet.openSyncSheet());
  await page.waitForSelector(sheet);
  const sample = await page.locator(`${sheet} .js-t`).inputValue();
  t.check("取り込みの見本の日は開いた日", sample.startsWith("day=2026-09-30"), sample);
  /* 席を開いただけでは、クリップボードを読まない（iOS は「ペースト」の返事まで画面を止める）。押したときだけ読む。 */
  await page.evaluate(() => {
    window.__reads = 0;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => { window.__reads++; return "健康の記録ではない字"; }, writeText: async () => {} } });
  });
  await page.locator(`${sheet} .js-paste`).click();
  await page.waitForTimeout(200);
  const pressed = await page.evaluate(() => window.__reads);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  const entered = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__reads = 0;
    KN.app.showScreen("todo"); await wait(500);
    KN.app.showScreen("diet"); await wait(500);
    return { reads: window.__reads, relay: KN.healthRelay.configured(), auto: KN.store.get().settings.dietAutoSync !== false };
  });
  t.check("コピーした内容を取り込む：押すと読む", pressed === 1, String(pressed));
  t.check("中継サーバーの無い端末でも、席を開いただけでは読まない", entered.reads === 0 && !entered.relay && entered.auto, JSON.stringify(entered));

  /* 長押しの候補（js/diet-menus.js）。右クリックで同じ小窓。 */
  {
    const D1 = "2026-09-30", D0 = "2026-09-29";
    await page.evaluate(([d1, d0]) => {
      const S = KN.store;
      S.get().diet.meals.filter((m) => m.day === d1 || m.day === d0).map((m) => m.id).forEach((id) => S.removeMeal(id));
      S.setSlotMemo(d0, "breakfast", "ごはん 味噌汁"); S.setSlotMemo(d0, "lunch", "そば"); S.setSlotMemo("2026-09-28", "breakfast", "食べなかった");
      S.addDrink({ day: d0, time: "19:00", name: "缶", kind: "beer", ml: 350, count: 2, volumeMl: 700, abv: 5, alcoholG: 28, kcal: 280 });
      KN.screens.diet.goDay(d1);
    }, [D1, D0]);
    await page.waitForTimeout(700);
    const menu = async (sel) => { await page.locator(sel).first().click({ button: "right" }); await page.waitForSelector(".note-pop.is-open .note-pop-item"); return page.$$eval(".note-pop.is-open .note-pop-item", (xs) => xs.map((x) => x.textContent.trim())); };
    const pick = async (label) => { await page.locator(".note-pop.is-open .note-pop-item", { hasText: label }).first().click(); await page.waitForTimeout(400); };
    const back = async () => { await page.evaluate(() => [...document.querySelectorAll(".toast-action")].filter((x) => x.textContent === "元に戻す").pop().click()); await page.waitForTimeout(350); };
    const memo = (d, sl) => page.evaluate(([d, sl]) => KN.store.slotMemo(d, sl), [d, sl]);
    const row = (sl) => `#screen-diet .diet-slot-view[data-slot="${sl}"]`;
    const old = await menu(row("breakfast"));
    t.check("まだの枠：最近の食事（食べなかった日は数えない）と「食べなかった」", old[0] === "ごはん 味噌汁" && old.filter((x) => x === "食べなかった").length === 1 && old[old.length - 1] === "食べなかった", old.join());
    await pick("ごはん 味噌汁");
    t.check("選ぶと、その枠に入る", (await memo(D1, "breakfast")) === "ごはん 味噌汁");
    await back();
    t.check("元に戻すで空に", (await memo(D1, "breakfast")) === "");
    await menu("#screen-diet .js-kcal");
    await pick("前日と同じ食事");
    t.check("合計の長押し：前日と同じ食事を、まだの枠へ", (await memo(D1, "breakfast")) === "ごはん 味噌汁" && (await memo(D1, "lunch")) === "そば" && (await memo(D1, "dinner")) === "");
    const full = await menu(row("lunch"));
    t.check("書いてある枠：コピー・まだの枠へ移動・削除", full.join() === "コピー,夕食に移動,間食に移動,削除", full.join());
    await pick("夕食に移動");
    t.check("別の枠へ移る（字はそのまま）", (await memo(D1, "lunch")) === "" && (await memo(D1, "dinner")) === "そば");
    await back();
    t.check("元に戻すで元の枠", (await memo(D1, "lunch")) === "そば" && (await memo(D1, "dinner")) === "");
    await menu(row("lunch"));
    await pick("削除");
    const gone = await memo(D1, "lunch");
    await back();
    t.check("削除も元に戻せる", gone === "" && (await memo(D1, "lunch")) === "そば");
    const n0 = await page.evaluate((d) => KN.store.drinksOfDay(d).length, D1);
    await menu("#screen-diet .js-cell.js-drink");
    await pick("缶");
    const dr = await page.evaluate((d) => KN.store.drinksOfDay(d).pop(), D1);
    t.check("前と同じお酒：1つぶんの量で入る", !!dr && dr.count === 1 && dr.volumeMl === 350 && dr.alcoholG === 14 && dr.kcal === 140 && (await page.evaluate((d) => KN.store.drinksOfDay(d).length, D1)) === n0 + 1, JSON.stringify(dr));
    await back();
    t.check("元に戻すで外れる", (await page.evaluate((d) => KN.store.drinksOfDay(d).length, D1)) === n0);
    await page.evaluate((d) => KN.store.addMeal({ day: d, slot: "snack", items: [{ name: "りんご", kcal: 80 }, { name: "チーズ", kcal: 60 }] }), D1);
    await page.waitForTimeout(400);
    t.check("品目だけの食事も、枠に品の名", (await page.locator(row("snack")).first().innerText()).includes("りんご、チーズ"));
    const days = await menu("#screen-diet .js-ai-paste");
    t.check("貼り付けの長押し：どの日のぶんか", days.length === 3 && days[0].startsWith("今日") && days[1].startsWith("昨日"), days.join());
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }

  const txt = await page.locator("#screen-diet").innerText();
  t.check("絵文字を出さない", !/\p{Extended_Pictographic}/u.test(txt));
  t.check("ページのエラーなし", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exitCode = 1; });
