/* なめらかさの約束（2026年10月9日・docs/motion.md の「押した一拍を軽く」）。速さそのものは測らず、
   **余計な仕事をしていない**ことを数で見る（機械の揺れで落ちないように。速さは frame-pace.js・heavy-pace.js）。
   - 曲線に linear() を使わない（Safari は linear() の動きを合成に回さず、主の糸で動かす）
   - 開いて落ち着いたら、動きの長さはもう読んである（はじめての席移りで :root の長さを読みにいかない）
   - daily へ移ると、紙は一度だけ組む（前は二度。その日はじめてなら三度）
   - daily の「いま」の線は毎フレーム動かない・動きを持たない（構3）
   - 送るあいだも止まったあとも帯の裏を当てない・帯と＋はぼかさない（塗った面。docs/redesign.md 2節）
   - 指で何かした直後の保存は、主の糸が描いている動きが終わるまで待つ（上限つき）。合成に乗る動き・
     くり返す動きは待たない・隠れる瞬間は待たずに書く・指の無い書き換えは待たない
   - daily は同じ日なら、組み直しても読んでいた位置のまま。別の日へ移れば頭から
   - 紙の中で打っているあいだ、後ろの画面は組み直さない。紙を閉じれば組み直す
   - 円の書式は前と同じ字
   - daily の探す窓で打っても、画面は組み直さない（打った字は「ぜんぶをさがす」へ渡すだけ）
   - からだの推移の期間を押すと、紙は一度だけ組む
   - 困ったときの記録の「操作」「描画」の行（途切れ・返事の無い一押し）が、数えるべきものだけを数える
   日記の本文は試験用の無難な字だけ。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/smooth.js */
const fs = require("fs");
const path = require("path");
const { open, checker, ROOT, toShop } = require("./lib");

const t = checker("smooth");

/* ---- 曲線に linear() を使わない（画面を開かない） ---- */
{
  const files = [
    ...fs.readdirSync(path.join(ROOT, "css")).filter((f) => f.endsWith(".css")).map((f) => path.join("css", f)),
    ...fs.readdirSync(path.join(ROOT, "js")).filter((f) => f.endsWith(".js")).map((f) => path.join("js", f)),
  ];
  const bad = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    src.split("\n").forEach((line, i) => {
      if (/(^|[^-\w])linear\(/.test(line.replace(/\/\/.*$/, ""))) bad.push(`${f}:${i + 1}`);
    });
  }
  t.check("曲線に linear() が無い（Safari では合成に乗らない）", bad.length === 0, bad.join(" "));
}

