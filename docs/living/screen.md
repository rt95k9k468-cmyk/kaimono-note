# living の画面（Phase 2 で決めたこと）

## 席

- 帯の四つめ（daily と health のあいだ。前の shopping の場所）。id・道は `living`／`#living`、絵は Phosphor の `house`。
  画面は `js/screen-living.js`（`KN.screens.living`）。数字キーは 4。
- 上の帯は共通のまま：題は今日（曜日つき）で押しても何も起きない。暦は持たない（archive・ノートと同じ `putCal(…, null)`）。
- 送る器は紙（`.tl-sheet`。screens.css の「外枠と、その中を流れる中身」の並びに `#screen-living` を足した）。
