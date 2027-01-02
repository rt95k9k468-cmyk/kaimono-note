/* social タブ（docs/social/screen.md・docs/social/data.md）。組ごとに自分で開き、ほかの組に頼らない——同時に回す
   （KN_LANES 本ずつ。既定 3）。一組だけなら `node tests/social.js 記録`。字は架空だけ（個人データを置かない）。
   組：土台（棚・札・＋・設定・読み直し）／人（人と家・関係・グループ・頁・はじめの準備）／贈り物／提案（計算・これから・カレンダー・daily・年賀状）／週と月（daily に重ねる帯・同じ行事は一つ）／
   記録（会う・会った・近況・帰省・やること・連絡先・相談と決めたこと）／用事（social に切り替えた やること）／家にまとめる（同じ家？・親は？・家の紙の家の人）／お年玉（あげた・もらったの一枚）／用事をまとめる（social で書いた用事・題から読む・形を替える・記録する）／準備と日時（daily に出る準備・日時を決める・時刻の知らせ）／同じ人（足す前の問い・＋の紙・統合と分け直し）／子ども／親戚／AI／出し入れ／払い・案内・広い幅／日を決めて見る組（A0〜A6・道・時刻）。 */
const { open, checker } = require("./lib");
const KN_add = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/* 決め打ちの ms で待たず、画面が落ち着くまで待つ（tests/README.md「試験の罠」：狙いの状態を待つ）。
   押す先が動く物（紙・覆い・画面・面の紙・設定の層・一言・選ぶ窓）の動きが止み、開く途中・帰る途中の紙と窓・面の影・
   設定の押し出しが無い姿が2コマ続くまで。飾りの動き（空の絵が咲く・帯の絵が跳ねる）は待たない。
   アプリの setTimeout で来るもの（案内など）は、その印を待つ。 */
/* 頁に __quiet() を置く（evaluate の中の待ちも同じ見方で。読み直したら置き直す）。600コマ落ち着かなければ投げる。 */
const QUIET = () => {
  if (window.__quiet) return;
  const busy = () => document.getAnimations().some((a) => a.playState === "running" && Number.isFinite(a.effect.getComputedTiming().endTime) && a.effect.target
      && a.effect.target.matches(".sheet, .sheet-backdrop, .sheet-morph, .screen, .sc-sheet, .set-layer, .toast, .note-pop, .note-pop-cover"))
    || !!document.querySelector(".sheet:not(.is-open), .sheet-backdrop:not(.is-open), .note-pop:not(.is-open), .sc-ghost, .is-edge-lift")
    || KN.motion.turning();   // 面が替わったばかりの同じ所への一押しは、二度押しの二度目として捨てる
  window.__quiet = () => new Promise((ok, ng) => {
    let n = 0, f = 0;
    const step = () => {
      n = busy() ? 0 : n + 1;
      if (n >= 2) ok();
      else if (++f > 600) ng(new Error("落ち着かない（600コマ）"));
      else requestAnimationFrame(step);
    };
    step();
  });
};
const calm = async (p) => { await p.evaluate(QUIET); await p.evaluate(() => window.__quiet()); };
/* 狙いの姿になるまで待つ。来なければそのまま進み、あとの check が NG で知らせる（ここで投げて台本ごと止めない）。 */
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 5000 }).catch(() => {});
/* 済ませる丸：丸が満ちてから済にする（social-face.js の dot。--m-check のあと）ので、押した丸が描き直しで外れるまで。 */
const tick = async (p, sel) => { const b = await p.$(sel); await b.click(); await b.waitForElementState("hidden", { timeout: 5000 }).catch(() => {}); await calm(p); };
/* 共通の日付・時刻の欄（data-when）に値を入れる。押して選ぶところは「記録」の組で一度見る。 */
const setWhen = (p, sel, v) => p.evaluate(([s, x]) => { const f = document.querySelector(s); f.value = x; for (const k of ["input", "change"]) f.dispatchEvent(new Event(k, { bubbles: true })); }, [sel, v]);
/* よく使う分に無い札は「ほか」を開いて押す。 */
/** 選ぶ欄（js/social-who.js・fewChips）で一つ選ぶ。畳んだ姿に無ければ「すべて見る」で（重なった一枚なら、選んで閉じる）。 */
const pickOne = async (p, host, sel) => {
  if (await p.$(`${host} ${sel}`)) { await p.click(`${host} ${sel}`); return; }
  const n = await p.locator(".sheet.is-open").count();
  await p.click(`${host} :is(.js-all, [aria-expanded])`); await calm(p);
  if ((await p.locator(".sheet.is-open").count()) === n) { await p.click(`${host} ${sel}`); return; }
  const top = p.locator(".sheet.is-open").last();
  await top.locator(sel).first().click();
  if (await top.locator(".js-ok").count()) await top.locator(".js-ok").click();
  await calm(p);
};
/* いちばん新しい一言のボタン：名を読む・押す。 */
const acts = (p) => p.evaluate(() => { const x = [...document.querySelectorAll(".toast")].pop(); return x ? [...x.querySelectorAll(".toast-action")].map((b) => b.textContent.trim()).join("+") : ""; });
const press = async (p, label) => { await p.evaluate((l) => [...[...document.querySelectorAll(".toast")].pop().querySelectorAll(".toast-action")].find((b) => b.textContent.trim() === l).click(), label); await calm(p); };
/* 行を「題|副|丸薬」で読む（日の塊・記録の行なら頭に「日付>」）。 */
const rowsIn = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(`#screen-social .sc-sheet:not(.sc-ghost) ${s} .sc-row`)].map((r) => { const q = (x) => [...r.querySelectorAll(x)].map((e) => e.textContent.trim()).join("+"), d = (r.closest(".sc-dayg, .is-rec") || { dataset: {} }).dataset.date;
  return `${d ? d + ">" : ""}${q(".sc-row-text")}|${q(".sc-tag")}|${q(".sc-pill")}`; }), sel);
/** これから のメモの畳みを開く（押さずに開く：続けて押す一言のボタンが、同じ所の押しとして捨てられる）。返すのは見出しの字（無ければ ""）。 */
const openMemo = (p) => p.evaluate(async () => { const d = document.querySelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-inbox"); if (!d) return ""; if (!d.open) { d.open = true; await new Promise((ok) => setTimeout(ok, 40)); } return d.querySelector("summary").textContent.trim(); });
/** 人物の面で訊くこと（同じ人？・同じ家？・親は？）の畳みを開く。 */
const openAsk = (p) => p.evaluate(async () => { for (const d of document.querySelectorAll("#screen-social .sc-sheet:not(.sc-ghost) .sc-pairs")) d.open = true; await new Promise((ok) => setTimeout(ok, 60)); });
/** 上の帯の虫めがねで さがす。空なら閉じる。 */
const seek = async (p, raw) => { if (await p.evaluate(() => document.querySelector("#screen-social .js-search-wrap").hidden)) await p.click("#head .js-search-btn"); if (raw) { await p.fill("#screen-social .js-search", raw); await p.waitForTimeout(260); } else { await p.fill("#screen-social .js-search", ""); await p.click("#head .js-search-btn"); } await calm(p); };
const goFace = async (p, id) => { await p.evaluate((x) => KN.screens.social.toFace(x), id); await calm(p); };
/* ＋の紙から：ひとことを書いて（空でもよい）札か「入れる」を押す。 */
const addBy = async (p, text, tile) => {
  await p.click("#dock .js-new"); await calm(p);
  if (text) await p.fill(".sheet .sc-add .js-text", text);
  await p.click(tile ? `.sheet .sc-add-tile[data-add="${tile}"]` : ".sheet .js-ok"); await calm(p);
};
const save = async (p) => { await p.click(".sheet .js-ok"); await calm(p); };
/** 紙を、何も残さずに閉じる：× →（保存できない紙の問いなら「破棄」）→（変えてあって保存されたなら「元に戻す」）。 */
const leave = async (p) => {
  await p.evaluate(() => { window.__t0 = new Set(document.querySelectorAll(".toast")); });
  await p.locator(".sheet.is-open .js-close").last().click(); await calm(p); await p.waitForTimeout(120);
  const ask = p.locator(".sheet.is-open .js-ok", { hasText: "破棄" }); if (await ask.count()) { await ask.last().click(); await calm(p); }
  await p.evaluate(() => { const t = [...document.querySelectorAll(".toast")].filter((x) => !window.__t0.has(x)).pop(), b = t && [...t.querySelectorAll(".toast-action")].find((x) => x.textContent.trim() === "元に戻す"); if (b) b.click(); }); await calm(p);
};

/* 組。at＝止める日 [年,月,日]（無ければ今の時計）、motion＝動きも見る（ほかは動きを減らす設定で速く）、open＝open() への頼み。 */
const PARTS = [];
const part = (name, o, fn) => PARTS.push({ name, o, fn });

part("土台", { at: [2026, 12, 8], motion: true }, async ({ page, t }) => {
  /* ---------- 既定 ---------- */
  const base = await page.evaluate(() => {
    const S = KN.store;
    S.reset();
    const l = S.get().social;
    return { shelves: S.social.shelves(), keys: Object.keys(l), settings: l.settings,
      empty: S.social.shelves().every((k) => Array.isArray(l[k]) && !l[k].length) };
  });
  t.check("既定：棚が19（ai・trips・agenda・info・spots・lists を含む）で、どれも空", base.shelves.length === 19 && base.shelves.includes("lists") && base.empty, base.shelves.join(","));
  t.check("既定：設定は地域なし・今日に3件・日曜20時・段階2・季節のひとことあり",
    base.settings.region === null && base.settings.todayLimit === 3 && base.settings.weeklyReview.weekday === 0
    && base.settings.weeklyReview.time === "20:00" && base.settings.privacyDefault === 2 && base.settings.seasonalTips === true,
    JSON.stringify(base.settings));

  /* ---------- 読み書き ---------- */
  const rw = await page.evaluate(() => {
    const L = KN.store.social;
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
      counts: KN.store.countsOf().social, miss: L.update("people", "無い", { kana: "x" }) };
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
  t.check("件数（countsOf）に social が入る", rw.counts === 3, String(rw.counts));

  /* ---------- 設定 ---------- */
  const st = await page.evaluate(() => {
    const L = KN.store.social;
    const a = L.setSettings({ region: "関東", weeklyReview: { time: "21:00" }, todayLimit: 99, privacyDefault: 7 });
    const b = L.setSettings({ todayLimit: 0, seasonalTips: false });
    return { a, b };
  });
  t.check("設定：週次の曜日は残して時刻だけ直る・件数は10まで・段階は1〜3へ",
    st.a.region === "関東" && st.a.weeklyReview.weekday === 0 && st.a.weeklyReview.time === "21:00"
    && st.a.todayLimit === 10 && st.a.privacyDefault === 2, JSON.stringify(st.a));
  t.check("設定：0件は既定の3へ・季節のひとことを切れる", st.b.todayLimit === 3 && st.b.seasonalTips === false, JSON.stringify(st.b));

  /* ---------- 読み直し・書き出し ---------- */
  const before = await page.evaluate(() => JSON.stringify(KN.store.get().social));
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  const after = await page.evaluate(() => ({ l: JSON.stringify(KN.store.get().social), f: JSON.parse(KN.store.exportJSON()).social }));
  t.check("読み直しても social が一字も変わらない", after.l === before, `${before.length}字 → ${after.l.length}字`);
  t.check("書き出し（JSON）に social が乗る", !!after.f && after.f.people.length === 1 && after.f.settings.region === "関東");

  /* ---------- 同期の棚 ---------- */
  const sy = await page.evaluate(() => {
    const L = KN.store.social, x = L.add("spots", { name: "試験の所" }), m = KN.sync.shelvesOf(KN.store.get());
    L.remove("spots", x.id);
    return { unknown: KN.sync.unknown(), shelves: [...m.keys()].filter((k) => k.startsWith("social")) };
  });
  t.check("同期：social の棚はどれも送る／端末だけに分かれている", sy.unknown.length === 0, sy.unknown.join(","));
  t.check("同期：送るのは人・贈答・受信箱など（設定・ai は送らない）",
    sy.shelves.includes("social.people") && sy.shelves.some((k) => k.startsWith("social.gifts"))
    && sy.shelves.some((k) => k.startsWith("social.spots")) && !sy.shelves.some((k) => k === "social.settings" || k.startsWith("social.ai")), sy.shelves.join(","));

  /* ---------- social の無い古い記録を開く ---------- */
  const old = await page.evaluate(() => {
    const S = KN.store;
    S.reset();
    S.loadSample();
    /* 比べる相手は social のある同じ記録を開いたもの（開く道が直す欄は、どちらにも同じに効く）。 */
    const s = JSON.parse(JSON.stringify(S.get()));
    const opened = (raw) => { S.adoptRaw(JSON.stringify(raw)); const g = JSON.parse(JSON.stringify(S.get())); const l = g.social; delete g.social; return { g: JSON.stringify(g), l }; };
    const want = opened(s);
    delete s.social;
    const got = opened(s);
    return { same: got.g === want.g, l: !!got.l && S.social.shelves().every((k) => Array.isArray(got.l[k]) && !got.l[k].length) };
  });
  t.check("social の無い記録を開くと、空の social が足されるだけ（ほかの欄は変わらない）", old.same && old.l);

  /* ---------- 前の名前 living の記録を開く（social に写す。living は消さない） ---------- */
  const mv = await page.evaluate(() => {
    const S = KN.store;
    S.reset();
    S.social.add("people", { displayName: "試験の人" });
    S.social.add("gifts", { item: "試験の品" });
    const raw = JSON.parse(JSON.stringify(S.get()));
    raw.living = raw.social; delete raw.social;
    const cOld = S.countsOf(raw).social;
    S.adoptRaw(JSON.stringify(raw));
    const g = S.get();
    /* 両方あれば social が勝つ（living は古い版が書いたもの）。 */
    const both = JSON.parse(JSON.stringify(g));
    both.living = { people: [{ id: "lp-x", displayName: "古い名前の人" }] };
    S.adoptRaw(JSON.stringify(both));
    return { people: S.social.list("people").map((x) => x.displayName), gifts: S.social.list("gifts").length,
      keepLiving: !!g.living && g.living.people.length === 1, cOld };
  });
  t.check("前の名前 living の記録は social に写り、living も残る", mv.gifts === 1 && mv.keepLiving && mv.cOld === 2, JSON.stringify(mv));
  t.check("social と living の両方があれば social が勝つ", mv.people.length === 1 && mv.people[0] === "試験の人", JSON.stringify(mv.people));

  /* ---------- 画面：帯の席（区切り2） ---------- */
  await page.evaluate(() => KN.store.reset());
  await page.click('#tabbar .tab[data-tab="social"]');
  await calm(page);
  const seat = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll("#tabbar .tab")].map((b) => b.dataset.tab);
    const scr = document.getElementById("screen-social");
    return { tabs, active: KN.app.activeScreen(), shown: !!scr && !scr.hidden && scr.classList.contains("is-active"),
      head: !document.getElementById("head").hidden, hash: location.hash,
      scroller: KN.app.scrollerOf(scr) && KN.app.scrollerOf(scr).classList.contains("tl-sheet") };
  });
  t.check("帯は五席で、social は daily と health のあいだ",
    seat.tabs.join(",") === "archive,notes,todo,social,diet", seat.tabs.join(","));
  t.check("social の席を押すと social が出る（帯あり・道 #social）",
    seat.active === "social" && seat.shown && seat.head && seat.hash === "#social", JSON.stringify(seat));
  t.check("送る器は紙", seat.scroller);

  /* ---------- 札6つと「…」・奥の頁・前の版の面の名 ---------- */
  const nav = await page.evaluate(() => { const q = (s) => [...document.querySelectorAll("#screen-social .sc-nav " + s)], box = (e) => e.getBoundingClientRect(), more = q(".is-more")[0];
    return { ids: q("[data-id]").map((b) => b.dataset.id).join(), text: q(".sc-tab:not(.is-more)").map((b) => b.textContent.trim()).join(), fit: q("[data-id]").every((b) => box(b).right <= innerWidth),
      ico: q(".sc-tab").every((b) => b.querySelector("svg")), h: q(".sc-tab").map((b) => Math.round(box(b).height)).join(), round: getComputedStyle(more).borderRadius, out: box(more).left >= box(q(".sc-tabs")[0]).right }; });
  t.check("札は4つ（予定・記録・人物・リスト。字だけの行）と、行の外の44pxの「…」。390px に収まる",
    nav.ids === "home,log,people,lists,more" && nav.text === "予定,記録,人物,リスト" && nav.fit && !nav.ico && nav.h.split(",").every((h) => +h >= 40) && nav.out, JSON.stringify(nav));
  const faces = [];
  const see = async (want, root, go) => {
    await go();
    const slid = await page.evaluate(() => document.getAnimations().some((a) => /^scr-/.test(a.animationName || "")));
    await calm(page);
    faces.push({ want, root, slid, ...(await page.evaluate(() => { const scr = document.getElementById("screen-social"), sh = scr.querySelector(".sc-sheet:not(.sc-ghost)"), e = sh.querySelector(".empty .empty-title");
      return { face: sh.dataset.face, on: scr.querySelector('.sc-nav [aria-pressed="true"]').dataset.id, up: !!sh.querySelector(".sc-page-h .js-up"), title: e ? e.textContent.trim() : "", active: KN.app.activeScreen() }; })) });
  };
  for (const id of ["log", "people", "lists", "more", "home"]) await see(id, id, () => page.click(`#screen-social .sc-nav [data-id="${id}"]`));
  const subs = await page.evaluate(() => KN.screens.social.FACES.filter((f) => (f.up === "more" || f.up === "lists") && !["list", "agenda", "decided", "info"].includes(f.id)).map((f) => [f.id, f.up]));
  for (const [id, up] of subs) { await goFace(page, up); await see(id, up, () => page.click(`#screen-social .sc-sheet:not(.sc-ghost) .sc-row[data-to="${id}"]`)); }
  const badFace = faces.filter((f) => f.face !== f.want || f.on !== f.root || f.up !== (f.want !== f.root) || f.active !== "social");
  t.check("札を押すとその面へ・リストと「…」の行はその頁へ（戻る ‹ つき、札はそのまま）", !badFace.length && subs.length === 9, JSON.stringify([subs.length, badFace]));
  t.check("面を替えても流れない（同じ席の中）", faces.filter((f) => f.want === f.root).every((f) => !f.slid));
  t.check("空の面は絵と一言だけ", faces.filter((f) => f.title).every((f) => /^\S+はありません$/.test(f.title))
    && ["log", "people", "ideas", "greet", "expense", "chart"].every((id) => faces.find((f) => f.want === id).title), faces.map((f) => `${f.want}:${f.title}`).join("／"));
  const sk = await page.evaluate(() => {
    const S = KN.screens.social, F = KN.socialFace, was = "cal gifts events check trip staple review ops anniv".split(" ").map((x) => (S.toFace(x), S.face())).join();
    S.toFace("more");
    const more = [...document.querySelectorAll("#screen-social .sc-others .sc-part")].map((e) => e.querySelector(".sc-h").textContent.trim() + ":" + [...e.querySelectorAll("[data-to]")].map((b) => b.dataset.to).join(" ")).join("|");
    S.toFace("home");
    const d = F.dblock("2026-12-24"), d2 = F.dblock("2027-01-05"), p = F.pill("未予約", "due"), r = F.row({ title: "題", sub: "副", go: () => {} });
    const go = () => {}, who = { id: "p-x", displayName: "試" }, ul = F.days([["2026-12-24", F.row({ lead: F.ped("gift", 34), title: "甲", go, end: F.face(who, 24) })], ["2026-12-24", F.row({ lead: F.ped("gift", 34), title: "乙", go })], ["2027-01-05", F.row({ lead: F.ped("cele", 34), title: "丙", go })]], "2026-12-17");
    const days = [...ul.querySelectorAll(".sc-row")].map((r) => { const h = r.querySelector(".sc-row-hit"); return [h.firstElementChild.matches(".sc-row-main") ? "" : "左に物", h.lastElementChild.className].join("|"); }).join("/") + " " + [...ul.querySelectorAll(".sc-dblock")].map((b) => b.textContent).join("/");
    const mo = [...F.months(["2026-12-30", "2027-01-05", "2027-02-01", "2027-05-01"].map((x) => [x, F.row({ title: "題", go })]), "2026-12-17").querySelectorAll("h3")].map((h) => h.textContent).join();
    const mix = [0, 1, 2, 3, 6].map((n) => { const e = F.faces(Array.from({ length: n }, (_, i) => ({ displayName: "甲乙丙丁戊己"[i] })), 40); return e ? `${e.dataset.n || ""}${e.textContent}` : ""; }).join();
    return { was, more, days, mo, mix, parts: [d.textContent, d2.textContent, p.dataset.t, !!r.querySelector(".sc-chev"), r.querySelector(".sc-tag").textContent].join() };
  });
  t.check("前の版の面の名（予定・贈り物・出来事・贈る前ほか）は、いまの面へ読み替える", sk.was === "home,log,log,ideas,home,home,home,home,home", sk.was);
  t.check("その他：行事とお金・道具の目次", sk.more === "行事とお金:greet know expense rates chart|ツール:ai tour out", sk.more);
  t.check("部品：日付の塊（月/日 と曜）・丸薬・行（›）", sk.parts === "12/24木,1/5火,due,true,副", sk.parts);
  t.check("これから の月見出し：今月・来月・再来月を字で言い、来年からは年も", sk.mo === "12月今月,2027年1月来月,2027年2月再来月,2027年5月", sk.mo);
  t.check("何人もの顔は一つの升に：一人は顔・二人と三人は割る・五人からは四つめに残りの数", sk.mix === ",甲,2甲乙,3甲乙丙,4甲乙丙+3", sk.mix);
  t.check("日ごとの塊：左は日付・曜・◯日後（14日まで）だけ、顔と絵は右の端に一つ", sk.days === "|sc-face/|sc-ped/|sc-ped 12/24木7日後/1/5火", sk.days);

  /* ---------- ＋：どの面でも同じ一枚（ひとこと と 9つの札）・メモ ---------- */
  /* ここから先は動きを見ない（中身・数・文言・読み直し）。 */
  await page.emulateMedia({ reducedMotion: "reduce" });
  await goFace(page, "people");
  const plus = { label: await page.getAttribute("#dock .js-new", "aria-label") };
  await page.click("#dock .js-new"); await calm(page);
  plus.tiles = await page.$$eval(".sheet .sc-add-tile:not(.is-wide)", (bs) => bs.map((b) => b.textContent.trim()).join());
  t.check("＋はどの面でも同じ一枚：ひとことの欄と、もらった〜人の9つの札", plus.label === "追加" && plus.tiles === "もらった,あげた,会った,予定,やること,帰省・旅行,近況,リスト,人物", JSON.stringify(plus));
  await page.fill(".sheet .sc-add .js-text", "試験のひとこと"); await save(page);
  await goFace(page, "home");
  const memo = async () => ({ n: await openMemo(page), ...(await page.evaluate(() => ({ inbox: KN.store.social.list("inbox").map((x) => x.text).join("|"), all: KN.store.social.list("inbox", { all: true }).length,
    todo: KN.store.get().todos.filter((x) => x.social).map((x) => x.title).join("|") }))), rows: (await rowsIn(page, ".sc-inbox")).join("／"), acts: await acts(page) });
  const m1 = await memo();
  t.check("読めないひとことはメモへ：やることの下に「メモ 1件」と畳み、開くとその一行・今日。一言に「元に戻す」と「直す」", m1.inbox === "試験のひとこと" && m1.n === "メモ 1件" && m1.rows === "試験のひとこと|今日|" && m1.acts === "元に戻す+編集", JSON.stringify(m1));
  await press(page, "元に戻す");
  const m2 = await memo();
  t.check("「元に戻す」でメモから外れる（印だけ）", m2.inbox === "" && m2.all === 1 && !m2.rows, JSON.stringify(m2));
  await page.click("#dock .js-new"); await calm(page);
  await page.fill(".sheet .sc-add .js-text", "試験の片づけ"); await page.press(".sheet .sc-add .js-text", "Enter"); await calm(page); await openMemo(page);
  await tick(page, "#screen-social .sc-inbox .check");
  const m3 = await memo();
  await press(page, "元に戻す");
  const m4 = await memo();
  t.check("メモ：改行で入る・丸で外し、「元に戻す」で戻る", m3.inbox === "" && m4.inbox === "試験の片づけ", JSON.stringify([m3, m4]));
  /* メモの行き先を選ぶ：同じ＋の紙から本物の紙へ、保存でメモから外れ、元に戻すと戻る。 */
  await page.click("#screen-social .sc-inbox .sc-row-hit"); await calm(page);
  const mt = await page.evaluate(() => [document.querySelector(".sheet .sheet-title").textContent, document.querySelector(".sheet .js-text").value].join("|"));
  await page.click('.sheet .sc-add-tile[data-add="todo"]'); await calm(page);
  const mvIn = await page.inputValue(".sheet .js-title");
  await page.click(".sheet .js-save"); await calm(page);
  const m5 = { ...(await memo()), home: (await rowsIn(page, ".sc-todo")).join("／") };
  await press(page, "元に戻す");
  const m6 = await memo();
  t.check("メモを押すと同じ＋の紙。「やること」を選ぶと字の入った紙が開き、保存でメモから外れる・元に戻すと両方戻る",
    mt === "メモ|試験の片づけ" && mvIn === "試験の片づけ" && m5.inbox === "" && m5.todo === "試験の片づけ" && /^試験の片づけ\|/.test(m5.home) && m6.inbox === "試験の片づけ" && m6.todo === "", JSON.stringify({ mt, mvIn, m5, m6 }));

  /* ---------- 設定 ---------- */
  await page.evaluate(() => { KN.app.showScreen("settings"); KN.screens.settings.goTo([{ id: "" }, { id: "social" }]); });
  await calm(page);
  const setRows = await page.$$eval(".set-layer:last-child .set-title", (es) => es.map((e) => e.textContent.trim()));
  t.check("設定の social：知らせ・名前の出し方・daily に出す件数・書き出しと読み込み。週のふり返りは無い",
    ["家族の基本情報", "期限を通知", "通知しない時間帯", "名前の表記", "名前を続柄で表示", "写真を表示しない", "右で完了、左で「あとで」", "「今日」に表示する件数", "週・月にも表示", "social を書き出す", "連絡先から取り込む"]
      .every((w) => setRows.some((r) => r.startsWith(w))) && !setRows.some((r) => /曜日|振り返り/.test(r)), setRows.join("／"));
  await page.locator(".set-layer:last-child .set-row.is-sw", { hasText: "通知しない時間帯" }).click();
  await calm(page);
  const quiet = await page.evaluate(() => ({ q: KN.store.social.settings().quietHours, times: [...document.querySelectorAll(".set-layer:last-child .set-row.is-time .set-title")].map((e) => e.textContent) }));
  t.check("知らせない時間を入れると 22:00〜7:00 が入り、始まり・終わりの行が出る",
    JSON.stringify(quiet.q) === '["22:00","07:00"]' && quiet.times.includes("開始") && quiet.times.includes("終了"), JSON.stringify(quiet));
  await page.locator(".set-layer:last-child .set-row.is-pick", { hasText: "「今日」に表示する件数" }).click();
  await calm(page);
  await page.locator(".set-menu-item", { hasText: "5件" }).click();
  await calm(page);
  const lim = await page.evaluate(() => KN.store.social.settings().todayLimit);
  t.check("今日に出す件数を5件に", lim === 5, String(lim));
  await page.evaluate(() => { const L = KN.store.social; L.remove("suggestions", L.add("suggestions", { title: "試験の消した用事", status: "open", source: "manual" }).id); });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".set-layer:last-child .set-row", { hasText: "social を書き出す" }).click()]);
  const out = JSON.parse(require("fs").readFileSync(await dl.path(), "utf8"));
  t.check("書き出しは social の JSON（メモ・設定・消した印の一件も）", /^kurashi-social-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()) && out.kind === "social"
    && out.social.inbox.length === 2 && out.social.suggestions.length === 1 && out.social.settings.todayLimit === 5, dl.suggestedFilename());

  /* ---------- 読み直しても残る ---------- */
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.screens && KN.screens.social);
  await page.evaluate(() => KN.app.showScreen("social"));
  await calm(page); await openMemo(page);
  const kept = await page.evaluate(() => ({ s: KN.store.social.settings(), face: KN.screens.social.face(), rows: [...document.querySelectorAll("#screen-social .sc-inbox .sc-row-text")].map((e) => e.textContent).join("|") }));
  t.check("読み直してもメモと設定が残り、面は「これから」から", kept.rows === "試験の片づけ" && kept.s.todayLimit === 5 && JSON.stringify(kept.s.quietHours) === '["22:00","07:00"]' && kept.face === "home", JSON.stringify(kept));
});

part("人", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* ---------- 画面：人と家（Phase 3 の区切り2） ---------- */
  await page.evaluate(() => KN.screens.social.toFace("people"));
  await calm(page);
  const e0 = await page.evaluate(() => ({ empty: !!document.querySelector("#screen-social .sc-sheet .empty"),
    start: !!document.querySelector("#screen-social .sc-start") }));
  t.check("人：空なら絵と「家族を入れる」", e0.empty && e0.start, JSON.stringify(e0));
  await page.evaluate(() => {
    const L = KN.store.social;
    const h = L.add("households", { name: "試験の家", region: "関東", owner: "self" });
    L.add("people", { displayName: "試験の自分", roles: ["self"], sex: "male", birthDate: "1990-05-01", householdId: h.id });
  });
  await calm(page);
  const adds = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-people .sc-adds .chip")].map((b) => b.textContent.trim()).join("|"));
  t.check("人の面の終わりに「家」「人をまとめて」", adds === "家を追加|複数人を追加", adds);
  await page.click("#screen-social .js-add-house");
  await calm(page);
  await page.fill(".sheet .sc-form .js-name", "試験の実家");
  await page.click(".sheet .js-ok");
  await calm(page);
  const h2 = await page.evaluate(() => ({ hs: KN.store.social.list("households").map((h) => `${h.name}:${h.region}:${h.owner}`),
    heads: [...document.querySelectorAll("#screen-social .sc-part .sc-hh")].map((e) => e.closest(".sc-part").getAttribute("aria-label") + ":" + e.textContent.replace(/\s+/g, "")) }));
  t.check("家を足す：名前・地域、持ち主は既定の二人。実家・親戚に家の段（わが家は出ない）", h2.hs.join("|") === "試験の家:関東:self|試験の実家:null:both"
    && h2.heads.join("|") === "実家・親戚:試験の実家", JSON.stringify(h2));
  await page.click("#screen-social button.sc-hh-h");
  await calm(page);
  await page.click("#screen-social .sc-house .js-add");
  await calm(page);
  await page.fill(".sheet .sc-form .js-name", "試験の母");
  await page.fill(".sheet .sc-form .js-birth", "1960/5/5");
  await page.click('.sheet .sc-form .js-sex .chip[data-id="female"]');
  await page.click(".sheet .js-ok");
  await calm(page);
  const p2 = await page.evaluate(() => {
    const L = KN.store.social, m = L.list("people").find((p) => p.displayName === "試験の母");
    const roles = [...document.querySelectorAll("#screen-social .sc-house .sc-faces button[data-id]")].map((e) => [...e.children].slice(1).map((x) => x.textContent).join(""));
    return { m, roles, age: KN.social.ageText(m, KN.util.todayKey()) };
  });
  t.check("家の＋で、その家の人を足す（誕生日・性別）",
    p2.m.householdId && p2.m.birthDate === "1960-05-05" && p2.m.sex === "female" && p2.m.birthMonthDay == null, JSON.stringify(p2.m));
  t.check("家の頁のこの家の人：顔・名前・年齢", p2.roles.length === 1 && p2.roles[0] === "試験の母" + p2.age, JSON.stringify(p2.roles));
  await page.click("#screen-social .sc-house .sc-faces button[data-id]");
  await calm(page);
  const pp = await page.evaluate(() => ({ face: KN.screens.social.face(), title: document.querySelector("#screen-social .sc-hero-name")?.textContent,
    big: document.querySelector("#screen-social .sc-hero .sc-face")?.dataset.size,
    facts: [...document.querySelectorAll("#screen-social .sc-fact")].map((e) => e.textContent.replace(/\s+/g, "")).join("|"), up: document.querySelector("#screen-social .sc-page-h .js-up")?.getAttribute("aria-label") }));
  t.check("家の人の顔を押すとその人の頁（顔120・名前・誕生日／年齢／家の三つの札・戻るは来た家へ）", pp.face === "person" && pp.title === "試験の母" && pp.big === "120"
    && /^誕生日5\/5あと\d+日\|年齢\d+歳\|家試験の実家$/.test(pp.facts) && pp.up === "試験の実家に戻る", JSON.stringify(pp));
  await page.click("#screen-social .sc-page-h .js-edit");
  await calm(page);
  await page.fill(".sheet .sc-form .js-alias", "試験ばあ、ばあば");
  await page.fill(".sheet .sc-form .js-birth", "あいう");
  await page.click(".sheet .js-ok");
  await calm(page);
  const bad = await page.evaluate(() => !!document.querySelector(".sheet .sc-form"));
  await page.fill(".sheet .sc-form .js-birth", "5月5日");
  await page.click(".sheet .js-ok");
  await calm(page);
  const p3 = await page.evaluate(() => KN.store.social.list("people").find((p) => p.displayName === "試験の母"));
  t.check("読めない誕生日では閉じない・年なしは月日だけ・別名は「、」で分ける",
    bad && p3.birthDate == null && p3.birthMonthDay === "05-05" && p3.aliases.join("|") === "試験ばあ|ばあば", JSON.stringify(p3));
  await page.click(".toast .toast-action");
  await calm(page);
  const p4 = await page.evaluate(() => KN.store.social.list("people").find((p) => p.displayName === "試験の母"));
  t.check("直したあとの「元に戻す」で前の形へ", p4.birthDate === "1960-05-05" && p4.birthMonthDay == null && !p4.aliases.length,
    JSON.stringify(p4));
  await page.evaluate(() => { const L = KN.store.social, m = L.list("people").find((p) => p.displayName === "試験の母");
    L.update("people", m.id, { aliases: ["ばあば"] }); KN.screens.social.toFace("people"); });
  await calm(page);
  await seek(page, "ばあば");
  const mains = () => page.evaluate(() => [...document.querySelectorAll('#screen-social .sa-group[data-place="social"] .sa-main')].map((e) => e.textContent.replace(/\s+/g, "")));
  const f2 = await mains();
  await seek(page, "実家");
  const f3 = await mains();
  await seek(page, "");
  t.check("さがす：別名で人（副に合った別名）、名前で家", f2.length === 1 && f2[0] === "試験の母ばあば" && f3.filter((x) => x === "試験の実家家").length === 1,
    JSON.stringify({ f2, f3 }));
  await page.click("#screen-social button.sc-hh-h");
  await calm(page);
  await page.click("#screen-social .sc-page-h .js-edit");
  await calm(page);
  await page.click(".sheet .js-menu");
  await calm(page);
  await page.locator(".pop-menu-item, [role=menuitem]", { hasText: "削除" }).first().click();
  await calm(page);
  const gone = await page.evaluate(() => ({ hs: KN.store.social.list("households").length, ...(KN.screens.social.toFace("people"), {}),
    rest: [...document.querySelectorAll("#screen-social .sc-part .sc-h")].map((e) => e.textContent.replace(/\s+/g, "")) }));
  await page.click(".toast .toast-action");
  await calm(page);
  const back2 = await page.evaluate(() => KN.store.social.list("households").length);
  t.check("家を消すと構成員は「友人・知人」へ、元に戻すで戻る",
    gone.hs === 1 && gone.rest.some((r) => r.startsWith("友人・知人")) && back2 === 2, JSON.stringify({ gone, back2 }));

  /* ---------- 画面：つながりと呼び方（Phase 3 の区切り3） ---------- */
  await page.evaluate(() => { const L = KN.store.social, h = L.list("households").find((x) => x.name === "試験の家");
    L.add("people", { displayName: "試験の子", roles: ["child"], sex: "female", birthDate: "2025-12-10", householdId: h.id }); });
  await calm(page);
  await page.evaluate(() => KN.screens.social.personSheet(KN.store.social.list("people").find((p) => p.displayName === "試験の母").id));
  await calm(page);
  await page.click('.sheet .sc-form .js-kind .chip[data-id="child"]');
  const toNames = await page.$$eval(".sheet .sc-form .js-to button", (bs) => bs.map((b) => (b.querySelector(":scope > span:not(.sc-face)") || b).textContent.trim()));
  await page.locator(".sheet .sc-form .js-to button", { hasText: "試験の自分" }).click();
  await calm(page);
  const rowsOf = (sel) => page.$$eval(sel, (es) => es.map((e) => e.textContent.replace(/\s+/g, "") + (e.querySelector(".js-x") ? "×" : "")));
  const pv = { links: await rowsOf(".sheet .sc-links li"), kin: await rowsOf(".sheet .sc-kin li"),
    to: await page.evaluate(() => document.querySelector(".sheet .js-to").hidden) };
  t.check("つながり：種類を選ぶと相手の札、選ぶと線と呼び方（自分から・子から）がすぐ出る",
    toNames.includes("試験の自分") && pv.links.join("|") === "子試験の自分×" && pv.kin.join("|") === "試験の自分母|試験の子おばあちゃん" && pv.to,
    JSON.stringify({ toNames, pv }));
  await page.click(".sheet .js-ok");
  await calm(page);
  const saved = await page.evaluate(() => {
    const P = KN.store.social.list("people"), m = P.find((p) => p.displayName === "試験の母"), me = P.find((p) => p.displayName === "試験の自分");
    KN.screens.social.openPerson(m.id);
    return { rel: m.relations, me: me.id, tag: (document.querySelector("#screen-social .sc-hero-pills .sc-pill") || {}).textContent };
  });
  t.check("保存：線はこの人に書く（相手はこの人の子）・人の頁の丸薬は自分から見た「母」",
    saved.rel.length === 1 && saved.rel[0].toPersonId === saved.me && saved.rel[0].kind === "child" && saved.tag === "母", JSON.stringify(saved));
  await page.evaluate(() => KN.screens.social.personSheet(KN.store.social.list("people").find((p) => p.displayName === "試験の自分").id));
  await calm(page);
  const rev = await rowsOf(".sheet .sc-links li");
  t.check("相手の紙：逆向きの線（親）と続柄から出る線（子）は × なし", rev.join("|") === "親試験の母|子試験の子", JSON.stringify(rev));
  await page.click(".sheet .js-close");
  await calm(page);
  await page.evaluate(() => KN.screens.social.personSheet(KN.store.social.list("people").find((p) => p.displayName === "試験の母").id));
  await calm(page);
  await page.click(".sheet .sc-links .js-x");
  await page.click(".sheet .js-ok");
  await calm(page);
  const cut = await page.evaluate(() => KN.store.social.list("people").find((p) => p.displayName === "試験の母").relations.length);
  await page.click(".toast .toast-action");
  await calm(page);
  const uncut = await page.evaluate(() => KN.store.social.list("people").find((p) => p.displayName === "試験の母").relations.length);
  t.check("× で外して保存、「元に戻す」で線が戻る", cut === 0 && uncut === 1, `${cut} ${uncut}`);

  /* 候補に無い家・人は、紙を閉じずに札の「＋追加」から作る（作り直しに戻らせない）。 */
  const addNew = async (host, name) => {
    await page.click(`.sheet ${host} .js-new`); await calm(page);
    await page.fill(".sheet .js-input", name); await page.press(".sheet .js-input", "Enter"); await calm(page);
  };
  await page.evaluate(() => KN.screens.social.personSheet());
  await calm(page);
  await page.fill(".sheet .js-name", "試験の新顔");
  await addNew(".js-house", "試験の新しい家");
  await page.click('.sheet .sc-form .js-kind .chip[data-id="child"]');
  await addNew(".js-to", "試験の新しい子");
  const nn = await page.evaluate(() => ({ house: [...document.querySelectorAll('.sheet .js-house [aria-pressed="true"] > span:not(.sc-face)')].map((b) => b.textContent.trim()).join(),
    links: [...document.querySelectorAll(".sheet .sc-links li")].map((e) => e.textContent.replace(/\s+/g, "")).join("|"), sheets: document.querySelectorAll(".sheet").length }));
  await page.click(".sheet .js-ok");
  await calm(page);
  const nwSaved = await page.evaluate(() => { const L = KN.store.social, P = L.list("people"), me = P.find((p) => p.displayName === "試験の新顔"),
    kid = P.find((p) => p.displayName === "試験の新しい子"), h = L.list("households").find((x) => x.name === "試験の新しい家");
    return { h: !!h && me.householdId === h.id, rel: !!kid && me.relations.length === 1 && me.relations[0].toPersonId === kid.id && me.relations[0].kind === "child" }; });
  await page.evaluate(() => KN.screens.social.giftSheet());
  await calm(page);
  await addNew(".js-who", "試験の初めての人");
  const gw = await page.evaluate(() => [...document.querySelectorAll('.sheet .js-who [aria-pressed="true"] > span:not(.sc-face)')].map((b) => b.textContent.trim()).join());
  await page.fill(".sheet .js-item", "試験の品"); await page.click(".sheet .js-ok");
  await calm(page);
  t.check("その場で作る：人の紙の家・つながりの相手、贈り物の相手は「＋追加」で作って選んだ形。紙は開いたまま、保存で家と線が付く",
    nn.house === "試験の新しい家" && nn.links === "子試験の新しい子" && nn.sheets === 1 && nwSaved.h && nwSaved.rel && gw === "試験の初めての人",
    JSON.stringify({ nn, nwSaved, gw }));
  await page.evaluate(() => { const L = KN.store.social;
    for (const n of ["試験の新顔", "試験の新しい子", "試験の初めての人"]) L.remove("people", L.list("people").find((p) => p.displayName === n).id);
    L.remove("households", L.list("households").find((x) => x.name === "試験の新しい家").id);
    L.remove("gifts", L.list("gifts").find((g) => g.item === "試験の品").id); });
  await calm(page);

  /* ---------- 画面：グループと家系図（Phase 3 の区切り4） ---------- */
  await page.evaluate(() => { const L = KN.store.social;
    L.add("people", { displayName: "試験の先生", groups: ["園", "恩師"] });
    L.add("people", { displayName: "試験の友", groups: ["園"] }); });
  await calm(page);
  await page.evaluate(() => KN.screens.social.toFace("people"));
  await calm(page);
  const inGroup = await page.$$eval("#screen-social .sc-people .sc-part", (es) => es.map((e) => e.getAttribute("aria-label") + ":" + [...e.querySelectorAll(".sc-hh-h > b, .sc-faces [data-id] > span:not(.sc-face), .sc-fam-name")].map((x) => x.textContent.trim()).join(",")));
  t.check("人は一本：わが家→実家・親戚（家ごとに、その家の顔）→友人・知人（グループごと）。一人は一度だけ",
    inGroup.join("|") === "わが家:試験の自分,試験の子|実家・親戚:試験の実家,試験の母|友人・知人:園,試験の先生,試験の友", inGroup.join("|"));
  const famTiles = await page.$$eval("#screen-social .sc-fam", (es) => es.map((e) => [...e.querySelectorAll(".sc-fam-name, .sc-fam-sub")].map((x) => x.textContent.trim()).join("/") + ":" + e.querySelector(".sc-face").dataset.size));
  const homeLink = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-home-fam .sc-h .sc-h-link")].map((b) => b.textContent.trim()).join("|"));
  t.check("わが家：写真のカード（顔120・名前・続柄と年齢。「0歳児」の字は出さない）、頭に「関係図」「家のページ」",
    famTiles.length === 2 && /^試験の自分\/自分・\d+歳:120$/.test(famTiles[0]) && /^試験の子\/娘・(\d+歳)?\d+か月:120$/.test(famTiles[1]) && homeLink === "関係図|家のページ", JSON.stringify({ famTiles, homeLink }));
  /* 人の紙：今あるグループが札で出て、押すと欄に足す・外す（打ち直さない）。 */
  await page.evaluate(() => KN.screens.social.personSheet());
  await calm(page);
  await page.fill(".sheet .js-name", "試験の新人");
  const gChips = await page.$$eval(".sheet .js-gpick .chip", (es) => es.map((e) => e.textContent.trim()));
  await page.click('.sheet .js-gpick .chip[data-id="恩師"]');
  await page.click('.sheet .js-gpick .chip[data-id="園"]');
  const gv1 = await page.inputValue(".sheet .js-groups");
  await page.click('.sheet .js-gpick .chip[data-id="恩師"]');
  const gv2 = await page.inputValue(".sheet .js-groups"), gOn = await page.$$eval('.sheet .js-gpick .chip[aria-pressed="true"]', (es) => es.map((e) => e.dataset.id).join());
  await page.click(".sheet .js-ok");
  await calm(page);
  const gSaved = await page.evaluate(() => { const L = KN.store.social, p = L.list("people").find((x) => x.displayName === "試験の新人"); L.remove("people", p.id); return (p.groups || []).join(); });
  t.check("人の紙：今あるグループが札（多い順）、押すと欄に足す・外す、保存される",
    gChips.join() === "園,恩師" && gv1 === "恩師、園" && gv2 === "園" && gOn === "園" && gSaved === "園", JSON.stringify({ gChips, gv1, gv2, gOn, gSaved }));
  await calm(page);
  /* 関係図（REDESIGN 4節・段5）：中心から上へ二代・下へ一代、きょうだいは畳む、押すと中心へ、中心をもう一度で人の頁。 */
  await page.evaluate(() => { const L = KN.store.social, P = L.list("people"), m = P.find((p) => p.displayName === "試験の母");
    L.add("people", { displayName: "試験の兄", sex: "male", birthDate: "1985-01-01", householdId: m.householdId, relations: [{ toPersonId: m.id, kind: "parent" }] });
    const g = L.add("people", { displayName: "試験の祖母", sex: "female", relations: [{ toPersonId: m.id, kind: "child" }] });
    L.add("people", { displayName: "試験の曾祖母", sex: "female", relations: [{ toPersonId: g.id, kind: "child" }] }); });
  await calm(page);
  await page.click("#screen-social .sc-home-fam .js-tree");
  await calm(page);
  const rmOf = () => page.evaluate(() => { const q = (x) => [...document.querySelectorAll("#screen-social .sc-rm-wrap " + x)], nm = (e) => e.querySelector("span:not(.sc-face)").textContent + "/" + e.querySelector("small").textContent;
    return { face: KN.screens.social.face(), chip: (q(".chip-row .chip[aria-pressed=true]")[0] || {}).textContent, c: q(".sc-rm-n.is-c").map(nm).join(), up: q(".sc-rm-b > .sc-rm-n").map(nm).join(),
      set: q(".sc-rm-g0 .sc-rm-set > .sc-rm-n").map(nm).join(), sp: q(".sc-rm-x .sc-rm-n").map((e) => e.getAttribute("aria-label") || nm(e)).join(), kids: q(".sc-rm-set.is-kids > .sc-rm-n").map(nm).join(),
      opts: q(".sc-rm-opts .chip").map((e) => e.textContent + (e.getAttribute("aria-pressed") === "true" ? "*" : "")).join(), line: !!q(".sc-rm-up")[0] && getComputedStyle(q(".sc-rm-up")[0], "::before").borderLeftStyle }; });
  const rm1 = await rmOf();
  t.check("関係図：わが家の見出しから、自分が中心。上へ二代（親・祖母）、きょうだいは「+n きょうだい」に畳む、下へ一代（子）、線つき",
    rm1.face === "tree" && rm1.chip.trim() === "試験の自分" && /^試験の自分\/\d+歳$/.test(rm1.c) && rm1.up === "試験の祖母/祖母,試験の母/母" && rm1.sp === "きょうだい 1人"
    && rm1.kids === "試験の子/娘" && rm1.opts === "上の世代,その他の親族" && rm1.line === "solid", JSON.stringify(rm1));
  await page.click("#screen-social .sc-rm .js-sibs");
  await page.click('#screen-social .sc-rm-opts [data-o="up"]');
  await calm(page);
  const rm2 = await rmOf();
  t.check("「+n きょうだい」で開く（兄・弟は生まれた日で）、「上の代」で三代目（曾祖母）", rm2.set.startsWith("試験の兄/兄,") && /^試験の曾祖母\/曽祖母,試験の祖母/.test(rm2.up) && rm2.opts === "上の世代*,その他の親族", JSON.stringify(rm2));
  await page.click('#screen-social .sc-rm-b > .sc-rm-n:has(> span:text-is("試験の母"))');
  await calm(page);
  const rm3 = await rmOf();
  await page.click("#screen-social .sc-rm-n.is-c");
  await calm(page);
  const rm3p = await page.evaluate(() => KN.screens.social.face() + ":" + document.querySelector("#screen-social .sc-hero-name").textContent);
  t.check("押すとその人が中心へ（下に子が並ぶ）、中心をもう一度押すと人の頁",
    rm3.c.startsWith("試験の母/") && rm3.chip.trim() === "試験の母" && rm3.kids.split(",").sort().join() === "試験の兄/息子,試験の自分/息子" && rm3p === "person:試験の母", JSON.stringify({ rm3, rm3p }));
  await page.click("#screen-social .sc-person .js-tree");
  await calm(page);
  const rm4 = { ...(await rmOf()), up: await page.$eval("#screen-social .sc-page-h .js-up", (e) => e.getAttribute("aria-label")) };
  await page.evaluate(() => { KN.screens.social.toFace("people"); KN.screens.social.openPerson(KN.store.social.list("people").find((p) => p.displayName === "試験の自分").id); });
  await calm(page);
  await page.click("#screen-social .sc-person .js-tree");
  await calm(page);
  const rm5 = await rmOf();
  await page.evaluate(() => KN.screens.social.openHouse(KN.store.social.list("households").find((x) => x.name === "試験の実家").id));
  await calm(page);
  await page.click("#screen-social .sc-house .js-tree");
  await calm(page);
  const rm6 = await rmOf();
  /* 関係図から入った人の頁の「関係図 ›」は、道に居る関係図へ戻って中心を替える（screen.md「道」）。 */
  t.check("人の頁の「関係図 ›」はその人が中心（道に関係図が居ればそこへ戻る）、家の頁の「関係図」はその家の人",
    rm4.c.startsWith("試験の母/") && rm4.up === "人物に戻る" && rm5.c.startsWith("試験の自分/") && /^試験の(母|兄)\//.test(rm6.c), JSON.stringify({ rm4, rm5, rm6 }));
  await page.evaluate(() => { const L = KN.store.social; for (const p of L.list("people")) if (/^試験の(兄|祖母|曾祖母)$/.test(p.displayName)) L.remove("people", p.id); });
  await page.evaluate(() => KN.screens.social.toFace("people"));
  await calm(page);
  await seek(page, "先生");
  const lensOff = await page.evaluate(() => !document.querySelector("#screen-social .sc-fam") && !document.querySelector("#screen-social .sc-ped")
    && !!document.querySelector('#screen-social .sa-group[data-place="social"] .sa-row .sc-face'));
  await seek(page, "");
  t.check("さがすあいだは結果だけ、消すと一本に戻る", lensOff && !!(await page.$("#screen-social .sc-fam")), String(lensOff));

  /* ---------- 段4：人の頁・家の頁（docs/social/REDESIGN.md 4節） ---------- */
  const pg4 = await page.evaluate(() => {
    const S = KN.screens.social, L = KN.store.social, q = (x) => [...document.querySelectorAll("#screen-social " + x)];
    const P = L.list("people"), kid = P.find((p) => p.displayName === "試験の子"), h = L.list("households").find((x) => x.name === "試験の実家");
    L.update("households", h.id, { address: "架空県1-2", religion: "架空宗", customs: [{ key: "お歳暮", value: "やらない" }, { key: "年賀状", value: "送る" }] });
    S.openPerson(kid.id);
    const secs = q(".sc-person .sc-tile").map((b) => b.dataset.to).join(" "), parts = q(".sc-person .sc-part > .sc-h > span:first-child").map((e) => e.textContent);
    q('.sc-person .sc-tile[data-to="words"]')[0].click();
    const inKid = { face: S.face(), title: q(".sc-page-h h2")[0].textContent, up: q(".sc-page-h .js-up")[0].getAttribute("aria-label"), secs: q(".sc-kids .sc-part").map((e) => e.getAttribute("aria-label")).join("|") };
    q(".sc-page-h .js-up")[0].click();
    const backTo = S.face() + ":" + (q(".sc-hero-name")[0] || {}).textContent;
    S.toFace("kids"); const allKid = q(".sc-kids .sc-part").length;
    S.openHouse(h.id);
    const house = { pills: q(".sc-hero-pills .sc-pill").map((e) => e.textContent).join("|"), rows: q(".sc-house > .sc-pad .sc-row-text").map((e) => e.textContent).join("|"), fold: (q(".sc-house details summary")[0] || {}).textContent, open: (q(".sc-house details")[0] || {}).open };
    return { secs, parts, inKid, backTo, allKid, house };
  });
  t.check("子の人の頁：子どもの記録の四つ（ことば・まわりの人・行事の段取り・将来の年表）",
    pg4.secs === "words circle plan future" && pg4.parts.includes("子どもの記録"), JSON.stringify(pg4));
  t.check("四つの札は、その子のその段だけを開き、戻るはその子の頁へ（子どもの面を直に開けば全部）",
    pg4.inKid.face === "kids" && pg4.inKid.title === "ことばの記録" && pg4.inKid.up === "試験の子に戻る" && pg4.inKid.secs === "ことばの記録" && pg4.backTo === "person:試験の子" && pg4.allKid > 1, JSON.stringify(pg4));
  t.check("家の頁：担当の丸薬・この家の決まりは一つずつ・年賀状など、住所・宗派は畳む",
    pg4.house.pills === "担当：二人" && pg4.house.rows === "お歳暮：やらない|年賀状：送る|年賀状・挨拶状" && pg4.house.fold === "住所・宗派" && pg4.house.open === false, JSON.stringify(pg4.house));
  /* 足もとは主のボタン一つ（ほかの席の紙と同じ）：新しい紙は「追加」、直す紙は「閉じる」、変えると「保存」。 */
  const foot = async () => page.evaluate(() => [...[...document.querySelectorAll(".sheet.is-open")].pop().querySelectorAll(".btn-row > button")].map((b) => b.textContent.trim()).join("|")), feet = [];
  await page.evaluate(() => KN.screens.social.houseSheet(null)); await calm(page); feet.push(await foot()); await leave(page);
  await page.evaluate(() => KN.screens.social.houseSheet(KN.store.social.list("households").find((x) => x.name === "試験の実家").id)); await calm(page); feet.push(await foot());
  await page.fill(".sheet .js-name", "試験の実家の直し");
  await page.waitForFunction(() => [...document.querySelectorAll(".sheet.is-open .js-ok")].pop().textContent.trim() !== "閉じる", null, { timeout: 2000 }).catch(() => {});   // 字は、打ったあとの一拍で替わる
  feet.push(await foot()); await leave(page);
  t.check("紙の足もと：主のボタン一つ。新しい紙は「追加」、直す紙は「閉じる」、変えると「保存」", feet.join() === "追加,閉じる,保存" && (await page.evaluate(() => KN.store.social.list("households").some((x) => x.name === "試験の実家"))), feet.join());
  /* 家の紙を軽く（REDESIGN-2 11-1）：新しい紙は 名前・担当・住所・メモ。値のある欄だけ出し、出さない欄は書かない。 */
  const hs = await page.evaluate(async () => {
    const S = KN.screens.social, L = KN.store.social, ks = () => [...document.querySelectorAll(".sheet .sc-form [data-k]")].map((f) => f.dataset.k).join(" ");
    const wait = () => window.__quiet(), H = L.list("households"), a = H.find((x) => x.name === "試験の実家"), b = H.find((x) => x.name === "試験の家");
    S.houseSheet(null); await wait(300); const fresh = ks(); document.querySelector(".sheet .js-close").click(); await wait(300);
    S.houseSheet(a.id); await wait(300); const had = ks(); document.querySelector('.sheet [data-k="memo"]').value = "試験のメモ"; document.querySelector(".sheet .js-ok").click(); await wait(400);
    S.houseSheet(b.id); await wait(300); document.querySelector(".sheet .js-ok").click(); await wait(400);
    const a2 = L.get("households", a.id), b2 = L.get("households", b.id);
    S.openHouse(b.id); await wait(200);
    const bRows = [...document.querySelectorAll("#screen-social .sc-sheet:not(.sc-ghost) .sc-house .sc-row-text")].map((e) => e.textContent).join("|"), bFold = !!document.querySelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-house details");
    return { fresh, had, rel: a2.religion, cu: (a2.customs || []).map((c) => c.key).join(), memo: a2.memo, bCu: JSON.stringify(b2.customs) === JSON.stringify(b.customs) && !("religion" in b2), bRows, bFold };
  });
  t.check("家の紙：新しい紙は 名前・担当・住所・この家の決まり・メモ。宗派のある家は欄が出て、直して保存しても値が残る。無い家には書かない",
    hs.fresh === "address customsText memo" && hs.had === "address religion customsText memo" && hs.rel === "架空宗" && hs.cu === "お歳暮,年賀状" && hs.memo === "試験のメモ"
    && hs.bCu && !/この家の決まり/.test(hs.bRows) && !hs.bFold, JSON.stringify(hs));
  await page.evaluate(() => KN.screens.social.openPerson(KN.store.social.list("people").find((p) => p.displayName === "試験の母").id));
  await calm(page);
  await addBy(page, "", "news");
  const nWho = await page.$$eval('.sheet .js-who [aria-pressed="true"] > span:not(.sc-face)', (es) => es.map((e) => e.textContent.trim()).join());
  await page.fill(".sheet .js-memo", "試験の近況"); await save(page);
  const png4 = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 300; c.height = 200;
    const g = c.getContext("2d"); g.fillStyle = "#3a3"; g.fillRect(0, 0, 300, 200); return c.toDataURL("image/png").split(",")[1]; }), "base64");
  const [fc4] = await Promise.all([page.waitForEvent("filechooser"), page.click("#screen-social .sc-hero .js-photo")]);
  await fc4.setFiles({ name: "m.png", mimeType: "image/png", buffer: png4 });
  await calm(page);
  await page.click(".sheet .js-ok");
  await page.waitForFunction(() => !!document.querySelector("#screen-social .sc-hero .sc-face.has-photo"), null, { timeout: 5000 }).catch(() => {});
  const ph4 = await page.evaluate(() => { const m = KN.store.social.list("people").find((p) => p.displayName === "試験の母");
    return { id: m.photo && m.photo.id, note: (m.updates || []).map((u) => u.text).join("|"), shown: !!document.querySelector("#screen-social .sc-hero .sc-face.has-photo"),
      log: [...document.querySelectorAll("#screen-social .sc-person .sc-mylog .sc-row-text")].map((e) => e.textContent).join() }; });
  t.check("人の頁の＋：その人が選ばれて開き、近況は人の頁の「記録」に。大きな顔を押すと写真を入れる（記録は id だけ）", nWho === "試験の母" && ph4.note === "試験の近況" && ph4.log === "試験の近況" && typeof ph4.id === "string" && ph4.shown, JSON.stringify([nWho, ph4]));
  /* 設定「写真を出さない」：顔は頭文字のまま、写真の記録は残る（外すと戻る） */
  const hp = await page.evaluate(() => { const m = KN.store.social.list("people").find((p) => p.displayName === "試験の母");
    KN.store.social.setSettings({ hidePhotos: true });
    const off = KN.socialFace.face(m, 120); const offOk = !off.dataset.photo && !off.classList.contains("has-photo");
    KN.store.social.setSettings({ hidePhotos: false });
    const on = KN.socialFace.face(m, 120);
    return { offOk, kept: !!(m.photo && m.photo.id), on: !!on.dataset.photo }; });
  t.check("設定：写真を出さないと顔は頭文字だけ（記録は残り、外すと戻る）", hp.offOk && hp.kept && hp.on, JSON.stringify(hp));
  /* 入れた写真は、大きな顔を押すと「替える・外す」。外すと頭文字に戻り、「元に戻す」で同じ写真 */
  const photoNow = async (on) => {
    await page.waitForFunction((on) => !!document.querySelector("#screen-social .sc-hero .sc-face.has-photo") === on, on, { timeout: 5000 }).catch(() => {});
    return page.evaluate(() => { const m = KN.store.social.list("people").find((p) => p.displayName === "試験の母");
      return `${(m.photo && m.photo.id) || "無し"} ${document.querySelectorAll("#screen-social .sc-hero .sc-face.has-photo").length}`; });
  };
  const faceMenu = async (label) => { await calm(page); await page.click("#screen-social .sc-hero .js-photo"); await calm(page);
    const all = await page.$$eval(".note-pop [role=menuitem]", (es) => es.map((e) => e.textContent.trim()).join());
    await page.locator(".note-pop [role=menuitem]", { hasText: label }).click(); return all; };
  const fm = await faceMenu("写真を削除"), gone4 = await photoNow(false);
  await press(page, "元に戻す");
  const back4 = await photoNow(true);
  const [fc5] = await Promise.all([page.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null), faceMenu("写真を変更")]);
  t.check("大きな顔：入っていれば「写真を替える・写真を外す」。外すと頭文字、「元に戻す」で同じ写真、替えるは写真選びへ",
    fm === "写真を変更,写真を削除" && gone4 === "無し 0" && back4 === `${ph4.id} 1` && !!fc5, JSON.stringify([fm, gone4, back4, !!fc5]));
  /* 設定「名前を続柄で出す」（スクショ用）：画面の字だけ続柄に。記録・入力欄は名前のまま、外すと戻る */
  await page.evaluate(() => { KN.screens.social.toFace("people"); KN.store.social.setSettings({ maskNames: true }); });
  await calm(page);
  const mk = await page.evaluate(async () => { const L = KN.store.social, m = L.list("people").find((p) => p.displayName === "試験の母");
    const txt = () => document.querySelector("#screen-social").textContent;
    const r = { lab: KN.socialFace.maskLabel(m.id), gone: !txt().includes("試験の母"), rec: L.get("people", m.id).displayName };
    KN.screens.social.openPerson(m.id); await window.__quiet();
    r.hero = document.querySelector("#screen-social .sc-hero-name").textContent;
    KN.screens.social.personSheet(m.id); await window.__quiet();
    r.input = (document.querySelector(".sheet input.js-name") || {}).value; r.title = document.querySelector(".sheet .sheet-title").textContent;
    KN.ui.closeSheet && KN.ui.closeSheet(); document.querySelectorAll(".sheet .js-close, .sheet-backdrop").forEach((b) => b.click());
    L.setSettings({ maskNames: false }); await window.__quiet();
    r.back = document.querySelector("#screen-social .sc-hero-name").textContent;
    return r; });
  t.check("設定：名前を続柄で出すと画面は続柄（記録・入力欄は名前のまま、外すと戻る）",
    mk.lab && mk.gone && mk.hero === mk.lab && !mk.title.includes("試験の母") && mk.rec === "試験の母" && mk.input === "試験の母" && mk.back === "試験の母", JSON.stringify(mk));
  await page.evaluate(() => { const m = KN.store.social.list("people").find((p) => p.displayName === "試験の母"); KN.store.social.update("people", m.id, { photo: null, updates: [] });
    const h =KN.store.social.list("households").find((x) => x.name === "試験の実家"); KN.store.social.update("households", h.id, { address: null, religion: null, customs: null }); KN.screens.social.toFace("people"); });

  {
  /* ---------- 画面：はじめの準備（REDESIGN 段3）：ホームのカード（％・段・主のボタン）と一歩ずつの紙 ---------- */
  await page.evaluate(() => { const L = KN.store.social; for (const k of ["people", "households"]) for (const x of L.list(k)) L.remove(k, x.id); L.setSettings({ setup: null }); KN.screens.social.toFace("home"); });
  await calm(page);
  const rd0 = await page.evaluate(() => { const c = document.querySelector("#screen-social .sc-ready");
    return c && { pct: c.dataset.pct, now: c.querySelector('[aria-current="step"]').textContent, go: c.querySelector(".sc-ready-go").textContent,
      n: [...c.querySelectorAll(".sc-gauge > [data-step]")].filter((b) => b.getBoundingClientRect().height >= 44).length, first: c === document.querySelector("#screen-social .sc-home > *") }; });
  t.check("はじめの準備：「これから」の頭にカード・0%・六つの段・いまは自分・「自分を入れる」",
    rd0 && rd0.pct === "0" && rd0.now === "自分" && rd0.go === "自分を登録" && rd0.n === 6 && rd0.first, JSON.stringify(rd0));
  await page.click("#screen-social .sc-ready-later"); await calm(page);
  const lt = await page.evaluate(() => { const c = document.querySelector("#screen-social .sc-ready"); return { h: c.getBoundingClientRect().height, say: c.textContent.trim().replace(/\s+/g, ""), later: KN.store.social.settings().setup.later, gauge: !!c.querySelector(".sc-gauge") }; });
  await page.click("#screen-social .sc-ready-line"); await calm(page);
  const ltAt = await page.evaluate(() => (document.querySelector(".sheet .sc-step") || { dataset: {} }).dataset.step);
  await page.keyboard.press("Escape"); await calm(page);
  t.check("カードの「あとで」：一行に畳む（端末の印だけ）。押すと続きの段の紙", lt.h >= 44 && lt.h <= 60 && lt.say === "初期設定0%" && lt.later === true && !lt.gauge && ltAt === "self", JSON.stringify([lt, ltAt]));
  await page.evaluate(() => KN.screens.social.toFace("people"));
  await calm(page);
  await page.click("#screen-social .sc-start");
  await calm(page);
  const stepOf = () => page.evaluate(() => { const b = document.querySelector(".sheet .sc-step"); return b ? `${b.dataset.step}:${b.querySelector(".sc-step-n").textContent}` : ""; });
  const s1 = await stepOf();
  const next = async () => { await page.click(".sheet .js-next"); await calm(page); };
  await page.click(".sheet .js-next");
  await calm(page);
  const stay = await stepOf();
  await page.fill(".sheet .js-n", "試験の父役");
  await page.fill(".sheet .js-b", "1990/5/1");
  await page.click('.sheet .chip[data-id="male"]');
  await next();
  const s2 = await stepOf();
  await page.fill(".sheet .js-n", "試験の母役");
  await page.click('.sheet .chip[data-id="female"]');
  await next();
  await page.fill(".sheet .js-n", "試験の娘");
  await page.fill(".sheet .js-b", "2025/12/10");
  await page.click('.sheet .chip[data-id="female"]');
  await page.click(".sheet .js-more");
  await calm(page);
  const kids1 = await page.evaluate(() => document.querySelectorAll(".sheet .sc-step-kid").length);
  await page.fill(".sheet .js-n", "試験の息子");
  await page.fill(".sheet .js-b", "4/1");
  await page.click('.sheet .chip[data-id="male"]');
  await next();
  const s4 = await stepOf(), faces = await page.evaluate(() => document.querySelectorAll(".sheet .sc-step-face").length);
  const none4 = await page.textContent(".sheet .js-none");
  await page.click(".sheet .js-none");
  await calm(page);
  const s5 = await stepOf();
  await page.fill(".sheet .js-h", "試験の実家A");
  await page.fill(".sheet .js-p", "試験の祖父・試験の祖 母");
  await next();
  const none6 = await page.textContent(".sheet .js-none");
  await page.click(".sheet .js-none");
  await calm(page);
  const hs = await page.evaluate(() => KN.store.social.list("people").filter((p) => /^試験の祖/.test(p.displayName)).map((p) => p.displayName).sort().join());
  t.check("はじめの準備：実家の人は「・」「、」で一人ずつ（空白では切らない）", hs === "試験の祖 母,試験の祖父", hs);
  t.check("一歩ずつの紙：1/6 自分（名前が無ければ進まない）→ 妻 → 子ども（もう一人）→ 顔写真（入れない）→ 実家 → 妻の実家（この家はない）→ 閉じる",
    s1 === "self:1 / 6" && stay === s1 && s2 === "spouse:2 / 6" && kids1 === 1 && s4 === "photo:4 / 6" && faces === 4 && none4 === "登録しない"
    && s5 === "home-self:5 / 6" && none6 === "該当なし" && (await page.evaluate(() => KN.ui.sheetsOpen())) === 0,
    [s1, stay, s2, kids1, s4, faces, none4, s5, none6].join("|"));
  const fam = await page.evaluate(() => {
    const L = KN.store.social, P = L.list("people"), H = L.list("households"), V = KN.social, st = L.settings();
    const home = H.find((h) => h.name === "わが家") || {}, by = (n) => (P.find((p) => p.displayName === n) || {}).id;
    return {
      hs: H.map((h) => `${h.name}:${h.owner}:${h.region}`).sort(),
      ps: P.map((p) => `${p.displayName}:${p.roles.join()}:${p.sex}:${p.householdId === home.id}:${p.birthDate || p.birthMonthDay || ""}`).sort(),
      kid: ["試験の父役", "試験の母役", "試験の息子"].map((n) => V.kin(P, by("試験の娘"), by(n))),
      setup: st.setup, region: st.region, pct: KN.socialSetup.status().pct,
    };
  });
  t.check("はじめの準備：わが家と自分の実家（地域は設定の地域）・自分・妻・子ども二人・実家の人",
    JSON.stringify(fam.hs) === JSON.stringify(["わが家:both:null", "試験の実家A:self:null"].sort())
    && JSON.stringify(fam.ps) === JSON.stringify(["試験の父役:self:male:true:1990-05-01", "試験の母役:spouse:female:true:", "試験の祖父::undefined:false:", "試験の祖 母::undefined:false:",
      "試験の娘:child:female:true:2025-12-10", "試験の息子:child:male:true:04-01"].sort()), JSON.stringify(fam));
  t.check("飛ばした段も済に数えて100%・印は設定（skip）に",
    fam.pct === 100 && fam.setup.skip.join() === "photo,home-spouse"
    && fam.kid.join(",") === "お父さん,お母さん,きょうだい", JSON.stringify(fam));
  await page.evaluate(() => KN.screens.social.toFace("home"));
  await calm(page);
  const cheer = await page.evaluate(() => { const c = document.querySelector("#screen-social .sc-ready"); return c && `${c.querySelector("h2").textContent}:${c.dataset.pct}:${!!c.querySelector(".sc-ready-go")}`; });
  const doneAt = await page.evaluate(() => KN.store.social.settings().setup.doneAt);
  await page.reload();
  await calm(page);
  await page.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("home"); });
  await calm(page);
  const gone = await page.evaluate(() => !document.querySelector("#screen-social .sc-ready"));
  t.check("100%で一度だけ「そろいました」、読み直すと出さない", cheer === "設定が完了しました:100:false" && !!doneAt && gone, `${cheer}|${doneAt}|${gone}`);
  const png = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 400; c.height = 300;
    const g = c.getContext("2d"); g.fillStyle = "#c33"; g.fillRect(0, 0, 400, 300); g.fillStyle = "#33c"; g.fillRect(200, 0, 200, 300); return c.toDataURL("image/png").split(",")[1]; }), "base64");
  await page.evaluate(() => KN.screens.social.setup("photo"));
  await calm(page);
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click(".sheet .sc-step-face >> nth=0")]);
  await fc.setFiles({ name: "f.png", mimeType: "image/png", buffer: png });
  await page.waitForSelector(".sc-place-box img");
  await calm(page);
  const bx = await page.locator(".sc-place-box").boundingBox();
  await page.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
  await page.mouse.down();
  await page.mouse.move(bx.x + bx.width / 2 + 400, bx.y + bx.height / 2, { steps: 4 });
  await page.mouse.up();
  const tx = await page.evaluate(() => document.querySelector(".sc-place-box img").style.translate);
  await page.click(".js-ok");
  await until(page, () => document.querySelector(".sheet .sc-step-face img"));   // 写真は IndexedDB に書いてから顔へ
  const ph = await page.evaluate(() => { const p = KN.store.social.list("people").find((x) => x.displayName === "試験の父役");
    return { id: p.photo && p.photo.id, img: !!document.querySelector('.sheet .sc-step-face[data-id="' + p.id + '"] img'), step: document.querySelector(".sheet .sc-step").dataset.step }; });
  t.check("写真の丸：選ぶ→位置の紙（指で寄せると端で止まる）→決めると人に写真の id・紙の顔に写る",
    /^0px 0px$|^0px$/.test(tx) && /^[0-9a-f]{16}$/.test(ph.id || "") && ph.img && ph.step === "photo", `${tx}|${JSON.stringify(ph)}`);
  /* 開けない写真（パソコンの HEIC など）：位置の紙が空の丸のまま残らない */
  const dead = await page.evaluate(async () => {
    const got = await Promise.race([KN.socialSetup.placeSheet(new File([new Uint8Array(64)], "x.heic", { type: "image/heic" })), new Promise((r) => setTimeout(r, 3000, "閉じない"))]);
    return { got, say: [...document.querySelectorAll(".toast")].map((e) => e.textContent).join() };
  });
  t.check("開けない写真は、位置の紙を閉じて知らせる", dead.got === null && /写真を開けませんでした/.test(dead.say), JSON.stringify(dead));
  await page.keyboard.press("Escape");
  await calm(page);
  await page.evaluate(() => KN.store.social.setSettings({ setup: { skip: ["spouse", "kids", "photo", "home-self", "home-spouse", "region"] } }));
  const part = await page.evaluate(() => { const s = KN.socialSetup.status(); return `${s.pct}:${s.done.join()}`; });
  t.check("段の判定は記録から：自分（誕生日あり）は済・ほかは飛ばした印で済", part === "100:true,true,true,true,true,true", part);
  /* 実家の人の続柄：打った名ごとに札。前に入れた人は、つながりの無い人だけ。 */
  const kinRows = () => page.evaluate(() => [...document.querySelectorAll(".sheet .sc-kin-pick [data-kin]")].map((e) => e.dataset.kin).join());
  await page.evaluate(() => KN.screens.social.setup("home-self")); await calm(page);
  const k0 = await kinRows();
  await page.click('.sheet [data-kin="試験の祖父"] .chip[data-id="father"]');
  await page.fill(".sheet .js-p", "試験の新母・試験の新人");
  const k1 = await kinRows();
  await page.click('.sheet [data-kin="試験の新母"] .chip[data-id="mother"]');
  await page.click(".sheet .js-next"); await calm(page);
  await page.evaluate(() => KN.ui.closeSheets()); await calm(page);
  const ks = await page.evaluate(() => { const P = KN.store.social.list("people"), by = (n) => P.find((p) => p.displayName === n), me = by("試験の父役").id;
    return ["試験の祖父", "試験の新母", "試験の新人"].map((n) => `${KN.social.kin(P, me, by(n).id) || "-"}:${(by(n).relations || []).length}`).join(); });
  await page.evaluate(() => KN.screens.social.setup("home-self")); await calm(page);
  const k2 = await kinRows();
  await page.keyboard.press("Escape"); await calm(page);
  t.check("実家の段：名前ごとに続柄（父・母・兄弟・姉妹）。選ばなくてもよく、結んだ人は次から出ない",
    k0.split(",").sort().join() === "試験の祖 母,試験の祖父" && k1.endsWith("試験の新母,試験の新人") && ks === "父:1,母:1,-:0" && k2.split(",").sort().join() === "試験の新人,試験の祖 母", JSON.stringify([k0, k1, ks, k2]));
  await page.evaluate(() => { const L = KN.store.social; for (const k of ["people", "households"]) for (const x of L.list(k)) L.remove(k, x.id); });
  await page.evaluate(() => { KN.app.showScreen("settings"); KN.screens.settings.goTo([{ id: "" }, { id: "social" }]); });
  await calm(page);
  await page.locator(".set-layer:last-child .set-row", { hasText: "家族の基本情報" }).click();
  await calm(page);
  t.check("設定の「家族の基本」：自分がまだいなければ一歩ずつの紙が開く", !!(await page.$(".sc-step")));
  await page.keyboard.press("Escape");
  await calm(page);
  }
});

part("贈り物", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* ---------- 計算（PLAN.md §5.2 のテストケース。Phase 3） ---------- */
  const c = await page.evaluate(() => {
    const V = KN.social, b = "2025-12-10";
    return {
      entry: [V.entryYear(b), V.entryYear("2026-04-01"), V.entryYear("2026-04-02")],
      cls: [V.classAge(b, 2027), V.classAge(b, 2029), V.classAge(b, 2025)],
      g753: [V.shichigosan(b, "female", "kazoe").map((x) => x.year), V.shichigosan(b, "female", "man").map((x) => x.year)],
      book: V.shichigosan(b, "male", "man")[0],
      hol: [V.mothersDay(2027), V.fathersDay(2027), V.keiroDay(2027)],
      mem: V.memorials("2025-03-10").filter((x) => [1, 3, 7].includes(x.nth)).map((x) => x.date),
      koki: [V.longevity("1961-05-05", "man"), V.longevity("1961-05-05", "kazoe")].map((a) => a.find((x) => x.name === "古希").year),
      eve: [V.ageOn("2020-04-02", "2026-03-31"), V.ageOn("2020-04-02", "2026-04-01"), V.ageOn("2020-04-02", "2026-04-02")],
      leap: [V.ageOn("2004-02-29", "2027-02-27"), V.ageOn("2004-02-29", "2027-02-28")],
      kz: V.kazoe(b, 2027),
      grade: [V.grade("2019-04-01", 2026), V.grade("2019-04-02", 2026)],
      text: [V.ageText({ birthDate: b }, "2026-02-10"), V.ageText({ birthDate: b }, "2027-03-01"), V.ageText({ birthDate: "2019-04-01" }, "2026-12-07"),
        V.schoolText({ birthDate: b }, "2027-04-01"), V.schoolText({ birthDate: "2019-04-01" }, "2026-12-07"),
        V.schoolText({ birthDate: "2010-04-02" }, "2026-12-07"), V.ageText({ birthMonthDay: "05-05" }, "2026-12-07"),
        V.monthDay({ birthMonthDay: "05-05" })],
    };
  });
  t.check("§5.2 入学年：2025-12-10→2032、04-01→2032、04-02→2033", c.entry.join(",") === "2032,2032,2033", c.entry.join(","));
  t.check("§5.2 クラス年齢：FY2027→1・FY2029→3・生まれた年度は外れ", c.cls.join(",") === "1,3,", c.cls.join(","));
  t.check("§5.2 七五三（女）：数え 2027・2031／満 2028・2032", c.g753[0].join(",") === "2027,2031" && c.g753[1].join(",") === "2028,2032",
    JSON.stringify(c.g753));
  t.check("七五三は 11-15、写真館は180日前から", c.book.date === "2028-11-15" && c.book.bookFrom === "2028-05-19", JSON.stringify(c.book));
  t.check("§5.2 2027年：母の日 05-09・父の日 06-20・敬老の日 09-20", c.hol.join(",") === "2027-05-09,2027-06-20,2027-09-20", c.hol.join(","));
  t.check("§5.2 命日 2025-03-10：一周忌 2026-03-10・三回忌 2027・七回忌 2031",
    c.mem.join(",") === "2026-03-10,2027-03-10,2031-03-10", c.mem.join(","));
  const leapMem = await page.evaluate(() => [KN.social.memorials("2024-02-29").filter((m) => [1, 3, 13].includes(m.nth)).map((m) => m.date).join(), KN.socialOps.nextMd("02-29", "2025-01-10")].join("|"));
  t.check("2/29 の命日：年忌も毎年の命日と同じ日に引く（平年は 2/28）", leapMem === "2025-02-28,2026-02-28,2036-02-29|2025-02-28", leapMem);
  t.check("§5.2 1961年生まれの古希：満 2031／数え 2030", c.koki.join(",") === "2031,2030", c.koki.join(","));
  t.check("満年齢は誕生日の前日に一つ加わる（2/29 生まれは平年の 2/28）",
    c.eve.join(",") === "5,6,6" && c.leap.join(",") === "22,23", c.eve.join(",") + " " + c.leap.join(","));
  const seen = await page.evaluate(() => { const a = (birthDate, on) => KN.social.ageText({ birthDate }, on); return [a("2020-04-02", "2026-04-01"), a("2020-04-02", "2026-04-02"), a("2004-02-29", "2027-02-27"), a("2004-02-29", "2027-02-28"), a("2026-12-08", "2026-12-08")].join(); });
  t.check("見せる歳は誕生日の当日に上がる（数え方は前日のまま。2/29 は平年の 2/28）", seen === "5歳,6歳,22歳,23歳,0か月", seen);
  t.check("数え年・学年の境目（04-01 生まれは一つ上）", c.kz === 3 && c.grade.join(",") === "2,1", `${c.kz} ${c.grade.join(",")}`);
  t.check("表示：2か月・1歳2か月・7歳・1歳児・小2・高1・年だけ分からない人は年齢なし",
    c.text.join(",") === "2か月,1歳2か月,7歳,1歳児,小2,高1,,05-05", c.text.join(","));

  /* ---------- 呼び方・別名（架空の家族） ---------- */
  const k = await page.evaluate(() => {
    const V = KN.social, P = [];
    const add = (id, o) => { P.push({ id, displayName: id, aliases: [], roles: [], relations: [], ...o }); };
    add("me", { roles: ["self"], sex: "male", birthDate: "1990-05-01", relations: [{ toPersonId: "myMom", kind: "parent" }] });
    add("wife", { roles: ["spouse"], sex: "female", birthDate: "1991-06-01", relations: [{ toPersonId: "wDad", kind: "parent" }] });
    add("kid", { roles: ["child"], sex: "female", birthDate: "2025-12-10" });
    add("myMom", { sex: "female" });
    add("wDad", { sex: "male" });
    add("wSis", { sex: "female", birthDate: "1995-01-01", relations: [{ toPersonId: "wife", kind: "sibling" }] });
    add("wSisKid", { sex: "male", relations: [{ toPersonId: "wSis", kind: "parent" }] });
    add("momSis", { sex: "female", relations: [{ toPersonId: "myMom", kind: "sibling" }] });
    add("gone", { deletedAt: "2026-01-01", relations: [{ toPersonId: "kid", kind: "child" }] });
    const kin = (v, t) => V.kin(P, v, t);
    P.push({ id: "ms", displayName: "佐藤 恵", kana: "さとう めぐみ", aliases: ["ゆうくんママ"], roles: [], relations: [] });
    const find = (q) => V.findPeople(P, q).map((x) => x.person.id + (x.hit ? ":" + x.hit : "")).join(",");
    return {
      kid: ["me", "wife", "myMom", "wDad", "wSis", "wSisKid", "momSis"].map((t) => kin("kid", t)),
      me: ["wife", "kid", "myMom", "wDad", "wSis", "wSisKid", "momSis", "gone"].map((t) => kin("me", t)),
      wife: ["myMom", "wSis", "wSisKid"].map((t) => kin("wife", t)),
      views: V.views(P, "myMom"),
      find: [find("ゆうくん"), find("サトウ"), find("佐藤さん"), find("めぐ"), find("")],
    };
  });
  t.check("子どもから見た呼び方：お父さん・お母さん・おばあちゃん・おじいちゃん・おばさん・いとこ・つなぎ",
    k.kid.join(",") === "お父さん,お母さん,おばあちゃん,おじいちゃん,おばさん,いとこ,お父さんのおば", k.kid.join(","));
  t.check("自分から：妻・娘・母・義父・義妹・甥・おば（消した人は出ない）",
    k.me.join(",") === "妻,娘,母,義父,義妹,甥,おば,", k.me.join(","));
  t.check("妻から：義母・妹・甥", k.wife.join(",") === "義母,妹,甥", k.wife.join(","));
  t.check("人の詳細の呼び方：自分・妻・子の三行",
    JSON.stringify(k.views) === JSON.stringify([{ viewerIds: ["me"], term: "母" }, { viewerIds: ["wife"], term: "義母" },
      { viewerIds: ["kid"], term: "おばあちゃん", kid: true }]), JSON.stringify(k.views));
  t.check("別名・ふりがな（カタカナでも）・さん付けの名前で探せる",
    k.find.join("|") === "ms:ゆうくんママ|ms|ms|ms|", k.find.join("|"));

  /* ---------- 贈答：一覧・絞り込み・紙（Phase 4 の区切り2） ---------- */
  const pd = await page.evaluate(() => {
    const V = KN.social, d = (s) => JSON.stringify(V.parseDay(s, "2026-12-08"));
    return [d("12/24"), d("2025年3月4日"), d("20261224"), d(""), d("2/30"), d("あした"), d("２０２６／１２／２４")];
  });
  t.check("日の読み：年なしは今年・年つき・空は日なし・読めないは null",
    pd.join("|") === '{"date":"2026-12-24"}|{"date":"2025-03-04"}|{"date":"2026-12-24"}|{"date":null}|null|null|{"date":"2026-12-24"}', pd.join("|"));

  const chipOf = (host, sel) => pickOne(page, host, sel);
  /* ---------- 記録の面の贈り物・贈り物の紙 ---------- */
  await page.evaluate(() => { KN.store.reset(); KN.app.showScreen("social"); KN.screens.social.toFace("log"); });
  await calm(page);
  t.check("記録：空なら絵と一言", await page.evaluate(() => document.querySelector("#screen-social .sc-sheet .empty-title")?.textContent.trim() === "記録はありません"));
  await page.evaluate(() => {
    const L = KN.store.social, h = L.add("households", { name: "試験の実家", region: "関東", owner: "both" });
    L.add("people", { displayName: "試験の母", householdId: h.id });
    L.add("people", { displayName: "試験の友", householdId: null });
  });
  await addBy(page, "", "given");
  const g0 = await page.evaluate(() => ({ dir: document.querySelector('.sheet .js-dir .chip[aria-pressed="true"]').textContent.trim(), dirs: [...document.querySelectorAll(".sheet .js-dir .chip")].map((b) => b.textContent.trim()).join(), date: document.querySelector(".sheet .js-date").value === KN.util.todayKey() }));
  t.check("贈り物の紙：もらった・あげた・渡す物・候補。＋の「あげた」から開くと あげた・今日", g0.dirs === "もらった,あげた,渡す予定,候補" && g0.dir === "あげた" && g0.date, JSON.stringify(g0));
  await page.fill(".sheet .sc-form .js-item", "絵本");
  await setWhen(page, ".sheet .js-date", "2026-12-03");
  await page.fill(".sheet .sc-form .js-amount", "3,000円");
  await chipOf('.sheet .sc-form .js-who', 'button:has-text("試験の母")');
  await chipOf('.sheet .sc-form .js-occ', '[data-id="誕生日"]');
  await page.click('.sheet .sc-more summary');
  await page.click('.sheet .sc-form .js-wallet .chip[data-id="self"]');
  await save(page);
  const g1 = await page.evaluate(() => {
    const g = KN.store.social.list("gifts")[0], hs = KN.store.social.list("households")[0], q = (s) => document.querySelector("#screen-social .sc-log-mon " + s);
    return { g: g && [g.direction, g.date, g.amount, g.occasion, g.wallet, g.nameOn, g.personIds.length, g.householdId === hs.id, g.item].join(), face: !!q(".sc-row .sc-face"), mon: q(".sc-wk-h")?.textContent.replace(/\s+/g, ""), end: q(".sc-row .sc-end")?.textContent,
      seg: [...document.querySelectorAll("#screen-social .sc-log > .seg .seg-btn")].map((b) => b.textContent).join("|") };
  });
  g1.rows = (await rowsIn(page, ".sc-log")).join("／");
  t.check("贈り物を足す：日・金額・きっかけ・財布、相手の家が家に", g1.g === "given,2026-12-03,3000,誕生日,self,couple,1,true,絵本", JSON.stringify(g1));
  t.check("記録の面：すべて｜会った｜もらった｜あげた、月の見出し（今月・いまの並び）の下に 顔・品・一語とだれ・右に額と日",
    g1.seg === "すべて|会った|もらった|あげた" && g1.mon === "12月今月新しい順絞り込み" && g1.face && g1.rows === "2026-12-03>絵本|あげた 試験の母・誕生日|" && g1.end === "¥3,000", JSON.stringify(g1));
  await page.evaluate(() => KN.store.social.add("gifts", { direction: "received", date: "2025-05-01", item: "ベビー服", occasion: "出産", personIds: [] }));
  await calm(page);
  const seg = async (id) => { await page.click(`#screen-social .sc-log .seg-btn[data-id="${id}"]`); await calm(page); return (await rowsIn(page, ".sc-log")).map((x) => x.replace(/^[^>]*>/, "").split("|")[0]).join(); };
  const s1 = [await seg("received"), await page.evaluate(() => !!document.querySelector("#screen-social .sc-log .js-total")), await seg("meet"), await seg("all")];
  t.check("見方で絞る：もらった（合計の口つき）・会ったは無ければ「見つかりませんでした」", s1.join("|") === "ベビー服|true||絵本,ベビー服", s1.join("|"));
  await page.click("#screen-social .sc-log .sc-filter-btn"); await calm(page);
  const only = async (id) => { await page.click(`.sheet .sc-filter :is(.chip, .sc-occ)[data-id="${id}"]`); const r = (await rowsIn(page, ".sc-log")).map((x) => x.replace(/^[^>]*>/, "").split("|")[0]).join(); return r || (await page.textContent("#screen-social .sc-log .sc-none")).trim(); };
  const f1 = [await page.textContent(".sheet .js-ok"), await only("誕生日")]; await only("誕生日"); f1.push(await only("2025"), await page.textContent(".sheet .js-ok")); await page.click(".sheet .js-ok"); await calm(page);
  const tag = () => page.evaluate(() => { const on = document.querySelector("#screen-social .sc-log .sc-on"); return on.hidden ? "" : on.textContent.replace(/\s+/g, " ").trim(); });
  f1.push(await tag()); await page.click('#screen-social .sc-log .seg-btn[data-id="given"]'); await calm(page); f1.push(await page.textContent("#screen-social .sc-log .sc-none"));
  await page.click('#screen-social .sc-log .sc-on [data-f="year"]'); await calm(page); f1.push((await rowsIn(page, ".sc-log")).map((x) => x.replace(/^[^>]*>/, "").split("|")[0]).join(), await tag());
  t.check("絞り込みの紙：きっかけ・年で後ろの一覧と「◯件を表示」が替わる。効いている条件は札に出て、見方と重なり、× で外れる", f1.map((x) => x.trim()).join("|") === "2件を表示|絵本|ベビー服|1件を表示|2025年1件|見つかりませんでした|絵本|", f1.join("|"));
  await seg("all");
  await page.click("#screen-social .sc-log .sc-row-hit"); await calm(page);
  await page.fill(".sheet .sc-form .js-item", "絵本セット"); await save(page);
  const g5 = await page.evaluate(() => KN.store.social.list("gifts").map((g) => g.item).sort().join("|"));
  t.check("贈り物を直す：品が変わる・件数はそのまま", g5 === "ベビー服|絵本セット" || g5 === "絵本セット|ベビー服", g5);
  /* 渡す物は「これから」に、候補はリストの「贈り物の候補」に。記録の面には出ない。 */
  const g8 = await page.evaluate(async () => {
    const L = KN.store.social, P = L.list("people"), m = P.find((p) => p.displayName === "試験の母"), h = L.add("households", { name: "試験の高橋家" });
    const a = L.add("people", { displayName: "試験の父", householdId: h.id }), b = L.add("people", { displayName: "試験の叔母", householdId: h.id });
    L.add("gifts", { direction: "planned", date: "2026-12-20", item: "予定の品", occasion: "クリスマス", personIds: [m.id] });
    L.add("gifts", { direction: "planned", item: "日なしの品", occasion: "その他", personIds: [m.id] });
    L.add("gifts", { direction: "idea", item: "思いつき", occasion: "その他", personIds: [m.id] });
    L.add("gifts", { direction: "given", date: "2026-12-04", item: "二人へ", occasion: "お歳暮", personIds: [a.id, b.id], householdId: h.id });
    L.update("people", m.id, { wishes: [{ text: "膝掛け", url: "https://example.com/a", addedAt: "2026-01-01", done: false }] });
    await window.__quiet();
    return null;
  });
  const lg = (await rowsIn(page, ".sc-log")).join("／");
  await goFace(page, "home");
  const hp = (await rowsIn(page, ".sc-plans")).filter((x) => /品/.test(x)).join("／");
  await goFace(page, "ideas");
  const id8 = (await rowsIn(page, ".sc-ideas")).join("／");
  t.check("渡す物は「これから」（日なしは後ろ）、候補とほしい物は「贈り物の候補」に人ごと、同じ家の二人なら家の名",
    !/予定の品|日なしの品|思いつき/.test(lg) && lg.includes("2026-12-04>二人へ|あげた 試験の高橋家・お歳暮|") && hp === "2026-12-20>予定の品|試験の母へ・クリスマス|／日なしの品|試験の母へ|" && id8 === "思いつき|候補|／膝掛け|ほしい物|" && g8 === null, JSON.stringify({ lg, hp, id8 }));
  await page.click('#screen-social .sc-ideas .sc-row:has-text("膝掛け") .sc-row-hit'); await calm(page);
  const wi = await page.evaluate(() => [document.querySelector('.sheet .js-dir .chip[aria-pressed="true"]').textContent.trim(), document.querySelector(".sheet .js-item").value, document.querySelector(".sheet .js-url").value].join("|"));
  await leave(page);
  t.check("ほしい物を押すと、その品（URL も）で「渡す物」の紙", wi === "渡す予定|膝掛け|https://example.com/a", wi);

  /* ---------- ひとこと → 贈答（Phase 4 の区切り3） ---------- */
  const pg = await page.evaluate(() => {
    const V = KN.social, today = "2026-12-08";
    const people = [
      { id: "ta", displayName: "山田 太郎", kana: "やまだ たろう", aliases: [], roles: [] },
      { id: "ha", displayName: "山田 花子", kana: "やまだ はなこ", aliases: [], roles: [] },
      { id: "sa", displayName: "佐藤 恵", kana: "さとう めぐみ", aliases: ["ゆうくんママ"], birthMonthDay: "03-05", roles: [] },
    ];
    const households = [{ id: "h1", name: "実家" }];
    const run = (text, tag) => { const r = V.parseGift(text, { people, households, today, tag }); return { ok: r.ok, dir: r.direction, date: r.rec.date,
      who: r.personIds.join(","), house: r.householdId, item: r.item, occ: r.occasion, amt: r.amount, guessed: r.guessed,
      unknown: r.unknown.join(","), amb: r.ambiguous.join(",") }; };
    return {
      a: run("12/24 佐藤さん 絵本", "あげた"),
      b: run("出産祝い 山田花子さんからベビー服 5,000円", "もらった"),
      c: run("山田さんに本", "あげた"),
      d: run("田中さんに本 誕生日", "あげた"),
      e: run("昨日 佐藤さんにお土産をあげた"),
      f: run("3/5 ゆうくんママ 本", "あげた"),
      g: run("実家にお歳暮をあげる"),
      h: run("絵本を山田太郎さんに 1万円 クリスマス", "あげた"),
      i: run("12/24 絵本", "あげた"),
      j: run("ただのメモ", "メモ"),
      k: [run("1/10 佐藤さんに絵本を贈る"), run("12/24 佐藤さんに絵本を贈る"), run("1/10 佐藤さんに絵本を贈った")].map((x) => `${x.dir}:${x.date}`).join("|"),
    };
  });
  t.check("解析：12/24 佐藤さん 絵本 → 向き・日・相手・品、行事はクリスマスと推定",
    pg.a.ok && pg.a.dir === "given" && pg.a.date === "2026-12-24" && pg.a.who === "sa" && pg.a.item === "絵本" && pg.a.occ === "クリスマス" && pg.a.guessed, JSON.stringify(pg.a));
  t.check("解析：出産祝い・山田花子さんから・金額 → もらった・出産・5000・品はベビー服（日は今日）",
    pg.b.ok && pg.b.dir === "received" && pg.b.who === "ha" && pg.b.item === "ベビー服" && pg.b.occ === "出産" && pg.b.amt === 5000 && pg.b.date === "2026-12-08", JSON.stringify(pg.b));
  t.check("解析：同じ名字が二人なら決めない（受信箱へ）", !pg.c.ok && pg.c.amb === "山田", JSON.stringify(pg.c));
  t.check("解析：登録の無い名前は作らない（受信箱へ）", !pg.d.ok && pg.d.unknown === "田中", JSON.stringify(pg.d));
  t.check("解析：札なしでも「あげた」で向きが決まり、お土産が品になる（昨日）",
    pg.e.ok && pg.e.dir === "given" && pg.e.date === "2026-12-07" && pg.e.item === "お土産" && pg.e.occ === "お土産", JSON.stringify(pg.e));
  t.check("解析：別名で相手が決まり、相手の誕生日の日なら誕生日と推す", pg.f.ok && pg.f.who === "sa" && pg.f.occ === "誕生日" && pg.f.guessed && pg.f.date === "2026-03-05", JSON.stringify(pg.f));
  t.check("解析：家の名前で相手が決まり、あげるは予定", pg.g.ok && pg.g.dir === "planned" && pg.g.house === "h1" && pg.g.item === "お歳暮" && pg.g.date === null, JSON.stringify(pg.g));
  const ny = await page.evaluate(() => {
    const V = KN.social, p = (x) => V.parseGift(x, { people: [], households: [{ id: "h1", name: "実家" }], today: "2026-12-25" });
    return [p("実家にお年賀をあげる").occasion, p("実家にお年始の菓子をあげる").occasion, String(p("実家に年賀状を出す").occasion === "お年賀"),
      V.NOSHI_GIVE["お年賀"], V.RETURN_RULES.find((r) => r.occasion === "お年賀")?.policy].join("|");
  });
  t.check("お年賀：読める・年賀状は別・のしとお返しの目安がある", ny === "お年賀|お年賀|false|御年賀・紅白蝶結び|notRequired", ny);
  t.check("解析：年の無い日は、これから渡す物なら来る側の年・済んだことなら過ぎた側", pg.k === "planned:2027-01-10|planned:2026-12-24|given:2026-01-10", pg.k);
  t.check("解析：語順が逆でも読める（品を 名前さんに 1万円）", pg.h.ok && pg.h.who === "ta" && pg.h.item === "絵本" && pg.h.amt === 10000, JSON.stringify(pg.h));
  t.check("解析：相手が無ければ受信箱へ・ただのメモは贈答にならない", !pg.i.ok && !pg.j.ok && !pg.j.dir, JSON.stringify([pg.i, pg.j]));

  /* ひとこと → 贈り物・会った・予定・ほしい物・メモ（画面） */
  await page.evaluate(() => {
    KN.store.reset(); KN.app.showScreen("social"); KN.screens.social.toFace("home");
    KN.store.social.add("people", { displayName: "試験の佐藤", kana: "しけんのさとう" });
  });
  await calm(page);
  const now = () => page.evaluate(() => { const L = KN.store.social; return { g: L.list("gifts").map((g) => `${g.item}:${g.occasion}:${g.direction}:${g.date}`).join("|"), i: L.list("interactions").map((x) => `${x.summary}:${x.date}:${!!x.planned}`).join("|"),
    w: L.list("people").flatMap((p) => p.wishes || []).map((w) => w.text).join("|"), m: L.list("inbox").map((x) => x.text).join("|") }; });
  const say = async (text) => { await addBy(page, text); return { ...(await now()), toast: await page.evaluate(() => [...document.querySelectorAll(".toast")].pop().textContent.trim()) }; };
  const q1 = await say("12/3 試験の佐藤さんに クリスマスの絵本をあげた");
  await press(page, "編集");
  const q1s = await page.evaluate(() => (document.querySelector(".sheet .js-item") || {}).value);
  await leave(page);
  await page.evaluate(() => KN.store.social.list("gifts").forEach((g) => KN.store.social.remove("gifts", g.id)));
  const q2 = await say("昨日 試験の佐藤さんと会った 公園"), q3 = await say("12/20 試験の佐藤さんと会う ランチ"), q4 = await say("試験の佐藤さん 靴がほしい"), q5 = await say("知らない人と会った");
  t.check("ひとこと：読めたところへ入る（贈り物・会った・予定・ほしい物）。一言の「直す」でその紙", /絵本:クリスマス:given:2026-12-03/.test(q1.g) && /贈り物に追加しました/.test(q1.toast) && /絵本/.test(q1s)
    && /公園:2026-12-07:false/.test(q2.i) && /記録に追加しました/.test(q2.toast) && /ランチ:2026-12-20:false/.test(q3.i) && /予定に追加しました/.test(q3.toast) && q4.w === "靴" && /ほしい物に追加しました/.test(q4.toast), JSON.stringify([q1, q1s, q2, q3, q4]));
  t.check("ひとこと：登録の無い名前は作らず、メモへ", q5.m === "知らない人と会った" && /メモに追加しました/.test(q5.toast), JSON.stringify(q5));
  await press(page, "元に戻す");
  t.check("ひとこと：「元に戻す」で外れる", (await now()).m === "");
  /* 用事の形は やること、日のある名は 予定（時刻も）、きっかけの無い「あげた」は その他、「◯◯から＋行事」は もらった、誕生日はその人へ。様子は メモのまま。 */
  await page.evaluate(() => { const L = KN.store.social; ["gifts", "interactions", "inbox", "suggestions"].forEach((k) => L.list(k).forEach((x) => L.remove(k, x.id))); L.add("people", { displayName: "試験のちび", roles: ["child"] }); });
  await calm(page);
  for (const x of ["試験の佐藤さんに本を返す", "試験の佐藤さんにみかんをあげた", "試験の佐藤からお歳暮 ハム", "説明会 12/28 10時", "12月29日に試験の佐藤と会う", "試験の佐藤さんの誕生日 3/4", "試験のちびに薬をあげた", "試験のちびが泣いている"]) await say(x);
  const q6 = await page.evaluate(() => { const L = KN.store.social, who = (i) => ((L.get("people", i) || {}).displayName || "").slice(3); return {
    todo: KN.store.get().todos.filter((x) => x.social).map((x) => `${x.title}:${who((x.social.personIds || [])[0])}`).join("|"), g: L.list("gifts").map((x) => `${x.item}:${x.direction}:${x.occasion}`).sort().join("|"),
    i: L.list("interactions").map((x) => `${x.summary}:${x.date.slice(5)}:${x.time || ""}:${x.personIds.map(who)}`).join("|"), b: L.list("people").map((p) => p.birthMonthDay || "").join(""), m: L.list("inbox").map((x) => x.text.slice(3)).join("|") }; });
  t.check("ひとこと：用事は やること・日のある名は 予定・あげたは その他・からは もらった・誕生日はその人へ・様子と薬は メモ",
    q6.todo === "試験の佐藤さんに本を返す:佐藤" && q6.g === "みかん:given:その他|ハム:received:お歳暮" && q6.i === "説明会:12-28:10:00:|:12-29::佐藤" && q6.b === "03-04" && q6.m === "ちびに薬をあげた|ちびが泣いている", JSON.stringify(q6));
  await page.evaluate(() => { const L = KN.store.social; ["gifts", "interactions", "inbox", "suggestions"].forEach((k) => L.list(k).forEach((x) => L.remove(k, x.id))); L.list("people").forEach((p) => (/ちび/.test(p.displayName) ? L.remove("people", p.id) : L.update("people", p.id, { birthMonthDay: null }))); }); await calm(page);
  /* 札を押すと、字を読めたところまで入れて本物の紙が開く。 */
  await addBy(page, "試験の佐藤さんに ベビー服 5000円 出産", "given");
  const pre = await page.evaluate(() => ({ item: document.querySelector(".sheet .js-item").value, amount: document.querySelector(".sheet .js-amount").value, dir: document.querySelector('.sheet .js-dir .chip[aria-pressed="true"]')?.dataset.id,
    occ: document.querySelector('.sheet .js-occ [aria-pressed="true"]')?.dataset.id, who: [...document.querySelectorAll('.sheet .js-who [aria-pressed="true"] > span:not(.sc-face)')].map((b) => b.textContent.trim()).join(",") }));
  await leave(page);
  t.check("＋の「あげた」：字から 品・金額・きっかけ・相手 が入った紙", pre.item === "ベビー服" && pre.amount === "5,000" && pre.dir === "given" && pre.occ === "出産" && pre.who === "試験の佐藤", JSON.stringify(pre));

  /* ---------- お礼・お返し：自動フォローとボード（Phase 4 の区切り4） ---------- */
  const fo = await page.evaluate(() => {
    const V = KN.social, ppl = [{ id: "dead", displayName: "故人", deathDate: "2026-12-05" }];
    const f = (g, p) => { const r = V.followOf(g, { people: p || [] }); return [r.thanksDue, r.returnPolicy, r.returnDue, r.lo, r.hi, r.noshi].join("|"); };
    const st = (g) => V.stageOf(g) + ">" + ((V.nextStep(g) || {}).label || "");
    return {
      a: f({ occasion: "出産", date: "2026-12-01", amount: 10000 }),
      b: f({ occasion: "結婚", date: "2026-12-01", amount: 30000 }),
      c: f({ occasion: "お歳暮", date: "2026-12-01" }),
      d: f({ occasion: "香典", date: "2026-12-10", personIds: [], amount: 5000 }, ppl),
      e: f({ occasion: "香典", date: "2026-12-10" }),
      f: f({ occasion: "その他", date: "2026-12-01" }),
      s: [{ direction: "received" }, { direction: "received", thanks: "done", returnPolicy: "required" },
        { direction: "received", thanks: "done", returnPolicy: "required", returnStage: "considering" },
        { direction: "received", thanks: "done", returnPolicy: "required", returnStage: "arranged" },
        { direction: "received", thanks: "done", returnPolicy: "required", returnStage: "done" },
        { direction: "received", thanks: "done", returnPolicy: "notRequired" }, { direction: "given" }].map(st),
    };
  });
  t.check("自動フォロー：出産は3日後にお礼・お返しは必要で30日後・目安は1/3〜1/2・のし",
    fo.a === "2026-12-04|required|2026-12-31|3300|5000|内祝・紅白蝶結び", fo.a);
  t.check("自動フォロー：結婚は半返し（目安は一つ）・お歳暮は不要で期限なし",
    fo.b === "2026-12-04|required|2026-12-31|15000|15000|内祝・紅白結び切り" && fo.c === "2026-12-04|notRequired||||", fo.b + " / " + fo.c);
  t.check("自動フォロー：香典の返礼は命日から四十九日のあと（命日が分からなければ期限なし）",
    fo.d.startsWith("2026-12-13|required|2027-01-23|1700|2500") && fo.e.startsWith("2026-12-13|required||"), fo.d + " / " + fo.e);
  t.check("自動フォロー：知らない行事は未定", fo.f.startsWith("2026-12-04|undecided|"), fo.f);
  t.check("段：未お礼→お礼済→お返し検討→手配済→完了、不要ならお礼で完了、あげたは段なし",
    fo.s.join(",") === "thanks>お礼した,thanked>お返しを考える,consider>手配した,arranged>済んだ,done>,done>,null>", fo.s.join(","));

  await page.evaluate(() => {
    KN.store.reset(); KN.app.showScreen("social"); KN.screens.social.toFace("home");
    KN.store.social.add("people", { displayName: "試験の佐藤", kana: "しけんのさとう" });
  });
  await calm(page);
  await addBy(page, "12/1 試験の佐藤さんから 出産祝い ベビー服 10000円 もらった");
  const rc = await page.evaluate(() => { const g = KN.store.social.list("gifts")[0]; return g && [g.direction, g.date, g.thanks, g.thanksDue, g.returnPolicy, g.returnDue].join(); });
  t.check("もらったを入れると、お礼の期限（3日後）・お返しは必要・期限（30日後）が自動で付く", rc === "received,2026-12-01,none,2026-12-04,required,2026-12-31", rc);
  const stage = () => page.evaluate(() => KN.social.stageOf(KN.store.social.list("gifts")[0])), todo = async () => (await rowsIn(page, ".sc-todo")).join("／");
  const th = [await todo()];
  await tick(page, "#screen-social .sc-todo .sc-row .check"); th.push(await stage(), await acts(page));
  await press(page, "元に戻す"); th.push(await stage());
  await tick(page, "#screen-social .sc-todo .sc-row .check"); await press(page, "記録する");
  th.push(await page.evaluate(() => document.querySelector(".sheet .sheet-title").textContent + ":" + !document.querySelector(".sheet .js-tnote-f").hidden));
  await page.click(".sheet .js-close"); await calm(page);
  t.check("やること：お礼は期限つきの一行。丸で済・「元に戻す」と「書く」（お礼にしたことを残す紙）", th[0] === "お礼（出産）|試験の佐藤|12/4まで／お返し（出産）|試験の佐藤|12/31まで" && th.slice(1).join() === "thanked,元に戻す+記録する,thanks,ベビー服:true", JSON.stringify(th));
  const re = [await todo()];
  await tick(page, '#screen-social .sc-todo .sc-row:has-text("お返し") .check'); re.push(await stage(), await todo());
  await press(page, "元に戻す"); re.push(await stage());
  t.check("お返しも期限つきの一行（お礼が済めば残るのはこれだけ）。丸で済み、「元に戻す」で戻る", /^お返し（出産）\|試験の佐藤\|12\/31まで$/.test(re[0]) && re[1] === "done" && re[2] === "" && re[3] !== "done", JSON.stringify(re));
  await page.evaluate(() => KN.store.social.update("gifts", KN.store.social.list("gifts")[0].id, { returnStage: "arranged" }));
  await calm(page);
  await page.evaluate(() => KN.screens.social.giftSheet(KN.store.social.list("gifts")[0].id));
  await calm(page);
  const sh = await page.evaluate(() => ({ recv: !document.querySelector(".sheet .js-recv").hidden, pol: document.querySelector('.sheet .js-rpol .chip[aria-pressed="true"]')?.dataset.id,
    hint: document.querySelector(".sheet .js-hint")?.textContent, due: document.querySelector(".sheet .js-rdue").value }));
  t.check("贈答の紙：もらったには お礼・お返し・期限・目安とのし", sh.recv && sh.pol === "required" && /目安 ¥3,300〜5,000/.test(sh.hint) && /内祝/.test(sh.hint) && !!sh.due, JSON.stringify(sh));
  /* 済んだら中身を書ける：お礼にしたこと（済みのとき）・お返しの段と、手配済・済んだなら したもの と金額。名義は向きで言い分け、もらった物に財布は出ない。 */
  const way = await page.evaluate(() => { const q = (x) => document.querySelector(".sheet " + x);
    return { stage: q('.js-rstage .chip[aria-pressed="true"]')?.textContent.trim(), note: !q(".js-tnote-f").hidden, item: !q(".js-ritem-f").hidden,
      wallet: q(".js-wallet-f").hidden, lab: q(".js-nameon-l").textContent, thx: [...document.querySelectorAll(".sheet .js-thanks .chip")].map((b) => b.textContent.trim()).join() }; });
  await page.fill(".sheet .js-tnote", "電話");
  await page.fill(".sheet .js-ritem", "試験のお返し");
  await page.fill(".sheet .js-ramount", "2,000円");
  await page.click('.sheet .js-rstage .chip:text-is("完了")');
  await page.click(".sheet .js-ok");
  await calm(page);
  const wrote = await page.evaluate(() => { const g = KN.store.social.list("gifts")[0]; return [g.thanksNote, g.returnItem, g.returnAmount, g.returnStage, KN.social.stageOf(g)].join(); });
  t.check("贈答の紙：お礼は 未完了・完了・不要。完了で「お礼の内容」、お返しの段と お返しの品・金額。名義は「だれ宛て」、財布は出ない",
    way.stage === "手配済み" && way.note && way.item && way.wallet && way.lab === "だれ宛て" && way.thx === "未完了,完了,不要" && wrote === "電話,試験のお返し,2000,done,done",
    JSON.stringify({ way, wrote }));
  await page.evaluate(() => KN.screens.social.giftSheet(KN.store.social.list("gifts")[0].id));
  await calm(page);
  await page.click('.sheet .js-thanks .chip[data-id="skip"]');
  const skipNote = await page.evaluate(() => document.querySelector(".sheet .js-tnote-f").hidden);
  await page.click('.sheet .js-rstage .chip:has-text("検討中")');
  await page.click(".sheet .js-ok");
  await calm(page);
  const skip = await page.evaluate(() => { const g = KN.store.social.list("gifts")[0]; return [g.thanks, g.thanksNote, KN.social.stageOf(g), KN.social.thanked(g)].join(); });
  t.check("お礼「不要」：お礼の段を抜ける（完了と同じ）。書いた「お礼の内容」は消さない", skipNote && skip === "skip,電話,consider,true", skip);
  await page.evaluate(() => KN.screens.social.giftSheet(KN.store.social.list("gifts")[0].id));
  await calm(page);
  await page.click('.sheet .js-rpol .chip[data-id="notRequired"]');
  await page.click(".sheet .js-ok");
  await calm(page);
  t.check("お返しを不要にすると、お礼が済んでいるので完了になる", await page.evaluate(() => { const g = KN.store.social.list("gifts")[0]; return g.returnPolicy === "notRequired" && g.returnDue === null && KN.social.stageOf(g) === "done"; }));

  /* ---------- 同じ会を続けて入れる・同じ日に同じ相手のお礼は一行（12月21日） ---------- */
  await page.evaluate(() => { KN.store.reset(); KN.app.showScreen("social"); KN.screens.social.toFace("log");
    KN.store.social.add("people", { displayName: "試験の甲" }); KN.store.social.add("people", { displayName: "試験の乙" }); });
  await calm(page);
  await page.evaluate(() => KN.screens.social.giftSheet(null, { direction: "received", occasion: "初誕生" }));
  await calm(page);
  const chain = [];
  for (const [who, item, last] of [["試験の甲", "試験の積み木"], ["試験の甲", "試験の服"], ["試験の乙", "試験の本", true]]) {
    chain.push(await page.evaluate(() => { const q = (x) => document.querySelector(".sheet " + x);
      return [q('.js-dir .chip[aria-pressed="true"]')?.dataset.id, q('.js-occ [aria-pressed="true"]')?.textContent.trim(), q(".js-date").value === KN.util.todayKey(),
        document.querySelectorAll('.sheet .js-who [aria-pressed="true"]').length, q(".js-item").value, !!q(".js-again")].join(); }));
    await page.click(`.sheet .js-who button:has-text("${who}")`);
    await page.fill(".sheet .js-item", item);
    await page.click(last ? ".sheet .js-ok" : ".sheet .js-again");
    await calm(page);
  }
  const cg = await page.evaluate(() => ({ n: KN.store.social.list("gifts").length, open: !!document.querySelector(".sheet .sc-form"),
    edit: (KN.screens.social.giftSheet(KN.store.social.list("gifts")[0].id), !!document.querySelector(".sheet .js-again")) }));
  await page.click(".sheet .js-close");
  await calm(page);
  t.check("続けて：保存して次の紙。向き・行事・日はそのまま、相手と品は空。直す紙には出さない",
    chain.every((c) => c === "received,初誕生,true,0,,true") && cg.n === 3 && !cg.open && !cg.edit, JSON.stringify({ chain, cg }));
  await goFace(page, "home");
  const tb = await rowsIn(page, ".sc-todo");
  t.check("やること：同じ会のお礼は一行（相手を並べる）、同じ日に同じ相手からの物は一つに数える", tb.length === 1 && /^お礼（初誕生）\|試験の(甲・試験の乙|乙・試験の甲)\|/.test(tb[0]), JSON.stringify(tb));
  await page.click("#screen-social .sc-todo .sc-row-hit"); await calm(page);
  const bs = await page.evaluate(() => [...document.querySelectorAll(".sheet .sc-plan .sc-row, .sheet .sc-rows .sc-row")].map((r) => r.querySelector(".sc-row-text").textContent.trim() + (r.querySelector(".check") ? "+丸" : "")).join());
  await page.click(".sheet .js-close"); await calm(page);
  t.check("その一行を押すと、相手ごとの行（一つずつ済ませる丸）", /^試験の(甲|乙)\+丸,試験の(甲|乙)\+丸$/.test(bs), bs);
  await tick(page, "#screen-social .sc-todo .sc-row .check");
  const tdone = await page.evaluate(() => KN.store.social.list("gifts").map((g) => `${g.item}:${g.thanks}`).sort().join());
  await press(page, "元に戻す");
  const tback = await page.evaluate(() => KN.store.social.list("gifts").map((g) => g.thanks).join());
  t.check("丸で会ぜんぶのお礼を済に、元に戻すでみな戻る", tdone === "試験の服:done,試験の本:done,試験の積み木:done" && tback === "none,none,none", `${tdone}／${tback}`);
  const rs = await page.evaluate(() => { const S = KN.screens.social, gs = KN.socialRules.suggestionsOf(S.ruleCtx(), KN.util.todayKey(), { all: true }).filter((s) => s.giftId);
    const two = gs.find((s) => (s.giftIds || []).length === 2);
    if (two) S.react(two, "done", true);
    const done = KN.store.social.list("gifts").map((g) => `${g.item}:${g.thanks}`).sort().join();
    return { n: gs.length, why: two && two.why.join("・"), done }; });
  t.check("お礼の知らせも同じ日・同じ相手で一つ（品を並べる）。済で二件とも進む", rs.n === 2 && rs.why === "試験の積み木・試験の服" && rs.done === "試験の服:done,試験の本:none,試験の積み木:done", JSON.stringify(rs));

  /* ---------- 贈る前チェック・相場表・ほしい物（Phase 4 の区切り5） ---------- */
  const ids = await page.evaluate(() => {
    KN.store.reset(); KN.app.showScreen("social"); KN.screens.social.toFace("log");
    const L = KN.store.social, V = KN.social;
    const h = L.add("households", { name: "試験の実家", region: "関東", owner: "both", customs: [{ scope: "household", key: "お歳暮", value: "やらない" }] });
    const mom = L.add("people", { displayName: "試験の母", sex: "female", householdId: h.id, likes: ["和菓子"], dislikes: ["甘い洋菓子"],
      wishes: [{ text: "膝掛け", url: "https://example.com/a", addedAt: "2026-01-01", done: false }] });
    const me = L.add("people", { displayName: "試験の自分", roles: ["self"], birthDate: "1990-05-01", relations: [{ toPersonId: mom.id, kind: "parent" }] });
    L.add("gifts", { direction: "given", date: "2025-12-24", item: "和菓子の詰め合わせ", occasion: "誕生日", amount: 3000, personIds: [mom.id] });
    L.add("customs", { scope: "global", key: V.rateKey("誕生日", "母"), value: "5000" });
    return { h: h.id, mom: mom.id, me: me.id };
  });
  const ck5 = await page.evaluate((ids) => {
    const V = KN.social, S = KN.store.social;
    const ctx = { people: S.list("people"), households: S.list("households"), gifts: S.list("gifts"), customs: S.list("customs"), today: "2026-12-08" };
    const r = V.checkOf({ personId: ids.mom, occasion: "誕生日", item: "和菓子", arrive: "2026-12-24", days: 3 }, ctx);
    return { dupes: r.dupes.length, last: r.last && r.last.amount, rate: r.rate && r.rate.amount, rel: r.rel, likes: r.likes.join(), wishes: r.wishes.length,
      members: r.members.map((m) => m.name).join(), customs: r.customs.map((c) => c.key).join(), noshi: r.noshi, order: r.order && r.order.date,
      rates: V.ratesOf(ctx.customs).map((x) => `${x.occasion}:${x.rel}:${x.amount}`).join(),
      acts: JSON.stringify(V.actualsOf(ctx.gifts, { people: ctx.people, today: ctx.today })) };
  }, ids);
  t.check("その人のこと（計算）：かぶり・前回の金額・めやす（関係は母）・好み・ほしい物・家族・この家の決まり・のし・注文日",
    ck5.dupes === 1 && ck5.last === 3000 && ck5.rate === 5000 && ck5.rel === "母" && ck5.likes === "和菓子" && ck5.wishes === 1
    && ck5.members === "試験の母" && ck5.customs === "お歳暮" && ck5.noshi === "のしなし" && ck5.order === "2026-12-21", JSON.stringify(ck5));
  t.check("めやす（計算）：鍵は 相場／行事／関係。実績は あげた＋金額あり を 行事×関係 で", ck5.rates === "誕生日:母:5000" && ck5.acts === '{"誕生日／母":[3000]}', ck5.rates + " " + ck5.acts);

  /* その人のこと：贈り物の紙で相手を選ぶと、ほしい物（押すと品に）・前にも・前回・めやす・好み。前は「贈る前の確認」の頁だった。 */
  await page.evaluate(() => KN.screens.social.giftSheet(null, { direction: "planned" }));
  await calm(page);
  const kn0 = await page.evaluate(() => document.querySelector(".sheet .js-know").hidden);
  await chipOf(".sheet .js-who", 'button:has-text("試験の母")');
  await chipOf(".sheet .js-occ", '[data-id="誕生日"]');
  const know = () => page.evaluate(() => [...document.querySelectorAll(".sheet .js-know .chip, .sheet .js-know .sc-hint")].map((e) => e.textContent.trim()).join("|"));
  const kn1 = await know();
  await page.click('.sheet .js-know .chip[data-wish="膝掛け"]');
  const kn2 = await page.evaluate(() => [document.querySelector(".sheet .js-item").value, document.querySelector(".sheet .js-url").value].join("|"));
  await page.fill(".sheet .js-item", "和菓子"); await page.dispatchEvent(".sheet .js-item", "change");
  const kn3 = await know();
  await page.click('.sheet .js-dir .chip[data-id="received"]');
  const kn4 = await page.evaluate(() => document.querySelector(".sheet .js-know").hidden);
  await leave(page);
  t.check("その人のこと：相手を選ぶと ほしい物・前回・めやす・好き・苦手。ほしい物を押すと品と URL に。もらった では出ない",
    kn0 && /^膝掛け\|前回和菓子の詰め合わせ ¥3,000 .+\|目安¥5,000\|好き和菓子\|苦手甘い洋菓子$/.test(kn1) && kn2 === "膝掛け|https://example.com/a" && /同じ物和菓子の詰め合わせ/.test(kn3) && kn4, JSON.stringify({ kn1, kn2, kn3 }));
  await page.evaluate(() => KN.screens.social.toFace("rates"));
  await calm(page);
  const rt = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-rates .sc-row")].map((e) => e.textContent.replace(/\s+/g, "")));
  t.check("金額のめやす（画面）：きっかけごとに 関係・実績・額", rt.length === 1 && /母/.test(rt[0]) && /実績¥3,000/.test(rt[0]) && /¥5,000/.test(rt[0]), rt.join("|"));
  await page.click("#dock .js-new");
  await calm(page);
  await chipOf('.sheet .sc-form .js-occ', '[data-id="お年玉"]');
  await page.fill(".sheet .sc-form .js-rel", "小学生の甥");
  await page.fill(".sheet .sc-form .js-amount", "3000");
  await page.click(".sheet .js-ok");
  await calm(page);
  const rt2 = await page.evaluate(() => KN.social.ratesOf(KN.store.social.list("customs")).map((x) => `${x.occasion}:${x.rel}:${x.amount}`).sort().join());
  t.check("めやすを足す：お年玉・小学生の甥・3000", rt2 === "お年玉:小学生の甥:3000,誕生日:母:5000", rt2);
  const tmp = await page.evaluate(() => { const L = KN.store.social, p = L.add("people", { displayName: "試験の友人" }).id; return [p, L.add("gifts", { direction: "given", occasion: "結婚", item: "祝儀", amount: 30000, date: "2026-05-01", personIds: [p] }).id]; });
  await calm(page);
  await page.click("#screen-social .sc-rates .sc-row:has-text('¥30,000')"); await calm(page);
  const fr0 = await page.inputValue(".sheet .js-rel"); await page.fill(".sheet .js-amount", "20000"); await page.click(".sheet .js-ok"); await calm(page);
  const fr1 = await page.evaluate((ids) => { const L = KN.store.social, r = KN.social.ratesOf(L.list("customs")).find((x) => x.occasion === "結婚"), say = [...document.querySelectorAll("#screen-social .sc-rates .sc-row")].map((e) => e.textContent.replace(/\s+/g, "")).find((x) => x.includes("¥20,000")); L.remove("customs", r.id); L.remove("gifts", ids[1]); L.remove("people", ids[0]); return [r.rel, say]; }, tmp);
  t.check("めやす：続柄の無い大人は画面で「友人・知人」、鍵は前のまま「その他」", fr0 === "友人・知人" && fr1[0] === "その他" && /^友人・知人/.test(fr1[1] || ""), JSON.stringify([fr0, fr1]));

  await page.evaluate((id) => KN.screens.social.personSheet(id), ids.mom);
  await calm(page);
  await page.fill(".sheet .sc-form .js-likes", "和菓子、お茶");
  await page.fill(".sheet .sc-form .js-wishes", "膝掛け https://example.com/a、本 1,500円,傘");
  await page.click(".sheet .js-ok");
  await calm(page);
  const pw = await page.evaluate((id) => { const p = KN.store.social.get("people", id); return { likes: p.likes.join(), w: p.wishes.map((w) => `${w.text}|${w.url || ""}|${w.addedAt}`).join(";"), dislikes: p.dislikes.join() }; }, ids.mom);
  t.check("人の紙：好き・苦手・ほしい物（前からの物は追加日とURLを残し、新しい物は今日。値段の「,」では割らない）",
    pw.likes === "和菓子,お茶" && pw.dislikes === "甘い洋菓子" && /^膝掛け\|https:\/\/example\.com\/a\|2026-01-01;本 1,500円\|\|[\d-]+;傘\|\|[\d-]+$/.test(pw.w) , JSON.stringify(pw));
  await page.evaluate((id) => KN.screens.social.houseSheet(id), ids.h);
  await calm(page);
  const hv = await page.inputValue('.sheet .sc-form [data-k="customsText"]');
  await page.fill('.sheet .sc-form [data-k="customsText"]', hv + "、年賀状：送る");
  await page.click(".sheet .js-ok");
  await calm(page);
  const hc = await page.evaluate((id) => KN.store.social.get("households", id).customs.map((c) => `${c.key}=${c.value}`).join(), ids.h);
  t.check("家の紙：この家の決まり（「、」区切り・「：」で内容）が入る", hv === "お歳暮：やらない" && hc === "お歳暮=やらない,年賀状=送る", hv + " / " + hc);

  /* ---------- 交際費・CSV（Phase 4 の区切り6） ---------- */
  const ex = await page.evaluate(() => {
    KN.store.reset(); KN.app.showScreen("social"); KN.screens.social.toFace("log");
    const L = KN.store.social, V = KN.social;
    const h = L.add("households", { name: "試験の実家", owner: "both" });
    const mom = L.add("people", { displayName: "試験の母", householdId: h.id });
    const fr = L.add("people", { displayName: "試験の友" });
    L.add("gifts", { direction: "given", date: "2026-03-05", item: "本", occasion: "誕生日", amount: 3000, personIds: [mom.id], wallet: "self" });
    L.add("gifts", { direction: "given", date: "2026-03-20", item: "=SUM(1,2)", occasion: "お土産", amount: 1500, personIds: [fr.id], memo: "ひとこと, \"引用\"" });
    L.add("gifts", { direction: "given", date: "2026-12-24", item: "絵本", occasion: "クリスマス", amount: 2000, personIds: [mom.id] });
    L.add("gifts", { direction: "given", date: "2025-12-24", item: "去年", occasion: "クリスマス", amount: 999, personIds: [mom.id] });
    L.add("gifts", { direction: "received", date: "2026-04-01", item: "もらった物", occasion: "出産", amount: 5000, personIds: [mom.id] });
    L.add("gifts", { direction: "given", date: null, item: "日なし", occasion: "その他", amount: 800, personIds: [] });
    L.add("gifts", { direction: "given", date: "2026-05-01", item: "金額なし", occasion: "その他", personIds: [] });
    const ctx = { people: L.list("people"), households: L.list("households") };
    const list = V.expenseOf(L.list("gifts"), 2026), sum = V.expenseSummary(list, ctx);
    return { n: list.length, total: sum.total, months: sum.months.join(), houses: sum.houses.map((x) => `${x.name}:${x.total}`).join(),
      csv: V.giftsCsv(list, ctx, null, null).split("\r\n"),
      csv2: V.giftsCsv(list.slice(0, 1), ctx, { date: "日", who: "", item: "摘要", amount: "支出", category: "費目" }, "冠婚葬祭").split("\r\n") };
  });
  t.check("交際費：あげた＋金額＋日だけ（もらった・日なし・金額なし・別の年は入らない）・合計・月別・家別",
    ex.n === 3 && ex.total === 6500 && ex.months === "0,0,4500,0,0,0,0,0,0,0,0,2000" && ex.houses === "試験の実家:5000,ほか:1500", JSON.stringify(ex));
  t.check("CSV：既定の列名・日の古い順・財布の字・区分は交際費", ex.csv[0] === "日付,相手,家,行事,品物,金額,名義,財布,メモ,区分"
    && ex.csv[1] === "2026-03-05,試験の母,試験の実家,誕生日,本,3000,夫婦,自分,,交際費", ex.csv[0] + " / " + ex.csv[1]);
  t.check("CSV：式に読まれる字は ' を付け、コンマ・引用符は囲む", ex.csv[2] === '2026-03-20,試験の友,,お土産,"\'=SUM(1,2)",1500,夫婦,共通,"ひとこと, ""引用""",交際費', ex.csv[2]);
  t.check("CSV：列名を変えられ、空にした列は出ない・区分の字も変わる", ex.csv2[0] === "日,家,行事,摘要,支出,名義,財布,メモ,費目" && ex.csv2[1].endsWith(",冠婚葬祭"), ex.csv2.join("|"));

  await calm(page);
  await page.evaluate(() => KN.screens.social.toFace("expense"));
  await calm(page);
  const eu = await page.evaluate(() => ({ heads: [...document.querySelectorAll("#screen-social .sc-expense .sc-h")].map((e) => e.textContent.trim()),
    years: [...document.querySelectorAll("#screen-social .sc-expense .js-years .chip")].map((e) => e.textContent.trim()),
    total: document.querySelector("#screen-social .sc-expense .sc-end")?.textContent.trim() }));
  t.check("交際費（画面）：年の札・年の合計・月別・家別", eu.heads.join() === "月ごと,家ごと" && eu.years.join() === "2026年,2025年" && eu.total === "¥6,500", JSON.stringify(eu));
  await page.click('#screen-social .sc-expense .js-years .chip:has-text("2025年")');
  await calm(page);
  t.check("年の札で切り替わる", await page.evaluate(() => document.querySelector("#screen-social .sc-expense .sc-end")?.textContent.trim() === "¥999"));
  await page.click('#screen-social .sc-expense .js-years .chip:has-text("2026年")');
  await calm(page);
  await page.click("#screen-social .sc-expense .js-cols");
  await calm(page);
  await page.fill('.sheet .sc-form [data-col="item"]', "摘要");
  await page.fill('.sheet .sc-form [data-col="memo"]', "");
  await page.fill(".sheet .sc-form .js-cat", "冠婚葬祭");
  await page.click(".sheet .js-ok");
  await calm(page);
  const [csvDl] = await Promise.all([page.waitForEvent("download"), page.click("#screen-social .sc-expense .js-csv")]);
  const fsx = require("fs"), csvPath = await csvDl.path(), text = fsx.readFileSync(csvPath, "utf8");
  t.check("CSV を書き出す：BOMつき・直した列名と区分で、ファイル名に年", text.startsWith("\uFEFF日付,相手,家,行事,摘要,金額,名義,財布,区分\r\n") && /,冠婚葬祭\r\n$/.test(text) && /gifts-2026\.csv$/.test(csvDl.suggestedFilename()), JSON.stringify(text.slice(0, 80)) + csvDl.suggestedFilename());
  t.check("列名は設定に残る（読み直しても）", await page.evaluate(() => { const s = KN.store.social.settings(); return s.csvHeaders.item === "摘要" && s.csvHeaders.memo === "" && s.csvCategory === "冠婚葬祭"; }));
});

part("提案の計算", { at: [2026, 12, 8] }, async ({ page, t }) => {
  /* 人と家の並び（KN.social.lineup）：つながりが在れば道で、無くても家の名と生まれの年で、同じ順になる。 */
  const li = await page.evaluate(() => {
    const P = (id, displayName, householdId, birthDate, more) => ({ id, displayName, householdId, birthDate, ...more }), hs = ["兄の家", "森の実家", "試験の実家", "わが家"].map((name, i) => ({ id: `h${i}`, name, createdAt: `2026-01-0${i + 1}` }));
    const ps = [P("n", "試験 甥", "h0", "2015-01-01"), P("x", "試験 生まれ知らず", "h0", null), P("b", "試験 兄", "h0", "1985-01-01"), P("wf", "森 父", "h1", "1955-01-01"), P("f", "試験 父", "h2", "1956-01-01"), P("gm", "試験 祖母", "h2", "1930-01-01"),
      P("k", "試験 子", "h3", "2024-01-01", { roles: ["child"] }), P("w", "試験 妻", "h3", "1991-01-01", { roles: ["spouse"] }), P("me", "試験 自分", "h3", "1990-01-01", { roles: ["self"] }), P("fr", "あ 友", null, null)];
    const say = (xs) => { const r = KN.social.lineup(xs, hs, "2026-12-08"); return `${r.homes.map((h) => `${h.house.name}:${h.people.map((p) => p.id).join(",")}`).join("|")}/${[...r.at.keys()].pop()}`; };
    const rel = { f: [["me", "child"]], gm: [["f", "child"]], wf: [["w", "child"]], b: [["me", "sibling"]], n: [["b", "parent"]] };
    return [say(ps), say(ps.map((p) => ({ ...p, relations: (rel[p.id] || []).map(([toPersonId, kind]) => ({ toPersonId, kind })) })))];
  });
  t.check("人の並び：わが家→自分の親→配偶者の親→きょうだい、家の中は親から子へ（生まれの分からない人は大人の後・子の前）。つながりを入れていなくても同じ",
    li[0] === "わが家:me,w,k|試験の実家:gm,f|森の実家:wf|兄の家:b,x,n/fr" && li[1] === li[0], JSON.stringify(li));

  /* ---------- Phase 5A：ルールエンジン（KN.socialRules。計算だけ・架空の人と家） ---------- */
  const en = await page.evaluate(() => {
    const R = KN.socialRules, V = KN.social;
    const people = [
      { id: "s", displayName: "自分", roles: ["self"], sex: "male", relations: [{ toPersonId: "m", kind: "parent" }], householdId: "hw" },
      { id: "w", displayName: "妻", roles: ["spouse"], birthDate: "1991-06-01", sex: "female", relations: [{ toPersonId: "wm", kind: "parent" }], householdId: "hw" },
      { id: "k", displayName: "子", roles: ["child"], birthDate: "2025-12-10", sex: "female", householdId: "hw" },
      { id: "m", displayName: "母", birthDate: "1961-01-20", sex: "female", householdId: "hj" },
      { id: "wm", displayName: "義母", birthDate: "1962-03-03", sex: "female", householdId: "hg" },
      { id: "d", displayName: "祖父", deathDate: "2025-03-10", householdId: "hj" },
      { id: "a", displayName: "知人", householdId: "hy" },
    ];
    const H = (c) => [
      { id: "hw", name: "わが家", region: "東海", owner: "both", customs: c.hw || [], flags: {} },
      { id: "hj", name: "実家", region: "関東", owner: "self", customs: c.hj || [], flags: { sendsOseibo: true } },
      { id: "hg", name: "妻の実家", region: "沖縄", owner: "spouse", customs: c.hg || [], flags: { sendsOchugen: true } },
      { id: "hy", name: "知人の家", owner: "both", customs: [], flags: {} },
    ];
    const gifts = [{ id: "g0", direction: "given", occasion: "お中元", item: "ハム", date: "2026-07-05", personIds: ["m"] }];
    const ctx = (o) => ({ people, households: H((o && o.c) || {}), gifts: (o && o.gifts) || gifts, customs: (o && o.customs) || [], suggestions: (o && o.sugg) || [], settings: { region: "東海", weddingDate: "2020-06-20" } });
    const pick = (l, id, name) => l.filter((x) => x.cardId === id && (name == null || x.name === name)).map((x) => `${x.startDate}→${x.dueDate}${x.label ? " " + x.label : ""}`).join(",");
    const l1 = R.occurrences(ctx(), "2027-04-10");
    const l2 = R.occurrences(ctx(), "2027-06-15");
    const lunar = [2023, 2024, 2025].map((y) => R.dayIn("lunar-07-13", y)).join();
    const off = R.occurrences(ctx({ c: { hj: [{ key: "お中元", value: "しない" }] } }), "2027-06-15");
    const offAll = R.occurrences(ctx({ customs: [{ scope: "global", key: "母の日", value: "使わない" }] }), "2027-04-10");
    const kazoe = R.occurrences(ctx({ c: { hw: [{ key: "七五三", value: "数え" }] } }), "2027-06-01");
    const man = R.occurrences(ctx(), "2027-06-01");
    const memo = R.occurrences(ctx(), "2027-01-01");
    const one = R.occurrences(ctx(), "2026-11-20"), oneOff = R.occurrences(ctx({ c: { hw: [{ key: "初誕生", value: "しない" }] } }), "2026-11-20");
    const first = [pick(one, "age.hatsutanjo", "子"), pick(one, "age.birthday", "子"), pick(oneOff, "age.birthday", "子"), pick(R.occurrences(ctx(), "2027-11-20"), "age.birthday", "子")].join("|");
    /* 反応 */
    const day = "2027-06-15", oc = R.suggestionsOf(ctx(), day).find((x) => x.cardId === "annual.ochugen" && x.name === "実家");
    const rec = (s, kind, n) => ({ id: "r" + n, updatedAt: String(n), ...R.reaction(s, kind, day).rec });
    const later = rec(oc, "later", 1);
    const has = (sugg, d) => R.suggestionsOf(ctx({ sugg }), d).some((x) => x.cardId === "annual.ochugen" && x.name === "実家");
    const sk = (y, n) => rec({ ...oc, key: oc.key.replace(/\d{4}$/, String(y)) }, "skip", n);
    const ask = R.suggestionsOf(ctx({ sugg: [sk(2025, 2), sk(2026, 3)] }), day).find((x) => x.key === oc.key);
    /* 贈答のあと：もらった出産祝い・香典 */
    const mk = (o) => { const f = V.followOf(o, { people }); return { direction: "received", personIds: ["a"], thanks: "none", ...o, thanksDue: f.thanksDue, returnPolicy: f.returnPolicy, returnDue: f.returnDue }; };
    const gg = [mk({ id: "g1", occasion: "出産", item: "服", amount: 10000, date: "2027-01-10" })];
    const gs = (d) => R.suggestionsOf(ctx({ gifts: gg }), d).filter((x) => x.source === "gift");
    const g13 = gs("2027-01-14"), g02 = gs("2027-02-02");
    const done = R.reaction(g13.find((x) => x.part === "thanks"), "done", "2027-01-14");
    return {
      hahanohi: pick(l1, "annual.hahanohi"), keiro: pick(l2, "annual.keiro"), kenshin: pick(l1, "age.kenshin-18m"),
      ochugen: pick(l2, "annual.ochugen", "実家") + "|" + pick(l2, "annual.ochugen", "妻の実家"), ochugenWhy: (l2.find((x) => x.cardId === "annual.ochugen" && x.name === "実家") || {}).why,
      lunar, off: pick(off, "annual.ochugen", "実家"), offAll: pick(offAll, "annual.hahanohi"), wedding: pick(l2, "anniv.wedding"),
      kazoe: pick(kazoe, "age.shichigosan"), man: pick(man, "age.shichigosan"), memo: pick(memo, "anniv.memorial"), first,
      owner: l2.filter((x) => x.cardId === "annual.keiro").map((x) => x.name + ":" + x.owner).join(),
      later: [later.status, later.snoozeUntil, has([later], day), has([later], later.snoozeUntil)],
      skip: [has([rec(oc, "skip", 4)], day), has([rec(oc, "nextYear", 5)], "2028-06-15"), !!(ask && ask.askNever), has([rec(oc, "never", 6)], "2028-06-15")],
      g13: g13.map((x) => `${x.part}:${x.dueDate}:${x.notice}:r${R.rankOf(x, "2027-01-14")}`).join(), g02: g02.filter((x) => x.part === "return").map((x) => `${x.part}:${x.startDate}→${x.dueDate}:${x.notice}:${x.why.join("/")}`).join(),
      alerts: R.alertsOf(g02, "2027-02-02").map((x) => x.part).join(), done,
      today: R.todayOf(R.suggestionsOf(ctx({ gifts: gg }), "2027-01-14"), "2027-01-14", 2).map((x) => x.part || x.cardId).join(),
    };
  });
  t.check("エンジン：母の日は母と義母、2027-05-09 の21日前から", en.hahanohi === "2027-04-18→2027-05-09,2027-04-18→2027-05-09", en.hahanohi);
  t.check("エンジン：敬老の日は子から見た祖父母（自分と妻の親）、持ち主は家の持ち主", en.keiro.split(",").length === 2 && en.owner === "母:self,義母:spouse", en.keiro + " " + en.owner);
  t.check("エンジン：1歳6か月児健診は生後18か月の14日前から", en.kenshin === "2027-05-27→2027-06-10 生後18か月", en.kenshin);
  t.check("エンジン：お中元は相手の家の地域で（関東 7/1〜7/15、沖縄は旧暦 7/13〜7/15）", en.ochugen === "2027-06-10→2027-07-15|2027-07-24→2027-08-16", en.ochugen);
  t.check("エンジン：去年あげた家にはお中元を出し、理由に地域と前回", en.ochugenWhy.join("/") === "関東/前回 ハム（2026）", JSON.stringify(en.ochugenWhy));
  t.check("旧暦 7/13（沖縄の旧盆）：2023-08-28・2024-08-16・2025-09-04", en.lunar === "2023-08-28,2024-08-16,2025-09-04", en.lunar);
  t.check("ならわし（家の「お中元：しない」）で消える・全体の「使わない」でも消える", en.off === "" && en.offAll === "", en.off + "|" + en.offAll);
  t.check("記念日：結婚記念日は年数つき", en.wedding === "2027-05-30→2027-06-20 7年", en.wedding);
  t.check("七五三：満は 2028、ならわし「数え」で 2027（11/15、180日前から）", en.man === "" && en.kazoe === "2027-05-19→2027-11-15 3歳（数え）", en.man + "|" + en.kazoe);
  t.check("年忌：命日 2025-03-10 の三回忌は 2027-03-10、90日前から", en.memo === "2026-12-10→2027-03-10 3回忌", en.memo);
  t.check("1歳の誕生日は初誕生へまとまる（初誕生を「しない」家では誕生日が出る・2歳は誕生日）",
    en.first === "2026-10-11→2026-12-10 1歳||2026-11-19→2026-12-10 1歳|2027-11-19→2027-12-10 2歳", en.first);
  /* AUDIT A0（B1・B2・B12）：年賀状は2年以内に出した家も宛名に・わが家が喪中の年は年賀状を止め寒中見舞いへ・わが家は宛名に入らない。 */
  const a0 = await page.evaluate(() => {
    const R = KN.socialRules;
    const people = (dead) => [
      { id: "s", displayName: "試験の自分", roles: ["self"], sex: "male", relations: [{ toPersonId: "m", kind: "parent" }], householdId: "hw" },
      { id: "m", displayName: "試験の母", sex: "female", householdId: "hj", ...(dead ? { deathDate: "2026-05-01" } : {}) },
    ];
    const H = [{ id: "hw", name: "わが家", customs: [], flags: { sendsNengajo: true }, greetings: [{ year: 2025, nengajoSent: true }] },
      { id: "h1", name: "去年の家", customs: [], flags: {}, greetings: [{ year: 2025, nengajoSent: true }] },
      { id: "h2", name: "おととしの家", customs: [], flags: {}, greetings: [{ year: 2024, nengajoSent: true }] },
      { id: "h3", name: "三年前の家", customs: [], flags: {}, greetings: [{ year: 2023, nengajoSent: true }] },
      { id: "hj", name: "試験の実家", customs: [{ key: "年賀状", value: "送る" }], flags: {} }];
    const ctx = (dead) => ({ people: people(dead), households: H, gifts: [], customs: [], suggestions: [], settings: { region: "東海" } });
    const to = (dead) => R.sendsTo(ctx(dead), "annual.nengajo", "sendsNengajo", 2026).map((h) => h.name).sort().join();
    const names = (l, id) => l.filter((x) => x.cardId === id).map((x) => x.name).sort().join();
    const live = R.occurrences(ctx(false), "2026-11-01", 120), mourn = R.occurrences(ctx(true), "2026-11-01", 120);
    return { to: to(false), toMourn: to(true), nen: names(live, "annual.nengajo"), nenMourn: names(mourn, "annual.nengajo"),
      kan: names(live, "annual.kanchu"), kanMourn: names(mourn, "annual.kanchu"), mochu: mourn.some((x) => x.cardId === "annual.mochu") && !live.some((x) => x.cardId === "annual.mochu") };
  });
  t.check("A0 B1：去年・おととし年賀状を出した家は今年の宛名と提案に入る（三年前・わが家は入らない）",
    a0.to === "おととしの家,去年の家,試験の実家" && a0.nen === a0.to, JSON.stringify(a0));
  t.check("A0 B2：わが家が喪中の年は年賀状の宛名・提案が無く、喪中はがきと、出すはずだった家への寒中見舞い",
    a0.toMourn === "" && a0.nenMourn === "" && a0.mochu && a0.kan === "" && a0.kanMourn === "おととしの家,去年の家,試験の実家", JSON.stringify(a0));
  /* 喪中は二親等まで（自分か配偶者の）。おじ・甥・いとこ・子の配偶者の親・配偶者のきょうだいの配偶者は止めない。 */
  const deg = await page.evaluate(() => {
    const to = (kind, id) => ({ kind, toPersonId: id }), P = (id, relations = [], roles = []) => ({ id, displayName: "試験の" + id, roles, relations, householdId: id === "s" ? "hw" : null });
    const people = [P("s", [to("parent", "f"), to("sibling", "sb")], ["self"]), P("w", [to("parent", "wf"), to("sibling", "wsb")], ["spouse"]), P("c", [to("spouse", "cw")], ["child"]),
      P("f", [to("parent", "gf"), to("sibling", "uncle")]), P("gf", [to("parent", "ggf")]), P("ggf"), P("uncle"), P("sb", [to("spouse", "sbw"), to("child", "nephew")]), P("sbw"), P("nephew"),
      P("wf", [to("parent", "wgf"), to("spouse", "wm")]), P("wm"), P("wgf"), P("wsb", [to("spouse", "wsbw")]), P("wsbw"), P("cw", [to("parent", "cwf")]), P("cwf"), P("gc"), P("friend")];
    people.find((p) => p.id === "gc").relations.push(to("parent", "c"));
    const H = [{ id: "hw", name: "わが家" }, { id: "h1", name: "去年の家", flags: {}, greetings: [{ year: 2025, nengajoSent: true }] }];
    const stops = (id, day) => !KN.socialRules.sendsTo({ people: people.map((p) => (p.id === id ? { ...p, deathDate: day } : p)), households: H, settings: {} }, "annual.nengajo", "sendsNengajo", 2026).length;
    const ids = people.map((p) => p.id).filter((id) => id !== "s");
    return { stop: ids.filter((id) => stops(id, "2026-05-01")).join(), last: ids.filter((id) => stops(id, "2025-05-01")).join() };
  });
  t.check("喪中で年賀状を止めるのは二親等まで（配偶者・親・子・きょうだい・祖父母・孫と、その配偶者・配偶者の側も）。おじ・甥・曽祖父・身内でない人・前の年は止めない",
    deg.stop === "w,c,f,gf,sb,sbw,wf,wm,wgf,wsb,cw,gc" && deg.last === "", JSON.stringify(deg));
  /* 2/29 生まれは、平年はどの面も 2/28（うるう年は 2/29）。 */
  const feb = await page.evaluate(() => {
    const b = "2024-02-29", V = KN.social, people = [{ id: "s", displayName: "試験の自分", roles: ["self"] }, { id: "k", displayName: "試験の子", roles: ["child"], birthDate: b, sex: "male" }];
    const marks = (day) => KN.socialKids.plan({ id: "k", birthDate: b, sex: "male" }, day).filter((x) => /誕生|成人/.test(x.label)).map((x) => `${x.due || x.date} ${x.label}`).join("/");
    const card = (day) => KN.socialRules.occurrences({ people, households: [], settings: {} }, day, 90).filter((x) => x.cardId === "age.birthday").map((x) => `${x.date} ${x.label}`).join("/");
    const guess = (d) => V.parseGift(`${d} 試験の子 本`, { people, today: "2027-03-05", tag: "あげた" }).occasion;
    return { on: [2027, 2028, 2100].map((y) => V.onYear("02-29", y)).join(), zero: marks("2024-12-01"), kid: marks("2027-01-10"), leap: marks("2028-01-10").split("/")[0], card: [card("2027-01-10"), card("2028-01-10")].join("|"),
      guess: [guess("2027/2/28"), guess("2027/3/1")] };
  });
  t.check("2/29 生まれは平年は 2/28 に揃う：子どもの節目（初誕生・誕生日・成人）・予定のカード・贈り物の行事。うるう年は 2/29",
    feb.on === "2027-02-28,2028-02-29,2100-02-28" && /2025-02-28 初誕生（1歳）/.test(feb.zero) && /^2027-02-28 誕生日（3歳）/.test(feb.kid) && /2042-02-28 成人/.test(feb.kid) && /^2028-02-29 誕生日（4歳）/.test(feb.leap)
    && feb.card === "2027-02-28 3歳|2028-02-29 4歳" && feb.guess[0] === "誕生日" && feb.guess[1] !== "誕生日", JSON.stringify(feb));
  /* 知識カードの見直し（docs/social/01-calendar-research.md）：節気の日・初節句・二十歳・初盆・選んで使うカード・お歳暮の地域。 */
  const kn = await page.evaluate(() => {
    const R = KN.socialRules, cards = KN.socialSeed.cards;
    const people = [
      { id: "s", displayName: "試験の自分", roles: ["self"], sex: "male", birthDate: "1986-05-01", householdId: "hw" },
      { id: "k", displayName: "試験の赤ちゃん", roles: ["child"], sex: "female", birthDate: "2026-11-01", householdId: "hw" },
      { id: "o", displayName: "試験の上の子", roles: ["child"], sex: "male", birthDate: "2007-03-01", householdId: "hw" },
      { id: "d", displayName: "試験の故人", deathDate: "2026-07-01", householdId: "hj" },
    ];
    const H = [{ id: "hw", name: "わが家", region: "東海", customs: [], flags: {} }, { id: "hj", name: "試験の実家", region: "関西", customs: [], flags: { sendsOseibo: true } }];
    const ctx = (customs, region) => ({ people, households: H, gifts: [], customs: customs || [], suggestions: [], settings: { region: region || "東海" } });
    const pick = (l, id) => l.filter((x) => x.cardId === id).map((x) => `${x.startDate}→${x.dueDate}${x.label ? " " + x.label : ""}`)[0] || "";
    const l = R.occurrences(ctx(), "2026-12-12", 800), on = R.occurrences(ctx([{ scope: "global", key: "厄年", value: "使う" }]), "2026-12-12", 800);
    const card = (id) => cards.find((c) => c.id === id);
    return {
      terms: [2025, 2027].map((y) => [0, 180, 315, 135].map((lon) => R.termDay(y, lon)).join(" ")).join("|"),
      higan: pick(l, "annual.higan-haru"), setsubun: pick(l, "annual.setsubun"), first: pick(l, "annual.hatsuzekku-hina"), hina: pick(l, "annual.hinamatsuri"),
      hatachi: pick(l, "age.hatachi"), hatsubon: pick(l, "anniv.hatsubon"), oseibo: pick(l, "annual.oseibo"),
      yaku: [pick(l, "age.yakudoshi"), pick(on, "age.yakudoshi")], off: ["age.yakudoshi", "school.juken", "annual.furusato", "age.jusanmairi"].map((id) => R.offIds(ctx()).has(id)),
      kansai: R.offIds(ctx([], "関西")).has("age.jusanmairi"),
      none: (() => { const c = { people, households: [{ ...H[0], region: null }, { id: "hn", name: "試験の家", region: null, flags: { sendsOseibo: true, sendsOchugen: true } }], settings: { region: null } }, o = R.occurrences(c, "2026-12-12", 800), w = o.find((x) => x.cardId === "annual.oseibo");
        return [...["annual.oseibo", "annual.ochugen"].map((id) => `${pick(o, id)} ${R.whenOf(card(id), null)}`), JSON.stringify(w && w.why)].join("|"); })(), when: cards.filter((c) => !R.whenOf(c, "東海")).map((c) => c.id),
      text: ["annual.higan-haru", "annual.shochu", "school.hakama"].map((id) => R.whenOf(card(id), "東海")).join("/"),
      kakko: cards.filter((c) => !c.lastVerified || !c.confidence).map((c) => c.id),
    };
  });
  t.check("暦：節気は暦要項の日（2025 春分3/20・秋分9/23・立春2/3・立秋8/7、2027 春分3/21・秋分9/23・立春2/4・立秋8/8）",
    kn.terms === "2025-03-20 2025-09-23 2025-02-03 2025-08-07|2027-03-21 2027-09-23 2027-02-04 2027-08-08", kn.terms);
  t.check("暦：春彼岸は春分の前後3日（2027は3/18〜3/24）・節分は立春の前日。時期の字は「春分の前後3日」ほか",
    kn.higan === "2027-03-11→2027-03-24" && kn.setsubun === "2027-01-27→2027-02-03" && kn.text === "春分の前後3日/小暑〜立秋の前日/大4の3/20", JSON.stringify(kn));
  t.check("初節句の年は60日前からの初節句のカードだけ（いつものひな祭りは翌年から）",
    kn.first === "2027-01-02→2027-03-03" && kn.hina === "2028-02-11→2028-03-03", kn.first + "|" + kn.hina);
  t.check("二十歳のつどいは20歳になる年度の成人の日（2007/3/1生まれ→2027-01-11、540日前から）・初盆は忌明けのあとの最初の8/13",
    kn.hatachi === "2025-07-20→2027-01-11 二十歳のつどい" && kn.hatsubon === "2027-06-14→2027-08-13 初盆", kn.hatachi + "|" + kn.hatsubon);
  t.check("お歳暮は相手の地域で（関西の家は12/13〜12/20）", kn.oseibo === "2026-11-22→2026-12-20", kn.oseibo);
  t.check("選んで使うカード：既定は使わない（厄年・中学受験・ふるさと納税。十三参りは関西だけ使う）。「厄年：使う」で本厄が出る",
    kn.yaku[0] === "" && kn.yaku[1] === "2026-12-02→2027-02-03 本厄（数え42歳）" && kn.off.join() === "true,true,true,true" && !kn.kansai, JSON.stringify(kn));
  t.check("地域が無い（設定にも家にも）：お歳暮 12/10〜12/20・お中元 7/15〜8/15 で出て、理由に地域の字は出ない",
    kn.none === "2026-11-19→2026-12-20 12/10〜12/20|2027-06-24→2027-08-15 7/15〜8/15|[]", kn.none);
  t.check("どのカードにも時期の字・確かさ・確認日がある", !kn.when.length && !kn.kakko.length, JSON.stringify(kn));
  /* §6 の残り：出来事「妊娠」の出産予定日（dueDate）と、親の家の結婚した日（household.weddingDate）。どちらも欄の無い記録は出さない。 */
  const preg = await page.evaluate(() => {
    const R = KN.socialRules, cards = KN.socialSeed.cards;
    const people = [
      { id: "s", displayName: "試験の自分", roles: ["self"], sex: "male", birthDate: "1990-05-01", householdId: "hw" },
      { id: "w", displayName: "試験の妻", roles: ["spouse"], sex: "female", birthDate: "1991-06-01", householdId: "hw" },
      { id: "f", displayName: "試験の父", roles: ["father"], sex: "male", birthDate: "1950-01-01", householdId: "hp" },
      { id: "m", displayName: "試験の母", roles: ["mother"], sex: "female", birthDate: "1952-01-01", householdId: "hp" },
      { id: "x", displayName: "試験の妹", roles: [], sex: "female", birthDate: "1995-01-01", householdId: "hx" },
      { id: "y", displayName: "試験の友だち", roles: [], sex: "male", birthDate: "1975-01-01", householdId: "hy" },
    ];
    const H = [{ id: "hw", name: "わが家" }, { id: "hp", name: "試験の親の家", weddingDate: "1977-04-29" }, { id: "hx", name: "試験の妹の家", weddingDate: "2002-02-10" },
      { id: "hy", name: "試験の友だちの家", weddingDate: "2002-02-10" }];
    const events = [{ id: "e1", kind: "pregnancy", date: "2026-12-01", dueDate: "2027-07-10", personIds: ["w"] },
      { id: "e2", kind: "pregnancy", date: "2026-12-01", dueDate: "2027-06-01", personIds: ["x"] }, { id: "e3", kind: "pregnancy", date: "2026-12-01", personIds: ["w"] }];
    const l = R.occurrences({ people, households: H, events, gifts: [], customs: [], suggestions: [], settings: { region: "東海" } }, "2026-12-12", 800);
    const all = (id) => l.filter((x) => x.cardId === id).map((x) => `${x.startDate}→${x.dueDate}${x.label ? " " + x.label : ""}${x.targetId === "e1" || x.targetId === "hp" ? "" : " 違う" + x.targetId}`).join("/");
    const ids = ["event.pregnancy-bunben", "event.pregnancy-obi", "event.pregnancy-rsv", "event.pregnancy-leave", "anniv.parents-25", "anniv.parents-50"];
    return { got: Object.fromEntries(ids.map((id) => [id, all(id)])), when: ids.map((id) => R.whenOf(cards.find((c) => c.id === id), "東海")).join("/"),
      inu: ["2027-01-31", "2027-02-12", "2027-02-01"].map(R.isInu).join() };
  });
  t.check("妊娠：予定日 2027-07-10 から 分娩の予約（12〜20週）・帯祝い（16〜19週の戌の日）・RSウイルス（28w0d〜36w6d、14日前から）・産休（6週間前、60日前から）",
    preg.got["event.pregnancy-bunben"] === "2026-12-26→2027-02-20 12/26〜2/20" && preg.got["event.pregnancy-obi"] === "2027-01-01→2027-01-31 戌の日 1/31・2/12"
    && preg.got["event.pregnancy-rsv"] === "2027-04-03→2027-06-18 4/17〜6/18" && preg.got["event.pregnancy-leave"] === "2027-03-30→2027-05-29 5/29" && preg.inu === "true,true,false", JSON.stringify(preg));
  t.check("妊娠のカードはわが家（自分・配偶者）だけ・予定日の無い記録は出さない／親の家の結婚した日から金婚式（90日前から）。親でない家・欄の無い家は出さない",
    !/違う/.test(Object.values(preg.got).join()) && preg.got["anniv.parents-25"] === "" && preg.got["anniv.parents-50"] === "2027-01-29→2027-04-29 50年"
    && preg.when === "妊娠12〜20週/妊娠16〜19週の戌の日/妊娠28〜36週/出産予定日の6週間前/結婚25年の日/結婚50年の日", JSON.stringify(preg));
  t.check("反応：あとでは次の知らせの日（7日まで）まで閉じ、そのあと戻る", en.later[0] === "snoozed" && en.later[1] === "2027-06-22" && !en.later[2] && en.later[3], JSON.stringify(en.later));
  t.check("反応：今年はしないで閉じ・来年からは来年に出る・2年続けば「やめる」を出す・やめたら来年も出ない",
    !en.skip[0] && en.skip[1] && en.skip[2] && !en.skip[3], JSON.stringify(en.skip));
  t.check("贈答のあと：お礼は3日後が期限（過ぎたお礼が一番上）、お返しも並ぶ", en.g13 === "thanks:2027-01-13:null:r0,return:2027-02-09:null:r3", en.g13);
  t.check("贈答のあと：お返しは期限の14日前から・目安額つき・7日前に知らせる（過ぎたお礼も知らせる）",
    en.g02 === "return:2027-01-26→2027-02-09:7:服/目安 ¥3,300〜¥5,000" && en.alerts === "thanks,return", en.g02 + " " + en.alerts);
  t.check("贈答のあとの済は贈答の欄を進める", en.done.gift && en.done.gift.id === "g1" && en.done.gift.patch.thanks === "done", JSON.stringify(en.done));
  t.check("今日の分：準備開始日が今日までのものを上から件数ぶん（過ぎたお礼 → 期限の近い順）", en.today === "thanks,age.birthday", en.today);
});

part("提案", { at: [2026, 12, 8] }, async ({ page, t }) => {
  /* ---------- これから：やること・予定の紙・準備・あとで・季節の行事 ---------- */
  await page.evaluate(() => {
    const L = KN.store.social, today = KN.util.todayKey(), d = (n) => KN.social.addDays(today, n);
    KN.store.reset();
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    const h = L.add("households", { name: "試験の家", region: "関東", owner: "spouse", customs: [{ key: "お歳暮", value: "しない" }] });
    const a = L.add("people", { displayName: "試験の相手", roles: ["sibling"], householdId: h.id, birthMonthDay: d(5).slice(5) });
    L.add("gifts", { direction: "received", personIds: [a.id], item: "試験の品", occasion: "お土産", date: d(-5), thanks: "none", thanksDue: d(-2) });
    KN.app.showScreen("social"); KN.screens.social.toFace("know"); KN.screens.social.toFace("home");
  });
  await calm(page);
  const td = await rowsIn(page, ".sc-todo"), pl = (await rowsIn(page, ".sc-plans")).filter((x) => /誕生日/.test(x));
  const look = await page.evaluate(() => { const r = document.querySelector("#screen-social .sc-todo .sc-row"); return [!!r.querySelector(".sc-face"), !!r.querySelector(".check"), r.classList.contains("is-swipe"), r.querySelector(".sc-pill").dataset.t, [...document.querySelectorAll("#screen-social .sc-home .sc-part[aria-label]")].map((e) => e.getAttribute("aria-label")).join("・")].join(); });
  t.check("やること：過ぎたお礼が一行（顔・題・相手・期限の朱の丸薬・済ませる丸・払える）。誕生日はやることに出さず、予定の一行",
    td.length === 1 && td[0] === "お礼（お土産）|試験の相手|12/6まで" && pl.length === 1 && /^2026-12-13>試験の相手\|誕生日\|/.test(pl[0]) && look === "true,true,true,due,やること・今後の予定", JSON.stringify([td, pl, look]));
  await page.click("#screen-social .sc-todo .sc-row-hit"); await calm(page);
  await page.click('.sheet .sc-reacts [data-react="done"]');
  await until(page, () => KN.store.social.list("gifts")[0].thanks === "done" && !document.querySelector("#screen-social .sc-todo"));
  t.check("行を押すと予定の紙。「済」でお礼済になり、段ごと静かに外れる", await page.evaluate(() => KN.store.social.list("gifts")[0].thanks === "done" && !document.querySelector("#screen-social .sc-todo")));
  await page.click('#screen-social .sc-plans .sc-row:has-text("誕生日") .sc-row-hit'); await calm(page);
  const ss = await page.evaluate(() => ({ head: [...document.querySelectorAll(".sheet .rec-hero > *")].map((e) => e.className.split(" ")[0]).join(), t: document.querySelector(".sheet .hero-title")?.textContent.trim(),
    font: getComputedStyle(document.querySelector(".sheet .hero-title")).fontSize, who: [...document.querySelectorAll(".sheet .sc-who button > span:not(.sc-face)")].map((b) => b.textContent.trim()),
    k: document.querySelector(".sheet .rec-hero").dataset.k, d: document.querySelector(".sheet .hero-cap")?.textContent, bg: getComputedStyle(document.querySelector(".sheet .rec-hero")).backgroundColor,
    left: [...document.querySelectorAll(".sheet .sc-plan .field > .field-label")].map((e) => e.textContent.trim()).join(),
    gift: document.querySelector(".sheet .sc-plan-part[aria-label='贈り物'] .js-add")?.textContent.trim(), reacts: [...document.querySelectorAll(".sheet .sheet-foot .sc-reacts > *, .sheet .sheet-head .js-menu")].map((b) => b.dataset.react || b.getAttribute("aria-label")) }));
  t.check("予定の紙：頭は種類の絵・日の一行と題（26px。地は敷かない）、中は左に項目（相手・担当・贈り物・渡す日・準備・メモ・関連、畳んだ中に やること）、足もとに あとで・済、頭に「…」",
    ss.head === "hero-mark,hero-text" && ss.left === "相手,担当,日時,贈り物,渡す日,準備,相談・決定,メモ,関連,やること" && ss.k === "cele" && /^\d+月\d+日（.）/.test(ss.d) && ss.bg === "rgba(0, 0, 0, 0)" && /^誕生日/.test(ss.t) && ss.font === "26px" && ss.who[0] === "試験の相手" && ss.gift === "追加"
    && ss.reacts.join() === "その他の操作,later,done", JSON.stringify(ss));
  /* 準備の一覧：見本は写さず引き、丸を押すと棚 playbooks へ写して発生の鍵で済に。もう一度で戻す。追加・頭の ⋯ で消す（印だけ）。 */
  const prepOf = () => page.evaluate(() => ({ rows: [...document.querySelectorAll(".sheet .sc-plan-part[aria-label='準備'] .sc-prep-row")].map((r) => [r.querySelector(".sc-row-when").textContent, r.querySelector(".sc-row-text").textContent.trim(), r.classList.contains("is-done")]),
    recs: KN.store.social.list("playbooks").filter((r) => !r.deletedAt).map((r) => ({ key: r.key, steps: r.steps.map((x) => [x.text, x.offsetDays, x.owner, Object.keys(x.done || {}).length, !!x.deletedAt]) })) }));
  const pq0 = await prepOf();
  t.check("準備：誕生日の見本3行（日の順・担当つき）、まだ棚に書かない",
    pq0.rows.length === 3 && pq0.rows[0][1] === "贈り物を決める" && pq0.rows[0][0] === "二人" && pq0.rows[2][1] === "お祝いを伝える" && /^12\/\d+まで・自分$/.test(pq0.rows[2][0]) && pq0.recs.length === 0, JSON.stringify(pq0));
  await page.click(".sheet [aria-label='準備'] .sc-prep-row:first-child .check");
  await calm(page);
  const pq1 = await prepOf();
  t.check("準備：丸で済＝見本を一件に写し、その発生だけに印（行は薄く線）", pq1.recs.length === 1 && /^age\.birthday\|p:/.test(pq1.recs[0].key) && pq1.recs[0].steps.length === 3
    && pq1.recs[0].steps[0][3] === 1 && pq1.rows[0][2] === true && pq1.rows[1][2] === false, JSON.stringify(pq1));
  await page.click(".sheet [aria-label='準備'] .sc-prep-row:first-child .check");
  await calm(page);
  const pq2 = await prepOf();
  t.check("準備：もう一度押すと済が外れる", pq2.recs[0].steps[0][3] === 0 && pq2.rows[0][2] === false, JSON.stringify(pq2));
  /* 丸の長押し＝今回は不要（−）。済とは別の欄。押すと戻る。 */
  await page.hover(".sheet [aria-label='準備'] .sc-prep-row:first-child .check"); await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); await page.waitForTimeout(400); await calm(page);
  const skipOf = () => page.evaluate(() => { const x = KN.store.social.list("playbooks").find((r) => !r.deletedAt).steps[0]; return [Object.keys(x.skip || {}).length, Object.keys(x.done || {}).length, document.querySelector(".sheet [aria-label='準備'] .sc-prep-row").classList.contains("is-done")].join(); });
  const sk1 = await skipOf();
  await page.click(".sheet [aria-label='準備'] .sc-prep-row:first-child .check"); await calm(page);
  const sk2 = await skipOf();
  t.check("準備：丸の長押し＝今回は不要（済の印は付けない）。もう一度押すと戻る", sk1 === "1,0,true" && sk2 === "0,0,false", JSON.stringify([sk1, sk2]));
  await page.click(".sheet [aria-label='準備'] .js-add");
  await calm(page);
  await page.fill(".sheet .js-text", "カードを書く");
  await page.fill(".sheet .js-days", "3");
  await page.click('.sheet .js-owner .chip[data-id="self"]');
  await page.click(".sheet .js-ok");
  await calm(page);
  const pq3 = await prepOf();
  t.check("準備：追加すると日の順に入る（3日前・自分）", pq3.rows.map((r) => r[1] + r[0].split("・").pop()).join() === "贈り物を決める二人,注文・用意する自分,カードを書く自分,お祝いを伝える自分"
    && pq3.recs[0].steps.some((x) => x[0] === "カードを書く" && x[1] === -3 && x[2] === "self"), JSON.stringify(pq3));
  await page.click('.sheet .sc-prep-row:has-text("カードを書く") .sc-prep-hit');
  await calm(page);
  await page.locator(".sheet .js-menu").last().click();
  await calm(page);
  await page.click('.note-pop-item:has-text("削除")');
  await calm(page);
  const pq4 = await prepOf();
  t.check("準備：頭の ⋯ から消す・印だけ（行は消え、記録には残る）", pq4.rows.length === 3 && pq4.recs[0].steps.length === 4 && pq4.recs[0].steps.some((x) => x[0] === "カードを書く" && x[4]), JSON.stringify(pq4));
  await page.click(".sheet .js-menu");
  await calm(page);
  t.check("「…」に今年はしない・来年から", (await page.evaluate(() => [...document.querySelectorAll(".note-pop-item")].map((b) => b.textContent.trim()).join())) === "今年はしない,来年からにする");
  await page.keyboard.press("Escape");
  await calm(page);
  await page.click('.sheet .sc-reacts [data-react="later"]');
  await calm(page);
  const sl = { recs: await page.evaluate(() => KN.store.social.list("suggestions").map((r) => [r.status, r.cardId, !!r.snoozeUntil].join()).join("|")), row: (await rowsIn(page, ".sc-plans")).filter((x) => /誕生日/.test(x)).join("／") };
  t.check("あとで：棚に反応だけを書き、予定の行は残る（来年の分は並べない）", sl.recs === "snoozed,age.birthday,true" && sl.row === "2026-12-13>試験の相手|誕生日|", JSON.stringify(sl));
  await page.evaluate(() => KN.screens.social.toFace("know"));
  await calm(page);
  const kf = await page.evaluate(() => ({ heads: [...document.querySelectorAll("#screen-social .sc-know .sc-part")].map((e) => e.dataset.toc), toc: document.querySelectorAll("#screen-social .sc-know .js-toc").length,
    oc: [...document.querySelectorAll("#screen-social .sc-know .sc-row")].find((r) => /^お中元/.test(r.textContent.trim()))?.textContent.replace(/\s+/g, "") }));
  t.check("季節の行事：分類ごと（長いので目次つき）・お中元は時期と何日前から", kf.heads.join() === "毎年の行事,年齢,子ども,慶弔・いただき物,連絡,記念日" && kf.toc === 6 && /7\/15〜8\/15・21日前から/.test(kf.oc || ""), JSON.stringify(kf));
  await page.click('#screen-social .sc-know .sc-row:has-text("お歳暮") .sc-row-hit');
  await calm(page);
  const cs = await page.evaluate(() => ({ hints: [...document.querySelectorAll(".sheet .field > .field-out")].map((e) => `${e.previousElementSibling.textContent}：${e.textContent.trim()}`), src: !!document.querySelector(".sheet .field a.sc-src[target=_blank]") }));
  t.check("カードの紙：時期・のし・確かさと確認日・根拠・この家の決まり", cs.src && cs.hints.some((x) => /^時期：12\/\d+〜12\/20・21日前から$/.test(x)) && cs.hints.some((x) => /^のし：御歳暮/.test(x))
    && cs.hints.some((x) => /^情報源：一般的な目安・/.test(x)) && cs.hints.includes("家ごとの決まり：試験の家：しない"), JSON.stringify(cs));
  await page.click('.sheet .js-use .chip[data-id="off"]');
  await calm(page);
  const co = await page.evaluate(() => KN.store.social.list("customs").map((c) => [c.scope, c.key, c.value].join()));
  t.check("使わない：棚 customs に「全体・題・使わない」", co.join("|") === "global,お歳暮,使わない", JSON.stringify(co));
  await page.click('.sheet .js-use .chip[data-id="on"]');
  await calm(page);
  t.check("使う：その印を外す", await page.evaluate(() => KN.store.social.list("customs").length === 0));
  await page.keyboard.press("Escape");
  await calm(page);

  /* ---------- これから：並びと畳み・同じ用事は一行・手で入れたやること・去年の今ごろ・季節の手続き・カレンダー ---------- */
  await page.evaluate(() => {
    const L = KN.store.social, today = KN.util.todayKey(), d = (n) => KN.social.addDays(today, n);
    KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    L.add("people", { displayName: "今日の誕生日さん", birthMonthDay: today.slice(5) });
    const far = L.add("people", { displayName: "十日後の誕生日さん", birthMonthDay: d(10).slice(5) });
    L.add("people", { displayName: "故人さん", deathDate: `2023-${today.slice(5)}` });
    const meet = L.add("people", { displayName: "会う予定さん", askNext: ["近況を聞く", "本を返す"] });
    L.add("people", { displayName: "ご無沙汰さん", keepInTouchDays: 30, lastContact: d(-40) });
    for (const n of ["甲", "乙", "丙"]) L.add("households", { name: `試験の家${n}`, region: "関東", flags: { sendsNengajo: true } });
    L.add("interactions", { date: d(3), time: "11:30", personIds: [meet.id], summary: "試験のランチ", place: "試験の店" });
    L.add("gifts", { direction: "received", personIds: [far.id], item: "試験の品", occasion: "お土産", date: d(-5), thanks: "none", thanksDue: d(-2) });
    const todo = (title, dueDate) => L.add("suggestions", { title, dueDate, startDate: today, status: "open", source: "manual", owner: "self", why: "" });
    todo("日なしの用事", null); todo("ずっと先の用事", d(90)); todo("もっと先の用事", d(100)); todo("さらに先の用事", d(110));
    KN.screens.social.toFace("know"); KN.screens.social.toFace("home");
  });
  await calm(page);
  const hm = { todo: await rowsIn(page, ".sc-todo > ul"), later: await page.textContent("#screen-social .sc-todo .js-later summary"), plans: await rowsIn(page, ".sc-plans") };
  hm.t = hm.todo.map((x) => x.split("|")[0]);
  t.check("やること：過ぎた・14日以内 → 日なし → その先の順。年賀状は三軒でも一行（家の名と件数）、残りと連絡の目安は「ほか◯件」に畳む",
    hm.t[0] === "お礼（お土産）" && hm.todo.some((x) => /^年賀状\|試験の家. ほか2件\|/.test(x)) && hm.t.indexOf("日なしの用事") > hm.t.indexOf("お礼（お土産）") && hm.t.length === 5 && !hm.t.includes("ご無沙汰さんに連絡") && !hm.t.includes("さらに先の用事") && /^ほか\d+件$/.test(hm.later.trim()), JSON.stringify(hm.todo) + hm.later);
  t.check("予定：自分で入れたものと行事を日の順に一本で（時刻・場所・次に話すこと）。やることに出ている用事は重ねない",
    hm.plans.includes("2026-12-11>試験のランチ|11:30・会う予定さん・試験の店|近況を聞く+本を返す") && hm.plans.includes("2026-12-08>命日|故人さん・3年|") && hm.plans.includes("2026-12-08>今日の誕生日さん|誕生日|") && hm.plans.some((x) => /^2026-12-18>十日後の誕生日さん\|誕生日/.test(x))
    && hm.plans.every((x, i) => !i || !/^\d/.test(x) || hm.plans[i - 1].slice(0, 10) <= x.slice(0, 10)) && !hm.plans.some((x) => /年賀状|お礼/.test(x)), JSON.stringify(hm.plans));
  await page.click("#screen-social .sc-todo .js-later summary"); await calm(page);
  const lat = await rowsIn(page, ".sc-todo .js-later");
  t.check("「ほか◯件」を開くと残りの行（連絡の目安は最後）", lat.length === 2 && /^さらに先の用事\|/.test(lat[0]) && /^ご無沙汰さんに連絡\|/.test(lat[1]), JSON.stringify(lat));
  await page.click('#screen-social .sc-todo .sc-row:has-text("年賀状") .sc-row-hit'); await calm(page);
  const bn = await page.evaluate(() => [document.querySelectorAll(".sheet .sc-row .check").length, [...document.querySelectorAll(".sheet .sc-row-text")].some((e) => e.textContent === "年賀状・挨拶状")].join());
  await page.click(".sheet .js-close"); await calm(page);
  t.check("年賀状の一行を押すと家ごとの丸と「年賀状など」への口", bn === "3,true", bn);
  await tick(page, '#screen-social .sc-todo .sc-row:has-text("年賀状") > .check');
  const ng = await page.evaluate(() => KN.store.social.list("households").map((h) => (h.greetings || []).some((g) => g.nengajoSent)).join());
  await goFace(page, "greet");
  const ng2 = await page.evaluate(() => document.querySelectorAll('#screen-social .sc-greet-row .chip[data-id="nengajoSent"][aria-pressed="true"]').length);
  await press(page, "元に戻す");
  const ng3 = await page.evaluate(() => [KN.store.social.list("households").some((h) => (h.greetings || []).some((g) => g.nengajoSent)), document.querySelectorAll('#screen-social .sc-greet-row .chip[aria-pressed="true"]').length].join());
  t.check("年賀状：やることの丸で済にすると、表の「出した」にも入る（二度押さない）。元に戻すで両方戻る", ng === "true,true,true" && ng2 === 3 && ng3 === "false,0", `${ng}|${ng2}|${ng3}`);
  await page.click("#screen-social .sc-greet-row:first-child .chip[data-id=nengajoSent]"); await calm(page);
  await goFace(page, "home");
  t.check("表の「出した」を押せば、やることの年賀状からもその家が外れる", (await rowsIn(page, ".sc-todo")).some((x) => /^年賀状\|試験の家.・試験の家.\|/.test(x)), JSON.stringify(await rowsIn(page, ".sc-todo")));
  /* 手で入れたやることは、押すと直す紙・頭の ⋯ で消せる。 */
  await page.click('#screen-social .sc-todo .sc-row:has-text("日なしの用事") .sc-row-hit'); await calm(page);
  await page.fill(".sheet .js-text", "直した用事"); await setWhen(page, ".sheet .js-date", "2026-12-10"); await save(page);
  const ed = (await rowsIn(page, ".sc-todo")).find((x) => /直した用事/.test(x));
  await page.click('#screen-social .sc-todo .sc-row:has-text("直した用事") .sc-row-hit'); await calm(page);
  await page.click(".sheet .js-menu"); await calm(page);
  await page.click('.note-pop-item:has-text("削除")'); await calm(page);
  const dl = !(await rowsIn(page, ".sc-todo")).some((x) => /直した用事/.test(x));
  await press(page, "元に戻す");
  t.check("手で入れたやること：押すと直せて（期限つきに）、消せて、元に戻せる", ed === "直した用事||12/10まで" && dl && (await rowsIn(page, ".sc-todo")).some((x) => /直した用事/.test(x)), JSON.stringify([ed, dl]));
  await page.evaluate(() => KN.screens.social.openPerson(KN.store.social.list("people").find((p) => p.displayName === "十日後の誕生日さん").id));
  await calm(page);
  const pu = await rowsIn(page, '.sc-part[aria-label="今後の予定"]'), pr = await rowsIn(page, '.sc-part[aria-label="記録"]');
  t.check("人の頁：これから（お礼・その人の行事。名は書かない）と記録（もらった物）", pu.join() === "2026-12-06>お礼（お土産）||試験の品,2026-12-18>誕生日||" && pr.length === 1 && /^2026-12-03>試験の品\|/.test(pr[0]), JSON.stringify([pu, pr]));
  await goFace(page, "home");

  /* カレンダー：予定の見出しの「カレンダー」で盤に。マスにその日の名（過ぎたものは薄く。数字の太さも social のものだけで）、下に選んだ日の行。選んだ日は＋が引き継ぐ。 */
  await page.click("#screen-social .sc-plans .js-mode"); await calm(page);
  const cal = async () => ({ ...(await page.evaluate(() => { const q = (s) => document.querySelector("#screen-social .sc-cal " + s), sel = q(".cal-day.is-here"), pin = (k) => { const c = q(`.cal-day[data-day="${k}"]:not(.is-out)`); return c ? [...c.querySelectorAll(".cal-name")].map((e) => e.textContent + (e.classList.contains("is-past") ? "-" : "")).join("+") : "-"; };
    return { title: q(".sc-cal-title").textContent.trim(), sel: sel && sel.dataset.day, label: sel && sel.getAttribute("aria-label"), head: q(".js-day").textContent, meet: pin("2026-12-11"), past: pin("2026-12-03"), load: ["2026-12-11", "2026-12-04"].map((k) => q(`.cal-day[data-day="${k}"]:not(.is-out)`)?.dataset.load).join(), mode: document.querySelector("#screen-social .sc-plans .js-mode").textContent.trim() }; })), rows: await rowsIn(page, ".sc-cal") });
  const c1 = await cal();
  t.check("カレンダー：今日を選び、マスにその日の名、下にその日の行。見出しの口は「一覧」に",
    c1.title === "2026年12月" && c1.sel === "2026-12-08" && /今日の誕生日さん 誕生日/.test(c1.label) && c1.head === "12月8日（火）" && c1.rows.some((x) => /^今日の誕生日さん\|誕生日/.test(x)) && c1.meet === "試験のランチ" && /^試験の品.*-$/.test(c1.past) && c1.load === "2,0" && c1.mode === "一覧", JSON.stringify(c1));
  await page.click('#screen-social .sc-month .cal-day[data-day="2026-12-11"]:not(.is-out)'); await calm(page);
  const c2 = await cal();
  await page.click("#dock .js-new"); await calm(page);
  await page.click('.sheet .sc-add-tile[data-add="plan"]'); await calm(page);
  const c3 = await page.evaluate(() => [document.querySelector(".sheet .sheet-title").textContent, document.querySelector(".sheet .js-date").value].join("|"));
  await leave(page);
  t.check("カレンダー：日を押すとその日の行に。＋の「予定」はその日で開く", c2.sel === "2026-12-11" && c2.rows.join() === "試験のランチ|11:30・会う予定さん・試験の店|近況を聞く+本を返す" && c3 === "予定|2026-12-11", JSON.stringify([c2.rows, c3]));
  await page.click("#screen-social .sc-cal-nav .js-next"); await calm(page);
  const c4 = (await cal()).title;
  await page.click("#screen-social .sc-cal-nav .js-now"); await calm(page);
  const c5 = (await cal()).title;
  await page.click("#screen-social .sc-plans .js-mode"); await calm(page);
  t.check("カレンダー：次の月・題で今月へ、「一覧」で戻る", c4 === "2027年1月" && c5 === "2026年12月" && !(await page.$("#screen-social .sc-cal")), `${c4}|${c5}`);
  /* 上の日付を押す＝暦（どの席でも同じ）。ほかの面からでも これから の盤が開いてそこまで送り、もう一度で一覧へ。 */
  const c6 = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), press = () => document.querySelector("#head .js-day-title").click();
    KN.screens.social.toFace("log"); await wait(900); press(); await wait(1500);
    const cal = document.querySelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-cal"), box = cal && cal.closest(".sc-sheet").getBoundingClientRect(), r = cal && cal.querySelector(".cal-grid").getBoundingClientRect();
    const out = { face: KN.screens.social.face(), seen: !!r && r.top >= box.top && r.bottom <= box.bottom + 1, label: document.querySelector("#head .js-day-title").getAttribute("aria-label") };
    press(); await wait(700);
    out.back = !document.querySelector("#screen-social .sc-cal"); KN.app.scrollerOf(document.querySelector("#screen-social")).scrollTop = 0;
    return out;
  });
  t.check("上の日付を押すと予定の暦が開いて目の前に、もう一度で一覧", c6.face === "home" && c6.seen && c6.back && /タップで予定のカレンダーを表示/.test(c6.label), JSON.stringify(c6));

  /* ---------- 溜まったとき：やることは5件・前に過ぎたものはまとめて済・贈り合わない人の誕生日は低い一行・カレンダーは面の頭 ---------- */
  await page.evaluate(() => {
    const L = KN.store.social, today = KN.util.todayKey(), d = (n) => KN.social.addDays(today, n);
    KN.store.reset();
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    const todo = (title, n) => L.add("suggestions", { title, dueDate: d(n), startDate: d(-60), status: "open", source: "manual", owner: "self", why: "" });
    for (const n of [-40, -30, -20, -1, 2, 3, 4, 5, 6, 7]) todo(`用事${n}`, n);
    const born = (displayName, n) => L.add("people", { displayName, birthDate: `1990${d(n).slice(4)}` });
    born("友人 甲", 6);
    L.add("gifts", { direction: "given", personIds: [born("友人 乙", 8).id], item: "試験の品", occasion: "誕生日", date: d(-357) });
    KN.screens.social.toFace("know"); KN.screens.social.toFace("home");
  });
  await calm(page);
  const many = async () => ({ top: (await rowsIn(page, ".sc-todo > ul")).map((x) => x.split("|")[0]).join(), more: await page.evaluate(() => (document.querySelector("#screen-social .sc-todo .js-later summary") || {}).textContent || "") });
  const mn0 = await many();
  await page.click("#screen-social .sc-todo .js-later summary"); await calm(page);
  const mn1 = (await rowsIn(page, ".sc-todo .js-later")).map((x) => x.split("|")[0]).join();
  await page.click("#screen-social .sc-todo .js-clear"); await calm(page);
  const mn2 = { ...(await many()), open: await page.evaluate(() => KN.store.social.list("suggestions").filter((x) => x.status === "open").length) };
  await press(page, "元に戻す");
  const mn3 = await many();
  t.check("やることが溜まっても頭は5件（きのう過ぎたもの → 近い順）。14日より前に過ぎたものは畳みの終わりに、「まとめて完了」で片づき、元に戻せる",
    mn0.top === "用事-1,用事2,用事3,用事4,用事5" && mn0.more === "ほか5件" && mn1 === "用事6,用事7,用事-40,用事-30,用事-20" && mn2.more === "ほか2件" && mn2.open === 7 && mn3.more === "ほか5件", JSON.stringify([mn0, mn1, mn2, mn3]));
  const lo = await page.evaluate(() => { const row = (w) => [...document.querySelectorAll("#screen-social .sc-plans .sc-row")].find((r) => r.textContent.includes(w)), q = (r) => [r.querySelector(".sc-row-text").textContent, r.classList.contains("is-low"), !!r.querySelector(".sc-next"), Math.round(r.getBoundingClientRect().height)];
    const card = KN.socialDaily.card(null); return { a: q(row("友人 甲")), b: q(row("友人 乙")), day: card ? card.textContent : "" }; });
  t.check("誕生日：題は「だれ・何歳」。贈り合わない相手は44pxの低い一行で準備なし・当日まで daily に出ない。前に贈った人は準備つき",
    lo.a.join() === "友人 甲 36歳,true,false,44" && lo.b[0] === "友人 乙 36歳" && !lo.b[1] && lo.b[2] && lo.b[3] > 60 && !lo.day.includes("甲") && lo.day.includes("乙"), JSON.stringify(lo));
  /* 贈り合わない相手の当日の誕生日は、今日の件数（三件）がほかで埋まっていても daily に出る。 */
  const bd = await page.evaluate(() => { const L = KN.store.social, t = KN.util.todayKey(), id = L.add("people", { displayName: "友人 丙", birthDate: `1990${t.slice(4)}` }).id, rows = [...KN.socialDaily.card(null).querySelectorAll(".sd-row")].map((r) => [...r.querySelectorAll(".sd-t, .sd-tag")].map((e) => e.textContent).join("/")); L.remove("people", id); return rows; });
  t.check("友人の誕生日の当日は、ほかの用事が件数いっぱいでも daily に出る（だれ・何歳）", bd.includes("友人 丙 36歳/誕生日") && bd.filter((x) => /^用事/.test(x)).length === 3, JSON.stringify(bd));
  const spot = () => page.evaluate(() => { const s = document.querySelector("#screen-social .sc-sheet:not(.sc-ghost)"); return [s.querySelector(".sc-home .sc-part[aria-label]").getAttribute("aria-label"), Math.round(s.scrollTop), Math.round(s.querySelector(".sc-plans").getBoundingClientRect().top)]; });
  await page.evaluate(() => { document.querySelector("#screen-social .sc-sheet:not(.sc-ghost)").scrollTop = 160; }); await calm(page);
  await page.click("#screen-social .sc-plans .js-mode"); await calm(page);
  const at1 = await spot();
  await page.click("#screen-social .sc-plans .js-mode"); await calm(page);
  const at2 = await spot();
  t.check("カレンダーは面のいちばん上に出て、「一覧」へ戻ると、押した見出しは同じ高さのまま", at1[0] === "カレンダー" && at1[1] === 0 && at2[0] === "やること" && at2[1] > 0 && Math.abs(at2[2] - at1[2]) <= 1, JSON.stringify([at1, at2]));

  /* ---------- Phase 5B：daily との連携（板の升になるのは時刻のある予定だけ・板のすぐ下の一行・週と月の重ね・オフ） ---------- */
  await page.evaluate(() => {
    const L = KN.store.social, today = KN.util.todayKey(), d = (n) => KN.social.addDays(today, n);
    KN.store.reset();
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    L.add("people", { displayName: "今日の誕生日さん", birthMonthDay: today.slice(5) });
    const g = L.add("people", { displayName: "贈り主さん" });
    L.add("gifts", { direction: "received", personIds: [g.id], item: "試験の品", occasion: "お土産", date: d(-5), thanks: "none", thanksDue: d(-2) });
    L.add("interactions", { date: today, time: "18:00", personIds: [g.id], summary: "試験の約束", planned: true });
    L.add("gifts", { direction: "planned", personIds: [g.id], item: "試験の菓子", occasion: "その他", date: today });
    L.add("interactions", { date: today, personIds: [g.id], summary: "時刻なしの会", planned: true });
    L.add("interactions", { date: today, personIds: [g.id], summary: "二重の会", planned: true });
    KN.store.addTodo({ title: "二重の会", due: today, kind: "event" });
    KN.app.showScreen("todo");
  });
  await calm(page);
  const dc = await page.evaluate(() => {
    const S = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), plans = [...S.querySelectorAll(".tl-list > .tl-row.is-social")], plan = plans[0], head = S.querySelector(".sd-card .js-home"), R = (e) => e.getBoundingClientRect();
    return { plan: plans.length === 1 && [plan.dataset.at, plan.querySelector(".item-name").textContent.trim(), plan.querySelector(".tl-by").textContent.trim(), !!plan.querySelector(".check")].join("|"),
      head: head && head.textContent.replace(/\s+/g, " ").trim(), open: head && head.getAttribute("aria-expanded"), rows: S.querySelectorAll(".sd-row").length,
      place: head ? R(head).top >= R(S.querySelector(".tl-list")).bottom - 1 && R(head).bottom <= R(S.querySelector(".tl-someday-sec")).top + 1 : null };
  });
  t.check("daily の今日：板の升になるのは、時刻を決めた予定だけ（丸つき）", dc.plan === "1080|試験の約束|贈り主さん|true", JSON.stringify(dc));
  t.check("daily の今日（電話）：準備と日付だけのものは板のすぐ下の一行。畳んだまま、いちばん近い日と名・ほかの数", /^social ?今日 (試験の菓子|時刻なしの会) ?ほか4件$/.test(dc.head) && dc.open === "false" && dc.rows === 0 && dc.place, JSON.stringify(dc));
  await page.click("#screen-todo .day-slide:not(.is-peek) .sd-card .js-home"); await calm(page);
  const dr = await page.evaluate(() => [...document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .sd-card .sd-row")].map((e) => e.querySelector(".sd-t").textContent.trim() + (e.querySelector(".check") ? "○" : "")));
  t.check("押すとその場で開き、今日のものが先、あとは日の近い順。丸は渡す物・会う予定・用事、daily に同じ題の予定があれば出さない", dr.length === 5 && ["試験の菓子○", "時刻なしの会○", "今日の誕生日さん○"].every((x) => dr.indexOf(x) >= 0 && dr.indexOf(x) < 3) && /^お礼.*○$/.test(dr[3]) && dr[4] === "親戚の子への贈り物を決めて送る○", JSON.stringify(dr));
  await page.click("#screen-todo .day-slide:not(.is-peek) .sd-row[data-own='gift'] .check");
  await until(page, () => KN.store.social.list("gifts").some((g) => g.item === "試験の菓子" && g.direction === "given")); await calm(page);
  const gv = await page.evaluate(() => ({ row: !!document.querySelector("#screen-todo .sd-row[data-own='gift']"), say: [...document.querySelectorAll(".toast")].pop().textContent.replace(/\s+/g, " ") }));
  t.check("渡す物は丸で「あげた」に。一行から外れ、元に戻せる", !gv.row && /「あげた」にしました.*元に戻す/.test(gv.say), JSON.stringify(gv));
  /* 札の置き場：電話は隣の札と同じ左右、見開き（820）は頁の中（段の三つ目の列になると、頁が端の細い帯に潰れる）。 */
  const place = () => page.evaluate(() => {
    const c = document.querySelector("#screen-todo .day-slide:not(.is-peek) .sd-card"), s = c.closest(".day-slide"), f = s.querySelector(".tk-facing"), R = (e) => e.getBoundingClientRect();
    const off = [...c.querySelectorAll(".sd-hit")].map((h) => { const k = [...h.children].map(R); return Math.abs((Math.min(...k.map((x) => x.top)) + Math.max(...k.map((x) => x.bottom)) - R(h).top - R(h).bottom) / 2); });
    const one = [...c.querySelectorAll(".sd-hit")].filter((h) => h.querySelector(".sd-tag") && R(h.querySelector(".sd-tag")).top < R(h.querySelector(".sd-t")).bottom - 2).length;   // 題と副が横に並んだ行
    return { one, l: Math.round(R(c).left), r: Math.round(innerWidth - R(c).right), off: Math.round(Math.max(...off)), over: s.scrollWidth - s.clientWidth, page: f && f.contains(c) ? Math.round(R(f).width) : 0 };
  });
  const seat = page.viewportSize(), phone = await place();
  t.check("電話の札は端から端まで・字は行の真ん中", phone.l === 0 && phone.r === 0 && phone.off <= 2 && !phone.one, JSON.stringify(phone));
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForFunction(() => document.querySelector("#screen-todo .day-slide:not(.is-peek) .tk-facing"), null, { timeout: 4000 }).catch(() => {}); await calm(page);
  const pad = await place();
  t.check("iPad の縦の見開き：札は右の頁の中で、頁の幅を取らない。どの行も副は題の下", pad.page > 260 && pad.over === 0 && !pad.one, JSON.stringify(pad));
  await page.setViewportSize(seat); await calm(page);
  await page.click("#screen-todo .day-slide:not(.is-peek) .tl-row.is-social .tl-open"); await calm(page);
  const dp = await page.evaluate(() => [document.querySelector(".sheet .sheet-title").textContent, document.querySelector(".sheet .js-sum").value].join("|"));
  await leave(page);
  t.check("表の中の自分の予定を押すと、その予定の紙", dp === "予定|試験の約束", dp);
  const hid = await page.evaluate(async () => {
    const L = KN.store.social, by = () => document.querySelector("#screen-todo .day-slide:not(.is-peek) .tl-row.is-social .tl-by").textContent.trim();
    L.setSettings({ maskNames: true }); await window.__quiet(); const on = by();
    L.setSettings({ maskNames: false }); await window.__quiet(); return [on, by()];
  });
  t.check("設定「続柄で出す」は、表の中の自分の予定にも効く（外すと戻る）", hid[0] && !hid[0].includes("贈り主さん") && hid[1] === "贈り主さん", JSON.stringify(hid));
  await page.click("#screen-todo .sd-card .sd-row:has-text('お礼') .js-done");
  await calm(page);
  const dd = await page.evaluate(() => ({ g: KN.store.social.list("gifts")[0].thanks, rows: [...document.querySelectorAll("#screen-todo .sd-card .sd-t")].map((e) => e.textContent.trim()),
    acts: [...[...document.querySelectorAll(".toast")].pop().querySelectorAll(".toast-action")].map((b) => b.textContent.trim()).join("+") }));
  t.check("札の「済」で贈答をお礼済にし、札から外れる（組み直される）。一言に「書く」", dd.g === "done" && !dd.rows.some((x) => /^お礼/.test(x)) && dd.rows.includes("今日の誕生日さん")
    && dd.acts === "元に戻す+記録する", JSON.stringify(dd));
  await page.click('#screen-todo .seg-btn[data-face="week"]');
  await calm(page);
  const wk = await page.evaluate(() => [...document.querySelectorAll("#screen-todo .wk-ev.is-social .wk-n")].map((e) => e.textContent.trim()));
  t.check("週：social の行事と自分の予定が重なる", wk.some((x) => /^誕生日 今日の誕生日さん/.test(x)) && wk.some((x) => /試験の約束/.test(x)), JSON.stringify(wk));
  await page.click("#screen-todo .wk-ev.is-social:has-text('今日の誕生日さん')");
  await calm(page);
  t.check("重ねた行を押すと提案の紙が開く", await page.evaluate(() => !!document.querySelector(".sheet .sc-reacts")));
  await page.keyboard.press("Escape");
  await calm(page);
  const count = () => page.evaluate(() => document.querySelectorAll("#screen-todo .wk-ev.is-social").length), only = [await count()];
  for (let i = 0; i < 2; i++) { await page.click("#screen-todo .wk-work"); await calm(page); only.push(await count()); }
  t.check("「仕事」だけのあいだは、週にも重ねない（今日の面と同じ）", only[0] > 0 && only[1] === 0 && only[2] === only[0], only.join());
  await page.click('#screen-todo .seg-btn[data-face="month"]');
  await calm(page);
  const mo = await page.evaluate(() => document.querySelectorAll("#screen-todo .mo .wk-ev.is-social").length);
  t.check("月：social の行も重なる", mo >= 1, String(mo));
  await page.evaluate(() => KN.store.social.setSettings({ dailyOverlay: false }));
  await calm(page);
  const off = await page.evaluate(() => document.querySelectorAll("#screen-todo .wk-ev.is-social").length);
  t.check("設定の「週・月に重ねる」をオフにすると重ならない", off === 0, String(off));
  await page.evaluate(() => KN.store.social.setSettings({ dailyOverlay: true }));
  await page.click('#screen-todo .seg-btn[data-face="today"]');
  await calm(page);

  /* ---------- Phase 5B：あいさつ状（家×年・喪中・宛名CSV）と家族年表 ---------- */
  const yr0 = await page.evaluate(() => {
    const L = KN.store.social, y = +KN.util.todayKey().slice(0, 4);
    KN.store.reset();
    const me = L.add("people", { displayName: "試験の自分", roles: ["self"], birthDate: `${y - 40}-03-03` });
    const h = L.add("households", { name: "試験のわが家", flags: {} });
    L.update("people", me.id, { householdId: h.id });
    L.add("people", { displayName: "試験の子", roles: ["child"], householdId: h.id, sex: "female", birthDate: `${y - 2}-06-01` });
    L.add("people", { displayName: "試験の故人", deathDate: `${y - 1}-02-02` });
    L.add("households", { name: "年賀の家", address: "試験の住所1", flags: { sendsNengajo: true } });
    L.add("households", { name: "=式の家", address: "試験の住所2", flags: { sendsNengajo: true } });
    KN.app.showScreen("social");
    KN.screens.social.toFace("home");
    return y;
  });
  await calm(page);
  await page.evaluate(() => KN.screens.social.toFace("greet"));
  await calm(page);
  const gr = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-greet-row")].map((r) => [r.querySelector(".sc-row-text").textContent.trim(), [...r.querySelectorAll(".chip")].map((c) => c.textContent.trim()).join("/"), r.closest(".sc-part").getAttribute("aria-label")]));
  const grH = await page.$$eval("#screen-social .sc-greet .sc-h", (es) => es.map((e) => e.textContent.replace(/\s+/g, " ").trim()).join("|"));
  t.check("年賀状など：家ごとに 出した・もらった・喪中（寒中・暑中は要る家と季節だけ）。年賀状を出す家は「送る家」に、出した数つき。わが家は表に出ない（B12）",
    gr.length === 2 && !gr.some((x) => /わが家/.test(x[0])) && gr.every((x) => x[1] === "出した/もらった/喪中" && x[2] === "送る家") && /^送る家 ?出した 0\/2軒$/.test(grH), JSON.stringify([gr, grH]));
  await page.click("#screen-social .sc-greet-row:has-text('年賀の家') .chip[data-id=nengajoSent]");
  await calm(page);
  await page.click("#screen-social .sc-greet-row:has-text('年賀の家') .chip[data-id=mourning]");
  await calm(page);
  const gs = await page.evaluate((y) => { const row = [...document.querySelectorAll("#screen-social .sc-greet-row")].find((r) => /年賀の家/.test(r.textContent));
    return { g: KN.store.social.list("households").find((h) => h.name === "年賀の家").greetings, tag: KN.socialRules.sendsTo(KN.screens.social.ruleCtx(), "annual.nengajo", "sendsNengajo", y).some((h) => h.name === "年賀の家"), part: row.closest(".sc-part").getAttribute("aria-label"),
      off: row.querySelector(".chip[data-id=nengajoSent]").disabled, kan: !!row.querySelector(".chip[data-id=kanchuSent]") }; }, yr0);
  t.check("札を押すと家の greetings に書く。喪中にすると宛名から外れ（行は動かない）、出したは押せず、寒中が出る",
    gs.g.length === 1 && gs.g[0].year === yr0 && gs.g[0].nengajoSent === true && gs.g[0].mourning === true && !gs.tag && gs.part === "送る家" && gs.off && gs.kan, JSON.stringify(gs));
  const csv = await page.evaluate(() => KN.social.addressCsv(KN.store.social.list("households").filter((h) => h.address)));
  t.check("宛名の CSV：宛名・住所、式に読まれる字は ' を付ける", csv.startsWith("宛名,住所\r\n") && csv.includes("年賀の家,試験の住所1") && csv.includes("'=式の家,試験の住所2"), JSON.stringify(csv));
  const dlp = page.waitForEvent("download", { timeout: 5000 }).catch(() => null);
  await page.click("#screen-social .js-address");
  const dlf = await dlp;
  t.check("宛名を書き出す：kurashi-social-nengajo-年.csv（喪中の家は入らない）", !!dlf && dlf.suggestedFilename() === `kurashi-social-nengajo-${yr0}.csv`, dlf ? dlf.suggestedFilename() : "なし");
  await page.evaluate(() => KN.screens.social.toFace("chart"));
  await calm(page);
  const ch = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-chart .sc-week")].map((w) => [w.dataset.year, [...w.querySelectorAll(".sc-row")].map((r) => r.textContent.replace(/\s+/g, ""))]));
  const at = (y) => (ch.find((c) => +c[0] === y) || [0, []])[1].join("|");
  t.check("家族年表：10年分。子の七五三（3歳）・入園、故人の一周忌", ch.length >= 8 && /試験の子.*七五三（3歳）/.test(at(yr0 + 1)) && /試験の子.*入園/.test(at(yr0 + 2)) && /試験の故人一周忌/.test(at(yr0)), JSON.stringify(ch).slice(0, 600));
  await page.click("#screen-social .sc-chart .sc-row:has-text('試験の子') .sc-row-hit");
  await calm(page);
  const chGo = await page.evaluate(() => ({ face: KN.screens.social.face(), sheet: !!document.querySelector(".sheet .sc-form") }));
  t.check("A0 B11：年表に「0〜2歳児」の字が無く、行を押すと人の頁（直す紙ではない）", !/\d歳児/.test(JSON.stringify(ch)) && chGo.face === "person" && !chGo.sheet, JSON.stringify(chGo));
  const kidA0 = await page.evaluate(async () => {
    const L = KN.store.social, P = L.list("people"), me = P.find((p) => p.displayName === "試験の自分"), k = P.find((p) => p.displayName === "試験の子");
    L.update("people", k.id, { relations: [{ toPersonId: me.id, kind: "parent" }] });
    const wait = () => window.__quiet(), empty = (q) => { const e = document.querySelector(`#screen-social ${q} .empty`);
      return e ? [!!e.querySelector(".empty-art svg, .empty-art img"), e.querySelector(".empty-title").textContent.trim()].join(":") : ""; };
    KN.socialKids.open(k.id, "words"); await wait(); const w = empty(".sc-words");
    KN.screens.social.toFace("home"); KN.socialKids.open(k.id, "circle"); await wait(); const c = empty(".sc-circle");
    KN.screens.social.openPerson(me.id); await wait();
    const sec = document.querySelector('#screen-social .sc-part[aria-label="家族・関係"]');
    const kin = sec ? [...sec.querySelectorAll("li")].map((x) => x.textContent.replace(/\s+/g, "")).filter((x) => /試験の子/.test(x))[0] || "" : "";
    return { w, c, kin };
  });
  t.check("A0 B14：空の子どもの頁（ことば・先生・友だち）は絵と「〜はありません」", kidA0.w === "true:ことばの記録はありません" && kidA0.c === "true:先生・友だちの登録はありません", JSON.stringify(kidA0));
  t.check("A0 B13：人の頁の家族・関係はその人から見た呼び方（子→娘）", /娘/.test(kidA0.kin), JSON.stringify(kidA0));
  await page.evaluate(() => KN.screens.social.toFace("home"));
});

part("記録", { at: [2026, 12, 8] }, async ({ page, t }) => {
  /* ---------- 会った・予定の紙：日の札・もらった物とあげた物を一度に・読み返す・直す・消す・日が過ぎれば記録へ ---------- */
  await page.evaluate(() => { const L = KN.store.social; KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    const h = L.add("households", { name: "試験の家", address: "試験市1-2" });
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    for (const n of ["甲", "乙"]) L.add("people", { displayName: `試験の${n}`, householdId: h.id });
    KN.app.showScreen("social"); KN.screens.social.toFace("home"); });
  await calm(page);
  const title = () => page.evaluate(() => (document.querySelector(".sheet .sheet-title") || {}).textContent || ""), n = () => page.evaluate(() => ["interactions", "gifts"].map((k) => KN.store.social.list(k).length).join());
  const who = async (...ns) => { for (const x of ns) await page.click(`.sheet .js-who button:has-text("${x}")`); };
  const gone = async () => { await page.click(".sheet .js-menu"); await calm(page); await page.click('.note-pop-item:has-text("削除")'); await calm(page); };
  await addBy(page, "", "meet");
  const mt0 = [await title(), await page.inputValue(".sheet .js-date")].join("|");
  await page.fill(".sheet .js-sum", "試験の初誕生の会");
  await page.click(".sheet .js-date + .when-btn"); await calm(page);
  const nearC = await page.evaluate(() => [...document.querySelectorAll(".pop-cal-chips .chip")].map((b) => b.textContent.trim()).join());
  await page.locator(".pop-cal-chips .chip", { hasText: /^\s*昨日\s*$/ }).click(); await calm(page);
  await who("試験の甲", "試験の乙");
  await page.fill(".sheet .js-place", "試験の店");
  const line = async (dir, item, yen) => { await page.click(`.sheet .js-adds [data-dir="${dir}"]`); const l = page.locator(".sheet .sc-line").last(); await l.locator(".js-li").fill(item); if (yen) await l.locator(".js-la").fill(yen); };
  await line("received", "試験の積み木", "3,000円"); await line("received", "試験の服"); await line("given", "試験のおみやげ", "500");
  const ln = await page.evaluate(() => [[...document.querySelectorAll(".sheet .sc-line .js-lw")].map((b) => b.textContent.trim()).join(), document.querySelector('.sheet .js-occ [aria-pressed="true"]')?.textContent.trim()].join("|"));
  await save(page);
  t.check("会ったの紙：日は今日から・札は 今日・昨日・おととい。もらった物は一人ずつ順に、あげた物は「みんな」、きっかけは内容から",
    mt0 === "会った|2026-12-08" && nearC === "今日,昨日,おととい" && ln === "試験の甲から,試験の乙から,みんなへ|初誕生", JSON.stringify([mt0, nearC, ln]));
  const mg = await page.evaluate(() => { const L = KN.store.social, i = L.list("interactions")[0]; return { i: [i.date, i.summary, i.place, i.personIds.length].join(),
    g: L.list("gifts").map((g) => [g.direction, g.item, g.amount, g.date, g.personIds.length, g.occasion, g.meetId === i.id, g.thanksDue || ""].join()).sort().join("|") }; });
  t.check("保存で、会った一件と物が一件ずつ（会と結び、もらった物にはお礼の期限）", mg.i === "2026-12-07,試験の初誕生の会,試験の店,2"
    && mg.g === "given,試験のおみやげ,500,2026-12-07,2,初誕生,true,|received,試験の服,,2026-12-07,1,初誕生,true,2026-12-10|received,試験の積み木,3000,2026-12-07,1,初誕生,true,2026-12-10", JSON.stringify(mg));
  await press(page, "元に戻す");
  const n0 = await n();
  await page.evaluate(() => { const L = KN.store.social; for (const k of ["interactions", "gifts"]) for (const x of L.list(k, { all: true })) L.restore(k, x.id); });
  await goFace(page, "log");
  const lr = await rowsIn(page, ".sc-log");
  t.check("「元に戻す」で会も物もみな外れる", n0 === "0,0", n0);
  t.check("記録：会った内容・相手（家の全員なら家の名）・場所と、もらった物・あげた物が日の順に一本で読める", lr.length === 4 && lr.includes("2026-12-07>試験の初誕生の会|会った 試験の家・試験の店|") && lr.some((x) => /^2026-12-07>試験の積み木\|もらった 試験の甲・初誕生\|/.test(x)), JSON.stringify(lr));
  const od = await page.evaluate(async () => {
    const L = KN.store.social, x = L.add("interactions", { date: "2025-10-01", summary: "試験の去年", personIds: [] }), at = () => [document.querySelector("#screen-social .js-order").textContent, ...[...document.querySelectorAll("#screen-social .sc-log-mon h3 span:first-child")].map((e) => e.textContent)].join(), turn = async () => { document.querySelector("#screen-social .js-order").click(); await window.__quiet(); };
    await window.__quiet();
    const a = at(); await turn(); const b = at(), kept = L.settings().logOld; KN.screens.social.toFace("home"); KN.screens.social.toFace("log"); await window.__quiet(); const c = at(); await turn(); const d = at(); L.remove("interactions", x.id); await window.__quiet();
    return { a, b, c, d, kept };
  });
  t.check("記録の並び：いつもは新しい順。押すと古い順になり、面を替えても残る", od.a === "新しい順,12月,2025年10月" && od.b === "古い順,2025年10月,2026年12月" && od.c === od.b && od.d === od.a && od.kept === true, JSON.stringify(od));
  const openMeet = async () => { await page.click('#screen-social .sc-log .sc-row[data-kind="meet"] .sc-row-hit'); await calm(page); };
  await openMeet();
  const had = await page.evaluate(() => [...document.querySelectorAll(".sheet .js-had .sc-row-text")].map((e) => e.textContent.trim()).sort().join());
  await setWhen(page, ".sheet .js-date", "2026-12-06"); await page.fill(".sheet .js-memo", "試験のメモ"); await save(page);
  const mv = await page.evaluate(() => [...new Set([...KN.store.social.list("interactions"), ...KN.store.social.list("gifts")].map((x) => x.date))].join());
  await press(page, "元に戻す");
  const mb = await page.evaluate(() => [...new Set([...KN.store.social.list("interactions"), ...KN.store.social.list("gifts")].map((x) => x.date))].join());
  t.check("会ったを押すと直せる：その会の物も並び、日を直すと物の日も一緒に動く（元に戻すで戻る）", had === "試験のおみやげ,試験の服,試験の積み木" && mv === "2026-12-06" && mb === "2026-12-07", JSON.stringify([had, mv, mb]));
  await openMeet(); await page.click('.sheet .js-had .sc-row:has-text("試験の服") .sc-row-hit'); await calm(page);
  const gt = await title(); await leave(page);
  await openMeet(); await gone();
  const n1 = await n(); await press(page, "元に戻す");
  t.check("会の物を押すとその贈り物の紙・会ったは頭の ⋯ で消せて、元に戻せる", gt === "試験の服" && n1 === "0,3" && (await n()) === "1,3", JSON.stringify([gt, n1]));

  await goFace(page, "home");
  await addBy(page, "", "plan");
  const p0 = [await title(), await page.inputValue(".sheet .js-date"), await page.$$eval(".sheet .js-adds .chip", (es) => es.map((e) => e.textContent.trim()).join())].join("|");
  await page.fill(".sheet .js-sum", "試験の昼"); await who("試験の甲"); await save(page);
  const p1 = await page.evaluate(() => [...document.querySelectorAll(".toast")].pop().textContent.trim());
  await page.click(".sheet .js-date + .when-btn"); await calm(page);
  await page.locator(".pop-cal-chips .chip", { hasText: /^\s*明日\s*$/ }).click(); await calm(page);
  await setWhen(page, ".sheet .js-time", "11:30"); await line("planned", "試験の手みやげ"); await save(page);
  const p2 = await rowsIn(page, ".sc-plans");
  t.check("予定の紙：日は空から（選ばずに保存すると訊く）、時刻・渡す物。保存で「これから」に並ぶ", p0 === "予定||渡す物" && /日付を選択してください/.test(p1)
    && p2.includes("2026-12-09>試験の昼|11:30・試験の甲|") && p2.some((x) => /^2026-12-09>試験の手みやげ\|試験の甲へ/.test(x)), JSON.stringify([p0, p1, p2]));
  await addBy(page, "", "plan"); await page.fill(".sheet .js-sum", "試験の夜"); await setWhen(page, ".sheet .js-date", "2026-12-08"); await save(page);
  await addBy(page, "", "meet"); await page.fill(".sheet .js-sum", "試験の朝"); await save(page);
  const today = async () => [(await rowsIn(page, ".sc-plans")).filter((x) => /試験の[朝夜昼]/.test(x)).map((x) => x.slice(5, 16)).join(), (await goFace(page, "log"), await rowsIn(page, ".sc-log")).filter((x) => /試験の[朝夜昼]/.test(x)).map((x) => x.slice(5, 16)).join()].join("／");
  const td = await today();
  await page.clock.setFixedTime(new Date(2026, 11, 10, 9, 0)); await goFace(page, "home");
  const te = await today();
  t.check("今日の「予定」はこれから・今日の「会った」は記録。日が過ぎれば、書き直さずに記録へ移る", td === "12-08>試験の夜|,12-09>試験の昼|／12-08>試験の朝|" && te === "／12-09>試験の昼|,12-08>試験の夜|,12-08>試験の朝|", `${td} → ${te}`);
  const re = await page.evaluate(async () => {
    const L = KN.store.social, now = KN.util.todayKey(), r = L.add("interactions", { date: KN.social.addDays(now, 1), summary: "試験の繰り上げ", personIds: [] });
    KN.socialLog.meetSheet(r.id); await window.__quiet();
    const f = document.querySelector(".sheet .js-date"); f.value = now; for (const k of ["input", "change"]) f.dispatchEvent(new Event(k, { bubbles: true }));
    document.querySelector(".sheet .js-ok").click(); await window.__quiet();
    const x = L.get("interactions", r.id), out = [x.date === now, KN.socialLog.ahead(x, now)].join(); L.remove("interactions", r.id); return out;
  });
  t.check("今日つくった予定の日を今日へ直しても、まだ「これから」（会ったに回らない）", re === "true,true", re);
  await goFace(page, "home");
  const gv = (await rowsIn(page, ".sc-todo")).find((x) => /手みやげ/.test(x));
  await tick(page, '#screen-social .sc-todo .sc-row[data-kind="gift"] .check');
  const gd = await page.evaluate(() => { const g = KN.store.social.list("gifts").find((x) => x.item === "試験の手みやげ"); return [g.direction, g.date].join(); });
  t.check("日の来た「渡す物」はやることへ。丸で「あげた」に（日はそのまま）", /^試験の手みやげ\|試験の甲へ/.test(gv || "") && gd === "given,2026-12-09" && (await acts(page)) === "元に戻す+編集", JSON.stringify([gv, gd]));

  /* ---------- 近況：種類なしは人に一行・記録の面で読めて、直せて、消せる ---------- */
  await addBy(page, "試験の乙 引っ越した", "news");
  const nw = await page.evaluate(() => [document.querySelector(".sheet .sheet-title").textContent, document.querySelector(".sheet .js-memo").value, [...document.querySelectorAll('.sheet .js-who [aria-pressed="true"] > span:not(.sc-face)')].map((b) => b.textContent.trim()).join()].join("|"));
  await save(page); await goFace(page, "log");
  const nr = (await rowsIn(page, ".sc-log")).filter((x) => /引っ越した/.test(x)).join();
  await page.click('#screen-social .sc-log .sc-row:has-text("引っ越した") .sc-row-hit'); await calm(page);
  await page.fill(".sheet .js-t", "引っ越しを考えている"); await save(page);
  const ne = await page.evaluate(() => KN.store.social.list("people").flatMap((p) => p.updates || []).map((u) => u.text).join());
  await page.click('#screen-social .sc-log .sc-row:has-text("引っ越し") .sc-row-hit'); await calm(page); await gone();
  const ng = await page.evaluate(() => KN.store.social.list("people").flatMap((p) => p.updates || []).length); await press(page, "元に戻す");
  t.check("近況：字から相手と内容が入り、記録に出る。押すと直せて、消せて、元に戻せる", nw === "近況|引っ越した|試験の乙" && nr === "2026-12-10>引っ越した|近況 試験の乙|" && ne === "引っ越しを考えている" && ng === 0
    && (await page.evaluate(() => KN.store.social.list("people").flatMap((p) => p.updates || []).length)) === 1, JSON.stringify([nw, nr, ne, ng]));

  /* ---------- 連絡先：人の紙で入れると、人の頁に電話・メッセージ・メール・LINE・地図のボタン。知らない種類は消さない ---------- */
  const pid = await page.evaluate(() => { const p = KN.store.social.list("people").find((x) => x.displayName === "試験の甲"); KN.store.social.update("people", p.id, { contacts: [{ kind: "fax", value: "試験" }], askNext: ["試験の話"] }); KN.screens.social.openPerson(p.id); return p.id; });
  await calm(page);
  await page.click("#screen-social .sc-page-h .js-edit"); await calm(page);
  for (const [k, v] of [["tel", "090-0000-0000"], ["mail", "a@example.com"], ["line", "https://line.me/ti/p/x"]]) await page.fill(`.sheet .js-c-${k}`, v);
  await save(page);
  const rh = await page.evaluate((id) => ({ c: KN.store.social.get("people", id).contacts.map((x) => x.kind).sort().join(), a: [...document.querySelectorAll("#screen-social .sc-reach a")].map((e) => `${e.textContent.trim()}=${e.getAttribute("href").replace(/\?.*/, "")}`).join("|") }), pid);
  t.check("連絡先：人の頁に 電話・メッセージ・メール・LINE・地図。前からある知らない種類は残る", rh.c === "fax,line,mail,tel" && rh.a === "電話=tel:09000000000|メッセージ=sms:09000000000|メール=mailto:a@example.com|LINE=https://line.me/ti/p/x|地図=https://maps.apple.com/", JSON.stringify(rh));
  await tick(page, '#screen-social .sc-part[aria-label="次に会ったら"] .check');
  const ak = await page.evaluate((id) => KN.store.social.get("people", id).askNext.length, pid);
  await press(page, "記録する");
  const aw = await page.evaluate(() => [document.querySelector(".sheet .sheet-title").textContent, document.querySelector(".sheet .js-sum").value].join("|"));
  await leave(page);
  t.check("次に会ったら：丸で済・「書く」で会ったの紙へ", ak === 0 && aw === "会った|試験の話", JSON.stringify([ak, aw]));

  /* ---------- 相談したいこと → 決めたこと（読み返せる・直せる）、連絡先と置き場所、記念日 ---------- */
  await goFace(page, "agenda");
  await page.click("#dock .js-new"); await calm(page);
  await page.fill(".sheet .js-text", "試験の相談"); await save(page);
  await tick(page, "#screen-social .sc-ops .sc-row .check"); await press(page, "記録する");
  const dc0 = [await title(), await page.inputValue(".sheet .js-text")].join("|");
  await page.fill(".sheet .js-reason", "試験の理由"); await save(page);
  const ag = await page.evaluate(() => KN.store.social.list("agenda").length);
  await goFace(page, "decided");
  const dr = (await rowsIn(page, ".sc-ops")).join();
  await page.click("#screen-social .sc-ops .sc-row-hit"); await calm(page);
  await page.fill(".sheet .js-rejected", "試験の別案"); await save(page);
  t.check("相談 → 丸で済・「書く」で決めたことの紙 → 相談から外れて、決めたことの頁で読めて直せる", dc0 === "決めたこと|試験の相談" && ag === 0 && dr === "2026-12-10>試験の相談|試験の理由|" && (await rowsIn(page, ".sc-ops")).join() === "2026-12-10>試験の相談|試験の理由・見送り：試験の別案|", JSON.stringify([dc0, ag, dr]));
  await goFace(page, "info");
  await page.evaluate(() => KN.store.social.add("info", { kind: "doctor", label: "試験の古い病院", value: "古い番号", visibility: "couple" }));
  await page.click("#dock .js-new"); await calm(page);
  await page.fill(".sheet .js-label", "試験の病院"); await page.fill(".sheet .js-value", "090-0000-試験"); await page.click('.sheet .js-kind .chip[data-id="doctor"]'); await save(page);
  await page.click('#screen-social .sc-ops .sc-row:has-text("試験の古い病院") .sc-row-hit'); await calm(page); await page.fill(".sheet .js-value", "新しい番号"); await save(page);
  const inf = await page.evaluate(() => { const L = KN.store.social, S = KN.screens.social;
    return { rec: L.list("info").map((x) => [x.kind, x.label, x.value, x.visibility || ""].join()).sort().join("|"), rows: document.querySelector("#screen-social .sc-ops").textContent,
      brief: KN.socialAi.brief("today", { ...S.ruleCtx(), today: KN.util.todayKey(), holds: [], trips: [], ai: [] }, { level: 1, considerations: true, amounts: true }).text }; });
  t.check("連絡先と置き場所：行には名前だけ・AI のブリーフにも入らない。前からある「範囲」の印は直しても残る", inf.rec === "doctor,試験の古い病院,新しい番号,couple|doctor,試験の病院,090-0000-試験,self" && /試験の病院/.test(inf.rows) && !/090-0000|新しい番号/.test(inf.rows) && !/試験の病院|090-0000/.test(inf.brief), JSON.stringify(inf).slice(0, 400));
  const an = await page.evaluate(() => { const O = KN.socialOps, day = "2027-01-10"; return { a: O.anniversaries({ weddingDate: "2020-05-03", annivs: [{ id: "x", label: "試験の日", date: "2021-02-01" }] }, day).map((x) => [x.label, x.date, x.years].join()).join("|"),
    md: [O.nextMd("02-29", "2027-01-10"), O.nextMd("02-29", "2027-03-01"), O.nextMd("01-10", day), O.nextMd("01-09", day)].join() }; });
  t.check("記念日の計算：結婚記念日と自由な記念日の次の日と年数、2/29 と過ぎた日は次の年", /結婚記念日,2027-05-03,7/.test(an.a) && /試験の日,2027-02-01,6/.test(an.a) && an.md === "2027-02-28,2028-02-29,2027-01-10,2028-01-09", JSON.stringify(an));
  await page.evaluate(() => { const L = KN.store.social, h = L.add("households", { name: "試験のわが家" }), me = L.list("people").find((p) => p.displayName === "試験の自分"); L.update("people", me.id, { householdId: h.id }); KN.screens.social.openHouse(h.id); });
  await calm(page);
  await page.click("#screen-social .sc-annivs .js-anniv"); await calm(page);
  await page.fill(".sheet .js-name", "試験の記念日"); await page.fill(".sheet .js-date", "2020/12/20"); await save(page);
  const av = await rowsIn(page, ".sc-annivs"); await goFace(page, "home");
  t.check("わが家の頁に記念日。足すと「これから」にも出る（何年目）", av.some((x) => /^試験の記念日\|.*6年目\|/.test(x)) && (await rowsIn(page, ".sc-plans")).includes("2026-12-20>試験の記念日|6年目|"), JSON.stringify(av));
  /* 一語（もらった）のあとの名が次の段へ落ちても、一字目が切れない（.sc-tag は左の 1em を切る）。会っただけの行は一段。 */
  await page.evaluate(() => { const L = KN.store.social, p = L.add("people", { displayName: "試験のとても長い名前の人" }), d = KN.util.todayKey();
    L.add("gifts", { direction: "received", date: d, item: "試験の長い品", occasion: "お歳暮", personIds: [p.id], thanks: "done" }); L.add("interactions", { date: d, type: "meet", personIds: [p.id], planned: false }); });
  await goFace(page, "log");
  const lg = await page.evaluate(() => { const B = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); };
    const xs = [...document.querySelectorAll("#screen-social .sc-log .sc-act-w + .sc-bit")].map((b) => { const g = b.closest(".sc-tag"), act = b.previousElementSibling; return { cut: B(b.lastChild).left < g.getBoundingClientRect().left + parseFloat(getComputedStyle(g).fontSize) - 0.5, down: B(b.lastChild).top > B(act).top + 8 }; });
    const met = [...document.querySelectorAll("#screen-social .sc-log .sc-row")].find((r) => r.querySelector(".sc-row-text").textContent === "試験のとても長い名前の人と会った");
    return { cut: xs.filter((x) => x.cut).length, down: xs.filter((x) => x.down).length, met: met && !met.querySelector(".sc-tag") }; });
  t.check("記録の行：長い名が次の段へ落ちても一字目から読める・「◯◯と会った」だけの行に二段目は無い", !lg.cut && lg.down >= 1 && lg.met === true, JSON.stringify(lg));
});

part("子ども", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* ---------- Phase 6：子ども（カード・節目と準備開始日・将来） ---------- */
  const kp = await page.evaluate(() => {
    const K = KN.socialKids, U = KN.social, today = "2026-12-08";
    const girl = { displayName: "架空の子", roles: ["child"], sex: "female", birthDate: "2024-06-01" };
    const rows = K.plan(girl, today), at = (l) => rows.find((x) => x.label === l) || {};
    const baby = K.plan({ roles: ["child"], birthDate: "2026-01-20" }, today);
    const s3of = (info) => (K.plan({ ...girl, birthDate: "2025-06-01", childInfo: info }, today).find((x) => x.label === "七五三（3歳）") || {}).date;
    const kazoe = { man: s3of({}), kazoe: s3of({ shichigosanBasis: "kazoe" }) };
    return { rows, s3: at("七五三（3歳）"), s3p: rows.find((x) => x.kind === "prep" && x.of === "七五三（3歳）"), nyu: at("入園（年少）"),
      shou: at("小学校入学"), rand: rows.find((x) => x.label === "ランドセル選び"), next: K.nextMark(rows), adult: at("成人（18歳）"),
      baby: baby.slice(0, 4), kazoe,
      born: K.plan({ roles: ["child"], sex: "female", birthDate: "2026-12-01" }, "2026-12-03").map((x) => `${x.kind === "prep" ? x.due : x.date} ${x.label}`).slice(0, 9), entry: U.entryYear("2024-06-01"), none: K.plan({ roles: ["child"] }, today).length };
  });
  t.check("節目：七五三（満3歳＝2027/11/15）と写真館の準備（180日前）・入園（年少）・小学入学とランドセル（年中の5月）・成人",
    kp.s3.date === "2027-11-15" && kp.s3p && kp.s3p.date === "2027-05-19" && kp.nyu.date === "2028-04-01" && kp.shou.date === `${kp.entry}-04-01`
    && kp.rand.date === `${kp.entry - 2}-05-01` && kp.adult.date === "2042-06-01" && kp.next.label === "七五三（3歳）", JSON.stringify(kp).slice(0, 900));
  t.check("節目：0歳は初誕生（1歳）と、始まった準備（60日前）が頭に。数え年なら七五三は1年早い。誕生日が無ければ空",
    kp.baby[0].kind === "prep" && kp.baby[0].label === "初誕生の段取り" && kp.baby.some((x) => x.label === "初誕生（1歳）")
    && kp.kazoe.man === "2028-11-15" && kp.kazoe.kazoe === "2027-11-15" && kp.none === 0,
    JSON.stringify({ baby: kp.baby, kazoe: kp.kazoe }));
  t.check("節目：0歳はお七夜・出生届・お宮参り（女の子は32日目）と内祝い・お食い初め（100日目）・初正月と飾り・初節句・ハーフバースデー",
    [...kp.born].sort().join("|") === "2026-12-07 お七夜・命名|2026-12-14 出生届（14日以内）|2027-01-01 お宮参り|2027-01-01 出産内祝い（お宮参りのころ）|2027-01-01 初正月|2027-01-01 初正月の飾り（破魔弓・羽子板）|2027-03-03 初節句（ひな祭り）|2027-03-10 お食い初め（100日）|2027-06-01 ハーフバースデー"
    && kp.baby.some((x) => x.label === "初正月"), JSON.stringify(kp.born));
  const kd = await page.evaluate(() => {
    KN.store.reset();
    KN.app.showScreen("social");
    KN.screens.social.toFace("kids");
    return { empty: !!document.querySelector("#screen-social .empty"), add: !!document.querySelector("#screen-social .js-add-kid") };
  });
  t.check("子どもの面：子がいなければ空の絵と「子どもを入れる」", kd.empty && kd.add, JSON.stringify(kd));
  await page.evaluate(() => {
    const L = KN.store.social;
    L.add("people", { displayName: "架空の子", roles: ["child"], sex: "male" });
  });
  await calm(page);
  const kb = await page.evaluate(() => ({ birth: !!document.querySelector("#screen-social .sc-kid .js-birth"), plan: !!document.querySelector("#screen-social .sc-kid-plan") }));
  await page.evaluate(() => {
    const L = KN.store.social, y = +KN.util.todayKey().slice(0, 4), k = L.list("people")[0];
    L.update("people", k.id, { birthDate: `${y - 2}-${KN.util.todayKey().slice(5)}` });
  });
  await calm(page);
  const kc = await page.evaluate(async () => {
    const q = (s) => document.querySelector(`#screen-social ${s}`);
    q("details.sc-kid-far").open = true; await new Promise((ok) => setTimeout(ok, 60));
    return { card: q(".sc-kid-card").textContent.replace(/\s+/g, ""), plan: [...document.querySelectorAll("#screen-social .sc-kid-plan .sc-row")].map((r) => [r.dataset.kind, r.textContent.replace(/\s+/g, "")]),
      far: [...document.querySelectorAll("#screen-social .sc-kid-far .sc-row")].map((r) => r.textContent.replace(/\s+/g, "")) };
  });
  t.check("誕生日を入れると、カードに年齢・クラスと次の節目、節目と準備開始日が並び、先の入学・卒業は畳みの中に",
    kb.birth && !kb.plan && /^架空の子2歳/.test(kc.card) && /次：/.test(kc.card) && kc.plan.some((x) => x[0] === "prep" && /準備/.test(x[1]))
    && kc.plan.some((x) => x[0] === "mark" && /七五三/.test(x[1])) && kc.far.some((x) => /小学校入学/.test(x)) && kc.far.some((x) => /成人/.test(x)),
    JSON.stringify(kc).slice(0, 900));
  /* ---------- Phase 6：ことばの記録（日付順・語彙数の推移） ---------- */
  const vo = await page.evaluate(() => {
    const W = (date, kind, text) => ({ id: date + text, childId: "c", date, kind, text });
    const list = [W("2026-01-05", "firstWord", "まんま"), W("2026-01-20", "word", "ママ"), W("2026-03-02", "word", "まま"),
      W("2026-03-09", "word", "わんわん"), W("2026-03-10", "twoWord", "ママきて"), W("2026-02-01", "book", "架空の絵本")];
    return { v: KN.socialKids.vocab(list, "2026-04-10"), order: KN.socialKids.wordsOf([...list, { ...W("2026-02-02", "word", "よそ"), childId: "d" }], "c").map((w) => w.date) };
  });
  t.check("語彙の推移：はじめて・ことばだけを数え、カナとかなは同じ字。最初の月から今月まで",
    JSON.stringify(vo.v) === JSON.stringify([{ ym: "2026-01", n: 2, added: 2 }, { ym: "2026-02", n: 2, added: 0 }, { ym: "2026-03", n: 3, added: 1 }, { ym: "2026-04", n: 3, added: 0 }])
    && vo.order.join() === "2026-03-10,2026-03-09,2026-03-02,2026-02-01,2026-01-20,2026-01-05", JSON.stringify(vo));
  await page.evaluate(() => {
    const L = KN.store.social, k = L.list("people")[0];
    L.add("words", { childId: k.id, date: "2025-11-03", kind: "firstWord", text: "まんま" });
    KN.screens.social.toFace("home"); KN.screens.social.toFace("kids");
  });
  await calm(page);
  await page.click("#dock .js-new");
  await calm(page);
  await page.click('.sheet.is-open .act-row:has-text("ことば")');
  await calm(page);
  await page.fill(".sc-word .js-text", "わんわん");
  await page.fill(".sc-word .js-date", "2026/2/14");
  await page.click(".sc-word .chip:has-text('ことば')");
  await page.click(".js-ok:visible");
  await calm(page);
  const wd = await page.evaluate(() => ({
    rec: KN.store.social.list("words").map((w) => [w.date, w.kind, w.text]),
    rows: [...document.querySelectorAll("#screen-social .sc-word-rows .sc-row")].map((r) => r.textContent.replace(/\s+/g, "")),
    n: (document.querySelector("#screen-social .sc-words .sc-n") || {}).textContent,
    bars: document.querySelectorAll("#screen-social .sc-vocab > li").length,
  }));
  t.check("ことばを足すと棚 words に入り、日の新しい順に並び、語彙の数と月ごとの棒が出る",
    wd.rec.length === 2 && wd.rec.some((x) => x.join() === "2026-02-14,word,わんわん") && /わんわん/.test(wd.rows[0]) && /まんま/.test(wd.rows[1])
    && wd.n === "語彙数 2" && wd.bars >= 2, JSON.stringify(wd));
  await page.click("#screen-social .sc-word-rows .sc-row:has-text('わんわん') .sc-row-hit");
  await calm(page);
  await page.click(".sheet.is-open .js-menu");
  await calm(page);
  await page.click(".note-pop-item:has-text('削除')");
  await calm(page);
  const wx = await page.evaluate(() => ({ live: KN.store.social.list("words").length, all: KN.store.social.list("words", { all: true }).length }));
  t.check("ことばを消すのは印だけ", wx.live === 1 && wx.all === 2, JSON.stringify(wx));

  /* ---------- Phase 6：もらった物とお年玉の行方・ほしい物の送る文 ---------- */
  const gk = await page.evaluate(() => {
    const K = KN.socialKids, a = { id: "a" }, b = { id: "b" };
    const G = [{ id: 1, direction: "received", nameOn: "child", childId: "a", date: "2026-01-02", occasion: "お年玉", amount: 5000, use: "貯金" },
      { id: 2, direction: "received", nameOn: "child", childId: "a", date: "2026-01-03", occasion: "お年玉", amount: 3000 },
      { id: 3, direction: "received", nameOn: "child", childId: "b", date: "2026-01-03", amount: 1000 },
      { id: 4, direction: "received", nameOn: "child", date: "2025-12-24", item: "ブロック" },
      { id: 5, direction: "given", nameOn: "child", childId: "a", date: "2026-02-01" }];
    const two = K.giftsOf(G, a, 2).map((g) => g.id), one = K.giftsOf(G, a, 1).map((g) => g.id);
    const w = K.wishText({ displayName: "架空の子", wishes: [{ text: "ブロック", url: "https://example.com/x" }, { text: "絵本", by: "架空の祖母" }, { text: "済んだ物", done: true }] }, "2026-12-08");
    return { two, one, years: K.giftYears(K.giftsOf(G, a, 2)).map((y) => [y.year, y.total, y.unused]), w, none: K.wishText({ wishes: [] }, "2026-12-08") };
  });
  t.check("もらった物：名義が子で、childId がその子（無ければ子が一人のときだけ）。年ごとの合計と使い道の無い分",
    gk.two.join() === "2,1" && gk.one.join() === "2,1,4" && JSON.stringify(gk.years) === JSON.stringify([["2026", 8000, 3000]]), JSON.stringify(gk));
  t.check("ほしい物の送る文：まだの物（URL つき）と、用意する人が決まった物を分ける。済んだ物は入れない",
    gk.w === "架空の子のほしい物（12/8）\n・ブロック https://example.com/x\n\n用意する人が決まっている物\n・絵本（架空の祖母）" && gk.none === "", JSON.stringify(gk.w));
  await page.click("#dock .js-new");
  await calm(page);
  await page.click('.sheet.is-open .act-row:has-text("もらった物")');
  await calm(page);
  await page.fill(".js-item:visible", "お年玉");
  await page.fill(".js-amount:visible", "5000");
  await page.fill(".js-use:visible", "貯金");
  await page.click(".js-ok:visible");
  await calm(page);
  const kg = await page.evaluate(() => {
    const k = KN.store.social.list("people")[0], g = KN.store.social.list("gifts")[0];
    return { g: g && [g.direction, g.nameOn, g.childId === k.id, g.amount, g.use], rows: [...document.querySelectorAll("#screen-social .sc-kid-gifts .sc-row")].map((r) => r.textContent.replace(/\s+/g, "")) };
  });
  t.check("子どもの面から足したもらった物は、その子の物（childId）で使い道つき。段に出る",
    kg.g && kg.g.join() === "received,child,true,5000,貯金" && kg.rows.length === 1 && /→貯金¥5,000/.test(kg.rows[0]), JSON.stringify(kg));
  await page.click("#dock .js-new");
  await calm(page);
  await page.click('.sheet.is-open .act-row:has-text("ほしい物")');
  await calm(page);
  await page.fill(".sc-wish .js-text", "ブロック");
  await page.fill(".sc-wish .js-by", "架空の祖母");
  await page.click(".js-ok:visible");
  await calm(page);
  const kw = await page.evaluate(() => ({ w: KN.store.social.list("people")[0].wishes, rows: [...document.querySelectorAll("#screen-social .sc-wishes .sc-row")].map((r) => r.textContent.replace(/\s+/g, "")), copy: !!document.querySelector("#screen-social .js-wish-copy") }));
  t.check("ほしい物を足すと人の wishes に（用意する人つき）。段に出て、送る文を写すボタン",
    kw.w.length === 1 && kw.w[0].text === "ブロック" && kw.w[0].by === "架空の祖母" && kw.w[0].done === false && /ブロック架空の祖母/.test(kw.rows[0]) && kw.copy, JSON.stringify(kw));
  await page.click("#screen-social .sc-wishes .sc-row");
  await calm(page);
  await page.click(".sheet .btn.js-done");
  await calm(page);
  const kwg = await page.evaluate(() => ({ done: KN.store.social.list("people")[0].wishes[0].done, item: document.querySelector(".sheet .js-item")?.value,
    dir: document.querySelector('.sheet .js-dir .chip[aria-pressed="true"]')?.dataset.id }));
  await leave(page);
  t.check("ほしい物を「もらった」にすると済になり、もらった物の紙（品つき）が開く——だれから・お礼を残せる",
    kwg.done === true && kwg.item === "ブロック" && kwg.dir === "received", JSON.stringify(kwg));
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* ---------- Phase 6 区切り4：時期カード・健診と予防接種の予約と付き添い・行事の段取り ---------- */
  const tp = await page.evaluate(() => {
    const K = KN.socialKids, cards = KN.socialSeed.cards;
    const kid = { id: "k1", sex: "female", householdId: "h1" };
    const S = (cardId, extra) => ({ cardId, title: cardId, personId: null, householdId: null, ...extra });
    const list = [S("age.kenshin-3y", { personId: "k1" }), S("age.kenshin-3y", { personId: "k2" }), S("age.birthday", { personId: "k1" }),
      S("annual.hinamatsuri", { householdId: "h1" }), S("annual.tango", { householdId: "h1" }), S("annual.hoikusho", { householdId: "h1" }),
      S("annual.hoikusho", { householdId: "h9" }), S("annual.higan-aki", { householdId: "h1" }), S("age.kenshin-3y", { personId: "k1", hidden: true })];
    const out = K.timely(list, kid, cards).map((x) => x.cardId + (x.personId || x.householdId));
    const sexless = K.timely(list, { id: "k1" }, cards).map((x) => x.cardId).join();
    const seed = KN.socialSeed.prep, ids = new Set(cards.map((c) => c.id)), today = "2026-12-08", all = [];
    for (const sex of ["female", "male", ""]) for (const birthDate of ["2026-12-01", "2026-03-01", "2024-06-01", "2021-05-01", "2010-05-01"]) for (const enrolled of [false, true]) all.push(...K.plan({ birthDate, sex, childInfo: { enrolled } }, today));
    const at = (sex, birthDate) => all && K.plan({ sex, birthDate }, today).filter((x) => /sekku|hinamatsuri|tango/.test(x.card)).map((x) => `${x.date} ${x.label} ${x.card}`).join();
    return { out, sexless, bad: [...new Set(all.filter((x) => !x.card || !(ids.has(x.card) || /^kid\./.test(x.card))).map((x) => x.label))].join(), lost: Object.keys(seed).filter((k) => !ids.has(k) && k !== "kid.birthday" && !all.some((x) => x.card === k)).join(),
      sekku: [at("female", "2024-06-01"), at("male", "2026-10-01"), at("", "2024-06-01")], places: Object.keys(KN.socialSeed.places).filter((k) => !ids.has(k)).join() };
  });
  t.check("時期カード：その子の子どものカードと家向けの子ども関連だけ（他の子・他の家・分類ちがい・閉じたものは外れ、節句は性別で）",
    tp.out.join() === "age.kenshin-3yk1,annual.hinamatsurih1,annual.hoikushoh1" && /annual.hinamatsuri,annual.tango,annual.hoikusho/.test(tp.sexless), JSON.stringify(tp));
  t.check("節目：どの行にも行事の紙の札がある（本物の札か kid.◯◯）・準備の見本と場所の表は、どれも在る札のもの。節句は性別で、二年目から「初」が付かない",
    tp.bad === "" && tp.lost === "" && tp.places === "" && tp.sekku[0] === "2027-03-03 ひな祭り annual.hinamatsuri" && tp.sekku[1] === "2027-05-05 初節句（端午） annual.hatsuzekku-tango"
    && tp.sekku[2] === "2027-03-03 ひな祭り annual.hinamatsuri,2027-05-05 端午の節句 annual.tango", JSON.stringify(tp));
  const tq = await page.evaluate(() => {
    const L = KN.store.social, U = KN.social, R = KN.socialRules, today = KN.util.todayKey(), k = L.list("people")[0];
    /* 生後12か月まであと10日：1歳の定期接種（公式の根拠つき）が今の時期に出る。 */
    L.update("people", k.id, { sex: "male", birthDate: U.addDays(R.addMonths(today, -12), 10) });
    KN.screens.social.toFace("kids");
    return { today, id: k.id };
  });
  await calm(page);
  const tr = await page.evaluate(() => ({
    rows: [...document.querySelectorAll("#screen-social .sc-kid-timely .sc-row")].map((r) => [r.dataset.card, r.textContent.replace(/\s+/g, ""), !!r.querySelector("a.sc-row-src[target=_blank][href^='https://www.mhlw.go.jp']")]),
    play: document.querySelectorAll("#screen-social .sc-kid-play").length, dead: [...document.querySelectorAll("#screen-social :is(.sc-kid-plan, .sc-kid-far) .sc-row")].filter((r) => !r.querySelector("button.sc-row-hit")).length }));
  t.check("今の時期：生後12か月の少し前に 1歳の定期接種（公式リンクつき）と初誕生が出る。段取りの段は無く、節目と将来の行はどれも押せる",
    tr.rows.some((r) => r[0] === "age.vaccine-1y" && r[2] && /から|あと/.test(r[1])) && tr.rows.some((r) => r[0] === "age.hatsutanjo") && tr.play === 0 && tr.dead === 0, JSON.stringify(tr));
  await page.click('#screen-social .sc-kid-timely [data-card="age.vaccine-1y"] .sc-row-hit');
  await calm(page);
  await page.click('.sheet .sc-care .js-booked .seg-btn[data-id="yes"]');
  await calm(page);
  await page.evaluate(() => document.querySelector("#toast-root .toast")?.click());  // 「元に戻す」付きは30秒残り、付き添いの札に重なる
  await page.click('.sheet .sc-care .js-escort .seg-btn[data-id="spouse"]');
  await calm(page);
  await setWhen(page, ".sheet .sc-care .js-on", "2026-12-24");
  await calm(page);
  const tc = await page.evaluate(() => {
    const recs = KN.store.social.list("suggestions").filter((r) => r.cardId === "age.vaccine-1y");
    return { n: recs.length, r: recs[0] && [recs[0].booked, recs[0].escort, recs[0].bookedOn, recs[0].status, recs[0].occurrenceKey.split("|")[0]],
      pressed: [...document.querySelectorAll(".sheet .sc-care .seg-btn[aria-pressed=true]")].map((e) => e.dataset.id).join(), dateShown: !document.querySelector(".sheet .sc-care .js-on-field").hidden,
      other: !!document.querySelector(".sheet .sc-care") };
  });
  t.check("健診・予防接種の紙：予約した・付き添い（妻）・予約の日が反応の一件に（開いたまま。一件に足す）",
    tc.n === 1 && tc.r[0] === true && tc.r[1] === "spouse" && /^\d{4}-12-24$/.test(tc.r[2]) && tc.r[3] === "open" && tc.r[4] === "age.vaccine-1y"
    && tc.pressed === "yes,spouse" && tc.dateShown, JSON.stringify(tc));
  await page.keyboard.press("Escape");
  await calm(page);
  const tt = await page.evaluate(() => {
    const row = document.querySelector('#screen-social .sc-kid-timely [data-card="age.vaccine-1y"]');
    return row && row.textContent.replace(/\s+/g, "");
  });
  t.check("今の時期の行に 予約の日と付き添いが添え字で出る（済にはならず残る）", !!tt && /予約12\/24|予約\d+年12月24日|予約12月24日/.test(tt) && /付き添い：妻/.test(tt), String(tt));
  await page.evaluate(() => {
    const open = document.querySelector('#screen-social .sc-kid-timely [data-card="age.vaccine-1y"] .sc-row-hit'); if (open) open.click();
  });
  await calm(page);
  await page.click('.sheet .sc-care .js-booked .seg-btn[data-id="no"]');
  await calm(page);
  const tu = await page.evaluate(() => { const r = KN.store.social.list("suggestions").filter((x) => x.cardId === "age.vaccine-1y"); return [r.length, r[0].booked, r[0].bookedOn]; });
  t.check("「まだ」に戻すと予約と予約の日が外れる（付き添いは残る）", tu[0] === 1 && tu[1] === false && tu[2] === "", JSON.stringify(tu));
  await page.keyboard.press("Escape");
  await calm(page);
  /* 節目の行 → 行事の紙（AUDIT 9 の段5）：準備は札と同じ一件。札の無い節目（入園）は 完了・あとで を持たない。 */
  const inMark = () => page.evaluate(() => { const q = (s) => document.querySelector(`.sheet.is-open ${s}`), all = (s) => [...document.querySelectorAll(`.sheet.is-open ${s}`)];
    return { t: q(".hero-title")?.textContent, cap: q(".hero-cap")?.textContent, n: all("[aria-label='準備'] .sc-prep-row").length, last: (all("[aria-label='準備'] .sc-prep-row").pop() || { textContent: "" }).textContent.replace(/\s+/g, ""), basis: all(".js-basis .seg-btn").map((b) => `${b.dataset.id}:${b.getAttribute("aria-pressed")}`).join(), react: all("[data-react]").length,
      books: KN.store.social.list("playbooks").map((r) => `${r.key.split("|")[0]}:${r.steps.length}:${r.owner || ""}`).join(), saved: (KN.store.social.list("people")[0].childInfo || {}).shichigosanBasis || "" }; });
  const tapMark = async (sel) => { await page.click(`#screen-social ${sel} .sc-row-hit`); await calm(page); };
  await page.evaluate(() => { document.querySelector("#screen-social details.sc-kid-far").open = true; }); await calm(page);
  await tapMark('.sc-kid-far [data-card="age.shichigosan"]');
  const ps = await inMark();
  await page.click('.sheet .js-basis .seg-btn[data-id="kazoe"]');
  await calm(page);
  const pk = await inMark();
  t.check("七五三の紙：準備の見本が八つ、満年齢｜数え年を選ぶと子の記録に入り、その日の紙に替わる（一年早い）",
    ps.n === 8 && /お礼・お返しの確認/.test(ps.last) && ps.basis === "man:true,kazoe:false" && ps.react === 2 && ps.saved === "" && pk.n === 8 && pk.basis === "man:false,kazoe:true" && pk.saved === "kazoe"
    && parseInt(ps.cap, 10) === parseInt(pk.cap, 10) + 1, JSON.stringify({ ps, pk }));
  await page.click("#toast-root .toast .toast-action"); await calm(page);
  t.check("数え方は元に戻せる", (await inMark()).saved === "");
  await page.keyboard.press("Escape"); await calm(page);
  /* 担当だけ先に選んであった一件（見本の無かったころ）でも、見本の準備が出る。書けば一件に写る。 */
  await page.evaluate(() => { const L = KN.store.social, k = L.list("people")[0], y = +KN.util.todayKey().slice(0, 4); L.add("playbooks", { key: `kid.enter|p:${k.id}`, cardId: "kid.enter", name: "入園", owner: "both", steps: [] }); L.update("people", k.id, { birthDate: `${y - 2}-06-01` }); });
  await calm(page);
  await tapMark('.sc-kid-plan [data-card="kid.enter"][data-kind="prep"]').catch(() => tapMark('[data-card="kid.enter"]'));
  const en = await inMark(), own = await page.evaluate(() => document.querySelector(".sheet .js-own [aria-pressed=true]")?.dataset.id);
  t.check("札の無い節目（入園）：準備の行から同じ紙が開き、見本と担当が出る。完了・あとで は無い", /入園/.test(en.t) && en.n === 7 && en.react === 0 && own === "both" && en.books === "kid.enter:0:both", JSON.stringify([en, own]));
  await page.click(".sheet .sc-prep-row:last-of-type .sc-prep-hit"); await calm(page);
  const aft = await page.evaluate(() => [document.querySelector(".sheet .js-days").value, document.querySelector(".sheet .sc-prep-days span").textContent].join(""));
  await page.fill(".sheet .js-days", "8"); await page.click(".sheet.is-open .js-ok:visible"); await calm(page);
  const en2 = await page.evaluate(() => KN.store.social.list("playbooks").map((r) => [r.steps.length, r.owner, r.steps[r.steps.length - 1].offsetDays].join()).join("／"));
  t.check("済んだあとの行（7日後）は、直しても後のまま。書くと見本が一件に写り、担当は残る", aft === "7日後" && en2 === "7,both,8", JSON.stringify([aft, en2]));
  await page.keyboard.press("Escape"); await calm(page);
  /* 準備 → 買うもの：品らしい字だけ欄に入り、直して足す。元に戻せる。 */
  await tapMark('[data-card="kid.enter"]');
  await page.click(".sheet .sc-prep-row:nth-child(3) .sc-prep-hit"); await calm(page);
  await page.click(".sheet.is-open .js-buy"); await calm(page);
  const bv = await page.inputValue(".sheet.is-open .js-input");
  await page.fill(".sheet.is-open .js-input", "試験の上ばき、試験の水筒"); await page.keyboard.press("Enter"); await calm(page);
  const cart = () => page.evaluate(() => { const S = KN.store, xs = S.get().items.filter((i) => !i.checked).map((i) => S.getProduct(i.productId).name); return xs.filter((n) => /^試験の/.test(n)).join(); });
  const b0 = await cart();   // 足した順は新しいものが上
  await page.click("#toast-root .toast .toast-action"); await calm(page);
  t.check("準備の一件から買うものへ：すること の字から品だけが欄に入り、「、」で二品。元に戻せる", bv === "制服・持ち物" && b0.split(",").sort().join() === ["試験の上ばき", "試験の水筒"].sort().join() && (await cart()) === "", JSON.stringify([bv, b0]));
  await page.evaluate(() => KN.ui.closeSheets()); await calm(page);
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* ---------- Phase 6 区切り5：まわりの人（先生・友だち・その保護者・クラス替え） ---------- */
  const cp = await page.evaluate(() => {
    const K = KN.socialKids;
    const P = (id, kind, extra) => ({ id, displayName: id, circles: [{ childId: "k1", kind, ...extra }, { childId: "k2", kind: "friend" }] });
    const people = [P("せんせい", "teacher", { cls: "A組" }), P("ともだち", "friend"), P("ほごしゃ", "guardian", { of: "ともだち" }),
      P("まえの", "friend", { until: "2026-04-01" }), { id: "よそ", displayName: "よそ", circles: [{ childId: "k2", kind: "teacher" }] }, { id: "消", deletedAt: "2026-01-01", circles: [{ childId: "k1", kind: "friend" }] }];
    const c = K.circleOf(people, "k1"), ch = K.classChange(people, "k1", "2026-12-08");
    return { now: c.now.map((x) => x.p.id).join(), past: c.past.map((x) => x.p.id).join(), ch: ch.map((x) => [x.id, x.circles.map((q) => q.childId + (q.until || "")).join()]) };
  });
  t.check("まわりの人：その子の分だけ（先生→友だち→保護者。前のクラスは分け、他の子・消した人は外れる）。クラス替えは先生だけ",
    cp.now === "せんせい,ともだち,ほごしゃ" && cp.past === "まえの" && JSON.stringify(cp.ch) === JSON.stringify([["せんせい", "k12026-12-08,k2"]]), JSON.stringify(cp));
  await page.evaluate(() => KN.screens.social.toFace("kids"));
  await calm(page);
  const addCircle = async (name, kind, cls) => {
    await page.click("#dock .js-new");
    await calm(page);
    await page.click('.sheet.is-open .act-row:has-text("先生・友だち")');
    await calm(page);
    await page.fill(".sc-circle-form .js-name", name);
    await page.click(`.sc-circle-form .js-kind .chip[data-id="${kind}"]`);
    if (cls) await page.fill(".sc-circle-form .js-cls", cls);
    return page;
  };
  await addCircle("架空の先生", "teacher", "ひまわり組");
  await page.click(".js-ok:visible");
  await calm(page);
  await addCircle("架空の友だち", "friend", "ひまわり組");
  await page.click(".js-ok:visible");
  await calm(page);
  await addCircle("架空の保護者", "guardian");
  await page.click('.sc-circle-form .js-of .chip:has-text("架空の友だち")');
  await page.click(".js-ok:visible");
  await calm(page);
  const cr = await page.evaluate(() => {
    const L = KN.store.social, kid = L.list("people").find((p) => (p.roles || []).includes("child"));
    const by = (n) => L.list("people").find((p) => p.displayName === n);
    return { t: by("架空の先生"), f: by("架空の友だち"), g: by("架空の保護者"), kidId: kid.id, kids: KN.socialKids.kidsOf(L.list("people")).length,
      rows: [...document.querySelectorAll("#screen-social .sc-circle > .sc-hhs .sc-hh")].map((r) => r.dataset.kind + ":" + r.textContent.replace(/\s+/g, "")),
      change: !!document.querySelector("#screen-social .sc-circle .js-class-change") };
  });
  t.check("まわりの人を足す：先生・友だち（役つき）・保護者（誰の）が人の欄 circles に。子の一覧には混ざらない。段は 先生→友だち→保護者 の名簿（左に種類とクラス、右に顔）",
    cr.t.roles.join() === "teacher" && cr.t.circles[0].childId === cr.kidId && cr.t.circles[0].cls === "ひまわり組" && cr.f.roles.join() === "friend"
    && cr.g.roles.length === 0 && cr.g.circles[0].of === cr.f.id && cr.kids === 1
    && cr.rows.join() === "teacher:先生ひまわり組架架空の先生,friend:友だちひまわり組架架空の友だち,guardian:保護者架架空の保護者架空の友だちの保護者" && cr.change, JSON.stringify(cr));
  await page.click("#screen-social .sc-circle .js-class-change");
  await calm(page);
  await page.evaluate(() => { document.querySelector("#screen-social details.sc-circle-past").open = true; }); await calm(page);
  const cj = await page.evaluate(() => ({ rows: [...document.querySelectorAll("#screen-social .sc-circle > .sc-hhs .sc-hh")].map((r) => r.dataset.kind),
    past: [...document.querySelectorAll("#screen-social .sc-circle-past .sc-faces > li")].map((r) => r.textContent.replace(/\s+/g, "")),
    until: KN.store.social.list("people").find((p) => p.displayName === "架空の先生").circles[0].until, change: !!document.querySelector("#screen-social .sc-circle .js-class-change") }));
  t.check("クラス替え：先生が「前のクラス」へ（畳み）。友だち・保護者はそのまま。先生がいなければ押せない",
    cj.rows.join() === "friend,guardian" && cj.past.length === 1 && /架空の先生/.test(cj.past[0]) && /^\d{4}-\d{2}-\d{2}$/.test(cj.until) && !cj.change, JSON.stringify(cj));
  /* 顔を押せばその人の頁。友だち ⇄ 保護者 ⇄ 子 は「家族・関係」から互いに行ける。クラスなどは そこの「編集」。 */
  const near = () => page.evaluate(() => { const s = document.querySelector('#screen-social .sc-person [aria-label="家族・関係"]'); return `${KN.screens.social.face()}:${s ? [...s.querySelectorAll(".sc-faces > li")].map((e) => [...e.querySelectorAll("button > span:not(.sc-face), small")].map((x) => x.textContent).join("=")).join("|") : ""}`; });
  await page.click('#screen-social .sc-circle [data-kind="friend"] .sc-faces button'); await calm(page); const n1 = await near();
  await page.click('#screen-social .sc-person [aria-label="家族・関係"] .js-ring'); await calm(page); const ed = await page.inputValue(".sheet .sc-circle-form .js-cls"); await leave(page);
  await page.click('#screen-social .sc-person [aria-label="家族・関係"] .sc-faces li:last-child button'); await calm(page); const n2 = await near();
  t.check("友だちの頁に 子とその保護者、保護者の頁に その子。「編集」でクラスの紙", n1 === "person:架空の子=友だち・ひまわり組|架空の保護者=保護者" && ed === "ひまわり組" && n2 === "person:架空の友だち=子", [n1, ed, n2].join(" / "));
  /* 何年も溜まったとき：もらった物は新しい二年だけ開き、同じ日のお年玉は一行。使い道は、まだの お金 だけに一度で書ける。 */
  await page.evaluate(() => {
    const L = KN.store.social, k = L.list("people").find((p) => (p.roles || []).includes("child")), who = ["架空 一", "架空 二", "架空 三", "架空 四"].map((n) => L.add("people", { displayName: n }).id), to = { direction: "received", nameOn: "child", childId: k.id };
    L.list("gifts").forEach((g) => L.remove("gifts", g.id));
    for (const y of [2023, 2024, 2025, 2026]) who.forEach((id, i) => L.add("gifts", { ...to, personIds: [id], occasion: "お年玉", item: i ? "お年玉" : "", amount: 1000 * (i + 1), date: `${y}-01-0${y === 2026 && i === 3 ? 3 : 2}`, ...(y === 2026 && !i ? { use: "貯金" } : {}) }));
    L.add("gifts", { ...to, occasion: "誕生日", item: "積み木", amount: 3000, date: "2026-06-01" });
    KN.socialKids.open(k.id);
  });
  await calm(page);
  const gy = () => page.evaluate(() => { const q = (x) => [...document.querySelectorAll(`#screen-social .sc-kid-gifts ${x}`)].map((e) => e.textContent.replace(/\s+/g, " ").trim());
    return { rows: q(".sc-week:first-of-type .sc-row"), weeks: q(".sc-week").length, folds: q("details.sc-kid-year > summary").join("|"), ask: q(".js-use-all")[0] || "", use: KN.store.social.list("gifts").filter((g) => g.use).map((g) => `${g.date}:${g.use}`).sort().join("|") }; });
  const y1 = await gy();
  await page.click("#screen-social .sc-kid-gifts .js-use-all"); await calm(page); await page.fill(".sheet .js-use", "図書カード"); await page.click(".sheet .js-ok"); await calm(page); const y2 = await gy();
  await press(page, "元に戻す"); const y3 = await gy();
  t.check("もらった物：新しい二年は開き、前の年は一行ずつの畳み。同じ日のお年玉は三件から一行", y1.weeks === 2 && y1.folds === "2024年 ¥10,000|2023年 ¥10,000" && y1.rows.length === 3 && /積み木/.test(y1.rows[0]) && /¥4,000/.test(y1.rows[1]) && /架空 一・二・三 ?¥6,000/.test(y1.rows[2]), JSON.stringify(y1));
  t.check("使い道未定：品は数えず、まだの お金 だけに同じ字が入る（書いた一件は残る）。元に戻せる", /^使い道未定 ¥9,000$/.test(y1.ask) && y2.use === "2026-01-02:図書カード|2026-01-02:図書カード|2026-01-02:貯金|2026-01-03:図書カード" && !/2026|¥9,000/.test(y2.ask) && y3.use === "2026-01-02:貯金" && y3.ask === y1.ask, JSON.stringify([y1.ask, y2, y3.use]));
  await page.evaluate(() => KN.screens.social.toFace("home"));
});

part("親戚", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* ---------- Phase 7 区切り1：出来事（訃報で命日・年忌・その家の喪中） ---------- */
  const y7 = await page.evaluate(() => {
    KN.store.reset(); KN.app.showScreen("social");
    const L = KN.store.social, h = L.add("households", { name: "架空の実家", region: "関東", owner: "both" });
    L.add("people", { displayName: "架空の祖父", birthDate: "1950-05-05", householdId: h.id, roles: [] });
    return +KN.util.todayKey().slice(0, 4);
  });
  await goFace(page, "log");
  await addBy(page, "", "news");
  await page.click('.sc-event-form .js-kind [data-id="death"]');
  await setWhen(page, ".sc-event-form .js-date", `${y7}-01-02`);
  await page.click('.sc-event-form .js-who button:has-text("架空の祖父")');
  const mournOn = await page.evaluate(() => { const f = document.querySelector(".sc-event-form .js-mourn-f"); return !f.hidden && !!f.querySelector('.chip[data-id="yes"][aria-pressed="true"], .chip[data-id="yes"].is-active'); });
  await page.click(".js-ok:visible");
  await calm(page);
  const ev = await page.evaluate((y) => {
    const L = KN.store.social, p = L.list("people").find((x) => x.displayName === "架空の祖父"), h = L.list("households").find((x) => x.name === "架空の実家");
    const tl = KN.social.timeline(L.list("people"), KN.util.todayKey(), 10).flatMap((x) => x.memorial.filter((m) => m.person.id === p.id).map((m) => m.label + m.date.slice(0, 4)));
    return { events: L.list("events").map((e) => e.kind + e.date + e.personIds.length), death: p.deathDate, mourning: (h.greetings || []).some((g) => g.year === y && g.mourning),
      tl: tl.join(), rows: [...document.querySelectorAll("#screen-social .sc-log .sc-row")].map((r) => r.textContent.replace(/\s+/g, "")) };
  }, y7);
  t.check("近況の「訃報」：喪中の札は「その家を喪中に」が既定。訃報を記録すると命日が入り、その家のその年が喪中、年表に年忌が並ぶ。記録に出る",
    mournOn && ev.events.join() === `death${y7}-01-021` && ev.death === `${y7}-01-02` && ev.mourning
    && ev.tl.startsWith(`一周忌${y7 + 1},3回忌${y7 + 2},7回忌${y7 + 6}`) && ev.rows.length === 1 && /訃報架空の祖父/.test(ev.rows[0]), JSON.stringify(ev));
  await page.click(".toast .toast-action");
  await calm(page);
  const ev2 = await page.evaluate((y) => {
    const L = KN.store.social, p = L.list("people").find((x) => x.displayName === "架空の祖父"), h = L.list("households").find((x) => x.name === "架空の実家");
    return { n: L.list("events").length, death: p.deathDate || null, mourning: (h.greetings || []).some((g) => g.year === y && g.mourning) };
  }, y7);
  t.check("近況の「元に戻す」：記録・命日・喪中がみな戻る", ev2.n === 0 && ev2.death === null && !ev2.mourning, JSON.stringify(ev2));
  /* 入れる紙：近況「妊娠」だけ出産予定日の欄。家の紙の「結婚した日」は親の家だけ。 */
  const pwed = await page.evaluate(async () => {
    const S = KN.screens.social, L = KN.store.social, wait = () => window.__quiet(), q = (s) => document.querySelector(".sheet " + s);
    const had = L.list("people").find((p) => (p.roles || []).includes("self")), self = had || L.add("people", { displayName: "架空の自分", roles: ["self"] });
    const hp = L.add("households", { name: "架空の親の家", region: "東海", owner: "both" }), ho = L.add("households", { name: "架空の他人の家", region: "東海", owner: "both" });
    const dad = L.add("people", { displayName: "架空の父", roles: ["father"], householdId: hp.id });
    S.houseSheet(ho.id); await wait(300); const other = !!q(".js-wed"); q(".js-close").click(); await wait(300);
    S.houseSheet(hp.id); await wait(300); const shown = !!q(".js-wed");
    q(".js-wed").value = "4/29"; q(".js-ok").click(); await wait(200); const noYear = !!q(".js-wed") && !L.get("households", hp.id).weddingDate;
    q(".js-wed").value = "1977/4/29"; q(".js-ok").click(); await wait(400);
    const wd = L.get("households", hp.id).weddingDate;
    KN.socialTies.eventSheet(null); await wait(350); const hidBirth = q(".js-due-f").hidden;
    q('.js-kind [data-id="pregnancy"]').click(); await wait(100); const dueOn = !q(".js-due-f").hidden;
    const today = KN.util.todayKey();
    q(".js-due").value = `${+today.slice(0, 4) + 1}-01-01`; [...document.querySelectorAll(".sheet .js-who [data-id]")].find((c) => c.textContent.includes(self.displayName)).click(); await wait(100);
    q(".js-ok").click(); await wait(450);
    const e = L.list("events").find((x) => x.kind === "pregnancy" && !x.deletedAt);
    const out = { other, shown, noYear, wd, hidBirth, dueOn, due: e && e.dueDate, want: `${+today.slice(0, 4) + 1}-01-01` };
    if (e) L.remove("events", e.id);
    [dad, ...(had ? [] : [self])].forEach((p) => L.remove("people", p.id)); [hp, ho].forEach((h) => L.remove("households", h.id));
    return out;
  });
  t.check("入れる紙：近況は「妊娠」で出産予定日の欄が出る・家の紙の結婚した日は親の家だけで、保存すると残る",
    pwed.hidBirth && pwed.dueOn && pwed.due === pwed.want && !pwed.other && pwed.shown && pwed.wd === "1977-04-29" && pwed.noYear, JSON.stringify(pwed));
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* ---------- 連絡の目安・次に会ったら、＋の会った・近況 ---------- */
  const fid = await page.evaluate(() => KN.store.social.add("people", { displayName: "架空の友人", roles: ["friend"] }).id);
  await page.evaluate((id) => KN.screens.social.personSheet(id), fid);
  await calm(page);
  await page.click(".sheet .js-ties summary");
  await page.click('.sheet .js-ties .js-gap .chip[data-id="90"]');
  await page.fill(".sheet .js-ties .js-ask", "旅行の話、2,500円を返す");
  await page.click(".js-ok:visible");
  await calm(page);
  await goFace(page, "home");
  const oneSay = async (text, tile) => { await addBy(page, text, tile); if (tile) await save(page); return page.evaluate(() => [...document.querySelectorAll(".toast")].pop().textContent.trim()); };
  const says = [await oneSay("架空の友人と 12/13 ランチの約束"), await oneSay("架空の友人と 昨日 公園で会った"), await oneSay("架空の友人 引っ越した", "news")];
  const tie = await page.evaluate((id) => {
    const L = KN.store.social, p = L.get("people", id), today = KN.util.todayKey();
    return { gap: p.keepInTouchDays, ask: (p.askNext || []).join("|"), upd: (p.updates || []).map((u) => u.text).join(), inter: L.list("interactions").map((i) => `${i.date}:${i.summary}`).sort().join(), meet: KN.socialTies.meetOf(p, L.list("interactions"), today), today };
  }, fid);
  const tr = (await rowsIn(page, ".sc-plans")).filter((x) => /架空の友人/.test(x)).join();
  t.check("連絡の目安と次に会ったらが人に入り、予定の行には次に話すことの丸薬。ひとことは日で予定｜会った、近況は人に一行",
    tie.gap === 90 && tie.ask === "旅行の話|2,500円を返す" && tie.upd === "引っ越した" && /^2026-12-07:公園.*,2026-12-13:ランチ/.test(tie.inter) && tie.meet.last === "2026-12-07" && tie.meet.next === "2026-12-13"
    && /予定に追加しました/.test(says[0]) && /記録に追加しました/.test(says[1]) && /^2026-12-13>ランチ.*\|架空の友人\|旅行の話\+2,500円を返す$/.test(tr), JSON.stringify({ tie, says, tr }));
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* ---------- あとで（棚 holds・思い出す日） ---------- */
  const hp7 = await page.evaluate(() => {
    const T = KN.socialTies, H = [{ id: "a", text: "a", resurfaceOn: "2027-01-10" }, { id: "b", text: "b", resurfaceOn: "2027-01-09" },
      { id: "c", text: "c", resurfaceOn: "2027-01-11" }, { id: "d", text: "d", resurfaceOn: "2027-01-01", deletedAt: "x" }];
    const r = T.holdsOf(H, "2027-01-10");
    return r.due.map((x) => x.id).join() + "|" + r.wait.map((x) => x.id).join();
  });
  t.check("あとで：思い出す日が今日までのものが戻る（古い順）。先のものは待つ。消した印は出ない", hp7 === "b,a|c", hp7);
  /* 思い出す日の先のやることは、その日まで出ない。前からある「あとで」（棚 holds）も同じ段に。 */
  await page.evaluate(() => { const L = KN.store.social; L.add("suggestions", { title: "試験の先の用事", startDate: "2027-01-15", dueDate: null, status: "open", source: "manual", owner: "self", why: "" }); L.add("holds", { text: "今日戻る保留", resurfaceOn: KN.util.todayKey() }); L.add("holds", { text: "先の保留", resurfaceOn: "2030-01-15" }); });
  await calm(page);
  const hv7 = { rows: (await rowsIn(page, ".sc-todo > ul")).map((x) => x.split("|")[0]).join(), wait: await page.evaluate(() => (document.querySelector("#screen-social .sc-todo .js-later summary") || {}).textContent || "") };
  t.check("やること：思い出す日が先のものは出さない。「あとで」は今日の分がやることに、先の分は「ほか◯件」に", /今日戻る保留/.test(hv7.rows) && !/先の(用事|保留)/.test(hv7.rows) && hv7.wait.trim() === "ほか1件", JSON.stringify(hv7));
  {
    const loc = page.locator("#screen-social .sc-todo .sc-hold:has(> .check)").first();
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox(), sx = b.x + b.width / 2, sy = b.y + b.height / 2;
    await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx - 70, sy, { steps: 4 }); await page.mouse.move(sx - 140, sy, { steps: 4 }); await page.mouse.up();
  }
  await calm(page);
  const hl7 = await page.evaluate(() => ({ on: KN.store.social.list("holds").find((x) => x.text === "今日戻る保留").resurfaceOn,
    due: document.querySelectorAll("#screen-social .sc-todo .sc-hold:has(> .check)").length, wait: (document.querySelector("#screen-social .sc-todo .js-later summary") || {}).textContent || "" }));
  t.check("「あとで」を左へ払うと1週間あとへ（やることから外れ、「もっと先」へ）", hl7.on === KN_add(tie.today, 7) && hl7.due === 0 && /2件/.test(hl7.wait), JSON.stringify(hl7));
  await page.evaluate(() => KN.store.social.add("holds", { text: "丸で済ませる保留", resurfaceOn: KN.util.todayKey() }));
  await calm(page);
  await tick(page, '#screen-social .sc-todo .sc-hold:has-text("丸で済ませる保留") .check');
  const hd7 = await page.evaluate(() => ({ live: KN.store.social.list("holds").some((x) => x.text === "丸で済ませる保留" && !x.deletedAt), toast: (document.querySelector(".toast") || {}).textContent || "" }));
  t.check("「あとで」の済ませる丸：押すと済（元に戻すの知らせ）", !hd7.live && /完了にしました/.test(hd7.toast), JSON.stringify(hd7));

  /* ---------- 帰省・旅行と、去年の今ごろ ---------- */
  const z_trp = await page.evaluate(() => {
    const T = KN.socialTies, L = KN.store.social;
    const b = T.billsOf([10000, 5000, 3000, 500]);
    const h = L.add("households", { name: "架空の実家" }), o = L.add("households", { name: "架空の友の家" });
    const a = L.add("people", { displayName: "試験の祖母", householdId: h.id }), c = L.add("people", { displayName: "試験の叔父", householdId: h.id });
    const f = L.add("people", { displayName: "試験の友", householdId: o.id }), e = L.add("people", { displayName: "試験の叔母", householdId: h.id });
    L.add("gifts", { direction: "given", date: "2025-08-10", personIds: [a.id], householdId: h.id, item: "どら焼き", occasion: "お土産" });
    const ctx = { people: L.list("people"), households: L.list("households"), gifts: L.list("gifts"), customs: [], trips: [], today: KN.util.todayKey() };
    const bad = T.souvenirClash({ id: "x", souvenirs: [{ personId: a.id, item: "どら焼き" }, { personId: c.id, item: "もみじ饅頭" },
      { personId: e.id, item: "もみじ饅頭の箱" }, { personId: f.id, item: "もみじ饅頭" }] }, ctx);
    return { b: [b.n, b.sum, b.text], auto: T.bookOn({ start: "2027-01-10" }), own: T.bookOn({ start: "2027-01-10", bookOn: "2026-12-01" }),
      bad: Object.fromEntries(Object.entries(bad).map(([k, v]) => [L.get("people", k).displayName, v.length])), ids: { a: a.id, c: c.id, h: h.id } };
  });
  t.check("帰省：新札は袋数・合計・1万/5千/千の枚数、予約を始める日は出発の45日前（入れればそれ）",
    z_trp.b.join() === "4,18500,1万円×1・5千円×1・千円×3" && z_trp.auto === "2026-11-26" && z_trp.own === "2026-12-01", JSON.stringify(z_trp));
  t.check("お土産のかぶり：前に贈った品・同じ家で別の人へ同じ物。別の家は出ない",
    z_trp.bad["試験の祖母"] === 1 && z_trp.bad["試験の叔父"] === 1 && z_trp.bad["試験の叔母"] === 1 && !z_trp.bad["試験の友"], JSON.stringify(z_trp.bad));
  await goFace(page, "home");
  await addBy(page, "", "trip");
  await page.fill(".sheet .js-name", "試験の帰省");
  await setWhen(page, ".sheet .js-start", KN_add("2026-12-08", 60)); await setWhen(page, ".sheet .js-end", KN_add("2026-12-08", 62));
  await page.click(".sheet .js-house button:has-text('架空の実家')");
  await page.click(".sheet .js-sou-more summary");
  await page.click(".sheet .js-sou-who button:has-text('試験の祖母')");
  await page.fill(".sheet .js-sou-row input", "どら焼き");
  const z_warn = await page.evaluate(() => (document.querySelector(".sheet .js-sou-row .sc-hint") || {}).textContent || "");
  const z_sum = await page.evaluate(() => { const f = document.querySelector(".sheet .js-to"); return [f.hidden, !!f.querySelector(".js-add"), f.querySelectorAll("input").length].join(); });
  await page.click(".sheet .js-prep summary"); await page.fill(".sheet .js-fare", "20000");
  await page.click(".sheet .js-ok");
  await calm(page);
  const z_tv = { x: await page.evaluate(() => KN.store.social.list("trips")[0] || {}), row: (await rowsIn(page, ".sc-plans")).filter((x) => /試験の帰省/.test(x))[0] || "" };
  t.check("帰省・旅行の紙：お土産を選ぶと かぶり が出る／年末年始ならお年玉（打つ欄は持たない）／保存で「これから」に（期間・予約を始める日・お土産）",
    /以前贈ったもの：.*どら焼き/.test(z_warn) && z_sum === "false,true,0" && z_tv.x.start === "2027-02-06" && z_tv.x.end === "2027-02-08" && z_tv.x.fare === 20000 && z_tv.x.souvenirs.length === 1 && z_tv.x.toshidama.length === 0
    && z_tv.row === "2027-02-06>試験の帰省|2/6〜2/8・予約 12/23から・お土産1件|", JSON.stringify({ z_warn, z_sum, z_tv }));
  const z_stp = await page.evaluate(({ h }) => {
    const T = KN.socialTies, L = KN.store.social, today = KN.util.todayKey();
    /* 今日から n 日先の、1年前の日（年をまたいでも今年の日に戻る）。 */
    const ago = (n) => { const d = KN.social.addDays(today, n); return `${+d.slice(0, 4) - 1}${d.slice(4)}`; }, md = ago(12).slice(5);
    L.add("interactions", { date: ago(12), personIds: [], summary: "試験の花火" });
    L.add("trips", { name: "去年の帰省", start: ago(20), householdId: h, souvenirs: [{ personId: "x", item: "品" }], toshidama: [] });
    const list = () => T.staplesOf({ people: L.list("people"), interactions: L.list("interactions"), trips: L.list("trips") }, today, L.settings().staplesOff);
    const first = list().map((c) => c.kind + ":" + c.date.slice(5)).join();
    return { first, md, h };
  }, { h: z_trp.ids.h });
  t.check("去年の今ごろ（計算）：会った（ひとこと付き）と帰省が、今年の日で並ぶ", z_stp.first.split(",").length === 2 && /^meet:/.test(z_stp.first), z_stp.first);
  await goFace(page, "home");
  const z_n = (await page.textContent("#screen-social .sc-staples summary")).trim();
  await page.click("#screen-social .sc-staples summary"); await calm(page);
  const z_rows = () => page.evaluate(() => document.querySelectorAll("#screen-social .sc-staples .sc-row").length), z_c0 = await z_rows();
  await page.click("#screen-social .sc-staples .sc-row >> nth=0 >> .js-put"); await calm(page);
  const z_c1 = [await z_rows(), await page.evaluate(() => (document.querySelector("#screen-social .sc-staples") || {}).open)];
  await page.click("#screen-social .sc-staples .sc-row >> nth=0 >> .js-no"); await calm(page);
  const z_sd = await page.evaluate(() => [document.querySelectorAll("#screen-social .sc-staples").length, KN.store.social.list("interactions").filter((i) => i.summary === "試験の花火").length, KN.store.social.settings().staplesOff.length, KN.store.social.list("trips").length].join());
  t.check("去年の今ごろ：入れるで今年の予定に、しないで今年だけ外れる（開いたまま。済めば段ごと消える）", z_n === "去年の今ごろ 2件" && z_c0 === 2 && z_c1.join() === "1,true" && z_sd === "0,2,1,2", JSON.stringify({ z_n, z_c0, z_c1, z_sd }));

  /* ---------- 行きたい所（REDESIGN-2 11-2。棚 spots）：足す・行った・元に戻す・読み直しで残る・知らない種類は「ほか」 ---------- */
  await page.evaluate(() => KN.screens.social.toFace("lists"));
  await calm(page);
  await page.click('#screen-social .sc-lists [data-to="spots"] .sc-row-hit');
  await calm(page);
  const sp0 = await page.evaluate(() => ({ empty: document.querySelector("#screen-social .empty .empty-title")?.textContent.trim(), fab: document.querySelector("#dock .js-new").getAttribute("aria-label") }));
  await page.click("#dock .js-new");
  await calm(page);
  const spf = await page.$$eval(".sheet .sc-form .field-label", (es) => es.map((e) => e.textContent.trim()).join(","));
  await page.fill('.sheet [data-k="name"]', "試験の宿");
  await page.click('.sheet .js-kind [data-id="stay"]');
  await page.fill('.sheet [data-k="area"]', "架空温泉");
  await page.fill('.sheet [data-k="url"]', "https://example.com/s");
  await page.fill('.sheet [data-k="memo"]', "試験のメモ");
  await page.press('.sheet [data-k="memo"]', "Enter");
  await calm(page);
  await page.evaluate(() => KN.store.social.add("spots", { name: "試験の店", kind: "未来の種類" }));
  await calm(page);
  const spRows = () => page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-spots > .sc-part")].map((e) => e.getAttribute("aria-label") + ":" + [...e.querySelectorAll(".sc-row-text")].map((x) => x.textContent.trim()).join()).join("/")
    + "|行った:" + [...document.querySelectorAll("#screen-social .sc-went .sc-row-text")].map((x) => x.textContent.trim()).join());
  const sp1 = { rows: await spRows(), n: await page.evaluate(() => { KN.screens.social.toFace("lists"); return document.querySelector('#screen-social .sc-lists [data-to="spots"] .sc-n')?.textContent; }) };
  await page.evaluate(() => KN.screens.social.toFace("spots"));
  await calm(page);
  await tick(page, '#screen-social .sc-spots .sc-row:has-text("試験の宿") .check');
  const sp2 = { rows: await spRows(), went: await page.evaluate(() => KN.store.social.list("spots").find((x) => x.name === "試験の宿").wentOn) };
  await page.click(".toast .toast-action");
  await calm(page);
  const sp3 = await spRows();
  await tick(page, '#screen-social .sc-spots .sc-row:has-text("試験の宿") .check');
  await page.click("#screen-social .sc-went summary");
  await tick(page, '#screen-social .sc-went .sc-row:has-text("試験の宿") .check');
  const sp4 = await spRows();
  await tick(page, '#screen-social .sc-spots .sc-row:has-text("試験の宿") .check');
  await page.reload();
  await calm(page);
  const sp5 = await page.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("spots"); return KN.store.social.list("spots").map((x) => [x.name, x.kind, x.area, x.url, x.memo, !!x.wentOn].join("|")).sort().join("/"); });
  await calm(page);
  await page.click('#screen-social .sc-spots .sc-row:has-text("試験の店") .sc-row-hit');
  await calm(page);
  const sp6 = await page.evaluate(() => ({ kind: document.querySelector(".sheet .js-kind [aria-pressed=true]")?.dataset.id, open: !!document.querySelector(".sheet .sc-spot-open") }));
  await page.click(".sheet .js-ok");
  await calm(page);
  const sp7 = await page.evaluate(() => KN.store.social.list("spots").find((x) => x.name === "試験の店").kind);
  t.check("行きたい所：空は一言、＋は「行きたい所を追加」、紙は 名前・種類・どこ・リンク・メモ",
    sp0.empty === "行きたい所はありません" && sp0.fab === "行きたい所を追加" && spf === "名前,種類,場所,リンク,だれと,メモ", JSON.stringify({ sp0, spf }));
  t.check("行きたい所：種類ごとの見出し（知らない種類は「ほか」）・リストの一覧の件数・丸で「行った」へ畳み・元に戻すで戻る・畳みの丸を外すと戻る",
    sp1.rows === "泊まる:試験の宿/その他:試験の店|行った:" && sp1.n === "2" && sp2.rows === "その他:試験の店|行った:試験の宿" && /^\d{4}-\d{2}-\d{2}$/.test(sp2.went)
    && sp3 === sp1.rows && sp4 === sp1.rows, JSON.stringify({ sp1, sp2, sp3, sp4 }));
  t.check("行きたい所：読み直しで残り、知らない種類は記録に残る（紙では「ほか」・保存しても書き換えない）。リンクの無い所に「開く」は無い",
    sp5 === "試験の宿|stay|架空温泉|https://example.com/s|試験のメモ|true/試験の店|未来の種類||||false" && sp6.kind === "other" && !sp6.open && sp7 === "未来の種類", JSON.stringify({ sp5, sp6, sp7 }));
  /* 部門とテイクアウト（行きたい所とは別の一つ。棚は同じ）：札で選ぶ・足す・外す、部門ごとの見出し、AI の +テイクアウト */
  await calm(page);
  const gn0 = await page.$$eval('#screen-social .sc-spots .sc-h', (es) => es.some((e) => e.textContent.includes("テイクアウト")));
  await page.evaluate(() => KN.screens.social.toFace("takeout"));
  await calm(page);
  await page.click("#dock .js-new");
  await calm(page);
  await page.fill('.sheet [data-k="name"]', "試験の持ち帰り甲");
  const gn1 = { kinds: await page.locator(".sheet .js-kind").count(), chips: await page.$$eval(".sheet .js-genres .chip[data-id]", (es) => es.map((e) => e.dataset.id).join()) };
  await page.click('.sheet .js-genres [data-id="パン"]');
  await page.click(".sheet .js-ok");
  await calm(page);
  await page.click("#dock .js-new");
  await calm(page);
  await page.fill('.sheet [data-k="name"]', "試験の持ち帰り乙");
  await page.click(".sheet .js-tag-add");
  await calm(page);
  await page.fill(".sheet .js-input", "試験の部門");
  await page.press(".sheet .js-input", "Enter");
  await calm(page);
  const gn2 = await page.$eval(".sheet .js-genres [aria-pressed=true]", (e) => e.dataset.id);
  await page.click(".sheet .js-ok");
  await calm(page);
  await page.evaluate(() => KN.store.social.add("spots", { name: "試験の持ち帰り丙", kind: "takeout" }));
  await calm(page);
  const gn3 = await page.evaluate(() => [...document.querySelectorAll('#screen-social .sc-spots > .sc-part')].map((e) => e.getAttribute("aria-label")).join("/"));
  await page.click('#screen-social .sc-spots .sc-row:has-text("試験の持ち帰り甲") .sc-row-hit');
  await calm(page);
  await page.click('.sheet .js-genres [data-id="パン"]');
  await page.click(".sheet .js-ok");
  await calm(page);
  const gn4 = await page.evaluate(() => KN.store.social.list("spots").find((x) => x.name === "試験の持ち帰り甲").genre);
  const gn5 = await page.evaluate(() => KN.socialAi.parse(["【取り込み】", "+テイクアウト | 名前=試験の持ち帰り丁 | 部門=惣菜部門", "+行きたい所 | 名前=試験の持ち帰り戊 | 種類=テイクアウト | 部門=パン", "【取り込み終わり】"].join("\n"), { ...KN.screens.social.ruleCtx(), today: KN.util.todayKey(), holds: [], trips: [], ai: [] }).items.map((x) => `${x.kind}:${x.fields.kind}:${x.fields.genre}`).join());
  t.check("テイクアウト：行きたい所とは別の面・部門を選ぶ／足す／外す・部門ごとの見出し・AI の +テイクアウト",
    !gn0 && gn1.kinds === 0 && gn1.chips.startsWith("バーガー,パン,惣菜") && gn2 === "試験の部門" && gn3 === "パン/試験の部門/その他" && gn4 === "" && gn5 === "テイクアウト:takeout:惣菜,テイクアウト:takeout:パン", JSON.stringify({ gn0, gn1, gn2, gn3, gn4, gn5 }));
  /* ＋の紙の頭から、コピーしてある AI の返事を確かめへ */
  await calm(page);
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => "【取り込み】\n+テイクアウト | 名前=試験の持ち帰り己 | 部門=パン\n【取り込み終わり】", writeText: async () => {} } }); });
  await page.click("#dock .js-new");
  await calm(page);
  await page.click(".sheet .js-ai-paste");
  await calm(page);
  const pa1 = await page.evaluate(() => ({ face: KN.screens.social.face(), sheets: document.querySelectorAll(".sheet.is-open").length, seen: document.querySelector("#screen-social .sc-sheet:not(.sc-ghost)").textContent.includes("試験の持ち帰り己") }));
  t.check("＋の紙の「AI の返事を貼る」で、コピーした返事の確かめが開く", pa1.face === "ai" && pa1.sheets === 0 && pa1.seen, JSON.stringify(pa1));
  await page.evaluate(() => KN.screens.social.toFace("lists"));
  await calm(page);

  /* ---------- リスト（上の札の5つ目・棚 lists。plan.md 取2）：一覧（行きたい所が頭）・＋で選ぶか新しい名前・済み・元に戻す・名前を直す・消す・読み直し ---------- */
  await page.evaluate(() => { const L = KN.store.social; L.add("lists", { list: "試験のお土産", text: "試験の菓子", memo: "試験の二箱" }); L.add("lists", { list: "試験の候補", text: "試験の本" });
    KN.screens.social.toFace("lists"); });
  await calm(page);
  const lsRows = () => page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-lists .sc-row")].map((r) => (r.dataset.to ? r.dataset.to : r.dataset.list + ":" + (r.querySelector(".sc-n")?.textContent || ""))).join("/"));
  const ls0 = { rows: await lsRows(), fab: await page.evaluate(() => document.querySelector("#dock .js-new").getAttribute("aria-label")) };
  await page.click("#dock .js-new");
  await calm(page);
  const lsf = await page.$$eval(".sheet .sc-form .field:not([hidden]) > .field-label", (es) => es.map((e) => e.textContent.trim()).join(","));
  await page.click('.sheet .js-lists .chip[data-id="試験のお土産"]');
  const lsFocus = await page.evaluate(() => document.activeElement.dataset.k);
  await page.fill('.sheet [data-k="text"]', "試験の茶");
  await page.press('.sheet [data-k="text"]', "Enter"); await calm(page);
  /* 改行で一件入り、紙は閉じずに次へ（リストとカーソルはそのまま・入れた字が下に並ぶ）。何行も貼れば一行ずつ。元に戻すで、その回のぶんだけ外れる。 */
  const st = async () => page.evaluate(() => ({ items: KN.store.social.list("lists").filter((x) => x.list === "試験のお土産").map((x) => x.text).join(), box: document.activeElement.dataset.k + ":" + document.activeElement.value, added: (document.querySelector(".sheet .sc-added") || {}).textContent, open: document.querySelectorAll(".sheet.is-open").length }));
  const q1 = await st();
  await page.evaluate(() => { const d = new DataTransfer(); d.setData("text/plain", "試験の海苔\n試験の飴\n"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }); await page.click(".sheet .js-again"); await calm(page);
  const q2 = await st(); await press(page, "元に戻す"); const q3 = await st();
  t.check("リストの追加：改行で一件ずつ続けて入る（紙は閉じない）・何行も貼れば一行ずつ・元に戻せる", q1.items.endsWith("試験の茶") && q1.box === "text:" && q1.added === "試験の茶" && q1.open === 1 && q2.items.endsWith("試験の茶,試験の海苔,試験の飴") && q2.added === "試験の茶・試験の海苔・試験の飴" && q3.items === q1.items, JSON.stringify([q1, q2, q3]));
  await leave(page);
  await page.click("#dock .js-new");
  await calm(page);
  await page.click(".sheet .js-fresh");
  await page.fill('.sheet [data-k="list"]', "試験の新しい");
  await page.fill('.sheet [data-k="text"]', "試験の一つ目");
  await page.click(".sheet .js-ok");
  await calm(page);
  const ls1 = await lsRows();
  await page.click('#screen-social .sc-lists [data-list="試験のお土産"] .sc-row-hit');
  await calm(page);
  const lsPage = () => page.evaluate(() => ({ face: KN.screens.social.face(), h: document.querySelector("#screen-social .sc-page-h h2")?.textContent.trim(),
    rows: [...document.querySelectorAll("#screen-social .sc-list > :is(.card, .sc-part) .sc-row-text")].map((x) => x.textContent.trim()).join(),
    done: [...document.querySelectorAll("#screen-social .sc-list .sc-went .sc-row-text")].map((x) => x.textContent.trim()).join(),
    fab: document.querySelector("#dock .js-new").getAttribute("aria-label") }));
  const ls2 = await lsPage();
  await tick(page, '#screen-social .sc-list .sc-row:has-text("試験の菓子") .check');
  const ls3 = { ...(await lsPage()), on: await page.evaluate(() => KN.store.social.list("lists").find((x) => x.text === "試験の菓子").doneOn) };
  await page.click(".toast .toast-action");
  await calm(page);
  const ls4 = await lsPage();
  await page.click("#screen-social .sc-page-h .js-edit");
  await calm(page);
  await page.fill(".sheet .js-name", "試験の土産");
  await page.click(".sheet .js-ok");
  await calm(page);
  const ls5 = { ...(await lsPage()), names: await page.evaluate(() => KN.socialOps.listNames().join()) };
  await page.reload();
  await calm(page);
  const ls6 = await page.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("lists"); KN.screens.social.openList("試験の土産");
    return KN.store.social.list("lists").map((x) => [x.list, x.text, x.memo || "", !!x.doneOn].join("|")).sort().join("/"); });
  await calm(page);
  await page.click("#screen-social .sc-page-h .js-edit");
  await calm(page);
  await page.click(".sheet.is-open .js-menu");
  await calm(page);
  const lsDel = await page.evaluate(() => { const b = [...document.querySelectorAll("button, [role=menuitem]")].find((x) => x.textContent.trim() === "削除"); if (b) b.click(); return !!b; });
  await calm(page);
  const ls7 = { face: await page.evaluate(() => KN.screens.social.face()), rows: await lsRows() };
  await page.click(".toast .toast-action");
  await calm(page);
  const ls8 = await lsRows();
  t.check("リスト：わが家のこと（決まった頁）のあいだに名前をつけたリストが足した順・件数はまだの数、＋は「リストを追加」（札で選ぶと内容へ）",
    ls0.rows === "spots/takeout/ideas/試験のお土産:1/試験の候補:1" && ls0.fab === "リストを追加" && lsf === "リスト,内容,メモ,写真" && lsFocus === "text"
    && ls1 === "spots/takeout/ideas/試験のお土産:2/試験の候補:1/試験の新しい:1", JSON.stringify({ ls0, lsf, lsFocus, ls1 }));
  t.check("リスト：頁は題がリストの名前・＋は「◯を追加」・丸で「済み」へ畳み・元に戻すで戻る",
    ls2.face === "list" && ls2.h === "試験のお土産" && ls2.rows === "試験の菓子,試験の茶" && ls2.fab === "試験のお土産を追加"
    && ls3.rows === "試験の茶" && ls3.done === "試験の菓子" && /^\d{4}-\d{2}-\d{2}$/.test(ls3.on) && ls4.rows === ls2.rows && !ls4.done, JSON.stringify({ ls2, ls3, ls4 }));
  t.check("リスト：名前を直すとどの行も移り題も替わる・読み直しで残る・消すと一覧へ戻り、元に戻すで戻る",
    ls5.h === "試験の土産" && ls5.rows === ls2.rows && ls5.names === "試験の土産,試験の候補,試験の新しい"
    && ls6 === "試験の候補|試験の本||false/試験の土産|試験の茶||false/試験の土産|試験の菓子|試験の二箱|false/試験の新しい|試験の一つ目||false"
    && lsDel && ls7.face === "lists" && ls7.rows === "spots/takeout/ideas/試験の候補:1/試験の新しい:1" && ls8 === "spots/takeout/ideas/試験の土産:2/試験の候補:1/試験の新しい:1",
    JSON.stringify({ ls5, ls6, lsDel, ls7, ls8 }));
  /* 手土産は現在地から近い順：「AI に聞く」で写した文の返事（~リスト）で店の位置が入り、ボタンで並ぶ。現在地は書かない。許しが済んでいれば開くだけで並ぶ。 */
  await page.evaluate(() => { const L = KN.store.social; window.nrWho = L.add("people", { displayName: "架空太郎" }).id;
    for (const [text, memo, geo] of [["品甲", "架空太郎に 箱入り"], ["品乙", "", { lat: 35.1, lon: 139.1 }], ["品丙"], ["品丁"]]) L.add("lists", { list: "試験の手土産", text, memo, ...(geo ? { geo } : {}) });
    KN.screens.social.toFace("lists"); KN.screens.social.openList("試験の手土産"); });
  await calm(page);
  const nrSee = () => page.evaluate(() => { const r = document.querySelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-list"), names = (e) => [...e.querySelectorAll(".sc-row-text")].map((x) => x.textContent.trim()).join();
    return [...r.children].map((e) => (e.matches(".sc-near") ? `[${e.textContent.trim()}]` : e.matches(".sc-part") ? `${e.getAttribute("aria-label")}:${names(e)}` : names(e))).join("/"); });
  const nr0 = await nrSee();
  await page.evaluate(() => { window.nrCopy = KN.util.copy; KN.util.copy = async (t) => { window.nrText = t; return true; }; });
  await page.click("#screen-social .js-ask-geo"); await calm(page);
  const nr1 = await page.evaluate(() => { KN.util.copy = window.nrCopy; const t = window.nrText || "";
    return [t.includes("・内容=品甲（メモ：◯◯"), t.includes("架空太郎"), t.includes("・内容=品乙"), t.includes("・内容=品丙"), t.includes("~リスト | リスト=試験の手土産 |")].join(); });
  const nr2 = await page.evaluate(() => { const A = KN.socialAi, L = KN.store.social, n = L.list("lists").length, ctx = { ...KN.screens.social.ruleCtx(), today: KN.util.todayKey(), ids: {}, names: {} };
    const p = A.parse(["【取り込み】", "~リスト | リスト=試験の手土産 | 内容=品甲 | 位置=35.01800,139.00000", "＋リスト | リスト=試験の手土産 | 内容=品丙 | 位置=139.00000,35.00400",
      "~リスト | リスト=試験の手土産 | 内容=品乙 | 位置=35.1,139.1", "~リスト | リスト=試験の手土産 | 内容=品戊 | 位置=35.1,139.1", "~リスト | リスト=試験の手土産 | 内容=品丁 | 位置=1.5,2.5", "【取り込み終わり】"].join("\n"), ctx);
    window.nrDiff = A.apply(p, ctx, L, "x").diff;
    return [p.items.map((i) => `${i.label}|${i.show.join()}|${i.on}`).join("/"), p.check.map((c) => c.why).join(), L.list("lists").length - n].join("//"); });
  await calm(page);
  const nr3 = await nrSee();
  await page.evaluate(() => { const g = navigator.geolocation; window.nrGet = g.getCurrentPosition; g.getCurrentPosition = (ok, ng) => ng({ code: 1 }); });
  await page.click("#screen-social .sc-near"); await calm(page);
  const nr4 = [await page.evaluate(() => { delete navigator.geolocation.getCurrentPosition; if (navigator.geolocation.getCurrentPosition !== window.nrGet) navigator.geolocation.getCurrentPosition = window.nrGet; return [...document.querySelectorAll(".toast")].some((e) => e.textContent.includes("現在地を取得できませんでした")); }), (await nrSee()) === nr3].join();
  await page.context().grantPermissions(["geolocation"]); await page.context().setGeolocation({ latitude: 35.00012, longitude: 139 });
  const nrBand = () => page.waitForSelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-list .sc-part[aria-label='1kmまで']", { timeout: 8000 }).then(() => calm(page));
  await page.click("#screen-social .sc-near"); await nrBand();
  const nr5 = await nrSee(), nrSub = await page.evaluate(() => [[...document.querySelectorAll("#screen-social .sc-list .sc-row")].map((e) => (e.textContent.match(/[\d.]+k?m/) || [""])[0]).join(), JSON.stringify({ ...localStorage }).includes("35.00012")].join("|"));
  await page.clock.setFixedTime(new Date(2026, 11, 8, 12, 45));   // 10分を過ぎたら捨て、許しが済んでいるので開くだけで取り直す
  await page.evaluate(() => { KN.screens.social.toFace("lists"); KN.screens.social.openList("試験の手土産"); }); await nrBand();
  const nr6 = (await nrSee()) === nr5;
  await page.click('#screen-social .sc-list .sc-row:has-text("品甲") .sc-row-hit'); await calm(page);
  const nr7 = [await page.inputValue('.sheet [data-k="geo"]')];
  await page.fill('.sheet [data-k="geo"]', ""); await page.click(".sheet .js-ok"); await calm(page);
  nr7.push(await nrSee());
  await page.evaluate(() => KN.socialAi.undo(window.nrDiff, KN.store.social)); await calm(page);
  const nr8 = await page.evaluate(() => KN.store.social.list("lists").filter((x) => x.list === "試験の手土産").map((x) => x.text + (x.geo ? 1 : 0)).join());
  await page.context().clearPermissions(); await page.clock.setFixedTime(new Date(2026, 11, 8, 12, 30));
  await page.evaluate(() => { const L = KN.store.social; L.list("lists").filter((x) => x.list === "試験の手土産").forEach((x) => L.remove("lists", x.id)); L.remove("people", window.nrWho); KN.screens.social.toFace("lists"); });
  await calm(page);
  t.check("手土産「AI に聞く」：位置の無い物だけ写す（名は伏せる）。返事は居る物の位置だけ入り、足さず、日本の外は要確認、元に戻せる",
    nr0 === "[現在地から近い順]/品乙/位置なし:品甲,品丙,品丁" && nr1 === "true,false,false,true,true"
    && nr2 === "位置：品甲|試験の手土産|true/位置：品丙|試験の手土産|true/位置：品乙|試験の手土産|false//リストにありません,位置を読み取れません//0" && nr8 === "品甲0,品乙1,品丙0,品丁0", JSON.stringify({ nr0, nr1, nr2, nr8 }));
  t.check("手土産は現在地から近い順：取れなければ並びはそのまま・取れたら距離の見出し・現在地は書かない・10分で捨て、許しが済んでいれば開くだけで並ぶ・位置は紙で消せる",
    nr3 === "[現在地から近い順]/品甲,品乙,品丙/位置なし:品丁" && nr4 === "true,true" && nr5 === "[現在地を更新]/1kmまで:品丙/3kmまで:品甲/それより遠く:品乙/位置なし:品丁" && nrSub === "400m,2km,14.4km,|false"
    && nr6 && nr7[0] === "35.018,139" && nr7[1] === "[現在地を更新]/1kmまで:品丙/それより遠く:品乙/位置なし:品甲,品丁", JSON.stringify({ nr3, nr4, nr5, nrSub, nr6, nr7 }));
  /* 行の左：内容 → メモの品物の言葉（「休み」「現金」の絵は引かない）→ リストの名前。無ければ丸。一件も当たらないリストは空けたまま。 */
  const lsArt = await page.evaluate(() => {
    const L = KN.store.social, F = KN.socialFace, A = KN.screens.todo.artOf, cookie = A("クッキー"), ids = [];
    const add = (list, text, memo) => { const x = L.add("lists", { list, text, memo }); ids.push(x.id); return x; };
    const a = add("候補甲", "あのみせ", "月曜休み。クッキー缶1,000円。現金のみ"), b = add("候補甲", "チョコレートのみせ", "クッキーもある"), c = add("候補甲", "あのみせ", "月曜休み。現金のみ"), d = add("お菓子", "あのみせ", "");
    add("候補乙", "あのみせ", "月曜休み");
    const svg = (s) => { const t = document.createElement("div"); t.innerHTML = s; return t.innerHTML; }, is = (x, s) => !!s && F.itemLead(x).innerHTML === svg(s);
    const lead = (n) => [...KN.socialOps.listPart(n).querySelectorAll(".sc-row")].map((r) => (r.matches(".is-bare") ? "bare" : r.querySelector(".sc-ped .todo-dot") ? "dot" : "art")).join();
    const out = { memo: is(a, cookie), name: is(b, A("チョコレート")), none: !F.hasLead(c), list: is(d, A("お菓子")), ko: lead("候補甲"), otsu: lead("候補乙") };
    ids.forEach((id) => L.remove("lists", id));
    return out;
  });
  t.check("リスト：左の絵は内容 → メモの品物 → リストの名前（休み・現金の絵は出ない）。無い行は丸・一件も無いリストは空けたまま",
    lsArt.memo && lsArt.name && lsArt.none && lsArt.list && lsArt.ko === "art,art,dot" && lsArt.otsu === "bare", JSON.stringify(lsArt));
  /* AI の +リスト：今のリストへは字の幅・かなを見ずに寄せ、無い名前は「新しいリスト」（外せる）、行きたい所は棚 spots へ。いつもの指示にリストの名前。 */
  const lsAi = await page.evaluate(() => {
    const L = KN.store.social, A = KN.socialAi, ctx = { ...KN.screens.social.ruleCtx(), today: KN.util.todayKey(), ids: {}, names: {} };
    const p = A.parse(["【取り込み】", "+リスト | リスト=試験の候補 | 内容=試験の雑誌 | メモ=試験の号", "+リスト | リスト=試験の別 | 内容=試験の傘 | 位置=北緯35.5度、東経139.5度",
      "+リスト | リスト=行きたい所 | 内容=試験の滝", "+リスト | 内容=試験の名なし", "【取り込み終わり】"].join("\n"), ctx);
    const items = p.items.map((i) => [i.kind, i.label, i.show.join(), i.warn.join()].join("|"));
    const res = A.apply(p, ctx, L, "x");
    const got = [L.list("lists").filter((x) => /試験の(雑誌|傘)/.test(x.text)).map((x) => `${x.list}:${x.text}:${x.memo || ""}${x.geo ? `${x.geo.lat}/${x.geo.lon}` : ""}`).sort().join(), !!L.list("spots").find((x) => x.name === "試験の滝")];
    A.undo(res.diff, L);
    const back = [L.list("lists").some((x) => /試験の(雑誌|傘)/.test(x.text)), L.list("spots").some((x) => x.name === "試験の滝")];
    const st = A.standing({ people: [], households: [], lists: KN.socialOps.listNames() }, { level: 2 });
    return { items, check: p.check.map((c) => c.why).join(), to: A.toText(res.to), got, back, st };
  });
  t.check("AI の +リスト：今のリストへ・無い名前は「新しいリスト」・行きたい所は spots・リストが無ければ要確認・元に戻すで外れる",
    lsAi.items.join("/") === "リスト|リスト：試験の雑誌|試験の候補|/リスト|リスト：試験の傘|試験の別,位置|新しいリスト/行きたい所|行きたい所：試験の滝||"
    && lsAi.check === "リスト名がありません" && lsAi.to === "リストに2・行きたい所に1・メモに1" && lsAi.got[0] === "試験の候補:試験の雑誌:試験の号,試験の別:試験の傘:35.5/139.5" && lsAi.got[1]
    && !lsAi.back[0] && !lsAi.back[1], JSON.stringify(lsAi));
  t.check("いつもの指示：+リスト の形・行きたい所との分け方・日記から拾う物にリスト・今のリストの名前",
    /^\+リスト \| リスト=… \| 内容=… \| メモ=…$/m.test(lsAi.st) && /\+行きたい所、ほかの候補.*\+リスト/.test(lsAi.st) && /リストに入れるものだけ/.test(lsAi.st)
    && /^リスト：試験の土産・試験の候補・試験の新しい$/m.test(lsAi.st), lsAi.st);
  /* 取3：もうある（daily の済んでいない同じ題・同じ日の済んだもの／social の閉じていない同じ題）は外して出す。字の幅・空白は見ない。 */
  const dupAi = await page.evaluate(() => {
    const S = KN.store, L = S.social, A = KN.socialAi, U = KN.util;
    S.addTodo({ title: "試験の電話をかける", due: "2099-02-01" });
    const old = S.addTodo({ title: "試験の済んだ用事", due: "2099-01-01" });
    S.update((s) => { const x = s.todos.find((y) => y.id === old.id); x.done = true; x.doneAt = "2099-01-01T10:00:00.000Z"; });
    L.add("suggestions", { title: "試験のお礼状", source: "manual", status: "open", startDate: U.todayKey(), occurrenceKey: "" });
    const p = A.parse(["【取り込み】", "+用事 | 内容=試験の 電話をかける | 日付=2099-02-03", "+用事 | 内容=試験の済んだ用事 | 日付=2099-01-01",
      "+用事 | 内容=試験の済んだ用事 | 日付=2099-01-08", "+用事 | 内容=試験の新しい用事", "+やること | 内容=試験のお礼状", "+やること | 内容=試験の別のお礼", "【取り込み終わり】"].join("\n"),
      { ...KN.screens.social.ruleCtx(), today: U.todayKey(), ids: {}, names: {} });
    return p.items.map((i) => `${i.on ? "入" : "外"}:${i.warn.join()}`).join("/");
  });
  t.check("取3：もうある用事（済んでいない同じ題・同じ日の済んだもの）とやること（閉じていない同じ題）は「もうあります」で外して出す",
    dupAi === "外:すでに登録されています/外:すでに登録されています/入:/入:/外:すでに登録されています/入:", dupAi);
  /* 書く紙の無い予定を済にしたら、一言に「書く」→ したこと（棚の memo）。予定の紙に出て、押すと直せる。 */
  await page.evaluate(() => { KN.store.social.add("suggestions", { title: "試験のメモの用事", source: "manual", status: "open", startDate: KN.util.todayKey(), occurrenceKey: "" }); });
  await calm(page);
  await page.evaluate(() => { const s = KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey()).find((x) => x.title === "試験のメモの用事"); KN.screens.social.react(s, "done"); });
  await calm(page);
  const macts = await page.evaluate(() => [...[...document.querySelectorAll(".toast")].pop().querySelectorAll(".toast-action")].map((b) => b.textContent.trim()).join("+"));
  await page.evaluate(() => [...document.querySelectorAll(".toast .toast-action")].find((b) => b.textContent.trim() === "記録する").click());
  await calm(page);
  await page.fill(".sheet .js-input", "試験の電話をした"); await page.press(".sheet .js-input", "Enter");
  await calm(page);
  const mmemo = await page.evaluate(() => { const s = KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey(), { all: true }).find((x) => x.title === "試験のメモの用事");
    KN.screens.social.suggSheet(s); return s.memo; });
  await calm(page);
  const mchip = await page.evaluate(() => document.querySelector(".sheet .js-memo")?.textContent.trim());
  await page.click(".sheet .js-close");
  await calm(page);
  t.check("書く紙の無い予定の済：一言に「書く」→ したこと を一言。予定の紙に出る",
    macts === "元に戻す+記録する" && mmemo === "試験の電話をした" && mchip === "試験の電話をした", JSON.stringify({ macts, mmemo, mchip }));
  /* 5日前に済ませた用事の「したこと」を今日書き直しても、記録の日付は済ませた日のまま */
  const mday = await page.evaluate(() => { const D = KN.util.shiftDay(KN.util.todayKey(), -5), at = new Date(`${D}T12:00:00`).toISOString(); let id;
    KN.store.update((s) => { const x = s.social.suggestions.find((y) => y.title === "試験のメモの用事"); x.updatedAt = at; x.doneAt = null; id = x.id; });
    KN.screens.social.suggSheet(KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey(), { all: true }).find((x) => x.recId === id)); return D; });
  await calm(page);
  await page.click(".sheet .js-memo"); await calm(page);
  await page.fill(".sheet .js-input", "試験の電話を二度した"); await page.press(".sheet .js-input", "Enter"); await calm(page);
  const mlog = await page.evaluate(() => KN.socialLog.past(KN.util.todayKey()).filter((x) => x.kind === "did" && x.rec.title === "試験のメモの用事").map((x) => `${x.date}|${x.rec.memo}`).join());
  t.check("「したこと」を後の日に書き直しても、記録の日付は済ませた日のまま", mlog === `${mday}|試験の電話を二度した`, `${mlog} / ${mday}`);

  /* ---------- Phase 7 区切り6：長寿（満・数え。ならわしで替わる）と年忌の受け入れ ---------- */
  const lg7 = await page.evaluate(() => {
    const R = KN.socialRules, V = KN.social;
    const people = [{ id: "s", displayName: "試験の本人", roles: ["self"], birthDate: "1990-01-01", householdId: "hw" },
      { id: "p", displayName: "試験の還暦", birthDate: "1966-04-20", householdId: "hj" }, { id: "d", displayName: "試験の故人", deathDate: "2025-03-10", householdId: "hj" }];
    const own = [{ id: "t", displayName: "試験の還暦", roles: ["self"], birthDate: "1966-04-20" }, people[2]];
    const H = (c) => [{ id: "hw", name: "わが家", region: "東海", owner: "both", customs: [], flags: {} }, { id: "hj", name: "試験の実家", region: "関東", owner: "both", customs: c, flags: {} }];
    const ctx = (c) => ({ people, households: H(c), gifts: [], customs: [], suggestions: [], settings: { region: "東海" } });
    const pick = (c, id) => R.occurrences(ctx(c), "2025-01-01").filter((x) => x.cardId === id).map((x) => `${x.startDate}→${x.dueDate} ${x.label || ""}`).join(",");
    const tl = (b) => V.timeline(own, "2025-01-01", 3, b).map((r) => `${r.year}:${r.rows.map((x) => x.marks.join("/")).join()}|${r.memorial.map((m) => m.label).join()}`).join(" ");
    return { man: pick([], "age.choju"), kazoe: pick([{ key: "長寿祝い", value: "数え" }], "age.choju"), tlMan: tl(), tlKazoe: tl(() => "kazoe") };
  });
  t.check("長寿：還暦は満なら 2026-04-20（365日前から）、ならわし「長寿祝い：数え」なら 2025-04-20",
    /^2025-04-20→2026-04-20 還暦（満60歳）/.test(lg7.man) && /^2024-04-20→2025-04-20 還暦（数え60歳）/.test(lg7.kazoe), JSON.stringify(lg7));
  t.check("年表：長寿の年と年忌の年が並ぶ（満は 2026、数えを渡すと 2025。一周忌 2026・三回忌 2027）",
    lg7.tlMan === "2025:| 2026:還暦|一周忌 2027:|3回忌" && lg7.tlKazoe === "2025:還暦| 2026:|一周忌 2027:|3回忌", JSON.stringify(lg7));
  await page.evaluate(() => {
    const L = KN.store.social, h = L.add("households", { name: "試験の数えの家", region: "関東", owner: "both", customs: [{ scope: "household", key: "長寿祝い", value: "数え" }] });
    L.add("people", { displayName: "試験の数え人", roles: ["self"], birthDate: `${+KN.util.todayKey().slice(0, 4) - 59}-04-20`, householdId: h.id });
    KN.screens.social.toFace("cal");
  });
  await page.evaluate(() => KN.screens.social.toFace("chart"));
  await calm(page);
  const ch7 = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-chart .sc-week")].flatMap((w) => [...w.querySelectorAll(".sc-row")]
    .filter((r) => /試験の数え人/.test(r.textContent) && /還暦/.test(r.textContent)).map(() => w.dataset.year)).join());
  t.check("年表の画面：家のならわし「長寿祝い：数え」を見て、満より1年早い今年に還暦が出る", ch7 === "2026", ch7);   // 頁の時計（part の at）の年
  await page.evaluate(() => KN.screens.social.toFace("home"));
});

part("AI", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* ---------- Phase 8 区切り1：AI 往復（ブリーフ・貼り戻しの解析・反映と元に戻す。付録C） ---------- */
  const ai = await page.evaluate(() => {
    const S = KN.store, L = S.social, A = KN.socialAi, today = KN.util.todayKey();
    S.reset();
    const hw = L.add("households", { name: "わが家", region: "東海", owner: "both" });
    const hj = L.add("households", { name: "試験の実家", region: "関東", owner: "both", memo: "試験の母は甘い物が好き" });
    const me = L.add("people", { displayName: "試験の本人", roles: ["self"], birthDate: "1990-01-01", householdId: hw.id });
    L.add("people", { displayName: "試験の妻", roles: ["spouse"], householdId: hw.id });
    const mom = L.add("people", { displayName: "試験の母", aliases: ["おかあさん"], householdId: hj.id, likes: ["和菓子"], considerations: ["そば"],
      relations: [{ toPersonId: me.id, kind: "child" }] });
    L.add("gifts", { direction: "given", personIds: [mom.id], householdId: hj.id, item: "試験のお茶", amount: 3000, occasion: "母の日", date: `${today.slice(0, 4)}-05-10` });
    const s2 = L.add("suggestions", { title: "試験の手配", source: "ai", startDate: today, dueDate: A.realDay("2099-01-10"), owner: "self", occurrenceKey: "ai|old|n1", status: "open" });
    const s3 = L.add("suggestions", { title: "試験の連絡", source: "ai", startDate: today, dueDate: A.realDay("2099-01-12"), owner: "self", occurrenceKey: "ai|old|n2", status: "open" });
    const ctx = () => ({ ...KN.screens.social.ruleCtx(), today, holds: L.list("holds"), trips: L.list("trips"), ai: L.list("ai", { all: true }) });
    const o = { personIds: [mom.id], householdIds: [hj.id], params: { 行事: "誕生日", 金額: "5,000円", 届く日: "来週" } };
    const b1 = A.brief("gift", ctx(), { ...o, level: 1 }), b2 = A.brief("gift", ctx(), { ...o, level: 2 });
    const b3 = A.brief("gift", ctx(), { ...o, level: 3 }), bx = A.brief("gift", ctx(), { ...o, level: 1, considerations: true, amounts: true });
    const bt = A.brief("today", ctx(), { level: 2 });
    const small = A.brief("weekly", ctx(), { level: 2, limit: 1000, householdIds: [hj.id], personIds: [mom.id] });
    const rec = A.remember(L, bt), t2 = A.tablesOf(L);
    const b4 = A.brief("today", ctx(), { level: 2 });
    return { n: A.PURPOSES.length, b1: b1.text, b2: b2.text, b3: b3.text, bx: bx.text, bt, small, t2, b4ids: Object.keys(b4.ids), rec: { id: rec.id, ids: rec.ids },
      s2: s2.id, s3: s3.id, s2key: s2.occurrenceKey, s3key: s3.occurrenceKey, today };
  });
  t.check("ブリーフ：目的は8種、頭に日時（曜日つき）・家族、末に取り込み形式と本文",
    ai.n === 8 && /^【くらしノートのデータ】作成：\d{4}-\d{2}-\d{2}（.）\d{2}:\d{2}\n目的：贈り物を選ぶ\n家族：/.test(ai.b1)
    && ai.b1.includes("【取り込み】\n+やること |") && ai.b1.includes("【取り込み終わり】") && /贈り物を3案出してください/.test(ai.b1) && /予算5,000円/.test(ai.b1), ai.b1);
  t.check("プライバシー段階：1は名前、2は呼び名（別名）、3は続柄だけで、名前・別名・メモの中の名前も出ない",
    /試験の母：/.test(ai.b1) && /おかあさん：/.test(ai.b2) && !/試験の母/.test(ai.b2) && !/試験の(母|本人|妻|実家)|おかあさん/.test(ai.b3) && /親：好み/.test(ai.b3), ai.b2 + "\n---\n" + ai.b3);
  t.check("配慮事項と金額は既定で外し、選んだときだけ入る", !/そば/.test(ai.b1) && !/¥3,000/.test(ai.b1) && /配慮=そば/.test(ai.bx) && /¥3,000/.test(ai.bx), ai.bx);
  t.check("やること：T-番号が付き、期限・持ち主を添える。番号は次のブリーフへ続く",
    /T-(\d{4}) 試験の手配 \| 期限=2099-01-10 \| 持ち主=自分/.exec(ai.bt.text) && ai.b4ids[0] === `T-${String(Math.max(...Object.keys(ai.bt.ids).map((k) => +k.slice(2))) + 1).padStart(4, "0")}`
    && ai.t2.ids[/T-(\d{4}) 試験の手配/.exec(ai.bt.text)[0].slice(0, 6)].key === ai.s2key, JSON.stringify({ ids: ai.bt.ids, b4: ai.b4ids }));
  t.check("長さの上限：超えたら古い順・遠い順に省き、省いた件数を末尾に書く（取り込み形式は残る）",
    ai.small.trimmed > 0 && /省きました/.test(ai.small.text) && ai.small.text.includes("【取り込み終わり】"), `${ai.small.text.length}／${ai.small.trimmed}`);

  const SAMPLE = `今日の段取りを3つに絞りました。理由は次のとおりです。（説明は省略）
【取り込み】
+やること | 内容=お歳暮を手配 | 期限=2026-12-12 | 持ち主=自分 | 家=テスト実家
~やること T-0002 | 期限=2026-12-15
✓やること T-0003
+贈答 | 向き=もらった | 日付=2026-12-24 | 相手=山田さん | 品=絵本 | 行事=誕生日 | お礼=未
+保留 | 内容=古希のお祝いを考える | 再浮上=2030-01-15
?要確認 | 内容=12/27の参加人数
+やること 区切りのない壊れた行
+予定 | 日時=2026-13-40 10:00 | 内容=存在しない日付
【取り込み終わり】
この続きは不要です。`;
  const pr = await page.evaluate((sample) => {
    const L = KN.store.social, A = KN.socialAi, today = KN.util.todayKey();
    const find = (t) => L.list("suggestions").find((x) => x.title === t);
    const ctx = { ...KN.screens.social.ruleCtx(), today, names: {}, ids: { "T-0002": { key: find("試験の手配").occurrenceKey, recId: find("試験の手配").id }, "T-0003": { key: find("試験の連絡").occurrenceKey, recId: find("試験の連絡").id } } };
    const p = A.parse(sample, ctx);
    return { c: p.counts, found: p.found, ops: p.items.map((i) => `${i.op}:${i.kind}`), check: p.check.map((x) => x.text), inbox: p.inbox.map((x) => x.text + "/" + x.why),
      refs: p.items.flatMap((i) => i.refs.map((r) => `${r.name}:${r.status}`)), show: p.items.map((i) => i.show.join(" ")),
      none: A.parse("説明だけ。+やること | 内容=区切りの外", ctx).found, d: A.dayText("2026-12-24"), unclosed: A.parse("【取り込み】\n+保留 | 内容=x | 再浮上=2030-01-01", ctx).open };
  }, SAMPLE);
  t.check("付録C：追加3（やること・贈答・保留）・変更1・完了1、要確認2、受信箱1。区切りの外は読まない",
    pr.c.add === 3 && pr.c.change === 1 && pr.c.done === 1 && pr.c.check === 2 && pr.c.inbox === 1 && pr.ops.join() === "add:やること,change:やること,done:やること,add:贈答,add:保留", JSON.stringify(pr));
  t.check("要確認は「12/27の参加人数」と存在しない日付の予定、受信箱は区切りの無い壊れた行",
    pr.check.join("|") === "12/27の参加人数|存在しない日付" && pr.inbox.join() === "+やること 区切りのない壊れた行/broken", JSON.stringify(pr));
  t.check("名前が見つからなければ選ばせる（家=テスト実家・相手=山田さん）。日付は曜日つき、区切りの外だけなら読まない",
    pr.refs.join() === "テスト実家:missing,山田さん:missing" && pr.d === "2026-12-24（木）" && pr.show[3].includes("2026-12-24（木）") && pr.none === false && pr.unclosed === true, JSON.stringify(pr));

  const ap = await page.evaluate((sample) => {
    const L = KN.store.social, A = KN.socialAi, today = KN.util.todayKey();
    const find = (t) => L.list("suggestions").find((x) => x.title === t);
    const mk = () => ({ ...KN.screens.social.ruleCtx(), today, names: {}, ids: { "T-0002": { key: find("試験の手配").occurrenceKey, recId: find("試験の手配").id }, "T-0003": { key: find("試験の連絡").occurrenceKey, recId: find("試験の連絡").id } } });
    const snap = () => JSON.stringify(KN.store.get().social);
    /* 選ばせないまま反映：名前の無い行は受信箱へ（人も家も作らない）。 */
    const p1 = A.parse(sample, mk());
    const r1 = A.apply(p1, mk(), L, "x1");
    const afterA = { people: L.list("people").length, houses: L.list("households").length, inbox: L.list("inbox").map((x) => x.text), gifts: L.list("gifts").length, holds: L.list("holds").length,
      due: find("試験の手配").dueDate, done: find("試験の連絡").status };
    A.undo(r1.diff, L);
    const back = { inbox: L.list("inbox").length, holds: L.list("holds").length, due: find("試験の手配").dueDate, done: find("試験の連絡").status, };
    /* 作るを選ぶ：家・人が一度だけ作られ、贈答に相手と家、もらった贈答にお礼の期限。外した行は反映されない。 */
    const p2 = A.parse(sample, mk());
    p2.items[0].choice["テスト実家"] = "create"; p2.items[3].choice["山田さん"] = "create"; p2.items[4].on = false;
    const r2 = A.apply(p2, mk(), L, "x2");
    const g = L.list("gifts").find((x) => x.item === "絵本"), h = L.list("households").find((x) => x.name === "テスト実家"), who = L.list("people").find((x) => x.displayName === "山田");
    const sg = L.list("suggestions").find((x) => x.title === "お歳暮を手配");
    const afterB = { h: !!h, who: !!who, gift: g && g.personIds[0] === who.id && g.direction === "received" && g.occasion === "誕生日" && g.thanksDue === KN.social.addDays(g.date, 3),
      thanksDue: g && g.thanksDue, sg: sg && sg.source === "ai" && sg.targetHouseholdId === h.id && sg.dueDate === "2026-12-12" && sg.owner === "self", holds: L.list("holds").length };
    A.undo(r2.diff, L);
    return { r1: r1.counts, afterA, back, r2: r2.counts, afterB, gone: L.list("gifts").filter((x) => x.item === "絵本").length + L.list("holds").length + L.list("households").filter((x) => x.name === "テスト実家").length + L.list("suggestions").filter((x) => x.title === "お歳暮を手配").length };
  }, SAMPLE);
  t.check("反映：名前を決めない行は受信箱へ（人も家も作らない）、変更・完了が棚に入る。元に戻すで全部戻る",
    ap.afterA.people === 3 && ap.afterA.houses === 2 && ap.afterA.gifts === 1 && ap.afterA.holds === 1 && ap.afterA.due === "2026-12-15" && ap.afterA.done === "done"
    && ap.afterA.inbox.some((x) => /^\+やること \| 内容=お歳暮/.test(x)) && ap.afterA.inbox.some((x) => /^要確認：12\/27/.test(x)) && ap.afterA.inbox.some((x) => /壊れた行/.test(x))
    && ap.back.inbox === 0 && ap.back.holds === 0 && ap.back.due === "2099-01-10" && ap.back.done === "open", JSON.stringify(ap));
  t.check("反映：「作る」を選べば家・人が一度だけ作られて贈答・やることに結ばれ、外した行は入らない。元に戻すで消える",
    ap.afterB.h && ap.afterB.who && ap.afterB.gift && ap.afterB.sg && ap.afterB.holds === 0 && ap.gone === 0, JSON.stringify(ap));

  /* 名前を伏せる一本（画面の「続柄で出す」と AI へ渡す文が同じものを使う）。 */
  const hd = await page.evaluate(() => {
    const L = KN.store.social, A = KN.socialAi, today = KN.util.todayKey();
    const h = KN.social.hider([[["試験 花子", "しけん はなこ"], "長女"], [["葵", "あおい"], "次女"], [["見本 健一", "健一おじさん"], "健一おじさん"], [["試験 太郎"], "自分"], [["りん"], "姪"], [["ケン"], "甥"]]);
    const f = ["花子と葵と健一さんで食事", "葵祭と蓮根とりんごとアンケン", "試験さん", "葵、りんとあおいの誕生日", "健一おじさんへ", "葵誕生日", "試験花子・ケン"].map(h).join("|");
    KN.store.reset();
    const hh = L.add("households", { name: "試験の家", memo: "花子は水泳、葵は歌" });
    L.add("people", { displayName: "試験 太郎", roles: ["self"], householdId: hh.id }); const ko = L.add("people", { displayName: "試験 花子", householdId: hh.id }); L.add("people", { displayName: "葵", householdId: hh.id });
    L.add("interactions", { date: KN.social.addDays(today, 1), summary: "花子さんと葵で食事", personIds: [ko.id] });
    const ctx = { ...KN.screens.social.ruleCtx(), today, holds: [], trips: [], ai: [] }, o = { personIds: [ko.id], householdIds: [hh.id] };
    return { f, b: [1, 2, 3].map((level) => /花子|葵/.test(A.brief("weekly", ctx, { ...o, level }).text)).join() };
  });
  t.check("名前を伏せる：下の名・名字・一字の名まで。葵祭・りんごは残し、二人に当たる名字は ◯◯・呼び名の中の名は触らない",
    hd.f === "長女と次女と健一おじさんさんで食事|葵祭と蓮根とりんごとアンケン|◯◯さん|次女、姪と次女の誕生日|健一おじさんへ|次女誕生日|長女・甥", hd.f);
  t.check("AI へ渡す文：呼び名・続柄だけなら、メモや予定の中の下の名も出ない（実名のときは出る）", hd.b === "true,false,false", hd.b);

  /* 返事の飾り・前の依頼文の表・あとから手で足したもの。 */
  const ax = await page.evaluate(() => {
    const L = KN.store.social, A = KN.socialAi, today = KN.util.todayKey(), out = {};
    KN.store.reset();
    const old = L.add("people", { displayName: "試験の友" }); L.remove("people", old.id);
    const p = L.add("people", { displayName: "試験の友" }), h = L.add("households", { name: "試験の家", memo: "前のメモ" });
    const ctx = () => ({ ...KN.screens.social.ruleCtx(), today, names: { 試験の友: { kind: "person", id: old.id } }, ids: {} });
    const deco = A.parse(["**【取り込み】**", "```text", "- +予定 | 日時=2099-01-03 | 内容=試験の一 | 人=試験の友", "* **+相談 | 内容=試験の二**", "1. +相談 | 内容=試験の三", "`+相談 | 内容=試験の四`", "---", "```", "**【取り込み終わり】**"].join("\n"), ctx());
    out.deco = [deco.items.length, deco.inbox.length, deco.check.length].join(); out.alive = deco.items[0] && deco.items[0].refs[0].id === p.id;
    const q = A.parse(["【取り込み】", "+人メモ | 人=試験の友 | 内容=AIの近況", "+ほしい物 | 人=試験の友 | 品=AIの品", "+家メモ | 家=試験の家 | 内容=AIのメモ", "+予定 | 日時=2099-01-03 | 内容=AIの予定", "【取り込み終わり】"].join("\n"), ctx());
    const r = A.apply(q, ctx(), L, "x9"), was = L.get("people", p.id);
    L.update("people", p.id, { updates: [...was.updates, { date: today, text: "手の近況" }], wishes: [...was.wishes, { text: "手の品", done: false }] });
    L.update("households", h.id, { memo: L.get("households", h.id).memo + "\n手のメモ" });
    const kept = A.undo(r.diff, L), now = L.get("people", p.id);
    out.undo = [now.updates.map((x) => x.text).join("+"), now.wishes.map((x) => x.text).join("+"), L.get("households", h.id).memo.replace(/\n/g, "/"), L.list("interactions").length, kept].join("|");
    /* 反映の時刻よりあとに直した一件（足したもの）と、欄の控えを持たない古い履歴は、手を付けず数だけ返す。 */
    const g = L.add("interactions", { date: today, summary: "あとで直した", personIds: [] });
    const n = A.undo({ adds: [{ shelf: "interactions", id: g.id }], edits: [{ shelf: "people", id: p.id, back: { updates: [] } }], removes: [] }, L, "2020-01-01T00:00:00.000Z");
    out.late = [n, !L.get("interactions", g.id).deletedAt, L.get("people", p.id).updates.length].join();
    KN.store.reset();
    return out;
  });
  t.check("返事の飾り（囲み・箇条書き・太字）を外して読み、メモに飾りの字を残さない", ax.deco === "4,0,0", ax.deco);
  t.check("前の依頼文の表にある名前でも、消した人には結ばない（いま居る同じ名前の人へ）", ax.alive === true, String(ax.alive));
  t.check("AI の「元に戻す」：反映が足したぶんだけ抜き、あとから手で足した近況・ほしい物・メモは残る", ax.undo === "手の近況|手の品|前のメモ/手のメモ|0|0", ax.undo);
  t.check("AI の「元に戻す」：あとから直した一件と、控えの無い古い履歴には手を付けない", ax.late === "2,true,1", ax.late);

  /* ---------- Phase 8 区切り2：AI の面（ブリーフ・貼り戻し・差分・履歴） ---------- */
  await page.evaluate(() => {
    const L = KN.store.social;
    KN.store.reset();
    const h = L.add("households", { name: "わが家", region: "東海", owner: "both" });
    L.add("people", { displayName: "試験の本人", roles: ["self"], birthDate: "1990-01-01", householdId: h.id });
    L.add("people", { displayName: "試験の母", aliases: ["おかあさん"] });
    KN.app.showScreen("social"); KN.screens.social.toFace("ai");
  });
  const AI = "#screen-social .sc-ai";
  const aiTabs = await page.$$eval(`${AI} .js-tab .chip`, (bs) => bs.map((b) => b.textContent.trim()));
  const aiPurposes = await page.$$eval(`${AI} .js-purpose .chip`, (bs) => bs.length);
  const aiOut0 = await page.inputValue(`${AI} .js-out`);
  t.check("AI の面：札は ブリーフ・貼り戻し・履歴、目的は8つ、ブリーフが読めて字数が出る",
    aiTabs.join() === "プロンプト,回答を貼り付け,履歴" && aiPurposes === 8 && /^【くらしノートのデータ】作成：\d{4}-\d{2}-\d{2}（.）/.test(aiOut0)
    && /字/.test(await page.textContent(`${AI} .js-note`)), aiTabs.join() + aiOut0.slice(0, 40));
  await page.click(`${AI} .js-purpose .chip[data-id="gift"]`);
  const gp = await page.$$eval(`${AI} .js-params input`, (is) => is.length);
  await page.fill(`${AI} .js-params input >> nth=0`, "試験の母");
  await page.click(`${AI} .js-level .chip[data-id="3"]`);
  const gOut = await page.inputValue(`${AI} .js-out`);
  t.check("AI の面：贈り物は欄が4つ、打つと本文に入り、続柄だけにすると名前が出ない",
    gp === 4 && /目的：贈り物を選ぶ/.test(gOut) && !/試験の(母|本人)/.test(gOut.replace(/試験の母への/, "")), `${gp}\n${gOut.slice(0, 200)}`);
  await page.click(`${AI} .js-purpose .chip[data-id="today"]`);
  await page.click(`${AI} .js-copy`);
  await calm(page);
  const aiRec = await page.evaluate(() => KN.store.social.list("ai").map((r) => ({ id: r.id, p: r.purpose, b: r.brief.slice(0, 12), tab: document.querySelector("#screen-social .sc-ai .js-tab .chip[aria-pressed=true]").dataset.id })));
  t.check("AI の面：コピーすると往復が履歴の棚に1件残り（ブリーフつき）、貼り戻しの札へ移る",
    aiRec.length === 1 && aiRec[0].p === "today" && aiRec[0].b === "【くらしノートのデータ】" && aiRec[0].tab === "paste", JSON.stringify(aiRec));
  const RESP = ["今日の段取りです。", "【取り込み】", "+やること | 内容=画面の試験 | 期限=2099-02-01 | 持ち主=自分",
    "+贈答 | 向き=あげた | 日付=2099-02-02 | 相手=未登録さん | 品=試験の品 | 行事=誕生日", "+保留 | 内容=画面の保留 | 再浮上=2099-03-01",
    "?要確認 | 内容=人数", "+やること 区切りのない壊れた行", "【取り込み終わり】", "終わり"].join("\n");
  await page.fill(`${AI} .js-in`, RESP);
  await page.click(`${AI} .js-read`);
  const aiDf = await page.evaluate(() => {
    const q = (s) => [...document.querySelectorAll(s)];
    return { rows: q("#screen-social .sc-ai-row").length, sum: document.querySelector("#screen-social .sc-ai-sum").textContent,
      picks: q("#screen-social .sc-ai-pick").length, go: document.querySelector("#screen-social .js-go").textContent };
  });
  t.check("AI の面：読むと差分が出る（追加3・要確認1・受信箱1）、未登録の相手には選びが出て、反映の件数が見える",
    aiDf.rows === 5 && aiDf.sum === "追加3・要確認1・メモ1" && aiDf.picks === 1 && aiDf.go === "反映（5件）", JSON.stringify(aiDf));
  await page.click(`${AI} .sc-ai-row:has-text("画面の保留") .sc-ai-on`);
  await page.click(`${AI} .sc-ai-pick .chip[data-id="create"]`);
  t.check("AI の面：1件外すと反映の件数が減る", (await page.textContent(`${AI} .js-go`)) === "反映（4件）", await page.textContent(`${AI} .js-go`));
  await page.click(`${AI} .js-go`);
  await calm(page);
  const aiDone = await page.evaluate(() => {
    const L = KN.store.social, r = L.list("ai")[0];
    return { sg: L.list("suggestions").filter((x) => x.title === "画面の試験").length, holds: L.list("holds").length,
      gift: L.list("gifts").filter((g) => g.item === "試験の品").length, who: L.list("people").filter((p) => p.displayName === "未登録").length,
      inbox: L.list("inbox").map((x) => x.text), rec: { resp: !!r.response, applied: (r.applied || []).length, diff: !!r.diff, text: document.querySelector("#screen-social .js-in").value } };
  });
  t.check("AI の面：反映すると やること・贈答・新しい人が入り、外した保留は入らず、要確認と壊れた行は受信箱へ。往復に返答と反映した行が残る",
    aiDone.sg === 1 && aiDone.holds === 0 && aiDone.gift === 1 && aiDone.who === 1 && aiDone.inbox.length === 2 && aiDone.inbox.some((x) => /^要確認：人数/.test(x))
    && aiDone.rec.resp && aiDone.rec.applied === 4 && aiDone.rec.diff && aiDone.rec.text === "", JSON.stringify(aiDone));
  await page.evaluate(() => KN.socialAiUi.undoRec(KN.store.social.list("ai")[0].id));
  const aiUndone = await page.evaluate(() => { const L = KN.store.social; return { sg: L.list("suggestions").filter((x) => x.title === "画面の試験").length,
    gift: L.list("gifts").length, who: L.list("people").filter((p) => p.displayName === "未登録").length, inbox: L.list("inbox").length, u: L.list("ai")[0].undone }; });
  t.check("AI の面：元に戻すで入れたものが全部消え、往復は「戻した」印つきで残る", aiUndone.sg === 0 && aiUndone.gift === 0 && aiUndone.who === 0 && aiUndone.inbox === 0 && aiUndone.u === true, JSON.stringify(aiUndone));
  await page.click(`${AI} .js-tab .chip[data-id="log"]`);
  const lg = await page.$$eval(`${AI} .sc-row`, (rs) => rs.map((r) => r.textContent.replace(/\s+/g, " ").trim()));
  await page.click(`${AI} .sc-row-hit`);
  const sheetTxt = await page.textContent(".sheet");
  t.check("AI の面：履歴に1件（目的・戻した・日時）、押すと紙にブリーフと返答が畳んで入っている",
    lg.length === 1 && /今日の段取り/.test(lg[0]) && /取り消し済み/.test(lg[0]) && /送ったプロンプト/.test(sheetTxt) && /貼り付けた回答/.test(sheetTxt), lg.join("|"));
  await page.keyboard.press("Escape");
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* ---------- Phase 8 区切り3：付録C のサンプルをそのまま画面へ（貼る→差分→反映→元に戻す） ---------- */
  await page.evaluate(() => {
    const L = KN.store.social, A = KN.socialAi, today = KN.util.todayKey();
    KN.store.reset();
    const hw = L.add("households", { name: "わが家", region: "東海", owner: "both" });
    L.add("people", { displayName: "試験の本人", roles: ["self"], householdId: hw.id });
    const s2 = L.add("suggestions", { title: "試験の手配", source: "ai", startDate: today, dueDate: A.realDay("2099-01-10"), owner: "self", occurrenceKey: "ai|old|n1", status: "open" });
    const s3 = L.add("suggestions", { title: "試験の連絡", source: "ai", startDate: today, dueDate: A.realDay("2099-01-12"), owner: "self", occurrenceKey: "ai|old|n2", status: "open" });
    L.add("ai", { purpose: "today", brief: "x", level: 2, names: {},
      ids: { "T-0002": { key: s2.occurrenceKey, recId: s2.id, source: "ai" }, "T-0003": { key: s3.occurrenceKey, recId: s3.id, source: "ai" } } });
    KN.app.showScreen("social"); KN.screens.social.toFace("ai");
  });
  await page.click(`${AI} .js-tab .chip[data-id="paste"]`);
  await page.fill(`${AI} .js-in`, SAMPLE);
  await page.click(`${AI} .js-read`);
  const apS = await page.evaluate(() => ({
    sum: document.querySelector("#screen-social .sc-ai-sum").textContent,
    rows: [...document.querySelectorAll("#screen-social .sc-ai-row")].map((r) => r.textContent.replace(/\s+/g, " ").trim()),
    picks: [...document.querySelectorAll("#screen-social .sc-ai-who")].map((x) => x.textContent), go: document.querySelector("#screen-social .js-go").textContent,
    wide: [...document.querySelectorAll("#screen-social .sc-ai-row")].some((r) => r.scrollWidth > r.clientWidth + 1) }));
  t.check("付録C を画面へ：追加3・変更1・完了1・要確認2・受信箱1、日付は曜日つき、家と相手は選ばせる、区切りの外は出ない",
    apS.sum === "追加3・変更1・完了1・要確認2・メモ1" && apS.rows.length === 8 && apS.picks.join() === "テスト実家,山田さん" && apS.go === "反映（8件）"
    && apS.rows.some((r) => r.includes("2026-12-24（木）")) && !apS.rows.some((r) => r.includes("続きは不要")) && !apS.wide, JSON.stringify(apS));
  await page.click(`${AI} .js-go`);
  await calm(page);
  const apD = await page.evaluate(() => { const L = KN.store.social; return { inbox: L.list("inbox").map((x) => x.text), gifts: L.list("gifts").length, holds: L.list("holds").length,
    due: L.list("suggestions").find((x) => x.title === "試験の手配").dueDate, done: L.list("suggestions").find((x) => x.title === "試験の連絡").status }; });
  t.check("付録C を反映：変更・完了・保留が入り、名前を決めない行と要確認と壊れた行は受信箱へ（5件）",
    apD.holds === 1 && apD.gifts === 0 && apD.due === "2026-12-15" && apD.done === "done" && apD.inbox.length === 5 && apD.inbox.some((x) => /区切りのない壊れた行/.test(x)), JSON.stringify(apD));
  await page.evaluate(() => KN.socialAiUi.undoRec(KN.store.social.list("ai").slice(-1)[0].id));
  const apU = await page.evaluate(() => { const L = KN.store.social; return { inbox: L.list("inbox").length, holds: L.list("holds").length,
    due: L.list("suggestions").find((x) => x.title === "試験の手配").dueDate, done: L.list("suggestions").find((x) => x.title === "試験の連絡").status }; });
  t.check("付録C を元に戻す：受信箱・保留・期限・完了が全部もとへ", apU.inbox === 0 && apU.holds === 0 && apU.due === "2099-01-10" && apU.done === "open", JSON.stringify(apU));
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* ---------- AI 区切り4：いつもの指示（一度だけ渡す）・続柄で引く・ひとことに貼る ---------- */
  const STAND = ["声で話した答えです。", "【取り込み】", "+贈答 | 向き=あげた | 日付=2099-01-02 | 相手=妻 | 品=試験の花 | 行事=誕生日",
    "+予定 | 日時=2099-01-03 | 内容=試験の食事 | 人=母", "+贈答 | 向き=予定 | 日付=2099-01-04 | 相手=娘 | 品=試験の本 | 行事=クリスマス", "【取り込み終わり】"].join("\n");
  const sd = await page.evaluate((resp) => {
    const L = KN.store.social, A = KN.socialAi;
    KN.store.reset();
    const hw = L.add("households", { name: "わが家", region: "東海", owner: "both" });
    const mom = L.add("people", { displayName: "試験の母", aliases: ["おかあさん"], sex: "female" });
    const d1 = L.add("people", { displayName: "試験の上の娘", sex: "female", householdId: hw.id });
    const d2 = L.add("people", { displayName: "試験の下の娘", sex: "female", householdId: hw.id });
    L.add("people", { displayName: "試験の本人", roles: ["self"], householdId: hw.id,
      relations: [{ toPersonId: mom.id, kind: "parent" }, { toPersonId: d1.id, kind: "child" }, { toPersonId: d2.id, kind: "child" }] });
    const wife = L.add("people", { displayName: "試験の妻", roles: ["spouse"], householdId: hw.id });
    const ctx = { people: L.list("people"), households: L.list("households") };
    const s2 = A.standing(ctx, { level: 2 }), s1 = A.standing(ctx, { level: 1 });
    const p = A.parse(resp, { ...KN.screens.social.ruleCtx(), today: KN.util.todayKey(), ids: {}, names: {} });
    const flat = A.parse(resp.split("\n").join(" "), { ...KN.screens.social.ruleCtx(), today: KN.util.todayKey(), ids: {}, names: {} });
    return { s2, s1, ids: { mom: mom.id, wife: wife.id, d: [d1.id, d2.id].sort().join() },
      refs: p.items.map((i) => i.refs.map((r) => `${r.status}:${r.status === "ok" ? r.id : r.ids.slice().sort().join()}`).join()), flat: flat.items.map((i) => i.label) };
  }, STAND);
  t.check("いつもの指示：日付・T-番号・変える行が無く、足す形・要確認・行事・例・呼び方（呼び名で、名前は出さない）が入る",
    /^【くらしノート 基本の指示】/.test(sd.s2) && !/\d{4}-\d{2}-\d{2}|T-\d/.test(sd.s2) && !/^[~✓-]やること/m.test(sd.s2) && /^\+贈答 \|/m.test(sd.s2) && /^\?要確認/m.test(sd.s2)
    && /出産・結婚/.test(sd.s2) && /^呼び方：.*自分.*妻/m.test(sd.s2) && /おかあさん/.test(sd.s2) && !/試験の(本人|妻|母)/.test(sd.s2) && !/知人/.test(sd.s2)
    && /^家：わが家/m.test(sd.s2) && /試験の本人/.test(sd.s1), sd.s2);
  /* 写せなかったとき：言葉のとおり、選んだ字が画面に出ている */
  const cpNo = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), ex = document.execCommand;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("no")) } });
    document.execCommand = () => false;
    KN.app.showScreen("settings"); KN.screens.settings.goTo([{ id: "" }, { id: "social" }]);
    await wait(500);
    [...document.querySelectorAll(".set-layer:last-child .set-row")].find((e) => /基本の指示文をコピー/.test(e.textContent)).click();
    await wait(300);
    const ta = document.querySelector("body > textarea[readonly]"), out = { say: [...document.querySelectorAll(".toast")].map((e) => e.textContent).join(), all: !!ta && ta.value.length > 100 && ta.selectionEnd - ta.selectionStart === ta.value.length };
    if (ta) ta.blur();   // 欄を離れると、自分で消える
    document.execCommand = ex; delete navigator.clipboard;
    KN.app.showScreen("social");
    return out;
  });
  t.check("いつもの指示：写せないときは、選んだ字を画面に出す", cpNo.all && /選択し/.test(cpNo.say), JSON.stringify(cpNo));
  t.check("いつもの指示：日記は日記の日付から数え、拾う物だけ・感想や助言は書かない・無ければ枠なし（取1）",
    /^- 日記を貼り付けたときは.*日記の日付/m.test(sd.s2) && /^- 日記から取り出すのは.*感想・評価・助言は書かない/m.test(sd.s2) && /なければ付けない/.test(sd.s2), sd.s2);
  t.check("貼り戻しの名前：呼び方の表が無くても 妻・母（続柄）で人に結び、娘が二人なら選ばせる",
    sd.refs[0] === `ok:${sd.ids.wife}` && sd.refs[1] === `ok:${sd.ids.mom}` && sd.refs[2] === `ambiguous:${sd.ids.d}`, JSON.stringify(sd));
  t.check("貼り戻し：一行の欄に貼られて改行が落ちても、行の頭で切り直して読む", sd.flat.join("|") === "贈り物：試験の花|予定：試験の食事|贈り物：試験の本", sd.flat.join("|"));
  const kinw = await page.evaluate(() => {
    const A = KN.socialAi, S = KN.social;
    const people = [
      { id: "me", displayName: "試験の自分", roles: ["self"], relations: [{ toPersonId: "mom", kind: "parent" }, { toPersonId: "dad", kind: "parent" }, { toPersonId: "bro", kind: "sibling" }, { toPersonId: "sis", kind: "sibling" }] },
      { id: "wife", displayName: "試験の妻", roles: ["spouse"], relations: [{ toPersonId: "wdad", kind: "parent" }] },
      { id: "mom", displayName: "試験の母", sex: "female" }, { id: "dad", displayName: "試験の父" }, { id: "bro", displayName: "試験の兄", sex: "male" },
      { id: "sis", displayName: "試験の姉", sex: "female" }, { id: "wdad", displayName: "試験の義父" }];
    const resp = ["【取り込み】", "+贈答 | 向き=もらった | 日付=2099-01-02 | 相手=兄、姉 | 品=試験の祝い | 金額=10000 | 行事=初誕生",
      "+贈答 | 向き=もらった | 日付=2099-01-02 | 相手=父 | 品=試験の服 | 行事=初誕生", "+贈答 | 向き=あげた | 日付=2099-01-02 | 相手=義父 | 品=試験の土産 | 行事=お土産",
      "+予定 | 日時=2099-01-03 | 内容=試験の食事 | 人=母", "+予定 | 日時=2099-01-03 | 内容=試験の電話 | 人=祖母", "【取り込み終わり】"].join("\n");
    const p = A.parse(resp, { ...KN.screens.social.ruleCtx(), today: KN.util.todayKey(), ids: {}, names: {}, people, households: [] });
    const aged = people.map((x) => (x.id === "me" ? { ...x, birthDate: "1990-05-01" } : x.id === "bro" ? { ...x, birthDate: "1985-01-01" } : x));
    return { refs: p.items.map((i) => i.refs.map((r) => `${r.status}:${r.id || r.ids.join("+")}`).join()), older: S.kinWords(aged, "me", "bro").join(), loose: S.kinWords(people, "me", "bro").join() };
  });
  t.check("貼り戻しの名前：生まれた日・性別が空でも 兄・姉・父・義父 で引く（母は母だけ、いない祖母は見つからない）。年が分かれば兄だけ",
    kinw.refs.join("|") === "ok:bro,ok:sis|ok:dad|ok:wdad|ok:mom|missing:" && kinw.older === "兄" && kinw.loose === "兄,弟", JSON.stringify(kinw));
  /* ひとことの紙に貼る → 紙が閉じ、AI の「返事を貼る」が読んだ差分つきで開く。 */
  await page.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("home"); KN.socialHome.addSheet(); });
  await calm(page);
  await page.evaluate((resp) => {
    const dt = new DataTransfer(); dt.setData("text/plain", resp);
    document.querySelector('.sheet [aria-label="ひとこと"]').dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, STAND);
  await calm(page);
  const qp = await page.evaluate(() => ({ quick: !!document.querySelector('.sheet [aria-label="ひとこと"]'), face: KN.screens.social.face(),
    tab: (document.querySelector("#screen-social .sc-ai .js-tab .chip[aria-pressed=true]") || {}).dataset?.id, text: (document.querySelector("#screen-social .js-in") || {}).value || "",
    rows: document.querySelectorAll("#screen-social .sc-ai-row").length, sum: (document.querySelector("#screen-social .sc-ai-sum") || {}).textContent, inbox: KN.store.social.list("inbox").length }));
  t.check("ひとことに【取り込み】を貼ると、紙が閉じて AI の「返事を貼る」が読んだ差分つきで開く（受信箱には入れない）",
    !qp.quick && qp.face === "ai" && qp.tab === "paste" && qp.text.includes("【取り込み】\n+贈答") && qp.rows === 3 && qp.sum === "追加3" && qp.inbox === 0, JSON.stringify(qp));
  await page.click(`${AI} .js-go`);
  await calm(page);
  const qa = await page.evaluate((ids) => { const L = KN.store.social;
    return { flower: (L.list("gifts").find((g) => g.item === "試験の花") || {}).personIds, meal: (L.list("interactions").find((x) => x.summary === "試験の食事") || {}).personIds,
      inbox: L.list("inbox").map((x) => x.text), wife: ids.wife, mom: ids.mom }; }, sd.ids);
  t.check("反映：妻あての贈答と母との予定が入り、娘（二人）の行は受信箱へ",
    String(qa.flower) === qa.wife && String(qa.meal) === qa.mom && qa.inbox.length === 1 && /試験の本/.test(qa.inbox[0]), JSON.stringify(qa));
  await page.evaluate(() => KN.socialAiUi.undoRec(KN.store.social.list("ai").slice(-1)[0].id));
  /* 返事を貼る欄に貼ったときは、「読む」を押さずに差分が出る。 */
  await page.evaluate((resp) => {
    const inp = document.querySelector("#screen-social .js-in"); inp.value = resp;
    inp.dispatchEvent(new Event("input", { bubbles: true })); inp.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true }));
  }, STAND);
  await calm(page);
  t.check("返事を貼る欄に貼ると、押さずに読む", (await page.$$eval("#screen-social .sc-ai-row", (rs) => rs.length)) === 3, "");
  await page.click(`${AI} .js-clear`);
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* 一文に何件も：ひとことに書くと、取り込みの形にして「返事を貼る」の確かめへ（12月21日）。 */
  const ONE = "甥の初誕生会12/5に、兄と姉から5,000円、姉から図鑑のプレゼント、父から食事代3万円と帽子と積み木、あとは妻のご実家へのお菓子とかのおみやげ";
  const mgP = await page.evaluate((text) => {
    const L = KN.store.social, S = KN.social;
    KN.store.reset();
    const hw = L.add("households", { name: "わが家" }), wh = L.add("households", { name: "試験の向こうの家" });
    const ids = Object.fromEntries(["dad", "bro", "sis", "wdad", "wmom"].map((k) => [k, L.add("people", { displayName: "試験の" + k, sex: { bro: "male", sis: "female", wmom: "female" }[k],
      householdId: /^w/.test(k) ? wh.id : null }).id]));
    L.add("people", { displayName: "試験の本人", roles: ["self"], householdId: hw.id,
      relations: [{ toPersonId: ids.dad, kind: "parent" }, { toPersonId: ids.bro, kind: "sibling" }, { toPersonId: ids.sis, kind: "sibling" }] });
    L.add("people", { displayName: "試験の妻", roles: ["spouse"], householdId: hw.id, relations: [{ toPersonId: ids.wdad, kind: "parent" }, { toPersonId: ids.wmom, kind: "parent" }] });
    const r = S.parseGifts(text, { today: "2026-12-21" });
    return { ids, wh: wh.id, lines: r.gifts.map((g) => [g.direction, g.date, g.occasion, g.who.join("+") || g.house, g.item, g.amount].join(" ")), left: r.left.length,
      single: S.parseGifts("12/1 試験の佐藤さんから 出産祝い ベビー服 10000円", { tag: "もらった", today: "2026-12-21" }).gifts.length, chat: S.parseGifts("母から電話と手紙", { today: "2026-12-21" }).gifts.length };
  }, ONE);
  t.check("一文に何件も：「から」はもらった・「へ」はあげた、相手も品も「と」で分け、金額は品ごと・金額だけは お祝い金、おみやげの句はお土産",
    mgP.lines.join("|") === ["received 2026-12-05 初誕生 兄+姉 お祝い金 5000", "received 2026-12-05 初誕生 姉 図鑑 ", "received 2026-12-05 初誕生 父 食事代 30000",
      "received 2026-12-05 初誕生 父 帽子 ", "received 2026-12-05 初誕生 父 積み木 ", "given 2026-12-05 お土産 妻の実家 お菓子など "].join("|")
    && mgP.left === 0 && mgP.single === 1 && mgP.chat === 0, JSON.stringify(mgP));
  await page.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("home"); KN.socialHome.addSheet(); });
  await calm(page);
  await page.fill('.sheet [aria-label="ひとこと"]', ONE);
  await page.click(".sheet .js-ok");
  await calm(page);
  const mgQ = await page.evaluate(() => ({ face: KN.screens.social.face(), rows: document.querySelectorAll("#screen-social .sc-ai-row").length,
    picks: document.querySelectorAll("#screen-social .sc-ai-pick").length, inbox: KN.store.social.list("inbox").length }));
  await page.click(`${AI} .js-go`);
  await calm(page);
  const mgA = await page.evaluate((x) => { const G = KN.store.social.list("gifts"), by = (i) => G.find((g) => g.item === i) || {};
    return { n: G.length, pair: by("お祝い金").personIds.slice().sort().join() === [x.ids.bro, x.ids.sis].sort().join(), dad: by("帽子").personIds.join() === x.ids.dad,
      meal: by("食事代").amount, sweets: [by("お菓子など").direction, by("お菓子など").householdId === x.wh, by("お菓子など").occasion].join(), thanks: by("図鑑").thanksDue }; }, mgP);
  t.check("ひとことに書くと「返事を貼る」に6件（名前は兄・姉・父・妻の実家で引けて選ぶ行なし）、反映で6件入る（あげたは妻の実家の家へ）",
    mgQ.face === "ai" && mgQ.rows === 6 && mgQ.picks === 0 && mgQ.inbox === 0 && mgA.n === 6 && mgA.pair && mgA.dad && mgA.meal === 30000 && mgA.sweets === "given,true,お土産" && mgA.thanks === "2026-12-08",
    JSON.stringify({ mgQ, mgA }));
  await page.evaluate(() => KN.socialAiUi.undoRec(KN.store.social.list("ai").slice(-1)[0].id));
  await page.click(`${AI} .js-clear`);
  await page.evaluate(() => KN.screens.social.toFace("home"));

  /* ---------- AI 区切り5：足した行き先（ほしい物・出来事・帰省・相談・行きたい所・子ども・daily）・行き先の一言・どの欄に貼っても ---------- */
  const MORE = ["【取り込み】", "+ほしい物 | 人=母 | 品=試験の膝掛け", "+出来事 | 種類=入院 | 日付=2099-02-01 | 人=母 | メモ=試験の見舞い",
    "+帰省 | 出発=2099-03-01 | 帰り=2099-03-03 | 名前=試験の帰省 | 持ち物=試験の土産、試験の傘", "+相談 | 内容=試験の相談",
    "+行きたい所 | 名前=試験の公園 | 種類=遊ぶ | どこ=試験の町", "+ことば | ことば=試験のわんわん | 種類=はじめて | 日付=2099-01-05",
    "+もらった物 | 相手=母 | 品=試験の積み木 | 日付=2099-01-06 | 金額=3000", "+買うもの | 品=試験の牛乳 | 数=2",
    "+用事 | 内容=試験の電球を替える | 日付=2099-01-07 | 時刻=19:00", "【取り込み終わり】"].join("\n");
  const TO = "ほしい物に1・近況に1・帰省に1・相談したいことに1・行きたい所に1・ことばに1・もらった物に1・買うものに1・daily のやることに1";
  const seed5 = () => {
    const L = KN.store.social;
    KN.store.reset();
    const hw = L.add("households", { name: "わが家", owner: "both" });
    const mom = L.add("people", { displayName: "試験の母", sex: "female" });
    const kid = L.add("people", { displayName: "試験の子", roles: ["child"], householdId: hw.id });
    L.add("people", { displayName: "試験の本人", roles: ["self"], householdId: hw.id, relations: [{ toPersonId: mom.id, kind: "parent" }, { toPersonId: kid.id, kind: "child" }] });
    return { mom: mom.id, kid: kid.id };
  };
  await page.evaluate(`window.__seed5 = ${seed5}`);
  const m5 = await page.evaluate((resp) => {
    const L = KN.store.social, A = KN.socialAi, ids = window.__seed5();
    const ctx = { ...KN.screens.social.ruleCtx(), today: KN.util.todayKey(), ids: {}, names: {} };
    const p = A.parse(resp, ctx), res = A.apply(p, ctx, L, "x"), D = KN.store.get();
    const one = (shelf, f) => L.list(shelf).find(f) || {};
    const prod = D.products.find((x) => x.name === "試験の牛乳") || {};
    const got = { n: p.items.length, bad: p.check.length + p.inbox.length, to: A.toText(res.to),
      wish: ((L.get("people", ids.mom).wishes || [])[0] || {}).text, ev: one("events", (x) => x.memo === "試験の見舞い"),
      trip: one("trips", (x) => x.name === "試験の帰省"), agenda: !!one("agenda", (x) => x.text === "試験の相談").id, spot: one("spots", (x) => x.name === "試験の公園"),
      word: one("words", (x) => x.text === "試験のわんわん"), gift: one("gifts", (x) => x.item === "試験の積み木"),
      kidGift: KN.socialKids.giftsOf(L.list("gifts"), L.get("people", ids.kid), 1).length,
      item: (D.items.find((i) => i.productId === prod.id) || {}).qty, todo: D.todos.find((x) => x.title === "試験の電球を替える") || {} };
    A.undo(res.diff, L);
    const D2 = KN.store.get();
    const back = ["events", "trips", "agenda", "spots", "words", "gifts"].map((s) => L.list(s).length).join() + "|" + (L.get("people", ids.mom).wishes || []).length
      + "|" + D2.products.some((x) => x.name === "試験の牛乳") + D2.items.length + "|" + D2.todos.some((x) => x.title === "試験の電球を替える");
    const st = A.standing({ people: L.list("people"), households: L.list("households") }, { level: 2 });
    /* もう一度反映し、用事を済ませ、牛乳を買ってから戻す → 本人が動かしたものは残る。題を直した用事も */
    const undoAfter = (act) => { const r = A.apply(A.parse(resp, ctx), ctx, L, "x"); act(); const kept = A.undo(r.diff, L), D3 = KN.store.get();
      return `${kept}|${D3.todos.map((x) => x.title).filter((x) => /^試験の電球/.test(x)).join()}|${D3.items.filter((i) => (D3.products.find((y) => y.id === i.productId) || {}).name === "試験の牛乳").length}`; };
    const todo = () => KN.store.get().todos.find((x) => x.title === "試験の電球を替える");
    const mine = undoAfter(() => { KN.store.toggleTodo(todo().id); KN.store.update((s) => { const m = s.products.find((x) => x.name === "試験の牛乳"); s.items.filter((i) => i.productId === m.id).forEach((i) => { i.checked = true; i.checkedAt = KN.util.today(); }); }); });
    KN.store.removeTodo(todo().id); KN.store.update((s) => { s.items = []; });
    const named = undoAfter(() => KN.store.updateTodo(todo().id, { title: "試験の電球を二つ替える" }));
    return { ids, got, back, st, mine, named };
  }, MORE);
  t.check("AI の「元に戻す」：あとで済ませた用事・買った物・題を直した用事は残す", m5.mine === "2|試験の電球を替える|1" && m5.named === "1|試験の電球を二つ替える|0", `${m5.mine} / ${m5.named}`);
  const a5g = m5.got;
  t.check("足した行き先9つを読み、反映でそれぞれの棚へ（ほしい物＝人の wishes・出来事・帰省・相談・行きたい所・ことばと もらった物＝子は一人なら省ける）",
    a5g.n === 9 && a5g.bad === 0 && a5g.wish === "試験の膝掛け" && a5g.ev.kind === "hospital" && String(a5g.ev.personIds) === m5.ids.mom && a5g.ev.date === "2099-02-01"
    && a5g.trip.start === "2099-03-01" && a5g.trip.end === "2099-03-03" && String(a5g.trip.packing) === "試験の土産,試験の傘" && a5g.agenda
    && a5g.spot.kind === "play" && a5g.spot.area === "試験の町" && a5g.word.childId === m5.ids.kid && a5g.word.kind === "firstWord" && a5g.word.date === "2099-01-05"
    && a5g.gift.childId === m5.ids.kid && a5g.gift.nameOn === "child" && a5g.gift.direction === "received" && String(a5g.gift.personIds) === m5.ids.mom && a5g.gift.amount === 3000 && a5g.kidGift === 1,
    JSON.stringify(a5g));
  t.check("daily へ：買うもの（品物を作って2こ）とやること（日付・時刻）。元に戻すと品物ごと外れる", a5g.item === 2 && a5g.todo.due === "2099-01-07" && a5g.todo.time === "19:00"
    && m5.back === "0,0,0,0,0,0|0|false0|false", JSON.stringify({ item: a5g.item, todo: a5g.todo.due, back: m5.back }));
  t.check("反映の行き先と件数の字", a5g.to === TO, a5g.to);
  t.check("いつもの指示に足した行き先が載る（形の行・やることと用事の分け方・例に買うもの）",
    ["+ほしい物 |", "+出来事 | 種類=妊娠|出産", "+帰省 |", "+相談 |", "+行きたい所 |", "+ことば | 子=", "+もらった物 | 子=", "+買うもの |", "+用事 |"].every((x) => m5.st.includes("\n" + x))
    && /\+用事、買うものは \+買うもの/.test(m5.st) && /^\+買うもの \| 品=牛乳$/m.test(m5.st) && !/\d{4}-\d{2}-\d{2}/.test(m5.st), m5.st);
  /* どの面の欄に貼っても：相談の紙の欄 → 紙が閉じて「返事を貼る」。反映の一言に行き先と件数。 */
  const paste5 = (sel, resp) => page.evaluate(([s, r]) => {
    const dt = new DataTransfer(); dt.setData("text/plain", r);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    document.querySelector(s).dispatchEvent(ev);
    return ev.defaultPrevented;
  }, [sel, resp]);
  await page.evaluate(() => { window.__seed5(); KN.app.showScreen("social"); KN.screens.social.toFace("agenda"); KN.socialOps.agendaSheet(null); });
  await calm(page);
  await paste5(".sheet.is-open .js-text", MORE);
  await calm(page);
  const a5v = await page.evaluate(() => ({ sheets: KN.ui.sheetsOpen(), face: KN.screens.social.face(), rows: document.querySelectorAll("#screen-social .sc-ai-row").length,
    agenda: KN.store.social.list("agenda").length }));
  t.check("相談の紙の欄に【取り込み】を貼ると、紙が閉じて AI の「返事を貼る」が読んだ差分つきで開く（相談は作らない）",
    a5v.sheets === 0 && a5v.face === "ai" && a5v.rows === 9 && a5v.agenda === 0, JSON.stringify(a5v));
  await page.click(`${AI} .js-go`);
  await calm(page);
  const a5t = await page.evaluate(() => [...document.querySelectorAll(".toast")].map((e) => e.textContent).join("|"));
  t.check("反映のあとの一言に行き先と件数（「贈り物に1・予定に1」の形）", a5t.includes(TO) && a5t.includes("元に戻す"), a5t);
  await page.evaluate(() => KN.socialAiUi.undoRec(KN.store.social.list("ai").slice(-1)[0].id));
  /* 二重に入れない：続けて二回押しても一度、同じ回答の貼り直しは全部外れて押せない、別の回答でも載っているものは外れる。 */
  const TWICE = ["【取り込み】", "+リスト | リスト=試験の品 | 内容=甲の店 | メモ=箱入り", "+リスト | リスト=試験の品 | 内容=乙の店", "+行きたい所 | 名前=丙の宿 | 種類=遊ぶ",
    "+贈答 | 向き=予定 | 品=丁の菓子", "?要確認 | 内容=二重の人数", "こわれた行", "【取り込み終わり】"].join("\n");
  const w2 = await page.evaluate(async (T) => {
    const L = KN.store.social, go = () => document.querySelector("#screen-social .js-go"), beat = () => new Promise((r) => setTimeout(r, 300));
    const n = () => ["lists", "spots", "gifts", "inbox", "ai"].map((k) => L.list(k).length);
    const rows = () => [...document.querySelectorAll("#screen-social .sc-ai-row")].map((x) => (x.classList.contains("is-off") ? "外" : "入")).join("");
    const a = n(); KN.socialAiUi.openPaste(T); await beat();
    const b = go(); b.click(); b.click(); await beat();
    const once = n().map((x, i) => x - a[i]).join();
    const done = { t: document.querySelector("#screen-social .sc-ai-done").textContent.replace(/\s+/g, " ").trim(), list: !!document.querySelector('#screen-social .sc-ai-done [data-list="試験の品"]') };
    KN.socialAiUi.openPaste(T + "\n"); await beat();
    const seen = (q) => { const e = document.querySelector("#screen-social .sc-ai " + q); return !!e && e.offsetParent !== null; };
    const tidy = { raw: seen(".js-in"), read: seen(".js-read"), go: seen(".js-go"), done: seen(".sc-ai-done") };
    document.querySelector("#screen-social .js-edit").click();
    const edit = { raw: seen(".js-in"), keep: document.querySelector("#screen-social .js-in").value.length > 50, go: seen(".js-go") };
    document.querySelector("#screen-social .js-read").click(); await beat();
    const again = { rows: rows(), off: go().disabled, t: go().textContent, warn: document.querySelector("#screen-social .sc-ai-warn").textContent };
    KN.socialAiUi.openPaste("【取り込み】\n+リスト | リスト=試験の品 | 内容=甲の店\n+リスト | リスト=試験の品 | 内容=戊の店\n【取り込み終わり】"); await beat();
    const part = rows();
    /* 入れたければ印を付けて二つ目を入れられ、その回だけ戻すと元の一件は残る。 */
    document.querySelector("#screen-social .sc-ai-on").click(); go().click(); await beat();
    const both = L.list("lists").filter((x) => x.text === "甲の店").length;
    const [r1, r2] = L.list("ai").slice(-2);   // 時計は止まっている：足した順で引く
    KN.socialAiUi.undoRec(r2.id); await beat();
    const left = L.list("lists").filter((x) => x.list === "試験の品").map((x) => x.text).join();
    KN.socialAiUi.undoRec(r1.id); await beat();
    KN.socialAiUi.openPaste(T); await beat();
    const back = rows(); document.querySelector("#screen-social .js-clear").click();
    for (const r of [r1, r2]) L.remove("ai", r.id);
    return { once, done, tidy, edit, again, part, both, left, back, end: n().map((x, i) => x - a[i]).join() };
  }, TWICE);
  t.check("二重に入れない：「反映」を続けて二回押しても一度だけ", w2.once === "2,1,1,2,1", JSON.stringify(w2));
  t.check("貼る面：反映のあとは入った先とリストへの行・元に戻すが残る", /反映済み：リストに2・行きたい所に1・贈り物に1・メモに2/.test(w2.done.t) && /元に戻す/.test(w2.done.t) && w2.done.list, JSON.stringify(w2.done));
  t.check("貼る面：読んだあとは貼った字をしまって差分だけ、「編集」で字へ戻る",
    !w2.tidy.raw && !w2.tidy.read && w2.tidy.go && !w2.tidy.done && w2.edit.raw && w2.edit.keep && !w2.edit.go, JSON.stringify([w2.tidy, w2.edit]));
  t.check("二重に入れない：同じ回答の貼り直しは全部外れて「反映」が押せない。元に戻したあとなら入れられる",
    w2.again.rows === "外外外外外" && w2.again.off && w2.again.warn === "すでに登録されています" && w2.back === "入入入入入入", JSON.stringify(w2));
  t.check("二重に入れない：別の回答でもリストに載っているものは外れる。印を付ければ入り、戻すと元の一件は残る",
    w2.part === "外入" && w2.both === 2 && w2.left === "甲の店,乙の店" && w2.end === "0,0,0,0,0", JSON.stringify(w2));
  /* 面の中の欄（AI の渡す文の「制約」）でも。ほかの席が前なら拾わない。 */
  await page.click(`${AI} .js-tab [data-id="brief"]`);
  await page.evaluate(() => { document.querySelector("#screen-social .sc-ai details").open = true; });
  await paste5("#screen-social .js-cons", MORE);
  await calm(page);
  const a5c = await page.evaluate(() => ({ cons: !!document.querySelector("#screen-social .js-cons"), rows: document.querySelectorAll("#screen-social .sc-ai-row").length }));
  t.check("面の中の欄（渡す文の制約）に貼っても「返事を貼る」で読む", !a5c.cons && a5c.rows === 9, JSON.stringify(a5c));
  await page.click(`${AI} .js-clear`);
  await page.evaluate(() => KN.app.showScreen("todo"));
  await calm(page);
  /* 取4：ほかの席（daily）に貼っても social の AI「返事を貼る」が差分つきで開く。道はホームから（‹ でホーム）。 */
  const a5off = await paste5("body", MORE);
  await calm(page);
  const a5o = await page.evaluate(() => ({ seat: KN.app.activeScreen(), face: KN.screens.social.face(), rows: document.querySelectorAll("#screen-social .sc-ai-row").length,
    up: document.querySelector("#screen-social .sc-page-h .sc-crumb")?.textContent.trim(), ai: KN.store.social.list("ai").length }));
  t.check("取4：ほかの席に貼っても social の「返事を貼る」が差分つきで開き、道は「これから」から（反映はまだしない）",
    a5off && a5o.seat === "social" && a5o.face === "ai" && a5o.rows === 9 && a5o.up === "予定" && a5o.ai === 1, JSON.stringify({ a5off, a5o }));
  await page.click(`${AI} .js-clear`);
  /* まだ開いていない social でも（見張りは読み込んだときに一つ）。同じ記録の二つ目の頁で、ノートから。 */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await calm(page);
  const paste4Page = await page.context().newPage();
  /* 最初の頁が隠れると「戻る席」の控え（social）が置かれ、二つ目が social で起動する（CI で起きた）。控えを捨ててから。
     隠れた知らせが二つ目の初期化より遅れると捨てたあとに書かれる——最初の頁は social の外に出しておく。 */
  await paste4Page.addInitScript(() => { try { localStorage.removeItem("kaimono-note-resume"); } catch (_) {} });
  await paste4Page.goto(page.url().replace(/#.*$/, ""));
  await paste4Page.waitForFunction(() => window.KN && KN.app && KN.app.activeScreen && KN.app.activeScreen());
  const a5n = await paste4Page.evaluate(async (r) => {
    KN.app.showScreen("notes");
    await new Promise((ok) => setTimeout(ok, 300));
    const before = !!document.querySelector("#screen-social .sc-nav");
    const dt = new DataTransfer(); dt.setData("text/plain", r);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    document.body.dispatchEvent(ev);
    await new Promise((ok) => setTimeout(ok, 800));
    return { before, prevented: ev.defaultPrevented, seat: KN.app.activeScreen(), face: KN.screens.social.face(), rows: document.querySelectorAll("#screen-social .sc-ai-row").length };
  }, MORE);
  await paste4Page.close();
  t.check("取4：まだ開いていない social でも、ノートに貼ると開いて読む", !a5n.before && a5n.prevented && a5n.seat === "social" && a5n.face === "ai" && a5n.rows === 9, JSON.stringify(a5n));
  await page.evaluate(() => { KN.app.showScreen("social"); KN.screens.social.toFace("home"); });
  await calm(page);

  /* +会った と、+予定 の 人・場所。今日の予定には印（まだ会っていない）。前の形（人・場所なし）もそのまま読む。 */
  const mt = await page.evaluate(() => { const L = KN.store.social, A = KN.socialAi, t = KN.util.todayKey(); KN.store.reset(); L.add("people", { displayName: "試験の甲" });
    const p = A.parse(["【取り込み】", `+会った | 日付=${KN.social.addDays(t, -2)} | 人=試験の甲 | 内容=試験の昼 | 場所=試験の店`, `+会った | 日付=${KN.social.addDays(t, -1)} | 人=試験の甲`, `+予定 | 日時=${t} 18:00 | 内容=試験の夜 | 人=試験の甲 | 場所=試験の公園`, "+会った | 内容=日なし", "【取り込み終わり】"].join("\n"), { ...KN.screens.social.ruleCtx(), today: t, ids: {}, names: {} });
    const r = A.apply(p, { today: t }, L, "x");
    return { it: p.items.map((i) => `${i.kind}:${i.label}`).join("/"), bad: p.check.map((c) => c.why).join(), to: A.toText(r.to), rec: L.list("interactions").map((x) => [x.date === t ? "今日" : "前", x.time || "", x.summary, x.place || "", x.personIds.length, !!x.planned].join()).join("/"), ahead: KN.socialLog.future(t).length, past: KN.socialLog.past(t).length }; });
  t.check("AI の +会った と +予定：人・場所も入り、今日の予定は「これから」、会ったは記録に。日の無い会ったは要確認",
    mt.rec === "前,,試験の昼,試験の店,1,false/前,,,,1,false/今日,18:00,試験の夜,試験の公園,1,true" && mt.bad === "日付がありません" && mt.to === "会ったに2・予定に1・メモに1" && mt.ahead === 1 && mt.past === 2, JSON.stringify(mt));
});

part("出し入れ", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* ---------- Phase 10：出し入れ（ICS・vCard・読み込み）と知らせ ---------- */
  const io10 = await page.evaluate(() => {
    const L = KN.store.social, today = KN.util.todayKey(), d = (n) => KN.social.addDays(today, n);
    KN.store.reset();
    const h = L.add("households", { name: "試験の家", region: "関東", address: "試験市1-2" });
    L.add("people", { displayName: "試験の甲", kana: "しけんのこう", householdId: h.id, birthDate: "1985-03-04", considerations: ["試験の卵"] });
    L.add("people", { displayName: "試験の乙", birthMonthDay: "02-29" });
    L.add("people", { displayName: "亡き試験の丙", birthDate: "1950-01-01", deathDate: "2020-01-01" });
    L.setSettings({ weddingDate: "2015-06-07" });
    const g = L.add("gifts", { direction: "received", personIds: [], item: "試験の品", occasion: "お土産", date: d(-5), thanks: "none", thanksDue: d(-2) });
    L.add("interactions", { date: d(3), time: "10:00", personIds: [], summary: "試験の約束" }); L.add("trips", { name: "試験の帰省", start: d(9), end: d(11) });
    const ics = KN.socialIo.icsText(KN.screens.social.ruleCtx(), today), vcf10 = KN.socialIo.vcfText(L.list("people"), L.list("households"));
    const back = KN.socialIo.parseVcf(vcf10);
    const shown = [];
    L.setSettings({ lastRung: null, quietHours: null });
    KN.socialIo.ring((a, b, c, e, f) => shown.push([a, b, c, f]));
    KN.socialIo.ring((a) => shown.push(["二度目", a]));
    return { ics, vcf10, back: back.map((c) => [c.displayName, c.kana, c.birth && c.birth.birthDate, c.birth && c.birth.birthMonthDay]), shown,
      q: [KN.socialIo.quiet(["22:00", "07:00"], "23:30"), KN.socialIo.quiet(["22:00", "07:00"], "06:59"), KN.socialIo.quiet(["22:00", "07:00"], "12:00"), KN.socialIo.quiet(null, "12:00")], gid: g.id };
  });
  const febPage = await page.evaluate(async () => { KN.screens.social.openPerson(KN.store.social.list("people").find((p) => p.displayName === "試験の乙").id);
    return [...document.querySelectorAll("#screen-social .sc-fact")].map((e) => e.textContent.replace(/\s+/g, "")).join("|"); });
  await calm(page);
  t.check("人の頁：2/29 生まれは平年の 2/28 まで数える（12/8 から82日）", /^誕生日2\/29あと82日/.test(febPage), febPage);
  t.check("ICS：誕生日（亡くなった人は除く）と結婚記念日は毎年、お礼の期限・自分で入れた予定・帰省も入り、一行は75オクテット以内",
    /^BEGIN:VCALENDAR\r\n/.test(io10.ics) && /DTSTART;VALUE=DATE:19850304\r\nRRULE:FREQ=YEARLY\r\nSUMMARY:試験の甲の誕生日/.test(io10.ics)
    && /SUMMARY:結婚記念日/.test(io10.ics) && /DTSTART;VALUE=DATE:20260228\r\nRRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1\r\nSUMMARY:試験の乙の誕生日/.test(io10.ics) && !/亡き試験の丙/.test(io10.ics) && /SUMMARY:お礼/.test(io10.ics) && /DTSTART:\d{8}T100000\r\nDURATION:PT1H\r\nSUMMARY:試験の約束/.test(io10.ics) && /DTSTART;VALUE=DATE:20261217\r\nDTEND;VALUE=DATE:20261220\r\nSUMMARY:試験の帰省/.test(io10.ics)
    && io10.ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75), io10.ics.slice(0, 400));
  t.check("vCard：名前・読み・誕生日（年なしは年を伏せる）が書かれ、配慮事項は書かれず、読み戻すと同じ",
    /ORG:試験の家/.test(io10.vcf10) && /ADR:;;試験市1-2/.test(io10.vcf10) && /X-APPLE-OMIT-YEAR=1604:1604-02-29/.test(io10.vcf10) && !/試験の卵/.test(io10.vcf10)
    && JSON.stringify(io10.back) === JSON.stringify([["試験の甲", "しけんのこう", "1985-03-04", null], ["試験の乙", "", null, "02-29"], ["亡き試験の丙", "", "1950-01-01", null]]), JSON.stringify(io10.back) + io10.vcf10.replace(/\r\n/g, "/"));
  t.check("知らせ：1日1回・まとめて1通（件数つき）、静かな時間（日をまたぐ）は鳴らさない",
    io10.shown.length === 1 && /^social \d+件$/.test(io10.shown[0][0]) && /^お礼/.test(io10.shown[0][1]) && io10.shown[0][3] === "social"
    && io10.q.join() === "true,true,false,false", JSON.stringify([io10.shown, io10.q]));
  await page.evaluate(() => { const L = KN.store.social; L.setSettings({ lastRung: null, socialNotify: false }); });
  const offN = await page.evaluate(() => { let n = 0; KN.socialIo.ring(() => n++); return n; });
  t.check("知らせ：設定で切ると鳴らさない", offN === 0, String(offN));

  /* 読み込み：居る名前は足さず、新しい名前だけを紙に並べ、足すと元に戻せる */
  const vcf10 = "BEGIN:VCARD\r\nVERSION:3.0\r\nFN:試験の甲\r\nEND:VCARD\r\nBEGIN:VCARD\r\nVERSION:3.0\r\nFN:試験の新\r\nSORT-STRING:しけんのしん\r\nBDAY;X-APPLE-OMIT-YEAR=1604:1604-05-06\r\nTEL;TYPE=CELL:090-0000-0001\r\nEMAIL:a@example.com\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:\r\nEND:VCARD\r\n";
  const [fc10] = await Promise.all([page.waitForEvent("filechooser"), page.evaluate(() => KN.socialIo.importVcf())]);
  await fc10.setFiles({ name: "a.vcf", mimeType: "text/vcard", buffer: Buffer.from(vcf10) });
  await page.waitForSelector(".sheet .js-ok");
  const sh10 = await page.evaluate(() => ({ rows: [...document.querySelectorAll(".sheet .sc-row")].map((e) => e.textContent.trim()), ok: document.querySelector(".sheet .js-ok").textContent }));
  await page.click(".sheet .js-ok");
  await calm(page);
  const af10 = await page.evaluate(() => KN.store.social.list("people").map((p) => [p.displayName, p.kana, p.birthMonthDay, (p.contacts || []).map((c) => c.kind + c.value).join("+")]));
  await page.click(".toast-action");
  await calm(page);
  const un10 = await page.evaluate(() => KN.store.social.list("people").map((p) => p.displayName));
  t.check("vCard の読み込み：居る名前（登録済みと見せる）と名前なしは足さず、新しい1人だけ（読み・誕生日・電話・メールつき）。元に戻すで消える（既存は残る）",
    sh10.rows.length === 2 && /^試験の甲登録済み：試験の甲（.+）別の人$/.test(sh10.rows[0]) && sh10.rows[1] === "試験の新" && /^1人を追加/.test(sh10.ok) && af10.length === 4 && af10.some((x) => x.join("|") === "試験の新|しけんのしん|05-06|tel090-0000-0001+maila@example.com")
    && un10.length === 3 && !un10.includes("試験の新"), JSON.stringify([sh10, af10, un10]));

  /* まとめて：改行／「、」で並べ、居る名前は外れ、札は全員に、一つずつ外せ、元に戻せる。連絡先は同じ並びへ（ふりがな＝姓＋名） */
  {
    await page.evaluate(() => { KN.store.social.add("households", { name: "まとめの家", region: "関東" }); KN.screens.social.toFace("people"); });
    await calm(page);
    await page.click("#screen-social .js-add-many"); await page.waitForSelector(".sheet .js-names");
    await page.fill(".sheet .js-names", "試験の一、試験の二\n試験の三 子\n試験の甲、試験の二");
    const rowsOf = () => page.$$eval(".sheet .sc-row", (es) => es.map((e) => (e.dataset.way === "same" ? "済:" : "") + e.querySelector(".row-main").firstChild.textContent.trim()));
    const r1 = await rowsOf();
    await page.click('.sheet .js-hh button:has-text("まとめの家")');
    await page.click('.sheet .js-x[aria-label="試験の一を外す"]');
    const vc = "BEGIN:VCARD\r\nFN:試験の連 絡\r\nX-PHONETIC-LAST-NAME:しけん\r\nX-PHONETIC-FIRST-NAME:れんらく\r\nEND:VCARD\r\n";
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click(".sheet .js-vcf")]);
    await fc.setFiles({ name: "b.vcf", mimeType: "text/vcard", buffer: Buffer.from(vc) });
    await page.waitForFunction(() => document.querySelectorAll(".sheet .sc-row").length === 4);
    const r2 = await rowsOf(), ok = await page.textContent(".sheet .js-ok");
    await page.click(".sheet .js-ok"); await calm(page);
    const got = await page.evaluate(() => { const hid = KN.store.social.list("households").find((h) => h.name === "まとめの家").id;
      return KN.store.social.list("people").filter((p) => /^試験の(二|三 子|連 絡|一)$/.test(p.displayName)).map((p) => [p.displayName, p.kana || "", p.householdId === hid].join("|")); });
    await page.click(".toast-action"); await calm(page);
    const gone = await page.evaluate(() => KN.store.social.list("people").filter((p) => /^試験の(二|三 子|連 絡)$/.test(p.displayName)).length);
    t.check("まとめて：改行・「、」で並び、居る名前（甲）は「登録済み」で数えず、重なりは外れ、一つずつ外せ、連絡先も同じ並び（ふりがな姓＋名）、家の札は全員に、元に戻せる",
      r1.join() === "試験の一,試験の二,試験の三 子,済:試験の甲" && r2.join() === "試験の二,試験の三 子,済:試験の甲,試験の連 絡" && /^3人を追加/.test(ok)
      && got.sort().join() === "試験の三 子||true,試験の二||true,試験の連 絡|しけんれんらく|true" && gone === 0, JSON.stringify([r1, r2, ok, got, gone]));
  }

  /* 見た目：長い名前・長い品名を入れて、スマホ縦(390)とPC(1280)で全部の面・カレンダーが横にあふれない */
  await page.evaluate(() => {
    const L = KN.store.social, long = "とても長い名前の試験の人とても長い名前の試験の人";
    const h = L.add("households", { name: long + "の家", region: "関東", address: long + long });
    const a = L.add("people", { displayName: long, householdId: h.id, birthMonthDay: "03-04", roles: ["child"] });
    L.add("gifts", { direction: "received", personIds: [a.id], item: long + long, occasion: "お土産", date: KN.util.todayKey(), thanks: "none" });
    L.add("inbox", { text: long + long });
    KN.app.showScreen("social");
  });
  const overflow = async () => page.evaluate(() => {
    const root = document.getElementById("screen-social"), W = innerWidth;
    const bad = [...root.querySelectorAll("*")].filter((e) => !e.closest(".chip-row") && e.getBoundingClientRect().right > W + 1 && getComputedStyle(e).display !== "none");
    return { page: document.documentElement.scrollWidth > W + 1 || root.getBoundingClientRect().width < 1, bad: bad.slice(0, 3).map((e) => e.className || e.tagName) };
  });
  const wide = [];
  let readW = [];
  for (const [w, hgt] of [[390, 844], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: hgt });
    for (const f of await page.evaluate(() => KN.screens.social.FACES.map((x) => x.id))) {
      await page.evaluate((id) => KN.screens.social.toFace(id), f);
      await calm(page);
      await page.waitForFunction(() => !document.querySelector("#screen-social .sc-ghost"));
      if (w > 1000 && f === "log") readW = await page.evaluate(() => [...document.querySelectorAll("#screen-social :is(.sc-nav, .sc-log, .sc-log .sc-row)")].map((e) => { const c = getComputedStyle(e); return Math.round(e.getBoundingClientRect().width - (e.matches(".sc-nav") ? parseFloat(c.paddingLeft) + parseFloat(c.paddingRight) : 0)); }));
      if (f === "home") { await page.click("#screen-social .js-mode"); await calm(page); const o = await overflow(); if (o.page || o.bad.length) wide.push([w, f, "month", o]); await page.click("#screen-social .js-mode"); await calm(page); }
      const o = await overflow(); if (o.page || o.bad.length) wide.push([w, f, o]);
    }
  }
  t.check("見た目：PCは札も中身も読む幅（760px）まで", readW.length > 1 && Math.max(...readW) <= 760, JSON.stringify(readW));
  await page.setViewportSize({ width: 390, height: 844 });
  t.check("見た目：スマホ縦とPCで、面と頁ぜんぶ・カレンダーが横にあふれない", wide.length === 0, JSON.stringify(wide).slice(0, 600));

});

/* 速さは、ほかの組が終わってから一つで測る（alone。並べて走らせると、機械の混みぐあいを測ってしまう）。 */
/* 人が増えたときの名簿：最近（よくやり取りする人）・子の友だちと先生の組・目次・人選びの「みんな」。 */
part("名簿", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => {
    const S = KN.store, L = S.social, d = (n) => KN.social.addDays(KN.util.todayKey(), n);
    S.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    const own = L.add("households", { name: "試験家" }).id, far = L.add("households", { name: "試験の実家" }).id;
    window.N = {};
    const add = (k, o) => { N[k] = L.add("people", o).id; };
    add("me", { displayName: "試験 自分", roles: ["self"], householdId: own });
    add("kid", { displayName: "試験 みなみ", roles: ["child"], householdId: own, birthDate: "2022-05-01" });
    add("pa", { displayName: "試験 父", householdId: far, tie: "kin" }); add("ma", { displayName: "試験 母", householdId: far, tie: "kin" });
    for (let i = 0; i < 24; i++) add("f" + i, { displayName: `架空 友${i}`, tie: "friend", ...(i < 12 ? { groups: ["前の職場"] } : {}) });
    add("mama", { displayName: "仮名さん（ゆいちゃんの母）", circles: [{ childId: N.kid, kind: "guardian" }] });
    add("sen", { displayName: "仮名 先生", circles: [{ childId: N.kid, kind: "teacher" }] });
    for (let i = 0; i < 9; i++) L.add("gifts", { direction: "given", personIds: [N["f" + i]], occasion: "お年玉", amount: 1000, date: d(-1) });   // まとめて書いたお年玉
    for (let i = 0; i < 6; i++) L.add("interactions", { personIds: [N.pa], date: d(-10 - i * 14), title: "ごはん" });
    for (let i = 0; i < 4; i++) L.add("interactions", { personIds: [N.ma], date: d(-12 - i * 14), title: "ごはん" });
    L.add("interactions", { personIds: [N.f20], date: d(-2), title: "お茶" });
    KN.app.showScreen("social"); KN.screens.social.toFace("people");
  });
  await calm(page);
  const S = '#screen-social .sc-sheet:not(.sc-ghost)';
  const a = await page.evaluate((S) => ({ parts: [...document.querySelectorAll(`${S} .sc-part`)].map((e) => e.getAttribute("aria-label")).join(), often: KN.socialWho.often(() => true).map((i) => Object.keys(N).find((k) => N[k] === i)),
    near: [...document.querySelectorAll(`${S} .sc-part[aria-label="最近"] [data-id]`)].map((e) => e.dataset.id), own: [N.me, N.kid],
    circle: [...document.querySelectorAll(`${S} .sc-hh`)].filter((e) => /の友だち・先生/.test(e.querySelector(".sc-hh-h").textContent)).map((e) => e.querySelector("b").textContent + ":" + [...e.querySelectorAll(".sc-faces button")].map((b) => [...b.children].slice(1).map((x) => x.textContent).join("/")).join()).join("|"),
    times: document.querySelectorAll(`${S} .sc-hhs [data-id="${N.mama}"]`).length }), S);
  t.check("最近：多く会う人から・いちばん新しい相手も必ず入る・まとめて書いたお年玉では埋まらない・わが家の人は出さない",
    a.often.slice(0, 2).join() === "pa,ma" && a.often.includes("f20") && a.often.length === 8 && a.near.length >= 4 && !a.near.some((i) => a.own.includes(i)) && a.parts === "わが家,最近,実家・親戚,友人・知人", JSON.stringify(a));
  t.check("子の友だち・先生は「◯◯の友だち・先生」の組に一度だけ（名の終わりの括弧は下に小さく）", a.circle === "みなみの友だち・先生:仮名 先生,仮名さん/ゆいちゃんの母" && a.times === 1, JSON.stringify(a.circle));
  const tocs = () => page.evaluate((S) => { const sc = document.querySelector(S), t = sc.getBoundingClientRect().top; return [...sc.querySelectorAll(".js-toc")].filter((b) => getComputedStyle(b).visibility === "visible" && b.getBoundingClientRect().bottom > t).map((b) => b.closest(".sc-part").dataset.toc).join(); }, S);
  const toc0 = await tocs();
  await page.click(`${S} .js-toc`); await calm(page);
  const items = await page.$$eval(".note-pop-item", (es) => es.map((e) => e.textContent.trim()).join());
  await page.locator(".note-pop-item", { hasText: "みなみの友だち・先生" }).click(); await calm(page); await page.waitForTimeout(420);
  const at = await page.evaluate((S) => { const sc = document.querySelector(S), top = sc.getBoundingClientRect().top, hh = [...sc.querySelectorAll(".sc-hh")].find((e) => e.dataset.toc === "みなみの友だち・先生"), h = hh.closest(".sc-part").querySelector(".sc-h"), b = hh.getBoundingClientRect(), hb = h.getBoundingClientRect();
    return { moved: sc.scrollTop > 200, end: sc.scrollTop >= sc.scrollHeight - sc.clientHeight - 2, stuck: Math.abs(hb.top - top) < 2, gap: Math.round(b.top - hb.bottom) }; }, S);
  t.check("目次：段とグループの名が並び、押すとその組が留まる見出しのすぐ下へ", items === "わが家,最近,実家・親戚,友人・知人,前の職場,みなみの友だち・先生,その他" && at.moved && at.stuck && (at.end ? at.gap >= 0 : Math.abs(at.gap) <= 2), JSON.stringify({ items, at }));
  const toc1 = await tocs();
  await page.locator(`${S} .js-toc >> visible=true`).first().click(); await calm(page); await page.locator(".note-pop-item", { hasText: "実家・親戚" }).click(); await calm(page); await page.waitForTimeout(420);
  const toc2 = await tocs();
  t.check("「目次」は、はじめの一つと、留まっている見出しのものだけ見える（見出しごとに並べない。段へ跳んで着いた所でも）", toc0 === "最近" && toc1 === "友人・知人" && toc2.split(",").includes("実家・親戚"), JSON.stringify([toc0, toc1, toc2]));
  const tail = await page.evaluate((id) => { const L = KN.store.social, t = KN.util.todayKey(), d = KN.social.addDays(t, 3), r = L.add("interactions", { date: d, time: "10:00", place: "児童館", personIds: [id], planned: true }), G = KN.socialLog, y = G.say(G.future(t).find((x) => x.rec && x.rec.id === r.id), G.kit(), true); L.remove("interactions", r.id); return `${y.title}|${y.sub}`; }, await page.evaluate(() => N.mama));
  t.check("題の無い会：名の終わりの括弧は題から副へ（「◯◯さんと会う」が一段に収まる）", tail === "仮名さんと会う|ゆいちゃんの母・10:00・児童館", tail);
  /* 人選びの一枚：左の列の家の名を押すと、その家のみんな。もう一度で外れる。 */
  await page.evaluate(() => KN.socialLog.meetSheet()); await calm(page);
  await page.click(".sheet .js-who .js-all"); await calm(page);
  const home = page.locator(".sheet.is-who .sc-hh-h", { hasText: "試験の実家" }), on = () => page.$$eval('.sheet.is-who .sc-faces [aria-pressed="true"]', (es) => es.length);
  await home.click(); const o1 = [await on(), await home.getAttribute("aria-pressed")]; await page.waitForTimeout(350);
  await home.click(); const o2 = [await on(), await home.getAttribute("aria-pressed")];
  t.check("人選びの一枚：家の名（みんな）を押すとその家の全員が選ばれ、もう一度で外れる", o1.join() === "2,true" && o2.join() === "0,false", JSON.stringify([o1, o2]));
});

/* 何年ぶんも溜まった記録：束・年と月・人の「すべて見る」。 */
part("溜まった記録", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => {
    const S = KN.store, L = S.social;
    S.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    const P = (n, o) => L.add("people", { displayName: n, ...(o || {}) }).id;
    window.M = { me: P("試験 自分", { roles: ["self"] }), pal: P("架空 友"), kids: ["甲", "乙", "丙", "丁"].map((n) => P(`試験 ${n}`)) };
    for (let y = 2020; y <= 2026; y++) for (const k of M.kids) L.add("gifts", { direction: "given", personIds: [k], occasion: "お年玉", amount: 3000, date: `${y}-01-02` });
    M.kids.forEach((k, i) => L.add("gifts", { direction: "given", personIds: [k], occasion: "クリスマス", item: `品${i}`, amount: 1000, date: "2025-12-24" }));
    for (const k of M.kids.slice(0, 3)) L.add("gifts", { direction: "received", personIds: [k], occasion: "お祝い", date: "2026-11-25", thanks: "none" });
    for (let i = 0; i < 90; i++) L.add("interactions", { personIds: [i % 3 ? M.kids[0] : M.pal], date: KN.social.addDays("2026-12-01", -i * 11), summary: `会${i}` });
    L.add("gifts", { direction: "given", personIds: [M.pal], occasion: "お土産", item: "架空の菓子", date: "2026-08-08" });
    KN.app.showScreen("social"); KN.screens.social.toFace("log");
  });
  await calm(page);
  const S = "#screen-social .sc-sheet:not(.sc-ghost)", heads = () => page.$$eval(`${S} .sc-log-mon h3 span:first-child`, (es) => es.map((e) => e.textContent));
  /* 束：同じ日・同じきっかけで品の名の無いものだけ。お礼の残る物・品の名のある物は一件ずつ。 */
  const older = async () => { for (let b; (b = await page.$(`${S} .js-older`));) await b.click(); };
  await older();
  const pk = await page.evaluate((S) => ({ packs: [...document.querySelectorAll(`${S} [data-kind="pack"]`)].map((li) => [li.dataset.date, li.querySelector(".sc-row-text").textContent, li.querySelector(".sc-end").textContent].join()), thanks: document.querySelectorAll(`${S} .sc-row[data-date="2026-11-25"]`).length, xmas: document.querySelectorAll(`${S} .sc-row[data-date="2025-12-24"]`).length, who: document.querySelector(`${S} [data-kind="pack"] .sc-tag`).textContent.replace(/\s+/g, " ").trim() }), S);
  t.check("束：同じ日・同じきっかけのお年玉は一行（合計の額）。品の名のある物・お礼の残る物は一件ずつ", pk.packs.length === 7 && pk.packs[0] === "2026-01-02,お年玉,¥12,000" && pk.thanks === 3 && pk.xmas === 4 && pk.who === "あげた 試験 甲・乙 ほか2人", JSON.stringify(pk));
  await page.click(`${S} [data-kind="pack"] .sc-row-hit`); await calm(page);
  const inPack = () => page.$$eval(".sheet.is-open .sc-row", (es) => es.length), n1 = await inPack();
  await page.evaluate(() => { const g = KN.store.social.list("gifts").find((x) => x.date === "2026-01-02"); window.GONE = g.id; KN.store.social.remove("gifts", g.id); }); await calm(page);
  const n2 = await inPack();
  await page.evaluate(() => KN.store.social.restore("gifts", GONE)); await calm(page); await leave(page);
  t.check("束を押すと一件ずつ。記録が変われば、その場で替わる", n1 === 4 && n2 === 3, `${n1},${n2}`);
  /* 年と月：記録のある月だけ押せて、そこから一覧が始まる。「最新の記録へ」で戻る。 */
  await page.click(`${S} .sc-ym`); await calm(page);
  const ym = await page.evaluate(() => ({ years: [...document.querySelectorAll(".sheet .sc-yms section")].map((e) => e.getAttribute("aria-label")).join(), off: document.querySelector('.sheet [data-ym="2021-02"]').disabled, on: document.querySelector('.sheet [data-ym="2021-01"]').disabled }));
  await page.click('.sheet [data-ym="2021-01"]'); await calm(page);
  const j1 = await heads(), top = await page.evaluate((S) => document.querySelector(S).scrollTop, S), newest = await page.textContent(`${S} .js-newest`);
  await page.click(`${S} .js-newest`); await calm(page);
  const j2 = await heads();
  t.check("年と月：記録のある月だけ押せて、その月から一覧が始まる。「最新の記録へ」で頭へ", ym.years === "2026年,2025年,2024年,2023年,2022年,2021年,2020年" && ym.off && !ym.on && j1[0] === "2021年1月" && top === 0 && newest === "最新の記録へ" && j2[0] === "12月", JSON.stringify({ ym, j1: j1[0], top, j2: j2[0] }));
  /* 人の頁：前に会った・あげた・もらった → その向きの記録だけの頁 → 戻る。 */
  await page.evaluate(() => { KN.screens.social.toFace("people"); KN.screens.social.openPerson(M.pal); }); await calm(page);
  const last = await page.evaluate((S) => ({ cells: [...document.querySelectorAll(`${S} .is-last .sc-fact`)].map((b) => [...b.children].map((x) => x.textContent).join("/")).join(), rows: document.querySelectorAll(`${S} .sc-mylog .sc-row`).length, all: document.querySelector(`${S} .js-past`).textContent.trim() }), S);
  await page.click(`${S} .is-last [data-k="あげた"]`); await calm(page);
  const g = await page.evaluate((S) => ({ on: document.querySelector(`${S} .sc-log > .seg [aria-pressed="true"]`).textContent, rows: [...document.querySelectorAll(`${S} .sc-log .sc-row`)].map((e) => e.textContent.replace(/\s+/g, " ").trim()).join("|"), way: document.querySelector(`${S} .sc-trail`).textContent.replace(/\s+/g, " ").trim() }), S);
  await page.click(`${S} .js-up`); await calm(page);
  await page.click(`${S} .js-past`); await calm(page);
  const full = await page.evaluate((S) => ({ on: document.querySelector(`${S} .sc-log > .seg [aria-pressed="true"]`).textContent, rows: document.querySelectorAll(`${S} .sc-log .sc-row`).length, face: KN.screens.social.face() }), S);
  await page.click(`${S} .sc-filter-btn`); await calm(page);
  const noWho = await page.$$eval(".sheet .sc-filter .field", (es) => es.map((e) => e.dataset.f).join()); await page.click(".sheet .js-ok"); await calm(page);
  await page.click(`${S} .js-up`); await calm(page);
  t.check("人の頁：前に会った・あげた日の札 → その向きの記録だけの頁（名は書かない）→ 戻る。「すべて見る」は全部（絞り込みに「だれ」は出ない）",
    last.cells === "会った/12/1/7日前,あげた/8/8/架空の菓子" && last.rows === 6 && /^すべて見る 31件/.test(last.all) && g.on === "あげた" && /^架空の菓子 ?あげた お土産/.test(g.rows) && !/架空 友/.test(g.rows) && /架空 友/.test(g.way) && full.on === "すべて" && full.rows === 31 && full.face === "past" && noWho === "year" && await page.evaluate(() => KN.screens.social.face()) === "person", JSON.stringify({ last, g, full, noWho }));
});

/* 書く手間：きっかけの見当・前に書いた言葉・お年玉の紙の重なり。 */
part("書く手間", { at: [2026, 12, 8] }, async ({ page, t }) => {
  const gs = await page.evaluate(() => {
    const people = [{ id: "a", birthDate: "1980-03-03" }, { id: "b", birthMonthDay: "12-20" }, { id: "k", roles: ["child"], birthDate: "2022-12-01" }], g = (direction, date, occasion, who, more) => ({ direction, date, occasion, personIds: who, ...(more || {}) });
    const gifts = [g("given", "2025-12-12", "お歳暮", ["a"]), g("given", "2026-12-01", "お土産", ["a"]), g("received", "2025-12-05", "その他", ["a"]), g("given", "2024-07-10", "お中元", [], { householdId: "h" })];
    const of = (o) => KN.social.occasionGuess({ direction: "given", personIds: [], date: "2026-12-08", item: "", ...o }, { gifts, people, today: "2026-12-08" });
    return [of({ personIds: ["a"] }), of({ personIds: ["a"], item: "箱根のお土産" }), of({ personIds: ["b"] }), of({ direction: "received", personIds: ["a"] }), of({ personIds: ["a"], date: "2026-06-01" }), of({ householdId: "h", date: "2026-07-15" }), of({}), of({ personIds: ["b"], date: "2027-12-15" })].join();
  });
  t.check("きっかけの見当：品の字 → 前の年の同じころ同じ相手 → 誕生日の前後（もらうなら わが家の人の）→ 無ければ決めない。つい先日の分は見ない", gs === "お歳暮,お土産,誕生日,誕生日,,お中元,,誕生日", gs);
  await page.evaluate(() => {
    const S = KN.store, L = S.social; S.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    const P = (n, o) => L.add("people", { displayName: n, ...(o || {}) }).id;
    window.W0 = { me: P("試験 自分", { roles: ["self"] }), a: P("試験 甲"), kid: P("試験 乙", { birthDate: "2018-05-05" }) };
    L.add("gifts", { direction: "given", personIds: [W0.a], occasion: "お歳暮", item: "架空の煎餅", date: "2025-12-10" }); L.add("gifts", { direction: "given", personIds: [W0.a], occasion: "お歳暮", item: "架空の煎餅", date: "2024-12-10" });
    L.add("gifts", { direction: "given", personIds: [W0.kid], occasion: "お年玉", item: "お年玉", amount: 3000, date: "2026-01-02" });
    for (const [d, place] of [["2026-10-01", "架空の公園"], ["2026-11-01", "架空の公園"], ["2026-11-20", "架空の食堂"], ["2026-11-21", "一度きりの店"], ["2026-11-25", "架空の食堂"]]) L.add("interactions", { personIds: [/一度/.test(place) ? W0.kid : W0.a], date: d, summary: "ごはん", place });
    KN.app.showScreen("social"); KN.screens.social.giftSheet(null, { direction: "given" });
  });
  await calm(page);
  const occ = () => page.evaluate(() => (document.querySelector('.sheet .js-occ [aria-pressed="true"]') || { dataset: {} }).dataset.id), words = () => page.evaluate(() => { const r = document.querySelector(".sheet .sc-wrote:not([hidden])"); return r ? [...r.children].map((b) => b.textContent).join() : ""; });
  const o0 = await occ(), w0 = await words();
  await page.click(".sheet .js-who [data-id=\"" + (await page.evaluate(() => W0.a)) + "\"]"); const o1 = await occ();
  await page.focus(".sheet .js-item"); const w1 = await words(); await page.click(".sheet .sc-wrote .chip"); const item = await page.inputValue(".sheet .js-item"), w2 = await words();
  await page.click('.sheet .js-occ [data-id="誕生日"]'); await setWhen(page, ".sheet .js-date", "2026-12-11"); const o2 = await occ();
  t.check("贈り物の紙：相手を選べば きっかけの見当が選ばれ、自分で選んだあとは動かない。品物の下に前に書いた字が出て、押すと入る（札は引っこめない）", [o0, w0, o1, w1, item, w2, o2].join("|") === "その他||お歳暮|架空の煎餅|架空の煎餅|架空の煎餅|誕生日", [o0, w0, o1, w1, item, w2, o2].join("|"));
  await leave(page);
  await page.evaluate(() => KN.socialLog.meetSheet(null, { personIds: [W0.a] })); await calm(page);
  await page.focus(".sheet .js-place"); const p1 = await words(); await page.fill(".sheet .js-place", "一度"); const p2 = await words(); await page.fill(".sheet .js-place", "無い所"); const p3 = await words();
  t.check("場所：二度行った所が先に出て、打てば一度きりの所も合う。合わなければ消える", p1 === "架空の食堂,架空の公園" && p2 === "一度きりの店" && p3 === "", [p1, p2, p3].join("|"));
  await leave(page);
  await page.evaluate(() => KN.screens.social.suggSheet(KN.socialPlan.toshiOf(2027))); await calm(page);
  const row = await page.evaluate(() => [...document.querySelectorAll(".sheet .sc-prep-row")].map((e) => e.querySelector(".sc-prep-hit").textContent.trim()).join("|"));
  t.check("お年玉の紙：品の名が「お年玉」なら、行でくり返さない", /前回 ¥3,000/.test(row) && !/お年玉/.test(row), row);
  await leave(page);
  /* iPhone の鍵盤は焦点の 0.3秒ほどあとに出る。続けて足すあいだ、打つ欄と足した字が 鍵盤と帯の裏に入らない。 */
  await page.evaluate(() => { for (let i = 0; i < 9; i++) KN.store.social.add("lists", { list: `架空のリスト ${i}`, text: "一件" }); KN.screens.social.toFace("lists"); });
  await calm(page); await page.click("#dock .js-new"); await calm(page);
  await page.click(".sheet .js-lists .chip"); await page.waitForTimeout(300);
  await page.evaluate(() => { Object.defineProperty(visualViewport, "height", { configurable: true, get: () => 464 }); visualViewport.dispatchEvent(new Event("resize")); });
  for (const x of ["架空の一つめ", "架空の二つめ"]) { await page.fill('.sheet [data-k="text"]', x); await page.press('.sheet [data-k="text"]', "Enter"); await page.waitForTimeout(150); }
  await page.waitForTimeout(900);
  const kb = await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-open"), f = s.querySelector(".sheet-foot"), box = s.querySelector(".sheet-body"), see = s.querySelector(".sc-see").getBoundingClientRect(), shown = getComputedStyle(f).opacity !== "0";
    return { open: document.documentElement.classList.contains("kb-open"), added: s.querySelector(".sc-added").textContent, on: document.activeElement.dataset.k, low: Math.round(shown ? Math.min(464, f.getBoundingClientRect().top) : 464), bottom: Math.round(see.bottom), top: Math.round(see.top - box.getBoundingClientRect().top), ok: s.querySelector(".sheet-ok").getClientRects().length };
  });
  await page.evaluate(() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event("resize")); });
  t.check("続けて足すあいだ、鍵盤が出ていても、打つ欄と足した字が見えている（帯は退き、「追加」は頭に）", kb.open && kb.added === "架空の一つめ・架空の二つめ" && kb.on === "text" && kb.bottom <= kb.low && kb.top >= 0 && kb.ok === 1, JSON.stringify(kb));
  await leave(page);
  /* 長いリストの終わりに入った一件は、そこまで送って見せる（一件だけ・続けて足して閉じたあと）。見えている所に入ったら送らない。 */
  await page.evaluate(() => { for (let i = 0; i < 40; i++) KN.store.social.add("lists", { list: "架空の長いリスト", text: `架空の品 ${i}` }); KN.screens.social.openList("架空の長いリスト"); });
  await calm(page);
  const spot = (x) => page.evaluate((x) => { const r = [...document.querySelectorAll("#screen-social .sc-row")].find((e) => e.textContent.includes(x)).getBoundingClientRect(), b = document.querySelector("#screen-social .sc-sheet:not(.sc-ghost)"); return { seen: r.top >= b.getBoundingClientRect().top && r.bottom <= document.getElementById("dock").getBoundingClientRect().top, at: Math.round(b.scrollTop) }; }, x);
  const put = async (x, more) => { await page.click("#dock .js-new"); await calm(page); await page.fill('.sheet [data-k="text"]', x); if (more) { await page.press('.sheet [data-k="text"]', "Enter"); await calm(page); await page.click(".sheet .js-close"); } else await page.click(".sheet .js-ok"); await calm(page); await page.waitForTimeout(700); return spot(x); };
  const s0 = await spot("架空の品 39"), s1 = await put("終わりに入る一件"), top0 = await page.evaluate(() => { document.querySelector("#screen-social .sc-sheet:not(.sc-ghost)").scrollTop = 0; return 0; }), s2 = await put("続けて入れた一件", true), s3 = await put("もう見えている所の一件");
  /* 家が増えても、どこの人・行き先の欄は六軒まで。 */
  await page.evaluate(() => { const L = KN.store.social, hs = Array.from({ length: 12 }, (_, i) => L.add("households", { name: `架空の家 ${i}` }).id); W0.hs = hs; L.add("interactions", { householdId: hs[2], personIds: [L.add("people", { displayName: "家の人", householdId: hs[2] }).id], date: "2026-12-01", summary: "ごはん" }); KN.screens.social.personSheet(null); });
  await calm(page);
  const homes = () => page.evaluate(() => { const s = [...document.querySelectorAll(".sheet.is-open")].pop(), q = [...s.querySelectorAll(".sc-faces.is-pick button[data-id]")].filter((b) => W0.hs.includes(b.dataset.id)); return { n: q.length, two: q.some((b) => b.dataset.id === W0.hs[2]), on: q.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => W0.hs.indexOf(b.dataset.id)).join() }; });
  const p0 = await homes(); await page.click(".sheet.is-open .js-all"); await calm(page); const pA = await homes();
  await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(`[data-id="${W0.hs[5]}"]`).click()); await calm(page); const pB = await homes();
  t.check("どこの人：家が増えたら六軒まで（よくやり取りする家は必ず）、残りは「すべて見る」。選べば、その家が欄に出る", p0.n > 0 && p0.n <= 6 && p0.two && pA.n === 12 && pB.n <= 6 && pB.on === "5", JSON.stringify([p0, pA, pB]));
  await leave(page);
  t.check("長いリストへ足すと、入った行が見える所まで送られる（続けて足したあとも）", !s0.seen && s1.seen && s1.at > 1000 && s2.seen && s2.at > 1000 && s3.seen, JSON.stringify([s0, s1, s2, s3, top0]));
});

part("速さ", { at: [2026, 12, 8], alone: true }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* 速さ：人400・家150・贈答1500でも、各面を開く・提案を引く・ICS を作るが1.5秒以内（極端な悪化の見張り） */
  const perf = await page.evaluate(async () => {
    const L = KN.store.social, today = KN.util.todayKey(), hs = [], ps = [], out = {}, S = KN.screens.social, render = S.render;
    /* 入れるあいだは組み直さない（一件ごとに組むと2050回組み、これだけで十数秒。測るのは入れたあとの面の開き）。 */
    S.render = () => {};
    for (let i = 0; i < 150; i++) hs.push(L.add("households", { name: "速さの家" + i, region: "関東" }).id);
    for (let i = 0; i < 400; i++) ps.push(L.add("people", { displayName: "速さの人" + i, householdId: hs[i % 150], birthMonthDay: `${String(1 + i % 12).padStart(2, "0")}-${String(1 + i % 28).padStart(2, "0")}`, roles: [i % 7 ? "friend" : "child"] }).id);
    for (let i = 0; i < 1500; i++) L.add("gifts", { direction: i % 2 ? "received" : "given", personIds: [ps[i % 400]], item: "品" + i, occasion: "お土産", date: KN.social.addDays(today, -(i % 700)), thanks: i % 5 ? "done" : "none" });
    S.render = render;
    for (const f of ["people", "log", "ideas", "kids", "expense", "know", "home"]) {
      const t0 = performance.now(); KN.screens.social.toFace(f); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); out[f] = performance.now() - t0;
    }
    /* さがす一枚を組む重さ（多く当たる・一件・当たらない・続柄）。 */
    for (const w of ["速さ", "品777", "どこにもない", "お母さん"]) { const t2 = performance.now(); KN.searchAll.board(w, "social"); out[`検索 ${w}`] = performance.now() - t2; }
    const t1 = performance.now(); KN.socialIo.icsText(KN.screens.social.ruleCtx(), today); out.ics = performance.now() - t1;
    for (const k in out) out[k] = Math.round(out[k]);
    return out;
  });
  t.check("速さ：人400・家150・贈答1500でも各面・提案・ICS が1.5秒以内", Math.max(...Object.values(perf)) < 1500, JSON.stringify(perf));
  const staple = await page.evaluate(() => { const t = KN.util.todayKey(), xs = Array.from({ length: 6000 }, (_, i) => ({ id: `q${i}`, date: KN.social.addDays(t, -(i % 3650)), personIds: [`p${i % 200}`], summary: `用${i}` }));
    const t0 = performance.now(), n = KN.socialTies.staplesOf({ people: [], interactions: xs, trips: [] }, t, []).length; return [n, Math.round(performance.now() - t0)]; });
  t.check("去年の今ごろ：会った記録6,000件でも0.3秒以内（件数の二乗で突き合わせない）", staple[0] > 0 && staple[1] < 300, staple.join());

  /* daily の組み直しで提案を引くのは、記録が動いたときに一度だけ（見分けの sig と札で二度引かない・動かなければ引かない。
     js/social-daily.js の覚え。人400で一度 0.1〜2秒）。 */
  const pulls = await page.evaluate(async () => {
    const R = KN.socialRules, real = R.suggestionsOf, frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    let n = 0;
    R.suggestionsOf = (...a) => { n++; return real(...a); };
    try {
      KN.app.showScreen("todo"); await frame();
      const out = [];
      n = 0; KN.screens.todo.render(); await frame(); out.push(n);
      n = 0; KN.store.social.add("gifts", { direction: "given", personIds: [], item: "数える品", occasion: "お土産", date: KN.util.todayKey() }); await frame(); out.push(n);
      n = 0; KN.screens.todo.render(); await frame(); out.push(n);
      return out.join();
    } finally { R.suggestionsOf = real; KN.app.showScreen("social"); }
  });
  t.check("daily の組み直しで提案を引くのは記録が動いたときに一度だけ", pulls === "0,1,0", pulls);
});

part("払いと幅", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => { KN.app.showScreen("social"); });
  await calm(page);
  /* 送る器は画面の下まで届く（席の外にも余白があると、中身が下の帯の手前で切れて、下が空く）。 */
  const foot = await page.evaluate(() => { const s = document.querySelector("#screen-social"); return Math.round(s.getBoundingClientRect().bottom - s.querySelector(".sc-sheet").getBoundingClientRect().bottom); });
  t.check("面の紙は画面の下まで（帯の手前で切れない）", foot === 0, String(foot));
  /* ---------- 行を払う（右＝済・左＝あとで。設定 swipeAct でオフ。縦・左端・短い払いは何もしない） ---------- */
  await page.evaluate(() => {
    const L = KN.store.social, d = (n) => KN.social.addDays(KN.util.todayKey(), n);
    KN.store.reset();
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    for (const [i, x] of ["甲", "乙", "丙"].entries()) L.add("suggestions", { title: `試験の用事${x}`, dueDate: d(i + 1), startDate: d(0), status: "open", source: "manual", owner: "self", why: "" });
    KN.app.showScreen("social"); KN.screens.social.toFace("know"); KN.screens.social.toFace("home");
  });
  await calm(page);
  const drag = async (idx, dx, dy = 0, x0 = null) => {
    const loc = page.locator("#screen-social .sc-todo .is-swipe").nth(idx);
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox();
    const sx = x0 == null ? b.x + b.width / 2 : x0, sy = b.y + b.height / 2;
    await page.mouse.move(sx, sy); await page.mouse.down();
    await page.mouse.move(sx + dx / 2, sy + dy / 2, { steps: 4 }); await page.mouse.move(sx + dx, sy + dy, { steps: 4 });
    await page.mouse.up(); await calm(page);
  };
  const recs = () => page.evaluate(() => KN.store.social.list("suggestions").map((r) => r.status).filter((x) => x !== "open").join());
  await drag(0, 30);
  await drag(0, 120, 90);
  t.check("払い：短い払い・縦に寄った払いは何も書かない", (await recs()) === "", await recs());
  await drag(0, 120, 0, 3);
  t.check("払い：左のきわから始めた払いは何も書かない（戻る道）", (await recs()) === "", await recs());
  await page.evaluate(() => getSelection().removeAllRanges());   // 行は日付の塊の右。きわは行の外で、マウスの払いが字を選んだまま残る（指では起きない）
  await drag(0, 140);
  t.check("払い：右へ払うと済", (await recs()) === "done", await recs());
  await drag(0, -140);
  t.check("払い：左へ払うとあとで", (await recs()) === "done,snoozed", await recs());
  await page.evaluate(() => { KN.store.social.setSettings({ swipeAct: false }); KN.screens.social.toFace("know"); KN.screens.social.toFace("home"); KN.store.social.list("suggestions").forEach((r) => KN.store.social.update("suggestions", r.id, { status: "open", snoozeUntil: null })); });
  await calm(page);
  await drag(0, 140);
  t.check("払い：設定でオフにすると払っても何も書かない", (await recs()) === "", await recs());
  await page.evaluate(() => KN.store.social.setSettings({ swipeAct: true }));

  /* ---------- 案内（js/tour.js）：初めて開くと一度・光った所を押すとその働きのまま次へ・紙が閉じるまで待つ・無い段は飛ばす ---------- */
  await page.keyboard.press("Escape"); await calm(page);
  const say = () => page.evaluate(() => { const w = document.querySelector(".tour"); return w && !w.hidden ? w.querySelector(".tour-say").textContent : ""; });
  /* 光った所を押すと案内は一度隠れ、80ms あと（紙・窓があれば閉じるまで）次の段で出直す（tour.js の onTap）。出直すか終わるまで。 */
  const next = async () => { await calm(page); await until(page, () => !document.querySelector(".tour[hidden]")); };
  await page.evaluate(() => { KN.store.reset(); localStorage.removeItem("kn-tour"); KN.app.showScreen("daily"); KN.app.showScreen("social"); KN.screens.social.toFace("home"); });
  await calm(page);
  const t0 = await say();
  t.check("案内：はじめの準備が済むまでは出ない", t0 === "" && !(await page.evaluate(() => localStorage.getItem("kn-tour"))), t0);
  await page.evaluate(() => { const L = KN.store.social; L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    L.add("people", { displayName: "試験の自分", roles: ["self"], birthDate: "1990-05-01" }); L.add("people", { displayName: "試験の友だち" });
    L.add("suggestions", { title: "試験の用事", dueDate: null, startDate: KN.util.todayKey(), status: "open", source: "manual", owner: "self", why: "" });
    KN.app.showScreen("daily"); KN.app.showScreen("social"); KN.screens.social.toFace("home"); });
  await until(page, () => document.querySelector(".tour:not([hidden])"));   // 組んでから --m-face のあと（screen-social.js の render）
  const said = [await say()], mk = await page.evaluate(() => localStorage.getItem("kn-tour"));
  const gb = await page.locator("#screen-social .sc-plans .js-mode").boundingBox();
  await page.mouse.click(gb.x + gb.width / 2, gb.y + gb.height / 2); await calm(page);
  const out = await page.evaluate(() => KN.screens.social.face() + (document.querySelector("#screen-social .sc-cal") ? ":盤" : ""));
  t.check("案内：初めて開くと札に「ここで画面を切り替えます」・見た印は記録の外・輪の外は押せない", said[0] === "ここで画面を切り替えます" && mk === "social" && out === "home", `${said}|${mk}|${out}`);
  const ring = [];
  for (const k of ["Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab"]) {
    await page.keyboard.press(k);
    ring.push(await page.evaluate(() => { const a = document.activeElement; return a.closest(".tour") ? a.textContent.trim() : a.closest("#screen-social .sc-nav") ? "光" : a.tagName; }));
  }
  t.check("案内：Tab は吹き出しの釦と光った所だけを回る", ring.join() === "スキップ,次へ,光,次へ,スキップ", ring.join());
  for (let i = 0; i < 4; i++) { await page.click(".tour .js-next"); await next(); said.push(await say()); }
  await page.click("#screen-social .sc-fam"); await next();
  said.push(await say(), await page.evaluate(() => KN.screens.social.face()));
  await page.click('#screen-social .sc-nav [data-id="lists"]'); await next();
  said.push(await say(), await page.evaluate(() => KN.screens.social.face()));
  await page.click(".tour .js-next"); await next(); said.push(await say());
  t.check("案内：やること→カレンダー→記録→人→リスト→「…」→＋ の順。光った札を押すと面も替わる",
    said.join("|") === "ここで画面を切り替えます|終わったら、右の丸をタップします|カレンダーでも表示できます|過去の予定は「記録」に表示されます|タップすると、その人のページが開きます|日付のないものは「リスト」にまとめます|person|使い方は「…」からもう一度見られます|lists|追加はすべて「＋」から行います", said.join("|"));
  await page.click("#dock .js-new"); await calm(page);
  const hid = (await say()) === "" && (await page.evaluate(() => KN.ui.sheetsOpen())) === 1;
  await page.keyboard.press("Escape"); await next();
  t.check("案内：紙のあいだは隠れ、閉じたら終わる", hid && !(await page.evaluate(() => KN.tour.on())), String(hid));
  await goFace(page, "more");
  await page.click('#screen-social .sc-others [data-to="tour"]');
  await until(page, () => document.querySelector(".tour:not([hidden])"));
  const again = await say();
  await page.keyboard.press("Escape"); await calm(page);
  t.check("案内：その他の「使い方」でもう一度・Escape でやめる", again === "ここで画面を切り替えます" && !(await page.evaluate(() => KN.tour.on() || !!document.querySelector(".tour"))), again);

  /* ---------- 広い幅（640px〜）：人は左に一覧・右に頁、「これから」は二段 ---------- */
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => { const L = KN.store.social; for (let i = 0; i < 60; i++) L.add("people", { displayName: "試験の人" + i }); KN.screens.social.toFace("people"); });
  await calm(page);
  const w2 = await page.evaluate(async () => {
    const q = (s) => document.querySelector("#screen-social " + s), wait = () => window.__quiet();
    const o = { split: q(".sc-sheet").matches(".sc-split"), right: q(".sc-split-r .sc-hero-name")?.textContent, up: q(".sc-split-r .js-up")?.hidden };
    q(".sc-sheet").scrollTop = 600;
    await wait(50);
    [...document.querySelectorAll("#screen-social .sc-faces [data-id]")].find((r) => r.textContent.includes("試験の人20")).click();
    await wait(500);
    Object.assign(o, { right2: q(".sc-split-r .sc-hero-name")?.textContent, top: q(".sc-sheet").scrollTop, cur: q("[aria-current=true]")?.textContent.includes("試験の人20") });
    KN.screens.social.toFace("home");
    await wait(400);
    o.home = [...document.querySelectorAll("#screen-social .sc-home > .sc-home-col")].map((c) => [...c.querySelectorAll(":scope > .sc-part")].map((x) => x.getAttribute("aria-label")).join("+")).join("|") + ":" + getComputedStyle(q(".sc-home")).gridTemplateColumns.split(" ").length;
    return o;
  });
  t.check("広い幅：人は右に自分の頁（戻るは隠す）・一覧を押すと右だけ替わり送りはそのまま・「これから」は左にやること・右に予定の二列",
    w2.split && w2.right === "試験の自分" && w2.up === true && w2.right2 === "試験の人20" && w2.top === 600 && w2.cur && w2.home === "やること|今後の予定:2", JSON.stringify(w2));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => KN.screens.social.toFace("people"));
  await calm(page);
  t.check("電話の幅は一段のまま", await page.evaluate(() => !document.querySelector("#screen-social .sc-split")));
  const keep = await page.evaluate(async () => {
    const sc = () => document.querySelector("#screen-social .sc-sheet:not(.sc-ghost)"), T = KN.screens.social.toFace;
    sc().scrollTop = 300; T("home"); await window.__quiet(); T("people"); await window.__quiet();
    return sc().scrollTop;
  });
  t.check("札を替えて戻ると、見ていた所から", keep === 300, String(keep));

  /* REDESIGN-2 S1：種類の表・一人ずつの色・頭文字・朱の決め・見出し。 */
  const s1 = await page.evaluate(() => {
    const F = KN.socialFace, ids = Object.values(F.KIND).flatMap(([, x]) => x.split(" ")), d = (n) => KN_add(KN.util.todayKey(), n);
    const KN_add = (a, n) => new Date(Date.parse(a + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
    const ps = [["s", ["self"]], ["w", ["spouse"]], ["k2", ["child"], "2022-05-01"], ["k1", ["child"], "2020-01-01"]].map(([id, roles, birthDate]) => ({ id, roles, birthDate, householdId: "lh1" }));
    const hs = [{ id: "lh1" }, { id: "lh2" }], t = KN.util.todayKey(), li = (n) => F.days([[d(n), F.row({ title: "題", go() {} })]], t).querySelector(".sc-left");
    const h = document.querySelector("#screen-social .sc-h");
    return { lost: KN.socialSeed.cards.map((c) => c.id).filter((id) => !ids.includes(id.split(".").pop())), kinds: [F.kind({ giftId: "g" }), F.kind("annual.nengajo"), F.kind("x.y")].join(),
      cols: ["lh1", "lh2", "lh3", null].map((h) => F.colorOf(h, ps, hs)).join(), ini: [F.initialOf({ displayName: "佐藤 誠" }), F.initialOf({ name: "高橋家" })].join(),
      near: [F.near(d(14), t), F.near(d(15), t), F.near(d(-3), t)].join(), left: [0, 1, 3].map((n) => (li(n).classList.contains("is-near") ? "is-near" : "")).join("|"),
      h: h && getComputedStyle(h).fontSize, prep: document.querySelectorAll('#screen-social .sc-pill[data-t="prep"]').length };
  });
  t.check("S1：シードのカードが全部種類の表にある・贈り物は gift・知らない id は misc", !s1.lost.length && s1.kinds === "gift,letter,misc", JSON.stringify(s1));
  t.check("S1：家の色は家ごとに一つ（わが家は縹・ほかは足した順・知らない家と家なしは灰）・頭文字は後ろの語の頭", s1.cols === "6,0,," && s1.ini === "誠,高", JSON.stringify(s1));
  t.check("S1：朱は14日以内か過ぎた期限だけ・「あと◯日」は今日明日だけ朱・見出し21px・藍の丸薬なし",
    s1.near === "due,none,due" && s1.left === "is-near|is-near|" && s1.h === "21px" && s1.prep === 0, JSON.stringify(s1));

  /* REDESIGN-2 S6：特大の字であふれない・道具の字は二行まで・色の台の絵は暗い面とコントラストを上げるで 3:1 以上・
     その他の目次と「行った」は上のカードと同じ幅・家の段の名は左右の列に収まる・やること の丸薬は副の行。 */
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const S = KN.store, L = S.social, d = (n) => KN.social.addDays(KN.util.todayKey(), n);
    S.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    const own = L.add("households", { name: "試験のわが家" }), h = L.add("households", { name: "試験のとても長い名前の実家" });
    L.add("people", { displayName: "試験 自分", roles: ["self"], householdId: own.id });
    const g = L.add("people", { displayName: "試験 とても長い名前の正", householdId: h.id, birthDate: "1956-" + d(3).slice(5) });
    L.add("gifts", { direction: "received", personIds: [g.id], item: "とても長い名前の品物の試験", occasion: "お歳暮", date: d(-2), thanks: "none" });
    L.add("spots", { name: "試験の宿", kind: "stay" }); L.add("spots", { name: "試験の公園", kind: "play", wentOn: d(-3) });
    KN.app.applyTextSize("xl"); KN.app.showScreen("social");
  });
  const s6 = await page.evaluate(async () => {
    const wait = () => window.__quiet(), q = (s) => document.querySelector("#screen-social " + s), W = innerWidth, o = { wide: [] };
    const x = (e) => e && Math.round(e.getBoundingClientRect().left), w = (e) => e && Math.round(e.getBoundingClientRect().width);
    o.k = getComputedStyle(document.documentElement).getPropertyValue("--fs-k").trim();
    o.tabs = [...document.querySelectorAll("#screen-social .sc-tab > span")].filter((e) => e.scrollWidth > e.parentElement.clientWidth).map((e) => e.textContent);
    for (const f of ["home", "log", "people", "lists", "more", "spots", "ideas"]) {
      KN.screens.social.toFace(f); await wait(400);   // 深く入る頁（spots）は紙が滑り終えてから測る
      const bad = [...document.querySelectorAll("#screen-social *")].filter((e) => !e.closest(".chip-row") && e.getBoundingClientRect().right > W + 1);
      if (bad.length || document.documentElement.scrollWidth > W + 1) o.wide.push(f + ":" + bad.slice(0, 2).map((e) => e.className).join());
      if (f === "home") { const a = q(".sc-act"); o.act = a && !!a.querySelector(".sc-row-main > .sc-pill") && !a.querySelector(".sc-row-hit > .sc-pill"); o.cardX = x(q(".sc-part > .card")); }
      if (f === "people") { const b = q(".sc-hh-h > b"), n = q(".sc-hh .sc-faces button > span:not(.sc-face)"), x2 = (e) => e.getBoundingClientRect().right; o.cols = [b.textContent, x2(b) <= n.closest("ul").getBoundingClientRect().left && b.scrollWidth <= b.parentElement.clientWidth, x2(n) <= W && n.scrollWidth <= n.clientWidth + 2]; }
      if (f === "more") o.more = [x(q(".sc-others .card")), w(q(".sc-others .card"))];
      if (f === "spots") o.went = [x(q(".sc-spots .card")), w(q(".sc-spots .card")), x(q(".sc-went")), w(q(".sc-went"))];
    }
    return o;
  });
  t.check("S6：特大の字で7つの面が横にあふれない・上の札の字は札の幅に収まる", s6.k === "1.25" && !s6.wide.length && !s6.tabs.length, JSON.stringify(s6));
  /* 長い名や場所が折れても、どの段の頭の字も切り落とさない（副の行は「・」を落とすために左を 1em 切っている）。 */
  const cutAt = await page.evaluate(async () => {
    const L = KN.store.social, g = L.add("people", { displayName: "試験 とても長くて一段に入りきらない名前の人" }), g2 = L.add("people", { displayName: "試験 短い" });
    L.add("interactions", { personIds: [g2.id, g.id], summary: "試験の会", place: "とても長くて一段には決して入りきらない試験の場所の名前", date: KN.util.todayKey() });
    KN.screens.social.toFace("log"); await window.__quiet();
    const bad = []; let folded = 0;
    for (const tag of document.querySelectorAll("#screen-social .sc-log .sc-tag:has(> .sc-bit)")) {
      const edge = tag.getBoundingClientRect().left + parseFloat(getComputedStyle(tag).fontSize) - 1;
      for (const b of tag.querySelectorAll(".sc-bit")) for (const n of b.childNodes) if (n.nodeType === 3) { const r = document.createRange(); r.selectNodeContents(n); const xs = [...r.getClientRects()]; if (xs.length > 1) folded++; if (xs.some((x) => x.width && x.left < edge)) bad.push(n.textContent); }
    }
    return { bad, folded };
  });
  t.check("S6：特大の字で長い名・場所が折れても、段の頭の字が切れない", cutAt.folded > 1 && !cutAt.bad.length, JSON.stringify(cutAt));
  t.check("S6：その他の目次はほかの面のカードと同じ左・「行った」は上のカードと同じ幅", s6.more[0] === s6.cardX && s6.went[0] === s6.went[2] && s6.went[1] === s6.went[3], JSON.stringify(s6));
  t.check("S6：長い家の名は左の列に、長い人の名は右の列に収まる（折れる）・やること の丸薬は副の行", s6.cols[0] === "試験のとても長い名前の実家" && s6.cols[1] && s6.cols[2] && s6.act, JSON.stringify(s6));
  const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => (c.startsWith("color(") ? v : v / 255)).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const lowPed = [];
  for (const [theme, contrast] of [["dark", "no-preference"], ["light", "more"], ["dark", "more"]]) {
    await page.emulateMedia({ colorScheme: theme, contrast });
    const cs = await page.evaluate(async () => {
      KN.app.applyTextSize("std"); KN.screens.social.toFace("home"); await window.__quiet();
      const box = document.querySelector("#screen-social .sc-ped"), out = [];
      for (const k of ["gift", "letter", "kid", "meet", "cele", "misc"]) { box.dataset.k = k; out.push([k, getComputedStyle(box).color, getComputedStyle(document.body).backgroundColor]); }
      return out;
    });
    for (const [k, fg, bg] of cs) { const [a, b] = [lum(fg), lum(bg)].sort((p, q) => q - p), r = (a + 0.05) / (b + 0.05); if (r < 3) lowPed.push(`${theme}/${contrast}/${k}:${r.toFixed(2)}`); }
  }
  await page.emulateMedia({ colorScheme: "light", contrast: "no-preference" });
  t.check("S6：種類の絵は暗い面・コントラストを上げるで、地に対して 3:1 以上（6つの種類）", !lowPed.length, lowPed.join(" "));
});

/* A0：期間もののやることの期限（AUDIT 5節 B3） */
part("A0", { at: [2026, 12, 5] }, async ({ page, t }) => {
  const due = await page.evaluate(async () => {
    const L = KN.store.social, wait = () => window.__quiet();
    KN.store.reset();
    const me = L.add("people", { displayName: "試験の自分", roles: ["self"] });
    const h = L.add("households", { name: "試験の関東の家", region: "関東", flags: { sendsOseibo: true } });
    L.add("people", { displayName: "試験の相手", householdId: h.id });
    KN.app.showScreen("social"); KN.screens.social.toFace("home"); await wait();
    const act = [...document.querySelectorAll("#screen-social .sc-todo .sc-row")].map((r) => r.textContent.replace(/\s+/g, "")).find((x) => /お歳暮/.test(x)) || "";
    KN.screens.social.openHouse(h.id); await wait();
    const row = [...document.querySelectorAll("#screen-social .sc-house .sc-dayg")].find((r) => /お歳暮/.test(r.textContent));
    return { act, house: row ? row.textContent.replace(/\s+/g, "") : "", me: !!me };
  });
  t.check("A0 B3：期間ものの やること の期限は終わりの日（お歳暮 12/20まで）・家の頁も 12/20", /12\/20まで/.test(due.act) && !/12\/1まで/.test(due.act) && /12\/20/.test(due.house), JSON.stringify(due));
});

/* A1：贈り物の紙の順と日の既定・この家の決まりの欄・亡くなった人・ひとことの読み（AUDIT A1。2026-12-12 は土曜） */
part("A1", { at: [2026, 12, 12] }, async ({ page, t }) => {
  const A = await page.evaluate(async () => {
    const L = KN.store.social, S = KN.screens.social, wait = () => window.__quiet();
    const close = async () => { [...document.querySelectorAll(".sheet.is-open")].pop()?.querySelector(".js-close").click(); await new Promise((r) => setTimeout(r, 160)); await wait(); const no = [...document.querySelectorAll(".sheet.is-open .js-ok")].find((b) => b.textContent.trim() === "破棄"); if (no) { no.click(); await wait(); } };
    KN.store.reset();
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    const h = L.add("households", { name: "試験の祖父母の家" });
    const gp = L.add("people", { displayName: "試験の祖父", householdId: h.id, birthDate: "1940-03-01", deathDate: "2025-05-03" });
    L.add("people", { displayName: "試験の祖母", householdId: h.id });
    L.add("people", { displayName: "架空 翔太", kana: "かくう しょうた" });
    KN.app.showScreen("social"); S.toFace("home"); await wait();
    /* B5 */
    S.giftSheet(); await wait(400);
    const labels = [...document.querySelectorAll(".sheet .sc-form > :is(.field, .sc-two, .sc-see):not([hidden]) .field-label")].map((x) => x.textContent);
    const dirBox = document.querySelector(".sheet .js-dir").getBoundingClientRect();
    const b5 = { labels: labels.join(" "), date: document.querySelector(".sheet .js-date").value, focus: document.activeElement.tagName,
      dirSeen: dirBox.top >= 0 && dirBox.bottom <= innerHeight, who: [...document.querySelectorAll(".sheet .js-who [data-id] > span:not(.sc-face)")].map((b) => b.textContent.trim()) };
    document.querySelector('.sheet .js-dir .chip[data-id="planned"]').click(); await wait(100);
    b5.planned = document.querySelector(".sheet .js-date").value;
    document.querySelector('.sheet .js-dir .chip[data-id="received"]').click(); await wait(100);
    b5.back = document.querySelector(".sheet .js-date").value;
    await close();
    /* B6 */
    S.houseSheet(null); await wait(400);
    const b6 = { field: !!document.querySelector('.sheet [data-k="customsText"]') };
    document.querySelector(".sheet .js-name").value = "試験の空の家";
    document.querySelector(".sheet .js-ok").click(); await wait();
    S.houseSheet(null); await wait(400);
    document.querySelector(".sheet .js-name").value = "試験の決まりの家";
    document.querySelector('.sheet [data-k="customsText"]').value = "お歳暮：やらない";
    document.querySelector(".sheet .js-ok").click(); await wait();
    const hs = L.list("households");
    b6.empty = JSON.stringify((hs.find((x) => x.name === "試験の空の家") || {}).customs);
    b6.rule = JSON.stringify(((hs.find((x) => x.name === "試験の決まりの家") || {}).customs || []).map((c) => [c.key, c.value]));
    const old = hs.find((x) => x.name === "試験の祖父母の家");
    S.houseSheet(old.id); await wait(400);
    b6.oldField = !!document.querySelector('.sheet [data-k="customsText"]');
    document.querySelector(".sheet .js-ok").click(); await wait();
    b6.oldKept = JSON.stringify(L.get("households", old.id).customs) === "[]";
    /* B7 */
    S.toFace("people"); await wait();
    const b7 = { who: [...document.querySelectorAll("#screen-social .sc-hh .sc-faces [data-id] > span:not(.sc-face)")].map((e) => e.textContent).join() };
    S.openPerson(gp.id); await wait();
    b7.name = document.querySelector("#screen-social .sc-hero-name")?.textContent;
    b7.facts = [...document.querySelectorAll("#screen-social .sc-fact")].map((f) => f.textContent.replace(/\s+/g, "")).join("|");
    KN.socialLog.meetSheet(null, {}); await wait();
    b7.meet = [...document.querySelectorAll(".sheet .js-who [data-id] > span:not(.sc-face)")].map((b) => b.textContent.trim()).join(",");
    await close();
    /* ひとこと */
    const P = L.list("people"), today = KN.util.todayKey();
    const run = (text, tag) => { const r = KN.social.parseGift(text, { people: P, households: [], today, tag }); return [r.ok, r.date, r.personIds.length, r.item, r.occasion].join("|"); };
    const q = { name: run("翔太と飲んだ"), next: run("来週 ランドセル"), end: run("週末 ランドセル"), tmr: run("明日 ランドセル"),
      recv: run("試験の祖母さんから りんご", "もらった"), give: run("試験の祖母さんに りんご", "あげた") };
    KN.socialHome.addSheet(); await wait();
    const say = document.querySelector(".sheet .sc-add .js-text"), ok = document.querySelector(".sheet .js-ok");
    q.idle = ok.disabled; say.value = "昨日 翔太と会った 飲み会"; say.dispatchEvent(new Event("input", { bubbles: true }));
    q.idle = `${q.idle},${ok.disabled}`; ok.click(); await wait();
    q.met = L.list("interactions").map((x) => [x.date, x.personIds.length, x.summary].join("|")).join(",");
    q.inbox = L.list("inbox").length;
    return { b5, b6, b7, q };
  });
  t.check("追加の紙：書くまで「追加」は押せない", A.q.idle === "true,false", A.q.idle);
  t.check("A1 B5：贈り物の紙は 向き→相手→家→品→金額→日→きっかけ、頭から（向きが見え・欄に寄せない）",
    /^だれへ( 家)? 品物 金額 日付 きっかけ( |$)/.test(A.b5.labels) && A.b5.dirSeen && A.b5.focus !== "INPUT", JSON.stringify(A.b5));
  t.check("A1 B5：日の既定は今日、「渡す物」にすると空・もらったで今日に戻る", A.b5.date === "2026-12-12" && A.b5.planned === "" && A.b5.back === "2026-12-12", JSON.stringify(A.b5));
  t.check("A1 B6：新しい家の紙に「この家の決まり」の欄・空なら customs を書かない・書けば入る",
    A.b6.field && A.b6.empty === "[]" && A.b6.rule === '[["お歳暮","やらない"]]' && A.b6.oldField && A.b6.oldKept, JSON.stringify(A.b6));
  t.check("A1 B7：亡くなった人は贈り物の紙・会ったの紙の相手に無い", !A.b5.who.includes("試験の祖父") && A.b5.who.includes("試験の祖母")
    && !/試験の祖父/.test(A.b7.meet) && /試験の祖母/.test(A.b7.meet), JSON.stringify([A.b5.who, A.b7.meet]));
  t.check("A1 B7：家の段の顔に入れない", A.b7.who === "試験の祖母", JSON.stringify(A.b7));
  t.check("A1 B7：人の頁は「故」・命日（年）・次の年忌、誕生日は数えない",
    A.b7.name === "故 試験の祖父" && /命日5\/32025年/.test(A.b7.facts) && /年忌3回忌/.test(A.b7.facts) && !/誕生日|あと\d+日/.test(A.b7.facts), JSON.stringify(A.b7));
  t.check("A1 ひとこと：名だけ＋助詞で相手・来週は月曜・週末は土曜・明日",
    /^false\|\|1\|飲んだ/.test(A.q.name) && A.q.next.split("|")[1] === "2026-12-14" && A.q.end.split("|")[1] === "2026-12-12" && A.q.tmr.split("|")[1] === "2026-12-13", JSON.stringify(A.q));
  t.check("A1 ひとこと：行事なしの もらった は「その他」で贈答に・あげたは今までどおり受信箱",
    A.q.recv === "true||1|りんご|その他" && /^false\|/.test(A.q.give), JSON.stringify(A.q));
  t.check("A1 ひとこと：「昨日 翔太と会った」が会ったに入る", /^2026-12-11\|1\|飲み会/.test(A.q.met) && A.q.inbox === 0, JSON.stringify(A.q));
});

/* A2：行の文法：390px・特大の字で、行の右は一つだけ・ふつうの長さの題は折れない・副にカードの説明を出さない・古い行が残らない（AUDIT A2） */
part("A2", { at: [2026, 12, 12] }, async ({ page, t }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const R2 = await page.evaluate(async () => {
    const L = KN.store.social, S = KN.screens.social, wait = () => window.__quiet(), d = (n) => KN.social.addDays("2026-12-12", n);
    KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" }, todayLimit: 1 });
    const own = L.add("households", { name: "試験のわが家" }), h = L.add("households", { name: "試験の実家", region: "関東", flags: { sendsOseibo: true } });
    L.add("people", { displayName: "試験 自分", roles: ["self"], householdId: own.id, birthDate: "1988-05-01" });
    L.add("people", { displayName: "試験 妻", roles: ["spouse"], householdId: own.id, birthDate: "1989-02-03" });
    const kid = L.add("people", { displayName: "試験 娘", roles: ["child"], householdId: own.id, birthDate: "2023-01-10" });
    const fa = L.add("people", { displayName: "試験 父", householdId: h.id, birthDate: "1956-12-20" });
    L.add("people", { displayName: "試験 母", householdId: h.id, birthDate: "1958-12-24", deathDate: null });
    L.add("gifts", { direction: "received", personIds: [fa.id], householdId: h.id, item: "りんご", occasion: "お歳暮", date: d(-2), thanks: "none", amount: 3000 });
    L.add("gifts", { direction: "given", personIds: [fa.id], item: "お茶", occasion: "お中元", date: "2026-07-10", amount: 5000 });
    L.add("events", { kind: "moving", date: "2025-05-03", personIds: [fa.id] });
    L.add("trips", { name: "実家へ", start: d(16), end: d(19), householdId: h.id, fare: 20000 });
    L.add("trips", { name: "去年の帰省", start: "2025-12-28", householdId: h.id });
    L.add("words", { childId: kid.id, date: "2025-11-03", kind: "firstWord", text: "まんま" });
    L.add("words", { childId: kid.id, date: "2026-11-03", kind: "firstWord", text: "わんわん" });
    L.add("holds", { text: "保留その一", resurfaceOn: "2026-12-12" }); L.add("holds", { text: "保留その二", resurfaceOn: "2026-12-12" });
    L.add("agenda", { text: "相談の一" }); L.add("decisions", { text: "決めた一", date: "2026-12-01", reason: "試験の理由" }); L.add("interactions", { date: "2026-12-01", personIds: [fa.id], summary: "試験の会", place: "試験の店" }); L.add("info", { kind: "emergency", label: "かかりつけ" });
    KN.app.applyTextSize("xl"); KN.app.showScreen("social");
    const SKIP = ".sc-greet-row, .sc-ai-row, .sc-vocab .sc-row", says = KN.socialSeed.cards.map((c) => String(c.suggestion || "").slice(0, 8)).filter((x) => x.length === 8);
    const o = { right: [], wrap: [], say: [], old: [], seen: 0, where: [] };
    const look = (where) => {
      const rows = [...document.querySelectorAll("#screen-social .sc-row")].filter((r) => r.getClientRects().length && !r.matches(SKIP));
      if (rows.length) o.where.push(where);
      for (const r of rows) {
        o.seen++;
        const hit = r.querySelector(":scope > .sc-row-hit"), main = hit && hit.querySelector(":scope > .sc-row-main");
        if (!main || document.querySelector("#screen-social .sc-row-when:not(.sc-ai-row *)")) { o.old.push(where + ":" + r.textContent.trim().slice(0, 12)); continue; }
        const after = [...hit.children].slice([...hit.children].indexOf(main) + 1).concat([...r.children].filter((c) => c !== hit));
        if (after.length > 1) o.right.push(where + ":" + main.textContent.trim().slice(0, 12) + ":" + after.map((c) => c.className).join("+"));
        const t = main.querySelector(":scope > .sc-row-text"), cs = getComputedStyle(t), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.6;
        if ([...t.textContent.trim()].length <= 9 && t.getBoundingClientRect().height > lh * 1.5) o.wrap.push(where + ":" + t.textContent.trim());
        const tag = (main.querySelector(".sc-tag") || {}).textContent || "";
        if (says.some((x) => tag.includes(x))) o.say.push(where + ":" + tag.slice(0, 16));
      }
    };
    for (const f of ["home", "log", "people", "lists", "ideas", "chart", "know", "rates", "expense", "agenda", "decided", "info", "more"]) {
      S.toFace(f); await wait();
      document.querySelectorAll("#screen-social .sc-sheet details").forEach((x) => { x.open = true; }); await wait();
      look(f);
      if (f === "home") {
        const sm = document.querySelector("#screen-social .sc-home .sc-more > summary"), a = sm && getComputedStyle(sm, "::after");
        o.fold = sm ? [sm.textContent.trim(), getComputedStyle(sm).color !== getComputedStyle(document.querySelector("#screen-social .sc-tab[aria-pressed=true]")).color] : null;
      }
    }
    S.openPerson(fa.id); await wait(); look("person");
    S.openHouse(h.id); await wait(); look("house");
    for (const sec of ["plan", "future", "circle", "words"]) { KN.socialKids.open(kid.id, sec); await wait(); look("kid-" + sec); }
    return o;
  });
  t.check("A2：390px・特大の字で、行の右は一つだけ（丸薬・向きの字・ボタンは副の行）", R2.seen > 30 && !R2.right.length, JSON.stringify({ right: R2.right, seen: R2.seen, where: R2.where }));
  t.check("A2：古い行（日付の字と添え字の一行）が残っていない（記録・年表・子ども・季節の行事・めやす・交際費ほか）", !R2.old.length, R2.old.join(" "));
  t.check("A2：ふつうの長さの題（9字まで）は2行に折れない", !R2.wrap.length, R2.wrap.join(" "));
  t.check("A2：副の行にカードの説明を出さない", !R2.say.length, R2.say.join(" "));
  t.check("A2：畳み（もっと先・季節の手続きなど）は件数つきの灰の字", !!R2.fold && /\d+件$/.test(R2.fold[0]) && R2.fold[1], JSON.stringify(R2.fold));
});

/* A3：束ねる：同じ人・同じ日は一行、家族向けのカードは家族で一行。盤は色の点と件数、準備開始は盤に出さない。記録は増えない（AUDIT A3） */
part("A3", { at: [2026, 12, 12] }, async ({ page, t }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const R3 = await page.evaluate(async () => {
    const L = KN.store.social, S = KN.screens.social, wait = () => window.__quiet(), T = "2026-12-12";
    KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" }, todayLimit: 5 });
    const own = L.add("households", { name: "試験のわが家" }), h = L.add("households", { name: "試験の実家" }), h2 = L.add("households", { name: "試験の妹の家" });
    L.add("people", { displayName: "試験 自分", roles: ["self"], householdId: own.id, birthDate: "1988-05-01" });
    L.add("people", { displayName: "試験 妻", roles: ["spouse"], householdId: own.id, birthDate: "1989-02-03" });
    L.add("people", { displayName: "試験 娘", roles: ["child"], householdId: own.id, birthDate: "2023-01-10", sex: "female" });
    L.add("people", { displayName: "試験 息子", roles: ["child"], householdId: own.id, birthDate: "2025-03-10", sex: "male" });
    const fa = L.add("people", { displayName: "試験 父", roles: ["parent"], householdId: h.id, birthDate: "1956-12-12" });
    L.add("people", { displayName: "試験 姪", householdId: h2.id, birthDate: "2020-02-01", sex: "female" });
    const shelves = JSON.stringify(L.shelves().map((k) => L.list(k, { all: true }).length));
    KN.app.showScreen("social"); S.toFace("home"); await wait();
    const rowsOf = (sel) => [...document.querySelectorAll(sel)].map((r) => ({ date: r.dataset.date || (r.closest(".sc-dayg") || {}).dataset?.date, key: r.dataset.key || "", n: r.dataset.n,
      t: (r.querySelector(".sc-row-text") || {}).textContent?.trim(), sub: (r.querySelector(".sc-tag") || {}).textContent?.trim() || "" }));
    /* 同じ日・同じ人（鍵の二つめ「p:…」）の行が二つ以上ある所 */
    const dup = (rows) => { const c = new Map(); rows.forEach((r) => { const p = r.key.split("|")[1]; if (/^p:/.test(p || "")) c.set(r.date + p, (c.get(r.date + p) || 0) + 1); }); return [...c].filter(([, n]) => n > 1).map(([k]) => k); };
    const o = {}; document.querySelectorAll("#screen-social .sc-plans details").forEach((x) => { x.open = true; }); await wait();
    o.list = rowsOf("#screen-social .sc-plans .sc-row"); o.quiet = rowsOf("#screen-social .sc-quiet .sc-row");
    const fr = [...document.querySelectorAll("#screen-social .sc-plans .sc-row")].find((r) => /試験 父/.test(r.textContent));
    fr && fr.querySelector(".sc-row-hit").click(); await wait(400);
    const sh = document.querySelector(".sheet:has(.sc-plan)");
    o.sheet = sh ? { t: sh.querySelector(".hero-title").textContent.trim(), rows: [...sh.querySelectorAll(".sc-row")].map((r) => r.querySelector(".sc-row-text").textContent.trim() + (r.querySelector(".check") ? "+丸" : "")) } : null;
    document.querySelector(".sheet .js-close")?.click(); await wait(500);
    document.querySelector("#screen-social .sc-plans .js-mode").click(); await wait();
    const cell = (k) => document.querySelector(`#screen-social .sc-month .cal-day[data-day="${k}"]:not(.is-out)`);
    const pins = (k) => { const c = cell(k); return c ? [...c.querySelectorAll(".cal-name")].map((e) => e.textContent) : null; };
    o.dec = { today: pins(T), prep: pins("2026-12-20"), label: cell(T).getAttribute("aria-label") };
    const dayRows = async (m, k) => { const ttl = () => document.querySelector("#screen-social .sc-cal-title").textContent.trim();
      for (let i = 0; i < 5 && ttl() !== m; i++) { document.querySelector("#screen-social .sc-cal-nav .js-next").click(); await wait(); }
      cell(k).click(); await wait(); return rowsOf("#screen-social .sc-cal .sc-row"); };
    o.nisa = await dayRows("2027年1月", "2027-01-01");
    o.jan = { nisa: pins("2027-01-01"), prep: pins("2027-01-11") };
    o.hina = await dayRows("2027年3月", "2027-03-03");
    o.card = (() => { const c = KN.socialDaily.card(); return c ? [...c.querySelectorAll(".sd-row")].map((r) => r.querySelector(".sd-t").textContent.trim() + "|" + (r.querySelector(".sd-tag") || {}).textContent + (r.querySelector(".js-done") ? "+済" : "")) : []; })();
    o.week = (KN.socialDaily.marks(T, T).get(T) || []).map((m) => m.title + (m.b.items.length > 1 ? `×${m.b.items.length}` : ""));
    document.querySelector("#screen-social .sc-plans .js-mode").click(); await wait();
    S.openPerson(fa.id); await wait(); o.person = rowsOf('#screen-social .sc-part[aria-label="今後の予定"] .sc-row').filter((r) => r.date === T);
    o.dup = dup(o.list);
    o.after = JSON.stringify(L.shelves().map((k) => L.list(k, { all: true }).length)) === shelves;
    return o;
  });
  const fa3 = (rows) => rows.filter((r) => r.date === "2026-12-12" && /試験 父/.test(r.t + r.sub));
  t.check("A3：同じ人・同じ日は一行（「試験 父 70歳」・副に 誕生日・古希）",
    fa3(R3.list).length === 1 && fa3(R3.list)[0].t === "試験 父 70歳" && fa3(R3.list)[0].sub === "誕生日・古希" && +fa3(R3.list)[0].n >= 2, JSON.stringify(R3.list));
  const nisa = R3.nisa.filter((r) => /こどもNISA/.test(r.t)), hina = R3.hina.filter((r) => /^ひな祭り/.test(r.t));
  t.check("A3：こどもNISA・ひな祭りは家族で一行（カレンダーのその日。副に子・家の名）",
    fa3(R3.list).length === 1 && nisa.length === 1 && /試験 娘/.test(nisa[0].sub) && /試験 息子/.test(nisa[0].sub) && hina.length === 1 && /試験のわが家/.test(hina[0].sub) && /試験の妹の家/.test(hina[0].sub),
    JSON.stringify([fa3(R3.list), nisa, hina]));
  t.check("A3（8節）：同じ人・同じ日の行は一つ", !R3.dup.length && R3.list.length > 5, R3.dup.join(" "));
  t.check("A3 束の紙：頭に束の題、人の行と一件ずつの行（誕生日・長寿祝い）に済ませる丸",
    !!R3.sheet && R3.sheet.t === "試験 父 70歳" && R3.sheet.rows.length === 3 && R3.sheet.rows.filter((x) => x.endsWith("+丸")).length === 2 && R3.sheet.rows.some((x) => /^長寿祝い/.test(x)), JSON.stringify(R3.sheet));
  t.check("A3 盤：束の題で一つ、二つの日は一行ずつ、準備開始だけの日は何も出さない",
    R3.dec.today && R3.dec.today.join() === "試験 父 70歳" && /試験 父 70歳/.test(R3.dec.label) && R3.dec.prep && R3.dec.prep.length === 0
    && R3.jan.nisa && R3.jan.nisa.length === 2 && R3.jan.nisa.some((x) => /こどもNISA/.test(x)) && R3.jan.prep && R3.jan.prep.length === 0, JSON.stringify([R3.dec, R3.jan]));
  t.check("A3 daily：札も重ねも父の70歳は一行（札は準備の行が言う・重ねは束）",
    R3.card.filter((x) => /試験 父/.test(x)).length === 1 && R3.card.includes("お祝いを伝える|誕生日（70歳）・試験 父") && R3.week.filter((x) => /試験 父/.test(x)).length === 1 && R3.week.includes("試験 父 70歳×2"),
    JSON.stringify([R3.card, R3.week]));
  t.check("A3 人の頁：同じ束（誕生日・古希 の一行）",
    R3.person.length === 1 && R3.person[0].t === "誕生日・古希", JSON.stringify(R3.person));
  t.check("A3：束ねても記録は増えない（写さず引く）", R3.after);
});

/* A4：つなぐ：その年の「あげた／渡す物」があれば提案は済（棚に書かない）・帰省の要約（AUDIT A4） */
part("A4", { at: [2026, 12, 5] }, async ({ page, t }) => {
  const R4 = await page.evaluate(async () => {
    const L = KN.store.social, S = KN.screens.social, R = KN.socialRules, wait = () => window.__quiet(), T = "2026-12-05";
    KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" }, todayLimit: 9 });
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    const h = L.add("households", { name: "試験の関東の家", region: "関東", flags: { sendsOseibo: true } });
    const pa = L.add("people", { displayName: "試験の相手", householdId: h.id });
    const st = () => { const x = R.suggestionsOf(S.ruleCtx(), T, { all: true, horizon: 400 }).filter((s) => s.cardId === "annual.oseibo" && s.householdId === h.id);
      return x.map((s) => s.date.slice(0, 4) + ":" + s.status).join(","); };
    const prep = async () => { S.toFace("home"); await wait(); return [...document.querySelectorAll("#screen-social .sc-todo .sc-row")].map((r) => r.textContent.replace(/\s+/g, "")); };
    KN.app.showScreen("social");
    const o = { before: st(), prepBefore: (await prep()).some((x) => /お歳暮/.test(x)) };
    const n0 = L.list("suggestions", { all: true }).length;
    const g = L.add("gifts", { direction: "given", item: "試験の品", occasion: "お歳暮", householdId: h.id, date: T });
    o.given = st(); o.prepGiven = (await prep()).some((x) => /お歳暮/.test(x)); o.wrote = L.list("suggestions", { all: true }).length - n0;
    L.remove("gifts", g.id); o.removed = st();
    const g2 = L.add("gifts", { direction: "planned", item: "試験の品", occasion: "お歳暮", personIds: [pa.id], date: null }); o.planned = st(); L.remove("gifts", g2.id);
    const g3 = L.add("gifts", { direction: "given", item: "試験の品", occasion: "お歳暮", householdId: h.id, date: "2025-12-05" }); o.lastYear = st(); L.remove("gifts", g3.id);
    const g4 = L.add("gifts", { direction: "received", item: "試験の品", occasion: "お歳暮", householdId: h.id, date: T }); o.received = st(); L.remove("gifts", g4.id);
    /* 帰省の要約 */
    L.add("trips", { name: "試験の旅", start: "2026-12-28", fare: 20000, souvenirs: [{ personId: pa.id, item: "試験の土産" }] });
    S.toFace("home"); await wait(); document.querySelectorAll("#screen-social .sc-home details").forEach((x) => { x.open = true; }); await wait();
    const tr = [...document.querySelectorAll("#screen-social .sc-row")].find((r) => /年末年始の帰省/.test(r.textContent));
    o.trip = tr ? (tr.querySelector(".sc-tag") || {}).textContent : "";
    return o;
  });
  t.check("A4 B4：その年の「あげた」で提案は済・やること から消え、棚に書かない", R4.before.startsWith("2026:open") && R4.prepBefore
    && R4.given.startsWith("2026:done") && !R4.prepGiven && R4.wrote === 0, JSON.stringify(R4));
  t.check("A4 B4：贈り物を消せば戻る・日の無い予定（家の人あて）も済・去年の分ともらった物は効かない・来年は開いたまま",
    R4.removed.startsWith("2026:open") && R4.planned.startsWith("2026:done") && R4.lastYear.startsWith("2026:open") && R4.received.startsWith("2026:open")
    && /2027:open/.test(R4.given), JSON.stringify([R4.removed, R4.planned, R4.lastYear, R4.received, R4.given]));
  t.check("A4 帰省：帰省と読めない旅は札を残し、その行の副に旅の要約", /お土産1/.test(R4.trip) && /¥20,000/.test(R4.trip), R4.trip);

  /* ---- 帰省と札と人を一つに（AUDIT 9 の段4） ---- */
  const H = await page.evaluate(async () => {
    const L = KN.store.social, S = KN.screens.social, R = KN.socialRules, T = KN.socialTies, wait = () => window.__quiet(), t = "2026-12-05", C = "annual.kisei-nenmatsu", o = {};
    const keys = () => R.suggestionsOf(S.ruleCtx(), t, { all: true, horizon: 400 }).filter((s) => s.cardId === C).map((s) => s.key.split("|")[2]).join();
    const of = (x) => (T.homeOf({ name: "", ...x }) || { key: "" }).key.split("|").filter((k) => k !== "self").join(":").replace("annual.kisei-", "");
    const h = L.add("households", { name: "試験の実家" }), pa = L.add("people", { displayName: "試験の父", householdId: h.id, keepInTouchDays: 30, lastContact: "2026-08-01" });
    o.of = [of({ start: "2027-01-02", householdId: h.id }), of({ start: "2027-08-11", end: "2027-08-15", name: "お盆" }), of({ start: "2027-05-01", householdId: h.id }), of({ start: "2026-12-30", name: "年末年始の旅行" }),
      of({ start: "2026-11-20", end: "2027-02-20", name: "里帰り" })].join();
    const asks = () => R.suggestionsOf(S.ruleCtx(), t).filter((s) => s.cardId === KN.socialView.KEEP && s.personId === pa.id && s.startDate <= t).length, meet = () => { const m = T.meetOf(L.get("people", pa.id), L.list("interactions"), t, L.list("trips")); return `${m.last}|${m.next}`; };
    o.ask0 = asks() + meet();
    const old = L.add("trips", { name: "試験の秋の帰省", start: "2026-11-28", end: "2026-12-01", householdId: h.id });
    o.ask1 = asks() + meet();
    o.k0 = keys(); const n = L.list("suggestions", { all: true }).length;
    const tr = L.add("trips", { name: "試験の年末", start: "2026-12-30", end: "2027-01-03", householdId: h.id });
    o.k1 = keys(); L.remove("trips", tr.id); o.k2 = keys(); L.restore("trips", tr.id); o.wrote = L.list("suggestions", { all: true }).length - n; o.meet = meet();
    S.toFace("home"); await wait(); document.querySelectorAll("#screen-social .sc-home details").forEach((x) => { x.open = true; }); await wait();
    const rows = [...document.querySelectorAll("#screen-social .sc-row")].map((r) => r.textContent.replace(/\s+/g, ""));
    o.rows = [rows.filter((x) => /年末年始の帰省/.test(x)).length, rows.filter((x) => /試験の年末/.test(x)).length].join();
    S.openPerson(pa.id); await wait();
    const at = (q) => [...document.querySelectorAll(`#screen-social .sc-person ${q} .sc-row`)].map((r) => r.textContent.replace(/\s+/g, "")).join("／");
    o.page = [/試験の年末/.test(at(".sc-ahead")), /試験の秋の帰省/.test(at(".sc-mylog"))].join();
    L.add("interactions", { summary: "試験の新年会", date: "2027-01-02", time: "11:00", personIds: [pa.id], planned: true }); L.add("interactions", { summary: "試験の別の会", date: "2027-01-05", personIds: [pa.id], planned: true });
    o.id = tr.id; o.old = old.id;
    return o;
  });
  t.check("帰省の札：行き先の家か名前で帰省と読み、前後14日に掛かるものだけ（年明けの帰省は前の年の札・長い里帰りも。旅行と ほかの季節は別）", H.of === "nenmatsu:2026,bon:2027,,,nenmatsu:2026", H.of);
  t.check("帰省を入れたら「年末年始の帰省」の札は帰省の一行に（来年の札は残る・棚に書かない・帰省を消せば戻る）", H.k0 === "2026,2027" && H.k1 === "2027" && H.k2 === "2026,2027" && H.wrote === 0 && H.rows === "0,1", JSON.stringify([H.k0, H.k1, H.k2, H.wrote, H.rows]));
  t.check("泊まった先の人に「連絡」が出ない。前回は帰りの日・次回は出発の日", H.ask0 === "12026-08-01|null" && H.ask1 === "02026-12-01|null" && H.meet === "2026-12-01|2026-12-30", JSON.stringify([H.ask0, H.ask1, H.meet]));
  t.check("行き先の人の頁に、これからの帰省も済んだ帰省も出る", H.page === "true,true", H.page);

  const form = () => page.evaluate(() => { const f = document.querySelector(".sc-trip-form"), tx = (e) => (e ? e.textContent.replace(/\s+/g, "") : ""); return { labels: [...f.querySelectorAll(":scope > .field:not([hidden]) > .field-label, :scope > details > summary")].map(tx).join(),
    meets: [...f.querySelectorAll(".js-meets .sc-row-hit")].map(tx).join("／"), steps: [...f.querySelectorAll(".js-steps .sc-prep-row")].map((r) => `${tx(r.querySelector(".sc-row-when"))}${r.classList.contains("is-done") ? "済" : ""}`).join("／") }; });
  const books = () => page.evaluate(() => KN.store.social.list("playbooks").map((r) => [r.key, r.owner || "", r.memo || "", r.steps.filter((x) => x.done && x.done["annual.kisei-nenmatsu|self|2026"]).length].join()).join("／"));
  await page.evaluate((id) => KN.socialTies.tripSheet(id), H.id); await calm(page);
  const f0 = await form(), edge = await page.evaluate(() => { const R = (e) => Math.round(e.getBoundingClientRect().right), s = [...document.querySelectorAll(".sheet.is-open")].pop(); return [...s.querySelectorAll(".js-steps, .js-steps .sc-prep-row, .js-meets")].map((e) => R(s) - R(e)).filter(Boolean); });
  t.check("帰省の紙：欄と準備の行の罫は、紙の右の端まで", edge.length === 0, edge.join());
  t.check("帰省の紙：会う予定（その間の会だけ）・お年玉・札の担当と準備とメモ。準備の日は出発から数え、過ぎた日は言わない", f0.labels === "名前,行き先,会う予定,お年玉,担当,準備,メモ,予約・持ち物,お土産" && /^試験の新年会.*11:00/.test(f0.meets) && !/別の会/.test(f0.meets) && f0.steps === "自分／12/16まで・妻／12/27まで・二人" && (await books()) === "", JSON.stringify(f0));
  await page.click(".js-steps .sc-prep-row:nth-child(1) .check"); await calm(page);
  await page.click(".js-meets .js-add"); await calm(page);
  const day = await page.evaluate(() => document.querySelector(".sc-meet .js-date").value);
  await page.fill(".sc-meet .js-sum", "試験の墓参り"); await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(".js-ok").click()); await calm(page);
  const f1 = await form(), k1 = await books();
  t.check("帰省の紙：準備の丸は札と同じ一件に・＋追加した会は紙に戻って出る", day === "2026-12-30" && /試験の墓参り.*／試験の新年会/.test(f1.meets) && f1.steps.startsWith("自分済") && k1 === "annual.kisei-nenmatsu|self,,,1", JSON.stringify([day, f1, k1]));
  await page.click(".js-home .js-own .chip:nth-child(3)"); await page.fill(".js-home .js-note", "試験の覚え"); const k2 = await books();
  await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(".js-ok").click()); await calm(page);
  const k3 = await books(); await press(page, "元に戻す"); const k4 = await books();
  t.check("帰省の紙の担当とメモ：保存で札の一件に・元に戻すで前のまま（準備の丸は残る）", k2 === k1 && k3 === "annual.kisei-nenmatsu|self,both,試験の覚え,1" && k4 === k1, JSON.stringify([k2, k3, k4]));
  const past = await page.evaluate(async (id) => { KN.socialTies.tripSheet(id); await window.__quiet(); const f = document.querySelector(".sc-trip-form"); return [f.querySelector(".js-meets").getAttribute("aria-label"), ...[...f.querySelectorAll(".js-home")].map((e) => e.hidden)].join(); }, H.old);
  t.check("札の無い季節の帰省には、担当・準備・メモを出さない。済んだ帰省は「会った」", past === "会った,true,true,true", past);
});

/* A5：動き・戻る・＋・組み直しても開いたまま（AUDIT A5・B9） */
part("A5", { at: [2026, 12, 5], motion: true }, async ({ page, t }) => {
  const R5 = await page.evaluate(async () => {
    const L = KN.store.social, S = KN.screens.social, wait = () => window.__quiet(), T = "2026-12-05";
    KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" }, todayLimit: 2 });
    const me = L.add("people", { displayName: "試験の自分", roles: ["self"] });
    L.add("people", { displayName: "試験の妻", roles: ["spouse"] });
    L.add("people", { displayName: "試験の子", roles: ["child"], birthDate: "2020-04-01" });
    for (let i = 1; i <= 8; i++) L.add("suggestions", { title: `試験の用事${i}`, status: "open", source: "manual", owner: "self", startDate: "2026-12-01", dueDate: "2027-03-10" });
    L.add("gifts", { direction: "given", item: "試験の品", occasion: "お歳暮", personIds: [me.id], date: T });
    KN.app.showScreen("social"); S.toFace("people"); S.toFace("home"); await wait();
    const o = {}, more = () => document.querySelector("#screen-social .sc-todo details.sc-more"), n = (q) => document.querySelectorAll(q).length;
    /* B9：開いた「ほか◯件」の中の丸を押しても開いたまま */
    more().querySelector("summary").click(); await wait(); o.n0 = more().querySelector("summary").textContent;
    const dot9 = more().querySelector(".check"); dot9.click();
    /* 済ませる丸は --m-check のあとに済にする（social-face.js の dot）。押した丸が描き直しで外れるまで（600コマまで）。 */
    for (let f = 0; dot9.isConnected && f < 600; f++) await new Promise((r) => requestAnimationFrame(r));
    await wait();
    o.more = more() ? [more().open, more().querySelector("summary").textContent] : null;
    /* B9：絞り込みの紙は、開いているあいだに記録が変わっても（面が組み直されても）、選べば いまの面が絞れる */
    L.add("gifts", { direction: "received", item: "試験の品0", occasion: "誕生日", personIds: [me.id], date: "2026-11-01" });
    S.toFace("log"); await wait();
    document.querySelector("#screen-social .sc-filter-btn").click(); await wait();
    L.add("gifts", { direction: "received", item: "試験の品2", occasion: "お歳暮", personIds: [me.id], date: T }); await wait();
    document.querySelector('.sheet .sc-filter .sc-occ[data-id="お歳暮"]').click(); await wait();
    o.filter = [n(".sheet .sc-filter"), [...document.querySelectorAll("#screen-social .sc-sheet:not(.sc-ghost) .sc-log .sc-row-text")].map((e) => e.textContent).sort().join()];
    document.querySelector(".sheet .js-ok").click(); await new Promise((r) => setTimeout(r, 400)); document.querySelector("#screen-social .sc-on .chip").click(); await wait();
    /* B9：さがす欄に打っている最中に記録が変わっても、欄・字・カーソルはそのまま */
    S.toFace("people"); await wait();
    document.querySelector("#head .js-search-btn").click();
    const f = document.querySelector("#screen-social .js-search");
    f.focus(); f.value = "試験"; f.dispatchEvent(new Event("input", { bubbles: true })); f.setSelectionRange(1, 1);
    L.add("people", { displayName: "試験の新しい人" }); await wait();
    const a = document.activeElement;
    o.find = a && a.matches("#screen-social .js-search") ? [a.value, a.selectionStart, a === f] : null;
    a.value = ""; a.dispatchEvent(new Event("input", { bubbles: true })); a.blur(); await wait();
    /* 動き：横へ（札）は写しなし、一段深く入る・戻るときだけ前の紙の写しが動きのあいだ居る */
    S.toFace("home"); o.lateral = n("#screen-social .sc-ghost"); await wait(500);
    S.toFace("more"); await wait(500); S.toFace("agenda");
    o.deep = [n("#screen-social .sc-ghost"), n("#screen-social .sc-ghost[inert][aria-hidden=true]")]; await wait(600);
    o.deepEnd = n("#screen-social .sc-ghost"); o.sheets = n("#screen-social .js-body > .sc-sheet");
    /* ＋は下の帯の一本だけ：リストの頁はその物、ほかの面は同じ一枚 */
    o.fab = {}; o.inPage = {};
    for (const id of ["home", "log", "people", "lists", "ideas", "agenda", "decided", "info", "rates", "kids", "spots"]) {
      S.toFace(id); await wait(450);
      o.fab[id] = document.querySelector("#dock .js-new").getAttribute("aria-label");
      o.inPage[id] = document.querySelectorAll("#screen-social .sc-sheet .add-fab").length;
    }
    S.toFace("kids"); await wait(450);
    document.querySelector("#dock .js-new").click(); await wait(400);
    o.kidAdds = [...document.querySelectorAll(".sheet.is-open .act-label")].map((x) => x.textContent.trim());
    document.querySelector(".sheet.is-open .js-close")?.click(); await wait(400);
    /* 左端から引く用意：人の頁（家族・人から） */
    S.toFace("people"); await wait(450); S.openPerson(me.id); await wait(500);
    o.person = S.face();
    return o;
  });
  /* 少し引くはゆっくり（払いの速さにしない）、深く引くはそのまま。 */
  const edge5 = async (to) => {
    await page.mouse.move(4, 420); await page.mouse.down();
    for (let x = 10; x <= to; x += 10) { await page.mouse.move(x, 420); if (to < 100) await page.waitForTimeout(60); }
    await page.mouse.up(); await calm(page);
    return page.evaluate(() => [KN.screens.social.face(), document.querySelectorAll("#screen-social .sc-ghost").length]);
  };
  const short = await edge5(40), long = await edge5(300);
  t.check("A5 B9：「ほか◯件」を開いて丸を押しても開いたまま（件数は減る）", R5.n0 === "ほか3件" && R5.more && R5.more[0] === true && R5.more[1] === "ほか2件", JSON.stringify([R5.n0, R5.more]));
  t.check("A5 B9：絞り込みの紙は記録が変わっても開いたまま、選べば いまの面が絞れる", R5.filter.join() === "1,試験の品,試験の品2", JSON.stringify(R5.filter));
  t.check("A5 B9：さがす窓は記録が変わっても、字とカーソルを持ったまま", !!R5.find && R5.find[0] === "試験" && R5.find[1] === 1 && R5.find[2], JSON.stringify(R5.find));
  t.check("A5 動き：札で横へは写しなし・一段深く入るときだけ押せない写しが居て、終われば一枚", R5.lateral === 0 && R5.deep.join() === "1,1" && R5.deepEnd === 0 && R5.sheets === 1,
    JSON.stringify([R5.lateral, R5.deep, R5.deepEnd, R5.sheets]));
  t.check("A5 ＋：頁の中の＋は無い", Object.values(R5.inPage).every((x) => x === 0), JSON.stringify(R5.inPage));
  t.check("A5 ＋：下の帯の＋の名。リストの頁はその物、ほかの面は「追加」（どの面でも同じ一枚）",
    Object.entries(R5.fab).map((x) => x.join(":")).join() === "home:追加,log:追加,people:追加,lists:リストを追加,ideas:贈り物を追加,agenda:相談したいことを追加,decided:決めたことを追加,info:連絡先と置き場所を追加,rates:金額の目安を追加,kids:追加,spots:行きたい所を追加"
    && R5.kidAdds.join() === "先生・友だち,ことば,もらった物,ほしい物,AI の返事を貼る", JSON.stringify([R5.fab, R5.kidAdds]));
  t.check("A5 戻る：人の頁は左端から少し引いても戻らず、深く引くと「人」へ（写しは残らない）",
    R5.person === "person" && short.join() === "person,0" && long.join() === "people,0", JSON.stringify([R5.person, short, long]));
});

/* A6：亡くなった人は一覧と検索に出さない（AUDIT 7節6） */
part("A6", { at: [2026, 12, 8] }, async ({ page, t }) => {
    const r6 = await page.evaluate(async () => {
      const L = KN.store.social; KN.store.reset();
      const h = L.add("households", { name: "試験の実家", owner: "both" });
      L.add("people", { displayName: "試験の自分", roles: ["self"], householdId: h.id });
      L.add("people", { displayName: "試験の故人", householdId: h.id, deathDate: "2020-03-04" });
      L.add("people", { displayName: "試験の存命", householdId: h.id });
      KN.app.showScreen("social"); KN.screens.social.toFace("people"); await window.__quiet();
      const txt = () => document.querySelector("#screen-social").textContent;
      const list = txt();
      const f = document.querySelector("#screen-social .js-search"); f.value = "故人"; f.dispatchEvent(new Event("input", { bubbles: true })); await new Promise((r) => setTimeout(r, 400));
      return { list: list.includes("試験の故人"), alive: list.includes("試験の存命"), found: txt().includes("試験の故人") };
    });
    t.check("A6 亡くなった人：「人」の一覧と検索に出ない（生きている人は出る）", !r6.list && r6.alive && !r6.found, JSON.stringify(r6));
});

/* 年が明けてから付ける年賀状（greetYear）：1月に付けた印は前の暮れのぶんで、次の暮れの年賀状を済にしない */
part("年明け", { at: [2027, 1, 3] }, async ({ page, t }) => {
  await page.evaluate(() => { const L = KN.store.social; KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
    L.add("households", { name: "年賀の家", flags: { sendsNengajo: true } }); KN.app.showScreen("social"); KN.screens.social.toFace("greet"); });
  await calm(page);
  const head = await page.textContent("#screen-social .sc-cal-title");
  for (const id of ["nengajoReceived", "nengajoSent"]) { await page.click(`#screen-social .sc-greet-row .chip[data-id=${id}]`); await calm(page); }
  const o = await page.evaluate(() => { const L = KN.store.social, h = L.list("households")[0];
    return { g: h.greetings.map((g) => [g.year, g.nengajoSent, g.nengajoReceived].join()), ys: ["2026-12-08", "2027-06-30", "2027-07-01"].map((d) => KN.social.greetYear(d)).join(),
      next: KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), "2027-12-10").filter((s) => s.cardId === "annual.nengajo" && s.status !== "done").length }; });
  t.check("1月に開くと、届いたばかりの年（2027年の年賀状）。付けた印は前の暮れの欄へ、次の暮れの年賀状はまた出る",
    head.trim() === "2027年の年賀状" && o.g.join("|") === "2026,true,true" && o.ys === "2026,2026,2027" && o.next === 1, JSON.stringify([head, o]));
  /* 済んだことの日は、年を書かずに先の日になるなら去年（screen.md「年の無い日」）。 */
  await page.evaluate(() => { KN.store.social.add("people", { displayName: "試験の子", roles: ["child"], birthDate: "2025-06-01" }); });
  await goFace(page, "kids");
  await page.click("#dock .js-new"); await calm(page);
  await page.click('.sheet.is-open .act-row:has-text("ことば")'); await calm(page);
  await page.fill(".sc-word .js-text", "わんわん"); await page.fill(".sc-word .js-date", "12/24"); await page.click(".js-ok:visible"); await calm(page);
  const wy = await page.evaluate(() => KN.store.social.list("words").map((w) => w.date).join());
  t.check("年明けに「12/24」と書いた子どものことばは、去年の12月24日", wy === "2026-12-24", wy);
});

/* さがす（screen.md「さがす」）：上の帯の虫めがねから、入れたものを一度に */
part("検索", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => {
    const L = KN.store.social; KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } }); KN.tour.mark && KN.tour.mark("social");
    const h = L.add("households", { name: "試験の家" }), g = L.add("households", { name: "みかん畑の家" });
    L.add("people", { displayName: "試験の自分", roles: ["self"], householdId: h.id });
    const a = L.add("people", { displayName: "試験花子", kana: "しけんはなこ", aliases: ["はなちゃんママ"], householdId: h.id, memo: "みかんの皮でかぶれる" });
    L.add("people", { displayName: "試験の故人", householdId: h.id, deathDate: "2020-03-04", memo: "みかん" });
    L.add("gifts", { direction: "received", item: "みかん一箱", occasion: "お歳暮", personIds: [a.id], date: "2025-12-10" });
    L.add("gifts", { direction: "given", item: "茶碗", occasion: "お祝い", personIds: [a.id], date: "2025-06-10" });
    L.add("gifts", { direction: "idea", item: "みかんの苗", personIds: [a.id] });
    L.add("interactions", { date: "2026-12-20", summary: "みかん狩り", personIds: [a.id], planned: true });
    L.add("interactions", { date: "2026-11-02", place: "みかん山", personIds: [a.id] });
    L.add("suggestions", { title: "みかんを注文", source: "manual", dueDate: "2026-12-15" });
    L.add("suggestions", { title: "みかんを片づけた", source: "manual", status: "done" });
    L.add("lists", { list: "買って帰る物", text: "みかんジャム" });
    L.add("info", { kind: "other", label: "金庫", value: "みかん箱の下" });
    L.add("inbox", { text: "みかんの木の話" });
    KN.app.showScreen("social"); KN.screens.social.toFace("home");
  });
  await calm(page);
  /* social の組の全部（日|題|副）。その場に出るのは頭の5行。 */
  const hitsOf = (w) => page.evaluate((w) => KN.socialFind.hits(w).flatMap((g) => g.list.map((x) => `${g.label}:${x.day || ""}|${x.title}|${x.sub}`)), w);
  const found = () => page.evaluate(() => { const g = document.querySelector('#screen-social .sc-sheet:not(.sc-ghost) .sa-group[data-place="social"]'), q = (r, c) => (r.querySelector(c) || { textContent: "" }).textContent.trim();
    return g ? [q(g, ".sa-head b"), ...[...g.querySelectorAll(".sa-row")].map((r) => `${q(r, ".sc-dblock b")}|${q(r, ".sa-title")}|${q(r, ".sa-sub")}`)] : []; });
  const win = () => page.evaluate(() => { const w = document.querySelector("#screen-social .js-search-wrap"); return [w.hidden, w.querySelector(".js-search").value, KN.screens.social.face()].join("|"); });
  await page.click("#head .js-search-btn");
  t.check("虫めがねで窓が開いて、そのまま打てる", await page.evaluate(() => document.activeElement.matches("#screen-social .js-search") && !document.activeElement.closest(".js-search-wrap").hidden));
  await seek(page, "ミカン");
  const h1 = await hitsOf("ミカン"), a1 = await found();
  t.check("一度に：人（書いた字）・家・やること・これから・記録・リスト・メモ。かなの違いも拾い、亡くなった人・済んだ用事は出ない", h1.join("/") === ["人物:|試験花子|みかんの皮でかぶれる", "家:|みかん畑の家|", "やること:2026-12-15|みかんを注文|", "今後の予定:2026-12-20|みかん狩り|試験花子",
    "記録:2026-11-02|試験花子と会った|みかん山", "記録:2025-12-10|みかん一箱|もらった・試験花子・お歳暮", "リスト・メモ:|みかんの苗|ほしい物・試験花子", "リスト・メモ:|みかんジャム|買って帰る物", "リスト・メモ:|金庫|連絡先と置き場所", "リスト・メモ:|みかんの木の話|メモ"].join("/"), h1.join("/"));
  t.check("面には頭の5行と数。日のある物は左に日、副の無い物は組の名", a1.join("/") === "10/|試験花子|みかんの皮でかぶれる/|みかん畑の家|家/12/15|みかんを注文|やること/12/20|みかん狩り|試験花子/11/2|試験花子と会った|みかん山", a1.join("/"));
  t.check("探すあいだ、面の札は出さない", await page.evaluate(() => document.querySelector("#screen-social .sc-nav").hidden));
  await seek(page, "はなちゃん　お歳暮");
  const a2 = await found();
  t.check("空白で区切ると、ぜんぶ入っているもの（別名でも、その人の記録）", a2.length === 2 && a2[1].includes("|みかん一箱|"), JSON.stringify(a2));
  await page.evaluate(() => { const L = KN.store.social, me = L.list("people").find((p) => p.displayName === "試験の自分"), m = L.add("people", { displayName: "試験和子" }); L.update("people", me.id, { relations: [{ toPersonId: m.id, kind: "parent" }] }); });
  await seek(page, "お母さん");
  const a3 = await found();
  t.check("続柄の言い方でも（性別を入れていない親は お母さん でも お父さん でも）", a3.join("/") === "1/|試験和子|親", JSON.stringify(a3));
  await seek(page, "どこにもない字");
  t.check("無ければ一言", await page.evaluate(() => document.querySelector("#screen-social .sa-in").textContent.trim()) === "見つかりませんでした");
  await seek(page, "みかん");
  await page.click('#screen-social .sa-group[data-place="social"] .sa-hit'); await calm(page);
  const b1 = await win(), crumb = await page.evaluate(() => document.querySelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-crumb").textContent.trim());
  await page.click("#screen-social .sc-sheet:not(.sc-ghost) .js-up"); await calm(page);
  const b2 = await win(), b3 = await found();
  t.check("人を押すと頁へ（窓は閉じる）、‹ で結果に戻る（字もそのまま）", b1 === "true||person" && crumb === "「みかん」" && b2 === "false|みかん|home" && b3.length === 6, JSON.stringify([b1, crumb, b2, b3.length]));
  await page.click('.tab[data-tab="social"]'); await calm(page);
  t.check("席をもう一度で、さがすを終える", (await win()) === "true||home" && !!(await page.$("#screen-social .sc-home")), await win());
  await seek(page, "みかん");
  await page.click('#screen-social .sa-group[data-place="social"] .sa-row:nth-child(5) .sa-hit'); await calm(page);
  t.check("記録を押すと、その紙がその場で開く", (await page.$eval(".sheet.is-open .js-place", (e) => e.value).catch(() => null)) === "みかん山");
  await page.click(".sheet.is-open .js-close"); await calm(page);
  await seek(page, "");
  /* ほかの席から：ぜんぶをさがす */
  const c = await page.evaluate(async () => {
    KN.app.showScreen("todo"); await window.__quiet();
    const g = KN.searchAll.find("みかん", "todo").groups.find((x) => x.id === "social");
    const h = KN.searchAll.open("みかん", "todo", "social"); await window.__quiet();
    const rows = [...document.querySelectorAll('.sa-group[data-place="social"] .sa-row')], text = rows.map((r) => r.textContent.replace(/\s+/g, " ").trim());
    rows[0].querySelector(".sa-hit").click(); await window.__quiet();
    return { n: g && g.count, text, at: [KN.app.activeScreen(), KN.screens.social.face()], open: !!document.querySelector(".sheet.is-open") };
  });
  /* 数が多いとき（30件を越えたら）：その場に束ごとの口、押せばその束から。少ないうちは「ほか◯件」のまま。 */
  const many = await page.evaluate(async () => {
    const L = KN.store.social, who = L.list("people").find((p) => p.displayName === "試験花子").id, q = (s) => [...document.querySelectorAll(s)], few = q("#screen-social .sa-parts").length;
    for (let i = 0; i < 40; i++) L.add("gifts", { direction: "given", item: `みかん ${i}`, personIds: [who], date: `2024-0${1 + (i % 9)}-10` });
    KN.app.showScreen("social"); KN.screens.social.toFace("home"); await window.__quiet();
    return { few };
  });
  await seek(page, "みかん");
  const mouths = await page.$$eval("#screen-social .sc-sheet:not(.sc-ghost) .sa-parts [data-part]", (bs) => bs.map((b) => b.textContent));
  await page.click('#screen-social .sc-sheet:not(.sc-ghost) .sa-parts [data-part="記録"]'); await calm(page); await page.waitForTimeout(300);
  const split = () => page.evaluate(() => { const s = document.querySelector(".sheet.is-open .sheet-body"), h = [...s.querySelectorAll(".sa-part")], x = h.find((e) => e.dataset.part === "記録"), rows = x.nextElementSibling, b = rows.nextElementSibling;
    return { heads: h.map((e) => e.textContent).join("/"), top: Math.round(x.getBoundingClientRect().top - s.getBoundingClientRect().top), n: rows.children.length, more: b && b.matches(".sa-more") ? b.textContent.trim() : "" }; });
  const sp0 = await split(); await page.click('.sheet.is-open .sa-part[data-part="記録"] + .sa-rows + .sa-more'); await calm(page); const sp1 = await split();
  await page.click(".sheet.is-open .js-close"); await calm(page); await seek(page, "");
  t.check("数が多いときは束ごと：その場に「記録 42」の口、押せばその小見出しから10行、残りは30行ずつ", many.few === 0 && mouths.join("/") === "人物1/家1/やること1/今後の予定1/記録42/リスト・メモ4" && sp0.heads === mouths.join("/") && sp0.top >= 0 && sp0.top < 120 && sp0.n === 10 && sp0.more === "ほか 32件" && sp1.n === 40 && sp1.more === "ほか 2件", JSON.stringify([many, mouths, sp0, sp1]));
  t.check("ぜんぶをさがすにも出て、人の行で social のその人へ（金庫の中身は出さない）", c.n === 10 && c.text.some((x) => /12\/10.*みかん一箱.*試験花子/.test(x)) && !c.text.join().includes("箱の下") && c.at.join() === "social,person" && !c.open, JSON.stringify(c));
});

/* 道：戻る先は来た道（screen.md「道」） */
part("道", { at: [2026, 12, 8] }, async ({ page, t }) => {
    const r7 = await page.evaluate(async () => {
      const L = KN.store.social, S = KN.screens.social, w = () => window.__quiet(), add = (d, n) => KN_add(d, n);
      function KN_add(d, n) { return new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
      KN.store.reset(); L.setSettings({ setup: { doneAt: "2026-01-01T00:00:00.000Z" } });
      const h = L.add("households", { name: "試験の家" }), soon = add(KN.util.todayKey(), 10);
      const a = L.add("people", { displayName: "試験の自分", roles: ["self"], householdId: h.id });
      const b = L.add("people", { displayName: "試験の妻", roles: ["spouse"], householdId: h.id, birthDate: `1991-${soon.slice(5)}` });  // 家の予定（自分の誕生日は提案にならない）
      KN.app.showScreen("social"); S.toFace("people"); await w();
      const cur = () => document.querySelector("#screen-social .sc-sheet:not(.sc-ghost)"), hit = (s) => [...cur().querySelectorAll(".sc-row-hit")].find((x) => x.textContent.includes(s));
      const head = () => { const c = cur(), up = c.querySelector(".sc-page-h .js-up");
        return [S.face(), [...c.querySelectorAll(".sc-trail > :not([hidden]), .sc-page-h > .page-t")].map((e) => e.textContent).join("|"), up ? up.getAttribute("aria-label") : "", document.querySelector('#screen-social .sc-nav [aria-pressed="true"]').dataset.id].join(" "); };
      const o = { err: [], under: {} };
      const step = async (k, fn) => { try { fn(); } catch (e) { o.err.push(k + ":" + e.message); } o.under[k] = [document.querySelectorAll("#screen-social .sc-ghost").length, document.querySelectorAll("#screen-social .sc-ghost.is-under").length].join(); await w(); o[k] = head(); };
      await step("a", () => S.openPerson(a.id, { list: true }));
      await step("h", () => S.openHouse(h.id));
      await step("b", () => S.openPerson(b.id));
      await step("up", () => cur().querySelector(".js-up").click());
      await step("loop", () => S.openPerson(a.id));
      await step("h2", () => S.openHouse(h.id));
      await step("greet", () => hit("家族年表").click());
      await step("greetUp", () => cur().querySelector(".js-up").click());
      await step("greet2", () => hit("家族年表").click());
      await step("crumb", () => cur().querySelector('.sc-crumb[data-i="0"]').click());
      S.openPerson(a.id, { list: true }); await w(); S.openHouse(h.id); await w();
      await step("tab", () => document.querySelector('#screen-social .sc-nav [data-id="people"]').click());
      S.openPerson(a.id, { list: true }); await w();
      o.again = [S.again()]; await w(); o.again.push(S.face(), S.again());
      return o;
    });
    const P = "人物", top = "people   people";
    t.check("道：人→家→家の人で落ちず、頭は来た道（人|その人|家）・‹ は一つ前・札は「人」のまま",
      !r7.err.length && r7.a === `person ${P} ${P}に戻る people` && r7.h === `house ${P}|試験の自分 試験の自分に戻る people`
      && r7.b === `person ${P}|試験の自分|試験の家 試験の家に戻る people` && r7.up === r7.h, JSON.stringify(r7));
    t.check("道：奥へは新しい紙が上（写しは下）・戻るは前の紙が上（写しが上）", r7.under.b === "1,1" && r7.under.up === "1,0", JSON.stringify(r7.under));
    t.check("道：道に居る頁へは積まずにそこまで戻る（人↔家で回らない）", r7.loop === `person ${P} ${P}に戻る people`, r7.loop);
    t.check("道：家の「家族年表」は道に積み、‹ は家へ",
      r7.greet === `chart ${P}|試験の自分|試験の家|家族年表 試験の家に戻る people` && r7.greetUp === r7.h2, JSON.stringify([r7.greet, r7.greetUp]));
    t.check("道：道の名・いまの札・下の帯の social をもう一度で札の頭へ（頭では受けない）",
      r7.crumb === top && r7.tab === top && r7.again.join() === "true,people,false", JSON.stringify([r7.crumb, r7.tab, r7.again]));
});

/* 時刻：作った時刻（UTC の ISO）は手元の日で読む（social.js の giftYear・social-rules.js の localDay） */
/* 同じ人（docs/social/screen.md「同じ人」・data.md「統合」）：どの口から足しても黙って二人にならない・＋の人はキャンセルと元に戻すで消える・統合は印だけ。 */
part("同じ人", { at: [2026, 12, 8] }, async ({ page, t }) => {
  await page.evaluate(() => KN.app.showScreen("social")); await calm(page);
  await page.evaluate(() => { const L = KN.store.social;
    const h0 = L.add("households", { name: "架空の家" }), h1 = L.add("households", { name: "姉の家" });
    const me = L.add("people", { displayName: "架空 太郎", roles: ["self"], householdId: h0.id, birthDate: "1990-05-01", sex: "male" });
    const kid = L.add("people", { displayName: "架空 そら", roles: ["child"], householdId: h0.id, birthDate: "2020-04-10" });
    const sis = L.add("people", { displayName: "姉野 花", householdId: h1.id, sex: "female", relations: [{ toPersonId: me.id, kind: "sibling" }] });
    const neph = L.add("people", { displayName: "姉野 はると", householdId: h1.id, sex: "male", birthMonthDay: "06-01", likes: ["電車"], relations: [{ toPersonId: sis.id, kind: "parent" }] });
    window.ID = { h0: h0.id, h1: h1.id, me: me.id, kid: kid.id, sis: sis.id, neph: neph.id };
    KN.screens.social.toFace("people"); });
  await calm(page);
  const names = () => page.evaluate(() => KN.store.social.list("people").map((p) => p.displayName));
  const count = async (n) => (await names()).filter((x) => x === n).length;
  /* 上に重なった紙（同じ人ですか・＋の紙）だけを見る・押す。 */
  const TOP = ".sheet-backdrop:last-of-type ~ .sheet, .sheet";
  const top = (fn, arg) => page.evaluate(([f, a, sel]) => { const xs = [...document.querySelectorAll(sel)].filter((x) => x.classList.contains("is-open")), el = xs[xs.length - 1]; return el ? new Function("el", "a", `return (${f})(el, a)`)(el, a) : null; }, [String(fn), arg, TOP]);
  const seen = () => top((el) => ({ title: (el.querySelector(".sheet-title") || {}).textContent, rows: [...el.querySelectorAll(".act-label, .sc-cand .sc-row-text")].map((x) => x.textContent.trim()), ok: (el.querySelector(".js-ok") || {}).textContent }));
  const tap = async (sel, text) => { await top((el, [q, w]) => { const b = [...el.querySelectorAll(q)].find((x) => !w || x.textContent.includes(w)); b.click(); }, [sel, text || ""]); await calm(page); };

  /* ---------- ＋の紙：候補・どこの人・問い・取り消し ---------- */
  const giftTo = async (name) => { await page.evaluate(() => KN.screens.social.giftSheet(null, { direction: "given" })); await calm(page); await page.fill(".sheet .js-item", "試験の品");
    await page.click(".sheet .js-who .js-new"); await calm(page); await page.fill(".sheet .js-input", name); await calm(page); };
  const n0 = (await names()).length;
  await giftTo("はると");
  const cand = await seen(), place = await top((el) => [...el.querySelectorAll(".js-place button")].map((b) => [...b.children].filter((x) => x.matches("span:not(.sc-face)")).map((x) => x.textContent).join("") || b.textContent.trim()).join("|"));
  await tap(".sc-cand", "姉野 はると");
  const used = await page.evaluate(() => [...document.querySelectorAll('.sheet .js-who [aria-pressed="true"] > span:not(.sc-face)')].map((b) => b.textContent.trim()).join());
  t.check("＋の紙：候補に居る人（下の名だけでも）、押せばその人を選ぶ（増えない）。どこの人は家・親戚・友人・＋家",
    cand.rows.join() === "姉野 はると" && cand.ok === "新しく追加" && place === "姉の家|架空の家|親戚|友人|家を追加" && used === "はると" && (await names()).length === n0, JSON.stringify({ cand, place, used }));
  await leave(page);

  await giftTo("架空の初子");
  await tap(".js-place button", "親戚");
  await tap(".js-ok");
  const put1 = await count("架空の初子");
  await leave(page);
  const cut1 = await count("架空の初子");
  await giftTo("架空の初子");
  await tap(".js-ok");
  await save(page);
  const kept = await page.evaluate(() => { const p = KN.store.social.list("people").find((x) => x.displayName === "架空の初子"); return [p.tie, KN.store.social.list("gifts").length].join(); });
  await press(page, "元に戻す");
  const cut2 = [await count("架空の初子"), await page.evaluate(() => KN.store.social.list("gifts").length)].join();
  t.check("＋で足した人は、保存せずに閉じれば消え、保存のあとの「元に戻す」でも贈り物と一緒に消える", put1 === 1 && cut1 === 0 && kept === "none,1" && cut2 === "0,0", JSON.stringify({ put1, cut1, kept, cut2 }));

  /* 丸ごと同じ名で「新しく追加」：問い。閉じれば足さない・別の人なら足して、もう訊かない。 */
  await giftTo("姉野はると");
  await tap(".js-ok");
  const q1 = await seen();
  await tap(".js-close");
  const back1 = await seen();
  await tap(".js-ok"); await tap(".act-row", "別の人");
  const two = await page.evaluate(() => KN.store.social.list("people").filter((p) => p.displayName === "姉野はると").map((p) => (p.notSame || []).join() === ID.neph).join());
  await save(page);
  await openAsk(page);
  const ask0 = await page.evaluate(() => document.querySelectorAll("#screen-social .sc-pairs [data-pair]").length);
  await press(page, "元に戻す");
  t.check("＋の紙で同じ名：保存の前に「同じ人ですか？」。閉じれば紙に戻る・「別の人」なら足して人物の頭でも訊かない",
    q1.title === "同じ人ですか？" && q1.rows.join() === "姉野 はると,別の人として追加" && back1.title === "人物を追加" && two === "true" && ask0 === 0 && (await names()).length === n0, JSON.stringify({ q1, back1, two, ask0 }));

  /* ---------- 人・家・友だち・まとめての紙 ---------- */
  await page.evaluate(() => KN.screens.social.personSheet(null)); await calm(page);
  await page.fill(".sheet .js-name", "姉野 はると"); await page.fill(".sheet .js-kana", "あねの はると");
  await page.click(".sheet .js-close"); await calm(page);   // × は保存の合図：問いが出て、「保存できませんでした」は重ねない
  await page.waitForTimeout(150);
  const q2 = await seen();
  await tap(".act-row", "姉野 はると");
  const merged = await page.evaluate(() => { const p = KN.store.social.get("people", ID.neph); return [p.kana, p.birthMonthDay, p.householdId === ID.h1, document.querySelectorAll(".sheet.is-open").length].join(); });
  await press(page, "元に戻す");
  const undone = await page.evaluate(() => !KN.store.social.get("people", ID.neph).kana);
  t.check("人物の紙で同じ名：同じ人を選ぶと、空いていた欄だけその人へ（元に戻せる）。× で閉じても問いは一つ",
    q2.title === "同じ人ですか？" && merged === "あねの はると,06-01,true,0" && undone && (await names()).length === n0, JSON.stringify({ q2, merged, undone }));

  await page.evaluate(() => KN.screens.social.houseSheet(null)); await calm(page);
  await page.fill(".sheet .js-name", "姉の家"); await page.click(".sheet .js-ok"); await calm(page);
  const q3 = await seen();
  await tap(".act-row", "姉の家");
  const hs = await page.evaluate(() => KN.store.social.list("households").map((h) => `${h.name}:${h.owner}`).join());
  t.check("家の紙で同じ名：「同じ家ですか？」、同じ家なら増えない", q3.title === "同じ家ですか？" && hs === "架空の家:both,姉の家:both", JSON.stringify({ q3, hs }));

  await page.evaluate(() => { KN.screens.social.toFace("kids"); }); await calm(page);
  await page.click("#dock .js-new"); await calm(page);
  await page.click('.sheet.is-open .act-row:has-text("先生・友だち")'); await calm(page);
  await page.fill(".sc-circle-form .js-name", "はると"); await page.click('.sc-circle-form .js-kind .chip[data-id="friend"]'); await page.click(".js-ok:visible"); await calm(page);
  const q4 = await seen();
  await tap(".act-row", "姉野 はると");
  const circ = await page.evaluate(() => { const p = KN.store.social.get("people", ID.neph); return [p.displayName, (p.circles || []).map((c) => c.kind + (c.childId === ID.kid)).join(), p.roles.join()].join("|"); });
  await press(page, "元に戻す");
  t.check("子どもの友だちの紙で下の名だけ同じ：訊いて、同じ人ならその人に友だちの印", q4.title === "同じ人ですか？" && circ === "姉野 はると|friendtrue|friend" && (await names()).length === n0, JSON.stringify({ q4, circ }));

  await page.evaluate(() => { KN.screens.social.toFace("people"); KN.socialIo.bulkSheet(); }); await calm(page);
  await page.fill(".sheet .js-names", "姉野 はると、試験の新顔"); await calm(page);
  const bk = async () => `${await page.evaluate(() => [...document.querySelectorAll(".sheet .js-list .sc-row")].map((e) => e.dataset.way).join())}|${await page.textContent(".sheet .js-ok")}`;
  const b1 = await bk();
  await page.click(".sheet .js-list .js-other");
  const b2 = await bk();
  await page.click(".sheet .js-list .js-other"); await page.click(".sheet .js-ok"); await calm(page);
  const loose = await page.evaluate(() => { const at = (n) => [...document.querySelectorAll("#screen-social .sc-people .sc-part")].filter((e) => e.textContent.includes(n)).map((e) => e.getAttribute("aria-label")).join(); return at("試験の新顔"); });
  await press(page, "元に戻す");
  t.check("まとめて追加：同じ名は「登録済み」で数えず、「別の人」を押せば足す。どこの人も選ばなければ「未分類」（友人・知人にしない）",
    b1 === "same,new|1人を追加" && b2 === "new,new|2人を追加" && loose === "未分類" && (await names()).length === n0, JSON.stringify({ b1, b2, loose }));

  /* ---------- 統合：印だけ・開き直しても同じ・分け直すと元どおり ---------- */
  await page.evaluate(() => { const L = KN.store.social, b = L.add("people", { displayName: "はると", likes: ["虫"], updates: [{ date: "2026-10-01", text: "試験の近況" }] });
    ID.b = b.id;
    const g1 = L.add("gifts", { direction: "given", personIds: [ID.neph], item: "本", date: "2026-06-01" }), g2 = L.add("gifts", { direction: "given", personIds: [b.id], item: "試験の車", amount: 3000, date: "2026-11-01" });
    const m = L.add("interactions", { date: "2026-12-20", personIds: [ID.neph, b.id], summary: "試験の会", planned: true });
    const t1 = L.add("trips", { name: "試験の帰省", start: "2026-12-30", toshidama: [{ personId: b.id, amount: 3000 }, { personId: ID.neph, amount: 2000 }], souvenirs: [{ personId: b.id, item: "菓子" }] });
    const p1 = L.add("playbooks", { key: `age.birthday|p:${b.id}`, name: "試験の準備", steps: [{ id: "s1", text: "一" }] });
    const s1 = L.add("suggestions", { title: "試験の用", targetPersonId: b.id, occurrenceKey: `age.birthday|p:${b.id}|2027`, startDate: "2026-12-01" });
    L.add("people", { displayName: "姉野 めい", relations: [{ toPersonId: b.id, kind: "sibling" }] });
    Object.assign(ID, { g1: g1.id, g2: g2.id, m: m.id, t1: t1.id, p1: p1.id, s1: s1.id });
    window.REST = () => { const { people, settings, ...rest } = KN.store.get().social; return JSON.stringify(rest); };
    window.BOTH = () => JSON.stringify(KN.store.get().social.people.map(({ updatedAt, ...p }) => p));
    window.WAS = [REST(), BOTH()];
    window.VIEW = () => { const G = (k, i) => L.get(k, i); return { gifts: L.list("gifts").filter((g) => g.personIds.join() === ID.neph).length, meet: G("interactions", ID.m).personIds.join() === ID.neph,
      trip: JSON.stringify(G("trips", ID.t1).toshidama.map((x) => [x.personId === ID.neph, x.amount])), sou: G("trips", ID.t1).souvenirs[0].personId === ID.neph, key: G("playbooks", ID.p1).key === `age.birthday|p:${ID.neph}`,
      sug: G("suggestions", ID.s1).occurrenceKey === `age.birthday|p:${ID.neph}|2027` && G("suggestions", ID.s1).targetPersonId === ID.neph, who: L.get("people", ID.b).id === ID.neph,
      hito: KN.social.parseGift("はるとに本", { people: L.list("people"), households: [], today: "2026-12-08" }).personIds.join() === ID.neph }; };
    KN.screens.social.toFace("home"); KN.screens.social.toFace("people"); });
  await calm(page);
  const shut = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-pairs")].map((e) => `${e.open}${e.childElementCount}`).join());
  await openAsk(page);
  const pair = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-pairs")].map((e) => e.textContent.replace(/\s+/g, " ").trim()).join("|"));
  await page.click("#screen-social .sc-pairs .sc-row-hit"); await calm(page);
  const ms = await top((el) => ({ title: el.querySelector(".sheet-title").textContent, two: [...el.querySelectorAll(".sc-cand")].map((e) => e.dataset.id), on: el.querySelector('.chip[aria-pressed="true"]').textContent.trim(),
    out: [...el.querySelectorAll(".field")].slice(2).map((f) => f.textContent.replace(/\s+/g, " ").trim()), foot: [...el.querySelectorAll(".btn-row .btn")].map((b) => b.textContent.trim()).join("|") }));
  const idNow = await page.evaluate(() => ID);
  t.check("人物の面に「同じ人？ 1件」の畳み（中は開いたときに組む）、押すと統合の紙：残すほうが先・名前の札・呼び名・家・誕生日・記録の数、左は「別の人」",
    /^false1(,false1)*$/.test(shut) && /^同じ人？ 1件/.test(pair) && ms.title === "人物を統合" && ms.two.join() === [idNow.neph, idNow.b].join() && ms.on === "姉野 はると" && ms.out.join("|") === "呼び名はると|家姉の家|誕生日6/1|記録贈り物2件・予定2件" && ms.foot === "別の人|統合", JSON.stringify({ pair, ms }));
  await tap(".js-ok");
  const after = await page.evaluate(() => { const p = KN.store.social.get("people", ID.neph); return { v: VIEW(), rest: REST() === WAS[0], p: [p.displayName, p.aliases.join(), p.likes.join("+"), p.updates.length].join("|"), mei: KN.store.social.list("people").find((x) => x.displayName === "姉野 めい").relations[0].toPersonId === ID.neph,
    left: document.querySelectorAll("#screen-social .sc-pairs [data-pair]").length }; });
  const good = (v) => v.gifts === 2 && v.meet && v.trip === "[[true,5000]]" && v.sou && v.key && v.sug && v.who && v.hito;
  t.check("統合：贈り物・予定・帰省・準備・提案・つながりが残す人へ寄り、ひとことも相手を読める。元の記録は一字も変わらない",
    good(after.v) && after.rest && after.p === "姉野 はると|はると|電車+虫|1" && after.mei && after.left === 0, JSON.stringify(after));
  /* 寄せて見せた字のまま保存しても、元の id は残る（直した欄だけ書く）。 */
  const edit = await page.evaluate(() => { const L = KN.store.social, g = L.get("gifts", ID.g2); L.update("gifts", ID.g2, { ...g, amount: 4000 });
    const raw = KN.store.get().social.gifts.find((x) => x.id === ID.g2), r = [raw.personIds.join() === ID.b, raw.amount]; L.update("gifts", ID.g2, { amount: 3000 }); return r.join(); });
  t.check("統合のあとに直しても、触っていない相手の欄は元の id のまま", edit === "true,4000", edit);
  await page.evaluate(() => { sessionStorage.setItem("t-id", JSON.stringify([ID, WAS])); return KN.store.flush && KN.store.flush(); });
  const re = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("kaimono-note-v2")).social, b = s.people.find((p) => p.id === ID.b); return { into: b.mergedInto === ID.neph && !!b.deletedAt, gift: s.gifts.find((g) => g.id === ID.g2).personIds.join() === ID.b }; });
  t.check("統合の印は保存される（贈り物は元の id のまま）", re.into && re.gift, JSON.stringify(re));

  /* 分け直し：人の紙の⋯から。 */
  await page.evaluate(() => KN.screens.social.personSheet(ID.neph)); await calm(page);
  await page.click(".sheet .js-menu"); await calm(page);
  const mn = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent.replace(/\s+/g, " ").trim()).join("|"));
  await page.click('[role="menuitem"]:has-text("統合を解除")'); await calm(page);
  const back = await page.evaluate(() => ({ both: BOTH() === WAS[1], g: KN.store.social.list("gifts").filter((g) => g.personIds.join() === ID.b).length, open: document.querySelectorAll(".sheet.is-open").length }));
  await press(page, "元に戻す");
  const again = await page.evaluate(() => VIEW());
  t.check("人の紙の⋯に「同じ人を統合」「統合を解除」。解除すると二人とも元どおり、「元に戻す」でまた統合", /同じ人を統合/.test(mn) && /統合を解除 ?はると/.test(mn) && back.both && back.g === 1 && !back.open && good(again), JSON.stringify({ mn, back, again }));

  /* 残したほうを直したあとの分け直し：足した分だけ外れ、直した欄は残る。 */
  const late = await page.evaluate(() => { const L = KN.store.social; L.update("people", ID.neph, { likes: ["電車", "虫", "恐竜"], displayName: "姉野 晴人" }); L.split("people", ID.b); const p = L.get("people", ID.neph), b = L.get("people", ID.b); return [p.displayName, p.likes.join("+"), b.displayName, b.likes.join("+"), !!b.mergedInto].join("|"); });
  t.check("統合のあとに直した欄は、分け直しても残る（足した分だけ外れる）", late === "姉野 晴人|電車+恐竜|はると|虫|false", late);

  /* 未分類は、直しただけでは動かない。前から居る人（tie なし）は、合わせても未分類にならない。 */
  const stay = await page.evaluate(() => { const L = KN.store.social, a = L.add("people", { displayName: "試験の未分類", tie: "none" }), b = L.add("people", { displayName: "試験の古株" }); ID.a = a.id;
    KN.screens.social.personSheet(a.id); return "tie" in KN.social.fuse(L.get("people", b.id), a); });
  await calm(page);
  await page.fill(".sheet .js-kana", "しけん"); await page.click(".sheet .js-ok"); await calm(page);
  const tie = await page.evaluate(() => { const p = KN.store.social.get("people", ID.a); return `${p.kana}|${p.tie}`; });
  t.check("未分類の人は直しただけでは動かず、前から居る人は合わせても未分類にならない", stay === false && tie === "しけん|none", JSON.stringify({ stay, tie }));

  /* 家：人・贈り物・年賀状が残す家へ。続けて統合しても終わりまで寄る。 */
  const hm = await page.evaluate(() => { const L = KN.store.social, a = L.add("households", { name: "あねの家", address: "試験の住所", greetings: [{ year: 2026, nengajoSent: true }] }), c = L.add("households", { name: "姉宅" });
    const p = L.add("people", { displayName: "試験の同居", householdId: c.id }), g = L.add("gifts", { direction: "given", householdId: c.id, item: "試験の菓子" });
    L.merge("households", c.id, a.id, KN.social.fuse(L.get("households", a.id), L.get("households", c.id)));
    L.merge("households", a.id, ID.h1, KN.social.fuse(L.get("households", ID.h1), L.get("households", a.id)));
    const h = L.get("households", c.id), r = [L.get("people", p.id).householdId === ID.h1, L.get("gifts", g.id).householdId === ID.h1, h.id === ID.h1, h.address, h.greetings[0].nengajoSent, KN.store.get().social.people.find((x) => x.id === p.id).householdId === c.id];
    L.split("households", a.id); r.push(L.get("people", p.id).householdId === a.id, !L.get("households", ID.h1).address); return r.join(); });
  t.check("家の統合：人・贈り物が残す家へ（続けて統合しても）。分け直すと一つ手前へ", hm === "true,true,true,試験の住所,true,true,true,true", hm);
});

/* daily の週と月に重ねる social（docs/todo-timeline.md「週と月」）：帰省・旅行は一本の帯、同じ日の同じ行事は一つ、daily に同じ題の予定があれば daily のほうだけ。 */
part("家にまとめる", { at: [2026, 12, 8] }, async ({ page, t }) => {
  /* 人物の頭の「同じ家？」「親は？」（social-who.js の strays・unlinked）と、家の紙の「家の人」「親」。名は架空。 */
  const fresh = (fn) => page.evaluate(`(() => { const L = KN.store.social, rel = (kind, toPersonId) => ({ toPersonId, kind }), add = (displayName, x) => L.add("people", { displayName, ...x }).id;
    for (const k of ["people", "households"]) for (const x of L.list(k)) L.remove(k, x.id); L.setSettings({ homesOff: [] }); (${fn})(L, add, rel); })()`);
  const teams = () => page.evaluate(() => KN.socialWho.strays().map((x) => `${x.ps.map((p) => p.displayName).join("+")}>${x.house ? `[${x.name}]` : x.name}`).join(" / "));
  await fresh((L, add) => { add("架空 健", { roles: ["self"] }); for (const n of ["川原太郎", "川原花子", "佐々木恵", "佐々木光", "森一郎", "森田健", "お母さん", "鈴木さん", "高橋 進", "高橋優"]) add(n, { tie: "none" }); });
  const byName = await teams();
  t.check("同じ家？：空けずに書いた名も同じ名字で組に（一字の名字・呼び名・一人だけの名字は出さない）", byName.split(" / ").map((x) => x.split(/[+>]/).sort().join()).sort().join(" ") === [["佐々木光", "佐々木家", "佐々木恵"], ["川原太郎", "川原家", "川原花子"], ["高橋 進", "高橋家", "高橋優"]].map((x) => x.sort().join()).sort().join(" "), byName);
  const look = () => page.evaluate(() => ({ ink: Object.fromEntries(KN.store.social.list("people").map((p) => [p.displayName, KN.socialWho.inkAt(p.id)])), row: KN.socialWho.sections().flatMap((s) => s.people.map((p) => `${s.kind}:${p.displayName}`)).join(" ") }));
  const l1 = await look(), c = (n) => l1.ink[n]; await page.evaluate(() => KN.store.social.setSettings({ homesOff: ["川原"] })); const l2 = await look();
  t.check("家に入っていない人：つながる組ごとに一色（ひとりは灰、「別々の家」と決めた組も灰）、組を先に、ひとりを後に。続柄だけの名は親戚へ",
    c("架空 健") === "6" && c("川原太郎") === c("川原花子") && c("佐々木恵") === c("佐々木光") && c("高橋 進") === c("高橋優") && new Set([c("架空 健"), c("川原太郎"), c("佐々木恵"), c("高橋 進")]).size === 4 && !c("鈴木さん") && !c("森一郎") && l2.ink["川原太郎"] === "" && !!l2.ink["高橋 進"]
    && /kin:お母さん/.test(l1.row) && /(none:(川原|佐々木|高橋)\S*( 進)? ){6}(none:(森一郎|森田健|鈴木さん) ?){3}$/.test(l1.row), JSON.stringify(l1));
  await fresh((L, add, rel) => {
    const dad = add("架空 正", { sex: "male" }), mom = add("架空 和子"), me = add("架空 健", { roles: ["self"], relations: [rel("parent", dad), rel("parent", mom)] });
    const bro = add("架空 大輔", { sex: "male", relations: [rel("parent", dad), rel("parent", mom)] }), sis = add("架空 由美", { relations: [rel("spouse", bro)] });
    add("架空 翔", { relations: [rel("parent", bro), rel("parent", sis)] }); add("架空 遥", { roles: ["spouse"], relations: [rel("spouse", me)] });
  });
  const byRel = await teams();
  t.check("同じ家？：関係があれば、同じ名字でも所帯ごとに分ける（親と、兄の家族）", byRel === "架空 正+架空 和子>架空の実家 / 架空 大輔+架空 由美+架空 翔>架空家" || byRel === "架空 和子+架空 正>架空の実家 / 架空 大輔+架空 由美+架空 翔>架空家", byRel);

  /* 紙：組の人が選ばれている → 親を選んで保存 → 家・つながり・並び → 元に戻す。 */
  await fresh((L, add) => { add("架空 健", { roles: ["self"] }); for (const n of ["川原 一郎", "川原 花子", "川原 太郎"]) add(n, { tie: "none" }); add("原 智子", { tie: "friend" }); L.add("households", { name: "川原家" }); });
  const all = () => page.evaluate(() => { const P = KN.store.social.list("people"), n = (i) => P.find((p) => p.id === i).displayName.slice(3), h = KN.store.social.list("households"); return P.filter((p) => /川原/.test(p.displayName)).map((p) => `${p.displayName.slice(3)}:${(h.find((x) => x.id === p.householdId) || { name: "-" }).name}:${(p.relations || []).map((r) => r.kind + n(r.toPersonId)).sort().join("+")}`).join(" "); });
  const was = await all();
  await page.evaluate(() => KN.app.showScreen("social")); await goFace(page, "people");
  const head = async () => { await openAsk(page); return page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-sheet:not(.sc-ghost) .sc-pairs")].map((x) => `${x.querySelector("summary").textContent}:${[...x.querySelectorAll(".sc-row-text")].map((r) => r.textContent).join(",")}:${[...x.querySelectorAll(".sc-tag")].map((r) => r.textContent).join(",")}`).join(" / ")); };
  const h1 = await head();
  await page.click("#screen-social .sc-pairs .sc-row-hit"); await calm(page);
  const top = page.locator(".sheet.is-open").last(), names = (sel) => page.evaluate((s) => [...document.querySelectorAll(`.sheet ${s} > span:not(.sc-face)`)].map((x) => x.textContent).join(), sel);
  const paper = [await names('.js-in [aria-pressed="true"]'), await names(".js-elder button"), await top.locator(".js-no").textContent()].join("|");
  for (const n of ["花子", "太郎"]) await top.locator(".js-elder button", { hasText: n }).click();
  await save(page);
  const done = await all(), order = await page.evaluate(() => KN.socialWho.sections().find((s) => s.title === "川原家").people.map((p) => p.displayName.slice(3)).join()), h2 = await head();
  await press(page, "元に戻す");
  t.check("同じ家？ → 家の紙：その人たちが選ばれ、親を選んで保存すると、家・夫婦・親子が人の記録に入り、親から子へ並ぶ。元に戻せる",
    h1 === "同じ家？ 1件:川原 一郎・花子・太郎:川原家" && paper === "川原 一郎,川原 花子,川原 太郎|一郎,花子,太郎|別々の家" && /一郎:川原家:parent(太郎\+parent花子|花子\+parent太郎)/.test(done) && /(太郎:川原家:spouse花子|花子:川原家:spouse太郎)/.test(done)
    && order.split(",")[2] === "一郎" && h2 === "" && (await all()) === was, JSON.stringify({ h1, paper, done, order, h2 }));

  /* 「別々の家」：その家ではない → 次は新しい家として → それも違えば、もう出さない。 */
  const say = [];
  for (let i = 0; i < 2; i++) { await openAsk(page); await page.click("#screen-social .sc-pairs .sc-row-hit"); await calm(page); say.push(await page.evaluate(() => document.querySelector(".sheet .js-name").value)); await page.click(".sheet .js-no"); await calm(page); say.push(await head()); }
  await press(page, "元に戻す");
  t.check("別々の家：家を変えてもう一度だけ訊き、その次は出さない。元に戻せば、また出る", say.join(" / ") === "川原家 / 同じ家？ 1件:川原 一郎・花子・太郎: / 川原家 / " && /同じ家/.test(await head()), JSON.stringify(say));

  /* 友人の家：「同じ家？」でまとめると、親戚と分かる手がかりが無ければ「友人・知人」に。家の紙の「間柄」で替えられる。 */
  await fresh((L, add) => { add("架空 健", { roles: ["self"] }); for (const n of ["川原 一郎", "川原 花子", "架空 正", "架空 和子"]) add(n, { tie: "none" }); });
  await page.evaluate(() => KN.app.renderCurrent && KN.app.renderCurrent()); await calm(page);
  const kinds = () => page.evaluate(() => KN.socialWho.sections().filter((s) => s.house).map((s) => `${s.kind}:${s.title}`).join());
  for (let i = 0; i < 2; i++) { await openAsk(page); await page.click("#screen-social .sc-pairs .sc-row-hit"); await calm(page); await save(page); }
  const k1 = await kinds(), under = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-sheet:not(.sc-ghost) .sc-part")].filter((x) => x.querySelector(".sc-hhs") && /川原家/.test(x.textContent)).map((x) => x.querySelector("h2").textContent.trim()).join());
  await page.evaluate(() => KN.screens.social.houseSheet(KN.store.social.list("households").find((h) => h.name === "川原家").id)); await calm(page);
  await page.click('.sheet .js-tie [data-id="kin"]'); await save(page);
  t.check("友人の家は「友人・知人」に、自分と同じ名字の家は親戚に。家の紙の間柄で替えられる", k1 === "house:架空家,pals:川原家" && under === "友人・知人" && (await kinds()) === "house:架空家,house:川原家", JSON.stringify([k1, under, await kinds()]));

  /* 親は？：家に入っているが、だれが親か分からない家だけ。生まれた年が分かる家・関係のある家・名が「父」「母」の家は訊かない。 */
  await fresh((L, add, rel) => { const h = (name) => L.add("households", { name }).id, a = h("川原家"), b = h("原の家"), c = h("森田家"), e = h("架空の実家"); add("架空 健", { roles: ["self"] });
    for (const n of ["父", "母"]) add(n, { householdId: e }); for (const n of ["川原 一郎", "川原 太郎"]) add(n, { householdId: a }); for (const [n, d] of [["原 子", "2015-01-01"], ["原 親", "1980-01-01"]]) add(n, { householdId: b, birthDate: d }); const p = add("森田 親", { householdId: c }); add("森田 子", { householdId: c, relations: [rel("parent", p)] }); });
  await page.evaluate(() => KN.app.renderCurrent && KN.app.renderCurrent()); await calm(page);
  const q1 = await head(), ord = await page.evaluate(() => KN.socialWho.sections().filter((s) => s.kind === "house").map((s) => s.people.map((p) => p.displayName).join("+")).join(" "));
  await page.click("#screen-social .sc-pairs .sc-row-hit"); await calm(page);
  await top.locator(".js-elder button", { hasText: "太郎" }).click(); await save(page);
  const q2 = await head(), kid = await all();
  t.check("親は？：順の分からない家だけ訊き、選べば子が親の後ろに並ぶ", q1 === "親は？ 1件:川原家:一郎・太郎" && /原 親\+原 子/.test(ord) && /森田 親\+森田 子/.test(ord) && q2 === "" && /一郎:川原家:parent太郎/.test(kid), JSON.stringify({ q1, ord, q2, kid }));

  /* 同じ名の家に合わせても、もとから居る人は出さない。外した人だけ家から出る。 */
  const keep = await page.evaluate(async () => {
    const L = KN.store.social, S = KN.screens.social, q = (s) => [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(s), who = () => L.list("people").filter((p) => p.householdId === L.list("households").find((h) => h.name === "川原家").id).map((p) => p.displayName).sort().join();
    const x = L.add("people", { displayName: "川原 次郎", tie: "none" }).id, out = [];
    S.houseSheet(null, { name: "川原家", memberIds: [x] }); await __quiet(); q(".js-ok").click(); await __quiet(); [...document.querySelectorAll(".act-row")].find((b) => /川原家/.test(b.textContent)).click(); await __quiet(); out.push(who());
    S.houseSheet(L.list("households").find((h) => h.name === "川原家").id); await __quiet(); q(`.js-in [data-id="${x}"]`).click(); q(".js-ok").click(); await __quiet(); out.push(who());
    return out.join(" / ");
  });
  t.check("家の紙：同じ家に合わせてもほかの人は出ない・選びを外した人だけ家から出る", keep === "川原 一郎,川原 太郎,川原 次郎 / 川原 一郎,川原 太郎", keep);
});

part("週と月", { at: [2026, 12, 29] }, async ({ page, t }) => {
  await page.evaluate(() => {
    const L = KN.store.social; KN.store.reset();
    L.add("people", { displayName: "試験の自分", roles: ["self"] });
    const [a, b, c] = ["甲", "乙", "丙"].map((n) => L.add("people", { displayName: `試験の${n}` }).id);
    L.add("trips", { name: "試験の帰省", start: "2026-12-30", end: "2027-01-03" });
    L.add("trips", { name: "二重の旅", start: "2026-12-28", end: "2026-12-29" });
    L.add("trips", { name: "日帰りの旅", start: "2026-12-29", end: "2026-12-29" });
    L.add("gifts", { direction: "planned", personIds: [a], item: "", amount: 3000, occasion: "お年玉", date: "2027-01-01" });
    for (const id of [b, c]) L.add("gifts", { direction: "planned", personIds: [id], item: "", amount: 2000, occasion: "お年玉", date: "2027-01-03" });
    L.add("gifts", { direction: "planned", personIds: [a], item: "試験の菓子", occasion: "その他", date: "2027-01-02" });
    L.add("interactions", { date: "2026-12-31", personIds: [a], summary: "二重の会", planned: true });
    KN.store.addTodo({ title: "二重の会", due: "2026-12-31", time: "18:00", kind: "event" });
    KN.store.addTodo({ title: "二重の旅", due: "2026-12-28", endDay: "2026-12-30", kind: "event" });
    KN.app.showScreen("todo");
  });
  await calm(page);
  const was = await page.evaluate(() => JSON.stringify(["trips", "gifts", "interactions"].map((k) => KN.store.social.list(k))));
  await page.click('#screen-todo .seg-btn[data-face="week"]'); await calm(page);
  const wk = await page.evaluate(() => {
    const S = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), W = S.querySelector(".wk-week"), day = (k) => [...W.querySelectorAll(`.wk-evs[data-day="${k}"] .wk-ev`)].map((e) => e.querySelector(".wk-n").textContent.trim());
    const card = (k) => W.querySelector(`.wk-card[data-day="${k}"]`).getBoundingClientRect();
    return { bands: [...W.querySelectorAll(".wk-band")].map((b) => { const r = b.getBoundingClientRect(); return [b.getAttribute("aria-label"), b.dataset.id ? "daily" : "social", ["2026-12-28", "2026-12-30", "2027-01-03"].filter((k) => { const c = card(k); return r.top < c.bottom - 8 && r.bottom > c.top + 8; }).join()].join("|"); }),
      days: ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"].map((k) => day(k).join("+")) };
  });
  t.check("週：帰省は日ごとの升ではなく一本の帯。daily に同じ題のまたがる予定があれば、daily のほうだけ", wk.bands.join("／") === "二重の旅|daily|2026-12-28,2026-12-30／試験の帰省|social|2026-12-30,2027-01-03", JSON.stringify(wk));
  t.check("週：同じ日の同じ行事は一つ（渡す物は行事の札に寄せる・何人ぶんでも一つ）。日帰りと、行事の無い渡す物はその日に残る",
    wk.days.join("／") === "日帰りの旅／／二重の会／お年玉／試験の菓子 試験の甲／お年玉 試験の乙・試験の丙", JSON.stringify(wk.days));
  const dup = await page.evaluate(async () => {
    const L = KN.store.social, b = L.list("people").find((p) => p.displayName === "試験の乙").id, add = (summary) => L.add("interactions", { date: "2026-12-30", personIds: [b], summary, planned: true }).id, ids = [add("試験の乙と会う"), add("架空の昼")];
    await window.__quiet(); const out = [...document.querySelectorAll('#screen-todo .day-slide:not(.is-peek) .wk-evs[data-day="2026-12-30"] .wk-ev .wk-n')].map((e) => e.textContent.trim()).sort().join("+");
    ids.forEach((i) => L.remove("interactions", i)); await window.__quiet(); return out; });
  t.check("週：題が相手の名を言っていれば、名を足さない", dup === ["試験の乙と会う", "架空の昼 試験の乙"].sort().join("+"), dup);
  const hid = await page.evaluate(async () => {
    const L = KN.store.social, id = L.list("trips").find((x) => x.name === "試験の帰省").id, of = () => { const b = document.querySelector("#screen-todo .day-slide:not(.is-peek) .wk-band.js-social"); return `${b.textContent.trim()}|${b.getAttribute("aria-label")}`; };
    L.update("trips", id, { name: "試験の甲と帰省" }); L.setSettings({ maskNames: true }); await window.__quiet(); const on = of();
    L.setSettings({ maskNames: false }); L.update("trips", id, { name: "試験の帰省" }); await window.__quiet(); return [on, of()];
  });
  t.check("設定「続柄で出す」は、帯の名にも効く（外すと戻る）", !hid[0].includes("試験の甲") && /と帰省/.test(hid[0]) && hid[1].includes("試験の帰省"), JSON.stringify(hid));
  await page.click("#screen-todo .day-slide:not(.is-peek) .wk-band.js-social"); await calm(page);
  const tr = await page.evaluate(() => (document.querySelector(".sheet .js-name") || {}).value);
  await page.keyboard.press("Escape"); await calm(page);
  t.check("帯を押すと、その帰省の紙", tr === "試験の帰省", String(tr));
  await page.click('#screen-todo .day-slide:not(.is-peek) .wk-evs[data-day="2027-01-03"] .wk-ev'); await calm(page);
  const gv = await page.evaluate(() => document.querySelectorAll(".sheet .sc-give .sc-prep-row").length);
  await page.evaluate(() => [...document.querySelectorAll(".sheet .js-close")].pop().click()); await calm(page);
  t.check("何人ぶんかの一つを押すと、その行事の紙（だれに×額）", gv >= 3, String(gv));
  await page.click('#screen-todo .seg-btn[data-face="month"]'); await calm(page);
  const month = () => page.evaluate(() => [...document.querySelectorAll("#screen-todo .day-slide:not(.is-peek) .mo-day")].flatMap((d) => [...d.querySelectorAll(".wk-ev.is-social.is-span")].map((e) => `${d.dataset.day}:${e.querySelector(".wk-n").textContent.trim()}${e.querySelector(".wk-t").textContent.trim()}`)).join());
  const m0 = await month();
  await page.click("#screen-todo .day-slide:not(.is-peek) .wk-next"); await calm(page); await until(page, () => document.querySelector('#screen-todo .day-slide:not(.is-peek) .mo-day[data-day="2027-01-01"]'));
  const m1 = await month();
  t.check("月：帰省は始まりの日の升ひとつ（終わりの日を小さく）。月をまたげば、次の月は一日に", m0 === "2026-12-30:試験の帰省〜1/3" && m1 === "2027-01-01:試験の帰省〜1/3", JSON.stringify([m0, m1]));
  const now = await page.evaluate(() => JSON.stringify(["trips", "gifts", "interactions"].map((k) => KN.store.social.list(k))));
  t.check("見せ方だけ：記録は変わらない", now === was);
});

/* 行事の紙に書く（js/social-plan.js・screen.md「行事の紙」）：担当・だれに×額・渡す日・メモ。年をまたぐ12月に見る。 */
part("行事の紙", { at: [2026, 12, 26] }, async ({ page, t }) => {
  const ID = await page.evaluate(() => {
    const L = KN.store.social, me = L.add("people", { displayName: "試験 自分", roles: ["self"], sex: "male", birthDate: "1988-04-10" });
    const sis = L.add("people", { displayName: "試験 姉", sex: "female", relations: [{ toPersonId: me.id, kind: "sibling" }] }), h = L.add("households", { name: "試験の姉の家", owner: "both" });
    const kid = (n, b) => L.add("people", { displayName: n, sex: "male", birthDate: b, householdId: h.id, relations: [{ toPersonId: sis.id, kind: "parent" }] });
    const a = kid("試験 甥", "2018-06-01"), b = kid("試験 弟甥", "2021-05-01"), c = kid("試験 末甥", "2024-05-01");
    L.add("gifts", { direction: "given", personIds: [a.id], householdId: h.id, item: "", amount: 3000, occasion: "お年玉", date: "2026-01-02" });
    L.add("customs", { scope: "global", key: "相場／お年玉／未就学の甥", value: "2000" });
    L.add("gifts", { direction: "received", personIds: [sis.id], item: "試験のもらい物", amount: 9000, occasion: "お年玉", date: "2027-01-01" });
    const m = L.add("interactions", { summary: "試験の新年会", date: "2027-01-03", place: "試験の家", personIds: [a.id], planned: true });
    KN.app.showScreen("social"); KN.screens.social.toFace("home");
    return { a: a.id, b: b.id, c: c.id, m: m.id, h: h.id };
  });
  await calm(page);
  const find = (id) => page.evaluate((x) => { const R = KN.socialRules, s = R.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey(), { all: true, horizon: 400 }).find((y) => y.cardId === x); KN.screens.social.suggSheet(s); }, id);
  const gifts = () => page.evaluate(() => KN.store.social.list("gifts").filter((g) => !g.deletedAt && g.occasion === "お年玉" && g.direction !== "received" && !(g.date || "").startsWith("2026")).map((g) => [g.direction, KN.store.social.get("people", g.personIds[0]).displayName, g.amount, g.date, g.meetId ? "会" : ""].join()).sort());
  const book = () => page.evaluate(() => KN.store.social.list("playbooks").filter((r) => !r.deletedAt).map((r) => [r.key, r.owner || "", r.memo || "", Object.keys(r.days || {}).join(), r.steps.length].join()).join("/"));
  const see = () => page.evaluate(() => { const q = (r, x) => r.querySelector(x); return { rows: [...document.querySelectorAll(".sheet .sc-give .sc-prep-row")].map((r) => [q(r, ".sc-row-text").textContent, q(r, ".sc-row-when").textContent, q(r, ".js-yen").value, q(r, ".js-yen").placeholder, q(r, ".check").getAttribute("aria-checked")].join("|")),
    sum: q(document, ".sheet .js-sum").hidden ? "" : q(document, ".sheet .js-sum").textContent, own: (q(document, ".sheet .js-own .chip[aria-pressed=true]") || {}).textContent }; });
  const yenAt = (i) => `.sheet .sc-give .sc-prep-row:nth-child(${i}) .js-yen`, dot = (i) => `.sheet .sc-give .sc-prep-row:nth-child(${i}) .check`;
  await find("annual.otoshidama"); await calm(page);
  const w0 = await see(), l0 = await page.evaluate(() => [...document.querySelectorAll(".sheet .sc-plan > .field > .field-label, .sheet .sc-plan > details > summary")].map((e) => e.textContent.trim()).join());
  t.check("お年玉の紙：額が頭（あげる）・渡す日・担当・準備・メモ・関連・詳細。去年の子は前回、目安のある子は目安を薄く。書くまで記録しない",
    l0 === "あげる,渡す日,担当,日時,準備,相談・決定,メモ,関連,詳細" && !(await page.$(".sheet .sheet-ok")) && w0.rows.join("／") === "試験 甥|小2・前回 ¥3,000||¥3,000|false／試験 弟甥|年中・目安 ¥2,000||¥2,000|false／試験 末甥|1歳児・目安 ¥2,000||¥2,000|false" && !w0.sum && (await gifts()).length === 0 && (await book()) === "", JSON.stringify([l0, w0]));
  await page.fill(yenAt(1), "5,000"); await page.press(yenAt(1), "Enter"); await page.press(yenAt(2), "Enter"); await page.evaluate(() => document.activeElement.blur()); await calm(page);
  const w1 = await see(), g1 = await gifts();
  t.check("額を打つ・改行で薄い額のまま決める：渡す予定に一件ずつ（行事の日）、人数・合計・新札。触っただけの欄は書かない",
    g1.join("／") === "planned,試験 弟甥,2000,2027-01-01,／planned,試験 甥,5000,2027-01-01," && w1.sum === "2人・¥7,000・新札 5千円×1・千円×2" && /\|¥5,000\|/.test(w1.rows[0]) && w1.rows[2].endsWith("||¥2,000|false"), JSON.stringify([g1, w1]));
  const home = await rowsIn(page, ".sc-plans");
  t.check("額だけ決めた渡す予定は、行事の一行が言う（一覧に二重に並べない）・済にもしない", home.filter((x) => /お年玉/.test(x)).length === 1 && !home.some((x) => /お年玉.*完了/.test(x)), JSON.stringify(home));
  await page.click(dot(3)); await calm(page); const g2 = await gifts();
  await page.click(dot(3)); await calm(page); const g3 = await gifts();
  await page.click(dot(1)); await calm(page); const g4 = await gifts();
  await page.click(dot(1)); await calm(page); const g5 = await gifts();
  t.check("丸で渡した：薄い額で記録（年をまたいでも行事の年）、もう一度で元へ。打った額は渡す予定に戻る",
    g2.includes("given,試験 末甥,2000,2027-01-01,") && g3.length === 2 && g4.includes("given,試験 甥,5000,2027-01-01,") && g5.includes("planned,試験 甥,5000,2027-01-01,"), JSON.stringify([g2, g3, g4, g5]));
  await page.click(".sheet [aria-label='渡す日'] .js-add"); await calm(page);
  await page.click('.sheet .act-row:has-text("試験の新年会")'); await calm(page);
  const d1 = [await page.textContent(".sheet [aria-label='渡す日'] .sc-row"), await gifts(), await book()];
  t.check("渡す日：近い予定とつなぐと、贈り物の日と会もそろう（元の予定は変えない）", /試験の新年会.*1\/3.日.・試験の家/.test(d1[0].replace(/\s+/g, "")) && d1[1].every((x) => x.endsWith(",2027-01-03,会")) && /^annual\.otoshidama\|self,,,2027,2$/.test(d1[2]), JSON.stringify(d1));
  await page.click(".sheet .sc-give .sc-prep-row:nth-child(3) .sc-prep-hit"); await calm(page);
  const pre = await page.evaluate(() => { const s = [...document.querySelectorAll(".sheet")].pop(); return [s.querySelector(".js-date").value, s.querySelector(".js-item").value, s.querySelector(".js-occ [aria-pressed=true]").dataset.id].join(); });
  await page.fill(".sheet .js-amount", "1000"); await save(page);
  const w2 = await see();
  t.check("名を押すと贈り物の紙：相手は入っていて、日は渡す日・品物が空でも額で保存でき、行事の紙へ戻って出る", pre === "2027-01-03,,お年玉" && w2.rows[2] === "試験 末甥|1歳児・目安 ¥2,000|¥1,000|¥2,000|false" && w2.sum.startsWith("3人・¥8,000"), JSON.stringify([pre, w2]));
  await page.fill(yenAt(3), ""); await page.evaluate(() => document.activeElement.blur()); await calm(page);
  const g6 = await gifts();
  await page.click('.sheet .js-own .chip[data-id="spouse"]'); await page.fill(".sheet .js-note", "試験のメモ書き"); await page.fill(yenAt(1), "4000");
  await page.evaluate(() => [...document.querySelectorAll(".sheet .js-close")].pop().click()); await calm(page);
  const g7 = await gifts(), bk = await book();
  t.check("額を消すと薄い行へ戻る。担当とメモは準備と同じ一件へ（見本の準備も残る）、打ちかけの額も閉じるときに書く", g6.length === 2 && g7.includes("planned,試験 甥,4000,2027-01-03,会") && bk === "annual.otoshidama|self,spouse,試験のメモ書き,2027,2", JSON.stringify([g6, g7, bk]));
  const next = await page.evaluate(() => { const o = KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), "2027-06-01", { all: true, horizon: 400 }).find((x) => x.cardId === "annual.otoshidama"); KN.screens.social.suggSheet(o); return [o.key, o.owner].join(); });
  await calm(page);
  const w3 = await see();
  t.check("来年の紙：担当とメモは引き継ぎ、渡す日と額はまっさら", next === "annual.otoshidama|self|2028,spouse" && w3.own.trim() === "妻" && await page.inputValue(".sheet .js-note") === "試験のメモ書き" && !w3.sum && !!(await page.$(".sheet [aria-label='渡す日'] .js-add")), JSON.stringify([next, w3]));
  await page.evaluate(() => [...document.querySelectorAll(".sheet .js-close")].pop().click()); await calm(page);
  /* 札のどの紙にも担当。相手の決まった札（誕生日）は一行で、品物が無ければ「未定」。 */
  const all = await page.evaluate(async () => {
    const S = KN.screens.social, bad = [];
    for (const c of KN.socialSeed.cards) {
      const h = S.suggSheet({ key: `${c.id}|self|2027`, cardId: c.id, title: c.title, text: c.suggestion, why: [], target: "self", date: "2027-02-01", dueDate: "2027-02-01", startDate: "2027-01-01", status: "open", owner: "self" });
      if (h.el.querySelectorAll(".js-own .chip").length !== 3 || !h.el.querySelector(".js-note")) bad.push(c.id);
      h.close(); await window.__quiet();
    }
    return [KN.socialSeed.cards.length, ...bad].join();
  });
  t.check("札67枚のどの紙にも担当の札とメモ", all === "67", all);
  /* 字の場所を押せるように（AUDIT 9 の段5）：札が名指す所はどれも開く。頁なら紙を閉じて移り、紙なら上に重ねる。 */
  const pl = await page.evaluate(async (id) => {
    const S = KN.screens.social, wait = () => window.__quiet(), out = [], q = (s) => [...document.querySelectorAll(s)];
    const s = (c) => ({ key: `${c.id}|p:${id.a}|2027`, cardId: c.id, title: c.title, text: c.suggestion, why: [], target: "person", personId: id.a, householdId: id.h, date: "2027-02-01", dueDate: "2027-02-01", startDate: "2027-01-01", status: "open", owner: "self" });
    for (const c of KN.socialSeed.cards.filter((x) => KN.socialSeed.places[x.id])) {
      S.toFace("home"); await wait();
      const n0 = (S.suggSheet(s(c)), q(".sheet .sc-places button").length); KN.ui.closeSheets(); await wait();
      const went = [];
      for (let i = 0; i < n0; i++) {
        S.toFace("home"); await wait(); S.suggSheet(s(c)); await wait();
        const b = q(".sheet .sc-places button")[i]; b.click(); await wait();
        went.push(q(".sheet.is-open").length === 2 ? "紙" : q(".sheet.is-open").length ? "動かない" : S.face()); while (KN.ui.closeSheets()) await wait(); await wait();
      }
      out.push(`${c.id.split(".").pop()}=${went.join("+")}`);
    }
    return out.join(" ");
  }, ID);
  t.check("札が名指す場所はどれも押すと開く（金額の目安・年賀状の表・決めたこと・ほしい物…）", !/動かない|=( |$)|home/.test(pl.replace(/(nendomatsu|shinnendo|tanaoroshi|choju)=\S*/g, "")) && /otoshidama=rates/.test(pl) && /nengajo=greet/.test(pl) && /kodomo-nisa=decided/.test(pl) && /birthday=紙/.test(pl), pl);
  const bd = await page.evaluate((id) => { KN.store.social.update("people", id, { birthDate: "2018-01-10" }); const s = KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey(), { all: true }).find((x) => x.cardId === "age.birthday" && x.personId === id); KN.screens.social.suggSheet(s); return s.key; }, ID.a);
  await calm(page); await page.fill(yenAt(1), "2500"); await page.evaluate(() => document.activeElement.blur()); await calm(page);
  const b1 = [(await see()).rows.join(), await page.evaluate((k) => KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey(), { all: true }).find((x) => x.key === k).status, bd)];
  await page.click(dot(1)); await calm(page);
  const b2 = [(await see()).rows.join(), await page.evaluate((k) => KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey(), { all: true }).find((x) => x.key === k).status, bd)];
  t.check("相手の決まった札：額だけなら済にしない・丸で渡したら済", b1.join() === "未定||¥2,500|金額|false,open" && /^誕生日\|.*\|true$/.test(b2[0]) && b2[1] === "done", JSON.stringify([b1, b2]));

  /* ---- お年玉は一つの記録（AUDIT 9 の段3）：帰省の紙・ひとこと・人の頁・目安・交際費・札の済 ---- */
  await page.evaluate(() => [...document.querySelectorAll(".sheet .js-close")].pop().click()); await calm(page);
  const T = await page.evaluate((id) => KN.store.social.add("trips", { name: "試験の帰省", start: "2026-12-30", end: "2027-01-03", householdId: id.h, fare: 20000, toshidama: [{ personId: id.c, amount: 1500 }] }).id, ID);
  const closeTop = async () => { await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .js-close")].pop().click()); await calm(page); };
  const inTrip = () => page.evaluate(() => { const f = document.querySelector(".sc-trip-form .js-to"); return [f.hidden, (f.querySelector(".sc-row-hit") || { textContent: "" }).textContent.replace(/\s+/g, ""), (f.querySelector(".js-old") || { textContent: "" }).textContent].join("|"); });
  await page.evaluate((id) => KN.socialTies.tripSheet(id), T); await calm(page);
  const r0 = await inTrip();
  await page.click(".sc-trip-form .js-to .sc-row-hit"); await calm(page);
  const r1 = (await see()).rows;
  await page.fill(yenAt(1), "5000"); await page.evaluate(() => document.activeElement.blur()); await calm(page); await closeTop();
  const r2 = await inTrip();
  await save(page);
  const r3 = await page.evaluate((id) => { const x = KN.store.social.get("trips", id), l = KN.socialTies.tripLine(x); return [x.toshidama.length, x.toshidama[0].amount, l.total].join(); }, T);
  t.check("帰省の紙のお年玉：行事の紙と同じ記録の一行。押すとその紙で直せて、戻ると新しい額。前に帰省へ書いた額は読むだけ（行事の紙では薄く・記録は移さず消さず）",
    r0 === "false|2人・¥6,000新札千円×6|以前の入力：試験 末甥 ¥1,500" && r1[2] === "試験 末甥|1歳児・目安 ¥2,000||¥1,500|false" && r2.startsWith("false|2人・¥7,000") && r3 === "1,1500,20000", JSON.stringify([r0, r1, r2, r3]));
  const far = await page.evaluate(() => { const P = KN.socialPlan, of = (start, end, toshidama) => P.tripPart(() => ({ start, end, toshidama })).el.hidden; return [of("2026-08-10", "2026-08-15"), of("2027-01-20", ""), of("2026-08-10", "", [{ personId: "x", amount: 1000 }])].join(); });
  t.check("夏の帰省にはお年玉を出さない（前に書いた額があれば読める）", far === "true,false,false", far);
  const memos = () => page.evaluate(() => KN.store.social.list("inbox").map((x) => x.text).join("|"));
  await goFace(page, "home");
  await addBy(page, "末甥にお年玉 1000円"); const s1 = await gifts();
  await press(page, "元に戻す"); const s2 = await gifts();
  await addBy(page, "末甥へ1200円、弟甥に2500円のお年玉"); const s3 = await gifts();
  await press(page, "元に戻す"); const s4 = await gifts();
  await addBy(page, "お年玉 末甥 1000円 1/1"); const s5 = await gifts();
  await addBy(page, "知らない子にお年玉 3000円"); await addBy(page, "姉からお年玉 3000円"); const s6 = await gifts(), mm = await memos();
  t.check("ひとこと「◯◯にお年玉 1000円」：渡す日の渡す予定へ（元に戻せる）。何人でも・もう書いた相手は額だけ直す。暮れの「1/1」は次の元日",
    s1.length === 3 && s1.includes("planned,試験 末甥,1000,2027-01-03,会") && s2.length === 2 && s3.length === 3 && s3.includes("planned,試験 弟甥,2500,2027-01-03,会") && s3.includes("planned,試験 末甥,1200,2027-01-03,会")
    && s4.join() === s2.join() && s5.includes("planned,試験 末甥,1000,2027-01-01,"), JSON.stringify([s1, s2, s3, s4, s5]));
  t.check("ひとこと：知らない名前・もらったお年玉は、渡す側へ入れない", s6.join() === s5.join() && mm === "知らない子にお年玉 3000円", JSON.stringify([s6, mm]));
  const st = () => page.evaluate(() => KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey(), { all: true, horizon: 400 }).filter((x) => x.cardId === "annual.otoshidama").map((x) => `${x.date}:${x.status}`).join());
  const cap = () => page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .hero-cap")].pop().textContent);
  await find("annual.otoshidama"); await calm(page);
  await page.click(dot(1)); await page.click(dot(2)); await calm(page); const d2 = [await st(), await cap()];
  await page.click(dot(3)); await calm(page); const d3 = [await st(), await cap()];
  await page.click(dot(3)); await calm(page); const d4 = [await st(), await cap()];
  await page.click(dot(3)); await calm(page); await closeTop();
  const left = await page.evaluate(() => KN.store.social.list("suggestions").filter((x) => /otoshidama/.test(x.occurrenceKey || "")).length);
  t.check("全員に渡したら札も完了（その場で頭にも出る）。一人でも外せば戻る。完了の印は書かない",
    /2027-01-01:open/.test(d2[0]) && !/完了/.test(d2[1]) && /2027-01-01:done/.test(d3[0]) && /・完了$/.test(d3[1]) && /2027-01-01:open/.test(d4[0]) && !/完了/.test(d4[1]) && left === 0, JSON.stringify([d2, d3, d4, left]));
  const one = await page.evaluate((id) => {
    const V = KN.social, L = KN.store.social, P = L.list("people"), G = L.list("gifts"), ctx = { people: P, households: L.list("households"), gifts: G.filter((g) => (g.date || "") < "2026-12"), customs: L.list("customs"), today: KN.util.todayKey() };
    const last = (personId, occasion) => (V.checkOf({ personId, occasion }, ctx).last || {}).amount || 0, act = V.actualsOf(G, { people: P, today: "2030-12-26" });
    return { sum: V.expenseSummary(V.expenseOf(G, 2027), { people: P, households: L.list("households") }).total, last: [last(id.a, "お年玉"), last(id.b, "お年玉"), last(id.b, "お歳暮")].join(), act: Object.keys(act).filter((k) => /お年玉/.test(k)).sort().map((k) => `${k}:${act[k].join("+")}`).join("|") };
  }, ID);
  await goFace(page, "expense"); const ex = await page.evaluate(() => document.querySelector("#screen-social .sc-expense").textContent.replace(/\s+/g, ""));
  await page.evaluate((id) => KN.screens.social.openPerson(id), ID.a); await calm(page);
  const pg = await page.evaluate(() => [...document.querySelectorAll('#screen-social .sc-sheet:not(.sc-ghost) .sc-row[data-kind="gift"]')].map((r) => r.textContent.replace(/\s+/g, "")).join("|"));
  t.check("同じ額が 交際費・人の頁・目安の実績に出る。前回は本人のもの（きょうだいの額を出さない）。実績は渡した日の学齢で",
    one.sum === 10500 && one.last === "3000,0,0" && one.act === "お年玉／小学生の甥:5000+3000|お年玉／未就学の甥:2000+1000" && /¥10,500/.test(ex) && /¥5,000/.test(pg), JSON.stringify([one, ex, pg]));
});

/* お年玉を、あげた分もわが子がもらった分も一枚で（js/social-plan.js の giveList・takenOf）。過ぎてから書く1月2日に見る。 */
part("お年玉", { at: [2027, 1, 2] }, async ({ page, t }) => {
  const ID = await page.evaluate(() => {
    const L = KN.store.social, H = (n) => L.add("households", { name: n }).id, P = (n, x) => L.add("people", { displayName: n, ...x }).id, to = (id, kind) => ({ relations: [{ toPersonId: id, kind }] });
    const mine = H("試験の家"), ha = H("試験の姉の家"), hb = H("試験の実家"), hc = H("試験の友の家");
    const me = P("架空 自分", { roles: ["self"], householdId: mine, birthDate: "1988-04-10" }), kid = P("架空 娘", { roles: ["child"], sex: "female", householdId: mine, birthDate: "2024-02-10" });
    const pa = P("架空 父", { sex: "male", householdId: hb }), ma = P("架空 母", { sex: "female", householdId: hb });
    L.update("people", me, { relations: [{ toPersonId: pa, kind: "parent" }, { toPersonId: ma, kind: "parent" }] });
    const sis = P("試験 姉", { sex: "female", householdId: ha, ...to(me, "sibling") }), a = P("試験 甥", { sex: "male", householdId: ha, birthDate: "2018-06-01", ...to(sis, "parent") }), b = P("試験 姪", { sex: "female", householdId: ha, birthDate: "2021-05-01", ...to(sis, "parent") });
    const f = P("試験 友", { householdId: hc, tie: "friend" }), g = P("試験 友の子", { householdId: hc, birthDate: "2022-05-01", tie: "friend" });
    KN.app.showScreen("social"); KN.screens.social.toFace("home");
    return { kid, pa, ma, a, b, f, g, ha, hb, hc };
  });
  await calm(page);
  const see = () => page.evaluate(() => [...document.querySelectorAll(".sheet .sc-give")].map((g) => `${g.closest(".field").getAttribute("aria-label")}：${[...g.querySelectorAll(".sc-prep-row")].map((r) => [r.querySelector(".sc-row-text").textContent, r.querySelector(".js-yen").value || r.querySelector(".js-yen").placeholder, r.querySelector(".check").getAttribute("aria-checked") === "true" ? "済" : ""].join("|")).join("／")}${g.querySelector(".js-sum").hidden ? "" : `＝${g.querySelector(".js-sum").textContent}`}`));
  const gifts = () => page.evaluate(() => KN.store.social.list("gifts").map((g) => [g.direction, g.date, (g.personIds || []).map((i) => KN.store.social.get("people", i).displayName).join("+") || KN.store.social.get("households", g.householdId).name, g.amount, g.occasion, g.direction === "received" ? [g.nameOn, KN.store.social.get("people", g.childId).displayName, g.thanks, g.returnPolicy].join("・") : ""].join()).sort());
  const yen = (n) => page.click(`.sheet .sc-yens [data-yen="${n}"]`), rest = async () => { await page.evaluate(() => document.activeElement.blur()); await calm(page); };
  await page.click("#dock .js-new"); await calm(page); await page.click('.sheet .sc-add-tile[data-add="toshi"]'); await calm(page);
  const s0 = await see(), g0 = (await gifts()).length;
  t.check("＋の「お年玉」から一枚に：記録が無くても親戚の子と、わが子にくれる近い家が並ぶ（友人は出さない・書くまで記録しない）", s0.join("‖") === "あげた：試験 甥|金額|／試験 姪|金額|‖もらった：試験の実家|金額|／試験の姉の家|金額|" && g0 === 0, JSON.stringify([s0, g0]));
  await page.click(".sheet .sc-give .js-yen >> nth=0"); await yen(5000); await yen(3000); await yen(10000); await page.keyboard.type("7,000"); await page.keyboard.press("Enter"); await rest();
  const s1 = await see(), g1 = await gifts();
  t.check("額の札を押すたびに次の人へ、あげた の最後から もらった へ続く。渡す日が来ていれば「あげた」、もらった分はわが子の物（お礼まだ）", s1.join("‖") === "あげた：試験 甥|¥5,000|済／試験 姪|¥3,000|済＝2人・¥8,000・新札 5千円×1・千円×3‖もらった：試験の実家|¥10,000|済／試験の姉の家|¥7,000|済＝2件・¥17,000"
    && g1.join("／") === "given,2027-01-02,試験 姪,3000,お年玉,／given,2027-01-02,試験 甥,5000,お年玉,／received,2027-01-02,試験の姉の家,7000,お年玉,child・架空 娘・none・notRequired／received,2027-01-02,試験の実家,10000,お年玉,child・架空 娘・none・notRequired", JSON.stringify([s1, g1]));
  const add = (i) => page.evaluate((n) => document.querySelectorAll(".sheet .sc-give")[n].querySelector(".js-add").click(), i);
  const top = () => page.locator(".sheet.is-open").last(), tap = (id) => top().locator(`[data-id="${id}"]`).last().click(), ok = async () => { await top().locator(".js-ok").click(); await calm(page); }, on = (id) => top().locator(`[data-id="${id}"][aria-pressed="true"]`).count();
  await add(0); await calm(page);
  const had = [await top().locator(`[data-id="${ID.a}"]`).count(), await top().locator(`[data-id="${ID.kid}"]`).count()].join();
  /* 足もとの「決定」は、一覧をどこまで送っても紙の底（一覧の箱が縮むと、途中に浮いて顔に被った）。 */
  const foot = await page.evaluate(() => { const s = [...document.querySelectorAll(".sheet.is-open")].pop(), b = s.querySelector(".sheet-body"), a = s.querySelector(".sc-all"), x = document.createElement("div"); x.style.height = "1500px"; a.append(x);
    const at = [0, 400, 99999].map((y) => { b.scrollTop = y; return Math.round(s.getBoundingClientRect().bottom - s.querySelector(".sheet-foot").getBoundingClientRect().bottom); }); const fit = a.scrollHeight <= a.offsetHeight + 1; x.remove(); b.scrollTop = 0; return [...at, fit].join(); });
  t.check("人を選ぶ一枚：どこまで送っても「決定」は紙の底", foot === "0,0,0,true", foot);
  await tap(ID.g); await tap(ID.ma); await ok();
  await add(1); await calm(page); await tap(ID.hc); await tap(ID.f); await tap(ID.g); await ok();
  const s2 = await see(), g2 = (await gifts()).length;
  await page.click('.sheet .sc-give >> nth=0 >> .sc-prep-row:has-text("試験 友の子") >> .js-yen'); await yen(1000); await rest();
  const s3 = await see();
  t.check("＋追加：何人でも・人も家も一緒に選べて、行は一人（一軒）ずつ別々。額だけ打てばよい（書いた人とわが家は出さない）", had === "0,0" && g2 === 4 && /架空 母\|金額\|/.test(s2[0]) && /試験 友の子\|金額\|/.test(s2[0]) && ["試験の友の家", "試験 友", "試験 友の子"].every((n) => s2[1].includes(`${n}|金額|`)) && /試験 友の子\|¥1,000\|済/.test(s3[0]), JSON.stringify([had, g2, s2, s3]));
  await add(1); await calm(page); const on0 = [await on(ID.hc), await on(ID.f), await on(ID.g)].join(); await tap(ID.f); await tap(ID.g); await ok();
  await add(0); await calm(page); await tap(ID.ma); await ok();
  const s4 = await see();
  t.check("まだ書いていない相手は選んだ姿で出て、外せば一覧から消える", on0 === "1,1,1" && !/友の子|試験 友\|/.test(s4[1]) && /試験の友の家/.test(s4[1]) && !/架空 母/.test(s4[0]), JSON.stringify([on0, s4]));
  /* 額の札：欄を離れたら、何を押して離れてもしまう。丸は、打った額で付いたばかりなら外さない。 */
  const strip = () => page.evaluate(() => document.querySelectorAll(".sc-yens").length), yenOf = (name) => page.click(`.sheet .sc-prep-row:has-text("${name}") .js-yen`);
  const left = [];
  for (const go of [() => page.click(".sheet .hero-title, .sheet .sheet-title"), () => page.click(".sheet .js-own .chip"), () => page.click('.sheet .sc-prep-row:has-text("試験 姪") .check')]) { await yenOf("試験 甥"); left.push(await strip()); await go(); await calm(page); await page.waitForTimeout(60); left.push(await strip()); }
  await page.click('.sheet .sc-prep-row:has-text("試験 姪") .check'); await yenOf("試験 甥"); await page.click('.sheet .sc-prep-row:has-text("試験 姪") .sc-prep-hit'); await calm(page); left.push(await strip()); await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .js-close")].pop().click()); await calm(page);
  await yenOf("試験 甥"); await yenOf("試験 姪"); left.push(await strip()); await rest(); left.push(await strip());
  t.check("額の札は打っている行だけ。題・札・丸・名を押しても、欄を離れたらしまう（次の額の欄へは移る）", left.join() === "1,0,1,0,1,0,0,1,0", left.join());
  await yenOf("試験の友の家"); await page.keyboard.type("4000"); await page.click('.sheet .sc-prep-row:has-text("試験の友の家") .check'); await calm(page);
  const s7 = await see(), g7 = (await gifts()).some((x) => /友の家,4000/.test(x));
  await page.click('.sheet .sc-prep-row:has-text("試験の友の家") .check'); await calm(page); const g8 = (await gifts()).some((x) => /友の家/.test(x));
  t.check("額を打ってすぐ丸を押しても、付いたまま（消えない）。もう一度で外れる", /試験の友の家\|¥4,000\|済/.test(s7[1]) && g7 && !g8, JSON.stringify([s7, g7, g8]));
  const dot = (name) => page.click(`.sheet .sc-prep-row:has-text("${name}") .check`);
  await dot("試験の姉の家"); await calm(page); const g3 = await gifts();
  await page.click('.sheet .sc-prep-row:has-text("試験 友の子") .js-yen'); await page.fill('.sheet .sc-prep-row:has-text("試験 友の子") .js-yen', ""); await rest();
  const g4 = await gifts();
  t.check("もらった の丸を外すと消え、いま打ったばかりの額は空にすれば無かったことに", g3.length === 4 && !g3.some((x) => /姉の家/.test(x)) && g4.length === 3 && !g4.some((x) => /友の子/.test(x)), JSON.stringify([g3, g4]));
  await page.evaluate(() => KN.ui.closeSheets()); await calm(page);
  /* ほかの紙で入れた分も同じ一枚に（二度書かせない）。ひとことの「◯◯からお年玉」はわが子の物に。 */
  await addBy(page, "架空 父からお年玉 3000円");
  const own = (await gifts()).find((x) => /架空 父/.test(x));
  await page.evaluate((id) => KN.store.social.add("gifts", { direction: "received", personIds: [], householdId: id, item: "", amount: 2000, occasion: "お年玉", date: "2027-01-02", nameOn: "couple" }), ID.ha);
  const next = await page.evaluate(() => { KN.screens.social.suggSheet(KN.socialPlan.toshiOf(2028)); }); await calm(page);
  const s5 = await see(); await page.evaluate(() => KN.ui.closeSheets()); await calm(page);
  await page.evaluate(() => { KN.screens.social.suggSheet(KN.socialPlan.toshiOf(2027)); }); await calm(page);
  const s6 = await see();
  t.check("ほかの口で入れた分も並ぶ・次の年は前の額が薄く出て、丸を押せばそのまま", /^received,2027-01-02,架空 父,3000,お年玉,child・架空 娘/.test(own || "") && /架空 父\|¥3,000\|済/.test(s6[1]) && /姉の家\|¥2,000\|済/.test(s6[1]) && /甥\|¥5,000\|(／|$)/.test(s5[0]) && /実家\|¥10,000\|(／|$)/.test(s5[1]), JSON.stringify([own, s5, s6, next]));
  /* 前の記録の額を空にすれば消え、その場で元に戻せる。外した相手は読み直しても出ない。連名の前の年は、家から一つ。 */
  await page.evaluate(() => KN.ui.closeSheets()); await calm(page);
  await page.evaluate((id) => { const L = KN.store.social; L.add("gifts", { direction: "received", personIds: [id.pa, id.ma], householdId: id.hb, item: "", amount: 9000, occasion: "お年玉", date: "2026-01-02", nameOn: "child", childId: id.kid }); L.setSettings({ toshiOff: [...(L.settings().toshiOff || []), `|${id.b}`] }); KN.store.flush && KN.store.flush(); }, ID);
  await page.waitForTimeout(300); await page.reload(); await page.waitForFunction(() => window.KN && KN.socialPlan && KN.app.activeScreen()); await calm(page);
  await page.evaluate(() => { KN.app.showScreen("social"); KN.store.social.list("gifts").filter((g) => g.date > "2027" && g.direction === "received").forEach((g) => KN.store.social.remove("gifts", g.id)); KN.screens.social.suggSheet(KN.socialPlan.toshiOf(2027)); }); await calm(page);
  const s8 = await see();
  await yenOf("試験 甥"); await page.keyboard.press("Control+A"); await page.keyboard.press("Delete"); await rest(); const s9 = await see(), a9 = await acts(page);
  await press(page, "元に戻す"); await page.waitForTimeout(60); const s10 = await see();
  t.check("額を空にすれば記録ごと消え、元に戻せる。外した相手は読み直しても出ない（書いた記録は出る）・連名の前回は家から一つ", /試験の実家\|¥9,000\|/.test(s8[1]) && !/架空 父・/.test(s8[1]) && /甥\|金額\|(／|$|＝)/.test(s9[0]) && a9 === "元に戻す" && /甥\|¥5,000\|済/.test(s10[0]) && /姪\|¥3,000\|済/.test(s10[0]), JSON.stringify([s8, s9, a9, s10]));
  const owe = await page.evaluate(() => { const R = KN.socialRules, S = KN.screens.social; return [R.suggestionsOf(S.ruleCtx(), KN.util.todayKey(), { all: true }).filter((s) => s.giftId).length, KN.store.social.list("gifts").filter((g) => g.direction === "received" && g.thanks !== "none").length, KN.social.thanked({ occasion: "誕生日", thanks: "none" })].join(); });
  t.check("お年玉のお礼は待たない（前に入れた分も。記録は書き替えない）。ほかの行事は前のまま", owe === "0,0,false", owe);
  const season = await page.evaluate(() => ["2026-12-10", "2026-12-11", "2027-01-31", "2027-02-01"].map((d) => KN.socialPlan.toshiNow(d)).join());
  t.check("＋の札は 12/11〜1/31 だけ（暮れは次の年のぶん）", season === ",2027,2027,", season);
});

part("仕上げ", { at: [2026, 12, 26] }, async ({ page, t }) => {
  const ID = await page.evaluate(() => {
    const L = KN.store.social, h = L.add("households", { name: "試験の実家" });
    L.add("people", { displayName: "架空の自分", roles: ["self"] });
    const k = L.add("people", { displayName: "架空の祖母", householdId: h.id });
    L.add("gifts", { direction: "given", personIds: [k.id], item: "お年玉", occasion: "お年玉", amount: 3000, date: "2026-12-23" });
    const r = L.add("suggestions", { title: "架空の年越し", dueDate: "2027-01-01", startDate: "2027-01-01", status: "open", source: "ai" });
    L.add("playbooks", { key: `rec:${r.id}`, name: "架空の年越し", steps: [{ id: "a", text: "架空の準備", offsetDays: -10 }] });
    return { k: k.id };
  });
  await page.evaluate(() => KN.app.showScreen("social")); await calm(page);
  await goFace(page, "log");
  const log = await page.evaluate(() => document.querySelector("#screen-social .sc-log").textContent);
  t.check("同じ字を二度言わない（品物が「お年玉」なら、副にきっかけを重ねない）", !/へ・お年玉/.test(log), log);
  await goFace(page, "people");
  const gap = await page.evaluate(() => { const x = (e) => Math.round(e.getBoundingClientRect().left), one = (q) => [...new Set([...document.querySelectorAll(q)].map(x))].join(); return [one("#screen-social .sc-hh .sc-hh-h > b"), one("#screen-social .sc-hh .sc-faces li:first-child")]; });
  t.check("家の名・一人目の顔は、名の長さと人数によらず、それぞれ同じ左の端から", gap[0] === "20" && /^\d+$/.test(gap[1]) && +gap[1] > 90, JSON.stringify(gap));
  /* 行事の紙の相談・決定と、人の頁 */
  const link = await page.evaluate((id) => {
    const L = KN.store.social, x = KN.screens.social.ruleCtx && KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), KN.util.todayKey()).find((s) => s.cardId === "annual.otoshidama");
    const about = x ? x.key.split("|").slice(0, 2).join("|") : "試験|-";
    L.add("agenda", { text: "架空の相談", personIds: [id] });
    L.add("decisions", { text: "架空の決定", date: "2026-12-01", personIds: [id], about });
    const s = L.add("spots", { name: "架空の公園", kind: "play", personIds: [id] });
    KN.screens.social.openPerson(id);
    return { spot: s.id, about, found: !!x };
  }, ID.k);
  await calm(page);
  const pg = await page.evaluate(() => document.querySelector("#screen-social .sc-sheet:not(.sc-ghost) .sc-person").textContent);
  t.check("人を付けた相談・決めたこと・行きたい所が、その人の頁に出る", /架空の相談/.test(pg) && /架空の決定/.test(pg) && /架空の公園/.test(pg), pg);
  /* 行きたい所の予定が過ぎたら「行った」。記録の wentOn は書かない。戻すと結びが外れる */
  const went = await page.evaluate((id) => {
    const L = KN.store.social, of = () => KN.socialOps.wentDays()(L.get("spots", id));
    const r = L.add("interactions", { date: "2027-01-05", personIds: [], spotId: id }), before = of();
    L.update("interactions", r.id, { date: "2026-12-20" });
    return { before, after: of(), wrote: L.get("spots", id).wentOn, r: r.id };
  }, link.spot);
  t.check("作った予定が過ぎたら「行った」（写さず引く）", went.before === null && went.after === "2026-12-20" && went.wrote === null, JSON.stringify(went));
  await goFace(page, "spots");
  await page.click('#screen-social .sc-went summary'); await calm(page);
  await page.click('#screen-social .sc-went .check'); await calm(page);
  const back = await page.evaluate((r) => KN.store.social.get("interactions", r).spotId, went.r);
  await press(page, "元に戻す");
  const again = await page.evaluate((r) => KN.store.social.get("interactions", r).spotId, went.r);
  t.check("「行きたい所」に戻すと予定との結びが外れ、元に戻すで戻る", back === null && again === link.spot, JSON.stringify([back, again]));
  /* 一覧の行の次の準備 */
  await goFace(page, "home");
  const home = await page.evaluate(() => [...document.querySelectorAll("#screen-social .sc-next")].map((n) => n.textContent.replace(/\s+/g, "")));
  t.check("一覧の行に次の準備が一つ出る（過ぎた期限は言わない）", home.some((x) => x === "準備：架空の準備"), JSON.stringify(home));
});

/* social に切り替えた やること（AUDIT 10節の段1）：記録は daily の一件のまま。 */
part("用事", { at: [2026, 12, 26] }, async ({ page, t }) => {
  const L = (fn, a) => page.evaluate(fn, a);
  /* ---------- 人が居ないうち・切り替えないうち ---------- */
  const bare = await L(() => { KN.app.showScreen("todo"); const r = KN.store.addTodo({ title: "母に電話", due: "2026-12-26" }); window.ID = { bare: r.id }; return "social" in r; });
  await L(() => KN.screens.todo.open(ID.bare)); await calm(page);
  const noRow = await page.$$eval(".sheet .js-row-social", (x) => x.length);
  t.check("social に人が居なければ、紙にも長押しにも出ない。欄も足さない", !bare && noRow === 0
    && !(await L(() => JSON.stringify(KN.screens.todo.rowMenu(ID.bare, null)))).includes("social"), JSON.stringify({ bare, noRow }));
  await page.keyboard.press("Escape"); await calm(page);
  await L(() => { const S = KN.store, K = S.social, h = K.add("households", { name: "架空の家" }), z = K.add("households", { name: "架空の実家" });
    const me = K.add("people", { displayName: "架空 太郎", roles: ["self"], householdId: h.id }), mom = K.add("people", { displayName: "架空 和子", roles: ["parent"], householdId: z.id, keepInTouchDays: 30, lastContact: "2026-11-01" });
    const ken = K.add("people", { displayName: "見本 健", roles: ["friend"] });
    Object.assign(ID, { h: h.id, z: z.id, me: me.id, mom: mom.id, ken: ken.id }); });
  await calm(page);
  const keep = () => L(() => KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), "2026-12-26").some((s) => s.cardId === "interval.keep-in-touch" && s.personId === ID.mom && s.date === "2026-12-26"));
  const rowsAt = async (f, sel) => { await L((x) => { KN.app.showScreen("social"); KN.screens.social.toFace(x); }, f); await calm(page); return rowsIn(page, sel); };
  const personRows = async (id, sel) => { await L((x) => { KN.app.showScreen("social"); KN.screens.social.openPerson(ID[x]); }, id); await calm(page); return rowsIn(page, sel); };
  const has = (xs, w) => xs.filter((x) => x.includes(w)).length;
  t.check("名のある題を書いただけでは、social のどこにも出ない（連絡の目安もそのまま）", !has(await rowsAt("home", ""), "母に電話") && !has(await personRows("mom", ""), "母に電話") && await keep());

  /* ---------- 紙のスイッチ ---------- */
  const before = await L(() => JSON.stringify(KN.store.getTodo(ID.bare)));
  await L(() => { KN.app.showScreen("todo"); KN.screens.todo.open(ID.bare); }); await calm(page);
  await page.fill(".sheet .js-memo", "x"); await page.fill(".sheet .js-memo", ""); await page.click(".sheet .js-save"); await calm(page);
  t.check("切り替えずに保存しても、social の欄は付かない", !(await L(() => "social" in KN.store.getTodo(ID.bare))) && !before.includes("social"));
  await L(() => KN.screens.todo.open(ID.bare)); await calm(page);
  await page.click(".sheet .js-soc-sw"); await page.click(".sheet .js-soc-who"); await calm(page);
  await page.click(`.sheet .sc-link .js-who [data-id="${await L(() => ID.mom)}"]`);
  const occ = await page.$$eval(".sheet .sc-link .js-occ .chip", (x) => x.map((b) => b.dataset.id));
  await L(() => { const x = [...document.querySelectorAll(".sheet.is-open")].pop(); x.querySelector(".sheet-close, .js-close, [aria-label='閉じる']").click(); }); await calm(page);
  const said = await page.textContent(".sheet .js-soc-who");
  await page.click(".sheet .js-save"); await calm(page);
  const link = await L(() => KN.store.getTodo(ID.bare).social);
  t.check("紙の「social」を入れて相手を選ぶと、結びは選んだものだけ持つ", said.includes("架空 和子") && JSON.stringify(link) === JSON.stringify({ personIds: [await L(() => ID.mom)] }), JSON.stringify({ said, link }));
  t.check("選べる行事に お年玉 があり、連絡やお礼は入らない", occ.includes("annual.otoshidama|self") && !occ.some((x) => /interval|gift-received/.test(x || "")), occ.join());

  /* ---------- 各面に一つずつ・daily では二つ並ばない ---------- */
  await L(() => { const S = KN.store; ID.pre = S.addTodo({ title: "新札を下ろす", due: "2026-12-28", social: { about: "annual.otoshidama|self" } }).id;
    ID.ev = S.addTodo({ title: "架空の食事会", due: "2026-12-30", time: "18:00", kind: "event", social: { personIds: [ID.ken] } }).id; });
  await calm(page);
  const home = await rowsAt("home", ".sc-todo"), plan = await rowsIn(page, ".sc-plans"), person = await personRows("mom", ".sc-ahead"), ken = await personRows("ken", ".sc-ahead");
  t.check("これから：やることは「やること」に、予定は「今後の予定」に一つずつ", has(home, "母に電話") === 1 && has(home, "新札を下ろす") === 1 && has(plan, "母に電話") === 0 && has(plan, "架空の食事会") === 1 && has(home, "架空の食事会") === 0, JSON.stringify({ home, plan }));
  await rowsAt("home", "");
  const lead = await L(() => { const li = [...document.querySelectorAll("#screen-social .sc-todo .sc-row")].find((x) => x.textContent.includes("新札を下ろす")), e = li && li.querySelector(".sc-ped");
    return e ? { own: !!e.querySelector(".p-icon, .todo-dot"), ui: !!e.querySelector(".ui-ico") } : null; });
  t.check("相手の無い用事の左は daily と同じ用事の絵（✓ にしない。丸と二つに見える）", !!lead && lead.own && !lead.ui, JSON.stringify(lead));
  await personRows("ken", "");
  t.check("人の頁に出る（相手の人だけ）", has(person, "母に電話") === 1 && has(ken, "架空の食事会") === 1 && has(ken, "母に電話") === 0, JSON.stringify({ person, ken }));
  await rowsAt("home", ""); await page.click("#screen-social .js-mode"); await calm(page);
  t.check("カレンダーの今日に一つ", has(await rowsIn(page, ".sc-cal"), "母に電話") === 1);
  await page.click("#screen-social .js-mode"); await calm(page);
  await L(() => { const S = KN.screens.social; S.suggSheet(KN.socialRules.suggestionsOf(S.ruleCtx(), "2026-12-26", { all: true }).find((s) => s.cardId === "annual.otoshidama")); }); await calm(page);
  const inPrep = () => page.$$eval(".sheet .sc-prep .sc-row", (x) => x.map((r) => `${r.querySelector(".sc-row-text").textContent}${r.classList.contains("is-done") ? "済" : ""}`).join());
  const prep0 = await inPrep();
  await page.click(".sheet .sc-prep .sc-row .check"); await L(() => new Promise((r) => setTimeout(r, KN.motion.ms("--m-check") + 60))); await calm(page);
  const prep1 = await inPrep(), doneIt = await L(() => KN.store.getTodo(ID.pre).done);
  await press(page, "元に戻す");
  t.check("行事の紙の「準備」に出て、丸で daily も済む。元に戻すで両方戻る", prep0 === "新札を下ろす" && prep1 === "新札を下ろす済" && doneIt && await inPrep() === "新札を下ろす" && !(await L(() => KN.store.getTodo(ID.pre).done)), JSON.stringify({ prep0, prep1, doneIt }));
  await page.keyboard.press("Escape"); await calm(page);
  await L(() => KN.app.showScreen("todo")); await calm(page);
  const board = await page.$$eval("#screen-todo .tl-row, #screen-todo .sd-row", (x) => x.map((r) => r.textContent.replace(/\s+/g, "")).filter((s) => s.includes("母に電話")).length);
  const face = await page.$eval(`#screen-todo .tl-tile[data-todo-id="${await L(() => ID.bare)}"] .tl-who`, (e) => e.textContent).catch(() => "");
  const outs = await L(() => { const G = KN.socialLog; return [G.future("2026-12-26"), G.past("2026-12-26"), KN.socialFind.hits("電話").flatMap((g) => g.list), KN.searchAll.find("電話", "social").groups.flatMap((g) => g.rows)].map((x) => x.filter((y) => y.kind === "todo" || y.title === "母に電話").length).join(); });
  t.check("daily では一つだけ・升の右下に相手の顔・知らせや .ics が引く既定には入らない", board === 1 && face === "和" && outs === "0,0,0,1", JSON.stringify({ board, face, outs }));

  /* ---------- 終日の予定の丸：当日に済ませる ---------- */
  await L(() => { const s = KN.store, add = (title, endDay) => s.addTodo({ title, kind: "event", due: "2026-12-26", endDay, social: { personIds: [ID.mom] } }).id;
    ID.day = add("架空の墓参り", null); ID.long = add("架空の滞在", "2026-12-28"); }); await calm(page);
  await rowsAt("home", "");
  const circle = (id) => page.evaluate((k) => !!document.querySelector(`#screen-social .sc-sheet:not(.sc-ghost) .sc-plans [data-id="${ID[k]}"] .check`), id);
  const marks = [await circle("day"), await circle("long")];
  t.check("終日の予定は当日から丸。数日の予定は終わりの日まで無い", marks.join() === "true,false", marks.join());
  if (marks[0]) await tick(page, `#screen-social .sc-plans [data-id="${await L(() => ID.day)}"] .check`);
  t.check("当日に丸で済む", await L(() => KN.store.getTodo(ID.day).done));
  await L(() => { KN.store.removeTodo(ID.day); KN.store.removeTodo(ID.long); }); await calm(page);

  /* ---------- 済ませる・連絡の目安 ---------- */
  t.check("日を決めた用事だけで、その人の「連絡」は今日から消える", !(await keep()));
  await rowsAt("home", "");
  await tick(page, `#screen-social .sc-todo [data-id="${await L(() => ID.bare)}"] .check`);
  const done = await L(() => { const r = KN.store.getTodo(ID.bare); return r.done && !!r.doneAt; }), log = await rowsAt("log", ".sc-log");
  t.check("social の丸で daily の一件が済み、記録へ移る。連絡も消えたまま", done && has(log, "母に電話") === 1 && !has(await rowsAt("home", ".sc-todo"), "母に電話") && !(await keep()), JSON.stringify(log));
  await L(() => KN.store.toggleTodo(ID.bare)); await calm(page);
  t.check("daily で未完了に戻すと、social でも戻る", has(await rowsAt("home", ".sc-todo"), "母に電話") === 1 && !has(await rowsAt("log", ".sc-log"), "母に電話"));
  await L(() => { KN.store.skipTodo(ID.bare); }); await calm(page);
  t.check("「できなかった」は記録にも連絡の目安にも数えない", !has(await rowsAt("log", ""), "母に電話") && await keep());

  /* ---------- くり返し・複製・この回のみ・統合・読み直し ---------- */
  const rep = await L(() => { const S = KN.store, G = KN.socialLog, r = S.addTodo({ title: "架空の水やり", due: "2026-12-26", repeat: "daily", social: { householdId: ID.z } }); ID.rep = r.id;
    S.toggleTodo(r.id);
    const f = G.future("2026-12-26", { todo: true }).filter((x) => x.rec.title === "架空の水やり").map((x) => x.date), p = G.past("2026-12-26", { todo: true }).filter((x) => x.rec.title === "架空の水やり").length;
    const undo = S.editRepeating(r.id, { title: "この回だけ" }, null, "this", "2026-12-27"), one = S.get().todos.find((x) => x.title === "この回だけ"), kept = one && one.social && one.social.householdId === ID.z; undo();
    return { f, p, kept, trace: S.get().todos.filter((x) => x.trace && x.social).length, seen: KN.socialTodo.seen().filter((x) => x.personIds.includes(ID.mom)).map((x) => x.date).sort().join() }; });
  t.check("くり返しは次の一回だけ・跡は記録に並ばず、連絡の目安には数える（家への用事はその家の人に）", rep.f.join() === "2026-12-27" && rep.p === 0 && rep.trace === 1 && rep.seen.startsWith("2026-12-26"), JSON.stringify(rep));
  t.check("「この回のみ」に分けても結びが残る", rep.kept === true);
  const twin = await L(() => { const xs = KN.screens.todo.rowMenu(ID.pre, null).flat(); xs.find((x) => x.label === "複製").onPick(); const two = KN.store.get().todos.filter((x) => x.title === "新札を下ろす"); const r = two.map((x) => (x.social || {}).about).join(); KN.store.removeTodo(two.find((x) => x.id !== ID.pre).id); return r + "|" + ((KN.store.todoTitles().find((x) => x.title === "新札を下ろす") || {}).social || {}).about; });
  t.check("複製と「前に書いた題」も結びを連れていく", twin === "annual.otoshidama|self,annual.otoshidama|self|annual.otoshidama|self", twin);
  const merged = await L(() => { const K = KN.store.social, two = K.add("people", { displayName: "見本 けん" }), raw = () => JSON.stringify(KN.store.getTodo(ID.ev).social), a = raw();
    K.merge("people", ID.ken, two.id, {}); const to = KN.store.todoLink(KN.store.getTodo(ID.ev)).personIds.join() === two.id, same = raw() === a; K.split("people", ID.ken);
    const back = KN.store.todoLink(KN.store.getTodo(ID.ev)).personIds.join() === ID.ken; K.remove("people", ID.ken);
    const gone = KN.store.todoLink(KN.store.getTodo(ID.ev)); return { to, same, back, gone: gone && gone.personIds.length === 0 }; });
  t.check("統合すると残した人へ寄り、記録は一字も変わらない。分け直せば戻る。消した人は相手から落ち、切り替えは残る", merged.to && merged.same && merged.back && merged.gone, JSON.stringify(merged));

  /* ---------- 長押し ---------- */
  const cell = (id) => L((i) => KN.screens.todo.rowMenu(ID[i], null).flatMap((x) => x.cells || [x]).filter((x) => /social/.test(x.label)).map((x) => { x.onPick(); return `${x.label}${x.on ? "*" : ""}`; }).join(), id);
  const off = await cell("pre"), had = await L(() => "social" in KN.store.getTodo(ID.pre));
  await press(page, "元に戻す");
  const again = await L(() => KN.store.getTodo(ID.pre).social.about), sizes = await L(() => KN.store.get().todos.map((r) => KN.screens.todo.rowMenu(r.id, null).length).join());
  t.check("長押しで外す・元に戻す。小窓は七つまで", off === "social*" && !had && again === "annual.otoshidama|self" && sizes.split(",").every((n) => +n <= 7), JSON.stringify({ off, had, again, sizes }));
  const kept = await L(async () => { KN.store.saveNow && KN.store.saveNow(); return KN.store.get().todos.filter((r) => r.social).map((r) => [r.id, JSON.stringify(r.social)].join()).sort().join("|"); });
  await page.reload(); await calm(page);
  const now = await L(() => ({ s: KN.store.get().todos.filter((r) => r.social).map((r) => [r.id, JSON.stringify(r.social)].join()).sort().join("|"), n: KN.store.get().todos.filter((r) => !r.social && "social" in r).length }));
  t.check("読み直しても結びは同じ。結びの無い一件には何も足されない", now.s === kept && !!kept && now.n === 0, JSON.stringify({ kept, now }));
});

/* 段3：social で書いた用事も daily の一件・題から相手を読む・形を替える・記録する・同じ題の予定（AUDIT 10節）。 */
part("用事をまとめる", { at: [2026, 12, 26] }, async ({ page, t }) => {
  const L = (fn, a) => page.evaluate(fn, a);
  await L(() => { const K = KN.store.social, h = K.add("households", { name: "架空の家" }).id, z = K.add("households", { name: "和子さん宅" }).id, y = K.add("households", { name: "仮名の家" }).id, m = K.add("households", { name: "見本家" }).id;
    const id = (displayName, o) => K.add("people", { displayName, ...o }).id, kin = (to, kind) => ({ relations: [{ toPersonId: to, kind }] });
    const I = window.ID = { h, z, y, m };
    I.me = id("架空 太郎", { roles: ["self"], sex: "male", householdId: h, birthDate: "1988-01-01" }); I.wife = id("架空 花子", { roles: ["spouse"], sex: "female", householdId: h });
    I.sora = id("架空 そら", { roles: ["child"], sex: "male", birthDate: "2021-05-05", householdId: h, aliases: ["そらちゃん"] });
    I.mom = id("架空 和子", { sex: "female", householdId: z, birthDate: "1956-01-20", ...kin(I.me, "child") }); I.dad = id("架空 正", { sex: "male", householdId: z, ...kin(I.me, "child") });
    I.sis = id("架空 光", { sex: "female", birthDate: "1985-01-01", ...kin(I.me, "sibling") }); I.wmom = id("仮名 節子", { sex: "female", householdId: y, ...kin(I.wife, "child") });
    I.ken = id("見本 健", { kana: "みほん けん", aliases: ["けんぼう"], householdId: m }); I.sho = id("手本 翔"); I.umi = id("石川 海"); I.s1 = id("鈴木 一郎"); I.s2 = id("鈴木 次郎"); });
  await calm(page);

  /* ---------- 題の表（架空の70題）：外すくらいなら読まない ---------- */
  const TABLE = { "母に電話": "mom", "母さんに電話": "mom", "お母さんに荷物を送る": "mom", "明日 母に電話": "mom", "父と釣り": "dad", "妻と映画": "wife", "姉に本を返す": "sis", "義母にお礼": "wmom", "妻の母に電話": "wmom", "妻のお母さんに写真を送る": "wmom",
    "健と飲み": "ken", "健さんに返信": "ken", "見本さんに連絡": "ken", "見本健に電話": "ken", "見本 健に電話": "ken", "けんぼうと釣り": "ken", "翔に返信": "sho", "そらを迎えに行く": "sora", "そらの保育園の準備": "sora", "そらちゃんの靴を洗う": "sora",
    "海さんに返信": "umi", "海と食事": "umi", "石川さんに連絡": "umi", "鈴木 一郎に電話": "s1", "次郎に電話": "s2", "母と健と食事": "ken+mom", "和子に電話": "mom", "実家に帰る": "z", "妻の実家に電話": "y", "見本家に手紙": "m", "母にお年玉の相談": "mom+annual.otoshidama", "新札とお年玉袋を買う": "annual.otoshidama", "健、翔に連絡": "ken+sho", "健（電話）": "ken", "長男の靴を買う": "",
    "母子手帳を探す": "", "母校に寄付": "", "祖母の薬": "", "父母会の準備": "", "父兄参観": "", "健康診断": "", "健診の予約": "", "保健所に行く": "", "飛翔の本を読む": "", "校正する": "", "正月の準備": "", "正直に書く": "", "そらまめを買う": "", "青いそらまめ": "", "あおぞら教室": "", "海に行く": "", "海の写真を整理": "", "花の水やり": "", "光の契約を見直す": "", "観光の下調べ": "",
    "石川に旅行": "", "石川県の宿": "", "鈴木さんに電話": "", "鈴木商店に行く": "", "見本市に行く": "", "友人と飲み": "", "知人に連絡": "", "友人の母にお悔やみ": "", "健の母に挨拶": "", "友人の実家に行く": "", "ご実家に挨拶": "", "母の日の花を買う": "", "父の日の準備": "", "妻子を迎える": "", "姉妹都市の催し": "", "夫婦で相談": "", "太郎の歯医者": "", "架空さんの件": "", "牛乳を買う": "", "": "" };
  const bad = await L((T) => { const name = new Map(Object.entries(ID).map(([k, v]) => [v, k])); return Object.entries(T).map(([x, want]) => { const r = KN.socialTodo.whoIn(x) || {}, got = [...(r.personIds || []).map((i) => name.get(i)).sort(), r.householdId && name.get(r.householdId), r.about && r.about.split("|")[0]].filter(Boolean).join("+"); return got === want ? "" : `${x}→${got}（${want}）`; }).filter(Boolean); }, TABLE);
  t.check(`題の表（${Object.keys(TABLE).length}題）：取りちがえ0`, !bad.length, bad.join(" ／ "));

  /* ---------- 紙：札とスイッチ ---------- */
  await L(() => { KN.app.showScreen("todo"); KN.screens.todo.openNew({}); }); await calm(page);
  const chip = () => page.$eval(".sheet .js-soc-chip", (e) => (e.hidden ? "" : e.textContent)), sw = () => page.getAttribute(".sheet .js-soc-sw", "aria-checked");
  await page.fill(".sheet .js-title", "牛乳を飲む"); const c0 = await chip();
  await page.fill(".sheet .js-title", "健と飲み"); const c1 = await chip(), w1 = await sw();
  await page.click(".sheet .js-save"); await calm(page);
  const plain = await L(() => { const r = KN.store.get().todos.find((x) => x.title === "健と飲み"); return !!r && !("social" in r); });
  t.check("題に名があれば札「→ social ◯◯」。押さなければ切り替わらない", c0 === "" && c1 === "→ social 見本 健" && w1 === "false" && plain, JSON.stringify({ c0, c1, w1, plain }));
  await L(() => KN.screens.todo.openNew({})); await calm(page);
  await page.fill(".sheet .js-title", "健に返信"); await page.click(".sheet .js-soc-chip"); const on = [await sw(), await chip(), await page.textContent(".sheet .js-soc-who")];
  await page.fill(".sheet .js-title", "翔に返信"); on.push(await page.textContent(".sheet .js-soc-who"));
  await page.click(".sheet .js-save"); await calm(page);
  t.check("札を押すと切り替わり、相手も入る（題を直せば付いてくる）", on[0] === "true" && on[1] === "" && /見本 健/.test(on[2]) && /手本 翔/.test(on[3]) && await L(() => KN.store.get().todos.find((x) => x.title === "翔に返信").social.personIds.join() === ID.sho), JSON.stringify(on));
  const lp = await L(() => { const r = KN.store.addTodo({ title: "母に写真を送る", due: "2026-12-26" }); ID.ph = r.id; KN.screens.todo.rowMenu(r.id, null).flatMap((x) => x.cells || [x]).find((x) => x.label === "social").onPick(); return KN.store.getTodo(r.id).social.personIds.join() === ID.mom; });
  t.check("長押しの「social」も、題の相手を先に選んでおく", lp && /架空 和子/.test(await page.evaluate(() => [...document.querySelectorAll(".toast")].pop().textContent)));

  /* ---------- social で書いても daily の一件 ---------- */
  const shelf = () => L(() => KN.store.social.list("suggestions").filter((x) => x.source === "manual").length), todo = (w) => L((x) => { const r = KN.store.get().todos.find((y) => y.title === x); return r ? `${r.due}|${r.time || ""}|${r.deadline || ""}|${JSON.stringify(r.social)}` : ""; }, w), id = (k) => L((x) => ID[x], k);
  await L(() => { KN.app.showScreen("social"); KN.screens.social.toFace("home"); }); await calm(page);
  await addBy(page, "母に電話 12/28", "todo"); await page.click(".sheet .js-save"); await calm(page);
  const a1 = await todo("母に電話"); await press(page, "元に戻す"); const a2 = await todo("母に電話");
  await addBy(page, "", "todo"); await page.fill(".sheet .js-title", "切符を取る"); await page.click(".sheet .js-save"); await calm(page);
  const a3 = await todo("切符を取る");
  t.check("＋「やること」は、切り替えてある daily の用事（日も相手も題から。相手なしでも）。棚には足さない", a1 === `2026-12-28|||${JSON.stringify({ personIds: [await id("mom")] })}` && a2 === "" && a3 === "2026-12-26|||{}" && (await shelf()) === 0
    && (await rowsIn(page, ".sc-todo")).some((x) => x.startsWith("切符を取る")), JSON.stringify({ a1, a2, a3 }));
  await addBy(page, "見本さんに本を返す"); const b1 = await todo("見本さんに本を返す"); await press(page, "元に戻す"); const b2 = await todo("見本さんに本を返す");
  await addBy(page, "15時 母に電話する"); const b3 = await L(() => { const r = KN.store.get().todos.find((x) => /電話する/.test(x.title)); return r && `${r.title}|${r.time}|${r.kind}|${r.social.personIds.join() === ID.mom}`; });
  t.check("ひとことの用事の形も daily へ（時刻も）。元に戻すで消える", b1.startsWith("2026-12-26|||") && b1.includes(await id("ken")) && b2 === "" && /\|15:00\|event\|true$/.test(b3 || "") && (await shelf()) === 0, JSON.stringify({ b1, b2, b3 }));
  await L(() => { ID.memo = KN.store.social.add("inbox", { text: "健に写真を渡しに行く" }).id; KN.socialMenus.memo(KN.store.social.get("inbox", ID.memo)).find((x) => x.label === "やることに追加").onPick(); }); await calm(page);
  await page.click(".sheet .js-save"); await calm(page);
  const live = () => L(() => KN.store.social.list("inbox").some((x) => x.id === ID.memo)), m1 = [await todo("健に写真を渡しに行く"), await live()]; await press(page, "元に戻す"); const m2 = [await todo("健に写真を渡しに行く"), await live()];
  t.check("メモの長押し「やることに追加」：保存でメモが外れ、元に戻すで両方戻る", m1[0].includes(await id("ken")) && m1[1] === false && m2[0] === "" && m2[1] === true, JSON.stringify({ m1, m2 }));
  await L(() => { ID.ag = KN.store.social.add("agenda", { text: "9/15の資料", personIds: [ID.wife] }).id; KN.socialMenus.agenda(KN.store.social.get("agenda", ID.ag)).find((x) => x.label === "やることに追加").onPick(); }); await calm(page);
  await page.click(".sheet .js-save"); await calm(page);
  t.check("記録から写した題は「いつ」を読まない。相談の相手を引き継ぐ", (await todo("9/15の資料")) === `2026-12-26|||${JSON.stringify({ personIds: [await id("wife")] })}`, await todo("9/15の資料"));

  /* ---------- 形を替える ---------- */
  const turn = async (as) => { await L(() => KN.screens.todo.open(ID.turn)); await calm(page); await page.click(".sheet .js-soc-who"); await calm(page); await page.click(`.sheet .sc-link [data-as="${as}"]`);
    await page.waitForSelector(as === "gift" ? ".sheet.is-open .js-item" : ".sheet.is-open .sc-trip-form", { timeout: 5000 }).catch(() => {}); await calm(page); };
  await L(() => { ID.turn = KN.store.addTodo({ title: "健に結婚祝いを渡す", due: "2026-12-30", memo: "白い箱", subs: [{ title: "のしを頼む" }], social: { personIds: [ID.ken] } }).id; });
  const raw = await L(() => JSON.stringify(KN.store.getTodo(ID.turn)));
  await turn("gift"); await leave(page); const stay = await L(() => !!KN.store.getTodo(ID.turn));
  await turn("gift"); await save(page);
  const gift = () => L(() => KN.store.social.list("gifts").map((g) => `${g.direction}|${g.occasion}|${g.date}|${(g.personIds || []).join() === ID.ken}|${g.memo}`).join()), g1 = [await gift(), await L(() => !!KN.store.getTodo(ID.turn))];
  await press(page, "元に戻す"); const g2 = [await gift(), await L(() => JSON.stringify(KN.store.getTodo(ID.turn)))];
  const same = (a, b) => { const f = (x) => { const o = JSON.parse(x || "{}"); delete o.updatedAt; return JSON.stringify(o); }; return f(a) === f(b); };
  t.check("渡す物に替える：やめれば元のまま。保存で用事が外れ、元に戻すで両方戻る（手順とメモも持っていく）", stay && g1[0] === "planned|結婚|2026-12-30|true|白い箱、のしを頼む" && !g1[1] && g2[0] === "" && same(g2[1], raw), JSON.stringify({ stay, g1, g2, raw }));
  await L(() => KN.store.updateTodo(ID.turn, { title: "実家に帰省", social: { householdId: ID.z } }));
  await turn("trip"); await save(page);
  const tr = await L(() => ({ x: KN.store.social.list("trips").map((x) => `${x.start}|${x.householdId === ID.z}|${(x.plans || []).join("+")}`).join(), gone: !KN.store.getTodo(ID.turn) })); await press(page, "元に戻す");
  t.check("帰省に替える：日と行き先と手順を持っていき、元に戻せる", tr.x === "2026-12-30|true|白い箱+のしを頼む" && tr.gone && await L(() => !!KN.store.getTodo(ID.turn) && !KN.store.social.list("trips").length), JSON.stringify(tr));
  const cant = await L(() => { const S = KN.store, r = S.addTodo({ title: "毎日の用事", due: "2026-12-26", repeat: "daily", social: {} }), o = S.addTodo({ title: "元のある用事", due: "2026-12-26", social: { of: "x|self|2026" } }); const v = [r, o].map((x) => KN.socialTodo.canTurn(S.getTodo(x.id))).join(); S.removeTodo(r.id); S.removeTodo(o.id); return v; });
  t.check("くり返しと「日時を決める」で入れたものは替えない", cant === "false,false", cant);

  /* ---------- 記録する ---------- */
  await L(() => { KN.store.updateTodo(ID.ph, { social: { personIds: [ID.mom] } }); KN.screens.social.toFace("home"); }); await calm(page);
  await tick(page, `#screen-social .sc-todo [data-id="${await id("ph")}"] .check`); const ac = await acts(page);
  await press(page, "記録する");
  const meet = await L(() => { const x = [...document.querySelectorAll(".sheet.is-open")].pop(); return x && x.querySelector(".sc-meet") ? [...x.querySelectorAll('.js-who [aria-pressed="true"] > span:not(.sc-face)')].map((b) => b.textContent.trim()).join() : ""; });
  await leave(page);
  t.check("social の丸で済ませた一言は「記録する」（相手が居れば会ったの紙）", ac === "元に戻す+記録する" && meet === "和子", JSON.stringify({ ac, meet }));
  const wr = await L(() => { const S = KN.store, r = S.addTodo({ title: "切手を貼る", due: "2026-12-26", social: {} }); ID.st = r.id; return true; }); await calm(page);
  await tick(page, `#screen-social .sc-todo [data-id="${await id("st")}"] .check`);
  t.check("書く所の無い用事は、いままでどおり「時刻」", wr && (await acts(page)) === "時刻+元に戻す", await acts(page));

  /* ---------- 同じ題の予定：結びがあれば相手で見分ける ---------- */
  const lunch = await L(() => { const S = KN.store, K = S.social, on = () => KN.socialDaily.plansOn("2026-12-29").filter((x) => x.title === "昼の会").length; K.add("interactions", { date: "2026-12-29", time: "12:00", planned: true, summary: "昼の会", personIds: [ID.ken] });
    const a = on(), r = S.addTodo({ title: "昼の会", due: "2026-12-29", time: "12:00", kind: "event" }), b = on(); S.updateTodo(r.id, { social: { personIds: [ID.ken] } }); const c = on(); S.updateTodo(r.id, { social: { personIds: [ID.sho] } }); const d = on(); return [a, b, c, d].join(); });
  t.check("daily に同じ題の予定：結びが無ければ題で、あれば相手で見分ける", lunch === "1,0,0,1", lunch);
});

/* 段2：準備はすることの名で daily に・日時を決める（social.of）・時刻つき予定の知らせ（AUDIT 10節）。 */
part("準備と日時", { at: [2026, 12, 26] }, async ({ page, t }) => {
  const L = (fn, a) => page.evaluate(fn, a);
  await L(() => { const K = KN.store.social, h = K.add("households", { name: "架空の家" }), z = K.add("households", { name: "架空の実家" });
    const id = (p) => K.add("people", p).id;
    window.ID = { me: id({ displayName: "架空 太郎", roles: ["self"], householdId: h.id }), kid: id({ displayName: "架空 そら", roles: ["child"], birthDate: "2023-12-24", householdId: h.id }),
      mom: id({ displayName: "架空 和子", roles: ["parent"], householdId: z.id, birthDate: "1956-01-02", keepInTouchDays: 30, lastContact: "2026-11-01" }), ken: id({ displayName: "見本 健", roles: ["friend"] }) };
    ID.g = K.add("gifts", { direction: "received", personIds: [ID.ken], item: "架空の菓子", date: "2026-12-24", occasion: "お土産", thanksDue: "2026-12-29" }).id;
    window.CARD = () => { const c = KN.socialDaily.card(null); return c ? [...c.querySelectorAll(".sd-row")].map((r) => ["d", "t", "tag"].map((k) => (r.querySelector(`.sd-${k}`) || {}).textContent).join("|")) : []; };
    window.SUG = (f) => KN.socialRules.suggestionsOf(KN.screens.social.ruleCtx(), "2026-12-26", { all: true }).find(f);
    window.ROW = (w) => [...KN.socialDaily.card(null).querySelectorAll(".sd-row")].find((r) => r.textContent.includes(w)); });
  await calm(page);
  const has = (xs, w) => xs.filter((x) => x.includes(w)).length, card = () => L(() => CARD());

  /* ---------- 準備：することの名で・行事ごとに一件・行事の行は出さない ---------- */
  const c0 = await card();
  t.check("準備：今日の札に、その日とすることの名・行事の名で。行事そのものの行は出さない", c0.includes("|新札とぽち袋を用意する|お年玉") && c0.includes("12/26|注文・用意する|誕生日（71歳）・架空 和子")
    && !c0.some((x) => /^[^|]*\|(お年玉|誕生日)/.test(x)), JSON.stringify(c0));
  t.check("お礼：行の頭の日は期限（もらった日でなく。social の「◯/◯まで」と同じ日）", c0.some((x) => x.startsWith("12/29|お礼")) && !c0.some((x) => x.startsWith("12/24|")), JSON.stringify(c0));
  t.check("準備：行事ごとに次の一件だけ。過ぎて7日を越えたもの・担当が妻のものは出ない", has(c0, "お年玉") === 1 && has(c0, "架空 和子") === 1 && !has(c0, "渡す子どもと額") && !has(c0, "切符") && !has(c0, "手みやげ"), JSON.stringify(c0));
  t.check("準備：行事の日のあとの準備（お礼を送る）は、その行事が過ぎても出る", c0.includes("12/27|お礼を送る|誕生日（3歳）・架空 そら"), JSON.stringify(c0));
  const wk = await L(() => [...KN.socialDaily.marks("2026-12-01", "2027-01-31")].flatMap(([d, xs]) => xs.filter((m) => m.kind === "prep").map((m) => `${d}|${m.title}|${m.name}`)));
  t.check("週と月：「準備」はその準備の日に、行事ごとに一つ", wk.includes("2026-12-25|新札とぽち袋を用意する|お年玉") && has(wk, "お年玉") === 1 && has(wk, "架空 和子") === 1, JSON.stringify(wk));
  await L(() => { const row = ROW("新札とぽち袋"); document.body.append(row); row.querySelector(".check").click(); }); await until(page, () => !CARD().some((x) => x.includes("新札とぽち袋"))); await calm(page);
  const paid = () => L(() => { const S = KN.screens.social, s = SUG((x) => x.cardId === "annual.otoshidama"); return S.prepSteps(s).map((x) => `${x.id}:${S.prepOn(s, x)}`).join(); });
  const p1 = await paid(), c1 = await card();
  await press(page, "元に戻す");
  t.check("準備の丸は行事の紙の丸と同じ一つ。済むとその行事の行に戻り、元に戻すで両方戻る", p1 === "seed0:false,seed1:true" && has(c1, "|お年玉|") === 1 && await paid() === "seed0:false,seed1:false" && has(await card(), "新札とぽち袋") === 1, JSON.stringify({ p1, c1 }));
  const off = await L(() => { const S = KN.screens.social, s = SUG((x) => x.cardId === "annual.otoshidama"); S.react(s, "later"); const later = CARD(); [...[...document.querySelectorAll(".toast")].pop().querySelectorAll(".toast-action")][0].click();
    KN.store.social.add("trips", { name: "架空の帰省", start: "2026-12-29", end: "2027-01-03", householdId: KN.store.social.list("households")[1].id }); return { later, trip: CARD() }; });
  t.check("「あとで」にした行事の準備は出さない。帰省を入れたら、準備は出発の日から数える", !has(off.later, "お年玉") && off.trip.includes("12/26|荷造り|架空の帰省"), JSON.stringify(off));

  /* ---------- 丸の長押し＝今回は不要：準備はこの回だけ、お礼は「不要」 ---------- */
  const longOff = (w) => L(async (w) => { const row = ROW(w); document.body.append(row); const b = row.querySelector(".check");
    b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true, pointerType: "touch" }));
    await new Promise((ok) => setTimeout(ok, 700)); b.dispatchEvent(new PointerEvent("pointerup", { bubbles: true })); b.click();
    await new Promise((ok) => setTimeout(ok, 500)); row.remove(); }, w);
  await longOff("新札とぽち袋"); await calm(page);
  const hd1 = await paid(), he1 = await card();
  await press(page, "元に戻す");
  t.check("準備の丸の長押し：今日の札から消え、元に戻すで戻る。済とは数えない欄に", hd1.endsWith("seed1:true") && !has(he1, "新札とぽち袋") && (await paid()).endsWith("seed1:false") && has(await card(), "新札とぽち袋") === 1, JSON.stringify([hd1, he1]));
  const thank = () => L(() => KN.store.social.get("gifts", ID.g).thanks || "");
  if (has(await card(), "お礼（")) {
    await longOff("お礼（"); await calm(page);
    const hg1 = await thank(), he2 = await card();
    await press(page, "元に戻す");
    t.check("お礼の丸の長押し：贈り物のお礼は「不要」に。元に戻せる", hg1 === "skip" && !has(he2, "お礼（") && await thank() !== "skip", JSON.stringify([hg1, he2]));
  } else t.check("お礼の行が今日の札にある", false, JSON.stringify(await card()));

  /* ---------- 日時を決める ---------- */
  await L(() => { KN.app.showScreen("social"); KN.screens.social.suggSheet(SUG((x) => x.giftId === ID.g)); }); await calm(page);
  await page.click(".sheet .js-when"); await calm(page);
  const pre = await L(() => { const s = [...document.querySelectorAll(".sheet.is-open")].pop(); return [s.querySelector("textarea").value, s.querySelector(".js-soc-who").textContent.trim(), s.textContent.includes("12/29まで")].join("|"); });
  await L(() => [...document.querySelectorAll(".sheet.is-open")].pop().querySelector(".js-save").click()); await calm(page);
  const thx = () => L(() => ({ t: KN.store.get().todos.filter((r) => r.social && /\|thanks$/.test(r.social.of || "")).map((r) => [r.id, r.deadline, r.social.personIds.join() === ID.ken, r.done]), g: KN.store.social.get("gifts", ID.g).thanks || "" }));
  const h1 = await thx(), row = await page.$$eval(".sheet .js-when", (x) => x.length);
  t.check("お礼の「日時を決める」：daily の紙が、題・相手・期限入りで開く。入れると、紙の「日時」はその一件の行に", /^お礼/.test(pre) && pre.endsWith("見本 健|true") && h1.t.length === 1 && h1.t[0][1] === "2026-12-29" && h1.t[0][2] && h1.g !== "done" && row === 0, JSON.stringify({ pre, h1, row }));
  await page.keyboard.press("Escape"); await calm(page);
  await L(() => KN.screens.social.toFace("home")); await calm(page);
  const hm = await rowsIn(page, ".sc-todo"), hid = !has(await card(), "お礼（");
  t.check("入っているあいだ、daily の「social」には出ず、これからにも一つだけ", hid && has(hm, "お礼") === 1, JSON.stringify(hm));
  await L((id) => { window.RES = KN.store.toggleTodo(id); }, h1.t[0][0]); const h2 = await thx();
  await L(() => RES.undo()); const h3 = await thx();
  await L((id) => { KN.store.toggleTodo(id); KN.store.toggleTodo(id); }, h1.t[0][0]); const h4 = await thx();
  await L((id) => { window.RES = KN.store.skipTodo(id); }, h1.t[0][0]); const h5 = await thx(); await L(() => RES.undo());
  t.check("daily で済ませると贈り物のお礼も済み、元に戻す・未完了に戻すで戻る。「できなかった」では動かない", h2.g === "done" && h3.g !== "done" && !h3.t[0][3] && h4.g !== "done" && h5.g !== "done", JSON.stringify([h2, h3, h4, h5]));
  await L(() => KN.screens.social.react(SUG((x) => x.giftId === ID.g), "done")); const h6 = await thx(); await press(page, "元に戻す"); const h7 = await thx();
  t.check("social で完了にしても、その一件が済む。元に戻すで両方戻る", h6.t[0][3] && h6.g === "done" && !h7.t[0][3] && h7.g !== "done", JSON.stringify([h6, h7]));

  /* 準備：見本の行のまま入れて、あとから一覧が写されても同じ行を指す */
  const pr = await L(async () => { const S = KN.screens.social, s = () => SUG((x) => x.cardId === "annual.otoshidama"), st = (i) => S.prepSteps(s())[i];
    const r = KN.store.addTodo({ title: "架空の両替", due: "2026-12-27", time: "10:00", social: { personIds: [ID.mom], about: "annual.otoshidama|self", of: `${s().key}#seed1` } }); ID.pr = r.id;
    const out = { hidden: !CARD().some((x) => x.includes("新札とぽち袋")), tie: S.prepTie(s(), st(1)).todoId === r.id, keep: KN.socialTodo.seen().some((x) => x.personIds.includes(ID.mom)) };
    S.prepTick(s(), st(0), true); out.after = S.prepTie(s(), st(1)).todoId === r.id;
    S.suggSheet(s()); return out; }); await calm(page);
  const steps = () => page.$$eval(".sheet .sc-prep-row", (x) => x.map((r) => `${r.querySelector(".sc-row-when").textContent}${r.classList.contains("is-done") ? "済" : ""}`)), n = await page.$$eval(".sheet .sc-prep .sc-row", (x) => x.length);
  const s0 = await steps(); await page.click(".sheet .sc-prep-row:nth-child(2) .check"); await calm(page);
  const s1 = await steps(), d1 = await L(() => KN.store.getTodo(ID.pr).done); await page.click(".sheet .sc-prep-row:nth-child(2) .check"); await calm(page);
  const s2 = await steps(), d2 = await L(() => KN.store.getTodo(ID.pr).done);
  t.check("準備の日時を決めると、札から外れ、行事の紙の行がその日時を言う（同じ用事を二行にしない）。連絡したことにはしない", pr.hidden && pr.tie && pr.after && !pr.keep && s0[1].startsWith("12/27 10:00に") && n === 0, JSON.stringify({ pr, s0, n }));
  t.check("その丸で daily の一件が済み、外せば戻る", s1[1].endsWith("済") && d1 && !s2[1].endsWith("済") && !d2, JSON.stringify({ s1, d1, s2, d2 }));
  await page.keyboard.press("Escape"); await calm(page);
  const cp = await L(() => { const S = KN.store; KN.screens.todo.rowMenu(ID.pr, null).flat().find((x) => x.label === "複製").onPick(); const two = S.get().todos.filter((x) => x.title === "架空の両替" && x.id !== ID.pr)[0], bare = !two.social.of && two.social.about === "annual.otoshidama|self"; S.removeTodo(two.id);
    const name = (S.todoTitles().find((x) => x.title === "架空の両替") || {}).social, was = S.getTodo(ID.pr).social.of; S.removeTodo(ID.pr); return { bare, title: name && !name.of, was, back: CARD().some((x) => x.includes("新札とぽち袋")) }; });
  t.check("複製と「前に書いた題」は元（of）を連れていかない。用事を消すと、準備の行が戻る", cp.bare && cp.title && /#seed1$/.test(cp.was) && cp.back, JSON.stringify(cp));
  const mv = await L(() => { const K = KN.store.social, two = K.add("people", { displayName: "見本 けん" }), s = SUG((x) => x.cardId === "age.birthday" && x.personId === ID.mom), r = KN.store.addTodo({ title: "架空の花", due: "2026-12-28", social: { personIds: [ID.mom], of: s.key } });
    const raw = JSON.stringify(KN.store.getTodo(r.id).social); K.merge("people", ID.mom, two.id, {}); const of = KN.store.todoLink(KN.store.getTodo(r.id)).of, same = JSON.stringify(KN.store.getTodo(r.id).social) === raw; K.split("people", ID.mom);
    KN.store.toggleTodo(r.id); const did = SUG((x) => x.key === s.key).status, shelf = K.list("suggestions").some((x) => x.occurrenceKey === s.key); KN.store.removeTodo(r.id); return { ok: of.includes(`p:${two.id}|`), same, did, shelf, back: SUG((x) => x.key === s.key).status }; });
  t.check("人を統合しても元を指す（記録は変わらない）。行事の済は引いて見せるだけで、棚には書かない", mv.ok && mv.same && mv.did === "done" && !mv.shelf && mv.back === "open", JSON.stringify(mv));
  const mn = await L(() => { const M = KN.socialMenus, lab = (xs) => xs.flatMap((x) => x.cells || [x]).map((x) => x.label).join(), s = SUG((x) => x.cardId === "annual.otoshidama"), p = M.plan({ s }); return { plan: lab(p), n: p.length, prep: lab(M.prep([{ s, x: KN.screens.social.prepSteps(s)[1] }], () => {})) }; });
  t.check("長押し：行事にも準備にも「日時」。小窓は七つまで", mn.plan.startsWith("完了,あとで,日時,") && mn.n <= 7 && mn.prep === "完了,日時を決める,買うものに追加,編集,削除", JSON.stringify(mn));

  /* ---------- 時刻つき予定の知らせ ---------- */
  const rg = await L(() => { const K = KN.store.social, D = KN.socialDaily, add = (time, summary) => K.add("interactions", { date: "2026-12-26", personIds: [ID.ken], summary, time, planned: true }).id;
    ID.a = add("12:00", "架空の昼"); ID.b = add("18:00", "架空の会"); add("19:00", "二重の会"); KN.store.addTodo({ title: "二重の会", due: "2026-12-26", time: "19:00", kind: "event" });
    const now = D.toRing().map((x) => `${x.time} ${x.title}`), list = KN.bell.plan().map((x) => `${x.time} ${x.title}`), raw = JSON.stringify(K.get("interactions", ID.a));
    D.markRung(D.toRing()); const after = D.toRing().length;
    D.markRung([{ id: `social:meet:${ID.b}`, occ: "2026-12-26 18:00" }]);
    return { now, after, list, left: KN.bell.plan().filter((x) => x.title === "架空の会").length, same: raw === JSON.stringify(K.get("interactions", ID.a)) }; });
  t.check("時刻つきの予定は時刻で知らせる：来たものを一度だけ、先のものは閉じていても鳴る列へ。daily に同じ予定があれば一つ。記録は変えない", rg.now.join() === "12:00 架空の昼" && rg.after === 0 && rg.list.includes("18:00 架空の会") && has(rg.list, "二重の会") === 1 && rg.left === 0 && rg.same, JSON.stringify(rg));
  await L(() => KN.dueSheet.open([`social:meet:${ID.b}`])); await calm(page);
  t.check("知らせを押すと、その予定の紙", await L(() => (document.querySelector(".sheet .js-sum") || {}).value) === "架空の会");
});

part("時刻", { open: { timezoneId: "Asia/Tokyo" } }, async ({ page, t }) => {
    const r = await page.evaluate(() => [{ createdAt: "2026-12-31T16:00:00.000Z" }, { createdAt: "2026-12-31T14:00:00.000Z" },
      { date: "2025-03-01", createdAt: "2026-12-31T16:00:00.000Z" }, { createdAt: "2026-05-01" }, {}].map((g) => KN.social.giftYear(g)));
    t.check("贈答の年：日の無いものは作った時刻の手元の年（日本の元日1時は 2027・日があれば日の年）", r.join() === "2027,2026,2025,2026,", r.join());
});
(async () => {
  const want = process.argv.slice(2), t = checker("social"), lost = want.filter((n) => !PARTS.some((p) => p.name === n));
  if (lost.length) throw new Error(`組が無い：${lost.join("・")}（${PARTS.map((p) => p.name).join("・")}）`);
  const list = PARTS.filter((p) => !want.length || want.includes(p.name));
  const run = async ({ name, o, fn }) => {
    const x = await open({ ...(o.open || {}), ...(o.at ? { before: async (cx, p) => { await p.clock.setFixedTime(new Date(o.at[0], o.at[1] - 1, o.at[2], 12, 30)); } } : {}) }), t0 = Date.now();
    try {
      if (!o.motion) await x.page.emulateMedia({ reducedMotion: "reduce" });
      await calm(x.page);
      await fn({ ...x, t });
    } catch (e) { t.check(`${name}：最後まで走る`, false, `${String(e.message || e).split("\n").slice(0, 3).join(" / ")} @${((e.stack || "").match(/social\.js:(\d+)/g) || []).pop() || ""}`); }
    t.check(`${name}：エラーが出ていない`, x.errors.length === 0, x.errors.join("\n"));
    if (process.env.KN_VERBOSE) console.log(`  ${name} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    await x.browser.close();
  };
  const last = list.filter((p) => p.o.alone), q = list.filter((p) => !p.o.alone);
  await Promise.all(Array.from({ length: Math.min(q.length, +process.env.KN_LANES || 3) }, async () => { while (q.length) await run(q.shift()); }));
  for (const p of last) await run(p);
  t.done();
})();
