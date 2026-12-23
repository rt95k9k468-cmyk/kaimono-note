# 端末間の同期サーバー

iPhone・iPad・Surface で、**端末で暗号化した記録**を同期するためのサーバーです（仕様は docs/sync.md）。
Cloudflare の Worker と Durable Object（SQLite）を1つずつ使います。中継サーバー（`relay/`）とは別の Worker で、
合言葉も別です。

サーバーは内容を読めません。保存するのは暗号化されたデータと、暗号化した分類・記録の識別子だけです。
サーバーのデータは作り直せる複製で、元のデータは各端末と Dropbox のバックアップにあります。

- `room.mjs` — 同期の処理の本体（SQL と WebSocket 以外には依存しません）
- `worker.mjs` — Cloudflare への接続部分
- `room.test.mjs` — 外部に接続しないテスト（`node sync/room.test.mjs`。一括テストからは `tests/sync-room.js` で実行）

## 設置方法（Surface の Edge だけで設置できます）

設置したら、アプリの **設定 → 連携 → 端末間の同期** で接続します。**サーバーの URL と合言葉は、リポジトリ・
メモ・チャットなど、どこにも書いたり貼り付けたりしないでください**（中継サーバーと同じです）。

### ① 合言葉（ROOM_SETUP）を作成

接続する端末（iPhone）で **設定 → 連携 → 端末間の同期 → 合言葉をコピー** をタップします。
最初の1台を接続するときに、1回だけ使います。

### ② サーバーを設置

Cloudflare（中継サーバーと同じアカウント）で **Workers & Pages** → **Create** →
**Import a repository** → `kaimono-note` を選び、

- **Root directory**：`sync`
- 名前：`kurashi-sync`（そのまま）

と設定して **Deploy** をクリックします。保存先（Durable Object）は、Cloudflare が自動で作成します。
この方法で設置すると、`sync/` が更新されたときに、Cloudflare が自動で反映します。
**Build watch paths** を設定できる場合は `sync/*` にしておくと、アプリだけの変更では実行されません。

> 次の URL からも設置できます。ただし、自分の GitHub に別のリポジトリとして複製されるため、
> あとからの更新は自動では反映されません：
> `https://deploy.workers.cloudflare.com/?url=https://github.com/rt95k9k468-cmyk/kaimono-note/tree/main/sync`

### ③ 合言葉を設定

Worker の **Settings → Variables and Secrets → Add** を開き、Type を **Secret**、名前を `ROOM_SETUP`、
値に①の合言葉を貼り付けて **Deploy** をクリックします（②で入力を求められて設定した場合は不要です）。

### ④ 確認

Worker の画面に表示されている `https://kurashi-sync.<あなたの名前>.workers.dev/` を開きます。

- **くらしノートの部屋** と表示されたら完了です。
- **ROOM_SETUP が置かれていません** と表示されたら、③を行ってください。

### ⑤ 2段階認証

Cloudflare の **2段階認証** をオンにしてください（中継サーバーと同じアカウントで設定済みなら不要です）。

## 困ったときは

- **すべての端末をなくした場合**：③で `ROOM_SETUP` を新しい値に変更すると、その値で、もう一度最初の1台として
  接続できます。接続したら、なくした端末の接続を解除してください。
- **作り直す・使うのをやめる場合**：Worker を削除すると、サーバーのデータも削除されます。記録は各端末と
  Dropbox のバックアップに残っているので、新しいサーバーには、いずれか1台からすべて送信し直します
  （送信する前に確認が表示されます）。
- 費用：無料枠の範囲で使えます（1GB まで。文字だけなら数十年分）。

## 通信の仕様

| 宛先 | 送信 | 応答 |
|---|---|---|
| `POST /join` | `{code, name, schema}`（code は ROOM_SETUP か `/pair` の合言葉） | `{device, token, room, head, schema}` |
| `POST /pair` | — | `{code, until}`（10文字・10分間有効・1回だけ使用可・5回間違えると無効） |
| `GET /devices`・`DELETE /devices/<id>` | — | 一覧／接続の解除（認証情報が削除され、WebSocket も閉じる） |
| `POST /push` | `{schema, changes:[{op, shelf, item, base, body \| del:true}], sure?}` | `{head, results:[{op, ok, ver, seq} \| {op, ok:false, why:"ver", cur}]}` |
| `GET /pull?since=N&limit=` | — | `{room, head, schema, items:[{shelf, item, ver, seq, at, body \| del}], more, next}` |
| `GET /ws` | protocol に `kn-sync, <token>` | `{"head":N}` だけが届く。`ping` には `pong` を返す |

認証は `Authorization: Bearer <token>`。エラーは `{why}` で返します：`who`(401)・`code`(403)・`wait`(429)・`form`/`json`/`schema`(400)・
`big`(413)・`old`(426、アプリのバージョンが古い)・`many`(409、削除が多すぎる)・`ahead`(409、サーバーが作り直された)・`room`(500、サーバー内部のエラー)。
