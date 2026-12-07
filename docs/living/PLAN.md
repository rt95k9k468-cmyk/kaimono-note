# くらしノート「living」タブ 実装計画（Claude Code用）

- 作成日：2026-12-07（月）
- 目的：家族・子ども・親戚・人付き合いが「ただ暮らしているだけで回る」ようにする living タブを、1つの大きなタブとして作る。あわせて shopping タブを廃止し、daily タブの🛒ボタンから開く形にする。
- 背景資料（任意）：claude.ai の設計書「家族・親戚・人付き合いが『ただ暮らすだけで回る』ための機能設計」 https://claude.ai/artifact/KjuM9x9EghJTtJLwQJodDN （Claude Code から読めなくても、この計画だけで実装できるように書いてある）

---

## §0 Claude Code への共通ルール（毎セッション最初に読む）

### 0.1 進め方
- 1セッション＝1フェーズ（§7）。開始時に読むのは §0・§4・該当フェーズの節だけ。ほかの節は必要になったときに見出しで探して部分的に読む（全文を毎回読まない）。
- 報告・コミットメッセージ・コードのコメントは日本語で書く。
- 作業は小さく刻む。一区切りごとにコミットして作業ブランチへ push する。main へのマージはテストが通ってから。作りかけを30分ぶん以上溜めない。
- コミット本文の最後に「次：◯◯」を1行書く。push を報告するときもその1行を添える。
- 長いテスト・ビルドは裏で回し、待たずに次の作業へ進む。
- 区切りごとに「このまま続ける」と「新しいセッションにする」のどちらが安いかを一言添える。
- 「続き」と言われたら、git log -3 と git status だけを見て、最後のコミットの「次：」から再開する。調べ直さない。
- 大きく消費しそうな作業（広い範囲の読み込み、大きな作り替え、全テスト）は、始める前に一言宣言し、推奨モデル・エフォート・セッションの分け方を示す。
- 区切りごとに、使った量の目安（読んだファイル数・変えた行数・実行したテスト）を報告する。

### 0.2 守ること
- 個人データ（家族の名前・誕生日・住所・健康情報）をリポジトリに書かない。テストとシードには架空のデータだけを使う。実データはアプリの初回セットアップ画面から入れる。
- 既存のデータ（ノート・daily・shopping）を壊さない。保存形式を変えるときは、移行処理とバックアップを先に作る。
- 既存のデザイン（色・余白・アイコン・フォント）に合わせる。新しいUIライブラリは入れない。必要だと思ったら提案して止まる。
- 外部のAI APIは使わない。AIとの連携はコピー＆ペーストで行う（§6）。

### 0.3 用語
- 家（世帯）：親戚づきあいの単位。贈答の台帳は家ごとに持つ。
- 持ち主：その家・領域の「思いつく・段取る・実行する」を丸ごと持つ人（自分／妻／二人）。
- 準備開始日：行事の当日ではなく、着手すべき日。知らせるのはこの日。
- 知識カード：世間の型（時期・相場・のし）。根拠URLと最終確認日を持つ。
- ならわし：家ごとの決まり。知識カードより優先する。
- 提案：ルールエンジンが作る「やること」。理由・持ち主・準備開始日・期限を持つ。

---

## §1 完成像と受け入れ基準

### 1.1 タブ構成の変更
- shopping タブを廃止し、living タブを追加する（現在のタブ一覧は Phase 0 で書き出す）。
- daily タブの「今日・週・月」の切り替えボタンの右に🛒ボタンを置く。押すと買い物リストが開く（スマホは下から出るシート、PCは右側のパネル）。閉じると元の表示に戻る。既存の買い物データと機能はそのまま使う。
- daily の「今日」に living の「家のこと」カード（今日の3つと、期限の近いお礼）を出す。「週」「月」には living の行事と準備開始日を重ねて表示する（オン／オフ可）。

### 1.2 全体の受け入れ基準
- [ ] 「12/24 山田さん 絵本」の一行で贈答を記録でき、お礼 → お返しの要否 → 期限が自動で出る
- [ ] 家族・親戚の誕生日を入れると、年齢・学年・クラス・行事・準備開始日が自動で並ぶ
- [ ] ホームに「今日の3つ」が理由つきで出て、済／あとで／今年はしない／来年から を選べる
- [ ] 家ごとの台帳（こちらから／向こうから）と、我が家の相場表が見られる
- [ ] AIブリーフをコピーし、Claudeの回答を貼ると、差分を確かめて反映でき、元に戻せる
- [ ] 持ち主・決定ログ・週次レビューが使える
- [ ] すべてのデータを書き出せる（JSON・CSV）
- [ ] スマホ（縦）とPCの両方で使える

---

## §2 画面設計

### 2.1 living タブの骨組み
- 上部：タイトル「living」、今日の日付（曜日つき）、検索、＋（クイック追加）、受信箱（件数バッジ）、⚙（設定）。
- サブナビ：ホーム／人と家／贈答／暦／子ども／運営／AI／知識。スマホは横にスクロールするチップ、PCは左の縦メニュー。
- PCは3列（サブナビ・一覧・詳細）、スマホは1列で、詳細は下からのシートで開く。
- ＋はどの画面からでも使える「ひとこと入力」。テンプレートのチップ：もらった・あげた・会った・近況・ほしい物・決めた・保留・メモ。

### 2.2 ホーム（いま考えること）
上から順に並べる。
1. 今日の3つ：提案の上位3件。各カードに「なぜ今か」「持ち主」「期限」「前回の記録へのリンク」と、ボタン［済］［あとで▼（明日・週末・来週・日付指定）］［今年はしない］［来年から］。
2. お礼・お返し待ち：期限の近い順、残り日数つき。
3. 4週間の見通し：行事・誕生日・準備開始日を日付順に、週ごとに区切って表示。
4. 今日の人：誕生日・記念日・命日の人と、連絡の目安の間隔が来た人（「そういえば」）。
5. 次に会う人：予定に入っている人の「次に会ったら」メモ。
6. 受信箱：未仕分けの件数と、上から3件。
7. 週次レビュー：日曜の夜はボタンを強調（10分のガイド、§2.7）。
8. 季節のひとこと（任意・オフにできる）：二十四節気や旬の小さな行事。
9. living のノート（あれば）：ノートの living フォルダの一覧（§9-3 で扱いを決める）。

### 2.3 人と家
- 家の一覧（カード）：家の名前・持ち主・地域・次の出来事・最後のやりとり。
- 家の詳細：構成員（年齢・学年を自動表示）、ならわし、台帳（年ごと・行事ごと）、年賀状と喪中の状態（年ごと）、住所と所要時間、宗派・菩提寺、メモ、関連する予定、もてなしの貸し借り。
- 人の詳細：呼び名・ふりがな・続柄（自分／妻／子どもから見た呼び方を自動表示）・誕生日（年不明でも可）・連絡手段・好き／苦手・配慮事項・ほしい物・近況・次に会ったら・会った記録（タイムライン）・連絡の目安の間隔・ライフイベント・貸し借り・別名。
- 家系図（簡易）：自分と妻を中心に、親・きょうだい・その子どもまで。
- グループ：子ども経由の知り合い（園・児童センターなど）、恩師・元職場、友人。
- 検索：名前・ふりがな・別名（「◯◯くんママ」など）で横断して探せる。

