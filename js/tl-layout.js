/* =========================================================
   くらしノート — 今日の面の表の組み方（docs/todo-timeline.md の「表」）

   **DOM も store も触らない純粋な部品**——当たり外れは node の表で測れます（tests/tl-layout.js）。
   行の高さは時間の長さではない（字が決める）。ここが決めるのは並び・重なりの列・いまの居る所と、運ぶときの 高さ ⇔ 時刻。

   table(items, opts) … 行の並び
     入力 [{ id, atMin, untilMin, known, loose, dot }]
       known＝長さを決めた用事か、loose＝時刻を決めていない（1：いまのすぐ下、2：一日の終わり）、
       dot＝済ませた時刻の点（長さが無いので重なりに数えない）
     opts { now, soon, end, gaps } … now＝いま（分。今日だけ）、soon＝時刻なしより先に置く間近の用事（分）、end＝一日の終わり（分）、
       gaps＝空きを出す日か（過ぎた日は出さない）
     出力 { blocks, live, past, key }
       blocks … 上から { row: id }（ひとつ）・{ pack, lanes, tracks }（重なり）・{ now, until }（いまの線。until＝次の用事か一日の終わりまで空いている。0＝もう無い）・
       { gap: [始まり, 終わり] }（空き）・{ loose: [id], bare }（時刻なし。bare＝入る空きが無いので見出しを置く）・{ last: [id] }
       live … 最中の一件（線の代わりに、その行がいまを言う）。past … 終わりを過ぎた id。key … 並びの見分け字
   axis(points, opts) … 組んだ表の高さ ⇔ 時刻
   strip(items, opts) … 同じ一日を横一本に（「一日の帯」。docs/redesign.md 6節）
   ========================================================= */
