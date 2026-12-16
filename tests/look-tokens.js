/* 見た目の札の見張り（V12、docs/look.md の「見た目の札の表」）。

   base.css の `:root` にある色・影・角・余白・字・太さ・行の高さの札が、どれも表に
   載っているか（逆に、表にあって :root に無い名前も落とす）。そして、札と同じ値の
   直書き（太さ・角・行の高さ・札と同じ大きさの字）が CSS と JS に戻っていないか。
   暗い面は二度書いてある（システムに従う `@media (prefers-color-scheme: dark)` の
   `:root:not([data-theme="light"])…` と、自分で選んだ `:root[data-theme="dark"]…`）。その組が
   一行も違わないか（roadmap-unify の U3。片方だけ直すと、片方の暗い面だけ色がずれる）。
   画面は開かない。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/look-tokens.js */
const fs = require("fs");
const path = require("path");
const { checker } = require("./lib");

const ROOT = path.join(__dirname, "..");
const t = checker("look-tokens");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const base = read("css/base.css");
const root = base.slice(base.indexOf(":root {"), base.indexOf("@media (prefers-color-scheme: dark)"));
const FAM = /(--(?:c|shadow|r|sp|fs|fw|lh|row)-[a-z0-9-]+)\s*:/g;
const defined = new Set([...root.matchAll(FAM)].map((m) => m[1]));

const doc = fs.readFileSync(path.join(ROOT, "docs/look.md"), "utf8");
const from = doc.indexOf("### 見た目の札の表");
const to = doc.indexOf("\n### ", from + 1);
const sec = from < 0 ? "" : doc.slice(from, to < 0 ? undefined : to);
t.check("docs/look.md に「見た目の札の表」の節がある", !!sec);
const listed = new Set();
sec.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| 種類"))
  .forEach((l) => l.split("|")[2].replace(/`(--[a-z0-9-]+)`/g, (_, n) => listed.add(n)));

t.check("札が六十個より多い", defined.size > 60, `:root から ${defined.size} 個`);
const missing = [...defined].filter((n) => !listed.has(n));
t.check(":root の札がどれも表にある", !missing.length, missing.join(" "));
const stale = [...listed].filter((n) => !defined.has(n));
t.check("表の札がどれも :root にある", !stale.length, stale.join(" "));

/* 直書きの見張り。札の定義の行（`--xx:`）は数えない。 */
const files = ["css/base.css", "css/components.css", "css/screens.css",
  ...fs.readdirSync(path.join(ROOT, "js")).filter((f) => f.endsWith(".js")).map((f) => `js/${f}`)];
const RULES = [
  ["字の太さは札で（400/700 も直に書かない）", /font-weight:\s*\d/],
  ["角は札と同じ値を直に書かない", /border-radius:\s*(10|14|20|28|999)px\s*[;}!]/],
  ["行の高さは札と同じ値を直に書かない", /line-height:\s*(1\.2|1\.6|1\.75)\s*[;}!]/],
  /* .diet は札を一段上げるので、その中の .hl- は数のまま（意8） */
  ["札と同じ大きさの字は札で", /calc\((10|11|12\.5|13|14|16|17|19|24|32)px \* var\(--fs-k\)\)/, /^\.hl-/],
];
for (const [name, re, skip] of RULES) {
  const hits = [];
  for (const f of files) {
    read(f).split("\n").forEach((l, i) => {
      if (/^\s*--[a-z0-9-]+\s*:/.test(l)) return;
      if (re.test(l) && !(skip && skip.test(l))) hits.push(`${f}:${i + 1}`);
    });
  }
  t.check(name, !hits.length, hits.slice(0, 5).join(" "));
}

/* 無い札を読まない（代わりの値なし）。`font: … var(--無い名) …` は宣言ごと捨てられ、太さも書体も
   親のまま（左の列の小さな暦の頭が明朝・太字にならなかった。2026年12月の精読）。行の番号は元のまま数える。 */
{
  const hits = [];
  for (const f of files) {
    fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ""))
      .split("\n").forEach((l, i) => {
        for (const m of l.matchAll(/var\((--(?:c|shadow|r|sp|fs|fw|lh|row)-[a-z0-9-]+)\s*\)/g)) {
          if (!defined.has(m[1])) hits.push(`${f}:${i + 1} ${m[1]}`);
        }
      });
  }
  t.check("CSS と JS が読む札は :root にある（無い名前を代わりの値なしで読まない）", !hits.length, hits.slice(0, 5).join(" "));
}

/* 暗い面の二度書き。CSS を規則の木にして、@media の中の `:root:not([data-theme="light"])X` を
   `:root[data-theme="dark"]X` に読み替え、@media の外の同じ選択子と宣言を一つずつ照らす。 */