### 2.4 贈答
- 一覧：もらった／あげた／予定／アイデア。家・人・行事・年・名義・財布で絞り込める。
- お礼・お返しボード：未お礼 → お礼済 → お返し検討 → 手配済 → 完了。スマホはリストと状態チップ、PCはかんばん。
- 贈る前チェック（相手と行事を選ぶ）：その家との過去のやりとり（品のかぶり警告）、好み・苦手・配慮事項、家族構成と年齢、前回の金額、ならわし、我が家の相場、のし・表書き・水引、到着希望日から逆算した注文日を1画面で見せる。
- 我が家の相場表：行事×関係（例：お年玉×小学生の甥姪）ごとに額を記録し、過去の実績を自動で並べる。
- ほしい物メモ／あげたい物ストック（URL・写真つき）。
- 交際費：月別・家別の合計とCSV書き出し（家計簿の区分に合わせて列名を変えられる）。
- 写真から記録：AIタブの「写真の読み取り」ブリーフへつなぐ。

### 2.5 暦
- 年間ビュー：12か月の行事と準備開始のしるし（地域設定で時期が変わる）。
- 月ビュー：行事・誕生日・記念日・準備開始日。
- あいさつ状：家×年の表（年賀状の出した／もらった、喪中、寒中・暑中）。宛名のCSV書き出し。喪中の家は年賀状の対象から自動で外す。
- 帰省プランナー：日程、交通・宿の予約開始日、相手別のお土産（かぶり警告）、お年玉（人数×額、新札）、持ち物、実家での予定、費用。
- 家族年表：10年分の「年×家族全員」の年齢・学年・節目（入園・入学、七五三、長寿祝い、年忌）。
- 我が家の定番：去年やった季節の小さな行事を、今年の候補として出す（義務にしない）。

### 2.6 子ども
- 子どものカード：月齢・年齢・クラス（4月1日基準）・次の節目。
- 時期カード：今の時期の行事・準備・手続き（公式リンクつき）。
- 健診・予防接種：通知は自治体アプリ（母子モなど）に任せ、ここでは「予約した」「誰が付き添う」だけを記録する。
- 行事テンプレート：誕生日会、七五三（数え年と満年齢の両案を出す）、入園、入学、節句。
- ことばの記録：初めての言葉、語彙、二語文、言い間違い、好きな絵本を日付つきで残し、語彙数の推移を見せる。
- もらった物：誕生日・クリスマス・お年玉を、誰から・何を・いくら・使い道まで。
- ほしい物リスト：祖父母や親戚に送るテキストを作る（重複を防ぐ）。
- 人間関係：先生・友だち・その保護者（クラス替えで更新）。
- 将来年表：入園・入学・卒業・成人。

### 2.7 運営（夫婦）
- 持ち主ボード：領域（自分の実家、妻の実家、各きょうだいの家、子どもの行事、年賀状など）×持ち主。各領域に「最低限の約束」（例：お礼は3日以内）を書ける。
- 決定ログ：決めたこと・見送った案・理由・日付。
- 相談したいこと箱：入れた項目は週次レビューの議題に自動で入る。
- 週次レビュー（10分のガイド）：受信箱の仕分け → 今週もらった物のお礼確認 → 4週間先までの準備開始 → 保留の確認 → 夫婦で決めること。
- 記念日：結婚記念日・誕生日と、夫婦間の贈り物の履歴。
- 家の大事な情報：緊急連絡先、かかりつけ、園の連絡先、書類の置き場所（表示する範囲を限定する）。

### 2.8 AI
- ブリーフ作成：目的を選ぶ → 含める範囲（期間・人・家）とプライバシー段階を選ぶ → プレビュー → コピー。
- 貼り戻し：テキスト欄に貼る → 解析 → 差分プレビュー（追加・変更・完了・要確認。1件ずつ外せる） → 反映 → 「元に戻す」。
- 履歴：目的・日時・送ったブリーフ・反映した差分。

### 2.9 知識
- 知識カード一覧：分類・地域・最終確認日・根拠URL。編集できる。
- ならわし：全体と家ごとの上書き（例：「お中元はしない」「七五三は満年齢」「長寿祝いは数え年」）。
- 段取りテンプレート：誕生日会・帰省・七五三・入園・法事への参列など。「◯日前に何を・持ち主」の形。
- 年1回の見直し：カード更新用のブリーフを作る（§6）。

### 2.10 設定
- 地域（既定：九州）、家族の基本（自分・妻・子ども）、今日に出す件数（既定3）、静かな時間帯、週次レビューの曜日と時刻（既定：日曜20時）、プライバシーの既定段階（既定2）、書き出しと取り込み。

### 2.11 daily タブとの連携
- 「今日」：living カード（今日の3つと、期限の近いお礼）。カードから living のホームへ移れる。
- 「週」「月」：living の行事と準備開始日を、色を変えて重ねる（オン／オフ可）。
- 🛒ボタン：「今日・週・月」の右端に、同じ高さのアイコンボタン（読み上げ名「買い物リスト」）。未チェックの件数をバッジで出してもよい。スマホは高さ90%のシート、PCは幅400px前後の右パネル。背景のタップ・Escキーで閉じ、閉じても daily の表示は保たれる。
- 旧 shopping タブへのリンクや保存された状態があれば、daily＋🛒が開いた状態へ転送する。
- living から買い物へ：「買い物に追加」ボタン（例：ポチ袋、新札、のし紙、お土産）。

### 2.12 使いやすさの約束（全画面共通）
- 入力は最短にする：一行入力、候補チップ、最近の人・家を上に出す。
- スマホのスワイプ：右＝済、左＝あとで（設定でオフにできる）。
- 操作のあと5秒間「元に戻す」を出す。
- 空の画面には「最初の一歩」の案内を出す。
- 持ち主（自分／妻／二人）ごとに色を1つ決める。色だけに頼らず、ラベルも付ける。
- 日付は常に曜日つきで表示する（例：12/24（木））。
- 文言は責めない（「〜し忘れています」ではなく「そろそろ〜の時期です」）。
- タップ領域は44px以上、文字は大きめにする。

---

## §3 取り入れる使いやすさ（出典 → living での形）

| アプリ・考え方 | 取り入れる点 | living での場所 |
| --- | --- | --- |
| Monica | 人どうしの関係、誕生日の自動リマインド、連絡の間隔、出会い方、贈り物（あげた・もらった・アイデア）、貸し借り、会った記録のタイムライン | 人と家・贈答 |
| Dex・Clay | 連絡の間隔を人ごとに調整し、来た人を一覧にする | ホーム「今日の人」、人の詳細 |
| Starrise Contacts | 週の初めに今週の節目を一覧、ひと目で分かる表示 | ホーム「4週間の見通し」、daily 連携 |
| Fambot・Doubtfire・Babs | 写真やメールから予定とやることを抜き出す、毎日の計画、担当の表示 | AI（写真の読み取り）、ホーム、持ち主 |
| familymind | 誰が何を担っているかを見えるようにする（見えない仕事も） | 運営「持ち主ボード」 |
| Norton Family Assistant | 送る・払う・予約するは人の承認を待つ | AI「差分プレビュー → 承認」 |
| Cozi | 人ごとの色分け、今日のアジェンダ、週のまとめ | 暦、daily 連携、週次レビュー |
| FamilyWall | 家族の大事な連絡先帳 | 運営「家の大事な情報」 |
| TimeTree | 予定ごとのメモ | 暦の予定メモ |
| お付き合い簿 | 名簿と贈答の記録をシンプルに。データを外に出さない | 人と家・贈答 |
| Gift Recorder | 夫婦で共有、写真・金額・イベント、PDF・CSV | 贈答・書き出し |
| プレプレ記録・ギフロ | 贈りたい物の候補、贈り先ごとの一覧、お年玉などの行事 | 贈答「あげたい物」、暦 |
| Okaeshi | お返しの種類ごとの期限と目安額の自動計算、段階通知（14・7・3・1日前）、四十九日のアラート | 贈答「お礼・お返しボード」 |
| LINE | 誕生日が近い人を前もって表示、ほしい物リストを送る | ホーム、子ども「ほしい物リスト」 |
| 母子モ | 生年月日から月齢ごとの情報を出す | 子ども「時期カード」（通知は母子モに任せる） |
| Fair Play | 1枚を丸ごと持つ（思いつく・段取る・実行する）、最低限の約束 | 運営「持ち主ボード」 |
| GTD | 週次レビュー、指定日に再浮上する保留 | 週次レビュー、保留 |

