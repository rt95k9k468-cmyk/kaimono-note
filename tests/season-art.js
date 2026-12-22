/* 季節の絵（3.0 の E1、docs/roadmap-3.0.md・docs/season-art.md。2026年10月6日）。
   写真（Wikimedia Commons・img/season-photo/）と広重『名所江戸百景』（NDL・img/season/）、どちらも72候すべてに一枚ずつ。広重は MORE の46枚と日替わり（11月14日）。
   daily は写真、ノートは広重。どちらも字の後ろには敷かない。見るのは：
   - 72候のどれも絵と出どころ（題・作者・所蔵・URL・理由）を持ち、絵のファイルが揃っている。MORE も同じ。
     同じ候の中で日ごとに替わり、題・URL は118枚どれも重ならない
   - 72候のどれも色を持つ。隣の候と同じ色ではない（候ごとに変わる）
   - daily は候の名の下に、選んでいる日の候の色と写真（画面の縁まで）。過去の日を開けばその日の候
   - ノートのホームの終わりに、今日の広重が一枚。ノートの設定で外せる
   - 読めない絵（オフラインでまだ持っていない）では色だけ（data-season-img なし）
   - 出典の頭に NDL の求める一行
   - 置くのは daily とノートだけ（ほかのタブには無い）
   - 設定で外せる（既定は入）
   - 大きさ：img/season/ は1枚25KB・合計3MB、img/season-photo/ は1枚120KB・合計9MBまで。img/ 全体は .webp だけ・
     1枚180KB・合計12MBまで（門で見張る）
   - sw.js は絵を別の名前のキャッシュ（kaimono-note- で始めない）に覚え、activate で前の名前の置き場を消す
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/season-art.js */
const fs = require("fs");
const path = require("path");
const { open, checker } = require("./lib");

const ROOT = path.resolve(__dirname, "..");

