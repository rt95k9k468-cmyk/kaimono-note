# tests/ — 試験の台本

2026年9月26日に置き始めた（docs/improvements.md の E2）。それまでは台本を
セッションのスクラッチに置いてコミットしなかったので、セッションが変わるたびに
消えて、毎回書き起こし直していた。

- **サイトには載らない。** デプロイ（`.github/workflows/pages.yml`）が上げる前に
  `tests/` を消す。`sw.js` の `ASSETS` にも `build-standalone.js` にも入れないこと。
- Playwright。走らせ方（リポジトリの根で）：
  ```
  NODE_PATH=/opt/node22/lib/node_modules node tests/daily-rules.js
  ```
  サーバー（8765）が落ちていれば `lib.js` が立ち上げる。落ちた試験があれば
  終了コードが 1。出すのは NG の行と「題: 通った/数えた」だけ（通った行も見るなら
  `KN_VERBOSE=1`。どこまで進んで落ちたかを追うとき）。組み直しで残した器と捨てた器の手の違いを見るなら `KN_PAIRS=ファイル`（直すのは「残した器に無い手：」が `-` でない行だけ）。伸びる欄を field-sizing の効かない端末の道
  （JS が測る）で回すなら `KN_NO_FIT=1`（`lib.js` の `noFit`。roadmap-3.1 の S2）。スクロールの錨の無い端末
  （iOS 26 までの Safari）の道で回すなら `KN_NO_ANCHOR=1`（`noAnchor`。S1）。WebKit で開くなら `KN_BROWSER=webkit`（3.2 の G3。CDP・`page.coverage` は不可）。日付の境目で回すなら
  `KN_CLOCK=23:59:50`（今日のその時刻から頁の時計を進める。台本が自分で止めた時計が勝つ。N10）。`settings` は
  この差し替えと相性が悪く、昼でも30秒待ちきれない——日付とは無関係。`pill-morph` も同じ（何時に差し替えても
  48/49。差し替えは requestAnimationFrame・performance.now も作り物にするが、Web Animations は本物の時計で進む）。
  iPhone の Safari の押し方（ボタンや行を押しても、打っている欄がカーソルを持ったまま）で回すなら `KN_IOS_FOCUS=1`
  （`iosFocus`）。日本の朝で回すなら、時計は差し替えず、端末の日付が UTC より一日先で0〜9時になる時間帯を選ぶ
  ——UTC の15〜24時なら `TZ=Asia/Tokyo KN_TZ=Asia/Tokyo`、10〜19時なら `Pacific/Kiritimati`（UTC+14）（機械と門は
  UTC なので、0〜9時にだけ出る日付の取り違えはふだん見えない。`KN_TZ` は頁の時間帯、`TZ` は台本の側。毎日の全部は
  日本の時間帯で回る）。2026年10月10日に全部を回した結果：`KN_IOS_FOCUS` は `notes-labels` だけ落ちる（タグを押しても
  本文がカーソルを持ったままなので「整えた姿」へ移らない——試験の前提で、アプリは正しい）。`KN_NO_ANCHOR` は
  `scroll-anchor` だけ、`KN_NO_FIT` は `fit-fields` だけ（どちらも二つの道を比べる台本なので、全部を片方にすると比べる
  相手が無い）。UTC+14 は全部通る（落ちた `notes-settings`・`scroll-anchor` は台本の前提と待ち方を直した）。
- **まとめて回す**（R19、2026年9月29日）：`node tests/run-all.js`。全部はコアの1.5倍（4コアで6本）・門と名前で絞ったときは3本ずつ並べて、
  手元では落ちたもの（NG の行）と最後の一行だけ出す（一本一行の要約は GitHub と `--verbose`。2026年10月10日、
  約150行を会話に載せないため）。全部で、この箱（4コア）は3本で16.3分 → 6本で9.7分（2026年11月7日、227本。M4）。
  台本の重なりを束ねても1本あたり約1.5秒（頁を開く分）しか浮かない——縮めるのは並べる数と、長い台本の固定の待ち。
  名前で絞る（`run-all.js carry day-road`）・門だけ（`--gate`）・並べる数（`-j 4`）・一本ごとの秒（`KN_TIMES=ファイル`）。
  `social` は組に分かれている（`part()`）：一組だけなら `node tests/social.js 記録`、同時に回す組の数は `KN_LANES`（既定3。1本だと時間切れ）。
  同じ名前を何度も書けば、その数だけ回す（揺れを見るとき。`-j 6` で CPU を混ませると
  決め打ちの待ちがあぶり出される）。やり直しは毎日の全部だけ（`--retry`：落ちたものを一本ずつもう一度、通れば「揺れた」と出して緑。2026年11月15日）。門はやり直さない。一本240秒で切って NG（2026年10月8日。
  途中で投げた台本はブラウザを開いたまま終わらず、全体と門を止めていた。`KN_LIMIT=秒` で変える）。
