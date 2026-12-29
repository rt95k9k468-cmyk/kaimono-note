/* 思考のホーム・時刻ごとの日記（docs/thinking.md）。
   - 本文は一つの文字のまま：一件は「このアプリが書いた時刻の行」（見えない印 U+2060 つき）から。
     印の無い時刻の行（前からの本文・取り込んだ本文・10月12〜13日の版の一件）は分けず、一字も変わらない
   - 頁の組み（構1・js/day-page.js）：6.2 の例・同じ時刻の順・束ね（用事三つ・買い物30分）・枠だけの食事・時間帯の境（node）。
     一件は頁の行。長い一件は頭と終わりの三行ずつで畳み「全文を読む」で伸び縮み。押すと道具（直す・写す・ノートへ移す。
     日付と育休の行だけの頭には出さない）。作成は Daily Log の ⋯
   - 印は書き出し→取り込み・写し（diary-idb）にそのまま乗る
   - 日記の頁は席1。今日も過ぎた日も机の下（今日は書いたものがある日だけ）。daily には日記の字も行も出さず、「いま」の筆だけ。
     席1 の＋は日記の紙、線・二度押しは無い。筆は種類を選ばずに書く紙（新しい一件）
   - 今日の問いは開くたびにでたらめに引き、最近出た問い（askSeen）を避ける（読み込み直すと替わる）
   - 打った先から残る（時刻は打ち始めた時）。直しても時刻の行は変わらない。空にすると外れ、元に戻せる
   - 開いて閉じただけでは本文の形を変えない（空行の多い一件でも）
   - ノートへ移す：新しいノート（作った日＝その一件の時刻）・前からのノートの終わり（日付と時刻の行）。
     書けたと確かめてから日記から外し、元に戻すで両方戻る
   - コピーは前のまま（本文はそのまま・完了したことなど）
   - 設定「一枚」で前の紙（過ぎた日の行を押すと日記の紙）
   - 本文を読めない日は書く紙を開かない。達成・変化の札は新しくは出ない
   日記の本文は試験用の無難な字だけ。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/diary-chat.js */
const path = require("path");
const { open, checker, pen, ASKS } = require("./lib");

global.window = global;
require(path.join(__dirname, "..", "js", "diary-posts.js"));
const P = global.KN.diaryPosts;

const t = checker("diary-chat");
/* 印。tag は、字の中の「時刻だけの行」に印を付ける（このアプリが書いた形）。 */
const W = P.TAG;
const tag = (s) => s.replace(/^((?:\d{1,2}\/\d{1,2} )?\d{1,2}:\d\d)$/gm, `$1${W}`);
const AT = new Date(2026, 9, 6, 12, 34);

/* ---- 文字だけ（純粋） ---- */
{
  const legacy = "2026.10.06（火）\n\n前からの地の文。\n\n6:30\n起きた時刻の行も地の文のうち";
  const items = P.parse("前からの地の文。");
  t.check("時刻の行の無い本文は、頭の一件だけ", items.length === 1 && items[0].mark === null && items[0].text === "前からの地の文。");
  const a = P.add("前からの地の文。\n\n", "  一件目\n二行目\n\n", tag("12:34"));
  t.check("足すと空の行一つをはさんで終わりに", a.memo === tag("前からの地の文。\n\n12:34\n  一件目\n二行目"), JSON.stringify(a.memo));
  t.check("本文の無い日は頭の字を置いてから", P.add("", "はじめて", tag("08:00"), "2026.10.06（火）\n\n").memo === tag("2026.10.06（火）\n\n08:00\nはじめて"));
  t.check("空は足さない", P.add("x", " \n ", tag("08:00")) === null);
  const two = P.add(a.memo, "二件目", tag("13:00")).memo;
  const it = P.parse(two)[1];
  const ed = P.swap(two, P.chunkAt(it), P.chunkOf(two, it), P.chunk(it, "一件目を直した"));
  t.check("直すのはその一件だけ（時刻の行・ほかはそのまま）", ed === tag("前からの地の文。\n\n12:34\n一件目を直した\n\n13:00\n二件目"), JSON.stringify(ed));
  t.check("開いたときの字が無ければ書かない", P.swap(two, P.chunkAt(it), "ちがう字", "x") === null);
  const mid = P.parse(ed)[1];
  t.check("まん中を外すと継ぎ目は空の行一つ", P.take(ed, P.chunkAt(mid), P.chunkOf(ed, mid)) === tag("前からの地の文。\n\n13:00\n二件目"));
  const last = P.parse(ed)[2];
  t.check("終わりを外すと空白を残さない", P.take(ed, P.chunkAt(last), P.chunkOf(ed, last)) === tag("前からの地の文。\n\n12:34\n一件目を直した"));
  const head = P.parse(ed)[0];
  t.check("頭を外すと一件目から", P.take(ed, P.chunkAt(head), P.chunkOf(ed, head)) === tag("12:34\n一件目を直した\n\n13:00\n二件目"));
  const wide = P.parse(`１０/７ ０７：０５${W}\n次の日に書いた`);
  t.check("全角・ほかの日の時刻の行も読む", wide.length === 1 && wide[0].at === "07:05" && wide[0].date === "10/7");
  t.check("書いた日が違えば日付も（印つき）", P.mark(new Date(2026, 9, 7, 7, 5), "2026-10-06") === `10/7 07:05${W}`
    && P.mark(new Date(2026, 9, 6, 7, 5), "2026-10-06") === `07:05${W}`);
  const lg = P.parse(legacy);
  t.check("印の無い「6:30」だけの行は分けない（地の文のまま）", lg.length === 1 && lg[0].text === legacy.trim(), JSON.stringify(lg));
}

/* ---- 頁の並び（構1・shots/vision/README.md 6.2。js/day-page.js は読むだけ） ---- */
{
  require(path.join(__dirname, "..", "js", "day-page.js"));
  const D = global.KN.dayPage;
  const D15 = "2026-11-15", D16 = "2026-11-16";
  const td = (id, o) => Object.assign({ id, title: id, due: null, time: null, doneDay: D15 }, o);
  const pick = (rows, kind) => rows.filter((x) => x.kind === kind);
  const ats = (rows) => rows.filter((x) => x.zone === "time").map((x) => `${x.kind}@${x.at}`).join(" ");
  const todos = [td("a", { due: D15, time: "10:00", doneClock: "11:30" }), td("b", { due: D15, time: "20:00", doneClock: "19:39" }),
    td("c", { doneClock: "09:05" }), td("d", { due: "2026-11-14", time: "10:00", doneClock: "08:00" }),
    td("x1", { doneClock: "21:00" }), td("x2", { doneClock: "21:00" }), td("x3", { doneClock: "21:00" })];
  const r = D.rows({ day: D15, todos });
  const at = (id) => { const x = pick(r, "done").find((y) => (y.items || [y.item]).some((i) => i.id === id)); return x && x.at; };
  t.check("頁：10:00 の予定を 11:30 に丸 → 10:00", at("a") === "10:00", at("a"));
  t.check("頁：20:00 の用事を 19:39 に丸 → 19:39", at("b") === "19:39", at("b"));
  t.check("頁：時刻なしの持ち越しを 09:05 に丸 → 09:05", at("c") === "09:05", at("c"));
  t.check("頁：前の日 10:00 の予定を今日 08:00 に丸 → 08:00", at("d") === "08:00", at("d"));
  const three = pick(r, "done").find((x) => x.many);
  t.check("頁：21:00 に三つ続けて丸 → 一行に三つ", !!three && three.at === "21:00" && three.items.length === 3, JSON.stringify(three));
  t.check("頁：押した日でない頁には出ない", D.rows({ day: "2026-11-14", todos }).length === 0);
  const night = D.rows({ day: D15, sleep: "01:10", wake: "07:00", posts: [{ mark: "x", at: "23:10", text: "夜" }] });
  t.check("頁：就寝 01:10 は 23時台より後ろ（頁の最後）", ats(night) === "wake@07:00 post@23:10 sleep@01:10", ats(night));
  const morn = D.rows({ day: D16, wake: "06:30", sleepMin: 320, posts: P.parse(tag("2026.11.16（月）\n\n00:40\n夜中の一件\n\n08:00\n朝")) });
  t.check("頁：起床と眠りの長さは同じ行", pick(morn, "wake")[0].sleepMin === 320);
  t.check("頁：00:40 に書いた一件は頭の次（時刻の並びのいちばん上）", morn[0].kind === "head" && ats(morn) === "post@00:40 wake@06:30 post@08:00", ats(morn));
  const meal = D.rows({ day: D15, meals: [{ slot: "breakfast", time: null, text: "パン" }, { slot: "dinner", time: "18:40", text: "鍋" }, { slot: "lunch", time: null, text: " " }] });
  t.check("頁：時刻を入れていない朝食は朝の並びに「朝」", pick(meal, "meal")[0].at === "朝" && pick(meal, "meal")[0].min === 420 && pick(meal, "meal").length === 2, JSON.stringify(meal));
  t.check("頁：時刻のある食事はその時刻", pick(meal, "meal")[1].at === "18:40");
  const same = D.rows({ day: D15, wake: "07:00", weight: { time: "07:00", kg: 60 }, meals: [{ slot: "breakfast", time: "07:00", text: "x" }],
    todos: [td("t", { doneClock: "07:00" })], bought: [{ id: "i", title: "牛乳", day: D15, clock: "07:00" }], posts: [{ mark: "m", at: "07:00", text: "y" }], sleep: "07:00" });
  t.check("頁：同じ時刻は 起床→体重→食事→済ませた→買った→言葉→就寝", ats(same) === "wake@07:00 weight@07:00 meal@07:00 done@07:00 bought@07:00 post@07:00 sleep@07:00", ats(same));
  t.check("頁：時刻の字は一度だけ", same.filter((x) => x.zone === "time" && x.showAt).length === 1);
  const moved = D.rows({ day: D15, todos: [td("a", { due: D15, time: "12:00", doneClock: "11:30" })] });
  t.check("頁：時刻を直すと次に描くとき動く（写しを持たない）", pick(moved, "done")[0].at === "11:30");
  const shop = D.rows({ day: D15, bought: [["a", "10:00"], ["b", "10:20"], ["c", "10:45"], ["d", "11:30"]].map(([id, c]) => ({ id, title: id, day: D15, clock: c })) });
  t.check("頁：買ったものは30分以内の続きを一行に", pick(shop, "bought").length === 2 && pick(shop, "bought")[0].items.length === 3, JSON.stringify(pick(shop, "bought")));
  const two = D.rows({ day: D15, todos: [td("p", { doneClock: "09:00" }), td("q", { doneClock: "09:10" })] });
  t.check("頁：済ませた用事は二つなら束ねない", pick(two, "done").length === 2 && !two.some((x) => x.many));
  const ends = D.rows({ day: D15, posts: [{ mark: "m", at: "07:10", date: "11/16", text: "あと" }], steps: 8000, weight: { time: null, kg: 61 } });
  t.check("頁：あとの日に書いた一件は終わりに日付つき・歩数と時刻の無い体重は足もと",
    ends.map((x) => `${x.zone}:${x.kind}`).join(" ") === "end:later foot:weight foot:steps" && ends[0].at === "11/16 07:10", JSON.stringify(ends));
  const band = D.rows({ day: D15, slotOf: (m) => (m < 600 ? "morning" : "day"), todos: [td("p", { doneClock: "09:00" }), td("q", { doneClock: "11:00" })] });
  t.check("頁：時間帯の境に印（空けて太く）", !band[0].brk && band[1].brk);
}

