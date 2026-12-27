/* 刷り色と紙の色（設定 → 表示・操作 → 色。base.css の「刷り色」「紙の色」・docs/look.md）。2026年12月22日に装い二つ・基調色九つから替えた。
   - 刷り色（settings.ink）は「曜日」が既定：見ている日の曜日で data-accent が d0（日・祝）〜 d6（土）。日を送れば変わり、今日へ戻れば戻る。
     ほかは墨（札なし）と、選んだ一色（八つ＋季節。季節は今日の節気を data-sekki に）
   - 色と紙の規則は札（カスタムプロパティ）だけを書く。形を変える規則を色ごとに作らない
   - どの刷り色×紙×明暗でも、字 4.5 以上（地の上・塗りの上・薄い地の上）、図と絵 3 以上
   - 紙の色（settings.leaf）は五つ：白（既定・札なし）・象牙・生成り・空色・杏色。明るい面だけに効く
   - 前の見た目の値（attire・accent・paper・headFont）は読まず、書き換えず、消さない。知らない値は既定へ（reconcile）
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/attire.js */
const fs = require("fs");
const path = require("path");
const { open, checker } = require("./lib");

(async () => {
  const t = checker("attire");

  /* 画面を開かない見張り：色と紙の規則は札だけを書く（同じ札を持つ設定の見本 `.accent-dot` は別）。 */
  {
    const bad = [];
    for (const f of ["base.css", "components.css", "screens.css"]) {
      const css = fs.readFileSync(path.join(__dirname, "..", "css", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!/\[data-(attire|accent|paper|sekki|head)\b/.test(m[1]) || /\.accent-dot/.test(m[1])) continue;
        const loose = m[2].split(";").map((d) => d.trim()).filter((d) => d && !d.startsWith("--"));
        if (loose.length) bad.push(`${f} ${m[1].trim().replace(/\s+/g, " ").slice(0, 60)} { ${loose[0]} }`);
      }
    }
    t.check("刷り色と紙の規則は札だけを書く（形を変える規則を作らない）", !bad.length, bad.slice(0, 3).join(" | "));
  }

  /* 水曜の昼に開く（祝日でない週。2026-06-10 水）。 */
  const { browser, page, errors } = await open({ before: async (cx, p) => { await p.clock.setFixedTime(new Date("2026-06-10T12:00:00+09:00")); } });
  const attr = (n = "data-accent") => page.evaluate((n) => document.documentElement.getAttribute(n), n);
  const v = (name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  const set = () => page.evaluate(() => { const s = KN.store.get().settings; return { ink: s.ink, leaf: s.leaf, attire: s.attire, accent: s.accent, paper: s.paper, headFont: s.headFont }; });
  const ink = (id) => page.locator(`.set-layer:last-child .js-accents .accent-dot[data-accent="${id}"]`);
  const leaf = (id) => page.locator(`.set-layer:last-child .js-papers .accent-dot[data-paper="${id}"]`);
  const count = (sel) => page.locator(`.set-layer:last-child ${sel}`).count();
  const toSettings = async () => {
    await page.evaluate(() => KN.app.showScreen("settings"));
    await page.waitForTimeout(500);
    await page.locator(".set-layer:last-child .set-row", { hasText: "表示と操作" }).first().click();
    await page.waitForTimeout(600);
  };
  const reload = async () => {
    await page.waitForTimeout(300);
    await page.reload();
    await page.waitForFunction(() => window.KN && KN.store && KN.app);
    await page.waitForTimeout(300);
  };

  /* ---- 既定：曜日の色と白い紙 ---- */
  const s0 = await set();
  t.check("既定は「曜日」と白（どちらの札も、紙には付けない）", s0.ink === "day" && s0.leaf === "white" && (await attr("data-paper")) === null && (await v("--c-bg")) === "#ffffff", JSON.stringify(s0));
  t.check("今日（水曜）は d3", (await attr()) === "d3" && (await v("--c-primary")) === (await v("--a-p")), await attr());
  const week = await page.evaluate(async () => {
    const out = [];
    KN.app.showScreen("todo");
    for (let i = -3; i <= 3; i++) {
      const d = KN.util.addDays ? KN.util.addDays(KN.util.todayKey(), i) : KN.util.dayKey(new Date(Date.now() + i * 864e5));
      KN.app.applyInk(d);
      out.push([d, document.documentElement.getAttribute("data-accent")]);
    }
    KN.app.applyInk("2026-05-05");   // こどもの日（火）
    out.push(["祝", document.documentElement.getAttribute("data-accent")]);
    KN.app.applyInk(KN.util.todayKey());
    out.push(["戻", document.documentElement.getAttribute("data-accent")]);
    return out;
  });
  t.check("見ている日の曜日で替わる（日 d0 〜 土 d6・祝日は日曜と同じ）・今日へ戻れば戻る", week.map((x) => x[1]).join() === "d0,d1,d2,d3,d4,d5,d6,d0,d3", JSON.stringify(week));
  await page.evaluate(() => KN.app.showScreen("todo"));
  await page.waitForTimeout(400);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(700);
  const next = await page.evaluate(() => ({ a: document.documentElement.getAttribute("data-accent"), title: document.querySelector(".topbar-title").textContent.trim(), p: document.querySelector("#head .day-d").style.getPropertyValue("--p") }));
  t.check("画面で次の日へ送ると、題と一緒に刷り色も替わる", next.a === "d4" && /11/.test(next.title), JSON.stringify(next));
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(700);
  t.check("戻せば今日の色", (await attr()) === "d3");

  /* 日の数字は時間ぶん満ちる（--p：過ぎた日 100%・今日は 分/1440・先の日 0%）。暦の数字の太さは、その日に入っている時間（data-load 0〜4）。
     済ませたものも数え、毎日のくり返しは数えない（評価ではないので、色でも数でも言わない。docs/redesign.md 4節）。 */
  const fillNow = () => page.evaluate(() => [document.querySelector("#head .day-d").style.getPropertyValue("--p"), `${Math.round((new Date().getHours() * 60 + new Date().getMinutes()) / 14.4)}%`]);
  const f0 = await fillNow();
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(700);
  const f1 = await fillNow();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(700);
  t.check("日の数字：今日はいまの時刻ぶん、先の日は線だけ、過ぎた日は満ちている", f0[0] === f0[1] && next.p === "0%" && f1[0] === "100%", JSON.stringify([f0, next.p, f1]));
  const load = await page.evaluate(async () => {
    const S = KN.store, U = KN.util, k = (n) => U.shiftDay(U.todayKey(), n), L = () => [1, 2, 3, 4, 5].map((n) => KN.plan.loadOf(k(n))).join("");
    const ids = [], add = (x) => { const t = S.addTodo(x); ids.push(t.id); return t; }, out = [L()];
    add({ title: "甲", due: k(1), time: "10:00", minutes: 60 });
    add({ title: "乙", due: k(2), time: "10:00", minutes: 240 });
    add({ title: "丙", due: k(3), time: "10:00", minutes: 240 }); add({ title: "丁", due: k(3), kind: "event" });
    add({ title: "毎日", due: k(4), time: "08:00", minutes: 60, repeat: "daily" });
    add({ title: "泊まり", due: k(4), endDay: k(5), kind: "event" });
    out.push(L()); S.toggleTodo(ids[1]); out.push(L());
    KN.app.showScreen("todo"); await new Promise((r) => setTimeout(r, 500));
    const fw = [...document.querySelectorAll("#screen-todo .cal-day[data-load], #cal .cal-day[data-load], .cal-day[data-load]")].filter((e) => e.getClientRects().length).map((e) => `${e.dataset.load}:${getComputedStyle(e.querySelector(".cal-n")).fontWeight}`);
    ids.forEach((id) => S.removeTodo(id)); out.push(L());
    return { out, fw: [...new Set(fw)].sort().join(" ") };
  });
  t.check("その日の埋まり具合は五段（一時間・三時間・六時間で一段ずつ）。済ませても軽くならず、毎日のくり返しは数えない", load.out.join() === "00000,13433,13433,00000", JSON.stringify(load));
  t.check("暦の数字の太さが、その段で変わる（400〜800）", /0:400/.test(load.fw) && new Set(load.fw.split(" ").map((x) => x.split(":")[1])).size >= 3, load.fw);

  /* ---- どの組み合わせでも読める ---- */
  const low = await page.evaluate(() => {
    const root = document.documentElement, was = root.getAttribute("data-accent"), out = [];
    const probe = document.createElement("i");
    document.body.append(probe);
    const rgb = (name) => { probe.style.color = `var(${name})`; const c = getComputedStyle(probe).color, n = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); return /^color\(/.test(c) ? n.map((x) => x * 255) : n; };
    const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const k = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const PAIRS = [["--c-primary", "--c-bg", 4.5], ["--c-ink", "--c-bg", 4.5], ["--c-text-on", "--c-primary-fill", 4.5], ["--c-primary-ink", "--c-primary-soft", 4.5], ["--c-text", "--c-primary-soft", 4.5], ["--c-text-2", "--c-primary-soft", 4.5],
      ["--c-text-3", "--c-bg", 4.5], ["--c-text-2", "--c-surface-2", 4.5], ["--c-fig", "--c-bg", 3], ["--c-now", "--c-bg", 3]];
    const ids = ["d0", "d1", "d2", "d3", "d4", "d5", "d6", ...KN.store.ACCENTS.map((a) => a.id).filter((x) => x !== "day")];
    let n = 0;
    for (const th of [null, "dark"]) {
      if (th) root.setAttribute("data-theme", th); else root.removeAttribute("data-theme");
      for (const p of th ? ["white"] : KN.store.PAPERS.map((x) => x.id)) {
        if (p === "white") root.removeAttribute("data-paper"); else root.setAttribute("data-paper", p);
        for (const id of ids) for (let s = 0; s < (id === "season" ? 24 : 1); s++) {
          if (id === "sumi") root.removeAttribute("data-accent"); else root.setAttribute("data-accent", id);
          if (id === "season") root.setAttribute("data-sekki", String(s)); else root.removeAttribute("data-sekki");
          n++;
          const bad = PAIRS.filter(([a, b, need]) => k(a, b) < need);
          if (bad.length) out.push(`${th || "light"} ${p} ${id}${id === "season" ? s : ""}: ${bad.map(([a, b]) => `${a}/${b} ${k(a, b).toFixed(2)}`).join(" ")}`);
        }
      }
    }
    root.removeAttribute("data-theme"); root.removeAttribute("data-paper"); root.removeAttribute("data-sekki");
    root.setAttribute("data-accent", was);
    probe.remove();
    return { out, n };
  });
  t.check("刷り色（曜日の七つ・墨・八つ・季節の24）×紙の五つと暗い面：字 4.5・図 3 以上", low.n === 40 * 6 && !low.out.length, `${low.n} 通り ${low.out.length} ${low.out.slice(0, 6).join(" | ")}`);

  /* ---- 設定で選ぶ：押したその場で変わり、読み直しても残る ---- */
  await toSettings();
  t.check("刷り色は十一・紙の色は五つ。装いと見出しの書体は出さない", (await count(".js-accents .accent-dot")) === 11 && (await count(".js-papers .accent-dot")) === 5
    && (await count(".attire-pick[data-pick]")) === 0 && (await count(".seg-btn[data-head]")) === 0);
  t.check("「曜日」と「白」が選ばれている", (await ink("day").getAttribute("aria-pressed")) === "true" && (await leaf("white").getAttribute("aria-pressed")) === "true");
  await ink("blue").click();
  await page.waitForTimeout(300);
  t.check("藍を押すとその場で藍になり、記録に残る", (await attr()) === "blue" && (await v("--c-primary")) === "#2b5a8c" && (await set()).ink === "blue" && (await ink("blue").getAttribute("aria-pressed")) === "true", `${await attr()} ${await v("--c-primary")}`);
  t.check("見本の丸は、その色の実際の値と同じ", await page.evaluate(() => {
    const root = document.documentElement, was = root.getAttribute("data-accent");
    const ok = KN.store.ACCENTS.filter((a) => !["day", "sumi", "season"].includes(a.id)).every((a) => { root.setAttribute("data-accent", a.id); return getComputedStyle(root).getPropertyValue("--c-primary").trim() === a.swatch; });
    root.setAttribute("data-accent", was);
    return ok;
  }));
  await leaf("anzu").click();
  await page.waitForTimeout(300);
  t.check("杏色を押すとその場で地が替わる", (await attr("data-paper")) === "anzu" && (await v("--c-bg")) === "#fff8f1" && (await set()).leaf === "anzu", `${await attr("data-paper")} ${await v("--c-bg")}`);
  t.check("暗い面では紙の札が効かない", await page.evaluate(() => {
    const root = document.documentElement, TOK = ["--c-bg", "--c-surface", "--c-surface-2", "--c-border", "--c-text", "--c-text-3"];
    const vals = () => TOK.map((n) => getComputedStyle(root).getPropertyValue(n).trim()).join(" ");
    root.setAttribute("data-theme", "dark");
    const on = vals(); root.removeAttribute("data-paper"); const off = vals();
    root.setAttribute("data-paper", "anzu"); root.removeAttribute("data-theme");
    return on === off;
  }));
  await reload();
  t.check("読み直しても藍と杏色のまま（曜日を送っても替わらない）", (await attr()) === "blue" && (await attr("data-paper")) === "anzu" && await page.evaluate(() => { KN.app.applyInk("2026-06-14"); const ok = document.documentElement.getAttribute("data-accent") === "blue"; KN.app.applyInk(KN.util.todayKey()); return ok; }));
  await toSettings();
  await ink("season").click();
  await page.waitForTimeout(300);
  const sekki = await page.evaluate(() => String(Math.floor(KN.season.of(KN.util.todayKey()).k / 3)));
  t.check("季節で札と今日の節気が付く", (await attr()) === "season" && (await attr("data-sekki")) === sekki, `${await attr("data-sekki")} / ${sekki}`);
  await ink("sumi").click();
  await page.waitForTimeout(300);
  t.check("墨は札なし（節気も外れる）", (await attr()) === null && (await attr("data-sekki")) === null && (await v("--c-primary")) === "#15171a");
  await ink("day").click();
  await leaf("white").click();
  await page.waitForTimeout(300);
  t.check("「曜日」と「白」へ戻る", (await attr()) === "d3" && (await attr("data-paper")) === null);

  /* ---- 前の見た目の値は、読まず・書き換えず・消さない ---- */
  const OLD = { attire: "washi-enji", accent: "rose", paper: "kinari", headFont: "same" };
  await page.evaluate((o) => KN.store.update((s) => { Object.assign(s.settings, o); }), OLD);
  await reload();
  const s1 = await set();
  t.check("前の装い・基調色・紙・見出しの値はそのまま残り、見た目は変わらない", Object.keys(OLD).every((k) => s1[k] === OLD[k]) && (await attr()) === "d3" && (await attr("data-paper")) === null, JSON.stringify(s1));

  /* ---- 知らない値・値の無い古い記録 ---- */
  await page.evaluate(() => KN.store.update((s) => { s.settings.ink = "neon"; s.settings.leaf = "neon"; }));
  await reload();
  const s2 = await set();
  t.check("知らない値は「曜日」と白へ（reconcile）", s2.ink === "day" && s2.leaf === "white" && (await attr()) === "d3", JSON.stringify(s2));
  await page.evaluate(() => KN.store.update((s) => { delete s.settings.ink; delete s.settings.leaf; }));
  await reload();
  const s3 = await set();
  t.check("値の無い古い記録も「曜日」と白で開く", s3.ink === "day" && s3.leaf === "white" && (await attr()) === "d3", JSON.stringify(s3));

  t.check("エラーが出ない", !errors.length, errors.join(" / "));
  await browser.close();
  t.done();
})();
