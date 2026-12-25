/* 起動の固まり（docs/improvements.md の C3）。

   CPU を4倍遅くして開き、起動のあいだの長い仕事（50ms を越えるもの）を数える。
   あわせて、消した昔の絵（色つきの icons-v2.js・手描きの「こと」・手描きの
   UIアイコン55個。2026年9月28日に削除）がどこにも残っていないこと、
   キーワード（`iconsV2Keys`。言葉だけで絵は無い）は変わらず引けることを見る。

   数字は機械で揺れるので、固まりの長さは「前より悪くなっていないか」の目安として
   出すだけ。落とすのは、昔の絵が残っているときと、絵が引けないとき。

   後半は配るときの束（bundle-build.js。docs/dev.md「配るときの束」）：まとめた版を route で開き、
   起動のエラー0・読む js は束だけ・KN の中身と各画面の要素数が元の版と同じかを見る（門に入っている）。
   束に入れる前に抜く注釈と字下げも、js は語と行、css は規則の字が元のままかを照らす。 */
const { open, checker } = require("./lib");

(async () => {
  const c = checker("startup");
  const loaded = [];
  const { browser, page, errors } = await open({
    before: async (ctx, page) => {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      page.on("request", (r) => { if (r.url().includes("/js/")) loaded.push(r.url().split("/js/")[1].split("?")[0]); });
      await page.addInitScript(() => {
        window.__long = [];
        new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration))))
          .observe({ type: "longtask", buffered: true });
      });
    },
  });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => ({
    long: window.__long,
    fcp: Math.round((performance.getEntriesByName("first-contentful-paint")[0] || {}).startTime || 0),
    v2: !!KN.iconsV2,
    sys: !!KN.iconSystem,
    keys: (KN.iconsV2Keys || []).length,
    hospital: KN.productIcons.findKey("病院に行く"),
    milk: KN.productIcons.findKey("牛乳"),
    mark: !!KN.store.productMark({ name: "牛乳", categoryId: "" }),
    hand: !!(KN.iconsTodo && (KN.iconsTodo.use || KN.iconsTodo.register)),
    legacy: KN.icons.has("legacy", "gear") || KN.icons.has("legacy", "scale"),
    scale: KN.icons.has("phosphor", "scale") && KN.icons.svg("scale").includes('data-ico="scale"'),
    emptyArt: Object.keys(KN.emptyArt || {}).sort().join(","),
  }));
  const total = r.long.reduce((a, b) => a + b, 0);
  console.log(`  長い仕事: [${r.long.join(", ")}] ms（合計 ${total}・最大 ${Math.max(0, ...r.long)}）`);
  console.log(`  読んだ js: ${loaded.length} 本・最初に描けたのは ${r.fcp}ms`);

  c.check("欄は、書いてなければ自動入力の候補を出させない（書いてあれば、そのまま）", await page.evaluate(() => { const { html, node, frag } = KN.util;
    return [...node(html`<div><input><textarea></textarea><input autocomplete="tel"></div>`).children].concat([...frag(html`<input>`).children]).map((x) => x.autocomplete).join() === "off,off,tel,off"; }));

  /* 頁が来るまでの一枚（暗い面だけ。index.html）：寸法が一画素でも違うと iPhone は使わないので、名前・寸法・当てる端末・地の色を照らす。 */
  {
    const fs = require("fs"), path = require("path"), root = path.join(__dirname, ".."), top = fs.readFileSync(path.join(root, "index.html"), "utf8");
    const bg = /theme-color" content="#(\w{6})" media="\(prefers-color-scheme: dark\)"/.exec(top)[1];
    const bad = [...top.matchAll(/<link rel="apple-touch-startup-image" media="([^"]*)" href="([^"]*)">/g)].filter(([, media, href]) => {
      const b = fs.readFileSync(path.join(root, href)), n = (k) => +new RegExp(`${k}: (\\d+)`).exec(media)[1], w = b.readUInt32BE(16), h = b.readUInt32BE(20), k = n("device-pixel-ratio");
      return !(media.includes("prefers-color-scheme: dark") && w === n("device-width") * k && h === n("device-height") * k && href.includes(`-${w}x${h}.`) && b.subarray(41, 44).toString("hex") === bg);
    });
    c.check("起動の一枚：寸法が端末とちょうど合い、暗い面の地の色", !bad.length && top.includes("apple-touch-startup-image"), bad.map((x) => x[2]).join());
  }
  c.check("起動でエラーが出ない", errors.length === 0, errors.join("\n"));
  c.check("色つきの絵（icons-v2.js）は無い", !loaded.includes("icons-v2.js") && !r.v2);
  c.check("絵の語彙（icon-system.js）は無い", !loaded.includes("icon-system.js") && !r.sys);
  c.check("手描きの「こと」（icons-todo-hand.js）と入れ替える口は無い", !loaded.includes("icons-todo-hand.js") && !r.hand);
  c.check("手描きのUIアイコン（icons-legacy.js）は無い", !loaded.includes("icons-legacy.js") && !r.legacy);
  c.check("キーワード（iconsV2Keys）は読んでいる", r.keys > 100, `${r.keys} 件`);
  c.check("新しい語で引ける（病院に行く → hospital）", r.hospital === "hospital", r.hospital);
  c.check("前からの語で引ける（牛乳）", !!r.milk, r.milk);
  c.check("品物の絵が出る", r.mark);
  c.check("体重計（Phosphor に無い一枚）は icons-phosphor.js から出る", r.scale);
  /* 名前の違う絵は黙って空になる（「仕事だけ」のボタンが、押せるのに見えなかった）。 */
  const fsx = require("fs"), dir = require("path").join(__dirname, "../js"), used = new Set();
  for (const f of fsx.readdirSync(dir).filter((x) => x.endsWith(".js") && !/^icons/.test(x))) {
    for (const m of fsx.readFileSync(`${dir}/${f}`, "utf8").matchAll(/\bicon\(\s*(?:[^()"]*\?\s*"([\w-]+)"\s*:\s*)?"([\w-]+)"/g)) { if (m[1]) used.add(m[1]); used.add(m[2]); }
  }
  const blank = await page.evaluate((ns) => ns.filter((n) => !KN.icons.svg(n)), [...used]);
  c.check("icon(\"…\") で呼ぶ絵は、みな描ける", used.size > 40 && !blank.length, blank.join(" ") || String(used.size));
  c.check("空の絵は使っている5枚だけ（social の house を含む）", r.emptyArt === "basket,donePad,house,notebook,priceTag", r.emptyArt);
  await browser.close();

  /* ---- まとめた版（bundle-build.js。配るときだけ束ねる）----
     束の中の1本が投げても後ろは走り、投げたものは setTimeout で window の error に届く（頁を開かずに確かめる）。 */
  const pack = require("../bundle-build");
  const vm = require("vm");
  const ran = [];
  const later = [];
  vm.runInContext([...pack.wrap("a.js", "ran.push('a'); throw new Error('a 落ちた');"), ...pack.wrap("b.js", "ran.push('b');")].join("\n"),
    vm.createContext({ ran, setTimeout: (f) => later.push(f) }));
  let rethrown = "";
  try { later.forEach((f) => f()); } catch (e) { rethrown = e.message; }
  c.check("束：1本が投げても次の本は走り、投げたものは後で投げ直す", ran.join() === "a,b" && later.length === 1 && rethrown === "a 落ちた", `${ran} ${later.length} ${rethrown}`);

  /* 注釈と字下げを抜いた js：語（種類・字・行の番号）が一つも違わない。抜けていること（注釈は権利の表示だけ）も見る。 */
  const eslintAt = (() => { try { return require.resolve("eslint"); } catch (_) { return require.resolve("/opt/node22/lib/node_modules/eslint"); } })();
  const espree = require(require.resolve("espree", { paths: [eslintAt] }));
  const wrong = [];
  let notes = 0;
  for (const f of fsx.readdirSync(dir).filter((x) => x.endsWith(".js") && !x.startsWith("_pack"))) {
    const src = fsx.readFileSync(`${dir}/${f}`, "utf8");
    try {
      const words = (text) => espree.tokenize(text, { ecmaVersion: "latest", loc: true, comment: true });
      const slim = pack.slimJs(src), x = words(src), y = words(slim);
      const key = (k) => k && `${k.type} ${k.value} ${k.loc.start.line}行`;
      const i = x.findIndex((k, n) => key(k) !== key(y[n]));
      if (i >= 0 || x.length !== y.length) wrong.push(`${f}：${key(x[i]) || "（元は終わり）"} → ${key(y[i]) || "（抜いたら終わり）"}`);
      if (src.split("\n").length !== slim.split("\n").length) wrong.push(`${f}：行の数`);
      notes += y.comments.filter((k) => !/copyright|licen[sc]e|©|ライセンス/i.test(k.value)).length;
    } catch (e) { wrong.push(`${f}：${e.message}`); }
  }
  c.check("束：注釈と字下げを抜いても、js の語と行は元のまま", !wrong.length, wrong.slice(0, 5).join("\n"));
  c.check("束：残る注釈は権利の表示だけ", notes === 0, `${notes} 個`);

  /* 元の版とまとめた版を同じように開き、起動のエラー0・KN の中身・各画面の要素数を比べる。
     まとめた版は頁の route で index.html と js/_pack*.js を差し替える（Service Worker は open() が止めている）。 */
  const built = pack.build();
  const SCREENS = ["list", "todo", "archive", "notes", "social", "diet", "prices", "settings"];
  const look = async (packed) => {
    let js = 0;
    const o = await open({
      before: async (ctx, pg) => {
        /* でたらめに引くもの（今日の問い・カード）で要素数が変わる（0.999 なら archive が +2。run 1833 で揺れた）。
           二回とも同じ順の疑似乱数に（id の取り違えが起きないよう、定数ではなく数列）。 */
        await pg.addInitScript(() => { let s = 12345; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });
        pg.on("request", (q) => { if (/\/js\/[^/?]+\.js/.test(q.url())) js++; });
        if (!packed) return;
        await pg.route(/\/index\.html(\?|$)/, (q) => q.fulfill({ contentType: "text/html; charset=utf-8", body: built.html }));
        await pg.route(/\/js\/_pack\d+\.js(\?|$)/, (q) => {
          const p = built.packs.find((x) => q.request().url().includes(`/js/${x.name}`));
          return p ? q.fulfill({ contentType: "text/javascript; charset=utf-8", body: p.text }) : q.fulfill({ status: 404, body: "" });
        });
        for (const f of built.css) await pg.route((u) => u.pathname.endsWith(`/${f.file}`), (q) => q.fulfill({ contentType: "text/css; charset=utf-8", body: f.text }));
      },
    });
    const kn = await o.page.evaluate(() => Object.keys(KN).sort().map((k) => `${k}:${KN[k] && typeof KN[k] === "object" ? Object.keys(KN[k]).length : typeof KN[k]}`).join(" "));
    /* 規則の字（注釈は元から入らない。--名前 の値だけ、書いたままの空白が残るので寄せる）。 */
    const css = await o.page.evaluate(() => [...document.styleSheets].filter((x) => x.href).map((x) => [...x.cssRules].map((r) => r.cssText).join("\n").replace(/\s+/g, " ")));
    const n = {};
    for (const s of SCREENS) {
      await o.page.evaluate((s) => KN.app.showScreen(s), s);
      /* 動きの終わりを決め打ちで待たない：要素数が3回続けて同じになるまで（上限3秒）。 */
      let last = -1, same = 0;
      for (let t = 0; t < 30 && same < 3; t++) {
        await o.page.waitForTimeout(100);
        const k = await o.page.evaluate((s) => document.querySelector(`.screen[data-screen="${s}"]`).querySelectorAll("*").length, s);
        same = k === last ? same + 1 : 0;
        last = k;
      }
      n[s] = last;
    }
    await o.browser.close();
    return { js, kn, css, n, errors: o.errors };
  };
  const a = await look(false);
  const b = await look(true);
  console.log(`  まとめた版: js ${a.js}本 → ${b.js}本（${built.packs.map((p) => `${p.name} ${pack_kb(p.text)}`).join("・")}）`);
  c.check("まとめた版：起動でエラーが出ない", b.errors.length === 0, b.errors.join("\n"));
  c.check("まとめた版：読む js は束だけ", b.js === built.packs.length, `${b.js} 本`);
  c.check("まとめた版：KN の中身が元と同じ", a.kn === b.kn, `元: ${a.kn}\n      束: ${b.kn}`);
  const off = a.css.findIndex((x, i) => x !== b.css[i]);
  const at = off < 0 ? 0 : [...a.css[off]].findIndex((x, i) => x !== (b.css[off] || "")[i]);
  c.check("まとめた版：css の規則が元と同じ", off < 0 && a.css.length === built.css.length && a.css.every((x) => x.length > 1000),
    off < 0 ? `${a.css.length} 本` : `${a.css[off].slice(Math.max(0, at - 60), at + 60)}\n → ${(b.css[off] || "").slice(Math.max(0, at - 60), at + 60)}`);
  for (const s of SCREENS) c.check(`まとめた版：${s} の要素数が元と同じ`, a.n[s] === b.n[s] && a.n[s] > 0, `元 ${a.n[s]}・束 ${b.n[s]}`);
  c.done();
})();

function pack_kb(s) { return `${Math.round(Buffer.byteLength(s) / 1024)}KB`; }
