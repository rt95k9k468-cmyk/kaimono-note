/* 今日の面の表の組み方（js/tl-layout.js・docs/todo-timeline.md の「表」）。画面は開かない。
   並び（いまの線・最中の一件・間近の用事・空き・時刻なし）・重なりの列・高さ ⇔ 時刻・一日の帯。
   走らせ方：NODE_PATH=/opt/node22/lib/node_modules node tests/tl-layout.js */
const fs = require("fs");
const path = require("path");
const { checker } = require("./lib");

const t = checker("tl-layout");
const win = { KN: {} };
new Function("window", fs.readFileSync(path.join(__dirname, "..", "js", "tl-layout.js"), "utf8"))(win);
const { table, axis, strip } = win.KN.tlLayout;
const H = (h, m = 0) => h * 60 + m;
const it = (id, a, u, known = true) => ({ id, atMin: a, untilMin: u, known });
const any = (id, loose = 1) => ({ id, atMin: H(11), untilMin: H(12), known: true, loose });
const near = (a, b) => Math.abs(a - b) < 0.01;
/** 並びを一行の字に：用事は id、いまの線は |、重なりは (a+b)、空きは ~、時刻なしは [x y]（見出しつきは *）、一日の終わりは {z}。 */
const say = (r) => r.blocks.map((b) => (b.now != null ? "|" : b.row ? b.row : b.pack ? `(${b.pack.map((c) => c.id).join("+")})` : b.gap ? "~"
  : b.loose ? `${b.bare ? "*" : ""}[${b.loose.join(" ")}]` : `{${b.last.join(" ")}}`)).join(" ");
/** 空き（いまの線のぶんも）を「始まり-終わり」の時刻で。 */
const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const gaps = (r) => r.blocks.filter((b) => b.gap || b.now != null).map((b) => (b.gap ? b.gap.map(hm).join("-") : `|${b.until ? hm(b.until) : ""}`)).join(" ");

/* ---- 並び ---- */
const day = [it("a", H(6), H(7)), it("b", H(7), H(8)), it("c", H(19), H(22))];
let r = table([...day, any("x"), any("y"), any("z", 2)], { now: H(10, 36) });
t.check("いまの線は過ぎた行のあと、時刻なしはそのすぐ下、毎晩は終わり", say(r) === "a b | [x y] c {z}" && r.live === null, say(r));
t.check("過ぎた行（終わりがいま以前）", r.past.join() === "a,b", r.past.join());

r = table([...day, it("n", H(10, 15), H(11, 15)), any("x")], { now: H(10, 36) });
t.check("用事の最中は線を引かない（その行がいまを言う）。時刻なしは、終わったあとの空きへ", say(r) === "a b n ~ [x] c" && gaps(r) === "11:15-19:00" && r.live === "n", say(r) + " " + gaps(r) + " " + r.live);
r = table([it("n", H(10), H(11))], { now: H(11) });
t.check("終わりちょうどは、もう過ぎた", say(r) === "n |" && r.live === null && r.past.join() === "n", say(r));
r = table([it("n", H(10), H(11))], { now: H(10) });
t.check("始まりちょうどは、最中", r.live === "n" && r.past.length === 0, say(r));

r = table([it("s", H(11, 30), H(12)), it("l", H(11, 40), H(12), false), it("f", H(12), H(13)), any("x")], { now: H(10, 36), end: H(23) });
t.check("一時間以内に始まる用事は時刻なしより先。空かずに続く用事も先で、時刻なしは次の空きへ", say(r) === "| (s+l) f ~ [x]" && gaps(r) === "|11:30 13:00-23:00", say(r) + " " + gaps(r));
r = table([it("s", H(11, 30), H(12)), it("f", H(13), H(14)), any("x")], { now: H(10, 36), end: H(23) });
t.check("間近の用事のあとが空いていれば、そこへ（最後の用事のあとの空きは言わない）", say(r) === "| s ~ [x] f" && gaps(r) === "|11:30 12:00-13:00", say(r) + " " + gaps(r));
r = table([it("s", H(11, 36), H(12)), it("f", H(11, 37), H(12)), any("x")], { now: H(10, 36), soon: 60 });
t.check("ちょうど60分先は間近（重なる連なりは一緒に）。入る空きが無ければ、終わりに見出しを置く", say(r) === "| (s+f) *[x]", say(r));
r = table([it("s", H(11, 37), H(12)), any("x")], { now: H(10, 36) });
t.check("61分先はまだ下", say(r) === "| [x] s", say(r));

