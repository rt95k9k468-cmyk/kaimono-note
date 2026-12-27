/* 今日の面の升の並べ方（js/tl-layout.js・docs/todo-timeline.md の「升」）。画面は開かない。
   並びと役（いま・次・大事・残り・時刻なし・空き）・物差しの列・指の時刻の決め方・一日の帯。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/tl-layout.js */
const fs = require("fs");
const path = require("path");
const { checker } = require("./lib");

const t = checker("tl-layout");
const win = { KN: {} };
new Function("window", fs.readFileSync(path.join(__dirname, "..", "js", "tl-layout.js"), "utf8"))(win);
const { tiles, lanes, snap, strip, spread } = win.KN.tlLayout;
const H = (h, m = 0) => h * 60 + m;
const it = (id, a, u, known = true) => ({ id, atMin: a, untilMin: u, known });
const any = (id, loose = 2) => ({ id, atMin: H(11), untilMin: H(12), known: true, loose });
const near = (a, b) => Math.abs(a - b) < 0.01;
const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
/** 並びを一行の字に：!最中 >次 ★大事 残り [時刻なし] {一日の終わり} ~空き。時刻のある残りが無い今日は |。 */
const mark = (r, id) => (id === r.live ? `!${id}` : id === r.next ? `>${id}` : r.stars.includes(id) ? `★${id}` : id);
const say = (r) => [r.bar && "|", ...r.order.map((id) => mark(r, id)), r.prev.length && `(${r.prev.join(" ")})`,
  r.loose.length && `[${r.loose.map((id) => mark(r, id)).join(" ")}]`, r.last.length && `{${r.last.join(" ")}}`, r.gap && `~${hm(r.gap.at)}-${hm(r.gap.until)}`].filter(Boolean).join(" ");
const star = (x) => ({ ...x, star: true });

/* ---- 並び ---- */
const day = [it("a", H(6), H(7)), it("b", H(10), H(11)), it("c", H(12, 30), H(13, 30)), it("d", H(14), H(15))];
let r = tiles([any("x"), it("d", H(14), H(15)), any("z", 3), ...day.slice(0, 3), any("y"), any("q", 1)], { now: H(10, 30), end: H(23) });
t.check("時刻のあるものは始まりの順（最中・次も席は時刻）→ 前日まで → 時刻なし → 毎晩 → 空き", say(r) === "a !b >c d (q) [x y] {z} ~11:00-12:30" && !r.bar, say(r));
t.check("空きはその時刻の次の用事の手前", r.gap.before === "c", r.gap.before);
t.check("終わりを過ぎたものは past（まだの用事。役は残りのまま）", r.past.join() === "a", r.past.join());
r = tiles(day, { now: H(8), end: H(23) });
t.check("最中が無ければ、次が立つ。空きはいまから", say(r) === "a >b c d ~8:00-10:00" && r.live === null, say(r));
r = tiles([...day, any("x")], { now: H(15), end: H(23) });
t.check("次も無ければ、一日の終わりまでの空き（終わりちょうどは、もう過ぎた）", say(r) === "| a b c d [x] ~15:00-23:00" && r.bar && r.past.join() === "a,b,c,d", say(r));
t.check("始まりちょうどは最中", tiles(day, { now: H(10) }).live === "b");
t.check("用事が無い今日も、印（bar）は立つ", say(tiles([], { now: H(10), end: H(23) })) === "| ~10:00-23:00");
r = tiles([it("a", H(14), H(18)), it("b", H(15), H(16))], { now: H(15, 30) });
t.check("最中が二つなら、あとに始まったほう。もう一つは残り（過ぎてはいない）", say(r) === "a !b" && !r.past.length, say(r));
t.check("短いほうが終われば、長いほうが最中に戻る", tiles([it("a", H(14), H(18)), it("b", H(15), H(16))], { now: H(17) }).live === "a");
r = tiles([it("a", H(9), H(11, 5), false), it("b", H(11), H(12))], { now: H(11, 2) });
t.check("長さ未定の見込みは、次の頭で止める", r.live === "b" && r.past.join() === "a", r.live + r.past);
r = tiles([it("a", H(9), H(10)), { id: "p", atMin: H(12), dot: true }], { now: H(10, 30), end: H(23) });
t.check("時刻だけの点（social の予定）も次になる。空きはそこまで", say(r) === "a >p ~10:30-12:00", say(r));