---

## §4 データモデル

保存方式と言語は既存に合わせて読み替える（例は TypeScript 風）。すべてのエンティティに共通で `id`, `createdAt`, `updatedAt`, `deletedAt?`（論理削除）, `visibility: 'self' | 'couple'` を持たせる。

```ts
type ID = string;
type ISODate = string;           // 'YYYY-MM-DD'
type Owner = 'self' | 'spouse' | 'both';
type Region = '北海道' | '東北' | '関東' | '北陸' | '東海' | '関西' | '中国' | '四国' | '九州' | '沖縄';

interface Household {            // 家（世帯）
  id: ID; name: string; region: Region; owner: Owner;
  address?: string; travelTime?: string; religion?: string; temple?: string;
  customs: CustomRule[];         // ならわし
  greetings: { year: number; nengajoSent?: boolean; nengajoReceived?: boolean; mourning?: boolean; kanchuSent?: boolean }[];
  flags: { sendsOchugen?: boolean; sendsOseibo?: boolean; sendsNengajo?: boolean; sendsShochu?: boolean };
  hostingNote?: string;          // 「次はこちらが招く番」など
  memo?: string;
}

interface Person {
  id: ID; householdId?: ID; displayName: string; kana?: string; aliases: string[];
  birthDate?: ISODate; birthMonthDay?: string;    // 年が不明なら 'MM-DD'
  sex?: 'female' | 'male';                        // 七五三の判定にだけ使う
  deathDate?: ISODate;
  roles: ('self' | 'spouse' | 'child' | 'mother' | 'father' | 'grandparent' | 'parent' | 'sibling' | 'nephewNiece' | 'teacher' | 'friend' | 'other')[];
  relations: { toPersonId: ID; kind: 'parent' | 'child' | 'spouse' | 'sibling' | 'other'; label?: string }[];
  contacts?: { kind: 'tel' | 'line' | 'mail' | 'other'; value: string }[];
  likes?: string[]; dislikes?: string[];
  considerations?: string[];     // 配慮事項（食物アレルギー等）。既定でAIに渡さない
  wishes?: { text: string; url?: string; addedAt: ISODate; done?: boolean }[];
  updates?: { date: ISODate; text: string }[];     // 近況
  askNext?: string[];                               // 次に会ったら
  keepInTouchDays?: number; lastContact?: ISODate;
  groups?: string[];                                // 例：'園', '児童センター', '恩師'
  howWeMet?: string;
  childInfo?: { enrolled?: boolean; wantsDaycare?: boolean; shichigosanBasis?: 'kazoe' | 'man' };
}

type Occasion = '出産' | '結婚' | '入園入学' | '卒業' | '就職' | '新築' | '見舞い' | '快気' | '香典' | '法事'
  | 'お中元' | 'お歳暮' | '誕生日' | 'クリスマス' | 'お年玉' | '初誕生' | '七五三' | '節句' | '長寿'
  | '母の日' | '父の日' | '敬老の日' | 'お土産' | 'お下がり' | 'もてなし' | 'その他';

interface Gift {
  id: ID; direction: 'received' | 'given' | 'planned' | 'idea';
  date?: ISODate; personIds: ID[]; householdId?: ID;
  item: string; amount?: number; occasion: Occasion;
  nameOn: 'couple' | 'self' | 'spouse' | 'child';  // 名義
  wallet: 'shared' | 'self' | 'spouse';            // 財布
  thanks: 'none' | 'done'; thanksDue?: ISODate;
  returnPolicy?: 'required' | 'notRequired' | 'householdRule' | 'undecided';
  returnDue?: ISODate; returnGiftId?: ID;
  noshi?: string; photo?: string; url?: string; memo?: string;
}

interface LifeEvent {
  id: ID; kind: 'birth' | 'marriage' | 'death' | 'enrollment' | 'graduation' | 'job' | 'moving' | 'newHome'
    | 'hospital' | 'recovery' | 'retirement' | 'stay' | 'other';
  date: ISODate; personIds: ID[]; householdId?: ID; memo?: string;
}

interface Interaction { id: ID; date: ISODate; personIds: ID[]; place?: string; summary?: string; next?: string }

interface Suggestion {           // 提案（＝やること）
  id: ID; cardId?: string; title: string; why: string;
  targetPersonId?: ID; targetHouseholdId?: ID; relatedGiftIds?: ID[];
  owner: Owner; startDate: ISODate; dueDate?: ISODate;
  status: 'open' | 'done' | 'snoozed' | 'skipThisYear' | 'fromNextYear' | 'never';
  snoozeUntil?: ISODate;
  source: 'card' | 'event' | 'ai' | 'manual';
  occurrenceKey: string;         // 重複生成を防ぐキー（cardId＋対象＋年など）
}

interface KnowledgeCard {
  id: string; category: string; title: string; trigger: Trigger; leadDays: number;
  suggestion: string; appliesTo: 'self' | 'household' | 'person' | 'child';
  conditions?: Record<string, unknown>; noshi?: string; note?: string;
  source?: string; lastVerified: ISODate; confidence: '公的' | '一般的な目安';
}

type Trigger =
  | { type: 'annual'; month: number; day: number }
  | { type: 'annualRange'; start?: string; end?: string; regionTable?: string }  // 'MM-DD'。regionTable は付録Aの表名
  | { type: 'nthWeekday'; month: number; weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6; nth: number }
  | { type: 'birthday' }
  | { type: 'age'; years?: number; months?: number }
  | { type: 'schoolYear'; classAge?: number; grades?: number[]; month: number; day: number }
  | { type: 'shichigosan'; ages: { female: number[]; male: number[] } }
  | { type: 'longevity'; ages: number[] }
  | { type: 'memorial'; nths: number[] }
  | { type: 'anniversary'; field: string }
  | { type: 'event'; eventKind: LifeEvent['kind'] }
  | { type: 'giftReceived' }
  | { type: 'interval' }
  | { type: 'once'; date: ISODate };

interface CustomRule { scope: 'global' | 'household'; householdId?: ID; key: string; value: string }
interface Decision { id: ID; date: ISODate; text: string; rejected?: string; reason?: string }
interface Area { id: ID; name: string; owner: Owner; minimumStandard?: string; householdIds?: ID[] }
interface InboxItem { id: ID; text: string; photo?: string; createdAt: string; parsed?: unknown }
interface WordLog { id: ID; childId: ID; date: ISODate; kind: 'firstWord' | 'word' | 'twoWord' | 'mistake' | 'book' | 'other'; text: string; memo?: string }
interface Playbook { id: ID; name: string; steps: { offsetDays: number; text: string; owner?: Owner }[] }
interface Hold { id: ID; text: string; resurfaceOn: ISODate; personId?: ID; householdId?: ID }  // 保留（ティックラー）
interface AiExchange { id: ID; createdAt: string; purpose: string; brief: string; response?: string; appliedDiff?: unknown }
interface LivingSettings {
  region: Region; todayLimit: number; quietHours?: [string, string];
  weeklyReview: { weekday: number; time: string }; privacyDefault: 1 | 2 | 3;
  seasonalTips: boolean; weddingDate?: ISODate;
}
```

---

## §5 ルールエンジン（提案の作り方）