function rules(src, media = null, out = []) {
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf("{", i);
    if (open < 0) break;
    const head = src.slice(i, open).trim();
    let depth = 1, j = open + 1;
    for (; j < src.length && depth; j++) depth += src[j] === "{" ? 1 : src[j] === "}" ? -1 : 0;
    const body = src.slice(open + 1, j - 1);
    if (head.startsWith("@media")) rules(body, head, out);
    else if (!head.startsWith("@")) out.push({ media, sels: head.split(",").map((x) => x.trim().replace(/\s+/g, " ")), body });
    i = j;
  }
  return out;
}
const decls = (body) => body.split(";").map((d) => d.trim().replace(/\s+/g, " ")).filter(Boolean);
const LIGHT = ':root:not([data-theme="light"])', DARK = ':root[data-theme="dark"]';
const sys = new Map(), own = new Map();
const put = (m, k, list) => { if (!m.has(k)) m.set(k, new Set()); list.forEach((d) => m.get(k).add(d)); };
for (const f of ["css/base.css", "css/components.css", "css/screens.css"]) {
  for (const r of rules(read(f))) {
    const dark = r.media && /prefers-color-scheme:\s*dark/.test(r.media);
    /* ほかの条件（`prefers-contrast: more` など）と並べた暗い面は、同じ条件の中の `[data-theme="dark"]` と組む。 */
    const rest = dark ? r.media.replace(/\s*and\s*\(prefers-color-scheme:\s*dark\)|\(prefers-color-scheme:\s*dark\)\s*(and\s*)?/, "").replace(/^@media\s*$/, "").trim() : r.media;
    const at = rest ? `${rest} ` : "";
    for (const sel of r.sels) {
      if (dark && sel.startsWith(LIGHT)) put(sys, `${f} ${at}${DARK}${sel.slice(LIGHT.length)}`, decls(r.body));
      else if (!dark && sel.startsWith(DARK)) put(own, `${f} ${at}${sel}`, decls(r.body));
    }
  }
}
t.check("暗い面の二度書きが五組より多い（読めている印）", sys.size > 5, `${sys.size} 組`);
const diff = [];
for (const k of new Set([...sys.keys(), ...own.keys()])) {
  const a = sys.get(k) || new Set(), b = own.get(k) || new Set();
  const onlyA = [...a].filter((d) => !b.has(d)), onlyB = [...b].filter((d) => !a.has(d));
  if (onlyA.length) diff.push(`${k} — @media にだけ: ${onlyA.join("; ")}`);
  if (onlyB.length) diff.push(`${k} — [data-theme="dark"] にだけ: ${onlyB.join("; ")}`);
}
t.check("暗い面の @media と [data-theme=\"dark\"] が一行も違わない", !diff.length, diff.slice(0, 5).join("\n      "));

/* 選ぶ帯のつまみは、どの面でも帯の地（--c-surface-2）より明るい（総点検 C4。暗い面は前に帯より暗く 1.16）。
   明暗×装いの4つで、つまみの塗り（.seg-btn[aria-pressed="true"] の background）の札を引いて照らす。 */
{
  const blockOf = (sel) => { const i = base.indexOf(`${sel} {`); return i < 0 ? "" : base.slice(i, base.indexOf("}", i)); };
  const toks = (...sels) => { const m = {}; sels.forEach((s) => (s === ":root" ? root : blockOf(s)).replace(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g, (_, k, v) => { m[k] = v.trim(); })); return m; };
  const val = (m, v, n = 0) => { const r = /^var\((--[a-z0-9-]+)\s*(?:,\s*(.+))?\)$/.exec(v.trim()); return !r || n > 5 ? v.trim() : m[r[1]] != null ? val(m, m[r[1]], n + 1) : r[2] ? val(m, r[2], n + 1) : v; };
  const lum = (hex) => { const c = /^#([0-9a-f]{6})$/i.exec(hex); if (!c) return NaN;
    return [0, 2, 4].map((i) => parseInt(c[1].slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      .reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0); };
  const knob = (/\.seg-btn\[aria-pressed="true"\]\s*\{[^}]*?background:\s*([^;]+);/.exec(read("css/screens.css")) || [])[1] || "";
  const faces = {
    "明": toks(":root"), "明・モダン": toks(":root", ':root[data-attire="modern"]'),
    "暗": toks(":root", ':root[data-theme="dark"]'), "暗・モダン": toks(":root", ':root[data-theme="dark"]', ':root[data-theme="dark"][data-attire="modern"]'),
  };
  const out = Object.entries(faces).map(([k, m]) => { const a = lum(val(m, knob)), b = lum(val(m, "var(--c-surface-2)"));
    return { k, knob: val(m, knob), bar: val(m, "var(--c-surface-2)"), r: +((a + 0.05) / (b + 0.05)).toFixed(2) }; });
  t.check("選ぶ帯のつまみは明暗・装いのどれでも帯より明るい（暗い面は 1.3 以上）",
    out.every((o) => o.r > 1 && (!o.k.startsWith("暗") || o.r >= 1.3)), JSON.stringify(out));
}

t.done();