/* ---- 大事な一件 ---- */
r = tiles([...day.slice(0, 3), star(any("x")), any("y"), star(day[3])], { now: H(10, 30), end: H(23) });
t.check("星は色だけ（時刻のあるものは動かない）。時刻なしでは星が先。付いたものだけで、選ばない", say(r) === "a !b >c ★d [★x y] ~11:00-12:30", say(r));
r = tiles([star(day[1]), star(day[2]), day[3]], { now: H(10, 30), end: H(23) });
t.check("最中・次に星が付いていれば、そこで言う（二度出さない）", say(r) === "!b >c d ~11:00-12:30", say(r));
r = tiles([any("y"), star(any("x"))], {});
t.check("時刻なしの星は先", say(r) === "[★x y]", say(r));

/* ---- ほかの日 ---- */
r = tiles([it("m", H(9), H(10)), any("x"), it("n", H(12), H(13)), star(any("y"))], {});
t.check("いまを渡さない日：最中も次も過ぎたものも無い。空きは用事のあいだだけ", say(r) === "m n [★y x] ~10:00-12:00" && !r.past.length && !r.bar, say(r));
t.check("過ぎた日は空きを言わない", tiles([it("a", H(9), H(10)), it("c", H(14), H(15))], { gaps: false }).gap === null);
r = tiles([it("a", H(9), H(11)), { id: "p", atMin: H(10), dot: true }, { id: "q", atMin: H(8), dot: true }], { gaps: false });
t.check("済ませた時刻の点も、時刻の順に", say(r) === "q a p", say(r));

/* ---- 空き ---- */
const gapOf = (xs, o) => { const g = tiles(xs, { end: H(23), ...o }).gap; return g ? `${hm(g.at)}-${hm(g.until)}` : ""; };
t.check("空きは30分から（29分は言わず、その先を探す）", gapOf([it("a", H(9), H(10)), it("b", H(10, 29), H(11)), it("c", H(11, 30), H(12))], { now: H(9, 30) }) === "11:00-11:30");
t.check("最後の用事のあとは、時刻なしが入るときだけ", gapOf([it("a", H(9), H(10))], { now: H(9, 30) }) === "" && gapOf([it("a", H(9), H(10)), any("x")], { now: H(9, 30) }) === "10:00-23:00");
t.check("重なりは、いちばん遅い終わりから数える", gapOf([it("a", H(9), H(12)), it("b", H(10), H(10, 30)), it("c", H(14), H(15))], {}) === "12:00-14:00");
t.check("一日の終わりを過ぎたら言わない", gapOf([any("x")], { now: H(23, 10) }) === "");

/* ---- 見分け字（分の拍で組み直すか） ---- */
const k = (m) => tiles([...day, any("x")], { now: m, end: H(23) }).key;
t.check("同じ所にいるあいだは変わらない", k(H(8)) === k(H(8, 40)) && k(H(10, 1)) === k(H(10, 59)) && k(H(16)) === k(H(20)));
t.check("最中・次・過ぎた・空きが替わる拍で変わる", k(H(9, 59)) !== k(H(10)) && k(H(10, 59)) !== k(H(11)) && k(H(9, 30)) !== k(H(9, 31)));
t.check("一日の終わりを過ぎたら、毎分は変わらない", [0, 1, 30].map((m) => k(H(23, m))).every((x, i, a) => x === a[0]));

