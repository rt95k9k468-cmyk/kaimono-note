# social のデータ

## 置き場

- state（localStorage `kaimono-note-v2`）の入れ物 `social`。自動の控え・記録の写し・Dropbox・書き出しにそのまま乗る（利用者が選んだ）。
- 棚（19）：`households` `people` `gifts` `events` `interactions` `suggestions` `customs` `decisions` `areas` `inbox` `words`
  `playbooks` `holds` `trips` `ai` `agenda` `info` `spots` `lists`、と `settings`（`staplesOff`＝今年はしない定番の印「key@年」・`setup`＝はじめの準備 `{skip,ok,doneAt}`）。形は PLAN.md §4。棚の表は `store.js` の `socialShelves()`（関数の中＝TDZ）。
- 写真は state に入れない（ノートの画像の IndexedDB）。人・家は `photo:{id}` だけ（`social-face.js`。欠けてよい欄・移行なし）。作り直し（REDESIGN）で記録の形はこれだけ足した。掃除と戻すは `socialIds()` で消した印の人・家まで数える。`ai`（ブリーフの全文）は Phase 8 で件数に上限。

## 決めごと

- 前の名前は `living`。保存の `social` が無く `living` があれば、読み込みで中身を `social` へ写す（reconcile）。`living` は消さない
  （古い版が読んでも壊れない）。両方あれば `social`。同期の部屋の `living.*` は古いまま残り、`social.*` が新しく送られる。

- どの一件も `id`（棚の頭つき `lp-` ほか）・`createdAt`・`updatedAt`・`deletedAt`・`visibility`（既定 `self`）。
- **消すは印だけ**（`deletedAt`）。一覧は印を除く。元に戻すは `restore`。
- reconcile は**欠けた欄を補うだけ**。ある値は書き換えない（知らない列挙の値も残す。画面は知らない値を既定として読む）。
  理由：新しい版の値を古い版が既定へ戻さない（storage.md「知らない欄」）。
- 書く道は `KN.store.social`（`list`・`get`・`add`・`update`・`remove`・`restore`・`settings`・`setSettings`）。返す一件は写し。
- 件数（`countsOf().social`）は消える前の控えの見張りと、控えの「空」の判定に入る。
- **見た目は描くたびに引き、記録に書かない**（REDESIGN-2）：種類と色の台（`socialFace.kind`。カードの id の表）・一人ずつの色・名の頭文字・
  日ごとの塊・贈り物の家の名と行事の日・家の行の「名さん」。作り直し（S0〜S6）で足した欄は `spots` の棚だけ（移行なし）。

- **つながりの欄**（欠けてよい。移行なし）：`agenda`・`decisions`・`spots` の `personIds`、`agenda`・`decisions` の `about`（行事の準備と同じ鍵「カード|対象」）、
  `interactions`・`trips` の `spotId`（行きたい所から作った予定）。行った日は `wentOn` か、過ぎた予定から引く（`wentOn` は丸で付けたときだけ書く）。
- **骨組みの作り直しで足した欄**（どれも欠けてよい。移行なし・前の記録は書き換えない）：
  `gifts.meetId`＝その物をもらった／あげた会（`interactions` の id。会の紙は `meetId` で引く。物の側に会の字を写さない）、
  `interactions.planned`＝今日の日付で「予定」として入れた印（日が過ぎれば印に関わらず記録と読む）・`doneAt`＝丸で済ませた時刻（その日より前なら効かない。`trips`・`annivs` の `doneAt`、`people.deathDoneAt` は、押した日の daily から退くだけ）・`time`・`memo`、
  `households.tie`＝`friend`（友人の家。欠ければ親戚。家の紙の「間柄」）、`people.contacts[]`＝`{ kind, value }`（tel・mail・line。知らない kind は残す）、`suggestions` の手で入れた一件＝`source: "manual"`・`title`・`dueDate`・`startDate`（思い出す日）・`targetPersonId`。
- やることの「年賀状」の済は、その家の `greetings` の「出した」に書く（`screen-social.js` の `react`。提案の棚には書かない）。表で「出した」にしても済になる。
- 画面から外した欄は残す：`settings.weeklyReview`・`lastReview`、棚 `areas`（担当の計算 `ownerOf` は読む）、`visibility`、`people.pinned`。

