/* =========================================================
   くらしノート — 暦の盤を組む（四つの暦が分け合う一つ）
   やること・daily・ダイエット・買うもの（head.js）の暦は、盤の組み立て
   ——曜日の行・隣の月のマス・日のマス・隣の月の盤——が同じです。違うのは
   「その日の印」（マスの中の絵や帯と、読み上げに足す一言）と、押したときに
   何をするかだけ。だから各タブはその二つだけを渡します（roadmap-unify の U2）。

   週の印・見ている日の四角（下の ring）・題は、各タブが組んだあとに置きます
   （`only` を渡した離れた盤には置かない——calendar-swipe.md の決めごと）。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, raw } = KN.util;

  /**
   * 日のマス一つ。
   * @param {string} key   その日（dayKey）
   * @param {boolean} out  隣の月のマスか
   * @param {object} o     fill に渡したもの
   */
  function dayCell(key, out, o) {
    const U = KN.util;
    const d = U.dayDate(key);
    const wd = d ? d.getDay() : 0;
    /* 隣の月のマスに「今日」を付けるのは、買うものの暦だけ（前からの形。
       ほかの三つは付けない——見た目を変えずに一つにしたので、そのまま）。 */
    const isToday = key === o.today && (!out || !!o.outToday);
    const isHere = !out && !!o.here && key === o.here;
    const m = o.mark(key, out) || {};
    /* 祝日（js/holiday.js・roadmap-3.1 の K1）は日曜と同じ色。土曜の祝日に is-sat を
       付けない——二つの色の規則に同じマスを取り合わせない（docs/traps.md）。 */
    const hol = KN.holiday ? KN.holiday.of(key) : null;
    const cell = node(html`
      <button class="cal-day ${out ? "is-out" : ""} ${isToday ? "is-today" : ""} ${isHere ? "is-here" : ""}
                     ${hol ? "is-hol" : (wd === 0 ? "is-sun" : (wd === 6 ? "is-sat" : ""))}"
              data-day="${key}" data-wd="${wd}" data-ink="${U.inkOf(key)}" data-load="${m.load == null ? KN.plan.calLoad(key) : m.load}" ${isToday ? raw('aria-current="date"') : ""}
              ${out && !o.outFocus ? raw('tabindex="-1"') : ""}
              aria-label="${d ? `${d.getMonth() + 1}月${d.getDate()}日` : key}${hol ? ` ${hol}` : ""}${isToday ? "（今日）" : ""}${m.label || ""}">
        <span class="cal-n">${d ? String(d.getDate()) : ""}</span>
        <span class="cal-dots">${raw(m.html || "")}</span>
      </button>
    `);
    const dots = cell.querySelector(".cal-dots");
    if (m.cat) dots.style.setProperty("--cat", m.cat);
    if (m.nodes) m.nodes.forEach((n) => dots.append(n));
    if (o.pick) cell.addEventListener("click", () => o.pick(key, cell, out));
    return cell;
  }

  /** 日の札：用事・品物の名を、その日の数字の下に字だけで（css の .cal-name）。電話は先頭の一件を二行まで、640px からは
      一行ずつ三つ。入りきらない数は最後の札の終わりの行に「+n」——--more1 は一件だけ出す幅、--more3 は三つ出す幅
      （月の面の高い升は画面が数えて --moret）。past は過ぎた日（薄い灰）。 */
  const names = (list, past, spans = 0) => { const room = roomOf(list.length - 1); return list.map((x, i) => {
    const t = String(x || ""), at = i === 0 ? 1 : i === 2 ? 3 : 0, n = at && list.length - at, f = foldAt(t, room), c = f ? 0 : cutAt(t, room), esc = KN.util.escapeHtml;
    const body = f ? `${esc(t.slice(0, f))}<wbr>${esc(t.slice(f))}` : c ? `${esc(t.slice(0, c))}<span class="cal-rest">${esc(t.slice(c))}</span>` : esc(t);
    return `<i class="cal-name${i < spans ? " is-span" : ""}${past ? " is-past" : ""}${f ? " is-fold" : ""}"${n > 0 ? ` style="--more${at}:'+${n}'"` : ""}><b>${body}</b></i>`;
  }).join(""); };
  /** またがる予定の帯。名は始まりの日と週の頭に一度、その週の帯の長さまで（出るのは月の面と social の暦。週の段は細い筋だけ）。
      p … { from, to, title, lane }。first・last … その月の外に帯を出さない盤の、月の頭と終わり。 */
  function band(key, p, first, last) {
    const U = KN.util, wd = (U.dayDate(key).getDay() + 6) % 7, to = last && last < p.to ? last : p.to;
    const n = Math.min(7 - wd, Math.round((U.dayDate(to) - U.dayDate(key)) / 864e5) + 1);
    return node(html`<i class="cal-span ${p.from === key ? "is-s" : ""} ${p.to === key ? "is-e" : ""}" data-ink="${U.inkOf(p.from)}" style="--lane:${p.lane}">${p.from === key || !wd || key === first
      ? html`<b style="--n:${n}">${p.title}</b>` : ""}</i>`);
  }
  /** 五・六字の名は四字で折ると、終わりの一字だけが落ちる（打ち合わ／せ）。一行目が三字まで、二行目が room 字までになる文節があれば、
      そこで折る。無ければ 0。room … 二行目に入る字（「+n」が二桁か、幅が狭い・字が大きいと二字。入りきらない字は消えるので）。 */
  function foldAt(t, room) {
    const n = t.length;
    let a = 0;
    if (n === 5 || n === 6) for (const x of KN.util.phrases(t)) { a += x.length; if (a <= 3 && n - a <= room) return a; }
    return 0;
  }
  const big = () => Number(document.documentElement.style.getPropertyValue("--fs-k") || 1) > 1.05;
  const roomOf = (more) => (more > 9 || (more > 0 && (innerWidth < 360 || big())) ? 2 : 3);
  /** 「+n」の付く二行に入りきらない題の、残せる字の終わり（「…」一字ぶんを空ける。半角は半字）。入りきるなら 0。 */
  function cutAt(t, room) {
    const max = (innerWidth < 360 || (big() && innerWidth < 414) ? 3 : 4) + room;
    let w = 0, c = 0, i = 0;
    for (const ch of t) { w += ch < "\u2e80" ? 0.5 : 1; i += ch.length; if (w <= max - 1) c = i; }
    return w > max ? c : 0;
  }

  /**
   * 盤を組みます（節と `.cal-grid`・`.cal-wds` の要素は使い回し）。
   * @param {Element} sec  組む先の `.cal`（KN.calPeek.mount 済み）
   * @param {{
   *   year: number, month: number,
   *   mark: (key: string, out: boolean) => ({html?: string, nodes?: Node[], cat?: string, label?: string, load?: number}|null),   // load … 数字の太さ（既定は daily の重さ）
   *   pick?: (key: string, cell: Element, out: boolean) => void,
   *   here?: string|null,      // そのマスに is-here を付ける日（その月のマスだけ）
   *   outToday?: boolean,      // 隣の月のマスにも「今日」を付ける（買うもの）
   *   outFocus?: boolean,      // 隣の月のマスも Tab で止まる（やること）
   * }} o
   * @returns {Element} `.cal-grid`
   */
  function fill(sec, o) {
    const U = KN.util;
    const { year, month } = o;
    const opts = Object.assign({ today: U.todayKey() }, o);
    const total = new Date(year, month + 1, 0).getDate();

    sec.setAttribute("aria-label", `${year}年${month + 1}月`);

    const grid = sec.querySelector(".cal-grid");
    grid.innerHTML = "";
    /* 曜日の行は、日のマスとは別の入れ物です——暦を引いて伸ばすとき、
       動くのは日のマスだけで、曜日はここに留まります。 */
    const wds = sec.querySelector(".cal-wds");
    wds.innerHTML = "";
    U.WEEKDAY_COLS.forEach((wd) => wds.append(node(html`
      <span class="cal-wd ${wd === 0 ? "is-sun" : (wd === 6 ? "is-sat" : "")}">${U.WEEKDAYS[wd]}</span>
    `)));
    /* 週は月をまたぎます。7日そろいにするため、隣の月の日も本物のマスと
       して置きます（月で見ているあいだは CSS が伏せるので、月の見た目は
       これまでどおり）。押せば、その日へ行けます。 */
    const outer = U.outDays(year, month);
    outer.lead.forEach((key) => grid.append(dayCell(key, true, opts)));
    for (let d = 1; d <= total; d++) grid.append(dayCell(U.dayKey(new Date(year, month, d)), false, opts));
    outer.trail.forEach((key) => grid.append(dayCell(key, true, opts)));
    return grid;
  }

  /**
   * その月ぶんの日のマスを返す関数を作ります。隣の週を先に見せるために
   * cal-swipe が呼ぶもの（`KN.calSwipe.wire` の `monthGrid`）。いま出している
   * 月なら、生きている盤をそのまま渡します——組み直すと、選んでいる日の輪
   * まで作り直すことになるので。
   * @param {{ live: () => Element|null, shown: () => {year:number,month:number},
   *           fill: (sec: Element, only: {year:number,month:number}) => void }} o
   */
  function monthGridFor(o) {
    return (year, month) => {
      const cal = o.live();
      const cur = o.shown();
      if (cal && cur.year === year && cur.month === month) return cal.querySelector(".cal-grid");
      const tmp = node(html`<section class="cal"></section>`);
      KN.calPeek.mount(tmp);
      o.fill(tmp, { year, month });
      return tmp.querySelector(".cal-grid");
    };
  }

  /** 月をめくって着く日。いまの月なら今日、ほかの月ならその1日
      （題が月といっしょに動くように。全タブ同じ）。 */
  function landing(year, month) {
    const U = KN.util;
    const now = U.dayDate(U.todayKey());
    return (now.getFullYear() === year && now.getMonth() === month)
      ? U.todayKey() : U.dayKey(new Date(year, month, 1));
  }

  /** 見ている日の四角。枠ごとに描かず、盤に一つだけ置いて滑らせる（四つの暦で一つ）。
      jump … 滑らせずに置く（月をめくった・画面を組み直した。前にいた所と関係のない所から飛んでくるので）。
      測るのは並べ終えた後・描く前：ResizeObserver は見はじめに必ず一度、同じコマの描く前に知らせる。見張りは残す——
      盤の幅や段の高さが変わったら（月の面へ広がる・窓の幅）、四角もその場で付いていく。 */
  function ring(grid, cell, jump) {
    if (!grid) return;
    let r = grid.querySelector(".cal-ring");
    if (!r) {
      r = document.createElement("i");
      r.className = "cal-ring is-jump";
      r.setAttribute("aria-hidden", "true");
      grid.prepend(r);
    }
    r.__to = cell && cell.querySelector(".cal-n");
    if (r.__ro) r.__ro.disconnect();
    if (!r.__to) { r.classList.remove("is-on"); return; }
    let leap = !!jump;
    r.__ro = new ResizeObserver(() => { putRing(grid, r, leap); leap = true; });
    r.__ro.observe(grid);
  }
  function putRing(grid, r, jump) {
    if (!r.isConnected || !r.__to || !r.__to.isConnected) return;   // 待つあいだに組み直された
    if (!r.__to.offsetWidth) return;   // まだ並んでいない
    /* 並びの上の位置で測る。getBoundingClientRect は動きの途中（広い幅の月の面は盤ごと縮んで寄る）の見かけを返す。 */
    let x = 0, y = 0;
    for (let e = r.__to; e && e !== grid; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
    const first = !r.classList.contains("is-on");
    r.classList.toggle("is-jump", jump || first);
    r.style.transform = `translate(${x}px, ${y}px)`;
    r.classList.add("is-on");
    if (jump || first) requestAnimationFrame(() => requestAnimationFrame(() => r.classList.remove("is-jump")));
  }

  /** 盤ごと組み直す画面で日を押した：四角は、前に見ていた日の升から滑ってくる（輪の px は transform なので translate で足す）。 */
  function ringFrom(grid, day) {
    const r = grid && grid.querySelector(".cal-ring"), a = grid && grid.querySelector(`[data-day="${day}"]`), b = grid && grid.querySelector(".is-here");
    if (r && a && b && a.offsetWidth && !KN.motion.still()) r.animate([{ translate: `${a.offsetLeft - b.offsetLeft}px ${a.offsetTop - b.offsetTop}px` }, { translate: "0 0" }],
      { duration: KN.motion.ms("--m-reorder"), easing: KN.motion.ease("--ease-out") });
  }

  KN.calGrid = { fill, names, band, monthGridFor, landing, ring, ringFrom };
})();
