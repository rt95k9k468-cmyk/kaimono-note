/* =========================================================
   くらしノート — settings screen：バックアップ（保存・確かめる・復元・Dropbox・使用量・日記の取り込み）
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。分け方は
   docs/settings.md の「ファイルの分け方」。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon, formatDate } = KN.util;
  const store = KN.store;
  const S = KN.settingsParts;
  const { go, TINT, card, head, foot, navRow, dangerRow, switchRow, render, fieldCard } = S;

  /* ---------------- data ---------------- */

  /* 前は「◯商品・◯店舗をJSONで書き出します」で、やること・daily・
     ダイエットも入っていることが伝わりませんでした。 */
  function exportSub() {
    const last = KN.backup.lastExportAt();
    if (!last) return "";
    return `前回の書き出し：${snapStamp(last)}`;
  }

  /** 記録の数を一行で。控えの一覧・復元の確認・書き出しの確かめで使います。 */
  function countText(c) {
    return `商品 ${c.products}・やること ${c.todos}・daily ${c.days}日・積み上げ ${c.entries}・からだ ${c.diet}`;
  }

  /* 記録の点検（R28、js/audit.js）。数えるだけで、記録は変えません。
     ファイルは reconcile() を通す前の中身を見ます——読み込むときに直るもの
     （持ち主の無い品物を外す、など）も「このファイルの食い違い」なので。
     古い形（v1）は形が違うので数えません。 */
  function auditOfText(text) {
    if (!KN.audit) return null;
    try {
      const raw = JSON.parse(text);
      return raw && raw.schema >= 2 ? KN.audit.check(raw) : null;
    } catch (err) { return null; }
  }
  function auditText(a) {
    if (!a || !a.total) return "";
    const parts = KN.audit.LABELS.filter(([k]) => a[k]).map(([k, label]) => `${label} ${a[k]}`);
    return `このファイルには食い違いが${a.total}件あります（${parts.join("・")}）。`;
  }

  /** 字数を「約◯万字」で。小さいときは、細かく言わない。 */
  function charText(n) {
    if (n < 10000) return "1万字未満";
    return `約${(n / 10000).toFixed(n < 100000 ? 1 : 0)}万字`;
  }

  /* 戻せない操作の前の控え。**取れなかったら、進む前に知らせます。**
     確認の文は「直前の状態は自動バックアップに残る」と約束しているので、
     残らなかったのに黙って進むと、その約束が嘘になります。"same"（同じ
     中身がもう控えにある）と "empty"（守るものが無い）は、取れたのと同じ。 */
  async function keepBefore(reason) {
    if ((await KN.backup.take(reason)) !== "failed") return true;
    return KN.ui.confirm({
      title: "バックアップを取れませんでした",
      message: "空き容量が足りず、いまの状態を自動バックアップに残せませんでした。このまま進むと、元に戻せません。先に「バックアップを保存」でファイルに書き出すことをおすすめします。",
      okLabel: "それでも進む", cancelLabel: "やめる", danger: true,
    });
  }

  /** Several snapshots can land on one day (削除前, 復元前…), so the clock
      time is what actually tells them apart when recovering from a slip. */
  /** 控えの一覧の一行：左の列にその日（同じ日は一度だけ）、まん中に時刻。was … 上の行の日。 */
  function copyRow(at, day, was, note, sub) {
    const d = at ? new Date(at) : KN.util.dayDate(day), key = KN.util.dayKey(d);
    const hm = at ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "";
    const year = d.getFullYear() === new Date().getFullYear() ? "" : `${d.getFullYear()}年`;
    const row = node(html`
      <button class="row" aria-label="${at ? snapStamp(at) : formatDate(day)}">
        <span class="row-main">
          <span class="row-title">${year}${hm ? html`<span class="mono-num">${hm}</span>` : "一日分"}${note ? ` ${note}` : ""}</span>
          ${sub ? html`<span class="row-sub">${sub}</span>` : ""}
        </span>
        <span class="row-chevron">${icon("chevron")}</span>
      </button>
    `);
    row.prepend(key === was ? node(html`<span class="sc-dblock"></span>`) : KN.socialFace.dblock(key, KN.util.todayKey()));
    row.dataset.day = key;
    return row;
  }
  const lastDay = (rows) => (rows.lastElementChild ? rows.lastElementChild.dataset.day : "");

  function snapStamp(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${formatDate(iso)} ${hh}:${mm}`;
  }

  /** Pick one of the app's own rolling snapshots and roll back to it. */
  function openSnapshots() {
    const snaps = KN.backup.list();
    if (!snaps.length) {
      KN.ui.toast("まだバックアップがありません");
      return;
    }

    const body = node(html`
      <div class="stack">
        <p class="set-foot is-flush">この端末の中だけにあります。</p>
        <div class="rows js-snaps"></div>
      </div>
    `);

    let sheetHandle = null;
    const rows = body.querySelector(".js-snaps");
    snaps.forEach((s) => {
      // 2026年9月26日より前に取った控えは、買うものの数しか持っていません。
      /* out：日記の保存場所を読めない日の控えで、外した日の本文が入っていない
         （docs/storage.md の案B の4）。件数は言いません。 */
      const sub = (s.summary.todos == null
        ? `${s.summary.products}商品・${s.summary.stores}店舗・リスト${s.summary.items}件`
        : countText(s.summary)) + (s.out ? "・本文の無い日あり" : "");
      const row = copyRow(s.at, "", lastDay(rows), s.reason, sub);
      row.addEventListener("click", async () => {
        /* ノートの入った控え（B3。docs/storage.md）は、ノートを置き換えずに合わせる。 */
        const ok = await KN.ui.confirm({
          title: "この時点に戻しますか？",
          message: `いまのデータは置き換わります${s.nb != null ? "（ノートは消さずに合わせます）" : ""}。戻す直前の状態もバックアップに残すので、やり直せます。`,
          okLabel: "戻す",
          danger: true,
        });
        if (!ok) return;
        try {
          let res = null;
          try {
            res = await KN.backup.restore(s.at);
          } catch (err) {
            if (err.code !== "keep-failed") throw err;
            // 戻す前の控えが取れなかった。黙って戻すと、いまの状態へは戻れない。
            const go = await KN.ui.confirm({
              title: "バックアップを取れませんでした",
              message: "空き容量が足りず、戻す前の状態をバックアップに残せませんでした。このまま戻すと、いまの状態へはやり直せません。",
              okLabel: "それでも戻す", cancelLabel: "やめる", danger: true,
            });
            if (!go) return;
            res = await KN.backup.restore(s.at, { force: true });
          }
          KN.ui.toast(`${snapStamp(s.at)} の状態に戻しました${res && res.notes === "failed" ? "（ノートは合わせられませんでした）" : ""}`);
          if (sheetHandle) sheetHandle.close();
        } catch (err) {
          console.error(err);
          /* 部品の形の控え（案C）で、部品が欠けた・印が合わない。記録は変えていない。 */
          KN.ui.toast(err && /^part-/.test(err.code || "") ? "このバックアップは欠けていて戻せません" : "戻せませんでした");
        }
      });
      rows.append(row);
    });

    sheetHandle = KN.ui.sheet({ title: "自動バックアップ", content: body });
  }

  /* ---------------- さっき消したもの（roadmap-seamless の N13 の X18 (c)。store の keepGone） ----------------

     本人が消した一件を、最後の5件・15分。押すと同じ場所へ戻す。daily は中身を出さない（鍵の外なので）。 */
  const GONE_NAMES = {
    "todos": "やること", "diet.weights": "体重", "diet.meals": "食事", "diet.drinks": "お酒",
    "diet.urges": "衝動", "diet.health": "運動", "archive.entries": "daily",
  };
  function goneTitle(g) {
    if (g.path === "todos" && g.item.title) return String(g.item.title);
    const day = typeof g.item.day === "string" ? KN.util.formatDay(g.item.day) : "";
    return GONE_NAMES[g.path] + (day ? `・${day}` : "");
  }
  function openGone() {
    const body = node(html`<div class="rows js-gone"></div>`);
    let h = null;
    store.goneList().forEach((g) => {
      const d = new Date(g.t);
      const row = node(html`
        <button class="row">
          <span class="row-t">${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}</span>
          <span class="row-main"><span class="row-title">${goneTitle(g)}</span></span>
          <span class="row-chevron">${icon("undo")}</span>
        </button>
      `);
      row.addEventListener("click", () => {
        store.putBackGone(g);
        row.remove();
        KN.ui.toast("戻しました");
        if (!body.childElementCount && h) h.close();
      });
      body.append(row);
    });
    if (!body.childElementCount) { KN.ui.toast("ありません"); return; }
    h = KN.ui.sheet({ title: "さっき消したもの", content: body });
  }

  /* ---------------- 記録を点検する（R28、js/audit.js） ----------------

     いまの記録の食い違いを数えて見せるだけ。直す手は置きません——直すのは
     記録の作り替えなので、別の段で、先に利用者へ話してから（CLAUDE.md）。 */
  function openAudit() {
    const a = KN.audit.check(store.get());
    const body = node(html`
      <div class="stack gap-3">
        <p class="sheet-text">${a.total
          ? `食い違いが${a.total}件ありました。`
          : "食い違いは見つかりませんでした"}</p>
        <table class="verify-table js-audit">
          ${KN.audit.LABELS.map(([k, label]) => html`<tr><td>${label}</td><td>${String(a[k])}</td></tr>`)}
        </table>
        <p class="sheet-text">記録は変えていません。</p>
      </div>
    `);
    KN.ui.sheet({ title: "記録の点検", content: body, guard: false, as: "dialog" });
  }

  /* ---------------- 日記の抜けを探す（日付だけ・記録は変えない） ----------------
     取り込み道具は、日付の見出しの書き方がその日だけ違うと、その日を切り出せず、元の並びで直前の日に
     繋ぐ（pickBest が厳しい書式を選ぶので、一割までは黙って起きる。元が新しい順なら後の日の側に）。
     その跡＝本文の行頭に、前後の書いた日のあいだの日付（年・和暦・年なし）があり、その日が空。
     ほかに、本文を外した行で写しに本文が無い日と、書いた期間で本文の無い日（続く日は一行に）。
     本文は見せない・数は言わない（daily は数えない）。 */
  const GAP_END = "(?=$|[\\sT（(［[]|[日月火水木金土]曜)";
  const GAP_HEADS = [
    [new RegExp(`^(\\d{4})\\s*[年/.\\-]\\s*(\\d{1,2})\\s*[月/.\\-]\\s*(\\d{1,2})\\s*日?${GAP_END}`), (m) => [+m[1], +m[2], +m[3]]],
    [new RegExp(`^(令和|平成)\\s*(\\d{1,2}|元)\\s*年\\s*(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日${GAP_END}`),
      (m) => [(m[1] === "令和" ? 2018 : 1988) + (m[2] === "元" ? 1 : +m[2]), +m[3], +m[4]]],
    [new RegExp(`^(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日${GAP_END}`), (m) => [0, +m[1], +m[2]]],
  ];
  function diaryGaps(days, isOut) {
    const has = (d) => !!(d && String(d.memo || "").trim());
    const by = new Map(days.map((d) => [d.date, d]));
    const written = [...new Set(days.filter(has).map((d) => d.date))].sort();
    const p2 = (n) => String(n).padStart(2, "0");
    const key = (t) => `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
    const at = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };
    const real = (y, m, d) => { const t = new Date(y, m - 1, d, 12); return t.getMonth() === m - 1 && t.getDate() === d ? key(t) : null; };
    /* 年の無い見出しは、その行の日にいちばん近い年。 */
    const dateOf = (line, day) => {
      for (const [re, ymd] of GAP_HEADS) {
        const m = re.exec(line);
        if (!m) continue;
        const [y, mo, d] = ymd(m);
        if (y) return real(y, mo, d);
        const y0 = +day.slice(0, 4);
        return [y0 - 1, y0, y0 + 1].map((yy) => real(yy, mo, d)).filter(Boolean)
          .sort((a, b) => Math.abs(at(a) - at(day)) - Math.abs(at(b) - at(day)))[0] || null;
      }
      return null;
    };
    const seen = new Map();
    written.forEach((day, i) => {
      const prev = written[i - 1] || "0000", next = written[i + 1] || "9999";
      String(by.get(day).memo).split("\n").forEach((line) => {
        const k = dateOf(line.normalize("NFKC").trim(), day);
        if (k && k !== day && k > prev && k < next && !seen.has(k) && !isOut(by.get(k))) seen.set(k, { day: k, in: day });
      });
    });
    days.forEach((d) => { if (isOut(d) && !seen.has(d.date)) seen.set(d.date, { day: d.date, out: true }); });
    /* 書いた期間で本文の無い日。続く日は一行（day 〜 to）。 */
    const done = new Set(written);
    let run = null;
    if (written.length) {
      for (let t = at(written[0]); key(t) <= written[written.length - 1]; t.setDate(t.getDate() + 1)) {
        const k = key(t);
        if (done.has(k) || seen.has(k)) { run = null; continue; }
        if (run) run.to = k;
        else { run = { day: k, empty: true }; seen.set(k, run); }
      }
    }
    return [...seen.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
  }
  /* 一日ずつの行（続く日もほどく）。「書く」でその日の log の紙を上に重ねる（daily へ移らない）。
     本文が入った日は行ごと消える。写しに無い日は書かせない（openLogSheet も本文の欄を出さない）。 */
  function openDiaryGaps() {
    if (KN.lock && KN.lock.hides("diary")) { KN.lock.ask(); return; }
    if (KN.diaryIdb && KN.diaryIdb.body() !== "ok") { KN.ui.toast("日記の写しを読めていません"); return; }
    const list = diaryGaps(store.get().archive.days || [], store.memoOut);
    if (!list.length) { KN.ui.toast("見つかりませんでした"); return; }
    const p2 = (n) => String(n).padStart(2, "0");
    const rows = [];
    list.forEach((g) => {
      if (!g.to) { rows.push(g); return; }
      const run = [];
      const [y, m, d] = g.day.split("-").map(Number);
      for (let t = new Date(y, m - 1, d, 12), k = g.day; k <= g.to; t.setDate(t.getDate() + 1), k = `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`) run.push({ day: k, empty: true });
      rows.push(...run.reverse());
    });
    const A = KN.screens && KN.screens.archive;
    const jp = (k) => { const [y, m, d] = k.split("-").map(Number); return `${y}年${m}月${d}日`; };
    /* 月ごとに、一日一行。左の列にその日、行はまだ書いていない罫、右に筆（押す所は行ぜんぶ）。 */
    const body = node(html`<div class="rows js-gaps"></div>`);
    let mo = "";
    rows.forEach((g) => {
      if (g.day.slice(0, 7) !== mo) { mo = g.day.slice(0, 7); body.append(node(html`<h3 class="rows-h">${KN.util.figured(jp(`${mo}-01`).slice(0, -2))}</h3>`)); }
      const can = !g.out && A && A.write, row = node(can ? html`<button type="button" class="row js-write" aria-label="${jp(g.day)}を書く"></button>` : html`<div class="row"></div>`);
      row.append(KN.socialFace.dblock(g.day, "", true), node(html`<span class="row-main row-sub">${g.out ? "写しに無い" : g.in ? `${jp(g.in).slice(5)}の中` : ""}</span>`));
      if (can) row.append(node(html`<span class="row-chevron">${icon("edit")}</span>`));
      row.dataset.day = g.day;
      body.append(row);
    });
    body.addEventListener("click", (e) => {
      const b = e.target.closest(".js-write");
      if (!b) return;
      KN.motion.fire("select");
      A.write(b.dataset.day);
    });
    /* 書いた日は消す（打った先から保存されるので、store の知らせで見る）。 */
    const off = store.subscribe(() => {
      body.querySelectorAll(".row[data-day]").forEach((el) => {
        const d = store.dayLog(el.dataset.day);
        if (d && String(d.memo || "").trim()) el.remove();
      });
      body.querySelectorAll(".rows-h").forEach((el) => { if (!el.nextElementSibling || !el.nextElementSibling.matches(".row")) el.remove(); });
    });
    KN.ui.sheet({ title: "日記の抜け", content: body, guard: false, as: "dialog", onClose: off });
  }

  /* ---------------- バックアップ（「›」の先） ---------------- */

  /* 保存できたかどうかを、**押した瞬間には記録しません。** 前は押した直後に
     「前回の書き出し」を今にして「保存しました」と出していたので、iPhone で
     保存の画面を取り消しても、失敗しても、設定には前回の日付が出て、守られて
     いるつもりになりました。

     指で触る端末で、ファイルを共有シートで渡せるなら、そちらを使います——
     渡し終えたときにだけ果たされ、取り消しは AbortError で分かるので、
     確かめてから記録できます。それ以外は、ダウンロードのあとに一度だけ
     「保存できましたか？」と訊きます。**share はタップの流れの中で呼ぶこと**
     （手前で await すると、端末が「人が押した」と見なさなくなります）。 */
  /* `opts.bare`：本文の無い書き出しと分かって押した（下の confirmBare）。
     `opts.onSaved(at)`：保存できたと分かったあとに（日記を外す。下の exportAndOut）。 */
  async function saveBackup(opts) {
    const o = (opts && typeof opts === "object" && !(opts instanceof Event)) ? opts : {};
    /* 日記の写し（js/diary-idb.js）の突き合わせが済む前は、写しから戻る
       はずの本文が、まだ記録に入っていないことがあります。開いた直後の
       一瞬だけのことなので、待たずに断ります（ここで await すると、下の
       共有シートが「人が押した」流れから外れます）。 */
    if (KN.diaryIdb && !KN.diaryIdb.settled()) {
      KN.ui.toast("日記を読み込んでいるところです。少し待ってから、もう一度押してください");
      return;
    }
    /* ノート（docs/notes.md）も同じ門。読み終える前の書き出しは、ノートを
       取りこぼします。 */
    if (KN.notes && !KN.notes.settled()) {
      KN.ui.toast("ノートを読み込んでいるところです。少し待ってから、もう一度押してください");
      return;
    }
    /* 日記を元から外したあと、日記の保存場所を読めない日は、外した日の本文が
       記録に無い（docs/storage.md の案B の4）。先に紙で言い、その「書き出す」の
       **押した流れのまま**共有します。ファイル名に「本文なし」、前回の書き出しには数えません。 */
    /* 過去のやることを外したあと、棚から戻る前・棚を読めない日は、外した行が記録に無い
       （R26 の罠b）。戻る前は待たずに断り、読めない日は日記と同じ紙で言います。 */
    if (KN.todoPast && store.todoOut().length && !KN.todoPast.settled()) {
      KN.ui.toast("やることを読み込んでいるところです。少し待ってから、もう一度押してください");
      return;
    }
    // 過去のからだの記録（保2 の 2b）も同じ。
    if (KN.dietPast && store.dietOut().length && !KN.dietPast.settled()) {
      KN.ui.toast("からだの記録を読み込んでいるところです。少し待ってから、もう一度押してください");
      return;
    }
    const lack = bareKinds();
    if (!o.bare && (lack.diary || lack.todo || lack.diet)) {
      confirmBare(lack);
      return;
    }
    const at = new Date().toISOString();
    const d = new Date(at);
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const name = `kaimono-note-${stamp}${o.bare ? (lack.diary ? "-本文なし" : "-一部なし") : ""}.json`;
    o.lack = lack;
    const text = store.exportJSON(at, KN.notes ? KN.notes.forExport() : null);

    const coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    let file = null;
    try { file = new File([text], name, { type: "application/json" }); } catch (err) { file = null; }
    if (coarse && file && navigator.canShare && navigator.canShare({ files: [file] })) {
      let shared = false;
      try {
        await navigator.share({ files: [file], title: name });
        shared = true;
      } catch (err) {
        if (err && err.name === "AbortError") {
          KN.ui.toast("書き出しをやめました（記録していません）");
          return;
        }
        // 共有そのものが使えなかったときだけ、ダウンロードの道へ。
      }
      // 渡し終えたあとの処理（日記を外す、など）は try の外で——そこで落ちて、ダウンロードへ回らないように。
      if (shared) { await saved(at, o); return; }
    }
    await downloadBackup(name, text, at, o);
  }

  /* 保存できたと分かったあと。本文の無い書き出しは、前回の書き出しに数えません。 */
  async function saved(at, o) {
    if (!o.bare) KN.backup.markExported(at);
    if (o.onSaved) await o.onSaved(at);
    else KN.ui.toast(!o.bare ? "バックアップを書き出しました"
      : o.lack && o.lack.diary ? "書き出しました（日記の本文なし）"
        : o.lack && o.lack.todo ? "書き出しました（過去のやることの一部なし）" : "書き出しました（過去のからだの記録の一部なし）");
    render();
  }

  /* 記録に、本文を外した行（memoOut）があるか。 */
  const bareNow = () => ((store.get().archive || {}).days || []).some(store.memoOut);
  /* 書き出しに入らないもの：日記の保存場所を読めない日の外した本文・棚から戻らない過去のやること・からだ（印）。 */
  const bareKinds = () => ({
    diary: !!KN.diaryIdb && KN.diaryIdb.body() === "off" && bareNow(),
    todo: store.todoOut().length > 0,
    diet: store.dietOut().length > 0,
  });

  function confirmBare(lack) {
    const say = [
      lack.diary ? "日記の保存場所を読めない日なので、外した日記の本文は入りません。" : "",
      lack.todo ? "過去のやることの一部が入りません。" : "",
      lack.diet ? "過去のからだの記録の一部が入りません。" : "",
    ].join("");
    const body = node(html`<div class="stack gap-2"><p class="sheet-text">${say}</p></div>`);
    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-soft js-cancel grow">やめる</button>
        <button class="btn btn-primary js-ok grow">書き出す</button>
      </div>`);
    const h = KN.ui.sheet({ title: lack.diary ? "日記の本文は入りません" : "一部が入りません", content: body, footer: foot, guard: false, as: "dialog" });
    foot.querySelector(".js-cancel").addEventListener("click", () => h.close());
    // 押した流れのまま共有する（手前で await しない）。
    foot.querySelector(".js-ok").addEventListener("click", () => { saveBackup({ bare: true }); h.close(); });
  }

  async function downloadBackup(name, text, at, o) {
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    /* 1秒で捨てていたのを1分に。「ダウンロードしますか？」に答えてから
       中身を取りに来る端末では、迷っているあいだに捨てると取りに行けません。 */
    setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
    const ok = await KN.ui.confirm({
      title: "保存できましたか？",
      message: `「${name}」がファイルやダウンロードにあれば、保存できています。`,
      okLabel: "保存できた", cancelLabel: "できなかった",
    });
    if (ok && (o.bare || o.onSaved)) { await saved(at, o); return; }
    if (ok) {
      KN.backup.markExported(at);
      KN.ui.toast("前回の書き出しとして記録しました");
    } else {
      KN.ui.toast("記録していません。もう一度お試しください");
    }
    render();
  }

  /** 復元に使う、隠したファイル選択。**画面に置いたまま**にします——
      押してから開くまでのあいだに組み直しが走ると、選び終わった file が
      もう外れた要素に届きます。

      **置き換える前に、中身を確かめて見せます。** daily の月の書き出しや
      日記の取り込み道具の出力も同じ .json で、前はそれを選ぶと、空の
      state で全部が置き換わりました（store.js の readBackup）。 */
  function importInput() {
    const file = node(html`<input type="file" accept="application/json,.json" class="js-file" hidden>`);
    file.addEventListener("change", async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const text = await backupText(f);
      file.value = "";
      await restoreText(text);
    });
    return file;
  }

  /* 選んだ控えの字。Dropbox から写した控えは gzip のことがある（KN.dropbox.unpack）。読めなければ ""。 */
  async function backupText(f) {
    try { return KN.dropbox ? await KN.dropbox.unpack(await f.arrayBuffer()) : await f.text(); } catch (err) { return ""; }
  }

  /** 読んだバックアップの字を、確かめて見せてから戻します（ファイルと、Dropbox の
      控え）。戻したら true。 */
  async function restoreText(text) {
    const r = store.inspectBackup(text);
    if (!r.ok) {
      KN.ui.toast(`復元できません：${r.reason}（何も変えていません）`, { long: true });
      return false;
    }
    /* 記録の置き場（localStorage）に入りきらない大きさなら、戻す前に断ります。
       日記の本文を外してあれば、本文は大きな保存場所へ先に届けるので入ります
       （store.importBackup）。 */
    const D = KN.diaryIdb;
    const P = KN.todoPast;
    const outOk = !!(D && D.isOut && D.isOut() && D.body() === "ok");
    // 過去のやることを外してあれば、その分は棚へ先に届けるので元には書かない（R26 の罠e）。
    const pastOk = !!(P && P.isOut && P.isOut() && P.status().phase === "on");
    if (r.size - (pastOk ? r.past || 0 : 0) > IPHONE_CHARS && !outOk) {
      await KN.ui.confirm({
        title: "入りきりません",
        message: D && D.isOut && D.isOut()
          ? "日記の保存場所を読めない日なので、この大きさのファイルは戻せません（何も変えていません）。"
          : `このファイルは${charText(r.size)}あり、この端末の記録の置き場に入りきりません（何も変えていません）。先に「日記を記録から外す」を。`,
        okLabel: "わかった", cancelLabel: "閉じる",
      });
      return false;
    }
    const when = r.exportedAt ? `${snapStamp(r.exportedAt)} の書き出し` : "書き出し日時の無いファイル";
    /* ノート（記録の外。docs/notes.md の段2）は置き換えずに合わせます。 */
    let book = null;
    try { book = JSON.parse(text).noteBook || null; } catch (err) { book = null; }
    const ok = await KN.ui.confirm({
      title: "復元しますか？",
      message: `このファイル（${when}）：${countText(r.counts)}。いまの記録：${countText(store.countsOf())}。${auditText(auditOfText(text))}${r.bare ? "日記の本文が無い日があります（いま持っている本文を当てます）。" : ""}${r.pastBare ? "入っていない過去のやることがあります（いま持っているものを当てます）。" : ""}いまのデータはすべて置き換わります${book ? "（ノートは消さずに合わせます）" : ""}。直前の状態は自動バックアップに残ります。`,
      okLabel: "復元する",
      danger: true,
    });
    if (!ok) return false;
    if (!(await keepBefore("復元前"))) return false;
    try {
      await store.importBackup(text);
      await KN.backup.settleLost();   // 記録が見当たらない日（backup.js）は、これで戻ったことに
    } catch (err) {
      console.error(err);
      KN.ui.toast(`読み込めませんでした：${String((err && err.message) || err)}`);
      return false;
    }
    if (!book || !KN.notes) { KN.ui.toast("復元しました"); return true; }
    try {
      if (await KN.notes.merge(book)) { KN.ui.toast("復元しました"); return true; }
    } catch (err) {
      console.error(err);
    }
    KN.ui.toast("復元しました（ノートは合わせられませんでした）", { long: true });
    return true;
  }

  /* 保存したファイルを、**戻さずに**読んで確かめます。書き出した日時と
     記録の数を、いまの記録と並べて見せるだけで、記録には何も触れません。
     読めたファイルは確かに手元にあるので、その書き出し日時を「前回の
     書き出し」として記録します（前の記録より古ければ巻き戻しません）。 */
  function verifyInput() {
    const file = node(html`<input type="file" accept="application/json,.json" class="js-verify" hidden>`);
    file.addEventListener("change", async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const text = await backupText(f);
      file.value = "";
      showVerify(f.name, store.inspectBackup(text), auditOfText(text));
    });
    return file;
  }

  function showVerify(name, r, audit) {
    const now = store.countsOf();
    const kinds = [
      ["商品", "products"], ["やること", "todos"], ["日記（日）", "days"],
      ["積み上げ", "entries"], ["からだ", "diet"],
    ];
    let lead = `「${name}」は、戻せるバックアップではありません。${r.reason || ""}。`;
    let verdict = "";
    if (r.ok) {
      lead = `「${name}」は読めました。${r.exportedAt ? `${snapStamp(r.exportedAt)} の書き出しです。` : ""}`;
      verdict = kinds.every(([, k]) => r.counts[k] === now[k])
        ? "数は、いまの記録と同じです。"
        : "このあと増減した記録があります。新しく書き出しておくと安心です。";
      // 本文の無い書き出しは、前回の書き出しに数えません（docs/storage.md の案B の4）。
      if (r.bare) verdict += "日記の本文が無い日があります。";
      if (r.pastBare) verdict += "入っていない過去のやることがあります。";
      if (!r.bare && !r.pastBare && r.exportedAt) KN.backup.markExported(r.exportedAt);
    }
    const body = node(html`
      <div class="stack gap-3">
        <p class="sheet-text">${lead}</p>
        ${r.ok ? html`
          <table class="verify-table">
            <tr><th></th><th>このファイル</th><th>いま</th></tr>
            ${kinds.map(([label, k]) => html`<tr><td>${label}</td><td>${r.counts[k]}</td><td>${now[k]}</td></tr>`)}
          </table>
          <p class="sheet-text">${verdict}</p>
          ${auditText(audit) ? html`<p class="js-audit-line sheet-text">${auditText(audit)}</p>` : ""}` : ""}
      </div>
    `);
    KN.ui.sheet({ title: r.ok ? "バックアップを確かめました" : "バックアップではありません", content: body, guard: false, as: "dialog" });
    render();
  }

  /* ---------------- 日記を取り込む（D7） ----------------

     取り込み道具（tools/diary-import.html）が作った控え（`diary-sealed`）を、
     作ったときの合言葉で開いて、daily の本文にします。開いた本文は**暗号に
     しないまま**、ほかの日記と同じところへ入ります（利用者が決めた。
     docs/storage.md）。

     ・本文のある日は、書き足しなら控えの文に。中身が変わった日は日付を見せて
       利用者が決める（上掛け。store.importDiary）。
     ・入れる前に、記録がどれだけ大きくなるかを測ります。記録はいまも一つの
       文字列でまるごと元（localStorage）に書いているので、枠からあふれると、
       日記だけでなく**やることや買うものの保存まで止まります**。入りきら
       ないなら、何も変えずに断ります（そのときは docs/storage.md の「次の段」
       ——元から本文を外す——が先に要る）。
     ・入れる前に、自動の控え（「日記の取り込み前」）。
     ・件数は言いません（daily は数えない）。言うのは期間と、大きさ。 */

  /* 取り込んだあとの記録が、この字数を越えるなら断ります。iPhone の枠は
     およそ5MBで、日本語の混じる文字列は一字2バイトで数えられるので、
     入るのは260万字ほど。そこから、これから書く日記やほかの記録のぶんを
     空けておきます。 */
  const DIARY_LIVE_LIMIT = 2000000;

  /* ---------------- 問いの元を取り込む（docs/thinking.md） ----------------
     問いの元は配る器に載せず、この端末の記録（store.asks）にだけ持つ。入れ替えはこの口から：
     { kind: "asks", asks: [{ g, w, from, hint, q }] }（並びだけでも読む）。入れ替える前に控えを取る。 */
  function asksImportInput() {
    const file = node(html`<input type="file" accept="application/json,.json" class="js-asks-file" hidden>`);
    file.addEventListener("change", async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      let text = "";
      try { text = await f.text(); } catch (err) { text = ""; }
      file.value = "";
      let p = null;
      try { p = JSON.parse(text); } catch (err) { p = null; }
      const list = Array.isArray(p) ? p : p && p.kind === "asks" && Array.isArray(p.asks) ? p.asks : null;
      const n = list ? list.filter((a) => a && typeof a.q === "string" && a.q.trim()).length : 0;
      if (!n) { KN.ui.toast("問いの元のファイルではありません（何も変えていません）", { long: true }); return; }
      const ok = await KN.ui.confirm({ title: "問いの元を入れ替える", message: `${n}問にします。`, okLabel: "入れ替える" });
      if (!ok || !(await keepBefore("問いの元の入れ替え前"))) return;
      KN.ui.toast(`問いの元を${KN.store.setAsks(list)}問にしました`);
    });
    return file;
  }

  /* 考えない問いを写す（11月3日・利用者）：問いの元を作り直すとき、その問いと系統（g）を避けるために渡す字。
     { kind: "askNo", asks: [{ q, g }] }。リポジトリには置かない。無ければ口を出さない。 */
  function askNoRow() {
    const m = (KN.store.get().settings || {}).askNo;
    const list = m && typeof m === "object" ? Object.values(m).filter((x) => x && x.q) : [];
    if (!list.length) return null;
    return navRow({ ico: "copy", tint: TINT.sub, title: "考えない問いをコピー", act: true, onTap: () => {
      const text = JSON.stringify({ kind: "askNo", asks: list.map((x) => ({ q: x.q, g: x.g || "" })) }, null, 1);
      KN.util.copy(text, { show: true }).then((ok) => KN.ui.toast(ok ? "コピーしました" : "コピーできませんでした"));
    } });
  }

  /* 控え（.json）のほか、ほかのアプリの日記もそのまま（2026年12月23日・利用者）：簡単日記などの .txt、
     ジャーナルの書き出し（フォルダを「圧縮」した .zip か Entries の .html）。いくつでも、混ぜても。 */
  function diaryImportInput() {
    const file = node(html`<input type="file" multiple accept="application/json,.json,application/zip,.zip,text/plain,.txt,text/html,.html,.htm" class="js-diary-file" hidden>`);
    file.addEventListener("change", async () => {
      const fs = [...(file.files || [])];
      file.value = "";
      if (!fs.length) return;
      const sealed = fs.filter((f) => /\.json$/i.test(f.name) || /json/.test(f.type || ""));
      if (!sealed.length) { importDiarySources(fs); return; }
      if (fs.length > 1) { KN.ui.toast("控え（.json）は一つずつ選んでください（何も変えていません）", { long: true }); return; }
      let text = "";
      try { text = await sealed[0].text(); } catch (err) { text = ""; }
      importDiaryFile(text);
    });
    return file;
  }

  /* 日記の写しの突き合わせが済む前に書くと、写しから戻るはずの本文と
     行き違います（書き出しと同じ門）。大きな保存場所を読めなかった日も
     入れません——daily の本文は書かせない日なので（docs/storage.md）。 */
  function diaryGate() {
    const diaryNow = KN.diaryIdb ? KN.diaryIdb.body() : "ok";
    if (diaryNow === "loading") {
      KN.ui.toast("日記を読み込んでいるところです。少し待ってから、もう一度選んでください");
      return false;
    }
    if (diaryNow === "off") {
      KN.diaryIdb.retry();
      KN.ui.toast("日記の保存場所を読めない日なので、取り込めません（何も変えていません）", { long: true });
      return false;
    }
    return true;
  }

  /* ほかのアプリの日記を、取り込み道具を通さずに（合言葉なし）。**いつも空いた日だけ**——本文のある日には
     一字も触れない（すでにたくさん入っているので、全部渡しても抜けた日だけ埋めたい・利用者）。
     - ジャーナル（.zip・.html）：読み方は道具の journalDay と同じ。日付はファイル名、無ければ .pageHeader。
       .pageHeader と写真・地図（.assetGrid）の字は入れない。zip は KN.noteNotion で要るところだけ読む（Zip64 も）。
     - .txt（簡単日記など）：その行が日付だけ（「2021年8月3日 火曜日」。曜日は無くても・括弧でも）の行で切る。
       道具の厳しい書式と違い、曜日の有無が混ざっても前の日に繋がらない。字の符号は道具の textOf と同じ見分け。
     - 同じ日が二つ以上（同じ日の記事・別のファイル）は名前の順に空行で繋ぐ（同じ文の二度目は足さない）。 */
  const JOURNAL_DROP = ".pageHeader, .assetGrid, .gridItem, script, style, img, video, audio, picture, svg, figure, noscript";
  const p2d = (n) => String(n).padStart(2, "0");
  const realDay = (y, m, d) => { const t = new Date(y, m - 1, d, 12); return t.getMonth() === m - 1 && t.getDate() === d ? `${y}-${p2d(m)}-${p2d(d)}` : null; };
  function journalEntry(src, name) {
    const b = new DOMParser().parseFromString(src, "text/html").body;
    if (!b) return null;
    let m = /(\d{4})-(\d{2})-(\d{2})/.exec(name.split("/").pop());
    const head = b.querySelector(".pageHeader");
    if (!m && head) m = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(head.textContent || "");
    const date = m && realDay(+m[1], +m[2], +m[3]);
    if (!date) return null;
    b.querySelectorAll(JOURNAL_DROP).forEach((e) => e.remove());
    b.querySelectorAll("br").forEach((e) => e.replaceWith("\n"));
    b.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, tr, blockquote").forEach((e) => e.append("\n"));
    const body = (b.textContent || "").replace(/\u00a0/g, " ").replace(/[ \t\u3000]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return { date, body };
  }
  const TXT_HEAD = /^[ \t\u3000]*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日[ \t\u3000]*(?:[（(]?\s*[日月火水木金土](?:曜日?)?\s*[)）]?)?[ \t\u3000]*$/;
  function textDays(text) {
    const out = [];
    let cur = null;
    String(text).replace(/^\ufeff/, "").split(/\r?\n/).forEach((line) => {
      const m = TXT_HEAD.exec(line);
      const d = m && realDay(+m[1], +m[2], +m[3]);
      if (d) { cur = { date: d, lines: [] }; out.push(cur); } else if (cur) cur.lines.push(line);
    });
    return out.map((c) => ({ date: c.date, body: c.lines.join("\n").replace(/[ \t\u3000]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() }));
  }
  function textOfBytes(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (_) { /* 次へ */ }
    try { return new TextDecoder("shift_jis").decode(b); } catch (_) { return new TextDecoder().decode(b); }
  }
  async function importDiarySources(files) {
    if (!diaryGate()) return;
    KN.ui.toast("日記を読んでいます…");
    const Z = KN.noteNotion;
    const flat = (t) => String(t).normalize("NFKC").replace(/\s+/g, "");
    const by = new Map();
    let broken = 0;
    const add = (r) => {
      if (!r) { broken++; return; }
      if (!r.body) return;
      const cur = by.get(r.date);
      if (!cur) by.set(r.date, r.body);
      else if (!flat(cur).includes(flat(r.body))) by.set(r.date, `${cur}\n\n${r.body}`);
    };
    const byName = (a, b) => a.name.localeCompare(b.name);
    for (const f of files.slice().sort(byName)) {
      try {
        if (/\.zip$/i.test(f.name) || /zip/.test(f.type || "")) {
          const all = Z && Z.listOf ? await Z.listOf(f) : null;
          if (!all) { broken++; continue; }
          const pages = all.filter((e) => /\.html?$/i.test(e.name) && !/(^|\/)index\.html?$/i.test(e.name) && !/(^|\/)(__MACOSX\/|\.)/.test(e.name)).sort(byName);
          for (const e of pages) {
            let r = null;
            try { r = journalEntry(await (await Z.openOf(f, e)).text(), e.name); } catch (err) { r = null; }
            add(r);
          }
        } else if (/\.html?$/i.test(f.name)) {
          if (!/^index\.html?$/i.test(f.name)) add(journalEntry(await f.text(), f.name));
        } else {
          const days = textDays(textOfBytes(await f.arrayBuffer()));
          if (!days.length) broken++;
          days.forEach(add);
        }
      } catch (err) { broken++; }
    }
    if (!by.size) { KN.ui.toast("日記が見つかりませんでした（何も変えていません）", { long: true }); return; }
    importDiaryList([...by].map(([date, body]) => ({ date, body })), broken, { onlyEmpty: true });
  }

  async function importDiaryFile(text) {
    let sealed = null;
    try { sealed = JSON.parse(text); } catch (err) { sealed = null; }
    const ok = sealed && sealed.app === "kaimono-note" && sealed.kind === "diary-sealed"
      && sealed.lock && Array.isArray(sealed.days);
    if (!ok) {
      KN.ui.toast("日記の取り込み道具で作ったファイルではありません（何も変えていません）", { long: true });
      return;
    }
    const X = KN.diaryCrypto;
    if (!X || !window.crypto || !window.crypto.subtle) {
      KN.ui.toast("この端末では、このファイルを開けません（何も変えていません）");
      return;
    }
    if (!diaryGate()) return;

    let key = null;
    for (;;) {
      const pw = await KN.ui.prompt({
        title: "合言葉",
        label: "取り込み道具でファイルを作ったときの合言葉",
        okLabel: "開く",
        secret: true,
      });
      if (pw == null || pw === "") return;
      KN.ui.toast("合言葉を確かめています…");
      try { key = await X.openLock(sealed.lock, pw); } catch (err) { key = null; }
      if (key) break;
      KN.ui.toast("合言葉が違います");
    }

    const list = [];
    let broken = 0;
    for (let i = 0; i < sealed.days.length; i++) {
      const d = sealed.days[i];
      try {
        list.push({ date: d.date, body: await X.open(key, d) });
      } catch (err) {
        broken++;
      }
    }
    if (!list.length) {
      KN.ui.toast("ファイルを開けませんでした（何も変えていません）");
      return;
    }
    importDiaryList(list, broken);
  }

  /* 開いた日記（控え・ジャーナルの zip）を入れる。broken：開けなかった・日付の読めなかったものの数（言うのは有無だけ）。 */
  async function importDiaryList(list, broken, opts) {
    const onlyEmpty = !!(opts && opts.onlyEmpty);

    /* 上掛け（2026年9月30日）。くらしノートの文がそのまま入っている日（書き足し）は
       控えの本文にします。中身が変わった日だけは、日付を見せて利用者に決めてもらう
       ——本文は見せない・引かない。閉じたら「そのまま」（安全なほう）。 */
    const first = store.importDiary(list, { dry: true, replace: "grow" });
    if (!first.add && !first.fill && !first.grow && !first.differ) {
      KN.ui.toast("このファイルの日記は、もう全部入っています（何も変えていません）");
      return;
    }
    let replace = "grow";
    /* 空いた日だけ（2026年12月17日・利用者）：抜けた日を他のアプリの控えから埋めるとき、本文のある日には
       一字も触れない。閉じたら今までどおり（このあと「取り込みますか？」で止められる）。 */
    if (onlyEmpty) replace = "";
    else if (first.grow || first.differ) {
      const only = await KN.ui.confirm({
        title: "本文のある日もあります",
        message: "空いた日だけに入れますか？",
        okLabel: "空いた日だけ", cancelLabel: "書き足しの日も入れる",
      });
      if (only) replace = "";
    }
    if (replace && first.differ) {
      const SHOW = 15;
      const days = first.differDays.slice(0, SHOW).map(shortDay).join("・")
        + (first.differDays.length > SHOW ? " ほか" : "");
      const all = await KN.ui.confirm({
        title: "中身の変わった日があります",
        message: `くらしノートの文とファイルの文が、書き足しではなく違っている日です：${days}。ファイルの文にすると、くらしノートの文は取り込み前の自動バックアップにだけ残ります。`,
        okLabel: "ファイルの文にする", cancelLabel: "くらしノートのまま",
      });
      if (all) replace = "all";
    }
    const plan = store.importDiary(list, { dry: true, replace });
    if (!plan.add && !plan.fill && !plan.replaced) {
      KN.ui.toast(replace ? "入れるものがありませんでした（何も変えていません）" : "空いた日に入れる文はありませんでした（何も変えていません）", { long: true });
      return;
    }
    /* 日記の本文を外してあれば（段2の2b）、入れる本文は大きな保存場所へ先に
       届けて（罠b）、元には外した行だけが増えます。大きさはその形で測ります。 */
    const out = !!(KN.diaryIdb && KN.diaryIdb.isOut && KN.diaryIdb.isOut());
    const after = out
      ? store.liveChars() + plan.add * 160
      : JSON.stringify(store.get()).length + plan.chars;
    if (after > DIARY_LIVE_LIMIT) {
      await KN.ui.confirm({
        title: "入りきりません",
        message: `取り込むと、記録が${charText(after)}になり、この端末の記録の置き場（iPhone でおよそ5MB）に入りきりません。あふれると、日記だけでなく、ほかの記録も保存できなくなるので、取り込みませんでした（何も変えていません）。${out ? "" : "先に「日記を記録から外す」を。"}`,
        okLabel: "わかった", cancelLabel: "閉じる",
      });
      return;
    }

    const span = plan.from === plan.to ? dayText(plan.from) : `${dayText(plan.from)}〜${dayText(plan.to)}`;
    const notes = [
      replace === "grow" && plan.grow ? "くらしノートの文に書き足してある日は、ファイルの文にします。" : "",
      replace === "all" ? "中身の変わった日も、ファイルの文にします。" : "",
      plan.kept ? "そのほかの本文のある日は、そのままにします。" : "",
      broken ? "読めなかったものがありました（その分は入れません）。" : "",
    ].join("");
    const go = await KN.ui.confirm({
      title: "日記を取り込みますか？",
      message: `${span}の日記です。本文の無い日に入れます。${notes}取り込むと、記録は${charText(after)}になります。直前の状態は自動バックアップに残ります。`,
      okLabel: "取り込む",
    });
    if (!go) return;
    if (!(await keepBefore("日記の取り込み前"))) return;
    try {
      if (out) await KN.diaryIdb.deliver(plan.bodies);
      store.importDiary(list, { replace });
      KN.motion.fire("success");
      KN.ui.toast(plan.kept ? "取り込みました（そのままにした日もあります）" : "取り込みました");
    } catch (err) {
      console.error(err);
      KN.ui.toast(`取り込めませんでした：${String((err && err.message) || err)}`);
    }
    render();
  }

  /* "2019-04-01" → "2019年4月1日" */
  function dayText(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    return m ? `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日` : "";
  }
  /* "2026-04-03" → "4月3日"（今年でなければ年も） */
  function shortDay(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    if (!m) return "";
    const md = `${Number(m[2])}月${Number(m[3])}日`;
    return Number(m[1]) === new Date().getFullYear() ? md : `${Number(m[1])}年${md}`;
  }

  /** 設定に出す、この端末の中の量（backup.usage）。 */
  /* iPhone の保存の枠の目安（R24）。正確な値はブラウザも端末も教えてくれないので、
     docs/storage.md の見積もり（およそ5MB）を字数にしたもの。「目安」と言う。 */
  const IPHONE_CHARS = 2600000;

  /** AI の推計が持つ原文と分析の字数（diet.meals[].ai の raw＋analysis）。読むだけ。
      一日一回で一年に約120万字——記録の中でいちばん育つ棚なので、日記と並べて言う。 */
  function aiChars() {
    const meals = ((store.get().diet || {}).meals) || [];
    return meals.reduce((n, m) => {
      const a = m && m.ai;
      return a ? n + String(a.raw || "").length + String(a.analysis || "").length : n;
    }, 0);
  }

  /** 枠までの目安（R24）。控えが記録と同じ枠（localStorage）にあれば、それも数える。
      6割を越えたら一行だけ。色は変えない・催促しない（backup.js の決めごと）。 */
  const roomShare = (u) => (u.where === "idb" ? u.liveChars : u.liveChars + (u.snapChars || 0)) / IPHONE_CHARS;
  /** 枠のどれだけか（「約6割」「1割未満」）。バックアップの一枚の「この端末」の値にも。 */
  function roomPart(u) {
    const tenths = Math.round(roomShare(u) * 10);
    return tenths < 1 ? "1割未満" : `約${Math.min(tenths, 10)}割`;
  }
  function roomText(u) {
    return `iPhone の枠（約260万字）の${roomPart(u)}。${roomShare(u) >= 0.6 ? "記録が大きくなってきました。" : ""}`;
  }

  /* この端末の中（R24 の使用量。2026年10月24日に一段落から組み直した）。iPhone の「ストレージ」と同じ形：
     枠の帯を色で分け（日記・AI の原文・そのほかの記録・同じ枠にある控え）、その下に同じ色の粒を付けた内訳の行。
     帯は**色を変えて急かさない**——6割を越えても同じ色のまま、カードの下に一行だけ（backup.js の決めごと）。
     写しの様子（記録の写し・日記の写し）は事実の文なので、カードの下へ。 */
  const USE_TINT = { diary: "#7f68ad", ai: "#9a6fae", live: "#6a7d92", snap: "#a3adb9" };
  function usageRows(u) {
    const ai = aiChars();
    /* 日記の本文を記録から外してあれば（段2の2b）、日記は記録の外（大きな保存場所）。 */
    const out = !!(u.diary && u.diary.out);
    const diary = !out ? (u.diaryChars || 0) : 0;
    /* 控えが大きな保存場所（IndexedDB）にあれば、もう記録と枠を分け合って
       いません。そう言わないと、前の「分け合っています」を読んだ人が、
       控えを減らさなければと思い続けます。 */
    const snapIn = u.where === "idb" ? 0 : (u.snapChars || 0);
    const rest = Math.max(0, u.liveChars - diary - ai);
    const pct = (n) => `${Math.min(100, (n / IPHONE_CHARS) * 100).toFixed(2)}%`;
    const bar = node(html`
      <div class="set-meter-row">
        <div class="set-meter" role="img" aria-label="${roomText(u)}">
          ${diary ? html`<span style="width:${pct(diary)};background:${USE_TINT.diary}"></span>` : ""}
          ${ai ? html`<span style="width:${pct(ai)};background:${USE_TINT.ai}"></span>` : ""}
          <span style="width:${pct(rest)};background:${USE_TINT.live}"></span>
          ${snapIn ? html`<span style="width:${pct(snapIn)};background:${USE_TINT.snap}"></span>` : ""}
        </div>
        <p class="set-meter-cap">${roomText(u).replace(/記録が大きくなってきました。$/, "")}</p>
      </div>
    `);
    const fact = (tint, title, value, note) => node(html`
      <div class="set-row is-fact">
        ${tint ? html`<span class="set-key" style="background:${tint}"></span>` : ""}
        <span class="set-title">${title}${note ? html`<span class="set-note">${note}</span>` : ""}</span><span class="set-val">${value}</span>
      </div>`);
    const rows = [
      bar,
      fact(USE_TINT.live, "記録", charText(u.liveChars)),
      diary ? fact(USE_TINT.diary, "うち日記", charText(diary)) : null,
      ai ? fact(USE_TINT.ai, "うち AI の原文", charText(ai)) : null,
      out && u.diaryChars ? fact("", "日記", charText(u.diaryChars), "別の保存場所") : null,
      u.where === "idb"
        ? fact("", "自動バックアップ", `${u.count}件`, "別の保存場所")
        : fact(USE_TINT.snap, "自動バックアップ", `${u.count}件・${charText(u.snapChars)}`),
    ];
    let t = liveCopyText() + diaryCopyText(u.diary);
    if ((u.where === "idb" ? u.liveChars : u.liveChars + (u.snapChars || 0)) / IPHONE_CHARS >= 0.6) t += "記録が大きくなってきました。";
    if (u.tight) t += `自動バックアップは${u.fits}件まで。こまめに「バックアップを保存」を。`;
    /* 保存場所の全体（写真・画像を含む。今日の一枚 F6 の D2）。足りなくなる前に一言（書くときは note-img の roomFor が断る）。 */
    const disk = KN.noteImg && KN.noteImg.space ? fact("", "保存場所の全体", "…", "写真・画像を含む") : null;
    if (disk) rows.push(disk);
    const ft = foot(t || "-");
    ft.hidden = !t;
    if (disk) KN.noteImg.space().then((sp) => {
      if (!sp) { disk.remove(); return; }
      disk.querySelector(".set-val").textContent = sp.usage >= 1e9 ? `約${(sp.usage / 1e9).toFixed(1)}GB` : `約${Math.max(1, Math.round(sp.usage / 1e6))}MB`;
      if (sp.low) { ft.textContent = `${t}保存場所の空きが少なくなってきました。`; ft.hidden = false; }
    });
    return [card(rows), ft];
  }

  /* 記録の写し（js/live-idb.js。B1）：いつの状態か。書くたびに追うので、ふだんは
     いま。止まっている・書けていないときだけ、そう言う。 */
  function liveCopyText() {
    if (!KN.liveIdb) return "";
    const s = KN.liveIdb.status();
    if (s.phase === "off") return "記録の写しは止まっています。";
    if (s.phase !== "on") return "";
    if (s.failed) return "記録の写しへ書けていません。";
    return s.last ? `記録の写し：${whenText(s.last.at)}の状態。` : "";
  }

  /* 日記の写し（js/diary-idb.js）の様子。**元（記録の中）を消していない**
     ことと、開くたびに突き合わせた結果を言います——元を記録から外すかどうか
     を決めるときの手がかりなので。日記の中身や、書いた日の数には触れません
     （daily は数えない・評価しない）。 */
  function diaryCopyText(d) {
    if (!d || d.phase === "idle" || d.phase === "starting") return "";
    /* 記録の中から本文を外した日（印 memoOut。docs/storage.md の「段2の案」）が
       あるか。あれば「本文は記録の中に残っています」は事実でないので言いません（罠c）。 */
    const outs = ((store.get().archive || {}).days || []).some(store.memoOut);
    if (d.phase === "off") {
      return `日記の保存場所を読めないため、本文は書けません（${outs
        ? "外した日の本文は出せません"
        : "本文は記録の中にあります"}）。`;
    }
    const n = d.opens || 0;
    /* 直した向き。向きは2026年9月28日から数えているので、それより前に直した
       回は「向きを数える前」として分けます。一度に両方の向きを直した回は、
       両方に数えます。 */
    const dir = [];
    if (d.fixedCopy) dir.push(`写しから記録へ${d.fixedCopy}回`);
    if (d.fixedLive) dir.push(`記録から写しへ${d.fixedLive}回`);
    if (dir.length && d.fixedBefore) dir.push(`向きを数える前に${d.fixedBefore}回`);
    const how = !n ? "確かめ済み"
      : d.fixed ? `${n}回のうち${d.fixed}回直しました${dir.length ? `（${dir.join("・")}）` : ""}`
      : `${n}回とも食い違いなし`;
    const stuck = d.error ? "写しへの書き足しが止まっています。" : "";
    const notes = [
      d.unverified ? "写しの確認記録が無いまま突き合わせています。" : "",
      d.missing ? "写しにも本文が無い日があります（バックアップから戻せることがあります）。" : "",
    ].join("");
    return `日記の写し：${how}。${d.out ? "本文は記録から外しています。" : ""}${stuck}${notes}`;
  }

  /* ---------------- 日記を記録から外す（段2の2b。docs/storage.md） ----------------

     記録（localStorage の一本）から日記の本文を外し、大きな保存場所（写しと
     控え）だけに置きます。大きな日記を取り込みたいとき・記録が大きくなって
     きたときに、利用者が押す。二回に分けます：
       1回目「準備する」：写しと記憶の本文を全日読み比べ → 控え「日記を外す前」
       2回目「書き出して外す」：共有シートで書き出し（押した流れのまま）→
         保存できたときだけ外す（diaryIdb.markOut）
     外したあとは「日記を記録に戻す」（本文を書き戻しても枠に入るときだけ出す）。 */
  const READY_MS = 10 * 60 * 1000;   // 準備してから、書き出して外せるあいだ
  let outReady = 0;
  const outReadyNow = () => !!outReady && Date.now() - outReady < READY_MS
    && !!KN.diaryIdb && !KN.diaryIdb.isOut() && KN.diaryIdb.body() === "ok";

  function diaryOutRows() {
    const D = KN.diaryIdb;
    if (!D || !D.isOut) return [];
    const st = D.status();
    if (st.out) {
      if (st.phase !== "on" || JSON.stringify(store.get()).length > DIARY_LIVE_LIMIT) return [];
      return [inkRow({ ico: "undo", title: "日記を記録に戻す", onTap: putBackDiary })];
    }
    if (st.phase !== "on") return [];
    if (outReadyNow()) return [inkRow({ ico: "download", title: "書き出して外す", onTap: exportAndOut })];
    return [inkRow({ ico: "book", title: "日記を記録から外す", onTap: prepareOut })];
  }

  async function prepareOut() {
    const D = KN.diaryIdb;
    if (D.body() !== "ok") { D.retry(); KN.ui.toast("日記を読めないので、外せません（何も変えていません）"); return; }
    /* 外したあと、本文は大きな保存場所（写しと控え）とファイルにしかありません
       （罠g）。消さない約束（永続）を、押した流れのまま頼みなおします。 */
    let persisted = null;
    try {
      if (navigator.storage && navigator.storage.persist) persisted = await navigator.storage.persist();
    } catch (err) { persisted = null; }
    const ok = await KN.ui.confirm({
      title: "日記を記録から外しますか？",
      message: `日記の本文を記録から外し、大きな保存場所だけに置きます。写しと読み比べてから自動バックアップを取り、ファイルに書き出せたら外します。${persisted === false ? "この端末は保存場所を消さない約束をしていないので、書き出しはこまめに。" : ""}`,
      okLabel: "準備する",
    });
    if (!ok) return;
    let same = false;
    try {
      same = await D.prepare();
    } catch (err) {
      KN.ui.toast(`準備できませんでした（${String((err && err.message) || err)}）`, { long: true });
      return;
    }
    if (!same) {
      KN.ui.toast("写しと食い違う日があったので、外しません（何も変えていません）", { long: true });
      return;
    }
    if ((await KN.backup.take("日記を外す前", { force: true })) === "failed") {
      KN.ui.toast("バックアップを取れなかったので、外しません（何も変えていません）", { long: true });
      return;
    }
    outReady = Date.now();
    KN.ui.toast("準備できました");
    render();
  }

  /* 押した流れのまま共有シートへ（saveBackup の手前で await しない）。 */
  function exportAndOut() {
    if (!outReadyNow()) {
      outReady = 0;
      KN.ui.toast("もう一度「日記を記録から外す」から");
      render();
      return;
    }
    saveBackup({
      onSaved: async (at) => {
        outReady = 0;
        try {
          await KN.diaryIdb.markOut(at);
          KN.motion.fire("success");
          KN.ui.toast("日記を記録から外しました");
        } catch (err) {
          console.error(err);
          KN.ui.toast("書き出しましたが、外せませんでした（何も変えていません）", { long: true });
        }
      },
    });
  }

  async function putBackDiary() {
    const ok = await KN.ui.confirm({
      title: "日記を記録に戻しますか？",
      message: "日記の本文を、記録にも書き戻します。",
      okLabel: "戻す",
    });
    if (!ok) return;
    if (JSON.stringify(store.get()).length > DIARY_LIVE_LIMIT) {
      KN.ui.toast("記録の置き場に入りきらないので、戻せません（何も変えていません）", { long: true });
      return;
    }
    try {
      KN.ui.toast(await KN.diaryIdb.putBack()
        ? "日記を記録に戻しました"
        : "記録の置き場に入りきらないので、戻せませんでした（外したままです）", { long: true });
    } catch (err) {
      console.error(err);
      KN.ui.toast("戻しきれませんでした（外したままです）", { long: true });
    }
    render();
  }

  /* ---------------- 過去のやることを記録から外す（R26 の段2b。docs/storage.md「R26 の案」） ----------------
     日記と同じ二回：「準備する」（棚と記憶を全件読み比べ → 控え「やることを外す前」）→
     「書き出して外す」（保存できたときだけ todoPast.markOut）。戻すのは、全件を元へ書いても
     枠に入るときだけ。 */
  let pastReady = 0;
  const pastReadyNow = () => !!pastReady && Date.now() - pastReady < READY_MS
    && !!KN.todoPast && !KN.todoPast.isOut() && KN.todoPast.status().phase === "on";
  const pastFits = () => store.liveChars({ todosIn: true }) <= DIARY_LIVE_LIMIT;

  function todoOutRows() {
    const P = KN.todoPast;
    if (!P || !P.isOut || P.status().phase !== "on") return [];
    if (P.isOut()) {
      if (!pastFits()) return [];
      return [inkRow({ ico: "undo", title: "過去のやることを記録に戻す", onTap: putBackTodos })];
    }
    if (pastReadyNow()) return [inkRow({ ico: "download", title: "書き出して外す", onTap: exportAndOutTodos })];
    return [inkRow({ ico: "checklist", title: "過去のやることを記録から外す", onTap: prepareTodoOut })];
  }

  async function prepareTodoOut() {
    const P = KN.todoPast;
    // 外したあと、過去は大きな保存場所とファイルにしか無い（罠f）。押した流れのまま頼みなおす。
    let persisted = null;
    try {
      if (navigator.storage && navigator.storage.persist) persisted = await navigator.storage.persist();
    } catch (err) { persisted = null; }
    const ok = await KN.ui.confirm({
      title: "過去のやることを記録から外しますか？",
      message: `30日より前に済ませたものを、大きな保存場所だけに置きます。${persisted === false ? "この端末は保存場所を消さない約束をしていないので、書き出しはこまめに。" : ""}`,
      okLabel: "準備する",
    });
    if (!ok) return;
    let same = false;
    try {
      same = await P.prepare();
    } catch (err) {
      KN.ui.toast(`準備できませんでした（${String((err && err.message) || err)}）`, { long: true });
      return;
    }
    if (!same) {
      KN.ui.toast("棚と食い違う行があったので、外しません（何も変えていません）", { long: true });
      return;
    }
    if ((await KN.backup.take("やることを外す前", { force: true })) === "failed") {
      KN.ui.toast("バックアップを取れなかったので、外しません（何も変えていません）", { long: true });
      return;
    }
    pastReady = Date.now();
    dietReady = 0;   // 「書き出して外す」は一度に一つ
    KN.ui.toast("準備できました");
    render();
  }

  /* 押した流れのまま共有シートへ（saveBackup の手前で await しない）。 */
  function exportAndOutTodos() {
    if (!pastReadyNow()) {
      pastReady = 0;
      KN.ui.toast("もう一度「過去のやることを記録から外す」から");
      render();
      return;
    }
    saveBackup({
      onSaved: async (at) => {
        pastReady = 0;
        try {
          await KN.todoPast.markOut(at);
          KN.motion.fire("success");
          KN.ui.toast("過去のやることを記録から外しました");
        } catch (err) {
          console.error(err);
          KN.ui.toast("書き出しましたが、外せませんでした（何も変えていません）", { long: true });
        }
      },
    });
  }

  async function putBackTodos() {
    const ok = await KN.ui.confirm({
      title: "過去のやることを記録に戻しますか？",
      message: "記録にも書き戻します。",
      okLabel: "戻す",
    });
    if (!ok) return;
    if (!pastFits()) {
      KN.ui.toast("記録の置き場に入りきらないので、戻せません（何も変えていません）", { long: true });
      return;
    }
    try {
      KN.ui.toast(await KN.todoPast.putBack()
        ? "過去のやることを記録に戻しました"
        : "記録の置き場に入りきらないので、戻せませんでした（外したままです）", { long: true });
    } catch (err) {
      console.error(err);
      KN.ui.toast("戻しきれませんでした（外したままです）", { long: true });
    }
    render();
  }

  /* ---------------- 過去のからだの記録を外す（保2 の 2b。shots/ho2-plan-2026-12-17.md・js/diet-past.js） ----------------
     やることと同じ二回：「準備する」（棚と記憶を全件読み比べ → 控え「からだを外す前」）→「書き出して外す」
     （保存できたときだけ dietPast.markOut）。戻すのは、全件を元へ書いても枠に入るときだけ。 */
  let dietReady = 0;
  const dietReadyNow = () => !!dietReady && Date.now() - dietReady < READY_MS
    && !!KN.dietPast && !KN.dietPast.isOut() && KN.dietPast.status().phase === "on";
  const dietFits = () => store.liveChars({ dietIn: true }) <= DIARY_LIVE_LIMIT;

  function dietOutRows() {
    const P = KN.dietPast;
    if (!P || !P.isOut || P.status().phase !== "on") return [];
    if (P.isOut()) {
      if (!dietFits()) return [];
      return [inkRow({ ico: "undo", title: "過去のからだの記録を戻す", onTap: putBackDiet })];
    }
    if (dietReadyNow()) return [inkRow({ ico: "download", title: "書き出して外す", onTap: exportAndOutDiet })];
    return [inkRow({ ico: "heart", title: "過去のからだの記録を外す", onTap: prepareDietOut })];
  }

  async function prepareDietOut() {
    const P = KN.dietPast;
    let persisted = null;
    try {
      if (navigator.storage && navigator.storage.persist) persisted = await navigator.storage.persist();
    } catch (err) { persisted = null; }
    const ok = await KN.ui.confirm({
      title: "過去のからだの記録を外しますか？",
      message: `30日より前の食事・お酒・飲みたいを、大きな保存場所だけに置きます。${persisted === false ? "この端末は保存場所を消さない約束をしていないので、書き出しはこまめに。" : ""}`,
      okLabel: "準備する",
    });
    if (!ok) return;
    let same = false;
    try {
      same = await P.prepare();
    } catch (err) {
      KN.ui.toast(`準備できませんでした（${String((err && err.message) || err)}）`, { long: true });
      return;
    }
    if (!same) {
      KN.ui.toast("棚と食い違う行があったので、外しません（何も変えていません）", { long: true });
      return;
    }
    if ((await KN.backup.take("からだを外す前", { force: true })) === "failed") {
      KN.ui.toast("バックアップを取れなかったので、外しません（何も変えていません）", { long: true });
      return;
    }
    dietReady = Date.now();
    pastReady = 0;   // 「書き出して外す」は一度に一つ
    KN.ui.toast("準備できました");
    render();
  }

  /* 押した流れのまま共有シートへ（saveBackup の手前で await しない）。 */
  function exportAndOutDiet() {
    if (!dietReadyNow()) {
      dietReady = 0;
      KN.ui.toast("もう一度「過去のからだの記録を外す」から");
      render();
      return;
    }
    saveBackup({
      onSaved: async (at) => {
        dietReady = 0;
        try {
          await KN.dietPast.markOut(at);
          KN.motion.fire("success");
          KN.ui.toast("過去のからだの記録を外しました");
        } catch (err) {
          console.error(err);
          KN.ui.toast("書き出しましたが、外せませんでした（何も変えていません）", { long: true });
        }
      },
    });
  }

  async function putBackDiet() {
    const ok = await KN.ui.confirm({
      title: "過去のからだの記録を戻しますか？",
      message: "記録にも書き戻します。",
      okLabel: "戻す",
    });
    if (!ok) return;
    if (!dietFits()) {
      KN.ui.toast("記録の置き場に入りきらないので、戻せません（何も変えていません）", { long: true });
      return;
    }
    try {
      KN.ui.toast(await KN.dietPast.putBack()
        ? "過去のからだの記録を戻しました"
        : "記録の置き場に入りきらないので、戻せませんでした（外したままです）", { long: true });
    } catch (err) {
      console.error(err);
      KN.ui.toast("戻しきれませんでした（外したままです）", { long: true });
    }
    render();
  }

  /* 置きかえる操作（戻す・記録から外す）の行（意7b、見本 06）。刷り色の字は「その場で済む」保存・確かめるだけにし、
     いまの記録を置きかえるものは墨の字と絵で、一枚のいちばん下の束に分ける（P2-5：同じ色では、色でも場所でも分かれなかった）。 */
  function inkRow(o) {
    return navRow({ ...o, lead: "icon", tint: "var(--c-text-2)" });
  }

  /* 写しの端末（js/replica.js）：この端末の記録は隠れているので、バックアップとこの端末の行は出さない。Dropbox（写しを
     切る口）は根っこの頭の一行から——ここから指すと道が二つになる（docs/settings.md「一つの道」）。 */
  const replicaNote = () => (KN.replica && KN.replica.on() ? [foot("iPhone の写しを見ています。")] : null);

  /** バックアップ（一枚に）：保存・確かめる／この端末／戻す。
      **戻す道は全部ここ**（ファイル・自動バックアップ・Dropbox・さっき消したもの）。保存・復元の中身
      （saveBackup・restoreText・openSnapshots・openDropboxBackups…）は一つも変えていない——置き場所と題だけ。
      言葉はバックアップに揃える（利用者が選んだ）。 */
  function keepRows() {
    const rep = replicaNote();
    if (rep) return rep;
    const file = importInput();
    const verify = verifyInput();
    const snaps = KN.backup.list();
    const gone = store.goneList();
    const last = exportSub();
    const db = KN.dropbox ? KN.dropbox.status() : null;
    const spares = KN.spare ? KN.spare.list() : [];
    return [
      card(
        navRow({ title: "バックアップを保存", act: true, onTap: saveBackup }),
        navRow({ title: "バックアップを確かめる", act: true, onTap: () => verify.click() })
      ),
      foot(last ? `${last}。` : ""),
      card(navRow({ title: "この端末", value: roomPart(KN.backup.usage()), onTap: () => go("device") })),
      head("戻す——いまの記録を置きかえる"),
      card(
        inkRow({ ico: "paper", title: "ファイルから戻す", onTap: () => file.click() }),
        /* この端末の中の自動バックアップ。一覧の紙から、選んで戻す。数は出さない（題が電話の幅で一行に
           収まるように。数は「この端末」の一枚に）。無ければ薄く、押すと「まだ…ありません」。 */
        inkRow({ ico: "clock", title: "自動バックアップから戻す", off: !snaps.length, onTap: openSnapshots }),
        /* つないでいなければ薄く、押せば先にすることを言う（つなぐのは設定のいちばん上の Dropbox）。 */
        db ? inkRow({
          ico: "cloud", title: "Dropbox から戻す", off: !db.connected,
          onTap: db.connected ? openDropboxBackups : () => KN.ui.toast("先に Dropbox をつないでください（設定のいちばん上）"),
        }) : null,
        /* 予備（js/spare.js。保4）：端末の中の三つ目の置き場。置けた日があるときだけ。 */
        spares.length ? inkRow({ ico: "copy", title: "予備から戻す", onTap: openSpares }) : null,
        gone.length ? inkRow({ ico: "trash", title: "さっき消したもの", value: `${gone.length}件`, onTap: openGone }) : null
      ),
      file,
      verify,
    ];
  }

  /** この端末（バックアップの「›」の先）：中身と、記録を軽くする二つ（日記・過去のやることを記録から外す。段2の2b・R26）。
      点検は「困ったとき」へ移した（troubleRows）。 */
  function deviceRows() {
    const rep = replicaNote();
    if (rep) return rep;
    const out = [...diaryOutRows(), ...todoOutRows(), ...dietOutRows()];
    return [
      ...usageRows(KN.backup.usage()),
      ...(out.length ? [head("記録から外す"), card(...out)] : []),
      outReadyNow() || pastReadyNow() || dietReadyNow() ? foot("書き出せたら外します。") : null,
    ];
  }

  /* 日記の取り込み（D7）。取り込み道具の README が「設定 → archive → 日記を取り込む」と案内している口（archive の一枚だけ）。
     ファイルを選ぶ欄は行のあと（行どうしの仕切りを切らないように）。 */
  const DIARY_IN_NOTE = "日記は、本文の無い日と書き足した日に入れます。";
  function dailyImportRows() {
    const diaryFile = diaryImportInput();
    const asksFile = asksImportInput();
    const asks = KN.store.get().asks.length;
    return [
      navRow({ title: "日記を取り込む", act: true, onTap: () => diaryFile.click() }),
      navRow({ title: "日記の抜けを探す", act: true, onTap: openDiaryGaps }),
      navRow({ title: "問いの元を取り込む", act: true, value: asks ? `${asks}問` : "なし", onTap: () => asksFile.click() }),
      askNoRow(),
      diaryFile,
      asksFile,
    ].filter(Boolean);
  }

  /* ---------------- Dropbox（js/dropbox.js。根っこの頭の一行から） ----------------

     つなぐまでは三行（App key・ゆるす・コードを貼る）。つないだあとは、
     最後に送った時刻と、いま送る・ノートの同期・小窓・職場PC・切る。送る中身と溜まり方は
     docs/storage.md の「Dropbox へ送る」。 */

  function whenText(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  }

  function dropboxRows() {
    const db = KN.dropbox;
    const s = db.status();
    if (!s.connected) {
      db.prepare();
      return [
        fieldCard({
          label: "App key", value: s.appKey, placeholder: "App Console の英数字",
          onSave: (v) => { db.setAppKey(v); render(); },
        }),
        card(
          /* App key が無いあいだの二行は薄く（前は値の欄に「App key が要ります」と書き、題が二行に割れていた）。
             押せば何が先かを知らせる。 */
          navRow({
            ico: "route", tint: TINT.data, title: "Dropbox でゆるす", off: !s.appKey,
            onTap: () => {
              const url = db.authUrl();
              if (!url) {
                KN.ui.toast(s.appKey ? "用意しています。少し待ってから、もう一度押してください" : "先に App key を入れてください");
                return;
              }
              window.open(url, "_blank", "noopener");
            },
          }),
          navRow({
            ico: "check", tint: TINT.data, title: "出てきたコードを貼る", off: !s.appKey, act: true,
            onTap: async () => {
              if (!s.appKey) { KN.ui.toast("先に App key を入れてください"); return; }
              if (!db.authUrl()) { KN.ui.toast("先に「Dropbox でゆるす」を"); return; }
              const code = await KN.ui.prompt({ title: "Dropbox のコード", label: "コード", okLabel: "つなぐ" });
              if (code == null || !String(code).trim()) return;
              try {
                const r = await db.finish(code);
                KN.ui.toast(r === "sent" ? "つなぎました。最初のバックアップを送りました" : "つなぎました");
              } catch (err) {
                KN.ui.toast("つなげませんでした（" + ((err && err.message) || err) + "）");
              }
              render();
            },
          })
        ),
        ...(s.needsAuth ? [foot("Dropbox の側でつながりが外れました。もう一度ゆるして、コードを貼ってください。")] : []),
      ];
    }
    /* 写しの端末（docs/desk.md「段15」）。入れるのは控えを送っていない端末だけ。写しのあいだは送る・戻すを出さない。 */
    const rep = KN.replica;
    const mirror = rep && (rep.on() || !s.sender) ? card(switchRow({
      title: "iPhone の写しを見る", on: rep.on(), onTap: (v) => (v ? rep.enable() : rep.disable()),
    })) : null;
    /* 同期の部屋は連携から（前はここにも畳んだ入口があった。道は一つ）。 */
    if (rep && rep.on()) {
      return [mirror, foot(rep.at() ? `${whenText(rep.at())}のバックアップ` : "読んでいます"), card(cutRow())];
    }
    const last = s.lastAt ? `最後に送ったのは${whenText(s.lastAt)}。` : "まだ送っていません。";
    const err = s.error ? `${whenText(s.errorAt)}に送れませんでした（${s.error}）。` : "";
    /* 控えを送るのは一台だけ（js/dropbox.js「控えを送る端末は一台だけ」）。ほかの端末は役を取れるだけ。
       役が決まる前（戻した直後の空の端末など）に「いま送る」を押すと、送らずに役が「ほか」になり14日黙るので出さない（守2）。
       降りた端末（sender が false）は、前に送っていても取り戻す口を出す（「いま送る」では取り戻せない）。 */
    const send = s.main || (s.lastAt && s.sender)
      ? navRow({
        ico: "upload", tint: TINT.data, title: "いま送る", act: true,
        onTap: async () => {
          const r = await db.sync();
          KN.ui.toast(r === "sent" ? "送りました" : r === "same" ? "前に送ったものと同じです"
            : r === "empty" ? "記録が空なので送りません" : r === "other" ? "バックアップはほかの端末から送っています" : "送れませんでした");
          render();
        },
      })
      : navRow({
        ico: "upload", tint: TINT.data, title: "この端末から送る", act: true,
        onTap: async () => {
          const ok = await KN.ui.confirm({
            title: "この端末から送りますか？",
            message: "Dropbox の最新のバックアップを、この端末の記録で上書きします。ほかの端末からは送らなくなります。",
            okLabel: "送る",
          });
          if (!ok) return;
          const r = await db.claim();
          KN.ui.toast(r === "sent" ? "送りました" : r === "empty" ? "記録が空なので送りません" : "送れませんでした");
          render();
        },
      });
    /* Dropbox の使いみちは全部この一枚に：バックアップを送る・ノートの同期・小窓・職場PC。
       Dropbox から戻すは「バックアップ › 戻す」（戻す道を一か所に）。 */
    const notes = S.notesSyncRowList ? S.notesSyncRowList() : [];
    return [
      card(send),
      foot(s.sender ? last + err : "バックアップはほかの端末から送っています。"),
      mirror,
      ...(notes.length ? [head("ノート"), card(...notes)] : []),
      /* 小窓（ホーム画面のショートカットの小窓。docs/todo-items.md 段4）。「仕事だけ」は写しているときだけ効くので、
         そのときだけ出す。組み方の行は、四角の付く行どうしで別のカードに（字の頭を揃える）。 */
      head("小窓"),
      card(
        switchRow({
          title: "小窓へ写す", on: store.get().settings.glance === true,
          onTap: (v) => { store.update((x) => { x.settings.glance = v; }); if (v) db.glance(true); },
        }),
        store.get().settings.glance === true ? switchRow({
          title: "仕事のやることだけ", on: store.get().settings.glanceWork !== false,
          onTap: (v) => { store.update((x) => { x.settings.glanceWork = v; }); db.glance(true); },
        }) : null
      ),
      card(navRow({ ico: "calendar", tint: TINT.sync, title: "小窓の組み方", onTap: () => go("glanceHow") })),
      /* PC から（docs/todo-items.md 段4の③）。入れた端末で足したやることは、用事にせず受け箱へ。
         題は「受け箱へ置く」だと何の行か分からなかった（2026年10月24日、利用者）——PC で入れる行だと言う。 */
      head("PC"),
      card(switchRow({
        title: "この端末は職場PC", on: store.get().settings.inboxPost === true,
        onTap: (v) => { store.update((x) => { x.settings.inboxPost = v; }); },
      })),
      card(cutRow()),
    ];
  }

  function cutRow() {
    return dangerRow({
      ico: "close", title: "Dropbox とのつながりを切る",
      onTap: async () => {
        const ok = await KN.ui.confirm({
          title: "つながりを切りますか？",
          message: "これからは送りません。Dropbox に置いたファイルはそのまま残ります。",
          okLabel: "切る", danger: true,
        });
        if (!ok) return;
        await KN.dropbox.disconnect();
        render();
      },
    });
  }

  /* Dropbox の控えから戻す（B2。js/dropbox.js の backups / download）。端末ごと
     失った日に、ファイル App を通らずに。並びを見せ、押したものを読んで、ファイルの
     復元と同じ確かめ（restoreText）へ。 */
  async function openDropboxBackups() {
    let list = null;
    try {
      list = await KN.dropbox.backups();
    } catch (err) {
      KN.ui.toast(`Dropbox を読めませんでした（${String((err && err.message) || err)}）`, { long: true });
      return;
    }
    if (!list.length) { KN.ui.toast("Dropbox にバックアップがありません"); return; }
    const body = node(html`<div class="stack"><div class="rows js-dbx"></div></div>`);
    const rows = body.querySelector(".js-dbx");
    let h = null;
    list.forEach((f) => {
      const row = copyRow(f.at, f.day, lastDay(rows), f.latest ? "最新" : "");
      row.addEventListener("click", async () => {
        if (rows.dataset.busy) return;   // 二度押しで読みと確かめの紙が二度出ていた
        rows.dataset.busy = "1";
        let text = "", ok = false;
        try {
          text = await KN.dropbox.download(f.path);
          ok = await restoreText(text);
        } catch (err) {
          KN.ui.toast(`読み込めませんでした（${String((err && err.message) || err)}）`, { long: true });
          return;
        } finally { delete rows.dataset.busy; }
        if (!ok) return;
        if (h) h.close();
        /* ノートを合わせたあと、参照があって手元に無い画像だけ Dropbox から読む（段5）。 */
        if (KN.noteImg) KN.noteImg.pullMissing().catch(() => {});
      });
      rows.append(row);
    });
    h = KN.ui.sheet({ title: "Dropbox のバックアップ", content: body });
  }

  /* 予備（js/spare.js。保4）：日付の一覧から、いつもの確かめの紙（restoreText。Dropbox から戻すのと同じ道）へ。 */
  function openSpares() {
    const list = KN.spare.list();
    if (!list.length) { KN.ui.toast("予備がありません"); return; }
    const body = node(html`<div class="stack"><div class="rows js-spare"></div></div>`);
    const rows = body.querySelector(".js-spare");
    let h = null;
    list.forEach((f) => {
      const row = copyRow(f.at, f.day, lastDay(rows));
      row.addEventListener("click", async () => {
        if (rows.dataset.busy) return;
        rows.dataset.busy = "1";
        let ok = false;
        try {
          ok = await restoreText(await KN.spare.read(f.day));
        } catch (err) {
          KN.ui.toast(`読み込めませんでした（${String((err && err.message) || err)}）`, { long: true });
          return;
        } finally { delete rows.dataset.busy; }
        if (!ok) return;
        if (h) h.close();
        if (KN.noteImg) KN.noteImg.pullMissing().catch(() => {});
      });
      rows.append(row);
    });
    h = KN.ui.sheet({ title: "予備のバックアップ", content: body });
  }

  /* 「データを消す」の一段（ダイエットの記録を消す・サンプルを入れる・すべて削除）は
     外しました（2026年10月5日）。消したい時は無い——戻せない操作の入口を持たない。 */

  /* ---------------- 週に一度の控え（2026年10月8日） ---------------- */

  /* 手で書き出してから7日たったら、押すまで残るトーストを一日に一度。「保存」は
     「バックアップを保存」と同じ共有シート（押した流れのまま）——iCloud Drive など、
     Dropbox と別の場所に置いてもらうためなので、Dropbox に届いた時刻は数えません。
     歯車の点（R25）の「トーストは出さない」の、利用者が決めた例外（docs/storage.md）。
     出した日は store の外の鍵に（その日を過ぎるまで出さない）。 */
  const NUDGE_DAYS = 7, NUDGE_WAIT = 4000, NUDGE_KEY = "kn-export-nudge";

  function nudgeDue(now) {
    if (!KN.backup.worthKeeping()) return false;
    const last = KN.backup.lastExportAt();
    const t = last ? new Date(last).getTime() : NaN;
    return !isFinite(t) || Math.floor((now - t) / 86400000) >= NUDGE_DAYS;
  }

  function nudge() {
    if (document.visibilityState !== "visible") return;
    /* iPhone だけ。パソコン・iPad（Mac を名乗る）では出さない（利用者が決めた）。 */
    if (!/iPhone/.test(navigator.userAgent || "")) return;
    /* 読み終える前は saveBackup が断るので、出さない（次に前へ出たとき）。 */
    if ((KN.diaryIdb && !KN.diaryIdb.settled()) || (KN.notes && !KN.notes.settled())) return;
    const day = KN.util.todayKey();
    try {
      if ((localStorage.getItem(NUDGE_KEY) || "") >= day || !nudgeDue(Date.now())) return;
      localStorage.setItem(NUDGE_KEY, day);
    } catch (_) { return; /* 覚えられない端末では出さない（開くたびに出てしまうので） */ }
    KN.ui.toast("週に一度のバックアップ", {
      stay: true,
      actions: [{ label: "あとで", onClick: () => {} }, { label: "保存", onClick: () => saveBackup() }],
    });
  }

  /* 日記の写しの突き合わせが済むまで、何度か待ち直す。ready() は呼ばない——まだ
     始まっていなければ始めてしまい、記録の写し（live-idb.js）が先という app.js の順を崩す。 */
  function soon(tries) {
    setTimeout(() => {
      if (tries > 0 && KN.diaryIdb && !KN.diaryIdb.settled()) soon(tries - 1);
      else nudge();
    }, NUDGE_WAIT);
  }
  soon(5);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") soon(2);
  });

  /** 控えを送っていた端末が、黙って役を降りたとき、設定の頭に出す一行（押すと Dropbox の紙＝取り戻す口）。 */
  function senderAlert() {
    const d = KN.dropbox;
    if (!d || !d.status().stepped) return null;
    return card(navRow({ ico: "upload", tint: TINT.warn, title: "この端末からバックアップを送っていません", alert: true, onTap: () => go("dropbox") }));
  }

  Object.assign(S, { keepRows, deviceRows, openAudit, dailyImportRows, diaryGaps, DIARY_IN_NOTE, dropboxRows, nudge, senderAlert });
})();
