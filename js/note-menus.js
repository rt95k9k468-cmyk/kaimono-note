/* =========================================================
   notes の長押しの候補（docs/screens-nav.md「長押しの候補」）

   ノートの行（一覧・最近・木・子ノート・先哲の言葉）・冊・面の名（すべて・★・問い・先哲の言葉）・タグ・問いの行を
   押さえたとき（マウスは右クリック）に出すもの。数は出さない（docs/notes.md）。
   開いているノートは★だけ（移す・消すは開いた紙の ⋯ から——書きかけと食い違わないように）。
   k … js/screen-notes.js が渡す口。
   ========================================================= */
(function () {
  "use strict";

  const KN = (window.KN = window.KN || {});
  const U = KN.util, store = KN.store;

  const clean = (xs) => xs.filter(Boolean);
  const canWrite = () => !store.replica();
  const copy = (text) => U.copy(text).then((ok) => { KN.motion.fire("select"); KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした"); });
  const did = (say, undo, more) => KN.ui.toast(say, { actions: clean([more, { label: "元に戻す", onClick: undo }]) });
  /** 外へ：共有の窓がある端末は共有（写すもその中に）、無ければコピー。 */
  const send = (text) => (navigator.share ? { icon: "upload", label: "共有", onPick: () => { navigator.share({ text: text() }).catch(() => {}); } }
    : { icon: "copy", label: "コピー", onPick: () => copy(text()) });

  KN.noteMenus = (k) => {
    const N = () => KN.notes;
    const nameOf = (n) => k.headOf(n) || "ノート";
    const lucky = (list, label) => list.length > 0 && { icon: "shuffle", label: label || "ランダムに開く", onPick: () => k.open(list[Math.floor(Math.random() * list.length)].id) };
    /** 名前と色：設定の一枚へ（付け替え・まとめる・外すもそこ）。 */
    const label = (kind, name) => canWrite() && { icon: "palette", label: "名前と色を編集", line: true, onPick: () => {
      KN.searchAll.go({ set: ["notes", kind === "nb" ? "notesBooks" : "notesTags"] });
      KN.settingsParts.editLabel(kind, name);
    } };
    const drop = (id) => ({ icon: "trash", label: "削除", danger: true, line: true, onPick: () => {
      N().remove(id);
      KN.ui.toast("「最近削除した項目」に移動しました", { action: { label: "元に戻す", onClick: () => N().restore(id) } });
    } });
    /** 題・本文・冊・タグ・親を写した新しいノート（紙の ⋯ の複製と同じ。★と日付は写さない）。 */
    function twin(n) {
      const c = Object.assign(N().draft(), { title: n.title, body: n.body, notebook: n.notebook || "", tags: n.tags.slice() });
      if (n.parent) c.parent = n.parent;
      if (!N().put(c)) return;
      N().flush();
      k.repaint();
      did("複製しました", () => N().remove(c.id), { label: "開く", onClick: () => k.open(c.id) });
    }

    /** ノートの行。plain … 棚に置かないもの（先哲の言葉・問いの答え）：木の話は出さない。 */
    function row(id, plain) {
      const n = N().get(id);
      if (!n) return [];
      const text = () => [n.title, KN.noteFormat.shared(n.body)].map((x) => String(x || "").trim()).filter(Boolean).join("\n");
      if (!canWrite()) return [send(text)];
      const fav = () => N().setFav(id, !n.fav);
      if (N().isOpen(id)) return [{ icon: "star", label: n.fav ? "スターを外す" : "スターを付ける", onPick: fav }];
      const some = k.pickFrom(id);
      return clean([
        { cells: clean([
          { icon: "star", label: "スター", on: !!n.fav, onPick: fav },
          { icon: "tag", label: "タグ", onPick: () => k.pickTags(k.at(id), n, (tags) => { N().edit(id, { tags: N().cleanTags(tags) }); k.repaint(); }) },
          !plain && { icon: "indent", label: "移動", onPick: () => k.pickPlace(n, (to, nb) => k.sayMoved(N().move(id, to, nb))) },
        ]) },
        !plain && { icon: "plus", label: "子ノートを追加", line: true, onPick: () => k.open(null, null, { parent: id }) },
        !plain && { icon: "copy", label: "複製", onPick: () => twin(n) },
        { ...send(text), line: !!plain },
        some && { icon: "checklist", label: "複数を選択", onPick: some },
        drop(id),
      ]);
    }

    /** 何件か選んだとき（js/pick-many.js）。親も選んであれば、子ノートは親と一緒に動く。end … 選び終える。 */
    function many(ids, end) {
      const t = N().tree(), list = ids.map((id) => N().get(id)).filter(Boolean);
      const top = list.filter((n) => !t.path(n.id).some((p) => ids.includes(p.id)));
      const fav = list.length > 0 && list.every((n) => n.fav), tags0 = list.length ? list[0].tags.filter((v) => list.every((n) => n.tags.includes(v))) : [];
      const out = send(() => list.map((n) => [n.title, KN.noteFormat.shared(n.body)].map((x) => String(x || "").trim()).filter(Boolean).join("\n")).join("\n\n"));
      const each = (xs, f) => { N().hold(true); try { xs.forEach(f); } finally { N().hold(false); } };   // 組み直しは一度だけ
      return [
        { icon: "indent", label: "移動", onPick: (b) => k.pickNotebook(b, { notebook: list.every((n) => n.notebook === list[0].notebook) ? list[0].notebook : null }, (nb) => {
          const h = nb ? t.head(nb) : null, was = [];
          each(top.filter((n) => !h || h.id !== n.id), (n) => { const w = N().move(n.id, h ? h.id : null, nb); if (w) was.push(...w); });
          end();
          if (was.length) did(`${list.length}件を「${nb || "未分類"}」に移動しました`, () => N().unplace(was));
        }) },
        { icon: "tag", label: "タグ", onPick: (b) => {
          const was = list.map((n) => [n.id, n.tags.slice()]);
          let now = tags0;
          /* 札が点くのは、選んだぜんぶに付いているタグ。点ければみなに付け、消せばみなから外す。 */
          k.pickTags(b, { tags: tags0 }, (tags) => { now = tags; each(was, ([id, x]) => N().setLabels(id, { tags: x.filter((v) => !tags0.includes(v)).concat(tags) })); }, () => {
            if (now === tags0) return;
            end();
            did("タグを変更しました", () => each(was, ([id, x]) => N().setLabels(id, { tags: x })));
          });
        } },
        { icon: "star", label: fav ? "スターを外す" : "スター", onPick: () => {
          const was = list.filter((n) => !!n.fav === fav).map((n) => n.id);
          each(was, (id) => N().setFav(id, !fav));
          end();
          did(fav ? "スターを外しました" : "スターを付けました", () => each(was, (id) => N().setFav(id, fav)));
        } },
        { ...out, onPick: () => { out.onPick(); end(); } },
        { icon: "trash", label: "削除", danger: true, onPick: () => {
          const gone = top.map((n) => n.id);
          each(gone, (id) => N().remove(id));
          end();
          did(`${list.length}件を「最近削除した項目」に移動しました`, () => each(gone, (id) => N().restore(id)));
        } },
      ];
    }

    /** 冊（本棚の表紙・木の冊の行）。nb が空なら未分類。 */
    function book(nb) {
      const h = nb ? N().tree().head(nb) : null, list = N().list().filter((n) => (n.notebook || "") === nb);
      return clean([
        canWrite() && { icon: "edit", label: "新しいノート", onPick: () => k.open(null, null, h ? { parent: h.id } : { nb }) },
        lucky(list),
        list.length > 0 && { icon: "copy", label: "目次をコピー", onPick: () => copy(list.map(nameOf).join("\n")) },
        nb && label("nb", nb),
      ]);
    }

    /** タグの札。 */
    const tag = (v) => clean([
      canWrite() && { icon: "edit", label: "新しいノート", sub: v, onPick: () => k.open(null, null, { made: (n) => { n.tags = [v]; } }) },
      lucky(N().list().filter((n) => n.tags.includes(v))),
      label("tag", v),
    ]);

    /** 面の名（すべて・★・問い・先哲の言葉）。 */
    const gates = {
      all() {
        const by = store.get().settings.notesOrder === "created" ? "created" : "updated";
        const set = (id, word) => ({ label: word, on: by === id, onPick: () => store.update((s) => { s.settings.notesOrder = id; }) });
        return clean([
          { head: "並び順" },
          { cells: [set("updated", "更新日"), set("created", "作成日")] },
          k.pickFrom() && { icon: "checklist", label: "複数を選択", onPick: k.pickFrom() },
          lucky(k.shelved()),
          N().trash().length > 0 && { icon: "trash", label: "最近削除した項目", onPick: k.openTrash },
        ]);
      },
      fav: () => clean([lucky(N().list().filter((n) => n.fav))]),
      ask: () => clean([
        lucky(k.thinking(), "ランダムな問い"),
        canWrite() && { icon: "plus", label: "問いを追加", onPick: () => k.makeAsk() },
      ]),
      sage: () => clean([
        lucky(N().list().filter(k.isSage), "ランダムな言葉"),
        KN.cards && { icon: "quote", label: "カードを引く", onPick: () => KN.cards.open({ onTake: k.repaint }) },
      ]),
    };
    const gate = (id) => (N().state() === "on" && gates[id] ? gates[id]() : []);

    /** 問いの行。r … { text, n（答えか問いのノート）, go }。まだノートの無い問いは n 無し。 */
    function ask(r) {
      const q = r.text, on = k.isRest(q), w = canWrite();
      const rest = (v) => { k.setRest(q, v); KN.ui.toast(v ? "区切りをつけました" : "再開しました", { action: { label: "元に戻す", onClick: () => k.setRest(q, !v) } }); };
      return clean([
        w && { icon: on ? "undo" : "check", label: on ? "再開する" : "区切りをつける", onPick: () => rest(!on) },
        r.n && { icon: "notes", label: "ノートを開く", onPick: () => k.open(r.n.id) },
        send(() => q),
        r.n && r.go && w && !N().isOpen(r.n.id) && drop(r.n.id),
        !r.n && w && { icon: "close", label: "この問いを非表示にする", line: true, onPick: () => { k.setNo(r.item, true); KN.ui.toast("この問いを非表示にしました", { action: { label: "元に戻す", onClick: () => k.setNo(r.item, false) } }); } },
      ]);
    }

    return { row, many, book, tag, gate, ask };
  };
})();
