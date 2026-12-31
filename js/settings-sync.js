/* =========================================================
   くらしノート — settings screen：同期の部屋（js/sync.js。docs/sync.md 段2）
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const S = KN.settingsParts;
  const { TINT, card, foot, navRow, dangerRow, switchRow, render, copyText, fieldCard } = S;
  const { html, node } = KN.util;

  /** 畳んだ行（まれな手順。more() の行の版）。 */
  function fold(title, ...rows) {
    const d = node(html`<details class="set-more"><summary>${title}</summary></details>`);
    rows.filter(Boolean).forEach((r) => d.appendChild(r));
    return d;
  }

  /* 部屋の URL は資格情報。つなぐまで紙の外（ここ）に持ち、つないだら sync の入れ物へ。どこにも書き出さない。 */
  let roomUrl = "";
  let pairCode = "";
  let joining = false;

  /* 部屋へ書く・部屋から取りこむ棚（js/sync.js の TAKE。既定は切る）。 */
  const SHELVES = ["items", "todos"], NAME = { items: "買うもの", todos: "やること" };
  const ASK = {
    first: (n) => `最初のデータを送信（${n}件）`,
    bulk: (n) => `変更された ${n} 件を送信`,
    many: (n) => `${n} 件の削除を送信`,
    room: (n) => `サーバーから ${n} 件を取り込む`,
    gone: (n) => `サーバーから ${n} 件の削除を取り込む`,
  };
  const TROUBLE = {
    who: "サーバーとの接続が解除されています", old: "アプリのバージョンがサーバーより古くなっています", key: "暗号化キーが Dropbox のものと一致しません",
    stale: "サーバーに送信できていません", far: "サーバーとデータが一致していません", over: "サーバーに別の端末の変更があります", held: "対象の商品がない変更があります",
  };
  const FIX = {
    over: () => KN.ui.confirm({ title: "サーバーから取り込みますか？", message: "", okLabel: "取り込む" })
      .then((ok) => { const st = KN.sync.status(); return ok && KN.sync.takeFrom([...new Set([...st.take, ...st.over])]); }),
    held: () => KN.ui.confirm({ title: "対象の商品がない変更を破棄しますか？", message: "", okLabel: "破棄", danger: true }).then((ok) => ok && KN.sync.drop()),
  };

  function syncValue() {
    const st = KN.sync.status();
    if (!st.joined) return "";
    return st.trouble ? "!" : st.ask ? "確認待ち" : "接続中";
  }

  /* この端末でも編集（写しをやめて、部屋の中身で始める。docs/sync.md 対2）。入れ替える前に、件数と控えの取り方を言って訊く。 */
  const KIND = { "archive.days": "日記", "archive.entries": "積み上げ", todos: "やること", items: "買うもの", products: "商品", stores: "店", categories: "分類" };
  const kindOf = (path) => KIND[path] || (/^diet\./.test(path) ? "からだ" : /^social\./.test(path) ? "人と行事" : "その他");
  const countLine = (c) => [["日記", c.days, "日"], ["やること", c.todos, "件"], ["買うもの", c.items, "件"], ["商品", c.products, "件"], ["店", c.stores, "件"],
    ["積み上げ", c.entries, "件"], ["からだ", c.diet, "件"], ["人と行事", c.social, "件"]].filter((x) => x[1]).map(([w, n, u]) => `${w}${n.toLocaleString("ja-JP")}${u}`).join("・");
  let trying = false;
  async function editHere() {
    if (trying) return;
    trying = true;
    try {
      for (;;) {
        KN.ui.toast("iPhone のデータと照合しています");
        let got = null, err = null;
        try { got = await KN.replica.ready(); } catch (e) { err = e; }
        if (got) {
          const ok = await KN.ui.confirm({
            title: "この端末のデータを入れ替えますか？",
            message: html`<b>iPhone のデータ</b><br>${countLine(got.room)}<br><br>${got.own
              ? html`<b>この端末の以前のデータ</b><br>${countLine(got.own)}<br>入れ替える前に、この端末の自動バックアップに「同期を始める前」として保存します。自動では削除されません。`
              : "この端末に以前のデータはありません。"}`,
            okLabel: "入れ替える",
          });
          if (ok) KN.replica.moveIn();
          return;
        }
        const by = new Map();
        Object.entries(err.far || {}).forEach(([p, n]) => by.set(kindOf(p), (by.get(kindOf(p)) || 0) + n));
        const again = await KN.ui.confirm({
          title: "まだ始められません",
          message: by.size ? html`iPhone と一致しないデータ：${[...by].map(([w, n]) => `${w}${n}件`).join("・")}<br>iPhone でアプリを開き、3分ほど待ってください。` : `${err.message}。`,
          okLabel: "もう一度試す",
        });
        if (!again) return;
      }
    } finally { trying = false; }
  }
  /** 閲覧専用へ戻る。送り切れていれば、訊かずに。 */
  async function viewOnly() {
    if (trying) return;
    trying = true;
    try {
      if (await KN.replica.moveOut()) return;
      const ok = await KN.ui.confirm({ title: "未送信の変更があります", message: "このまま閲覧専用に戻すと、未送信の変更は iPhone に届きません。この端末には残ります。", okLabel: "戻す", danger: true });
      if (ok) await KN.replica.moveOut(true);
    } finally { trying = false; }
  }
  const editRow = (on) => card(switchRow({ title: "この端末でも編集", on, onTap: (v) => (v ? editHere() : viewOnly()).then(render, render) }));

  function syncRows() {
    const sync = KN.sync;
    const st = sync.status();
    if (st.phase === "off") return [foot("この端末では使えません。")];
    if (st.reader || (!st.joined && KN.replica && KN.replica.guest())) return readerRows(st);
    if (!st.joined) {
      return [
        fieldCard({
          label: html`サーバー<wbr>の URL`, value: roomUrl, placeholder: "https://kurashi-sync.….workers.dev",
          onSave: (v) => { roomUrl = v; render(); },
        }),
        card(
          navRow({
            ico: "copy", tint: TINT.sub, title: "合言葉をコピー", act: true,
            onTap: () => sync.setupCode().then((c) => copyText(c, "合言葉")).catch((e) => KN.ui.toast(e.message)),
          }),
          navRow({
            ico: "check", tint: TINT.data, title: "接続", act: true, off: !roomUrl,
            onTap: () => {
              if (!roomUrl) { KN.ui.toast("先にサーバーの URL を入力してください"); return; }
              if (joining) return;
              joining = true;
              sync.setupCode().then((code) => sync.join(roomUrl, code))
                .then(() => { roomUrl = ""; KN.ui.toast("接続しました"); })
                .catch((e) => KN.ui.toast((e && e.message) || "接続できませんでした"))
                .then(() => { joining = false; render(); });
            },
          })
        ),
        foot("コピーした合言葉は、Cloudflare の ROOM_SETUP に設定してください。"),
      ];
    }
    const rows = [];
    if (st.trouble) rows.push(card(navRow({ ico: "download", tint: TINT.warn, title: TROUBLE[st.trouble], alert: true, act: true, onTap: () => FIX[st.trouble] && FIX[st.trouble]().then(render, render) })));
    if (st.ask) {
      const inward = st.ask.kind === "room" || st.ask.kind === "gone";
      rows.push(card(navRow({
        ico: inward ? "download" : "upload", tint: TINT.data, title: ASK[st.ask.kind](st.ask.n), act: true,
        onTap: () => KN.ui.confirm({
          title: st.ask.kind === "first" ? "サーバーに最初のデータを送信しますか？" : inward ? "サーバーから取り込みますか？" : "サーバーに送信しますか？",
          message: st.ask.kind === "first" ? "この端末のデータを、暗号化してサーバーに送信します。" : "",
          okLabel: inward ? "取り込む" : "送信",
        }).then((ok) => { if (ok) sync.go(); }),
      })));
    }
    if (st.seeded || st.copy) rows.push(editRow(st.seeded));
    else if (st.firstDone) rows.push(card(switchRow({
      title: "別の端末での編集を許可", on: st.peer,
      onTap: (v) => Promise.resolve(v || KN.ui.confirm({ title: "別の端末での編集を停止しますか？", message: "先に、別の端末で「この端末でも編集」をオフにしてください。", okLabel: "停止", danger: true }))
        .then((ok) => ok && sync.setPeer(v)).catch((e) => KN.ui.toast(e.message)).then(render, render),
    })));
    if (!st.peer && !st.copy) rows.push(card(...SHELVES.map((n) => switchRow({
      title: `${NAME[n]}をサーバーから取り込む`, on: st.take.includes(n),
      onTap: (v) => Promise.resolve(v || KN.ui.confirm({ title: "サーバーからの取り込みを停止しますか？", message: "まだ取り込んでいないデータは削除されます。", okLabel: "停止", danger: true }))
        .then((ok) => ok && sync.takeFrom(v ? [...st.take, n] : st.take.filter((x) => x !== n))).then(render, render),
    }))));
    const last = st.checks[st.checks.length - 1];
    const far = st.checks.filter((c) => c.miss || c.extra || c.body === false).length;
    rows.push(foot([
      st.out ? `送信待ち ${st.out}件` : "",
      st.checks.length ? `照合した日数 ${st.checks.length}日・不一致 ${far}日` : "",
      last ? `前回の照合 ${last.day}` : "",
    ].filter(Boolean).join("　") || "送信待ちのデータはありません。"));
    rows.push(fold("別の端末を接続", card(navRow({
      ico: "copy", tint: TINT.sub, title: "合言葉をコピー", act: true,
      onTap: () => sync.pair().then((c) => copyText(c, "合言葉")).catch((e) => KN.ui.toast(e.message)),
    }))));
    rows.push(card(dangerRow({
      ico: "trash", title: "この端末の接続を解除",
      onTap: () => KN.ui.confirm({ title: "この端末の接続を解除しますか？", message: "", okLabel: "解除", danger: true })
        .then((ok) => { if (ok) sync.leave().then(render); }),
    })));
    return rows;
  }

  /* 写しの端末：部屋につないで、写しを部屋から読む・買うもの／やることは部屋へ書く。既定は切ったまま。 */
  function readerRows(st) {
    const sync = KN.sync, rep = KN.replica;
    if (!st.joined) {
      return [
        fieldCard({ label: html`サーバー<wbr>の URL`, value: roomUrl, placeholder: "https://kurashi-sync.….workers.dev", onSave: (v) => { roomUrl = v; render(); } }),
        fieldCard({ label: "合言葉", value: pairCode, placeholder: "iPhone の「別の端末を接続」で作成", onSave: (v) => { pairCode = v; render(); } }),
        card(navRow({
          ico: "check", tint: TINT.data, title: "接続", act: true, off: !roomUrl || !pairCode,
          onTap: () => {
            if (!roomUrl || !pairCode || joining) return;
            joining = true;
            sync.join(roomUrl, pairCode)
              .then(() => { roomUrl = ""; pairCode = ""; KN.ui.toast("接続しました"); })
              .catch((e) => KN.ui.toast((e && e.message) || "接続できませんでした"))
              .then(() => { joining = false; render(); });
          },
        })),
      ];
    }
    const rows = [];
    if (st.trouble) rows.push(card(navRow({ ico: "download", tint: TINT.warn, title: TROUBLE[st.trouble], alert: true, act: true, onTap: () => FIX[st.trouble] && FIX[st.trouble]().then(render, render) })));
    if (rep) rows.push(editRow(false));
    if (rep) rows.push(card(switchRow({ title: "サーバーから読み込む", on: rep.from().want, onTap: (v) => rep.setFrom(v).then(render, render) })));
    const ws = SHELVES.filter((n) => st.writable.includes(n) || st.write.includes(n));
    if (rep && rep.from().want && ws.length) {
      rows.push(card(...ws.map((n) => switchRow({
        title: `${NAME[n]}をサーバーに書き込む`, on: st.write.includes(n),
        onTap: (v) => sync.writeTo(v ? [...st.write, n] : st.write.filter((x) => x !== n)).then((ok) => { if (!ok) KN.ui.toast("今はオフにできません"); }).then(render, render),
      }))));
    }
    rows.push(card(dangerRow({
      ico: "trash", title: "この端末の接続を解除",
      /* 部屋から切られて届かない直し（くり返しの済み・消す）が残れば、捨てるかを訊く（js/sync.js の writeTo の drop）。 */
      onTap: () => KN.ui.confirm({ title: "この端末の接続を解除しますか？", message: "", okLabel: "解除", danger: true })
        .then((ok) => ok && sync.leave().then((r) => (r || !sync.status().trouble ? r
          : KN.ui.confirm({ title: "未送信の変更を破棄して解除しますか？", message: "", okLabel: "破棄して解除", danger: true }).then((y) => y && sync.leave(true))))
          .then((r) => (r ? rep && rep.setFrom(false) : KN.ui.toast("今は解除できません"))))
        .then(render, render),
    })));
    return rows;
  }

  /** 根っこの頭の一行（困ったとき・送るのを待っているときだけ）。 */
  function syncAlert() {
    if (!KN.sync) return null;
    const st = KN.sync.status();
    const why = st.trouble ? TROUBLE[st.trouble] : st.ask && st.ask.kind !== "first" ? ASK[st.ask.kind](st.ask.n) : "";
    if (!why) return null;
    return card(navRow({ ico: "upload", tint: TINT.warn, title: why, alert: true, onTap: () => S.go("sync") }));
  }

  Object.assign(S, { syncRows, syncValue, syncAlert });
  /* 同期の様子は store の外で動くので、設定が出ているときだけ組み直す。 */
  if (KN.sync) KN.sync.onChange(() => { if (KN.app.activeScreen && KN.app.activeScreen() === "settings") render(); });
})();
