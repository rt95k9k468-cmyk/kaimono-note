/* 読みやすさ（roadmap-seamless の N15）。門の外。
   明暗×文字の大きさ（標準・特大）×7画面で、出ている字を一つずつ数える：
   - コントラスト：字の色と後ろの塗りを重ねて WCAG の比。小さい字（24px 未満・太字は 18.66px 未満）は 4.5:1
     （後ろが写真・ガラス・模様のものは数えない——塗りが一色に決まらない）
   - 大きさ：11px 未満の字が無い（HIG の iOS の最小 11pt）
   - 潰れ：字のある箱の幅が 4px 未満になっていない（特大の「kg/週」が 1px になっていた）
   主な紙（用事・品物・daily の記録）と小窓の暦も開いて同じく数え、SVG の字は描かれた大きさで 11px を見る
   （docs/log/design-review.md の Y7）。
   名札（B3）：同じ巡りで一度、読み上げの木（ブラウザが組んだもの）を引き、押せるもの・打つ欄・絵・紙に名前が無いもの、
   記号だけの名前のものが 0（7画面と紙。からだの紙・ノート・さがすも開く）。Chromium だけ（CDP）。
   装い×書体の巡り（W9）：手帳5通り・モダン3通りを 393px・明・todo/list/archive で同じく数える。紙の色の四つも（health を足して）。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/legibility.js
   VIEW=375 で幅を変える（既定 375×667、10月10日の総点検と同じ）。 */
const { open, checker } = require("./lib");

const SCREENS = ["todo", "list", "archive", "diet", "notes", "prices", "settings"];

/* 段を待っているもの（docs/log/design-review.md）。数えて「待ち」と出すが、落とさない。直したらここから消す。 */
const WAIT = [
  [/^svg\.road-hours text\b/, "道の時の数字（道の太さの中に収まる字。段E の道と一緒に）"],
];
const waitOf = (b) => { const w = WAIT.find(([re]) => re.test(b.name)); return w && w[1]; };

/* 主な紙と小窓。[名前, いちばん上の一枚]。 */
const SHEETS = [["用事の紙", ".sheet.is-open"], ["新しい用事の紙", ".sheet.is-open"], ["品物の紙", ".sheet.is-open"],
  ["daily の記録の紙", ".sheet.is-open"], ["小窓の暦", ".note-pop.is-cal.is-open"]];

/* 名札だけ見る紙（からだ・ノート・さがす）。 */
const NAME_SHEETS = ["体重の紙", "食事の紙", "お酒の紙", "ノートの紙", "さがすの紙"];
const NAMED = new Set(["button", "link", "textbox", "searchbox", "checkbox", "radio", "switch", "tab", "combobox", "slider",
  "spinbutton", "menuitem", "option", "image", "dialog"]);
/** 読み上げの木で、名前の無いもの・記号だけの名前のもの。 */
async function unnamed(cdp) {
  const { nodes } = await cdp.send("Accessibility.getFullAXTree");
  const bad = [];
  for (const n of nodes) {
    const role = n.role && n.role.value;
    if (n.ignored || !NAMED.has(role)) continue;
    const name = ((n.name && n.name.value) || "").trim();
    if (name && !/^[\s×✕⋯…＋+\-−›‹<>・•↻✓→←↑↓|｜/]+$/.test(name)) continue;
    let what = role;
    if (n.backendDOMNodeId) {
      try {
        const { node } = await cdp.send("DOM.describeNode", { backendNodeId: n.backendDOMNodeId });
        const a = node.attributes || [], i = a.indexOf("class");
        what = `${role} ${node.nodeName.toLowerCase()}.${i >= 0 ? a[i + 1].trim().split(/\s+/).slice(0, 2).join(".") : ""}`;
      } catch (_) { /* もう外れた */ }
    }
    bad.push(name ? `${what}「${name}」` : what);
  }
  return [...new Set(bad)];
}

