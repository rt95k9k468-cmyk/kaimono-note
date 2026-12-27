/* =========================================================
   やることの長押しの候補（docs/screens-nav.md「長押しの候補」）

   用事の行（一覧・時間割・週・月）と、今日｜週｜月・仕事の札を押さえたとき（マウスは右クリック）に出すもの。
   丸の長押し（できなかった）は別（screen-todo.js の holdSkip）。遅れ・先送りの言葉、優先度・状態は出さない（plan.md 3節）。
   k … js/screen-todo.js が渡す口。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util, store = KN.store;

  const clean = (xs) => xs.filter(Boolean);
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;

  KN.todoMenus = (k) => {
    const today = () => U.todayKey(), shift = U.shiftDay;
    const did = (say, undo) => { U.haptic(14); KN.ui.toast(say, { action: { label: "元に戻す", onClick: undo } }); };
    /** いまの記録に当てて、変えた欄だけ元に戻せるように。 */
    function patch(id, f, say) {
      const was = store.getTodo(id), p = was && f(was);
      if (!p) return;
      const back = Object.fromEntries(Object.keys(p).map((x) => [x, was[x] == null ? null : was[x]]));
      store.updateTodo(id, p);
      did(say(was), () => store.updateTodo(id, back, { slip: false }));
    }
    const moveTo = (id, day) => patch(id, (t) => (t.due === day ? null : { due: day }),
      (t) => `「${t.title}」を${day === shift(today(), 1) ? "明日" : U.formatDate(`${day}T00:00`)}に変更しました`);
    /** 紙の「このやることをコピー」と同じ欄（くり返しの決まり・◯週ごと・またがる終わりも）。 */
    const twin = (t, more) => store.addTodo({ title: t.title, due: t.due, deadline: t.deadline, part: t.part, time: t.time, memo: t.memo,
      repeat: t.repeat, repeatDays: t.repeatDays, repeatNth: t.repeatNth, repeatEvery: t.repeatEvery, repeatWeeks: t.repeatWeeks, endDay: t.endDay, shop: t.shop,
      flagged: t.flagged, minutes: t.minutes, lead: t.lead, icon: t.icon, act: t.act, kind: t.kind, side: t.side, social: store.linkTwin(t.social),
      subs: (t.subs || []).map((x) => ({ title: x.title })), ...more });

    /** 用事の行。el … 押した行（組み直しで消えていたら、いまの行を探す）。 */
    function row(id, el) {
      const t = store.getTodo(id);
      if (!t || store.replica()) return [];   // 写しの端末は直さない（docs/desk.md「段15」。押しても戻るだけ）
      const now = today(), task = t.kind !== "event";
      const at = () => (el && el.isConnected ? el : document.querySelector(`#screen-todo [data-todo-id="${id}"], #screen-todo [data-id="${id}"]`)) || document.getElementById("screen-todo");
      const box = () => at().querySelector(".check"), away = !!el && !el.closest("#screen-todo");   // away … social に出した行から
      const copy = { icon: "copy", label: "複製", onPick: () => { const n = twin(store.getTodo(id) || t); if (n) did("複製しました", () => store.removeTodo(n.id)); } };
      /* 今日の終日の行に立つ予定だけ（screen-todo の hideAction）。 */
      const hide = () => { const a = k.hideAction(id); return a && { icon: a.icon, label: a.label, onPick: a.run }; };
      const steps = task && { icon: "rows", label: "手順を追加", onPick: () => k.openSheet(id, null, { addSub: true }) };
      /* social に切り替える・外す（紙の「social」と同じ。相手は一言の「相手を選択」か紙で）。人が居なければ出さない。 */
      const soc = (KN.socialTodo && (t.social || KN.socialTodo.can())) && { icon: "users-three", label: t.social ? "social から外す" : "social に表示", onPick: () => {
        const cur = store.getTodo(id), was = cur && cur.social;
        if (!cur) return;
        const back = () => store.updateTodo(id, { social: was || null });
        const link = was ? null : KN.socialTodo.whoIn(cur.title) || {}, name = link && KN.socialTodo.nameOf(link);   // 題に相手があれば、先に選んでおく
        store.updateTodo(id, { social: link });
        U.haptic(14);
        KN.ui.toast(`「${cur.title}」を social ${was ? "から外しました" : `${name ? `（${name}）` : ""}に表示しました`}`, { actions: [{ label: "元に戻す", onClick: back },
          ...(was ? [] : [{ label: name ? "相手を変更" : "相手を選択", onClick: () => KN.socialTodo.pick(link, (v) => store.updateTodo(id, { social: v }), KN.socialTodo.canTurn(store.getTodo(id)) ? (as) => KN.socialTodo.turn(id, as) : null) }])] });
      } };
      const tail = [
        { icon: "download", label: t.archived ? "アーカイブを解除" : "アーカイブ", line: true, onPick: () => {
          const cur = store.getTodo(id);
          if (!cur) return;
          const back = !!cur.archived, undo = store.archiveTodo(id, !back);
          if (back && cur.done) store.toggleTodo(id);
          did(`「${cur.title}」${back ? "のアーカイブを解除しました" : "をアーカイブしました"}`, undo);
        } },
        ...KN.ui.delMenu(() => store.removeTodo(id)),
      ];
      /* 時刻・手順・social は、social があるとき横一列に（七つまでに収める）。 */
      const row3 = (clock) => (soc ? [{ line: true, cells: clean([{ ...clock, label: "時刻" }, steps && { ...steps, label: "手順" }, { ...soc, label: "social", on: !!t.social }]) }] : [clock, steps]);
      if (t.archived) return clean([copy, ...tail]);
      if (t.done) return clean([
        { icon: "undo", label: "未完了に戻す", onPick: () => (t.trace ? k.untrace(t) : k.tick(id, box())) },
        k.doneClock(t.doneAt) && { icon: "clock", label: "完了時刻を変更", onPick: () => k.editDoneAt(id, at()) },
        !t.repeat && { icon: "plus", label: "今日のやることに追加", onPick: () => { const n = twin(t, { due: now, endDay: null, deadline: null }); if (n) did(`「${t.title}」を追加しました`, () => store.removeTodo(n.id)); } },
        soc,
        ...tail,
      ]);
      /* くり返し：日を動かすのは紙で（この回だけ・以後すべてを訊く）。複製は出さない——指のすぐ下に来て、決まりごと二件目ができていた。 */
      if (t.repeat) return clean([
        /* いま出ている日の回だけ（先の日に見えているのは、まだ来ていない回）。 */
        task && t.due && (away || (k.face() === "today" && k.day() === (t.due < now ? now : t.due))) && t.due <= now && { icon: "minus", label: "今回はできなかった", onPick: () => k.skip(id, box()) },
        steps,
        soc,
        hide(),
        k.pickFrom(id, el) && { icon: "checklist", label: "複数を選択", onPick: k.pickFrom(id, el) },
        ...tail,
      ]);
      const near = [["今日", now], ["明日", shift(now, 1)]], some = k.pickFrom(id, el);
      [6, 1].forEach((wd) => { const d = KN.quick.next(wd); if (!near.some((x) => x[1] === d)) near.push([`${U.WEEKDAYS[wd]}曜`, d]); });
      return clean([
        { cells: near.map(([label, d]) => ({ label, sub: md(d), on: t.due === d, onPick: () => moveTo(id, d) }))
          .concat({ icon: "calendar", label: "日付", onPick: () => KN.ui.popCalendar(at(), { value: t.due || now, onPick: (d) => { if (d) moveTo(id, d); } }) }) },
        /* 時刻と長さを一つの小窓で。長さだけ変えたら長さだけを言う。 */
        ...row3({ icon: "clock", label: t.time ? "時刻を変更" : "時刻を設定", onPick: () => KN.ui.popTime(at(), { value: t.time || "", minutes: t.minutes || null, label: "時刻と長さ",
          onPick: (v, m) => {
            const span = m !== (t.minutes || null), when = v !== t.time;
            patch(id, (x) => ({ ...(when ? { time: v } : {}), ...(span ? { minutes: m } : {}), ...(x.due ? {} : { due: now }) }),
              (x) => `「${x.title}」を ${[when && k.clock(v), span && (m ? KN.plan.humanSpan(m) : "長さなし")].filter(Boolean).join("・")}${span ? "" : " "}に変更しました`);
          } }) }),
        hide(),
        { ...copy, line: true },
        some && { icon: "checklist", label: "複数を選択", onPick: some },
        { ...tail[0], line: false },
        { ...tail[1], line: true },
      ]);
    }

    /** 何件か選んだとき（js/pick-many.js）。end … 選び終える。くり返しの日付は動かさない（紙で：この回だけ・以後すべてを訊く）。 */
    function many(ids, end) {
      const list = ids.map((id) => store.getTodo(id)).filter(Boolean), n = list.length, now = today();
      const free = list.filter((t) => !t.repeat), ticks = list.filter((t) => t.kind !== "event" || t.time || !t.endDay || t.endDay <= now);   // 数日の終日は終わりの日まで済ませない
      const back = (xs) => () => xs.slice().reverse().forEach((f) => f());
      const word = (d) => (d === now ? "今日" : d === shift(now, 1) ? "明日" : U.formatDate(`${d}T00:00`));
      return [
        { icon: "calendar", label: "日付", off: !free.length, onPick: (b) => KN.ui.popCalendar(b, { value: free.every((t) => t.due === free[0].due) ? free[0].due : null, month: now,
          chips: [{ id: now, label: "今日" }, { id: shift(now, 1), label: "明日" }, { id: shift(now, 7), label: "1週間後" }, { id: "", label: "なし" }],
          onPick: (d) => {
            const undo = free.map((t) => store.keepRecord("todos", t.id)), rest = n - free.length;
            free.forEach((t) => store.updateTodo(t.id, { due: d || null }));
            end();
            did(`${free.length}件${d ? `を${word(d)}に変更しました` : "の日付を外しました"}${rest ? `（繰り返しの${rest}件はそのまま）` : ""}`, back(undo));
          } }) },
        { icon: "check", label: "完了", off: !ticks.length, onPick: () => { const undo = ticks.map((t) => store.toggleTodo(t.id).undo); end(); KN.motion.fire("check"); did(`${ticks.length}件を完了しました`, back(undo)); } },
        { icon: "download", label: "アーカイブ", onPick: () => { const undo = list.map((t) => store.archiveTodo(t.id, true)); end(); did(`${n}件をアーカイブしました`, back(undo)); } },
        { icon: "trash", label: "削除", danger: true, onPick: () => KN.ui.confirm({ title: `${n}件を削除しますか？`, okLabel: "削除", danger: true }).then((ok) => {
          if (!ok) return;
          const undo = list.map((t) => store.removeTodo(t.id));
          store.keepGone(undo);
          end();
          did(`${n}件を削除しました`, back(undo));
        }) },
      ];
    }

    /** 今日｜週｜月・仕事の札：となりの日・週・月へ一度で。 */
    function face(id) {
      const now = today(), at = k.face() === id ? k.day() : "";
      const same = { today: (d) => d === at, week: (d) => at && U.weekOf(d).from === U.weekOf(at).from, month: (d) => at.slice(0, 7) === d.slice(0, 7) }[id];
      const list = { today: [["昨日", shift(now, -1)], ["今日", now], ["明日", shift(now, 1)]],
        week: [["先週", shift(now, -7)], ["今週", now], ["来週", shift(now, 7)]],
        month: [["先月", KN.quick.hop(now, -1)], ["今月", now], ["来月", KN.quick.hop(now, 1)]] }[id];
      if (list) return [{ cells: list.map(([label, d]) => ({ label, sub: id === "month" ? `${+d.slice(5, 7)}月` : md(id === "week" ? U.weekOf(d).from : d), on: !!same(d), onPick: () => k.toFace(id, d) })) }];
      return store.replica() ? [] : [{ icon: "plus", label: "仕事のやることを追加", onPick: () => k.openSheet(null, null, { side: "work", focus: true }) }];
    }

    return { row, many, face };
  };
})();
