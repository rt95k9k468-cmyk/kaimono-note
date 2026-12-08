# social のデータ（Phase 2 で決めたこと）

## 置き場

- state（localStorage `kaimono-note-v2`）の入れ物 `social`。自動の控え・記録の写し・Dropbox・書き出しにそのまま乗る（利用者が選んだ）。
- 棚：`households` `people` `gifts` `events` `interactions` `suggestions` `customs` `decisions` `areas` `inbox` `words`
  `playbooks` `holds` `ai`、と `settings`。形は PLAN.md §4。棚の表は `store.js` の `socialShelves()`（関数の中＝TDZ）。
- 写真は state に入れない（ノートの画像の IndexedDB）。`ai`（ブリーフの全文）は Phase 8 で件数に上限。

## 決めごと

- 前の名前は `living`。保存の `social` が無く `living` があれば、読み込みで中身を `social` へ写す（reconcile）。`living` は消さない
  （古い版が読んでも壊れない）。両方あれば `social`。同期の部屋の `living.*` は古いまま残り、`social.*` が新しく送られる。

- どの一件も `id`（棚の頭つき `lp-` ほか）・`createdAt`・`updatedAt`・`deletedAt`・`visibility`（既定 `self`）。
- **消すは印だけ**（`deletedAt`）。一覧は印を除く。元に戻すは `restore`。
- reconcile は**欠けた欄を補うだけ**。ある値は書き換えない（知らない列挙の値も残す。画面は知らない値を既定として読む）。
  理由：新しい版の値を古い版が既定へ戻さない（storage.md「知らない欄」）。
- 書く道は `KN.store.social`（`list`・`get`・`add`・`update`・`remove`・`restore`・`settings`・`setSettings`）。返す一件は写し。
- 件数（`countsOf().social`）は消える前の控えの見張りと、控えの「空」の判定に入る。

## 同期（利用者が「はじめから送る」を選んだ）

- 送る：`ai` 以外の棚（`sync.js` の `SEND`）。端末だけ：`social.settings`・`social.ai`（`LOCAL`）。
- いまは部屋へ送るだけ。ほかの端末で受けて合わせる（`TAKE`）のは、画面ができてから足す。

## 試験

- `tests/social.js`（読み書き・読み直し・書き出し・同期の棚・古い記録、画面の席・面・＋と受信箱・設定・読み直しで残る）。`restore-practice.js`・`unknown-keep.js` にも social の材料。

## 人と家（Phase 3）

- 計算は `js/social.js`（`KN.social`。画面を持たない）。日は 'YYYY-MM-DD' の文字列で、UTC の暦で数える（時差に触れない）。
  満年齢は誕生日の前日に加わる（学年の境目も同じ。2/29 生まれは平年の 2/28）。
- relations の一件 `{ toPersonId: B, kind }` は「B は この人の kind」。**逆向きは書かずに読む**（`graph()`。片方だけ直して
  食い違わない）。続柄 roles の self・spouse・child も線にする（自分と配偶者は夫婦、子は二人の子）。
- 呼び方は近い道（4歩まで）を縮めて（親の子＝きょうだい ほか）表で引き、無ければ「母の妹」とつなぐ。性別が無ければ
  中立の言い方（親・きょうだい）、上か下かは両方の生年月日があるときだけ。
- 誕生日は `birthDate`、年が分からなければ `birthMonthDay`（'MM-DD'）。紙はどちらか一方を書き、他方は null。

## 贈答のあとの流れ（Phase 4）

- 贈答の欄は PLAN §4 の Gift に、`returnStage`（'considering'｜'arranged'｜'done'。無ければ「お礼済」）を足しただけ。
- もらった贈答は、入れるときに `KN.social.followOf` で `thanksDue`（3日後）・`returnPolicy`（付録A の returnRules）・`returnDue`・目安額
  （半返し〜1/3返し。100円単位）が付く。紙で直した値が残る。家のならわし（householdRule）は「要否は家しだい」の印だけ（期限は付けない）。
- 香典の返礼期限は命日＋49日。贈り主に命日の人がいなければ、もらった日の前60日以内でいちばん近い命日。無ければ期限なし。
- 提案（suggestions）への書き出し・14/7/3/1日前の知らせは、ルールエンジンとホーム（Phase 5A・5B）で。ボードは欄を読むだけ。
