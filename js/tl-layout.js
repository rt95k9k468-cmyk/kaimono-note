/* =========================================================
   くらしノート — 今日の面の升の並べ方（docs/todo-timeline.md の「升」）

   **DOM も store も触らない純粋な部品**——当たり外れは node の表で測れます（tests/tl-layout.js）。
   升の大きさは時間の長さではない。ここが決めるのは並びと役（いま・次・大事・ほか）と、運ぶときの物差し。

   tiles(items, opts) … 升の並び
     入力 [{ id, atMin, untilMin, known, loose, dot, star }]
       known＝長さを決めた用事か、loose＝時刻を決めていない（1：前日まで、2：時刻なし、3：毎晩）、
       dot＝長さを持たない点（ほかの日に済ませた時刻）、star＝星の付いた一件
     opts { now, end, gaps } … now＝いま（分。今日だけ）、end＝一日の終わり（分）、gaps＝空きを言う日か（過ぎた日は言わない）
     出力 { live, next, bar, order, prev, loose, last, stars, past, gap, key }
       live … 最中の一件。next … 次の一件。bar … どちらも無い今日（一日の終わりまでの空きも言う）。
       order … 時刻のあるもの全部（最中・次も含めて始まりの順。役は色だけで、席は時刻が決める）。
       prev・loose・last … そのあとに続く 前日まで・時刻なし（星が先）・毎晩。stars … 星の付いた（最中・次でない）id。
       past … 終わりを過ぎた id。gap … いまから先でいちばん手前の空き { at, until, before }（before はその空きの次の用事の id）。key … 並びの見分け字
   lanes(items) … 物差しの上の塊：重なる用事を列に分ける
   snap(raw, stops) … 指の高さの時刻 → 決める時刻
   strip(items, opts) … 同じ一日を横一本に（「一日の帯」。docs/redesign.md 6節）。spread(centers, w) … その上の絵を重ねない置き場
   ========================================================= */
