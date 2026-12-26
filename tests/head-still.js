/* 上の帯と暦は、全タブで一つ（docs/shared-header.md の段2・段3、2026年9月27日）。

   時計を 2026年9月15日(火) 10:00 に止めて開く。
   - タブを移っているあいだ、帯・題・暦・曜日の行・日のマスの位置と大きさを
     **毎フレーム**測り、動いた量が 0px であること（週・月の両方）。
     入ってくる画面のほうは本当に流れていること（流れていなければ試験にならない）。
     下の帯のボタンは CDP の本物のタッチで押す。
   - 暦の下に取っ手は無い（docs/shared-header.md の頭）。題を本物のタッチで押すと帯の暦が月へ開き（帯の題は
     動かない）、紙の上端は帯（盆）の下端に来る。月のまま daily へ移っても帯は動かない。
     **紙は引かない**：紙の本体を上端で下へ引いても、指を取らず（端の跳ね返りは iPhone に任せる）、暦の段は変わらない。
   - 暦のマスの印はタブごと（ダイエットの飲酒の帯が daily・やることに出ない）。
     席を移るときは印だけ重ねて替わる（出ていく印の写しが同じ位置で薄れ、
     入ってきた印が浮かぶ。写しは `.cal` の外・押せない）。買うものの暦には
     その日に買ったものの丸（三つまで・同じ品物は一つ）（段4）。
   - 虫めがねは共通・窓はタブ側（暦の下）に開き、開いても帯は動かない。
   - 題を押したときの応えはタブごと（やること：週⇄月、daily：月を選ぶ小窓）。
   - 設定は帯ごと押しのける（deck が動き、設定の一枚が帯の上に重なる）。
   - 買うもの・価格は social の札（docs/shopping.md「social の札」）：予定・リスト・買うもの・価格 のどのあいだも、
     帯も上の札の一行も 0px・流れない。入ったときは暦なし・今日で、題を押すと買ったものの月の暦、もう一度で閉じる
     （全席の段 calPrefs には書かない）。日はこの二画面の中だけ（daily の日は動かない・出て戻れば今日）。
     価格の札は貼りつき、いちばん下の行まで送れる。紙の空白を横に払うと日が動く。
     social の席をもう一度押すと 予定 へ、よその席から social を押すと最後に居た札へ。
   - 題は一段ずつ（暦なし → 週 → 月 → 週。やること・からだ）。 */
const { open, checker } = require("./lib");