### 5.1 流れ
1. 今日から120日先までについて、知識カード × 人・家 × 設定から「発生」を作る。
2. 各発生に「準備開始日 ＝ 期限 − leadDays」を付ける。
3. 上書きの順は「ならわし → 去年の履歴 → 知識カード」。例：その家のならわしが「お中元はしない」なら、その家のお中元の発生は作らない。
4. occurrenceKey で重複を除き、既存の Suggestion と突き合わせて状態を引き継ぐ。
5. 並べ替え：①期限を過ぎたお礼 ②準備開始日を過ぎて期限が近いもの ③今日が準備開始日のもの ④その他。今日の画面には上位 todayLimit 件を出す。
6. 起動時と日付が変わったときに計算し直す（重い処理は差分だけ）。
7. 持ち主は「家の持ち主 → 領域の持ち主 → 既定（自分）」の順で決める。

### 5.2 日付の計算（単体テスト必須）
- 満年齢：誕生日の前日に1つ加わる（年齢計算に関する法律）。学年の境目もこの扱いに合わせる。
- 小学校の入学年：誕生月日が 04-01 以前なら「生年＋6」、04-02 以降なら「生年＋7」。
- 年度 FY のクラス年齢（保育）＝ FY − 入学年 ＋ 6（0〜5）。学年 ＝ FY − 入学年 ＋ 1（1〜6が小、7〜9が中、10〜12が高）。
- 数え年 ＝ その年 − 生年 ＋ 1。
- 七五三の候補年：数え年なら「生年＋年齢−1」、満年齢（その年に満◯歳になる）なら「生年＋年齢」。当日の目安は 11-15、写真館の予約は180日前から。
- 年忌：一周忌 ＝ 命日＋1年。n回忌（n≥3）＝ 命日の年＋(n−1)年。対象は 1・3・7・13・17・23・27・33。
- 長寿：満なら「生年＋年齢」、数えなら「生年＋年齢−1」。年齢は 60・70・77・80・88・90・99・100。
- 第n曜日：母の日（5月第2日曜）、父の日（6月第3日曜）、敬老の日（9月第3月曜）。
- 地域による期間：お中元は「贈る相手の家」の地域で判定する（付録A の ochugenByRegion）。

テストケース（すべて架空）：
- 2025-12-10 生まれ → 入学年 2032。FY2027 のクラス年齢 1、FY2029 は 3。七五三（3歳）は数え 2027／満 2028、7歳は数え 2031／満 2032。
- 2026-04-01 生まれ → 入学年 2032。2026-04-02 生まれ → 入学年 2033。
- 2027年：母の日 05-09、父の日 06-20、敬老の日 09-20。
- 命日 2025-03-10 → 一周忌 2026-03-10、三回忌 2027、七回忌 2031。
- 1961年生まれ → 古希は満 2031／数え 2030。

### 5.3 提案への反応
- 済：記録する。必要なら台帳や贈答への入力を促す。
- あとで：snoozeUntil を設定する。
- 今年はしない：その年の発生を閉じる。2年続いたら「この家とはやめる（never）」を提案する。
- 来年から：今年の分を閉じ、来年は通常どおり出す。
- 文言は「そろそろ◯◯の時期です」の形にし、責める表現を使わない。

### 5.4 贈答を記録したときの自動フォロー
- もらった → お礼の提案（thanksDue＝3日後） → 行事に応じて returnPolicy を設定（付録A の returnRules、家のならわしで上書き） → お返しが要るなら returnDue・目安額（半返し〜1/3返し）・のしを示す → 期限の14・7・3・1日前に段階的に知らせる。
- 香典の返礼期限は「もらった日」ではなく「命日から四十九日のあと」で計算する。

---

## §6 AI往復（コピー＆ペースト）

### 6.1 ブリーフ
- 共通ヘッダ＋目的別の本文（8種：今日・週次・贈り物・お礼の文面・段取り・写真の読み取り・引き継ぎの聞き取り・知識カードの更新）。本文は付録B。
- 入れる情報：日時（曜日つき）、家族構成（プライバシー段階に応じて）、今日から28日の予定、未完了の提案（ID付き）、関係する人・家のメモ、制約。
- プライバシー段階：1＝実名、2＝呼び名、3＝続柄のみ（既定は2）。配慮事項（健康）と金額は既定で外し、チェックしたときだけ入れる。
- 長さの上限：既定で日本語2,000字。超えるときは古い順に省き、省いたことを末尾に書く。

### 6.2 取り込み形式（AIにこの形で出させる）
```
【取り込み】
+やること | 内容=… | 期限=YYYY-MM-DD | 持ち主=自分|妻|二人 | 家=… | 人=…
~やること T-0123 | 期限=YYYY-MM-DD
✓やること T-0098
-やること T-0100
+予定 | 日時=YYYY-MM-DD HH:MM | 内容=…
+贈答 | 向き=もらった|あげた|予定|アイデア | 日付=… | 相手=… | 品=… | 金額=… | 行事=… | 名義=… | 財布=… | お礼=未|済
+人メモ | 人=… | 内容=…
+家メモ | 家=… | 内容=…
+決定 | 内容=… | 理由=… | 見送り=…
+保留 | 内容=… | 再浮上=YYYY-MM-DD
?要確認 | 内容=…
【取り込み終わり】
```
- 読むのは区切りの間だけ。1行1件。先頭の記号（+ ~ ✓ - ?）と種類のあとに、「|」区切りの key=value が続く。
- 人・家の名前は別名も含めて照合する。見つからなければ「新しく作る」か「受信箱へ」を選ばせる。
- 日付は曜日つきで表示し直す。存在しない日付・過去の日付には警告を出す。
- 知らない項目はメモとして残し、読めない行は受信箱に入れる（捨てない）。
- 差分プレビューで1件ずつ外せる。反映は一括で行い、直前の反映は「元に戻す」で取り消せる。

---

## §7 フェーズ計画（1フェーズ＝1セッション、全体で12セッション前後）

モデルとエフォートは目安。Opus は使える場合だけ使い、使えなければ Sonnet・高で代える。

### Phase 0：現状調査（コードは変えない）
- やること：タブの実装場所、ルーティング、状態管理、保存方式、daily の「今日・週・月」の部品、shopping タブの部品とデータの保存先、ノートの living フォルダの扱い、テストとビルドの方法、スマホとPCの表示の作り を調べる。
- 成果物：`docs/living/00-survey.md`（短い対応表：この計画の各要素をどのファイルに作るか、データの保存先、移行の要否、危ないところ）。§9 の未確定事項に答えを書く。
- 受け入れ基準：対応表がある／§9 に答えがある／コードは無変更。
- モデル：Sonnet・中　消費：小〜中

### Phase 1：shopping を daily の🛒へ移す
- やること：タブ一覧から shopping を外す → daily の「今日・週・月」の右に🛒ボタン → 押すとシート（スマホ）／パネル（PC）で買い物リストを開く → 閉じると元に戻る → 旧 shopping タブへのリンク・状態を daily＋🛒に転送する。
- 受け入れ基準：既存の買い物データがすべて残る／追加・チェック・削除が今までどおり動く／スマホとPCで開け閉めできる／テストが通る。
- モデル：Sonnet・低〜中　消費：小

### Phase 2：living タブの骨組みとデータ層
- やること：living タブを追加 → サブナビ（ホーム／人と家／贈答／暦／子ども／運営／AI／知識）と空の画面 → §4 のデータモデルと保存・移行 → ＋（ひとこと入力）と受信箱（この段階では文字列を保存するだけ） → 設定（§2.10）。
- 受け入れ基準：画面を行き来でき、再起動してもデータが残る／JSONで書き出せる。
- モデル：データ設計の部分だけ Opus・高、ほかは Sonnet・中　消費：中

