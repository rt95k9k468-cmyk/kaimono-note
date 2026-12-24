/* daily（日記）は評価しない——その見張り。

   CLAUDE.md の「最優先の約束事」と docs/daily.md。目標・連続記録・月比較・
   達成率・空白日の警告色を、画面にも器（store）にも持たない。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/daily-rules.js */
const { open, checker } = require("./lib");

/* 画面に出てはいけない言葉。日記の本文は試験用の無難な字だけにしてあるので、
   ここに掛かるのはアプリが出した字だけ。 */
const FORBIDDEN = [
  "目標", "連続", "達成", "割合", "先月", "前月", "平均", "記録更新", "ストリーク",
  "サボ", "がんば", "頑張", "未記入", "書いていない", "空白", "できなかった",
];

(async () => {
  const t = checker("daily-rules");
  const { browser, page, errors } = await open();

  /* 材料：先月は10日書いた、今月は昨日だけ書いた、今日は何も書いていない。
     やることを一つ今日済ませる（まとめに数が出るように）。
     月の頭の日に走らせても「昨日」が今月に入るよう、昨日が先月なら今日を使わず
     一昨日…ではなく、単に先月へ落ちるのを許す（下の試験はどちらでも通る）。 */
  const days = await page.evaluate(() => {
    const U = KN.util, S = KN.store;
    const today = U.todayKey();
    const base = U.dayDate(today);
    const key = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    const yest = key(new Date(base.getFullYear(), base.getMonth(), base.getDate() - 1));
    for (let d = 1; d <= 10; d++) {
      S.setDayLog(key(new Date(base.getFullYear(), base.getMonth() - 1, d)), { memo: "試験の一行" });
    }
    S.setDayLog(yest, { memo: "試験の一行" });
    const todo = S.addTodo({ title: "試験のやること", due: today });
    if (todo) S.toggleTodo(todo.id);
    KN.app.showScreen("archive");
    return { today, yest, ym: today.slice(0, 7), blank: key(new Date(base.getFullYear(), base.getMonth(), base.getDate() - 2)) };
  });
  await page.waitForTimeout(400);
  /* 席1 の今日は扉・机（日記に書く・コピー・問い）・（書いてあれば Daily Log）・棚・いまごろ。評価の言葉はそこにも出ない。 */
  const front = await page.evaluate(() => {
    const root = document.getElementById("screen-archive");
    return { kids: [...root.querySelector(".day-slide").children].map((e) => ["arc-season", "arc-desk", "arc-shelf", "day-main", "arc-then"].find((c) => e.classList.contains(c)) || e.className),
      text: root.innerText, add: !!document.querySelector("#dock .js-open-add") };
  });
  t.check("書いていない今日の席1 は 扉（候の札）→ 机 → 棚・Daily Log は無く＋は日記の紙", front.kids.slice(0, 3).join() === "arc-season,arc-desk,arc-shelf" && !front.kids.includes("day-main") && front.add, front.kids.join(","));
  t.check("席1 の今日に評価の言葉が出ない", !FORBIDDEN.some((w) => front.text.includes(w)));
  /* ここから先の「空の日」は、書いていない過ぎた日（一昨日）の頁。 */
  await page.evaluate((d) => KN.screens.archive.goDay(d), days.blank);
  await page.waitForTimeout(400);

  /* ---- 器：評価のための入れ物を持っていない ---- */
  const shape = await page.evaluate((ym) => {
    const s = KN.store.get();
    const dg = KN.store.monthDigest(ym);
    return {
      archive: Object.keys(s.archive).sort(),
      digest: Object.keys(dg).sort(),
      bySrc: Object.keys(dg.bySrc).sort(),
      settings: Object.keys(s.settings),
    };
  }, days.ym);
  /* quiet は「あの日」に出さない日の印（R9）。日付の並びだけで、数も目標も持たない。 */
  t.check("archive の器は entries・days・quiet（出さない日の印）だけ",
    JSON.stringify(shape.archive) === JSON.stringify(["days", "entries", "quiet"]), shape.archive.join(","));
  t.check("monthDigest は daysWith・bySrc・total だけ（割合・連続・比較を持たない）",
    JSON.stringify(shape.digest) === JSON.stringify(["bySrc", "daysWith", "total"]), shape.digest.join(","));
  t.check("monthDigest.bySrc は todo・entry・item だけ",
    JSON.stringify(shape.bySrc) === JSON.stringify(["entry", "item", "todo"]), shape.bySrc.join(","));
  const bad = shape.settings.filter((k) => /streak|goal|target|rate|compare/i.test(k));
  t.check("設定に daily の目標・連続・比較の鍵が無い", !bad.length, bad.join(","));

  /* ---- 画面：一日ぶん（既定）で、書いていない過ぎた日 ---- */
  const scr = await page.evaluate((d) => {
    const root = document.getElementById("screen-archive");
    const log = root.querySelector(".arc-log");
    const blank = root.querySelector(`.arc-log-row[data-day="${d}"] .arc-log-memo`);
    const row = blank && blank.closest(".arc-log-row");
    const probe = document.createElement("span");
    probe.style.color = "var(--c-text-3)";
    root.append(probe);
    const text3 = getComputedStyle(probe).color;
    probe.remove();
    return {
      visible: !root.hidden,
      text: root.innerText,
      hasLog: !!log,
      hasDigest: !!root.querySelector(".arc-counts") || /のまとめ/.test(root.innerText),
      blankText: blank ? blank.textContent.trim() : null,
      blankIsBlank: !!(blank && blank.classList.contains("is-blank")),
      blankColor: blank ? getComputedStyle(blank).color : null,
      text3,
      blankTimes: !!(row && row.querySelector(".arc-log-times, .arc-log-meta")),
    };
  }, days.blank);
  t.check("daily の画面が出ている", scr.visible && scr.hasLog);
  const hits = FORBIDDEN.filter((w) => scr.text.includes(w));
  t.check("評価の言葉が出ない（先月に10日・今月に1日でも比べない）", !hits.length, hits.join(","));
  t.check("割合（%）が出ない", !/\d\s*[%％]/.test(scr.text));
  t.check("「◯月のまとめ」の数の札は出さない（構2。外した）", !scr.hasDigest);
  t.check("書いていない日の空の一行は「この日のことを書く」", scr.blankText === "この日のことを書く", scr.blankText);
  t.check("空の一行は薄い字（is-blank ＝ --c-text-3）で、責める色を当てない",
    scr.blankIsBlank && scr.blankColor === scr.text3, `${scr.blankColor} / ${scr.text3}`);
  t.check("空の日は起床・就寝も帳簿も出さない", !scr.blankTimes);

  /* ---- 形（R6）：候の札 → Daily Log。空の日は字の一行だけ（箱も線も無く、責める色を当てない）。候の札は数を言わない ---- */
  const r6 = await page.evaluate((d) => {
    const root = document.getElementById("screen-archive");
    const kids = [...root.querySelector(".day-slide").children].map((e) => ["arc-season", "arc-desk", "arc-shelf", "day-main", "arc-then"].find((c) => e.classList.contains(c)) || e.className);
    const w = root.querySelector(`.arc-log-row[data-day="${d}"] :is(.is-write, .arc-post.is-blank .arc-post-text)`);
    const ink = (v) => { const i = document.createElement("i"); i.style.color = v; root.append(i); const c = getComputedStyle(i).color; i.remove(); return c; };
    const cs = w && getComputedStyle(w);
    return { kids, blank: w ? w.textContent.trim() : "", box: cs ? [cs.borderTopStyle, cs.outlineStyle, cs.backgroundColor].join() : "", warn: !!cs && [ink("var(--c-danger)"), ink("var(--c-ink)"), ink("var(--c-fig)")].includes(cs.color),
      kou: (root.querySelector(".arc-season-main") || {}).textContent || "" };
  }, days.blank);
  t.check("過ぎた日の一枚も今日と同じ 扉 → 机 → 本体（Daily Log）→ 棚（11月29日）", r6.kids.slice(0, 4).join() === "arc-season,arc-desk,day-main,arc-shelf", r6.kids.join(","));
  t.check("過ぎた日が空なら字の一行「この日のことを書く」だけ（箱・線・地・警告の色は無い）", /この日のことを書く/.test(r6.blank) && r6.box === "none,none,rgba(0, 0, 0, 0)" && !r6.warn, JSON.stringify(r6));
  t.check("候の札は暦の言葉だけ（評価の言葉なし）", !!r6.kou && !FORBIDDEN.some((x) => r6.kou.includes(x)), r6.kou);

  /* ---- 月ぜんぶ：書いていない日を並べない。開いて閉じただけの日は「—」 ---- */
  await page.evaluate((d) => {
    KN.store.ensureDayLog(d.today);   // 紙を開いて何も書かずに閉じた跡
    KN.store.update((s) => { s.settings.dailyScope = "month"; });
    KN.screens.archive.goDay(d.today);
  }, days);
  await page.waitForTimeout(300);
  const month = await page.evaluate((d) => {
    const root = document.getElementById("screen-archive");
    const rows = [...root.querySelectorAll(".arc-log-row")].map((r) => r.dataset.day);
    const todayMemo = root.querySelector(`.arc-log-row[data-day="${d.today}"] .arc-log-memo`);
    const want = KN.store.daysOfMonth(d.ym).map((x) => x.date);
    return {
      rows, want, text: root.innerText,
      todayText: todayMemo ? todayMemo.textContent.trim() : null,
    };
  }, days);
  t.check("月ぜんぶでも、行は記録のある日だけ（書かなかった日の一覧を作らない）",
    JSON.stringify([...month.rows].sort()) === JSON.stringify([...month.want].sort()),
    `${month.rows.length} 行 / 記録 ${month.want.length} 日`);
  t.check("月ぜんぶの空の一行は「—」（同じ字を並べない）", month.todayText === "—", month.todayText);
  const hits2 = FORBIDDEN.filter((w) => month.text.includes(w));
  t.check("月ぜんぶでも評価の言葉が出ない", !hits2.length, hits2.join(","));

  /* ---- 積み上げはやめた（2026年10月12日。docs/thinking.md）：前からの記録があっても daily に出さない ---- */
  await page.evaluate((d) => {
    KN.store.update((s) => { s.settings.dailyScope = "day"; });
    KN.store.addEntry({ date: d.today, type: "done", title: "前からの試験の記録", memo: "ひとこと" });
  }, days);
  await page.waitForTimeout(400);
  const old = await page.evaluate(() => {
    const sc = document.querySelector("#screen-archive");
    return { rows: sc.querySelectorAll(".arc-row, .arc-entries").length, text: sc.innerText.includes("前からの試験の記録") };
  });
  t.check("前からの積み上げは daily に出さない", !old.rows && !old.text, JSON.stringify(old));

  /* ---- ノート（五つめの席。docs/notes.md）も daily と同じ：数えない・比べない ---- */
  await page.evaluate(async () => {
    await KN.notes.ready();
    ["試験のノート一", "試験のノート二", "試験のノート三"].forEach((t) => {
      const n = KN.notes.draft();
      n.title = t;
      n.body = "試験の本文";
      KN.notes.put(n);
    });
    KN.app.showScreen("archive");
  });
  await page.waitForTimeout(500);
  await page.click('.tab[data-tab="notes"]');
  await page.waitForFunction(() => document.querySelector(".screen.is-active").dataset.screen === "notes"
    && !document.querySelector(".screen.is-face-front"), null, { timeout: 4000 });
  const nf = await page.evaluate(() => {
    const root = document.getElementById("screen-notes");
    const badge = (id) => {
      const b = document.querySelector(`.tab[data-tab="${id}"] .tab-badge`);
      return !!b && !b.hidden && b.textContent.trim();
    };
    /* ホームの「最近」の表紙のカード（R7。③の行から）。 */
    return { rows: root.querySelectorAll(".nt-recent .note-row").length, text: root.innerText + "\n" + document.getElementById("head").innerText,
      badge: badge("archive") || badge("notes") };
  });
  t.check("ノートの面が出ている（3件）", nf.rows === 3, String(nf.rows));
  const hits3 = FORBIDDEN.filter((w) => nf.text.includes(w));
  t.check("ノートの面に評価の言葉が出ない", !hits3.length, hits3.join(","));
  t.check("ノートの面に件数・割合が出ない", !/\d\s*件|\d\s*[%％]/.test(nf.text), nf.text.slice(0, 120));
  t.check("daily・notes の席に数の札が出ない", !nf.badge, String(nf.badge));
  /* やることの席は数（現時刻での未完了。docs/tabbar.md）。 */
  const td = await page.evaluate(async () => {
    KN.store.addTodo({ title: "数の試し", due: KN.util.todayKey() });
    await new Promise((r) => setTimeout(r, 300));
    const b = document.querySelector('.tab[data-tab="todo"] .tab-badge');
    return b ? { dot: b.classList.contains("is-dot"), text: b.textContent.trim() } : null;
  });
  t.check("やることの席は点でなく数", !!td && !td.dot && /^\d+$/.test(td.text), JSON.stringify(td));

  /* ---- コピー：先の予定・長期タスク（まだ済んでいないもの）は写さない（今日の頁は席1 に無いので昨日の頁で） ---- */
  const copied = await page.evaluate(async (y) => {
    const S = KN.store, U = KN.util;
    S.addTodo({ title: "試験の先の予定", due: U.shiftDay(U.todayKey(), 2) });
    S.addTodo({ title: "試験の長期タスク" });
    KN.app.showScreen("archive");
    KN.screens.archive.goDay(y);
    await new Promise((r) => setTimeout(r, 400));
    let got = null;
    Object.defineProperty(navigator, "clipboard", { configurable: true,
      value: { writeText: (s) => { got = s; return Promise.resolve(); } } });
    const btn = document.querySelector("#screen-archive .js-log-copy");
    if (!btn) return null;
    btn.click();
    await new Promise((r) => setTimeout(r, 200));
    return got;
  }, days.yest);
  t.check("コピーに先の予定・長期タスクが入らない", copied != null
    && !copied.includes("試験の先の予定") && !copied.includes("試験の長期タスク") && !copied.includes("参考"), String(copied));
  const stampY = days.yest.replace(/-/g, ".");   // AI が「明日」を日記の日から数える（plan.md 取1）
  t.check("コピーの頭にその日の日付が一つ", copied != null && copied.startsWith(stampY) && copied.split(stampY).length === 2, String(copied));

  /* 問いの元は利用者の記述から書いた字。配る器（js/。GitHub Pages で誰でも読める）に載せず、端末の記録
     （store.asks。設定の「問いの元を取り込む」）にだけ持つ（docs/thinking.md）。出力は場所だけ（字を出さない）。 */
  const fs = require("fs"), path = require("path"), jsDir = path.join(__dirname, "..", "js");
  const shipped = fs.readdirSync(jsDir).filter((f) => f.endsWith(".js"))
    .filter((f) => /\bhint:\s*["'`][^"'`]{10,}/.test(fs.readFileSync(path.join(jsDir, f), "utf8")));
  t.check("配る器に問いの元（出典・文脈つきの問い）が無い", !shipped.length, shipped.join(" "));
  t.check("初めて開いた端末に問いの元は無い", await page.evaluate(() => KN.store.get().asks.length === 0 && !KN.askItems));

  /* 頁の組み（構1）：書いた頁（席1 の過ぎた日）にも評価の言葉・割合・赤い色が無い（体重・歩数・眠り・食事・済ませたことを引いても）。 */
  const pg = await page.evaluate(async (d) => {
    const S = KN.store, W = KN.diaryPosts.TAG;
    KN.app.showScreen("archive"); KN.screens.archive.goDay(d);
    S.setDayLog(d, { memo: `08:00${W}\n朝の字`, wake: "06:40", sleep: "23:10" });
    S.addWeight({ day: d, time: "06:50", kg: 60.2 });
    S.addMeal({ day: d, time: null, slot: "lunch", items: [], memo: "そば" });
    S.setHealth(d, "steps", 4321); S.setHealth(d, "sleep", 380);
    await new Promise((r) => setTimeout(r, 400));
    const log = document.querySelector("#screen-archive .arc-log");
    const red = [...log.querySelectorAll(".pg-row, .pg-row *")].filter((e) => !e.closest(".arc-log-day")).some((e) => /rgb\((2[0-5]\d|1[89]\d), ([0-6]?\d), ([0-6]?\d)\)/.test(getComputedStyle(e).color));
    return { text: log.innerText, rows: log.querySelectorAll(".pg-row").length, red };
  }, days.yest);
  const hitsP = FORBIDDEN.filter((w) => pg.text.includes(w));
  t.check("頁の行に評価の言葉・割合が無い", pg.rows >= 5 && !hitsP.length && !/\d\s*[%％]/.test(pg.text), `${pg.rows} ${hitsP.join(",")}`);
  t.check("頁の行に赤い字が無い", !pg.red);
  /* 今日の頁（席1 の机の下）にも同じ見張り。時計を今日の 23:50 に置く。daily にはその記録の行を出さない。 */
  await page.clock.setFixedTime(await page.evaluate(() => { const t = new Date(); t.setHours(23, 50, 0, 0); return t.getTime(); }));
  await page.evaluate(() => {
    const S = KN.store, d = KN.util.todayKey(), W = KN.diaryPosts.TAG;
    S.setDayLog(d, { memo: `08:00${W}\n朝の字`, wake: "06:40", sleep: "23:10" });
    S.addWeight({ day: d, time: "06:50", kg: 60.2 });
    S.addMeal({ day: d, time: null, slot: "lunch", items: [], memo: "そば" });
    S.setHealth(d, "steps", 4321); S.setHealth(d, "sleep", 380);
    KN.screens.archive.goDay(d);   // 見ている日は全部の席で一つ（昨日を見たまま移らない）
    KN.app.showScreen("todo");
  });
  await page.waitForTimeout(500);
  const inDaily = await page.evaluate(() => { const r = document.getElementById("screen-todo"); return { rows: r.querySelectorAll(".pg-row").length, hit: (r.textContent.match(/起床|体重|60\.2|そば|日記/g) || []).join() }; });
  t.check("daily に今日の記録（起床・体重・食事・日記）の行を出さない", !inDaily.rows && !inDaily.hit, JSON.stringify(inDaily));
  await page.evaluate(() => { KN.app.showScreen("archive"); KN.screens.archive.goDay(KN.util.todayKey()); });
  await page.waitForTimeout(500);
  const md = await page.evaluate(() => {
    const p = document.querySelector("#screen-archive .day-slide:not(.is-peek) .arc-log");
    if (!p) return null;
    const red = [...p.querySelectorAll(".pg-row, .pg-row *")].filter((e) => !e.closest(".arc-log-day")).some((e) => /rgb\((2[0-5]\d|1[89]\d), ([0-6]?\d), ([0-6]?\d)\)/.test(getComputedStyle(e).color));
    return { text: p.innerText, rows: p.querySelectorAll(".pg-row").length, red };
  });
  const hitsM = md ? FORBIDDEN.filter((w) => md.text.includes(w)) : [];
  t.check("今日の頁にも評価の言葉・割合・赤い字が無い", !!md && md.rows >= 4 && !hitsM.length && !/\d\s*[%％]/.test(md.text) && !md.red, JSON.stringify(md && { rows: md.rows, hitsM, red: md.red }));

  t.check("ページのエラーが無い", !errors.length, errors.join(" | "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
