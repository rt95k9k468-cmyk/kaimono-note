/* 今日の表の操作（docs/todo-timeline.md の「運ぶ」）。
   - 手順は行の下に開く：段は 48px 以上、丸は用事の丸と同じ柱。済ませても組み直しても段は動かない。閉じると元の高さ。
     押しているあいだに用事の終わり・次の用事の始まりをまたいでも、開いたまま（席を離れて戻ると畳む）。
   - 長押しで動かす：指の高さ → 時刻。時刻のある行の頭と終わり・空き・いまの線を結んだ折れ線（tl-layout の axis）で、
     空きの長い所は粗い刻み。時刻の無い用事は、動かすまで時刻を言わない。
   - 時刻が変わって並びが動いた行は、もといた場所から滑る（flipRows の translate）。
   - T1 長さを引く：時刻のある行の下の端を長押しすると長さ（.is-sizing）。1分＝1.2px、5分きざみ・5分から。
     ほかの行は動かない。離すと書き、「元に戻す」で戻る。真ん中の長押しは今までどおり運ぶ。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/tl-ops.js */
const { open, checker } = require("./lib");

const DAY = "2026-10-20";

(async () => {
  const c = checker("tl-ops");
  /* 手順を押しているあいだに、その用事の終わり・次の用事の始まりをまたぐ（別の窓で同時に流し、最後に待つ）。 */
  const over = (async () => {
    const at = (h, m) => new Date(2026, 9, 20, h, m, 10), p = await open({ before: async (ctx, q) => { await q.clock.setFixedTime(at(9, 58)); } }), q = p.page;
    await q.evaluate((day) => {
      KN.store.addTodo({ title: "朝のしたく", due: day, time: "09:00", minutes: 60, subs: ["顔", "着替え", "鞄"].map((x) => ({ title: x })) });
      KN.store.addTodo({ title: "会議", due: day, time: "10:30", minutes: 60 });
      KN.app.showScreen("todo");
    }, DAY);
    await q.waitForTimeout(700);
    const see = (h, m) => q.clock.setFixedTime(at(h, m)).then(() => q.evaluate(async () => {
      KN.screens.todo.render(); await new Promise((r) => setTimeout(r, 700));
      const S = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), subs = [...S.querySelectorAll(".tl-sub")];
      return { live: (S.querySelector(".tl-row.is-live .item-name") || {}).textContent, n: subs.length, top: subs[0] ? Math.round(subs[0].getBoundingClientRect().top) : null, left: (S.querySelector(".is-live [data-left]") || {}).textContent };
    }));
    const a = await see(9, 58);
    await q.click("#screen-todo .tl-sub .check >> nth=0"); await q.waitForTimeout(1300);
    const b = await see(10, 5), d = await see(10, 31);
    c.check("手順を押している用事は、終わりを過ぎても開いたまま（段は動かず、残りの時間は言わない）",
      a.n === 3 && a.left === "あと 2分" && b.n === 3 && b.top === a.top && b.live === "朝のしたく" && b.left === "", JSON.stringify([a, b]));
    c.check("次の用事が始まればそちらが最中。押していた手順は開いたまま", d.live === "会議" && d.n === 3, JSON.stringify(d));
    await q.evaluate(() => KN.app.showScreen("notes")); await q.waitForTimeout(400);
    await q.evaluate(() => KN.app.showScreen("todo")); await q.waitForTimeout(400);
    const e = await see(10, 32);
    c.check("席を離れて戻れば、過ぎた用事の手順は畳まれている", e.n === 0 && e.live === "会議", JSON.stringify(e));
    if (p.errors.length) c.check("（またぐ窓）エラーなし", false, p.errors.join(" / "));
    await p.browser.close();
  })();
  const { browser, page, errors } = await open({
    before: async (ctx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 20, 7, 0)); },
  });
  await page.evaluate((day) => {
    const s = KN.store;
    s.addTodo({ title: "朝のしたく", due: day, time: "09:00", minutes: 60,
                subs: ["顔", "着替え", "朝ごはん", "歯", "鞄"].map((x) => ({ title: x })) });
    s.addTodo({ title: "会議", due: day, time: "10:00", minutes: 60 });
    s.addTodo({ title: "昼ごはん", due: day, time: "12:00", minutes: 30 });
    s.addTodo({ title: "電球", due: day, minutes: 30 });
  }, DAY);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(600);

  const box = (w) => page.evaluate((w) => {
    const li = [...document.querySelectorAll("#screen-todo .tl-list > li.tl-row")].find((x) => x.textContent.includes(w));
    if (!li) return null;
    // 一覧の頭からの位置で比べる（ひらく押しで画面が送られても揺れない）。
    const o = li.parentElement.getBoundingClientRect().top;
    const r = li.getBoundingClientRect();
    return { top: r.top - o, bottom: r.bottom - o, left: r.left, y: r.top, time: li.dataset.at };
  }, w);

  const a0 = await box("朝のしたく"), b0 = await box("会議");
  const next = (a, b) => b.top - a.bottom >= 0 && b.top - a.bottom <= 3;   // 帯どうしの切れ目は 2px
  c.check("続く行は、帯の切れ目だけ空けて並ぶ", a0 && b0 && next(a0, b0), JSON.stringify([a0, b0]));

  const chip = '#screen-todo .tl-row:has-text("朝のしたく") .tl-subs-chip';
  const steps = () => page.evaluate(() => {
    const mid = (e) => { const r = e.getBoundingClientRect(); return Math.round(r.left + r.width / 2); };
    const li = document.querySelector("#screen-todo .tl-row.is-open"), o = document.querySelector("#screen-todo .tl-list").getBoundingClientRect().top;
    if (!li) return null;
    const subs = [...li.querySelectorAll(".tl-sub")], bs = subs.map((e) => e.getBoundingClientRect());
    return { n: subs.length, h: Math.min(...bs.map((r) => r.height)), tops: bs.map((r) => Math.round(r.top - o)).join(),
      col: new Set([li.querySelector(".tl-item > .check"), ...li.querySelectorAll(".tl-sub .check")].map(mid)).size, done: subs.filter((e) => e.classList.contains("is-done")).length };
  });
  await page.click(chip);
  await page.waitForTimeout(700);
  const a1 = await box("朝のしたく"), b1 = await box("会議"), st1 = await steps();
  c.check("数を押すと、手順は行の下に開く（5段・段は48px以上・丸は用事の丸と同じ柱）", st1 && st1.n === 5 && st1.h >= 48 && st1.col === 1, JSON.stringify(st1));
  c.check("下の行は、開いたぶんだけ下がる", a1.bottom - a0.bottom >= 5 * 48 && next(a1, b1), JSON.stringify([a0, a1, b1]));

  // 段の字の上を押しても済む。済ませても、組み直しても、段は動かない。
  await page.click("#screen-todo .tl-sub:nth-child(2) .tl-sub-name");
  await page.waitForTimeout(1500);
  const st2 = await steps();
  c.check("段のどこを押しても済み、段は一つも動かない", st2.done === 1 && st2.tops === st1.tops, JSON.stringify([st1, st2]));
  await page.click(chip);
  await page.waitForTimeout(700);
  const a2 = await box("朝のしたく");
  c.check("もう一度押すと閉じて、元の高さ", !(await steps()) && Math.abs(a2.bottom - a0.bottom) < 1, JSON.stringify([a0, a2]));

  /* 長押しで動かす。端で送らないよう、先に一覧の頭を画面の上のほうへ。 */
  await page.evaluate(() => {
    const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
    sc.scrollTop += document.querySelector("#screen-todo .tl-list").getBoundingClientRect().top - 200;
  });
  await page.waitForTimeout(100);
  /** 行 w の頭から dy の所を長押しして持ち上げる（cls … 持ち上がった印）。 */
  const pick = async (w, dy = 20, cls = "is-lifted") => {
    const b = await box(w);
    await page.mouse.move(b.left + 100, b.y + dy);
    await page.mouse.down();
    /* 持ち上がる（KN.gesture.HOLD 380ms）まで待つ。決め打ちの 520ms は、並べて混んだ CI で時計が遅れて
       足りなかった（2026年11月8日、全部を6本ずつ並べた回）。持ち上がらなければ 2秒で落ちる。 */
    await page.waitForFunction((k) => !!document.querySelector(`#screen-todo .tl-row.${k}`), cls, { timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(140);   // 持ち上がってから動かすまでの間は前と同じ
    return { x: b.left + 100, y: b.y + dy };
  };
  const slide = async (g, to, n = 8) => { for (let k = 1; k <= n; k++) { await page.mouse.move(g.x, g.y + (to - g.y) * k / n); await page.waitForTimeout(30); } };
  const label = () => page.evaluate(() => { const l = document.querySelector(".tl-aim.is-on .tl-band-time"); return l ? l.textContent : ""; });
  const topOf = () => page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop);

  /* 時刻の無い用事：持っただけでは時刻を言わない（居る所は時刻ではない）。動かせば言う。写しの絵は行の絵に重なる。 */
  const e = await pick("電球", 27);
  const held = await page.evaluate(() => {
    const mid = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const a = mid(document.querySelector(".tl-ghost .todo-mark, .tl-ghost .chip-dot")), b = mid(document.querySelector("#screen-todo .tl-row.is-lifted .tl-ico").firstElementChild);
    return a.map((v, i) => Math.round(v - b[i]));
  });
  const quiet = await label();
  await slide(e, e.y - 14, 3);
  const loud = await label();
  c.check("時刻の無い用事は、動かすまで時刻を言わない（写しの絵は行の絵の上）", quiet === "" && /^\d\d:\d\d$/.test(loud) && held.every((v) => Math.abs(v) <= 1), JSON.stringify([quiet, loud, held]));
  await page.mouse.up();
  await page.waitForTimeout(400);
  c.check("離すと、その時刻が付く", await page.evaluate(() => KN.store.get().todos.find((x) => x.title === "電球").time) === loud, loud);
  await page.click(".toast button");
  await page.waitForTimeout(900);
  c.check("元に戻すと、時刻の無い用事に戻る", await page.evaluate(() => !KN.store.get().todos.find((x) => x.title === "電球").time));

  const sc = await topOf(), A = await box("朝のしたく"), B = await box("会議"), L12 = await box("昼ごはん");
  const g = await pick("会議");
  c.check("長押しで持ち上がる", await page.evaluate(() => !!document.querySelector("#screen-todo .tl-row.is-lifted")));
  /* 指は行の途中（頭から 20px）を掴んでいる。狙いは指ではなく行の頭——持ち上げただけで時刻は進まない。 */
  const at0 = await page.evaluate(() => {
    const row = document.querySelector("#screen-todo .tl-row.is-lifted");
    return { label: document.querySelector(".tl-aim .tl-band-time").textContent, time: KN.store.get().todos.find((x) => x.title === "会議").time,
      off: Math.round(document.querySelector(".tl-ghost").getBoundingClientRect().top - row.getBoundingClientRect().top) };
  });
  c.check("持ち上げた拍は、もとの時刻・もとの高さ", at0.label === at0.time && Math.abs(at0.off) <= 1, JSON.stringify(at0));
  await slide(g, (A.y + B.y) / 2 + 20 + 9, 4);
  const fine = await label();
  c.check("行のあいだは時刻に比例し、込んだ所は5分きざみ（9時と10時のまん中の少し下＝9:40）", fine === "09:40", fine);
  const G = await page.evaluate(() => { const r = document.querySelector('#screen-todo .tl-gap[data-at="660"]').getBoundingClientRect(); return (r.top + r.bottom) / 2; });
  await slide(g, G + 20, 4);
  const half = await label();
  c.check("空きの一行の上は、その空きの中の時刻（11〜12時のまん中＝11:30。15分きざみ）", half === "11:30", half);
  await slide(g, L12.y + (L12.bottom - L12.top) + 14 + 20);
  const last = await label();
  c.check("表の下のきわは、一日の終わりへ正時で（送りは動かない）", /^1[3-9]:00$|^2\d:00$/.test(last) && sc === await topOf(), `${last} scroll ${sc}→${await topOf()}`);
  // 滑りの印：並びが変わった札に translate が入るかを見張る。運んできた札は、手の中（影の頭）から滑る。
  await page.evaluate(() => {
    window.__flip = [];
    window.__held = document.querySelector(".tl-ghost").getBoundingClientRect().top;
    const mo = new MutationObserver((ms) => ms.forEach((m) => {
      const el = m.target;
      if (el.classList && el.classList.contains("tl-row") && /translateY\((?!0)/.test(el.style.transform)) {
        window.__flip.push(el.textContent.slice(0, 8));
        if (/会議/.test(el.textContent) && window.__from == null) window.__from = el.getBoundingClientRect().top;
      }
    }));
    mo.observe(document.querySelector("#screen-todo .tl-list").closest(".screen") || document.body, { attributes: true, attributeFilter: ["style"], subtree: true });
  });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const moved = await page.evaluate(() => KN.store.get().todos.find((x) => x.title === "会議").time);
  c.check("離すと、狙いの時刻に置く", moved === last, `${moved} ${last}`);
  const flips = await page.evaluate(() => window.__flip);
  c.check("置き直した札は、手を離した所から滑る（flipRows の __from）", flips.length > 0, JSON.stringify(flips));
  const land = await page.evaluate(() => [window.__from, window.__held, document.querySelectorAll(".tl-ghost").length]);
  c.check("離した高さから収まり、影は残らない", land[0] != null && Math.abs(land[0] - land[1]) < 2 && land[2] === 0, JSON.stringify(land));

  /* ---- T1 長さを引く：昼ごはん（12:00・30分）の下の端。前の置き直しの滑りが収まってから測る ---- */
  await page.waitForTimeout(900);
  const lunch = await box("昼ごはん"), kaigi0 = await box("会議");
  const s1 = await pick("昼ごはん", lunch.bottom - lunch.top - 6, "is-sizing");
  c.check("T1：下の端の長押しは長さを引く（運ばない・影も出ない）", await page.evaluate(() =>
    !!document.querySelector("#screen-todo .tl-row.is-sizing") && !document.querySelector(".tl-ghost, .tl-row.is-lifted")));
  await slide(s1, s1.y + 36);   // 30分ぶん（1分＝1.2px）
  const sz = await label();
  const kaigi1 = await box("会議");
  c.check("T1：狙いの字は長さ（30分 ＋ 36px ＝ 1時間）", sz === "1時間", sz);
  const at = await page.evaluate(() => {   // 長い字（1時間30分）でも
    const l = document.querySelector(".tl-aim .tl-band-time"), was = l.innerHTML; l.innerHTML = "1時間<wbr>30分";
    const o = [l.getBoundingClientRect().right, document.querySelector("#screen-todo .tl-row.is-sizing .tl-open").getBoundingClientRect().left].map(Math.round);
    l.innerHTML = was; return o;
  });
  c.check("T1：長さの字は時刻の列の中（引いている用事の題を隠さない）", at[0] <= at[1], JSON.stringify(at));
  c.check("T1：引いているあいだ、ほかの行は動かない", Math.abs(kaigi1.top - kaigi0.top) < 0.5, JSON.stringify([kaigi0, kaigi1]));
  await page.mouse.up();
  await page.waitForTimeout(400);
  const lm = () => page.evaluate(() => KN.store.get().todos.find((x) => x.title === "昼ごはん"));
  const l1 = await lm();
  c.check("T1：離すと長さを書く（時刻はそのまま）", l1.minutes === 60 && l1.time === "12:00", JSON.stringify([l1.minutes, l1.time]));
  await page.click(".toast button");
  await page.waitForTimeout(300);
  c.check("T1：元に戻すで 30分へ", (await lm()).minutes === 30);
  // 縮める：下の端を行の頭近くまで上げると 5分（下限）
  await page.waitForTimeout(500);
  const s2 = await pick("昼ごはん", lunch.bottom - lunch.top - 6, "is-sizing");
  await slide(s2, s2.y - 12, 3);
  const cutTo = await label();
  await slide({ x: s2.x, y: s2.y - 12 }, s2.y - 42, 4);
  const least = await label();
  await page.mouse.up();
  await page.waitForTimeout(400);
  c.check("T1：縮めるのも同じ速さ・5分から", cutTo === "20分" && least === "5分" && (await lm()).minutes === 5, `${cutTo} ${least} ${(await lm()).minutes}`);

  /* ---- 先の日の時間割で、くり返しを時刻へ運ぶ：範囲を訊く（この回だけ／以後すべて）。やる日は動かさない
     （道の decideOnRoad と同じ。動かすと、あいだの回が消える）。「元に戻す」は写しを消して元へ。 ---- */
  await page.waitForTimeout(900);
  await page.evaluate((day) => {
    KN.store.addTodo({ title: "水やり", due: day, time: "08:00", minutes: 30, repeat: "daily" });
    KN.screens.todo.goDay("2026-10-22");
  }, DAY);
  await page.waitForTimeout(700);
  const w = await pick("水やり", 12);
  await slide(w, w.y + 27);   // 8:00〜8:30 の行のまん中
  const quarter = await label();
  await page.mouse.up();
  await page.waitForTimeout(500);
  /* 運んだら紙と同じく範囲を訊く。この回だけ＝その日だけ単発の写し、元はその日を飛ばす（時刻もやる日もそのまま）。 */
  const scopes = await page.evaluate(() => [...document.querySelectorAll(".act-label")].map((e) => e.textContent.trim()).join("|"));
  c.check("くり返しを運ぶと範囲を訊く", scopes === "この回のみ|この回以降すべて", scopes);
  await page.locator(".act-label", { hasText: "この回のみ" }).click();
  await page.waitForTimeout(500);
  const wm = () => page.evaluate(() => {
    const all = KN.store.get().todos.filter((x) => x.title === "水やり" && !x.trace);
    const m = all.find((x) => x.repeat), one = all.find((x) => !x.repeat);
    return { due: m.due, time: m.time, skip: (m.skipDays || []).join(","), one: one ? [one.due, one.time].join(" ") : null };
  });
  const w1 = await wm();
  c.check("この回だけ：その日だけ 8:15 の単発、元は 8:00 のまま", quarter === "08:15" && w1.due === DAY && w1.time === "08:00" && w1.skip === "2026-10-22" && w1.one === "2026-10-22 08:15", JSON.stringify([quarter, w1]));
  await page.click(".toast button");
  await page.waitForTimeout(300);
  const w2 = await wm();
  c.check("元に戻すで写しが消え、元は飛ばさない", w2.due === DAY && w2.time === "08:00" && w2.skip === "" && w2.one === null, JSON.stringify(w2));
  /* 表の外（下の一覧の上）で離しても、時刻は付かない。前は、線も見えないまま一日の終わり（23:00）に入った。 */
  await page.evaluate(() => {
    document.querySelectorAll(".toast button").forEach((b) => b.closest(".toast").remove());
    KN.store.addTodo({ title: "本棚の整理" });
    KN.screens.todo.goDay(KN.util.todayKey());
  });
  await page.waitForTimeout(700);
  const out = await page.evaluate(() => {
    const row = [...document.querySelectorAll("#screen-todo .tl-someday .tl-row")].find((r) => /本棚の整理/.test(r.textContent));
    const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
    sc.scrollTop += row.getBoundingClientRect().top - 520;
    const r = row.getBoundingClientRect(), sec = row.closest(".tl-someday-sec").getBoundingClientRect(), list = document.querySelector("#screen-todo .tl-list").getBoundingClientRect();
    return { x: r.left + 120, y: r.top + 20, to: Math.max(sec.top - 24, list.bottom + 70), gap: Math.round(sec.top - list.bottom) };
  });
  await page.mouse.move(out.x, out.y);
  await page.mouse.down();
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .tl-row.is-lifted"), null, { timeout: 2000 }).catch(() => {});
  for (let k = 1; k <= 6; k++) { await page.mouse.move(out.x, out.y + (out.to - out.y) * k / 6); await page.waitForTimeout(30); }
  const seen = await page.evaluate(() => !!document.querySelector(".tl-aim.is-on"));
  await page.mouse.up();
  await page.waitForTimeout(400);
  const hon = await page.evaluate(() => { const t = KN.store.get().todos.find((x) => x.title === "本棚の整理"); return [t.due || null, t.time || null]; });
  c.check("表の外で離すと元へ戻る（時刻は付かない）", !seen && hon[0] === null && hon[1] === null, JSON.stringify([out, seen, hon]));
  await page.evaluate(() => KN.screens.todo.goDay("2026-10-22"));
  await page.waitForTimeout(500);
  /* 長押しの小窓：くり返しには「写す」を出さない（指の下に来て、決まりごと二件目ができていた）。 */
  const menu = await page.evaluate(() => {
    const id = KN.store.get().todos.find((x) => x.title === "水やり" && x.repeat).id;
    const li = document.querySelector(`#screen-todo .tl-row[data-todo-id="${id}"]`);
    return li && KN.ui.openRowMenu(li) !== false ? [...document.querySelectorAll(".pop-menu button, [role=menuitem]")].map((b) => b.textContent.trim()) : null;
  });
  c.check("くり返しの行の小窓に「複製」は無い", !!menu && menu.length > 0 && !menu.includes("複製"), JSON.stringify(menu));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  /* 精読26：運ぶ写しの丸（棚の色の塗り）の中の絵は --c-text-on。#fff だと暗い面の明るい塗りの上で消えた。 */
  const ghostInk = await page.evaluate(() => {
    const root = document.documentElement, was = root.getAttribute("data-theme");
    root.setAttribute("data-theme", "dark");
    const g = document.createElement("div"); g.className = "tl-ghost"; g.style.setProperty("--cat", "var(--kind-task)");
    g.innerHTML = '<span class="tl-ghost-mark"><span class="todo-mark is-split"></span></span>';
    const probe = document.createElement("i"); probe.style.color = "var(--c-text-on)";
    document.body.append(g, probe);
    const r = [getComputedStyle(g.querySelector(".todo-mark")).backgroundColor, getComputedStyle(probe).color];
    g.remove(); probe.remove();
    if (was == null) root.removeAttribute("data-theme"); else root.setAttribute("data-theme", was);
    return r;
  });
  c.check("運ぶ写しの丸の絵は暗い面でも --c-text-on", ghostInk[0] === ghostInk[1], JSON.stringify(ghostInk));

  /* 空きを押さえると（マウスは右クリック）、その頭の時刻で足せる。閉じるだけなら何も増えない。いまの線は、次の5分から。 */
  {
    const menuAt = async (sel) => { await page.evaluate((s) => { const e = [...document.querySelectorAll("#screen-todo " + s)].find((x) => x.getClientRects().length); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.x + 110, clientY: r.y + 20 })); }, sel); await page.waitForTimeout(500);
      return page.evaluate(() => [...document.querySelectorAll(".note-pop.is-open .note-pop-item")].map((e) => e.textContent.trim()).join("/")); };
    const count = () => page.evaluate(() => KN.store.get().todos.filter((t) => !t.deletedAt).length);
    await page.evaluate((day) => { ["18:00", "22:00"].forEach((time) => KN.store.addTodo({ title: "離れた用事" + time, due: day, time, minutes: 30 })); KN.screens.todo.goDay(day); KN.screens.todo.render(); }, DAY); await page.waitForTimeout(800);
    const n0 = await count();
    const head = await page.evaluate(() => { const e = [...document.querySelectorAll("#screen-todo .tl-gap[data-at]")].find((x) => x.getClientRects().length); return e.querySelector(".tl-time").textContent.trim(); });
    const name = await menuAt(".tl-gap[data-at]");
    await page.click(".note-pop.is-open .note-pop-item"); await page.waitForTimeout(700);
    const asked = await page.evaluate(() => document.querySelector(".sheet.is-open .js-row-time").textContent.trim());
    await page.click(".sheet.is-open .js-close"); await page.waitForTimeout(700); const shut = await count();
    await menuAt(".tl-gap[data-at]"); await page.click(".note-pop.is-open .note-pop-item"); await page.waitForTimeout(700);
    await page.keyboard.type("空きに足した用事"); await page.locator('.sheet.is-open button:has-text("追加")').last().click(); await page.waitForTimeout(700);
    const got = await page.evaluate(() => { const t = KN.store.get().todos.find((x) => x.title === "空きに足した用事"); return t ? [t.due, t.time.replace(/^0/, "")].join(" ") : "無い"; });
    c.check("空きを押さえると、その時刻で足せる（閉じるだけなら増えない）", name === `${head} に追加` && asked.startsWith(head) && shut === n0 && got === `${DAY} ${head}`, JSON.stringify([head, name, asked, n0, shut, got]));
    await page.evaluate(() => document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click())); await page.waitForTimeout(500);
    const now = await menuAt(".tl-now"); await page.keyboard.press("Escape");
    c.check("いまの線は、次の5分から足せる", now === "7:00 に追加", now);
  }

  await over;
  c.check("ページのエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  c.done();
})();