### Phase 3：人と家
- やること：家と人の作成・編集、関係、別名での検索、年齢・学年・クラスの自動表示（§5.2 の計算とテスト）、家系図（簡易）、グループ、初回セットアップ（自分・妻・子ども・主な家を入力する案内）。
- 受け入れ基準：§5.2 のテストがすべて通る／別名で探せる／子どもから見た呼び方が出る。
- モデル：Sonnet・中　消費：中

### Phase 4：贈答
- やること：贈答の記録（一覧・絞り込み）、ひとこと入力の贈答解析（「12/24 山田さん 絵本」→ 日付・相手・品。行事は推定し、不明なら受信箱）、お礼・お返しボード、§5.4 の自動フォロー、贈る前チェック、相場表、ほしい物／あげたい物、名義と財布、交際費とCSV。
- 受け入れ基準：一行入力から記録 → お礼 → お返しの流れが通る／かぶり警告が出る／CSVが出る。
- モデル：Sonnet・中（解析の部分は高）　消費：中〜大（始める前に宣言）

### Phase 5A：知識カードとルールエンジン
- やること：付録Aのシードを取り込み → §5 のエンジン → 地域・ならわし・履歴での上書き → 反応（済・あとで・今年はしない・来年から） → 単体テスト。
- 受け入れ基準：架空データで、期待どおりの提案と準備開始日が出る／地域で時期が変わる／ならわしで消える。
- モデル：Opus・高　消費：大（始める前に宣言）

### Phase 5B：ホーム・暦・daily 連携
- やること：ホーム（§2.2）、暦（年間・月・あいさつ状・家族年表）、daily の「今日」に living カード、「週・月」に重ね表示。
- 受け入れ基準：「今日の3つ」が理由つきで出る／daily に表示される／スマホ縦で崩れない。
- モデル：Sonnet・中　消費：中〜大

### Phase 6：子ども
- やること：子どものカード、時期カード、行事テンプレート（誕生日会・七五三・入園・入学）、ことばの記録（推移の表示）、もらった物とお年玉の行方、ほしい物リストの送信用テキスト、人間関係、将来年表。
- 受け入れ基準：誕生日を入れると節目と準備開始日が並ぶ／ことばの記録が日付順に見られる。
- モデル：Sonnet・中　消費：中

### Phase 7：親戚・友人・季節
- やること：ライフイベントからの提案（出産・結婚・訃報・入院・引っ越し・お世話になった）、年忌と長寿の自動計算、次に会ったら（予定と連動）、連絡の間隔、あいさつ状の表と宛名CSV、帰省プランナー、我が家の定番、保留（ティックラー）。
- 受け入れ基準：訃報を記録すると年忌が並ぶ／喪中の家が年賀状の対象から外れる／帰省のお土産でかぶり警告が出る／保留が指定日にホームへ戻る。
- モデル：Sonnet・中　消費：中

### Phase 8：AI往復
- やること：§6 のブリーフ作成（8種・プライバシー段階・長さの上限）、コピー、貼り戻しの解析、差分プレビュー、反映と元に戻す、履歴。
- 受け入れ基準：付録Cのサンプルを貼ると期待どおりの差分が出る／崩れた行が受信箱に入る／元に戻せる。
- モデル：Sonnet・高　消費：中

### Phase 9：運営（夫婦）
- やること：持ち主ボード（最低限の約束つき）、決定ログ、相談したいこと箱、週次レビューのガイド（10分）、記念日、家の大事な情報（表示を限定）。
- 受け入れ基準：相談箱の項目が週次レビューの議題に入る／持ち主の設定が提案に反映される。
- モデル：Sonnet・中　消費：小〜中

### Phase 10：仕上げ
- やること：書き出しと取り込み（JSON・CSV・ICS・vCard）、通知（アプリが対応していれば。件数の上限と静かな時間帯を守る）、スマホとPCの見た目の調整、空の画面の案内、読み込みの速さ。
- 受け入れ基準：全データを書き出して別の端末で読み戻せる／スマホ縦で全画面が崩れない。
- モデル：Sonnet・中　消費：中

### 将来（必要になってから）
- 夫婦での共有（保存方式による。同期がなければ「共有用の書き出し」から始める）。
- Claude のカスタムコネクタ（リモートMCP）にして、コピペなしで読み書きする。
- 端末の共有メニューからの取り込み（対応する端末だけ）。

### 開始プロンプト（コピーして使う）
Phase 0：
```
docs/living/PLAN.md の §0・§1・§2・§9 を読み、Phase 0（現状調査）だけを行ってください。コードは変更しないでください。
結果は docs/living/00-survey.md に短くまとめ、コミットしてブランチに push してください。
```
Phase 1 以降（N を変えて使う）：
```
docs/living/PLAN.md の §0・§4 と Phase N の節、docs/living/00-survey.md を読んで、Phase N を始めてください。
最初に、作業を3〜6個の小さな区切りに分けた計画と、推奨モデル・エフォート・消費の目安を日本語で示してから着手してください。
```

---

## §8 テストの方針
- 日付の計算（§5.2）は単体テスト必須。
- 取り込みの解析は付録Cのサンプルで単体テスト。
- 画面は主な流れを最低1本ずつ（一行入力 → お礼 → お返し／ブリーフ → 貼り戻し → 反映）。
- 個人データは使わない。

## §9 未確定事項（Phase 0 で答えを出す）
1. タブとルーティングの実装場所、状態管理の方式。
2. 保存方式（端末内／クラウド）と同期の有無。夫婦での共有ができるか。
3. ノートの living フォルダとの関係。既定案：living タブのホーム最下部に「living のノート」欄を置いて一覧する。名前が衝突する場合の扱い。
4. daily の「今日・週・月」の部品と、外から項目を差し込む方法。
5. shopping のデータの保存場所（タブを外してもデータが残ること）。
6. 通知の手段の有無（なければアプリ内の表示だけ）。
7. テストとビルドの実行方法と所要時間（長いものは裏で回す）。

## §10 CLAUDE.md に足す短い節（任意。毎回読み込まれるので短く）
```
## living タブ
- 計画：docs/living/PLAN.md（読むのは §0・§4・該当 Phase だけ）
- 報告とコミットは日本語。コミット本文の最後に「次：◯◯」
- 個人データはリポジトリに書かない
```

---

## 付録A：知識カードのシード（JSON）

Phase 5A でアプリのシードとして取り込む。すべて「一般的な目安」か公的情報で、lastVerified を持ち、家のならわしで上書きできる。日程が毎年変わるもの（年賀状など）は年1回見直す。

