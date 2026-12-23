/* 言葉の札（docs/look.md の「言葉の札」）。画面に出る字に、設計の内輪語と、もう使わない言い方が戻らない。
   見るのは js の文字列とテンプレートの字だけ（コメント・正規表現・コードは見ない）。表は下の RULES、残してよい字は KEEP。
   - 内輪語：席・道・棚・冊・頁・写し・控え・部屋・中継所・小窓・受け箱・この窓 など（コードと docs の中だけの言葉）
   - もう使わない言い方：さがす→検索、くり返し→繰り返し、取りこむ→取り込む、いまごろ→過去の同じ時期、めやす→目安 など
   - ボタン・題に「消す」「直す」「写す」「足す」が無い（削除・編集・コピーか複製・追加）
   - 知らせ（toast）は「〜しました」「〜できませんでした」と言い切り、句点を付けない
   - コピーの知らせは「コピーしました」「コピーできませんでした」（何を写したかは言わない）。AI の入口は「AI に〜」
   - 英字の言葉と助詞のあいだは半角空け（AI に・URL を・Dropbox から）。AI が出した数は「推定」（推計と言わない）
   - 控えの理由（KN.backup.take に渡す名）は保存する値なので変えず、見せる字を settings-backup.js の REASON に足す
   画面は開かない。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/words.js */
const fs = require("fs");
const path = require("path");
const { checker } = require("./lib");

const t = checker("words");
const dir = path.join(__dirname, "..", "js");

