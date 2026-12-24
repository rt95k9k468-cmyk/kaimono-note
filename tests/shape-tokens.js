/* 形の札の見張り（docs/look.md の「形の札」。2026年12月22日に「日めくり」の形へ）。門。画面は開かない。

   - 見出しは墨。節の下（表の頭）は墨の罫。カード（囲む線・影・地の色）に戻さない
   - 面を替える字の列は塗らない、見方の切り替え（`.seg`）と絞る札（`.chip`）は選ぶと刷り色の塗り
   - 体重の期間は `.seg`（丸札の chipRow に戻さない）
   - 紙の頭（`.sheet-hero`）は一つの顔：地を持たず墨の字

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/shape-tokens.js */
const fs = require("fs");
const path = require("path");
const { checker } = require("./lib");

const ROOT = path.join(__dirname, "..");
const t = checker("shape-tokens");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = ["css/base.css", "css/components.css", "css/screens.css"].map(read).join("\n");
/* 規則の一覧（@media の中も一段だけ平らに）。 */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, " "), body: m[2] }));
const has = (sel) => rules.filter((r) => r.sel === sel || r.sel.split(",").some((s) => s.trim() === sel));
const colorOf = (body) => ((/(?:^|[;\s])color:\s*([^;]+)/.exec(body) || [])[1] || "").trim();

const HEADS = [".tk-h", ".arc-log-head h2", ".set-head", ".todo-head", "#screen-social .sc-h"];
const bad = HEADS.filter((h) => !has(h).length || has(h).some((r) => colorOf(r.body) && !/^var\(--c-text\)/.test(colorOf(r.body))));
t.check("見出しの字は墨（--c-text）", !bad.length, bad.join(" "));
const RULED = [".set-card", ".sa-rows", ".arc-log-body", ".notes-list", ".hl-mets", ".hl-list", ":is(#screen-social, .sc-plan) .sc-rows"];
const flat = RULED.filter((h) => !has(h).some((r) => /border-top:\s*1px solid var\(--c-text\)/.test(r.body)));
t.check("表の頭は墨の罫 1px", !flat.length, flat.join(" "));
t.check("紙の中の見出しも墨の罫", has(".sheet .section-title").some((r) => /inset 0 -1px 0 var\(--c-text\)/.test(r.body)));
const boxed = [".card", ".set-card", ".sd-card", ".sa-rows", ".arc-log", ".note-row.is-card"].filter((h) => has(h).some((r) => /border-radius:|box-shadow:(?!\s*none)|(?:^|[;\s])border:\s*1px/.test(r.body)));
t.check("カード（角・影・囲む線）に戻さない", !boxed.length, boxed.join(" "));

const on = (sel) => has(sel).map((r) => r.body).join(";");
t.check("選んだ駒（.seg・.chip）は墨の塗りに、その上の字の色", ['.seg-btn[aria-pressed="true"]', '.chip[aria-pressed="true"]'].every((x) => /background(?:-color)?:\s*var\(--c-sel\)/.test(on(x)) && /color:\s*var\(--c-sel-on\)/.test(on(x))));
t.check("面の切り替え（今日｜週｜月・これから｜記録）は塗らず、いまの面を 4px の墨の罫と太い字で言う（組の細い罫は引かない）", !has(":is(.wk-faces .seg, #screen-social .sc-tabs)::after").length && /font:\s*var\(--fw-regular\)/.test(on(".wk-faces .seg-btn")) && /background:\s*none/.test(on(':is(.wk-faces .seg-btn, #screen-social .sc-tab)[aria-pressed="true"]'))
  && /height:\s*4px/.test(on(':is(.wk-faces .seg-btn, #screen-social .sc-tabs .sc-tab)[aria-pressed="true"]::before')) && /min-width:\s*44px/.test(on(".wk-faces .seg-btn")));

const diet = read("js/screen-diet.js");
t.check("体重の期間は `.seg`（丸札に戻さない）",
  /class="seg diet-range js-range"/.test(diet) && !/chipRow\([^)]*js-range/.test(diet));

const hero = has(".sheet-hero");
t.check("紙の頭は地を持たず墨の字", hero.length && !hero.some((r) => /background/.test(r.body)) && hero.some((r) => colorOf(r.body) === "var(--c-text)"), hero.map((r) => r.body.trim()).join(" | "));
const white = rules.filter((r) => /\.(sheet-hero|hero-cap|hero-title|hero-facts|hero-fact)\b/.test(r.sel)
  && !/hero-node|todo-dot/.test(r.sel) && /(?:^|[;\s])color:\s*#fff\b/.test(r.body));
t.check("紙の頭の字を白に戻さない（粒の中の絵だけ白）", !white.length, white.map((r) => r.sel).join(" | "));
t.check("品物の紙は頭の地を別に持たない（一つの顔）", !has(".sheet-hero.pd-hero").length);

t.done();