```json
{
  "version": "2026-12-07",
  "cards": [
    {"id": "annual.otoshidama", "category": "暦", "title": "お年玉", "trigger": {"type": "annual", "month": 1, "day": 1}, "leadDays": 14, "suggestion": "渡す子どもと額（我が家の相場表）を確かめ、新札とポチ袋を用意する", "appliesTo": "self", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.kanchu", "category": "暦", "title": "寒中見舞い", "trigger": {"type": "annualRange", "start": "01-08", "end": "02-03"}, "leadDays": 3, "suggestion": "喪中の家や、年賀状を出しそびれた相手に寒中見舞いを出す", "appliesTo": "household", "conditions": {"needsKanchu": true}, "note": "松の内明け〜立春の前日。立春は年により2月3日か4日", "source": "https://allabout.co.jp/gm/gc/71844/", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.setsubun", "category": "暦", "title": "節分", "trigger": {"type": "annual", "month": 2, "day": 3}, "leadDays": 7, "suggestion": "豆まきの準備。5歳以下の子には豆・ナッツを食べさせない（消費者庁の注意喚起）", "appliesTo": "self", "note": "立春の前日。年により2月2日", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "annual.hinamatsuri", "category": "暦", "title": "ひな祭り", "trigger": {"type": "annual", "month": 3, "day": 3}, "leadDays": 21, "suggestion": "女の子のいる家のひな祭り。初節句なら贈り物とお祝いの段取り", "appliesTo": "household", "conditions": {"hasGirl": true}, "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.nyugaku-iwai", "category": "暦", "title": "入学祝いを贈る", "trigger": {"type": "schoolYear", "grades": [1, 7, 10], "month": 3, "day": 1}, "leadDays": 30, "suggestion": "春に小・中・高へ入学する甥姪へ、入学前（2〜3月）に贈る。額は我が家の相場表", "appliesTo": "person", "conditions": {"role": "nephewNiece"}, "noshi": "御入学御祝・紅白蝶結び", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.higan-haru", "category": "暦", "title": "春彼岸", "trigger": {"type": "annual", "month": 3, "day": 20}, "leadDays": 7, "suggestion": "お墓参りの予定（春分の日の前後3日間）", "appliesTo": "self", "note": "春分の日は年により3月20日か21日", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.nendomatsu", "category": "暦", "title": "年度末のお礼", "trigger": {"type": "annual", "month": 3, "day": 25}, "leadDays": 14, "suggestion": "園・学校の先生へのお礼（贈り物ができるかは園・学校の方針を確かめる）", "appliesTo": "child", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.shinnendo", "category": "暦", "title": "新年度", "trigger": {"type": "annual", "month": 4, "day": 1}, "leadDays": 14, "suggestion": "先生・クラスの保護者の名前を更新する。異動のあいさつと報告", "appliesTo": "self", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.tango", "category": "暦", "title": "端午の節句", "trigger": {"type": "annual", "month": 5, "day": 5}, "leadDays": 21, "suggestion": "男の子のいる家の端午の節句。初節句なら贈り物とお祝いの段取り", "appliesTo": "household", "conditions": {"hasBoy": true}, "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.hahanohi", "category": "暦", "title": "母の日", "trigger": {"type": "nthWeekday", "month": 5, "weekday": 0, "nth": 2}, "leadDays": 21, "suggestion": "母・義母への贈り物（去年の品と重ならないように）", "appliesTo": "person", "conditions": {"role": "mother"}, "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.chichinohi", "category": "暦", "title": "父の日", "trigger": {"type": "nthWeekday", "month": 6, "weekday": 0, "nth": 3}, "leadDays": 21, "suggestion": "父・義父への贈り物（去年の品と重ならないように）", "appliesTo": "person", "conditions": {"role": "father"}, "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.ochugen", "category": "暦", "title": "お中元", "trigger": {"type": "annualRange", "regionTable": "ochugenByRegion"}, "leadDays": 21, "suggestion": "お中元を贈る家を確かめて手配する（時期は贈る相手の地域で判定）", "appliesTo": "household", "conditions": {"sendsOchugen": true}, "noshi": "御中元・紅白蝶結び", "source": "https://furunavi.jp/discovery/?p=11393", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.shochu", "category": "暦", "title": "暑中見舞い", "trigger": {"type": "annualRange", "start": "07-07", "end": "08-06"}, "leadDays": 7, "suggestion": "暑中見舞いを出す相手を確かめる（梅雨明け〜立秋の前日が目安）", "appliesTo": "household", "conditions": {"sendsShochu": true}, "note": "立秋は年により8月7日か8日", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.kisei-bon", "category": "暦", "title": "お盆の帰省", "trigger": {"type": "annual", "month": 8, "day": 13}, "leadDays": 45, "suggestion": "交通・宿の予約、相手別のお土産、お墓参り、実家での予定", "appliesTo": "self", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.zansho", "category": "暦", "title": "残暑見舞い", "trigger": {"type": "annualRange", "start": "08-08", "end": "08-31"}, "leadDays": 3, "suggestion": "暑中見舞いを出しそびれた相手には残暑見舞い（立秋以降）", "appliesTo": "household", "conditions": {"sendsShochu": true}, "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.keiro", "category": "暦", "title": "敬老の日", "trigger": {"type": "nthWeekday", "month": 9, "weekday": 1, "nth": 3}, "leadDays": 14, "suggestion": "祖父母へのお祝い。子どもの写真や絵を添える案も", "appliesTo": "person", "conditions": {"role": "grandparent"}, "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.higan-aki", "category": "暦", "title": "秋彼岸", "trigger": {"type": "annual", "month": 9, "day": 23}, "leadDays": 7, "suggestion": "お墓参りの予定（秋分の日の前後3日間）", "appliesTo": "self", "note": "秋分の日は年により9月22日か23日", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.hoikusho", "category": "暦", "title": "保育所の4月入所申込", "trigger": {"type": "annual", "month": 10, "day": 15}, "leadDays": 30, "suggestion": "4月入所の申込（時期は市の案内で確かめる）。就労証明書は職場に早めに頼む", "appliesTo": "child", "conditions": {"enrolled": false, "wantsDaycare": true}, "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.mochu", "category": "暦", "title": "喪中はがき", "trigger": {"type": "annualRange", "start": "11-20", "end": "12-10"}, "leadDays": 14, "suggestion": "今年身内に不幸があった場合、11月下旬〜12月上旬に届くよう喪中はがきを出す", "appliesTo": "self", "conditions": {"mourningThisYear": true}, "source": "https://bestcalendar.jp/guides/kurashi/mochu-hagaki", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.oseibo", "category": "暦", "title": "お歳暮", "trigger": {"type": "annualRange", "start": "12-01", "end": "12-20"}, "leadDays": 21, "suggestion": "お歳暮を贈る家を確かめて手配する。年内に届かないときは松の内まで「御年賀」、その後は「寒中御見舞」", "appliesTo": "household", "conditions": {"sendsOseibo": true}, "noshi": "御歳暮・紅白蝶結び", "source": "https://www.takashimaya.co.jp/shopping/gift/story/ochugen/FA18949/", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.nengajo", "category": "暦", "title": "年賀状", "trigger": {"type": "annualRange", "start": "12-20", "end": "12-27"}, "leadDays": 14, "suggestion": "年賀状の枚数と宛名を確かめ、喪中の家を外す。元日に届く投函の期間に出す", "appliesTo": "household", "conditions": {"sendsNengajo": true}, "note": "2027年用は引受開始が12月20日、元日配達の目安が12月27日（毎年変わる）", "source": "https://files.japanpost.jp/assets/34d9d11432734cfaa759e78fe395b688/159168aef19d465baf3350d358e46fa9/20260831_02_06.pdf", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "annual.christmas", "category": "暦", "title": "クリスマス", "trigger": {"type": "annual", "month": 12, "day": 25}, "leadDays": 21, "suggestion": "子どものプレゼントと、親戚の子への贈り物。誕生日が近い子は重複に注意", "appliesTo": "self", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.tanaoroshi", "category": "暦", "title": "年末の棚卸し", "trigger": {"type": "annual", "month": 12, "day": 28}, "leadDays": 3, "suggestion": "年賀状リスト・相場表・ならわし・家族年表・知識カードを見直す", "appliesTo": "self", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "annual.kisei-nenmatsu", "category": "暦", "title": "年末年始の帰省", "trigger": {"type": "annual", "month": 12, "day": 29}, "leadDays": 45, "suggestion": "交通・宿の予約、相手別のお土産、お年玉の準備、実家での予定", "appliesTo": "self", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},

    {"id": "age.birthday", "category": "年齢", "title": "誕生日", "trigger": {"type": "birthday"}, "leadDays": 21, "suggestion": "贈り物の要否と候補（ほしい物メモ・去年の品）を確かめる", "appliesTo": "person", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "age.hatsutanjo", "category": "子ども", "title": "初誕生（1歳）", "trigger": {"type": "age", "years": 1}, "leadDays": 60, "suggestion": "一升餅・選び取りなどの段取り。いただいたお祝いはその日のうちに記録する", "appliesTo": "child", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "age.vaccine-1y", "category": "子ども", "title": "1歳の定期接種", "trigger": {"type": "age", "years": 1}, "leadDays": 0, "suggestion": "MR・水痘・五種混合の追加・小児用肺炎球菌の追加。予約は自治体アプリ等で行い、ここでは予約と付き添いだけを記録する", "appliesTo": "child", "source": "https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/kenkou_iryou/kenkou/kekkaku-kansenshou/yobou-sesshu/vaccine/years-1.html", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "age.daredemo", "category": "子ども", "title": "こども誰でも通園制度", "trigger": {"type": "age", "months": 6}, "leadDays": 30, "suggestion": "保育所等に通っていない生後6か月〜3歳未満の間は、月10時間まで利用できる。使うなら市の認定を申請する", "appliesTo": "child", "conditions": {"enrolled": false}, "source": "https://www.pref.fukushima.lg.jp/sec/21035b/daredemo-tsuen.html", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "age.kenshin-18m", "category": "子ども", "title": "1歳6か月児健診", "trigger": {"type": "age", "months": 18}, "leadDays": 14, "suggestion": "市の案内を確かめ、日程と付き添いを決める", "appliesTo": "child", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "age.kenshin-3y", "category": "子ども", "title": "3歳児健診", "trigger": {"type": "age", "years": 3}, "leadDays": 14, "suggestion": "市の案内を確かめ、日程と付き添いを決める", "appliesTo": "child", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "age.shichigosan", "category": "子ども", "title": "七五三", "trigger": {"type": "shichigosan", "ages": {"female": [3, 7], "male": [5]}}, "leadDays": 180, "suggestion": "数え年と満年齢のどちらでするか決め、写真館の予約・衣装・参拝の段取りをする", "appliesTo": "child", "note": "男の子の3歳も祝う地域・家がある（ならわしで設定）", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "once.kodomo-nisa", "category": "子ども", "title": "こどもNISA", "trigger": {"type": "once", "date": "2027-01-01"}, "leadDays": 30, "suggestion": "2027年1月開始。子ども名義のつみたて投資枠（年60万円まで）を使うか夫婦で決め、決定ログに残す", "appliesTo": "child", "source": "https://www.dir.co.jp/report/research/law-research/tax/20260526_025774.html", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "school.randoseru", "category": "子ども", "title": "ランドセル選び", "trigger": {"type": "schoolYear", "classAge": 4, "month": 5, "day": 1}, "leadDays": 0, "suggestion": "年中の春〜年長にかけてランドセルを選ぶ（祖父母が贈るかも確かめる）", "appliesTo": "child", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "school.shugakuji", "category": "子ども", "title": "就学前の手続き", "trigger": {"type": "schoolYear", "classAge": 5, "month": 10, "day": 1}, "leadDays": 14, "suggestion": "就学時健診の案内、学童保育の申込時期を確かめる。MRの2回目は年長のうちに", "appliesTo": "child", "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "age.seijin", "category": "年齢", "title": "成人（18歳）", "trigger": {"type": "age", "years": 18}, "leadDays": 30, "suggestion": "成人のお祝いを贈るか決める", "appliesTo": "person", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "age.choju", "category": "年齢", "title": "長寿祝い", "trigger": {"type": "longevity", "ages": [60, 70, 77, 80, 88, 90, 99, 100]}, "leadDays": 365, "suggestion": "還暦・古希・喜寿・傘寿・米寿・卒寿・白寿・百寿のお祝いを検討する。満か数えかは家のならわし", "appliesTo": "person", "noshi": "祝還暦など・紅白蝶結び", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "age.parent-65", "category": "年齢", "title": "親の65歳（情報）", "trigger": {"type": "age", "years": 65}, "leadDays": 30, "suggestion": "介護保険の第1号被保険者になる年齢。知っておく情報として表示する", "appliesTo": "person", "conditions": {"role": "parent"}, "lastVerified": "2026-12-07", "confidence": "公的"},
    {"id": "age.parent-75", "category": "年齢", "title": "親の75歳（情報）", "trigger": {"type": "age", "years": 75}, "leadDays": 30, "suggestion": "後期高齢者医療制度に移る年齢。知っておく情報として表示する", "appliesTo": "person", "conditions": {"role": "parent"}, "lastVerified": "2026-12-07", "confidence": "公的"},

    {"id": "event.gift-received", "category": "出来事", "title": "いただき物のお礼", "trigger": {"type": "giftReceived"}, "leadDays": 0, "suggestion": "3日以内にお礼の連絡。お返しの要否は returnRules と家のならわしで判定する", "appliesTo": "person", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "event.birth", "category": "出来事", "title": "出産の知らせ", "trigger": {"type": "event", "eventKind": "birth"}, "leadDays": 0, "suggestion": "お祝いの言葉。出産祝いは生後7日〜1か月ごろに贈り、訪問は落ち着いてから", "appliesTo": "household", "noshi": "御出産御祝・紅白蝶結び", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "event.marriage", "category": "出来事", "title": "結婚の知らせ", "trigger": {"type": "event", "eventKind": "marriage"}, "leadDays": 0, "suggestion": "お祝いの言葉と結婚祝い（式に出るならご祝儀）", "appliesTo": "person", "noshi": "寿・紅白結び切り", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "event.death", "category": "出来事", "title": "訃報", "trigger": {"type": "event", "eventKind": "death"}, "leadDays": 0, "suggestion": "通夜・葬儀への参列の判断、香典・供花。年忌を登録し、身内なら今年の喪中を設定する", "appliesTo": "household", "noshi": "御霊前など（宗派で異なる）・結び切り", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "event.hospital", "category": "出来事", "title": "入院の知らせ", "trigger": {"type": "event", "eventKind": "hospital"}, "leadDays": 0, "suggestion": "お見舞いは相手の都合を確かめてから。品は病院の決まりも確かめる", "appliesTo": "person", "noshi": "御見舞", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "event.moving", "category": "出来事", "title": "引っ越し・新築", "trigger": {"type": "event", "eventKind": "moving"}, "leadDays": 0, "suggestion": "住所を更新する。新築に招かれたら新築祝い", "appliesTo": "household", "noshi": "御新築御祝・紅白蝶結び", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "event.enrollment", "category": "出来事", "title": "入園・入学の知らせ", "trigger": {"type": "event", "eventKind": "enrollment"}, "leadDays": 0, "suggestion": "入学祝いの要否と額（我が家の相場表）を決める", "appliesTo": "person", "noshi": "御入学御祝・紅白蝶結び", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "event.stay", "category": "出来事", "title": "お世話になった", "trigger": {"type": "event", "eventKind": "stay"}, "leadDays": 0, "suggestion": "当日〜翌日にお礼。「次はこちらが招く番」を家のメモに残す", "appliesTo": "household", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},

    {"id": "interval.keep-in-touch", "category": "間隔", "title": "そういえば", "trigger": {"type": "interval"}, "leadDays": 0, "suggestion": "しばらく連絡していない人に近況を送る（期限ではなく目安）", "appliesTo": "person", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "anniv.wedding", "category": "記念日", "title": "結婚記念日", "trigger": {"type": "anniversary", "field": "weddingDate"}, "leadDays": 21, "suggestion": "夫婦の記念日。去年の過ごし方と贈り物を確かめる", "appliesTo": "self", "lastVerified": "2026-12-07", "confidence": "一般的な目安"},
    {"id": "anniv.memorial", "category": "記念日", "title": "年忌法要", "trigger": {"type": "memorial", "nths": [1, 3, 7, 13, 17, 23, 27, 33]}, "leadDays": 90, "suggestion": "施主なら会場・案内・引き物、参列なら日程・香典・供物を準備する", "appliesTo": "person", "noshi": "御仏前など（宗派で異なる）・結び切り", "lastVerified": "2026-12-07", "confidence": "一般的な目安"}
  ],
  "returnRules": [
    {"occasion": "出産", "policy": "required", "dueDays": 30, "ratio": "1/3〜1/2", "noshi": "内祝・紅白蝶結び"},
    {"occasion": "結婚", "policy": "required", "dueDays": 30, "ratio": "1/2", "noshi": "内祝・紅白結び切り"},
    {"occasion": "新築", "policy": "required", "dueDays": 30, "ratio": "1/3〜1/2", "noshi": "内祝・紅白蝶結び"},
    {"occasion": "見舞い", "policy": "required", "dueDays": 30, "ratio": "1/3〜1/2", "noshi": "快気祝・紅白結び切り", "note": "回復してから"},
    {"occasion": "香典", "policy": "required", "dueDays": 49, "dueFrom": "deathDate", "ratio": "1/3〜1/2", "noshi": "志など・結び切り（地域差あり）", "note": "四十九日（忌明け）のあと"},
    {"occasion": "入園入学", "policy": "householdRule", "noshi": "内祝・紅白蝶結び"},
    {"occasion": "誕生日", "policy": "householdRule", "note": "お礼と本人の写真"},
    {"occasion": "クリスマス", "policy": "householdRule", "note": "お礼と本人の写真"},
    {"occasion": "初誕生", "policy": "householdRule", "note": "お礼と当日の写真"},
    {"occasion": "お年玉", "policy": "notRequired", "note": "お礼。相手の子へのお年玉で返す形も"},
    {"occasion": "お中元", "policy": "notRequired", "note": "お礼状か電話"},
    {"occasion": "お歳暮", "policy": "notRequired", "note": "お礼状か電話"},
    {"occasion": "お土産", "policy": "notRequired", "note": "お礼。次の機会に"},
    {"occasion": "お下がり", "policy": "notRequired", "note": "お礼と、着ている写真"},
    {"occasion": "もてなし", "policy": "notRequired", "note": "当日〜翌日にお礼。次はこちらが招く番"}
  ],
  "ochugenByRegion": {
    "北海道": {"start": "07-15", "end": "08-15"},
    "東北": {"start": "07-01", "end": "07-15"},
    "関東": {"start": "07-01", "end": "07-15"},
    "北陸": {"start": "07-01", "end": "08-15", "note": "地区により7月前半、または7月中旬〜8月15日"},
    "東海": {"start": "07-15", "end": "08-15"},
    "関西": {"start": "07-15", "end": "08-15"},
    "中国": {"start": "07-15", "end": "08-15"},
    "四国": {"start": "07-15", "end": "08-15"},
    "九州": {"start": "08-01", "end": "08-15", "note": "早まる傾向がある"},
    "沖縄": {"start": "lunar-07-13", "end": "lunar-07-15", "note": "旧暦"}
  }
}
```