r = table([it("m", H(9), H(10)), any("x"), any("z", 2)], {});
t.check("いまを渡さない日：時刻なしが頭・線は無い・過ぎた行も無い", say(r) === "*[x] m {z}" && !r.past.length && r.live === null, say(r));
t.check("用事が無い今日も、いまの線は居る", say(table([], { now: H(10), end: H(23) })) === "|" && gaps(table([], { now: H(10), end: H(23) })) === "|23:00");

const k = (m) => table([...day, any("x")], { now: m }).key;
t.check("見分け字：同じ所にいるあいだは変わらない", k(H(10)) === k(H(10, 36)));
t.check("見分け字：行をまたぐ・間近になると変わる", k(H(17, 59)) !== k(H(18)) && k(H(18, 59)) !== k(H(19)) && k(H(6, 59)) !== k(H(7)));
t.check("見分け字：一日の終わりを過ぎたら、毎分は変わらない", [0, 1, 30].map((m) => table([...day, any("x")], { now: H(23, m), end: H(23) }).key).every((x, i, a) => x === a[0]));

/* ---- 空き ---- */
r = table([it("a", H(9), H(10)), it("b", H(10, 29), H(11)), it("c", H(11, 30), H(12))], { now: H(9, 30), end: H(23) });
t.check("空きは30分から言う（29分は言わない）", say(r) === "a b ~ c" && gaps(r) === "11:00-11:30", say(r) + " " + gaps(r));
r = table([it("a", H(9), H(12)), it("b", H(10), H(10, 30)), it("c", H(14), H(15))], {});
t.check("先の日も用事のあいだの空きを言う（始まりは、重なりのいちばん遅い終わりから）", say(r) === "(a+b) ~ c" && gaps(r) === "12:00-14:00", say(r) + " " + gaps(r));
r = table([it("a", H(9), H(10)), it("c", H(14), H(15))], { gaps: false });
t.check("過ぎた日は空きを言わない", say(r) === "a c", say(r));

/* ---- 重なり ---- */
r = table([it("a", H(9), H(11)), it("b", H(10), H(10, 30))], {});
const two = r.blocks[0];
t.check("重なった二件は2列。始まりと終わりの線をそろえる", two.lanes === 2 && two.tracks === 3
  && two.pack.map((c) => [c.lane, c.from, c.to].join(":")).join(" ") === "0:1:4 1:2:3", JSON.stringify(two));
r = table([it("a", H(9), H(12)), it("b", H(9), H(12)), it("c", H(9), H(12)), it("d", H(9, 30), H(10, 30))], { now: H(9, 40) });
t.check("四件目は列にせず、3列目の more へ。最中の一件が隠れたら預かる行がいまを言う", r.blocks[0].pack.length === 3
  && r.blocks[0].pack[2].more.join() === "d" && r.live === r.blocks[0].pack[2].id, JSON.stringify(r.blocks[0]) + r.live);
r = table([it("a", H(9), H(10)), it("b", H(10), H(11))], {});
t.check("続く二件は重なりではない", say(r) === "a b", say(r));
r = table([it("a", H(9), H(11, 5), false), it("b", H(11), H(12))], {});
t.check("長さ未定の見込みは次の頭で止め、列に割れない", say(r) === "a b", say(r));
r = table([it("a", H(14), H(18)), it("b", H(15), H(16))], { now: H(15, 30) });
t.check("最中が二つなら、あとに始まったほう", r.live === "b" && !r.past.length, r.live);
r = table([it("a", H(14), H(18)), it("b", H(15), H(16))], { now: H(17) });
t.check("短いほうが終われば、長いほうが最中に戻る", r.live === "a" && r.past.join() === "b", r.live + r.past);
r = table([it("a", H(9), H(11)), { id: "p", atMin: H(10), dot: true }, { id: "q", atMin: H(8), dot: true }], { gaps: false });
t.check("済ませた時刻の点は重なりに数えず、時刻の順に置く", say(r) === "q a p", say(r));

