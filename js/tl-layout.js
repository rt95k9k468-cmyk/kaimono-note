/* =========================================================
   くらしノート — 今日の面の物差し（docs/timeline-scale-design.md）

   用事の並び（plan.buildDay の items）を、縦軸が時間に比例する絵の
   位置へ直します。**DOM も store も触らない純粋な部品**——当たり外れは
   node の表で測れます（tests/tl-layout.js）。

   入力：[{ id, atMin, untilMin, known, least, clock }]（known＝長さを決めた用事か、least＝重ならないときの最低の高さ px、clock＝札の頭から
         時刻の字の下端まで）、opts.open＝{ id: 足す px }、opts.now＝{ min, h }（いまの札）
   出力：{ cards, folds, height, y(min), minAt(px), now }
     now … いまの札の { top, key }。空きの中なら上下を空け、用事の途中なら時刻の字の下に、入る高さを確かめて置く——次の行の時刻・罫・空きの
             目盛りに重ねない。key は居る所（変わったら組み直す）
   strip(items, opts)：同じ物差しを横一本に（畳んだ「一日の帯」。docs/redesign.md 6節）。
     { from, to, x(min)（0〜1）, bars: [{ id, left, width }]（0〜1）, ticks, planned, free }
     cards … 各札の { id, top, height, lane, lanes, more }（px）。
             重なった札は同じ連なりの中で列に分ける（lanes＝その連なりの列数）。
             列の上限を超えた札は札にせず、その時間にいる最後の列の札の `more`（id の配列）へ。
     folds … 畳んだ長い空き { fromMin, untilMin, top, height }
     y(min) … 時刻（分）→ 縦の位置（px）。畳んだ区間の中は区間の高さへ比例で割る。
     minAt(px) … その逆（つまんで動かす指の高さ → 時刻）。
   ========================================================= */