/* ---- 物差し ---- */
const cols = (xs) => lanes(xs).map((d) => `${d.id}${d.lane}/${d.of}`).join(" ");
t.check("重ならなければ一列", cols([it("b", H(10), H(11)), it("a", H(9), H(10))]) === "a0/1 b0/1", cols([it("b", H(10), H(11)), it("a", H(9), H(10))]));
t.check("重なる連なりだけ列に分ける", cols([it("a", H(9), H(12)), it("b", H(10), H(10, 30)), it("c", H(10, 30), H(11)), it("d", H(14), H(15))]) === "a0/2 b1/2 c1/2 d0/1", cols([it("a", H(9), H(12)), it("b", H(10), H(10, 30)), it("c", H(10, 30), H(11)), it("d", H(14), H(15))]));
t.check("5分の目がどれも選べる（用事の端のすぐ隣も）", [0, 5, 20, 25, 30, 35, 55].every((m) => snap(H(11, m), [H(11), H(11, 30)]) === H(11, m)), String(snap(H(11, 5), [H(11)])));
t.check("用事の端の近くは、そこへ吸いつく（目に乗らない端も）", snap(H(11, 9), [H(11, 12), H(12)]) === H(11, 12) && snap(H(11, 16), [H(11, 12)]) === H(11, 12) && snap(H(11, 58), [H(12)]) === H(12));
t.check("一日の中で止まる", snap(-40, []) === 0 && snap(2000, []) === H(23, 55));

/* ---- 一日の帯（T2：合計と空き） ---- */
let st = strip([it("a", H(10), H(10, 30)), it("b", H(14), H(15)), it("c", H(14, 30), H(15, 30)), it("d", H(17), H(17, 30), false)], { now: H(10, 30) });
t.check("帯：5〜23時の一本（x(5時)＝0・x(14時)＝0.5・x(23時)＝1）", st.from === H(5) && st.to === H(23) && near(st.x(H(14)), 0.5) && near(st.x(H(23)), 1), JSON.stringify([st.from, st.to]));
t.check("帯：長さ未定は幅0（見込みを長さに描かない）", near(st.bars[3].width, 0) && near(st.bars[1].width, 1 / 18), JSON.stringify(st.bars));
t.check("帯：字は3時間おき、区切りは1時間ごと（端は線にしない）", st.ticks.join() === [6, 9, 12, 15, 18, 21].map((h) => H(h)).join() && st.hours.length === 17 && st.hours[0] === H(6) && st.hours[16] === H(22), [st.ticks, st.hours].join());
t.check("帯：過ぎた・これから", st.bars.map((b) => b.state).join() === "past,,,", st.bars.map((b) => b.state).join());
t.check("T2：予定はいまから先の長さを決めた分（重なりは一度・過ぎた分と長さ未定は数えない）＝90分", st.planned === 90, String(st.planned));
t.check("T2：空き＝いまから終わりまで − 予定（12時間30分 − 90分）", st.free === 12 * 60 + 30 - 90, String(st.free));
st = strip([it("a", H(14), H(18)), it("b", H(15), H(16)), { ...it("c", H(15), H(17)), done: true }], { now: H(15, 30) });
t.check("帯：最中は一件だけ、済んだものは過ぎた色", st.bars.map((b) => b.state).join() === ",live,past", st.bars.map((b) => b.state).join());
st = strip([it("a", H(22), H(24))], { past: true });
t.check("帯：はみ出す用事のぶん広げる・いまが無ければ一日ぶん・過ぎた日はみな過ぎた色", st.to === H(24) && st.planned === 120
  && st.free === 19 * 60 - 120 && st.bars[0].state === "past", JSON.stringify([st.to, st.planned, st.free]));

const own = strip([], { start: H(7), end: H(21) });
t.check("帯：端は一日の始まりと終わり（設定）", own.from === H(7) && own.to === H(21) && own.ticks[0] === H(9), JSON.stringify([own.from, own.to, own.ticks]));
const sp = spread([0.5, 0.5, 0.52, 0.99, 0], 0.1);
t.check("帯の絵：重なれば横へずらし、端から出ない", [...sp].sort((a, b) => a - b).every((x, i, a) => x >= 0.05 - 1e-9 && x <= 0.95 + 1e-9 && (!i || x - a[i - 1] >= 0.1 - 1e-9)) && sp[0] === 0.5, JSON.stringify(sp));
t.check("帯の絵：離れていれば動かさない", spread([0.2, 0.8], 0.1).join() === "0.2,0.8");

t.done();