- **門**（R22）：main に push すると、GitHub の `pages.yml` が `run-all.js --gate` を
  回し、通ったときだけ配る。門に入れるのは速くて揺れないもの（`run-all.js` の `GATE`）。
  門で一度でも揺れた試験は `GATE` から外して手元の一覧へ戻し、直してから戻す。ただし `update-path`
  （配る版の入れ替え）は外さずに直す（2026年10月10日、利用者が決めた。外すと壊れた入れ替えが配られうる）。
  GitHub では playwright を `tests/package.json` で入れる（手元は今までどおり NODE_PATH）。
  流すのは `node .claude/ship.js`（取りこみ→門→枝→main。docs/dev.md）。門はやり直さず、大きさの上限（`registry` の `CAP`）でも落ちる。
  `git push … main` を手で打つと、`.claude/hooks/push-gate.js` が門のうち画面を開かないもの（`--quick`）を回す。
- 動きの終わりを**決め打ちの ms で待たない**。終わった印（影武者が消える・値が止まる）
  まで待ち、上限だけ置く。決め打ちは CPU が混むと途中で測って揺れる（`pill-morph` が
  6本並べたときに 2px ずれて落ちた、R19）。
- 時計を止めた頁（`clock.*`）では、playwright が `e.timeStamp` を「頁が初めて読んだ時刻」にすり替える（CDP の `timestamp` は捨てられる）。
  重い回しでは指の速さが読み違えられ、続けて送った動きは同じ時刻になる。速さを測る台本は `open({ stamps: true })` で本物に戻し、
  どの事象にも思い描いた時刻を添える（`day-swipe` の `touch`）。押してから離すまで・置いてから向きが決まるまでは往復を待たずに
  続けて送る（一往復が数百msになると長押しが立つ。`pill-morph` の `tap`。P7）。
- 文脈の作り方・立ち上げの待ち方・サーバーは `lib.js` の `open()` に寄せてある。
  新しい台本もそれを使う（CLAUDE.md の「テストの回し方」の罠を一か所で避ける）。
  「週に一度の控え」のトーストは `open()` が止めている（確かめるときだけ `nudge: true`）。
  畳んだ面（`js/util.js` の `FOLDED`）を確かめる台本は `open({ unfold: ["名前"] })` で開く（読み直しても開いたまま）。
- 日記の本文を材料にするときは、試験用の無難な字だけ。利用者の本文は使わない。

**台本の一覧（どれが何を見張るか）は `tests/INDEX.md`。** 一行は「名前｜60字まで」——詳しくは
台本の頭のコメントが正（`registry.js` が字数を見る）。**台本は増やさず、近い既存の台本に足す。**
画面を触ったら、その画面の台本と `daily-rules.js` を走らせる。

## 試験の罠

2026年9月29日に CLAUDE.md から移した全文（CLAUDE.md は毎回の会話に丸ごと載るので、
あちらには要点だけ残した）。

- **一押しで面が替わってから 0.3 秒は、同じ所（24px 以内）を押しても捨てられる**（二度押しの二度目。`motion.js` の `TWICE`）。続けて押すなら
  `KN.motion.turning()` が false になるまで待つ。**CI は手元より速い**ので、手元で通っても向こうで落ちる——写しの `TWICE` を 400 にして回すと分かる。
- **読み直しは `framenavigated` で数えない。** 同じ文書の中の移動（`replaceState`）も数え、CI の Playwright 1.56 は
  読み直す窓の `pagehide`（`app.js` が印を外す）まで拾って一回を二回に見せる（手元の 1.63 では出ない）。
  `domcontentloaded` で数える（tests/desk-windows.js）。
- **動きの長さを壁時計の合計で測らない。** CI の WebKit は、どの版でも空の頁でも、ときどき一コマだけ 150〜700ms
  止まる。50ms を越えた分を引いて測る（tests/top-tap.js）。位置を置いてから測る台本は、決め打ちの待ちでなく
  置いた位置が二度続けて合うまで置き直す（tests/scroll-anchor.js の `caretTo`）。全部は6本ずつ並べるので
  （M4）、決め打ちの待ちは狙いの状態を待つ形に（tests/tl-ops.js の持ち上げ）、コマは頁の中で rAF で控える
  （一コマごとに頁へ往復しない。tests/shop-day.js）。