## 同期（利用者が「はじめから送る」を選んだ）

- 送る：`ai` 以外の棚（`sync.js` の `SEND`）。端末だけ：`social.settings`・`social.ai`（`LOCAL`）。
- いまは部屋へ送るだけ。ほかの端末で受けて合わせる（`TAKE`）のは、画面ができてから足す。

## 試験

- `tests/social.js`（読み書き・読み直し・書き出し・同期の棚・古い記録、画面。組ごとに回せる）。`restore-practice.js`・`unknown-keep.js` にも social の材料。

## 人と家（Phase 3）

- 計算は `js/social.js`（`KN.social`。画面を持たない）。日は 'YYYY-MM-DD' の文字列で、UTC の暦で数える（時差に触れない）。
  満年齢は誕生日の前日に加わる（学年の境目も同じ）。見せる歳（`ageText`・年表の行）だけは当日に上がる（`monthsSeen`）。2/29 生まれの祝う日は、平年はどの面も 2/28（`KN.social.onYear`。ICS は「2月の末日」で毎年）。
- relations の一件 `{ toPersonId: B, kind }` は「B は この人の kind」。**逆向きは書かずに読む**（`graph()`。片方だけ直して
  食い違わない）。続柄 roles の self・spouse・child も線にする（自分と配偶者は夫婦、子は二人の子）。
- 呼び方は近い道（4歩まで）を縮めて（親の子＝きょうだい ほか）表で引き、無ければ「母の妹」とつなぐ。性別が無ければ
  中立の言い方（親・きょうだい）、上か下かは両方の生年月日があるときだけ。
- **`graph()` の図は組んだあと書き換えない。** 広げた道を図に覚えて続きから引く（`reach`。提案は札×人×年ごとに続柄を引く）。
  人が変わったら図を組み直す。提案の下ごしらえ（`social-rules.js` の `prep`）も行事ごとの贈答・家ごとの人を一度だけ束ねる。
- 誕生日は `birthDate`、年が分からなければ `birthMonthDay`（'MM-DD'）。紙はどちらか一方を書き、他方は null。

## 統合（同じ人・同じ家）

- **印だけ**：片方に `mergedInto`（残した id）・`mergeBack`（残すほうへ足した欄の前と後）・`deletedAt`。ほかの棚は一字も書き換えない。口は `KN.store.social` の `merge`・`split`・`merged`。
- 読む口 `list`・`get` が、id と鍵の中の `p:<id>`・`h:<id>` を残したほうへ寄せて返す（続けて統合したら終わりまで。残した先が無ければ寄せない）。棚を `KN.store.get().social` から直に読むと寄らない。
  寄せて重なった並びは一つに（人ごとの行は品を「、」で、**額は足す**＝合計が変わらない）、鍵が重なった `playbooks`・`suggestions` は新しいほう。`ai` の棚は寄せない（元に戻す の控え）。
- `update` は、寄せて見せた字のまま返ってきた欄を書かない（元の id が残る＝分け直すと元どおり）。統合した id への `update` は残したほうへ書く。
- 分け直すと、足した欄は前へ・並びは足した分だけ外れる。統合のあとで直した欄はそのまま。

## 切り替えた用事（やることの欄 `social`）

- 記録は daily の一件のまま（写さない・移さない）。`todos[].social = { personIds, householdId, about, of }`、**持つものだけ**（相手なしは空の `{}`）。切り替えていない一件には欄を足さない（`store.js` の `linkField`）。
- `about` は準備と同じ鍵「カード|対象」。家ごとの行事（鍵に `h:`）は**カードだけ**——どの家かは相手が言う。
- `of` は「日時を決める」で入れた元：発生の鍵か「鍵#準備の id」（束は改行でつなぐ）。まだ写していない見本の行は `seed0`…で、棚へ写すときも id を振り直さない（指す先が切れる）。
  複製と「前に書いた題」は連れていかない（`store.linkTwin`。写しを済ませて元まで済になる）。`#` の付くもの（準備）は、連絡の目安に数えない。
