/* からだの形（docs/redesign.md 6節・docs/health.md）：一日の計測表。

   - 上から 体重（特大の数と、右の端まで抜ける線）→ 四つの数 → 食事（計と枠の帯、四つの行）→ 推移。区画の帯・輪・カード（角・地の色・影）は無い
   - 表の頭（四つの数・食事の行）は墨の罫 1px、左の端は体重の数とそろう
   - 四つの数：歩数・総消費・睡眠・飲酒。名前はどれも同じ灰の墨（色で種類を言わない）、値は太く、段からはみ出さない、
     下に7日ぶんの棒（その日だけ塗り、前の六日は薄い）
   - 体重は画面でいちばん大きな数と「7日平均・傾き」、食事は合計と入れた枠の濃さの帯。押すとそれぞれの紙
   - 食事の行は 44px から（書いた枠は二行で約 52px）、絵は左の列（52px）。行の頭の罫が、計の帯の自分のぶんと同じ色・同じ長さに太る。AI推計のひと言と二つのボタンは行の底
   - 「飲みたくなった」・週の一行は画面に無い（お酒の紙の中）。目標の点線と下の札は同じ刷り色
   - 「お酒を足すと」・F と C の数・熱量比は出さない。食事の底はたんぱく質（g と目安の%の棒）。帯の濃さは互いに違い、
     行の頭の棒（行の無いものは帯の真下の点）と同じ。絵文字なし
   - iPad 縦（820px）は二段：左に体重と食事、右に四つの数と推移。体重の下は詰まる（隣の推移に引っぱられない）
   - 広い幅（1440px＝中身 1184px）は三段：体重と四つの数｜食事｜推移

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/diet-panes.js */
const { open, checker } = require("./lib");