/** 文字列とテンプレートの字だけを [行, 字] で返す（コメントと正規表現は飛ばす）。 */
function strings(src) {
  const out = [], n = src.length;
  let i = 0, line = 1, prev = "";   // prev：直前の意味のある一語（/ が割り算か正規表現か）
  const step = () => { if (src[i] === "\n") line++; return src[i++]; };
  const quoted = (q) => {
    const at = line; let s = "";
    while (i < n && src[i] !== q) { if (src[i] === "\\") step(); s += step(); }
    i++; out.push([at, s]);
  };
  const template = () => {
    let at = line, s = "";
    while (i < n && src[i] !== "`") {
      if (src[i] === "\\") { step(); s += step(); continue; }
      if (src[i] === "$" && src[i + 1] === "{") { out.push([at, s]); i += 2; code("}"); at = line; s = ""; continue; }
      s += step();
    }
    i++; out.push([at, s]);
  };
  function code(end) {
    let depth = 0; prev = "";
    while (i < n) {
      const c = src[i], two = src.substr(i, 2);
      if (two === "//") { while (i < n && src[i] !== "\n") i++; continue; }
      if (two === "/*") { i += 2; while (i < n && src.substr(i, 2) !== "*/") step(); i += 2; continue; }
      if (c === '"' || c === "'") { i++; quoted(c); prev = "v"; continue; }
      if (c === "`") { i++; template(); prev = "v"; continue; }
      if (c === "/" && (!prev || /^(?:[(,=:[!&|?{};+\-*%~^<>]|return|typeof|case|in|of|throw|else)$/.test(prev))) {
        i++; let cls = false;
        while (i < n && (cls || src[i] !== "/")) { if (src[i] === "\\") i++; else if (src[i] === "[") cls = true; else if (src[i] === "]") cls = false; i++; }
        i++; prev = "v"; continue;
      }
      if (/[\w$]/.test(c)) { let w = ""; while (i < n && /[\w$]/.test(src[i])) w += src[i++]; prev = w; continue; }
      if (end) { if (c === "{") depth++; else if (c === end && depth-- === 0) { i++; prev = "v"; return; } }
      if (!/\s/.test(c)) prev = c;
      step();
    }
  }
  code("");
  return out;
}

/* 見ないファイル：人が打つ言葉の辞書（引き当て）、品物・食品・季節の名、中継サーバーに貼るコード。 */
const SKIP = /^(relay-code|icons-.*|product-icons|food-data|drinks|shun|season.*|sky|split-items|when-parse|note-organize)\.js$/;
const JA = /[\u3040-\u30ff\u3400-\u9fff]/;
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js") && !SKIP.test(f));
const all = files.flatMap((f) => strings(fs.readFileSync(path.join(dir, f), "utf8")).filter(([, s]) => JA.test(s)).map(([l, s]) => ({ f, l, s })));
/* 控えの理由（保存する値）は、見せる字の表 REASON の鍵にそのまま並ぶ。 */
const back = fs.readFileSync(path.join(dir, "settings-backup.js"), "utf8");
const REASON = new Set([...back.slice(back.indexOf("const REASON = {"), back.indexOf("};", back.indexOf("const REASON = {"))).matchAll(/"([^"]+)":/g)].map((m) => m[1]));
/* 残してよい字：保存してある値・人が打つ言葉・よその名前。[ファイル, 字の形]。 */
const KEEP = [
  ["search-all.js", / \S+ /],                         // 設定の検索の引き当て（旧い呼び名でも引ける）
  ["social-ai.js", /./],                              // AI と行き来する形（種類と項目の名は約束。変えると読めない）
  ["social.js", /北海道/], ["weather.js", /北海道/],
];
const kept = (x) => REASON.has(x.s) || KEEP.some(([f, re]) => f === x.f && re.test(x.s));
const shown = all.filter((x) => !kept(x));
const hits = (re, list = shown) => list.filter((x) => re.test(x.s)).map((x) => `${x.f}:${x.l} ${(re.exec(x.s) || [""])[0]}`);
const none = (name, re, list) => { const h = hits(re, list); t.check(name, !h.length, h.slice(0, 12).join(" / ")); };

t.check("字を取り出せている（文字列が三千より多く、控えの理由の表が読める）", all.length > 3000 && REASON.size > 10, `${all.length} ${REASON.size}`);

/* RULES：内輪語・もう使わない言い方・ボタンの動詞 */
none("内輪語が画面に無い", /(?<![出着退])席(?!巻)|(?<![海歩書水鉄報い])道(?![具路順場府教と])|棚(?!卸|田)|冊|頁|写し(?!真)|控え(?![てめ])|部屋|中継所|小窓|受け箱|建て(?:かた|方)|(?:この|ほかの|別の)窓|(?:この|用事の|確かめの)紙/);
none("もう使わない言い方が無い", /さが[すし]|とじ[るて]|ひらく|くり(?:返|かえ)|取りこ|読みこ|いまごろ|年々|見せ方|組み方|めやす|そのほか|くわしく|ゆる[すし]|つな(?:ぐ|い[でだ]|がり?ませ)|はず[すし]|もど[すし]|ほど[くい]|おぼえ|済ませ(?!ず)|終わりにする|置き直/);
none("ボタンと題に「消す」「直す」「写す」「足す」が無い", /^(?:消す|直す|写す|足す|外す|移す|束ねる|畳む|済ませる|やめる|わかった)$|を(?:消|直|写|足)す$|(?<![りえ])(?:消|直|写|足)し(?:ました|ますか？?)$/);
none("題と確かめは「〜を編集」「〜を削除しますか？」", /の編集$|を削除しますか$/);

/* 知らせの形 */
const src = files.map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]);
const lines = (re) => src.flatMap(([f, s]) => [...s.matchAll(re)].map((m) => `${f}:${s.slice(0, m.index).split("\n").length} ${m[0].slice(0, 60)}`));
const dot = lines(/\btoast\(\s*"[^"。\n]*。"/g);
t.check("一文の知らせに句点を付けない", !dot.length, dot.slice(0, 8).join(" / "));
none("コピーの知らせに「〜を」を付けない（コピーしました・コピーできませんでした）", /をコピー(?:しました|できませんでした|できません)/);
none("AI の入口は「AI に〜」・英字の言葉と助詞のあいだは空ける",   // 「URLの内容を取得」は iPhone のアクション名
  /AI(?:と|用)|(?:AI|PFC|URL|CSV|PDF|JSON|Web|iPhone|Dropbox|Notion|Markdown|Cloudflare|GitHub|Siri|archive|notes|daily|social|health)(?!の内容を取得)[はがをにのとでからまもへや]/);
none("「ない」はひらがなで書く", /(?<![一-龠])無(?:い|く|け|し(?![一-龠]))/);
none("AI が出した数は「推定」", /(?<!AI)推計/);   // 「AI推計」は保存する品名

t.done();