/* ---- 前からの本文・取り込んだ本文は分けない（印の無い時刻の行） ---- */
{
  const old = "2025.03.02（日）\n\n\n08:30\n起きた。\n\n１２：００\n昼。\n\n10/12 08:52\n前の版の一件\n\n\n\n"
    + "長い段落".repeat(200) + "\n  字下げの行\n21:30";
  const it = P.parse(old);
  t.check("時刻らしい行・全角・日付つき・空行・長文があっても一件（頭）のまま", it.length === 1 && it[0].mark === null
    && it[0].text === old.replace(/^\s+|\s+$/g, ""), JSON.stringify(it.map((x) => x.mark)));
  t.check("印の無い時刻の行は時刻の行として読まない", P.markOf("08:30") === null && P.markOf("10/12 08:52") === null
    && P.markOf(`08:30${W}`).at === "08:30" && P.markOf(`０８：３０${W}  `).at === "08:30");
  t.check("行のなかの印は時刻の行にしない", P.markOf(`08:30${W}あと`) === null && P.markOf(`${W}08:30`) === null);
  const r = P.add(old, "新しい一件", P.mark(new Date(2026, 9, 13, 9, 5), "2026-10-13"));
  t.check("前からの本文に足しても、前の字は一字も変わらない", r.memo.startsWith(old.replace(/\s+$/, "")), "");
  const two = P.parse(r.memo);
  t.check("足した一件だけが分かれる", two.length === 2 && two[1].at === "09:05" && two[1].text === "新しい一件");
  t.check("足した一件を外すと前の本文に戻る（終わりの空白だけ落ちる）",
    P.take(r.memo, P.chunkAt(two[1]), P.chunkOf(r.memo, two[1])) === old.replace(/\s+$/, ""));
  t.check("JSON を通っても印は残る", P.parse(JSON.parse(JSON.stringify(r.memo))).length === 2);
}

