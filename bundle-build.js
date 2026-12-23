#!/usr/bin/env node
/* =========================================================
   くらしノート — 配るときだけ js を束ねる（起動を速くする）

     node bundle-build.js --deploy     （pages.yml の配る段。stamp-build.js の前）

   index.html の <script src="js/…"> を、その順のまま7本前後の束（js/_pack1.js …）につなぎ、
   index.html の script と sw.js の ASSETS を束に差し替える。元の js/ はそのまま残す（道具の頁が読む）。
   手元の試験は今までどおり元の js/ で回る。まとめた版は tests/startup.js が頁の route で確かめる（門）。

   - 1本ずつ try で包む。投げたら setTimeout で投げ直し、errlog.js（window の error）に拾わせる
     ——別々の script だったときと同じく、1本の失敗で後ろが止まらない。
   - 束の何行目が元のどのファイルかは js/_pack-map.json（サイトに置く。プリキャッシュしない）。
     投げ直しの行もそのファイルの区画に入るので、端末が投げ直した場所を報告しても元が分かる。
   - 束は index.html の順に連続した区間でしか切れない（読み込み順が依存の順）。切れ目は CUTS の
     ファイル名。変わる頻度で決めた（よく変わる画面・設定と、ほぼ変わらない絵の辞書を分ける）。
     束の中の1本が変わると束ごと取り直す（N3 の粒が束になる。docs/dev.md「配るときの束」）。

   - 束に入れる前に注釈と字下げを抜く（slimJs。css は slimCss で同じ場所に）。端末が受け取る量が4割減る。
     コードの字と行の数は変えないので、行の対応はそのまま。同じことは tests/startup.js が解析器で照らす（門）。
     この台本は外の部品を使わない——配る段は書ける鍵を持つので、npm で入れたものを走らせない。

   手元の index.html・sw.js・css に書き戻さないこと（stamp-build.js と同じ約束）。--deploy の無い呼び出しは
   何も書かずに大きさだけ出す。
   ========================================================= */

const fs = require("fs");
const path = require("path");

/* 束の頭のファイル（index.html の順）。名前を変えたらここも。見つからなければ止める。 */
const CUTS = [
  "frame-guard.js",     // 1 起動の芯（errlog・util・icons・motion…）
  "product-icons.js",   // 2 絵の辞書（ほぼ変わらない）
  "diary-crypto.js",    // 3 記録の層（store・ui…）
  "backup.js",          // 4 保存・同期・部品
  "screen-archive.js",  // 5 主な画面
  "social-seed.js",     // 6 social・ノート
  "screen-settings.js", // 7 設定・app
];

const SCRIPT = /^[ \t]*<script src="js\/([A-Za-z0-9._-]+\.js)"><\/script>[ \t]*$/;
const SW_JS = /^[ \t]*"js\/([A-Za-z0-9._-]+\.js)",[ \t]*$/;
/* ファイルの一番外に置いた宣言は、try で包むと見える範囲が変わる（束の中で隣のファイルから見えなくなる）。 */
const TOP_DECL = /^(?:const|let|var|function|async function|class)\b/m;

function fail(msg) { throw new Error(`bundle-build: ${msg}`); }

/* 抜かない注釈：借りた絵の権利の表示（MIT などは、配る写しにも載せる約束）。 */
const KEEP_NOTE = /copyright|licen[sc]e|©|ライセンス/i;
/* `/` が割り算でなく正規表現の始まりになる、直前の語。 */
const RE_WORD = /^(?:return|typeof|case|in|of|delete|void|throw|new|else|do|instanceof|await|yield)$/;
const NAME = /[\w$\u0080-\uffff]/;

/** js の注釈と字下げを抜く。語・文字列・テンプレート・正規表現の字と、行の数は変えない（行が変わると、端末の報告の行が
    元のファイルを指さなくなる）。読み違えは投げるか、門の照らし合わせで落ちる。 */