- **一言（トースト）は出たところで聞き取る。** 3.6 秒で消えるので、紙が片づくのを待ってから `.toast-msg` を
  見ると、混んだ機械では消えたあと。前に MutationObserver を付ける（tests/diary-chat.js の `listen`）。
- **localStorage に直に書いてから `reload()` するなら、立ち上げを待つこと。**
  待たずにやると、**注入した中身ごと消えます**。`app.js` が `pagehide` で
  `store.flush()` を呼ぶので、120msデバウンスの保存が待機中のまま reload
  すると、**注入する前の in-memory 状態**が上書きで書き戻るからです
  （`store.js` の `flushPending`）。`reconcile()` が落ちたわけでも、
  データが壊れたわけでもありません——**アプリ側の仕掛けは正しく働いて
  います**（隠れた瞬間に必ず書き出す、というのがあの一行の仕事）。
  `waitForFunction(() => KN.store)` のあとに 300ms 置けば収まります。
  一度これを「全部のデータが消えるバグ」と読み違えて、半時間ぶん
  bisect しました。
- **ノート（IndexedDB）を書いて閉じた直後に `reload()` しないこと。** 閉じた拍に
  書き込みは始まりますが、終わる前（20ms ほど）にページを捨てると書き込みごと
  消えます。新しい文脈の最初の書き込みは入れ物を作るぶん遅く、最初の一件だけが
  毎回落ちます（`tests/notes.js` の3件が、これで長く落ちていた。2026年10月1日）。
  アプリの不具合ではありません。読み直す前に入れ物を一度読めば、読みは先の
  書き込みのあとに並ぶので収まります（`tests/notes.js` の `reload()`）。
- **別の日へ移す行は、紙の中で数えること。** `KN.ui.sendToDay`（V15）は行を
  `cloneNode` した写し（元のクラスのまま、`.day-send` 付き）を body に出して
  飛ばすので、`document.querySelectorAll(".carry-row")` は飛んでいるあいだ写しも
  数えます（`tests/carry.js` が V15 からこれで落ちていた。2026年10月4日）。
- **閉じた紙は、帰り終えるまで DOM に残る。** 閉じた紙は指を受けない（e34179d）ので、閉じた直後の
  ＋の押しはもう待たされない。`.sheet.is-note …` のような選び方は、先に並ぶ帰る途中の紙の欄を掴む
  （`tests/notes-format.js` の2件が、これで2日落ちていた。2026年10月10日）。閉じるのを待つなら
  紙が外れるまで、すぐ次を開くなら `.is-open` で選ぶ。「閉じたか」も `.is-open` で見る（`due-sheet` が重い回し方で
  閉じた紙を数えて落ちた。2026年10月17日、G1）。
- **動きの始め・終わりを、毎フレームの見張りで拾わないこと。** 重い回し方では拾える最初のコマが動きの途中になり、
  まばらなら最後のコマも着く前になる。動きを `currentTime` で始め・終わりへ止めて測り、元の時刻へ戻す
  （`tests/pill-morph.js` の `__at`。毎朝の全部を赤にしていた。2026年10月17日、G1）。
- **設定の一枚は、押し出し終わるまで押しを捨てる**（`screen-settings.js` の `moving`）。入った・戻ったあと
  決め打ちの ms で次を押さず、`.set-layer.is-edge-lift` が消えるまで待つ（`tests/settings.js` の `layerStill`。
  300ms の待ちが押し出しの終わりの 20ms と競り、まれに30秒の時間切れになっていた。2026年10月10日）。
- **新しい Service Worker が待っているあいだ、古い版に `postMessage` で訊き続けないこと。** 古い版が暇にならず、
  Chromium は待ちを activate しない（`update-path` が門で揺れた元。古い版が抱えていたのは試験の問い合わせ
  だけで、`sw.js` の不具合ではない。2026年10月10日）。待つなら登録の `installing`・`waiting` が空になってから
  一度訊く（`tests/update-path.js` の `settle`）。
- **「今日」「昨日」「いま」を壁の時計で作らないこと。** `open({ before: (cx, p) => p.clock.setFixedTime(…) })` で
  昼の半ば（毎時0分台は避ける）に止め、台本の側の日付も同じ時刻から作る。壁の時計のままだと 0:00 の前後で落ち、
  門は UTC で回るので日本時間の朝9時の push が止まりうる（`backup-budget`・`shop-day`・`due-sheet`・`offdevice-watch`・
  `diary-idb`。2026年10月10日、N10）。Date.now で進む待ち（「5秒は読み直さない」）があるなら、止めずに
  `p.clock.install({ time })` で昼から進める（`diary-idb`。コマを数える `smooth` も）。
