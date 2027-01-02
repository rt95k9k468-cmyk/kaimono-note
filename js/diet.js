/* =========================================================
   くらしノート — ダイエットの計算
   =========================================================

   ここには画面がありません。体重の並び、移動平均、傾き、今日の合計、
   そして「関連が見られる」の言い方——数だけを扱います。

   ひとつ約束があります。**分からないときは null を返す**こと。
   データが足りないところに 0 を置くと、画面は「今日は0kcal」「歩数0歩」と
   平然と言います。それは記録ではなく作り話です。 */
(function () {
  "use strict";

  const KN = window.KN;
  const U = KN.util;
  const store = KN.store;

  const round = (v, d) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  /* ---------------- 体重の並び ---------------- */

  /** 古い順に day を並べる（from と to を含む）。 */
  function daysBetween(from, to) {
    const out = [];
    let d = from;
    for (let i = 0; i < 4000 && d <= to; i++) { out.push(d); d = U.shiftDay(d, 1); }
    return out;
  }

  /**
   * 一日一点の体重の並び。値のある日だけを返します。
   * 測っていない日を前日の値で埋めることはしません——埋めた点は
   * 「測らなかった」という事実を消したうえ、移動平均をなだらかに見せます。
   */
  /* 服の層と、その重さ（g）を持つ設定の欄。順は内から外。パジャマは季節でなく薄・厚で選ぶ（group は一つだけ点く）。
     old の「パジャマ」は前の記録の読み方——札には出さず、記録の日の月で夏（薄）・冬（厚）を選ぶ。 */
  const WEAR = [
    { id: "under",       label: "下着",           ico: "wear-under",  key: "wearUnderG" },
    { id: "inner",       label: "下着（長袖）",   ico: "wear-inner",  key: "wearInnerG" },
    { id: "pajamaThin",  label: "パジャマ（薄）", ico: "wear-pajama", key: "wearPajamaSummerG", group: "pajama" },
    { id: "pajamaThick", label: "パジャマ（厚）", ico: "wear-pajama", key: "wearPajamaG",       group: "pajama" },
    { id: "pajama",      label: "パジャマ",       ico: "wear-pajama", key: "wearPajamaG", summer: "wearPajamaSummerG", old: true },
  ];

  /**
   * 量ったとき着ていた服の重さ（kg）。引けないときは null——
   * 着衣が未記入・層を書いていない「着衣あり」（前からの記録）・重さを量っていない層を着ていた。
   * 設定から引くので、重さを直すと前の記録の線も直る（記録の kg は動かない）。
   * 前の記録の「パジャマ」は記録の日の月で夏（6〜9月）＝薄・冬＝厚を選び、片方が空ならもう一方。
   */
  function wearKg(w) {
    if (!w || w.clothed === false) return w ? 0 : null;
    if (w.clothed !== true || !Array.isArray(w.wear) || !w.wear.length) return null;
    const g = store.get().diet.goal;
    const m = Number(String(w.day || "").slice(5, 7));
    const summer = m >= 6 && m <= 9;
    let sum = 0;
    for (const id of w.wear) {
      const L = WEAR.find((x) => x.id === id);
      if (!L) return null;   // 知らない層（新しい版の）は重さが分からない
      const v = L.summer
        ? (summer ? (g[L.summer] ?? g[L.key]) : (g[L.key] ?? g[L.summer]))
        : g[L.key];
      if (!(v > 0)) return null;
      sum += v;
    }
    return sum / 1000;
  }

  /** 服を引いた体重。引けなければ量った値のまま。 */
  function bodyKg(w) {
    const c = wearKg(w);
    return c ? Math.round((w.kg - c) * 100) / 100 : w.kg;
  }

  function weightPoints(fromDay, toDay) {
    const seen = new Map();
    store.get().diet.weights.forEach((w) => {
      if (fromDay && w.day < fromDay) return;
      if (toDay && w.day > toDay) return;
      const cur = seen.get(w.day);
      // その日の最初の一回（起き抜け）を代表にします。
      if (!cur || (w.time || "00:00") < (cur.time || "00:00")) seen.set(w.day, w);
    });
    return [...seen.values()]
      .sort((a, b) => a.day.localeCompare(b.day))
      /* kg は服を引いた値（線・平均・傾き・気づいたことはこれで）。量った値は measured。 */
      .map((w) => ({ day: w.day, kg: bodyKg(w), measured: w.kg, fat: w.fat, source: w.source, id: w.id,
                     meal: w.meal, clothed: w.clothed }));
  }

  /**
   * 後ろ向き移動平均。窓は「日数」であって「点の数」ではありません——
   * 三日に一度しか乗らない人の「7日平均」が、実際には三週間ぶんを
   * 均したものになってしまうので。
   * 体重の線と「平均」の数は trendLine です。これは気づいたこと（analyze）の
   * 「その週の平均からのずれ」と、記録から逆算した消費の基準として残しています。
   * @param minPoints 窓の中にこれだけ点が無ければ null（薄い平均は嘘に近い）
   */
  function movingAverage(points, windowDays, minPoints) {
    const need = minPoints || Math.max(2, Math.ceil(windowDays / 3));
    // 窓ぜんぶが記録の中に入っている日から先が「満ちた」平均です。
    const firstFull = points.length ? U.shiftDay(points[0].day, windowDays - 1) : null;
    /* points は日付順に並んでいる（weightPoints が保証）ので、窓の左端は
       右にしか動きません。毎回ぜんぶを filter() し直す代わりに、二本指
       （start と i）で窓をなぞり、和を足し引きして平均を出します——
       記録が長くなるほど filter() の総回数が点数の2乗で増えていたのを、
       点数に比例するだけに抑えます。答えは元の filter() 版と同じです。 */
    const out = [];
    let start = 0, sum = 0, count = 0;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const from = U.shiftDay(pt.day, -(windowDays - 1));
      while (start < i && points[start].day < from) {
        sum -= points[start].kg;
        count--;
        start++;
      }
      sum += pt.kg;
      count++;
      if (count < need) { out.push({ day: pt.day, value: null, full: false }); continue; }
      out.push({
        day: pt.day,
        value: round(sum / count, 2),
        /* 記録の頭のほうは、窓が record の外にはみ出していて、実際には
           3日ぶんや4日ぶんの平均です。出すことは出しますが（毎日は乗らない
           人にも線を見せたいので）、傾きを当てる材料からは外します——
           助走ぶんの短い平均が混ざると、傾きが実際より寝ます。 */
        full: firstFull != null && pt.day >= firstFull,
      });
    }
    return out;
  }

  /**
   * 傾向の線。movingAverage と同じ形（{day, value, full}）を返しますが、
   * 窓の端で点を切り落とす代わりに、**古い日ほど重みを減らして**均します
   * （N日なら、一日たつごとに重みが 1 − 2/(N+1) 倍）。
   *
   * 重みは「日数」で減ります——三日ぶりに乗った日は、その前の値が三日ぶん
   * 軽くなります。測らなかった日を埋めることはしません（重みの和で割る
   * ので、空いた日に値を作らない）。重い日が窓から抜けた朝に線が跳ねる
   * こともありません。平均の遅れは N日の平均と同じ（(N−1)/2 日）で、
   * 先の値を当てる仕掛けは入れていません。
   *
   * 値を出す・出さない（窓の中の点の数）と full の決め方は movingAverage と同じです。
   */
  function trendLine(points, windowDays, minPoints) {
    const need = minPoints || Math.max(2, Math.ceil(windowDays / 3));
    const keep = 1 - 2 / (windowDays + 1);
    const firstFull = points.length ? U.shiftDay(points[0].day, windowDays - 1) : null;
    const out = [];
    let start = 0, count = 0, wsum = 0, ksum = 0, prev = null;
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const from = U.shiftDay(pt.day, -(windowDays - 1));
      while (start < i && points[start].day < from) { count--; start++; }
      count++;
      if (prev != null) {
        const gap = Math.max(1, Math.round((U.dayDate(pt.day) - U.dayDate(prev)) / 86400000));
        const k = keep ** gap;
        wsum *= k;
        ksum *= k;
      }
      wsum += 1;
      ksum += pt.kg;
      prev = pt.day;
      out.push(count < need
        ? { day: pt.day, value: null, full: false }
        : { day: pt.day, value: round(ksum / wsum, 2), full: firstFull != null && pt.day >= firstFull });
    }
    return out;
  }

  /**
   * 最小二乗の傾き。返すのは kg/週。
   * 点が3つ未満、または期間が短すぎるときは null。
   */
  function slopePerWeek(points) {
    const pts = points.filter((p) => p.value != null || p.kg != null)
      .map((p) => ({ t: U.dayDate(p.day).getTime() / 86400000, v: p.value != null ? p.value : p.kg }));
    if (pts.length < 3) return null;
    const span = pts[pts.length - 1].t - pts[0].t;
    if (span < 6) return null;   // 一週間に満たない傾きは、傾きというより揺れ
    const mt = mean(pts.map((p) => p.t)), mv = mean(pts.map((p) => p.v));
    let num = 0, den = 0;
    pts.forEach((p) => { num += (p.t - mt) * (p.v - mv); den += (p.t - mt) ** 2; });
    if (!den) return null;
    return round((num / den) * 7, 3);
  }

  /** 画面ひとつぶんの体重まわり。無い数は null のまま渡します。
   *
   *  endDay を渡すと、その日を「いま」として数えます——過ぎた日を開いて
   *  いるあいだ、右の三つ（前回比・7日平均・目標まで）まで今日の数のままだと、
   *  大きい数字とその横の数が別々の日の話になります。渡さなければ今日で、
   *  これまでの呼び出しは何も変わりません。 */
  function weightSummary(windowDays, endDay) {
    const today = endDay || U.todayKey();
    const win = windowDays || 90;
    const from = U.shiftDay(today, -(win - 1));
    /* 線は記録の頭から均し、窓の中だけを使います。trendLine は古い日を
       少しずつ覚えているので、窓の端から均しなおすと、窓の頭の数日が
       助走（full でない点）になって、傾きの材料から落ちます。 */
    const hist = weightPoints(null, today);
    const pts = hist.filter((p) => p.day >= from);
    const inWin = (line) => line.filter((m) => m.day >= from);
    const goal = store.get().diet.goal;
    // 「平均」「傾き」は、それぞれ別の日数で均せます（既定はどちらも7日）。
    const avgWin = goal.avgWindowDays || 7;
    const trendWin = goal.trendWindowDays || 7;
    const maAvg = inWin(trendLine(hist, avgWin));
    const maTrend = avgWin === trendWin ? maAvg : inWin(trendLine(hist, trendWin));
    const ma7 = avgWin === 7 ? maAvg : inWin(trendLine(hist, 7));
    const ma14 = inWin(trendLine(hist, 14));
    const last = pts.length ? pts[pts.length - 1] : null;
    const prev = pts.length > 1 ? pts[pts.length - 2] : null;
    const lastMa = [...maAvg].reverse().find((m) => m.value != null) || null;

    const height = goal.heightCm;
    return {
      points: pts,
      ma7, ma14,
      latest: last,
      // 前回比。前の「日」との差であって、前の「回」との差ではありません
      // ——同じ日の朝と夜を比べても、それは一日の中の水の出入りです。
      delta: last && prev ? round(last.kg - prev.kg, 2) : null,
      deltaDays: last && prev ? Math.round((U.dayDate(last.day) - U.dayDate(prev.day)) / 86400000) : null,
      avgWindowDays: avgWin,
      trendWindowDays: trendWin,
      ma7Now: lastMa ? lastMa.value : null,
      trendPerWeek: (() => {
        const full = maTrend.filter((m) => m.value != null && m.full);
        if (full.length >= 3) return slopePerWeek(full);
        const any = maTrend.filter((m) => m.value != null);
        return slopePerWeek(any.length >= 3 ? any : pts);
      })(),
      bmi: last && height ? round(last.kg / (height / 100) ** 2, 1) : null,
      toGoal: last && goal.targetKg != null ? round(last.kg - goal.targetKg, 2) : null,
      goal,
    };
  }

  /* 見通し（docs/health.md「見通し」）：weightSummary の傾きを平均の日からそのまま延ばすだけ。
     直近21日に量った日が8日未満・傾きが 0.05kg/週 未満・目標から離れる向きなら null（何も言わない）。 */
  const OUTLOOK_MIN_DAYS = 8, OUTLOOK_MIN_SLOPE = 0.05, OUTLOOK_MAX = 365;
  function outlook(sum, endDay) {
    const day = endDay || U.todayKey();
    if (!sum || sum.trendPerWeek == null || sum.ma7Now == null || !sum.latest) return null;
    const from = U.shiftDay(day, -20);
    const n = new Set(sum.points.filter((p) => p.day >= from).map((p) => p.day)).size;
    if (n < OUTLOOK_MIN_DAYS || Math.abs(sum.trendPerWeek) < OUTLOOK_MIN_SLOPE) return null;
    const perDay = sum.trendPerWeek / 7, base = sum.latest.day, now = sum.ma7Now;
    const goal = sum.goal && sum.goal.targetKg != null ? sum.goal.targetKg : null;
    const gap = goal == null ? 0 : goal - now;
    if (Math.abs(gap) >= 0.1 && Math.sign(gap) !== Math.sign(perDay)) return null;
    const ahead = Math.abs(gap) >= 0.1 ? Math.round(gap / perDay) : null;
    const span = (d) => Math.round((U.dayDate(d) - U.dayDate(base)) / 86400000);
    return {
      goalKg: ahead != null && ahead <= OUTLOOK_MAX ? goal : null,
      goalDay: ahead != null && ahead <= OUTLOOK_MAX ? U.shiftDay(base, ahead) : null,
      /** その日のおよその体重（明日から1年先まで。ほかは null）。 */
      kgOn(d) {
        const k = span(d);
        if (!(d > day) || k > OUTLOOK_MAX) return null;
        return round(now + perDay * k, 1);
      },
    };
  }

  /** 目標日までに必要な週あたりのペース。 */
  function neededPace() {
    const g = store.get().diet.goal;
    const last = store.latestWeight();
    if (!last || g.targetKg == null || !g.targetDay) return null;
    const days = U.daysUntil(g.targetDay);
    if (days == null || days <= 0) return null;
    return round((g.targetKg - bodyKg(last)) / (days / 7), 2);
  }

  /* ---------------- 食事 ---------------- */

  /** その日に食べたものの合計。食事が一件も無ければ null（0 ではなく）。 */
  function dayTotals(day) {
    const meals = store.mealsOfDay(day);
    if (!meals.length) return null;
    const sum = { kcal: 0, p: 0, f: 0, c: 0, fiber: null, low: null, high: null,
                  estimated: false, items: 0 };
    meals.flatMap((m) => m.items).concat(guessedItems(day)).forEach((it) => {
      sum.kcal += it.kcal; sum.p += it.p; sum.f += it.f; sum.c += it.c;
      if (it.fiber != null) sum.fiber = (sum.fiber || 0) + it.fiber;
      sum.items += 1;
      if (it.estimated) sum.estimated = true;
    });
    /* 推定の幅は、AIに聞いた日だけ付きます。合計そのものではなく
       「どれくらい確からしいか」なので、足し合わせずそのまま持ちます。 */
    meals.forEach((m) => {
      if (!m.ai) return;
      if (m.ai.low != null) sum.low = (sum.low || 0) + m.ai.low;
      if (m.ai.high != null) sum.high = (sum.high || 0) + m.ai.high;
    });
    /* 数の入っていない日（メモだけ書いた日）は「0kcal」ではありません。
       0 と書くと、何も食べなかったことになります。 */
    if (!sum.items) return null;
    sum.kcal = Math.round(sum.kcal);
    sum.p = round(sum.p, 1); sum.f = round(sum.f, 1); sum.c = round(sum.c, 1);
    if (sum.fiber != null) sum.fiber = round(sum.fiber, 1);
    if (sum.low != null) sum.low = Math.round(sum.low);
    if (sum.high != null) sum.high = Math.round(sum.high);
    return sum;
  }

  /* ---------------- 区分ごと、そして総消費との割合 ----------------

     「一日で何kcal食べたか」だけでは、次にどうするかが決まりません。
     朝が軽すぎるのか、夜が重いのか、間食なのか、お酒なのか——**どこから
     来たか**が分かってはじめて、動かす場所が決まります。

     そして、それを **総消費に対する割合** で見ます。1,800kcal が多いのか
     少ないのかは、その日どれだけ使ったか次第なので。 */

  const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"];
  const SLOT_LABEL = { breakfast: "朝", lunch: "昼", dinner: "夜", snack: "間食" };
  /** 文の中での名（一日の順）。 */
  const MEAL_NAME = { breakfast: "朝食", lunch: "昼食", dinner: "夕食", snack: "間食" };

  /** 区分ごとの合計。AIが食品ごとに区分を付けてくれた日は、ここが埋まります。 */
  function slotTotals(day) {
    const out = { breakfast: 0, lunch: 0, dinner: 0, snack: 0, other: 0, any: false };
    const meals = store.mealsOfDay(day);
    meals.forEach((m) => m.items.forEach((it) => {
      const key = MEAL_SLOTS.includes(it.slot) ? it.slot
        : (MEAL_SLOTS.includes(m.slot) ? m.slot : "other");
      out[key] += it.kcal;
      if (it.kcal) out.any = true;
    }));
    guessedItems(day).forEach((it) => { out[it.slot] += it.kcal; if (it.kcal) out.any = true; });
    MEAL_SLOTS.concat("other").forEach((k) => { out[k] = Math.round(out[k]); });

    /* 食品ごとの区分が一つも拾えなかった日でも、AIが「朝合計」まで
       書いてくれていれば、そちらを使います。使ったぶんは「区分なし」から
       引きます——同じカロリーを二度数えないためです。 */
    const ai = (meals.find((m) => m.ai && m.ai.slots) || {}).ai;
    if (ai && !MEAL_SLOTS.some((k) => out[k])) {
      let used = 0;
      MEAL_SLOTS.forEach((k) => {
        const v = ai.slots[k];
        if (v == null) return;
        out[k] = Math.round(v);
        used += out[k];
        if (out[k]) out.any = true;
      });
      out.other = Math.max(0, out.other - used);
    }
    return out;
  }

  /* 前に推した食品の数を、まだ数の無い枠のメモに当てる（store.foodMemory）。保存はしない——
     あとでAIの推計を貼ればそちらに替わる。当たらない言葉は数えない。区分の分からない数が
     ある日（一日まるごとの推計）は二度数えになるので当てない。 */
  function guessedItems(day, typed) {   // typed … { slot, text }：書いている最中の欄
    const meals = store.mealsOfDay(day);
    const has = new Set();
    const named = { breakfast: [], lunch: [], dinner: [], snack: [] };   // 枠ごとの、数のある品目名
    let loose = false;
    meals.forEach((m) => m.items.forEach((it) => {
      const s = MEAL_SLOTS.includes(it.slot) ? it.slot : (MEAL_SLOTS.includes(m.slot) ? m.slot : null);
      if (s) { has.add(s); named[s].push(store.foodKey(it.name)); } else loose = true;
    }));
    if (loose || meals.some((m) => m.ai && m.ai.slots && !has.size)) return [];
    const mem = store.foodMemory();
    if (!mem.size) return [];
    const out = [];
    MEAL_SLOTS.forEach((sl) => {
      /* 数のある枠でも、その品目に当たらない言葉は覚えた数を当てる（一部だけ推した枠） */
      const covered = (w) => named[sl].some((k) => k && (k.includes(w) || w.includes(k)));
      (typed && typed.slot === sl ? String(typed.text || "") : store.slotMemo(day, sl)).split(store.FOOD_SEP).forEach((w) => {
        const key = store.foodKey(w);
        const e = mem.get(key);
        if (!e || (has.has(sl) && covered(key))) return;
        out.push({ name: w.trim(), slot: sl, kcal: e.kcal, p: e.p, f: e.f, c: e.c, fiber: e.fiber,
          from: "memory", estimated: true });
      });
    });
    return out;
  }

  /* 枠のメモの言葉が、その枠の kcal に入っているか（貼った品目に当たる・覚えた数がある）。
     区分の分からない数がある日は言えないので null。 */
  function countedWord(day, sl) {
    const meals = store.mealsOfDay(day);
    let has = false, any = false, loose = false;
    meals.forEach((m) => m.items.forEach((it) => {
      const s = MEAL_SLOTS.includes(it.slot) ? it.slot : (MEAL_SLOTS.includes(m.slot) ? m.slot : null);
      if (!s) { loose = true; return; }
      any = true;
      if (s === sl) has = true;
    }));
    if (loose || meals.some((m) => m.ai && m.ai.slots && !any)) return null;
    /* 貼った推計がある枠は、AIがその食事ぜんぶを推したもの：言葉と品目の名前が違っても（表記ゆれ）入っている扱い。 */
    if (has) return () => true;
    const mem = store.foodMemory();
    return (w) => { const key = store.foodKey(w); return !key || mem.has(key); };
  }

  /**
   * 一本の帯にするための組み立て。
   *
   *   朝 → 昼 → 夜 → 間食 →（区分なし）→ 飲酒 → 残り
   *
   * 全体（100%）は **その日の総消費**。総消費が分からない日は、割合の
   * 話ができないので「内わけ」として同じ帯を出します（そう書きます）。
   * 摂取が総消費を超えた日は、帯を摂取いっぱいまで使って、超えたぶんを
   * 別に言います——「残り」を負の長さで描くことはできません。
   */
  function energySplit(day) {
    const st = slotTotals(day);
    const dt = store.drinkTotals(day);
    const drink = dt ? dt.kcal : 0;
    const eaten = MEAL_SLOTS.reduce((a, k) => a + st[k], 0) + st.other;
    const intake = eaten + drink;
    const burned = burnedOf(day);
    const parts = [
      { id: "breakfast", label: "朝",   kcal: st.breakfast },
      { id: "lunch",     label: "昼",   kcal: st.lunch },
      { id: "dinner",    label: "夜",   kcal: st.dinner },
      { id: "snack",     label: "間食", kcal: st.snack },
      { id: "other",     label: "区分なし", kcal: st.other },
      { id: "drink",     label: "飲酒", kcal: drink },
    ].filter((x) => x.kcal > 0);
    if (!intake) return null;

    const known = burned != null && burned > 0;
    const over = known && intake > burned;
    // 割合の分母。総消費が分からない日と、超えた日は、摂取そのものを分母に。
    const base = known && !over ? burned : intake;
    parts.forEach((x) => { x.pct = Math.round((x.kcal / base) * 1000) / 10; });
    const rest = known && !over ? Math.max(0, burned - intake) : 0;
    return {
      parts, intake, eaten, drink, burned, rest, over,
      /* 総消費が分かる日だけ、割合の話になります。分からない日は
         同じ帯を「内わけ」として読みます。 */
      known,
      restPct: known && !over ? Math.round((rest / base) * 1000) / 10 : 0,
      intakePct: known ? Math.round((intake / burned) * 1000) / 10 : null,
      overKcal: over ? Math.round(intake - burned) : 0,
    };
  }

  /** 目標があるときだけ「残り」を出します。 */
  function remaining(day) {
    const g = store.get().diet.goal;
    if (g.kcalTarget == null) return null;
    const t = dayTotals(day);
    const dt = store.drinkTotals(day);   // お酒のぶんも一日の摂取に入れる
    const eaten = (t ? t.kcal : 0) + (dt ? dt.kcal : 0);
    return { kcal: Math.round(g.kcalTarget - eaten), target: g.kcalTarget, eaten };
  }

  /** PFCの熱量比（%）。合計が0なら null。 */
  function pfcRatio(totals) {
    if (!totals) return null;
    const kp = totals.p * 4, kf = totals.f * 9, kc = totals.c * 4;
    const all = kp + kf + kc;
    if (all <= 0) return null;
    return { p: Math.round(kp / all * 100), f: Math.round(kf / all * 100), c: Math.round(kc / all * 100) };
  }

  /* 「なし」「抜き」だけの枠は、書いていない枠として読みます（食べなかったと
     書いてあるのだから、数が無くて当たり前）。 */
  const NONE_MEMO = /^(なし|無し|抜き|ぬき|食べてない|食べなかった|[-ー－―—]+)$/;

  /**
   * 一日ぶんを数えきった日の摂取（食事＋お酒、kcal）。言えない日は null。
   *
   * 食べた記録が欠けた日を平均に混ぜると、摂取が低く出ます。ふだんより
   * 「少なすぎる日」を外すやり方は取りません——本当に少なかった日まで
   * 落として、今度は高く出るので。そのかわり、**書いたものに数が付いて
   * いるか** だけを見ます。
   *   1. 今日は数えない（一日がまだ終わっていない）
   *   2. 数の付いた食事がある（dayTotals）
   *   3. 書いた枠（朝・昼・夜・間食）に、どれも数が付いている
   *      ——推計のあとに書き足して、推し直していない日を外します
   *   4. 夜に数がある（夜に「なし」と書いた日はよい）——夜の書き忘れが、
   *      摂取をいちばん大きく欠くので
   * 枠に何も書いておらず区分も分からない日（前の作りの「一日ぶんのメモ」）は、
   * 3・4 を確かめようがないので、2 だけで数えます。
   */
  function countedIntake(day) {
    if (!day || day >= U.todayKey()) return null;
    const t = dayTotals(day);
    if (!t || t.kcal <= 0) return null;
    const st = slotTotals(day);
    const memo = (k) => store.slotMemo(day, k).trim();
    const written = MEAL_SLOTS.filter((k) => memo(k) && !NONE_MEMO.test(memo(k)));
    if (written.some((k) => st[k] <= 0)) return null;
    const sorted = written.length > 0 || MEAL_SLOTS.some((k) => st[k] > 0);
    if (sorted && st.dinner <= 0 && !NONE_MEMO.test(memo("dinner"))) return null;
    const dt = store.drinkTotals(day);
    return t.kcal + (dt ? dt.kcal : 0);
  }

  /* ---------------- 一日ぶんのまとめ ---------------- */

  /** ホームが一目で読むもの。取れていないものは null のまま。 */
  function dayCard(day) {
    const d = day || U.todayKey();
    const w = store.weightOfDay(d);
    const totals = dayTotals(d);
    const workouts = store.healthOfDay(d, "workout");
    return {
      day: d,
      weight: w,
      totals,
      remaining: remaining(d),
      pfc: pfcRatio(totals),
      steps: store.healthValue(d, "steps"),
      distance: store.healthValue(d, "distance"),
      activeEnergy: store.healthValue(d, "activeEnergy"),
      restingEnergy: store.healthValue(d, "restingEnergy"),
      // 睡眠は前の晩のもの。日付は「起きた日」に付いている前提です
      // （ショートカット側でもそう書き出します）。
      sleep: store.healthValue(d, "sleep"),
      heartRate: store.healthValue(d, "heartRate"),
      /* 総消費。安静時＋アクティブ。

         別々に見せていましたが、「今日どれだけ使ったか」を知りたいときに
         二つの数を足させるのは、こちらがやるべき仕事です。片方しか
         取れていない日は、足すと嘘になるので null にします——
         「1,444kcal使った」と「安静時ぶんしか分からない」は違います。 */
      burned: burnedOf(d),
      workouts,
      drinks: store.drinksOfDay(d),
      drinkTotals: store.drinkTotals(d),
      // 飲みたくなったとき。飲んだ記録と同じ日の紙に並ぶので、ここで一緒に引きます。
      urges: store.urgesOfDay(d),
    };
  }

  /** その日の総消費。両方そろっているときだけ数えます。 */
  function burnedOf(day) {
    const rest = store.healthValue(day, "restingEnergy");
    const act = store.healthValue(day, "activeEnergy");
    if (rest == null && act == null) return null;
    if (rest == null || act == null) return null;
    return Math.round(rest + act);
  }

  /* ---------------- 統合分析 ----------------

     ここがこの機能の芯です。そして、いちばん嘘をつきやすいところでもあります。

     二つだけ守ります。
       1. 少ない標本で言い切らない。件数が足りなければ、その項目は出しません。
       2. 「原因」と言わない。出てくるのは並んだ二つの数の関係だけで、
          どちらがどちらを動かしたのかは、この計算では分かりません。
     だから文は「〜な傾向があります」「関連が見られます」で終わり、
     必ず何件ぶんの話かを添えます。 */

  const MIN_GROUP = 3;   // 片側にこれだけ無ければ、比べません

  /* 記録から逆算した消費（H2）の線。MIN_GROUP より太くしてあります——二組を
     比べるのではなく、一つの平均と一本の傾きから数を一つ出すので、数日の
     偏りがそのまま答えに乗ります。 */
  const BACK_MIN_DAYS = 14;          // 食事の数がそろった日。二週間ぶん無ければ言わない
  const BACK_MIN_SPAN = 21;          // 体重の傾きを引く長さ（日）。二週間だと、塩辛い週末
                                     // ひとつ（0.8kg の水）で1日200kcal以上動く
  const BACK_BURNED_DAYS = 7;        // 端末の総消費を隣に置くのに要る日数
  const BACK_RANGE = [1000, 5000];   // 体の幅を外れた計算は、記録の欠けを疑って出さない

  /* 曜日の揺れ（J1）。窓の長さ（14/30/90日）に関わらず直近12週で見ます——
     曜日ごとに数件ずつ要るので、14日では足りません。 */
  const DOW_SPAN = 84;       // 直近12週
  const DOW_MIN = 0.2;       // これ未満は量りの刻みに近いので言わない（kg）

  function weeksOf(days) {
    // 直近から7日ずつ区切る。週の切れ目は曜日ではなく「今日から数えて」。
    const out = [];
    for (let i = 0; i < days; i += 7) {
      out.push({
        to: U.shiftDay(U.todayKey(), -i),
        from: U.shiftDay(U.todayKey(), -(i + 6)),
      });
    }
    return out;
  }

  function analyze(windowDays) {
    const win = windowDays || 30;
    const today = U.todayKey();
    const from = U.shiftDay(today, -(win - 1));
    const out = [];
    const pts = weightPoints(from, today);

    /* --- 前半と後半の確かめ（docs/roadmap.md の R13） ---

       項目が増えるほど、どれかが偶然に当たります（多重比較）。統計の正式な
       補正より言葉で説明できる形にして、期間を日付で前半と後半に分け、
       **どちらでも同じ向き**のときだけ「傾向」と言います。片方に記録が
       無ければ確かめられないので、やはり言いません。数そのものは消さず、
       言い切りの一文だけを差し替えます。a・b は { day, v } の並び。 */
    const mid = U.shiftDay(from, Math.floor(win / 2));   // 後半の初日
    const steadyOf = (a, b, at = mid) => {
      const d = [false, true].map((late) => {
        const pa = a.filter((x) => (x.day >= at) === late).map((x) => x.v);
        const pb = b.filter((x) => (x.day >= at) === late).map((x) => x.v);
        return pa.length && pb.length ? mean(pa) - mean(pb) : null;
      });
      if (d[0] == null || d[1] == null) return { ok: false, why: "short" };
      const ok = d[0] !== 0 && Math.sign(d[0]) === Math.sign(d[1]);
      return { ok, why: ok ? null : "flip", first: round(d[0], 2), second: round(d[1], 2) };
    };
    const UNSTEADY = {
      short: "ただし、前半または後半の記録が少ないため、傾向とまでは言えません。",
      flip: "ただし、前半と後半で増減の向きが異なるため、傾向とまでは言えません。",
    };
    const STEADY = "期間の前半・後半とも、同じ傾向が見られます。";
    const vals = (xs) => xs.map((x) => x.v);

    /* --- 期間の増減 --- */
    if (pts.length >= 2) {
      const ma = movingAverage(pts, 7).filter((m) => m.value != null);
      let first, last, basis;
      if (ma.length >= 2) { first = ma[0].value; last = ma[ma.length - 1].value; basis = "7日平均"; }
      else { first = pts[0].kg; last = pts[pts.length - 1].kg; basis = "実測"; }
      const diff = round(last - first, 2);
      out.push({
        id: "change",
        title: `${win}日間の変化`,
        text: diff === 0
          ? `${basis}では、ほとんど変化がありません（${pts.length}日分の記録）。`
          : `${basis}で ${diff > 0 ? "+" : ""}${diff}kg です（${pts.length}日分の記録）。`,
        value: diff, tone: diff < 0 ? "good" : diff > 0 ? "warn" : "flat", n: pts.length,
      });
    }

    /* --- 歩数と、体重が動いた向き --- */
    const weekRows = weeksOf(win).map((wk) => {
      const inWk = pts.filter((p) => p.day >= wk.from && p.day <= wk.to);
      if (inWk.length < 2) return null;
      const stepsDays = daysBetween(wk.from, wk.to)
        .map((d) => store.healthValue(d, "steps")).filter((v) => v != null);
      if (!stepsDays.length) return null;
      return {
        day: wk.to,
        delta: inWk[inWk.length - 1].kg - inWk[0].kg,
        steps: mean(stepsDays),
        kcal: mean(daysBetween(wk.from, wk.to).map((d) => {
          const t = dayTotals(d); return t ? t.kcal : null;
        }).filter((v) => v != null)),
      };
    }).filter(Boolean);

    const down = weekRows.filter((r) => r.delta < 0);
    const up = weekRows.filter((r) => r.delta > 0);
    if (down.length >= 2 && up.length >= 2) {
      const ds = Math.round(mean(down.map((r) => r.steps)));
      const us = Math.round(mean(up.map((r) => r.steps)));
      const flat = Math.abs(ds - us) < 500;
      const st = flat ? null : steadyOf(
        down.map((r) => ({ day: r.day, v: r.steps })), up.map((r) => ({ day: r.day, v: r.steps })));
      out.push({
        id: "steps-weeks",
        title: "歩数と体重の動き",
        text: `1日の歩数は、体重が減った週が平均 ${ds.toLocaleString()}歩、増えた週が平均 ${us.toLocaleString()}歩でした`
          + `（減った週 ${down.length}週・増えた週 ${up.length}週）。`
          + (flat ? "差はほとんどありません。" : (st.ok ? STEADY : UNSTEADY[st.why])),
        tone: "info", n: weekRows.length, steady: st ? st.ok : null,
      });
      const dk = down.filter((r) => r.kcal != null).map((r) => ({ day: r.day, v: r.kcal }));
      const uk = up.filter((r) => r.kcal != null).map((r) => ({ day: r.day, v: r.kcal }));
      if (dk.length >= 2 && uk.length >= 2) {
        const sk = steadyOf(dk, uk);
        out.push({
          id: "kcal-weeks",
          title: "摂取カロリーと体重の動き",
          text: `1日の摂取カロリーは、体重が減った週が平均 ${Math.round(mean(vals(dk))).toLocaleString()}kcal、`
            + `増えた週が平均 ${Math.round(mean(vals(uk))).toLocaleString()}kcal でした`
            + `（食事を記録した日のみの平均）。`
            + (sk.ok ? "" : UNSTEADY[sk.why]),
          tone: "info", n: dk.length + uk.length, steady: sk.ok,
        });
      }
    }

    /* --- 睡眠が短かった日の、翌日の体重 ---
       素の体重どうしを比べても、長い減量の途中なら後の日ほど軽いに決まって
       います。なので、その日の7日平均からの **ずれ** を比べます。 */
    const maMap = new Map(movingAverage(pts, 7).map((m) => [m.day, m.value]));
    const short = [], normal = [];
    pts.forEach((p) => {
      const ma = maMap.get(p.day);
      if (ma == null) return;
      const sleepPrev = store.healthValue(p.day, "sleep");   // その朝までの睡眠
      if (sleepPrev == null) return;
      (sleepPrev < 360 ? short : normal).push({ day: p.day, v: p.kg - ma });
    });
    if (short.length >= MIN_GROUP && normal.length >= MIN_GROUP) {
      const diff = round(mean(vals(short)) - mean(vals(normal)), 2);
      const st = Math.abs(diff) < 0.1 ? null : steadyOf(short, normal);
      out.push({
        id: "sleep",
        title: "睡眠と体重",
        text: !st
          ? `睡眠6時間未満の日（${short.length}日）と、それ以外の日（${normal.length}日）で、`
            + `体重に目立った差はありません（7日平均との差で比較）。`
          : `睡眠6時間未満の日の体重は、それ以外の日より平均 ${Math.abs(diff)}kg ${diff > 0 ? "重く" : "軽く"}なっていました`
            + `（6時間未満 ${short.length}日・それ以外 ${normal.length}日）。`
            + (st.ok ? STEADY : UNSTEADY[st.why]),
        tone: "info", n: short.length + normal.length, steady: st ? st.ok : null,
      });
    }

    /* --- 量る条件 ---

       ここは、ほかの項目より効きます。食前と食後、着ているかいないかは、
       体そのものの変化ではなく **測り方の差** なので、混ざったまま並ぶと
       増減として読めてしまいます。どれだけ違うのかを数で出しておけば、
       次からは差し引いて読めます。

       比べるのは素の体重ではなく、その日の7日平均からの **ずれ** です。
       素で比べると、減量の途中なら後の日ほど軽いという当たり前しか
       出てきません。 */
    /* ここだけは、7日平均ではなく **期間ぜんぶに引いた直線** からのずれで
       比べます。理由があります。7日平均はその点自身を含む後ろ向きの窓
       なので、一日おきに着衣ありなしを繰り返す人だと、窓の中に自分と同じ
       条件の日が多め（7日なら4日対3日）に入ります。すると平均が自分の
       ほうへ寄って、差が実際より小さく出ます——0.8kgの差が0.69kgに見える。
       量り方の差を数で出すのがここの仕事なので、それでは足りません。
       直線なら、条件は傾きに乗らず、まとめて切片に吸われるので、
       二つの組のずれの差がそのまま量り方の差になります。

       睡眠や休日のほうを7日平均のままにしてあるのは、あちらが訊いている
       のが「その前後の日と比べて重かったか」だからです。問いが違えば、
       比べる相手も違います。 */
    const line = (() => {
      const xs = pts.map((p) => U.dayDate(p.day).getTime() / 86400000);
      const mx = mean(xs), my = mean(pts.map((p) => p.kg));
      let num = 0, den = 0;
      xs.forEach((x, i) => { num += (x - mx) * (pts[i].kg - my); den += (x - mx) ** 2; });
      const slope = den ? num / den : 0;
      return (day) => my + slope * (U.dayDate(day).getTime() / 86400000 - mx);
    })();

    const splitBy = (pick) => {
      const a = [], b = [];
      pts.forEach((p) => {
        const side = pick(p);
        if (side === true) a.push({ day: p.day, v: p.kg - line(p.day) });
        else if (side === false) b.push({ day: p.day, v: p.kg - line(p.day) });
      });
      return { a, b };
    };

    const condition = (id, title, pick, nameA, nameB) => {
      const { a, b } = splitBy(pick);
      if (a.length < MIN_GROUP || b.length < MIN_GROUP) return;
      const diff = round(mean(vals(a)) - mean(vals(b)), 2);
      const st = Math.abs(diff) < 0.1 ? null : steadyOf(a, b);
      out.push({
        id, title,
        text: !st
          ? `${nameA}（${a.length}日）と${nameB}（${b.length}日）で、`
            + `体重に目立った差はありません。`
          : `${nameA}の体重は、${nameB}より平均 ${Math.abs(diff)}kg ${diff > 0 ? "重く" : "軽く"}なっていました`
            + `（${nameA} ${a.length}日・${nameB} ${b.length}日）。`
            + (st.ok ? `体の変化ではなく、測定条件の違いによる差と考えられます。` : UNSTEADY[st.why]),
        value: diff, tone: "info", n: a.length + b.length, steady: st ? st.ok : null,
      });
    };

    condition("meal", "食前と食後",
      (p) => (p.meal === "after" ? true : (p.meal === "before" ? false : null)), "食後", "食前");
    condition("clothed", "服装",
      (p) => (p.clothed === true ? true : (p.clothed === false ? false : null)), "着衣あり", "着衣なし");

    /* 二つの条件が一緒に動いていたら、そう言います。
       食後にはいつも服を着ていて、食前にはいつも脱いでいる人の記録では、
       出てくる二つの数はどちらも「食後の差」と「着衣の差」の合計です。
       そのまま並べると、両方を二重に数えたことになります。
       切り分けられないことは、切り分けられないと書くのが唯一正しい。 */
    const both = pts.filter((p) => p.meal != null && p.clothed != null);
    if (both.length >= MIN_GROUP * 2 && out.some((f) => f.id === "meal") && out.some((f) => f.id === "clothed")) {
      const after = both.filter((p) => p.meal === "after");
      const before = both.filter((p) => p.meal === "before");
      const rate = (xs) => (xs.length ? xs.filter((p) => p.clothed).length / xs.length : null);
      const ra = rate(after), rb = rate(before);
      if (ra != null && rb != null && Math.abs(ra - rb) > 0.5) {
        const note = `なお、食前・食後の違いと服装の違いが重なりやすいため`
          + `（着衣の割合：食後 ${Math.round(ra * 100)}%・食前 ${Math.round(rb * 100)}%）、`
          + `どちらの差も、実際より大きく出ている可能性があります。`;
        ["meal", "clothed"].forEach((id) => {
          const f = out.find((x) => x.id === id);
          if (f) { f.text += note; f.tone = "warn"; f.entangled = true; }
        });
      }
    }

    /* --- 収支 ---

       いちばん知りたいのはここです。「1,800kcal 食べた」も「8,000歩
       歩いた」も、それ単体では次の一手になりません。**使ったぶんに対して
       どれだけ入れたか**が分かってはじめて、増えるほうへ進んでいるのか
       減るほうへ進んでいるのかが言えます。

       体脂肪1kg はおよそ 7,200kcal——ここから「この差が続けば1週間で
       何kg ぶんか」を出します。ただし、これは**計算上の見込み**であって
       予報ではありません。摂取はAIの推計、総消費も端末の推計です。
       だから、同じ期間の実測がある日は必ず並べて出します。ずれていたら、
       ずれているという事実のほうが、計算より役に立ちます。 */
    const balDays = daysBetween(from, today).map((d) => {
      const t = dayTotals(d);
      const burned = burnedOf(d);
      if (!t || burned == null || burned <= 0) return null;
      const dt = store.drinkTotals(d);
      return { day: d, intake: t.kcal + (dt ? dt.kcal : 0), burned };
    }).filter(Boolean);
    if (balDays.length >= MIN_GROUP) {
      const gap = mean(balDays.map((r) => r.intake - r.burned));
      const perWeek = round(gap * 7 / 7200, 2);
      const changed = out.find((f) => f.id === "change");
      out.push({
        id: "balance",
        title: "摂取カロリーと消費カロリー",
        text: `両方の記録がある ${balDays.length}日の平均では、摂取が総消費より`
          + `1日 ${Math.abs(Math.round(gap)).toLocaleString()}kcal ${gap >= 0 ? "多め" : "少なめ"}です`
          + `（摂取 ${Math.round(mean(balDays.map((r) => r.intake))).toLocaleString()}kcal・`
          + `総消費 ${Math.round(mean(balDays.map((r) => r.burned))).toLocaleString()}kcal）。`
          + `体脂肪1kg を約7,200kcal とすると、1週間あたり `
          + `${perWeek > 0 ? "+" : ""}${perWeek}kg に相当します。`
          + (changed
            ? `同じ期間の体重の変化は ${changed.value > 0 ? "+" : ""}${changed.value}kg です。`
            : ""),
        value: round(gap, 0), tone: gap > 0 ? "warn" : "good", n: balDays.length,
      });
    }

    /* --- 記録から逆算した消費（H2） ---

       上の「収支」とは向きが逆です。あちらは総消費（端末の推計）から体重の
       動きを見込み、こちらは **食べた記録と体重の動きから、使ったぶんを
       逆算** します。体重が横ばいなら、使ったぶんは食べたぶんとほぼ同じ。
       減っていれば、そのぶん多く使っている——体脂肪1kg をおよそ 7,200kcal
       として。端末を着けていない人にも出せる、もう一つの「総消費」です。

       言い切りません。摂取はAIの推計、体重は水でも動きます。だから
       「計算になります」で終え、何日ぶんの話かを添えます。端末の総消費が
       分かる日は隣に並べますが、どちらが正しいかは言いません——二つが
       ずれている、という事実のほうが、どちらかの数より役に立ちます。

       数えるのは **食事の数がそろった日**（countedIntake）だけ。体重の傾きは、
       その日々が並ぶ期間（最初の日〜最後の日の翌朝）に引きます——摂取は
       後ろの二週間、傾きは三十日、のように別々の期間の話を一つの式に
       入れないために。 */
    const backDays = daysBetween(from, U.shiftDay(today, -1))
      .map((d) => ({ day: d, v: countedIntake(d) })).filter((r) => r.v != null);
    const back = (() => {
      if (backDays.length < BACK_MIN_DAYS) return null;
      const a = backDays[0].day;
      const z = backDays[backDays.length - 1].day;
      const gap = (x, y) => Math.round((U.dayDate(y) - U.dayDate(x)) / 86400000);
      // そろった日が期間の半分に満たなければ言いません（端に寄った記録で、間を言わない）。
      if (backDays.length * 2 < gap(a, z) + 1) return null;
      const b = U.shiftDay(z, 1);   // 最後の日に食べたぶんは、翌朝の体重に出る
      // 7日平均は期間の6日前から均しはじめ、満ちた点だけで傾きを引きます。
      const ma = movingAverage(weightPoints(U.shiftDay(a, -6), b), 7)
        .filter((m) => m.value != null && m.full && m.day >= a);
      if (ma.length < 3 || gap(ma[0].day, ma[ma.length - 1].day) < BACK_MIN_SPAN) return null;
      const perWeek = slopePerWeek(ma);   // kg/週
      if (perWeek == null) return null;
      const intake = mean(vals(backDays));
      const spent = intake - (perWeek / 7) * 7200;
      if (spent < BACK_RANGE[0] || spent > BACK_RANGE[1]) return null;
      const burns = daysBetween(a, z).map((d) => burnedOf(d)).filter((v) => v != null && v > 0);
      return {
        intake: Math.round(intake),
        perWeek: round(perWeek, 2),
        spent: Math.round(spent / 50) * 50,   // 傾きの揺れを思えば、十の位は飾りです
        weighed: weightPoints(a, b).length,
        burned: burns.length >= BACK_BURNED_DAYS ? Math.round(mean(burns)) : null,
        burnedDays: burns.length,
      };
    })();
    if (back) {
      out.push({
        id: "expenditure",
        title: "記録から推定した消費カロリー",
        text: `食事の記録がそろっている ${backDays.length}日の摂取カロリーは1日平均 ${back.intake.toLocaleString()}kcal、`
          + `体重（7日平均）の変化は1週間あたり ${back.perWeek > 0 ? "+" : ""}${back.perWeek}kg でした（体重の記録 ${back.weighed}日分）。`
          + `体脂肪1kg を約7,200kcal として逆算すると、`
          + `1日約 ${back.spent.toLocaleString()}kcal を消費している計算です。`
          + (back.burned != null
            ? `ヘルスケアの総消費カロリーは、同じ期間の ${back.burnedDays}日の平均で ${back.burned.toLocaleString()}kcal です。`
            : ""),
        value: back.spent, tone: "info", n: backDays.length,
        intake: back.intake, perWeek: back.perWeek, burned: back.burned,
      });
    }

    /* --- どこで食べているか ---

       一日の合計が同じでも、朝に寄っているのか夜に寄っているのかで、
       次に動かせる場所が変わります。ここは「多い・少ない」ではなく、
       いまどうなっているかを数で置くだけにします。 */
    const slotDays = daysBetween(from, today).map((d) => slotTotals(d)).filter((s) => s.any);
    if (slotDays.length >= MIN_GROUP) {
      const avg = {};
      MEAL_SLOTS.concat("other").forEach((k) => { avg[k] = mean(slotDays.map((s) => s[k])); });
      const all = MEAL_SLOTS.concat("other").reduce((a, k) => a + avg[k], 0);
      const pct = (k) => (all > 0 ? Math.round(avg[k] / all * 100) : 0);
      const heavy = MEAL_SLOTS.slice().sort((a, b) => avg[b] - avg[a])[0];
      out.push({
        id: "slot",
        title: "食事ごとの割合",
        text: `食事の区分を記録した ${slotDays.length}日の平均は、1日 `
          + MEAL_SLOTS.map((k) => `${SLOT_LABEL[k]} ${Math.round(avg[k]).toLocaleString()}kcal（${pct(k)}%）`).join("・")
          + (avg.other >= 1 ? `、区分なし ${Math.round(avg.other).toLocaleString()}kcal（${pct("other")}%）` : "")
          + ` です。最も多いのは${SLOT_LABEL[heavy]}で、1日の${pct(heavy)}%を占めています。`,
        tone: "info", n: slotDays.length,
      });
    }

    /* --- 夕食が重かった日と、その翌朝 ---

       上の「どこで食べているか」は、いまの形を置くだけです。ここは
       それが**並びに出ているか**を見ます。分ける線は決め打ちにせず、
       その人の記録の真ん中（中央値）にします——「夜は40%まで」のような
       外から持ってきた線は、人によって当たり外れが大きいので。 */
    const shares = daysBetween(from, today).map((d) => {
      const s = slotTotals(d);
      const eaten = MEAL_SLOTS.reduce((a, k) => a + s[k], 0) + s.other;
      if (!s.any || eaten <= 0) return null;
      return { day: d, share: s.dinner / eaten };
    }).filter(Boolean);
    if (shares.length >= MIN_GROUP * 2) {
      const sorted = shares.map((s) => s.share).slice().sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      const heavy = [], light = [];
      shares.forEach((s) => {
        const next = U.shiftDay(s.day, 1);
        const p = pts.find((x) => x.day === next);
        const ma = maMap.get(next);
        if (!p || ma == null) return;
        (s.share >= med ? heavy : light).push({ day: next, v: p.kg - ma });
      });
      if (heavy.length >= MIN_GROUP && light.length >= MIN_GROUP) {
        const diff = round(mean(vals(heavy)) - mean(vals(light)), 2);
        const st = Math.abs(diff) < 0.1 ? null : steadyOf(heavy, light);
        out.push({
          id: "dinner",
          title: "夕食が多かった日の翌朝の体重",
          text: !st
            ? `夕食の割合が高かった日（${heavy.length}日）と、そうでない日（${light.length}日）で、`
              + `翌朝の体重に目立った差はありません（7日平均との差で比較）。`
            : `夕食の割合が高かった日の翌朝の体重は、そうでない日より平均 ${Math.abs(diff)}kg ${diff > 0 ? "重く" : "軽く"}なっていました`
              + `（高い日 ${heavy.length}日・低い日 ${light.length}日、`
              + `基準は期間中の中央値 ${Math.round(med * 100)}%）。`
              + (st.ok
                ? `ただし、夕食が原因とは限りません。`
                  + `夕食が多い日は、外食や飲酒と重なりやすいためです。`
                : UNSTEADY[st.why]),
          value: diff, tone: "info", n: heavy.length + light.length, steady: st ? st.ok : null,
        });
      }
    }

    /* --- 食物繊維 ---

       PFCの陰に隠れますが、いちばん足りていないのはたいていここです。
       目安（日本人の食事摂取基準2020：成人男性21g・女性18g以上）に対して
       いくつ足りないかを、数だけ置きます。 */
    const fibers = daysBetween(from, today).map((d) => dayTotals(d))
      .filter((t) => t && t.fiber != null).map((t) => t.fiber);
    if (fibers.length >= MIN_GROUP) {
      const avg = round(mean(fibers), 1);
      const target = 21;
      out.push({
        id: "fiber",
        title: "食物繊維",
        text: `記録のある ${fibers.length}日の平均は、1日 ${avg}g です。`
          + (avg >= target
            ? `目安（成人男性21g以上・女性18g以上）を満たしています。`
            : `成人男性の目安 21g まで、あと ${round(target - avg, 1)}g です（女性の目安は18g以上）。`)
          + `AI による推定のため、数値そのものより日ごとの増減を参考にしてください。`,
        value: avg, tone: avg >= target ? "good" : "info", n: fibers.length,
      });
    }

    /* --- 飲んだ日と、その翌日 ---

       翌日の体重を見ます。当日ではありません——飲んだあと体重計に
       乗る人は少ないし、アルコールは水分として翌朝に出るからです。

       ここは特に、因果に読まれやすいところです。「飲んだから増えた」と
       書けば、そう読まれます。実際には、飲む日は外食の日でもあり、
       塩分も糖質も同時に増えます。だから **並びの差** としてだけ言います。 */
    const drinkDays = pts.filter((p) => {
      const t = store.drinkTotals(U.shiftDay(p.day, -1));
      return !!t;
    });
    const soberDays = pts.filter((p) => !store.drinkTotals(U.shiftDay(p.day, -1)));
    const dr = [], so = [];
    drinkDays.forEach((p) => { const m = maMap.get(p.day); if (m != null) dr.push({ day: p.day, v: p.kg - m }); });
    soberDays.forEach((p) => { const m = maMap.get(p.day); if (m != null) so.push({ day: p.day, v: p.kg - m }); });
    if (dr.length >= MIN_GROUP && so.length >= MIN_GROUP) {
      const diff = round(mean(vals(dr)) - mean(vals(so)), 2);
      const st = Math.abs(diff) < 0.1 ? null : steadyOf(dr, so);
      const gTotal = drinkDays.reduce((a, p) => {
        const t = store.drinkTotals(U.shiftDay(p.day, -1));
        return a + (t ? t.alcoholG : 0);
      }, 0);
      out.push({
        id: "drink",
        title: "飲んだ翌日の体重",
        text: !st
          ? `飲んだ翌日（${dr.length}日）と、そうでない日（${so.length}日）で、`
            + `体重に目立った差はありません（7日平均との差で比較）。`
          : `飲んだ翌日の体重は、そうでない日より平均 ${Math.abs(diff)}kg ${diff > 0 ? "重く" : "軽く"}なっていました`
            + `（飲んだ翌日 ${dr.length}日・そうでない日 ${so.length}日、`
            + `純アルコールは平均 ${round(gTotal / dr.length, 1)}g）。`
            + (st.ok
              ? `ただし、飲酒が原因とは限りません。`
                + `飲む日は外食と重なることが多く、塩分や水分の影響も受けるためです。`
              : UNSTEADY[st.why]),
        value: diff, tone: "info", n: dr.length + so.length, steady: st ? st.ok : null,
      });
    }

    /* --- 飲んだ晩と、その晩の睡眠 ---

       上の「飲んだ翌日の体重」と同じ組み分けで、こんどは睡眠を見ます。
       睡眠は**起きた日**に付いています（health の sleep も dayLog の
       sleepStages も起きた日）。だから d の日に飲んだ晩は、d+1 の日の睡眠です。
       前半・後半も起きた日で分けます。

       ここも因果に読まれやすいところです。飲む日は寝る時刻が遅く、次の日が
       休みのことも多い。だから **並びの差** としてだけ言います。

       型（深い・レム）は、ヘルスケアの区間から取り込んだ晩にだけあります。
       読むのは dayLog の sleepStages だけで、日記の本文には触れません。
       日の紙には型を出していません（store の setDayLog）——ここで出すのも
       期間の平均の差だけです。今日起きた晩が寝ている途中に取ったもの
       （provisional）なら、長さも型も途中の数なので入れません。前の日の
       印は見ません——取り込みは終わりが同じ読みを書き直さないので、
       朝すぐ取った晩には、終わったあとも印が残ったままになります。

       言い切るのは、差として言ったもの（長さ・深い・レム）が**ぜんぶ**
       前半と後半で同じ向きだったときだけ。一つでもそろわなければ、数は
       残して UNSTEADY の一文にします。 */
    const SLEEP_FLAT_MIN = 15;   // 分。これより小さい長さの差は「目立った差はありません」
    const STAGE_FLAT_MIN = 5;    // 分。深い・レムそれぞれ
    const signedMin = (v) => `${v > 0 ? "+" : ""}${v}`;
    const slD = [], slS = [], deepD = [], deepS = [], remD = [], remS = [];
    let gNights = 0;
    daysBetween(from, today).forEach((w) => {
      const log = store.dayLog(w);
      const stg = log && log.sleepStages;
      if (stg && stg.provisional && w === today) return;
      const t = store.drinkTotals(U.shiftDay(w, -1));
      const min = store.healthValue(w, "sleep");
      if (min != null && min > 0) {
        (t ? slD : slS).push({ day: w, v: min });
        if (t) gNights += t.alcoholG;
      }
      if (stg && stg.deep != null && stg.rem != null) {
        (t ? deepD : deepS).push({ day: w, v: stg.deep });
        (t ? remD : remS).push({ day: w, v: stg.rem });
      }
    });
    if (slD.length >= MIN_GROUP && slS.length >= MIN_GROUP) {
      const diff = Math.round(mean(vals(slD)) - mean(vals(slS)));
      const checks = [];
      let text;
      if (Math.abs(diff) < SLEEP_FLAT_MIN) {
        text = `飲んだ日（${slD.length}日）と、そうでない日（${slS.length}日）で、`
          + `睡眠時間に目立った差はありません。`;
      } else {
        checks.push(steadyOf(slD, slS));
        text = `飲んだ日の夜は、そうでない日より睡眠が平均 ${Math.abs(diff)}分${diff > 0 ? "長く" : "短く"}なっていました`
          + `（飲んだ日 ${slD.length}日・そうでない日 ${slS.length}日、`
          + `純アルコールは平均 ${round(gNights / slD.length, 1)}g）。`;
      }
      if (deepD.length >= MIN_GROUP && deepS.length >= MIN_GROUP) {
        const dDeep = Math.round(mean(vals(deepD)) - mean(vals(deepS)));
        const dRem = Math.round(mean(vals(remD)) - mean(vals(remS)));
        const cnt = `（飲んだ日 ${deepD.length}日・そうでない日 ${deepS.length}日）`;
        if (Math.abs(dDeep) < STAGE_FLAT_MIN && Math.abs(dRem) < STAGE_FLAT_MIN) {
          text += `睡眠ステージの記録がある日${cnt}では、深い睡眠とレム睡眠に目立った差はありません。`;
        } else {
          if (Math.abs(dDeep) >= STAGE_FLAT_MIN) checks.push(steadyOf(deepD, deepS));
          if (Math.abs(dRem) >= STAGE_FLAT_MIN) checks.push(steadyOf(remD, remS));
          text += `睡眠ステージの記録がある日では、深い睡眠の差は ${signedMin(dDeep)}分、レム睡眠の差は ${signedMin(dRem)}分でした${cnt}。`;
        }
      }
      const bad = checks.find((c) => !c.ok);
      if (checks.length) {
        text += bad ? UNSTEADY[bad.why]
          : `ただし、飲酒が原因とは限りません。`
            + `飲む日は、寝る時刻や翌日の予定も変わりやすいためです。`;
      }
      out.push({
        id: "drink-sleep",
        title: "飲んだ日の睡眠",
        text, value: diff, tone: "info", n: slD.length + slS.length,
        steady: checks.length ? !bad : null,
      });
    }

    /* --- 飲みたくなったとき（図鑑・傾向、D9） ---

       数えるだけです。採点はしません（docs/health.md）。だから「どうしたか」
       （outcome）は数えません——「飲まなかった◯回」を並べた瞬間に、分子と
       分母の顔をして達成率になります。色も付けません（tone は info だけ）。

       言えるのは「あなたの記録では、こうでした」まで。飲みたさは何もしなく
       ても時間とともに引いていくので、試したことのあとで下がっていても、
       それが効いたのかは分かりません。並べる順も回数で、下がり幅ではありません
       ——下がり幅で並べると、一位が「正解」に見えます。

       欄を書いた記録が URGE_MIN 件に満たないうちは、何も出しません。 */
    const URGE_MIN = 5;
    const urges = (store.get().diet.urges || []).filter((u) => u.day >= from && u.day <= today);
    const lv1 = (v) => v.toFixed(1);
    const tally = (field) => {
      const rows = urges.filter((u) => (u[field] || []).length);
      if (rows.length < URGE_MIN) return null;
      const n = new Map();
      rows.forEach((u) => urgeCats(u, field).forEach((w) => n.set(w, (n.get(w) || 0) + 1)));
      const top = [...n].sort((a, b) => b[1] - a[1]).filter(([, c]) => c >= 2).slice(0, 3);
      return top.length ? { rows: rows.length, top } : null;
    };
    const words = (top) => top.map(([w, c]) => `「${w}」${c}回`).join("・");
    const sc = tally("scene"), tg = tally("trigger");
    if (sc || tg) {
      out.push({
        id: "urge-cause",
        title: "飲みたくなったとき",
        text: (sc ? `場面を記録した ${sc.rows}件で多かったのは、${words(sc.top)}です。` : "")
          + (tg ? `求めているものを記録した ${tg.rows}件で多かったのは、${words(tg.top)}です。` : ""),
        tone: "info", n: Math.max(sc ? sc.rows : 0, tg ? tg.rows : 0),
      });
    }

    const settled = urges.filter((u) => u.after != null);
    if (settled.length >= URGE_MIN) {
      const mb = mean(settled.map((u) => u.before)), ma = mean(settled.map((u) => u.after));
      const moved = [
        ["弱まった", settled.filter((u) => u.after < u.before).length],
        ["変わらない", settled.filter((u) => u.after === u.before).length],
        ["強まった", settled.filter((u) => u.after > u.before).length],
      ].filter(([, c]) => c > 0);
      out.push({
        id: "urge-shift",
        title: "飲みたい気持ちの変化",
        text: `しばらく後の強さも記録した ${settled.length}件の平均は、${lv1(mb)} → ${lv1(ma)} です`
          + `（${moved.map(([k, c]) => `${k} ${c}件`).join("・")}）。`,
        value: round(ma - mb, 1), tone: "info", n: settled.length,
      });
    }

    const byTried = new Map();
    settled.forEach((u) => urgeCats(u, "tried").forEach((w) => {
      if (!byTried.has(w)) byTried.set(w, []);
      byTried.get(w).push(u);
    }));
    const tried = [...byTried].filter(([, xs]) => xs.length >= MIN_GROUP)
      .sort((a, b) => b[1].length - a[1].length).slice(0, 4);
    if (settled.length >= URGE_MIN && tried.length) {
      out.push({
        id: "urge-tried",
        title: "試したことと気持ちの変化",
        text: tried.map(([w, xs]) => `「${w}」（${xs.length}回）は平均 `
            + `${lv1(mean(xs.map((u) => u.before)))} → ${lv1(mean(xs.map((u) => u.after)))}`).join("、")
          + ` です。飲みたい気持ちは時間とともに弱まるため、どれに効果があったかまでは分かりません。`,
        tone: "info", n: tried.reduce((a, [, xs]) => a + xs.length, 0),
      });
    }

    /* --- 平日と休日 --- */
    const wd = [], we = [];
    pts.forEach((p) => {
      const ma = maMap.get(p.day);
      if (ma == null) return;
      const dow = U.dayOfWeek(p.day);
      (dow === 0 || dow === 6 ? we : wd).push({ day: p.day, v: p.kg - ma });
    });
    if (wd.length >= MIN_GROUP && we.length >= MIN_GROUP) {
      const diff = round(mean(vals(we)) - mean(vals(wd)), 2);
      const st = Math.abs(diff) < 0.1 ? null : steadyOf(we, wd);
      out.push({
        id: "weekend",
        title: "平日と休日",
        text: !st
          ? `休日（${we.length}日）と平日（${wd.length}日）で、体重に目立った差はありません（7日平均との差で比較）。`
          : `休日の体重は、平日より平均 ${Math.abs(diff)}kg ${diff > 0 ? "重く" : "軽く"}なっていました`
            + `（休日 ${we.length}日・平日 ${wd.length}日）。`
            + (st.ok ? "" : UNSTEADY[st.why]),
        tone: "info", n: wd.length + we.length, steady: st ? st.ok : null,
      });
    }

    /* --- 曜日の揺れ（J1） ---
       体重は週末に増えて平日に減るのが、ふつうの揺れです（Turicchi ほか 2020）。
       直近12週の朝の体重で、曜日ごとに7日平均からのずれを均し、いちばん重い
       曜日と軽い曜日を比べます。素の体重だと、減っている時期は前の日ほど重い
       ので「週の初めが重い」が自然に出てしまう——だから、ずれで見ます。
       言うのは、どの曜日も3件以上・差が DOW_MIN 以上・前半6週と後半6週で
       同じ向きのときだけ。そうでなければ何も出しません。原因は言いません。 */
    {
      const dFrom = U.shiftDay(today, -(DOW_SPAN - 1));
      const dPts = weightPoints(U.shiftDay(dFrom, -6), today);   // 窓の頭から7日平均を満たす
      const byDow = [0, 1, 2, 3, 4, 5, 6].map(() => []);
      movingAverage(dPts, 7).forEach((m, i) => {
        if (m.value == null || m.day < dFrom) return;
        byDow[U.dayOfWeek(m.day)].push({ day: m.day, v: dPts[i].kg - m.value });
      });
      if (byDow.every((xs) => xs.length >= MIN_GROUP)) {
        const avg = byDow.map((xs) => mean(vals(xs)));
        const heavy = avg.indexOf(Math.max(...avg));
        const light = avg.indexOf(Math.min(...avg));
        const diff = avg[heavy] - avg[light];
        const st = diff < DOW_MIN ? null
          : steadyOf(byDow[heavy], byDow[light], U.shiftDay(dFrom, DOW_SPAN / 2));
        if (st && st.ok) {
          const n = byDow.reduce((a, xs) => a + xs.length, 0);
          const W = U.WEEKDAYS;
          out.push({
            id: "weekday",
            title: "曜日による体重の違い",
            text: `${W[heavy]}曜日の朝の体重は、${W[light]}曜日より ${round(diff, 1).toFixed(1)}kg ほど重い傾向です`
              + `（直近12週間の ${n}日分）。`,
            value: round(diff, 2), tone: "info", n, steady: true,
          });
        }
      }
    }

    /* --- 直近7日のPFC --- */
    const week = daysBetween(U.shiftDay(today, -6), today)
      .map((d) => dayTotals(d)).filter(Boolean);
    if (week.length >= 3) {
      const avg = {
        kcal: mean(week.map((t) => t.kcal)),
        p: mean(week.map((t) => t.p)),
        f: mean(week.map((t) => t.f)),
        c: mean(week.map((t) => t.c)),
      };
      const r = pfcRatio(avg);
      out.push({
        id: "pfc",
        title: "直近7日の PFC",
        text: `記録のある ${week.length}日の平均は、1日 ${Math.round(avg.kcal).toLocaleString()}kcal、`
          + `P ${Math.round(avg.p)}g・F ${Math.round(avg.f)}g・C ${Math.round(avg.c)}g です`
          + (r ? `（エネルギー比 P${r.p}%・F${r.f}%・C${r.c}%）` : "")
          + `。`,
        tone: "info", n: week.length,
      });
    }

    return out;
  }

  /** 分析が何も出せないとき、何が足りないのかを言うために。 */
  function coverage(windowDays) {
    const win = windowDays || 30;
    const today = U.todayKey();
    const days = daysBetween(U.shiftDay(today, -(win - 1)), today);
    return {
      days: win,
      weight: weightPoints(days[0], today).length,
      // 量る条件まで書いてある日。統計に効くのはこちらなので、別に数えます。
      condition: weightPoints(days[0], today).filter((p) => p.meal != null || p.clothed != null).length,
      meals: days.filter((d) => store.mealsOfDay(d).length).length,
      steps: days.filter((d) => store.healthValue(d, "steps") != null).length,
      sleep: days.filter((d) => store.healthValue(d, "sleep") != null).length,
    };
  }

  /* ---------------- 書き出し ----------------

     控え（バックアップ）とは別のものです。あちらは**アプリに戻すため**の
     ぜんぶで、買い物の商品も値段も覚えた振り分けも入っています。こちらは
     **人とAIが読むため**の、日ごとに一行の表です。

     ・過去の食事をあとで推し直す
     ・一か月ぶんをまとめてAIに渡して読んでもらう
     この二つのために、一日の記録を一行にほどきます。 */

  /* 空欄は「未測定」です。0 とは別のものなので、0 では埋めません
     （体重0kg も歩数0歩も、測っていないこととは違います）。
     体重は数だけでは比べられないので、**測った時刻と条件**まで出します
     ——朝と夜、食前と食後、着衣のあるなしで、同じ体でも1kg近く動きます。 */
  const EXPORT_COLS = [
    { key: "day",        label: "日付" },
    { key: "weightKg",   label: "体重kg" },
    { key: "weightTime", label: "測定時刻" },
    { key: "fatPct",     label: "体脂肪%" },
    { key: "meal",       label: "食前後" },
    { key: "clothed",    label: "着衣" },
    { key: "steps",    label: "歩数" },
    { key: "burned",   label: "総消費kcal" },
    { key: "sleepMin", label: "睡眠分" },
    { key: "kcal",       label: "摂取kcal" },
    { key: "kBreakfast", label: "朝kcal" },
    { key: "kLunch",     label: "昼kcal" },
    { key: "kDinner",    label: "夜kcal" },
    { key: "kSnack",     label: "間食kcal" },
    { key: "p",        label: "P_g" },
    { key: "f",        label: "F_g" },
    { key: "c",        label: "C_g" },
    { key: "fiber",    label: "食物繊維g" },
    { key: "low",      label: "推定下限kcal" },
    { key: "high",     label: "推定上限kcal" },
    { key: "alcoholG", label: "純アルコールg" },
    { key: "drinkKcal", label: "酒kcal" },
    { key: "drinks",   label: "飲んだもの" },
    { key: "memo",     label: "食事メモ" },
  ];

  /** 一日ぶんを、平たい一行に。無い値は null のままにします。 */
  function exportRows(fromDay, toDay) {
    const to = toDay || U.todayKey();
    const from = fromDay || to;
    return daysBetween(from, to).map((day) => {
      const w = store.weightOfDay(day);
      const t = dayTotals(day);
      const st = slotTotals(day);
      const dt = store.drinkTotals(day);
      /* 食事メモは、区分ごとに書いたものを一本にまとめて出します
         （前の作りの「一日ぶんのメモ」も、同じ列に並びます）。 */
      const memoText = store.mealsOfDay(day)
        .filter((m) => String(m.memo || "").trim())
        // 区分のあるものが先、前の作りの「一日ぶんのメモ」は最後に。
        .sort((a, b) => (SLOT_LABEL[a.slot] ? 0 : 1) - (SLOT_LABEL[b.slot] ? 0 : 1))
        .map((m) => (SLOT_LABEL[m.slot] ? `【${SLOT_LABEL[m.slot]}】` : "")
          + m.memo.trim().split(/\n+/).map((x) => x.trim()).filter(Boolean).join("、"))
        .join(" ");
      const drinks = store.drinksOfDay(day);
      return {
        day,
        weightKg: w ? w.kg : null,
        weightTime: w && w.time ? w.time : null,
        fatPct: w && w.fat != null ? w.fat : null,
        meal: w && w.meal ? (w.meal === "before" ? "食前" : "食後") : null,
        clothed: w && w.clothed != null ? (w.clothed ? "着衣あり" : "着衣なし") : null,
        steps: store.healthValue(day, "steps"),
        burned: burnedOf(day),
        sleepMin: store.healthValue(day, "sleep"),
        kcal: t ? t.kcal : null,
        /* 区分ごとの内わけ。AIが食品ごとに区分を付けた日だけ埋まります
           （付いていない日は 0 ではなく空欄——区分が分からないだけで、
           食べていないわけではないので）。 */
        kBreakfast: st.any ? st.breakfast : null,
        kLunch: st.any ? st.lunch : null,
        kDinner: st.any ? st.dinner : null,
        kSnack: st.any ? st.snack : null,
        p: t ? t.p : null,
        f: t ? t.f : null,
        c: t ? t.c : null,
        fiber: t ? t.fiber : null,
        low: t ? t.low : null,
        high: t ? t.high : null,
        alcoholG: dt ? dt.alcoholG : null,
        drinkKcal: dt ? dt.kcal : null,
        drinks: drinks.length ? drinks.map((d) => KN.drinks.describeItem(d)).join("・") : null,
        memo: memoText || null,
      };
    });
  }

  /** 何も書いていない日は落とします（空行だけの月を渡しても仕方がない）。 */
  const hasSomething = (r) => EXPORT_COLS.some((c) => c.key !== "day" && r[c.key] != null);

  function exportCsv(fromDay, toDay, opts) {
    const rows = exportRows(fromDay, toDay).filter((o) => (opts && opts.all) || hasSomething(o));
    const esc = (v) => {
      if (v == null) return "";
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [EXPORT_COLS.map((c) => c.label).join(",")]
      .concat(rows.map((r) => EXPORT_COLS.map((c) => esc(r[c.key])).join(",")))
      .join("\n");
  }

  /* 日ごとの一塊。`exportText` と、その下の「AIに分析してもらう」が
     分け合います——書式を二か所に書くと、片方だけ直した日に二つの
     書き出しが違う顔をします。

     `opts` を渡さなければ、前からある書き出しと**一字もちがいません**。
     増えるのは、渡されたぶんだけです（睡眠の型・食事の中身・運動・お酒の
     一本ごと）。 */
  function dayLine(r, opts) {
    const o = opts || {};
    const bits = [];
    if (r.weightKg != null) {
      bits.push(`体重${r.weightKg}kg`
        + (r.weightTime ? `（${r.weightTime}）` : "")
        + (r.fatPct != null ? `／体脂肪${r.fatPct}%` : "")
        + [r.meal, r.clothed].filter(Boolean).map((x) => `［${x}］`).join(""));
    }
    if (r.steps != null) bits.push(`歩数${Math.round(r.steps).toLocaleString()}`);
    if (r.burned != null) bits.push(`総消費${Math.round(r.burned).toLocaleString()}kcal`);
    if (r.sleepMin != null) {
      bits.push(`睡眠${Math.floor(r.sleepMin / 60)}時間${String(Math.round(r.sleepMin % 60)).padStart(2, "0")}分`
        + (o.stages && r.stages ? `（${stageText(r.stages)}）` : ""));
    }
    if (r.kcal != null) {
      bits.push(`摂取${r.kcal.toLocaleString()}kcal`
        + (r.low != null && r.high != null ? `（${r.low}〜${r.high}）` : "")
        + `／P${r.p} F${r.f} C${r.c}` + (r.fiber != null ? ` 繊維${r.fiber}` : ""));
      if (r.kBreakfast != null) {
        bits.push(`内訳 朝${r.kBreakfast}／昼${r.kLunch}／夜${r.kDinner}／間食${r.kSnack}`);
      }
    }
    if (r.alcoholG != null) bits.push(`飲酒 純アルコール${r.alcoholG}g（${r.drinks || ""}）`);
    /* 数はまだ無くてメモだけ、という日があります（AIに聞く前）。
       そこに「記録なし」と書くと、書いたものが無かったことになります。 */
    const head = `■ ${r.day}` + (bits.length ? `　${bits.join("／")}` : "");
    const tail = [];
    if (o.foods && r.foods && r.foods.length) tail.push(`　食事：${foodText(r.foods, o.full)}`);
    if (r.memo) tail.push(`　食事メモ：${String(r.memo).replace(/\n/g, " / ")}`);
    if (o.foods && r.workouts && r.workouts.length) {
      tail.push(`　運動：${r.workouts.map((w) => (w.label || "運動")
        + (w.min != null ? `${Math.round(w.min)}分` : "")
        + (w.kcal != null ? ` ${Math.round(w.kcal)}kcal` : "")).join("、")}`);
    }
    if (o.full && r.drinkList && r.drinkList.length) {
      tail.push(`　お酒：${r.drinkList.map(drinkText).join("、")}`);
    }
    return [head].concat(tail).join("\n");
  }

  /** AIに貼るための文。表よりも、日ごとの塊のほうが読み違えられません。 */
  function exportText(fromDay, toDay) {
    const rows = exportRows(fromDay, toDay).filter(hasSomething);
    if (!rows.length) return "";
    return [
      `くらしノート 記録の書き出し（${rows[0].day}〜${rows[rows.length - 1].day}／${rows.length}日分）`,
      "※ 摂取カロリーと PFC は AI による推定を含みます。飲酒は摂取カロリーに含めていません。",
      "※ 記録のない項目は「未測定」です（0ではありません）。"
        + "体重は測定した時刻、食前・食後、着衣の有無によって変わるため、分かるものは併記しています。",
      "",
    ].concat(rows.map((r) => dayLine(r, null))).join("\n");
  }

  /* ---------------- AIに分析してもらうための書き出し ----------------

     「記録を書き出す」(exportText) と分けてあるのは、**宛先が違う**から
     です。あちらは表計算で開く・あとで自分が読み返すためのもの。こちらは
     AIに読ませて考えてもらうための一枚で、頭に問いが付き、睡眠の型と
     食事の中身まで降ります。

     `exportRows` には触っていません——あそこの列を増やすと、いままでの
     CSVの形が変わります。足すぶんは、この下で**上から被せて**います。

     送りません。組み立てるところまでです。出来たものを人がコピーして、
     好きなAIに貼ります——アプリから外へ出す道は、ここには作りません。 */

  const AI_DETAIL = ["summary", "named", "full"];

  /** 聞きかたの下書き。文言をここに置くのは、貼る文の一部だからです。 */
  const AI_ASKS = [
    { id: "overview", label: "総合",
      text: "この記録から読み取れることを教えてください。目立つ傾向と、注意したほうがよい点も教えてください。" },
    { id: "weight", label: "体重",
      text: "体重と体脂肪の動きについて、この記録から読み取れることを教えてください。" },
    { id: "sleep", label: "睡眠",
      text: "睡眠時間と睡眠ステージが、食事・体重・歩数とどう関わっているか教えてください。" },
    { id: "meal", label: "食事",
      text: "食事の内容とカロリー・PFC のバランスについて、気づいたことを教えてください。" },
    { id: "drink", label: "飲酒",
      text: "飲酒が、体重・睡眠・食事にどう関わっているか教えてください。" },
    { id: "energy", label: "消費",
      text: "摂取カロリーと総消費カロリーの差が、体重の変化とどう対応しているか教えてください。" },
  ];

  /* 分を「N時間M分」に。1時間を超えたものだけ分を二桁にします——同じ行に
     睡眠の長さ（前からある書式）と型が並ぶので、そこで揃えるためです。
     1時間に満たないものまで「08分」にすると、時計の読みになります。 */
  const hmOf = (min) => {
    const m = Math.round(min);
    if (m < 60) return `${m}分`;
    const h = Math.floor(m / 60);
    return m % 60 ? `${h}時間${String(m % 60).padStart(2, "0")}分` : `${h}時間`;
  };

  /** 睡眠の型。四つの長さと、寝た・起きた時刻。 */
  function stageText(s) {
    const parts = [];
    if (s.deep != null) parts.push(`深い${hmOf(s.deep)}`);
    if (s.core != null) parts.push(`コア${hmOf(s.core)}`);
    if (s.rem != null) parts.push(`レム${hmOf(s.rem)}`);
    if (s.awake != null) parts.push(`覚醒${hmOf(s.awake)}`);
    const clock = s.bedTime && s.wakeTime ? `${s.bedTime}就寝 ${s.wakeTime}起床` : "";
    return [parts.join("・"), clock].filter(Boolean).join("／");
  }

  /** 食べたものの名の見せ方。合計だけの AI の回答は "AI推計" の名で保存してある（名は変えず、見せる字だけ）。 */
  const foodName = (n) => (n === "AI推計" ? "AI による推定" : n);

  /** 食べたもの。`full` なら分量とPFCまで。区分は変わり目にだけ書きます。 */
  function foodText(foods, full) {
    let slot = null;
    const out = [];
    foods.forEach((f) => {
      const head = f.slot && f.slot !== slot ? `【${SLOT_LABEL[f.slot]}】` : "";
      if (f.slot) slot = f.slot;
      const g = full && f.grams != null ? ` ${f.grams}g` : "";
      const pfc = full && (f.p || f.f || f.c)
        ? `（P${f.p} F${f.f} C${f.c}${f.fiber != null ? ` 繊維${f.fiber}` : ""}）` : "";
      out.push(`${head}${f.name}${g} ${f.kcal}kcal${pfc}`);
    });
    return out.join("、");
  }

  /** お酒の一本ごと。時刻と、そのとき書いた言葉まで。 */
  function drinkText(d) {
    const mood = [d.mood, (d.moodTags || []).join("・")].filter(Boolean).join(" ");
    const nums = [
      d.alcoholG != null ? `純アルコール${d.alcoholG}g` : "",
      d.kcal != null ? `${Math.round(d.kcal)}kcal` : "",
    ].filter(Boolean).join("・");
    return (d.time ? `${d.time} ` : "")
      + KN.drinks.describeItem(d)
      + (nums ? `（${nums}）` : "")
      + (mood ? `［${mood}］` : "");
  }

  /**
   * その日の睡眠の型。
   *
   * 取り込み口（health-sync）が daily の帳簿へ書いているので、読むのも
   * そこからです。**読むのは `sleepStages` だけ**——同じ帳簿にある日記の
   * 本文には、ここからは一度も触れません。
   */
  function sleepStagesOf(day) {
    const log = store.dayLog(day);
    const s = log && log.sleepStages;
    if (!s) return null;
    return {
      deep: s.deep, core: s.core, rem: s.rem, awake: s.awake,
      asleepMin: s.asleepMin, inBedMin: s.inBedMin,
      bedTime: s.bedTime, wakeTime: s.wakeTime,
    };
  }

  /** その日食べたもの。区分は食品ごとのものを先に、無ければ紙のものを。 */
  function foodsOf(day) {
    const out = [];
    store.mealsOfDay(day).forEach((m) => m.items.forEach((it) => {
      out.push({
        slot: MEAL_SLOTS.includes(it.slot) ? it.slot
          : (MEAL_SLOTS.includes(m.slot) ? m.slot : null),
        name: foodName(it.name), grams: it.grams, kcal: it.kcal,
        p: it.p, f: it.f, c: it.c, fiber: it.fiber,
      });
    }));
    const order = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
    return out.sort((a, b) => (order[a.slot] == null ? 9 : order[a.slot])
                            - (order[b.slot] == null ? 9 : order[b.slot]));
  }

  /** 書き出しの行に、健康タブの残りぜんぶを被せます。 */
  function aiRows(fromDay, toDay) {
    return exportRows(fromDay, toDay).map((r) => ({
      ...r,
      stages: sleepStagesOf(r.day),
      foods: foodsOf(r.day),
      workouts: store.healthOfDay(r.day, "workout")
        .map((h) => ({ label: h.label, min: h.value, kcal: h.kcal })),
      drinkList: store.drinksOfDay(r.day),
    }));
  }

  /* 運動しかしていない日を落とさないために、判定をひとつ広げます
     （`hasSomething` が見ているのはCSVの列だけなので）。 */
  const hasAnything = (r) => hasSomething(r)
    || (r.workouts && r.workouts.length) || (r.foods && r.foods.length);

  /**
   * AIに貼る一枚。
   *
   * @param {string} fromDay  はじめの日
   * @param {string} toDay    おわりの日
   * @param {{detail?:string, question?:string}} opts
   *        detail … "summary"（合計だけ）／"named"（品目つき）／"full"（ぜんぶ）
   */
  function aiText(fromDay, toDay, opts) {
    const o = opts || {};
    const detail = AI_DETAIL.includes(o.detail) ? o.detail : "summary";
    const rows = aiRows(fromDay, toDay).filter(hasAnything);
    if (!rows.length) return "";

    const span = daysBetween(fromDay, toDay).length;
    const lineOpts = { stages: true, foods: detail !== "summary", full: detail === "full" };
    const g = store.get().diet.goal;
    const sum = weightSummary(span, toDay);

    /* PFCは1日のカロリーの内わけなので、続けて書きます（別の項目として
       「／」で割ると、一日の目標が二つあるように読めます）。 */
    const pfcTarget = (g.pTarget != null || g.fTarget != null || g.cTarget != null)
      ? `（P${g.pTarget != null ? g.pTarget : "-"} F${g.fTarget != null ? g.fTarget : "-"} C${g.cTarget != null ? g.cTarget : "-"}）`
      : "";
    const goalBits = [
      g.heightCm != null ? `身長${g.heightCm}cm` : "",
      g.targetKg != null ? `目標${g.targetKg}kg${g.targetDay ? `（${g.targetDay}まで）` : ""}` : "",
      g.kcalTarget != null ? `1日${g.kcalTarget}kcal${pfcTarget}`
        : (pfcTarget ? `1日の PFC${pfcTarget}` : ""),
    ].filter(Boolean).join("／");

    /* 「目標まで 10.4kg」だけだと、増やすのか減らすのかが書いてありません。
       数の向きは読む側が決めることではないので、言葉のほうで言います。 */
    const toGoal = sum.toGoal;
    const toGoalText = toGoal == null ? ""
      : toGoal > 0 ? `目標まで あと${round(toGoal, 1)}kg`
        : toGoal < 0 ? `目標より ${round(-toGoal, 1)}kg 少ない` : "目標と同じ";

    const sumBits = [
      sum.latest ? `最新 ${sum.latest.kg}kg` : "",
      sum.ma7Now != null ? `${sum.avgWindowDays}日平均 ${round(sum.ma7Now, 1)}kg` : "",
      sum.trendPerWeek != null ? `週あたり ${sum.trendPerWeek > 0 ? "+" : ""}${round(sum.trendPerWeek, 2)}kg` : "",
      sum.bmi != null ? `BMI ${round(sum.bmi, 1)}` : "",
      toGoalText,
    ].filter(Boolean).join("／");

    const detailLabel = { summary: "1日の合計まで", named: "食べたものの名前まで", full: "分量と PFC まで" };
    const out = [
      "くらしノート 健康記録の書き出し",
      `期間：${fromDay} 〜 ${toDay}（${span}日間・記録のある日 ${rows.length}日）`,
      `詳しさ：${detailLabel[detail]}`,
      "",
    ];
    if (String(o.question || "").trim()) {
      out.push("【聞きたいこと】", String(o.question).trim(), "");
    }
    out.push(
      "【読み取るときの注意】",
      "・記録のない項目は「未測定」です（0ではありません）。測定していない日を0として平均に含めないでください。",
      "・摂取カロリーと PFC は推定を含みます。細かい差を、意味のあるものとして扱わないでください。",
      "・飲酒のカロリーは摂取カロリーに含めていません（別に「飲酒」として書いてあります）。",
      "・体重は測定した時刻、食前・食後、着衣の有無によって変わります。条件の違う日どうしの差を、体の変化として扱わないでください。",
      "・睡眠時間は 深い＋コア＋レム です（覚醒は含みません）。",
      "・相関を因果と断定しないでください。データが足りないことは「分からない」と答えてください。",
      "",
    );
    if (goalBits) out.push("【本人の目標】", goalBits, "");
    if (sumBits) out.push("【期間のまとめ】", sumBits, "");
    out.push("【日ごとの記録】");
    return out.concat(rows.map((r) => dayLine(r, lineOpts))).join("\n");
  }

  /* --- 飲みたくなったときの札（固定）と、旧い札の読みかえ ---

     候補は固定で、打った言葉が札に増えることはありません。前の版は自由に
     打てて、打った言葉が札になっていました——その記録は**書き換えません**。
     表示と集計のときだけ、この表で新しい札に読みかえます。表に無い言葉は
     「その他（旧）」。旧い結果「もう少し待つ」（outcome "wait"）は、試した
     ことの「少し待つ」として読みます。 */
  const URGE_OLD = "その他（旧）";
  const URGE = {
    trigger: ["ストレス・疲れをほぐしたい", "ご褒美・区切りがほしい", "暇・手持ちぶさた",
              "習慣・いつもの流れ", "喉の渇き・空腹", "その他"],
    scene: ["帰宅後", "食事の前後", "家事のあと", "お風呂のあと", "スマホ・くつろぎ中",
            "飲んでいる途中", "その他"],
    tried: ["別の飲み物", "何か食べる", "歯みがき", "お風呂・シャワー", "体を動かす・歩く",
            "好きな作業", "少し待つ", "人と話す"],
    OLD: URGE_OLD,
    /* 「別の飲み物」の下の候補。選ぶと「飲み物:炭酸水」の一語が足され、札としては「別の飲み物」。 */
    drinkPrefix: "飲み物:",
    drinks: ["水", "炭酸水", "ノンアル", "お茶", "コーヒー", "ジュース", "コーラ"],
    legacy: {
      trigger: {
        "疲れた": "ストレス・疲れをほぐしたい", "いらいら": "ストレス・疲れをほぐしたい",
        "落ち着かない": "ストレス・疲れをほぐしたい", "ごほうび": "ご褒美・区切りがほしい",
        "手持ちぶさた": "暇・手持ちぶさた", "習慣": "習慣・いつもの流れ", "空腹": "喉の渇き・空腹",
      },
      scene: {
        "仕事終わり": "帰宅後", "食事のとき": "食事の前後",
      },
      tried: {
        "水を飲む": "別の飲み物", "炭酸水": "別の飲み物", "お茶": "別の飲み物", "ノンアル": "別の飲み物",
        "歯をみがく": "歯みがき", "お風呂": "お風呂・シャワー",
        "散歩": "体を動かす・歩く", "体を動かす": "体を動かす・歩く",
        "音楽": "好きな作業", "動画・ゲーム": "好きな作業",
      },
    },
  };
  /** 保存されている一語を、いまの札に。 */
  function urgeCat(field, w) {
    if (URGE[field].includes(w)) return w;
    if (field === "tried" && w.startsWith(URGE.drinkPrefix)) return "別の飲み物";
    return URGE.legacy[field][w] || URGE_OLD;
  }
  /** 一件の、ある欄の札（重なりは落とす）。 */
  function urgeCats(u, field) {
    const out = [...new Set((u[field] || []).map((w) => urgeCat(field, w)))];
    if (field === "tried" && u.outcome === "wait" && !out.includes("少し待つ")) out.push("少し待つ");
    return out;
  }
  /** 結果。旧い "wait" は結果ではなく試したことなので、まだ書いていない扱い。 */
  const urgeOutcome = (u) => (u.outcome === "none" || u.outcome === "drank" ? u.outcome : null);

  KN.diet = {
    URGE, urgeCat, urgeCats, urgeOutcome,
    burnedOf,
    daysBetween, weightPoints, movingAverage, trendLine, slopePerWeek, WEAR, wearKg, bodyKg,
    weightSummary, neededPace, outlook,
    NONE_MEMO, MEAL_NAME,
    dayTotals, remaining, pfcRatio, dayCard, slotTotals, guessedItems, countedWord, energySplit, countedIntake,
    analyze, coverage,
    EXPORT_COLS, exportRows, exportCsv, exportText,
    AI_DETAIL, AI_ASKS, aiRows, aiText, foodName,
    MIN_GROUP,
  };
})();