(async () => {
  const c = checker("season-art");

  /* ---- 大きさ（ファイルだけ。門） ---- */
  const filesOf = (name, oneKB, allMB, re = /^k([0-6]\d|7[01])\.webp$/) => {
    const dir = path.join(ROOT, "img", name);
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.webp$/.test(f)) : [];
    const sizes = files.map((f) => fs.statSync(path.join(dir, f)).size);
    c.check(`${name}：1枚${oneKB}KBまで`, sizes.every((n) => n <= oneKB * 1024), JSON.stringify(files.filter((f, i) => sizes[i] > oneKB * 1024)));
    c.check(`${name}：合計${allMB}MBまで`, sizes.reduce((a, b) => a + b, 0) <= allMB * 1024 * 1024);
    c.check(`${name}：名前は k00〜k71`, files.every((f) => re.test(f)), JSON.stringify(files));
    return files;
  };
  const files = filesOf("season", 25, 3, /^k([0-6]\d|7[01])[bc]?\.webp$/);
  const photos = filesOf("season-photo", 120, 9);
  /* 構5：一年の一冊の升の写し（img/season-thumb・長辺 240px ほど。tools/season-art.js thumb）。72枚・1枚12KB・合計1MB */
  const thumbs = filesOf("season-thumb", 12, 1);
  c.check("season-thumb：写真と同じ72枚（k00〜k71）", thumbs.length === 72 && thumbs.every((f) => photos.includes(f)), String(thumbs.length));
  /* img/ 全体：新しい置き場を足しても、うっかり大きな PNG/JPG を置いても門で止まる（空は tests/sky.js も見る） */
  const all = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => e.isDirectory() ? walk(path.join(d, e.name)) : all.push(path.join(d, e.name)));
  walk(path.join(ROOT, "img"));
  c.check("img/：置くのは .webp だけ", all.every((f) => /\.webp$/.test(f)), JSON.stringify(all.filter((f) => !/\.webp$/.test(f)).map((f) => path.relative(ROOT, f))));
  c.check("img/：1枚180KBまで・合計12MBまで", all.every((f) => fs.statSync(f).size <= 180 * 1024)
    && all.reduce((a, f) => a + fs.statSync(f).size, 0) <= 12 * 1024 * 1024, `${(all.reduce((a, f) => a + fs.statSync(f).size, 0) / 1048576).toFixed(2)}MB`);
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const m = /const SEASON_CACHE = "([^"]+)"/.exec(sw);
  c.check("sw.js：絵と写真は別の名前のキャッシュ（kaimono-note- で始めない）", !!m && !m[1].startsWith("kaimono-note-")
    && /\/img\/season\//.test(sw) && /\/img\/season-photo\//.test(sw) && /\/img\/season-thumb\//.test(sw));
  /* 絵を同じ名前で描き直したら SEASON_CACHE の数を上げる。activate が前の置き場を消さないと、端末は古い絵を出し続ける */
  c.check("sw.js：activate が前の絵の置き場（kurashi-season- の別の名前）を消す", !!m && m[1].startsWith("kurashi-season-")
    && /k\.startsWith\("kurashi-season-"\) && k !== SEASON_CACHE/.test(sw));
  c.check("sw.js：絵は ASSETS に入れない", !/"img\/season/.test(sw.split("];")[0]));

  const { browser, page, errors } = await open({
    before: async (cx, p) => { await p.clock.setFixedTime(new Date(2026, 9, 6, 9, 0)); },
  });
  const wait = (ms) => page.waitForTimeout(ms);

  const pal = await page.evaluate(() => {
    const A = KN.seasonArt;
    const cs = Array.from({ length: 72 }, (_, k) => A.colorOf(k));
    return { cs, ok: cs.every((x) => /^#[0-9a-f]{6}$/.test(x)), same: cs.filter((x, k) => x === cs[(k + 1) % 72]).length,
             art: Object.keys(A.ART).length,
             bad: Object.entries(A.ART).filter(([k, a]) => !(a.file === A.fileOf(Number(k)) && a.title && a.author && a.holder
               && /^https:\/\/dl\.ndl\.go\.jp\/pid\/\d+$/.test(a.url) && a.why)).map(([k]) => k),
             photo: Object.keys(A.PHOTO).length,
             badPhoto: Object.entries(A.PHOTO).filter(([k, a]) => !(a.file === `img/season-photo/k${String(k).padStart(2, "0")}.webp`
               && a.title && a.author && a.why && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(a.url)
               && /^(CC0|Public domain|CC BY(-SA)? [\d.]+)$/.test(a.license))).map(([k]) => k),
             src: A.SOURCE,
             more: Object.values(A.MORE).flat().length,
             badMore: Object.entries(A.MORE).flatMap(([k, l]) => l.map((a, i) => [k, i, a])).filter(([k, i, a]) => !(
               a.file === A.fileOf(Number(k)).replace(".webp", "bc"[i] + ".webp") && a.title && a.author && a.holder
               && /^https:\/\/dl\.ndl\.go\.jp\/pid\/\d+$/.test(a.url) && a.why)).map(([k, i]) => `${k}-${i}`),
             uniq: new Set([...Object.values(A.ART), ...Object.values(A.MORE).flat()].map((a) => a.url)).size,
             /* 00 は三枚・02 は二枚・14 は一枚。続く日で回り、写真（daily）は回らない */
             days: [0, 2, 14].map((k) => ["2026-03-20", "2026-03-21", "2026-03-22", "2026-03-23"].map((d) => A.pick(A.ART, k, d).file)),
             photoDays: ["2026-03-20", "2026-03-21"].map((d) => A.pick(A.PHOTO, 0, d).file),
             };
  });
  c.check("MORE：46枚どれも絵と出どころ・名前は kNNb／kNNc", pal.more === 46 && pal.badMore.length === 0, JSON.stringify(pal.badMore));
  c.check("広重118枚の URL が重ならない", pal.uniq === 118, String(pal.uniq));
  c.check("同じ候で日替わり（三枚・二枚・一枚）・写真は一枚のまま", new Set(pal.days[0].slice(0, 3)).size === 3
    && pal.days[0][0] === pal.days[0][3] && new Set(pal.days[1]).size === 2 && pal.days[1][0] === pal.days[1][2]
    && new Set(pal.days[2]).size === 1 && pal.photoDays[0] === pal.photoDays[1], JSON.stringify(pal.days));
  c.check("72候すべてに絵と出どころ（題・作者・所蔵・URL・理由）", pal.art === 72 && pal.bad.length === 0, JSON.stringify(pal.bad));
  c.check("絵のファイルが118枚そろう", files.length === 118, String(files.length));
  c.check("72候すべてに写真と出どころ（題・作者・ライセンス・Commons の URL・理由）", pal.photo === 72 && pal.badPhoto.length === 0, JSON.stringify(pal.badPhoto));
  c.check("写真のファイルが72枚そろう", photos.length === 72, String(photos.length));
  c.check("出典の頭に NDL の求める一行", /^出典：国立国会図書館「NDLイメージバンク」\(https:\/\/www\.ndl\.go\.jp\/imagebank\)$/.test(pal.src || ""), pal.src);
  c.check("72候のどれも色を持つ", pal.ok && pal.cs.length === 72, JSON.stringify(pal.cs.slice(0, 4)));
  c.check("候ごとに色が変わる（隣と同じ色が無い）", pal.same === 0, String(pal.same));

  await page.click('.tab[data-tab="archive"]');
  await wait(700);
  const read = () => page.evaluate(() => {
    const el = document.querySelector("#screen-archive");
    const sheet = el.querySelector(".tl-sheet.is-daily"), art = el.querySelector(".arc-season-art");
    return {
      k: el.getAttribute("data-season"), img: el.hasAttribute("data-season-img"),
      c: el.style.getPropertyValue("--season-c"),
      /* 写真は候の札の ::before（名の下に、画面の縁まで）。 */
      bg: art ? getComputedStyle(art, "::before").backgroundImage : "", fill: art ? getComputedStyle(art, "::before").backgroundColor : "",
      wide: art ? Math.round(parseFloat(getComputedStyle(art, "::before").width)) - innerWidth : -99,
      sheetBg: sheet ? getComputedStyle(sheet).backgroundImage : "",
      want: KN.season.of(KN.screens.archive.day()).k,
      color: KN.seasonArt.colorOf(KN.season.of(KN.screens.archive.day()).k),
    };
  });
  let r = await read();
  c.check("daily に今日の候の色（10/6 は秋分の末候）。読めるまで写真の所は候の色", r.k === String(r.want) && r.c === r.color && r.fill !== "rgba(0, 0, 0, 0)", JSON.stringify(r));
  await page.waitForFunction(() => document.querySelector("#screen-archive").hasAttribute("data-season-img"), null, { timeout: 5000 }).catch(() => {});
  r = await read();
  c.check("今日の候の写真が読めて、候の名の下に縁まで出る", r.img && r.wide >= 0 && r.bg.includes(`/img/season-photo/k${String(r.want).padStart(2, "0")}.webp`), `${r.wide} ${r.bg.slice(0, 200)}`);
  /* 相対 URL は var() を使う css/screens.css から解決され css/img/season/… の 404 になる（10/6 まで絵が出ていなかった） */
  const imgUrl = (/url\("([^"]+)"\)/.exec(r.bg) || [])[1] || "";
  c.check("絵の URL は配信元の img/season/（css/ の下ではない）・読める", !/\/css\/img\//.test(imgUrl)
    && await page.evaluate((u) => fetch(u).then((x) => x.ok, () => false), imgUrl), imgUrl);
  c.check("紙の地には敷かない（字の後ろに絵を置かない）", r.sheetBg === "none", r.sheetBg.slice(0, 120));
  c.check("ほかのタブには敷かない", await page.evaluate(() =>
    ["todo", "list", "diet"].every((s) => !document.querySelector(`#screen-${s}`).hasAttribute("data-season"))));

  /* ノートには、ホームの終わりに今日の広重を一枚 */
  await page.click('.tab[data-tab="notes"]');
  await page.waitForFunction(() => document.querySelector("#screen-notes").hasAttribute("data-season-img"), null, { timeout: 5000 }).catch(() => {});
  const readNotes = () => page.evaluate(() => {
    const el = document.querySelector("#screen-notes");
    /* 絵はホームの終わりに一枚（.notes-ground の ::after）。字の後ろには敷かない。 */
    const end = el.querySelector(".notes-ground.is-home"), cs = end && getComputedStyle(end, "::after");
    return { k: el.getAttribute("data-season"), img: el.hasAttribute("data-season-img"), ground: getComputedStyle(el).backgroundImage,
             bg: cs ? cs.backgroundImage : "", h: cs ? parseFloat(cs.height) : 0, head: document.getElementById("head").hasAttribute("data-season"),
             want: KN.season.of(KN.util.todayKey()).k, c: el.style.getPropertyValue("--season-c") };
  });
  let rn = await readNotes();
  c.check("ノートはホームの終わりに今日の広重を一枚（字の後ろには敷かない・帯には置かない）", !rn.head && rn.k === String(rn.want) && rn.img && rn.c === await page.evaluate((k) => KN.seasonArt.colorOf(k), rn.want)
    && rn.ground === "none" && rn.bg.includes(`/img/season/k${String(rn.want).padStart(2, "0")}.webp`) && !/gradient/.test(rn.bg) && rn.h > 150, JSON.stringify(rn).slice(0, 240));
  await page.evaluate(() => { KN.store.update((s) => { s.settings.notesSeasonArt = false; }); KN.screens.notes.render(); });
  c.check("ノートの設定で外せば敷かない（daily はそのまま）", await page.evaluate(() => !document.querySelector("#screen-notes").hasAttribute("data-season")
    && document.querySelector("#screen-archive").hasAttribute("data-season")));
  await page.evaluate(() => { KN.store.update((s) => { delete s.settings.notesSeasonArt; }); KN.screens.notes.render(); });
  c.check("ノートも既定は入", await page.evaluate(() => document.querySelector("#screen-notes").hasAttribute("data-season")));
  /* 前の装いの値（モダン）が残っていても、絵は替わらない（装いはもう読まない）。 */
  await page.evaluate(() => { KN.store.update((s) => { s.settings.attire = "modern"; }); KN.app.applyLook(); KN.screens.notes.render(); });
  await wait(600);
  const md = await page.evaluate(() => ({
    daily: getComputedStyle(document.querySelector("#screen-archive .arc-season-art"), "::before").backgroundImage,
    notes: getComputedStyle(document.querySelector("#screen-notes .notes-ground.is-home"), "::after").backgroundImage,
    credits: KN.seasonArt.credits("notes").length,
  }));
  c.check("前の装いの値が残っていても、daily は写真・ノートは広重のまま（出典の一覧も）", /season-photo\/k\d\d\.webp/.test(md.daily) && /\/img\/season\/k/.test(md.notes) && md.credits > 0,
    JSON.stringify(md).slice(0, 200));
  await page.evaluate(() => { KN.store.update((s) => { s.settings.attire = "now"; }); });
  c.check("既定は入", await page.evaluate(() => document.querySelector("#screen-archive").hasAttribute("data-season")));


  /* 過ぎた日も扉（11月29日）。額から全面へ膨らむのは先の日の小さな札だけになり、そこは触れないので外した。 */
  await page.evaluate(() => { KN.app.showScreen("archive"); KN.screens.archive.goDay(KN.util.shiftDay(KN.util.todayKey(), -3)); });
  await wait(1200);
  c.check("daily に評価の言葉を出さない", await page.evaluate(() => !/目標|連続|平均|先月/.test(document.querySelector("#screen-archive").textContent)));
  c.check("ページのエラーが無い", errors.length === 0, errors.join(" / "));
  await browser.close();
  c.done();
})();
