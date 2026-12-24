/* 日付と時刻の入れ方は一つ（roadmap-unify の U8・docs/todo-items.md の「日付と時刻の欄」）。

   一、JS に端末の日付欄・時刻欄（`type="date"`・`type="time"`・`datetime-local`）が無い。
   二、`data-when` を書いた欄は隠した <input>（`type="hidden"`）——書きかけの保存（makeGuard）が value を数えるので。
   三、`data-when` を書いたファイルは `KN.ui.whenFields` か、それを必ず呼ぶ social の `formSheet` を呼ぶ（呼ばないと欄が見えない）。
   四、ui.js が `popTime`・`whenFields` を出している。
   五、打った字の読み（when-parse）：知らせやメールの書き方（25日(金) 18:30）・来月1日・30分後・13〜15時・毎週土日・平日 6:30 を読み、
      題に見える字（平日の過ごし方・毎週水やり・過ぎた今月5日）は読まない。
   画面は開かない。

   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/when-dict.js */
const fs = require("fs");
const path = require("path");
const { checker } = require("./lib");

const ROOT = path.join(__dirname, "..");
const t = checker("when-dict");
const dir = path.join(ROOT, "js");
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
const src = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")]));
t.check("js を二十本より多く読めた", files.length > 20, `${files.length} 本`);