- 読むのは `store.todoLink(t)`：統合した人・家は残したほうへ寄せ、消した人は落とす（記録は書き換えない。切り替えは残る）。紙は、触ったときだけ書く。
- 欄を名指しで写す所（紙の⋯と長押しの複製・`todoTitles`・`editRepeating` の「すべて」）には `social` も要る。くり返しの跡と「この回のみ」は一件まるごとの写しなので付いてくる。
- 連絡の目安（`socialTodo.seen` → `ruleCtx().todos`）：済んだ日・くり返しの跡・日を決めた先の日。相手が家だけなら、その家の人みんな。「できなかった」は数えない。
  30日より前に済ませた用事は棚（`todoPast`）から届くまで記憶に居ないので、1日1回の知らせは届いてから鳴らす。

## 贈答のあとの流れ（Phase 4）

- 贈答の欄は PLAN §4 の Gift に、`returnStage`（'considering'｜'arranged'｜'done'。無ければ「お礼済」）を足しただけ。
- 足した欄：`thanks` に 'skip'（お礼はしないと決めた。段は済と同じ。読むのは `KN.social.thanked(g)` だけ——`thanks === "done"` で比べない）、
  `thanksNote`（お礼にしたこと）、`returnItem`・`returnAmount`（お返しにしたもの）。どれも値があるか前に値があったときだけ書く。
  `nameOn`・`wallet` は棚の既定（夫婦・共通）で埋め直されるので、紙では外せない。
- もらった贈答は、入れるときに `KN.social.followOf` で `thanksDue`（3日後）・`returnPolicy`（付録A の returnRules）・`returnDue`・目安額
  （半返し〜1/3返し。100円単位）が付く。紙で直した値が残る。家のならわし（householdRule）は「要否は家しだい」の印だけ（期限は付けない）。
- 香典の返礼期限は命日＋49日。贈り主に命日の人がいなければ、もらった日の前60日以内でいちばん近い命日。無ければ期限なし。
- 提案への書き出し・14/7/3/1日前の知らせはルールエンジン（下）。ボードは欄を読むだけ。

## 準備の一覧（予定の紙の「準備」）

- 棚 `playbooks` に行事と相手ごとの一件（`key`＝カード|対象・`cardId`・`name`・`steps[]`）。`steps[]` は `{id, text, offsetDays（期限からの日。済んだあとは正。null＝日なし）, owner, done:{発生の鍵: 日時}, deletedAt}`。
- 見本は `socialSeed.prep`（写さず引く）。丸・追加・直す・消すのどれかで初めて一件に写す。済は発生の鍵ごと＝来年は同じ一覧が空から（引き継ぐ）。
- 行事の紙に書くものも同じ一件に：`owner`（担当。提案の担当は これ → 家 → 領域 の順に読む）・`memo`・`days`（渡す日 `{ 年: 会の id }`）。担当とメモは来年も引き継ぎ、渡す日は年ごと。
  書くとき一件が無ければ、見本の準備ごと写して作る（`bookSet`）。`steps` が空の一件は、まだ書いていないのと同じ＝見本を引く（`prepOwn`）。
- だれに×額は棚 `gifts`（渡す前 `planned`・丸で `given`・`item` は空でよい・`meetId`＝渡す日の会）。**品物の無い `planned` は提案を済にしない**（`paidBy`）。
- 行を消すのも印だけ（`deletedAt`。直す紙の頭の ⋯ から）。全部済でも予定は自動で済にしない。daily には写さず引いて出す（screen.md「daily の準備」）。

## ルールエンジン（Phase 5A）

- 知識カードは `js/social-seed.js`（付録A。記録ではない）。お返しの決まりもここだけに書き、social.js が引く。手直しは年度末のお礼を
  通っている子だけにしたこと（`conditions.enrolled`）。年1回の見直しはこのファイルを直す。
- 計算は `js/social-rules.js`（`KN.socialRules`。画面なし）。**提案は記録に写さない**（毎回計算。写さず引く）。棚 `suggestions` には
  反応だけ（`occurrenceKey`＝「カード|対象|年か日」で突き合わせる）。手で入れた・AI の提案（source manual・ai）は棚のまま混ぜる。
