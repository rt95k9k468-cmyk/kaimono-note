/* 今日の面の物差し・段3の操作（docs/timeline-scale-design.md の §5・§6-3(a)）。
   - 手順はその場の小窓に出る（2026年10月21日）。札は動かない・下の札も押し下げない。組み直しても小窓は残る。
   - 長押しで動かす：指の高さ → 時刻（5分きざみ）を y の逆で引く。
   - 時刻が変わって並びが動いた札は、もといた場所から滑る（flipRows の translate）。
   - T1 長さを引く：札の下の端を長押しすると長さ（.is-sizing）。指の高さ → 終わりは L.minAt、5分きざみ。
     ほかの札は動かない。縮めるのは札の背に比例。離すと書き、「元に戻す」で戻る。真ん中の長押しは今までどおり運ぶ。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/tl-ops.js */
const { open, checker } = require("./lib");

const DAY = "2026-10-20";

(async () => {
  const c = checker("tl-ops");
  const { browser, page, errors } = await open({
    before: async (ctx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 20, 7, 0)); },
  });
  await page.evaluate((day) => {
    const s = KN.store;
    s.addTodo({ title: "朝のしたく", due: day, time: "09:00", minutes: 60,
                subs: ["顔", "着替え", "朝ごはん", "歯", "鞄"].map((x) => ({ title: x })) });
    s.addTodo({ title: "会議", due: day, time: "10:00", minutes: 60 });
    s.addTodo({ title: "昼ごはん", due: day, time: "12:00", minutes: 30 });
  }, DAY);
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(600);

  const box = (w) => page.evaluate((w) => {
    const li = [...document.querySelectorAll("#screen-todo .tl-list > li.tl-row")].find((x) => x.textContent.includes(w));
    if (!li) return null;
    // 一覧の頭からの位置で比べる（ひらく押しで画面が送られても揺れない）。
    const o = li.parentElement.getBoundingClientRect().top;
    const r = li.getBoundingClientRect();
    const wrap = li.querySelector(".tl-sub-wrap");
    const wr = wrap && getComputedStyle(wrap).display !== "none" ? wrap.getBoundingClientRect() : null;
    return { top: r.top - o, bottom: r.bottom - o, left: r.left, y: r.top, wrapBottom: wr ? wr.bottom - o : null, time: li.dataset.at };
  }, w);

  const a0 = await box("朝のしたく"), b0 = await box("会議");
  c.check("閉じているとき：9時の札の下端＝10時の札の頭", a0 && b0 && Math.abs(a0.bottom - b0.top) < 3, JSON.stringify([a0, b0]));

  await page.click('#screen-todo .tl-row:has-text("朝のしたく") .tl-subs-chip');
  await page.waitForTimeout(800);
  const a1 = await box("朝のしたく"), b1 = await box("会議");
  const pop1 = await page.evaluate(() => document.querySelectorAll(".note-pop.is-subs.is-open .tl-sub").length);
  c.check("ひらくと手順は小窓に出る（5件）・札の下には広げない", pop1 === 5 && a1.wrapBottom == null, JSON.stringify({ pop1, a1 }));
  c.check("札も下の札も動かない", Math.abs(a1.bottom - a0.bottom) < 1 && Math.abs(b1.top - b0.top) < 1,
    JSON.stringify([a0, a1, b0, b1]));

  // 手順を一つ済ませる → 組み直し。押し下げたままで、跳ねない。
  await page.evaluate((day) => {
    const t = KN.store.get().todos.find((x) => x.title === "朝のしたく");
    KN.store.toggleSub(t.id, t.subs[0].id, day);
  }, DAY);
  await page.waitForTimeout(80);
  const a2 = await box("朝のしたく"), b2 = await box("会議");
  const pop2 = await page.evaluate(() => !!document.querySelector(".note-pop.is-subs.is-open"));
  c.check("組み直しても小窓は残り、札は動かない", pop2 && Math.abs(b2.top - b1.top) < 1 && Math.abs(a2.bottom - a1.bottom) < 1, JSON.stringify([a2, b2, b1]));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const a2b = await box("朝のしたく");
  c.check("閉じると手順は札へ戻る（畳んだまま）・小窓は消える",
    a2b.wrapBottom == null && await page.evaluate(() => !document.querySelector(".note-pop.is-subs")
      && !!document.querySelector("#screen-todo .tl-sub-list[hidden]")), JSON.stringify(a2b));

  // 下の帯を押しても小窓は閉じる（覆いより手前の帯の上で、小窓と覆いが残っていた）。
  await page.click('#screen-todo .tl-row:has-text("朝のしたく") .tl-subs-chip');
  await page.waitForSelector(".note-pop.is-subs.is-open", { timeout: 3000 });
  await page.click('.tab[data-tab="diet"]');
  await page.waitForTimeout(500);
  c.check("下の帯を押すと手順の小窓は閉じる（覆いも残らない）",
    await page.evaluate(() => !document.querySelector(".note-pop.is-subs") && !document.querySelector(".note-pop-cover")));
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(500);

  /* 長押しで動かす。会議を、指の高さ＝11:20 あたり（ふつうの空き。5分きざみ）を通って、12:36（畳んだ空き）へ。
     畳んだ空きは 18px に何時間も入り、1px で十数分とぶので、正時に吸いつく。
     端で送らないよう、先に一覧の頭を画面の上のほうへ。 */
  await page.evaluate(() => {
    const sc = KN.app.scrollerOf(document.querySelector("#screen-todo"));
    const list = document.querySelector("#screen-todo .tl-list");
    sc.scrollTop += list.getBoundingClientRect().top - 140;
  });
  await page.waitForTimeout(100);
  const target = await page.evaluate(() => {
    const list = document.querySelector("#screen-todo .tl-list");
    const L = list.__tl, r = list.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(list).paddingTop);
    return { x: r.left + 200, y: r.top + pad + L.y(12 * 60 + 36), open: r.top + pad + L.y(11 * 60 + 21) };
  });
  const sc = await page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop);
  const g = await box("会議");
  await page.mouse.move(g.left + 60, g.y + 20);
  await page.mouse.down();
  /* 持ち上がる（KN.gesture.HOLD 380ms）まで待つ。決め打ちの 520ms は、並べて混んだ CI で時計が遅れて
     足りなかった（2026年11月8日、全部を6本ずつ並べた回）。持ち上がらなければ 2秒で落ちる。 */
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .tl-row.is-lifted"), null, { timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(140);   // 持ち上がってから動かすまでの間は前と同じ
  const lifted = await page.evaluate(() => !!document.querySelector("#screen-todo .tl-row.is-lifted"));
  c.check("長押しで持ち上がる", lifted);
  /* 指は行の途中（頭から 20px）を掴んでいる。狙いは指ではなく札の頭——持ち上げただけで時刻は進まない。 */
  const at0 = await page.evaluate(() => {
    const b = (s) => document.querySelector(s).getBoundingClientRect(), t = KN.store.get().todos.find((x) => x.title === "会議");
    const row = document.querySelector("#screen-todo .tl-row.is-lifted");
    return { label: document.querySelector(".tl-aim .tl-band-time").textContent, time: t.time, off: Math.round(b(".tl-ghost").top - row.getBoundingClientRect().top),
      x: Math.round(b(".tl-ghost .todo-mark").left - row.querySelector(".todo-mark").getBoundingClientRect().left) };
  });
  c.check("持ち上げた拍は、もとの時刻・もとの場所（札の絵が行の絵に重なる）", at0.label === at0.time && Math.abs(at0.off) <= 1 && Math.abs(at0.x) <= 1, JSON.stringify(at0));
  await page.mouse.move(target.x, target.open + 20);
  await page.waitForTimeout(60);
  const fine = await page.evaluate(() => (document.querySelector(".tl-aim .tl-band-time") || {}).textContent || "");
  c.check("狙いの札は5分きざみで、札の頭の高さの時刻（11:20）", fine === "11:20", fine);
  for (let k = 1; k <= 8; k++) {
    await page.mouse.move(target.x, g.y + 20 + (target.y - g.y) * k / 8);
    await page.waitForTimeout(30);
  }
  const label = await page.evaluate(() => (document.querySelector(".tl-aim .tl-band-time") || {}).textContent || "");
  const sc2 = await page.evaluate(() => KN.app.scrollerOf(document.querySelector("#screen-todo")).scrollTop);
  c.check("畳んだ空きでは正時に吸いつく（13:00）", sc === sc2 && label === "13:00", `${label} scroll ${sc}→${sc2}`);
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
  c.check("離すと、狙いの時刻に置く", moved === "13:00", String(moved));
  const flips = await page.evaluate(() => window.__flip);
  c.check("置き直した札は、手を離した所から滑る（flipRows の __from）", flips.length > 0, JSON.stringify(flips));
  const land = await page.evaluate(() => [window.__from, window.__held, document.querySelectorAll(".tl-ghost").length]);
  c.check("離した高さから収まり、影は残らない", land[0] != null && Math.abs(land[0] - land[1]) < 2 && land[2] === 0, JSON.stringify(land));

  const a3 = await box("朝のしたく");
  c.check("札は時間どおりの高さのまま（1時間＝72px）", Math.abs((a3.bottom - a3.top) - (a0.bottom - a0.top)) < 2, JSON.stringify([a0, a3]));

  /* ---- T1 長さを引く：昼ごはん（12:00・30分）の下の端。前の置き直しの滑りが収まってから測る ---- */
  await page.waitForTimeout(900);
  const L0 = await page.evaluate(() => {
    const list = document.querySelector("#screen-todo .tl-list");
    return { y13: list.__tl.y(13 * 60) + parseFloat(getComputedStyle(list).paddingTop) };   // box() と同じ一覧の頭から
  });
  const lunch = await box("昼ごはん"), kaigi0 = await box("会議");
  const gy = lunch.y + (lunch.bottom - lunch.top) - 6;
  await page.mouse.move(lunch.left + 80, gy);
  await page.mouse.down();
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .tl-row.is-sizing"), null, { timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(140);
  c.check("T1：下の端の長押しは長さを引く（運ばない・影も出ない）", await page.evaluate(() =>
    !!document.querySelector("#screen-todo .tl-row.is-sizing") && !document.querySelector(".tl-ghost, .tl-row.is-lifted")));
  const dy = L0.y13 - (lunch.bottom - 0);   // 札の下端 → 13:00 の高さ
  for (let k = 1; k <= 8; k++) { await page.mouse.move(lunch.left + 80, gy + dy * k / 8); await page.waitForTimeout(30); }
  const sz = await page.evaluate(() => (document.querySelector(".tl-aim .tl-band-time") || {}).textContent || "");
  const kaigi1 = await box("会議");
  c.check("T1：札の字は長さ（終わり 13:00 → 1時間）", sz === "1時間", sz);
  const at = await page.evaluate(() => {   // 長い字（1時間30分）でも
    const l = document.querySelector(".tl-aim .tl-band-time"), was = l.innerHTML; l.innerHTML = "1時間<wbr>30分";
    const o = [l.getBoundingClientRect().right, document.querySelector("#screen-todo .tl-row.is-sizing .tl-body").getBoundingClientRect().left].map(Math.round);
    l.innerHTML = was; return o;
  });
  c.check("T1：長さの字は時刻の列の中（引いている用事の題を隠さない）", at[0] <= at[1], JSON.stringify(at));
  c.check("T1：引いているあいだ、ほかの札は動かない", Math.abs(kaigi1.top - kaigi0.top) < 0.5, JSON.stringify([kaigi0, kaigi1]));
  await page.mouse.up();
  await page.waitForTimeout(400);
  const lm = () => page.evaluate(() => KN.store.get().todos.find((x) => x.title === "昼ごはん"));
  const l1 = await lm();
  c.check("T1：離すと長さを書く（時刻はそのまま）", l1.minutes === 60 && l1.time === "12:00", JSON.stringify([l1.minutes, l1.time]));
  await page.click(".toast button");
  await page.waitForTimeout(300);
  c.check("T1：元に戻すで 30分へ", (await lm()).minutes === 30);
  // 縮める：下の端を札の頭近くまで上げると、背に比例して 5分（下限）
  const lunch2 = await box("昼ごはん");
  const gy2 = lunch2.y + (lunch2.bottom - lunch2.top) - 6;
  await page.mouse.move(lunch2.left + 80, gy2);
  await page.mouse.down();
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .tl-row.is-sizing"), null, { timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(140);
  for (let k = 1; k <= 6; k++) { await page.mouse.move(lunch2.left + 80, gy2 - (lunch2.bottom - lunch2.top) * 0.75 * k / 6); await page.waitForTimeout(30); }
  const sh = await page.evaluate(() => (document.querySelector(".tl-aim .tl-band-time") || {}).textContent || "");
  await page.mouse.up();
  await page.waitForTimeout(400);
  const l2 = await lm();
  c.check("T1：縮めるのは札の背に比例・5分きざみ", /分$/.test(sh) && l2.minutes < 30 && l2.minutes % 5 === 0 && l2.minutes >= 5,
    `${sh} ${l2.minutes}`);

  /* ---- 先の日の時間割で、くり返しを時刻へ運ぶ：範囲を訊く（この回だけ／以後すべて）。やる日は動かさない
     （道の decideOnRoad と同じ。動かすと、あいだの回が消える）。「元に戻す」は写しを消して元へ。 ---- */
  await page.waitForTimeout(900);
  await page.evaluate((day) => {
    KN.store.addTodo({ title: "水やり", due: day, time: "08:00", minutes: 30, repeat: "daily" });
    KN.screens.todo.goDay("2026-10-22");
  }, DAY);
  await page.waitForTimeout(700);
  const w0 = await box("水やり");
  const wy = await page.evaluate(() => {
    const list = document.querySelector("#screen-todo .tl-list");
    return list.getBoundingClientRect().top + parseFloat(getComputedStyle(list).paddingTop) + list.__tl.y(8 * 60 + 46);
  });
  await page.mouse.move(w0.left + 60, w0.y + 12);
  await page.mouse.down();
  await page.waitForFunction(() => !!document.querySelector("#screen-todo .tl-row.is-lifted"), null, { timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(140);
  for (let k = 1; k <= 8; k++) { await page.mouse.move(w0.left + 60, w0.y + 12 + (wy - w0.y) * k / 8); await page.waitForTimeout(30); }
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
  c.check("この回だけ：その日だけ 9:00 の単発（畳んだ空きは正時）、元は 8:00 のまま", w1.due === DAY && w1.time === "08:00" && w1.skip === "2026-10-22" && w1.one === "2026-10-22 09:00", JSON.stringify(w1));
  await page.click(".toast button");
  await page.waitForTimeout(300);
  const w2 = await wm();
  c.check("元に戻すで写しが消え、元は飛ばさない", w2.due === DAY && w2.time === "08:00" && w2.skip === "" && w2.one === null, JSON.stringify(w2));
  /* 時間割の外（下の一覧の上）で離しても、時刻は付かない。前は、線も見えないまま一日の終わり（23:00）に入った。 */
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
  c.check("時間割の外で離すと元へ戻る（時刻は付かない）", !seen && hon[0] === null && hon[1] === null, JSON.stringify([out, seen, hon]));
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

  c.check("ページのエラーなし", errors.length === 0, errors.join("\n"));
  await browser.close();
  c.done();
})();
