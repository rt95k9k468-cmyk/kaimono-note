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
    first: (n) => `最初の中身を置く（${n}件）`,
    bulk: (n) => `入れ替わった ${n} 件を送る`,
    many: (n) => `消した ${n} 件を送る`,
    room: (n) => `部屋から ${n} 件を取りこむ`,
  };
  const TROUBLE = {
    who: "部屋から切られています", old: "アプリが部屋より古い版です", key: "鍵が Dropbox と合いません",
    stale: "部屋へ送れていません", far: "部屋とずれています", over: "部屋にほかの端末の直し", held: "品物の無い直し",
  };
  const FIX = {
    over: () => KN.ui.confirm({ title: "部屋から取りこむ", message: "", okLabel: "取りこむ" })
      .then((ok) => { const st = KN.sync.status(); return ok && KN.sync.takeFrom([...new Set([...st.take, ...st.over])]); }),
    held: () => KN.ui.confirm({ title: "品物の無い直しを捨てる", message: "", okLabel: "捨てる", danger: true }).then((ok) => ok && KN.sync.drop()),
  };

  function syncValue() {
    const st = KN.sync.status();
    if (!st.joined) return "";
    return st.trouble ? "!" : st.ask ? "待っています" : "つないであります";
  }

  function syncRows() {
    const sync = KN.sync;
    const st = sync.status();
    if (st.phase === "off") return [foot("この端末では使えません。")];
    if (st.reader) return readerRows(st);
    if (!st.joined) {
      return [
        fieldCard({
          label: html`部屋の<wbr>URL`, value: roomUrl, placeholder: "https://kurashi-sync.….workers.dev",
          onSave: (v) => { roomUrl = v; render(); },
        }),
        card(
          navRow({
            ico: "copy", tint: TINT.sub, title: "合言葉をコピー", act: true,
            onTap: () => sync.setupCode().then((c) => copyText(c, "合言葉")).catch((e) => KN.ui.toast(e.message)),
          }),
          navRow({
            ico: "check", tint: TINT.data, title: "つなぐ", act: true, off: !roomUrl,
            onTap: () => {
              if (!roomUrl) { KN.ui.toast("先に部屋のURLを"); return; }
              if (joining) return;
              joining = true;
              sync.setupCode().then((code) => sync.join(roomUrl, code))
                .then(() => { roomUrl = ""; KN.ui.toast("つなぎました"); })
                .catch((e) => KN.ui.toast((e && e.message) || "つなげませんでした"))
                .then(() => { joining = false; render(); });
            },
          })
        ),
        foot("合言葉は Cloudflare の ROOM_SETUP へ。"),
      ];
    }
    const rows = [];
    if (st.trouble) rows.push(card(navRow({ ico: "download", tint: TINT.warn, title: TROUBLE[st.trouble], alert: true, act: true, onTap: () => FIX[st.trouble] && FIX[st.trouble]().then(render, render) })));
    if (st.ask) {
      rows.push(card(navRow({
        ico: st.ask.kind === "room" ? "download" : "upload", tint: TINT.data, title: ASK[st.ask.kind](st.ask.n), act: true,
        onTap: () => KN.ui.confirm({
          title: st.ask.kind === "first" ? "部屋に最初の中身を置く" : st.ask.kind === "room" ? "部屋から取りこむ" : "部屋へ送る",
          message: st.ask.kind === "first" ? "この端末の記録を、鍵をかけて部屋へ送ります。" : "",
          okLabel: st.ask.kind === "room" ? "取りこむ" : "送る",
        }).then((ok) => { if (ok) sync.go(); }),
      })));
    }
    rows.push(card(...SHELVES.map((n) => switchRow({
      title: `${NAME[n]}を部屋から取りこむ`, on: st.take.includes(n),
      onTap: (v) => Promise.resolve(v || KN.ui.confirm({ title: "部屋から取りこまない", message: "取りこんでいない分は消えます。", okLabel: "取りこまない", danger: true }))
        .then((ok) => ok && sync.takeFrom(v ? [...st.take, n] : st.take.filter((x) => x !== n))).then(render, render),
    }))));
    const last = st.checks[st.checks.length - 1];
    const far = st.checks.filter((c) => c.miss || c.extra || c.body === false).length;
    rows.push(foot([
      st.out ? `送り待ち ${st.out}件` : "",
      st.checks.length ? `照らした日 ${st.checks.length}日・ずれ ${far}日` : "",
      last ? `最後に照らした日 ${last.day}` : "",
    ].filter(Boolean).join("　") || "送り待ちはありません。"));
    rows.push(fold("二台めをつなぐ", card(navRow({
      ico: "copy", tint: TINT.sub, title: "合言葉を出す", act: true,
      onTap: () => sync.pair().then((c) => copyText(c, "合言葉")).catch((e) => KN.ui.toast(e.message)),
    }))));
    rows.push(card(dangerRow({
      ico: "trash", title: "この端末を切る",
      onTap: () => KN.ui.confirm({ title: "この端末を切る", message: "", okLabel: "切る", danger: true })
        .then((ok) => { if (ok) sync.leave().then(render); }),
    })));
    return rows;
  }

  /* 写しの端末：部屋につないで、写しを部屋から読む・買うもの／やることは部屋へ書く。既定は切ったまま。 */
  function readerRows(st) {
    const sync = KN.sync, rep = KN.replica;
    if (!st.joined) {
      return [
        fieldCard({ label: html`部屋の<wbr>URL`, value: roomUrl, placeholder: "https://kurashi-sync.….workers.dev", onSave: (v) => { roomUrl = v; render(); } }),
        fieldCard({ label: "合言葉", value: pairCode, placeholder: "iPhone の「二台めをつなぐ」", onSave: (v) => { pairCode = v; render(); } }),
        card(navRow({
          ico: "check", tint: TINT.data, title: "つなぐ", act: true, off: !roomUrl || !pairCode,
          onTap: () => {
            if (!roomUrl || !pairCode || joining) return;
            joining = true;
            sync.join(roomUrl, pairCode)
              .then(() => { roomUrl = ""; pairCode = ""; KN.ui.toast("つなぎました"); })
              .catch((e) => KN.ui.toast((e && e.message) || "つなげませんでした"))
              .then(() => { joining = false; render(); });
          },
        })),
      ];
    }
    const rows = [];
    if (st.trouble) rows.push(card(navRow({ ico: "download", tint: TINT.warn, title: TROUBLE[st.trouble], alert: true, act: true, onTap: () => FIX[st.trouble] && FIX[st.trouble]().then(render, render) })));
    if (rep) rows.push(card(switchRow({ title: "部屋から読む", on: rep.from().want, onTap: (v) => rep.setFrom(v).then(render, render) })));
    const ws = SHELVES.filter((n) => st.writable.includes(n) || st.write.includes(n));
    if (rep && rep.from().want && ws.length) {
      rows.push(card(...ws.map((n) => switchRow({
        title: `${NAME[n]}を部屋へ書く`, on: st.write.includes(n),
        onTap: (v) => sync.writeTo(v ? [...st.write, n] : st.write.filter((x) => x !== n)).then((ok) => { if (!ok) KN.ui.toast("いまは切れません"); }).then(render, render),
      }))));
    }
    rows.push(card(dangerRow({
      ico: "trash", title: "この端末を切る",
      /* 部屋から切られて届かない直し（くり返しの済み・消す）が残れば、捨てるかを訊く（js/sync.js の writeTo の drop）。 */
      onTap: () => KN.ui.confirm({ title: "この端末を切る", message: "", okLabel: "切る", danger: true })
        .then((ok) => ok && sync.leave().then((r) => (r || !sync.status().trouble ? r
          : KN.ui.confirm({ title: "届いていない直しを捨てて切る", message: "", okLabel: "捨てて切る", danger: true }).then((y) => y && sync.leave(true))))
          .then((r) => (r ? rep && rep.setFrom(false) : KN.ui.toast("いまは切れません"))))
        .then(render, render),
    })));
    return rows;
  }
  /** 写しの端末の Dropbox の紙に置く、畳んだ入口。 */
  function syncReaderEntry() {
    if (!KN.sync || !KN.sync.status().reader) return null;
    return fold("同期の部屋", card(navRow({ title: "同期の部屋", value: KN.sync.status().joined ? "つないであります" : "", onTap: () => S.go("sync") })));
  }

  /** 根っこの頭の一行（困ったとき・送るのを待っているときだけ）。 */
  function syncAlert() {
    if (!KN.sync) return null;
    const st = KN.sync.status();
    const why = st.trouble ? TROUBLE[st.trouble] : st.ask && st.ask.kind !== "first" ? ASK[st.ask.kind](st.ask.n) : "";
    if (!why) return null;
    return card(navRow({ ico: "upload", tint: TINT.warn, title: why, alert: true, onTap: () => S.go("sync") }));
  }

  Object.assign(S, { syncRows, syncValue, syncAlert, syncReaderEntry });
  /* 同期の様子は store の外で動くので、設定が出ているときだけ組み直す。 */
  if (KN.sync) KN.sync.onChange(() => { if (KN.app.activeScreen && KN.app.activeScreen() === "settings") render(); });
})();
