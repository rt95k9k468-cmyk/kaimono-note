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