const native = [];
for (const [f, s] of Object.entries(src)) {
  for (const m of s.matchAll(/type\s*=\s*\\?["'](date|time|datetime-local)\\?["']|\.type\s*=\s*["'](date|time)["']/g)) native.push(`${f}: ${m[0]}`);
}
t.check("端末の日付欄・時刻欄が JS に無い", !native.length, native.join("\n      "));

const tags = [];
for (const [f, s] of Object.entries(src)) {
  for (const m of s.matchAll(/<input\b[^>]*\bdata-when="(day|far|time)"[^>]*>/g)) tags.push({ f, tag: m[0] });
}
/* 積み上げの紙の日付は2026年10月12日に外した（十四 → 十三）。用事の日付の欄は RS で札つきの暦へ（11月12日、十三 → 十二）。
   どこからも開かない食事の紙を外した（十二 → 十）。 */
t.check("data-when の欄が十より多くある", tags.length >= 10, `${tags.length} 個`);
const notHidden = tags.filter((x) => !/type="hidden"/.test(x.tag));
t.check("data-when の欄はみな type=\"hidden\"", !notHidden.length, notHidden.map((x) => `${x.f}: ${x.tag}`).join("\n      "));
const form = /function formSheet\([\s\S]{0,1600}?KN\.ui\.whenFields\(body\)/.test(src["screen-social.js"]);
const noCall = [...new Set(tags.map((x) => x.f))].filter((f) => !/KN\.ui\.whenFields\(/.test(src[f]) && !(form && /\bformSheet\(/.test(src[f])));
t.check("data-when を書いたファイルは KN.ui.whenFields を呼ぶ", !noCall.length, noCall.join(", "));

const ex = src["ui.js"].slice(src["ui.js"].lastIndexOf("return {"));
t.check("ui.js が popTime・whenFields を出す", /\bpopTime\b/.test(ex) && /\bwhenFields\b/.test(ex));

global.window = global;
require(path.join(ROOT, "js", "util.js"));
require(path.join(ROOT, "js", "when-parse.js"));
/* 水曜の 14:20 に打ったとして。[打った字, 題, 日, 時刻, 長さ, くり返す曜日]（無ければ ""）。 */
[
  ["25日(金) 18:30 歯医者", "歯医者", "2026-12-25", "18:30"], ["12/25（金・祝） 10時〜 会", "会", "2026-12-25", "10:00"],
  ["1/8 (金) 病院", "病院", "2027-01-08"], ["12月25日金曜日 18:30 忘年会", "忘年会", "2026-12-25", "18:30"],
  ["明日(木) 10:00 会議", "会議", "2026-12-24", "10:00"], ["明日 金曜のごみ", "金曜のごみ", "2026-12-24"],
  ["来月1日 家賃", "家賃", "2027-01-01"], ["家賃 来月の10日", "家賃", "2027-01-10"], ["今月5日 支払い", "今月5日 支払い"],
  ["30分後 洗濯物", "洗濯物", "2026-12-23", "14:50"], ["電話 1時間半後", "電話", "2026-12-23", "15:50"], ["10時間後に薬", "薬", "2026-12-24", "00:20"],
  ["今夜8時 映画", "映画", "2026-12-23", "20:00"], ["12/30 今夜8時 映画", "映画", "2026-12-30", "20:00"], ["お昼12時半 銀行", "銀行", "", "12:30"],
  ["15時〜 30分 散歩", "散歩", "", "15:00", 30], ["18:30〜歯医者", "歯医者", "", "18:30"], ["2/14〜 確定申告", "確定申告", "2027-02-14"], ["1/2個 キャベツ", "1/2個 キャベツ"], ["2〜3日 様子を見る", "2〜3日 様子を見る"], ["今日から3人で会議", "3人で会議", "2026-12-23"],
  ["13〜15時 会議", "会議", "", "13:00", 120], ["午後5〜7時 稽古", "稽古", "", "17:00", 120], ["夜8時〜10時 映画", "映画", "", "20:00", 120],
  ["毎週土日 掃除", "掃除", "2026-12-26", "", "", "0,6"], ["毎週月水金 9:00 ジム", "ジム", "2026-12-23", "09:00", "", "1,3,5"], ["毎週水やり", "水やり", "", "", "", ""],
  ["平日 6:30 起きる", "起きる", "2026-12-23", "06:30", "", "1,2,3,4,5"], ["平日の過ごし方を考える", "平日の過ごし方を考える"], ["平日 買い物", "平日 買い物"],
  ["今度の日曜 映画", "映画", "2026-12-27"], ["次の土曜 買い出し", "買い出し", "2026-12-26"], ["2月末 更新", "更新", "2027-02-28"], ["12月末 支払い", "支払い", "2026-12-31"], ["来年3月4日 発表会", "発表会", "2027-03-04"],
  ["元日 初詣", "初詣", "2027-01-01"], ["大晦日 そば", "そば", "2026-12-31"], ["年内無休", "年内無休"], ["次の日曜日 墓参り", "墓参り", "2026-12-27"],
  ["保護者会 1/15 10時", "保護者会", "2027-01-15", "10:00"], ["ランチ 1/20 12:00", "ランチ", "2027-01-20", "12:00"], ["保護者会 1/15 10時から", "保護者会", "2027-01-15", "10:00"], ["10時からあげを作る", "からあげを作る", "", "10:00"], ["面談 1/15 10時半", "面談", "2027-01-15", "10:30"], ["面談 1/15 10時〜11時", "面談", "2027-01-15", "10:00", "60"],
  ["らっきょうを漬ける", "らっきょうを漬ける"], ["らっきょう", "らっきょう"], ["べんきょう", "べんきょう"], ["明日葉", "明日葉"], ["あしたば", "あしたば"], ["日曜大工", "日曜大工"], ["毎日新聞", "毎日新聞"],
  ["あしたばんごはん", "ばんごはん", "2026-12-24"], ["きょう歯医者", "歯医者", "2026-12-23"], ["歯医者 あした", "歯医者", "2026-12-24"],
].forEach(([text, title, due = "", time = "", minutes = "", days = ""], i) => {
  if (!i) t.check("言い直しは紙と同じ形（土・日の順・9:00）", KN.whenParse.describe(KN.whenParse.parse("毎週土日 9〜10時 掃除", { today: "2026-12-23" })).replace(`${KN.util.formatDay("2026-12-26")} `, "") === "毎週 土・日 9:00〜10:00");   // 日の言い方（明後日・12/26）は壁の時計しだい
  const r = KN.whenParse.parse(text, { today: "2026-12-23", now: 14 * 60 + 20 });
  const got = [r.title, r.due || "", r.time || "", r.minutes || "", (r.repeatDays || []).join()];
  t.check(`「${text}」→ ${[title, due, time, minutes, days].filter(Boolean).join("・")}`, got.join("|") === [title, due, time, minutes, days].join("|"), got.join("|"));
});
/* 何日にもまたがる予定（終わりの日まで）。 */
for (const [text, title, a, z, time] of [["出張 1/15〜1/17", "出張", "2027-01-15", "2027-01-17"], ["1/15(金)〜1/17(日) 出張", "出張", "2027-01-15", "2027-01-17"], ["出張 1/15-17 9時", "出張", "2027-01-15", "2027-01-17", "09:00"],
  ["1月15〜17日 出張", "出張", "2027-01-15", "2027-01-17"], ["15日から17日まで 出張", "出張", "2027-01-15", "2027-01-17"], ["明日から3日間 断食", "断食", "2026-12-24", "2026-12-26"], ["1/15から2泊3日で箱根", "箱根", "2027-01-15", "2027-01-17"],
  ["箱根 1/15 2泊3日", "箱根", "2027-01-15", "2027-01-17"], ["金曜〜日曜 旅行", "旅行", "2026-12-25", "2026-12-27"], ["帰省 12/28-1/3", "帰省", "2026-12-28", "2027-01-03"], ["12/20〜12/25 展示会", "展示会", "2026-12-20", "2026-12-25"],
  ["1/15 18:30-19:30 歯医者", "歯医者", "2027-01-15", undefined, "18:30"]]) {
  const r = KN.whenParse.parse(text, { today: "2026-12-23" });
  t.check(`「${text}」→ ${title}・${a}〜${z || "その日"}`, r.title === title && r.due === a && r.endDay === z && r.time === time && !r.deadline, JSON.stringify([r.title, r.due, r.endDay, r.time]));
}
for (const [text, title, day] of [["書類 1/15締切", "書類", "2027-01-15"], ["1/15 必着 申込書", "申込書", "2027-01-15"], ["明日中に返信", "返信", "2026-12-24"], ["年内に大掃除", "大掃除", "2026-12-31"], ["明日まで レポート", "レポート", "2026-12-24"]]) {
  const r = KN.whenParse.parse(text, { today: "2026-12-23" });
  t.check(`「${text}」→ ${title}・期限 ${day}`, r.title === title && r.deadline === day && !r.due, JSON.stringify([r.title, r.deadline, r.due]));
}

t.done();