function slimJs(src) {
  const n = src.length;
  const out = [];
  const parens = [];  // ( の前が if・while・for・with か（閉じたあとの / は正規表現）
  const braces = [];  // { がテンプレートの ${ か
  let i = 0;
  let prev = "";      // 直前の語（記号は一字）
  let gap = false;    // 語の間に空白があった
  let bol = true;     // 行の頭
  const put = (end, tok) => {
    if (gap && !bol) out.push(" ");
    out.push(src.slice(i, end));
    i = end;
    prev = tok;
    gap = bol = false;
  };
  const lines = (k) => { if (k) { out.push("\n".repeat(k)); bol = true; gap = false; } };
  /* テンプレートの字：from から、次の ${ か閉じの ` の次まで。中の字下げは画面に出る字なので触らない。 */
  const template = (from) => {
    for (let j = from; j < n; j++) {
      if (src[j] === "\\") j++;
      else if (src[j] === "`") return put(j + 1, "`");
      else if (src[j] === "$" && src[j + 1] === "{") { braces.push(true); return put(j + 2, "{"); }
    }
    return fail(`閉じていないテンプレート：${src.slice(i, i + 40)}`);
  };
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === "\n") { lines(1); i++; }
    else if (c === " " || c === "\t" || c === "\r") { gap = true; i++; }
    else if (c === "/" && (d === "/" || d === "*")) {
      let e = d === "/" ? src.indexOf("\n", i) : src.indexOf("*/", i + 2) + 2;
      if (e < 0) e = n;
      if (e === 1) fail(`閉じていない注釈：${src.slice(i, i + 40)}`);
      const note = src.slice(i, e);
      if (KEEP_NOTE.test(note)) put(e, prev);
      else { gap = true; lines(note.split("\n").length - 1); i = e; }
    } else if (c === '"' || c === "'") {
      let e = i + 1;
      while (e < n && src[e] !== c) e += src[e] === "\\" ? 2 : 1;
      put(e + 1, '"');
    } else if (c === "`") template(i + 1);
    else if (c === "/" && (!prev || prev === "if)" || RE_WORD.test(prev) || (prev.length === 1 && !/[\w$)\]"`]/.test(prev)))) {
      let e = i + 1;
      for (let cls = false; src[e] !== "/" || cls; e++) {
        if (e >= n || src[e] === "\n") fail(`閉じていない正規表現：${src.slice(i, i + 40)}`);
        if (src[e] === "\\") e++;
        else if (src[e] === "[") cls = true;
        else if (src[e] === "]") cls = false;
      }
      e++;
      while (e < n && NAME.test(src[e])) e++;
      put(e, "/re/");
    } else if (NAME.test(c)) {
      let e = i + 1;
      while (e < n && NAME.test(src[e])) e++;
      const w = src.slice(i, e);
      put(e, prev === "." || w.length === 1 ? "x_" : w);  // a.return は語でなく名前。一字の名前を記号と取り違えない
    } else if (c === "}" && braces.pop()) template(i + 1);
    else {
      let tok = c;
      if (c === "(") parens.push(/^(?:if|while|for|with)$/.test(prev));
      else if (c === ")") tok = parens.pop() ? "if)" : c;
      else if (c === "{") braces.push(false);
      else if ((c === "+" || c === "-") && d === c) tok = c + c;  // i++ / 2 は割り算
      put(i + (tok === c + c ? 2 : 1), tok);
    }
  }
  return out.join("");
}

/** css の注釈と字下げ・空の行を抜く（字の中は見ない）。 */
function slimCss(src) {
  return src.replace(/"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\/\*[\s\S]*?\*\/|[ \t]*\n\s*/g,
    (m) => (m[0] === '"' || m[0] === "'" || (m[0] === "/" && KEEP_NOTE.test(m)) ? m : m[0] === "/" ? "" : "\n"));
}

/** 1本の区画（一行ずつ）：見出し・try・本文・投げ直し。投げ直しは後ろの本を止めず、window の error に届く。 */
function wrap(file, src) {
  return [`/* ---- js/${file} ---- */`, "try {", ...src.split("\n"), "} catch (err) { setTimeout(() => { throw err; }); }"];
}

