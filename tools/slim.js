/* コメントだけを詰める道具（docs/log/size-cap.md）。コードは一字も変えない。

     node tools/slim.js stats                          コメントの字・候補の字
     node tools/slim.js extract [DIR] [--size N]       候補を束（DIR/batch-NN.json）と下請けの決まり（DIR/rules.md）へ
     node tools/slim.js apply 束.json 答え.json [--dry]  書き戻す（柵つき）
     node tools/slim.js check [--base REV] [ファイル…]   REV（既定 HEAD）とコメントを抜いたコードが同じか

   DIR の既定は .slim/（コミットしない）。束の番号は塊の字のハッシュに結ぶので、ほかで行がずれても当たる。
   答えは {"番号": "新しい文"}。"" は消す。書かない番号はそのまま。コメントの記号・行頭の * は付けない。
   柵：
   - 書く前後で、コメントを抜いたコード（TypeScript の解析器の木と字）が違えば、そのファイルは書かない
     （一つずつ当て直し、違えるものだけ外す）。
   - 旧い文にあった要の言葉（KEEP）か docs への参照が消えるもの・長くなるもの・元の塊が見つからないものは
     書かず、DIR/held-束の名.json に並べる（目で見る）。
   - 保存の層（KEEP_FILES）は抜き出しも書き戻しもしない。 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

let ts;
try { ts = require("typescript"); } catch (e) { ts = require("/opt/node22/lib/node_modules/typescript"); }

const ROOT = path.resolve(__dirname, "..");
const SKIP = new Set([".git", "node_modules", "dist", "tests", ".slim", "tools/season-src", "tools/vendor"]);
const KEEP_FILES = /^(js\/(backup|live-idb|settings-backup|idb|notes-idb|diary-idb|store)\.js|relay\/.+|tools\/slim\.js)$/;
const KEEP = ["罠", "TDZ", "消え", "必ず", "先に"];
const DOCREF = /docs\/[\w./-]+|CLAUDE\.md/g;
/* 候補：日付・決めた人・昔の話のある塊。外すかどうかは下請けが読んで決める。 */
const HIST = new RegExp([/20\d\d年|\d{1,2}月\d{1,2}日|利用者|決めた|以前|前は|もとは|昔|事故|#\d+|\bR\d+\b|監-\d|[段束]\d+|\bv\d+\.\d/,
  /だった|していた|ていた。|差し替え|入れ替え|やめた|戻した|変えた|直した|直す前|足した|外した|消した|こわし|壊し|壊れ/,
  /測った|測ると|core \d|\d+\.\d{2,}|\d+ms/].map((r) => r.source).join("|"));

const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const len = (s) => s.length;

function jsFiles() {
  const out = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const p = dir ? `${dir}/${e.name}` : e.name;
      if (SKIP.has(p) || e.name === "node_modules") continue;
      if (e.isDirectory()) walk(p); else if (p.endsWith(".js")) out.push(p);
    }
  })("");
  return out.sort();
}

const isDoc = (n) => n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode;

/** 木の形と字（コメントと空白を除く）・解析の誤りの数・コメントの位置。 */
function scan(text, file) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const sig = [];
  const comments = [];
  (function walk(n) {
    const kids = n.getChildren(sf).filter((c) => !isDoc(c));
    if (kids.length) {
      sig.push(`(${n.kind}`);
      kids.forEach(walk);
      sig.push(")");
      return;
    }
    if (n.end <= n.pos) { sig.push(`${n.kind}`); return; }
    const s = n.getStart(sf);
    trivia(text, n.pos, s, comments);
    sig.push(`${n.kind}:${text.slice(s, n.end)}`);
  })(sf);
  return { sig: sig.join("\u0001"), errs: sf.parseDiagnostics.length, comments };
}

/* 字の前の隙間には空白とコメントしか無い（解析器が分けた）ので、ここは素直に読める。 */
function trivia(text, a, b, out) {
  let i = a === 0 && text.startsWith("#!") ? lineEnd(text, 0) : a;
  while (i < b) {
    if (text[i] === "/" && text[i + 1] === "/") {
      const e = Math.min(lineEnd(text, i), b);
      out.push({ pos: i, end: e, line: true });
      i = e;
    } else if (text[i] === "/" && text[i + 1] === "*") {
      const e = text.indexOf("*/", i + 2);
      if (e < 0) break;
      out.push({ pos: i, end: e + 2, line: false });
      i = e + 2;
    } else i++;
  }
}