(async () => {
  const t = checker("diet-panes");
  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 10, 11, 21, 0)); },
  });

  await page.evaluate(() => {
    const S = KN.store, U = KN.util;
    const today = U.todayKey(), ago = (n) => U.shiftDay(today, -n);
    for (let i = 20; i >= 0; i--) S.addWeight({ day: ago(i), kg: 68 - i * 0.05 + (i % 3) * 0.2 });
    for (let i = 6; i >= 0; i--) {
      S.setHealth(ago(i), "steps", 12000 + i * 900);   // 五桁の歩数でも札からはみ出さない
      S.setHealth(ago(i), "activeEnergy", 500);
      S.setHealth(ago(i), "restingEnergy", 1500);
      S.setHealth(ago(i), "sleep", 380);
    }
    S.setGoal({ targetKg: 67.2 });
    S.addDrink({ day: today, time: "19:00", kind: "beer", name: "ビール", ml: 350, count: 1, abv: 5, volumeMl: 350, alcoholG: 14, kcal: 140 });
    S.setSlotMemo(today, "breakfast", "パン");
    S.addMeal({ day: today, time: "07:30", slot: "breakfast", items: [{ name: "パン", kcal: 400, p: 15 }] });
    S.addMeal({ day: today, time: "12:00", slot: "memo", memo: "試験", items: [{ name: "試験" }],
      ai: { kcal: 1800, p: 90, f: 70, c: 190, fiber: 12, raw: "r", analysis: "試験の分析の文" } });
    KN.app.showScreen("diet");
  });
  await page.waitForTimeout(700);
  /* 食事の帯の伸び（stack-grow）の途中で長さを測ると、棒と 4px より離れて揺れる。終わるまで待つ。 */
  await page.waitForFunction(() => document.getAnimations().every((a) => a.animationName !== "stack-grow" || a.playState === "finished"));

  const read = () => page.evaluate(() => {
    const day = document.querySelector("#screen-diet .js-day-card");
    const box = (e) => {
      if (!e) return null;
      const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
      return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width),
               h: Math.round(b.height), radius: parseFloat(cs.borderTopLeftRadius), bg: cs.backgroundColor };
    };
    const rgb = (c) => {
      const x = document.createElement("canvas").getContext("2d");
      x.fillStyle = c; x.fillRect(0, 0, 1, 1);
      const [r, g, b] = x.getImageData(0, 0, 1, 1).data;
      return { r, g, b };
    };
    const q = (s) => day.querySelector(s);
    const memo = q(".diet-memo");
    const col = (n) => { const e = document.createElement("i"); e.style.color = `var(${n})`; day.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
    return {
      seg: !!document.querySelector("#screen-diet .diet-panes, #screen-diet .js-pane"),
      ring: !!document.querySelector("#screen-diet .diet-ring"),
      body: box(q(".hl-body")), kg: box(q(".hl-hero.is-kg")), kcal: box(q(".hl-hero.is-kcal")),
      list: box(q(".hl-list")), meals: box(q(".hl-meals")), urge: box(q(".hl-urge")), wk: box(q(".hl-drink-week")), chart: box(q(".hl-chart")),
      sheetBg: getComputedStyle(day.closest(".tl-sheet")).backgroundColor,
      mets: [...day.querySelectorAll(".hl-met")].map((m) => {
        const v = m.querySelector(".hl-met-v"), bars = [...m.querySelectorAll(".hl-bars i")];
        return { type: m.dataset.type, ink: getComputedStyle(m.querySelector(".hl-met-h")).color,
                 fs: parseFloat(getComputedStyle(v).fontSize), fw: getComputedStyle(v).fontWeight, over: v.scrollWidth - v.clientWidth,
                 bars: bars.length, now: bars.length ? getComputedStyle(bars[6]).backgroundColor : "",
                 past: [...new Set(bars.slice(0, 6).filter((b) => !b.classList.contains("is-none")).map((b) => getComputedStyle(b).backgroundColor))] };
      }),
      kgFs: parseFloat(getComputedStyle(q(".hl-hero.is-kg .hl-hero-v")).fontSize),
      kgText: q(".hl-hero.is-kg").textContent.replace(/\s+/g, " "),
      stack: [...day.querySelectorAll(".hl-hero.is-kcal .hl-stack-fill > i")].map((i) => i.className),
      stackInk: [...day.querySelectorAll(".hl-hero.is-kcal .hl-stack-fill > i")].map((i) => getComputedStyle(i).backgroundColor),
      /* 帯の凡例は、食事の行の頭の棒（行の無いお酒・区分なしだけ、帯の真下の点）。 */
      keyInk: [...[...day.querySelectorAll(".diet-slot-view.is-k")].map((i) => getComputedStyle(i, "::before").backgroundColor),
        ...[...day.querySelectorAll(".hl-hero.is-kcal .hl-key .chip-dot")].map((i) => getComputedStyle(i).backgroundColor)],
      keyW: [[...day.querySelectorAll(".hl-hero.is-kcal .hl-stack-fill > i")].map((i) => i.getBoundingClientRect().width),
        [...day.querySelectorAll(".diet-slot-view.is-k")].map((i) => parseFloat(getComputedStyle(i, "::before").width))],
      prot: (q(".hl-hero.is-kcal .hl-prot") || { textContent: "" }).textContent.replace(/\s+/g, ""),
      protW: q(".hl-prot-bar i") ? q(".hl-prot-bar i").getBoundingClientRect().width : 0,
      rows: [...day.querySelectorAll(".diet-slot-view")].map((r) => ({ h: Math.round(r.getBoundingClientRect().height), on: !!r.querySelector(".diet-slot-text"),
        tile: Math.round(r.querySelector(".diet-slot-ico").getBoundingClientRect().width) })),
      urgeBg: q(".js-urge") ? rgb(getComputedStyle(q(".js-urge")).backgroundColor) : null,
      goalDash: q(".diet-goal-line") ? getComputedStyle(q(".diet-goal-line")).strokeDasharray : "",
      ink: col("--c-ink"), fill: col("--c-primary-fill"), soft: col("--c-ink-3"), text: col("--c-text"),
      ruled: [q(".hl-mets"), q(".hl-list")].map((e) => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return [cs.borderTopWidth, cs.borderTopColor, Math.round(r.left)]; }),
      numL: Math.round(q(".hl-hero.is-kg .hl-hero-v").getBoundingClientRect().left),
      goalInk: q(".hl-goal") ? getComputedStyle(q(".hl-goal")).color : "",
      aiInk: q(".diet-goal-line") ? getComputedStyle(q(".diet-goal-line")).stroke : "",
      chartW: (q(".diet-chart") || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width,
      chartInner: q(".hl-chart").clientWidth,
      noteIn: !!(memo && memo.querySelector(".js-ai-paste") && memo.closest(".hl-list")),
      aiOpen: !q(".hl-meals .hl-list .js-ai-open"),
      words: day.textContent,
    };
  });

  /* ---- 電話（390px） ---- */
  const r = await read();
  t.check("区画の帯も輪も無い", !r.seg && !r.ring);
  t.check("上から 体重 → 四つの数 → 食事の計 → 食事の行 → 推移",
    r.kg.b <= r.body.t + 1 && r.body.b <= r.kcal.t + 1 && r.kcal.b <= r.meals.t + 1 && r.meals.b <= r.chart.t + 1,
    JSON.stringify([r.kg, r.body, r.kcal, r.meals, r.chart].map((x) => x && [x.l, x.t, x.r, x.b])));
  t.check("カードにしない（角・地の色なし）。表の頭は墨の罫で、左は体重の数とそろう", [r.kg, r.kcal, r.list, r.chart].every((x) => x.radius === 0 && x.bg === "rgba(0, 0, 0, 0)")
    && r.ruled.every((x) => x[0] === "1px" && x[1] === r.text && x[2] === r.numL), JSON.stringify([[r.kg, r.kcal, r.list, r.chart].map((x) => [x.radius, x.bg]), r.ruled, r.numL]));
  t.check("四つの数：歩数・総消費・睡眠・飲酒、名前はどれも同じ灰の墨", r.mets.map((m) => m.type).join() === "steps,burned,sleep,drink"
    && new Set(r.mets.map((m) => m.ink)).size === 1, JSON.stringify(r.mets.map((m) => [m.type, m.ink])));
  t.check("値は太い字（17px 以上）で段からはみ出さない（五桁の歩数も）",
    r.mets.every((m) => m.fs >= 17 && Number(m.fw) >= 700 && m.over <= 1), JSON.stringify(r.mets.map((m) => [m.fs, m.fw, m.over])));
  t.check("7日ぶんの棒：その日だけ塗り、前の日は薄い",
    r.mets.every((m) => m.bars === 7 && m.now === r.fill && m.past.every((o) => o === r.soft)), JSON.stringify(r.mets.map((m) => [m.bars, m.now, m.past])));
  t.check("体重は画面でいちばん大きな数（60px 以上）と「7日平均・傾き」", r.kgFs >= 60 && r.mets.every((m) => m.fs < r.kgFs / 2) && /7日平均 \d+\.\d・[+−-]?\d+\.\d \/週/.test(r.kgText), `${r.kgFs} ${r.kgText}`);
  t.check("食事の計の下に、入れた枠の濃さの帯", r.stack.length >= 1 && r.stack.every((c) => /is-(breakfast|lunch|dinner|snack|other|drink)/.test(c)), JSON.stringify(r.stack));
  t.check("帯の濃さは互いに違い、行の頭の棒（行の無いものは帯の真下の点）と同じ色・同じ数・同じ長さ", r.stackInk.length >= 2 && new Set(r.stackInk).size === r.stackInk.length
    && JSON.stringify(r.keyInk) === JSON.stringify(r.stackInk) && r.keyW[1].length >= 1 && r.keyW[1].every((w, i) => Math.abs(w - r.keyW[0][i]) <= 4), JSON.stringify([r.stackInk, r.keyInk, r.keyW]));
  t.check("底にたんぱく質の量と目安の割合（棒つき）", /^たんぱく質\d+g\d+%$/.test(r.prot) && r.protW > 0, `${r.prot} ${r.protW}`);
  t.check("食事の行は、書いた枠が 54px まで・空の枠が 44〜46px・絵は左の列（52px）", r.rows.length === 4 && r.rows.some((x) => x.on)
    && r.rows.every((x) => (x.on ? x.h >= 48 && x.h <= 54 : x.h >= 44 && x.h <= 46) && x.tile === 52), JSON.stringify(r.rows));
  t.check("画面に「飲みたくなった」・週の一行は無い（お酒の紙の中）", r.urgeBg === null && !r.urge && !r.wk, JSON.stringify([r.urge, r.wk]));
  t.check("目標の点線と下の札は同じ刷り色", r.goalDash && r.goalDash !== "none" && r.aiInk === r.ink && r.goalInk === r.ink, `${r.goalDash} ${r.goalInk} ${r.aiInk}`);
  t.check("グラフは段の幅いっぱい（左右の余白 20px だけ）", r.chartW >= r.chartInner - 41, `${r.chartW} / ${r.chartInner}`);
  t.check("AI推計のひと言と二つのボタンは食事の行の底、「AI推計」の札は無い", r.noteIn && r.aiOpen);
  t.check("お酒を足した合計・PFC・熱量比は出さない", !/お酒を足すと|熱量比|エネルギー比|繊維/.test(r.words) && !r.words.includes("diet-pfc"));
  t.check("評価の言葉・絵文字なし", !/\p{Extended_Pictographic}/u.test(r.words));
  /* 点検19：食事の欄の名は画面と「食事を書く」の紙で同じ（前は 朝食／朝）。 */
  const names = await page.evaluate(async () => {
    const on = [...document.querySelectorAll("#screen-diet .diet-slot-view .diet-slot-name")].map((e) => e.textContent.trim());
    KN.screens.diet.openMealMemoSheet(KN.util.todayKey());
    await new Promise((res) => setTimeout(res, 700));
    const sh = [...document.querySelectorAll(".sheet.is-open .diet-slot-name")].map((e) => e.textContent.trim());
    document.querySelectorAll(".sheet.is-open .js-close").forEach((b) => b.click());
    await new Promise((res) => setTimeout(res, 500));
    return { on, sh };
  });
  /* 点検25：特大の字でも、体重と食事の札の数と単位は札の中に収まる。 */
  const xl = await page.evaluate(async () => {
    const d = KN.util.todayKey();
    const add = KN.store.addMeal({ day: d, time: "12:30", slot: "lunch", items: [{ name: "試しの大盛り", kcal: 1090, slot: "lunch" }] });
    KN.app.applyTextSize("xl");
    await new Promise((res) => setTimeout(res, 500));
    const over = [...document.querySelectorAll("#screen-diet .hl-hero .hl-hero-v > *")].map((e) => {
      const p = e.closest(".hl-hero").getBoundingClientRect(); return Math.round(e.getBoundingClientRect().right - (p.right - 1)); }).filter((d) => d > 0);
    KN.app.applyTextSize("std");
    const k = document.querySelector("#screen-diet .hl-hero.is-kcal .hl-hero-v b").textContent;
    KN.store.update((st) => { st.diet.meals = st.diet.meals.filter((m) => m.id !== (add && add.id)); });
    await new Promise((res) => setTimeout(res, 300));
    return k.replace(/\D/g, "").length >= 4 ? over : ["3桁", k];
  });
  t.check("点検25：特大の字でも札の数と単位ははみ出さない", !xl.length, JSON.stringify(xl));
  t.check("点検19：食事の名は画面と紙で同じ（朝食・昼食・夕食・間食）", names.on.length === 4 && JSON.stringify(names.on) === JSON.stringify(names.sh), JSON.stringify(names));

  /* ---- 歩数・総消費・睡眠の札は、それぞれの紙（2026年11月29日）。睡眠は区間から一晩の流れ ---- */
  const imp = await page.evaluate(() => {
    const S = KN.store, d = KN.util.todayKey();
    S.setHealth(d, "heartRate", 62);
    const seg = [["コア", "2026/11/10 23:30", "2026/11/11 0:30"], ["深い", "2026/11/11 0:30", "2026/11/11 1:30"],
      ["コア", "2026/11/11 1:30", "2026/11/11 3:00"], ["レム", "2026/11/11 3:00", "2026/11/11 3:40"],
      ["覚醒", "2026/11/11 3:40", "2026/11/11 3:50"], ["コア", "2026/11/11 3:50", "2026/11/11 5:30"], ["レム", "2026/11/11 5:30", "2026/11/11 6:30"]];
    const res = KN.healthSync.importText(seg.map(([v, s, e]) => JSON.stringify({ duration: "1:00", value: v, start: s, end: e })).join("\n"));
    const st = S.dayLog(d).sleepStages;
    const fr = KN.sleepStages.flowRuns(st.flow);
    return { ok: res.ok || res.kept > 0, flow: st.flow, total: fr && fr.total, inBed: st.inBedMin, runs: fr && fr.runs.length,
      bad: KN.sleepStages.flowRuns("C1k<b>"), old: KN.sleepStages.flowRuns(undefined) };
  });
  t.check("睡眠の区間：一晩の流れの字を持ち、戻すと7つ・合計はベッドにいた時間", imp.ok && typeof imp.flow === "string" && imp.flow.length < 40
    && imp.runs === 7 && imp.total === imp.inBed && imp.bad === null && imp.old === null, JSON.stringify(imp));
  const sheetOf = (type) => page.evaluate(async (type) => {
    document.querySelector(`#screen-diet .hl-met[data-type="${type}"]`).click();
    await new Promise((res) => setTimeout(res, 700));
    const sh = document.querySelector(".sheet.is-open");
    const lanes = [...sh.querySelectorAll(".bd-lane")].map((l) => ({ k: l.dataset.k, n: l.querySelectorAll(".bd-track i").length,
      a: (() => { const i = l.querySelector(".bd-track i"), tr = l.querySelector(".bd-track");
        return i ? Math.round((i.getBoundingClientRect().left - tr.getBoundingClientRect().left) / tr.getBoundingClientRect().width * 100) : -1; })() }));
    const out = { title: sh.querySelector(".hero-title").textContent.trim(), big: (sh.querySelector(".bd-big b") || {}).textContent || "",
      lanes, flow: !!sh.querySelector(".bd-lanes.is-flow"), axis: (sh.querySelector(".bd-axis") || {}).textContent || "",
      kv: [...sh.querySelectorAll(".bd-kv")].map((k) => k.textContent.replace(/\s+/g, "")), work: !!sh.querySelector(".js-wadd"),
      edits: [...sh.querySelectorAll(".js-v")].map((i) => i.dataset.type), editHidden: sh.querySelector(".js-edit").hidden,
      emoji: /\p{Extended_Pictographic}/u.test(sh.textContent) };
    sh.querySelector(".js-more").click();
    out.opened = !sh.querySelector(".js-edit").hidden && document.activeElement === sh.querySelector(".js-v");
    sh.querySelectorAll(".js-close").forEach((b) => b.click());
    await new Promise((res) => setTimeout(res, 500));
    return out;
  }, type);
  const sl = await sheetOf("sleep");
  t.check("睡眠の紙：題・時間・四つの型の行が時刻の帯（深いは寝て1時間後から）・寝た〜起きた",
    sl.title === "睡眠" && /^\d+:\d\d$/.test(sl.big) && sl.flow && sl.lanes.map((l) => l.k).join() === "awake,rem,core,deep"
    && sl.lanes.map((l) => l.n).join() === "1,2,3,1" && Math.abs(sl.lanes[3].a - 14) <= 1 && /23:30.*06:30/.test(sl.axis), JSON.stringify(sl));
  t.check("睡眠の紙：直す欄は畳み（睡眠だけ）、開くと欄へ・絵文字なし", sl.editHidden && sl.edits.join() === "sleep" && sl.opened && !sl.emoji, JSON.stringify(sl));
  const stp = await sheetOf("steps");
  t.check("歩数の紙：題・歩数・ワークアウト、直す欄は歩数と距離", stp.title === "歩数" && stp.big.replace(/\D/g, "") === "12000" && stp.work
    && stp.edits.join() === "steps,distance" && stp.editHidden && stp.opened, JSON.stringify(stp));
  const brn = await sheetOf("burned");
  t.check("総消費の紙：題・合計・安静時とアクティブの帯・心拍数、直す欄は三つ", brn.title === "総消費" && brn.big.replace(/\D/g, "") === "2000"
    && brn.lanes.map((l) => l.k).join() === "resting,active" && brn.kv.some((k) => /心拍数62bpm/.test(k)) && !brn.work
    && brn.edits.join() === "activeEnergy,restingEnergy,heartRate" && brn.opened, JSON.stringify(brn));

  /* ---- iPad 縦（820px）：二段 ---- */
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.waitForTimeout(500);
  const m = await read();
  t.check("iPad 縦：左に体重と食事、右に四つの数と推移", m.kg.r <= m.body.l + 1 && Math.abs(m.body.t - m.kg.t) <= 2 && m.chart.t >= m.body.b - 1 && m.chart.l === m.body.l
    && m.kcal.l === m.kg.l && m.meals.l === m.kg.l && m.meals.t >= m.kcal.b - 1 && m.meals.r <= m.chart.l + 1, JSON.stringify([m.kg, m.body, m.kcal, m.meals, m.chart].map((x) => [x.l, x.t, x.r, x.b])));
  t.check("iPad 縦：体重の下はすぐ食事（推移の背に引っぱられない）", m.kcal.t - Math.max(m.kg.b, m.body.b) <= 24 && m.meals.t - m.kcal.b <= 2,
    `${m.kg.b} → ${m.kcal.t}（推移 ${m.chart.b}）`);
  t.check("iPad 縦：四つの数は一段（横に）", new Set(m.mets.map((x) => x.type)).size === 4 && m.mets.every((x) => x.over <= 1));

  /* ---- 広い幅（1440px）：三段 ---- */
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);
  const w = await read();
  t.check("広い幅：体重と四つの数は左に縦、食事は真ん中、推移は右", w.kg.l === w.body.l && w.body.t >= w.kg.b - 1
    && w.kg.r <= w.kcal.l + 1 && w.meals.l === w.kcal.l && w.meals.r <= w.chart.l + 1 && Math.abs(w.kcal.t - w.kg.t) <= 2 && Math.abs(w.chart.t - w.kg.t) <= 2,
    JSON.stringify([w.kg, w.body, w.kcal, w.meals, w.chart].map((x) => [x.l, x.t, x.r, x.b])));

  t.check("ページのエラーなし", !errors.length, errors.join("\n"));
  await browser.close();
  t.done();
})();
