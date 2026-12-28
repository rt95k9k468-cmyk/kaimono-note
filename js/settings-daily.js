/* =========================================================
   くらしノート — settings screen：daily の一枚（見せ方・表示・季節・書き出し）とロック
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。分け方は
   docs/settings.md の「ファイルの分け方」。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, icon } = KN.util;
  const store = KN.store;
  const S = KN.settingsParts;
  const { card, head, foot, navRow, switchRow, pickRow, choose, render } = S;

  /* ---------------- daily ----------------

     ここにあるのは、**見え方**だけです。何を書くか・何を残すかには一切
     関わりません（daily は評価しない画面なので、目標も達成率もここには
     置きません）。人によって、日誌として使うか、集めるものとして使うかが
     はっきり分かれる画面なので、その分かれ目だけを渡します。 */

  const dailySet = (key, value) => {
    store.update((s) => { s.settings[key] = value; });
    render();
  };

  /** ロック（日記・daily・ノートの鍵。番号は一つ、かけるかは場所ごと。中身は js/lock.js）。
      「通知・プライバシー」の一枚の後半。
      鍵そのものの行（入・ロックするまで・顔と指・番号）を一つの束に、かける場所をもう一つに。 */
  function lockRows() {
    const L = KN.lock;
    if (!L || !L.supported()) return [foot("この端末では使えません。")];
    const done = () => render();
    const on = L.enabled();
    const label = (g) => (g ? `${g / 60}分` : "すぐに");
    /* 顔・指はこの端末で使えるときだけ（分かるまで隠しておく）。 */
    const bio = on ? switchRow({
      title: "Face ID・Touch ID", on: L.hasBio(),
      onTap: (v) => { if (v) L.bioOn().then(done); else { L.bioOff(); done(); } },
    }) : null;
    if (bio) { bio.hidden = true; L.bioAvailable().then((ok) => { bio.hidden = !ok && !L.hasBio(); }); }
    const rows = [card(
      switchRow({ title: "アプリをロック", on, onTap: (v) => (v ? L.turnOn() : L.turnOff()).then(done) }),
      /* 「閉じるまで」では、何が閉じるのかが言えない（iPhone の「パスコードを要求」と同じ話）。 */
      on ? pickRow({
        title: "ロックまでの時間", value: label(L.grace()),
        onTap: () => choose({
          title: "アプリを離れてからロックするまでの時間", value: String(L.grace()),
          options: L.GRACES.map((g) => ({ id: String(g), label: label(g) })),
          onPick: (v) => { store.update((s) => { s.settings.lockGrace = Number(v); }); render(); },
        }),
      }) : null,
      bio,
      on ? navRow({ title: "パスコードを変更", act: true, onTap: () => L.changeCode().then(done) }) : null
    )];
    if (!on) return rows;
    const place = (p, title) => switchRow({ title, on: L.covers(p), onTap: (v) => { L.setPlace(p, v); done(); } });
    rows.push(head("ロックの対象"), card(place("diary", "日記"), place("daily", "daily"), place("notes", "ノート")));
    rows.push(foot("データは暗号化されません。"));
    return rows;
  }

  /** daily の一枚（根っこの入口「daily」の先）。見せ方 → 表示 → 季節 → 書き出しと取り込み。
      daily は評価しないので、
      行の右に数を出さない（docs/settings.md）。 */
  function dailyPageRows() {
    const s = store.get().settings;
    const full = s.logFull !== false;
    const lines = s.logLines === 3 ? 3 : 5;
    const page = s.diaryView === "page";
    return [
      head("日記の表示"),
      card(
        /* 日記の見せ方（思考のホーム。docs/thinking.md）。本文の形はどちらも同じ一つの文字。 */
        pickRow({
          title: "表示形式", value: page ? "1日まとめて" : "時刻ごと",
          onTap: () => choose({
            title: "日記の表示形式", value: page ? "page" : "chat",
            options: [
              { id: "chat", label: "時刻ごと" },
              { id: "page", label: "1日まとめて" },
            ],
            onPick: (v) => dailySet("diaryView", v),
          }),
        }),
        pickRow({
          title: "表示範囲", value: s.dailyScope === "month" ? "1か月" : "1日",
          onTap: () => choose({
            title: "日記の表示範囲",
            value: s.dailyScope === "month" ? "month" : "day",
            options: [
              { id: "day",   label: "1日" },
              { id: "month", label: "1か月" },
            ],
            onPick: (v) => dailySet("dailyScope", v),
          }),
        }),
        /* 数行は終わりから。行数は logLines（3／5、無ければ5）。logFull はそのまま使う。一枚のときだけ効くので、
           時刻ごとのときは出さない（値は消さない）。 */
        !page ? null : pickRow({
          title: "表示行数", value: full ? "全文" : `${lines}行`,
          onTap: () => choose({
            title: "日記の表示行数", value: full ? "full" : String(lines),
            options: [
              { id: "full", label: "全文" },
              { id: "3",    label: "3行" },
              { id: "5",    label: "5行" },
            ],
            onPick: (v) => {
              store.update((st) => {
                st.settings.logFull = v === "full";
                if (v !== "full") st.settings.logLines = Number(v);
              });
              render();
            },
          }),
        })
      ),
      head("表示する項目"),
      card(
        switchRow({
          title: "過去の同じ時期の記録", on: s.showThen !== false,
          onTap: (v) => dailySet("showThen", v),
        }),
        switchRow({
          title: "起床・就寝の時刻", on: s.showDayTimes !== false,
          onTap: (v) => dailySet("showDayTimes", v),
        }),
        switchRow({
          title: "作成・更新の時刻", on: s.showStamps !== false,
          onTap: (v) => dailySet("showStamps", v),
        }),
        weatherRow()
      ),
      /* 何が出るかが題だけでは分からないのは「いまごろ・年々」だけ。天気は出典（CC BY 4.0）と、送るもの。 */
      foot("過去の年の同じ時期の記録を、今日のページに表示します。"),
      KN.weather ? foot("天気は Open-Meteo.com（CC BY 4.0）から取得します。送信するのは、おおよその位置だけです。") : null,
      head("季節"),
      /* 季節の絵（3.0 の E1）。daily の紙の後ろの、候ごとの色と写真（Wikimedia Commons）。既定は入。
         出典は畳んで——CC BY／BY-SA は作者・ライセンス・URL の表示が要る（docs/season-art.md）。広重はノートの設定へ。 */
      card(
        switchRow({
          title: "季節のひとこと", on: s.showSeason !== false,
          onTap: (v) => dailySet("showSeason", v),
        }),
        switchRow({
          title: "季節の写真", on: s.seasonArt !== false,
          onTap: (v) => dailySet("seasonArt", v),
        })
      ),
      foot("「季節のひとこと」は、二十四節気と七十二候を1行で表示します。"),
      /* 出典は写真の一揃い（daily は装いを問わず写真。js/season-art.js）。 */
      !KN.seasonArt || !KN.seasonArt.credits("daily").length ? null
        : S.more("写真の出典", "Wikimedia Commons ／ " + KN.seasonArt.credits("daily")
          .map((c) => `${c.kou}：${c.author}「${c.title}」${c.license}（${c.url}）`).join(" ／ ")),
      head("書き出しと取り込み"),
      card(...dailyExportRows(), ...S.dailyImportRows()),
    ];
  }

  /** 天気の場所（F6 の D3・js/weather.js）。選ぶまでは取りに行かない。場所はこの端末だけ（0.1度に丸める）。 */
  function weatherRow() {
    const W = KN.weather;
    if (!W) return null;
    const p = W.place();
    const set = (v) => { W.setPlace(v); render(); };
    const prefs = () => {
      const body = node(html`<div class="set-choose"></div>`);
      const h = KN.ui.sheet({ title: "天気の場所", content: body });
      W.PREFS.forEach((x) => {
        const row = node(html`<button type="button" class="set-row is-choice"><span class="set-title">${x.name}</span></button>`);
        row.addEventListener("click", () => { KN.motion.fire("select"); h.close(); set(x); });
        body.append(row);
      });
    };
    return pickRow({
      title: "天気", value: p ? (p.name === "今いる場所" ? "現在地" : p.name) : "なし",
      onTap: () => choose({
        title: "天気の場所", value: p ? "on" : "off",
        options: [
          { id: "off", label: "なし" },
          { id: "here", label: "現在地" },
          { id: "pref", label: "都道府県を選択" },
        ],
        onPick: (v) => {
          if (v === "off") set(null);
          else if (v === "pref") prefs();
          else W.here().then(set, () => KN.ui.toast("現在地を取得できませんでした"));
        },
      }),
    });
  }

  /** daily の書き出しの行（daily の一枚と「書き出し」の一枚の両方に出す）。年の本はバックアップの一枚から
      移したもの——中身の大半が daily の積み上げと日記なので（docs/daily.md の「年の本」）。 */
  function dailyExportRows() {
    return [
      navRow({ title: "期間を選んで書き出す", onTap: openRangeExport }),
      navRow({ title: "1年分の日記を書き出す", onTap: () => openYearbook() }),
    ].filter(Boolean);
  }

  /* 月の書き出しには日記の本文が入ります。日記の写し（js/diary-idb.js）の
     突き合わせが済む前は、写しから戻るはずの本文がまだ入っていないことがあり、
     大きな保存場所を読めない日は本文を出さない日です。daily 画面の月の書き出し
     （bodyBlocked）と同じ門。できないときは理由を言って true を返します。 */
  function monthExportBlocked(what = "月の記録", again) {
    /* 日記だけの鍵（js/lock.js）が閉じていれば、開けてから（入口は開けたらそのまま続ける）。 */
    if (KN.lock && KN.lock.hides("diary")) {
      KN.lock.ask().then((ok) => { if (ok && again) again(); });
      return true;
    }
    const b = KN.diaryIdb ? KN.diaryIdb.body() : "ok";
    if (b === "ok") return false;
    if (b === "loading") {
      KN.ui.toast("日記を読み込み中です。少し待ってから、もう一度お試しください");
    } else {
      KN.diaryIdb.retry();
      KN.ui.toast(`日記の保存領域を読み込めないため、${what}を書き出せませんでした`, { long: true });
    }
    return true;
  }

  /* 期間を選んで書き出す（roadmap-2.0 の V22）。始まりと終わりの日を年・月・日の
     ドラムの小窓で選び、その間（両端を含む）を月ぶんと同じ形で。既定は今月の一日から今日。
     本文が入るので、月ぶんと同じ門。読む用だけで、バックアップの形には触れない。 */
  function openRangeExport() {
    if (monthExportBlocked("期間の記録", openRangeExport)) return;
    const U = KN.util;
    let to = U.todayKey();
    let from = `${to.slice(0, 7)}-01`;
    const body = node(html`
      <div class="stack">
        <div class="field"><span class="field-label">開始日</span><button type="button" class="input when-btn js-from"><span class="js-v"></span></button></div>
        <div class="field"><span class="field-label">終了日</span><button type="button" class="input when-btn js-to"><span class="js-v"></span></button></div>
        <div class="field"><span class="field-label">日記</span><span class="field-out js-n"></span></div>
      </div>
    `);
    const fromEl = body.querySelector(".js-from");
    const toEl = body.querySelector(".js-to");
    const foot = node(html`<button class="btn btn-primary btn-block js-go">${icon("download")}書き出す</button>`);
    const paint = () => {
      fromEl.querySelector(".js-v").textContent = U.formatDay(from);
      toEl.querySelector(".js-v").textContent = U.formatDay(to);
      const n = store.exportRange(from, to);
      body.querySelector(".js-n").textContent = `${n.days.length}日`;
      foot.disabled = !n.days.length;
    };
    const span = [Math.min(1990, Number(from.slice(0, 4))), Number(to.slice(0, 4))];
    fromEl.addEventListener("click", () => KN.ui.popDate(fromEl, {
      value: from, label: "開始日", years: span,
      onPick: (day) => { from = day; if (to < from) to = from; paint(); },
    }));
    toEl.addEventListener("click", () => KN.ui.popDate(toEl, {
      value: to, label: "終了日", years: span,
      onPick: (day) => { to = day; if (from > to) from = to; paint(); },
    }));
    paint();
    const handle = KN.ui.sheet({ title: "期間を選んで書き出す", content: body, footer: foot });
    foot.addEventListener("click", () => {
      if (monthExportBlocked("期間の記録")) return;
      downloadJSON(`daily-${from}_${to}.json`, store.exportRange(from, to));
      KN.ui.toast(`${from}〜${to} を書き出しました`);
      handle.close();
    });
  }

  /* ---------------- 年の本（js/yearbook.js） ----------------

     一年ぶんを事実だけの一冊に。選べるのは記録のある年だけ（新しい順）。
     本文が入るので、月ぶんと同じ門（突き合わせの前・読めない日は断る）。
     紙に言うのは中身の種類だけで、数は言いません（daily は数えない）。 */
  function openYearbook(pick) {
    if (monthExportBlocked("1年分の日記", () => openYearbook(pick))) return;
    const list = KN.yearbook.years();
    const body = node(html`
      <div class="stack">
        <div class="field"><span class="field-label">年</span><div class="js-years"></div></div>
        <p class="set-foot is-flush">PDF にするには、印刷画面で「PDF に保存」を選択してください。</p>
      </div>
    `);
    if (!list.length) {
      body.querySelector(".js-years").append(node(html`<p class="diet-note">まだ記録がありません。</p>`));
      KN.ui.sheet({ title: "1年分の日記を書き出す", content: body });
      return;
    }
    /* 棚の背表紙から来たら、その年（構4b）。 */
    let year = list.includes(pick) ? pick : list.includes(KN.util.todayKey().slice(0, 4)) ? KN.util.todayKey().slice(0, 4) : list[0];
    const paint = () => KN.ui.chipRow(body.querySelector(".js-years"),
      list.map((y) => ({ id: y, label: `${y}年` })),
      { activeId: year, onPick: (id) => { year = String(id); paint(); } });
    paint();

    const foot = node(html`
      <div class="btn-row">
        <button class="btn btn-soft js-md grow">${icon("download")}Markdown</button>
        <button class="btn btn-primary js-print grow">${icon("book")}印刷・PDF</button>
      </div>
    `);
    KN.ui.sheet({ title: "1年分の日記を書き出す", content: body, footer: foot });

    foot.querySelector(".js-print").addEventListener("click", () => {
      if (monthExportBlocked("1年分の日記")) return;
      KN.yearbook.print(year);
    });
    foot.querySelector(".js-md").addEventListener("click", () => {
      if (monthExportBlocked("1年分の日記")) return;
      const name = `kurashi-${year}.md`;
      const text = KN.yearbook.markdown(year);
      /* 指で触る端末は共有シートで（ファイルへ保存・メモへ送る）。
         share はタップの流れの中で呼ぶ（手前で await しない）。 */
      const coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      let file = null;
      try { file = new File([text], name, { type: "text/markdown" }); } catch (err) { file = null; }
      if (coarse && file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: name }).catch(() => {});
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      KN.ui.toast(`${year}年の日記を書き出しました`);
    });
  }

  function downloadJSON(name, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  Object.assign(S, { dailyPageRows, dailyExportRows, lockRows, yearbook: openYearbook });
})();