const lineStart = (t, p) => t.lastIndexOf("\n", p - 1) + 1;
const lineEnd = (t, p) => { const i = t.indexOf("\n", p); return i < 0 ? t.length : i; };

/** コメントを塊に：続く行の // は一つに。塊ごとに本文（記号を外した字）と書き戻しの型。 */
function units(file, text, comments) {
  const out = [];
  for (const c of comments) {
    const ls = lineStart(text, c.pos);
    const before = text.slice(ls, c.pos);
    const own = !before.trim();
    const { line } = c;
    const prev = out[out.length - 1];
    if (line && own && prev && prev.line && prev.own && prev.indent === before && text.slice(prev.end, c.pos) === `\n${before}`) {
      prev.parts.push(c);
      prev.end = c.end;
      continue;
    }
    out.push({ file, start: c.pos, end: c.end, parts: [c], line, own, indent: own ? before : "" });
  }
  const seen = {};
  for (const u of out) {
    u.raw = text.slice(u.start, u.end);
    const h = crypto.createHash("sha1").update(u.raw).digest("hex").slice(0, 10);
    seen[h] = (seen[h] || 0) + 1;
    u.id = `${file}#${h}${seen[h] > 1 ? `-${seen[h]}` : ""}`;
    u.lineNo = text.slice(0, u.start).split("\n").length;
    u.tail = !text.slice(u.end, lineEnd(text, u.end)).trim();
    u.multi = u.raw.includes("\n");
    u.width = Math.max(...text.slice(lineStart(text, u.start), lineEnd(text, u.end)).split("\n").map(cols));
    Object.assign(u, u.line ? lineBody(u) : blockBody(u));
  }
  return out;
}

function lineBody(u) {
  const body = u.parts.map((c) => u.raw.slice(c.pos - u.start + 2, c.end - u.start).replace(/^ /, "").trimEnd()).join("\n");
  return { body, odd: /^\/\/[/!]/.test(u.raw) };
}

function blockBody(u) {
  const open = /^\/\*\*(?!\/)/.test(u.raw) ? "/**" : "/*";
  const lines = u.raw.slice(open.length, -2).split("\n");
  const fmt = { open, firstEmpty: false, closer: " */", cont: `${u.indent}${" ".repeat(open.length + 1)}`, star: false };
  let first = lines.shift().replace(/^ /, "");
  if (lines.length && !lines[lines.length - 1].trim()) fmt.closer = `\n${lines.pop()}*/`;
  const rest = lines.filter((l) => l.trim());
  let body;
  if (rest.length && rest.every((l) => /^\s*\*(\s|$)/.test(l))) {
    fmt.star = true;
    fmt.cont = `${rest[0].match(/^\s*\*/)[0]} `;
    body = lines.map((l) => l.replace(/^\s*\* ?/, ""));
  } else {
    const min = rest.length ? Math.min(...rest.map((l) => l.match(/^\s*/)[0].length)) : 0;
    if (rest.length) fmt.cont = rest.find((l) => l.match(/^\s*/)[0].length === min).slice(0, min);
    body = lines.map((l) => l.slice(min));
  }
  if (!first.trim() && lines.length) { fmt.firstEmpty = true; first = null; }
  const all = (first === null ? body : [first, ...body]).map((l) => l.trimEnd());
  return { body: all.join("\n"), fmt, odd: /^\/\*[!@]|^\/\*\s*(global|eslint|@ts-)/.test(u.raw) };
}

