/* =========================================================
   くらしノート — 活動（docs/roadmap-3.0.md・docs/todo-timeline.md の「活動」）

   活動はやること一件（`act` 付き）。済ませても記録は作らない（docs/thinking.md）。古い積み上げ（時刻と長さの
   あるもの）は、一日の帯が読むだけで描く（`forRoad`）。

   ここは結んだノートと、帯に渡す前の読み替えだけ。記録の形は store が決めます。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const U = KN.util;

  const toMin = (t) => KN.plan.toMin(t);

  /** 結んだノート（まだあるものだけ。ノートは IndexedDB で、別に消えうる）。{ id, title } か null。 */
  function noteOf(id) {
    if (!id || !KN.notes || KN.notes.state() !== "on") return null;
    const n = KN.notes.get(id);
    /* 最近削除した項目へ移したノートも「無い」とみなす（戻せば札も戻る）。 */
    return n && !n.deletedAt ? { id, title: KN.notes.headOf(n) || "ノート" } : null;
  }
  /** ノートを開く（ノートの書く紙。閉じれば元の画面へ戻る）。 */
  function openNote(id) {
    if (KN.screens.notes && KN.screens.notes.open) KN.screens.notes.open(id);
  }

  /* 済ませた時刻の印。決めた終わりちょうどにして、帯が長さを記録のまま描くように。 */
  function stampAt(day, min) {
    const d = U.dayDate(day);
    d.setHours(Math.floor(min / 60), min % 60, 0, 0);
    return d.toISOString();
  }

  /**
   * 帯に渡す用事の読み替え（写さず引く。記録は書き換えない）。
   * - 結んだ積み上げに時刻と長さがあれば、その日の帯ではそちらで描く。
   * - 用事に結ばれていない、その日の積み上げで時刻と長さのあるものは、済んだ活動として足す
   *   （id は `arc:` ＋ 記録の id）。
   */
  function forRoad(day, todos) {
    const store = KN.store;
    const used = new Set();
    const out = todos.map((t) => {
      const e = store.actEntry(t);
      if (!e) return t;
      used.add(e.id);
      if (e.date !== day || !U.isTime(e.at) || !(e.minutes > 0)) return t;
      const end = toMin(e.at) + e.minutes;
      return { ...t, time: e.at, minutes: e.minutes, doneAt: t.done ? stampAt(day, Math.min(end, 24 * 60 - 1)) : t.doneAt };
    });
    store.get().archive.entries.forEach((e) => {
      if (e.date !== day || used.has(e.id) || !U.isTime(e.at) || !(e.minutes > 0)) return;
      if (store.entryTodo(e)) return;   // 結んだ用事は別の日に居る（その日の帯が描く）
      const end = toMin(e.at) + e.minutes;
      out.push({
        id: `arc:${e.id}`, title: e.title || store.archiveType(e.type).label, due: day, time: e.at,
        minutes: e.minutes, done: true, doneAt: stampAt(day, Math.min(end, 24 * 60 - 1)),
        act: { type: e.type, entry: e.id, note: null }, part: null, repeat: null,
        subs: [], subState: {}, skipDays: [], icon: null, archived: false, trace: false, order: 0,
      });
    });
    return out;
  }

  KN.activity = { forRoad, noteOf, openNote };
})();