(function () {
  "use strict";
  const KN = window.KN;

  const DAY_START = 5 * 60, DAY_END = 23 * 60;   // 帯の左右の端（はみ出す用事のぶん広げる）
  const SOON = 60;        // いまから一時間以内に始まる用事は、時刻なしの下に埋もれさせない
  const GAP = 30;         // これより短い空きは言わない（時刻なしの用事も入れない）
  const MAX_LANES = 3;
  const EDGE = 40;        // 表の外側で、最初の行より前・最後の行より後の時刻を選べる幅（px）

  /** 時刻のある用事を、始まりの順に。長さ未定の終わりは見込みなので、次の用事にかかれば次の頭で止める（重なりにしない）。 */
  function spans(items) {
    const list = (items || []).filter((it) => it && Number.isFinite(it.atMin));
    const starts = list.map((it) => it.atMin).sort((a, b) => a - b);
    return list.map((it) => {
      let end = Math.max(it.atMin + 1, Number(it.untilMin) || 0);
      const next = it.known ? null : starts.find((a) => a > it.atMin);
      if (next != null && next < end) end = next;
      return { id: it.id, at: it.atMin, end };
    }).sort((a, b) => a.at - b.at || b.end - a.end);
  }

  /** 最中の一件：始まって終わっていないもののうち、いちばん後に始まったもの（同じなら先に終わるほう）。 */
  const liveOf = (list, now) => (now == null ? null
    : list.filter((d) => d.at <= now && now < d.end).sort((a, b) => b.at - a.at || a.end - b.end)[0] || null);

  /** 重なる連なりを列に分ける。始まりと終わりを横の線（track）にそろえるので、時刻の順は高さでも読める。
      列の上限を超えたものは札にせず、その時間にいる最後の列の more へ。 */
  function pack(run) {
    const ends = [], cells = run.map((d) => {
      let lane = ends.findIndex((e) => e <= d.at);
      if (lane < 0) lane = ends.push(0) - 1;
      ends[lane] = d.end;
      return { id: d.id, at: d.at, end: d.end, lane, more: [] };
    });
    const shown = cells.filter((c) => c.lane < MAX_LANES);
    cells.filter((c) => c.lane >= MAX_LANES).forEach((c) => {
      const last = shown.filter((s) => s.lane === MAX_LANES - 1);
      (last.filter((s) => s.at <= c.at && c.at < s.end).pop() || last[last.length - 1]).more.push(c.id);
    });
    const cuts = [...new Set(shown.flatMap((c) => [c.at, c.end]))].sort((a, b) => a - b);
    shown.forEach((c) => { c.from = cuts.indexOf(c.at) + 1; c.to = cuts.indexOf(c.end) + 1; });
    return { pack: shown, lanes: Math.min(ends.length, MAX_LANES), tracks: cuts.length - 1 };
  }

  function table(items, opts) {
    const o = Object.assign({ now: null, soon: SOON, end: null, gaps: true }, opts || {});
    const all = (items || []).filter(Boolean), of = (n) => all.filter((it) => it.loose === n).map((it) => it.id);
    const timed = spans(all.filter((it) => !it.loose && !it.dot));
    const runs = [];
    timed.forEach((d) => {
      const r = runs[runs.length - 1];
      if (r && d.at < r.end) { r.list.push(d); r.end = Math.max(r.end, d.end); } else runs.push({ at: d.at, end: d.end, list: [d] });
    });
    all.filter((it) => it.dot).forEach((it) => runs.push({ at: it.atMin, end: it.atMin, list: [it] }));
    runs.sort((a, b) => a.at - b.at);
    const put = (r) => blocks.push(r.list.length > 1 ? pack(r.list) : { row: r.list[0].id });
    const blocks = [], loose = of(1), last = of(2), now = o.now;
    let live = liveOf(timed, now);
    const here = now == null ? [] : runs.filter((r) => r.at <= now), ahead = runs.filter((r) => !here.includes(r));
    here.forEach(put);
    /* 空きは、埋まっている所の終わりから次の用事の頭まで。最後は一日の終わりまで（時刻なしが入るときだけ言う）。
       時刻なしは、間近の用事のあとの、いちばん手前の空きへ。先の日・過ぎた日は表の頭。 */
    let edge = now == null ? null : Math.max(now, ...here.map((r) => r.end));
    const gaps = ahead.map((r) => {
      const g = { at: edge == null ? r.at : edge, until: r.at };
      edge = Math.max(g.at, r.end);
      return g;
    }).concat({ at: edge, until: Math.max(edge || 0, o.end || 0), tail: true });
    const long = (g) => g.until - g.at >= GAP;
    const seat = now == null || !loose.length ? -1 : gaps.findIndex((g) => long(g) && (g.tail || g.until - now > o.soon));
    if (now == null && loose.length) blocks.push({ loose, bare: true });
    gaps.forEach((g, i) => {
      if (!i && now != null && !live) blocks.push({ now, until: g.until > now ? g.until : 0 });   // 一日の終わりを過ぎたら 0（毎分変えない）
      else if (o.gaps && long(g) && (!g.tail || i === seat)) blocks.push({ gap: [g.at, g.until] });
      if (i === seat) blocks.push({ loose });
      if (!g.tail) put(ahead[i]);
      else if (now != null && loose.length && seat < 0) blocks.push({ loose, bare: true });
    });
    if (last.length) blocks.push({ last });
    // 列に入りきらなかった用事が最中なら、いまを言うのはそれを預かる行。
    const host = live && blocks.flatMap((b) => b.pack || []).find((c) => c.more.includes(live.id));
    live = host ? host.id : live ? live.id : null;
    const past = now == null ? [] : timed.filter((d) => d.end <= now).map((d) => d.id);
    return { blocks, live, past, key: JSON.stringify([blocks.map((b) => (b.now == null ? b : ["now", b.until])), live, past]) };
  }

  /** 組んだ表の高さ ⇔ 時刻。points は上から { y, min }（時刻のある行の頭と、いまの線）、end は最後の行の { y: 下端, min: 終わり }。
      あいだは比例で割る（行の高さは時間の長さではないので、速さは場所ごとに違う）。表の上と下は from・to（一日の始まり・終わり）まで。 */
  function axis(points, opts) {
    const { end = null, height = 0, from = DAY_START, to = DAY_END } = opts || {};
    const pts = [];
    const put = (y, min) => {
      const p = pts[pts.length - 1];
      if (!p || (y > p.y && min > p.min)) pts.push({ y, min });
    };
    const first = points[0];
    if (!first) put(0, from);
    else if (from < first.min) put(first.y > 8 ? 0 : first.y - EDGE, from);
    points.forEach((p) => put(p.y, p.min));
    if (end) put(end.y, end.min);
    const low = Math.max(pts[pts.length - 1].y, end ? end.y : 0);
    put(height - low > 8 ? height : low + EDGE, to);
    const read = (a, b) => (v) => {
      let i = 1;
      while (i < pts.length - 1 && v > pts[i][a]) i++;
      const p = pts[i - 1], q = pts[i] || p;
      const x = q === p ? 0 : Math.min(1, Math.max(0, (v - p[a]) / (q[a] - p[a])));
      return p[b] + (q[b] - p[b]) * x;
    };
    const tail = pts[pts.length - 1];
    return { y: read("min", "y"), minAt: read("y", "min"), top: pts[0].y, bottom: tail.y, from: pts[0].min, to: tail.min };
  }

  /* 一日の帯：同じ一日（5〜23時、はみ出す用事のぶん広げる）を横一本の 0〜1 に。長さ未定の用事は幅 0（見込みを長さのように
     描かない。画面は最低の幅の点にする）。state … past（過ぎた・済んだ）・live（最中の一件）・""（これから）。opts.past＝過ぎた日。
     合計と空き：now（分。無ければ一日の始まり）から終わりまでのうち、長さを決めた用事が占める分（重なりは一度だけ）と残り。 */
  function strip(items, opts) {
    const o = Object.assign({ now: null, past: false }, opts || {});
    const list = (items || []).filter((it) => it && Number.isFinite(it.atMin));
    const endOf = (it) => (it.known ? Math.max(it.atMin, Number(it.untilMin) || it.atMin) : it.atMin);
    const from = Math.min(DAY_START, ...list.map((it) => it.atMin));
    const to = Math.max(DAY_END, ...list.map(endOf));
    const x = (min) => Math.min(1, Math.max(0, (min - from) / (to - from)));
    const run = spans(list.filter((it) => !it.done)), live = liveOf(run, o.now);
    const gone = new Set(run.filter((d) => o.now != null && d.end <= o.now).map((d) => d.id));
    const bars = list.map((it) => ({ id: it.id, left: x(it.atMin), width: x(endOf(it)) - x(it.atMin),
      state: o.past || it.done || gone.has(it.id) ? "past" : live && live.id === it.id ? "live" : "" }));
    const ticks = [6, 12, 18].map((h) => h * 60).filter((m) => m >= from && m <= to);
    const after = o.now == null ? from : Math.min(to, Math.max(from, o.now));
    const busy = list.filter((it) => it.known).map((it) => [Math.max(after, it.atMin), Math.min(to, endOf(it))])
      .filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
    let planned = 0, reach = after;
    busy.forEach(([a, b]) => { if (b > reach) { planned += b - Math.max(a, reach); reach = b; } });
    return { from, to, x, bars, ticks, planned: Math.round(planned), free: Math.round(to - after - planned) };
  }

  KN.tlLayout = { table, axis, strip };
})();
