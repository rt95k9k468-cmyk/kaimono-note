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
      const star = { icon: "star", label: n.fav ? "スターを外す" : "スターを付ける", onPick: () => N().setFav(id, !n.fav) };
      if (N().isOpen(id)) return [star];
      return clean([
        star,
        { icon: "tag", label: n.tags.length ? "タグを編集" : "タグを追加", onPick: () => k.pickTags(k.at(id), n, (tags) => { N().edit(id, { tags: N().cleanTags(tags) }); k.repaint(); }) },
        !plain && { icon: "indent", label: "移動", onPick: () => k.pickPlace(n, (to, nb) => k.sayMoved(N().move(id, to, nb))) },
        !plain && { icon: "plus", label: "子ノートを追加", line: true, onPick: () => k.open(null, null, { parent: id }) },
        !plain && { icon: "copy", label: "複製", onPick: () => twin(n) },
        { ...send(text), line: !!plain },
        drop(id),
      ]);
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

    return { row, book, tag, gate, ask };
  };
})();