/* ---- 開いた札（is-m-arrive）の下に `*` で終わる選択子を書かない（画面を開かない） ----
   最後の塊に class も要素名も無いと絞れず、札の付け外しが根の下ぜんぶの様式の計算し直しになる
   （着いた拍と、約1.5秒後の外す拍に。CPU 4倍で 936 要素・21〜34ms。docs/motion.md）。 */
{
  const bad = [];
  for (const f of fs.readdirSync(path.join(ROOT, "css")).filter((x) => x.endsWith(".css"))) {
    const src = fs.readFileSync(path.join(ROOT, "css", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of src.matchAll(/([^{}]*)\{/g)) {
      const list = m[1].trim();
      if (!/\.is-m-arrive\b/.test(list) || list.startsWith("@")) continue;
      /* 一番外のカンマで分け、一番外の組み合わせ子（空白・>・+・~）のあとを最後の塊として見る。 */
      let depth = 0, from = 0;
      const sels = [];
      for (let i = 0; i <= list.length; i++) {
        const c = list[i];
        if (c === "(") depth++; else if (c === ")") depth--;
        else if ((c === "," && !depth) || i === list.length) { sels.push(list.slice(from, i).trim()); from = i + 1; }
      }
      for (const sel of sels) {
        if (!/\.is-m-arrive\b/.test(sel)) continue;
        let cut = 0; depth = 0;
        for (let i = 0; i < sel.length; i++) {
          const c = sel[i];
          if (c === "(") depth++; else if (c === ")") depth--;
          else if (!depth && /[\s>+~]/.test(c)) cut = i + 1;
        }
        if (!/^[a-zA-Z]|^[^:(]*[.#[]/.test(sel.slice(cut))) bad.push(`${f}: ${sel}`);
      }
    }
  }
  t.check("開いた札（is-m-arrive）の下に、絞れない選択子（`*`）が無い", bad.length === 0, bad.join(" ／ "));
}

(async () => {
  /* 頁の時計は今日の昼（12:34）から流す。途中で日付が変わると「今日の行」の数えと買うものの紙が崩れる
     （2026年10月27日、KN_CLOCK=23:59:56 で落ちた）。コマを数えるので止めずに流す（tests/README.md の試験の罠）。 */
  const midday = new Date();
  midday.setHours(12, 34, 0, 0);
  const { browser, page, errors } = await open({ viewport: { width: 390, height: 700 },
    before: (c, p) => p.clock.install({ time: midday }) });
  const raw = () => page.evaluate(() => localStorage.getItem("kaimono-note-v2") || "");
  const today = await page.evaluate(() => KN.util.todayKey());
  const yesterday = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return KN.util.dayKey(d); });
  const before2 = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 2); return KN.util.dayKey(d); });

  /* ---- 動きの長さは、開いて落ち着いたところで読んである ---- */
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    window.__tokReads = 0;
    const orig = CSSStyleDeclaration.prototype.getPropertyValue;
    CSSStyleDeclaration.prototype.getPropertyValue = function (p) {
      if (/^--(m-|ease|spring|push-e)/.test(p)) window.__tokReads++;
      return orig.call(this, p);
    };
  });
  await toShop(page);
  await page.waitForTimeout(500);
  t.check("はじめての席移りで、動きの長さを読みにいかない", await page.evaluate(() => window.__tokReads) === 0,
    String(await page.evaluate(() => window.__tokReads)));

  /* ---- daily へ移ると、紙は一度だけ組む ---- */
  /* 組んだ数は、組んだ紙を前の紙と見比べる口（js/keep.js の swap）で数える——紙は残るので、足された物では数えられない。 */
  const sheetsBuilt = async (act, css = ".day-slide") => {
    await page.evaluate((css) => {
      const own = KN.keep.swap;
      window.__built = 0;
      window.__unbuilt = () => { KN.keep.swap = own; return window.__built; };
      KN.keep.swap = (old, fresh, more) => { if (fresh.matches(css)) window.__built++; return own(old, fresh, more); };
    }, css);
    await act();
    return page.evaluate(() => window.__unbuilt());
  };
  t.check("（前提）今日の行はまだ無い", await page.evaluate((d) => !KN.store.dayLog(d), today));
  const first = await sheetsBuilt(async () => { await page.click('.tab[data-tab="archive"]'); await page.waitForTimeout(700); });
  t.check("その日はじめて daily を開いても、紙は一度だけ組む（今日の行は組む前に用意）", first === 1, String(first));
  t.check("…今日の行は用意されている", await page.evaluate((d) => !!KN.store.dayLog(d), today));
  await page.evaluate((d) => {
    const memo = "きょうは あさから あめ。えきまで あるいた。".repeat(40);
    KN.store.setDayLog(d.today, { memo });
    /* 構2 で足もとの「あの日」の札が外れ、紙が縮んだ。去年の同じ日とその前後に書いて、いまごろを出す。 */
    for (const o of [-1, 0, 1]) {
      const t = new Date(); t.setFullYear(t.getFullYear() - 1); t.setDate(t.getDate() + o);
      KN.store.setDayLog(KN.util.dayKey(t), { memo: "去年のいまごろの試験の字" });
    }
    /* 席1 の今日は扉・棚・いまごろだけ（構4b）。読んでいた位置は昨日の頁（時刻の一件を十二）で、別の日は一昨日（六つ）で見る。 */
    const W = KN.diaryPosts.TAG, posts = (n) => Array.from({ length: n }, (_, i) => `${String(8 + i).padStart(2, "0")}:00${W}\n${i + 1}つめの一件`).join("\n\n");
    KN.store.setDayLog(d.yesterday, { memo: `${memo}\n\n${posts(12)}` });
    KN.store.setDayLog(d.before2, { memo: `${memo}\n\n${posts(6)}` });
  }, { today, yesterday, before2 });
  await page.click('.tab[data-tab="todo"]');
  await page.waitForTimeout(700);
  const built = await sheetsBuilt(async () => { await page.click('.tab[data-tab="archive"]'); await page.waitForTimeout(700); });
  t.check("daily へ移ると、紙は一度だけ組む", built === 1, String(built));
  t.check("席1 に「いま」の線は無い（構4b。今日の線は席3）", await page.evaluate(() => !document.querySelector("#screen-archive .pg-now")));

  /* ---- daily は同じ日なら、組み直しても読んでいた位置のまま（昨日の頁） ---- */
  await page.evaluate((d) => KN.screens.archive.goDay(d), yesterday);
  await page.waitForTimeout(400);
  const scroller = () => page.evaluate(() => {
    const sc = KN.app.scrollerOf(document.getElementById("screen-archive"));
    return { top: Math.round(sc.scrollTop), max: sc.scrollHeight - sc.clientHeight };
  });
  const s0 = await scroller();
  t.check("（前提）daily の紙が送れる長さ", s0.max > 300, String(s0.max));
  await page.evaluate(() => { KN.app.scrollerOf(document.getElementById("screen-archive")).scrollTop = 80; });
  await page.waitForTimeout(150);
  await page.evaluate(() => KN.store.update(() => {}));
  await page.waitForTimeout(150);
  const s1 = await scroller();
  t.check("同じ日を組み直しても、読んでいた位置のまま", Math.abs(s1.top - 80) <= 2, String(s1.top));
  await toShop(page);
  await page.waitForTimeout(600);
  await page.click('.tab[data-tab="archive"]');
  await page.waitForTimeout(600);
  const s2 = await scroller();
  t.check("よその席から戻っても、同じ日なら読んでいた位置のまま", Math.abs(s2.top - 80) <= 2, String(s2.top));
  await page.evaluate((d) => KN.screens.archive.goDay(d), before2);
  await page.waitForTimeout(250);
  const s3 = await scroller();
  /* 前提は「読んでいた位置（80）より先まで送れる」こと——それなら位置を持ち越したとき top が 80 になって見分けられる。
     daily に暦が無くなって（11月12日）紙の窓が広がり、前日の紙は 149px しか送れない。
     前日の紙は短い（月のまとめの空のカードを外して 287px、＋が帯と同じ段になって底の余白が減り 237px。R2）。
     本文は Daily Log が終わりの数行しか出さないので、長くしても紙は伸びない。電話の候の札と書く口を詰めて（W1）114px、位置は 80 に。 */
  t.check("別の日へ移れば、その日の頭から", s3.top === 0 && s3.max > 80, JSON.stringify(s3));
  await page.evaluate((d) => KN.screens.archive.goDay(d), yesterday);
  await page.waitForTimeout(400);

  /* ---- 紙の中で打っているあいだ、後ろは組み直さない（昨日の頁の終わりの一件） ---- */
  /* 時刻ごとでは、一件を直す紙は言葉の行を押して出る「直す」から。 */
  await page.evaluate(() => [...document.querySelectorAll('#screen-archive .day-slide:not(.is-peek) .arc-post-text[role="button"]')].pop().click());
  await page.click("#screen-archive .arc-post.is-tools .js-post-edit");
  await page.waitForSelector(".sheet.is-card .js-memo");
  await page.waitForTimeout(600);
  await page.focus(".sheet.is-card .js-memo");
  await page.keyboard.press("End");
  const typedBuilt = await sheetsBuilt(async () => {
    await page.keyboard.insertText(" さんぽ");
    await page.waitForTimeout(1000);   // 手が止まって 500ms で残る
  });
  const savedMemo = await page.evaluate((d) => (KN.store.dayLog(d) || {}).memo || "", yesterday);
  t.check("（前提）打っているあいだに日記は残っている", savedMemo.endsWith(" さんぽ"));
  t.check("打っているあいだ、後ろの daily は組み直さない", typedBuilt === 0, String(typedBuilt));
  const closedBuilt = await sheetsBuilt(async () => { await page.click(".sheet .js-ok"); await page.waitForTimeout(600); });
  t.check("紙を閉じたら、後ろを組み直す", closedBuilt >= 1, String(closedBuilt));
  t.check("…組み直した daily に打った字が出る", await page.evaluate((d) =>
    (document.querySelector(`#screen-archive .arc-log-row[data-day="${d}"]`) || {}).textContent || "", yesterday).then((x) => x.includes("さんぽ")));
  await page.evaluate((d) => KN.screens.archive.goDay(d), today);   // 見ている日は全部の席で一つ（今日へ戻してから買うものへ）

  /* ---- 送るあいだ、帯の裏を見張らない ---- */
  await page.evaluate(() => {
    const S = KN.store;
    for (let i = 0; i < 40; i++) { const p = S.addProduct({ name: `品物${i}` }); if (p) S.addItem(p.id); }
  });
  await toShop(page);
  await page.waitForTimeout(700);
  const glide = (frames, probe) => page.evaluate(async ([n, dark]) => {
    const sc = KN.app.scrollerOf(document.getElementById("screen-list"));
    window.__hits = 0;
    const orig = document.elementsFromPoint.bind(document);
    document.elementsFromPoint = (x, y) => { window.__hits++; return orig(x, y); };
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      if (dark && i === n - 2) {
        const d = document.createElement("div");
        d.id = "darkprobe";
        d.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:140px;background:#123;z-index:5";
        document.getElementById("app").append(d);
      }
      sc.scrollTop += 6;
      await new Promise((r) => requestAnimationFrame(r));
    }
    const during = window.__hits;
    const took = performance.now() - t0;
    await new Promise((r) => setTimeout(r, 400));
    return { during, took, after: window.__hits - during, max: sc.scrollHeight - sc.clientHeight };
  }, [frames, !!probe]);
  const g = await glide(24);
  t.check("（前提）買うものの紙が送れる", g.max > 200, String(g.max));
  /* 帯・＋は塗った面（2026年11月10日、docs/redesign.md 2節）。送るあいだも止まったあとも、帯の裏を当てない・
     帯に何も書かない・暗いものが裏へ来ても帯は替わらない。前は間合い（120ms）に三点ずつ当てて、夜のガラスへ替えていた。 */
  t.check("送るあいだも止まったあとも、帯の裏を当てない", g.during === 0 && g.after === 0, JSON.stringify({ during: g.during, after: g.after, took: Math.round(g.took) }));
  const g2 = await glide(8, true);
  const bar = await page.evaluate(() => {
    const el = document.getElementById("tabbar"), fab = document.querySelector(".add-fab");
    const bf = (e, p) => { const c = getComputedStyle(e, p); return c.backdropFilter || c.webkitBackdropFilter || "none"; };
    const out = { dark: el.classList.contains("is-on-dark"), style: el.getAttribute("style") || "",
      blur: [bf(el), fab ? bf(fab) : "none"].join(), bg: getComputedStyle(el).backgroundColor };
    document.getElementById("darkprobe").remove();
    return out;
  });
  t.check("帯の裏へ暗いものが来ても、帯は替わらない（印も書き込みも無い）", !bar.dark && !/--glass/.test(bar.style) && g2.during === 0, JSON.stringify({ bar, g2 }));
  t.check("帯と＋はぼかさない・帯の地は透けない", bar.blur === "none,none" && !/rgba\([^)]*,\s*0?\.\d+\)/.test(bar.bg) && bar.bg !== "rgba(0, 0, 0, 0)", JSON.stringify(bar));

  /* ---- 保存は、動きの外で ---- */
  const hand = () => page.evaluate(() => window.dispatchEvent(new PointerEvent("pointerdown")));
  /* 動き：paint は主の糸が描く動き（地の色）、move は合成に乗る動き（transform だけ）。 */
  const probe = (n, ms, kind, opts) => page.evaluate(([v, dur, k, o]) => {
    let el = document.getElementById("__smoothdot");
    if (!el) {
      el = document.createElement("i");
      el.id = "__smoothdot";
      el.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;pointer-events:none";
      document.body.append(el);
    }
    const frames = k === "move" ? [{ transform: "none" }, { transform: "translateX(1px)" }]
      : [{ backgroundColor: "rgb(0, 0, 0)" }, { backgroundColor: "rgb(255, 255, 255)" }];
    window.__anim = el.animate(frames, Object.assign({ duration: dur }, o || {}));
    KN.store.update((s) => { s.__smooth = v; });
  }, [n, ms, kind, opts]);
  const has = async (n) => (await raw()).includes(`"__smooth":${n}`);
  await page.waitForTimeout(400);

  await hand(); await probe(1, 400, "paint");
  await page.waitForTimeout(240);
  const early = await has(1);
  await page.waitForTimeout(500);
  t.check("指の直後の保存は、主の糸が描いている動きが終わるまで待つ", !early && await has(1), `early=${early}`);

  await hand(); await probe(2, 400, "move");
  await page.waitForTimeout(300);
  t.check("合成に乗る動き（transform だけ）は待たない", await has(2));
  await page.evaluate(() => window.__anim.cancel());

  await hand(); await probe(3, 300, "paint", { iterations: Infinity });
  await page.waitForTimeout(450);
  t.check("くり返す動きは待たない", await has(3));
  await page.evaluate(() => window.__anim.cancel());

  await hand(); await probe(4, 6000, "paint");
  await page.waitForTimeout(300);
  const held = !(await has(4));
  await page.waitForTimeout(700);
  t.check("長い動きでも、待つのは上限まで（120ms＋450ms）", held && await has(4), `held=${held}`);
  await page.evaluate(() => window.__anim.cancel());

  await hand(); await probe(5, 3000, "paint");
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  t.check("待っているうちに裏へ回れば、その場で書く", await has(5));
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
    window.__anim.cancel();
  });

  await page.waitForTimeout(1200);   // 指から離れる
  await probe(6, 3000, "paint");
  await page.waitForTimeout(450);
  t.check("指の無い書き換え（届いた記録など）は、これまでどおりすぐ書く", await has(6));
  await page.evaluate(() => {
    window.__anim.cancel();
    document.getElementById("__smoothdot").remove();
    KN.store.update((s) => { delete s.__smooth; });
    KN.store.saveNow();
  });

  /* ---- 円の書式は前と同じ字 ---- */
  const yen = await page.evaluate(() => [0, 5, 98, 1280, 12345678, -300, 0.4, -0.4, 99.95, 0.66].map((v) => ({
    v, a: KN.util.yen(v), b: "¥" + Math.round(v).toLocaleString("ja-JP"),
    c: KN.util.yenFine(v),
    d: Math.abs(v) >= 100 ? "¥" + Math.round(v).toLocaleString("ja-JP")
      : "¥" + (Math.round(v * 10) / 10).toLocaleString("ja-JP", { maximumFractionDigits: 1 }),
  })));
  const off = yen.filter((y) => y.a !== y.b || y.c !== y.d);
  t.check("円の書式は前と同じ字", off.length === 0, JSON.stringify(off));

  /* ---- daily の探す窓で打っても、画面は組み直さない（絞らない窓。2026年11月10日） ---- */
  await page.evaluate(() => KN.app.showScreen("archive"));
  await page.waitForTimeout(700);
  await page.click("#head .js-search-btn");
  await page.waitForTimeout(500);
  const typed = await sheetsBuilt(async () => {
    for (const ch of ["さ", "ん", "ぽ"]) { await page.keyboard.type(ch); await page.waitForTimeout(120); }
  });
  t.check("daily の探す窓で打っても、紙は組み直さない", typed === 0, String(typed));
  t.check("…打った字は欄に入っている", await page.evaluate(() => document.querySelector("#screen-archive .js-search").value) === "さんぽ");
  await page.evaluate(() => { const c = document.querySelector("#screen-archive .js-search-clear"); c && c.click(); });

  /* ---- からだの推移の期間を押すと、紙は一度だけ組む（前は二度。docs/traps.md の「store を書いたあとに」） ---- */
  await page.evaluate(() => {
    for (let i = 0; i < 5; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      KN.store.addWeight({ day: KN.util.dayKey(d), time: "07:00", kg: 60 + i / 10 });
    }
    KN.app.showScreen("diet");
  });
  await page.waitForTimeout(700);
  let ranged = null;
  const rangedN = await sheetsBuilt(async () => { ranged = await page.evaluate(async () => {
    const b = [...document.querySelectorAll("#screen-diet .js-range .seg-btn")].find((x) => x.dataset.id === "90");
    if (b) b.click();
    await new Promise((ok) => setTimeout(ok, 300));
    return { found: !!b, range: KN.store.dietRange() };
  }); }, ".diet");
  t.check("からだの推移の期間を押すと、紙は一度だけ組む", ranged.found && rangedN === 1 && ranged.range === 90, JSON.stringify([rangedN, ranged]));

  /* 暦の出入りの丈（--cal-move）は #panes に書く。受け継ぐ名前だと、書くたび・消すたびに下の画面ぜんぶが様式を計算し直す。 */
  t.check("暦の出入りの丈（--cal-move）は子へ受け継がれない", await page.evaluate(() => {
    const p = document.getElementById("panes"), kid = p.querySelector(".screen.is-active");
    p.style.setProperty("--cal-move", "5px");
    const got = [getComputedStyle(p).getPropertyValue("--cal-move").trim(), getComputedStyle(kid).getPropertyValue("--cal-move").trim()];
    p.style.removeProperty("--cal-move");
    return got[0] === "5px" && got[1] === "0px";
  }));
  /* ---- 定まる（構7①・docs/motion.md の辞書）：今日の升を済ませると、升の写しが頭の印へ縮んで薄れ、印が濃くなる ---- */
  await page.evaluate((day) => {
    KN.store.addTodo({ title: "定まる一", due: day, time: "15:00", minutes: 60 });
    KN.store.addTodo({ title: "定まる二", due: day, time: "17:00", minutes: 60 });
    KN.app.showScreen("todo");
  }, today);
  await page.waitForTimeout(900);
  const land = (title) => page.evaluate(async (title) => {
    const scr = document.getElementById("screen-todo");
    const card = [...scr.querySelectorAll(".tl-list > li.tl-row")].find((li) => li.textContent.includes(title));
    if (!card) return { card: false };
    const id = card.dataset.flip, at = card.getBoundingClientRect().top;
    const keys = (as) => [...new Set(as.flatMap((a) => a.effect.getKeyframes().flatMap(Object.keys)))]
      .filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k)).sort().join(",");
    let seen = null;
    const mo = new MutationObserver(() => {
      const g = scr.querySelector(".tl > li.tl-row[aria-hidden='true']");   // 写しは表の外に浮く（並びに入れると下の行が動く）
      if (!g || seen) return;
      const an = g.getAnimations({ subtree: true });
      an.forEach((a) => { a.pause(); a.currentTime = 0; });
      const top0 = Math.round(g.getBoundingClientRect().top - at);   // 押した拍の札の場所から（跳ばない）
      an.forEach((a) => a.play());
      const row = scr.querySelector(`.tl-mark[data-flip="${id}"]`);
      seen = { ghost: keys(an), row: row ? keys(row.getAnimations().filter((a) => a instanceof Animation && !(a instanceof CSSTransition))) : "", top0,
        inert: g.inert && !g.dataset.todoId && !g.dataset.flip };
    });
    mo.observe(scr, { childList: true, subtree: true });
    card.querySelector(".check").click();
    await new Promise((ok) => setTimeout(ok, 1900));   // 線（〜0.62秒）と、続けて押せる一拍（app.js の REST）のあと組み直す
    mo.disconnect();
    await new Promise((ok) => setTimeout(ok, KN.motion.ms("--m-settle") + 300));
    return { card: true, seen, left: scr.querySelectorAll("li.tl-row[aria-hidden='true']").length,
      row: !!scr.querySelector(`.tl-mark[data-flip="${id}"]`) };
  }, title);
  const landed = await land("定まる一");
  t.check("定まる：済ませた升の写しが押した場所から頭の印へ（transform と opacity だけ・押せない）、印は濃くなる",
    landed.seen && landed.seen.ghost === "opacity,transform" && landed.seen.row === "opacity" && landed.seen.top0 === 0 && landed.seen.inert,
    JSON.stringify(landed));
  t.check("定まる：動き終われば写しは消え、印が残る", landed.card && landed.left === 0 && landed.row, JSON.stringify(landed));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const calm = await land("定まる二");
  await page.emulateMedia({ reducedMotion: null });
  t.check("定まる：動きを減らす設定では写しを出さない（終わりの姿だけ）", calm.card && !calm.seen && calm.row, JSON.stringify(calm));

  /* ---- めくる（構7②・docs/motion.md の辞書）：日を送ると、枠から離れた紙ほど小さく薄く。指のあいだは指のまま、
     離せば track と同じ長さ・曲線で（scale と opacity だけ）。着けば素の一枚。指は合成の PointerEvent ---- */
  const turn = (dir, drag) => page.evaluate(async ({ dir, drag }) => {
    const scr = document.getElementById("screen-todo");
    const track = scr.querySelector(".day-track"), sheet = scr.querySelector(".tl-sheet");
    const center = track.firstElementChild;
    const look = (el) => el ? { o: +(+getComputedStyle(el).opacity).toFixed(3), s: getComputedStyle(el).scale } : null;
    const next = (k) => k[k.indexOf(center) + dir];
    let held = null;
    if (drag) {
      const r = track.getBoundingClientRect(), x0 = r.left + r.width / 2;
      const at = { pointerId: 7, pointerType: "touch", isPrimary: true, bubbles: true, clientY: r.top + 40 };
      sheet.dispatchEvent(new PointerEvent("pointerdown", { ...at, clientX: x0, button: 0 }));
      for (let i = 1; i <= 6; i++) sheet.dispatchEvent(new PointerEvent("pointermove", { ...at, clientX: x0 - dir * 20 * i }));
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      held = { out: look(center), in: look(next([...track.children])) };
      sheet.dispatchEvent(new PointerEvent("pointerup", { ...at, clientX: x0 - dir * 120 }));
    } else if (!KN.daySwipe.flipIn(scr, dir)) return { flipped: false };
    const kids = [...track.children], arrive = next(kids);
    const runs = kids.flatMap((k) => k.getAnimations());
    const props = [...new Set(runs.map((a) => a.transitionProperty || "?"))].sort().join(",");
    const ride = track.getAnimations()[0];
    let mid = null;
    if (ride && runs.length) {
      const half = ride.effect.getComputedTiming().duration / 2;
      [ride, ...runs].forEach((a) => { a.currentTime = half; });
      mid = { out: look(center), in: look(arrive) };
    }
    await new Promise((ok) => setTimeout(ok, KN.motion.ms("--m-swipe") * 1.6 + 300));
    const kept = track.firstElementChild;
    return { flipped: true, held, props, mid, n: track.children.length, landed: kept === arrive, end: look(kept),
      left: ["scale", "opacity", "transition", "transformOrigin"].filter((p) => kept.style[p]).join(",") };
  }, { dir, drag });
  const deep = (v) => v && v.o > 0.3 && v.o < 1 && v.s !== "none" && +v.s < 1;
  const flat = (r) => r.n === 1 && r.landed && r.end.o === 1 && r.end.s === "none" && !r.left;
  const fwd = await turn(1, false);
  t.check("めくる：送ると、出る紙も入る紙も途中は小さく薄い（scale と opacity だけが滑る）",
    fwd.flipped && fwd.props === "opacity,scale" && deep(fwd.mid && fwd.mid.out) && deep(fwd.mid && fwd.mid.in), JSON.stringify(fwd));
  t.check("めくる：着けば素の一枚（形も薄さも残らない）", fwd.flipped && flat(fwd), JSON.stringify(fwd));
  const bk = await turn(-1, true);
  t.check("めくる：指のあいだは離れたぶんだけ（入る紙のほうが遠くて薄い）",
    !!bk.held && deep(bk.held.out) && deep(bk.held.in) && bk.held.in.o < bk.held.out.o, JSON.stringify(bk.held));
  t.check("めくる：指を離せば同じ滑りで着き、素の一枚", bk.flipped && bk.props === "opacity,scale" && flat(bk), JSON.stringify(bk));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const calmA = await turn(1, true), calmB = await turn(-1, false);
  await page.emulateMedia({ reducedMotion: null });
  t.check("めくる：動きを減らす設定では小さくも薄くもしない（終わりの姿だけ）",
    calmA.held && calmA.held.out.o === 1 && calmA.held.in.o === 1 && calmA.held.in.s === "none" && !calmA.props && flat(calmA) && !calmB.props && flat(calmB),
    JSON.stringify([calmA, calmB]));

  /* ---- ぱらぱら（構7③・docs/motion.md の辞書）：どこかの一日を押すと、紙が二枚払われて、行き先の頁が小さく薄くから着く。
     過ぎた日へは右へ払う。終われば印も紙も残らない（席を戻ったとき二度めくれない） ---- */
  const riffle = () => page.evaluate(async () => {
    KN.app.showScreen("archive");
    KN.screens.archive.goDay(KN.util.todayKey());
    await new Promise((ok) => setTimeout(ok, 900));
    const b = document.querySelector("#screen-archive .arc-any");
    if (!b) return { any: false };
    b.click();
    const car = document.querySelector("#screen-archive .day-car"), slide = car.querySelector(".day-slide");
    const ours = () => car.getAnimations({ subtree: true }).filter((a) => /^kn-riffle/.test(a.animationName || ""));
    const runs = ours();
    const keys = [...new Set(runs.flatMap((a) => a.effect.getKeyframes().flatMap((k) => Object.keys(k))))]
      .filter((k) => !["offset", "computedOffset", "easing", "composite"].includes(k)).sort().join(",");
    const land = runs.find((a) => a.effect.target === slide && !a.effect.pseudoElement);
    const top = runs.find((a) => a.effect.target === car && a.effect.pseudoElement === "::after");
    let mid = null;
    if (land && top) {
      runs.forEach((a) => { a.currentTime = top.effect.getComputedTiming().duration / 2; });
      const cs = getComputedStyle(slide);
      mid = { o: +(+cs.opacity).toFixed(3), s: cs.scale, x: new DOMMatrix(getComputedStyle(car, "::after").transform).m41 };
    }
    await new Promise((ok) => setTimeout(ok, KN.motion.ms("--m-swipe") * 3 + 400));
    const cs = getComputedStyle(slide);
    return { any: true, leaves: runs.filter((a) => a.effect.pseudoElement).length, keys, mid, mark: car.dataset.riffle || "",
      left: ours().length, end: { o: +cs.opacity, s: cs.scale }, after: getComputedStyle(car, "::after").content,
      went: !document.querySelector(`#screen-archive .day-slide.is-front:not(.is-past)`) };
  });
  const rf = await riffle();
  t.check("ぱらぱら：押すと紙が二枚払われ（過ぎた日へは右へ）、行き先の頁は小さく薄くから着く（transform・scale・opacity だけ）",
    rf.any && rf.leaves === 2 && /^(opacity|scale|transform)(,(opacity|scale|transform))*$/.test(rf.keys)
    && !!rf.mid && rf.mid.o < 1 && rf.mid.s !== "none" && +rf.mid.s < 1 && rf.mid.x > 0, JSON.stringify(rf));
  t.check("ぱらぱら：終われば印も紙も残らず、素の一枚（行き先は過ぎた日）",
    rf.any && rf.went && !rf.mark && !rf.left && rf.end.o === 1 && rf.end.s === "none" && rf.after === "none", JSON.stringify(rf));
  await page.emulateMedia({ reducedMotion: "reduce" });
  const rfCalm = await riffle();
  await page.emulateMedia({ reducedMotion: null });
  t.check("ぱらぱら：動きを減らす設定では払わない（終わりの姿だけ）",
    rfCalm.any && rfCalm.went && rfCalm.leaves === 0 && !rfCalm.mid && !rfCalm.mark, JSON.stringify(rfCalm));

  /* ---- 裏から届いた変更は、指と送りが止まってから一度だけ描く（app.js の changed。流れの実測は gesture-weight） ---- */
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(1100);   // ここまでの指と送りから離れる
  const W = await page.evaluate(async () => {
    const scr = KN.screens.todo, own = scr.render, nap = (ms) => new Promise((r) => setTimeout(r, ms)), out = { was: KN.app.waits.n };
    let n = 0;
    scr.render = function (...a) { n++; return own.apply(this, a); };
    const count = async (f) => { n = 0; await f(); return n; }, poke = () => KN.store.update(() => {});
    const roll = (k) => KN.app.scrollerOf(document.getElementById("screen-todo")).dispatchEvent(new Event(k));
    const touch = (k, on) => document.body.dispatchEvent(new TouchEvent(k, { bubbles: true, touches: on ? [new Touch({ identifier: 9, target: document.body })] : [] }));
    out.idle = await count(poke);
    out.during = await count(async () => { for (let i = 0; i < 6; i++) { roll("scroll"); if (i % 2) poke(); await nap(60); } });
    out.after = await count(async () => { roll("scrollend"); await nap(500); });
    out.mute = await count(async () => { roll("scroll"); poke(); await nap(700); });
    out.muteEnd = await count(() => nap(700));
    out.held = await count(async () => { touch("touchstart", true); poke(); await nap(400); });
    out.click = await count(async () => { touch("touchend", false); await nap(200); });
    out.off = await count(() => nap(400));
    out.own = await count(() => { roll("scroll"); document.body.dispatchEvent(new Event("change", { bubbles: true })); poke(); });
    out.rest = await count(() => nap(1300));
    out.waits = KN.app.waits.n - out.was;
    scr.render = own;
    return out;
  });
  t.check("裏から届いた変更：何も動いていなければ、その拍に描く", W.idle === 1, JSON.stringify(W));
  t.check("…送っている最中は描かず、送り終わったら一度だけ", W.during === 0 && W.after === 1, JSON.stringify(W));
  t.check("…送り終わりの合図が来なくても、1秒で一度描く", W.mute === 0 && W.muteEnd === 1, JSON.stringify(W));
  t.check("…指が載っているあいだと、離した指の click を待つあいだは描かず、そのあと一度だけ", W.held === 0 && W.click === 0 && W.off === 1, JSON.stringify(W));
  t.check("…自分の操作の結果は、送っている最中でもその拍に（あとから二度描かない）", W.own === 1 && W.rest === 0 && W.waits === 3, JSON.stringify(W));

  /* ---- アプリが自分で測る手ざわり（js/errlog.js。困ったときの記録の「操作」「描画」の行） ---- */
  {
    const m = await open({ touch: true }), p = m.page, cdp = await p.context().newCDPSession(p);
    const tap = async (x, y) => { await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await p.waitForTimeout(900); };
    const line = (k) => p.evaluate((k) => KN.errlog.text().split("\n").find((l) => l.startsWith(k)) || "", k);
    const dead = async () => Number((/反応なし (\d+)回/.exec(await line("操作")) || [0, -1])[1]);
    const at = await p.evaluate(() => {
      const mk = (id, left, f) => { const b = document.createElement("button"); b.id = id; b.textContent = id; b.style.cssText = `position:fixed;z-index:99999;top:300px;left:${left}px;width:80px;height:60px`; document.body.append(b); if (f) f(b); };
      mk("fine", 10); mk("eaten", 110, (b) => b.addEventListener("touchend", (e) => e.preventDefault(), { passive: false })); mk("gone", 210, (b) => b.addEventListener("pointerup", () => b.remove()));
      return [50, 150, 250];
    });
    await tap(at[0], 330); const fine = await dead();
    await tap(at[1], 330); const eaten = await dead();
    await tap(at[2], 330); const gone = await dead();
    t.check("返事の無い一押し：効いた釦と、手つきが受け取った指は数えず、click の来なかった釦だけを数える", fine === 0 && eaten === 0 && gone === 1, JSON.stringify([fine, eaten, gone]));
    /* 送っている最中に主の糸を 120ms ふさぐ → 送りの途切れに、席の名と長さで出る。 */
    await p.evaluate(async () => {
      const nap = (ms) => new Promise((r) => setTimeout(r, ms)), el = document.createElement("div");
      document.body.append(el);
      for (let i = 0; i < 12; i++) { el.dispatchEvent(new Event("scroll")); if (i === 6) { const t = performance.now(); while (performance.now() - t < 120); } await nap(30); }
    });
    const draw = await line("描画"), got = /スクロール (\d+)コマ中 遅延 (\d+)（最長 todo (\d+)ms）/.exec(draw);
    t.check("送りの途切れ：ふさいだ長さが、席の名と一緒に出る", !!got && +got[1] > 5 && +got[2] >= 1 && +got[3] >= 100, draw);
    const still = await p.evaluate(async () => { let n = 0; const own = window.requestAnimationFrame; await new Promise((r) => setTimeout(r, 900)); window.requestAnimationFrame = (f) => { n++; return own(f); }; await new Promise((r) => setTimeout(r, 600)); window.requestAnimationFrame = own; return n; });
    t.check("…何もしていないあいだは、測るためのコマも回さない", still === 0, String(still));
    t.check("測る頁でもエラーなし", !m.errors.length, m.errors.join(" / "));
    await m.browser.close();
  }

  t.check("エラーなし", errors.length === 0, errors.join(" / "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exit(1); });
