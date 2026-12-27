/* 今日の升の操作（docs/todo-timeline.md の「運ぶ」）。
   - 手順は升の下に、板の幅で開く：段は 48px 以上、丸はいっぱいの升の丸と同じ柱。済ませても組み直しても段は動かない。閉じると元の高さ。
     押しているあいだに用事の終わり・次の用事の始まりをまたいでも、開いたまま（席を離れて戻ると畳む）。
   - 長押しで動かす：持ち上げて動かしたら、升が一日の物差し（.tl-rule。1分＝1px）へ並び直る。指の高さ＝時刻、5分の目、用事の端へ吸いつく。
     持ち上げただけでは開かない。離すと升へ、塊のあった所から滑って戻る（flipRows の __from）。
   - 端まで運ぶと物差しが送られる（紙は動かない）。物差しの下の「日付なし」で離すと、日付と時刻を手放す。暦の日・ゴミ箱へも運べる。
   - T1 長さを引く：時刻のある升の右下の角から持ち上げると長さ（.is-size）。5分から。始まりは動かない。
   - 升2 週の面で運ぶ：長押しで .wk-ev が浮き、指の下の日の行（.wk-card）が灯る。離すと日付だけ変わる（時刻は持ったまま）・元に戻す。
     もとの日・どこでもない所なら元のまま。過ぎた日へは予定だけ。期限の升は持ち上がらない。暦の日・ゴミ箱も同じ。
     くり返しは範囲を訊く（以降すべて＝決まりごと同じだけずれる。KN.plan.moveRule）。またがる予定の帯は、長さごと。
     紙の下の端で止めると紙が送られ、来週の日の行へも置ける。ゴミ箱の上では送られない。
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
    await q.evaluate(() => { window.groundOf = (S) => {
      const v = (n) => { const i = document.createElement("i"); i.style.color = `var(${n})`; S.append(i); const x = getComputedStyle(i).color; i.remove(); return x; };
      const tile = S.querySelector(".tl-tile.is-live > .tl-item"), under = S.querySelector(".tl-under.is-live"); if (!tile || !under) return "";
      const u = getComputedStyle(under);
      return [getComputedStyle(tile).backgroundColor === v("--c-primary-fill"), u.backgroundColor === v("--c-primary-soft"), u.borderTopColor === v("--c-primary-fill")].join();
    }; });
    const see = (h, m) => q.clock.setFixedTime(at(h, m)).then(() => q.evaluate(async () => {
      KN.screens.todo.render(); await new Promise((r) => setTimeout(r, 700));
      const S = document.querySelector("#screen-todo .day-slide:not(.is-peek)"), subs = [...S.querySelectorAll(".tl-sub")];
      return { live: (S.querySelector(".tl-row.is-live .item-name") || {}).textContent, n: subs.length, top: subs[0] ? Math.round(subs[0].getBoundingClientRect().top) : null, left: (S.querySelector(".is-live [data-left]") || {}).textContent, ground: groundOf(S) };
    }));
    const a = await see(9, 58);
    c.check("最中の塗りは升まで。開いた手順は薄い地で、枠は升の塗りの色（広い面を塗らない）", a.ground === "true,true,true", a.ground);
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
  const week = weekFace(c);   // 週の面は別の窓で並べて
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

  const S = "#screen-todo .day-slide:not(.is-peek)";
  /** 升の場所。板の頭からの top・bottom（ひらく押しで画面が送られても揺れない）と、画面の x・y・幅・高さ。 */
  const box = (w) => page.evaluate(([S, w]) => {
    const li = [...document.querySelectorAll(`${S} .tl-list > .tl-tile`)].find((x) => x.querySelector(".item-name").textContent.includes(w));
    if (!li) return null;
    const o = li.parentElement.getBoundingClientRect(), r = li.getBoundingClientRect();
    return { top: r.top - o.top, bottom: r.bottom - o.top, x: r.left, y: r.top, w: r.width, h: r.height, wide: r.width / o.width, at: li.dataset.at };
  }, [S, w]);
  const rec = (w) => page.evaluate((w) => { const t = KN.store.get().todos.find((x) => x.title === w); return { due: t.due || null, time: t.time || null, minutes: t.minutes }; }, w);

  const a0 = await box("朝のしたく"), b0 = await box("会議"), l0 = await box("昼ごはん"), k0 = await box("電球");
  c.check("次の一件も、ほかの升と同じ3分の1。2px 空けて三枚ずつ並ぶ（頭の一枚は空き）", [a0, b0, l0, k0].every((x) => Math.abs(x.wide - 1 / 3) < 0.01) && a0.top === b0.top && l0.top === k0.top
    && Math.abs(b0.x - a0.x - a0.w - 2) < 0.6 && Math.abs(k0.x - l0.x - l0.w - 2) < 0.6 && Math.abs(l0.top - a0.bottom - 2) < 0.6 && l0.x < a0.x, JSON.stringify([a0, b0, l0, k0]));

  const chip = `${S} .tl-row:has-text("朝のしたく") .tl-subs-chip`;
  const steps = () => page.evaluate((S) => {
    const mid = (e) => { const r = e.getBoundingClientRect(); return Math.round(r.left + r.width / 2); };
    const list = document.querySelector(`${S} .tl-list`), under = list.querySelector(":scope > .tl-under"), o = list.getBoundingClientRect();
    if (!under) return null;
    const subs = [...under.querySelectorAll(".tl-sub")], bs = subs.map((e) => e.getBoundingClientRect());
    return { n: subs.length, h: Math.min(...bs.map((r) => r.height)), tops: bs.map((r) => Math.round(r.top - o.top)).join(), full: Math.abs(under.getBoundingClientRect().width - o.width) < 1,
      prev: under.previousElementSibling.querySelector(".item-name").textContent, tall: under.getBoundingClientRect().height,
      col: Math.max(...subs.map((e) => Math.abs(mid(e.querySelector(".check")) - mid(subs[0].querySelector(".check"))))), done: subs.filter((e) => e.classList.contains("is-done")).length };
  }, S);
  await page.click(chip);
  await page.waitForTimeout(700);
  const a1 = await box("朝のしたく"), b1 = await box("会議"), k1 = await box("電球"), st1 = await steps();
  c.check("数を押すと、手順は升のすぐ下に板の幅で開く（5段・段は48px以上・丸はどれも同じ柱）",
    st1 && st1.n === 5 && st1.h >= 48 && st1.col <= 1 && st1.full && st1.prev === "朝のしたく", JSON.stringify(st1));
  c.check("升の丈も横の升も変わらず、下の段の升は開いたぶんだけ下がる", a1.h === a0.h && b1.top === b0.top && Math.abs(k1.top - k0.top - st1.tall - 2) < 0.6, JSON.stringify([a0, a1, b0, b1, k0, k1, st1.tall]));

  // 段の字の上を押しても済む。済ませても、組み直しても、段は動かない。
  await page.click(`${S} .tl-sub:nth-child(2) .tl-sub-name`);
  await page.waitForTimeout(1500);
  const st2 = await steps();
  c.check("段のどこを押しても済み、段は一つも動かない", st2.done === 1 && st2.tops === st1.tops, JSON.stringify([st1, st2]));
  await page.click(chip);
  await page.waitForTimeout(700);
  c.check("もう一度押すと閉じて、下の升は元の所", !(await steps()) && (await box("電球")).top === k0.top, JSON.stringify([k0, await box("電球")]));

  /** 升 w を長押しして持ち上げる（corner … 右下の角）。 */
  const pick = async (w, corner = false) => {
    const b = await box(w), x = corner ? b.x + b.w - 12 : b.x + 40, y = corner ? b.y + b.h - 12 : b.y + 60;
    await page.mouse.move(x, y);
    await page.mouse.down();
    /* 持ち上がる（KN.gesture.HOLD 380ms）まで待つ。決め打ちの待ちは、並べて混んだ CI で足りなかった。 */
    await page.waitForFunction((S) => !!document.querySelector(`${S} .tl-row.is-lifted`), S, { timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(60);
    return { x, y };
  };
  const slide = async (g, dy, n = 6) => { const y0 = g.now == null ? g.y : g.now, y1 = g.y + dy; for (let k = 1; k <= n; k++) { await page.mouse.move(g.x, y0 + (y1 - y0) * k / n); await page.waitForTimeout(20); } g.now = y1; };
  const flag = () => page.evaluate(() => { const l = document.querySelector(".tl-rule .is-up > .tl-rule-flag"); return l ? l.textContent : ""; });
  const topOf = () => page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop);
  const undo = async () => { await page.click(".toast button"); await page.waitForTimeout(700); };

  /* 時刻の無い用事：持っただけでは何も開かない。動かせば物差しが開いて時刻を言う。 */
  const e = await pick("電球");
  const quiet = await page.evaluate(() => !!document.querySelector(".tl-rule"));
  await slide(e, -14, 3);
  const loud = await flag();
  c.check("持ち上げただけでは物差しは開かず、動かすと時刻を言う", !quiet && /^\d{1,2}:\d\d$/.test(loud), JSON.stringify([quiet, loud]));
  await page.mouse.up();
  await page.waitForTimeout(400);
  c.check("離すと、その時刻が付く", (await rec("電球")).time === loud.padStart(5, "0"), loud);
  await undo();
  c.check("元に戻すと、時刻の無い用事に戻る", !(await rec("電球")).time);

  /* 時刻のある用事：もとの時刻が指の下に来るように開き、1px＝1分。 */
  const sc = await topOf(), g = await pick("会議");
  await slide(g, 20);
  const plus = await flag();
  await slide(g, 0);
  const home = await flag();
  await page.waitForTimeout(500);   // 升から時刻の高さへ滑り終わるまで
  c.check("動かした px がそのまま分（20px 下＝10:20、戻せばもとの 10:00）", plus === "10:20" && home === "10:00", JSON.stringify([plus, home]));
  const look = await page.evaluate(() => {
    const R = document.querySelector(".tl-rule"), r = R.getBoundingClientRect(), blocks = [...R.querySelectorAll(".tl-rb:not(.is-up)")], B = (e) => e.getBoundingClientRect();
    const up = R.querySelector(".is-up"), was = R.querySelector(".tl-rule-was"), hour = [...R.querySelectorAll(".tl-rule-h")].find((x) => x.textContent === "9");
    const am = blocks.find((x) => x.textContent.includes("朝のしたく"));
    return { names: blocks.map((x) => x.textContent.trim()).sort().join(), at9: Math.round(B(am).top - B(hour).top), h: Math.round(B(am).height), was: !!was && Math.round(B(was).top - B(up).top),
      faces: Math.round(r.top - document.querySelector("#screen-todo .wk-faces").getBoundingClientRect().bottom), tabs: Math.round(document.getElementById("tabbar").getBoundingClientRect().top - r.bottom), any: R.querySelector(".tl-rule-any").textContent };
  });
  c.check("物差しには時刻のある升だけが、時刻の高さと長さで並ぶ。もとの所は点線", look.names === "昼ごはん,朝のしたく" && look.at9 === 0 && look.h === 58 && look.was === 0, JSON.stringify(look));
  c.check("物差しは面の名の下から下の帯の上まで。いちばん下に「日付なし」", Math.abs(look.faces) <= 1 && Math.abs(look.tabs) <= 1 && look.any === "日付なし", JSON.stringify(look));
  await slide(g, 62);
  const snap = await flag();
  await slide(g, 66, 2);
  const free = await flag();
  c.check("用事の端の近く（±4分）は吸いつく：昼ごはんの手前で終わる 11:00。離れれば5分の目", snap === "11:00" && free === "11:05", JSON.stringify([snap, free]));
  /* 端：指を下の端に置いたままなら、物差しだけが送られ続ける。 */
  const H = await page.evaluate(() => { const r = document.querySelector(".tl-rule-win").getBoundingClientRect(); return { b: r.bottom, x: r.left + 200 }; });
  await page.mouse.move(H.x, H.b - 8, { steps: 6 });
  const e1 = await flag();
  await page.waitForTimeout(500);
  const e2 = await flag();
  c.check("端に置けば、物差しが送られて先の時刻へ（紙は動かない）", parseInt(e2, 10) * 60 + +e2.split(":")[1] >= parseInt(e1, 10) * 60 + +e1.split(":")[1] + 30 && sc === await topOf(), JSON.stringify([e1, e2]));
  // 滑りの印：運んできた升は、手の中（塊の頭）から滑る。
  await page.evaluate((S) => {
    window.__flip = [];
    const mo = new MutationObserver((ms) => ms.forEach((m) => {
      const el = m.target;
      if (el.classList && el.classList.contains("tl-tile") && /translate\w*\((?!0px, 0px)/.test(el.style.transform)) {
        window.__flip.push(el.querySelector(".item-name").textContent);
        if (/会議/.test(el.textContent) && window.__from == null) window.__from = el.getBoundingClientRect().top;
      }
    }));
    mo.observe(document.querySelector("#screen-todo"), { attributes: true, attributeFilter: ["style"], subtree: true });
    const up = document.querySelector(".tl-rule .is-up");
    document.addEventListener("pointerup", () => { window.__held = up.getBoundingClientRect().top; }, { capture: true, once: true });
  }, S);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const last = await page.evaluate(() => KN.store.get().todos.find((x) => x.title === "会議").time), toast = await page.evaluate(() => document.querySelector(".toast-msg").textContent);
  c.check("離すと、狙いの時刻に置く", toast.includes(last) && last > "12:00", `${last} ${toast}`);
  const land = await page.evaluate(() => ({ flip: window.__flip, from: window.__from, held: window.__held, left: document.querySelectorAll(".tl-ghost, .tl-rule").length }));
  c.check("置いた升は、塊のあった所から滑って収まる（flipRows の __from）。物差しも札も残らない",
    land.flip.includes("会議") && Math.abs(land.from - land.held) < 2 && land.left === 0, JSON.stringify(land));
  await undo();

  /* 下の「日付なし」で離すと、日付と時刻を手放す。 */
  const n1 = await pick("会議");
  await slide(n1, 20, 3);
  const strip = await page.evaluate(() => { const r = document.querySelector(".tl-rule-any").getBoundingClientRect(); return { x: r.left + 120, y: r.top + r.height / 2 }; });
  await page.mouse.move(strip.x, strip.y, { steps: 6 });
  const over1 = await page.evaluate(() => [document.querySelector(".tl-rule-any").matches(".is-aim"), document.querySelector(".tl-rb.is-up").matches(".is-off"), !document.querySelector(".tl-ghost").hidden]);
  await page.mouse.up(); await page.waitForTimeout(700);
  const freeOf = await rec("会議");
  c.check("物差しの下の「日付なし」で離すと、日付と時刻を手放す（塊はもとの所で淡く、札が指につく）", over1.every(Boolean) && !freeOf.due && !freeOf.time, JSON.stringify([over1, freeOf]));
  await undo();
  c.check("元に戻すと、日付も時刻も戻る", JSON.stringify(await rec("会議")) === JSON.stringify({ due: DAY, time: "10:00", minutes: 60 }), JSON.stringify(await rec("会議")));

  /* 暦の日へ：日付だけ変わる（時刻と長さはそのまま）。ゴミ箱へ：削除。どちらも物差しの外で、元に戻せる。 */
  const carry = async (sel) => {
    const h = await pick("会議");
    await slide(h, 20, 3);
    const to = await page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
    await page.mouse.move(to.x, to.y, { steps: 8 });
    const hand = await page.evaluate(() => !document.querySelector(".tl-ghost").hidden && document.querySelector(".tl-rb.is-up").matches(".is-off"));
    await page.mouse.up(); await page.waitForTimeout(700);
    return hand;
  };
  const onDay = await carry('#head .cal-day[data-day="2026-10-22"]'), dayOf = await rec("会議");
  await undo();
  c.check("暦の日で離すと、日付だけ変わる", onDay && JSON.stringify(dayOf) === JSON.stringify({ due: "2026-10-22", time: "10:00", minutes: 60 }) && (await rec("会議")).due === DAY, JSON.stringify([onDay, dayOf]));
  const inBin = await carry(".tl-trash"), alive = () => page.evaluate(() => KN.store.get().todos.some((t) => t.title === "会議" && !t.deletedAt)), gone = !(await alive());
  await undo();
  c.check("ゴミ箱で離すと削除。元に戻すと戻る", inBin && gone && await alive() && (await rec("会議")).time === "10:00", JSON.stringify([inBin, gone]));

  /* ---- T1 長さを引く：昼ごはん（12:00・30分）の右下の角 ---- */
  const s1 = await pick("昼ごはん", true);
  const held = await page.evaluate((S) => { const r = document.querySelector(`${S} .tl-tile.is-lifted`); return { corner: r.matches(".is-corner"), rule: !!document.querySelector(".tl-rule"), trash: !!document.querySelector(".tl-trash") }; }, S);
  c.check("T1：右下の角の長押しは長さ（角に印。ゴミ箱は出ない）", held.corner && !held.rule && !held.trash, JSON.stringify(held));
  await slide(s1, 30);
  await page.waitForTimeout(500);
  const sz = await page.evaluate(() => {
    const R = document.querySelector(".tl-rule"), up = R.querySelector(".is-up"), f = up.querySelector(".tl-rule-flag"), B = (x) => x.getBoundingClientRect();
    return { say: f.textContent, size: up.matches(".is-size"), h: Math.round(B(up).height), clear: B(f).right <= B(up).left + 0.5, any: !!R.querySelector(".tl-rule-any") };
  });
  c.check("T1：引いた px が分（30分 ＋ 30px ＝ 1時間）。札に終わりの時刻、題にはかからない", sz.say === "1時間13:00まで" && sz.size && sz.h === 58 && sz.clear && !sz.any, JSON.stringify(sz));
  await slide(s1, 60, 3);
  const two = await page.evaluate(() => {   // 「1時間30分」は二行。裏の時の字が札の縁から覗かない
    const f = document.querySelector(".tl-rule .is-size > .tl-rule-flag"), r = f.getBoundingClientRect();
    return { say: f.textContent, peep: [...document.querySelectorAll(".tl-rule-h:not(.is-cut)")].filter((h) => { const b = h.getBoundingClientRect(); return b.top + 6 < r.bottom && b.top + 23 > r.top; }).map((h) => h.textContent) };
  });
  c.check("T1：長い字は二行に折れ、裏の時の字は消える", two.say === "1時間30分13:30まで" && !two.peep.length, JSON.stringify(two));
  await slide(s1, 30, 3);
  await page.mouse.up();
  await page.waitForTimeout(500);
  const l1 = await rec("昼ごはん");
  c.check("T1：離すと長さを書く（時刻はそのまま）", l1.minutes === 60 && l1.time === "12:00", JSON.stringify(l1));
  await undo();
  c.check("T1：元に戻すで 30分へ", (await rec("昼ごはん")).minutes === 30);
  const s2 = await pick("昼ごはん", true);
  await slide(s2, -12, 3);
  const cutTo = await flag();
  await slide(s2, -60, 4);
  const least = await flag();
  await page.mouse.up();
  await page.waitForTimeout(500);
  c.check("T1：縮めるのも同じ速さ・5分から", cutTo.startsWith("20分") && least.startsWith("5分") && (await rec("昼ごはん")).minutes === 5, `${cutTo} ${least}`);
  /* 角でも、動かさずに待てば升の小窓。 */
  await pick("昼ごはん", true);
  await page.waitForFunction(() => !!document.querySelector(".note-pop.is-open"), null, { timeout: 2000 }).catch(() => {});
  const popped = await page.evaluate(() => [...document.querySelectorAll(".note-pop.is-open .note-pop-item")].map((x) => x.textContent.trim()).join("/"));
  await page.mouse.up(); await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  c.check("角でも、動かさなければ升の小窓", /時刻を変更/.test(popped) && !(await page.$(".tl-rule")), popped);

  /* ---- 先の日の時間割で、くり返しを時刻へ運ぶ：範囲を訊く（この回だけ／以後すべて）。やる日は動かさない
     （動かすと、あいだの回が消える）。「元に戻す」は写しを消して元へ。 ---- */
  await page.evaluate((day) => {
    KN.store.addTodo({ title: "水やり", due: day, time: "08:00", minutes: 30, repeat: "daily" });
    KN.store.addTodo({ title: "会食", due: "2026-10-22", time: "18:00", minutes: 90 });
    KN.screens.todo.goDay("2026-10-22");
  }, DAY);
  await page.waitForTimeout(900);
  const w = await pick("水やり");
  await slide(w, 15);
  const quarter = await flag();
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
  c.check("この回だけ：その日だけ 8:15 の単発、元は 8:00 のまま", quarter === "8:15" && w1.due === DAY && w1.time === "08:00" && w1.skip === "2026-10-22" && w1.one === "2026-10-22 08:15", JSON.stringify([quarter, w1]));
  await page.click(".toast button");
  await page.waitForTimeout(500);
  const w2 = await wm();
  c.check("元に戻すで写しが消え、元は飛ばさない", w2.due === DAY && w2.time === "08:00" && w2.skip === "" && w2.one === null, JSON.stringify(w2));

  /* 長押しの小窓：くり返しには「写す」を出さない（指の下に来て、決まりごと二件目ができていた）。 */
  const menu = await page.evaluate((S) => {
    const id = KN.store.get().todos.find((x) => x.title === "水やり" && x.repeat).id;
    const li = document.querySelector(`${S} .tl-row[data-todo-id="${id}"]`);
    return li && KN.ui.openRowMenu(li) !== false ? [...document.querySelectorAll(".pop-menu button, [role=menuitem]")].map((b) => b.textContent.trim()) : null;
  }, S);
  c.check("くり返しの升の小窓に「複製」は無い", !!menu && menu.length > 0 && !menu.includes("複製"), JSON.stringify(menu));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  /* 空きを押さえると（マウスは右クリック）、その頭の時刻で足せる。閉じるだけなら何も増えない。 */
  const menuAt = async (sel) => { await page.evaluate((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.x + 30, clientY: r.y + 20 })); }, `${S} ${sel}`); await page.waitForTimeout(500);
    return page.evaluate(() => [...document.querySelectorAll(".note-pop.is-open .note-pop-item")].map((e) => e.textContent.trim()).join("/")); };
  {
    const count = () => page.evaluate(() => KN.store.get().todos.filter((t) => !t.deletedAt).length), n0 = await count();
    const head = await page.evaluate((S) => document.querySelector(`${S} .tl-free .tl-time`).textContent.trim(), S), name = await menuAt(".tl-free");
    await page.click(".note-pop.is-open .note-pop-item"); await page.waitForTimeout(700);
    const asked = await page.evaluate(() => document.querySelector(".sheet.is-open .js-row-time").textContent.trim());
    await page.click(".sheet.is-open .js-close"); await page.waitForTimeout(700); const shut = await count();
    await menuAt(".tl-free"); await page.click(".note-pop.is-open .note-pop-item"); await page.waitForTimeout(700);
    await page.keyboard.type("空きに足した用事"); await page.locator('.sheet.is-open button:has-text("追加")').last().click(); await page.waitForTimeout(700);
    const got = await rec("空きに足した用事");
    c.check("空きを押さえると、その時刻で足せる（閉じるだけなら増えない）", head === "8:30" && name === "8:30 に追加" && asked.startsWith(head) && shut === n0 && got.due === "2026-10-22" && got.time === "08:30", JSON.stringify([head, name, asked, n0, shut, got]));
    await page.evaluate(() => { document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click()); document.querySelectorAll(".toast button").forEach((b) => b.closest(".toast").remove()); }); await page.waitForTimeout(500);
  }
  /* 空きを言わない先の日（時刻なしだけ）は、時刻を決めずに足す。いまからの空きは、次の5分から。 */
  await page.evaluate(() => { KN.store.addTodo({ title: "切手", due: "2026-10-23" }); KN.store.update((s) => { s.todos = s.todos.filter((t) => t.title !== "水やり"); }); KN.screens.todo.goDay("2026-10-23"); }); await page.waitForTimeout(800);
  const blank = await menuAt(".tl-free"); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  await page.evaluate(() => KN.screens.todo.goDay(KN.util.todayKey())); await page.waitForTimeout(800);
  const soon = await menuAt(".tl-free"); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  c.check("先の日に空きの時刻が無ければ「追加」、いまからの空きは次の5分から", blank === "追加" && soon === "7:00 に追加", JSON.stringify([blank, soon]));

  /* 日付なしの欄から：欄の中は並べ替え、上へ出すと物差しが開く。下の「日付なし」で離せば、元のまま。 */
  await page.evaluate(() => { ["本棚の整理", "写真の整理"].forEach((title) => KN.store.addTodo({ title })); });
  await page.waitForTimeout(500);
  const from = async () => page.evaluate((S) => {
    const row = [...document.querySelectorAll(`${S} .tl-someday .tl-row`)].find((r) => /本棚の整理/.test(r.textContent));
    row.scrollIntoView({ block: "center" });
    const r = row.getBoundingClientRect(), l = document.querySelector(`${S} .tl-list`).getBoundingClientRect(), i = row.querySelector(".tl-ico").firstElementChild.getBoundingClientRect();
    return { x: r.left + 120, y: r.top + r.height / 2, board: Math.max(l.top + 40, 300), ico: i.left + i.width / 2 };
  }, S);
  const hold = async (f) => { await page.mouse.move(f.x, f.y); await page.mouse.down(); await page.waitForFunction((S) => !!document.querySelector(`${S} .tl-row.is-lifted`), S, { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(60); };
  const f1 = await from(); await hold(f1);
  const inList = await page.evaluate(() => { const g = document.querySelector(".tl-ghost .tl-ghost-mark").firstElementChild.getBoundingClientRect(); return { ico: g.left + g.width / 2, rule: !!document.querySelector(".tl-rule") }; });
  await page.mouse.move(f1.x, f1.board, { steps: 8 });
  const out = await flag();
  const st = await page.evaluate(() => { const r = document.querySelector(".tl-rule-any").getBoundingClientRect(); return { x: r.left + 120, y: r.top + 24 }; });
  await page.mouse.move(st.x, st.y, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(600);
  const same = await rec("本棚の整理");
  c.check("日付なしの行は、写しが行の絵の上に浮き、欄を上へ出ると物差しが開く。「日付なし」で離せば元のまま",
    Math.abs(inList.ico - f1.ico) <= 1.5 && !inList.rule && /^\d{1,2}:\d\d$/.test(out) && !same.due && !same.time, JSON.stringify([inList, f1.ico, out, same]));
  const f2 = await from(); await hold(f2);
  await page.mouse.move(f2.x, f2.board, { steps: 8 });
  const to = await flag(); await page.mouse.up(); await page.waitForTimeout(600);
  const put = await rec("本棚の整理");
  c.check("物差しの上で離せば、その日のその時刻に", put.due === DAY && put.time === to.padStart(5, "0"), JSON.stringify([to, put]));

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

  await over;
  await week;
  c.check("ページのエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  c.done();
})();

/* 升2：週の面で、升をほかの日へ。水曜（10/21）の10時。 */
async function weekFace(c) {
  const { browser, page, errors } = await open({ weekFirst: true, before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 21, 10, 0)); } });
  await page.evaluate(() => {
    const a = (o) => KN.store.addTodo(o);
    a({ title: "打ち合わせ", due: "2026-10-19", time: "15:00", kind: "event" });
    a({ title: "歯医者", due: "2026-10-22", time: "16:00", kind: "event" });
    a({ title: "電球", due: "2026-10-22" });
    a({ title: "定例", due: "2026-10-23", time: "09:30", repeat: "weekly", kind: "event" });
    a({ title: "申し込み", deadline: "2026-10-24" });
    KN.app.showScreen("todo");
  });
  await page.waitForTimeout(800);
  const S = "#screen-todo .day-slide:not(.is-peek)";
  const mid = (sel, w = "") => page.evaluate(([sel, w]) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(w)), r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [sel, w]);
  const tile = (w) => mid(`${S} .wk-ev`, w), row = (k) => mid(`${S} .wk-evs[data-day="${k}"]`);
  const due = (w) => page.evaluate((w) => { const t = KN.store.get().todos.find((x) => x.title === w); return t ? [t.due, t.time].filter(Boolean).join(" ") : null; }, w);
  const look = () => page.evaluate((S) => ({ up: [...document.querySelectorAll(`${S} .wk-ev.is-lifted .wk-n`)].map((e) => e.textContent).join(), aim: [...document.querySelectorAll(`${S} .wk-card.is-aim`)].map((e) => e.dataset.day).join(),
    ghost: !!document.querySelector(".tl-ghost:not([hidden]):not(.is-down)"), rule: !!document.querySelector(".tl-rule"), menu: document.querySelectorAll(".note-pop.is-open .note-pop-item").length, sheet: !!document.querySelector(".sheet.is-open") }), S);
  const lift = async (w) => { const p = await tile(w); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForFunction((S) => !!document.querySelector(`${S} .wk-ev.is-lifted`), S, { timeout: 1200 }).catch(() => {}); return p; };
  const carry = async (w, to) => { await lift(w); await page.mouse.move(to.x, to.y, { steps: 8 }); const l = await look(); await page.mouse.up(); await page.waitForTimeout(700); return l; };
  const undo = async () => { await page.evaluate(() => [...document.querySelectorAll(".toast-action")].filter((x) => x.textContent === "元に戻す").pop().click()); await page.waitForTimeout(600); };

  await lift("歯医者");
  const up = await look();
  await page.waitForFunction(() => document.querySelectorAll(".note-pop.is-open .note-pop-item").length > 3, null, { timeout: 2000 }).catch(() => {});
  const still = await look(); await page.mouse.up(); await page.waitForTimeout(300); const after = await look();
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  c.check("週の面：長押しで升が浮き、止まっていれば升の小窓（離しても開いたまま・紙は開かない）", up.up === "歯医者" && !up.aim && !up.ghost && still.menu > 3 && after.menu === still.menu && !after.up && !after.sheet, JSON.stringify([up, still, after]));

  const to23 = await carry("歯医者", await row("2026-10-23"));
  const there = await page.evaluate((S) => [...document.querySelectorAll(`${S} .wk-evs[data-day="2026-10-23"] .wk-n`)].map((e) => e.textContent).join(), S), l1 = await look(), d1 = await due("歯医者");
  c.check("動かすと、指の下の日の行だけが灯り、札がつく（物差しは開かない）", to23.aim === "2026-10-23" && to23.ghost && !to23.rule, JSON.stringify(to23));
  c.check("離すと日付だけ変わり（時刻はそのまま）、升はその日の行に。紙は開かない", d1 === "2026-10-23 16:00" && there === "定例,歯医者" && !l1.aim && !l1.up && !l1.sheet, JSON.stringify([d1, there, l1]));
  await undo();
  c.check("元に戻すで、もとの日へ", (await due("歯医者")) === "2026-10-22 16:00", await due("歯医者"));

  const own = await carry("歯医者", { ...(await row("2026-10-22")), x: 330 }), head = await carry("歯医者", await mid("#head .js-day-title"));
  c.check("もとの日・どこでもない所では灯らず、離せば元のまま", !own.aim && !head.aim && (await due("歯医者")) === "2026-10-22 16:00" && !(await look()).up, JSON.stringify([own, head]));

  const gone = await row("2026-10-20"), task = await carry("電球", gone), d2 = await due("電球"), ev = await carry("歯医者", gone), d3 = await due("歯医者");
  c.check("過ぎた日へは予定だけ（やることは、過ぎた日の行に出ないので置けない）", !task.aim && d2 === "2026-10-22" && ev.aim === "2026-10-20" && d3 === "2026-10-20 16:00", JSON.stringify([task, d2, ev, d3]));
  await undo();

  const lim = await carry("申し込み", { x: (await tile("申し込み")).x, y: (await row("2026-10-25")).y }); await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  c.check("期限の升は持ち上がらない", !lim.up && !lim.aim, JSON.stringify(lim));

  /* くり返し：範囲を訊く。閉じれば何も変えない・この回だけ＝その日の単発と飛ばす印・以降すべて＝決まりごとずれる。 */
  const rule = () => page.evaluate(() => KN.store.get().todos.filter((t) => t.title === "定例").map((t) => [t.repeat || "", t.due, t.time, (t.skipDays || []).join()].join(" ")).join("|")), r0 = await rule();
  const acts = () => page.evaluate(() => [...document.querySelectorAll(".sheet.is-open .act-label")].map((e) => e.textContent.trim()).join("|"));
  const ask = async (label) => { await page.locator(".act-label", { hasText: label }).click(); await page.waitForTimeout(700); };
  await carry("定例", await row("2026-10-24")); const asked = await acts(), quiet = await rule();
  await page.keyboard.press("Escape"); await page.waitForTimeout(500);
  c.check("くり返しを運ぶと範囲を訊き、閉じれば何も変わらない", asked === "この回のみ|この回以降すべて" && quiet === r0 && (await rule()) === r0, JSON.stringify([asked, r0, await rule()]));
  await carry("定例", await row("2026-10-24")); await ask("この回のみ"); const r1 = await rule(); await undo();
  c.check("この回のみ：その日の単発ができ、元はその回だけ飛ばす。元に戻せる", r1 === "weekly 2026-10-30 09:30 2026-10-23| 2026-10-24 09:30 " && (await rule()) === r0, JSON.stringify([r1, await rule()]));
  await carry("定例", await row("2026-10-24")); await ask("この回以降すべて"); const r2 = await rule();
  const next = await page.evaluate((S) => [...document.querySelectorAll(`${S} .wk-evs`)].filter((e) => /定例/.test(e.textContent)).map((e) => e.dataset.day).join(), S); await undo();
  c.check("この回以降すべて：来週の回も同じだけずれる。元に戻せる", r2 === "weekly 2026-10-24 09:30 " && next === "2026-10-24,2026-10-31" && (await rule()) === r0, JSON.stringify([r2, next, await rule()]));
  const rules = await page.evaluate(() => {
    const m = (t, from, to) => { const r = KN.plan.moveRule({ skipDays: [], repeatDays: [], ...t }, from, to); return r ? [r.due.slice(5), (r.repeatDays || []).join(""), r.repeatNth ? `${r.repeatNth.nth}-${r.repeatNth.weekday}` : ""].filter(Boolean).join(" ") : "null"; };
    const w = { repeat: "weekly", due: "2026-10-23" }, d2 = { ...w, repeatDays: [2, 5] };
    return { 先の回を前へ: m(w, "2026-10-30", "2026-10-29"), 今日より前になる: m(w, "2026-10-30", "2026-10-27"), 曜日の一つ: m(d2, "2026-10-27", "2026-10-28"), 次の回より前へ: m({ ...d2, due: "2026-10-27" }, "2026-10-30", "2026-10-26"),
      隔週で別の週へ: m({ ...d2, repeatWeeks: 2 }, "2026-10-23", "2026-10-26"), 毎月: m({ repeat: "monthly", due: "2026-10-22" }, "2026-10-22", "2026-10-24"), 第四木曜: m({ repeat: "monthly", due: "2026-10-22", repeatNth: { nth: 4, weekday: 4 } }, "2026-10-22", "2026-10-23"),
      月をまたぐ: m({ repeat: "monthly", due: "2026-10-30" }, "2026-11-30", "2026-12-01"), 済ませてから: m({ repeat: "after", repeatEvery: 14, due: "2026-10-22" }, "2026-10-22", "2026-10-25"), 毎日: m({ repeat: "daily", due: "2026-10-21" }, "2026-10-22", "2026-10-23"), 過ぎた日へ: m(w, "2026-10-23", "2026-10-20") };
  });
  const want = { 先の回を前へ: "10-22", 今日より前になる: "10-27", 曜日の一つ: "10-23 35", 次の回より前へ: "10-26 12", 隔週で別の週へ: "null", 毎月: "10-24", 第四木曜: "10-23 4-5", 月をまたぐ: "null", 済ませてから: "10-25", 毎日: "null", 過ぎた日へ: "null" };
  c.check("決まりのずらし方（あいだの回を消さない・言えない動かしかたは null）", JSON.stringify(rules) === JSON.stringify(want), JSON.stringify(rules));

  /* またがる予定の帯：押さえた日が指につき、着く日が全部灯る。長さはそのまま。 */
  await page.evaluate(() => KN.store.addTodo({ title: "出張", due: "2026-10-22", endDay: "2026-10-23", kind: "event" })); await page.waitForTimeout(500);
  const span = () => page.evaluate(() => { const t = KN.store.get().todos.find((x) => x.title === "出張"); return `${t.due}〜${t.endDay}`; });
  const band = await page.evaluate((S) => { const r = document.querySelector(`${S} .wk-band`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 14 }; }, S);
  await page.mouse.move(band.x, band.y); await page.mouse.down(); await page.waitForTimeout(500);
  await page.mouse.move(band.x, (await row("2026-10-25")).y, { steps: 8 }); const lit = await look(); await page.mouse.up(); await page.waitForTimeout(700);
  const s1 = await span(); await undo();
  c.check("またがる予定は長さごと動く（着く日が全部灯る）。元に戻せる", lit.aim === "2026-10-24,2026-10-25" && s1 === "2026-10-24〜2026-10-25" && (await span()) === "2026-10-22〜2026-10-23", JSON.stringify([lit, s1, await span()]));
  /* 端の送り：下の帯のすぐ上で止めると紙が送られ、来週の日の行が指の下へ来る。ゴミ箱の上では送られない。 */
  const top = () => page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop), t0 = await top(), low = await page.evaluate(() => document.getElementById("tabbar").getBoundingClientRect().top);
  const e0 = await lift("電球");
  await page.mouse.move(e0.x, low + 24, { steps: 6 }); await page.waitForTimeout(60); const bin0 = await top(); await page.waitForTimeout(300); const bin = await top();
  await page.mouse.move(e0.x, low - 6, { steps: 3 });
  await page.waitForFunction((S) => { const e = document.querySelector(`${S} .wk-card.is-aim`); return e && e.dataset.day >= "2026-10-28"; }, S, { timeout: 5000 }).catch(() => {});
  await page.mouse.move(e0.x, low - 80, { steps: 3 }); await page.waitForTimeout(120);
  const stop = await top(), aim2 = (await look()).aim; await page.waitForTimeout(200); const rest = await top();
  await page.mouse.up(); await page.waitForTimeout(700); const d6 = await due("電球"); await undo();
  c.check("紙の端で止めると送られ、来週の日へ置ける（ゴミ箱の上・端を離れたら止まる）", bin === bin0 && stop > t0 + 40 && rest === stop && aim2 > "2026-10-25" && d6 === aim2 && (await due("電球")) === "2026-10-22", JSON.stringify([t0, bin0, bin, stop, rest, aim2, d6]));
  await page.evaluate(() => { KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop = 0; }); await page.waitForTimeout(300);
  await page.evaluate(() => { if (!document.querySelector("#screen-todo .day-slide.wk")) document.querySelector('#screen-todo .seg-btn[data-face="week"]').click(); }); await page.waitForTimeout(600);

  await carry("電球", await mid('#head .cal-day[data-day="2026-10-25"]')); const d4 = await due("電球"); await undo();
  await carry("電球", await mid("#dock")); const d5 = await due("電球"); await undo();
  c.check("上の暦の日・ゴミ箱へも（どちらも元に戻せる）", d4 === "2026-10-25" && d5 === null && (await due("電球")) === "2026-10-22", JSON.stringify([d4, d5, await due("電球")]));
  c.check("（週の窓）エラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
}