- **時計を止めた台本で、フレームを数えて待たないこと。** `page.clock` は requestAnimationFrame も作り物にし、重い
  機械では遅れたタイマーの時刻へ刻みが巻き戻って、後で頼んだフレームが先に走る。アプリが一フレーム後に塗るもの
  （`head.js` の点）は、記録に追いつくまで `waitForFunction` で待つ（`offdevice-watch` の `dot()`。毎日の全部回しの
  #3 で日本の朝6時に落ち、8本同時に回すと手元でも出た。アプリの不具合ではない。2026年10月11日）。同じ時計の
  `performance.now` も混むと巻き戻る（本物は戻らない）。それで進む動きを毎フレーム比べるなら、頁の
  `performance.now` を単調に包む（`arrive-tabs` の `record`。2026年10月20日）。
- **`p.clock` は頁でなく、開いている頁ぜんぶに効く。** 二度目の `install` は、先に開いていた頁の時計を 0.1秒まで先へ進める。頁のあいだで
  時刻を比べる（離れた時刻と、次に開いた時刻）なら、先へ進めたい頁の `Date` だけを `addInitScript` で差し替える（`offline` の `nextFace`）。
- **JS の時計（rAF・`performance.now`・setTimeout）で進む動きをコマで数えるなら、数えるあいだ時計を止める。**
  `p.clock.pauseAt(止めた時刻)` →押す→`p.clock.runFor(ms)`→`resume()`。rAF は 16ms ごとに必ず一コマ、間の待ちも
  `runFor` で（止めても押しは通り、日付は止めたまま）。CSS の動き（`.is-m-arrive .diet-stack-fill` など）は本物の時間で
  進むので、そちらは止めない（`road-walk` の `sample`・`arrive` の `stepped`・`arrive-tabs`・`feel-touch`。3本並べで揺れていた。
  2026年10月24日）。
- **「読み込み中」を決め打ちの遅れで作らないこと。** 混むと手前の待ちだけで使いきる。台本が放すまで返事を止める
  （`diary-idb` の `holdIdb`。アプリの待ち `OPEN_WAIT_MS` より前に放す。2026年10月24日）。
- **字の描いた幅を物差しにしないこと。** 字の形は機械で違う（GitHub は数字が細い）。アプリが字の数からの見積もりで
  置くもの（道の札・いまの時刻、`day-road.js` の `textW`）は、試験も同じ見積もりで測る（`road-now-clear` が
  置き場所は同じなのに GitHub だけで落ちていた。2026年10月10日、毎日の全部回しの #1）。
- **「元に戻す」付きの知らせ（30秒）は ＋ の真ん中を覆う**（決めた形）。消したあとに ＋ を押すなら、知らせの字を押して
  下げてから。待つと Playwright の30秒と競って、重い機械で落ちる（`diet`。2026年10月17日）。
- **`KN_CLOCK` の頁はみな一本の時計**（`tests/lib.js` の `clockAt`。二台めを開いたときも一台めと同じ時刻から）。それでも頁ごとの
  差し込みで数十ms ずれるので、二台の「先・あと」は 300ms 以上あける（`notes-sync`。2026年10月17日）。
- **偽の通り道で数を数える・待たせるなら、端末（`route.request().frame().page()`）で絞る。** 開いたままのほかの端末も
  同じ道を通る。並べて回すと遅れた端末が数を先に食った（`notes-sync` の「取りながら書く」。2026年10月31日）。
- 自分の配り口を立てる台本は、番号を `KN_PORT` から作る（`offline`＝+1000・`update-path`＝+2000）。決め打ちだと、並べて回した門が
  互いの後始末（pkill）で止まり、Service Worker の `ready` は時間切れなしで待ち続ける。
- **route は頁が去る瞬間に始まった要求を素通しする**（読み直し・goto の直前の Dropbox など）。外へは `open()` の代理の守りが止める
  （Chromium だけ）。偽の宛先（中継所など）も route で塞ぐ。数えるのは `KN_NET_GUARD` に書き留める代理を渡して。
- **指の手つきは、本物のタッチで試すこと。** `new PointerEvent(...)` を
  自分で投げるやり方では、`touchstart` / `touchmove` を見ているものが
  **まるごと動きません**（`day-swipe.js`・`ui.js` の紙の引き）。**「テストが通ったのに実機で崩れる」の
  正体がこれ**です。
  ```js
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart",
    touchPoints: [{ x, y, radiusX: 12, radiusY: 12, force: 1 }] });
  // touchMove … / touchEnd は touchPoints: []
  ```
  対になる**当たり判定**も一緒に置くこと：指が本当に届いたか（`touchmove` を数える。`tests/head-still.js` の `__mv`）。