- 窓：期限が今日以後で、準備開始日（期限−leadDays。期間ものは始まり−leadDays、期限は終わり）が120日先まで。leadDays が窓より
  長い（長寿365・七五三180）ものも、準備開始日で入る。わが家向けのカードは自分が登録されるまで出さない。
- 上書き：ならわし（鍵はカードの題か頭か id。家 → 全体〔棚の scope global〕）→ 家の `flags` → 去年の履歴（2年以内にその行事で
  あげた家・年賀状を出した家）。値「しない・やらない・使わない…」で消え、「送る・する…」で出る。「七五三：数え」「長寿：数え」
  「七五三：男の子3歳も」。知識の面の「使わない」は棚に `{ scope: global, key: 題, value: 使わない }`。
- 日の書き方に `term-黄経±日`（節気。春分0・小暑105・立秋135・秋分180・立春315。`termDay`）。彼岸・節分・寒中・暑中・残暑はこれで年ごとに動く（固定日は年でずれた）。
- 引き金を足した：`comingOfAge`（20歳になる年度の成人の日）・`kazoe`（数え年の月日）・`yakudoshi`（本厄の元日〜節分。自分も入る）・`hatsubon`（命日＋49日のあとの最初の8/13）・`schoolYear` の `end`（その学年の年度の1〜3月）。
- 欠けてよい欄を二つ足した（移行しない）：出来事 `kind: pregnancy` の `dueDate`（出産予定日。無い記録・人が自分か配偶者でない記録はカードを出さない。引き金 `pregnancy` は妊娠の日数 from・to、`inu` で戌の日）と、家の `weddingDate`（家の紙では親の家だけに出す。引き金 `houseAnniv`・条件 `parentsHouse`）。
- 選んで使うカード `optIn`（true か既定で使う地域の配列）：全体のならわし「使う」で出す。知識の面の使う・使わないは既定と違うときだけ棚に書く。初節句は家に0歳の子がいる年だけ別カード（`firstSekku`／いつもの節句は `noFirstSekku`）。
- お中元の地域は贈る相手の家（無ければ設定、それも無ければ表の `""`＝いちばん多い時期。設定の既定は地域なし）。お歳暮も同じ（`oseiboByRegion`）。沖縄は旧暦 7/13〜7/15：処暑（黄経150°）を含む月の朔が 7/1（日本時間の日で比べる）。
- 反応：済（贈答のあとは贈答の欄を進める）・あとで（次の知らせの日まで、7日まで）・今年はしない・来年から・やめる（カード＋対象の
  単位で以後ずっと）。今年はしないが前2年続くと「やめる」を出す。
- 贈り物で済（`paidBy`）：その行事・その相手（家なら家か家の人）・その年の あげた／予定 があれば済として見せる（棚に書かない。
  消せば戻る。もらったは効かない）。日の無い予定は入れた日から1年、期限が入れた日より後の発生に。閉じた反応はそのまま。
- 帰省の札（`annual.kisei-bon`・`annual.kisei-nenmatsu`）は、その帰省（棚 `trips`）があれば発生を作らない（`homeOf`。棚に書かない。帰省を消せば戻る）。
  帰省と読むのは、行き先の家があるか名前が帰省・里帰り・実家・年末年始・正月・お盆（「旅行」は除く）で、札の日の前後14日に掛かるものだけ。
- 連絡の目安は、行き先の家の人なら帰省も「会った」に数える（`stayDays`。帰っていれば帰りの日、まだなら出発の日）。行き先の人は いまその家の人を引く（帰省に写さない）。
- 贈答のあと：お礼は期限を過ぎても済むまで残り（一番上）、お返しは期限の14日前から。知らせ（`alertsOf`）は期限の 14・7・3・1 日前と
  過ぎたお礼。画面の中だけ（閉じている間に鳴らすのは作らない）。

## あいさつ状（Phase 5B）

- 家の `greetings` は `{ year, nengajoSent, nengajoReceived, mourning, kanchuSent, shochuSent }` の年ごとの欄（`shochuSent` は足した。
  知らない欄は残る）。直すのは `KN.social.withGreeting`（ほかの年はそのまま）。`year` は年賀状を出す年（12月の年）。
  画面で今ひらく年は `greetYear`（6月までは前の暮れのぶん。明けた年に「出した」を付けると、次の暮れの年賀状が済になる）、見出しは「届く年の年賀状」。
