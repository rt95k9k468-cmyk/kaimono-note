# tools — 一回きりの道具

アプリ本体には入りません。`sw.js` の ASSETS にも `build-standalone.js` にも
載せていないので、PWA が持ち歩くことも、`dist/` に混ざることもありません。

## diary-import.html — 日記（PDF・.txt・ジャーナルの書き出し）を、暗号化したファイルに変える

数年ぶんの日記を他のアプリからくらしノートへ移すための道具です。

### 使い方

1. **パソコンで開きます**（Chrome / Edge / Safari）。GitHub Pages の
   `.../tools/diary-import.html` でも、このフォルダを丸ごと落として
   `diary-import.html` を直接開いても構いません。
   1700ページの PDF は iPhone だと記憶が足りずに落ちることがあるので、
   一回きりの作業はパソコンのほうが確実です。
2. PDF を落とします。何冊でも、書式が違っていても構いません。
3. **取り出せた文字**を目で確かめます。ここが空っぽ・記号だらけなら、
   その PDF は文字ではなく画像で、この道具では扱えません。
4. **日付の書き方**を選びます。候補ごとに「何日ぶん見つかったか」が
   その場で出るので、いちばん多いものを選べば、たいてい合っています。
   どれも合わなければ、自分で正規表現を書けます。
5. **切り分けた結果**の見本（最初・真ん中・最後の3日）を読んで、日付と
   中身がずれていないかを確かめます。**ここが唯一、人にしか判定できない
   ところです。**
6. 合言葉を決めて、ファイルを作ります。できたファイルを iPhone へ渡し、
   くらしノートの「設定 → archive → 日記を取り込む」で
   読ませます。本文の無い日にだけ入り、すでに書いてある日には触れません。

### 約束していること

- **どこにも送りません。** PDF の読み取りも暗号化も、ぜんぶブラウザの中で
  終わります。pdf.js も `vendor/` に置いてあるものを読みます。開いたあと
  機内モードにしても最後まで通ります。
- **鍵の作りはアプリと同じ一枚**（`../js/diary-crypto.js`）を読んでいます。
  ここで作ったファイルは、同じ合言葉でアプリが必ず開けます。二度書くと、
  いつか片方だけ直して「開かないファイル」を作るので。
- **作った直後に、一度開き直して確かめます。** ここを飛ばすと、開けない
  ファイルを持って引っ越すことになります。

### 合言葉について

忘れると二度と読めません。取り戻す手立ては**作りません**——作れば、それが
他人の抜け道になります。決めたら紙などに控えてください。

## calendar.html — カレンダーに入れる、の受け渡し

一回きりの道具ではなく、**アプリから開かれる小さなページ**です。ホーム画面の
くらしノートは iPhone のカレンダーへ予定を直接渡せないので、「カレンダーに入れる」で
Safari 本体にこのページを開かせます。開いたとたんに「カレンダーに追加」を出します。予定の中身は URL の
`#` の後ろ（サーバーへは送られない）。ここで作ったファイルを Safari に開かせるだけで、
どこにも送りません。詳しくは `docs/todo-items.md` の「カレンダーに入れる」。

## season-art.js — 季節の絵を加工する（3.0 の E1）

`tools/season-src/kNN.jpg`（コミットしない）を、`img/season/kNN.webp`（短い辺 720px・彩度を落とす・少しぼかす・
1枚25KBまで）にし、平均の色を出す。`photo` を付けると写真（`tools/season-photo-src/` → `img/season-photo/`）、`sky` で帯の空（`tools/sky-src/` → `img/sky/`）。
写真と空の大きさ・上限は道具の頭の定数（2026年10月8日に画質を上げた）。Playwright の Chromium の canvas で処理する。手順と対応表は `docs/season-art.md`。

見本（`notes-proto*.html`・`todo-proto.html`）は**サイトに配らない**（2026年10月23日。`pages.yml` が消してから上げる）。
開くのは手元で：`python3 -m http.server` → `localhost:8000/tools/…`。下の `.../tools/…` はその道。

## notes-proto.html — ノートの見本（Notion・Evernote から移るかを決めるため）

階層・検索・見やすさ・表・書き出しを、iPad・パソコン・iPhone で触って確かめるページ。
`.../tools/notes-proto.html`、数を変えるなら `?n=30000`（200〜30000、ふだん3000）。

- 中身は偽物（決まった種から毎回同じ）。直したものは記憶の中だけで、閉じると消える。
- **本物のデータには触れない**：localStorage・IndexedDB・キャッシュを一つも呼ばない（同じ origin
  にアプリの記録がある）。足すときもこの約束を守る。検討の経緯と懸念は `docs/notes-unify.md`。
- 決まったら消す。

## notes-proto2.html — 見本2（ホーム・すべて・ノートブック・道すじ・中のノート）

`docs/notes-unify.md` の段0。今のアプリの見た目（`css/` をそのまま読む）で、最初の面を決めるために触るページ。
`.../tools/notes-proto2.html`、最初の面を今の一覧にするなら `?start=list`。幅900px からは左に木。

