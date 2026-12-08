# social 現状調査（Phase 0・2026-12-07（月））

PLAN.md の各要素を、いまのコードのどこに作るか。コードは変えていない。

## 1. 先に知っておくこと（計画と既存の決めごとの食い違い）

Phase 1 以降は、計画の文言よりも下の扱いを優先する（CLAUDE.md・docs が上）。

| 計画の文言 | 既存の決めごと | 扱い |
|---|---|---|
| 🛒・⚙ のボタン | UI に絵文字を出さない | `icon("cart")`・`icon("gear")`（どちらも既にある） |
| social の上部に 検索・＋・受信箱・⚙ | 上の帯は全タブで一つ（`js/head.js` の `#head`）、右上は「さがす・設定」の二つだけ（screens-nav.md）。＋は下の帯の右端（`dockButton`） | 題・日付は共通の帯のまま。＋は `dockButton`、受信箱はホームの一段（件数つき） |
| 空の画面に「最初の一歩」の案内、「なぜ今か」 | 画面に説明文を書かない。空の画面は字ではなく絵（`js/empty-art.js`、`tests/empty-no-text.js`） | 理由は短い一言だけ。手順は `more()` で畳む |
| 「daily タブ（今日・週・月）」 | 席の名と id が違う：帯の **daily ＝ id `todo`**（`js/screen-todo.js`）。CLAUDE.md・docs/daily.md・`tests/daily-rules.js` の「daily」は **id `archive`**（日記。帯の名は archive） | 計画の daily は `todo` のこと。daily-rules の見張りは archive 側 |
| shopping の席を外す | 価格（prices）は shopping の紙の後ろの一枚で、**shopping の席の二度押し**で行く（`holds: ["prices"]`） | 価格の入口を Phase 1 の頭で決める（案：カートの紙の頭から一手） |
| PC は右の 400px パネル | 右から出る共通の部品は無い。紙 `KN.ui.sheet` は 639px 以下で下から、それより広いと真ん中（段組みは二段） | まず既存の紙で開き、右パネルは要るなら新しい部品として提案して止まる |
| （画面全般） | 全面リデザイン中 | 画面を触る前に docs/redesign.md と docs/traps.md の該当節 |

## 2. いまのタブ（`js/app.js` の `TABS`、5席）

| id | 帯の名 | 画面 | 備考 |
|---|---|---|---|
| `archive` | archive | `screen-archive.js` | 日記（Daily Log）。鍵（`lock.js`） |
| `notes` | notes | `screen-notes.js` | ノート（IndexedDB `kaimono-note-notes`） |
| `todo` | daily | `screen-todo.js` | 起動の席（`HOME`）。今日｜週｜月 |
| `list` | shopping | `screen-list.js`（＋裏に `screen-prices.js`） | ここを social に替える |
| `diet` | health | `screen-diet.js` | からだ |

席 `list` を参照している所：`app.js`（TABS・FACES・`HOME_OF_DRAWER`・帯の件数 `tripCount()`）・`head.js`（TABS・`shopDay`・暦）・
`keys.js`（席の数字キー）・`manifest.webmanifest`（近道 `#list`）・`replica.js`・`desk-split.js`・`capture.js`（行き先 `"list"`）・
`screen-archive.js`（買ったものから `showScreen("list")`）・`health-relay.js`（Siri の `?slot=add`）。**試験は67本が list に触れる。**

## 3. 対応表（計画 → 作る場所）

| 計画の要素 | 作る場所 |
|---|---|
| social の席 | `app.js` の `TABS`・`FACES`、`head.js`・`keys.js` の TABS、manifest の近道、`index.html` の `#screen-social` |
| social の画面（サブナビ・各面） | 新 `js/screen-social.js`（`KN.screens.social = { mount, render, onEnter, dockButton }`）＋ `css/screens.css` |
| データ層（§4） | `js/store.js` に入れ物 `social` を足し `reconcile()` で既定を補う。`js/sync.js` の `SEND`／`LOCAL` に必ず登録 |
| 日付の計算・ルールエンジン・取り込み解析 | 新 `js/social.js`（DOM を持たない。node で単体試験できる形）。ファイルは増やしすぎない（1つ増やすごとに3箇所登録） |
| 知識カードのシード（付録A） | コードの定数（`js/social.js` の中か `js/social-cards.js`）。利用者の上書き・ならわしだけ state へ |
| ＋（ひとこと入力） | 下の帯の＋（`dockButton`）。`capture.js` の行き先に social を足すかは Phase 4 で |
| カートの紙（Phase 1） | `screen-todo.js` の `faceTabs()`（3056行付近、`.wk-faces`）の右端。中身は `KN.screens.list` を紙の中で mount する |
| daily「今日」の家のことカード | `screen-todo.js` の今日の面（`headPage` の近く、2702行付近）。差し込みの口は無いので一か所足す |
| 週・月の重ね | 祝日と同じ口：週 3590行・月 3479行が `KN.holiday.of(k)` を読んでいる → `KN.social.marksOf(k)` を同じ形で。オン／オフは月の面の「しるし」(`marksOn`) か設定 |
| 設定（§2.10） | 新 `js/settings-social.js`（`settings-*.js` と同じ分け方） |
| social のノート | 読むだけ。`KN.notes` から冊 `living` を引き、押せば `KN.screens.notes.open(id)` |
| 書き出し JSON | state に入れれば `store.exportJSON`（手の書き出し・Dropbox・自動の控え）に自動で乗る。CSV・ICS は Phase 4・10（`js/ics.js` がある） |

## 4. データの置き場と移行

- 推す案：social の記録は `kaimono-note-v2` の state に入れ物 `social` を足す（足すだけ。既存の欄は作り替えない）。
  これで自動の控え・記録の写し（`live-idb.js`）・Dropbox・書き出しに何もせず乗る。