/* 頁の中で走る。紙を開く（tools/shots.js の --sheet と同じ開き方）。 */
async function openSheet(name) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const S = KN.store;
  if (name === "体重の紙" || name === "食事の紙" || name === "お酒の紙") {
    KN.app.showScreen("diet");
    await wait(400);
    const D = KN.screens.diet, today = KN.util.todayKey();
    if (name === "体重の紙") D.openWeightSheet(S.weightOfDay(today), today);
    else if (name === "食事の紙") D.openMealMemoSheet(today);
    else D.openDrinkSheet(today);
    return;
  }
  if (name === "ノートの紙") { KN.screens.notes.open("n-shelf0"); return; }
  if (name === "さがすの紙") { KN.searchAll.open("牛乳", "todo"); return; }
  if (name === "用事の紙" || name === "新しい用事の紙") {
    KN.app.showScreen("todo");
    await wait(400);
    KN.screens.todo.open(name === "用事の紙" ? S.get().todos.find((x) => x.time).id : null);
  } else if (name === "品物の紙") {
    KN.productSheet.open(S.get().products[0].id);
  } else if (name === "daily の記録の紙") {
    /* 今日を書く口は席3 の「いま」の筆（構4b。席1 に＋は無い）。 */
    KN.screens.archive.goDay(KN.util.todayKey());
    KN.app.showScreen("todo");
    await wait(400);
    document.querySelector("#screen-todo .tl-now-pen").click();
  } else {
    KN.app.showScreen("todo");
    await wait(400);
    KN.ui.popCalendar(document.querySelector(".screen.is-active button"), { onPick() {} });
  }
}

/* 頁の中で走る。見えている字の要素を集めて、だめなものだけ返す。sel を渡すと、いちばん上のその一枚だけ（紙・小窓）。 */
function measure(sel) {
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  /* color-mix() は color(srgb …)・oklab() などで返るので、書き方を問わず canvas に塗って読む。 */
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (s) => {
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = "rgba(0,0,0,0)"; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
  /* 後ろの塗り。上から下へ重ねていき、ガラス・絵・模様に当たったら「決まらない」。 */
  function backOf(el) {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== "none" || (cs.backdropFilter && cs.backdropFilter !== "none")
        || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== "none")) return null;
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
    }
    let base = [255, 255, 255];
    if (!layers.length || layers[layers.length - 1][3] < 1) {
      base = rgba(getComputedStyle(document.documentElement).backgroundColor).slice(0, 3);
    }
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  }
  const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
  const roots = sel ? [[...document.querySelectorAll(sel)].pop()].filter(Boolean)
    : [document.querySelector(".screen.is-active"), document.querySelector(".tabbar")].filter(Boolean);
  const bad = [];
  const seen = new Set();
  /* SVG の字（design-review の Y7）。描かれた大きさ＝字の大きさ×図の縮み。--fs-k は掛けない図なので、ここで別に数える。 */
  for (const root of roots) for (const el of root.querySelectorAll("svg text")) {
    if (!el.textContent.trim() || !el.checkVisibility || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const m = el.getScreenCTM();
    const px = parseFloat(getComputedStyle(el).fontSize) * (m ? Math.hypot(m.a, m.b) : 1);
    const own = String(el.className.baseVal).trim().split(/\s+/).filter(Boolean);
    const name = `svg.${String(el.parentNode.className.baseVal || "").trim().split(/\s+/)[0]} text${own.map((c) => "." + c).join("")}`;
    if (px < 10.95 && !seen.has("small" + name)) { seen.add("small" + name); bad.push({ kind: "small", name, text: el.textContent.trim().slice(0, 12), v: `${px.toFixed(1)}px` }); }
  }
  for (const root of roots) for (const el of root.querySelectorAll("*")) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own || el.closest("svg, .sr-only")) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= 0 || r.left >= innerWidth) continue; // 横は隣の紙。縦は送れば出るので数える
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || +cs.opacity === 0) continue;
    /* 祖先のどれかが見えていなければ数えない（畳んだもの・隣の紙）。 */
    if (!el.checkVisibility || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const name = "." + String(el.className && el.className.baseVal != null ? el.className.baseVal : el.className).trim().split(/\s+/).join(".");
    const text = el.textContent.trim().slice(0, 12);
    const px = parseFloat(cs.fontSize);
    const push = (kind, v) => { const k = kind + name; if (seen.has(k)) return; seen.add(k); bad.push({ kind, name, text, v }); };
    if (px < 10.95) push("small", `${px.toFixed(1)}px`);
    if (r.width < 4 && r.height > 0 && text.length > 1) push("squash", `${r.width.toFixed(1)}px`);
    const back = backOf(el);
    if (!back) continue;
    const fg = rgba(cs.color);
    const ink = over(fg, back);
    const a = lum(ink), b = lum(back);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.005) push("contrast", `${ratio.toFixed(2)}:1 ${hex(ink)} on ${hex(back)}`);
  }
  return bad;
}