- `mourning` の年と、わが家が喪中の年（`selfMourning`：自分か配偶者の二親等までが亡くなった年。おじ・おば・甥・姪は入れない）は年賀状（`sendsNengajo`）を出さない
  （`sends()` が先に外す。ならわしの「送る」より先）。わが家の家は年賀状・贈る家にしない（表にも出さない）。寒中見舞いの条件
  （`needsKanchu`）は相手の喪中か、もらったが出していないか、わが家が喪中で出すはずだった・もらった家。1〜6月の寒中見舞いは
  前の年（12月の年）と その年の欄を両方読む（1月の表で入れた分）。宛名の対象は `KN.socialRules.sendsTo`。
- social の設定に `dailyOverlay`（既定 true。daily の週・月に重ねるか）。欠けた記録は `reconcile` が補う。

## AI往復（Phase 8）

- 計算は `js/social-ai.js`（`KN.socialAi`。画面なし）。棚 `ai`（端末だけ・30件）の一件＝ purpose・brief・ids（T-番号→提案）・names（呼び方→人／家）・level、
  反映したら response・diff（追加・変更・消した物。undo が読む）・counts・applied（行の字）・undone。30件を超えた古い往復は全文を空にして消す。
- 貼り戻しは【取り込み】の間だけ。名前は 呼び方の表→登録の完全一致→続柄（`kinTable`＝段階3の呼び方。自分・妻・母・わが家。同じ続柄が二人なら選ばせ、「知人」「家」は引かない）。生まれた日・性別が空で「きょうだい」「親」になる人も、表に無い語に限り 兄・姉・父・義父 で引く（`kinWords`。表にある語へは混ぜない）。家は 実家＝自分の親の家・妻の実家／義実家＝妻の親の家（わが家は除く）。見つからない・複数は既定で受信箱へ。決まりの提案（カード）の期限・持ち主は変えない（要確認へ）。
- 足した行き先（今の行の形は変えない。いつもの指示だけに載せる＝`MORE`。ブリーフは字数があるので FORMAT のまま）：ほしい物＝人の `wishes`・出来事（訃報は紙の既定どおり命日と喪中も）・
  帰省・相談（agenda）・行きたい所（spots）・ことば（words）・もらった物（gifts の received・名義 子・`childId`）。子は書かず一人ならその子、「新しく作る」は出さない（子の一覧に出ない人になる）。
  daily へ：買うもの（品物が無ければ作る・載っていれば足さない）・用事（daily のやること。`+やること` は social の提案のまま）。差分の `daily:items`・`daily:todos` は元に戻すで外す（作った品物は値段が無ければ一緒に）。ノートは行き先にしない。

## 運営（Phase 9）

- 棚を二つ足した：`agenda`（相談したいこと。`text`）・`info`（家の大事な情報。`kind`・`label`・`value`）。どちらも送る棚（`sync.js` の `SEND`）。
- 行きたい所 `spots`（頭 `ly`。`name`・`kind`〔play・stay・izakaya・dinner・takeout・other。`genre`＝テイクアウトの部門の名、任意。知らない kind は残して「ほか」と読む〕・`area`・`url`・`memo`・`wentOn`〔行った日。null で戻る〕）。送る棚。移行なし。棚は全部で18。
- リスト `lists`（頭 `lr`。`list`〔どのリストか＝名前〕・`text`・`memo`・`doneOn`〔済んだ日。null で戻る〕・`photo` `{id, of}`〔左の升の正方形と、もとの写真（`pics` の id。前からの一枚には無い）。無ければ欄ごと無い〕・`pics` `[{id, s}]`〔保管した写真。大きい一枚と小さい写し。欠けてよい・移行なし〕・`geo` `{lat,lon}`〔店の位置。任意〕。前に一時あった `area`・`km` は読まずに残す）。リストの入れ物は無い（並びと件数は描くたびに引く）。送る棚。移行なし（plan.md 取2）。
- 家と領域に `minimumStandard`（最低限の約束。欠けていてよい）。