/** root の index.html・sw.js から束を作る（書かない）。{ html, sw, packs: [{ name, text }], map } */
function build(root = __dirname) {
  const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
  const htmlLines = read("index.html").split("\n");
  const swLines = read("sw.js").split("\n");

  const at = htmlLines.map((l, i) => (SCRIPT.test(l) ? i : -1)).filter((i) => i >= 0);
  if (!at.length) fail("index.html に <script src=\"js/…\"> が無い");
  if (at[at.length - 1] - at[0] + 1 !== at.length) fail("index.html の <script> が一続きでない（間に別の行がある）");
  const files = at.map((i) => SCRIPT.exec(htmlLines[i])[1]);

  const swFiles = swLines.filter((l) => SW_JS.test(l)).map((l) => SW_JS.exec(l)[1]);
  const missing = files.filter((f) => !swFiles.includes(f));
  const extra = swFiles.filter((f) => !files.includes(f));
  if (missing.length || extra.length || swFiles.length !== files.length) {
    fail(`index.html と sw.js の ASSETS の js が食い違う（ASSETS に無い: ${missing.join(" ") || "なし"}／index.html に無い: ${extra.join(" ") || "なし"}）`);
  }

  const starts = CUTS.map((f) => {
    const i = files.indexOf(f);
    if (i < 0) fail(`束の頭 ${f} が index.html に無い（CUTS を直す）`);
    return i;
  });
  if (starts[0] !== 0) fail(`最初の束の頭は ${files[0]}（CUTS の一つ目）`);
  starts.forEach((s, k) => { if (k && s <= starts[k - 1]) fail(`CUTS が index.html の順でない（${CUTS[k]}）`); });

  const packs = [];
  const map = {};
  starts.forEach((s, k) => {
    const name = `_pack${k + 1}.js`;
    const group = files.slice(s, k + 1 < starts.length ? starts[k + 1] : files.length);
    /* out は一行ずつ（out[0] が1行目）。区画 [始めの行, 終わりの行, 元のファイル] は投げ直しの行まで含む。 */
    const out = [`/* くらしノートの束（配るときだけ作る）。元は js/ の${group.length}本、行の対応は js/_pack-map.json */`];
    const ranges = [];
    for (const f of group) {
      const src = read(`js/${f}`).replace(/\r\n/g, "\n").replace(/\n$/, "");
      if (TOP_DECL.test(src)) fail(`js/${f} の一番外に宣言がある（束で包むと見えなくなる。(function () { … })() の中へ）`);
      const from = out.length + 1;
      out.push(...wrap(f, slimJs(src)));
      ranges.push([from, out.length, `js/${f}`]);
    }
    map[name] = ranges;
    packs.push({ name, text: out.join("\n") + "\n" });
  });

  /* index.html：一続きの script を束の script に。 */
  const tags = packs.map((p) => `<script src="js/${p.name}"></script>`);
  const html = [...htmlLines.slice(0, at[0]), ...tags, ...htmlLines.slice(at[at.length - 1] + 1)].join("\n");

  /* sw.js：ASSETS の js を抜き、最初の js の場所に束を。 */
  const first = swLines.findIndex((l) => SW_JS.test(l));
  const indent = /^[ \t]*/.exec(swLines[first])[0];
  const sw = swLines.flatMap((l, i) => (i === first ? packs.map((p) => `${indent}"js/${p.name}",`) : SW_JS.test(l) ? [] : [l])).join("\n");

  /* css：index.html が読むものを、同じ名前のまま。 */
  const css = [...read("index.html").matchAll(/<link rel="stylesheet" href="(css\/[\w-]+\.css)">/g)].map((m) => ({ file: m[1], text: slimCss(read(m[1])) }));
  if (!css.length) fail("index.html に <link rel=\"stylesheet\" href=\"css/…\"> が無い");

  return { html, sw, packs, map, files, css };
}

module.exports = { build, wrap, slimJs, slimCss, CUTS };

if (require.main === module) {
  try {
    const r = build(process.cwd());
    const kb = (s) => `${Math.round(Buffer.byteLength(s) / 1024)}KB`;
    r.packs.forEach((p) => console.log(`${p.name}: ${r.map[p.name].length}本 ${kb(p.text)}（${r.map[p.name][0][2]} から）`));
    r.css.forEach((c) => console.log(`${c.file}: ${kb(fs.readFileSync(c.file, "utf8"))} → ${kb(c.text)}`));
    if (process.argv.includes("--deploy")) {
      r.packs.forEach((p) => fs.writeFileSync(path.join("js", p.name), p.text));
      /* 一区画一行：{ "_pack1.js": [[始めの行, 終わりの行, "js/…"], …] } */
      const json = `{\n${Object.entries(r.map).map(([k, v]) => ` ${JSON.stringify(k)}: [\n${v.map((x) => `  ${JSON.stringify(x)}`).join(",\n")}\n ]`).join(",\n")}\n}\n`;
      fs.writeFileSync(path.join("js", "_pack-map.json"), json);
      console.log(json.trim());
      fs.writeFileSync("index.html", r.html);
      fs.writeFileSync("sw.js", r.sw);
      r.css.forEach((c) => fs.writeFileSync(c.file, c.text));
      console.log(`束ねた: ${r.files.length}本 → ${r.packs.length}本（index.html・sw.js・css を差し替え、対応表 js/_pack-map.json）`);
    } else {
      console.log("（書いていない。配る段は --deploy）");
    }
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
}