const waits = new Map();
function waited(bad, where) {
  for (const b of bad) { const w = waitOf(b); if (w && !waits.has(w)) waits.set(w, `${where} ${b.name}「${b.text}」${b.v}`); }
}

(async () => {
  const t = checker("legibility");
  const w = +(process.env.VIEW || 375);
  const { browser, page, errors } = await open({ viewport: { width: w, height: w === 375 ? 667 : 844 } });

  /* 3週間ぶんの試しの記録。買うもの3つ（帯の数の札）・体重・お酒・時刻のある用事（道の端）・今日の頁の行。 */
  await page.evaluate(() => {
    const S = KN.store, U = KN.util;
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return U.dayKey(d); };
    ["牛乳", "卵", "食パン"].forEach((name) => { const p = S.addProduct({ name }); if (p) S.addItem(p.id); });
    for (let i = 20; i >= 0; i--) {
      S.addWeight({ day: day(i), time: "07:00", kg: 64 + Math.sin(i) * 0.6 - i * 0.03 });
      if (i % 3 === 0) S.addDrink({ day: day(i), time: "20:00", kind: "beer", ml: 350, abv: 5 });
    }
    S.addTodo({ title: "病院の予約", due: day(0), time: "10:00", minutes: 30 });
    S.addTodo({ title: "買いもの", due: day(0), time: "17:00", minutes: 30 });
    /* 頁の組み（構1）：言葉・よかったこと（山吹の面の上の明朝）・事実（墨2）・時刻の列を今日の daily に。 */
    const W = KN.diaryPosts.TAG;
    S.setDayLog(day(0), { memo: `06:50${W}\n朝の字\n\n08:10${W}\n\u2063よい字`, wake: "06:30" });
    S.addMeal({ day: day(0), time: null, slot: "lunch", items: [], memo: "そば" });
  });
  /* ノートの6つの棚（見出しの字は棚の色。空のホームには出ないので数えていなかった。10月17日、T1）。 */
  await page.evaluate(() => KN.notes.ready());
  await page.waitForFunction(() => KN.notes.state() === "on");
  await page.evaluate(async () => {
    const at = new Date().toISOString();
    await KN.notes.addMany(KN.noteOrganize.SHELVES.map((nb, i) => ({ id: `n-shelf${i}`, title: "ノート", body: "x", notebook: nb,
      tags: [], fav: false, createdAt: at, updatedAt: at, deletedAt: null })));
    KN.notes.setBooks(KN.noteOrganize.SHELVES);
  });

  const cdp = process.env.KN_BROWSER === "webkit" ? null : await page.context().newCDPSession(page);
  for (const theme of ["light", "dark"]) {
    for (const size of ["std", "xl"]) {
      const names = cdp && theme === "light" && size === "std";   // 名札は一度だけ
      await page.evaluate(({ theme, size }) => {
        if (theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
        else document.documentElement.removeAttribute("data-theme");
        /* 記録に書くだけでは --fs-k が付かない（付けるのは設定の画面と立ち上げ）。10月17日まで特大の回は標準を数えていた。 */
        KN.store.update((st) => { st.settings.textSize = size; });
        KN.app.applyTextSize(size);
      }, { theme, size });
      await page.waitForTimeout(1500); // 色の移り変わりが終わるまで
      for (const id of SCREENS) {
        await page.evaluate((id) => KN.app.showScreen(id), id);
        await page.waitForTimeout(500);
        const bad = await page.evaluate(measure);
        waited(bad, `${theme}・${size}・${id}`);
        for (const kind of ["contrast", "small", "squash"]) {
          const hit = bad.filter((b) => b.kind === kind && !waitOf(b));
          t.check(`${theme}・${size}・${id}：${{ contrast: "コントラスト不足", small: "11px 未満", squash: "潰れ" }[kind]}が0`,
            !hit.length, hit.map((b) => `${b.name}「${b.text}」${b.v}`).join(" / "));
        }
        if (names) { const no = await unnamed(cdp); t.check(`名札・${id}：名前の無いものが0`, !no.length, no.join(" / ")); }
      }
      /* 紙と小窓（design-review の Y7。用事の紙の頭 Y3 はここで漏れていた）。 */
      for (const [name, sel] of SHEETS) {
        await page.evaluate(openSheet, name);
        await page.waitForTimeout(900);
        const bad = await page.evaluate(measure, sel);
        waited(bad, `${theme}・${size}・${name}`);
        t.check(`${theme}・${size}・${name}：開いた`, await page.evaluate((s) => !!document.querySelector(s), sel));
        for (const kind of ["contrast", "small", "squash"]) {
          const hit = bad.filter((b) => b.kind === kind && !waitOf(b));
          t.check(`${theme}・${size}・${name}：${{ contrast: "コントラスト不足", small: "11px 未満", squash: "潰れ" }[kind]}が0`,
            !hit.length, hit.map((b) => `${b.name}「${b.text}」${b.v}`).join(" / "));
        }
        if (names) { const no = await unnamed(cdp); t.check(`名札・${name}：名前の無いものが0`, !no.length, no.join(" / ")); }
        await page.keyboard.press("Escape");
        await page.waitForTimeout(600);
        if (await page.evaluate((s) => !!document.querySelector(s), sel)) { await page.keyboard.press("Escape"); await page.waitForTimeout(600); }
      }
      for (const name of names ? NAME_SHEETS : []) {
        await page.evaluate(openSheet, name);
        await page.waitForTimeout(900);
        const up = await page.evaluate(() => !!document.querySelector(".sheet.is-open"));
        const no = await unnamed(cdp);
        t.check(`名札・${name}：開いて、名前の無いものが0`, up && !no.length, up ? no.join(" / ") : "開かない");
        for (let i = 0; i < 3 && await page.evaluate(() => !!document.querySelector(".sheet.is-open")); i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(600); }
      }
    }
  }
  /* iPhone の「コントラストを上げる」（N15 (b)）。オフでは既定のまま、オンでは灰の字と線が一段濃くなり、同じ数え方で0。
     帯は塗った面なので、オフでもオンでも透けない（2026年11月10日。前はガラスがオンで塞がるのを見ていた）。 */
  const probe = () => {
    const bar = document.querySelector(".tabbar");
    const glass = getComputedStyle(bar, "::before").backgroundColor;
    const root = getComputedStyle(document.documentElement);
    return { glass, t2: root.getPropertyValue("--c-text-2").trim(), t3: root.getPropertyValue("--c-text-3").trim(), line: root.getPropertyValue("--c-border").trim() };
  };
  await page.evaluate(() => { KN.store.update((st) => { st.settings.textSize = "std"; }); KN.app.applyTextSize("std"); });
  for (const theme of ["light", "dark"]) {
    await page.evaluate((theme) => {
      if (theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
      else document.documentElement.removeAttribute("data-theme");
    }, theme);
    await page.emulateMedia({ contrast: "no-preference" });
    await page.waitForTimeout(800);
    const off = await page.evaluate(probe);
    await page.emulateMedia({ contrast: "more" });
    await page.waitForTimeout(1500);
    const on = await page.evaluate(probe);
    const opaque = (s) => !/rgba|\/ ?0?\.\d|transparent/.test(s) || /\/ ?1\)/.test(s);
    t.check(`${theme}：オフの灰の字は既定（${theme === "dark" ? "#c2b9aa・#a39a8b" : "#5a5146・#6f6558"}）`,
      off.t2 === (theme === "dark" ? "#c2b9aa" : "#5a5146") && off.t3 === (theme === "dark" ? "#a39a8b" : "#6f6558"), JSON.stringify(off));
    t.check(`${theme}：帯は塗った面（オフでもオンでも透けない）`, opaque(off.glass) && opaque(on.glass) && off.glass !== "rgba(0, 0, 0, 0)", `${off.glass} / ${on.glass}`);
    t.check(`${theme}：オンで灰の字と線が変わる`, on.t2 !== off.t2 && on.t3 !== off.t3 && on.line !== off.line, JSON.stringify(on));
    for (const id of SCREENS) {
      await page.evaluate((id) => KN.app.showScreen(id), id);
      await page.waitForTimeout(500);
      const hit = (await page.evaluate(measure)).filter((b) => b.kind === "contrast");
      t.check(`コントラストを上げる・${theme}・${id}：コントラスト不足が0`, !hit.length,
        hit.map((b) => `${b.name}「${b.text}」${b.v}`).join(" / "));
    }
    await page.emulateMedia({ contrast: "no-preference" });
  }
  /* 装い×書体の巡り（redesign.md 11節 W9）。393px・明・主な3画面。手帳は本文3×見出し2のうち「明朝×本文と同じ」が
     「明朝×明朝」と同じ字になるので5通り、モダンは見出しが本文と同じなので3通り。 */
  {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.evaluate(() => { document.documentElement.removeAttribute("data-theme"); KN.store.update((st) => { st.settings.textSize = "std"; }); KN.app.applyTextSize("std"); });
    const COMBOS = [["now", "gothic", "mincho"], ["now", "gothic", "same"], ["now", "maru", "mincho"], ["now", "maru", "same"], ["now", "mincho", "mincho"],
      ["modern", "gothic", "mincho"], ["modern", "maru", "mincho"], ["modern", "mincho", "mincho"],
      /* 紙の色（手帳の明るい面。docs/look.md の「紙の色」）。色の多い health も見る。 */
      ["now", "gothic", "mincho", "pale"], ["now", "gothic", "mincho", "white"], ["now", "gothic", "mincho", "sora"], ["now", "gothic", "mincho", "anzu"]];
    for (const [attire, font, head, paper = "kinari"] of COMBOS) {
      await page.evaluate(({ attire, font, head, paper }) => {
        KN.store.update((st) => { st.settings.attire = attire; st.settings.font = font; st.settings.headFont = head; st.settings.paper = paper; });
        KN.app.applyLook(); KN.app.applyFont(font);
      }, { attire, font, head, paper });
      await page.waitForTimeout(1200);
      for (const id of paper === "kinari" ? ["todo", "list", "archive"] : ["todo", "list", "archive", "diet"]) {
        await page.evaluate((id) => KN.app.showScreen(id), id);
        await page.waitForTimeout(500);
        const bad = (await page.evaluate(measure)).filter((b) => !waitOf(b));
        t.check(`装い×書体・${attire}・${font}・見出し${head}${paper === "kinari" ? "" : `・紙${paper}`}・${id}：コントラスト・11px・潰れが0`, !bad.length,
          bad.map((b) => `${b.kind} ${b.name}「${b.text}」${b.v}`).join(" / "));
      }
    }
  }
  t.check("頁のエラーなし", !errors.length, errors.join(" | "));
  for (const [w, first] of waits) console.log(`  待ち ${w}：${first}`);
  await browser.close();
  t.done();
})();