---

## 付録B：ブリーフのテンプレート

共通ヘッダ（自動で付く）：
```
【くらしノート ブリーフ】作成：{YYYY-MM-DD（曜）HH:MM}
目的：{目的}
家族：{続柄・年齢・働き方（プライバシー段階に応じて）}
地域：{地域}（この地域の慣習で判断）
今日から4週間の予定：{予定の一覧}
未完了のやること：{IDつき一覧}
関係する人・家のメモ：{呼び名・続柄・最近のやりとり・ならわし}
制約：{動けない時間帯・予算}
ルール：
- 分からないことは推測せず「要確認」と書く
- 日付は YYYY-MM-DD で書く
- 回答の最後に【取り込み】〜【取り込み終わり】のブロックを付ける（形式は下記）
{§6.2 の取り込み形式}
```

1. 今日の段取り
```
今日（{日付}）やることを最大3つに絞ってください。
選んだ理由を一言ずつ添え、残りは「今週中」「来週以降」に振り分けてください。
子どもの昼寝と食事の時間を避けて、時刻の目安も付けてください。
```
2. 週次レビュー（日曜夜）
```
今週の記録と4週間先までの予定を見て、次の順に整理してください。
1) お礼がまだのもの 2) 準備開始日が来たもの 3) 夫婦で決めること 4) 見送ってよいもの（理由つき）
来週のやることは【取り込み】で出してください。
```
3. 贈り物を選ぶ
```
{相手}への{行事}の贈り物を3案出してください。
条件：予算{金額}、{到着希望日}までに届くこと、過去に贈った物と重ならないこと。
相手の好み・苦手・家族構成は上のメモのとおりです。のし・表書きも添えてください。
決めた案は【取り込み】で「贈答（予定）」として出してください。
```
4. お礼の文面
```
{相手}から{品}をいただきました（{行事}）。
LINE用（3〜4行）と、はがき用（10行程度）を1つずつ作ってください。
{子どもの様子}を一文入れ、堅すぎない丁寧語にしてください。
```
5. 行事の段取り表
```
{行事}（{日付}・{場所}・{人数}）の段取り表を作ってください。
「◯日前に何をするか」の形で、持ち主（自分／妻）も入れてください。
去年の記録は次のとおりです：{去年の段取り}。改善点も一つ提案してください。
```
6. 写真・メモから記録を起こす
```
添付の写真（のし紙・送り状・カード）から、贈り主・品・日付・行事を読み取り、
【取り込み】の「贈答」で出してください。読めない部分は「要確認」にしてください。
```
7. 引き継ぎの聞き取り（夫婦）
```
これから妻に聞き取りをして、私が把握していない贈答と家のならわしを整理します。
家ごとに質問を5つまで作ってください（例：出産祝いをくれた人と内祝いの状況、甥姪への過去の贈り物）。
答えを貼るので、【取り込み】で「贈答」「家メモ」にしてください。
```
8. 知識カードの更新（年1回）
```
次の知識カードを{来年}用に見直してください。Webで確かめられたものにだけ根拠のURLを添え、
制度や日程が変わったもの、この地域で注意が要るものに印を付けてください。不確かなものは「要確認」にしてください。
```

