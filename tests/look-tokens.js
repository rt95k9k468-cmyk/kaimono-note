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
  ["字の太さは札で（400/700 も直に書かない）", /font-weight:\s*\d/, /^@font-face/],
  ["角は札と同じ値を直に書かない", /border-radius:\s*(6|10|14|16|999)px\s*[;}!]/],
  ["行の高さは札と同じ値を直に書かない", /line-height:\s*(1\.2|1\.6|1\.75)\s*[;}!]/],
  ["札と同じ大きさの字は札で", /calc\((10|11|13|15|17|21|28|40)px \* var\(--fs-k\)\)/],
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

/* 選んだ駒は墨（--c-sel＝字の色）。刷る駒（保存・＋。--c-primary-fill）は、どの面・どの刷り色でも隣の無彩の駒
   （--c-surface-2）から 3 以上離れる。刷り色の行（--a-f・--a-p・--a-nf・--a-np）は base.css から。 */
{
  const lum = (hex) => { const c = /^#([0-9a-f]{6})$/i.exec(hex); if (!c) return NaN;
    return [0, 2, 4].map((i) => parseInt(c[1].slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
      .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const pick = (/\.seg-btn\[aria-pressed="true"\]\s*\{[^}]*?background:\s*([^;]+);/.exec(read("css/screens.css")) || [])[1] || "";
  t.check("選んだ駒は墨の塗り", pick === "var(--c-sel)" && /--c-sel:\s*var\(--c-text\)/.test(base), pick);
  const keys = [...base.matchAll(/--c-surface-2:\s*(#[0-9a-f]{6})/gi)].map((m) => m[1]), dark = keys.filter((k) => lum(k) < 0.1), light = keys.filter((k) => lum(k) >= 0.1);
  const low = [];
  for (const m of base.matchAll(/:root\[data-accent="([a-z0-9]+)"\](?:\[data-sekki="(\d+)"\])?(?:, [^{]*)?\s*\{([^}]*--a-p[^}]*)\}/g)) {
    const v = (n) => (new RegExp(`--a-${n}:\\s*(#[0-9a-f]{6})`, "i").exec(m[3]) || [])[1], id = m[1] + (m[2] ? ":" + m[2] : "");
    const f = v("f") || v("p");
    light.forEach((k) => { if (ratio(f, k) < 3) low.push(`${id} ${f}/${k} ${ratio(f, k)}`); });
    const nf = v("nf") || v("np");
    dark.forEach((k) => { if (ratio(nf, k) < 3) low.push(`${id} 暗 ${nf}/${k} ${ratio(nf, k)}`); });
  }
  t.check("刷る駒は、どの刷り色でも無彩の駒から 3 以上離れる", keys.length > 3 && !low.length, low.slice(0, 5).join(" ") || `面 ${keys.length}`);

  /* 曜日の七色（docs/look.md「原色も、AI じみた揃い方もしない」）：鮮やかさ（OKLCH の C）の上限、塗りの深さが揃いすぎない、紫が藤色（h 270〜312）へ寄らない。 */
  const lc = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, q = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, q), (Math.atan2(q, a) * 180 / Math.PI + 360) % 360];
  };
  const CAP = { p: 0.082, g: 0.088, f: 0.07, s: 0.015, np: 0.058, nf: 0.07, ns: 0.02 }, over = [], tone = [];
  const days = [...base.matchAll(/:root\[data-accent="(d[0-6])"\], [^{]*\{([^}]*)\}/g)];
  days.forEach(([, id, body]) => Object.keys(CAP).forEach((n) => {
    const hex = (new RegExp(`--a-${n}:\\s*(#[0-9a-f]{6})`, "i").exec(body) || [])[1], [L, C, h] = hex ? lc(hex) : [NaN, NaN, NaN];
    if (!(C <= CAP[n])) over.push(`${id} --a-${n} ${hex} 鮮やかさ ${C.toFixed(3)}>${CAP[n]}`);
    if (C > 0.02 && h > 270 && h < 312) over.push(`${id} --a-${n} ${hex} 藤色 h${Math.round(h)}`);
    if (n === "f") tone.push(L);
  }));
  t.check("曜日の七色：原色を使わない・藤色へ寄せない・塗りの深さを一律に揃えない", days.length === 7 && !over.length && Math.max(...tone) - Math.min(...tone) >= 0.05,
    over.slice(0, 4).join(" ") || tone.map((x) => x.toFixed(3)).join(" "));
}

t.done();
