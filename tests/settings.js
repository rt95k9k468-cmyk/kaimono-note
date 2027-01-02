/* 設定の主な筋（R20）と、困ったときの記録（R23。根っこの「困ったとき」）・使用量の内訳（R24）。

   主な筋：どの歯車からも全部の席が一枚に並ぶ（押した席 → general → 残り）・スイッチを切ると
   記録に入り読み直しても残る・外観で「ダーク」が効いて残る・「›」で潜って戻る。
   困ったときの記録：投げたエラー・約束の断り・保存の失敗が控えに入る（store の外の鍵）・
   続けて同じものは一件にまとめて数える・日記の道のものは種類だけ・50件まで・
   設定の一覧に出てコピーできる・書き出しに乗らない。「データを消す」の口は無い。
   使用量：日記と並べて AI の原文の字数・iPhone の枠の何割か・6割を越えたら一行（色は変えない）。 */
const { open, checker, URL: HOME } = require("./lib");

(async () => {
  const t = checker("settings");
  const { browser, ctx, page, errors } = await open({ unfold: ["monthExport", "calShortcut"] });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(HOME).origin });
  const top = ".set-layer:last-child";
  const rowOf = (text) => page.locator(`${top} .set-row`, { hasText: text }).first();
  const openSettings = async (from) => {
    await page.evaluate((x) => KN.app.showScreen(x), from);
    await page.waitForFunction((x) => KN.app.activeScreen() === x, from);
    await page.evaluate(() => KN.app.showScreen("settings"));
    await page.waitForFunction(() => KN.app.activeScreen() === "settings" && document.querySelector(".set-layer .set-row"));
    await page.waitForTimeout(250);
  };
  /* 一枚が押し出し終わるまで待つ。動いているあいだの押しは、画面がわざと捨てる（二重に積まない。
     screen-settings.js の moving）。決め打ちの待ちは押し出し（2フレーム＋--m-push＋20ms）と競って、まれに捨てられていた。 */
  const layerStill = () => page.waitForFunction(() => !document.querySelector(".set-layer.is-edge-lift"));
  const back = async () => {
    const n = await page.locator(".set-layer").count();
    await layerStill();
    await page.locator(`${top} .set-back, ${top} [aria-label="戻る"]`).first().click();
    await page.waitForFunction((k) => document.querySelectorAll(".set-layer").length < k, n);
    await layerStill();
    await page.waitForTimeout(250);
  };

  /* ---------------- 主な筋 ---------------- */
  /* 根っこは入口だけの一枚（2026年11月5日。12月17日に Dropbox・バックアップ／見た目と操作／五つの席／連携・困ったとき の十一）。
     どの歯車から開いても同じ並び。入口の先の一枚に中身が全部並ぶ。どの一枚にも道は一つ（docs/settings.md「一つの道」）。 */
  const into = async (title) => {
    const n = await page.locator(".set-layer").count();
    await rowOf(title).click();
    await page.waitForFunction((k) => document.querySelectorAll(".set-layer").length > k, n);
    await layerStill();
    await page.waitForTimeout(300);
    return page.locator(top).innerText();
  };
  const ENTRIES = ["Dropbox", "バックアップ", "表示と操作", "通知とロック", "archive", "notes", "daily", "social", "health", "連携", "困ったときは"];
  const entries = () => page.$$eval(`${top} .set-row.has-lead .set-title`, (ts) => ts.map((x) => x.firstChild.textContent.trim()));
  await openSettings("todo");
  const rootText = await page.locator(top).innerText();
  t.check("根っこは入口だけの一枚（十一）", (await entries()).join() === ENTRIES.join(), (await entries()).join());
  t.check("入口の下に中身の名前（一行）", rootText.includes("外観モード・色・文字サイズ") && rootText.includes("タイムライン・買うもの"),
    rootText.slice(0, 160));
  t.check("入口の絵は基調色の線の絵だけ（色の四角は無い）",
    (await page.locator(`${top} .set-tile`).count()) === 0 && (await page.locator(`${top} .set-row.has-lead .set-lead svg`).count()) === 11);
  /* 意7a：入口の背はそろう（二行の行 --row-h-two）。Dropbox は値で言う（つないでいない端末は「未接続」）。 */
  const hs = await page.$$eval(`${top} .set-row.is-entry`, (rs) => rs.map((r) => Math.round(r.getBoundingClientRect().height)));
  t.check("入口の背はそろう（64px〜、差は 3px まで）", hs.length === 11 && Math.min(...hs) >= 64 && Math.max(...hs) - Math.min(...hs) <= 3, hs.join());
  t.check("Dropbox の一行：未接続", (await rowOf("Dropbox").locator(".set-val").innerText()).trim() === "未接続");
  await into("daily");

  /* 一日の道は 上・下・出さない（2026年10月19日。前は「一日の道を出す」のスイッチ）。
     短い選択肢は一枚を重ねず、行の値のところに小窓（2026年10月24日。docs/settings.md の「行の値のところに小窓」）。 */
  const menu = ".note-pop.set-menu.is-open";
  const pickIn = async (row, item) => {
    await rowOf(row).click();
    await page.waitForSelector(menu);
    const seen = await page.locator(`${menu} [role="menuitemradio"]`).evaluateAll((bs) =>
      bs.map((b) => b.textContent.trim() + (b.getAttribute("aria-checked") === "true" ? "✓" : "")));
    await page.locator(`${menu} [role="menuitemradio"]`, { hasText: item }).click();
    await page.waitForFunction(() => !document.querySelector(".note-pop.set-menu.is-open"));
    await page.waitForTimeout(250);
    return seen;
  };
  const roadRow = await rowOf("1日の概要").innerText();
  const items = await pickIn("1日の概要", "下に表示"), first = await page.evaluate(() => KN.store.get().settings.todoRoad === true);
  const below = await page.evaluate(() => KN.store.get().settings.todoRoadAt === "below");
  t.check("一日の道は行の値のところに小窓（三つ・いまのものに ✓・一枚は重ねない）",
    /表示しない/.test(roadRow) && items.join() === "上に表示,下に表示,表示しない✓"
      && (await page.locator(".set-layer").count()) === 2, `${roadRow} / ${items.join()}`);   // 根っこ・tasks の一枚
  await pickIn("1日の概要", "表示しない");
  t.check("押すと記録に入る（一日の道：既定は出さない → 下 → 出さない）",
    first && below && await page.evaluate(() => KN.store.get().settings.todoRoad === false)
      && /表示しない/.test(await rowOf("1日の概要").innerText()));

  /* 一日の始まりと終わりは、行の値を押すと車輪（前は「›」の先の紙と「保存」）。決めればその場で預かる。 */
  const spin = async (title, h, m) => {
    await page.locator(`${top} .set-row.is-time`, { hasText: title }).locator(".set-time").click();
    await page.waitForSelector(".note-pop.is-wheel.is-open");
    await page.waitForTimeout(300);
    for (const [i, v] of [[0, h], [1, m]]) {
      await page.evaluate(([i, v]) => {
        const col = document.querySelectorAll(".note-pop.is-wheel .note-wheel")[i];
        const k = [...col.children].findIndex((r) => Number(r.dataset.v) === v);
        col.scrollTop = k * 40;
        col.dispatchEvent(new Event("scroll"));
      }, [i, v]);
      await page.waitForTimeout(250);
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  };
  await spin("1日の開始時刻", 6, 30);
  const span1 = await page.evaluate(() => [KN.store.get().settings.dayStart, KN.store.get().settings.dayEnd]);
  t.check("一日の始まりを車輪で 6:30 に（その場で預かる・行の値も変わる）", span1[0] === "06:30"
    && /6:30/.test(await page.locator(`${top} .set-row.is-time`, { hasText: "1日の開始時刻" }).innerText()), JSON.stringify(span1));
  await spin("1日の終了時刻", 5, 0);
  t.check("終わりを始まりより前にはできない（記録は変わらない）",
    (await page.evaluate(() => KN.store.get().settings.dayEnd)) === span1[1]);
  await page.evaluate(() => KN.store.update((s) => { delete s.settings.dayStart; delete s.settings.dayEnd; }));

  await back();
  await into("表示と操作");
  t.check("明るさは三枚の絵（自動・ライト・ダーク。いまのものに印）",
    (await page.locator(`${top} .theme-pick[data-theme]`).count()) === 3
      && (await page.locator(`${top} .theme-pick[data-theme="auto"]`).getAttribute("aria-checked")) === "true");
  await page.locator(`${top} .theme-pick[data-theme="dark"]`).click();
  await page.waitForTimeout(200);
  t.check("外観で「ダーク」を押すと、その場で暗くなる",
    await page.evaluate(() => document.documentElement.dataset.theme === "dark" && KN.store.get().settings.theme === "dark"));
  await back();
  t.check("戻ると根っこの一枚", (await page.locator(".set-layer").count()) === 1);

  await page.evaluate(() => KN.store.flush());
  await page.reload();
  await page.waitForFunction(() => window.KN && KN.store && KN.app);
  await page.waitForTimeout(300);
  t.check("読み直しても、出さないとダークが残る",
    await page.evaluate(() => KN.store.get().settings.todoRoad === false && KN.store.get().settings.theme === "dark"
      && document.documentElement.dataset.theme === "dark"));
  await page.evaluate(() => KN.store.update((s) => { delete s.settings.todoRoad; delete s.settings.todoRoadAt; s.settings.theme = "auto"; }));

  /* ---------------- 二段の一覧（2026年9月30日） ----------------
     根っこは一覧、長いものは「›」の先。行の置き場だけが変わり、鍵は変わらない。 */
  await openSettings("todo");
  const T0 = await page.locator(top).innerText();
  const notifyOn = await page.evaluate(() => KN.notify.enabled());
  t.check("通知・ロックの値がいまの状態（オンのものだけ・無ければオフ）",
    (await rowOf("通知とロック").locator(".set-val").innerText()).trim() === (notifyOn ? "通知" : "オフ") && !T0.includes("やることの時刻に通知"), T0.slice(0, 200));
  const T1 = await into("通知とロック");
  t.check("通知・ロックの一枚に、通知のスイッチとロックが並ぶ（前は一、二行ずつの二枚）",
    T1.includes("やることの時刻に通知") && /ロック/.test(T1), T1.slice(0, 200));
  await back();
  const TT = await into("daily");
  t.check("daily の一枚に時間割・見直す間隔（その場で選ぶ）・置き直しの記録・取り込み・買うもの（前は席の shopping）",
    ["今日をタイムラインで表示", "1日の概要", "1日の開始時刻", "日付なし", "待ち", "いつか", "日時変更の記録", "外部アプリから取り込む",
      "買うもの", "お店", "カテゴリ", "学習した分類", "「そろそろ切れそう」を表示"]
      .every((x) => TT.includes(x)) && (await page.locator(`${top} .set-row.is-pick`, { hasText: "日付なし" }).count()) === 1, TT.slice(0, 240));
  await back();
  const HP = await into("連携");
  t.check("連携に同期の部屋・中継所・誕生日（小窓の組み方は Dropbox、困ったときは根っこ）",
    ["端末間の同期", "中継サーバー", "誕生日のショートカット"].every((x) => HP.includes(x)) && !HP.includes("ウィジェットの作り方") && !HP.includes("エラー"), HP.slice(0, 200));
  t.check("「カレンダー ›」はショートカット App のある端末だけ（連携の束）",
    HP.includes("カレンダー") === (await page.evaluate(() => !!(KN.ics && KN.ics.apple()))));
  await back();

  await openSettings("archive");
  t.check("daily の歯車からも同じ入口", (await entries()).join() === ENTRIES.join(), (await entries()).join());
  t.check("出し入れの一枚は無い（書き出し・取り込みは席の一枚だけ）", !(await page.locator(top).innerText()).includes("出し入れ"));
  const D1 = await into("archive");
  /* 構2：「「あの日」を出す」は「いまごろ・年々」に、「月のまとめ」の行は外した。 */
  t.check("daily の一枚に見え方の行（いまごろ・年々・出す範囲・季節。月のまとめは無い）",
    ["過去の同じ時期の記録", "日記", "表示範囲", "起床・就寝の時刻", "作成・更新の時刻", "二十四節気・七十二候", "季節の写真"]
      .every((x) => D1.includes(x)) && !/積み上げ|月のまとめ|「あの日」/.test(D1), D1.slice(0, 200));
  /* 「行数」（全文・3行・5行）は一枚の紙のときだけ効くので、時刻ごと（既定）では出さない（docs/thinking.md）。 */
  t.check("日記は時刻ごと（既定）・表示行数は一枚のときだけ", /表示形式\s*時刻ごと/.test(D1) && !D1.includes("表示行数"), D1.slice(0, 200));
  t.check("daily の一枚に書き出し（期間・年の本。月ぶんは外した）。日記を取り込む口は外した",
    !D1.includes("月ぶんを書き出す") && D1.includes("期間を選んで書き出す") && D1.includes("1年分の日記を書き出す") && !D1.includes("日記を取り込む") && !D1.includes("一年ぶんの積み上げ"), D1.slice(-200));
  await back();

  await openSettings("list");
  const SH = await into("daily");
  t.check("買うものの歯車からも daily の一枚（お店・カテゴリ・おぼえた振り分け・「そろそろ切れそう」）",
    ["お店", "カテゴリ", "学習した分類", "「そろそろ切れそう」を表示"].every((x) => SH.includes(x)), SH.slice(-200));
  /* 何も覚えていなくても「›」の先の一枚（前は知らせが出るだけだった）。 */
  const LR = await into("学習した分類");
  t.check("おぼえた振り分けは一枚（空なら「ありません」）", LR.includes("ありません"), LR.slice(0, 120));
  await back();
  await back();

  await openSettings("diet");
  const H1 = await into("health");
  t.check("health の一枚に目標・気づいたこと・取り込み（ヘルスケア。中継所は連携だけ）・書き出し（AIに分析も）",
    ["目標", "「気づいたこと」を表示", "開いたときに自動で取り込む", "ヘルスケアから取り込む", "記録を書き出す", "AI に分析してもらう"]
      .every((x) => H1.includes(x)) && !H1.includes("中継サーバー") && !H1.includes("AIの窓口") && !H1.includes("日ごとの表"), H1.slice(0, 300));
  await back();
  /* 12月17日：バックアップの一枚に 保存・確かめる／この端末／戻す（戻す道は全部ここ。Dropbox から戻すも）。置きかえる操作は一番下の束で墨の字と絵。 */
  const B0 = await into("バックアップ");
  t.check("バックアップ：保存・確かめる・この端末・戻す四つ（消す口も Dropbox へ行く行も無い）",
    ["バックアップを保存", "バックアップを確認", "ストレージ", "復元（データを上書き）", "ファイルから復元", "自動バックアップから復元", "Dropbox から復元"]
      .every((x) => B0.includes(x)) && !B0.includes("データを消す") && !B0.includes("Dropbox へ") && !B0.includes("控え"), B0.slice(0, 300));
  t.check("帯の題は「バックアップ」", (await page.locator(`${top} .js-nav-title`).innerText()).trim() === "バックアップ");
  await page.mouse.move(2, 2); await page.waitForTimeout(300);   // 前の頁で押した所に指先の矢印が残ると、そこの行が寄せた色になる
  const ink = await page.$$eval(`${top} .set-card`, (cs) => {
    const last = cs[cs.length - 1];
    const rows = [...last.querySelectorAll(".set-row")];
    const act = document.querySelector(".set-layer:last-child .set-row.is-do .set-title");
    return { n: rows.length, lead: rows.every((r) => r.querySelector(".set-lead svg") && !r.classList.contains("is-do")),
      flat: act && getComputedStyle(act.closest(".set-row")).backgroundColor === getComputedStyle(rows[0]).backgroundColor,
      same: act && rows.every((r) => getComputedStyle(r.querySelector(".set-title")).color !== getComputedStyle(act).color) };
  });
  t.check("戻すは一番下の束・墨の字と絵（朱の字は保存と確かめるだけ）", ink.n >= 3 && ink.lead && ink.same, JSON.stringify(ink));
  t.check("操作の行は、押していないあいだ沈んで見えない（ふつうの行と同じ地）", ink.flat, JSON.stringify(ink));
  const DV = await into("ストレージ");
  t.check("この端末：中身（点検は困ったとき）", DV.includes("iPhone の保存上限") && !DV.includes("データをチェック") && !DV.includes("バックアップを保存"), DV.slice(0, 200));
  await back();
  await back();
  const DB = await into("Dropbox");
  t.check("Dropbox：つなぐ前はつなぐ三行だけ（ノートの同期は、つないだあとこの一枚に）",
    DB.includes("Dropbox で許可") && !DB.includes("ノートの同期") && !DB.includes("から戻す"), DB.slice(0, 200));
  await back();

  /* ---------------- 困ったときの記録（R23） ---------------- */
  await page.evaluate(() => KN.errlog.clear());
  await page.evaluate(() => {
    setTimeout(() => { throw new Error("試験のエラー"); }, 0);
    Promise.reject(new TypeError("試験の断り"));
  });
  await page.waitForFunction(() => KN.errlog.list().length >= 2);
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) KN.errlog.note("error", new Error("続けて同じ"), { file: "screen-todo.js", line: 7 });
    KN.errlog.note("error", new Error("日記の本文が混ざった文"), { file: "diary-idb.js", line: 3 });
  });
  const E1 = await page.evaluate(() => ({ list: KN.errlog.list(), raw: localStorage.getItem("kaimono-note-errors") }));
  const has = (m) => E1.list.find((r) => r.msg.includes(m));
  t.check("投げたエラーが控えに入る（時刻・版・画面・文・ファイルと行）",
    !!has("試験のエラー") && has("試験のエラー").ver && has("試験のエラー").at && "screen" in has("試験のエラー")
      && has("試験のエラー").kind === "error", JSON.stringify(has("試験のエラー")));
  t.check("約束の断り（unhandledrejection）も入る", !!has("試験の断り") && has("試験の断り").kind === "promise",
    JSON.stringify(has("試験の断り")));
  t.check("続けて同じものは一件にまとめて数える", E1.list.filter((r) => r.msg.includes("続けて同じ")).length === 1
    && has("続けて同じ").n === 3, JSON.stringify(E1.list.map((r) => [r.msg, r.n])));
  t.check("日記の道で起きたものは、文ではなく種類だけ", !E1.raw.includes("日記の本文") && E1.list.some((r) => r.file === "diary-idb.js" && r.msg === "Error"),
    JSON.stringify(E1.list.find((r) => r.file === "diary-idb.js")));
  const parts = await page.evaluate(async () => {
    KN.store.update((s) => { s.todos.push({ id: "t-errlog", title: "大きさの試験の中身" }); });
    await new Promise((r) => setTimeout(r, 1200));
    return KN.errlog.text().split("\n").find((l) => l.startsWith("データ ")) || "";
  });
  t.check("コピーに記録の大きさと大きい棚の字数（鍵の名前と数だけ・中身は出さない）",
    /^データ \d+文字 \| \w+ \d+/.test(parts) && !parts.includes("大きさの試験の中身"), parts);
  t.check("控えは store の外の鍵（記録にも書き出しにも乗らない）",
    await page.evaluate(() => !JSON.stringify(KN.store.get()).includes("試験のエラー")
      && !KN.store.exportJSON().includes("試験のエラー") && !(localStorage.getItem("kaimono-note-v2") || "").includes("試験のエラー")));

  /* 保存の失敗：記録の鍵にだけ書けない端末を作る */
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    window.__origSet = orig;
    Storage.prototype.setItem = function (k, v) {
      if (k === "kaimono-note-v2") throw new DOMException("試験の枠あふれ", "QuotaExceededError");
      return orig.call(this, k, v);
    };
    KN.store.addTodo({ title: "保存できない用事" });
  });
  /* flush() は失敗を黙って次の保存へ回す（store.js の flushPending）。120ms の保存を待つ。 */
  await page.waitForFunction(() => KN.errlog.list().some((r) => r.kind === "save"), null, { timeout: 3000 }).catch(() => {});
  const saveRow = await page.evaluate(() => KN.errlog.list().find((r) => r.kind === "save"));
  t.check("保存の失敗も控えに入る", !!saveRow && /QuotaExceeded|枠あふれ/.test(saveRow.msg) && saveRow.file === "store.js",
    JSON.stringify(saveRow));
  await page.evaluate(() => { Storage.prototype.setItem = window.__origSet; KN.store.update(() => {}); KN.store.flush(); });
  await page.waitForTimeout(300);

  await page.evaluate(() => { for (let i = 0; i < 60; i++) KN.errlog.note("error", new Error(`数の試験 ${i}`), { file: "x.js", line: i }); });
  const n60 = await page.evaluate(() => KN.errlog.list());
  t.check("新しい50件まで", n60.length === 50 && n60[0].msg.includes("数の試験 59"), String(n60.length));
  /* 控え一件の内訳（総点検 B2 の案C の物差し）：新しい控えと古い控えを、日記の日・ノート・そのほかに割って数と字数、古い控えと同じ数。 */
  await page.evaluate(async () => {
    await KN.backup.take("取り込む前", { force: true, now: true });   // 間引かれない理由で、同じ一時間に二件
    KN.store.update((s) => { s.todos.push({ id: "t-snap", title: "控えの差の試験" }); });
    await KN.backup.take("試験の後", { force: true, now: true });
  });
  await page.evaluate(() => {
    KN.errlog.clear();
    KN.errlog.note("error", new Error("一覧に出るエラー"), { file: "screen-list.js", line: 12 });
    KN.errlog.note("error", "x".repeat(500), { file: "screen-list.js", line: 13 });
  });
  t.check("文は200字で切る", await page.evaluate(() => KN.errlog.list()[0].msg.length === 200));

  await openSettings("list");
  /* 12月17日：困ったときは根っこから一押し（前は 連携・ヘルプ › 困ったとき › エラーの記録）。 */
  const errRow = rowOf("困ったときは");
  t.check("根っこの「困ったとき」の右にエラーの数", /2件/.test(await errRow.innerText()), await errRow.innerText());
  await into("困ったときは");
  await page.waitForSelector(`${top} .js-err-row`);
  const E2 = await page.locator(top).innerText();
  t.check("一覧に文・画面・ファイルと行が見える（コピーの前に中身が見える）",
    E2.includes("一覧に出るエラー") && E2.includes("screen-list.js:12"), E2.slice(0, 200));
  t.check("まだ写していないものは「コピー済み」に出ない（一度だけ）", !E2.includes("コピー済み") && E2.split("一覧に出るエラー").length === 2, E2.slice(0, 300));
  const snapN = await page.evaluate(() => KN.errlog.snapParts().then(() => KN.backup.list().filter((h) => !h.ls).length));
  t.check("困ったときのいちばん上に「困ったときの記録をコピー」、点検とアイコンの報告も",
    (await page.locator(`${top} .set-row .set-title`).first().innerText()).trim() === "診断情報をコピー"
      && E2.includes("データをチェック") && E2.includes("アイコンの報告"), E2.slice(0, 120));
  await rowOf("診断情報をコピー").click();
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  t.check("コピーに控え一件の内訳（計・日記の日・ノート・そのほかの大きい鍵と、古い控えと同じ数。中身は出さない）",
    snapN >= 2 && new RegExp(`^最新のバックアップ 計 \\d+文字（データ \\d+・ノート \\d+）\\| 保存数 ${snapN}件 \\| 比較対象 [\\d.]+日前$`, "m").test(clip)
      && /^ 日記 \d+件 \d+文字 最大 \d+ \| 同一 \d+件$/m.test(clip) && /^ ノート \d+件 \d+文字 最大 \d+ \| 同一 \d+件$/m.test(clip)
      && /^ その他 \d+項目 \d+文字 \| 同一 \d+項目 \| .*todos \d+（相違）/m.test(clip) && !clip.includes("控えの差の試験"),
    clip.split("\n").filter((l) => /^(最新のバックアップ| )/.test(l)).join(" / "));
  t.check("コピーすると、一覧の中身が字になる", clip.includes("一覧に出るエラー") && clip.includes("screen-list.js:12"), clip.slice(0, 120));
  /* 写したら片付いた扱い：数から外れ、一覧の下へ。時刻は端末の時刻。枠の合計と自動の控えの大きさ。30日で消える（11月29日）。 */
  t.check("コピーの時刻は端末の時刻（UTC の Z ではない）", /^\d{4}-\d\d-\d\d \d\d:\d\d \| /m.test(clip) && !/\d\dZ \|/.test(clip), clip.slice(0, 160));
  t.check("コピーに枠の合計と自動の控えの大きさ", /^使用量 計 \d+文字 \| 自動バックアップ \d+文字$/m.test(clip));
  t.check("コピーに触った感じの二行（タップの数・100ms を超えた数・返事の無かった数・表示を待たせた数・途切れ・ずれ。数と席の名だけ）",
    /^操作 \| タップ \d+回 \| 100ms超 \d+回(（[a-z]+ \d+ms(・[a-z]+ \d+ms){0,2}）)? \| 反応なし \d+回(（[a-z]+(・[a-z]+)*）)? \| 表示の待機 \d+回(（最長 \d+ms）)?$/m.test(clip)
      && /^描画 \| スクロール \d+コマ中 遅延 \d+(（最長 [a-z]+ \d+ms）)? \| 操作後 \d+コマ中 遅延 \d+(（最長 [a-z]+ \d+ms）)? \| 画面のずれ \d+回$/m.test(clip),
    clip.split("\n").filter((l) => /^(操作|描画)/.test(l)).join(" / ") || "無い");
  const E3 = await page.locator(top).innerText();
  t.check("コピーしたら数から外れ、「コピーした」の下に残る",
    (await page.evaluate(() => KN.errlog.unseen().length)) === 0 && /コピー済み[\s\S]*一覧に出るエラー/.test(E3), E3.slice(0, 200));
  await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem(KN.errlog.KEY));
    a.unshift({ at: new Date(Date.now() - 31 * 864e5).toISOString(), ver: "x", kind: "error", msg: "古いエラー", file: "x.js" });
    localStorage.setItem(KN.errlog.KEY, JSON.stringify(a));
    KN.errlog.note("error", new Error("写したあとのエラー"), { file: "x.js", line: 1 });
  });
  const E4 = await page.evaluate(() => ({ all: KN.errlog.list().map((r) => r.msg), fresh: KN.errlog.unseen().map((r) => r.msg), text: KN.errlog.text() }));
  t.check("30日より古いものは消える", !E4.all.includes("古いエラー"), JSON.stringify(E4.all));
  t.check("写したあとのものだけを数え、コピーもそれだけ", E4.fresh.length === 1 && E4.text.includes("写したあとのエラー") && !E4.text.includes("一覧に出るエラー"),
    JSON.stringify(E4.fresh));
  await back();
  await rowOf("困ったときは").click();
  await page.waitForSelector(`${top} .js-err-row`);
  await rowOf("すべて削除").click();
  await page.locator(".js-ok").last().click();
  await page.waitForTimeout(400);
  t.check("「すべて消す」で一覧が空になる", (await page.evaluate(() => KN.errlog.list().length)) === 0
    && (await page.locator(`${top} .js-err-row`).count()) === 0);
  await page.evaluate(() => {
    KN.errlog.note("error", new Error("一覧に出るエラー"), { file: "screen-list.js", line: 12 });
  });
  /* 端末の事実（roadmap-seamless の N9）：版・効く機能と最後の5回の起動。時間だけで、日付は残さない。 */
  t.check("コピーの頭に端末の事実（版・ホーム画面・persisted・field-sizing・text-autospace）",
    /^バージョン \S+ \| ホーム画面 [○×] \| persisted [○×?] \| field-sizing [○×] \| text-autospace [○×]/.test(clip), clip.split("\n")[0]);
  t.check("最後の起動（入口・組み終わりの時間）がコピーに出る", /起動 (ネットワーク|キャッシュ|\?) \| 初期化 \d+ms \| 初回描画 (\d+ms|\?) \| 構築完了 \d+ms/.test(clip),
    clip.split("\n").slice(0, 3).join(" / "));
  const P = await page.evaluate(() => KN.errlog.launches().slice(-1)[0] || {});
  t.check("最後の起動に描画の時間（最初の画面を描き終えるまで）が残る", typeof P.paint === "number" && P.paint >= P.built, JSON.stringify(P));
  const L = await page.evaluate(() => {
    const a = KN.errlog.launches();
    for (let i = 0; i < 7; i++) a.push({ from: "net", entry: 1, built: 2, reload: false });
    localStorage.setItem(KN.errlog.LAUNCH_KEY, JSON.stringify(a));
    return { raw: localStorage.getItem(KN.errlog.LAUNCH_KEY) };
  });
  t.check("起動の控えは時間だけ（日付・画面を持たない）", !/"at"|"screen"|"day"/.test(L.raw), L.raw.slice(0, 120));
  await page.reload();
  await page.waitForFunction(() => KN.errlog && KN.errlog.launches().length === 5 && KN.errlog.launches()[4].entry !== 1, null, { timeout: 5000 }).catch(() => {});
  const L2 = await page.evaluate(() => ({ n: KN.errlog.launches().length, last: KN.errlog.launches()[4],
    ex: KN.store.exportJSON().includes("構築完了") || KN.store.exportJSON().includes("kaimono-note-launches") }));
  t.check("起動の控えは最後の5回だけ・読み直しを覚える・書き出しに乗らない", L2.n === 5 && L2.last && L2.last.reload === true && !L2.ex,
    JSON.stringify(L2));
  /* 裏で起動（隠れて読み込み、1.5秒後に見える）。rAF は隠れているあいだ来ない（本物どおり止めておく）。
     隠れていたあいだは描画に数えず、隠れた秒を印に残す（12/19 の「描画 2506662ms」）。 */
  const hp = await ctx.newPage();
  await hp.addInitScript(() => {
    let vis = "hidden";
    Object.defineProperty(document, "visibilityState", { get: () => vis, configurable: true });
    Object.defineProperty(document, "hidden", { get: () => vis === "hidden", configurable: true });
    const raf = window.requestAnimationFrame.bind(window), q = [];
    window.requestAnimationFrame = (cb) => { if (vis === "hidden") { q.push(cb); return 0; } return raf(cb); };
    setTimeout(() => { vis = "visible"; document.dispatchEvent(new Event("visibilitychange")); q.splice(0).forEach((cb) => raf(cb)); }, 1500);
  });
  await hp.goto(page.url().replace(/#.*$/, ""));
  await hp.waitForFunction(() => { const l = window.KN && KN.errlog && KN.errlog.launches().slice(-1)[0]; return l && l.paint != null; }, null, { timeout: 10000 }).catch(() => {});
  const H = await hp.evaluate(() => ({ last: KN.errlog.launches().slice(-1)[0], line: KN.errlog.text().split("\n").find((s) => s.startsWith("起動")) }));
  await hp.close();
  t.check("裏で起動したときは隠れていたあいだを描画に数えず、隠れた秒を印に残す",
    H.last && H.last.paint < 1500 && H.last.hid >= 1 && /初回描画 \d+ms（非表示\d+秒を除く） \| 構築完了/.test(H.line), JSON.stringify(H));
  await openSettings("list");
  await into("困ったときは");
  await page.waitForSelector(`${top} .js-err-row`);
  t.check("上限（50件）だけを一行で言う", E2.includes("最新の50件"));
  await back();

  /* ---------------- 使用量（R24） ---------------- */
  await page.evaluate(() => {
    KN.store.addMeal({ day: KN.util.todayKey(), time: "12:00", slot: "lunch", items: [{ name: "試験" }],
      ai: { kcal: 500, raw: "あ".repeat(3000), analysis: "い".repeat(1500) } });
  });
  await openSettings("list");
  await into("バックアップ");
  await rowOf("ストレージ").click();
  await page.waitForFunction(() => /iPhone の保存上限/.test(document.querySelector(".set-layer:last-child").innerText));
  const U1 = await page.locator(top).innerText();
  t.check("使用量に AI の回答の字数が並ぶ", /AI の回答/.test(U1), U1.slice(0, 120));
  t.check("iPhone の枠の何割か（目安）を言う", /iPhone の保存上限（約260万文字）の(1割未満|約\d+割)/.test(U1));
  t.check("6割に届かなければ「大きくなってきました」は出ない", !U1.includes("データが増えてきました"));
  await back();
  const big = await page.evaluate(() => {
    const real = KN.backup.usage;
    KN.backup.usage = () => ({ ...real(), liveChars: 1700000, where: "idb" });
    return true;
  });
  await rowOf("ストレージ").click();
  await page.waitForFunction(() => /iPhone の保存上限/.test(document.querySelector(".set-layer:last-child").innerText));
  const U2 = await page.locator(top).innerText();
  const warnColor = await page.evaluate(() => {
    const f = [...document.querySelectorAll(".set-layer:last-child .set-foot")].find((x) => x.textContent.includes("データが増えてきました"));
    return f ? getComputedStyle(f).color === getComputedStyle(document.querySelector(".set-layer:last-child .set-foot")).color : null;
  });
  t.check("6割を越えたら一行「データが増えてきました」（約7割）", big && U2.includes("約7割") && U2.includes("データが増えてきました"),
    (U2.match(/iPhone[^\n。]*。[^\n。]*。?/) || [""])[0]);
  t.check("その一行で色を変えない", warnColor === true, String(warnColor));
  await back();

  /* 速い一押しでも行は必ず一度沈んで見え、奥へ入った行は沈んだまま待ち、戻るとすっと消える（iPhone の設定と同じ。
     motion.js の .is-act・screen-settings.js の sinkRow）。コマごとに、根の行の地が元と違って見えたかを控える。 */
  while (await page.locator(`${top} .js-back`).isVisible() && await page.locator("#screen-settings .set-layer").count() > 1) await back();
  const inRow = rowOf("表示と操作");
  await inRow.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  await page.evaluate(() => {
    const row = [...document.querySelectorAll("#screen-settings .set-layer:first-child .set-row")].find((r) => r.textContent.includes("表示と操作"));
    const none = getComputedStyle(row).backgroundColor;
    window.__sink = { act: 0, seen: 0, went: () => row.classList.contains("is-went") && getComputedStyle(row).backgroundColor !== none,
      clear: () => !/is-(act|went|came)/.test(row.className) && getComputedStyle(row).backgroundColor === none };
    const step = () => { window.__sink.act += row.classList.contains("is-act") ? 1 : 0; window.__sink.seen += getComputedStyle(row).backgroundColor === none ? 0 : 1; requestAnimationFrame(step); };
    step();
  });
  await inRow.click();      // 押して離すまで、ほとんど間が無い
  await page.waitForFunction(() => document.querySelectorAll("#screen-settings .set-layer").length === 2 && window.__sink.act > 0, null, { timeout: 3000 }).catch(() => {});
  await layerStill();
  const sunk = await page.evaluate(() => ({ act: window.__sink.act, seen: window.__sink.seen, went: window.__sink.went() }));
  t.check("速い一押しでも行は沈んで見え、奥へ入った行は沈んだまま待つ", sunk.act > 0 && sunk.seen > 2 && sunk.went, JSON.stringify(sunk));
  await back();
  t.check("戻ると、押した行はすっと元の地へ", await page.waitForFunction(() => window.__sink.clear(), null, { timeout: 3000 }).then(() => true, () => false));

  const bad = errors.filter((e) => !/試験のエラー|試験の断り/.test(e));
  t.check("（わざと投げたもののほか）ページのエラーなし", !bad.length, bad.join(" / "));
  await browser.close();
  t.done();
})().catch((e) => { console.error(e); process.exitCode = 1; });
