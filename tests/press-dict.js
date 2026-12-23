/* 押したときの返事は三種の見張り（roadmap-unify の U6、docs/motion.md の「押したときの返事は三種」）。

   一、base.css の :root に名前が五つある（--press-wide・--press-dot・--press-sink・--press-fade・--press-off）。
   二、:active の中に数字の `scale`・`opacity` が無く、`transform` で縮めない（倍率は `scale:` で、名前で）。
      ＋だけは膨らむ（css/screens.css の .add-fab）ので外す。
   三、押せないときの薄さは --press-off 一つ。
   四、行と升の地は --press-sink へ沈む。主な行（買うもの・用事・ノート・アーカイブ）は一拍おいてから、
      用事の行は持ち上がったら・運んでいるあいだは沈まない。時間割も「これから」も、行のどこを押しても沈む。
   五、押しても見た目が何も変わらなかったもの（2026年10月9日の実測の33種と、その残りの6種）も、名前で返事をする。
   画面は開かない。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/press-dict.js */
const fs = require("fs");
const path = require("path");
const { checker } = require("./lib");

const ROOT = path.join(__dirname, "..");
const t = checker("press-dict");
const FILES = ["css/base.css", "css/components.css", "css/screens.css"];
const src = FILES.map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
/* 一拍おく規則は、押したと決まったあとの姿（.is-act。motion.js）と並べて書く。下はどれも :active と読む。 */
const bare = [...src.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /:active/.test(m[1]) && /transition(-delay)?\s*:[^;]*var\(--m-press\)\s*[,;]/.test(m[2])
  && /--press-(sink|fade)/.test(m[2]) && !/transition\s*:\s*opacity var\(--m-press\)/.test(m[2]) && /:active/.test(m[1].replace(/:is\(:active, \.is-act\)/g, "")));

