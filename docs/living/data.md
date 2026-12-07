# living のデータ（Phase 2 で決めたこと）

## 置き場

- state（localStorage `kaimono-note-v2`）の入れ物 `living`。自動の控え・記録の写し・Dropbox・書き出しにそのまま乗る（利用者が選んだ）。
- 棚：`households` `people` `gifts` `events` `interactions` `suggestions` `customs` `decisions` `areas` `inbox` `words`
  `playbooks` `holds` `ai`、と `settings`。形は PLAN.md §4。棚の表は `store.js` の `livingShelves()`（関数の中＝TDZ）。
- 写真は state に入れない（ノートの画像の IndexedDB）。`ai`（ブリーフの全文）は Phase 8 で件数に上限。

## 決めごと

- どの一件も `id`（棚の頭つき `lp-` ほか）・`createdAt`・`updatedAt`・`deletedAt`・`visibility`（既定 `self`）。
- **消すは印だけ**（`deletedAt`）。一覧は印を除く。元に戻すは `restore`。
- reconcile は**欠けた欄を補うだけ**。ある値は書き換えない（知らない列挙の値も残す。画面は知らない値を既定として読む）。
  理由：新しい版の値を古い版が既定へ戻さない（storage.md「知らない欄」）。
- 書く道は `KN.store.living`（`list`・`get`・`add`・`update`・`remove`・`restore`・`settings`・`setSettings`）。返す一件は写し。
- 件数（`countsOf().living`）は消える前の控えの見張りと、控えの「空」の判定に入る。

## 同期（利用者が「はじめから送る」を選んだ）

- 送る：`ai` 以外の棚（`sync.js` の `SEND`）。端末だけ：`living.settings`・`living.ai`（`LOCAL`）。
- いまは部屋へ送るだけ。ほかの端末で受けて合わせる（`TAKE`）のは、画面ができてから足す。

## 試験

- `tests/living.js`（読み書き・読み直し・書き出し・同期の棚・古い記録、画面の席・面・＋と受信箱・設定・読み直しで残る）。`restore-practice.js`・`unknown-keep.js` にも living の材料。
