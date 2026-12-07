/* living タブ（docs/living/PLAN.md・docs/living/data.md）。Phase 2 の区切り1：データ層。
   入れ物 living の既定・読み書きの道（KN.store.living）・消すは印だけ・設定の補い・
   読み直しで残る・書き出しに乗る・同期の棚（送る／端末だけ）・古い記録（living の無い）を開いても既存の欄が変わらない。
   字は架空だけ（個人データを置かない）。画面の試験は区切り2から、この台本に足す。 */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("living");
  const { browser, page, errors } = await open();

  /* ---------- 既定 ---------- */
  const base = await page.evaluate(() => {
    const S = KN.store;
    S.reset();
    const l = S.get().living;
    return { shelves: S.living.shelves(), keys: Object.keys(l), settings: l.settings,
      empty: S.living.shelves().every((k) => Array.isArray(l[k]) && !l[k].length) };
  });
  t.check("既定：棚が14（ai を含む）で、どれも空", base.shelves.length === 14 && base.empty, base.shelves.join(","));
  t.check("既定：設定は九州・今日に3件・日曜20時・段階2・季節のひとことあり",
    base.settings.region === "九州" && base.settings.todayLimit === 3 && base.settings.weeklyReview.weekday === 0
    && base.settings.weeklyReview.time === "20:00" && base.settings.privacyDefault === 2 && base.settings.seasonalTips === true,
    JSON.stringify(base.settings));

  /* ---------- 読み書き ---------- */
  const rw = await page.evaluate(() => {
    const L = KN.store.living;
    const p = L.add("people", { displayName: "試験の人", extra: "知らない欄" });
    const g = L.add("gifts", { item: "試験の品", occasion: "未来の行事" });
    const x = L.add("inbox", { text: "試験のひとこと" });
    const u = L.update("people", p.id, { kana: "しけんのひと", id: "書き換え", createdAt: "1999-01-01", deletedAt: "2026-01-01" });
    const rm = L.remove("inbox", x.id);
    const listed = L.list("inbox").length, all = L.list("inbox", { all: true }).length;
    const back = L.restore("inbox", x.id);
    let threw = false;
    try { L.add("nope", {}); } catch (_) { threw = true; }
    const copy = L.get("people", p.id); copy.displayName = "写しを直す";
    return { p, g, u, rm, listed, all, back, threw, still: L.get("people", p.id).displayName,
      counts: KN.store.countsOf().living, miss: L.update("people", "無い", { kana: "x" }) };
  });
  t.check("足す：id は棚の頭つき・作った日と直した日・消した印は null・既定 self",
    /^lp-/.test(rw.p.id) && rw.p.createdAt === rw.p.updatedAt && rw.p.deletedAt === null && rw.p.visibility === "self"
    && Array.isArray(rw.p.aliases) && Array.isArray(rw.p.roles), JSON.stringify(rw.p));
  t.check("足す：既定の欄が補われ、知らない列挙の値・知らない欄は残る",
    rw.g.direction === "received" && rw.g.thanks === "none" && rw.g.occasion === "未来の行事" && rw.p.extra === "知らない欄",
    JSON.stringify(rw.g));
  t.check("直す：id・作った日・消した印は patch で変わらない",
    rw.u.id === rw.p.id && rw.u.createdAt === rw.p.createdAt && rw.u.deletedAt === null && rw.u.kana === "しけんのひと", JSON.stringify(rw.u));
  t.check("消す：印だけ（一覧からは外れ、all では残る）・戻せる",
    !!rw.rm.deletedAt && rw.listed === 0 && rw.all === 1 && rw.back.deletedAt === null);
  t.check("知らない棚は投げる・無い id は null・返す一件は写し",
    rw.threw && rw.miss === null && rw.still === "試験の人");
  t.check("件数（countsOf）に living が入る", rw.counts === 3, String(rw.counts));

  /* ---------- 設定 ---------- */
  const st = await page.evaluate(() => {
    const L = KN.store.living;
    const a = L.setSettings({ region: "関東", weeklyReview: { time: "21:00" }, todayLimit: 99, privacyDefault: 7 });
    const b = L.setSettings({ todayLimit: 0, seasonalTips: false });
    return { a, b };
  });
  t.check("設定：週次の曜日は残して時刻だけ直る・件数は10まで・段階は1〜3へ",
    st.a.region === "関東" && st.a.weeklyReview.weekday === 0 && st.a.weeklyReview.time === "21:00"
    && st.a.todayLimit === 10 && st.a.privacyDefault === 2, JSON.stringify(st.a));
  t.check("設定：0件は既定の3へ・季節のひとことを切れる", st.b.todayLimit === 3 && st.b.seasonalTips === false, JSON.stringify(st.b));

  /* ---------- 読み直し・書き出し ---------- */
  const before = await page.evaluate(() => JSON.stringify(KN.store.get().living));
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  const after = await page.evaluate(() => ({ l: JSON.stringify(KN.store.get().living), f: JSON.parse(KN.store.exportJSON()).living }));
  t.check("読み直しても living が一字も変わらない", after.l === before, `${before.length}字 → ${after.l.length}字`);
  t.check("書き出し（JSON）に living が乗る", !!after.f && after.f.people.length === 1 && after.f.settings.region === "関東");

  /* ---------- 同期の棚 ---------- */
  const sy = await page.evaluate(() => {
    const m = KN.sync.shelvesOf(KN.store.get());
    return { unknown: KN.sync.unknown(), shelves: [...m.keys()].filter((k) => k.startsWith("living")) };
  });
  t.check("同期：living の棚はどれも送る／端末だけに分かれている", sy.unknown.length === 0, sy.unknown.join(","));
  t.check("同期：送るのは人・贈答・受信箱など（設定・ai は送らない）",
    sy.shelves.includes("living.people") && sy.shelves.some((k) => k.startsWith("living.gifts"))
    && !sy.shelves.some((k) => k === "living.settings" || k.startsWith("living.ai")), sy.shelves.join(","));

  /* ---------- living の無い古い記録を開く ---------- */
  const old = await page.evaluate(() => {
    const S = KN.store;
    S.reset();
    S.loadSample();
    /* 比べる相手は living のある同じ記録を開いたもの（開く道が直す欄は、どちらにも同じに効く）。 */
    const s = JSON.parse(JSON.stringify(S.get()));
    const opened = (raw) => { S.adoptRaw(JSON.stringify(raw)); const g = JSON.parse(JSON.stringify(S.get())); const l = g.living; delete g.living; return { g: JSON.stringify(g), l }; };
    const want = opened(s);
    delete s.living;
    const got = opened(s);
    return { same: got.g === want.g, l: !!got.l && S.living.shelves().every((k) => Array.isArray(got.l[k]) && !got.l[k].length) };
  });
  t.check("living の無い記録を開くと、空の living が足されるだけ（ほかの欄は変わらない）", old.same && old.l);

  /* ---------- 画面：帯の席（区切り2） ---------- */
  await page.evaluate(() => KN.store.reset());
  await page.click('#tabbar .tab[data-tab="living"]');
  await page.waitForTimeout(700);
  const seat = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll("#tabbar .tab")].map((b) => b.dataset.tab);
    const scr = document.getElementById("screen-living");
    return { tabs, active: KN.app.activeScreen(), shown: !!scr && !scr.hidden && scr.classList.contains("is-active"),
      head: !document.getElementById("head").hidden, hash: location.hash,
      scroller: KN.app.scrollerOf(scr) && KN.app.scrollerOf(scr).classList.contains("tl-sheet") };
  });
  t.check("帯は五席で、living は daily と health のあいだ",
    seat.tabs.join(",") === "archive,notes,todo,living,diet", seat.tabs.join(","));
  t.check("living の席を押すと living が出る（帯あり・道 #living）",
    seat.active === "living" && seat.shown && seat.head && seat.hash === "#living", JSON.stringify(seat));
  t.check("送る器は紙", seat.scroller);

  /* ---------- 画面：面の札8つと空の画面（区切り3） ---------- */
  const navIds = await page.$$eval("#screen-living .lv-nav .chip", (bs) => bs.map((b) => b.dataset.id));
  t.check("面の札は8つ（ホーム・人と家・贈答・暦・子ども・運営・AI・知識）",
    navIds.join(",") === "home,people,gifts,cal,kids,ops,ai,know", navIds.join(","));
  const faces = [];
  for (const id of navIds.slice(1).concat("home")) {
    await page.click(`#screen-living .lv-nav .chip[data-id="${id}"]`);
    const slid = await page.evaluate(() => document.getAnimations().some((a) => /^scr-/.test(a.animationName || "")));
    await page.waitForTimeout(150);
    faces.push(await page.evaluate((want) => {
      const scr = document.getElementById("screen-living");
      const sh = scr.querySelector(".lv-sheet");
      const t = sh && sh.querySelector(".empty .empty-title");
      return { want, face: sh && sh.dataset.face, pressed: scr.querySelector('.lv-nav .chip[aria-pressed="true"]').dataset.id,
        title: t ? t.textContent.trim() : "", active: KN.app.activeScreen() };
    }, id));
    faces[faces.length - 1].slid = slid;
  }
  const badFace = faces.filter((f) => f.face !== f.want || f.pressed !== f.want || f.active !== "living");
  t.check("札を押すとその面へ（席は living のまま）", !badFace.length, JSON.stringify(badFace));
  t.check("面を替えても流れない（同じ席の中）", faces.every((f) => !f.slid));
  t.check("どの面も空なら絵と「〜はありません」だけ", faces.every((f) => /^\S+はありません$/.test(f.title)),
    faces.map((f) => f.title).join("／"));

  /* ---------- 画面：＋（ひとこと入力）と受信箱（区切り4） ---------- */
  const fab = await page.evaluate(() => {
    const b = document.querySelector("#dock .add-fab");
    return b ? b.getAttribute("aria-label") : "";
  });
  t.check("living の＋は「ひとこと入れる」", fab === "ひとこと入れる", fab);
  await page.click("#dock .add-fab");
  await page.waitForTimeout(400);
  const tagIds = await page.$$eval(".sheet .lv-quick .chip", (bs) => bs.map((b) => b.dataset.id));
  t.check("ひとことの札は8つ（もらった〜メモ）",
    tagIds.join(",") === "もらった,あげた,会った,近況,ほしい物,決めた,保留,メモ", tagIds.join(","));
  await page.click('.sheet .lv-quick .chip[data-id="もらった"]');
  await page.fill(".sheet .lv-quick .js-text", "試験のひとこと");
  await page.click(".sheet .js-ok");
  await page.waitForTimeout(500);
  const got = await page.evaluate(() => ({
    inbox: KN.store.living.list("inbox").map((x) => x.text),
    n: (document.querySelector("#screen-living .lv-inbox .lv-n") || {}).textContent,
    rows: [...document.querySelectorAll("#screen-living .lv-row .lv-row-text")].map((e) => e.textContent),
    when: (document.querySelector("#screen-living .lv-row-when") || {}).textContent,
  }));
  t.check("入れると「札：ひとこと」の一行が受信箱へ", got.inbox.join("|") === "もらった：試験のひとこと", got.inbox.join("|"));
  t.check("ホームに受信箱の一段（件数1・その一行・今日）",
    got.n === "1" && got.rows.join("|") === "もらった：試験のひとこと" && got.when === "今日", JSON.stringify(got));
  await page.click(".toast .toast-action");
  await page.waitForTimeout(400);
  const undone = await page.evaluate(() => ({ n: KN.store.living.list("inbox").length, all: KN.store.living.list("inbox", { all: true }).length,
    empty: !!document.querySelector("#screen-living .lv-sheet .empty") }));
  t.check("「元に戻す」で受信箱から外れる（印だけ・ホームは空の絵）", undone.n === 0 && undone.all === 1 && undone.empty, JSON.stringify(undone));
  /* 札なし・× で外す・元に戻す */
  await page.click("#dock .add-fab");
  await page.waitForTimeout(400);
  await page.fill(".sheet .lv-quick .js-text", "札なしの一行");
  await page.press(".sheet .lv-quick .js-text", "Enter");
  await page.waitForTimeout(500);
  const plain = await page.evaluate(() => KN.store.living.list("inbox").map((x) => x.text));
  t.check("札なしなら書いたとおり・改行で入る", plain.join("|") === "札なしの一行", plain.join("|"));
  await page.click("#screen-living .lv-row .lv-drop");
  await page.waitForTimeout(400);
  const dropped = await page.evaluate(() => KN.store.living.list("inbox").length);
  await page.click(".toast .toast-action");
  await page.waitForTimeout(400);
  const back = await page.evaluate(() => KN.store.living.list("inbox").map((x) => x.text));
  t.check("× で外し、「元に戻す」で戻る", dropped === 0 && back.join("|") === "札なしの一行", `${dropped} ${back.join("|")}`);

  /* ---------- 画面：設定（区切り5） ---------- */
  await page.evaluate(() => { KN.app.showScreen("settings"); KN.screens.settings.goTo([{ id: "" }, { id: "living" }]); });
  await page.waitForTimeout(600);
  const setRows = await page.$$eval(".set-layer:last-child .set-title", (es) => es.map((e) => e.textContent.trim()));
  t.check("設定の living：地域・今日に出す件数・静かな時間・見直し・名前の出し方・書き出し",
    ["地域", "今日に出す件数", "静かな時間", "曜日", "時刻", "名前の出し方", "季節のひとこと", "living を書き出す"]
      .every((w) => setRows.some((r) => r.startsWith(w))), setRows.join("／"));
  await page.locator(".set-layer:last-child .set-row.is-sw", { hasText: "静かな時間" }).click();
  await page.waitForTimeout(400);
  const quiet = await page.evaluate(() => ({ q: KN.store.living.settings().quietHours,
    times: [...document.querySelectorAll(".set-layer:last-child .set-row.is-time .set-title")].map((e) => e.textContent) }));
  t.check("静かな時間を入れると 22:00〜7:00 が入り、始まり・終わりの行が出る",
    JSON.stringify(quiet.q) === '["22:00","07:00"]' && quiet.times.includes("始まり") && quiet.times.includes("終わり"), JSON.stringify(quiet));
  await page.locator(".set-layer:last-child .set-row.is-pick", { hasText: "今日に出す件数" }).click();
  await page.waitForTimeout(300);
  await page.locator(".set-menu-item", { hasText: "5件" }).click();
  await page.waitForTimeout(300);
  const lim = await page.evaluate(() => KN.store.living.settings().todayLimit);
  t.check("今日に出す件数を5件に", lim === 5, String(lim));
  const [dl] = await Promise.all([page.waitForEvent("download"),
    page.locator(".set-layer:last-child .set-row", { hasText: "living を書き出す" }).click()]);
  const out = JSON.parse(require("fs").readFileSync(await dl.path(), "utf8"));
  t.check("書き出しは living の JSON（受信箱・設定・消した印の一件も）",
    /^kurashi-living-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()) && out.kind === "living"
    && out.living.inbox.length === 2 && out.living.settings.todayLimit === 5, dl.suggestedFilename());

  /* ---------- 読み直しても残る（区切り6） ---------- */
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.screens && KN.screens.living);
  await page.evaluate(() => KN.app.showScreen("living"));
  await page.waitForTimeout(600);
  const kept = await page.evaluate(() => ({ inbox: KN.store.living.list("inbox").map((x) => x.text),
    s: KN.store.living.settings(), face: KN.screens.living.face(),
    rows: [...document.querySelectorAll("#screen-living .lv-row-text")].map((e) => e.textContent) }));
  t.check("読み直しても受信箱と設定が残り、面はホームから",
    kept.inbox.join("|") === "札なしの一行" && kept.rows.join("|") === "札なしの一行" && kept.s.todayLimit === 5
    && JSON.stringify(kept.s.quietHours) === '["22:00","07:00"]' && kept.face === "home", JSON.stringify(kept));

  t.check("エラーが出ていない", errors.length === 0, errors.join("\n"));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
