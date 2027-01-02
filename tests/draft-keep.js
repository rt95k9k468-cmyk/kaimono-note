/* 書きかけを守る（roadmap-seamless の N8・X15。ui.js の keepDraft / takeDraft）。

   1. やることの紙（新しく）：題を打って隠れ、印なしで開き直す（閉じられたあと）→ 同じ紙に題が戻る。
      保存はされていない。閉じると今までどおり保存される。
   2. やることの紙（直す）：題を打ち替えて閉じられる → その用事の紙に打ち替えた題。記録は元のまま。
   3. 買うものを追加・体重・食事を書く：同じく戻る。体重・食事は記録に入っていない。
   4. 戻さないもの：何も変えていない紙は控えない／閉じられずに戻ってきたら控えを捨てる／16分たった控え。
   5. 控えは記録の外（書き出しに乗らない）。
   8. social の紙：字と、押して選んだ札（向き・人・きっかけ・物の行）も戻る。＋の一言は払って閉じても残る。
   7. 閉じる守りの取り直し（makeGuard の settle）：60ms の時計より先の指でも、変えていなければ保存せず、先の一押しは呑まない。 */
const { open, checker, URL } = require("./lib");

(async () => {
  const t = checker("draft-keep");
  const { browser, page, errors } = await open({
    before: (cx, p) => p.clock.setFixedTime(new Date("2026-10-10T12:30:00")),
  });

  const KEY = "kaimono-note-draft";
  const booted = async () => {
    await page.waitForFunction(() => window.KN && KN.app && KN.app.activeScreen && document.querySelector(".screen.is-active"));
    await page.waitForTimeout(300);
  };
  const goScreen = async (id) => {
    await page.evaluate((x) => KN.app.showScreen(x), id);
    await page.waitForFunction((x) => KN.app.activeScreen() === x, id);
    await page.waitForTimeout(450);
  };
  const hide = () => page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const show = () => page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const kept = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || "null"), KEY);
  /** 閉じられたあとに開き直す（印なし）。紙が開くなら、埋め直しまで待つ。 */
  const coldOpen = async (sel, want) => {
    await page.goto(URL);
    await booted();
    if (!sel) { await page.waitForTimeout(400); return null; }
    await page.waitForFunction(([s, w]) => {
      const f = document.querySelector(`.sheet ${s}`);
      return f && f.value === w;
    }, [sel, want], { timeout: 5000 }).catch(() => {});
    return page.evaluate((s) => {
      const f = document.querySelector(`.sheet ${s}`);
      return f ? f.value : null;
    }, sel);
  };
  const sheetOpen = (sel) => page.waitForSelector(`.sheet ${sel}`).then(() => page.waitForTimeout(400));

  /* 1. やること（新しく） */
  await goScreen("todo");
  await page.evaluate(() => KN.screens.todo.open(null));
  await sheetOpen(".js-title");
  await page.fill(".sheet .js-title", "電球を替える");
  await hide();
  const k1 = await kept();
  t.check("1 隠れると書きかけが控えられる", k1 && k1.kind === "todo" && k1.seat === "todo"
    && k1.vals.some((v) => v[1] === "電球を替える"), JSON.stringify(k1 && { kind: k1.kind, seat: k1.seat }));
  t.check("1 開き直すと、同じ紙に題が戻る", await coldOpen(".js-title", "電球を替える") === "電球を替える");
  t.check("1 戻しただけでは保存しない",
    !(await page.evaluate(() => KN.store.get().todos.some((x) => x.title === "電球を替える"))));
  t.check("1 控えは一度読んだら消える", (await kept()) === null);
  t.check("1 保存のボタンが押せる（打ったときと同じ道で埋めた）",
    await page.evaluate(() => !document.querySelector(".sheet .js-save").disabled));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  t.check("1 閉じると今までどおり保存される",
    await page.evaluate(() => KN.store.get().todos.some((x) => x.title === "電球を替える")));

  /* 2. やること（直す） */
  const id2 = await page.evaluate(() => KN.store.get().todos.find((x) => x.title === "電球を替える").id);
  await page.waitForTimeout(400);
  await page.evaluate((id) => KN.screens.todo.open(id), id2);
  await sheetOpen(".js-title");
  await page.fill(".sheet .js-title", "電球を二つ替える");
  await hide();
  t.check("2 直す紙も、その用事の紙に打ち替えた題が戻る", await coldOpen(".js-title", "電球を二つ替える") === "電球を二つ替える");
  t.check("2 記録は元のまま", await page.evaluate((id) => KN.store.getTodo(id).title, id2) === "電球を替える");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(400);

  /* 3. 買うもの・体重・食事 */
  await goScreen("list");
  await page.evaluate(() => document.querySelector(".js-open-add").click());
  await sheetOpen(".js-name");
  await page.fill(".sheet .js-name", "食器用の洗剤");
  await hide();
  t.check("3 買うものを追加の書きかけが戻る", await coldOpen(".js-name", "食器用の洗剤") === "食器用の洗剤");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(400);

  await goScreen("diet");
  const w0 = await page.evaluate(() => KN.store.get().diet.weights.length);
  await page.evaluate(() => KN.screens.diet.openWeightSheet(null, "2026-10-10"));
  await sheetOpen(".js-kg");
  await page.fill(".sheet .js-kg", "68.4");
  await hide();
  t.check("3 体重の書きかけが戻る", await coldOpen(".js-kg", "68.4") === "68.4");
  t.check("3 体重は記録に入っていない", await page.evaluate(() => KN.store.get().diet.weights.length) === w0);
  /* 閉じると保存される（ここで見るのは戻ることだけ）。 */
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(400);

  await page.evaluate(() => KN.screens.diet.openMealMemoSheet("2026-10-10"));
  await sheetOpen(".diet-slot textarea");
  await page.fill(".sheet .diet-slot textarea", "おにぎり");
  await hide();
  t.check("3 食事を書くの書きかけが戻る", await coldOpen(".diet-slot textarea", "おにぎり") === "おにぎり");

  /* 4. 戻さないもの */
  await page.goto(URL); await booted();
  await goScreen("todo");
  await page.evaluate(() => KN.screens.todo.open(null));
  await sheetOpen(".js-title");
  await hide();
  t.check("4 何も変えていない紙は控えない", (await kept()) === null);
  await show();
  await page.fill(".sheet .js-title", "窓を拭く");
  await hide();
  t.check("4 支度：変えたら控える", !!(await kept()));
  await show();
  t.check("4 閉じられずに戻ってきたら控えを捨てる", (await kept()) === null);
  await hide();
  /* 古くするのはアプリの外の頁で（アプリの頁から離れると、隠れたときの控えが上書きする。resume の 4）。 */
  const d4 = await kept();
  d4.at -= 16 * 60e3;
  await page.goto(URL.replace("index.html", "manifest.webmanifest"));
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(d4)]);
  await coldOpen(null);
  t.check("4 16分たった控えは使わない", !(await page.$(".sheet")));

  /* 5. 記録の外 */
  await page.evaluate(() => KN.screens.todo.open(null));
  await sheetOpen(".js-title");
  await page.fill(".sheet .js-title", "窓を拭く");
  await hide();
  const ex = await page.evaluate(() => KN.store.exportJSON());
  t.check("5 控えは書き出しに乗らない", !!(await kept()) && !ex.includes(KEY) && !ex.includes("窓を拭く"));

  /* 6. 手順を一つ消して、残りを打ち替えた紙（2026年11月26日の点検）：打ち替えた字は、その手順の欄へ戻る。
     前は欄を「同じ名札の何番目か」で照らしたので、消した一つめの欄へ二つめの字が入り、閉じると一つめの題が書き換わった。 */
  await show();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  const id6 = await page.evaluate(() => KN.store.addTodo({ title: "棚を組む", due: null,
    subs: [{ id: "s6a", title: "板を出す", done: false }, { id: "s6b", title: "ねじを留める", done: false }] }).id);
  await page.waitForTimeout(400);
  await page.evaluate((id) => KN.screens.todo.open(id), id6);
  await sheetOpen(".js-sub");
  await page.click(".sheet .sub-line .js-sub-del");
  await page.fill(".sheet .js-sub", "ねじを全部留める");
  await hide();
  await coldOpen(".js-title", "棚を組む");
  await page.waitForTimeout(300);
  const subs6 = await page.evaluate(() => [...document.querySelectorAll(".sheet .js-sub")].map((f) => f.value));
  t.check("6 消した手順は消えたまま、打ち替えた字はその手順の欄へ",
    subs6.length === 1 && subs6[0] === "ねじを全部留める", JSON.stringify(subs6));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  const rec6 = await page.evaluate((id) => (KN.store.getTodo(id).subs || []).map((x) => `${x.id}:${x.title}`), id6);
  t.check("6 閉じると、消したものは消え、直したものだけ直る（ほかの手順の題は書き換わらない）", rec6.join() === "s6b:ねじを全部留める", JSON.stringify(rec6));

  /* 6b. 欄に無い値：日付・時刻・終わりの日・種類・★・足した手順も戻り、閉じるとそのまま入る。前は題だけ戻って、日は今日になっていた。 */
  await page.waitForTimeout(400);
  const want6 = await page.evaluate(() => ({ due: KN.util.shiftDay(KN.util.todayKey(), 9), end: KN.util.shiftDay(KN.util.todayKey(), 11) }));
  await page.evaluate(() => KN.screens.todo.open(null));
  await sheetOpen(".js-title");
  await page.fill(".sheet .js-title", "泊まりの支度");
  await page.click('.sheet .js-kind [data-v="event"]');
  await page.click(".sheet .js-row-due");
  await page.waitForTimeout(300);
  while (!(await page.$(`.pop-cal-day[data-day="${want6.due}"]`))) { await page.click(".pop-cal .js-next"); await page.waitForTimeout(120); }
  await page.click(`.pop-cal-day[data-day="${want6.due}"]`);
  await page.waitForTimeout(400);
  await page.click(".sheet .js-row-end");
  await page.waitForTimeout(300);
  await page.click(".pop-cal-chips .chip:nth-child(3)");
  await page.waitForTimeout(500);
  await page.click(".sheet .js-sub-add");
  await page.fill(".sheet .js-sub", "着替えを出す");
  await hide();
  await coldOpen(".js-title", "泊まりの支度");
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  const got6 = await page.evaluate(() => { const x = KN.store.get().todos.find((y) => y.title === "泊まりの支度"); return x && { due: x.due, end: x.endDay, kind: x.kind, subs: x.subs.map((s) => s.title).join() }; });
  t.check("6b 日付・終わりの日・種類・足した手順も戻る", got6 && got6.due === want6.due && got6.end === want6.end && got6.kind === "event" && got6.subs === "着替えを出す", JSON.stringify([want6, got6]));

  /* 7. 閉じる守りの取り直し（makeGuard の settle）は、60ms か最初の指の早いほう。混むと時計が遅れて指が先に通る：
     前は何も変えずに閉じても保存を押し（お酒の紙で「保存できませんでした」。urge-quick が10本並べで落ちた）、遅れた
     取り直しが先の一押しを呑んで黙って捨てた。作る一拍の 60ms の時計を止め、作ったあとに札を描く紙で見る。 */
  const guardSheet = () => page.evaluate(() => {
    const st = window.setTimeout;
    window.__held = [];
    window.__saved = 0;
    window.setTimeout = function (fn, ms, ...a) {
      if (ms === 60) { window.__held.push(fn); return st(() => {}, 2147483647); }
      return st.call(this, fn, ms, ...a);
    };
    const body = document.createElement("div");
    const foot = document.createElement("div");
    foot.innerHTML = '<button type="button" class="btn btn-primary js-save">保存</button>';
    let h;
    try { h = KN.ui.sheet({ title: "守りの試し", content: body, footer: foot, guard: true }); } finally { window.setTimeout = st; }
    foot.querySelector(".js-save").addEventListener("click", () => { window.__saved++; h.close(); });
    body.insertAdjacentHTML("beforeend", '<button type="button" class="chip js-k" aria-pressed="false">札</button>');
    const k = body.querySelector(".js-k");
    k.addEventListener("click", () => k.setAttribute("aria-pressed", String(k.getAttribute("aria-pressed") !== "true")));
  });
  const runHeld = () => page.evaluate(() => { (window.__held || []).forEach((fn) => fn()); window.__held = []; });
  const shut = () => page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 3000 }).catch(() => {});
  await guardSheet();
  await page.click(".sheet.is-open .js-close");
  await shut();
  await runHeld();
  const g1 = await page.evaluate(() => ({ saved: window.__saved, open: document.querySelectorAll(".sheet.is-open").length }));
  t.check("7 時計の前に閉じても、何も変えていなければ保存を押さずに閉じる", g1.saved === 0 && g1.open === 0, JSON.stringify(g1));
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  await guardSheet();
  await page.click(".sheet.is-open .js-k");
  await runHeld();
  await page.click(".sheet.is-open .js-close");
  await shut();
  const g2 = await page.evaluate(() => ({ saved: window.__saved, open: document.querySelectorAll(".sheet.is-open").length }));
  t.check("7 時計の前に押した一押しは、遅れた取り直しに呑まれない（閉じると保存）", g2.saved === 1 && g2.open === 0, JSON.stringify(g2));

  /* 題がまだ無くて「追加」が押せない用事に、メモだけ打って閉じたとき：黙って捨てない。字を書いていなければ、いままでどおり閉じる。 */
  await goScreen("todo");
  const half = async (fill) => {
    await page.evaluate(() => KN.screens.todo.open(null));
    await sheetOpen(".js-memo");
    if (fill) await page.fill(".sheet .js-memo", "持ち物は保険証");
    else await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .seg-btn, .sheet.is-open .chip")].find((b) => b.getClientRects().length && b.getAttribute("aria-pressed") === "false").click());
    await page.click(".sheet.is-open .js-close");
    await page.waitForTimeout(700);
    return page.evaluate(() => [...document.querySelectorAll(".sheet.is-open")].map((s) => s.textContent.replace(/\s+/g, "")).join("|"));
  };
  const h7 = await half(true);
  t.check("7 題の無い用事にメモだけ打って閉じる＝聞く", /入力した内容が残っています/.test(h7), h7.slice(-80));
  await page.locator(".sheet.is-open button", { hasText: "編集を続ける" }).click();
  await page.waitForTimeout(500);
  t.check("7 「書きつづける」でメモはそのまま", await page.evaluate(() => document.querySelector(".sheet.is-open .js-memo").value) === "持ち物は保険証");
  await page.click(".sheet.is-open .js-close");
  await page.waitForTimeout(500);
  await page.locator(".sheet.is-open button", { hasText: "破棄" }).click();
  await shut();
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  t.check("7 字を書いていなければ聞かずに閉じる", (await half(false)) === "");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});

  /* 8. social の紙：ほかのアプリから住所や URL を写しているあいだに閉じられても、字も札（向き・人・きっかけ・物の行）も戻る。 */
  const ppl = await page.evaluate(() => ["試しの母", "試しの父"].map((n) => KN.store.social.add("people", { displayName: n, aliases: [], roles: [], relations: [] }).id));
  /* 選ぶ札は、字の札（.chip）・顔のタイル（.sc-faces）・絵の札（.sc-occ）。名だけを読む（顔の字・続柄は読まない）。 */
  const on = () => page.evaluate(() => [...document.querySelectorAll(".sheet.is-open [aria-pressed=true]")].filter((c) => c.getClientRects().length).map((c) => (c.querySelector(":scope > span:not(.sc-face)") || c).textContent.trim()));
  const esc = async () => { await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300); };
  const chip = (x) => page.evaluate((n) => [...document.querySelectorAll(".sheet.is-open :is(.chip, .sc-occ, .sc-faces button)")].find((c) => c.getClientRects().length && (c.querySelector(":scope > span:not(.sc-face)") || c).textContent.trim() === n).click(), x);
  await goScreen("social");
  await page.evaluate(() => KN.screens.social.giftSheet(null, { direction: "given" }));
  await sheetOpen(".js-item");
  for (const x of ["もらった", "試しの母", "お歳暮"]) await chip(x);
  await page.fill(".sheet .js-item", "みかん");
  await page.evaluate(() => { document.querySelector(".sheet.is-open details").open = true; });
  await page.fill(".sheet .js-url", "https://example.com/mikan");
  await hide();
  const g8 = [await coldOpen(".js-item", "みかん"), await page.evaluate(() => document.querySelector(".sheet .js-url").value), await on()];
  t.check("8 贈り物：品・URL・向き・人・きっかけが戻る", g8[0] === "みかん" && /mikan/.test(g8[1]) && ["もらった", "試しの母", "お歳暮"].every((x) => g8[2].includes(x)), JSON.stringify(g8));
  t.check("8 贈り物はまだ記録に入っていない。閉じれば入る", (await page.evaluate(() => KN.store.social.list("gifts").length)) === 0
    && (await esc(), await page.evaluate(([m]) => { const g = KN.store.social.list("gifts")[0]; return !!g && g.item === "みかん" && g.direction === "received" && g.personIds[0] === m; }, ppl)));

  await page.evaluate(() => KN.socialLog.meetSheet(null, {}));
  await sheetOpen(".js-sum");
  await chip("試しの父");
  await page.click(".sheet.is-open .js-adds [data-dir=received]");
  await page.fill(".sheet .js-li", "りんご");
  await page.click(".sheet.is-open .js-adds [data-dir=given]");
  await page.evaluate(() => { const f = [...document.querySelectorAll(".sheet.is-open .js-li")].pop(); f.value = "お茶"; f.dispatchEvent(new Event("input", { bubbles: true })); });
  await page.fill(".sheet .js-sum", "夕食");
  await hide();
  const m8 = [await coldOpen(".js-sum", "夕食"), await on(), await page.evaluate(() => [...document.querySelectorAll(".sheet .sc-line")].map((l) => `${l.dataset.dir}:${l.querySelector(".js-li").value}`).join())];
  t.check("8 会った：人と、物の行ごと戻る", m8[0] === "夕食" && m8[1].includes("試しの父") && m8[2] === "received:りんご,given:お茶", JSON.stringify(m8));
  await esc();

  await page.evaluate(([m]) => KN.screens.social.personSheet(m), ppl);
  await sheetOpen(".js-kana");
  await page.fill(".sheet .js-kana", "ためしのはは");
  await hide();
  t.check("8 人の紙（直す）：その人の紙に戻る", (await coldOpen(".js-kana", "ためしのはは")) === "ためしのはは"
    && (await page.evaluate(() => document.querySelector(".sheet .js-name").value)) === "試しの母");
  await esc();

  /* ほかの紙も、開き直す道が一つずつある（落ちたときに別の紙・空の紙を開かない）。字は、見えている最初の打つ欄へ。 */
  const kid8 = await page.evaluate(() => KN.store.social.add("people", { displayName: "試しの子", roles: ["child"], aliases: [], relations: [] }).id);
  const kinds8 = { 家: () => KN.screens.social.houseSheet(null), 予定: () => KN.socialLog.meetSheet(null, { planned: true }), 近況: () => KN.socialTies.eventSheet(null), 帰省: () => KN.socialTies.tripSheet(null),
    やること: () => KN.socialHome.todoSheet(null), 相談: () => KN.socialOps.agendaSheet(null), 決めた: () => KN.socialOps.decideSheet(null), 連絡先: () => KN.socialOps.infoSheet(null), 所: () => KN.socialOps.spotSheet(null),
    リスト: () => KN.socialOps.listSheet(null, "試しのリスト"), ことば: (k) => KN.socialKids.wordSheet(KN.store.social.get("people", k)), 物: (k) => KN.socialKids.wishSheet(KN.store.social.get("people", k), -1) };
  const bad8 = [];
  for (const [n, fn] of Object.entries(kinds8)) {
    await page.evaluate(`(${fn})(${JSON.stringify(kid8)})`);
    await page.waitForTimeout(450);
    const title = await page.evaluate(() => { const f = [...document.querySelectorAll(".sheet.is-open input:not([type=hidden]), .sheet.is-open textarea")].find((x) => x.getClientRects().length); f.value = "写した字"; f.dispatchEvent(new Event("input", { bubbles: true })); return document.querySelector(".sheet.is-open .sheet-title").textContent; });
    await hide();
    await page.goto(URL); await booted();
    await page.waitForFunction(() => document.querySelector(".sheet.is-open"), null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(350);
    const got = await page.evaluate(() => { const h = document.querySelector(".sheet.is-open"); return h ? [h.querySelector(".sheet-title").textContent, ([...h.querySelectorAll("input:not([type=hidden]), textarea")].find((x) => x.getClientRects().length) || {}).value] : []; });
    if (got[0] !== title || got[1] !== "写した字") bad8.push(`${n} ${title}→${got.join(":")}`);
    await page.evaluate(() => { const c = document.querySelector(".sheet.is-open .js-close"); if (c) c.click(); });
    await page.waitForTimeout(160); await page.evaluate(() => { const b = [...document.querySelectorAll(".sheet.is-open .js-ok")].find((x) => x.textContent.trim() === "破棄"); if (b) b.click(); });   // 中身の足りない紙は「破棄」を訊く
    await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  }
  t.check("8 social の紙はどれも、同じ紙に打った字が戻る", !bad8.length, bad8.join(" / "));

  /* ＋の一言：閉じられても戻り、払って閉じれば「入れる」と同じ（前は黙って消えた）。字を消して閉じれば何も残らない。 */
  const add8 = async (text) => { await page.evaluate(() => KN.socialHome.addSheet({})); await sheetOpen(".js-text"); await page.fill(".sheet .js-text", text); };
  await add8("押し入れの布団のこと");
  await hide();
  t.check("8 ＋の一言が戻る", (await coldOpen(".js-text", "押し入れの布団のこと")) === "押し入れの布団のこと");
  await esc();
  t.check("8 ＋の紙を払って閉じても、書いた字はメモに入る", await page.evaluate(() => KN.store.social.list("inbox").some((x) => x.text === "押し入れの布団のこと")));
  await add8("捨てる字");
  await page.fill(".sheet .js-text", "");
  await page.click(".sheet.is-open .js-close");
  await page.waitForFunction(() => !document.querySelector(".sheet"), null, { timeout: 3000 }).catch(() => {});
  t.check("8 字を消して閉じれば、何も残らない", !(await page.evaluate(() => KN.store.social.list("inbox").some((x) => x.text === "捨てる字"))));

  t.check("エラー0", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exitCode = 1; });