/* ---- 高さ ⇔ 時刻（運ぶとき） ---- */
let A = axis([{ y: 0, min: H(6) }, { y: 54, min: H(7) }, { y: 126, min: H(10, 36) }, { y: 280, min: H(19) }],
  { end: { y: 334, min: H(22) }, height: 334, from: H(5), to: H(23) });
t.check("行の頭がその時刻", [[0, H(6)], [54, H(7)], [126, H(10, 36)], [280, H(19)]].every(([y, m]) => near(A.minAt(y), m) && near(A.y(m), y)));
t.check("あいだは比例で割る", near(A.minAt(27), H(6, 30)) && near(A.y(H(20, 30)), 307));
t.check("表の上と下で、一日の始まり・終わりまで選べる", near(A.minAt(-40), H(5)) && near(A.minAt(374), H(23)) && A.top === -40 && A.bottom === 374, [A.top, A.bottom].join());
t.check("外はみ出しは端で止まる", near(A.minAt(-500), H(5)) && near(A.minAt(5000), H(23)) && near(A.y(H(3)), -40));
A = axis([{ y: 130, min: H(9) }], { end: { y: 184, min: H(10) }, height: 184, from: H(5), to: H(23) });
t.check("上に時刻なしの行があれば、その背が朝のぶん", A.top === 0 && near(A.minAt(65), H(7)), String(A.minAt(65)));
A = axis([{ y: 0, min: H(9) }, { y: 54, min: H(9) }, { y: 108, min: H(12) }], { end: { y: 162, min: H(13) }, height: 270, from: H(9), to: H(23) });
t.check("同じ時刻・戻る時刻は数えず、下の時刻なしの背が夜のぶん", near(A.minAt(108), H(12)) && A.bottom === 270 && near(A.minAt(270), H(23)) && A.top === 0, JSON.stringify([A.top, A.bottom]));
A = axis([], { height: 108, from: H(5), to: H(23) });
t.check("時刻のある行が無い日も、表の背に一日を割る", near(A.minAt(54), H(14)));
A = axis([{ y: 0, min: H(22) }], { end: { y: 54, min: H(24, 30) }, height: 54, from: H(5), to: H(23) });
t.check("一日の終わりを過ぎる用事も、下の端はその終わり", near(A.minAt(54), H(24, 30)) && A.to === H(24, 30));

/* ---- 一日の帯（T2：合計と空き） ---- */
let st = strip([it("a", H(10), H(10, 30)), it("b", H(14), H(15)), it("c", H(14, 30), H(15, 30)), it("d", H(17), H(17, 30), false)], { now: H(10, 30) });
t.check("帯：5〜23時の一本（x(5時)＝0・x(14時)＝0.5・x(23時)＝1）", st.from === H(5) && st.to === H(23) && near(st.x(H(14)), 0.5) && near(st.x(H(23)), 1), JSON.stringify([st.from, st.to]));
t.check("帯：長さ未定は幅0（見込みを長さに描かない）", near(st.bars[3].width, 0) && near(st.bars[1].width, 1 / 18), JSON.stringify(st.bars));
t.check("帯：字は 6・12・18 だけ", st.ticks.join() === [6, 12, 18].map((h) => H(h)).join(), st.ticks.join());
t.check("帯：過ぎた・これから", st.bars.map((b) => b.state).join() === "past,,,", st.bars.map((b) => b.state).join());
t.check("T2：予定はいまから先の長さを決めた分（重なりは一度・過ぎた分と長さ未定は数えない）＝90分", st.planned === 90, String(st.planned));
t.check("T2：空き＝いまから終わりまで − 予定（12時間30分 − 90分）", st.free === 12 * 60 + 30 - 90, String(st.free));
st = strip([it("a", H(14), H(18)), it("b", H(15), H(16)), { ...it("c", H(15), H(17)), done: true }], { now: H(15, 30) });
t.check("帯：最中は一件だけ、済んだものは過ぎた色", st.bars.map((b) => b.state).join() === ",live,past", st.bars.map((b) => b.state).join());
st = strip([it("a", H(22), H(24))], { past: true });
t.check("帯：はみ出す用事のぶん広げる・いまが無ければ一日ぶん・過ぎた日はみな過ぎた色", st.to === H(24) && st.planned === 120
  && st.free === 19 * 60 - 120 && st.bars[0].state === "past", JSON.stringify([st.to, st.planned, st.free]));

t.done();