- 写真は state に入れない（ノートの画像と同じ IndexedDB `kaimono-note-images` の道）。AI 往復の履歴（ブリーフ全文）は
  大きくなるので件数の上限を持つか、別の棚へ。localStorage は端末で約5MB。
- 移行：Phase 1 は**無し**（記録には触れず、席だけ動かす）。Phase 2 は「新しい欄を足す」だけで既存の記録の作り替えは無いが、
  置き場（state か新しい IndexedDB か）は Phase 2 の頭で利用者に報告してから決める（CLAUDE.md「データの移行は先に報告」）。

## 5. 危ないところ

- **TDZ**：`store.js` は `let state = load()` がモジュールの途中で走る。`social` の既定を const で後ろに置くと起動で落ちる（`tests/traps.js`）。
- **同期の門**：state に新しい欄を足したら `sync.js` の `SEND`／`LOCAL` のどちらかに書く（`tests/sync-device.js` が止める）。
- **Phase 1 は計画の「消費：小」より重い**：席 `list` が約10ファイル・試験67本に絡む。席の id `list` と `KN.screens.list` は残し、
  帯から外して todo の上の紙として開く形にすると、壊す範囲が小さい（`#list` は todo＋カートの紙へ転送）。
- Siri から買うものへ（`?slot=add`・`tests/siri-inbox.js`）とホーム画面の絵の件数（`app.js` 522行付近）は shopping の件数を使う。席を外しても止めない。
- 個人データ：シード・試験は架空だけ。`note-organize.js` には題の照合表があるが social では使わない。
- `visibility: 'self' | 'couple'` は持つだけで、守る仕組みは無い（下の §9-2）。

## 6. §9 の答え

1. **タブとルーティング・状態**：`js/app.js` の `TABS` と `show(id)`。画面は `KN.screens.<id>`（`mount`・`render`・`onEnter`・`dockButton`）。
   道は `#<id>`（`hashchange`・`launchQueue`。閉じるときに消え、30分以内なら `keepPlace` が席と日を戻す）。状態は `js/store.js` の
   一つの state、`store.update` → `subscribe` で表の画面を組み直す。枠組みは無く `html\`…\`` と `node()`。
2. **保存**：端末内（localStorage `kaimono-note-v2`＋IndexedDB 数個。docs/storage.md「置き場は三つ」）。端末の外は Dropbox（控え）と、
   自分の3台の同期（Cloudflare の部屋、中身は端末で暗号化、既定は切。docs/sync.md）。**夫婦での共有の仕組みは無い**（同期も Dropbox も
   一人の鍵）。当面は「共有用の書き出し」から。
3. **ノートの living**：ノートの最上位の冊 `living` が既にある（6つの棚。`note-organize.js` の `SHELVES`、docs/notes.md「6つの棚」）。
   既定案どおり、social のホームの最下部に冊 `living`（中の小分類も）のノートを読むだけで並べる。**写さない**（Daily Log と同じ「写さず引く」）。
   名前の衝突：席は social に改名したので、ノートの冊 `living` とは重ならない。ぜんぶをさがす（`search-all.js`）では出どころの札で分ける。
4. **daily の今日・週・月**：`js/screen-todo.js` の `faceTabs()`（`face` が `today`／`week`／`month`）。外から差し込む口は週・月の
   `KN.holiday.of(k)` と同じ形を足すのがいちばん小さい。今日の面には口が無いので Phase 5B で一か所足す。
5. **shopping のデータ**：state の `categories`・`stores`・`products`（価格の履歴を含む）・`items`・`sets`。席を外しても state には触れないので残る。
6. **通知**：ある。`js/notify.js`（開いているあいだ＋戻ったときの取りこぼし）と `js/bell.js`（閉じていても鳴る。中継所に時刻だけ渡す。
   設定と中継所が揃ったときだけ）。social は当面アプリ内の表示だけ。bell への足しは Phase 10 で（中継所の URL には触れない）。
7. **試験とビルド**：Playwright、`tests/` に234本。1本は `NODE_PATH=/opt/node22/lib/node_modules node tests/<名>.js`（数秒〜数十秒）。
   全部は `tests/run-all.js` 約11分（裏で）。main へは `node .claude/ship.js [台本]`（取りこみ → 門 `run-all.js --gate` → 枝 → main）。
   ビルドの段は無い（素のファイルを GitHub Pages で配る）。一枚版は `build-standalone.js`。新しい `.js` は `index.html`・`sw.js` の
   `ASSETS`・`build-standalone.js` の `JS` の3箇所。`stamp-build.js` はローカルで実行しない。

## 7. 見積りの直し

| Phase | 計画 | 調べたあと |
|---|---|---|
| 1 | Sonnet・低〜中、消費：小 | Sonnet・中、消費：中（試験67本の席 list の扱い。価格の入口を先に決める） |
| 2 | Opus・高（データ）＋Sonnet・中 | 同じ。置き場の報告を頭に |

## 8. Phase 1 で決めたこと（利用者が選んだ）

- 🛒 のボタン・下からの紙・PC の右パネルは作らない。daily の頭の 今日｜週｜月 の右に 買うもの｜価格 を置き、押すと daily の続きの面として
  買うもの・価格が開く（帯は daily のまま）。決めごとは docs/shopping.md「daily の続きの面」。
- 価格の入口はその 買うもの｜価格 の札（席の二度押しは無くなった）。
- 月の面の「しるし」（しるし帳）は外した（頭の行に入りきらないため。記録は残す）。
- 帯は Phase 2 で social が入るまで四席。席の id `list` と `KN.screens.list` は残し、`#list`・近道・Siri はそのまま買うものを開く。
