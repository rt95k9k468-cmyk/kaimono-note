/* 3か所の登録（R21）。読むだけ・ブラウザは使わない。

   新しい .js は index.html（<script src>）・sw.js（ASSETS）・build-standalone.js（JS）の
   3か所に要る（CLAUDE.md）。一つだけ足し忘れると、電波のある試験では通り、iPhone で
   電波の無いときにだけ壊れる（sw.js の控えに無いので）。それを見る。

   厳密に言うと：三つが**同じ順で間違っている**もの（R15 の drinks.js の順）は、ここでは
   捕まらない。捕まえるのは restore-practice などの動かす試験。 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { checker } = require("./lib");

const ROOT = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

/** `const NAME = [ ... ];` の中の字だけを順に拾う。 */
function arrayOf(src, name) {
  const m = src.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
  if (!m) throw new Error(`${name} が見つからない`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
function firstDiff(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return `${i + 1}番目：${a[i] || "（なし）"} ／ ${b[i] || "（なし）"}`;
  }
  return "";
}

const t = checker("registry");

const index = read("index.html");
const sw = read("sw.js");
const build = read("build-standalone.js");

const indexJs = [...index.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
const indexCss = [...index.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
const indexLinks = [...index.matchAll(/<link rel="(icon|manifest|apple-touch-icon)" href="([^"]+)"/g)]
  .map((m) => ({ rel: m[1], href: m[2] }));
const assets = arrayOf(sw, "ASSETS");
const assetsJs = assets.filter((a) => a.startsWith("js/"));
const assetsCss = assets.filter((a) => a.startsWith("css/"));
const buildJs = arrayOf(build, "JS");
const buildCss = arrayOf(build, "CSS");
const files = fs.readdirSync(path.join(ROOT, "js")).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`);

t.check(`index.html が読むスクリプトは js/ だけ（${indexJs.length}本）`,
  indexJs.length > 0 && indexJs.every((s) => s.startsWith("js/")),
  indexJs.filter((s) => !s.startsWith("js/")).join(", "));
t.check("sw.js の ASSETS の js が index.html と同じ並び", same(indexJs, assetsJs), firstDiff(indexJs, assetsJs));
t.check("build-standalone.js の JS が index.html と同じ並び", same(indexJs, buildJs), firstDiff(indexJs, buildJs));

const notLoaded = files.filter((f) => !indexJs.includes(f));
t.check("js/ のファイルがどれも index.html に載っている", !notLoaded.length, notLoaded.join(", "));
const missing = indexJs.filter((f) => !files.includes(f));
t.check("index.html の読むファイルがどれも js/ にある", !missing.length, missing.join(", "));
const dup = indexJs.filter((f, i) => indexJs.indexOf(f) !== i);
t.check("同じスクリプトを二度読まない", !dup.length, dup.join(", "));

t.check(`css が三つとも同じ並び（${indexCss.length}枚）`,
  indexCss.length > 0 && same(indexCss, assetsCss) && same(indexCss, buildCss),
  `index ${indexCss.join(",")} / sw ${assetsCss.join(",")} / build ${buildCss.join(",")}`);

/* 絵と manifest。apple-touch-icon は、ホーム画面に置くとき（電波のあるとき）にだけ
   読まれるので、控えに無くてよい。 */
const offlineLinks = indexLinks.filter((l) => l.rel !== "apple-touch-icon");
const linkMissing = offlineLinks.filter((l) => !assets.includes(l.href)).map((l) => l.href);
t.check("index.html の絵・manifest が ASSETS にある", offlineLinks.length >= 2 && !linkMissing.length,
  linkMissing.join(", "));
t.check("ASSETS に入口（./ と index.html）がある", assets.includes("./") && assets.includes("index.html"));

const absent = assets.filter((a) => a !== "./" && !fs.existsSync(path.join(ROOT, a)));
t.check("ASSETS のファイルがどれも在る（無いと、入れるときに黙って飛ばされる）", !absent.length, absent.join(", "));
const dupAssets = assets.filter((a, i) => assets.indexOf(a) !== i);
t.check("ASSETS に同じものが二度無い", !dupAssets.length, dupAssets.join(", "));

const testsIn = [...assets, ...buildJs].filter((a) => a.startsWith("tests/"));
t.check("試験の台本はサイトの登録に入っていない", !testsIn.length, testsIn.join(", "));

/* sw.js が文として読めるか（2026年9月29日、置き換えの残りで sw.js が壊れ、Service Worker
   ごと入らなくなった——手元の bell 試験で捕まえた）。門でも見る。 */
{
  let err = "";
  try { new (require("vm").Script)(fs.readFileSync(path.join(ROOT, "sw.js"), "utf8"), { filename: "sw.js" }); }
  catch (e) { err = String(e); }
  t.check("sw.js が文として読める", !err, err);
}

/* Actions は SHA に留め、試験の道具は lock どおりに入れる（監-10、2026年11月23日）。動くタグは
   持ち主が差し替えれば黙って中身が変わる。上げるときは SHA と「# vX.Y.Z」を一緒に。 */
{
  const dir = path.join(ROOT, ".github/workflows");
  const wf = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
  const loose = [], noLock = [];
  for (const f of wf) {
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of src.matchAll(/^\s*-?\s*uses:\s*(\S+)(.*)$/gm)) {
      if (!/@[0-9a-f]{40}$/.test(m[1]) || !/#\s*v\d+\.\d+\.\d+/.test(m[2])) loose.push(`${f}: ${m[1]}`);
    }
    if (/npm install\b/.test(src)) noLock.push(f);
  }
  t.check(`Actions がどれも SHA ＋「# vX.Y.Z」で留めてある（${wf.length}本）`, wf.length > 0 && !loose.length, loose.join(", "));
  t.check("workflow は npm ci で入れる（npm install は lock を書き換えうる）", !noLock.length, noLock.join(", "));
  let lockOk = "";
  try {
    const pkg = JSON.parse(read("tests/package.json"));
    const lock = JSON.parse(read("tests/package-lock.json"));
    const root = (lock.packages || {})[""] || {};
    for (const [k, v] of Object.entries(pkg.dependencies || {})) {
      if (!/^\d+\.\d+\.\d+$/.test(v)) lockOk += `${k} は版を一つに（${v}） `;
      if ((root.dependencies || {})[k] !== v) lockOk += `${k} が lock と違う `;
      if ((lock.packages[`node_modules/${k}`] || {}).version !== v) lockOk += `${k} の入る版が違う `;
    }
  } catch (e) { lockOk = String(e); }
  t.check("tests/package-lock.json が package.json と合う", !lockOk, lockOk.trim());
}

/* 大きさの見張り（docs/dev.md「一手を軽く」）。門でも落とす（警報だけだと翌朝の全部で赤くなる）。
   数えるのは字（Array.from ではなく length。比べるだけなので足りる）。カテゴリの合計なので、
   ファイルどうしの移動・分割は増えない。生成物・外のもの（dist・node_modules・tools/season-src・
   tools/vendor）は数えない。
   JS は合計では止めない：合計の線は育つたびに当たり、字を空けるために働きまで削らせた。止めるのは
   main に無いぶんが一度に GROW を超えたときだけ（作った物・外の物のまぎれこみを拾う）。
   docs は日本の暦で月が替わるたびに MONTHLY だけ上がり、2027年2月で止まる（3月からは足すなら同じだけ
   外す）。ほかを上げるのは利用者の OK があるときだけ。
   合計と残りは赤にせず一行出す（run-all と ship.js が拾う）。 */
const CAP = { css: 580000, tests: 245, docs: 900000, claude: 3450, indexRow: 60 };
const MONTHLY = { docs: 100000 };
const GROW = Number(process.env.KN_GROW) || 30000;  // 広げるのは、分けて流せず利用者の OK があるときだけ
const JST = new Date(Date.now() + 9 * 3600e3);
const MONTH = (JST.getUTCFullYear() - 2026) * 12 + JST.getUTCMonth() - 10;  // 2026年11月が0、2027年2月が3
for (const k of Object.keys(MONTHLY)) CAP[k] += MONTHLY[k] * Math.max(0, Math.min(MONTH, 3));
{
  const SKIP = [".git", "dist", "tools/season-src", "tools/vendor"];
  /* node_modules はどの深さでも数えない：CI は tests/ に playwright を入れるので、その CSS で毎日の全部だけ赤くなった（#45）。 */
  const skip = (p) => SKIP.some((d) => p === d || p.startsWith(`${d}/`)) || p.split("/").includes("node_modules");
  const isJs = (p) => p.endsWith(".js") && !p.startsWith("tests/") && !skip(p);
  const all = [];
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (skip(p)) continue;
      if (e.isDirectory()) walk(p); else all.push(p);
    }
  })("");
  const size = (list) => list.reduce((s, p) => s + read(p).length, 0);
  const got = {
    css: size(all.filter((p) => p.endsWith(".css"))),
    tests: all.filter((p) => /^tests\/[^/]+\.js$/.test(p)).length,
    docs: size(all.filter((p) => p.startsWith("docs/"))),
    claude: read("CLAUDE.md").length,
    indexRow: Math.max(...read("tests/INDEX.md").split("\n").filter((l) => l.startsWith("| `"))
      .map((l) => Array.from(l.split("|").slice(2, -1).join("|").trim()).length)),
  };
  const label = { css: "CSS の字", tests: "試験の本数", docs: "docs の字",
    claude: "CLAUDE.md の字", indexRow: "tests/INDEX.md の一行の字" };
  for (const k of Object.keys(CAP)) {
    t.check(`大きさ：${label[k]} ${got[k].toLocaleString()} ≦ ${CAP[k].toLocaleString()}`,
      got[k] <= CAP[k], "急に太った。減らす（コメントなら tools/slim.js）か、利用者に訊く");
  }
  /* main に無いぶん（枝に積んだもの＋まだコミットしていない直し）。main そのものを回す GitHub の門では 0——
     止めるのは main へ載せる前の手元（ship.js の門）。 */
  const git = (...a) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }).stdout || "";
  const base = git("merge-base", "HEAD", "origin/main").trim();
  const grew = !base ? 0 : git("diff", "--name-only", "--no-renames", "-z", base).split("\0").filter(isJs)
    .reduce((s, p) => s + (fs.existsSync(path.join(ROOT, p)) ? read(p).length : 0) - git("show", `${base}:${p}`).length, 0);
  t.check(`大きさ：JS（試験除く）の一度の増え ${grew.toLocaleString()}字 ≦ ${GROW.toLocaleString()}字`, grew <= GROW,
    "作った物・外の物がまぎれていないか見る。本物なら分けて流す（分けられなければ利用者に訊き、KN_GROW=字 を付けて流す）");
  console.log(`JS 計${size(all.filter(isJs)).toLocaleString()}字（${base ? `main から ${grew < 0 ? "" : "+"}${grew.toLocaleString()}字` : "main と比べられない"}）`
    + `・docs 残り${(CAP.docs - got.docs).toLocaleString()}字`
    + (MONTH === 3 ? "（docs の月の枠は3月から止まる。いまの増え方で利用者に訊く）" : ""));

  /* 書く時点の歯止め（docs/log/size-cap.md）：JS のコメントに「Y年M月D日」「利用者が決めた」を書かない。経緯は
     commit の本文へ。保存の層（tools/slim.js の KEEP_FILES）は触らないので外す。文字列は見ない（relay-code.js の写しも）。
     解析器は ESLint の espree（GitHub では tests/package.json で入る。手元は traps.js と同じ置き場所）。 */
  const eslintAt = (() => { try { return require.resolve("eslint"); } catch (_) { return require.resolve("/opt/node22/lib/node_modules/eslint"); } })();
  const espree = require(require.resolve("espree", { paths: [eslintAt] }));
  const KEEP_FILES = new RegExp(read("tools/slim.js").match(/const KEEP_FILES = \/(.+)\/;/)[1]);
  const BAD = /20\d\d年\s*\d{1,2}月\s*\d{1,2}日|利用者が決め(た|まし)/;
  const hits = [], broken = [];
  for (const f of all.filter((p) => p.endsWith(".js") && !p.startsWith("tests/") && !KEEP_FILES.test(p))) {
    const src = read(f);
    let ast = null;
    for (const sourceType of ["script", "module"]) {
      try { ast = espree.parse(src, { ecmaVersion: "latest", sourceType, comment: true, loc: true }); break; } catch (_) { /* 次の型で */ }
    }
    if (!ast) { broken.push(f); continue; }
    for (const c of ast.comments) {
      const m = c.value.match(BAD);
      if (m) hits.push(`${f}:${c.loc.start.line} 「${m[0]}」`);
    }
  }
  t.check("JS のコメントが読める（歯止めの前提）", !broken.length, broken.join(" "));
  t.check("JS のコメントに日付・決めた人が無い", !hits.length,
    hits.slice(0, 10).join("\n") + "\n→ 理由・罠だけ残し、経緯は commit の本文へ");
}
t.done();
