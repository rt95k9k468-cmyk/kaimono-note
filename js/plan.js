/* =========================================================
   くらしノート — 一日を組み立てる

   やることの一覧は「何が残っているか」しか言いません。時間軸は
   **「今日をどう配ると収まるのか」**を言います。同じ5件でも、
   一覧なら「5件ある」で終わり、時間軸なら「昼までに3件、夕方に2件、
   あいだが1時間空いている」と読めます。

   ここは**組み立てるだけ**で、何も保存しません。保存するのは人が
   決めたこと（時刻・かかる時間・順番）だけで、「何時に始まるか」は
   そこから毎回導きます。導いた結果を保存すると、翌日には嘘になります。

   -------------------------------------------------------------------
   決まりごと（この四つだけです）

   1. **時刻を持つものは動かない。** 「16:00に病院」は16:00です。
   2. **持たないものは、前のものの後ろへ順に置く。** 置き場所は
      その日の始まりから順に詰めます。
   3. **毎朝は一日の頭、毎晩は一日の終わり。** これは並び順の指定なので、
      時刻を持っていても端に立ちます（時刻はそのまま尊重します）。
   4. **空いた時間は、空いたと言う。** 埋めません。「1時間20分あいている」
      と分かることが、配り直すための材料になります。

   -------------------------------------------------------------------
   評価はしません。

   予定より遅れていても、赤くしません。「達成率」も「予定通り」も出しません。
   現実の生活は崩れるものだ、というのがこの画面の前提です。出すのは
   「いま何時か」と「あと何が残っているか」だけで、そこから先は本人が
   決めることです。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const U = KN.util;

  /* かかる時間を決めていないものに当てる長さ。

     30分：短すぎると一日が実際よりたくさん入るように見え、長すぎると空きが無いように見える。
     どちらも「配り直す材料」としては嘘になる。家事も用事もだいたいこのくらい、
     という当たり（人が決めた数があれば、必ずそちらを使う）。 */
  const DEFAULT_MINUTES = 30;   // 長さの無い既存の用事を描くときの仮の長さ（保存はしない）
  const NEW_MINUTES = 60;       // 新しい用事の長さ

  /* 一日の枠。ここから外は「今日」として扱いません。設定で動かせます。

     5:00〜23:00 にしてあります。7:00〜22:00 では、早い朝と遅い夜が枠の
     外に落ちました——早起きして片づけたものが「はみ出し」になったり、
     寝る前の用事が置けなかったり。広めに取って、実際の暮らしに合わせて
     設定で狭めてもらうほうが、間違いが少ない。 */
  const DEFAULT_START = "05:00";
  const DEFAULT_END = "23:00";

  /* これ未満の空きは、空きと呼びません。5分の隙間を「自由時間」と
     書かれても、何にも使えないので。 */
  const MIN_GAP = 10;

  /* ---------------- 時刻と分の行き来 ---------------- */

  const toMin = (hhmm) => {
    if (!U.isTime(hhmm)) return null;
    const [h, m] = String(hhmm).split(":").map(Number);
    return h * 60 + m;
  };
  /* 24時をまたいでも折り返しません（1470 → 「24:30」）。深夜25時と書く
     あの言い方です。折り返すと「07:00に始まって07:00に終わる」ができて
     しまい、溢れているのか一瞬なのかが区別できなくなります。 */
  const toTime = (min) => {
    const m = Math.max(0, Math.round(min));
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };

  /** 「1時間20分」「45分」。0 は返しません（呼ぶ側が空きを間引くので）。 */
  function humanSpan(min) {
    const n = Math.round(min);
    if (n < 60) return `${n}分`;
    const h = Math.floor(n / 60), m = n % 60;
    return m ? `${h}時間${m}分` : `${h}時間`;
  }

  /* 人が決めた長さ → くり返しの用事なら、いつもの長さ（済ませた記録から
     store がそのつど引く）→ 決めていない長さ（設定 fillGuess。詰めるの紙で選ぶ 15分か30分。無ければ30分）。
     重なりの列・組み直し・詰めるで同じ数を使う——違うと、詰めた札どうしが重なって描かれる。
     道は決めた長さしか描かないので、ここだけの話。 */
  const usualOf = (t) => (KN.store && KN.store.usualMinutes ? KN.store.usualMinutes(t) : null);
  const GUESSES = [15, 30];
  let guessNow = null;   // 詰めるの紙で選んでいる長さ（書く前の見積もりのあいだだけ。fill が付けて外す）
  const guessOf = () => {
    if (guessNow) return guessNow;
    const v = KN.store && KN.store.get ? Number(KN.store.get().settings.fillGuess) : NaN;
    return GUESSES.includes(v) ? v : DEFAULT_MINUTES;
  };
  const minutesOf = (t) => (t && t.minutes) || usualOf(t) || guessOf();

  /* ---------------- 並べる ---------------- */

  /* 毎朝・毎晩は一日の端。あいだは、時刻を持つものが時刻順、持たないものは
     そのあと。これは既存の並び（store.sortedTodos）と同じ考え方で、
     ここでは「端に立つ」を先に確定させてから中を並べます。 */
  function ordered(todos) {
    const dawn = [], dusk = [], timed = [], loose = [];
    todos.forEach((t) => {
      if (t.part === "dawn") dawn.push(t);
      else if (t.part === "dusk") dusk.push(t);
      else if (U.isTime(t.time)) timed.push(t);
      else loose.push(t);
    });
    const byTime = (a, b) => (toMin(a.time) - toMin(b.time)) || ((a.order || 0) - (b.order || 0));
    const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
    dawn.sort((a, b) => (U.isTime(a.time) && U.isTime(b.time) ? byTime(a, b) : byOrder(a, b)));
    dusk.sort((a, b) => (U.isTime(a.time) && U.isTime(b.time) ? byTime(a, b) : byOrder(a, b)));
    timed.sort(byTime);
    loose.sort(byOrder);
    return { dawn, dusk, middle: timed.concat(loose) };
  }

  /** 一日じゅうの予定：時刻の無い予定と、何日にもまたがる予定の二日目から。「15:30 ごろ」と置くと作り話になるので、
      物差しには乗せず、頭の「終日」の行へ（screen-todo の wholeRows）。 */
  const wholeDay = (t, day) => t.kind === "event" && t.part !== "dawn" && t.part !== "dusk"
    && (!U.isTime(t.time) || (!!t.endDay && t.due < day));

  /** ふさがっている時間帯（[start,end) の並び、開始順）に対して、
      `from` 以降でいちばん早い、`len` 分入る場所を返します。 */
  function firstGap(from, len, blocks) {
    let at = from;
    // blocks は開始順。前から順に、ぶつかるたびにその後ろへ送ります。
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.end <= at) continue;          // もう過ぎている
      if (b.start >= at + len) break;     // その前に入りきる
      at = b.end;                          // ぶつかった。後ろへ。
    }
    return at;
  }

  const addBlock = (blocks, start, end) => {
    blocks.push({ start, end });
    blocks.sort((a, b) => a.start - b.start);
  };

  /**
   * 一日を組み立てます。
   *
   * @param {string} day        「YYYY-MM-DD」
   * @param {object[]} todos    その日の、まだ済んでいないものと済んだもの
   * @param {object} [opts]
   *   start / end … 一日の枠（「HH:MM」。省略時は 5:00–23:00）
   *   now         … 「いま」。渡すと、**まだ済んでいない**時刻なしのものを
   *                 ここから先へ置きます。今日を見ているときだけ渡すこと。
   * @returns {{ day, start, end, items, free, freeTotal, freeAhead, over }}
   *
   *   items … { todo, at, until, minutes, fixed, clash }
   *            at/until は「HH:MM」。fixed は時刻を持っていたか。
   *            clash は、前のものと重なってしまったか（重なりは
   *            隠さずに言います。隠すと、なぜ入らないのかが分からない）。
   *   free  … { at, until, minutes } の並び。空き。
   *   over  … 一日の枠から溢れた分（分）。0 なら収まっています。
   */
  function buildDay(day, todos, opts) {
    const o = opts || {};
    const dayStart = toMin(o.start) != null ? toMin(o.start) : toMin(DEFAULT_START);
    const dayEnd = toMin(o.end) != null ? toMin(o.end) : toMin(DEFAULT_END);
    /* 「いま」。これが、この画面がいちばん役に立つところです。

       一日の始まりから詰めるだけだと、15時に開いても残った用事が7時・7時半・8時…と並ぶ——**もう過ぎ
       た時刻に、これからやることが並ぶ**。

       いまから先へ置けば、出てくる空きも「これから使える時間」になります。
       予定が崩れたら勝手に詰め直る、というのはこれのことです——遅れを
       責めるのではなく、**残りを数え直すだけ**です。 */
    const now = toMin(o.now);

    // 今日済ませた終日の予定だけは残す（「済ませたもの」の一覧が拾う）。
    const { dawn, dusk, middle } = ordered((todos || []).filter((t) => !wholeDay(t, day) || (now != null && (t.done || t.archived))));
    const items = [];
    const blocks = [];   // ふさがっている時間帯

    /* 済んだものは、詰め直しの対象になりません。もうやったことなので
       置いたままにして、これからの時間は食べさせません。 */
    const doneOf = (t) => !!(t.done || t.archived);
    const floorFor = (t) => (now != null && !doneOf(t) ? Math.max(dayStart, now) : dayStart);

    /* 済ませた**実際の時刻**。doneAt はもともと時刻まで持っていました
       （ISO の刻印）が、組み立てが読んでいませんでした。読まないと、
       済んだものが一日の頭から順に詰められて、朝に済ませたことになります
       ——それは作り話です。押した時刻に置きます。

       終わりがその時刻で、始まりはそこから長さぶん手前。「10:42 に押した、
       20分かかった」を素直に読むと、10:22〜10:42 です。 */
    function doneSpan(t) {
      if (!doneOf(t) || !t.doneAt) return null;
      const d = new Date(t.doneAt);
      if (isNaN(d.getTime())) return null;
      if (U.dayKey(d) !== day) return null;          // 別の日に押したもの
      const end = d.getHours() * 60 + d.getMinutes();
      const len = minutesOf(t);
      if (end <= dayStart) return null;              // 枠の外。ふつうに詰めます
      return { start: Math.max(dayStart, end - len), end };
    }

    /* ---- ① 時刻を持つものに、先に場所を与える ----

       ここは一度まちがえました。来た順に一本の cursor で置いていくと、
       「16:00の病院」を先に置いたせいで、時刻を持たない「洗濯」が
       17:00 に回りました。朝じゅう空いているのに、です。

       時刻を持つものは**動かない予定**で、持たないものは**空いた
       ところに入るもの**です。順番の問題ではなく、種類の違いなので、
       先に固定を全部置いてから、残りを隙間に入れます。 */
    const fixedOf = (t) => U.isTime(t.time);
    [].concat(dawn, middle, dusk).filter(fixedOf).forEach((t) => {
      const start = toMin(t.time);
      /* 早く済ませたら、枠は済ませた時刻で閉じます。遅れても延ばしません
         （終わりは予定のまま）。 */
      let len = minutesOf(t);
      const dn = doneSpan(t);
      if (dn && dn.end > start && dn.end - start < len) len = dn.end - start;
      // 重なっているかは、並べ終わってから時刻の順に見ます（下の sorted）。
      // planUntilMin は縮める前の決めた終わり（道は自分で済ませた時刻まで縮めるので、こちらを読む）。
      items.push({ todo: t, atMin: start, untilMin: start + len, planUntilMin: start + minutesOf(t),
                   minutes: len, fixed: true, clash: false });
      addBlock(blocks, start, start + len);
    });

    /** 時刻を持たないものを、`from` から順に空きへ置きます。返りは次の場所。 */
    function place(list, from) {
      let c = from;
      list.forEach((t) => {
        const len = minutesOf(t);
        /* 済ませたものは、押した時刻に置きます（詰めません）。
           押した記録が無いものだけ、順に詰めます。 */
        const span = doneSpan(t);
        const start = span ? span.start : firstGap(Math.max(c, floorFor(t)), len, blocks);
        const until = span ? span.end : start + len;
        items.push({ todo: t, atMin: start, untilMin: until,
                     minutes: until - start, fixed: false, clash: false,
                     doneAtMin: span ? span.end : null });
        addBlock(blocks, start, until);
        if (!span) c = until;
      });
      return c;
    }

    /* ---- ② 毎朝の、時刻を持たないもの。一日の頭から詰めます ----

       済ませたものを先に置きます。もうやったことなので朝のところに残り、
       これからの時間を食べません。まだのものは「いま」から先へ。 */
    const dawnFlex = dawn.filter((t) => !fixedOf(t));
    let cursor = place(dawnFlex.filter(doneOf), dayStart);
    cursor = place(dawnFlex.filter((t) => !doneOf(t)), cursor);

    /* ---- ③ あいだの、時刻を持たないもの。毎朝の後ろから、空きへ ----

       「毎朝は一日の頭」は、時間軸でも守ります。ここで cursor を毎朝の
       いちばん後ろまで進めておかないと、6:30 に固定した「服薬（毎朝）」の
       **前**に、時刻を持たない「掃除」が入ってしまいます。時計としては
       正しくても、毎朝を頭に置くと決めた意味が消えます。 */
    const dawnEnd = items
      .filter((it) => it.todo.part === "dawn")
      .reduce((n, it) => Math.max(n, it.untilMin), dayStart);
    cursor = Math.max(cursor, dawnEnd);

    const midFlex = middle.filter((t) => !fixedOf(t));
    cursor = place(midFlex.filter(doneOf), cursor);
    cursor = place(midFlex.filter((t) => !doneOf(t)), cursor);

    /* ---- ④ 毎晩の、時刻を持たないもの。一日の終わりに寄せます ----

       「寝る前にやること」は、終わりに寄っているほうが本当なので、
       合計の長さぶんだけ dayEnd から手前に置きます。あいだのものが
       そこまで伸びていたら、その後ろへ。 */
    const duskFlex = dusk.filter((t) => !fixedOf(t));
    const duskLen = duskFlex.filter((t) => !doneOf(t)).reduce((n, t) => n + minutesOf(t), 0);
    const duskCursor = place(duskFlex.filter(doneOf), cursor);
    place(duskFlex.filter((t) => !doneOf(t)), Math.max(duskCursor, dayEnd - duskLen));

    const sorted = items.slice().sort((a, b) => a.atMin - b.atMin || a.untilMin - b.untilMin);
    sorted.forEach((it) => { it.at = toTime(it.atMin); it.until = toTime(it.untilMin); });

    /* 時刻を決めたものが、**時刻の順で前の**固定と重なっているか。動かさずに、
       重なりとして言います。

       ① で置きながら「先に置いた固定と」見ると、置く順（毎朝→あいだ→毎晩）のせいで、
       遅い時刻のあいだの用事より**あとに**置いた毎晩のルーティンのほうに「前と重なっています」
       が付いてしまう。 */
    const fixedSorted = sorted.filter((it) => it.fixed);
    fixedSorted.forEach((it, i) => {
      it.clash = fixedSorted.slice(0, i).some((b) => it.atMin < b.untilMin && it.untilMin > b.atMin);
    });

    /* 空き。となりどうしのあいだと、一日の始まり・終わりの端。 */
    const free = [];
    let edge = dayStart;
    sorted.forEach((it) => {
      if (it.atMin - edge >= MIN_GAP) {
        free.push({ at: toTime(edge), until: toTime(it.atMin),
                    atMin: edge, untilMin: it.atMin, minutes: it.atMin - edge });
      }
      edge = Math.max(edge, it.untilMin);
    });
    if (dayEnd - edge >= MIN_GAP) {
      free.push({ at: toTime(edge), until: toTime(dayEnd),
                  atMin: edge, untilMin: dayEnd, minutes: dayEnd - edge });
    }

    /* 溢れ。**分のまま**で測ります——「HH:MM」に直してから引くと、
       24時をまたいだ日に折り返して 0 になります（実際そうなりました）。 */
    const last = sorted.length ? Math.max(...sorted.map((i) => i.untilMin)) : dayStart;

    /* 空きは二つ数えます。

       freeTotal … 一日ぜんぶの空き。
       freeAhead … **いまから先**の空き。

       分けたのは、合計だけ出すと嘘になるからです。15時に「空き13時間15分」
       と出しても、そのうち8時間はもう過ぎています。人が知りたいのは
       「これから何ができるか」なので、今日を見ているあいだはこちらを出します。 */
    const ahead = now == null ? null
      : free.reduce((n, f) => n + Math.max(0, f.untilMin - Math.max(f.atMin, now)), 0);

    return {
      day,
      start: toTime(dayStart),
      end: toTime(dayEnd),
      startMin: dayStart,
      endMin: dayEnd,
      nowMin: now,
      items: sorted,
      free,
      freeTotal: free.reduce((n, f) => n + f.minutes, 0),
      freeAhead: ahead,
      over: Math.max(0, last - dayEnd),
    };
  }

  /* ---------------- 組み直し（docs/todo-timeline.md の「組み直し」） ----------------

     今日の残り（いま〜一日の終わり）に、まだの用事が入るかを見積もります。**何も書きません**
     （書くのは本人が「この形にする」を押したとき。store.applyRefit）。
     - 動かさないもの：時刻の決まったこれからの用事・くり返し。残りの時間から、重なるぶんを引くだけ。
     - 入れるもの：時刻なし・時刻を過ぎたもの。期限が近いもの（7日以内、近い順）→ いまの並び順で、
       **入るところまで**（入らないものが出たら、そこから後ろは全部「入らない」。並びの意味を崩さない）。
     - 長さは minutesOf（決めた長さ → いつもの長さ → 30分）。 */
  function refit(day, todos, opts) {
    const o = opts || {};
    const now = toMin(o.now) != null ? toMin(o.now) : 0;
    const end = toMin(o.end) != null ? toMin(o.end) : toMin(DEFAULT_END);
    const plan = buildDay(day, todos, { start: o.start, end: o.end, now: o.now });
    let busy = 0;
    const flex = [];
    plan.items.forEach((it, k) => {
      const t = it.todo;
      if (t.done || t.archived || t.trace) return;
      const len = minutesOf(t);
      const timed = U.isTime(t.time);
      const passed = timed && toMin(t.time) + len <= now;
      if (t.repeat || (timed && !passed)) {
        /* 時刻のあるものは、残りの時間と重なるぶん。時刻の無いくり返し（毎晩の…）は、組み立てでは
           ほかの用事に押されて一日の外へ出ることがあるので、まだなら長さをそのまま引く。 */
        if (!timed) { if (!passed) busy += len; return; }
        const a = toMin(t.time);
        busy += Math.max(0, Math.min(end, a + len) - Math.max(now, a));
        return;
      }
      flex.push({ todo: t, minutes: len, k });
    });
    const soon = U.shiftDay(day, 7);
    const near = (t) => (t.deadline && t.deadline <= soon ? t.deadline : null);
    flex.sort((a, b) => {
      const da = near(a.todo), db = near(b.todo);
      if (da && db) return da.localeCompare(db) || a.k - b.k;
      if (da || db) return da ? -1 : 1;
      return a.k - b.k;
    });
    const avail = Math.max(0, end - now - busy);
    let left = avail, full = false;
    const fit = [], out = [];
    flex.forEach((f) => {
      if (!full && f.minutes <= left) { fit.push(f); left -= f.minutes; } else { full = true; out.push(f); }
    });
    return { avail, busy, left, fit, out };
  }

  /* ---------------- 詰める（Sorted のオートスケジュールに当たる。docs/todo-timeline.md の「詰める」） ----------------

     並びの順に、始める時刻から一つずつ置き、あいだに「ゆとり」を空けます。動かさないもの（予定・くり返し・
     毎朝毎晩・今回は動かさないと選んだもの）はよけます。一日の終わりに入らないものが出たら、そこから後ろは
     全部「入らない」（組み直しと同じ。並びの意味を崩さない）。**何も書きません**——書くのは本人が
     「この時刻にする」を押したとき（store.applyFill）。上の「導いた時刻は保存しない」の例外は、その一押しだけ。 */

  /** 詰めるで動かすもの：その日のまだのやること。予定・くり返し・毎朝毎晩・写しは動かさない。 */
  const canFill = (t, day) => !!t && !t.done && !t.archived && !t.trace && !t.repeat
    && t.kind !== "event" && t.part !== "dawn" && t.part !== "dusk" && t.due === day;

  /**
   * @param {string} day
   * @param {object[]} todos  その日のまだのもの（くり返しは fallsOn で開いたもの）
   * @param {object} [opts]
   *   from  … 始める「HH:MM」（無ければ now、それも無ければ一日の始まり）
   *   gap   … ゆとり（分）。前後の用事とのあいだ（動かさないものとのあいだも）
   *   guess … 決めていない長さ（15 か 30。無ければ設定）
   *   keep  … 今回は動かさない id の並び
   *   order … 動かすものの並び（id）。無ければ表の上から（過ぎた時刻のもの → 時刻なしと時刻の順）
   *   start / end / now … buildDay と同じ
   * @returns {{ from, fromMin, end, endMin, gap, placed, fixed, out }}
   *   placed … { todo, at, until, atMin, untilMin, minutes, guess }（guess は長さを決めていない）
   *   fixed  … { todo, at }（動かさないもの。at は時刻を持たなければ null）
   *   out    … { todo, minutes }
   */
  function fill(day, todos, opts) {
    const g = Number(opts && opts.guess);
    guessNow = GUESSES.includes(g) ? g : null;
    try { return fillWith(day, todos, opts || {}); } finally { guessNow = null; }
  }
  function fillWith(day, todos, o) {
    const keep = new Set(o.keep || []);
    const gap = Math.max(0, Math.round(Number(o.gap) || 0));
    const endMin = Math.min(toMin(o.end) != null ? toMin(o.end) : toMin(DEFAULT_END), 24 * 60);
    const fromMin = toMin(o.from) != null ? toMin(o.from)
      : toMin(o.now) != null ? toMin(o.now) : (toMin(o.start) != null ? toMin(o.start) : toMin(DEFAULT_START));
    const open = (todos || []).filter((t) => t && !t.done && !t.archived && !t.trace);
    const moves = (t) => canFill(t, day) && !keep.has(t.id);
    const plan = buildDay(day, open, { start: o.start, end: o.end, now: o.now });

    let list = plan.items.map((it) => it.todo).filter(moves);
    if (o.order && o.order.length) {
      const rank = new Map(o.order.map((id, i) => [id, i]));
      const r = (t) => (rank.has(t.id) ? rank.get(t.id) : Infinity);
      list = list.slice().sort((a, b) => r(a) - r(b));
    }

    /* よけるのは、時刻を持つもの（毎朝・毎晩は組み立てが端に置いた場所）だけ。時刻の無い動かさないもの
       （時刻なしのくり返し・今回は動かさない時刻なし）は、書いたあと組み立てが空きへ置き直す。 */
    const blocks = [];
    const fixed = [];
    plan.items.forEach((it) => {
      const t = it.todo;
      if (moves(t)) return;
      const anchored = U.isTime(t.time) || t.part === "dawn" || t.part === "dusk";
      fixed.push({ todo: t, at: anchored ? it.at : null, atMin: anchored ? it.atMin : null });
      if (anchored) blocks.push({ start: it.atMin - gap, end: it.untilMin + gap });
    });
    blocks.sort((a, b) => a.start - b.start);
    fixed.sort((a, b) => (a.atMin == null) - (b.atMin == null) || (a.atMin || 0) - (b.atMin || 0));

    const placed = [], out = [];
    let c = fromMin, full = false;
    list.forEach((t) => {
      const len = minutesOf(t);
      if (!full) {
        const at = firstGap(c, len, blocks);
        if (at + len <= endMin) {
          placed.push({ todo: t, atMin: at, untilMin: at + len, at: toTime(at), until: toTime(at + len),
                        minutes: len, guess: !(Number(t.minutes) > 0) });
          c = at + len + gap;
          return;
        }
        full = true;
      }
      out.push({ todo: t, minutes: len });
    });
    return { from: toTime(fromMin), fromMin, end: toTime(endMin), endMin, gap, placed,
             fixed: fixed.map(({ todo, at }) => ({ todo, at })), out };
  }

  /* その日の重さ（0〜4）。暦と頭の数字の太さが読む（css の [data-load]。docs/redesign.md「日の重さは字の重さ」）。
     予定とやることの長さの足し算：長さは minutesOf、時刻の無い予定と何日もの予定は半日ぶん。済ませたものも数える
     （日の重さは、片づけても変わらない）。毎日のくり返しは数えない（全部の日が太くなるだけ）。 */
  const HALF = 240, STEPS = [0, 60, 180, 360];
  let table = null;   // 暦は一度に百日ぶん訊くので、記録が動くまで日ごとの足し算を持っておく
  function loads() {
    const v = KN.store.version();
    if (table && table.v === v) return table;
    table = { v, day: new Map(), span: [], rep: [] };
    for (const t of (KN.store.get().todos || [])) {
      if (!t.due || t.repeat === "daily") continue;
      if (t.endDay) { table.span.push(t); continue; }
      table.day.set(t.due, (table.day.get(t.due) || 0) + weight(t));
      if (t.repeat && !t.done) table.rep.push(t);
    }
    return table;
  }
  const weight = (t) => (t.kind === "event" && !t.time ? HALF : minutesOf(t));
  function loadOf(k) {
    const T = loads(), past = k < U.todayKey();
    let n = T.day.get(k) || 0;
    for (const t of T.span) if (t.due <= k && k <= t.endDay) n += HALF;
    if (!past) for (const t of T.rep) if (t.due < k && KN.store.fallsOn(t, k)) n += weight(t);
    return STEPS.filter((m) => n > m).length;
  }
  /** 暦の升の重さ。過ぎた日の数字は細いまま（埋まりぐあいを言うのは今日から）。 */
  const calLoad = (k) => (k < U.todayKey() ? 0 : loadOf(k));

  KN.plan = {
    loadOf, calLoad,
    buildDay, wholeDay, humanSpan, toMin, toTime, refit, fill, canFill, GUESSES,
    DEFAULT_MINUTES, NEW_MINUTES, minutesOf, DEFAULT_START, DEFAULT_END, MIN_GAP,
  };
})();
