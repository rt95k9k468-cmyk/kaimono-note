/* 描き直しても、変わらない物は前の物のまま残る（js/keep.js。docs/motion.md「変わらない物は残す」）。
   1 見比べの決まり（頁の中だけで組んだ紙で）  2 席ごと：よその書き込みと、席へ戻ったとき
   3 ✓のあと、入れ替わるのは押した行だけ      4 残した行の手が、いまの記録を開く・直す
   5 紙を残しても、隣の日の控え・分の拍・手順の枠は古くならない */
const { open, checker, toShop } = require("./lib.js");

(async () => {
  const t = checker("keep");
  /* 時計の字だけ止める（タイマーは進む）：分が替わると「空き◯分」の一行は替わってよいので、数えるあいだに替わらせない。 */
  const { browser, page, errors } = await open({ touch: true, timezoneId: "Asia/Tokyo", before: (_, p) => p.clock.setFixedTime(new Date("2026-12-08T14:20:00+09:00")) });
  const settled = () => page.waitForTimeout(900);

  /* ---- 1 見比べの決まり ---- */
  const rule = await page.evaluate(() => {
    const { node, html } = KN.util, K = KN.keep, out = {};
    const host = document.createElement("div");
    document.body.append(host);
    /** 前の紙を old、次を make で組んで差し替え、前の物がそのまま居るか。 */
    const swap = (make) => {
      host.replaceChildren(K.box(node(html`<div class="x"></div>`)));
      const a = make(0), b = make(1), sheet = host.firstElementChild, fresh = K.box(node(html`<div class="x"></div>`));
      sheet.append(a); fresh.append(b);
      KN.store.update(() => {});   // 記録の版を進める（進まなければ姿だけで見る）
      K.swap(sheet, fresh);
      return { kept: sheet.firstElementChild === a, one: sheet.childElementCount === 1, now: sheet.firstElementChild, a, b };
    };
    const li = (x, f) => { const e = node(html`<button type="button">${x}</button>`); if (f) e.addEventListener("click", f); return e; };
    const rec = { n: 1 }, hit = [];
    out.plain = swap(() => li("甲")).kept;
    out.unnamed = swap(() => li("甲", () => {})).kept;
    out.row = swap(() => K.row(li("甲", () => {}), rec)).kept;
    out.other = swap((n) => K.row(li("甲", () => {}), { n })).kept;
    out.face = swap((n) => K.row(li(n ? "乙" : "甲", () => {}), rec)).kept;
    out.copy = swap(() => K.copy(li("甲", () => {}), { n: 1 })).kept;
    out.copy2 = swap((n) => K.copy(li("甲", () => {}), { n })).kept;
    /* 手が自分で書き換える控え：見比べる拍に引く（live2 … 組んだあとに前の手が 0 を 1 に直していた）。 */
    const st = [0, 1];
    out.live = swap((n) => K.live(li("甲", () => {}), () => [st[n]])).kept;
    out.live2 = swap((n) => { if (n) st[0] = 1; return K.live(li("甲", () => {}), () => [st[n]]); }).kept;
    /* 器：中だけ。material（now）は、姿が同じでも新しいほう。 */
    const b = swap((n) => { const e = K.box(node(html`<ul data-key="a" class="${n ? "is-b" : ""}"></ul>`), { n }); e.addEventListener("click", () => hit.push(K.now(e).n));
      e.append(K.row(li("甲", () => {})), K.row(li(n ? "乙" : "丙", () => {}))); return e; });
    b.now.click();
    out.box = b.kept && b.now.className === "is-b" && b.now.textContent === "甲乙" && hit.pop() === 1;
    const c = swap((n) => { const e = K.box(node(html`<ul></ul>`), { n }); e.addEventListener("click", () => hit.push(K.now(e).n)); return e; });
    c.now.click();
    out.now = c.kept && hit.pop() === 1;
    /* 並ぶ器は名（data-id ほか）で見分ける：頭の一つが消えても、次の器は前のまま。 */
    host.replaceChildren(K.box(node(html`<div class="x"></div>`)));
    const list = (ks) => ks.map((k) => { const e = K.box(node(html`<ul data-key="${k}"></ul>`)); e.append(K.row(li(k, () => {}))); return e; });
    const olds = list(["a", "b", "c"]);
    host.firstElementChild.append(...olds);
    K.kids(host.firstElementChild, list(["b", "c"]));
    out.names = [...host.firstElementChild.children].every((e, i) => e === olds[i + 1]) && host.firstElementChild.childElementCount === 2;
    /* 組んだあとに付く札・動きの途中。 */
    const long = swap((n) => { const e = K.loose(K.row(li("甲", () => {})), "is-long"); e.classList.toggle("is-long", !n); return e; });
    out.loose = long.kept && long.now.classList.contains("is-long");
    out.moving = swap((n) => { const e = K.row(node(html`<button type="button" style="--c:red">甲</button>`)); if (!n) { e.style.transform = "translateY(4px)"; e.style.transition = "none"; } return e; }).kept;
    /* 打っている欄は、字とカーソルごと次の紙へ。 */
    host.replaceChildren();
    const form = (v) => { const e = K.box(node(html`<form class="f"><label class="w"><input class="js-q" value="${v}"></label></form>`)); return e; };
    const f0 = form("");
    host.append(f0);
    const q = f0.querySelector(".js-q");
    q.focus(); q.value = "うちかけ"; q.setSelectionRange(1, 3);
    KN.store.update(() => {});
    K.swap(f0, (() => { const f = form(""); f.querySelector(".w").setAttribute("data-n", "2"); return f; })());
    const q2 = host.querySelector(".js-q");
    out.typing = document.activeElement === q2 && q2.value === "うちかけ" && q2.selectionStart === 1 && q2.selectionEnd === 3;
    host.remove();
    return out;
  });
  t.check("手の無い同じ姿の物は残る。手の付いた物は、名乗らなければ新しい物に", rule.plain && !rule.unnamed, JSON.stringify(rule));
  t.check("名乗った行：同じ記録・同じ姿なら残り、記録か姿が違えば新しい物に", rule.row && !rule.other && !rule.face, JSON.stringify(rule));
  t.check("写しの記録は中身の字で、手が書き換える控えは見比べる拍の値で", rule.copy && !rule.copy2 && !rule.live && rule.live2, JSON.stringify(rule));
  t.check("器は残して中だけ。器の手が読む材料（now）は、姿が同じでも新しいほうへ", rule.box && rule.now, JSON.stringify(rule));
  t.check("並ぶ器は名で見分ける（頭の一つが消えても、次の器は前のまま）", rule.names, JSON.stringify(rule));
  t.check("組んだあとに付く札と、滑っている途中の style は姿に数えない", rule.loose && rule.moving, JSON.stringify(rule));
  t.check("打っている欄は、字とカーソルごと次の紙へ移る", rule.typing, JSON.stringify(rule));

  /* ---- 見本 ---- */
  await page.evaluate(() => {
    const S = KN.store, U = KN.util, t = U.todayKey(), next = U.shiftDay(t, 1);
    [["試しの朝の用事", "08:10"], ["試しの昼の用事", "12:20"], ["試しの夕の用事", "17:40"], ["試しの夜の用事", "21:00"]].forEach(([title, time]) => S.addTodo({ title, due: t, time, minutes: 30 }));
    S.addTodo({ title: "試しの手順の用事", due: t, time: "19:00", minutes: 60, subs: ["一つめ", "二つめ", "三つめ"].map((x) => ({ title: x })) });
    ["日付の無い用事 甲", "日付の無い用事 乙"].forEach((title) => S.addTodo({ title }));
    S.addTodo({ title: "あしたの用事", due: next, time: "10:00", minutes: 30 });
    const st = S.addStore("試しの店");
    ["牛乳", "食パン", "にんじん", "洗剤"].forEach((name, i) => { const p = S.addProduct({ name }); S.addPrice(p.id, { storeId: st.id, price: 100 + i * 50, amount: 1 }); S.addItem(p.id); });
    const L = S.social;
    const ps = ["試験の甲", "試験の乙", "試験の丙"].map((displayName) => L.add("people", { displayName, roles: ["friend"] }));
    ps.forEach((p, i) => L.add("interactions", { date: U.shiftDay(t, 2 + i), kind: "meet", title: `試験の会 ${i}`, personIds: [p.id] }));
    L.add("holds", { text: "試験の保留 甲", resurfaceOn: t });
    L.add("holds", { text: "試験の保留 乙", resurfaceOn: t });
    [3, 2, 1, 0].forEach((d) => S.addWeight({ day: U.shiftDay(t, -d), kg: 60 + d / 10 }));
    S.setSlotMemo(t, "morning", "試しのパン");
    S.setDayLog(t, { memo: "9:00\n試しの一行" });
    for (const [id, notebook, body] of [["n-k1", "thinking", "試しの一枚\n本文"], ["n-k2", "reading", "試しの二枚\n本文"], ["n-k3", "", "試しの三枚\n本文"]]) KN.notes.put({ ...KN.notes.draft(), id, notebook, body });
  });
  await settled();

  const seats = ["todo", "list", "prices", "social", "archive", "diet", "notes"];
  const show = async (s) => { await page.evaluate((s) => KN.app.showScreen(s), s); await page.waitForFunction((s) => KN.app.activeScreen() === s, s); await settled(); };
  const mark = (s) => page.evaluate((s) => { window.__w = [...document.getElementById(`screen-${s}`).querySelectorAll("*")]; }, s);
  /** 居た物のうち、同じ物のまま居る割合（％）と、外れた物の名。 */
  const left = (s) => page.evaluate((s) => {
    const el = document.getElementById(`screen-${s}`), gone = __w.filter((e) => !el.contains(e));
    return { n: __w.length, pct: Math.round(100 * (__w.length - gone.length) / __w.length), gone: gone.slice(0, 6).map((e) => `${e.nodeName}.${e.getAttribute("class") || ""}`).join(" ") };
  }, s);

  /* ---- 2 よその書き込み・席へ戻る ---- */
  for (const s of seats) {
    await show(s);
    await mark(s);
    await page.evaluate(() => KN.store.update(() => {}));
    await settled();
    const a = await left(s);
    t.check(`${s}：よその一件の書き込みで、画面の物は一つも入れ替わらない`, a.n > 30 && a.pct === 100, JSON.stringify(a));
    await mark(s);
    await show(s === "social" ? "todo" : "social");
    await show(s);
    const b = await left(s);
    t.check(`${s}：離れて戻っても、前の物のまま`, b.pct === 100, JSON.stringify(b));
  }
  /* 週・月・スケジュールの面も。 */
  await show("todo");
  for (const face of ["week", "month", "today"]) {
    await page.tap(`#screen-todo .seg-btn[data-face="${face}"]`);
    await settled();
    await mark("todo");
    await page.evaluate(() => KN.store.update(() => {}));
    await settled();
    const a = await left("todo");
    t.check(`daily の${{ week: "週", month: "月", today: "今日" }[face]}の面も、入れ替わらない`, a.pct === 100, JSON.stringify(a));
  }

  /* ---- 3 ✓ ---- */
  const tap = async (s, sel, min) => {
    await mark(s);
    await page.evaluate((q) => document.querySelector(q).scrollIntoView({ block: "center" }), sel);
    await page.waitForTimeout(200);
    await page.tap(sel);
    await page.waitForTimeout(2600);
    const a = await left(s);
    t.check(`${s}：✓のあと、ほとんどの物が前の物のまま（${min}% 以上）`, a.pct >= min, JSON.stringify(a));
  };
  const idOf = (title) => page.evaluate((x) => KN.store.get().todos.find((t) => t.title === x).id, title);
  await tap("todo", `#screen-todo .tl-row[data-todo-id="${await idOf("試しの朝の用事")}"] .check`, 70);
  await toShop(page);
  await settled();
  await tap("list", "#screen-list .item-wrap .check", 60);
  await show("social");
  const hold = await page.evaluate(() => { const b = [...document.querySelectorAll("#screen-social .check")].find((x) => x.getClientRects().length); if (!b) return ""; b.dataset.test = "1"; return "[data-test='1']"; });
  if (hold) await tap("social", `#screen-social ${hold}`, 70); else t.check("social：✓の行がある", false);

  /* ---- 4 残した行の手 ---- */
  await show("todo");
  const noon = await idOf("試しの昼の用事");
  const hand = await page.evaluate(async (id) => {
    const q = () => document.querySelector(`#screen-todo .tl-row[data-todo-id="${id}"]`), a = q(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    KN.store.updateTodo(id, { memo: "あとから足したメモ" });   // 升に出ない欄
    await wait(500);
    const kept = q() === a;
    /* 記録が丸ごと読み直された（戻した・写しが届いた。ほかの一件も変わっている）：升は同じ姿でも、古い記録を持つ手は残さない。 */
    KN.store.update((s) => { s.todos = s.todos.map((t) => JSON.parse(JSON.stringify(t))); s.todos.find((t) => t.title === "日付の無い用事 甲").memo = "別の一件"; });
    await wait(500);
    return { kept, fresh: q() !== a };
  }, noon);
  t.check("升に出ない欄だけが変わった行は残り、記録の物が替わった行は新しい手に", hand.kept && hand.fresh, JSON.stringify(hand));
  await page.tap(`#screen-todo .tl-row[data-todo-id="${noon}"] .tl-open`);
  await page.waitForSelector(".sheet.is-open");
  await settled();
  const memo = await page.evaluate(() => [...document.querySelectorAll(".sheet.is-open textarea")].map((x) => x.value).join("|"));
  t.check("残った升を押すと、いまの記録の紙が開く", /あとから足したメモ/.test(memo), memo);
  await page.evaluate(() => KN.ui.closeAllSheets && KN.ui.closeAllSheets());
  if (await page.evaluate(() => !!document.querySelector(".sheet.is-open"))) await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".sheet.is-open"));

  /* social は読むたびに写し：見えない欄が変わった行も、いまの記録を開く。 */
  const soc = await page.evaluate(() => {
    const L = KN.store.social, r = L.list("holds").find((x) => x.text === "試験の保留 乙");
    const { node, html } = KN.util, li = () => KN.keep.copy(node(html`<li>同じ字</li>`), L.list("holds").find((x) => x.id === r.id));
    const host = KN.keep.box(node(html`<ul></ul>`)), a = li();
    a.addEventListener("click", () => {});
    host.append(a);
    const again = (first) => { const b = li(); b.addEventListener("click", () => {}); KN.keep.kids(host, [b]); return host.firstElementChild === first; };
    const still = again(a);
    L.update("holds", r.id, { memo: "見えない欄" });
    return { still, gone: !again(a) };
  });
  t.check("写しで持つ行（social）は、見えない欄だけが変わっても新しい手に替わる", soc.still && soc.gone, JSON.stringify(soc));

  /* ---- 5 古くならない ---- */
  const day = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), U = KN.util, next = U.shiftDay(U.todayKey(), 1), root = document.getElementById("screen-todo");
    const sheet = root.querySelector(".tl-sheet");
    await wait(1200);   // 隣の二枚が控えに組まれる
    KN.store.addTodo({ title: "あとから足したあしたの用事", due: next, time: "11:00", minutes: 30 });
    await wait(1200);
    const same = root.querySelector(".tl-sheet") === sheet;
    KN.daySwipe.flipIn(root, 1);
    await wait(900);
    return { same, text: root.querySelector(".tl-sheet").textContent.includes("あとから足したあしたの用事"), peeks: root.querySelectorAll(".day-slide").length };
  });
  t.check("紙を残したまま隣の日に足しても、めくった先はいまの記録", day.same && day.text && day.peeks === 1, JSON.stringify(day));
  await page.evaluate(() => KN.daySwipe.flipIn(document.getElementById("screen-todo"), -1));
  await settled();

  /* 手順：✓を続けて押しても枠は同じ物。題がよそで変わって升だけが新しくなっても、枠の手はいまの升に効く。 */
  const steps = await idOf("試しの手順の用事");
  const open1 = `#screen-todo .tl-row[data-todo-id="${steps}"]`;
  await page.evaluate((q) => { const c = document.querySelector(`${q} .tl-subs-chip`); if (c.getAttribute("aria-expanded") !== "true") c.click(); }, open1);
  await settled();
  const under = `#screen-todo .tl-under[data-flip=":u${steps}"]`;
  await page.evaluate((u) => { window.__u = document.querySelector(u); }, under);
  for (const k of [0, 1]) { await page.evaluate(([u, k]) => document.querySelectorAll(`${u} .tl-sub`)[k].click(), [under, k]); await page.waitForTimeout(450); }
  await page.waitForTimeout(1600);
  const st = await page.evaluate(([u, q]) => ({ same: document.querySelector(u) === window.__u, n: document.querySelector(`${q} .tl-subs-chip`).textContent.trim() }), [under, open1]);
  t.check("手順を続けて済ませても、開いた枠は前の物のまま（数は 2/3）", st.same && st.n === "2/3", JSON.stringify(st));
  const cross = await page.evaluate(async ([id, u, q]) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), tile = document.querySelector(q);
    KN.store.updateTodo(id, { flagged: true, time: "19:05" });   // 升の姿だけが変わる
    await wait(600);
    const swapped = document.querySelector(q) !== tile;
    document.querySelectorAll(`${u} .tl-sub`)[1].click();   // 二つめを戻す
    await wait(200);
    const n = document.querySelector(`${q} .tl-subs-chip`).textContent.trim();
    await wait(1600);
    document.querySelector(`${u} .tl-subs-of button`).click();   // 枠の頭で閉じる
    await wait(600);
    return { swapped, n, shut: !document.querySelector(u) };
  }, [steps, under, open1]);
  t.check("升だけが新しくなっても、枠の✓と閉じる手はいまの升に効く", cross.swapped && cross.n === "1/3" && cross.shut, JSON.stringify(cross));

  t.check("頁のエラーが無い", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
