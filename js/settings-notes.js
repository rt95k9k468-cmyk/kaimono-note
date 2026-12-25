/* =========================================================
   くらしノート — settings screen：notes の行（並び・ノートブック・タグ・書き出し）
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。分け方は
   docs/settings.md の「ファイルの分け方」、ノートの決めごとは docs/notes.md の
   「設定」。

   ノートは daily の席を分け合うので、daily のすぐ下に notes の見出しで並びます
   （screen-settings.js の `TAB.more`）。中身は `KN.notes`（js/notes-idb.js）が
   持っていて、ここから書くのは名前の付け替えと色。並びは store の設定。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon, haptic } = KN.util;
  const store = KN.store;
  const S = KN.settingsParts;
  const { go, back, card, head, navRow, dangerRow, pickRow, switchRow, choose, render, TINT } = S;

  const N = () => KN.notes;
  const NS = () => KN.screens.notes;
  const ready = () => !!(N() && N().state() === "on");
  const names = (kind) => (!ready() ? [] : kind === "nb" ? N().notebooks() : N().tagNames());
  const KIND = { nb: { word: "ノートブック", ico: "book" }, tag: { word: "タグ", ico: "tag" } };
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

  /* ノートの面は設定の外なので、並び・色・名前を変えたら組み直しておきます
     （戻ったときに古い色のまま見えないように）。 */
  const repaintNotes = () => { const ns = NS(); if (ns && ns.render) ns.render(); };

  /* ---------------- 根っこ ----------------

     並びは daily →「表示」から移しました（ノートの話なので）。保存の鍵は
     `settings.notesOrder` のまま。ノートブック・タグは、一つも無ければ行ごと
     出しません（中身の無い一枚になるので。絞り込みのチップと同じ）。
     数は出しません——ノートも daily と同じく評価しない（tests/daily-rules.js）。

     notes の一枚（根っこの入口「notes」の先）：表示 → 整理（ノートブック・タグ・分け直し）→
     書き出しと取り込み。同期は「同期」の一枚へ、ロックは「通知・プライバシー」へ（鍵の番号は daily と一つ）。 */
  function notesPageRows() {
    const created = store.get().settings.notesOrder === "created";
    const organize = [
      names("nb").length ? navRow({ title: "ノートブック", onTap: () => go("notesBooks") }) : null,
      names("tag").length ? navRow({ title: "タグ", onTap: () => go("notesTags") }) : null,
      ...sixRows(),
    ].filter(Boolean);
    return [
      head("表示"),
      card(
        pickRow({
          title: "並び順", value: created ? "作成日" : "更新日",
          onTap: () => choose({
            title: "ノートの並び順", value: created ? "created" : "updated",
            options: [
              { id: "updated", label: "更新日" },
              { id: "created", label: "作成日" },
            ],
            onPick: (v) => {
              store.update((s) => { s.settings.notesOrder = v; });
              render();
              repaintNotes();
            },
          }),
        }),
        /* 季節の絵（3.0 の E1）。ノートの地の後ろの、今日の候の色と広重『名所江戸百景』。既定は入。
           出典は NDL の求める一行を頭に、畳んで（daily は写真。docs/season-art.md）。 */
        switchRow({
          title: "季節の絵", on: store.get().settings.notesSeasonArt !== false,
          onTap: (v) => { store.update((s) => { s.settings.notesSeasonArt = v; }); render(); repaintNotes(); },
        })
      ),
      KN.seasonArt && KN.seasonArt.credits("notes").length ? S.more("絵の出典", `${KN.seasonArt.SOURCE} ／ ` + KN.seasonArt.credits("notes")
        .map((c) => `${c.kou}：${c.author}『${c.title}』（${c.holder}）`).join(" ／ ")) : null,
      /* 先哲の紙で一度に見送れる枚数（docs/cards-spec.md。設定 cardSkips。reconcile に足さず読むところで既定 3）。 */
      ...(KN.cards ? [head("先哲の言葉"), card(pickRow({
        title: "スキップできる回数", value: `${KN.cards.limit()}回`,
        onTap: () => choose({
          title: "スキップできる回数", value: String(KN.cards.limit()),
          options: [1, 2, 3, 4, 5].map((n) => ({ id: String(n), label: `${n}回` })),
          onPick: (v) => { store.update((s) => { s.settings.cardSkips = Number(v); }); render(); },
        }),
      }))] : []),
      ...(organize.length ? [head("整理"), card(organize)] : []),
      head("書き出しと取り込み"),
      card(...notesExportRows(), ...notesImportRows()),
    ];
  }

  /** ノートの書き出しの行（notes の一枚と「書き出し」の一枚の両方に出す）。 */
  function notesExportRows() {
    return [
      navRow({ title: "ノートを書き出す", onTap: openExport }),
      navRow({ title: "目次をコピー", act: true, onTap: copyTitles }),
    ];
  }

  /** 取り込む（別のアカウントの Evernote を取り込む）。 */
  function notesImportRows() {
    return KN.noteImport ? [navRow({ title: "ノートを取り込む", onTap: () => KN.noteImport.open() })] : [];
  }

  /* ---------------- ノートブック・タグ ----------------

     一覧の行の四角は、その名前の色（一覧のカード・チップと同じ色）。押すと
     その一つの一枚（`noteLabel`）：名前・色・外す。 */
  let editing = null;   // { kind, name }

  function notesLabelList(kind) {
    const list = names(kind);
    /* 色の四角は残す（`lead: "tile"`）——ここでは色そのものが中身（一覧のカード・チップと同じ色）。 */
    const rows = card(list.map((name) => navRow({
      lead: "tile", ico: KIND[kind].ico, tint: NS().inkOf(kind, name), title: name,
      onTap: () => { editing = { kind, name }; go("noteLabel"); },
    })));
    if (rows) {
      [...rows.querySelectorAll(".set-row")].forEach((r, i) => KN.ui.rowMenu(r, () => KN.screens.notes.labelMenu(kind, list[i])));
      if (kind !== "nb") KN.ui.holdMenu(rows);
    }
    if (kind !== "nb") return [rows];
    /* ノートブックは長押しで並べ替え（ホームの木と同じ並び。docs/notes-unify.md「並び」）・空のノートブックを作る。 */
    if (rows) {
      KN.reorder.attach(rows, {
        item: ".set-row", onStill: KN.ui.openRowMenu,
        onDrop: (from, to) => {
          const was = N().moveBook(list[from], (to < from ? list[to] : list[to + 1]) || null);
          if (was) { render(); repaintNotes(); }
        },
      });
    }
    const add = node(html`
      <div class="set-card">
        <button type="button" class="set-row is-add">
          <span class="set-glyph">${icon("plus")}</span>
          <span class="set-title">ノートブックを追加</span>
        </button>
      </div>
    `);
    add.querySelector("button").addEventListener("click", () => NS().newBook().then((nb) => { if (nb) render(); }));
    return [rows, add];
  }

  const noteLabelTitle = () => (editing ? editing.name : "");
  /** よその口（ノートの冊・タグの長押し）から、その一枚へ。 */
  function editLabel(kind, name) { editing = { kind, name }; go("noteLabel"); }

  function noteLabelRows() {
    /* 外したあと・ほかで最後のノートから外れたあとは、何も出しません。 */
    if (!editing || !names(editing.kind).includes(editing.name)) return [];
    const { kind, name } = editing;

    const field = node(html`
      <div class="set-card is-pad">
        <label class="field">
          <span class="field-label">名前</span>
          <input class="input js-name" value="${name}" enterkeyhint="done" autocomplete="off" spellcheck="false">
        </label>
      </div>
    `);
    const f = field.querySelector(".js-name");
    /* 改行で決まる（離れれば change が走る）。変換を決める改行は通します。 */
    f.addEventListener("keydown", (e) => {
      if (!KN.util.isEnter(e)) return;
      e.preventDefault();
      f.blur();
    });
    f.addEventListener("change", () => rename(kind, name, f.value, f));

    const colors = node(html`
      <div class="set-card is-pad">
        <div class="accent-row note-colors js-colors" role="radiogroup" aria-label="色"></div>
      </div>
    `);
    paintColors(colors.querySelector(".js-colors"), kind, name);

    return [
      field,
      colors,
      card(dangerRow({ title: `この${KIND[kind].word}を削除`, onTap: () => removeLabel(kind, name) })),
    ];
  }

  /** 名前を付け替える。もうある名前なら、まとめてよいかを一度だけ訊きます
      （まとめたあとは分けられないので）。 */
  function rename(kind, from, raw, f) {
    const to = String(raw || "").trim();
    if (!to || to === from) { f.value = from; return; }
    const merge = names(kind).includes(to);
    const ask = merge
      ? KN.ui.confirm({ title: `「${to}」はすでにあります。統合しますか？`, okLabel: "統合" })
      : Promise.resolve(true);
    ask.then((ok) => {
      if (!ok) { f.value = from; return; }
      N().renameLabel(kind, from, to);
      moveColor(kind, from, merge ? null : to);
      if (editing && editing.kind === kind && editing.name === from) editing.name = to;
      haptic();
      render();
      repaintNotes();
    });
  }

  /** 外す。ノートは消えません（その名前だけを外す）。 */
  function removeLabel(kind, name) {
    KN.ui.confirm({
      title: `「${name}」を削除しますか？`,
      message: "ノートは削除されません。",
      okLabel: "削除", danger: true,
    }).then((ok) => {
      if (!ok) return;
      N().renameLabel(kind, name, "");
      moveColor(kind, name, null);
      editing = null;
      haptic();
      back();
      repaintNotes();
    });
  }

  /* ---------------- 同期（js/notes-sync.js。docs/notes-unify.md「同期」） ----------------
     既定は切り。入れた端末だけ合わせる。合わせている最中は、取る・送るの数だけを値に（`onStep`）。
     Dropbox につないでいなければ、つなぐ紙へ。 */
  /** ノートの同期の行（「同期」の一枚に、同期の部屋と並べる）。 */
  function syncRowList() {
    const Y = KN.notesSync;
    if (!Y || !KN.dropbox) return [];
    const s = Y.status();
    /* 行は Dropbox の一枚の「ノート」（道は一つ）。つなぐ前は、その一枚がつなぐ三行だけ。 */
    if (!KN.dropbox.status().connected) return [];
    const when = (iso) => {
      const d = new Date(iso);
      return isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
    };
    const rest = (t) => (t.error ? "同期できません" : t.miss ? `${t.miss}件未受信` : t.at ? when(t.at) : "");
    const valueOf = (p) => (p ? `${p.kind === "pull" ? "受信中" : "送信中"} ${p.done}／${p.all}` : rest(Y.status()));
    const now = s.on && !s.halt ? pickRow({
      title: "今すぐ同期", value: valueOf(s.step),
      onTap: () => { haptic(); Y.now().then(render, render); },
    }) : null;
    if (now && Y.onStep) {
      const val = now.querySelector(".set-val");
      const off = Y.onStep((p) => {
        if (!now.isConnected) { off(); return; }
        val.textContent = valueOf(p);
      });
    }
    return [
      switchRow({ title: "ノートの同期", on: s.on, onTap: (v) => { Y.setOn(v).then(render, render); render(); } }),
      s.on && s.halt ? pickRow({ title: "同期を再開", value: "停止中", onTap: askRestart }) : null,
      now,
    ].filter(Boolean);
  }

  function askRestart() {
    KN.ui.confirm({
      title: "Dropbox のノートが大量に削除されています",
      message: "この端末のノートを残したまま、Dropbox のノートと統合します。",
      okLabel: "同期を再開",
    }).then((ok) => { if (ok) KN.notesSync.restart().then(render, render); });
  }

  /** 歯車の点（合わせられないまま3日）の中身を、設定の頭に一行。どの席の歯車からも出るので、押すとその場で直す。 */
  function notesSyncAlert() {
    const Y = KN.notesSync;
    const x = Y && Y.stale && Y.stale();
    if (!x) return null;
    return card(navRow({
      ico: "upload", tint: TINT.warn, title: `ノートが${x.days}日間同期されていません`, alert: true,
      onTap: () => {
        if (!KN.dropbox.status().connected) go("dropbox");
        else if (x.halt) askRestart();
        else { haptic(); Y.now().then(render, render); }
      },
    }));
  }

  /* 色の置き場はノートの入れ物（`KN.notes.colors()` = { nb: {名前: 色}, tag: {名前: 色} }。
     同期の labels.json と合わせる）。読めない日だけ、前の置き場 `settings.noteColors` に。
     無い名前は名前から決まった一色（screen-notes.js の colorOf）。 */
  function setColors(kind, fn) {
    if (N() && N().setColors && N().setColors((all) => fn(all[kind]))) return;
    store.update((s) => {
      const raw = s.settings.noteColors;
      const all = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      const m = all[kind] && typeof all[kind] === "object" && !Array.isArray(all[kind]) ? all[kind] : {};
      fn(m);
      all[kind] = m;
      s.settings.noteColors = all;
    });
  }

  /** 付け替えた名前へ色を持っていく（to が null なら捨てるだけ）。まとめた
      ときは、まとめ先の色のまま。 */
  function moveColor(kind, from, to) {
    const all = N() ? N().colors() : store.get().settings.noteColors;
    if (!all || !own(all[kind], from)) return;
    setColors(kind, (m) => {
      if (to && !own(m, to)) m[to] = m[from];
      delete m[from];
    });
  }

  function paintColors(host, kind, name) {
    const now = NS().colorOf(kind, name);
    host.innerHTML = "";
    NS().COLORS.forEach((c, i) => {
      const on = c === now;
      const b = node(html`
        <button type="button" class="accent-dot ${on ? "is-on" : ""}" role="radio"
                aria-checked="${String(on)}" aria-label="${NS().COLOR_NAMES[i]}">
          <span class="accent-swatch" style="background:${NS().ink(c)}"></span>
        </button>
      `);
      b.addEventListener("click", () => {
        if (c === NS().colorOf(kind, name)) return;
        setColors(kind, (m) => { m[name] = c; });
        KN.motion.fire("select", b);
        render();
        repaintNotes();
      });
      host.append(b);
    });
  }

  /* ---------------- 書き出し ----------------

     控え（バックアップ）にはもう noteBook が入っているので、ここは**人が読める
     形**で外へ出すためのもの。二つ：
       - 1件ずつ（zip）… ノートごとの .md。ノートブックはフォルダ。頭に作った日・
         直した日・ノートブック・タグ・★（YAML の front matter）。ほかのメモ
         アプリへ移すとき用。
       - 1つにまとめる（md）… 全部を一つの .md に。読み通すとき用。
     本文は打ったまま（行頭の印はもともと Markdown）。最近削除したノートは
     入れません。並びは一覧と同じ（設定の「並び」）。 */
  function exportBlocked() {
    const st = N() ? N().state() : "off";
    if (st === "on") return false;
    if (st === "loading" || st === "idle") {
      KN.ui.toast("ノートを読み込み中です。少し待ってから、もう一度お試しください");
    } else {
      KN.ui.toast("ノートを読み込めないため、書き出せませんでした", { long: true });
    }
    return true;
  }

  /* 題の木（本文は入れない）。ノートブック → 木の順に一行ずつ、字下げで深さ。
     行の尻に id の尻6字、本文が空なら「□」、頭なら「頭」、取り込みなら元（en/notion）。
     整理の相談に貼るためのもの（docs/notes.md「題の木」）。 */
  function titleTree() {
    const t = N().tree();
    const out = [];
    const line = (n, d) => {
      const tail = [n.id.slice(-6),String(n.body || "").trim() ? "" : "□", t.isHead(n.id) ? "トップページ" : "",
        n.src && n.src.from ? n.src.from : ""].filter(Boolean).join(" ");
      out.push("  ".repeat(d) + (n.title || "（無題）") + " ·" + tail);
    };
    const walk = (ns, d) => ns.forEach((n) => { line(n, d); walk(t.kids(n.id), d + 1); });
    N().notebooks().concat("").forEach((nb) => {
      const h = nb ? t.head(nb) : null;
      const tops = t.tops(nb);
      if (!h && !tops.length) { if (nb) out.push("[" + nb + "]（空）"); return; }
      out.push("[" + (nb || "未分類") + "]");
      if (h) line(h, 1);
      walk(tops, 1);
    });
    return out.join("\n");
  }

  /* 6つに分ける・戻す（docs/notes.md「6つの棚」）。分けるものが無く、戻せる回も無ければ出さない。 */
  function sixRows() {
    const O = KN.noteOrganize;
    if (!ready() || !O || !O.sixPlan) return [];
    const out = [];
    if (O.sixPlan().moved) out.push(navRow({ ico: "book", tint: TINT.cat, title: "6つのノートブックに分類", onTap: () => O.sixPreview(render) }));
    else if (O.oldPlan().books.length) out.push(navRow({ ico: "trash", tint: TINT.cat, title: "使っていないノートブックを整理", onTap: () => O.oldPreview(render) }));
    const at = O.sixRuns()[0];
    if (at) out.push(dangerRow({ title: "6つの分類を元に戻す", onTap: () => O.undo(at, render) }));
    /* 冊なしの問いのノートを thinking へ（docs/thinking.md「考えたことは thinking へ」）。対象が無ければ出さない。 */
    if (O.askPlan().moved.length) out.push(navRow({ ico: "book", tint: TINT.cat, title: "問いのノートを thinking に移動", onTap: () => O.askPreview(render) }));
    const ask = O.askRuns()[0];
    if (ask) out.push(dangerRow({ title: "thinking への移動を元に戻す", onTap: () => O.askUndo(ask, render) }));
    return out;
  }

  function copyTitles() {
    if (exportBlocked()) return;
    KN.util.copy(titleTree(), { show: true }).then((ok) => { if (ok) KN.ui.toast("コピーしました"); });
  }

  function openExport() {
    if (exportBlocked()) return;
    /* 何を書き出すか。一覧のチップと同じく一度に一つ（null はすべて）。 */
    let scope = null;
    const body = node(html`<div class="stack"><div class="field"><span class="field-label">範囲</span><div class="js-scope"></div></div></div>`);
    const paintScope = () => {
      const host = body.querySelector(".js-scope");
      const all = N().list();
      const books = N().notebooks({ used: true });
      const tags = N().tagNames();
      const hasFav = all.some((n) => n.fav);
      host.innerHTML = "";
      if (!hasFav && !books.length && !tags.length) return;
      const on = (k, v) => (k === "all" ? !scope : !!scope && scope.k === k && (k === "fav" || scope.v === v));
      const chip = (k, v, inner, label) => html`
        <button type="button" class="chip js-scope-pick" data-k="${k}" data-v="${v || ""}"
                aria-pressed="${String(on(k, v))}" ${label ? html`aria-label="${label}"` : ""}>${inner}</button>`;
      const dotOf = (kind, name) => html`<span class="chip-dot" style="--cat:${NS().inkOf(kind, name)}"></span>`;
      const row = node(html`
        <div class="chip-row notes-chips" role="group" aria-label="書き出すノート">
          ${chip("all", "", "すべて")}
          ${hasFav ? chip("fav", "", icon("star"), "スター付き") : ""}
          ${books.map((b) => chip("nb", b, html`<span class="nb-ico" style="--cat:${NS().inkOf("nb", b)}">${icon("book")}</span><span>${b}</span>`))}
          ${tags.map((t) => chip("tag", t, html`${dotOf("tag", t)}<span>${t}</span>`))}
        </div>
      `);
      row.addEventListener("click", (e) => {
        const b = e.target.closest(".js-scope-pick");
        if (!b) return;
        const k = b.dataset.k;
        scope = k === "all" ? null : { k, v: b.dataset.v };
        KN.motion.fire("select");
        const x = row.scrollLeft;
        paintScope();
        const again = host.querySelector(".chip-row");
        if (again) again.scrollLeft = x;
      });
      host.append(row);
    };
    paintScope();

    const foot = node(html`
      <div class="stack gap-2">
        <button class="btn btn-soft js-pdf">${icon("paper")}印刷・PDF</button>
        <div class="btn-row">
          <button class="btn btn-soft js-one grow">${icon("book")}1つにまとめる</button>
          <button class="btn btn-primary js-zip grow">${icon("download")}1件ずつ（zip）</button>
        </div>
      </div>
    `);
    KN.ui.sheet({ title: "ノートを書き出す", content: body, footer: foot });

    /* zip に詰める画像は、紙を開いたときに読んでおきます（押した流れで await しない）。 */
    let pics = null;
    const I = KN.noteImg;
    const ids = I ? N().list().flatMap((n) => I.idsIn(n.body)) : [];
    if (!ids.length) pics = new Map();
    else I.readMany(ids).then((m) => { pics = m; }, () => { pics = new Map(); });
    /* ファイル（PDF）も同じく。zip の `files/<id>` へ。 */
    let docs = null;
    const D = KN.noteFile;
    const fids = D ? N().list().flatMap((n) => D.idsIn(n.body)) : [];
    if (!fids.length) docs = new Map();
    else D.readMany(fids).then((m) => { docs = m; }, () => { docs = new Map(); });

    /* 押した流れの中で組んで渡します（共有シートの前で await しない）。 */
    const run = (fmt) => {
      if (exportBlocked()) return;
      const list = notesIn(scope);
      if (!list.length) { KN.ui.toast("書き出すノートがありません"); return; }
      if (fmt === "zip" && !docs) { KN.ui.toast("ファイルを読み込み中です。少し待ってから、もう一度お試しください"); return; }
      if (fmt !== "md" && !pics) { KN.ui.toast("画像を読み込み中です。少し待ってから、もう一度お試しください"); return; }
      if (fmt === "pdf") { printNotes(list, pics); return; }
      const name = fileName(scope, fmt === "zip" ? "zip" : "md");
      if (fmt === "zip") hand(name, zipNotes(list, pics, docs, !scope), "application/zip");
      else hand(name, new Blob([oneFile(list)], { type: "text/markdown;charset=utf-8" }), "text/markdown");
    };
    foot.querySelector(".js-zip").addEventListener("click", () => run("zip"));
    foot.querySelector(".js-one").addEventListener("click", () => run("md"));
    foot.querySelector(".js-pdf").addEventListener("click", () => run("pdf"));
  }

  /** 書き出すノート（消していないもの）。並びは木の順（ノートブックの並び → 一番上から深さ順。
      docs/notes-unify.md「並び」）。 */
  function notesIn(scope) {
    const all = N().inOrder(N().list());
    if (!scope) return all;
    if (scope.k === "fav") return all.filter((n) => n.fav);
    if (scope.k === "nb") return all.filter((n) => n.notebook === scope.v);
    return all.filter((n) => n.tags.includes(scope.v));
  }

  const pad = (n) => String(n).padStart(2, "0");

  /** ファイル名に使えない字を除いた名前（長すぎるものは詰める）。 */
  function safeName(s) {
    const x = Array.from(String(s || "")
      .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "_")
      .replace(/\s+/g, " ")
      .trim()).slice(0, 60).join("")
      .replace(/^\.+/, "")
      .replace(/[. ]+$/, "");
    return x || "無題";
  }

  function fileName(scope, ext) {
    const d = new Date();
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    const what = !scope ? "" : scope.k === "fav" ? "-star" : `-${safeName(scope.v)}`;
    return `kurashi-notes${what}-${stamp}.${ext}`;
  }

  /** 「2026-10-01T09:05:00+09:00」（その端末の時刻と、ずれ）。 */
  function localIso(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const off = -d.getTimezoneOffset();
    const a = Math.abs(off);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
      + `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
      + `${off >= 0 ? "+" : "-"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  }

  /** 一覧のカードと同じ書き方（年月日と時刻、日だけのノートは時刻なし）。 */
  function whenText(n) {
    const d = new Date(n.createdAt);
    if (isNaN(d.getTime())) return "";
    const ymd = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    return n.noTime ? ymd : `${ymd} ${d.getHours()}:${pad(d.getMinutes())}`;
  }

  /* YAML の文字列は JSON の書き方で（そのまま YAML として読める）。 */
  const q = (s) => JSON.stringify(String(s));
  const withEnd = (s) => (!s || s.endsWith("\n") ? s : s + "\n");

  /** 1件ずつのときの、一つの .md。up … 木での親の id（消した・見つからない親は書かない）。
      order … 兄弟の中で何番目か（1から。並びを移った先で保てるように）。 */
  function noteFile(n, up, order) {
    const lines = ["---"];
    lines.push(`created: ${n.noTime ? KN.util.dayKey(n.createdAt) : localIso(n.createdAt)}`);
    lines.push(`updated: ${localIso(n.updatedAt)}`);
    if (n.notebook) lines.push(`notebook: ${q(n.notebook)}`);
    if (n.tags.length) lines.push(`tags: [${n.tags.map(q).join(", ")}]`);
    if (n.fav) lines.push("favorite: true");
    /* 移った先で並び・親を保てるように（notes-unify.md「出口」）。 */
    lines.push(`id: ${q(n.id)}`);
    const parent = up === undefined ? n.parent : up;
    if (parent) lines.push(`parent: ${q(parent)}`);
    if (order) lines.push(`order: ${order}`);
    if (n.head === true) lines.push("head: true");
    lines.push("---");
    const title = String(n.title || "").trim();
    return `${lines.join("\n")}\n\n${title ? `# ${title}\n\n` : ""}${withEnd(n.body)}`;
  }

  /** 1つにまとめるときの .md。ノートの題を一番上の見出しにして、本文の見出しは
      一段ずつ下げます（ノートの切れ目が見出しで分かるように）。 */
  function oneFile(list) {
    return list.map((n) => {
      const head = N().headOf(n) || "無題";
      const meta = [whenText(n), n.notebook, n.tags.map((t) => `#${t}`).join(" ")].filter(Boolean).join(" ・ ");
      const body = n.body.split("\n").map((l) => (/^#{1,5} /.test(l) ? `#${l}` : l)).join("\n").replace(/\n+$/, "");
      return `# ${head}\n\n${meta}\n${body ? `\n${body}\n` : ""}`;
    }).join("\n\n");
  }

  /** pics … 画像。id → { bytes, at }。`images/<id>.jpg` に同梱し、md の参照の行を
      相対の道へ差し替えます。手元に無い画像の行は、打ったまま。
      中のノートは親と同じ名前のフォルダへ（`親.md` と `親/子.md`。Obsidian・Notion の取り込みが
      読む入れ子）。親を書き出さないときも、親の名前のフォルダに入れます（どこにあったかを落とさない）。 */
  function zipNotes(list, pics, docs, whole) {
    const used = new Set(["images", "files"]);
    const dirs = new Set();
    const files = [];
    const put = new Set();
    const imgs = pics || new Map();
    const fs = docs || new Map();
    const putF = new Set();
    const t = N().tree();
    const bases = new Map();
    N().notebooks().forEach((nb) => used.add(safeName(nb).toLowerCase()));
    /* 拡張子の無い道（「仕事/親/子」）。同じ場所の同じ名前は「 (2)」。親から先に決める。 */
    const baseOf = (n) => {
      if (bases.has(n.id)) return bases.get(n.id);
      const up = t.parentOf(n.id);
      const dir = up ? `${baseOf(up)}/` : n.notebook ? `${safeName(n.notebook)}/` : "";
      const b0 = dir + safeName(N().headOf(n));
      let b = b0;
      for (let i = 2; used.has(b.toLowerCase()); i++) b = `${b0} (${i})`;
      used.add(b.toLowerCase());
      bases.set(n.id, b);
      return b;
    };
    list.forEach((n) => {
      const name = `${baseOf(n)}.md`;
      const parts = name.split("/");
      for (let i = 1; i < parts.length; i++) {
        const dir = `${parts.slice(0, i).join("/")}/`;
        if (!dirs.has(dir)) { dirs.add(dir); files.push({ name: dir, text: "", date: n.updatedAt, dir: true }); }
      }
      const up = t.parentOf(n.id);
      const text = noteFile(n, up ? up.id : null, N().orderOf(n.id)).replace(/^!\[\]\(img:([0-9a-f]{16})\)$/gm, (line, id) => {
        if (!imgs.has(id)) return line;
        put.add(id);
        return `![](${"../".repeat(parts.length - 1)}images/${id}.jpg)`;
      }).replace(/^\[([^\[\]\n]*)\]\(file:([0-9a-f]{64}\.[a-z0-9]{1,8})\)$/gm, (line, name, id) => {
        if (!fs.has(id)) return line;
        putF.add(id);
        return `[${name}](${"../".repeat(parts.length - 1)}files/${id})`;
      });
      files.push({ name, text, date: n.updatedAt });
    });
    /* すべてを書き出すときは、空のノートブックもフォルダに（ノートブックの形を落とさない）。 */
    if (whole) {
      N().notebooks().forEach((nb) => {
        const dir = `${safeName(nb)}/`;
        if (!dirs.has(dir)) { dirs.add(dir); files.push({ name: dir, text: "", date: new Date().toISOString(), dir: true }); }
      });
    }
    if (put.size) {
      files.push({ name: "images/", text: "", date: new Date().toISOString(), dir: true });
      put.forEach((id) => files.push({ name: `images/${id}.jpg`, bytes: imgs.get(id).bytes, date: imgs.get(id).at }));
    }
    if (putF.size) {
      files.push({ name: "files/", text: "", date: new Date().toISOString(), dir: true });
      putF.forEach((id) => files.push({ name: `files/${id}`, bytes: fs.get(id).bytes, date: fs.get(id).at }));
    }
    return zip(files);
  }

  /* ---------------- 印刷（PDF に保存） ----------------

     年の本（js/yearbook.js）と同じ手：別の窓は開かず、body の直下に一枚を置き、
     印刷のあいだだけそれ以外を隠します（components.css の「ノートの印刷」）。
     本文は読むときと同じ整え方（note-format.js の render）。題の無いノートは
     見出しを足さない（zip と同じ）。画像は読み終えてから print を呼びます。 */
  function printBody(list, pics) {
    const imgs = pics || new Map();
    const urls = [];
    const box = document.createElement("div");
    list.forEach((n) => {
      const sec = document.createElement("section");
      sec.className = "np-note";
      if (String(n.title || "").trim()) {
        const h = document.createElement("h2");
        h.textContent = n.title.trim();
        sec.append(h);
      }
      const meta = [whenText(n), n.notebook, n.tags.map((t) => `#${t}`).join(" ")].filter(Boolean).join(" ・ ");
      if (meta) {
        const p = document.createElement("p");
        p.className = "np-meta";
        p.textContent = meta;
        sec.append(p);
      }
      const body = document.createElement("div");
      body.className = "np-body";
      KN.noteFormat.render(n.body, body);
      body.querySelectorAll(".nv-box").forEach((b) => b.setAttribute("tabindex", "-1"));
      body.querySelectorAll(".nv-img").forEach((el) => {
        const got = imgs.get(el.dataset.img);
        if (!got) { el.classList.add("is-gone"); el.innerHTML = icon("image"); return; }
        const url = URL.createObjectURL(new Blob([got.bytes], { type: "image/jpeg" }));
        urls.push(url);
        const im = document.createElement("img");
        im.alt = "";
        im.src = url;
        el.append(im);
        el.classList.add("is-on");
      });
      sec.append(body);
      box.append(sec);
    });
    return { box, urls };
  }

  function printNotes(list, pics) {
    const old = document.getElementById("notes-print");
    if (old) old.remove();
    const { box, urls } = printBody(list, pics);
    box.id = "notes-print";
    box.setAttribute("aria-hidden", "true");
    document.body.append(box);
    const root = document.documentElement;
    root.classList.add("is-printing-notes");
    const done = () => {
      root.classList.remove("is-printing-notes");
      box.remove();
      urls.forEach((u) => URL.revokeObjectURL(u));
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    /* 画像が描ける前に紙へ写すと空白になる。読み終える（か、4秒）まで待つ。 */
    const ims = [...box.querySelectorAll("img")];
    if (!ims.length) { window.print(); return; }
    const ready = ims.map((im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()));
    Promise.race([Promise.all(ready), new Promise((r) => setTimeout(r, 4000))]).then(() => window.print());
  }

  /* ---------------- zip（縮めない、そのまま詰める） ----------------

     ライブラリを持ち込まずに済む、いちばん素朴な zip。名前は UTF-8 の印
     （0x0800）付き。日時はノートを直した日時（端末の時刻）。 */
  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function dosTime(iso) {
    let d = new Date(iso);
    if (isNaN(d.getTime())) d = new Date();
    const y = Math.min(2107, Math.max(1980, d.getFullYear()));
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    };
  }
  function zip(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    files.forEach((f) => {
      const name = enc.encode(f.name);
      const data = f.bytes || enc.encode(f.text || "");
      const crc = f.dir ? 0 : crc32(data);
      const { time, date } = dosTime(f.date);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);
      local.setUint16(8, 0, true);
      local.setUint16(10, time, true);
      local.setUint16(12, date, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true);
      local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, data);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true);
      cen.setUint16(12, time, true);
      cen.setUint16(14, date, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, data.length, true);
      cen.setUint32(24, data.length, true);
      cen.setUint16(28, name.length, true);
      cen.setUint32(38, f.dir ? 0x10 : 0, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);
      offset += 30 + name.length + data.length;
    });
    const size = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
  }

  /** 渡す。指で触る端末は共有シート（ファイルへ保存・ほかのアプリへ）、
      それ以外はダウンロード。 */
  function hand(name, blob, type) {
    const coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    let file = null;
    try { file = new File([blob], name, { type }); } catch (err) { file = null; }
    if (coarse && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(() => {});
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60 * 1000);
    KN.ui.toast("ノートを書き出しました");
  }

  Object.assign(S, { notesPageRows, notesExportRows, notesImportRows, notesSyncRowList: syncRowList, notesSyncAlert, notesLabelList, noteLabelTitle, noteLabelRows, editLabel });
  /* 試験が中身を確かめるための口（画面からは使いません）。 */
  KN.notesExport = { notesIn, noteFile, oneFile, zipNotes, printNotes, titleTree };
})();