---

## 付録C：取り込み解析のテスト用サンプル

入力（AIの回答として貼る）：
```
今日の段取りを3つに絞りました。理由は次のとおりです。（説明は省略）
【取り込み】
+やること | 内容=お歳暮を手配 | 期限=2026-12-12 | 持ち主=自分 | 家=テスト実家
~やること T-0002 | 期限=2026-12-15
✓やること T-0003
+贈答 | 向き=もらった | 日付=2026-12-24 | 相手=山田さん | 品=絵本 | 行事=誕生日 | お礼=未
+保留 | 内容=古希のお祝いを考える | 再浮上=2030-01-15
?要確認 | 内容=12/27の参加人数
+やること 区切りのない壊れた行
+予定 | 日時=2026-13-40 10:00 | 内容=存在しない日付
【取り込み終わり】
この続きは不要です。
```
期待する結果：
- 追加3（やること1・贈答1・保留1）、変更1（T-0002）、完了1（T-0003）。
- 要確認2（「12/27の参加人数」と、存在しない日付の予定）。
- 受信箱1（「区切りのない壊れた行」）。
- 区切りの外の文章は読まない。
- 「家=テスト実家」「相手=山田さん」が見つからなければ、新しく作るか受信箱へ回すかを選ばせる。
- 表示する日付は曜日つき（例：2026-12-24（木））。