/* いちばん内側の「選択子 { 宣言 }」を全部（@media の中も）。 */
const rules = [...src.replace(/:is\(:active, \.is-act\)/g, ":active").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((m) => ({ sel: m[1].trim().replace(/\s+/g, " "), body: m[2] }));

const base = fs.readFileSync(path.join(ROOT, "css/base.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const root = base.slice(base.indexOf(":root {"), base.indexOf("}", base.indexOf(":root {")));
for (const n of ["--press-wide", "--press-dot", "--press-sink", "--press-fade", "--press-off"]) {
  t.check(`:root に ${n}`, new RegExp(`${n}\\s*:`).test(root));
}

t.check("一拍おく返事は、速い一押しでも見える（:is(:active, .is-act) と並べて書く）", !bare.length, bare.map((m) => m[1].trim()).join(" / "));
/* .is-act は押した一拍だけの印で、motion.js が剥がす。同じ名を付けっぱなしの印に使うと、その行はずっと沈んで見え、押すと印が消える。 */
const other = [...src.replace(/:is\(:active, \.is-act\)/g, ":active").matchAll(/([^{}]*\.is-act\b[^{}]*)\{/g)].map((m) => m[1].trim()).filter((s) => s !== ".is-act");
const users = fs.readdirSync(path.join(ROOT, "js")).filter((f) => /^[^_].*\.js$/.test(f) && f !== "motion.js"
  && /["'` ]is-act["'` ]/.test(fs.readFileSync(path.join(ROOT, "js", f), "utf8")));
t.check("押した一拍の印（.is-act）を、ほかの意味で使わない", !other.length && !users.length, [...other, ...users].join(" / "));
const active = rules.filter((r) => r.sel.includes(":active"));
t.check(":active を三十個より多く読めた", active.length > 30, `${active.length} 個`);
const SWELL = /^\.add-fab(\.is-open)?:active$/;
const num = active.filter((r) => !SWELL.test(r.sel)
  && (/(^|[;\s])(scale|opacity)\s*:\s*[\d.]/.test(r.body) || /(^|[;\s])transform\s*:[^;]*scale\(/.test(r.body)));
t.check(":active の中に数字の scale・opacity・transform の縮みが無い", !num.length,
  num.map((r) => `${r.sel} { ${r.body.trim()} }`).join("\n      "));

const off = rules.filter((r) => /:disabled|\[disabled\]|\[aria-disabled="true"\]/.test(r.sel)
  && /(^|[;\s])opacity\s*:/.test(r.body) && !/opacity\s*:\s*var\(--press-off\)/.test(r.body));
t.check("押せないときの薄さは --press-off 一つ", !off.length, off.map((r) => r.sel).join(" / "));

/* 時間割の札は白い地を持つので、li の地だけ沈めても見えない（2026年12月まで、押しても何も変わらなかった）。札の地ごと沈める。 */
const tl = rules.find((r) => /^\.tl-row:not\(\.is-lifted\).*:active/.test(r.sel)), card = rules.find((r) => r.sel === ".tl-row .item.tl-item" && /background/.test(r.body));
t.check("時間割の行は、札の地ごと沈む（--tl-bg）", !!tl && /--tl-bg\s*:\s*var\(--press-sink\)/.test(tl.body) && !!card && /var\(--tl-bg/.test(card.body));

const surf = active.filter((r) => /background\s*:\s*var\(--c-surface-2\)/.test(r.body) && !/is-years/.test(r.sel));
t.check(":active の地は --c-surface-2 でなく --press-sink", !surf.length, surf.map((r) => r.sel).join(" / "));

const ROWS = [
  ["買うもの", /\.item\b.*:has\(> \.item-body:active\)/],
  ["用事", /^\.tl-row:not\(\.is-lifted\):not\(\.is-dragging \*\):active:not\(:has\(\.check:active/],
  ["ノート", /\.note-row\.is-card:has\(> \.note-open:active\)/],
  ["設定", /^\.set-row:active$/],
  ["暦の升", /^\.cal-day:active$/], ["紙の中の一覧", /^button\.row:active$/],
  ["social", /\.sc-row:has\(> button\.sc-row-hit:active\)/], ["daily の中の social", /\.sd-row:has\(> \.sd-hit:active\)/],
];
for (const [name, re] of ROWS) {
  const r = rules.find((x) => re.test(x.sel));
  t.check(`${name}の行は沈む（--press-sink）`, !!r && /var\(--press-sink\)/.test(r.body), r ? r.sel : "規則が無い");
  t.check(`${name}の行は一拍おいて沈む`, !!r && /transition(-delay)?\s*:[^;]*var\(--m-press\)/.test(r.body));
}

/* 五、押しても見た目が何も変わらなかったもの（2026年10月9日の実測）も、名前で返事をする。
   字だけの行は一拍おいて薄まる。 */
const QUIET = [
  ["買うものの絵の丸", /\.item-emoji:active/], ["今日買ったものの開け閉め", /\.day-bought-toggle:active/],
  ["品物の紙の★", /\.pd-fav:active/], ["行く日を決める帯", /\.trip-plan-btn:active/],
  ["価格の行", /\.product:has\(> \.product-main:active\)/],
  ["「これから」の行", /^\.tl-row:not\(\.is-lifted\).*:active/], ["「これから」の見出し", /\.tl-someday-add:active/],
  ["はみ出しの一行", /\.tl-over:active/],
  ["食事の枠", /\.diet-slot-view.*:active/], ["体重と食事のカード", /\.hl-hero:active/], ["からだの四つの札", /\.hl-met:active/],
  ["目標の札", /\.hl-goal:active/], ["日記の行", /\.arc-log-row:active/], ["積み上げの行", /\.arc-feed-row:active/],
  ["ノートの道具", /\.note-tool.*:active/],
  ["ノートブック", /\.note-nb-btn:active/], ["書いた日時", /\.note-when:active/], ["月の升", /\.mp-cell:active/],
  ["これからの二週間の一枚", /\.up-day:active/], ["日付・時刻の欄", /\.when-btn:active/], ["ドラムの行", /\.note-wheel-row:active/],
  ["切り替え", /\.seg-btn:active/], ["色の丸", /\.accent-dot:active/], ["畳んだ説明の見出し", /\.set-more > summary:active/],
  ["トーストの「元に戻す」", /\.toast-action:active/],
  /* 残りの6種（同じ日の二度目の実測）。時間割の丸（.tl-rail）は行ごと沈む（上の「用事」）。 */
  ["待つ・いつかの見出し", /\.tl-shelf-head:active/], ["アーカイブの見出し", /\.done-head:active/],
  ["小窓の暦の日", /\.pop-cal-day:not\(:disabled\):not\(\[aria-pressed="true"\]\):active/],
  ["小窓の暦の選んである日", /\.pop-cal-day\[aria-pressed="true"\]:active/],
  ["social の面の札", /\.sc-tab:active/], ["social の見出しの口・手順の札", /\.sc-h-link.*:active/], ["daily の social の見出し", /\.sd-head:active/],
  ["ノートを検索", /\.nt-find:active/], ["仕事", /\.wk-work:active/], ["カテゴリに分類", /\.shelf-sort:active/], ["季節の扉", /\.arc-door-face:active/],
];
for (const [name, re] of QUIET) {
  const r = rules.find((x) => re.test(x.sel));
  t.check(`${name}は押したら返事をする（--press-*）`, !!r && /var\(--press-(wide|dot|sink|fade)\)/.test(r.body), r ? r.sel : "規則が無い");
}
for (const [name, re] of [["日記の行", /\.arc-log-row:active/], ["積み上げの行", /\.arc-feed-row:active/],
  ["食事の枠", /\.diet-slot-view.*:active/], ["ドラムの行", /\.note-wheel-row:active/], ["「これから」の行", /^\.tl-row:not\(\.is-lifted\).*:active/]]) {
  const r = rules.find((x) => re.test(x.sel));
  t.check(`${name}は一拍おいて返事をする`, !!r && /transition(-delay)?\s*:[^;]*var\(--m-press\)/.test(r.body));
}

t.done();