(function () {
  "use strict";
  const KN = window.KN;

  const DAY_START = 5 * 60, DAY_END = 23 * 60;   // 帯の左右の端（はみ出す用事のぶん広げる）
  const GAP = 30;         // これより短い空きは言わない
  const STEP = 5;         // 指で決める時刻のきざみ
  const PULL = 4;         // ほかの用事の始まり・終わりへ吸いつく幅（分）。5分の目がどれも選べるよう、きざみより狭く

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

  function tiles(items, opts) {
    const o = Object.assign({ now: null, end: null, gaps: true }, opts || {}), now = o.now;
    const all = (items || []).filter(Boolean), of = (n) => all.filter((it) => it.loose === n).map((it) => it.id);
    const timed = all.filter((it) => !it.loose), run = spans(timed.filter((it) => !it.dot));
    const line = run.concat(timed.filter((it) => it.dot && Number.isFinite(it.atMin)).map((it) => ({ id: it.id, at: it.atMin, end: it.atMin })))
      .sort((a, b) => a.at - b.at || b.end - a.end);
    const live = liveOf(run, now), next = now == null ? null : line.find((d) => d.at > now) || null;
    const lead = [live, next].filter(Boolean).map((d) => d.id), prev = of(1), none = of(2), last = of(3);
    const starred = new Set(all.filter((it) => it.star && !lead.includes(it.id)).map((it) => it.id));
    const loose = [...none.filter((id) => starred.has(id)), ...none.filter((id) => !starred.has(id))];
    const bar = now != null && !live && !next;
    /* 空き：いま（先の日は最初の用事の終わり）から先で、いちばん手前の30分以上。最後の用事のあとは、時刻なしが入るときと、
       もう何も無い今日だけ。 */
    const gap = (() => {
      if (now == null && !o.gaps) return null;
      let edge = now;
      for (const d of line) {
        if (edge != null && d.at - edge >= GAP) return { at: edge, until: d.at, before: d.id };
        edge = Math.max(edge == null ? d.end : edge, d.end);
      }
      return now != null && o.end != null && o.end - edge >= GAP && (bar || prev.length || none.length) ? { at: edge, until: o.end, before: null } : null;
    })();
    const past = now == null ? [] : run.filter((d) => d.end <= now).map((d) => d.id);
    const id = (d) => (d ? d.id : null);
    return { live: id(live), next: id(next), bar, order: line.map((d) => d.id), prev, loose, last, stars: [...starred], past, gap,
      key: JSON.stringify([id(live), id(next), past, gap && [gap.at === now ? "now" : gap.at, gap.until]]) };   // 毎分変わる値は入れない（面ごと毎分組み直す）
  }

  /** 物差しの塊：始まりの順に、重なる連なりごとの列（lane）と列の数（of）。長さ未定は見込みで、次の頭で止める。 */
  function lanes(items) {
    const out = [];
    let run = [], ends = [], until = -1;
    const shut = () => { run.forEach((d) => { d.of = ends.length; }); run = []; ends = []; };
    spans(items).forEach((d) => {
      if (d.at >= until) shut();
      let lane = ends.findIndex((e) => e <= d.at);
      if (lane < 0) lane = ends.push(0) - 1;
      ends[lane] = d.end;
      until = Math.max(until, d.end);
      run.push(d);
      out.push(Object.assign(d, { lane }));
    });
    shut();
    return out;
  }

  /** 指の高さの時刻 → 決める時刻（分）。近くに用事の端（stops）があればそこ、無ければ5分の目。一日の中で止める。 */
  function snap(raw, stops) {
    const near = (stops || []).filter((m) => Math.abs(m - raw) <= PULL).sort((a, b) => Math.abs(a - raw) - Math.abs(b - raw))[0];
    return Math.max(0, Math.min(24 * 60 - STEP, near != null ? near : Math.round(raw / STEP) * STEP));
  }

  /** 帯の上の絵の置き場：中心（0〜1）を順に、幅 w ずつ空くように横へずらす（左から押し出し、右の端で折り返して詰める）。
      入りきらない数なら、等分に重ねる。返りは渡した順。 */
  function spread(centers, w) {
    const n = centers.length, step = Math.min(w, 1 / Math.max(1, n)), order = centers.map((c, i) => i).sort((a, b) => centers[a] - centers[b]), at = [];
    let edge = step / 2;
    order.forEach((i) => { at[i] = Math.max(centers[i], edge); edge = at[i] + step; });
    edge = 1 - step / 2;
    order.slice().reverse().forEach((i) => { at[i] = Math.min(at[i], edge); edge = at[i] - step; });
    return at;
  }

  /* 一日の帯：一日の始まりから終わりまで（opts.start・end。無ければ5〜23時。はみ出す用事のぶん広げる）を横一本の 0〜1 に。hours は
     1時間ごとの区切り、ticks は数字（3時間おき）。長さ未定の用事は幅 0（見込みを長さのように
     描かない。画面は最低の幅の点にする）。state … past（過ぎた・済んだ）・live（最中の一件）・""（これから）。opts.past＝過ぎた日。
     合計と空き：now（分。無ければ一日の始まり）から終わりまでのうち、長さを決めた用事が占める分（重なりは一度だけ）と残り。 */
  function strip(items, opts) {
    const o = Object.assign({ now: null, past: false, start: DAY_START, end: DAY_END }, opts || {});
    const list = (items || []).filter((it) => it && Number.isFinite(it.atMin));
    const endOf = (it) => (it.known ? Math.max(it.atMin, Number(it.untilMin) || it.atMin) : it.atMin);
    const from = Math.min(o.start, ...list.map((it) => it.atMin));
    const to = Math.max(o.end, ...list.map(endOf));
    const x = (min) => Math.min(1, Math.max(0, (min - from) / (to - from)));
    const run = spans(list.filter((it) => !it.done)), live = liveOf(run, o.now);
    const gone = new Set(run.filter((d) => o.now != null && d.end <= o.now).map((d) => d.id));
    const bars = list.map((it) => ({ id: it.id, left: x(it.atMin), width: x(endOf(it)) - x(it.atMin),
      state: o.past || it.done || gone.has(it.id) ? "past" : live && live.id === it.id ? "live" : "" }));
    const hours = [];
    for (let m = Math.floor(from / 60) * 60 + 60; m < to; m += 60) hours.push(m);
    const ticks = [];
    for (let m = Math.ceil(from / 180) * 180; m <= to; m += 180) ticks.push(m);
    const after = o.now == null ? from : Math.min(to, Math.max(from, o.now));
    const busy = list.filter((it) => it.known).map((it) => [Math.max(after, it.atMin), Math.min(to, endOf(it))])
      .filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
    let planned = 0, reach = after;
    busy.forEach(([a, b]) => { if (b > reach) { planned += b - Math.max(a, reach); reach = b; } });
    return { from, to, x, bars, hours, ticks, planned: Math.round(planned), free: Math.round(to - after - planned) };
  }

  KN.tlLayout = { tiles, lanes, snap, strip, spread };
})();