(async () => {
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(AT); },
  });
  await page.evaluate((a) => KN.store.setAsks(a), ASKS);   // 問いの元は端末の記録にだけある
  let day = await page.evaluate(() => KN.util.todayKey());
  const memo = () => page.evaluate((d) => (KN.store.dayLog(d) || {}).memo || "", day);
  const setMemo = (m) => page.evaluate(([d, v]) => KN.store.setDayLog(d, { memo: v }), [day, m]);
  const sheetOpen = () => page.waitForSelector(".sheet.is-open.is-card .js-memo", { timeout: 4000 });
  const closeSheet = async () => {
    await page.click(".sheet.is-open .js-ok");
    await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 4000 }).catch(() => {});
    /* 閉じかけの紙は片づくまで押すものを受け止める（重いときは 150ms では残っていた）。 */
    await page.waitForFunction(() => !document.querySelector("#sheet-root .sheet"), null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(150);
  };
  /* 閉じたときの一言は、閉じた瞬間に出て 3.6 秒で消える（ui.js の TOAST_MS）。紙が片づくのを待ってから見ると、
     混んだ機械では消えたあとだった（2026年11月3日、-j 3）。閉じる前に耳を付け、出た一言をそこで聞き取る。 */
  const listen = () => page.evaluate(() => {
    window.__said = [];
    if (window.__ear) return;
    window.__ear = new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
      const msg = n.nodeType === 1 && (n.matches(".toast-msg") ? n : n.querySelector(".toast-msg"));
      if (msg) window.__said.push(msg.textContent);
    })));
    window.__ear.observe(document.body, { childList: true, subtree: true });
  });
  const said = () => page.evaluate(() => (window.__said || []).join("|"));
  /* 日記の頁は席1（今日も過ぎた日も）。R は頁の器、day は記録の日。 */
  const TODAY = day, YEST = "2026-10-05", R = "#screen-archive .day-slide:not(.is-peek)";
  const goPage = async (d) => { day = d;
    await page.evaluate((k) => { KN.app.showScreen("archive"); KN.screens.archive.goDay(k); }, d); await page.waitForTimeout(400); };
  const toToday = () => goPage(TODAY), toPast = () => goPage(YEST);
  /* 直す・写す・ノートへ移すは、言葉の行を押すと出る道具（構1）。開いていれば押し直さない。 */
  const tool = async (k, name) => {
    const p = `${R} .arc-post[data-k="${k}"]`;
    if (!(await page.$(`${p}.is-tools`))) await page.click(`${p} .arc-post-text`);
    await page.click(`${p} .js-post-${name}`);
  };
  const posts = () => page.evaluate((r) => [...document.querySelectorAll(`${r} .arc-log-row.is-chat .arc-post`)]
    .map((p) => ({ at: (p.querySelector(".arc-post-at") || {}).textContent || null, text: p.querySelector(".arc-post-text").textContent })), R);
  const dailyText = () => page.evaluate(() => { KN.screens.todo.render(); return document.getElementById("screen-todo").textContent; });

  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(500);

  /* ---- 席1 の今日：候の札のすぐ下に机（日記に書く・コピー・今日の問い）。席3 に問いも筆も無い ---- */
  /* 札の絵は読み終わるまで待つ（混んだ機械では 500ms で読み終わらず揺れた。2026年10月31日、-j 6）。 */
  await page.waitForFunction(() => { const h = document.querySelector("#screen-archive .arc-desk .think-home");
    return !h || [...h.querySelectorAll("img")].every((im) => im.complete); }, null, { timeout: 8000 }).catch(() => {});
  const home = await page.evaluate(() => {
    const root = document.getElementById("screen-archive"), mid = document.getElementById("screen-todo");
    const desk = root.querySelector(".day-slide > .arc-desk"), h = desk && desk.querySelector(".think-home");
    return { home: !!h, after: !!(desk && desk.previousElementSibling && desk.previousElementSibling.classList.contains("arc-season")),
      write: !!(desk && desk.querySelector(".js-desk-write")), copy: !!(desk && desk.querySelector(".js-desk-copy")), pen: !!mid.querySelector(".wk-pen"),
      think: !!(h && h.querySelector(".js-think-new")), mid: !!mid.querySelector(".think-home"), log: !!root.querySelector(".day-slide:not(.is-peek) .arc-log"),
      q: h ? (h.querySelector(".js-think-q") || {}).textContent : "",
      arts: h ? [...h.querySelectorAll("img")].map((im) => im.complete && im.naturalWidth > 0) : [],
      emoji: /\p{Extended_Pictographic}/u.test(root.innerText) };
  });
  t.check("席1 の今日：候の札のすぐ下に机（日記に書く・コピー・今日の問い）。思考の札は無い", home.home && home.after && home.write && home.copy && !home.think, JSON.stringify(home));
  t.check("書いていない今日に Daily Log は無く、daily に問いも筆も無い", !home.log && !home.mid && !home.pen, JSON.stringify(home));
  t.check("今日の問いがあり、絵は無い（意6：紙色の机。朱は筆の絵だけ）", /[？。]$/.test(home.q || "") && home.arts.length === 0, JSON.stringify(home));
  t.check("絵文字なし", !home.emoji);

  /* ---- 書く口：種類を選ばずに書く紙。打った先から残る ---- */
  /* ---- 今日の問い：「別の問い」で替わる。この問いから考える＝答える紙（問いは欄の外）。打つまで書かない ---- */
  {
    const q0 = await page.textContent("#screen-archive .js-think-q");
    await page.click("#screen-archive .js-think-other");
    const q1 = await page.textContent("#screen-archive .js-think-q");
    t.check("別の問いで替わる", q0 && q1 && q0 !== q1, `${q0} → ${q1}`);
    const before0 = await memo();
    await page.waitForFunction(() => KN.notes && KN.notes.state() === "on", null, { timeout: 5000 });
    const notes0 = await page.evaluate(() => KN.notes.list().length);
    await page.click("#screen-archive .js-think-today");
    await page.waitForSelector(".sheet.is-open .ask-sheet-q", { timeout: 4000 });
    const v = await page.evaluate(() => { const s = document.querySelector(".sheet.is-open"), a = s.querySelector(".js-a");
      return { q: s.querySelector(".ask-sheet-q").textContent.trim(), v: a.value, focus: document.activeElement === a }; });
    t.check("答える紙：問いは欄の外・欄は空・カーソルは欄", v.q === q1 && v.v === "" && v.focus, JSON.stringify(v));
    await closeSheet();
    t.check("打たずに閉じれば書かない", (await memo()) === before0
      && (await page.evaluate(() => KN.notes.list().length)) === notes0);
  }

  /* ---- 思考（notes の＋の小窓「考える」。意4b）：thinking に新しいノート。冊の小窓は出さず本文へ。打たずに閉じれば残らない ---- */
  {
    const n0 = await page.evaluate(() => { sessionStorage.removeItem("kn-book-first"); return KN.notes.list().length; });
    await page.evaluate(() => KN.app.showScreen("notes"));
    await page.waitForTimeout(500);
    const openThink = async () => {
      await page.click("#dock .add-fab");
      await page.click('.fab-menu [data-k="think"]');
      await page.waitForSelector(".sheet.is-note.is-open", { timeout: 4000 });
      await page.waitForTimeout(700);   // 小窓が出るなら、紙が育ちきったところで出る
    };
    const closeNote = async () => {
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector(".sheet.is-note.is-open"), null, { timeout: 4000 });
      await page.waitForTimeout(300);
    };
    await openThink();
    const v = await page.evaluate(() => { const s = document.querySelector(".sheet.is-note.is-open"), a = document.activeElement;
      return { nb: s.querySelector(".js-nb").textContent.trim(), pick: !!document.querySelector(".note-pop.is-pick"),
        body: !!a && s.contains(a) && !a.classList.contains("js-title") }; });
    t.check("思考の丸：thinking の新しいノート・冊の小窓なし・本文にカーソル", v.nb === "thinking" && !v.pick && v.body, JSON.stringify(v));
    await closeNote();
    t.check("思考：打たずに閉じれば残らない", (await page.evaluate(() => KN.notes.list().length)) === n0);
    await openThink();
    await page.keyboard.insertText("考えのはじまり");
    await closeNote();
    const made = await page.evaluate(() => KN.notes.list().filter((n) => n.body === "考えのはじまり").map((n) => n.notebook));
    t.check("思考：書けば thinking のノート", made.length === 1 && made[0] === "thinking", JSON.stringify(made));
    await page.evaluate(() => sessionStorage.setItem("kn-book-first", "off"));
    await page.evaluate(() => KN.app.showScreen("archive"));
    await page.waitForTimeout(500);
  }

  await pen(page);
  await sheetOpen();
  const s1 = await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-open");
    return { focused: document.activeElement === s.querySelector(".js-memo"), pick: !!s.querySelector(".js-pick, .arc-pick-b"),
      ok: s.querySelector(".js-ok").textContent.trim(), title: s.querySelector(".sheet-title").textContent.trim(),
      ph: s.querySelector(".js-memo").placeholder, at: s.querySelector(".wr-cur .js-at").textContent };
  });
  t.check("書く紙はいまのことの欄にカーソル・種類の札なし", s1.focused && !s1.pick, JSON.stringify(s1));
  t.check("ボタンは「完了」・空の欄に短い案内・題はその日・時刻の列にいま", s1.ok === "完了" && !!s1.ph && /10月6日/.test(s1.title) && s1.at === "12:34", JSON.stringify(s1));
  await page.focus(".sheet.is-open .js-memo");
  await page.keyboard.insertText("一件目の字");
  await page.waitForTimeout(800);
  const m1 = await memo();
  t.check("打った先から残る（頭に日付の行・時刻の行）", /^2026\.10\.06（火）\n/.test(m1) && m1.endsWith(tag("\n\n12:34\n一件目の字")), JSON.stringify(m1));
  await listen();
  await closeSheet();
  t.check("新しい一件を閉じたら「保存しました」", /保存しました/.test(await said()), await said());
  t.check("daily に日記の字も「日記」の行も出ない", !/一件目の字|日記/.test(await dailyText()));
  await toToday();
  const p1 = await posts(), kids = await page.evaluate((r) => [...document.querySelector(r).children].map((e) => ["arc-season", "arc-desk", "day-main", "arc-shelf"].find((c) => e.classList.contains(c)) || "?").join(), R);
  t.check("書いた今日は、席1 の机の下に Daily Log（12:34 の一件）", p1.length === 2 && p1[1].at === "12:34" && p1[1].text === "一件目の字" && kids.startsWith("arc-season,arc-desk,day-main,arc-shelf"), JSON.stringify([p1, kids]));

  /* ---- 席1 の＋は日記の紙（11月24日に戻した）。二件目は筆から ---- */
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(300);
  t.check("席1 に＋がある", await page.evaluate(() => !!document.querySelector("#dock .add-fab")));
  await pen(page);
  await sheetOpen();
  await page.focus(".sheet.is-open .js-memo");
  await page.keyboard.insertText("二件目の字");
  await closeSheet();
  await toToday();
  const m2 = await memo();
  t.check("二件目は終わりに", m2.endsWith(tag("\n\n12:34\n一件目の字\n\n12:34\n二件目の字")), JSON.stringify(m2));

  /* ---- 一件を直す：時刻の行もほかの一件も変わらない ---- */
  /* カーソルは開いた瞬間に見る。紙の作り（ui.js）は指の無い端末でだけ 320ms 後に最初の欄へカーソルを置くので、
     混んだ機械で測るのが遅れると、そちらを拾って揺れた（2026年10月31日、-j 6）。 */
  await page.evaluate(() => {
    window.__openFocus = null;
    const mo = new MutationObserver(() => {
      const m = document.querySelector("#sheet-root .sheet.is-card .js-memo");
      if (!m) return;
      window.__openFocus = document.activeElement === m;
      mo.disconnect();
    });
    mo.observe(document.body, { childList: true, subtree: true });
  });
  await tool(1, "edit");
  await sheetOpen();
  const s2 = await page.evaluate(() => {
    const s = document.querySelector(".sheet.is-open");
    return { v: s.querySelector(".js-memo").value, title: s.querySelector(".sheet-title").textContent.trim(),
      at: s.querySelector(".wr-cur .js-at").textContent, prev: s.querySelectorAll(".wr-prev .pg-row").length,
      ok: s.querySelector(".js-ok").textContent.trim(), focused: window.__openFocus !== false };
  });
  t.check("その一件の字で開く（時刻の列にその時刻・直前の行は無い・キーボードは出さない）",
    s2.v === "一件目の字" && s2.at === "12:34" && !/12:34/.test(s2.title) && s2.prev === 0 && s2.ok === "完了" && !s2.focused, JSON.stringify(s2));
  await page.focus(".sheet.is-open .js-memo");
  await page.keyboard.press("End");
  await page.keyboard.insertText("を直した");
  await listen();
  await closeSheet();
  t.check("直して閉じたら「更新しました」", /更新しました/.test(await said()), await said());
  const m3 = await memo();
  t.check("直したのはその一件だけ", m3 === m2.replace(tag("12:34\n一件目の字"), tag("12:34\n一件目の字を直した")), JSON.stringify(m3));

  /* ---- ここから過ぎた日の頁（席1）：開いて閉じただけでは形を変えない（空行の多い一件） ---- */
  await toPast();
  const odd = tag("前からの地の文。\n\n\n12:00\n\n空行のある一件\n\n\n13:00\nもう一件");
  await setMemo(odd);
  await page.waitForTimeout(300);
  await tool(1, "edit");
  await sheetOpen();
  await closeSheet();
  t.check("開いて閉じただけなら一字も変わらない", (await memo()) === odd, JSON.stringify(await memo()));

  /* ---- 空にして閉じると外れる → 元に戻す ---- */
  await tool(1, "edit");
  await sheetOpen();
  await page.fill(".sheet.is-open .js-memo", "");
  await page.dispatchEvent(".sheet.is-open .js-memo", "input");
  await closeSheet();
  const m4 = await memo();
  t.check("空にすると、その一件だけ外れる", m4 === tag("前からの地の文。\n\n13:00\nもう一件"), JSON.stringify(m4));
  const undo = await page.evaluate(() => { const b = [...document.querySelectorAll(".toast-action")].find((x) => x.textContent === "元に戻す"); if (b) b.click(); return !!b; });
  await page.waitForTimeout(200);
  t.check("元に戻すで戻る", undo && (await memo()) === odd, JSON.stringify(await memo()));

  /* ---- 「消す」（⋯） ---- */
  await tool(2, "edit");
  await sheetOpen();
  await page.click(".sheet.is-open .js-menu");
  await page.locator(".note-pop.is-open .note-pop-item", { hasText: "削除" }).click();
  await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(150);
  t.check("⋯ の「消す」で外れる", (await memo()) === tag("前からの地の文。\n\n\n12:00\n\n空行のある一件"), JSON.stringify(await memo()));

  /* ---- コピーは前のまま（本文はそのまま、済んだやること） ---- */
  await setMemo(tag("2026.10.06（火）\n\n08:00\n朝の一件\n\n12:34\n昼の一件"));
  const copied = await page.evaluate(async (d) => {
    const at = KN.util.dayDate(d); at.setHours(12, 0, 0, 0);
    KN.store.update((s) => { s.todos.push({ id: "cp-done", title: "試験のやること", createdAt: at.toISOString(), due: d, time: null, done: true, doneAt: at.toISOString(), order: 998 }); });
    await new Promise((r) => setTimeout(r, 400));
    let got = null;
    Object.defineProperty(navigator, "clipboard", { configurable: true,
      value: { writeText: (s) => { got = s; return Promise.resolve(); } } });
    document.querySelector("#screen-archive .js-log-copy").click();
    await new Promise((r) => setTimeout(r, 200));
    return got;
  }, day);
  t.check("コピーは本文そのまま＋完了したこと", copied != null
    && copied.startsWith(tag("2026.10.06（火）\n\n08:00\n朝の一件\n\n12:34\n昼の一件\n\n"))
    && /完了したこと（この日にやり終えたもの）\n・試験のやること/.test(copied), JSON.stringify(copied));
  /* からだの記録：総消費と睡眠は一行ずつ、内わけを括弧に（2026年11月29日）。手で直した睡眠には型を付けない。 */
  const bodyCopy = await page.evaluate(async (d) => {
    const S = KN.store;
    S.setHealth(d, "steps", 8432); S.setHealth(d, "activeEnergy", 430); S.setHealth(d, "restingEnergy", 1520);
    S.putHealth({ type: "sleep", day: d, value: 409, unit: "分", source: "ヘルスケア" });
    S.setDayLog(d, { sleepStages: { deep: 70, core: 245, rem: 94, awake: 22, asleepMin: 409, inBedMin: 431 } }, { source: "health" });
    const copy = async () => {
      await new Promise((r) => setTimeout(r, 400));
      let got = null;
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (s) => { got = s; return Promise.resolve(); } } });
      document.querySelector("#screen-archive .js-log-copy").click();
      await new Promise((r) => setTimeout(r, 200));
      return got;
    };
    const a = await copy();
    S.setHealth(d, "sleep", 420);
    return [a, await copy()];
  }, day);
  t.check("コピーのからだ：総消費と睡眠は一行ずつ内わけつき・手で直した睡眠は時間だけ",
    /からだの記録\n・歩数 8,432歩\n・総消費 1,950kcal（安静時 1,520kcal、アクティブ 430kcal）\n・睡眠 6時間49分（深い 1時間10分、コア 4時間5分、レム 1時間34分、覚醒 22分）/.test(bodyCopy[0])
    && /\n・睡眠 7時間00分(\n|$)/.test(bodyCopy[1]), JSON.stringify(bodyCopy));

  /* ---- ノートへ移す：新しいノート ---- */
  await page.waitForFunction(() => KN.notes && KN.notes.state() === "on", null, { timeout: 5000 });
  await tool(1, "edit");
  await sheetOpen();
  await page.click(".sheet.is-open .js-menu");
  await page.locator(".note-pop.is-open .note-pop-item", { hasText: "ノートに移動" }).click();
  await page.waitForSelector(".sheet.is-open .js-fresh", { timeout: 4000 });
  const picker = await page.evaluate(() => document.querySelector(".sheet.is-open .sheet-title").textContent.trim());
  t.check("移す先の紙（新しいノートが頭）", picker === "ノートに移動", picker);
  await page.click(".sheet.is-open .js-fresh");
  await page.waitForFunction(() => [...document.querySelectorAll(".toast-msg")].some((x) => x.textContent === "ノートに移動しました"), null, { timeout: 4000 }).catch(() => {});
  const moved = await page.evaluate((d) => {
    const n = KN.notes.list().find((x) => x.body === "朝の一件");
    return { n: !!n, created: n ? n.createdAt : null, local: n ? new Date(n.createdAt).getHours() * 100 + new Date(n.createdAt).getMinutes() : null,
      memo: (KN.store.dayLog(d) || {}).memo, id: n ? n.id : null };
  }, day);
  t.check("新しいノートに、その一件の字", moved.n, JSON.stringify(moved));
  t.check("作った日はその一件の時刻（8:00）", moved.local === 800, JSON.stringify(moved));
  t.check("日記からは外れる", moved.memo === tag("2026.10.06（火）\n\n12:34\n昼の一件"), JSON.stringify(moved.memo));
  const idb = await page.evaluate((id) => new Promise((res) => {
    const r = indexedDB.open("kaimono-note-notes");
    r.onsuccess = () => { const g = r.result.transaction("notes").objectStore("notes").get(id); g.onsuccess = () => res(g.result ? g.result.body : null); };
    r.onerror = () => res(null);
  }), moved.id);
  t.check("ノートは入れ物に書けている", idb === "朝の一件", String(idb));
  await page.evaluate(() => { const b = [...document.querySelectorAll(".toast-action")].find((x) => x.textContent === "元に戻す"); if (b) b.click(); });
  await page.waitForTimeout(300);
  const back = await page.evaluate(([d, id]) => ({ memo: (KN.store.dayLog(d) || {}).memo, note: !!KN.notes.get(id) }), [day, moved.id]);
  t.check("元に戻すで、日記に戻りノートは消える", back.memo === tag("2026.10.06（火）\n\n08:00\n朝の一件\n\n12:34\n昼の一件") && !back.note, JSON.stringify(back));

  /* ---- ノートへ移す：前からのノートの終わりへ ---- */
  const nid = await page.evaluate(() => {
    const n = KN.notes.draft();
    n.title = "試験のノート"; n.body = "前からの本文";
    KN.notes.put(n);
    return n.id;
  });
  await page.evaluate(() => KN.notes.flush());
  await tool(2, "edit");
  await sheetOpen();
  await page.click(".sheet.is-open .js-menu");
  await page.locator(".note-pop.is-open .note-pop-item", { hasText: "ノートに移動" }).click();
  await page.waitForSelector(`.sheet.is-open .note-ver[data-id="${nid}"]`, { timeout: 4000 });
  await page.click(`.sheet.is-open .note-ver[data-id="${nid}"]`);
  await page.waitForFunction(() => [...document.querySelectorAll(".toast-msg")].some((x) => x.textContent === "ノートに移動しました"), null, { timeout: 4000 }).catch(() => {});
  const app = await page.evaluate(([d, id]) => ({ body: KN.notes.get(id).body, memo: (KN.store.dayLog(d) || {}).memo }), [day, nid]);
  t.check("前からのノートの終わりに日付と時刻の行と字", app.body === "前からの本文\n\n10月5日(月) 12:34\n昼の一件", JSON.stringify(app.body));
  t.check("日記からは外れる（頭と一件目は残る）", app.memo === tag("2026.10.06（火）\n\n08:00\n朝の一件"), JSON.stringify(app.memo));

  /* ---- 起床・就寝の行（時刻の行）・「一枚で開く」は一枚の紙へ（時刻の欄と本文ぜんぶ） ---- */
  const base = await memo();
  t.check("起床・就寝が無ければ時刻の行も無い", !(await page.$("#screen-archive .arc-log-row.is-chat .js-times")));
  await page.click("#screen-archive .arc-log .js-log-more");
  await page.waitForSelector(".note-pop.is-open .note-pop-item", { timeout: 4000 }).catch(() => {});
  const sub = await page.evaluate(() => { const b = [...document.querySelectorAll(".note-pop.is-open .note-pop-item")].find((x) => /1日分をまとめて開く/.test(x.textContent));
    return b ? (b.querySelector(".note-pop-sub") || {}).textContent || "" : null; });
  t.check("作成の札は Daily Log の ⋯ の「一枚で開く」の下に", /^作成 /.test(sub || ""), JSON.stringify(sub));
  await page.keyboard.press("Escape");
  await page.evaluate((d) => KN.store.setDayLog(d, { wake: "06:10" }), day);
  await page.waitForTimeout(300);
  await page.click("#screen-archive .arc-log-row.is-chat .js-times");
  await sheetOpen();
  const viaTimes = await page.evaluate(() => ({ t: document.querySelector(".sheet.is-open .sheet-title").textContent,
    wake: !!document.querySelector(".sheet.is-open .js-wake"), v: document.querySelector(".sheet.is-open .js-memo").value }));
  t.check("起床・就寝の行を押すと一枚の紙（時刻の欄・本文ぜんぶ）", / の日記/.test(viaTimes.t) && viaTimes.wake && viaTimes.v === base, JSON.stringify(viaTimes));
  await closeSheet();
  await tool(1, "edit");
  await sheetOpen();
  await page.click(".sheet.is-open .js-menu");
  await page.locator(".note-pop.is-open .note-pop-item", { hasText: "1日分をまとめて開く" }).click();
  await page.waitForFunction(() => { const x = document.querySelector(".sheet.is-open .sheet-title"); return !!x && / の日記/.test(x.textContent); }, null, { timeout: 4000 }).catch(() => {});
  const viaMenu = await page.evaluate(() => document.querySelector(".sheet.is-open .js-memo").value);
  t.check("「⋯」の「一枚で開く」で本文ぜんぶの紙", viaMenu === base, JSON.stringify(viaMenu));
  await closeSheet();
  t.check("開いて閉じただけなら本文は同じ", (await memo()) === base);

  /* ---- 書いたばかりの一件も「消す」で外れ、元に戻せる（今日・席3 の筆） ---- */
  await toToday();
  await setMemo(base);
  await pen(page);
  await sheetOpen();
  await page.focus(".sheet.is-open .js-memo");
  await page.keyboard.insertText("すぐ消す一件");
  await page.waitForTimeout(800);
  const withNew = await memo();
  await page.click(".sheet.is-open .js-menu");
  await page.locator(".note-pop.is-open .note-pop-item", { hasText: "削除" }).click();
  await page.waitForFunction(() => !document.querySelector(".sheet.is-open"), null, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(150);
  t.check("書いたばかりの一件を消す", withNew.endsWith(tag("\n\n12:34\nすぐ消す一件")) && (await memo()) === base, JSON.stringify(await memo()));
  await page.evaluate(() => { const b = [...document.querySelectorAll(".toast-action")].find((x) => x.textContent === "元に戻す"); if (b) b.click(); });
  await page.waitForTimeout(200);
  t.check("…元に戻せる", (await memo()) === withNew, JSON.stringify(await memo()));
  await setMemo(base);
  await page.waitForTimeout(200);
  await toPast();

  /* ---- 頁の行：長い一件は頭と終わりの三行ずつで畳み「全文を読む」で伸び縮み。押すと道具 ---- */
  const long = "長い一件の字です。".repeat(80);
  await setMemo(tag(`2026.10.06（火）\n\n08:00\n短い一件\n\n12:34\n${long}`));
  await page.waitForTimeout(400);
  const fold = await page.evaluate(() => [...document.querySelectorAll("#screen-archive .arc-log-row.is-chat .arc-post")].map((p) => {
    const tx = p.querySelector(".arc-post-text"), mo = p.querySelector(".arc-post-more");
    return { folded: p.classList.contains("is-folded"), more: !!mo && getComputedStyle(mo).display !== "none",
      clamp: tx.scrollHeight > tx.clientHeight + 1, lines: Math.round(tx.clientHeight / parseFloat(getComputedStyle(tx).lineHeight)),
      tail: (() => { const tl = p.querySelector(".arc-post-tail"); if (getComputedStyle(tl).display === "none") return 0;
        const r = tl.getBoundingClientRect(), mr = mo.getBoundingClientRect();
        const rg = document.createRange(), tn = tl.firstChild; rg.setStart(tn, tn.length - 1); rg.setEnd(tn, tn.length);
        const lr = rg.getBoundingClientRect();
        return mr.bottom <= r.top + 1 && tx.scrollHeight > tl.clientHeight * 2 && lr.bottom <= r.bottom + 1 && lr.top >= r.top - 1 ? Math.round(tl.clientHeight / parseFloat(getComputedStyle(tl).lineHeight)) : -1; })(),
      bg: getComputedStyle(p.querySelector(".arc-post-body")).backgroundColor };
  }));
  t.check("短い一件に「全文を読む」は出ない", fold.length === 3 && !fold[1].more, JSON.stringify(fold));
  t.check("長い一件は畳まれ「全文を読む」", fold[2] && fold[2].folded && fold[2].clamp && fold[2].more, JSON.stringify(fold[2]));
  t.check("畳むと頭の三行・ボタン・終わりの三行", fold[2] && fold[2].lines === 3 && fold[2].tail === 3 && fold[1].tail === 0, JSON.stringify(fold));
  t.check("言葉の行は地を持たない（箱は「これから」だけ）", /rgba\(0, 0, 0, 0\)|transparent/.test(fold[2].bg), fold[2].bg);
  await page.click("#screen-archive .arc-post[data-k=\"2\"] .arc-post-more");
  await page.waitForTimeout(200);
  const opened = await page.evaluate(() => {
    const p = document.querySelector("#screen-archive .arc-post[data-k=\"2\"]"), tx = p.querySelector(".arc-post-text");
    return { sheet: !!document.querySelector(".sheet.is-open"), folded: p.classList.contains("is-folded"), full: tx.scrollHeight <= tx.clientHeight + 1 };
  });
  t.check("「全文を読む」はその場で開く（書く紙は開かない）", !opened.sheet && !opened.folded && opened.full, JSON.stringify(opened));
  await page.evaluate((d) => KN.store.setDayLog(d, { wake: "06:10" }), day);
  await page.waitForTimeout(300);
  t.check("組み直しても開いたまま", await page.evaluate(() => !document.querySelector("#screen-archive .arc-post[data-k=\"2\"]").classList.contains("is-folded")));
  const tapState = () => page.evaluate(() => ({ sheet: !!document.querySelector(".sheet.is-open"),
    folded: [...document.querySelectorAll("#screen-archive .arc-log-row.is-chat .arc-post")].map((p) => p.classList.contains("is-folded")),
    tools: [...document.querySelectorAll("#screen-archive .arc-log-row.is-chat .arc-post")].map((p) => { const a = p.querySelector(".arc-post-acts");
      return !!a && getComputedStyle(a).display !== "none"; }) }));
  /* 道具は器ごと伸び縮み（11月26日の点検。motion の reveal）：行の高さの動きが終わるまで待って読む。 */
  const settle = () => page.waitForFunction(() => [...document.querySelectorAll("#screen-archive .arc-post")]
    .every((p) => !p.getAnimations().length), null, { timeout: 3000 });
  const tap0 = await tapState();
  t.check("道具は押すまで出ない", tap0.tools.every((x) => !x), JSON.stringify(tap0));
  await page.click("#screen-archive .arc-post[data-k=\"2\"] .arc-post-text");
  const grows = await page.evaluate(() => document.querySelector("#screen-archive .arc-post[data-k=\"2\"]").getAnimations()
    .some((a) => JSON.stringify(a.effect.getKeyframes()).includes("height")));
  t.check("道具は一コマで出ず、行ごと伸びる", grows);
  await settle();
  const tap1 = await tapState();
  t.check("言葉の行を押すと道具（畳みは変えない・書く紙は開かない）", !tap1.sheet && tap1.folded[2] === false && tap1.tools[2] && !tap1.tools[1], JSON.stringify(tap1));
  /* 隣へ移すと片方が伸び片方が縮む——同じ曲線なのでカードの背は揺れない（曲線が違うと一度 40px ほど伸びて戻った）。 */
  await page.evaluate(() => { const card = document.querySelector("#screen-archive .arc-log-row.is-chat"); window.__ch = [];
    const t0 = performance.now(); const tick = () => { window.__ch.push(card.getBoundingClientRect().height);
      if (performance.now() - t0 < 500) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await page.click("#screen-archive .arc-post[data-k=\"1\"] .arc-post-text");
  await settle();
  const tap2 = await tapState();
  t.check("ほかの行を押すと道具はそちらへ", !tap2.sheet && tap2.tools[1] && !tap2.tools[2], JSON.stringify(tap2));
  const sway = await page.evaluate(() => Math.max(...window.__ch) - Math.min(...window.__ch));
  t.check("…移るあいだカードの背は揺れない", sway <= 2, `${sway.toFixed(1)}px`);
  await page.click("#screen-archive .arc-post[data-k=\"1\"] .arc-post-text");
  await settle();
  const tap3 = await tapState();
  t.check("もう一度押すと道具は閉じる", !tap3.sheet && tap3.tools.every((x) => !x), JSON.stringify(tap3));
  await page.click("#screen-archive .arc-post[data-k=\"1\"] .arc-post-text");
  await settle();
  const acts = await page.evaluate(() => [...document.querySelectorAll("#screen-archive .arc-log-row.is-chat .arc-post")].map((p) => {
    const a = p.querySelector(".arc-post-acts");
    return { has: !!a, names: a ? [...a.querySelectorAll("button")].map((b) => b.textContent.trim()).join("・") : "",
      under: !a || getComputedStyle(a).display === "none" || a.getBoundingClientRect().top >= p.querySelector(".arc-post-text").getBoundingClientRect().bottom - 1 };
  }));
  t.check("日付と育休の行だけの頭には、道具が無い", !acts[0].has && acts[1].has && acts[2].has, JSON.stringify(acts));
  t.check("道具は 直す・写す・ノートへ移す・⋯（言葉の下）", acts[1].names === "編集・コピー・ノートに移動・" && acts.every((a) => a.under), JSON.stringify(acts));
  const one = await page.evaluate(async () => {
    let got = null;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (s) => { got = s; return Promise.resolve(); } } });
    document.querySelector("#screen-archive .arc-post[data-k=\"1\"] .js-post-copy").click();
    await new Promise((r) => setTimeout(r, 200));
    return got;
  });
  t.check("コピーはその一件の字だけ", one === "短い一件", JSON.stringify(one));

  /* ---- 頁の行の種類：済ませたこと・食事が頁の中（前の小さな札は出さない） ---- */
  const kinds = await page.evaluate(async (d) => {
    const at = KN.util.dayDate(d); at.setHours(9, 30, 0, 0);
    KN.store.update((s) => { s.todos.push({ id: "pg-done", title: "頁の用事", createdAt: at.toISOString(), due: d, time: null, done: true, doneAt: at.toISOString(), order: 999 }); });
    KN.store.addMeal({ day: d, time: null, slot: "lunch", items: [], memo: "頁の昼" });
    await new Promise((r) => setTimeout(r, 300));
    const row = document.querySelector("#screen-archive .arc-log-row.is-chat");
    const done = row.querySelector(".pg-row.is-done");
    const meal = [...row.querySelectorAll(".pg-row.is-fact")].find((e) => e.textContent.includes("頁の昼"));
    return { done: done ? done.textContent.replace(/\s+/g, "") : null, meal: meal ? meal.querySelector(".pg-at").textContent : null,
      feed: !!document.querySelector("#screen-archive .arc-feed") };
  }, day);
  t.check("済ませたことは時刻つきの一行・枠だけの食事は「昼」・札の列は出さない",
    kinds.done === "09:30頁の用事" && kinds.meal === "昼" && !kinds.feed, JSON.stringify(kinds));

  /* ---- 前からの本文・取り込んだ本文は分けない ---- */
  const imported = "2025.03.02（日）\n\n08:30\n起きた。\n\n\n１２：００\n昼。\n\n10/12 08:52\n前の版の一件\n" + "長い段落".repeat(60);
  await toToday();
  await setMemo(imported);
  await page.waitForTimeout(300);
  const ip = await posts();
  t.check("印の無い時刻の行は分けず、時刻なしの一件のまま", ip.length === 1 && ip[0].at === null && ip[0].text.includes("起きた"), JSON.stringify(ip.map((x) => [x.at, x.text.slice(0, 20)])));
  await tool(0, "edit");
  await sheetOpen();
  await closeSheet();
  t.check("開いて閉じても一字も変わらない", (await memo()) === imported);
  await pen(page);
  await sheetOpen();
  await page.focus(".sheet.is-open .js-memo");
  await page.keyboard.insertText("取り込んだ日に足す");
  await closeSheet();
  await toToday();
  const im2 = await memo();
  t.check("足しても前の字はそのまま・足した一件だけ分かれる", im2 === `${imported}\n\n${tag("12:34")}\n取り込んだ日に足す`
    && (await posts()).length === 2, JSON.stringify(im2.slice(-40)));

  /* ---- 印は写し（diary-idb）と書き出し→取り込みに乗る ---- */
  const inBox = await page.waitForFunction(([d, m]) => KN.diaryIdb.delivered(d, m), [day, im2], { timeout: 6000 }).then(() => true, () => false);
  t.check("写しに印ごと届く", inBox);
  const round = await page.evaluate(([d, m]) => {
    const j = KN.store.exportJSON();
    KN.store.setDayLog(d, { memo: "上書き" });
    KN.store.importJSON(j);
    const got = (KN.store.dayLog(d) || {}).memo;
    return { same: got === m, n: KN.diaryPosts.parse(got).length };
  }, [day, im2]);
  t.check("書き出し→取り込みで本文は同じ（印も）・一件のまま", round.same && round.n === 2, JSON.stringify(round));
  await setMemo(base);
  await page.waitForTimeout(200);

  /* ---- 本文を読めない日：書く紙を開かない ---- */
  const before = await memo();
  await page.evaluate(() => { window.__body = KN.diaryIdb.body; KN.diaryIdb.body = () => "loading"; });
  await pen(page).catch(() => {});
  await page.waitForTimeout(300);
  const blocked = await page.evaluate(() => !document.querySelector(".sheet.is-open"));
  await page.evaluate(() => { KN.diaryIdb.body = window.__body; });
  t.check("読み込み中は書く紙を開かない・本文はそのまま", blocked && (await memo()) === before);

  /* ---- 設定「一枚」：前の紙（過ぎた日の頁・席1） ---- */
  await toPast();
  await setMemo(base);
  await page.evaluate(() => KN.store.update((s) => { s.settings.diaryView = "page"; }));
  await page.waitForTimeout(400);
  const pg = await page.evaluate(() => {
    const root = document.getElementById("screen-archive");
    const m = root.querySelector(".arc-log-row .arc-log-memo");
    return { home: !!root.querySelector(".think-home"), chat: !!root.querySelector(".arc-log-row.is-chat"), memo: m ? m.textContent : null };
  });
  t.check("一枚：冒頭の口は出さず、本文は一枚のまま（時刻の行も字のまま）", !pg.home && !pg.chat && pg.memo === tag("2026.10.06（火）\n\n08:00\n朝の一件"), JSON.stringify(pg));
  await page.click(`#screen-archive .arc-log-row[data-day="${YEST}"]`);
  await sheetOpen();
  const pgSheet = await page.evaluate(() => ({ v: document.querySelector(".sheet.is-open .js-memo").value, t: document.querySelector(".sheet.is-open .sheet-title").textContent }));
  t.check("一枚：行を押すとその日の日記の紙（本文ぜんぶ）", pgSheet.v === tag("2026.10.06（火）\n\n08:00\n朝の一件") && / の日記/.test(pgSheet.t), JSON.stringify(pgSheet));
  await closeSheet();
  t.check("一枚の紙を開いて閉じても本文は同じ", (await memo()) === tag("2026.10.06（火）\n\n08:00\n朝の一件"));

  /* ---- 設定の行 ---- */
  await page.evaluate(() => KN.store.update((s) => { delete s.settings.diaryView; }));
  const row = await page.evaluate(() => {
    const box = document.createElement("div");
    KN.settingsParts.dailyPageRows().filter(Boolean).forEach((r) => box.append(r));
    return box.textContent.replace(/\s+/g, " ");
  });
  t.check("設定がなければ時刻ごと（設定の行にも）", /表示形式\s*時刻ごと/.test(row), row.slice(0, 80));
  await page.waitForTimeout(400);
  const backChat = await posts();
  t.check("一枚から時刻ごとへ戻すと吹き出しに・本文は同じ", backChat.length === 2 && backChat[1].at === "08:00"
    && (await memo()) === tag("2026.10.06（火）\n\n08:00\n朝の一件"), JSON.stringify(backChat));

  /* ---- 積み上げはやめた：記録の紙を開く口は無い ---- */
  const gone = await page.evaluate(() => ({ open: typeof KN.screens.archive.openEntry, seed: typeof KN.screens.archive.seedFromNote }));
  t.check("記録の紙を開く口は無い", gone.open === "undefined" && gone.seed === "undefined", JSON.stringify(gone));

  /* ---- 席1 に「いま」の線は無く、二度押しも受けない。筆は書く紙 ---- */
  {
    await toToday();
    await setMemo(tag("2026.10.06（火）\n\n08:00\n朝の一件\n\n13:00\nあとの一件"));
    await page.waitForTimeout(400);
    t.check("席1 に「いま」の線・二度押しは無い", await page.evaluate(() => !document.querySelector("#screen-archive .pg-now") && !KN.screens.archive.again));
    await pen(page);
    await sheetOpen();
    const fresh = await page.evaluate(() => document.querySelector(".sheet.is-open .js-memo").value);
    t.check("筆は書く紙（新しい一件）", fresh === "", JSON.stringify(fresh));
    await closeSheet();
  }

  /* ---- 書く紙は頁の組み（構3）：直前の二行が薄く・鍵盤が出ても帯は鍵盤の上・書き終えると下へ帰らずその場で薄れる ---- */
  {
    await setMemo(tag("2026.10.06（火）\n\n08:00\n朝の一件\n\n12:30\n" + "三つめの長い一件。".repeat(20) + "ここまで\n\n13:00\nあとの一件"));
    await page.evaluate((d) => { const at = new Date(2026, 9, 6, 12, 34).toISOString();
      KN.store.update((s) => { s.todos.push({ id: "wr-done", title: "試験のやること", createdAt: at, due: d, time: null, done: true, doneAt: at, order: 997 }); }); }, day);
    await page.waitForTimeout(300);
    await pen(page);
    await sheetOpen();
    await page.waitForTimeout(500);
    const g = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .wr-prev .pg-row")]
      .map((r) => r.textContent.replace(/\s+/g, " ").trim()));
    /* 12:34 には済ませた用事がある（すぐ上で足した）。13:00 の一件は書く時刻より後なので出さない。 */
    t.check("直前の行（書く時刻までの全部・送って読める。言葉も事実も）", JSON.stringify(g) === JSON.stringify(["08:00朝の一件", `12:30${"三つめの長い一件。".repeat(20)}ここまで`, "12:34試験のやること"]), JSON.stringify(g));
    const last = await page.evaluate(() => { const p = document.querySelector(".sheet.is-open .wr-prev"), e = [...p.querySelectorAll(".arc-post-text")].pop(), r = document.createRange();
      r.selectNodeContents(e); const c = [...r.getClientRects()].pop(), b = p.getBoundingClientRect(), at = e.closest(".pg-row").querySelector(".pg-at").getBoundingClientRect();
      return { line: [c.top, c.bottom].map(Math.round), at: [at.top, at.bottom].map(Math.round), box: [b.top, b.bottom].map(Math.round) }; });
    t.check("直前の長い一件は、終わりの行と時刻が見えている（畳まない）", last.line[0] >= last.box[0] && last.line[1] <= last.box[1]
      && last.at[0] >= last.box[0] && last.at[1] <= last.box[1], JSON.stringify(last));
    /* 時刻は、送れる長さでも短くても、行の横（字の中ほどどうしの差で見る）。 */
    const beside = () => page.evaluate(() => { const e = [...document.querySelectorAll(".sheet.is-open .wr-prev .arc-post-text")].pop(), a = e.closest(".pg-row").querySelector(".pg-at").getBoundingClientRect(), r = document.createRange();
      r.selectNodeContents(e); return Math.min(...[...r.getClientRects()].map((c) => Math.abs((c.top + c.bottom) / 2 - (a.top + a.bottom) / 2))); });
    const long1 = await beside();
    const short1 = await page.evaluate(() => { const x = [...document.querySelectorAll(".sheet.is-open .wr-prev .arc-post-text")].pop(); x.dataset.was = x.textContent; x.textContent = "短い字"; }).then(beside);
    await page.evaluate(() => { const x = document.querySelector(".sheet.is-open .wr-prev [data-was]"); x.textContent = x.dataset.was; });
    t.check("前の一件の時刻は、長くても短くても行の横", long1 < 4 && short1 < 4, JSON.stringify([long1, short1]));
    const pitch = await page.evaluate(async () => { const m = document.querySelector(".sheet.is-open .js-memo"), cs = getComputedStyle(m);
      return { lh: cs.lineHeight, rule: getComputedStyle(m.parentElement, "::before").backgroundSize, face: cs.fontFamily.slice(0, 9), got: (await document.fonts.load('17px "KN Rule"', "\u{10FFFD}")).length,
        tall: (() => { const d = document.createElement("div"); d.style.cssText = `font-family:${cs.fontFamily};font-size:${cs.fontSize};line-height:normal`; d.textContent = "あ"; document.body.append(d); const h = d.getBoundingClientRect().height; d.remove(); return h; })() }; });
    t.check("書く欄：行の背は罫の間と同じ整数・先頭は背だけの字（iPhone のカーソルが罫に収まる）", pitch.lh === "31px" && pitch.rule === "100% 31px" && pitch.face === '"KN Rule"' && pitch.got === 1 && pitch.tall >= 30, JSON.stringify(pitch));
    await page.keyboard.insertText(Array.from({ length: 30 }, (_, i) => `行${i + 1}`).join("\n"));
    await page.evaluate(() => {
      Object.defineProperty(visualViewport, "height", { configurable: true, get: () => 464 });
      visualViewport.dispatchEvent(new Event("resize"));
    });
    await page.waitForTimeout(500);
    const seen = () => page.evaluate(() => {
      const s = document.querySelector(".sheet.is-open"), b = (q) => s.querySelector(q).getBoundingClientRect();
      /* 書いている行（空きの二行を除いた欄の終わり）は、頭と足のあいだに見えている。欄は中で送らず、紙ごと送る（罫も一緒に動く）。 */
      const m = s.querySelector(".js-memo"), lh = parseFloat(getComputedStyle(m).lineHeight), end = m.getBoundingClientRect().bottom - parseFloat(getComputedStyle(m).paddingBottom);
      return { ok: Math.round(b(".js-ok").bottom), good: Math.round(b(".wr-good").bottom), line: [Math.round(end - lh), Math.round(end)],
        room: [Math.round(b(".sheet-body").top), Math.round(b(".sheet-foot").top)], inner: m.scrollHeight - m.clientHeight, rows: b(".wr-prev").height };
    });
    const inRoom = (v) => v.line[0] >= v.room[0] && v.line[1] <= v.room[1];
    const kb = await seen();
    t.check("鍵盤が出ても「書き終える」とよかったことの札は鍵盤の上", kb.ok <= 464 && kb.good <= 464, JSON.stringify(kb));
    t.check("長く書いても、書いている行は頭と足のあいだ。欄は中で送らない（罫と字がずれない）",
      inRoom(kb) && kb.inner <= 1, JSON.stringify(kb));
    /* アプリを一瞬離れて戻る（スクショ・通知）：iPhone は blur と focus だけを出し、focusin を出さない。 */
    await page.evaluate(() => { const m = document.querySelector(".sheet.is-open .js-memo"); m.dispatchEvent(new FocusEvent("blur")); m.dispatchEvent(new FocusEvent("focus")); });
    await page.keyboard.insertText("\n行31\n行32\n行33");
    await page.waitForTimeout(150);
    const away = await seen();
    t.check("離れて戻ったあとも、書いている行は帯の上", inRoom(away), JSON.stringify(away));
    await page.evaluate(() => { document.querySelector(".sheet.is-open .sheet-body").scrollTop = 0; });
    await page.keyboard.insertText("。");
    await page.waitForTimeout(150);
    const far = await seen();
    t.check("上へ送って読んでから打っても、書いている行へ戻る", inRoom(far), JSON.stringify(far));
    const back = await page.evaluate(() => { const p = document.querySelector(".sheet.is-open .wr-prev"); p.style.maxHeight = "40px"; p.scrollTop = -30;
      const got = p.scrollTop; p.scrollTop = 0; p.style.maxHeight = ""; return got; });
    t.check("前の行は、上へ指で送って読める", back === -30, String(back));
    const top0 = await page.evaluate(() => document.querySelector(".sheet.is-open").getBoundingClientRect().top);
    const field0 = await page.evaluate(() => document.querySelector(".sheet.is-open .js-memo").getBoundingClientRect().top);
    await page.click(".sheet.is-open .js-ok");
    await page.waitForTimeout(80);
    const melt = await page.evaluate(() => { const s = document.querySelector("#sheet-root .sheet"); return s && { top: s.getBoundingClientRect().top, op: Number(getComputedStyle(s).opacity) }; });
    t.check("書き終えた紙は下へ帰らず、その場で薄れる", !!melt && Math.abs(melt.top - top0) < 1 && melt.op < 1, JSON.stringify([top0, melt]));
    await page.waitForFunction(() => !document.querySelector("#sheet-root .sheet"), null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(200);
    const m9 = await memo();
    t.check("書いた一件は終わりに", m9.includes(tag("\n\n13:00\nあとの一件\n\n12:34\n行1\n行2\n")) && m9.endsWith("行33。"), JSON.stringify(m9.slice(-40)));
  }

  /* ---- 今日の問い：読み込み直すと、出た問いを避けて替わる ---- */
  {
    await page.evaluate(() => { KN.screens.archive.goDay(KN.util.todayKey()); KN.app.showScreen("archive"); });
    await page.waitForSelector("#screen-archive .js-think-q", { timeout: 5000 });
    const before = await page.textContent("#screen-archive .js-think-q");
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => (KN.store.get().settings.askSeen || []).slice());
    await page.reload();
    await page.waitForFunction(() => window.KN && KN.app, null, { timeout: 5000 });
    await page.evaluate(() => { KN.screens.archive.goDay(KN.util.todayKey()); KN.app.showScreen("archive"); });
    await page.waitForSelector("#screen-archive .js-think-q", { timeout: 5000 });
    const after = await page.textContent("#screen-archive .js-think-q");
    t.check("読み込み直すと今日の問いが替わる（出た問いは避ける）", before && after && before !== after
      && seen.length >= 1 && !seen.includes(after.normalize("NFKC").replace(/\s+/g, "").replace(/\?+$/, "")), JSON.stringify([before, after, seen.length]));
  }

  /* 長押しの候補（js/archive-menus.js・docs/screens-nav.md「長押しの候補」）：一件の ⋯ と左の時刻、事実の行、書く口。 */
  {
    await toToday();
    const base = tag("2026.10.06（火）\n\n08:10\nひとつめ\n続きの行\n\n09:20\nふたつめ");
    await setMemo(base);
    await page.waitForTimeout(300);
    const pick = async (label) => { await page.locator(".note-pop.is-open .note-pop-item", { hasText: label }).first().click(); await page.waitForTimeout(450); };
    const back = async () => { await page.evaluate(() => [...document.querySelectorAll(".toast-action")].filter((x) => x.textContent === "元に戻す").pop().click()); await page.waitForTimeout(350); };
    const more = async (k) => { await page.evaluate((i) => { const p = document.querySelector(`#screen-archive .arc-post[data-k="${i}"]`);
      if (!p.classList.contains("is-tools")) p.querySelector(".arc-post-text").click(); }, k); await page.waitForTimeout(350);
      await page.locator(`#screen-archive .arc-post[data-k="${k}"] .js-post-more`).click(); await page.waitForSelector(".note-pop.is-open .note-pop-item"); };
    await more(1);
    const items = await page.$$eval(".note-pop.is-open .note-pop-item", (xs) => xs.map((x) => x.textContent.trim()));
    t.check("一件の ⋯：時刻・よかったこと・やること・削除（出ている道具は繰り返さない）", ["時刻を変更", "よかったことにする", "やることに追加", "削除"].every((l) => items.some((x) => x.startsWith(l))) && !items.includes("編集"), items.join());
    await pick("よかったことにする");
    const good = await memo();
    t.check("よかったことにする：替わるのは頭の印だけ", good === base.replace("ひとつめ", "\u2063ひとつめ"), JSON.stringify(good));
    await back();
    t.check("元に戻すで、一字も違わず元の本文", (await memo()) === base);
    await more(1);
    await pick("時刻を変更");
    await page.evaluate(() => [[0, 7], [1, 45]].forEach(([i, v]) => { const c = document.querySelectorAll(".note-pop.is-wheel .note-wheel")[i];
      c.scrollTop = [...c.children].findIndex((r) => Number(r.dataset.v) === v) * 40; c.dispatchEvent(new Event("scroll")); }));
    await page.waitForTimeout(300);
    await page.click(".note-pop.is-wheel .when-ok");
    await page.waitForTimeout(400);
    t.check("時刻を変更：替わるのは時刻の行だけ", (await memo()) === base.replace("08:10", "07:45"), JSON.stringify(await memo()));
    await back();
    await more(1);
    await pick("削除");
    t.check("削除：その一件だけ外れる", (await memo()) === tag("2026.10.06（火）\n\n09:20\nふたつめ"), JSON.stringify(await memo()));
    await back();
    t.check("削除も元に戻せる", (await memo()) === base);
    await more(2);
    await pick("やることに追加");
    t.check("やることに追加：一行目が題に入った紙", await page.evaluate(() => { const e = document.querySelector(".sheet.is-open textarea[aria-label='やること']"); return !!e && e.value === "ふたつめ"; }));
    await page.evaluate(() => { const e = document.querySelector(".sheet.is-open textarea[aria-label='やること']"); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); });
    for (let i = 0; i < 3 && await page.$(".sheet.is-open"); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(500); }   // 一度目は欄を離れるだけ

    /* 指で押さえる：左の時刻は小窓、本文の字は端末の字選びのまま。 */
    const cdp = await page.context().newCDPSession(page);
    const hold = async (sel) => {
      const b = await page.$eval(sel, (e) => { e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.left + Math.min(20, r.width / 2), y: r.top + r.height / 2 }; });
      await page.waitForTimeout(150);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [b] });
      await page.waitForTimeout(760);
      const got = await page.$$eval(".note-pop.is-open .note-pop-item", (xs) => xs.map((x) => x.textContent.trim()));
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(150);
      return got;
    };
    const shut = async () => { await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector(".note-pop")); };
    const at = await hold('#screen-archive .arc-post[data-k="1"] .arc-post-at');
    t.check("左の時刻の長押し：編集・コピー・ノートへ と、⋯ と同じ候補", at.slice(0, 3).join() === "編集,コピー,ノートへ" && at.includes("削除"), at.join());
    await shut();
    const tx = await hold('#screen-archive .arc-post[data-k="1"] .arc-post-text');
    t.check("本文の字の長押しでは小窓を出さない", tx.length === 0, tx.join());
    await page.evaluate(() => { const s = getSelection(); if (s) s.removeAllRanges(); });
    await shut().catch(() => {});
    const w = await hold("#screen-archive .js-desk-write");
    t.check("書く口の長押し：時刻・よかったこと・昨日", ["時刻を指定して書く", "よかったことを書く", "昨日の日記を書く"].every((l) => w.includes(l)), w.join());
    await pick("よかったことを書く");
    await page.locator(".sheet.is-open .js-memo").fill("晴れた");
    await page.waitForTimeout(700);
    await page.locator(".sheet.is-open .js-ok").click();
    await page.waitForTimeout(700);
    t.check("よかったことを書く：印の付いた一件が足される", /\n\u2063晴れた$/.test(await memo()), JSON.stringify((await memo()).slice(-30)));
    /* 済ませたことの行：完了時刻はその場で（やることの席の車輪を借りる）。 */
    await page.evaluate(() => { const n = KN.store.addTodo({ title: "窓をふく", due: KN.util.todayKey() }); KN.store.toggleTodo(n.id); });
    await page.waitForTimeout(400);
    await page.locator("#screen-archive .pg-row.is-done", { hasText: "窓をふく" }).first().click({ button: "right" });
    await page.waitForSelector(".note-pop.is-open .note-pop-item");
    await pick("完了時刻を変更");
    t.check("済ませたことの行の右クリック：完了時刻の車輪がその場に", !!(await page.$(".note-pop.is-wheel.is-open")) && await page.evaluate(() => KN.app.activeScreen() === "archive"));
    await shut().catch(() => {});
    /* 押しても何も起きなかった体重・食事の行も、その日の health へ。 */
    await page.evaluate((d) => KN.store.addWeight({ day: d, time: "07:00", kg: 60.2 }), day);
    await page.waitForTimeout(350);
    await page.locator("#screen-archive .pg-row.is-fact", { hasText: "体重" }).first().click();
    await page.waitForTimeout(700);
    t.check("体重の行を押すと、その日の health", await page.evaluate((d) => KN.app.activeScreen() === "diet" && KN.screens.diet.day() === d, day));
    await page.evaluate(() => KN.app.showScreen("archive"));
    await page.waitForTimeout(400);
  }

  /* C8（総点検）：特大・375px で書く口の字が折れても、一字だけ次の行に残さない（二行に均す）。 */
  {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.evaluate(() => { KN.store.update((st) => { st.settings.textSize = "xl"; }); KN.app.applyTextSize("xl");
      KN.screens.archive.goDay(KN.util.todayKey()); KN.app.showScreen("archive"); });
    await page.waitForSelector("#screen-archive .js-desk-write span", { timeout: 5000 });
    await page.waitForTimeout(500);
    const lines = await page.evaluate(() => {
      const s = document.querySelector("#screen-archive .js-desk-write span"), r = document.createRange();
      /* 折れるかは字（明朝の有る無し）で変わるので、一行の幅より半字ぶん狭くして、いちばん悪い折れ方を作る。 */
      r.selectNodeContents(s); const w = r.getBoundingClientRect().width, n = s.firstChild.length;
      s.style.width = `${w - w / n / 2}px`; s.style.flex = "none";
      const rows = new Map();
      for (let i = 0; i < s.firstChild.length; i++) {
        r.setStart(s.firstChild, i); r.setEnd(s.firstChild, i + 1);
        const b = r.getClientRects()[0]; if (!b) continue;
        const k = Math.round(b.top / 4); rows.set(k, (rows.get(k) || 0) + 1);
      }
      s.style.width = ""; s.style.flex = "";
      return [...rows.values()];
    });
    t.check("特大・375px：書く口の字は一字だけ次の行に残さない", lines.length <= 1 || Math.min(...lines) >= 2, JSON.stringify(lines));
  }

  t.check("ページのエラーなし", errors.length === 0, errors.join(" | "));
  await browser.close();
  t.done();
})();