- 読むのは保存に触れない部品だけ（`util.js`・`icons.js`・`icons-phosphor.js`・季節の絵。`KN.store` は記憶だけの身代わり）。
  上の見本と同じく、保存の道具は一つも呼ばない。偽のノートは閉じると消える。
- 決まったら消す。

## todo-proto.html — やることの見本（仕事の予定とやること）

`docs/todo-items.md` の「仕事の予定とやること」。今のアプリの見た目（`css/` をそのまま読む）で、週・今日・月の紙・選ぶ紙を触るページ。
`.../tools/todo-proto.html`、今日の面から開くなら `?start=today`。

- 読むのは保存に触れない部品だけ（`util.js`・`icons.js`・`icons-phosphor.js`・季節の絵・空・`when-parse.js`。`KN.store` は記憶だけの身代わり）。
  保存の道具は一つも呼ばない。偽の記録は開いた日から作り、閉じると消える。
- 決まったら消す。

## shots.js — 見比べの画像を撮る（docs/log/design-review.md の柱G）

393×852・2倍で、試しの記録・明暗・時刻・特大・紙を開く・差し替えの style を組み合わせて撮り、差し替えを横に並べて
番号を書いた `compare.png` を作る。使い方は頭のコメント（`--screens`・`--theme`・`--size`・`--clock`・`--sheet`・
`--scroll`・`--attire`・`--css 'B=…'`）。試しの記録は無難な字だけ。
差し替えなしの列は「今」（手帳）。装い「モダン」は `--attire modern` で列に足す。
見本の頁をそのまま撮るのは `--page 'tools/notes-proto.html,…'`（`--view`・`--dpr` は効く）。
**撮る前に**：この機械の日本語の字は IPA ゴシックだけで、明朝の見出しがゴシックに落ちる（apt には無い）。Noto を `~/.fonts` へ入れてから撮る——
`curl -sSLo ~/.fonts/NotoSerifJP.ttf 'https://raw.githubusercontent.com/google/fonts/main/ofl/notoserifjp/NotoSerifJP%5Bwght%5D.ttf'`、
ゴシックは `notosansjp/NotoSansJP%5Bwght%5D.ttf`、そのあと `fc-cache -f`（OFL。リポジトリには置かない）。

## vendor/

- `pdf.min.mjs` / `pdf.worker.min.mjs` — Mozilla の pdf.js v6.5.438。
  Apache License 2.0（`pdf.js-LICENSE`）。CDN から読まずに置いてあるのは、
  この道具が扱うのが心の中を書いたもので、**通信する先がそもそも無い**
  という状態にしておきたいからです。

## rig/ — 頁を開いたまま、要る所だけ撮る・測る（使いやすさと見た目の直しに。docs/usability.md）

架空の見本を一度だけ入れた頁を持ち続けるので、一枚 1〜3秒。日本語の字は `fc-list :lang=ja` で見て、無ければ上の Noto を。画と記録は `/tmp/kn` へ。
- `DPR=2 tools/rig/restart.sh`：立てる・立て直す（css や js を直したあと）。
- `python3 tools/rig/c.py 出力.png 文脈 席 x,y,w,h js …`：並べて撮る（四つ組で五枚まで。範囲と js は `-` で無し）。
  文脈は `phone|plus|pad|desk|small|side/light|dark[/日のずれ[/HH:MM]]`（plus＝利用者の iPhone 14 Plus）、席は `todo`（`+NN` で送る・`:週の面`・`@紙`）。
- `python3 tools/rig/q.py 文脈 席 js`：測るだけ。`kit.sh`（social を五つ）・`set.sh`（設定の頁）は c.py の近道。
- `node tools/rig/ux.js`：最初の一画面・押せる所の大きさを数で。前の版と比べるときは `git archive 1a7a3f2 | tar -x -C 別の所`
  を別の口で配り、`KNURL=http://localhost:8791/` を付ける。
- `node tools/rig/flows.js [名前…]`：毎日する15のことを実際に押して、手数・指の移動・的・待ち・見積もりの秒（`PATHS=1` で道すじ）。
- 二つ目の台：`RIG=8792 KNURL=http://localhost:8791/ node rig.js`（前の版を並べて撮る。c.py・q.py にも同じ `RIG=`）。
- `tools/rig/t.sh 台本…`：試験を三本ずつ、要る行だけ。`tools/rig/snap.sh 台本…`：いまの姿の写しで裏に回す（回っているあいだも次の編集に入れる）。
  `tools/rig/ship-bg.sh 台本…`：コミット済みの姿だけを別の作業場から main へ流す（門が回るあいだも編集できる）。
  文脈の五つ目は字の大きさ（`phone/light/0/14:20/xl`）、六つ目に `full` で使いこんだ量の架空の記録（`full.js`）。`python3 tools/rig/usage.py`：この会話で使った量。
- `node tools/rig/look.js [比べる版]`：止まっている画面（席・設定の奥・紙）を前の版と画素で突き合わせる（約40秒）。**共通の css・js を触ったら一度。**
  試験は色や太さの巻き添えを通す。違う画面は `/tmp/kn-look/diff.png` に左右で並ぶ（撮るときに動きを無理に止めると、よその層の切れ端が混ざる）。