/* 幅：全角は2。旧い塊の幅に合わせて新しい文を折る。 */
const WIDE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|[\u{20000}-\u{3FFFD}]/u;
function cols(s) { let w = 0; for (const ch of s) w += WIDE.test(ch) ? 2 : 1; return w; }
const WORD = /[A-Za-z0-9_`./\-()[\]{}'"=:<>$]/;
const NOHEAD = /[、。）」』】,.!?・ー*]/;

/* 折るのは、なるべく 、。）」のあと、次に空白のあと（行の後ろ半分の内）。無ければ語の途中でない所。
   次の行に数字しか残らないときは、前寄りの句読点で折る。続きの行は、頭の字下げと「- 」「1. 」の幅だけ下げる。 */
const GOOD = /[、。）」』】 ]/;
function wrap(line, max) {
  const out = [];
  const pad = " ".repeat(cols(line.match(/^\s*(?:[-・*]\s+|\d+[.)]\s+)?/)[0]));
  let rest = Array.from(line);
  const lim = () => (out.length ? max - pad.length : max);
  while (cols(rest.join("")) > lim()) {
    const max = lim();
    let w = 0;
    let cut = 0;
    let good = 0;
    let sp = 0;
    let early = 0;
    for (let i = 0; i < rest.length; i++) {
      const cw = WIDE.test(rest[i]) ? 2 : 1;
      if (w + cw > max && i) break;
      w += cw;
      if (i + 1 < rest.length && !NOHEAD.test(rest[i + 1]) && !/[（「『【]/.test(rest[i])
        && !(WORD.test(rest[i]) && WORD.test(rest[i + 1]))) {
        cut = i + 1;
        if (GOOD.test(rest[i]) && w > max * 0.5) { if (rest[i] === " ") sp = i + 1; else good = i + 1; }
        if (GOOD.test(rest[i]) && rest[i] !== " " && w > max * 0.25) early = i + 1;
      }
    }
    let at = good || sp || cut || rest.length;
    if (!good && early && cols(rest.slice(at).join("")) <= 12) at = early;
    out.push((out.length ? pad : "") + rest.slice(0, at).join("").trimEnd());
    rest = rest.slice(at);
    while (rest[0] === " ") rest.shift();
  }
  if (rest.length) out.push((out.length ? pad : "") + rest.join(""));
  return out;
}

/** 新しい本文を、旧い塊と同じ記号・字下げ・幅の字にする。 */
function render(u, body) {
  let lines = body.split("\n").map((l) => l.trimEnd());
  if (!u.multi) lines = [lines.join("")];
  const prefix = u.line ? `${u.indent}// ` : (u.fmt.cont || "");
  const max = Math.max(u.width, 100) - cols(prefix);
  if (u.multi) lines = lines.flatMap((l) => (l ? wrap(l, max) : [""]));
  if (u.line) return lines.map((l, i) => `${i ? u.indent : ""}${l ? `// ${l}` : "//"}`).join("\n");
  const f = u.fmt;
  const cont = (l) => (l ? `${f.cont}${l}` : f.cont.trimEnd());
  let s = f.firstEmpty ? `${f.open}\n${cont(lines[0])}` : `${f.open} ${lines[0]}`;
  for (const l of lines.slice(1)) s += `\n${cont(l)}`;
  return s + f.closer;
}

/** 書き戻しの一手：[から, まで, 字]。"" は塊ごと消す（行だけの塊は行ごと）。 */
function edit(text, u, body) {
  if (body !== "") return [u.start, u.end, render(u, body)];
  const ls = lineStart(text, u.start);
  const le = lineEnd(text, u.end);
  if (u.own && u.tail) {
    let to = Math.min(le + 1, text.length);
    const blankBefore = ls === 0 || text.slice(Math.max(0, ls - 2), ls) === "\n\n";
    if (blankBefore && text[to] === "\n") to++;
    return [ls, to, ""];
  }
  if (u.own) return [u.start, u.end + text.slice(u.end).match(/^[ \t]*/)[0].length, ""];
  return [u.start - text.slice(0, u.start).match(/[ \t]*$/)[0].length, u.end, ""];
}

function put(text, edits) {
  let s = text;
  for (const [a, b, r] of edits.slice().sort((x, y) => y[0] - x[0])) s = s.slice(0, a) + r + s.slice(b);
  return s;
}

function guard(old, neu) {
  if (neu.includes("*/")) return "*/ を含む";
  if (len(neu) > len(old)) return "長くなる";
  const lost = KEEP.filter((k) => old.includes(k) && !neu.includes(k));
  if (lost.length) return `要の言葉が消える：${lost.join("・")}`;
  const refs = [...new Set(old.match(DOCREF) || [])].filter((r) => !neu.includes(r));
  if (refs.length) return `docs への参照が消える：${refs.join(" ")}`;
  return "";
}

/* ---- 命令 ---- */

function survey() {
  const files = jsFiles();
  let all = 0;
  let com = 0;
  let kept = 0;
  const cands = [];
  for (const f of files) {
    const text = read(f);
    const us = units(f, text, scan(text, f).comments);
    const c = us.reduce((s, u) => s + len(u.raw), 0);
    if (KEEP_FILES.test(f)) { kept += c; continue; }
    all += len(text);
    com += c;
    for (const u of us) if (!u.odd && HIST.test(u.body)) cands.push(u);
  }
  return { all, com, kept, cands };
}

function stats() {
  const { all, com, kept, cands } = survey();
  const cc = cands.reduce((s, u) => s + len(u.body), 0);
  console.log(`数える JS（保存の層を除く）${all.toLocaleString()}字・うちコメント ${com.toLocaleString()}字（${Math.round((com / all) * 100)}%）`);
  console.log(`保存の層のコメント ${kept.toLocaleString()}字（触らない）`);
  console.log(`候補 ${cands.length}塊・本文 ${cc.toLocaleString()}字`);
  const by = {};
  for (const u of cands) by[u.file] = (by[u.file] || 0) + len(u.body);
  for (const [f, n] of Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${String(n).padStart(7)}  ${f}`);
}

const RULES = `# コメントを詰める（下請けへ）

渡すのは JS のコメントの本文だけ（コメントの記号と行頭の * は外してある）。コードは読まない。
返すのは JSON 一つ：{"番号": "新しい文", …}。変えないものは書かない。塊ごと消すなら ""。旧い文は写さない。

- 残す：理由・罠・ほかとの約束（どこが何に頼るか）・docs への参照・コードの名前。
- 外す：日付・誰が決めたか（「利用者が決めた」など）・以前の作り・直した経緯・測った数の並び・課題番号（R21・#45・監-1 など）。
- 「一度こわした」話は、罠として一文に（何をするとどう壊れるか）。
- 迷ったら残す。短くするだけで、意味を足さない。
- 旧い文に「罠」「TDZ」「消え」「必ず」「先に」や docs/… があれば、新しい文にも残す（無いと書き戻さない）。
- 改行は \\n。幅は気にしない（道具が旧い塊の幅で折る）。一行の塊は一行で。
- 言葉づかいは旧い文に合わせる（短い常体）。
`;

function extract(args) {
  const dir = path.resolve(ROOT, args.find((a) => !a.startsWith("--")) || ".slim");
  const si = args.indexOf("--size");
  const size = si >= 0 ? Number(args[si + 1]) : 15000;
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/^(batch|held)-.*\.json$/.test(f)) fs.unlinkSync(path.join(dir, f));
  const { cands } = survey();
  const batches = [];
  let cur = null;
  for (const u of cands) {
    if (!cur || cur.chars + len(u.body) > size) batches.push((cur = { items: [], chars: 0 }));
    cur.items.push({ n: cur.items.length + 1, id: u.id, at: `${u.file}:${u.lineNo}`, text: u.body });
    cur.chars += len(u.body);
  }
  const head = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const index = batches.map((b, i) => {
    const name = `batch-${String(i + 1).padStart(2, "0")}`;
    fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ name, head, items: b.items }, null, 1));
    return { name, items: b.items.length, chars: b.chars, files: [...new Set(b.items.map((x) => x.at.split(":")[0]))] };
  });
  fs.writeFileSync(path.join(dir, "rules.md"), RULES);
  fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify({ head, size, batches: index }, null, 1));
  const total = index.reduce((s, b) => s + b.chars, 0);
  console.log(`${dir.startsWith(ROOT) ? rel(dir) : dir}/ に ${index.length}束・${cands.length}塊・本文 ${total.toLocaleString()}字（${head}）`);
  for (const b of index) console.log(`  ${b.name}  ${String(b.items).padStart(3)}塊 ${String(b.chars).padStart(6)}字  ${b.files.join(" ")}`);
}

function apply(args) {
  const dry = args.includes("--dry");
  const [bp, ap] = args.filter((a) => !a.startsWith("--"));
  if (!bp || !ap) { console.log("使い方：apply 束.json 答え.json [--dry]"); process.exit(1); }
  const batch = JSON.parse(fs.readFileSync(bp, "utf8"));
  const ans = JSON.parse(fs.readFileSync(ap, "utf8"));
  const held = [];
  let wrote = 0;
  let saved = 0;
  let dated = 0;
  const byFile = {};
  for (const it of batch.items) {
    const neu = ans[String(it.n)];
    if (typeof neu !== "string" || neu.trimEnd() === it.text) continue;
    (byFile[it.at.split(":")[0]] ||= []).push({ ...it, neu: neu.trimEnd() });
  }
  for (const [file, items] of Object.entries(byFile)) {
    const hold = (it, reason) => held.push({ n: it.n, at: it.at, reason, old: it.text, new: it.neu });
    if (KEEP_FILES.test(file) || !fs.existsSync(path.join(ROOT, file))) { items.forEach((it) => hold(it, "触らないファイル・無いファイル")); continue; }
    const text = read(file);
    const base = scan(text, file);
    const byId = Object.fromEntries(units(file, text, base.comments).map((u) => [u.id, u]));
    const todo = [];
    for (const it of items) {
      const u = byId[it.id];
      if (!u) { hold(it, "元の塊が見つからない（ほかで変わった）"); continue; }
      const why = guard(it.text, it.neu);
      if (why) { hold(it, why); continue; }
      todo.push({ it, e: edit(text, u, it.neu) });
    }
    const same = (s) => { const r = scan(s, file); return r.sig === base.sig && r.errs === base.errs; };
    let out = put(text, todo.map((x) => x.e));
    let ok = todo;
    if (!same(out)) {
      ok = [];
      for (const x of todo.slice().sort((a, b) => b.e[0] - a.e[0])) {
        const next = put(text, [...ok, x].map((y) => y.e));
        if (same(next)) ok.push(x); else hold(x.it, "コメントを抜いたコードが変わる");
      }
      out = put(text, ok.map((x) => x.e));
    }
    if (!ok.length) continue;
    if (!dry) fs.writeFileSync(path.join(ROOT, file), out);
    wrote += ok.length;
    saved += len(text) - len(out);
    dated += ok.filter((x) => /20\d\d年|\d{1,2}月\d{1,2}日/.test(x.it.neu)).length;
  }
  const name = path.basename(bp, ".json").replace(/^batch-/, "");
  if (held.length) fs.writeFileSync(path.join(path.dirname(bp), `held-${name}.json`), JSON.stringify(held, null, 1));
  console.log(`${dry ? "（試しに）" : ""}書いた ${wrote}塊・${saved.toLocaleString()}字減・保留 ${held.length}${held.length ? `（held-${name}.json）` : ""}${dated ? `・日付が残る ${dated}` : ""}`);
}

function check(args) {
  const bi = args.indexOf("--base");
  const base = bi >= 0 ? args[bi + 1] : "HEAD";
  let files = args.filter((a, i) => !a.startsWith("--") && (bi < 0 || i !== bi + 1));
  const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  if (!files.length) files = git("diff", "--name-only", base, "--", "*.js").split("\n").filter(Boolean);
  const bad = [];
  for (const f of files) {
    let old;
    try { old = git("show", `${base}:${f}`); } catch (e) { continue; }
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    const a = scan(old, f);
    const b = scan(read(f), f);
    if (a.sig !== b.sig || a.errs !== b.errs) bad.push(f);
  }
  console.log(bad.length ? `コードが変わった：${bad.join(" ")}` : `コメントを抜いたコードは ${base} と同じ（${files.length}本）`);
  if (bad.length) process.exitCode = 1;
}

const [cmd, ...rest] = process.argv.slice(2);
const CMDS = { stats, extract: () => extract(rest), apply: () => apply(rest), check: () => check(rest) };
if (!CMDS[cmd]) { console.log("使い方：node tools/slim.js stats | extract [DIR] | apply 束.json 答え.json [--dry] | check [--base REV]"); process.exit(1); }
CMDS[cmd]();
