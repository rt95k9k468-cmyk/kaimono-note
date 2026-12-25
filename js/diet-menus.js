/* =========================================================
   health の長押しの候補（docs/screens-nav.md「長押しの候補」）

   食事の枠・体重・歩数／総消費／睡眠／飲酒・食事の合計・AI の二つの釦を押さえたとき（マウスは右クリック）に出すもの。
   毎日くり返す記録なので、中心は「前と同じ」。採点・平均・月比べは出さない（plan.md 3節）。
   k … js/screen-diet.js が渡す口。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util, store = KN.store;

  const clean = (xs) => xs.filter(Boolean);
  const canWrite = () => !store.replica();
  const one = (s) => { const t = String(s).replace(/\s+/g, " ").trim(); return [...t].length > 24 ? `${[...t].slice(0, 23).join("")}…` : t; };
  const copy = (text) => U.copy(text).then((ok) => { KN.motion.fire("select"); KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした"); });
  const did = (say, undo) => KN.ui.toast(say, { action: { label: "元に戻す", onClick: undo } });

  KN.dietMenus = (k) => {
    const NONE = KN.diet.NONE_MEMO, SLOTS = k.slots;
    const memo = (day, id) => String(k.slotText(day, id) || "").trim();
    const put = (day, id, text) => { store.setSlotMemo(day, id, text); did("記録しました", () => store.setSlotMemo(day, id, "")); };

    /** その枠の最近の食事（新しい順・同じ文は一度だけ）。 */
    function recents(id, day, n) {
      const seen = new Set(), out = [];
      for (const m of store.get().diet.meals.filter((x) => x.slot === id && x.day !== day).sort((a, b) => b.day.localeCompare(a.day))) {
        const t = String(m.memo || "").trim(), key = U.foldKana(t);
        if (!t || seen.has(key) || NONE.test(t)) continue;
        seen.add(key);
        if (out.push(t) >= n) break;
      }
      return out;
    }

    /** 食事の枠。まだなら最近の食事から、書いてあれば別の日・別の枠へ。 */
    function slot(day, sl) {
      const text = memo(day, sl.id), now = U.todayKey(), w = canWrite();
      if (!text) {
        const old = w ? recents(sl.id, day, 5) : [];
        return clean([
          old.length && { head: `最近の${sl.label}` },
          ...old.map((t) => ({ icon: sl.ico, label: one(t), onPick: () => put(day, sl.id, t) })),
          w && { icon: "minus", label: "食べなかった", line: old.length > 0, onPick: () => put(day, sl.id, "食べなかった") },
        ]);
      }
      const mine = store.mealsOfDay(day).filter((m) => m.slot === sl.id);
      /* AI の推定がこの枠に付いている日は、字だけ動かすと数が取り残されるので出さない。 */
      const ai = store.dayMemo(day), moved = w && !(ai && ai.items.some((i) => i.slot === sl.id));
      const to = (id) => () => {
        mine.forEach((m) => store.updateMeal(m.id, { slot: id }));
        did("移動しました", () => mine.forEach((m) => store.updateMeal(m.id, { slot: sl.id })));
      };
      return clean([
        w && day !== now && !memo(now, sl.id) && { icon: "repeat", label: "今日も同じ食事", onPick: () => put(now, sl.id, text) },
        { icon: "copy", label: "コピー", onPick: () => copy(text) },
        ...(moved ? SLOTS.filter((o) => o.id !== sl.id && !memo(day, o.id)).map((o, i) => ({ icon: o.ico, label: `${o.label}に移動`, line: i === 0, onPick: to(o.id) })) : []),
        ...(w ? KN.ui.delMenu(() => { const back = mine.map((m) => store.removeMeal(m.id)); back.slice(1).forEach(store.keepGone); return Object.assign(() => back.reverse().forEach((f) => f()), { gone: back[0].gone }); }) : []).map((i) => ({ ...i, line: true })),
      ]);
    }

    /** 体重の大きな数。 */
    function weight(card) {
      const w = card.weight;
      return clean([
        canWrite() && { icon: "scale", label: w ? "もう1件記録" : "体重を記録", onPick: () => k.openWeightSheet(null, card.day) },
        w && { icon: "copy", label: "コピー", onPick: () => copy(`体重 ${KN.diet.bodyKg(w)}kg${w.fat != null ? ` 体脂肪率 ${w.fat}%` : ""}`) },
        canWrite() && { icon: "flag", label: "目標を変更", line: true, onPick: k.openGoalSheet },
      ]);
    }

    /** 飲酒：前と同じものを、今の時刻で。 */
    function drink(day) {
      const DR = KN.drinks, seen = new Set(), old = [];
      for (const d of store.get().diet.drinks.slice().sort((a, b) => `${b.day}${b.time || ""}`.localeCompare(`${a.day}${a.time || ""}`))) {
        const s = DR.describeItem({ ...d, count: 1 });
        if (seen.has(s)) continue;
        seen.add(s);
        if (old.push([s, d]) >= 3) break;
      }
      const again = (d) => () => {
        const n = d.count || 1, rec = store.addDrink({ ...d, id: null, day, time: day === U.todayKey() ? U.nowTime() : null, count: 1, volumeMl: d.volumeMl / n, alcoholG: d.alcoholG / n, kcal: d.kcal / n,
          mood: "", moodTags: [], at: new Date().toISOString() });
        if (rec) did("記録しました", store.unrecord("diet.drinks", rec.id));
      };
      const w = canWrite();
      return clean([
        ...(w ? old.map(([s, d]) => ({ icon: "drink", label: one(s), onPick: again(d) })) : []),
        w && { icon: "clock", label: "飲みたくなった", line: old.length > 0, onPick: () => k.openUrgeSheet(day) },
        store.drinksOfDay(day).length > 0 && { icon: "rows", label: "この日のお酒", onPick: () => k.showDrinkDay(day) },
      ]);
    }

    /** 歩数・総消費・睡眠。say … 画面に出ている数。 */
    function body(day, type, say) {
      return clean([
        canWrite() && { icon: "edit", label: "手入力", onPick: () => k.openBodySheet(day, type) },
        day === U.todayKey() && KN.healthRelay && KN.healthRelay.configured() && { icon: "download", label: "最新のデータを取得", onPick: k.askForFresh },
        say && { icon: "copy", label: "コピー", onPick: () => copy(say) },
        canWrite() && { icon: "flag", label: "目安を変更", line: true, onPick: k.openGoalSheet },
      ]);
    }

    /** 食事の合計。 */
    function meals(day) {
      const prev = U.shiftDay(day, -1), w = canWrite(), lines = SLOTS.map((s) => [s, memo(day, s.id)]).filter((x) => x[1]);
      const was = SLOTS.map((s) => [s, memo(prev, s.id)]).filter((x) => x[1] && !memo(day, x[0].id));
      return clean([
        w && was.length > 0 && { icon: "repeat", label: "前日と同じ食事", sub: was.map((x) => x[0].label).join("・"), onPick: () => {
          was.forEach(([s, t]) => store.setSlotMemo(day, s.id, t));
          did("記録しました", () => was.forEach(([s]) => store.setSlotMemo(day, s.id, "")));
        } },
        lines.length > 0 && { icon: "copy", label: "この日の食事をコピー", onPick: () => copy(lines.map(([s, t]) => `${s.label}：${t}`).join("\n")) },
        w && { icon: "flag", label: "目安を変更", line: true, onPick: k.openGoalSheet },
      ]);
    }

    /** AI の二つの釦（プロンプトをコピー・貼り付け）：どの日のぶんか。まとめて次の日に送る人が多い。 */
    function days(run, need) {
      const t = U.todayKey();
      const xs = [["今日", t], ["昨日", U.shiftDay(t, -1)], ["おととい", U.shiftDay(t, -2)]].filter((x) => !need || SLOTS.some((s) => memo(x[1], s.id)));
      return xs.length ? [{ cells: xs.map(([label, d]) => ({ label, sub: `${+d.slice(5, 7)}/${+d.slice(8)}`, onPick: () => run(d) })) }] : [];
    }

    return { slot, weight, drink, body, meals, days };
  };
})();
