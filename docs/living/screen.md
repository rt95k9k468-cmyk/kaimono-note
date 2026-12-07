# living の画面（Phase 2 で決めたこと）

## 席

- 帯の四つめ（daily と health のあいだ。前の shopping の場所）。id・道は `living`／`#living`、絵は Phosphor の `house`。
  画面は `js/screen-living.js`（`KN.screens.living`）。数字キーは 4。
- 上の帯は共通のまま：題は今日（曜日つき）で押しても何も起きない。暦は持たない（archive・ノートと同じ `putCal(…, null)`）。
- 送る器は紙（`.tl-sheet`。screens.css の「外枠と、その中を流れる中身」の並びに `#screen-living` を足した）。

## 面（サブナビ）

- 8面：ホーム／人と家／贈答／暦／子ども／運営／AI／知識（`FACES`。id は home・people・gifts・cal・kids・ops・ai・know）。
  札は `KN.ui.chipRow`、紙の外に留める。電話は横に送り、840px から折り返す（PC の左の縦の列は作らない。左はもう帯の列）。
- 面を替えても流さない（同じ席の中。今日→週 と同じ）。面は記録ではないので、読み直すとホームから。
- 空の面は絵（`KN.emptyArt.house`）と「〜はありません」だけ（`tests/empty-no-text.js`）。

## ＋と受信箱

- ＋は下の帯の右（`dockButton`）、どの面からでも同じ「ひとこと」の紙（`as: "dialog"`）。札8つ（もらった・あげた・会った・近況・
  ほしい物・決めた・保留・メモ）は一つだけ選べ、もう一度押すと外れる。入れるのは `inbox` に「札：ひとこと」の文字列だけ
  （欄を足さない。振り分けは Phase 4 から）。
- 受信箱はホームの一段（件数・新しい順・いつ は `formatDay`）。× は印だけ（`remove`）。入れる・外すのどちらも「元に戻す」。

## 設定（`js/settings-living.js`、目次の「席」）

- 地域・今日に出す件数（1〜5）・静かな時間（入れると 22:00〜7:00）・見直しの曜日と時刻・AI に渡すときの名前の出し方・季節のひとこと・
  living を書き出す（`kurashi-living-日付.json`。消した印の一件も）。書いたら組み直しは subscribe に任せる。
- 家族の基本は Phase 3（人と家）。living だけの取り込みは作らない（全体の取り込みは「出し入れ」。上書きの事故を増やさない）。