(function () {
  "use strict";
  const KN = window.KN;

  const DEFAULTS = {
    start: 5 * 60, end: 23 * 60,
    pxMin: 1.2,          // 1時間 72px
    minH: 60,            // 札の最低の高さ（60px のカード）。足りないぶんは時間を持たない継ぎ目
    minUnknownH: 60,     // 長さ未定の札（長さは言わない）
    foldMin: 90,         // これ以上の予定なしは畳む
    foldH: 18,           // 畳んだ区間の高さ（字なしの点線）
    air: 9,              // いまの札の上下の空き
    maxLanes: 3,
  };

  function layout(items, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const list = (items || []).filter((it) => it && Number.isFinite(it.atMin));

    /* 描く大きさ。札は最低 60px。短い札は時間を伸ばさず、札の下端に**時間を持たない継ぎ目**
       （手順の継ぎ目と同じ仕組み）を足して下を押し下げる——描いた高さを時間に読み替えて重なりを数えると、続けて置いた
       短い二件が左右の列に割れる。重なり（列）は本当の時間で数える。長さ未定の長さは見込み（plan の usualOf）で、
       次の用事にかかれば次の頭で止める（2列にしない）。 */
    const starts = list.map((it) => it.atMin).sort((a, b) => a - b);
    const drawn = list.map((it) => {
      const until = Number(it.untilMin) || it.atMin;
      let len = Math.max(0, until - it.atMin);
      if (!it.known) {
        const next = starts.find((a) => a > it.atMin);
        if (next != null && next < until) len = next - it.atMin;
      }
      len = Math.max(len, 1);
      const alone = !list.some((b) => b !== it && b.atMin < it.atMin + len && (Number(b.untilMin) || b.atMin) > it.atMin);
      const least = (alone && it.least) || (it.known ? o.minH : o.minUnknownH);
      return { it, at: it.atMin, end: it.atMin + len, alone, lift: Math.max(0, least - len * o.pxMin) };
    }).sort((a, b) => a.at - b.at || b.end - a.end);

    // 一日の範囲は、はみ出す札のぶん広げる（寝る時刻をすぎる用事など）。
    const from = Math.min(o.start, ...drawn.map((d) => d.at));
    const to = Math.max(o.end, ...drawn.map((d) => d.end));

    // ふさがっている時間帯（重なりをまとめたもの）と、そのあいだの空き。
    const busy = [];
    drawn.forEach((d) => {
      const last = busy[busy.length - 1];
      if (last && d.at < last.to) last.to = Math.max(last.to, d.end);
      else busy.push({ from: d.at, to: d.end });
    });
    const gaps = [];
    let cur = from;
    busy.forEach((b) => { if (b.from > cur) gaps.push({ from: cur, to: b.from }); cur = Math.max(cur, b.to); });
    if (to > cur) gaps.push({ from: cur, to });
    const foldGaps = gaps.filter((g) => g.to - g.from >= o.foldMin);

    const N = o.now, nm = N && Math.min(to, Math.max(from, N.min)), room = N && N.h + o.air * 2;
    const hole = N && gaps.find((g) => nm >= g.from && (nm < g.to || nm === to));
    const on = N && !hole ? drawn.filter((d) => d.at <= nm && nm < d.end) : [];
    const sole = on.length === 1 && on[0].alone && on[0].it.clock ? on[0] : null;
    if (sole) sole.lift = Math.max(sole.lift, sole.it.clock + 3 + N.h + o.air - (sole.end - sole.at) * o.pxMin);

    /* 手順をひらいた札（opts.open＝{ id: 足す px }）は、札の下端（描いた終わり）に継ぎ目を入れて
       下を押し下げる——継ぎ目は時間を持たない高さ（§6-3 の (a)。ひらいた間だけ比例を外す）。 */
    const open = o.open || {};
    const seams = [];
    drawn.forEach((d) => {
      const px = (Number(open[d.it.id]) || 0) + d.lift;
      if (px <= 0) return;
      const same = seams.find((s) => s.min === d.end);
      if (same) same.px = Math.max(same.px, px); else seams.push({ min: d.end, px });
    });
    const tight = hole && !foldGaps.includes(hole) ? room - (hole.to - hole.from) * o.pxMin : 0;
    if (tight > 0) seams.push({ min: hole.to, px: tight });

    // 区間の並び（物差し・畳み・継ぎ目）。上からの px を積む。同じ分なら継ぎ目が先（札の下端の直後）。
    const segs = [];
    let at = from, px = 0;
    const line = (a, b) => { if (b > a) { segs.push({ kind: "line", from: a, to: b, px, h: (b - a) * o.pxMin }); px += (b - a) * o.pxMin; } };
    const marks = seams.map((s) => ({ min: s.min, seam: s })).concat(foldGaps.map((g) => ({ min: g.from, fold: g })))
      .sort((a, b) => a.min - b.min || (a.seam ? -1 : 1));
    marks.forEach((m) => {
      if (m.seam) {
        line(at, m.min);
        at = Math.max(at, m.min);
        segs.push({ kind: "seam", from: at, to: at, px, h: m.seam.px });
        px += m.seam.px;
        return;
      }
      line(at, m.fold.from);
      const h = m.fold === hole ? Math.max(o.foldH, room) : o.foldH;
      segs.push({ kind: "fold", from: m.fold.from, to: m.fold.to, px, h });
      px += h;
      at = m.fold.to;
    });
    line(at, to);
    const height = px;

    /* 時刻（分）→ 縦の位置。継ぎ目はその分ちょうどから下に効く（ひらいた札の下端も伸びる）。 */
    const y = (min) => {
      for (const s of segs) {
        if (s.kind === "seam" || min >= s.to) continue;
        if (s.kind === "fold") return s.px + (Math.max(min, s.from) - s.from) / (s.to - s.from) * s.h;
        return s.px + (min - s.from) * o.pxMin;
      }
      return height + Math.max(0, min - to) * o.pxMin;
    };
    /* 縦の位置 → 時刻（分）。y の逆。継ぎ目の中はその分、畳みの中は区間へ比例で割る。 */
    const minAt = (p) => {
      for (const s of segs) {
        if (p >= s.px + s.h) continue;
        if (s.kind === "seam") return s.from;
        if (s.kind === "fold") return s.from + Math.max(0, p - s.px) / s.h * (s.to - s.from);
        return s.from + (p - s.px) / o.pxMin;
      }
      return to + Math.max(0, p - height) / o.pxMin;
    };

    // 列の割り当て：重なる連なりごとに、空いている最初の列へ。
    const cards = [];
    let i = 0;
    while (i < drawn.length) {
      let clusterEnd = drawn[i].end, j = i + 1;
      while (j < drawn.length && drawn[j].at < clusterEnd) { clusterEnd = Math.max(clusterEnd, drawn[j].end); j++; }
      const laneEnd = [];
      const made = [];
      drawn.slice(i, j).forEach((d) => {
        let lane = laneEnd.findIndex((e) => e <= d.at);
        if (lane < 0) { lane = laneEnd.length; laneEnd.push(0); }
        laneEnd[lane] = d.end;
        made.push({ d, lane });
      });
      const lanes = Math.min(laneEnd.length, o.maxLanes);
      made.forEach(({ d, lane }) => {
        if (lane < o.maxLanes) {
          // 継ぎ目ちょうどで終わる札は、継ぎ目のうち自分のぶん（ひらいた手順・短い札の足し）だけ伸びる。持たない隣の札は伸ばさない。
          const seam = seams.find((s) => s.min === d.end);
          const bottom = y(d.end) - (seam ? seam.px : 0) + (Number(open[d.it.id]) || 0) + d.lift;
          cards.push({ id: d.it.id, top: y(d.at), height: bottom - y(d.at), lane, lanes, more: [] });
          return;
        }
        // 列の上限を超えた札：その時間にいる最後の列の札へまとめる。
        const host = cards.filter((c) => c.lane === o.maxLanes - 1 && c.lanes === lanes
          && c.top <= y(d.at) && y(d.at) < c.top + c.height).pop()
          || cards.filter((c) => c.lane === o.maxLanes - 1 && c.lanes === lanes).pop();
        if (host) host.more.push(d.it.id);
      });
      i = j;
    }

    const folds = segs.filter((s) => s.kind === "fold").map((s) => ({ fromMin: s.from, untilMin: s.to, top: s.px, height: s.h, now: !!hole && s.from === hole.from }));
    let now = null;
    if (N) {
      const p = y(nm), c = sole && cards.find((x) => x.id === sole.it.id);
      now = hole ? { key: "g" + hole.from, top: Math.min(Math.max(p, y(hole.from) + o.air), y(hole.to) - o.air - N.h) }
        : c ? { key: "c" + c.id, top: Math.min(Math.max(p, c.top + sole.it.clock + 3), c.top + c.height - o.air - N.h) } : { key: "", top: p };
    }
    return { cards, folds, height, y, minAt, now, from, to };
  }

  /* 畳んだ「一日の帯」：同じ一日（DEFAULTS の 5〜23時、はみ出す用事のぶん広げる）を横一本の 0〜1 に。
     長さ未定の用事は幅 0（見込みを長さのように描かない。画面は最低の幅の点にする）。
     合計と空き：now（分）から終わりまでのうち、長さを決めた用事が占める分（重なりは一度だけ）と、
     残り。now が無ければ一日の始まりから。事実だけ（多い・少ないは言わない）。 */
  function strip(items, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const list = (items || []).filter((it) => it && Number.isFinite(it.atMin));
    const endOf = (it) => (it.known ? Math.max(it.atMin, Number(it.untilMin) || it.atMin) : it.atMin);
    const from = Math.min(o.start, ...list.map((it) => it.atMin));
    const to = Math.max(o.end, ...list.map(endOf));
    const x = (min) => Math.min(1, Math.max(0, (min - from) / (to - from)));
    const bars = list.map((it) => ({ id: it.id, left: x(it.atMin), width: x(endOf(it)) - x(it.atMin) }));
    const ticks = [];
    for (let h = Math.ceil(from / 60) * 60; h <= to; h += 180) ticks.push(h);
    const after = o.now == null ? from : Math.min(to, Math.max(from, o.now));
    const spans = list.filter((it) => it.known).map((it) => [Math.max(after, it.atMin), Math.min(to, endOf(it))])
      .filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
    let planned = 0, reach = after;
    spans.forEach(([a, b]) => { if (b > reach) { planned += b - Math.max(a, reach); reach = b; } });
    return { from, to, x, bars, ticks, planned: Math.round(planned), free: Math.round(to - after - planned) };
  }

  KN.tlLayout = { layout, strip, DEFAULTS };
})();