(async () => {
  const c = checker("head-still");
  const { browser, ctx, page, errors } = await open({
    before: async (cx, pg) => { await pg.clock.setFixedTime(new Date(2026, 8, 15, 10, 0)); },
  });
  const cdp = await ctx.newCDPSession(page);
  const pts = (x, y) => [{ x, y, radiusX: 12, radiusY: 12, force: 1 }];
  const tapAt = async (x, y) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(x, y) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const center = (sel) => page.$eval(sel, (e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const tapSel = async (sel) => { const p = await center(sel); await tapAt(p.x, p.y); };

  const go = async (id) => { await page.evaluate((i) => KN.app.showScreen(i), id); await page.waitForTimeout(700); };
  const owner = () => page.evaluate(() => KN.head.TABS.find((t) => KN.head.mine(t)) || null);

  /* 毎フレームの記録。帯の中のものは位置と大きさの四つ、流れている画面は
     transform の横ずれ。 */
  const startRec = () => page.evaluate(() => {
    const box = (s) => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    };
    const tx = (e) => (e ? new DOMMatrix(getComputedStyle(e).transform).m41 : 0);
    window.__rec = [];
    window.__on = true;
    const loop = () => {
      if (!window.__on) return;
      window.__rec.push({
        head: box("#head"), bar: box("#head .topbar"), title: box("#head .js-day-title"),
        cal: box("#head .cal"), wds: box("#head .cal-wds"), grid: box("#head .cal-clip"),
        slide: Math.max(...[...document.querySelectorAll(".panes > .screen")].map((s) => Math.abs(tx(s)))),
        deck: tx(document.getElementById("deck")),
        face: Math.abs(tx(document.getElementById("screen-prices"))),
      });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const stopRec = () => page.evaluate(() => { window.__on = false; return window.__rec; });
  /** 記録の中で、帯の中のものが最初のフレームから動いた最大量（px）。 */
  const drift = (rec, keys = ["head", "bar", "title", "cal", "wds", "grid"]) => {
    let worst = 0, what = "";
    const f0 = rec[0];
    rec.forEach((f, i) => keys.forEach((k) => {
      if (!f0[k] || !f[k]) { if (f0[k] !== f[k]) { worst = Infinity; what = `${k} が frame ${i} で消えた`; } return; }
      f[k].forEach((v, j) => {
        const d = Math.abs(v - f0[k][j]);
        if (d > worst) { worst = d; what = `${k}[${j}] frame ${i}: ${f0[k][j]} → ${v}`; }
      });
    }));
    return { worst, what };
  };

  /* 用事を一件。やることが空の日は紙が「ありません」の一枚になり、掴み手が
     暦に結ばれない（前からの作り）ので、時間割の紙を出しておく。 */
  await page.evaluate(() => {
    KN.store.addTodo({ title: "試験の用事", due: KN.util.todayKey(), time: "11:00" });
    KN.store.addTodo({ title: "あしたの用事", due: KN.util.shiftDay(KN.util.todayKey(), 1), time: "11:00" });   // 暦の札は先の日だけ
    /* 買うものに三件、価格に二十品（価格の地が送れる長さ）。 */
    for (let i = 0; i < 20; i++) {
      const p = KN.store.addProduct({ name: `試験の品${i + 1}` });
      if (i < 3) KN.store.addItem(p.id);
    }
    KN.store.setCalPref(null, { shown: true, open: false });
  });
  await go("todo");

  /* ---- タブを移っても、帯と暦は 1px も動かない（週・月） ---- */
  const hops = [["todo", "diet"], ["diet", "todo"]];
  for (const open of [false, true]) {
    await page.evaluate((o) => KN.store.setCalPref(null, { shown: true, open: o }), open);
    await page.waitForTimeout(500);
    const mode = open ? "月" : "週";
    for (const [a, b] of hops) {
      if ((await owner()) !== a) await go(a);
      await startRec();
      await page.waitForTimeout(60);
      await tapSel(`.tab[data-tab="${b}"]`);
      await page.waitForTimeout(650);
      const rec = await stopRec();
      const d = drift(rec);
      const slid = Math.max(...rec.map((f) => f.slide));
      c.check(`${mode}：${a} → ${b} で帯と暦が動かない（${rec.length}フレーム）`,
        d.worst === 0 && rec.length > 10 && (await owner()) === b, `${d.worst}px ${d.what}`);
      c.check(`${mode}：${a} → ${b} で紙の画面は流れている`, slid > 50, `最大 ${slid}px`);
    }
  }
  await page.evaluate(() => KN.store.setCalPref(null, { shown: true, open: false }));
  await page.waitForTimeout(500);

  /* ---- 取っ手は無い。題を本物のタッチで押す → 帯の暦が月へ。題は動かない ---- */
  await go("todo");
  c.check("紙に掴み手は無く、帯にも取っ手は無い", await page.evaluate(() =>
    !document.querySelector(".tl-grip, .cal-grip")));
  await startRec();
  await tapSel("#head .js-day-title");
  await page.waitForTimeout(700);
  const pull = await stopRec();
  const pd = drift(pull, ["bar", "title"]);
  c.check("題を押すと暦が月へ（本物のタッチ）",
    await page.evaluate(() => KN.store.calPrefs("todo").open === true));
  c.check("開くあいだ、帯の題は動かない", pd.worst === 0, `${pd.worst}px ${pd.what}`);
  const calTopMoved = Math.max(...pull.map((f) => Math.abs(f.cal[1] - pull[0].cal[1])));
  c.check("開くあいだ、暦の上端は動かない", calTopMoved === 0, `${calTopMoved}px`);
  const seam = await page.evaluate(() => {
    const head = document.getElementById("head").getBoundingClientRect();
    const sheet = document.querySelector(".panes > .screen.is-active .tl-sheet").getBoundingClientRect();
    return Math.abs(sheet.top - head.bottom);
  });
  c.check("紙の上端が帯（盆）の下端に来る（±1px）", seam <= 1, `${seam}px`);
  // 月のまま health へ：帯は動かない（月の暦の厚みがタブで違わない）。
  await startRec();
  await page.waitForTimeout(60);
  await tapSel('.tab[data-tab="diet"]');
  await page.waitForTimeout(650);
  const md = drift(await stopRec());
  c.check("月に開いたまま health へ移っても帯と暦が動かない", md.worst === 0, `${md.worst}px ${md.what}`);
  await page.evaluate(() => KN.store.setCalPref(null, { shown: true, open: false }));
  await go("todo");
  await page.waitForTimeout(300);

  /* 紙は引かない：端の跳ね返りは iPhone に任せる（css/base.css の「送る器の端」）ので、紙の本体を上端で下へ引いても、
     指を取らず（preventDefault しない）・送る器に transform も書かない。暦の段も変わらない。 */
  const body = await page.evaluate(() => {
    const g = document.querySelector(".panes > .screen.is-active .tl-sheet").getBoundingClientRect();
    return { x: g.left + g.width / 2, y: g.top + 110 };
  });
  await page.evaluate(() => {
    window.__mv = { n: 0, taken: 0 };
    addEventListener("touchmove", (e) => { window.__mv.n++; if (e.defaultPrevented) window.__mv.taken++; }, { passive: true });
  });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(body.x, body.y) });
  let gave = false;
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(body.x, body.y + i * 14) });
    await page.waitForTimeout(16);
    gave = gave || await page.evaluate(() => {
      const sc = KN.app.scrollerOf(document.querySelector(".panes > .screen.is-active"));
      return !!sc.style.transform && sc.style.transform !== "none";
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(600);
  const mv = await page.evaluate(() => window.__mv);
  c.check("紙の本体を上端で引いても、指を取らない・送る器に transform を書かない（跳ね返りは iPhone 本来のもの）", mv.n > 0 && mv.taken === 0 && !gave, JSON.stringify({ ...mv, gave }));
  c.check("紙をいちばん上で下へ引いても、暦の段は変わらない（紙は引かない）", await page.evaluate(() =>
    KN.store.calPrefs("todo").open === false && KN.store.calPrefs("todo").shown === true));
  c.check("紙の本体を引いても暦は開かない",
    await page.evaluate(() => KN.store.calPrefs("todo").open === false));

  /* ---- 暦のマスの印はタブごと ---- */
  await page.evaluate(() => KN.store.addWeight({ day: "2026-09-14", kg: 60 }));
  await go("diet");
  const dietBars = await page.$$eval("#head .cal .cal-bar", (x) => x.length);
  c.check("ダイエットの暦には飲酒の帯が出る", dietBars > 0, `${dietBars}`);
  /* 帯の色は淡く（ほかのタブの丸と同じ、地へ 55% 混ぜた色）。元の色のままでは
     暦の中でここだけ濃く浮いた（実機）。明るさで、元の色より地に寄っていること。 */
  const pale = await page.evaluate(() => {
    const i = document.querySelector("#head .cal .cal-bar i");
    const lum = (c) => { const p = document.createElement("i"); p.style.color = c; document.body.append(p);
      const t = getComputedStyle(p).color; p.remove();
      const m = t.replace(/^color\(srgb/, "").match(/[\d.]+/g).map(Number);
      const k = t.startsWith("color(") ? 255 : 1;          // color-mix は color(srgb 0..1)
      return (m[0] + m[1] + m[2]) * k / 3; };
    const raw = getComputedStyle(i).getPropertyValue("--bar").trim();
    const bg = getComputedStyle(document.body).getPropertyValue("--c-bg").trim();
    const now = lum(getComputedStyle(i).backgroundColor);
    return { raw: lum(raw), now, bg: lum(bg) };
  });
  c.check("飲酒の帯は淡い色（元の色と地のあいだ）",
    Math.abs(pale.now - pale.bg) < Math.abs(pale.raw - pale.bg) * 0.6, JSON.stringify(pale));
  await go("archive");
  c.check("daily の暦にダイエットの帯を出さない",
    await page.$$eval("#head .cal .cal-bar", (x) => x.length) === 0);
  await go("todo");
  c.check("やることの暦にもダイエットの帯を出さない",
    await page.$$eval("#head .cal .cal-bar", (x) => x.length) === 0);
  c.check("帯の暦は一枚だけ", await page.$$eval("#head .cal", (x) => x.length) === 1);

  /* ---- 席を移るとき、印は重ねて替わる（段4） ----
     やること（今日に用事の丸）→ ダイエット。移った直後、出ていく印の写しが
     帯の直下に同じ位置で重なり、入ってきた暦の印は浮かび上がる途中。
     写しは `.cal` の外なので、そのあいだも「暦は一枚・daily の約束」は崩れない。
     流れ終われば写しは消える。 */
  const before = await page.evaluate(() => {
    const d = [...document.querySelectorAll("#head .cal .cal-dots")].find((e) => e.querySelector(".cal-name") && e.offsetWidth);
    if (!d) return { n: 0 };
    const r = d.getBoundingClientRect();
    return { n: d.querySelectorAll(".cal-mark, .cal-name").length, x: r.left, y: r.top };
  });
  await tapSel('.tab[data-tab="diet"]');
  const mid = await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => {
    const g = document.querySelector("#head > .head-ghost");
    const m = g && [...g.querySelectorAll(".cal-dots")].find((e) => e.querySelector(".cal-name"));
    const r = m && m.getBoundingClientRect();
    const cal = document.querySelector("#head .cal");
    res({ ghost: !!g, marks: m ? m.querySelectorAll(".cal-mark, .cal-name").length : 0,
      x: r ? r.left : null, y: r ? r.top : null, op: g ? Number(getComputedStyle(g).opacity) : null,
      fadingIn: cal.classList.contains("is-marks-in"), cals: document.querySelectorAll("#head .cal").length,
      inert: g ? g.getAttribute("aria-hidden") === "true" && getComputedStyle(g).pointerEvents === "none" : false });
  })));
  c.check("移った直後：出ていく印の写しが重なる", mid.ghost && mid.marks === before.n && before.n > 0,
    JSON.stringify({ mid, before }));
  c.check("写しは元の印と同じ位置", Math.abs(mid.x - before.x) < 0.6 && Math.abs(mid.y - before.y) < 0.6,
    JSON.stringify({ mid, before }));
  c.check("入ってきた暦の印は浮かび上がる途中・暦は一枚のまま", mid.fadingIn && mid.cals === 1);
  c.check("写しは押せず、読み上げにも出ない", mid.inert);
  /* 消える→出る は半分ずつ重ねて。毎フレーム、写しと入ってきた印の不透明度を
     測る。入ってきた印は写しが薄れはじめてから出はじめ（同時ではない）、
     重なる一拍はあってよい（順にすると急に見えた——実機）。 */
  const seq = await page.evaluate(() => new Promise((res) => {
    const out = [];
    const t0 = performance.now();
    const tick = () => {
      const g = document.querySelector("#head > .head-ghost");
      const d = document.querySelector("#head .cal .cal-dots:not(:empty)");
      out.push([g ? Number(getComputedStyle(g).opacity) : 0, d ? Number(getComputedStyle(d).opacity) : 1]);
      if (performance.now() - t0 < 900) requestAnimationFrame(tick); else res(out);
    };
    tick();
  }));
  const firstIn = seq.findIndex(([, d]) => d > 0.02);
  c.check("入ってきた印は、写しが薄れはじめてから出はじめる",
    firstIn > 0 && seq[0][1] <= 0.02 && seq[firstIn][0] < 0.9, JSON.stringify(seq.slice(0, 12)));
  c.check("写しが消えきる前に、入ってきた印が出はじめる（重ねて替える）",
    seq.some(([g, d]) => g > 0.02 && d > 0.02), JSON.stringify(seq.slice(0, 40)));
  await page.waitForTimeout(300);
  c.check("流れ終わると写しは消え、印は出きっている", await page.evaluate(() =>
    !document.querySelector("#head .head-ghost")
    && !document.querySelector("#head .cal").classList.contains("is-marks-in")));

  /* ---- 買うものの暦：その日に買ったものの名前（段4。2026年11月25日の点検15から名前の札） ----
     名前の札（KN.calGrid.names。記録なので過ぎた日にも出る）。同じ品物は一つ。入りきらない数は「+n」。読み上げに「買った 品…」。
     買っていない（チェックの無い）ものは出さない。前は色の丸に品の絵で、12px では何か読めなかった。 */
  await page.evaluate(() => {
    const s = KN.store.get();
    const ps = s.products.slice(0, 5);
    const at = (h) => new Date(2026, 8, 14, h, 0).toISOString();
    const when = new Map();
    ps.forEach((p, i) => when.set(KN.store.addItem(p.id).id, at(9 + i)));
    /* 同じ品物をもう一度（札は一つのまま）。 */
    when.set(KN.store.addItem(ps[0].id).id, at(16));
    KN.store.update((st) => st.items.forEach((i) => {
      if (when.has(i.id)) { i.checked = true; i.checkedAt = when.get(i.id); }
    }));
  });
  await go("list");
  await tapSel("#head .js-day-title");
  await page.waitForTimeout(700);
  const shopMarks = await page.evaluate(() => {
    const cell = (k) => document.querySelector(`#head .cal .cal-day[data-day="${k}"]`);
    const c14 = cell("2026-09-14"), m14 = c14.querySelectorAll(".cal-name");
    return { n14: m14.length, n15: cell("2026-09-15").querySelectorAll(".cal-name, .cal-mark").length, dots: c14.querySelectorAll(".cal-mark").length,
      shown: [...m14].filter((m) => getComputedStyle(m).display !== "none").length, more: m14[0] && getComputedStyle(m14[0].firstElementChild, "::before").content, label: c14.getAttribute("aria-label") };
  });
  c.check("買うものの暦：買った日に名前の札（同じ品は一つ・五品）", shopMarks.n14 === 5 && shopMarks.dots === 0, JSON.stringify(shopMarks));
  c.check("買っていない日には出ない", shopMarks.n15 === 0, JSON.stringify(shopMarks));
  c.check("点検15：札は一つと「+4」・読み上げに「買った」", shopMarks.shown === 1 && shopMarks.more === '"+4"'
    && / 購入 /.test(shopMarks.label), JSON.stringify(shopMarks));
  /* 片づけ（この先の試験は、買うものの暦を印なしの前提で見ている）。 */
  await page.evaluate(() => KN.store.update((s) => { s.items = s.items.filter((i) => !i.checked); }));
  await go("todo");

  /* ---- 虫めがね：共通のボタン、窓はタブ側（暦の下）に開く ---- */
  await startRec();
  await tapSel("#head .js-search-btn");
  await page.waitForTimeout(500);
  const sr = drift(await stopRec());
  const win = await page.evaluate(() => {
    const w = document.querySelector("#screen-todo .search-wrap");
    const cal = document.querySelector("#head .cal").getBoundingClientRect();
    return { shown: !w.hidden, top: w.getBoundingClientRect().top, calBottom: cal.bottom,
      other: document.querySelector("#screen-archive .search-wrap")
        ? document.querySelector("#screen-archive .search-wrap").hidden : true };
  });
  c.check("虫めがねでやることの窓が開く（暦の下）", win.shown && win.top >= win.calBottom - 1,
    JSON.stringify(win));
  c.check("よそのタブの窓は開かない", win.other);
  c.check("窓を開いても帯と暦は動かない", sr.worst === 0, `${sr.worst}px ${sr.what}`);
  await page.keyboard.type("zz");
  await page.waitForTimeout(300);
  c.check("探しているあいだも帯の暦は出たまま",
    await page.$$eval("#head .cal", (x) => x.length === 1 && !x[0].classList.contains("is-hidden")));
  c.check("絞っているあいだ虫めがねが光る",
    await page.$eval("#head .js-search-btn", (e) => e.classList.contains("is-on")));
  await go("archive");
  c.check("daily へ移ると虫めがねは光らない（daily は絞っていない）",
    await page.$eval("#head .js-search-btn", (e) => !e.classList.contains("is-on")));
  await go("todo");
  await page.evaluate(() => {
    const i = document.querySelector("#screen-todo .js-search");
    i.value = ""; i.dispatchEvent(new Event("input"));
    i.blur();
  });
  await page.waitForTimeout(300);

  /* ---- 題を押したときの応えは、タブごと ---- */
  await tapSel("#head .js-day-title");
  await page.waitForTimeout(600);
  c.check("やることの題：週⇄月", await page.evaluate(() => KN.store.calPrefs(null).open === true));
  await tapSel("#head .js-day-title");
  await page.waitForTimeout(600);
  await go("archive");
  await tapSel("#head .js-day-title");
  await page.waitForTimeout(600);
  c.check("daily の題：月を選ぶ小窓が開き、暦の段は変えない",
    await page.evaluate(() => !!document.querySelector(".note-pop.is-month") && KN.store.calPrefs(null).open === false));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);

  /* ---- 設定は帯ごと押しのける ---- */
  await go("todo");
  await startRec();
  await tapSel("#head .js-settings");
  await page.waitForTimeout(700);
  const push = await stopRec();
  const deckMin = Math.min(...push.map((f) => f.deck));
  const together = push.every((f) => !f.head || Math.abs(f.head[0] - f.deck) < 0.6);
  c.check("設定へ：deck（帯ごと）が押しのけられる", deckMin < -50, `${deckMin}`);
  c.check("設定へ：帯は deck と一緒に動く", together);
  const covered = await page.evaluate(() => {
    const t = document.querySelector("#head .js-day-title").getBoundingClientRect();
    const hit = document.elementFromPoint(t.left + 10, t.top + t.height / 2);
    return !!hit && !!hit.closest("#screen-settings");
  });
  c.check("設定の一枚が帯の上に重なる", covered);
  await page.evaluate(() => KN.app.backScreen());
  await page.waitForTimeout(700);
  c.check("設定から戻ると帯はやることのまま・位置も元どおり", (await owner()) === "todo"
    && await page.evaluate(() => document.getElementById("head").getBoundingClientRect().left === 0
      && !document.getElementById("deck").style.transform));

  /* ---- 買うもの・価格は social の札：札の一行も帯も、面を替えて 1px も動かない ---- */
  const title = () => page.$eval("#head .js-day-title", (e) => e.textContent.replace(/\s+/g, ""));
  const pref0 = await page.evaluate(() => JSON.stringify(KN.store.calPrefs(null)));
  /** 札 id を本物のタッチで押し、毎フレームの 帯・札の一行・いまの画面の横ずれ を控える。 */
  const tab = async (id) => {
    await page.evaluate(() => {
      const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(); };
      /* 札は押すと縮む（:active の scale）。混むと指のあいだに一コマ入るので、縮んでも変わらない 中心と組んだ大きさ で測る。 */
      const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, e.offsetWidth, e.offsetHeight].map((v) => Math.round(v * 10) / 10).join(); };
      window.__nav = []; window.__on = true;
      const loop = () => {
        if (!window.__on) return;
        const scr = document.querySelector(".screen.is-active"), nav = scr && scr.querySelector(".sc-nav");
        window.__nav.push({ head: box(document.getElementById("head")), nav: nav ? [box(nav), ...[...nav.querySelectorAll("[data-id]")].map(mid)].join("|") : "無い",
          x: scr ? Math.abs(new DOMMatrix(getComputedStyle(scr).transform).m41) : 0 });
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    await page.waitForTimeout(60);
    await tapSel(`.screen.is-active .sc-nav [data-id="${id}"]`);
    await page.waitForTimeout(700);
    return page.evaluate(() => { window.__on = false; const f = window.__nav; return { n: f.length, head: new Set(f.map((x) => x.head)).size, nav: new Set(f.map((x) => x.nav)).size, x: Math.max(...f.map((x) => x.x)),
      seen: [...new Set(f.map((x) => x.nav))].slice(1).map((v) => [f.findIndex((x) => x.nav === v), f.filter((x) => x.nav === v).length, v, f[0].nav]) }; });   // 違ったコマ：何枚目・何枚・その位置・はじめの位置
  };
  const on = () => page.$eval(".screen.is-active .sc-nav", (n) => [...n.querySelectorAll('[aria-pressed="true"]')].map((b) => b.dataset.id).join());
  await tapSel('.tab[data-tab="social"]');
  await page.waitForTimeout(700);
  for (const [id, scr] of [["lists", "social"], ["shop", "list"], ["prices", "prices"], ["people", "social"], ["prices", "prices"], ["shop", "list"], ["home", "social"]]) {
    const r = await tab(id);
    c.check(`札「${id}」：その画面へ・選ばれている・帯も札の一行も動かず、流れない（${r.n}フレーム）`,
      (await owner()) === scr && (await on()) === id && r.n > 10 && r.head === 1 && r.nav === 1 && r.x === 0, JSON.stringify([await owner(), await on(), r]));
  }
  c.check("買うもの・価格・social の札は同じ七つ（六つと「…」）・的は 44px 以上", await page.evaluate(() => {
    const of = (id) => [...document.querySelectorAll(`#screen-${id} .sc-nav [data-id]`)].map((b) => b.textContent.trim() || b.getAttribute("aria-label")).join();
    const now = [...document.querySelectorAll("#screen-social .sc-nav [data-id]")].map((b) => b.getBoundingClientRect());
    return of("social") === "予定,記録,人物,リスト,買うもの,価格,その他" && of("list") === of("social") && of("prices") === of("social") && now.every((r) => r.width >= 43.9 && r.height >= 44);
  }));
  c.check("daily の頭に 買うもの・価格 は無い", await page.evaluate(() => !/買うもの|価格/.test(document.querySelector("#screen-todo .wk-faces").textContent)));

  /* 価格は画面が送る：札は貼りつき、いちばん下の行まで送れる。 */
  await tab("prices");
  const ground = await page.evaluate(async () => {
    const head = document.getElementById("head").getBoundingClientRect(), scr = document.getElementById("screen-prices"), nav = scr.querySelector(".sc-nav");
    const bar = document.getElementById("tabbar").getBoundingClientRect(), y0 = nav.getBoundingClientRect().top;
    scr.scrollTop = scr.scrollHeight;
    await new Promise((r) => setTimeout(r, 200));
    const rows = [...scr.querySelectorAll(".prices-ground .product")], y1 = nav.getBoundingClientRect().top;
    const out = { headBottom: head.bottom, y0, y1, barTop: bar.top, rows: rows.length, lastBottom: rows.length && rows[rows.length - 1].getBoundingClientRect().bottom, canScroll: scr.scrollHeight > scr.clientHeight };
    scr.scrollTop = 0;
    return out;
  });
  c.check("価格：札は帯のすぐ下で、送っても貼りつく", Math.abs(ground.y0 - ground.headBottom) <= 1 && Math.abs(ground.y1 - ground.y0) <= 1, JSON.stringify(ground));
  c.check("価格のいちばん下の行まで送れる（下の帯より上に出る）", ground.rows >= 20 && ground.canScroll && ground.lastBottom <= ground.barTop + 1, JSON.stringify(ground));

  /* 席：もう一度押すと 予定 へ。よそから押すと最後に居た札へ。 */
  await tapSel('.tab[data-tab="social"]');
  await page.waitForTimeout(600);
  c.check("価格で social の席をもう一度押すと 予定 へ", (await owner()) === "social" && (await on()) === "home", `${await owner()} ${await on()}`);
  await tab("shop");
  await tapSel('.tab[data-tab="diet"]');
  await page.waitForTimeout(700);
  c.check("買うもの → からだ：買うもの・価格は片づく", await page.evaluate(() => document.getElementById("screen-list").hidden && document.getElementById("screen-prices").hidden));
  await tapSel('.tab[data-tab="social"]');
  await page.waitForTimeout(700);
  c.check("よその席から social を押すと、最後に居た買うものへ", (await owner()) === "list" && (await on()) === "shop", `${await owner()} ${await on()}`);

  /* ---- 題は一段ずつ：暦なし → 週 → 月 → 週（設定で暦を消していても題から戻れる）。買うものは 暦なし ⇄ 月 ---- */
  c.check("買うものにカテゴリの札の帯は無い",
    await page.evaluate(() => !document.querySelector("#screen-list .js-filter, #screen-list .chip")));
  const cal = () => page.evaluate(() => { const k = document.querySelector("#head .cal"); return !k ? "無い" : k.classList.contains("is-week") ? "週" : "月"; });
  c.check("買うものは、入ったとき暦なし", (await cal()) === "無い", await cal());
  await tapSel("#head .js-day-title");
  await page.waitForTimeout(700);
  c.check("買うものの題を押すと、買ったものの月の暦（価格へは行かない）", (await cal()) === "月" && (await owner()) === "list", await cal());

  /* 日を押す：題とこの紙の日が動く。前の日の紙は、その日に買ったものだけ（tests/shop-day.js）。先の日はいまのリストのまま
     （前は「9月17日に買ったもの 0」だけの行き止まり。2026年12月23日）。 */
  const rowsOf = () => page.$$eval("#screen-list .js-body .item-name", (xs) => xs.map((x) => x.textContent.trim()).join("|"));
  const rows1 = await rowsOf();
  await tapSel('#head .cal .cal-day[data-day="2026-09-14"]');
  await page.waitForTimeout(400);
  c.check("何も買っていない前の日を押すと、紙は「9月14日に買ったもの 0」だけ（同じ夜から）",
    rows1 && (await rowsOf()) === "" && await page.$eval("#screen-list .day-bought-head",
      (e) => e.textContent.replace(/\s+/g, "") === "9月14日に買ったもの0"));
  await tapSel('#head .cal .cal-day[data-day="2026-09-17"]');
  await page.waitForTimeout(400);
  c.check("暦の日を押すと題がその日に", (await title()).includes("9月17日"), await title());
  c.check("先の日を押すと、紙はいまのリストのまま", (await rowsOf()) === rows1);
  c.check("輪がその日に", await page.evaluate(() =>
    !!document.querySelector('#head .cal .cal-day.is-here[data-day="2026-09-17"]')));
  await tapSel("#head .js-day-title");
  await page.waitForTimeout(700);
  c.check("題をもう一度押すと暦は閉じる・ほかの席の段は変わらない", (await cal()) === "無い"
    && pref0 === await page.evaluate(() => JSON.stringify(KN.store.calPrefs(null))), await cal());
  await tapSel('.tab[data-tab="todo"]');
  await page.waitForTimeout(700);
  c.check("買うもので動かした日は、daily へ持ち出さない", (await title()).includes("9月15日")
    && await page.evaluate(() => KN.screens.todo.day() === "2026-09-15"), await title());
  await tapSel('.tab[data-tab="social"]');
  await page.waitForTimeout(700);
  c.check("戻ると買うものは今日・暦なしから", (await owner()) === "list" && (await title()).includes("9月15日") && (await cal()) === "無い", await title());
  for (const id of ["diet", "todo"]) {
    await page.evaluate((i) => KN.store.setCalPref(i, { shown: false, open: false }), id);
    await go(id);
    await tapSel("#head .js-day-title");
    await page.waitForTimeout(700);
    const st = await page.evaluate((i) => KN.store.calPrefs(i), id);
    c.check(`${id}：暦なしで題を押すと週へ`, st.shown === true && st.open === false && (await owner()) === id, JSON.stringify(st));
  }
  await page.evaluate(() => KN.store.setCalPref(null, { shown: true, open: false }));
  await page.waitForTimeout(400);

  /* 紙を横に払うと、日が動く（2026年9月28日から。紙は組み直さず、指に少し
     ついて戻るだけ）。払うのは行の無いところ——行の上は行の払い（★・
     アーカイブ）のもの。 */
  await go("list");
  const blank = await page.evaluate(() => {
    const sh = document.querySelector("#screen-list .tl-sheet");
    const r = sh.getBoundingClientRect();
    const bar = document.querySelector(".tabbar");
    // 帯の席は、見えている縁より上まで指を拾う（タッチの半径も効く）ので、少し離す。
    const floor = Math.min(r.bottom, bar ? bar.getBoundingClientRect().top : r.bottom) - 48;
    const x = r.left + r.width * 0.75;
    for (let y = floor; y > r.top + 40; y -= 6) {
      const el = document.elementFromPoint(x, y);
      if (el && sh.contains(el) && !el.closest(".item-wrap")) return { x, y };
    }
    return null;
  });
  c.check("買うものの紙に、行の無いところがある", !!blank);
  const swipeAt = async (p, dx) => {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(p.x, p.y) });
    for (let i = 1; i <= 12; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(p.x + (dx * i) / 12, p.y) });
      await page.waitForTimeout(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(700);
  };
  if (blank) {
    const rows2 = await rowsOf();
    await swipeAt(blank, -200);
    c.check("買うものの空白を左へ払うと次の日", (await title()).includes("9月16日")
      && (await owner()) === "list", await title());
    c.check("先の日は、いまのリストのまま（買ったものはまだ無い）・紙は元の位置に戻る",
      rows2 && (await rowsOf()) === rows2
      && await page.evaluate(() => !document.querySelector("#screen-list .js-body").style.transform));
    await swipeAt(blank, 200);
    c.check("右へ払うと前の日（今日）", (await title()).includes("9月15日"), await title());
  }

  /* 虫めがね：買うものの窓が開き、よそは開かない */
  await tapSel("#head .js-search-btn");
  await page.waitForTimeout(500);
  c.check("虫めがねで買うものの窓が開く（帯の下）", await page.evaluate(() => {
    const w = document.querySelector("#screen-list .search-wrap");
    return !w.hidden && w.getBoundingClientRect().top >= document.getElementById("head").getBoundingClientRect().bottom - 1
      && document.querySelector("#screen-todo .search-wrap").hidden;
  }));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);

  /* 暦のある席 → ノート：題（日付⇄Notes）は印と同じ拍で薄れはじめ（前は様式が先に決まり、一コマ目で入れ替わっていた）、
     出ていく暦は紙ごと上がる（ノートの盆は透けるので、裏が無いと暦の字・輪・罫線が写真の上に一、二コマ描かれた。11月26日）。 */
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => KN.app.showScreen("diet"));
  await page.waitForTimeout(900);
  const cross = await page.evaluate(() => new Promise((ok) => {
    document.querySelector('.tabbar [data-tab="notes"]').click();
    requestAnimationFrame(() => {
      const fade = (sel) => document.querySelector(sel).getAnimations().some((a) => a.transitionProperty === "opacity");
      const first = { name: fade("#head .head-name"), day: fade("#head .topbar-day") };
      /* 出ていく印は並べ終えたあと・描く前に付く（head.js の laidOut）。止めた時計の rAF は本物のコマではないので、付くまで見る。 */
      (function look(n) {
        const cal = document.querySelector("#head .head-cal.is-cal-out");
        if (!cal && n) return requestAnimationFrame(() => look(n - 1));
        ok({ ...first, paper: cal ? getComputedStyle(cal, "::before").backgroundColor : "暦が出ていかない" });
      })(12);
    });
  }));
  c.check("暦のある席→ノート：題（日付⇄Notes）は動き出しから薄れて入れ替わる", cross.name && cross.day, JSON.stringify(cross));
  c.check("暦のある席→ノート：出ていく暦は紙を連れて上がる（写真の上に字・罫線を描かない）", /^rgb\(/.test(cross.paper), cross.paper);
  await page.waitForTimeout(900);
  /* 探す一字目：暦を組み直す拍に、見ている日の四角を前の盤へ描いて、新しい盤から消えていた。 */
  const ring = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    KN.app.showScreen("todo"); await wait(900);
    const i = document.querySelector("#screen-todo .js-search"), put = (v) => { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); };
    put("牛"); await wait(400);
    const on = !!document.querySelector("#head .cal .cal-ring.is-on");
    put(""); await wait(300);
    return on;
  });
  c.check("やることを探す一字目でも、暦の見ている日の四角が残る", ring);

  c.check("ページのエラーなし", errors.length === 0, errors.join(" | "));
  await browser.close();
  c.done();
})();
