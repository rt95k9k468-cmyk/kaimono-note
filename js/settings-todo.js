/* =========================================================
   くらしノート — settings screen：tasks の行（時間割・見直す間隔・カレンダー）と、general の通知
   土台（紙の重なり・行の部品・PAGES）は screen-settings.js。分け方は
   docs/settings.md の「ファイルの分け方」。
   ========================================================= */
(function () {
  "use strict";

  const KN = window.KN;
  const { html, node, haptic } = KN.util;
  const store = KN.store;
  const S = KN.settingsParts;
  const { go, TINT, card, head, foot, navRow, switchRow, pickRow, timeRow, choose, render, copyText } = S;

  /* ---------------- やること ---------------- */

  /* 見直す日（3.0 の B1）。これから・待つ・いつかへ入れたとき、何日あとに見直すか。
     札から選ぶだけ（打たせない）。既定は 2週・1週・1か月（store.reviewDays）。 */
  const REVIEW_PICKS = {
    next: [[7, "1週間"], [14, "2週間"], [28, "4週間"]],
    wait: [[3, "3日"], [7, "1週間"], [14, "2週間"]],
    someday: [[14, "2週間"], [30, "1か月"], [90, "3か月"]],
  };
  const daysLabel = (key, n) => ((REVIEW_PICKS[key].find((p) => p[0] === n) || [n, `${n}日`])[1]);

  /** 見直す間隔（tasks の「›」の先）。三つの棚の日数は、行の値のところで選ぶ。
      節気に揃える（roadmap-3.1 の K3）も、日数と同じ話なのでここに。オンのときだけ、いま入れたら付く日を下に
      （説明の代わりの事実）。 */
  function reviewRows() {
    const s = store.get().settings;
    const d = store.reviewDays();
    const pick = (key, label) => pickRow({
      title: label, value: daysLabel(key, d[key]),
      onTap: () => choose({
        title: label, value: String(d[key]),
        options: REVIEW_PICKS[key].map(([n, l]) => ({ id: String(n), label: l })),
        onPick: (id) => {
          store.update((x) => { x.settings.reviewDays = { ...store.reviewDays(), [key]: Number(id) }; });
        },
      }),
    });
    return [
      card(pick("next", "日付なし"), pick("wait", "待ち"), pick("someday", "いつか")),
      /* 畳んだ面（util.js の FOLDED）。オンのあいだは切れるように出す。 */
      KN.util.folded("sekki") && s.reviewSekki !== true ? null : card(
        switchRow({
          title: "二十四節気の初日に合わせる", on: s.reviewSekki === true,
          onTap: (v) => {
            store.update((x) => { x.settings.reviewSekki = v; });
            KN.motion.fire("select");
          },
        })
      ),
      s.reviewSekki === true ? foot((() => {
        const md = (k) => k.slice(5).split("-").map(Number).join("/");
        const one = ([l, k]) => html`<span class="set-nw">${l} ${md(store.reviewFrom(k))}</span>`;
        return html`${one(["日付なし", null])}・${one(["待ち", "wait"])}・${one(["いつか", "someday"])}`;
      })()) : null,
    ];
  }

  /* 今日の面の、横一本の帯（screen-todo.js の dayStrip）。既定は出さない：選んだときだけ `todoRoad: true` を書く
     （下は `todoRoadAt: "below"`）。前に選んだ人の記録はそのまま効く。 */
  const ROAD = [
    { id: "above", label: "上に表示" },
    { id: "below", label: "下に表示" },
    { id: "off",   label: "表示しない" },
  ];
  function roadRow(s) {
    const at = s.todoRoad !== true ? "off" : s.todoRoadAt === "below" ? "below" : "above";
    return pickRow({
      title: "1日の概要", value: ROAD.find((r) => r.id === at).label,
      onTap: () => choose({
        title: "1日の概要", value: at, options: ROAD,
        onPick: (v) => {
          store.update((x) => {
            x.settings.todoRoad = v !== "off";
            if (v === "below") x.settings.todoRoadAt = "below";
            else if (v === "above") delete x.settings.todoRoadAt;
          });
        },
      }),
    });
  }

  /** 一日の枠。時間割はこの幅の中に組み、空き時間もここから数えます（時間割を切っていても、
      「今日に入れる」と「今日は半分」が使うので、いつも出す）。行の値を押せば車輪が出て、
      決めればその場で預かる。 */
  function spanRows(s) {
    const P = KN.plan;
    const start = s.dayStart || P.DEFAULT_START;
    const end = s.dayEnd || P.DEFAULT_END;
    /* 終わりが始まりより前なら、一日が裏返ります。組めないので受け取らない
       ——黙って受け取って空きが負になるより、その場で言うほうが親切です。 */
    const put = (key, v) => {
      if (!KN.util.isTime(v)) return;
      const a = key === "dayStart" ? v : start;
      const b = key === "dayEnd" ? v : end;
      if (P.toMin(b) <= P.toMin(a)) { KN.ui.toast("終了時刻は開始時刻より後にしてください"); return; }
      store.update((x) => { x.settings.dayStart = a; x.settings.dayEnd = b; });
      KN.motion.fire("save");
    };
    return [
      timeRow({ title: "1日の開始時刻", value: start, onPick: (v) => put("dayStart", v) }),
      timeRow({ title: "1日の終了時刻", value: end, onPick: (v) => put("dayEnd", v) }),
    ];
  }

  /* 根っこの束：時間割（見方と一日の枠）・見直す日・知らせ（通知・カレンダー）・取り込み（Google・誕生日）・
     置き直しの控え。一日の始まりと終わりを「一日の道」の見出しの下に置くと、道の設定に見える。 */
  /** daily の一枚（根っこの入口「daily」、id は tasks）。一枚に：時間割 → 見直す間隔（その場で選ぶ）→ 記録 → 取り込み →
      買うもの（席は下の帯と同じ五つ）。
      通知は「通知・ロック」、カレンダーと誕生日のショートカットは「連携」へ。 */
  function tasksPageRows() {
    const s = store.get().settings;
    const timeline = s.todoTimeline !== false;
    return [
      head("タイムライン"),
      card(
        switchRow({
          title: "今日をタイムラインで表示", on: timeline,
          onTap: (v) => {
            store.update((x) => { x.settings.todoTimeline = v; });
            render();
            KN.motion.fire("select");
          },
        }),
        timeline ? roadRow(s) : null,
        ...spanRows(s)
      ),
      head("見直しの間隔"),
      ...reviewRows(),
      /* 崩れ方の事実（3.0 の D1）。並べるだけ。前の名は「置き直しの控え」（控えはバックアップの言葉と重なった）。 */
      KN.util.folded("slips") ? null : head("記録"),
      KN.util.folded("slips") ? null : card(navRow({ title: "日時変更の記録",
        value: (() => { const f = store.slipFacts(); return f.todos ? `${f.todos}件` : ""; })(),
        onTap: () => go("slips") })),
      ...(tasksImportRows().length ? [head("取り込み"), card(tasksImportRows())] : []),
      ...S.shoppingPageRows(),
    ];
  }

  /** Google から（js/google-import.js）。取り消しは取り込みがあるときだけ。daily の一枚だけに出す。 */
  function tasksImportRows() {
    if (KN.util.folded("googleImport") || !KN.googleImport) return [];
    const batches = store.googleBatches();
    return [
      navRow({ title: "外部アプリから取り込む", onTap: () => KN.googleImport.open() }),
      batches.length
        ? navRow({ title: "取り込みを取り消す", value: `${batches[0].n}件`, act: true,
          onTap: () => KN.googleImport.undo().then(render) })
        : null,
    ].filter(Boolean);
  }

  /** 通知（general の「›」の先）。 */
  function notifyRows() {
    const s = store.get().settings;
    /* 時刻のお知らせ。何をするかは**カードの下**で言います——「通知」と
       だけ書くと「19:30 に鳴る」と読まれますが、アプリを閉じているあいだは
       鳴りません。そこを言うかどうかが、機能と、黙って裏切るものの差です。 */
    const notify = KN.notify;
    const canNotify = notify && notify.supported() && !(KN.replica && KN.replica.guest());   // 鳴らすのは iPhone だけ（docs/sync.md 対2）
    const notifyOn = canNotify && notify.enabled();
    const notifyBlocked = canNotify && notifyOn && notify.blocked();
    const bellCan = canNotify && !!KN.bell && KN.bell.available();
    const bellOn = bellCan && s.todoBell === true;

    return [
      canNotify ? card(
        switchRow({
          title: "やることの時刻に通知", on: notifyOn,
          onTap: async (v) => {
            if (!v) { notify.disable(); render(); return; }
            const ok = await notify.enable();
            render();
            if (!ok) KN.ui.toast("端末の設定で通知が許可されていないため、オンにできませんでした");
          },
        })
      ) : null,
      canNotify && !bellOn ? foot(notifyBlocked
        ? "端末の設定で通知を許可してください。"
        : "アプリを閉じているあいだは通知されません。") : null,
      /* 閉じていても鳴らす（js/bell.js）。中継所があって、時刻のお知らせが
         入っているときだけ出します。**既定はオフ**——時刻を端末の外へ出すのは、
         利用者が入れたときだけにするため。 */
      bellCan ? card(
        switchRow({
          title: "アプリを閉じていても通知", on: bellOn,
          onTap: async (v) => {
            if (!v) { await KN.bell.stop(); render(); return; }
            const res = await KN.bell.start();
            render();
            if (!res.ok) {
              KN.ui.toast(res.reason === "old"
                ? "中継サーバーのコードが古いため、オンにできません。新しいコードに更新してください"
                : res.reason === "push"
                  ? "この端末では、アプリを閉じているあいだの通知を受け取れません"
                  : "中継サーバーに接続できませんでした");
            }
          },
        })
      ) : null,
      bellCan && bellOn ? foot(notifyBlocked
        ? "端末の設定で通知を許可してください。"
        : "7日間アプリを開かないと停止します。") : null,
      ...badgeRows(),
    ];
  }

  /* ホーム画面のアイコンの数（iPhone でも「通知」の中）。
     出せる端末でだけ——ブラウザのタブでは API そのものが無く、**何も起きないスイッチは、無いより悪い**。
     「オン」なのに出ていない（iOS は許可を黙って落とすことがある）ときは、カードの下で言う。 */
  function badgeRows() {
    const badge = KN.app.appBadge;
    if (!badge || !badge.supported()) return [];
    const on = badge.enabled();
    return [
      card(switchRow({
        title: "アイコンにバッジを表示", on,
        onTap: async (v) => {
          haptic();
          if (!v) { badge.disable(); render(); return; }
          const ok = await badge.enable();
          render();
          if (!ok) KN.ui.toast("端末の設定で通知が許可されていないため、オンにできませんでした");
        },
      })),
      on && badge.blocked && badge.blocked() ? foot("端末の設定で通知を許可してください。") : null,
    ];
  }

  /** カレンダー（tasks の「›」の先）。行はショートカット App のある端末だけに出ます。 */
  function calRows() {
    const s = store.get().settings;
    return [
      /* 「カレンダーに入れる」の近道（docs/todo-items.md の「カレンダーに入れる」）。
         **既定はオフ**——手順を組む前にオンにすると、押しても「ショートカットが
         見つかりません」になるので。組み方はすぐ下の「›」の先。 */
      card(
        switchRow({
          title: "ショートカットで追加", on: s.calShortcut === true,
          onTap: (v) => {
            store.update((x) => { x.settings.calShortcut = v; });
            KN.motion.fire("select");
          },
        })
      ),
      foot("先に「ショートカットの作り方」に沿って、ショートカットを2つ作成してください。"),
      /* 四角の付く行は別のカードに（スイッチと一枚に混ぜると、字の頭が揃わない）。 */
      card(navRow({ ico: "calendar", tint: TINT.sync, title: "ショートカットの作り方", onTap: () => go("calHow") })),
    ];
  }

  /** ショートカットの組み方。アプリから渡すもの（KN.ics.shortcutText）と
      一対なので、キーの名前を変えるときは両方を。

      書き方は**端末に出る字のとおり**（iOS 17・18 の日本語表記）。二本（時刻あり・終日）
      の一本道——「if文」で分ける一本は分かりにくい。二本目は複製して一か所変えるだけ。 */
  function calHowRows() {
    const one = KN.ics.SHORTCUT, day = KN.ics.SHORTCUT_DAY;
    const nameCard = node(html`
      <div class="set-card is-pad">
        <div class="diet-relaykey"><code>${one}</code></div>
        <button type="button" class="btn btn-soft btn-block js-copy1 mt-2">
          1つ目の名前をコピー
        </button>
        <div class="diet-relaykey mt-3"><code>${day}</code></div>
        <button type="button" class="btn btn-soft btn-block js-copy2 mt-2">
          2つ目の名前をコピー
        </button>
      </div>
    `);
    nameCard.querySelector(".js-copy1").addEventListener("click", () => copyText(one, "名前"));
    nameCard.querySelector(".js-copy2").addEventListener("click", () => copyText(day, "名前"));
    const first = node(html`
      <div class="set-card is-pad">
        <ol class="diet-steps">
          <li>「ショートカット」アプリを開き、下の<b>「ショートカット」</b>タブで、右上の<b>＋</b>をタップします</li>
          <li>いちばん上の<b>「新規ショートカット」</b>をタップし、<b>「名前を変更」</b>で名前を <b>${one}</b> に変更します（上のボタンでコピーしてペーストすると確実です）</li>
          <li>下の検索欄（<b>「アクションを検索」</b>）に <b>辞書</b> と入力し、表示された<b>「入力から辞書を取得」</b>をタップします</li>
          <li>追加されたアクションの青い文字<b>「入力」</b>をタップし、<b>「ショートカットの入力」</b>を選びます。「ショートカットの入力 から辞書を取得」と表示されれば完了です</li>
          <li>もう一度、下の検索欄に <b>カレンダー</b> と入力し、<b>「新規予定を追加」</b>をタップします</li>
          <li>「新規予定を追加」の青い文字<b>「タイトル」</b>をタップし、キーボードの上に表示される<b>「辞書」</b>をタップします（表示されない場合は<b>「変数を選択」</b>をタップし、上の「入力から辞書を取得」をタップします）</li>
          <li>入力された<b>「辞書」</b>をもう一度タップし、メニューの<b>いちばん下</b>にある<b>「キーの値を取得」</b>の欄に <b>title</b> と入力して、<b>「完了」</b>をタップします</li>
          <li>「カレンダー」の右の文字（最初は「全ての予定」など）をタップし、追加先のカレンダー（<b>自宅</b>など）を選びます。この行が表示されていない場合は、先に手順11の「＞」を開きます</li>
          <li>開始日時の欄（最初は「今日 …」など）をタップして中の文字を消し、手順6・7と同じ方法で「辞書」を入力します。キーは <b>start</b> です</li>
          <li>終了日時の欄も同じ方法で入力します。キーは <b>end</b> です</li>
          <li>右下の<b>「＞」</b>（iOS のバージョンによっては<b>「表示を増やす」</b>）をタップして詳細を開きます。<b>「終日」はオフのまま</b>、<b>「作成シートを表示」もオフ</b>にします。<b>「メモ」</b>にも同じ方法で「辞書」を入力し、キーを <b>memo</b> にします（省略できます）</li>
          <li>右上の<b>「完了」</b>をタップします。赤い警告が表示されていても動作します（動作の確認は、このアプリから行ってください）</li>
        </ol>
      </div>
    `);
    const second = node(html`
      <div class="set-card is-pad">
        <ol class="diet-steps">
          <li>「ショートカット」タブの一覧で、作成した<b>「${one}」を長押し</b>し、<b>「複製」</b>をタップします</li>
          <li>複製されたほう（名前の後ろに<b> 1</b> が付いたもの）を開き、いちばん上の名前をタップして、<b>「名前を変更」</b>で <b>${day}</b> に変更します</li>
          <li>「新規予定を追加」の<b>「＞」</b>（または「表示を増やす」）を開き、<b>「終日」をオン</b>にします。ほかは変更しません</li>
          <li>右上の<b>「完了」</b>をタップします</li>
        </ol>
      </div>
    `);
    return [
      head("名前"),
      nameCard,
      head("1つ目（時刻のある予定）"),
      first,
      head("2つ目（終日の予定）"),
      second,
      foot("作成したら、「ショートカットで追加」をオンにしてください。キーは半角の小文字で入力します。"),
    ];
  }

  /** 誕生日の一覧を書くショートカットの組み方（連絡先の置き場所に関わらず、iPhone の連絡先から）。
      アプリは一行に一人の「名前,日付」を読む（google-import.js の parseBirthdayText）。書き方は端末に出る字のとおり。 */
  function birthHowRows() {
    const steps = node(html`
      <div class="set-card is-pad">
        <ol class="diet-steps">
          <li>「ショートカット」アプリを開き、下の<b>「ショートカット」</b>タブで、右上の<b>＋</b>をタップし、名前を<b>誕生日</b>などに変更します</li>
          <li>下の検索欄（<b>「アクションを検索」</b>）に <b>連絡先</b> と入力し、<b>「連絡先を検索」</b>をタップします（全員を対象にするため、条件は付けません）</li>
          <li><b>繰り返す</b> と入力し、<b>「それぞれを繰り返す」</b>をタップします</li>
          <li>繰り返しの中に<b>「テキスト」</b>を追加します。欄をタップし、キーボードの上の<b>「変数を選択」</b>から<b>「繰り返しの項目」</b>を選びます。入力された項目をタップして、<b>「名前」</b>を選びます</li>
          <li>続けて半角の <b>,</b>（カンマ）を入力し、もう一度「繰り返しの項目」を追加して、今度は<b>「誕生日」</b>を選びます</li>
          <li>繰り返しの<b>外</b>（終了の行の下）に<b>「テキストを結合」</b>を追加し、区切りを<b>「新しい行」</b>にします</li>
          <li><b>ファイル</b> と入力し、<b>「ファイルを保存」</b>を追加します。<b>「保存先を確認」</b>はオンのまま、右上の<b>「完了」</b>をタップします</li>
          <li>一覧で、作成したショートカットをタップします。保存画面が表示されたら、「このiPhone内」などに <b>.txt</b> 形式で保存します</li>
          <li>くらしノートの<b>「外部アプリから取り込む」</b>で、保存した .txt を選びます。「誕生日」の件数が表示されれば成功です</li>
        </ol>
      </div>
    `);
    return [
      head("作り方"),
      steps,
      foot("誕生日が登録されていない人は取り込まれません。年のない誕生日は取り込めます。うまくいかない場合は、保存した .txt の各行が「名前,誕生日」の形になっているか確認してください。"),
    ];
  }

  /** 小窓（ショートカットのウィジェット）の組み方。Dropbox の glance.json を読んで出す
      （docs/todo-items.md 段4）。書き方は calHowRows と同じく端末に出る字のとおり。 */
  function glanceHowRows() {
    const file = "glance.json";
    const nameCard = node(html`
      <div class="set-card is-pad">
        <div class="diet-relaykey"><code>${file}</code></div>
        <button type="button" class="btn btn-soft btn-block js-copy mt-2">ファイル名をコピー</button>
      </div>
    `);
    nameCard.querySelector(".js-copy").addEventListener("click", () => copyText(file, "名前"));
    const steps = node(html`
      <div class="set-card is-pad">
        <ol class="diet-steps">
          <li>「ショートカット」アプリを開き、下の<b>「ショートカット」</b>タブで、右上の<b>＋</b>をタップし、名前を<b>今日の予定</b>などに変更します</li>
          <li>下の検索欄（<b>「アクションを検索」</b>）に <b>ファイル</b> と入力し、<b>「ファイルを取得」</b>をタップします</li>
          <li><b>「ファイルピッカー」</b>を<b>「パス」</b>に切り替え（または<b>「ファイルが見つからないときはエラー」</b>の隣の矢印を開き）、Dropbox の<b>「アプリ」</b>フォルダの中の、このアプリのフォルダにある <b>${file}</b> を選びます</li>
          <li><b>辞書</b> と入力し、<b>「入力から辞書を取得」</b>をタップします</li>
          <li><b>繰り返す</b> と入力し、<b>「それぞれを繰り返す」</b>をタップします。入力には、辞書の<b>「キーの値を取得」</b>（キーは <b>events</b>）を指定します</li>
          <li>繰り返しの中に<b>「テキスト」</b>を追加し、「キーの値を取得」で <b>time</b> と <b>name</b> を並べます（間は半角スペース）</li>
          <li><b>marks</b> でも同じ繰り返しを作成します（中には <b>name</b> ではなく、項目をそのまま入れます）</li>
          <li>最後に<b>「テキストを結合」</b>で全体を改行でつなぎます。末尾には、<b>「日付をフォーマット」</b>で <b>at</b> を時刻にして、「◯時現在」と追加します</li>
          <li><b>「結果を表示」</b>を追加し、右上の<b>「完了」</b>をタップします</li>
          <li>ホーム画面を長押しし、<b>「編集」</b>→<b>「ウィジェットを追加」</b>→<b>「ショートカット」</b>の順にタップして、作成したショートカットのウィジェットを追加します</li>
        </ol>
      </div>
    `);
    return [
      head("ファイル名"),
      nameCard,
      head("作り方"),
      steps,
      foot("先に、Dropbox の設定で「ウィジェットに表示」をオンにしてください。日付が変わっても、アプリを開くまでは前日の内容のままです。"),
    ];
  }

  /* 置き直しの控え（store.js の「崩れ方の事実」）。この4週間の数を並べるだけ。
     多い・少ない・原因は言わない。値の行は押せない（字だけ）。0 の行は出さない。 */
  function slipRows() {
    const f = store.slipFacts(28);
    const row = (title, value) => node(html`
      <div class="set-row is-fact"><span class="set-title">${title}</span><span class="set-val">${value}</span></div>`);
    if (!f.todos) return [card(row("この4週間に日時を変更したもの", "0件"))];
    const rows = (pairs, unit) => card(pairs.filter(([, n]) => n > 0).map(([k, n]) => row(k, `${n}${unit}`)));
    const three = Object.entries(f.fine.per).reduce((a, [k, n]) => a + (Number(k) >= 3 ? n : 0), 0);   // 「3回目」の札と同じ境目
    return [
      card([row("この4週間に日時を変更したもの", `${f.todos}件（${f.slips}回）`)].concat(three ? [row("3回以上", `${three}件`)] : [])),
      head("変更の種類"),
      rows(Object.keys(SLIP_HOW).map((k) => [SLIP_HOW[k], f.fine.hows[k] || 0]), "回"),
      head("変更前の時刻"),
      rows(Object.entries(f.parts), "回"),
      head("所要時間"),
      rows(Object.entries(f.lens), "件"),
      card(navRow({ ico: "clock", tint: TINT.data, title: "詳細", onTap: () => go("slipsFine") })),
    ];
  }

  /* 分け方を見直す材料。区切らずに並べるだけ。0 の時・長さは出さない。 */
  const SLIP_HOW = { carry: "前日から繰り越した", passed: "時刻を過ぎてから変更した", hand: "自分で後の日に変更した" };
  function slipFineRows() {
    const f = store.slipFacts(28);
    const row = (title, value) => node(html`
      <div class="set-row is-fact"><span class="set-title">${title}</span><span class="set-val">${value}</span></div>`);
    if (!f.todos) return [card(row("この4週間に日時を変更したもの", "0件"))];
    const x = f.fine;
    const hours = Object.keys(x.hours).map(Number).sort((a, b) => ((a + 19) % 24) - ((b + 19) % 24));   // 5時から
    const mins = Object.keys(x.mins).map(Number).sort((a, b) => (a || 1e9) - (b || 1e9));               // 決めていないは後ろ
    const per = Object.keys(x.per).map(Number).sort((a, b) => a - b);
    return [
      head("変更前の時刻"),
      card(hours.map((h) => row(`${h}時台`, `${x.hours[h]}回`)).concat(row("時刻なし", `${x.noTime}回`))),
      head("変更前の曜日"),
      card([1, 2, 3, 4, 5, 6, 0].map((d) => row("日月火水木金土"[d], `${x.dows[d]}回`))),
      head("変更の種類"),
      card(Object.keys(SLIP_HOW).map((k) => row(SLIP_HOW[k], `${x.hows[k] || 0}回`))),
      head("所要時間"),
      card(mins.map((m) => row(m ? `${m}分` : "未設定", `${x.mins[m]}件`))),
      head("1件あたりの回数"),
      card(per.map((n) => row(`${n}回`, `${x.per[n]}件`))),
    ];
  }

  Object.assign(S, { tasksPageRows, tasksImportRows, notifyRows, calRows, calHowRows, glanceHowRows, birthHowRows, slipRows, slipFineRows });
})();
