# LifeDashboard

自分の成長や生きがいを感じ、夢をもって前向きに生きるための、自分専用のダッシュボード。
日々の記録は **LifeLog**（`../Trello`、旧 TaskBoard）でつけ、LifeDashboard ではそれを**俯瞰**します。
データは LifeLog と同じ Supabase・同じアカウントで共有しています。

## 使い方

- **どこからでも**：https://tanakax-y.github.io/life-dashboard/ （GitHub Pages。`main` に push すると1〜2分で反映）
  - iPhone は Safari で開き、共有 → ホーム画面に追加
- **PC で手元のコードを試す**：`ライフダッシュボード.cmd` をダブルクリック → http://localhost:5177
  （または `powershell -ExecutionPolicy Bypass -File server.ps1`）。同じ Wi-Fi の iPhone からは `http://<PCのIP>:5177`
- リポジトリは公開（GitHub Pages の無料プランのため）。データは Supabase にあり、ログインと RLS で守られている。Supabase の新規登録はオフ
- ログインは LifeLog と同じメールアドレス・パスワード。ログイン画面の「サンプルデータで試す」で、架空のデータのデモも見られます（デモの内容はその端末だけに保存）
- ビルド不要。Preact + htm と supabase-js を CDN から読み込む ES モジュール構成
- **開くときの順番**：アプリ本体も前回のデータもまず端末の中のものを出し、裏で最新を読んで差し替える（右下に「最新の内容を確認中…」）
  - アプリ本体（`sw.js`）：新しい版は裏で全ファイルをそろえてから、次に開いたときに切り替える。そろうと「新しい版があります［更新する］」が出る。localhost ではいつも最新を読む
  - データ（`src/store.js`）：表ごとに前回の内容を端末に残す（ログアウトで消える）。1,000行を超える表は、件数を聞いて残りのページを並べて取る（`fetchAll`）

## 画面

| 画面 | 中身 |
|---|---|
| ホーム | 今日の言葉・今日の心得・人生の現在地・デジタルツイン（6面）・カウントダウン・今週の自分・お金の見通し・気をつけたいこと・目標・やりたいこと |
| 年表 | 振り返りと未来年表を1つに（2026-12）。年表：自分と家族の年齢・学年・出来事・職歴・旅・年間収支・年末資産を年ごとに（過去の年も：なし〜生まれてから。過去の年末資産は記録した残高）／カウントダウンと準備リスト／人生カレンダー・残り時間 |
| （年表の続き） | 振り返り（出来事・職歴・旅・LifeLog の月次）／人生曲線（職歴とスキルの棚卸は「キャリア」） |
| 旅と場所 | 旅の記録（世界地図・都道府県マップ・一覧。時期・誰と・感想・コメント・写真リンク）／旅の候補（日記で自宅から30km超の日のうち、旅に入っていない日。旅として追加・旅ではない） |
| 日記 | 日記マトリックス（タテ＝1/1〜12/31、ヨコ＝年。今日の行から開き、月は見えそうになったら描く）／過去の今日（同じ月日を年ごとに）／マスを押すとその日の場所の詳しい記録・旅・出来事・LifeLog のメモと、自分のメモ／写真の位置情報・Google タイムラインから作った「日別の居場所」の表（.xlsx / .csv）の取り込み |
| 世の中の予定 | 政治・地政学／AI 業界の発表（MS・Google・AWS・NVIDIA・中国勢など）／AI・IT・宇宙を学べるイベント／友人・親族（手入力・家族の誕生日・Outlook や Google の連絡先・カレンダーのファイル（CSV・vCard・.ics）から誕生日の取り込み）。一覧・カレンダー・カテゴリー・カウントダウン（⏳をつけた予定・重要度3・毎月のルーティン。ホームにも）、重要度・見込み、各予定に「Google カレンダーに追加」。毎朝4時に自動更新 |
| 夢・目標 | ビジョン・価値観／価値観ワーク／ライフバランス（人生の輪）／目標（人生〜今期）／週次レビュー（GTD の見直し：LifeLog のメモ・TODO・2週間の予定・目標の次の一歩・いつかやる、7つの習慣：役割ごとの大きな石とふり返り・ミッションに沿えたか。続いた週・最後から何日・石の達成率・第2領域の時間。ホームにもカード）／やりたいことリスト |
| 言葉 | 自分の心得／名言集（本は「学び → 本棚」へ分けた） |
| 学び・本棚 | 本棚（読書記録・Studyplus の書籍・LifeLog の本棚）／学習ロードマップ（年月 × テーマ：予定・受験・本・結果・メモ、重要の黄色、方針メモ）／LifeLog の毎日の記録（日付 × 項目をテーマごとに、週末の色分け）と月の実績（日数・時間 vs 月の目標）／Studyplus の勉強時間（年別・月別・教材別、直近の記録。教材をテーマにつないで月の実績に合算）／スコアの推移・資格の一覧／Excel（月次シート）・CSV・貼り付け・Studyplus の CSV からの取り込み |
| キャリア | まとめ（キャリアの軸・進め方・質問票の結果・ジョブ・カード風のまとめ）／経歴（職歴・ライフライン・資格・棚卸の問い）／スキル（保有スキル・ポータブルスキル・社会人基礎力・人生100年時代の3つの視点、不足を学びのロードマップへ）／自分を知る（人生と働く目的・アイデンティティ・キャリア構成インタビュー・Will/Can/Must・キャリア・アンカー・興味のタイプ RIASEC・価値観カード）／適応力（キャリア・アダプタビリティ・見えない資産・偶然を活かす力）／キャリア資産（社内／社外 × ワーク／ライフ）／在りたい姿・計画（3〜5年後・変えたいこと・What/Why/How の行動計画を目標や年表へ）／セカンドキャリア（案ごとの段階と手取り → お金の前提で試算・案の比較・役割のバランス・必要なスキルとの差・移る準備 4S・節目を年表へ）。質問はどれも出典の考え方を参考にした独自の言い回し。経歴の中身はほかのシートにも出る（写しは作らず `ld_career` をそのつど読む）：スキル→保有スキル・セカンドキャリアの比較、成果→キャリア資産・棚卸の問い・Can・年表、学び→心得・棚卸の問い、満足度→Will、会社・学校→人脈、全部→ジョブ・カード風のまとめ |
| 人脈 | まとめ（つながりの地図＝近さの層 × 分野の扇・点の色は最後の連絡からの間隔、偏りと手入れの気づき、いま連絡したい人、誕生日が近い人）／一覧（分野・近さ・状態で絞り込み、「連絡した」、名前を並べてまとめて追加、家族・取り込んだ誕生日から下書き）／疎遠度（近さ × 最後の連絡からの間隔の表、目安の間隔を過ぎた人、3年以上の休眠したつながり）／偏り（分野・仕事と暮らし・社内と社外・ダンバーの層・3つのネットワーク・年代・住んでいる所・会ったあとの気持ち・関係の役割・知り合った年）／やりとり（月ごとの回数・誰といつ・記録の一覧）／家系図（世代ごとの段・夫婦は二重線。「系統で分ける」は祖父の家・祖母の家・自分の家などを縦の列に分け、「まとめて」は詰めて並べる。系統の色分けと、1つの系統だけの表示）／棚卸の問い。考え方はダンバーの層・弱いつながり・休眠したつながり・3つのネットワーク・変身資産・人脈ネットワークシート・個人向け CRM の連絡の間隔を参考にした独自の言い回し。経歴・出来事・旅の記入画面の「出会った人」からも入る（つながりは `ld_contacts.data.met` = [{t: career/event/trip, id}] だけに持つ。src/pages/met-people.js） |
| お金・CF | バランスシート／キャッシュフロー（教育費・出来事の費用込み）／モンテカルロ（1,000通り）＋what-if／前提の編集／家計（分類 × 年・月）／毎日の支出（1日の目標・日残・月残）／資産の計画と実績（NISA・一般・現金・DC・持株会）／取り込み（Excel・MoneyForward ME・SBI証券・Gmail） |
| リスク・保険 | ライフDD（自動所見と総合評価）／リスク台帳（ヒートマップ）／ストレステスト |
| 時間と習慣 | 第2領域（緊急ではないが重要）の時間：学び（LifeLog の自己投資・Studyplus）＋運動＋えらんだ分類（既定は家族、`ld_profile.settings.q2.dims`）を重なりを除いて週ごとに、起きている時間の割合と価値観ワーク ⑦ の理想の割合とくらべる（週次レビューにも）／LifeLog の時間・習慣（Studyplus との裏付け）・タスク・メモ（旧「ログ分析」。URL は #/log のまま） |
| デジタル | まとめ（直近30日の YouTube・検索・サイトの閲覧と前の30日との比較、自動の気づき、月ごとの推移、曜日 × 時間帯）／YouTube（期間ごとの再生・よく見るチャンネル・時間帯・見た動画）／検索（YouTube と Google の件数・よく出る言葉・検索した言葉）／サイト（分類ごとの閲覧・よく行くサイトと分類の直し・1日の最初と最後の閲覧時刻）／スマホ（スクリーンタイムの週の推移・アプリ別の時間・時間の使い方と並べる・モバイル通信量。ログ分析から移した）／取り込み（Google データエクスポートの zip・JSON） |
| 設定 | プロフィール・家族・LifeLog 連携（アクションの分類）・ヘルスケア連携・JSON 書き出し |

アイデアの一覧と今後の候補は [docs/IDEAS.md](docs/IDEAS.md)。

## データ（Supabase）

- LifeDashboard のテーブルは `ld_` プレフィックス（`ld_profile`, `ld_people`, `ld_events`, `ld_trips`, `ld_career`, `ld_skills`, `ld_list_items`, `ld_quotes`, `ld_risks`, `ld_goals`, `ld_wheel`, `ld_accounts`, `ld_balances`, `ld_cf_plans`）
- LifeLog のテーブル（`tb_`）は**読むだけ**：`tb_actions`, `tb_logs`, `tb_daily_items`, `tb_daily_values`, `tb_items`, `tb_memos`
- 学び：`ld_learn_subjects`（テーマ＝ロードマップの列。keywords で LifeLog の項目を自動で対応づけ、月の目標日数・時間）、`ld_learn_entries`（年月 × テーマのマス。month は月初、受験は score・passed）、`ld_learn_memos`（期間の方針メモ）。LifeLog の項目との対応づけの上書きは `ld_profile.settings.learnMap`
- Studyplus：`ld_studyplus_records`（1行＝1回の記録。主キー user_id + record_id、date・start_time は日本時間、duration_sec は秒）と、ビュー `ld_studyplus_daily`（日別 × 教材の集計。security_invoker なので RLS はそのまま）。学び → 取り込み で studyplus_records_all.csv を選ぶと、ログイン中のユーザーで upsert（同じ record_id は上書き）。教材とテーマの対応づけは keywords と `learnMap` の `s:教材コード`。CSV のコメントは個人的な内容を含むので、リポジトリには置かない
- キャリア：`ld_career_items`（kind で種類を分け、中身は data。sheet＝ワークシートの答え（title がシート名）、check＝質問票の回答（data.day・answers・scores。同じ日に答え直すと上書き）、asset＝キャリア資産、action＝行動計画、change＝変えたいこと、scenario＝セカンドキャリアの案）。職歴 `ld_career`・スキル `ld_skills`・Will/Can/Must と棚卸の問い（`ld_profile.settings` の `wcm`・`reflect`）は、これまでの場所のまま
- 人脈：`ld_contacts`（1人＝1行。domain どこでのつながり・layer 近さ（ダンバーの層 1〜5）・cadence_days 連絡したい間隔（空は層の目安：2週間・1か月・3か月・1年・2年）・last_contact 覚えている最後の連絡・roles 関係の役割・intent これから・age_band・area・energy・ended、data.person_id は家族、data.world_key は取り込んだ誕生日とつなぐ）、`ld_contact_touches`（やりとり。1行＝1人と1回。人を消すと一緒に消える）。最後の連絡は last_contact とやりとりのいちばん新しい日の新しいほう、疎遠度は経過日数 ÷ 目安の間隔で画面が計算する（3年以上は休眠）。棚卸の問いの答えは `ld_profile.settings.network.answers`。migration は 2026-12-06 に適用済み
- 週次レビュー：`ld_weekly_reviews`（1行＝1週、week_start は月曜。checks＝手順の済み、rocks＝役割ごとの次の1週間の大きな石 [{role,text,done}]、notes＝ふり返り、score＝ミッションに沿えたか 1〜5、done_at＝終えた時刻）。役割は価値観ワークの role。migration は 2026-12-19 に適用済み
- ヘルスケア：`health_metrics_daily`（1日×指標で1行）、`health_ingest_tokens`（取り込みキーのハッシュ）
- スマホ：`ld_phone_app_events`（アプリを開いた・閉じた時刻。1行＝1回。Edge Function `phone-ingest` が書く）と、関数 `ld_phone_usage(p_days)`（開いてから閉じるまでを日 × アプリの使用時間に集計。security invoker なので RLS はそのまま）、`ld_screen_time_weeks`（スクリーンタイムの週の値の手入力。total_min は週の合計・分、apps はよく使ったアプリの週の合計）、`ld_mobile_data_months`（モバイル通信量の月1回の手入力。month は月初、cap_gb は契約の容量、空は無制限・段階制）、`screen_time_raw`（スクリーンタイムの日ごとの値。1日1行、body は1行に「アプリ名,継続時間(秒)」。`phone-ingest` が書く。画面ではまだ使っていない）。目標・プランのメモ・料金が変わる境目は `ld_profile.settings.phone`
- デジタル：Google データエクスポート（Takeout）の書き出しを デジタル → 取り込み で選ぶと、ブラウザの中で読んで upsert（zip のままでよい。ファイルはどこにも置かない）。`ld_yt_watches`（YouTube の再生。1行＝1回、主キー user_id + watched_at + video_id、is_ad は「Google 広告から」で数に入れない）、`ld_web_searches`（検索した言葉。engine は youtube・google、source は youtube_takeout・chrome。Chrome の履歴の google.com/search から取り出し、30分以内に続いた同じ言葉は1行にまとめて hits に回数）、`ld_web_days`（Chrome の閲覧を 日（日本時間）× ドメイン の回数にまとめたもの。**URL・タイトルは残さない**。書き出しの最初の日は途中からなので、もう入っている日なら飛ばす）。どれも回数だけで、見た長さ・滞在時間はない。Chrome の履歴は書き出しに直近9か月ほどしか入らないので、2か月ごとの定期エクスポート（保存先 Drive）を取り込む。サイトの分類は `src/pages/digital.js` の `CATS`（ドメインの規則）で、1つずつの直しは `ld_profile.settings.digital.cats`。migration は 2026-12-08 に適用済み
- どのテーブルも RLS で「自分の行だけ」。スキーマは [supabase/migrations](supabase/migrations) に写しあり
- 金額の単位は**万円**
- 家計：`ld_fin_categories`（分類。番号 0001 など）、`ld_fin_transactions`（明細。**円**で支出はマイナス。`external_id` で取り込みの重複を防ぐ。`item` は毎日の支出の項目）、`ld_fin_settings`（1日の目標・項目・自動分類ルール・科目の対応など。1人1行）
- 資産の月次：`ld_asset_months`（計画・拠出・分配金など。**万円**。月末の残高は `ld_balances` に記録し、`ld_fin_settings.bucket_map` で科目を NISA・一般・現金・DC・持株会に対応づける）
- バランスシートの科目と記録：`ld_accounts.meta`（jsonb。`ccy` は USD・HKD などの通貨、`unit: 'shares'` は株数×株価で入れる科目、`lines` は内訳〈口座が複数・円建てと米ドル建てなど〉、`book` は資産の区分のどれか）。`ld_balances.amount` はいつも円換算の合計（万円）で、`ld_balances.detail`（jsonb）に通貨ごとの額・換算レート（記録日の値）・内訳の行・株数と株価を残す
- 資産の区分（証券・NISA・特定・持株会・DC）は入力なしの自動の計算：評価額は `ld_balances`、元本は `ld_asset_months`（運用.xlsx の含み益・拠出）と持株会の月次から。`ld_asset_book` に bucket nisa・general の元本のスナップショット（source moneytree）を置くと、NISA・特定の元本と含み益に使う
- 前提（`ld_cf_plans.params`）の `srcs` は「収入と税」の入力値の出どころ（doc 書類・実績／est 推定〈根拠あり〉／tmp 仮の値、note に根拠）。保険は「リスク・保険」の `ld_insurance_policies` を読み、記録にある項目（保険料・年金の額と開始年齢と年数・払込が終わる日）は記録を使う。`params.policyExtra` は記録にない前提（年払いの月・控除の区分・満期金など）だけ
- Gmail 取り込み：`ld_fin_ingest_tokens`（キーのハッシュ）
- 日記：`ld_diary_days`（1日1行、unique(user_id, date)）。place・route・home_work・far_km・far_place・transport・photos・spread_km・source は「日別の居場所」の表から取り込み（日記 → 場所を取り込む。ファイルはブラウザの中で読むだけ）、memo は自分のメモ。取り込みは場所の列だけを upsert するので、取り込み直してもメモは残る。元の表（locations*.xlsx）は個人的な場所を含むので、リポジトリには置かない
- 世の中の予定：`ld_world_events`（category は politics・ai・learn・people・mine（自分の予定・ルーティン）。recur は yearly・monthly・monthly_end、countdown はカウントダウンに出す印。時刻は日本時間。source=auto は自動更新で external_key で重複を防ぐ、manual は手入力・手で直したもの。hidden は非表示。recur=yearly は毎年。取り込んだ誕生日は external_key が bday:名前 で、生まれた年がわからないものは 1604 年として年齢を出さない）、`ld_world_ingest_tokens`（自動更新のキーのハッシュ）。自動更新の仕組みとルーティンの指示は [docs/world-events.md](docs/world-events.md)。Edge Function `world-ingest` は 2026-11-29 にデプロイ済み（JWT 検証はオフ）
- 誕生日が1900年より前・1年より先（2121年のような打ち間違い）のときは画面に⚠を出し、その人を年齢・学年・教育費の計算から外す。出産予定日は1年先まで入れられる

## iPhone ヘルスケア連携

1. Edge Function `health-ingest` は 2026-11-28 にデプロイ済み（JWT 検証はオフ。キーは独自ヘッダ `x-ingest-token` で確認）。
   コードを直したら、同じ設定でデプロイし直す：
   ```
   supabase functions deploy health-ingest --no-verify-jwt
   ```
2. LifeDashboard の 設定 → iPhone ヘルスケア連携 で「キーを発行」（キーは発行時に一度だけ表示）
3. iPhone の「ショートカット」で毎朝のオートメーションを作り、ヘルスケアの値を
   `POST https://aowozgaddvxfrmxvhdms.supabase.co/functions/v1/health-ingest`（ヘッダ `x-ingest-token`）に送る。
   作り方は [docs/iphone-shortcut.md](docs/iphone-shortcut.md)（実機ではまだ確かめていない）
   本文の例：`{"date":"2026-11-27","metrics":{"steps":8123,"weight_kg":70.2,"diet_kcal":1850,"protein_g":78}}`
4. CSV（`日付,指標,値`）を設定画面に貼って取り込むこともできます
5. Google Health（旧 Fitbit）と あすけん は、それぞれのアプリからヘルスケアに書き込めば、同じショートカットで送れる。
   食事の指標は `diet_kcal`・`protein_g`・`fat_g`・`carbs_g`・`fiber_g`（ログ分析 → ヘルスケア の「食事」に PFC バランスと推移）
6. 値が 0 の日は「記録なし」として扱う（測っていない日・食事をつけていない日。エクササイズの0分だけは0として数える）。
   受け口の `UNITS` にない指標は単位が空で保存されるが、画面の単位は `src/pages/log.js` の `METRICS` を使う

## iPhone のスクリーンタイム・通信量（デジタル → スマホ）

1. 週1回のスクリーンタイムの数字と月1回の通信量は画面から手入力する（スクリーンタイムの週の値があれば、開閉の記録より優先して見せる）。アプリ別の通信量は iOS では自動で読めない
2. 主なアプリの開閉は、ショートカットの個人用オートメーション（アプリ → 開いている／閉じている → すぐに実行）で
   `POST https://aowozgaddvxfrmxvhdms.supabase.co/functions/v1/phone-ingest`（ヘッダ `x-ingest-token` はヘルスケア連携と同じキー）に送る。本文の例：`{"text":"YouTube 開いた"}`。
   アプリ名が「テスト」のものは保存せず、受け取れたことだけを返す。作り方は [docs/iphone-screen-time.md](docs/iphone-screen-time.md)（実機ではまだ確かめていない）
3. Edge Function `phone-ingest` は JWT 検証をオフでデプロイする：
   ```
   supabase functions deploy phone-ingest --no-verify-jwt
   ```
4. 開いてから、同じアプリが閉じるか、ほかのアプリを開くまでを1回として数える。閉じたが届かない回は30分、届いた回も3時間で打ち切る。主なアプリだけの近い値
5. スクリーンタイムの日ごとの値（iOS 26.4 以降）：ショートカットの「アプリとWebサイトのアクティビティを取得」の結果を、同じ `phone-ingest` に送る。
   本文の例：`{"date":"2026-12-26","screen_time":"YouTube,1234\nSafari,300"}`（1行に「アプリ名,継続時間(秒)」。日付は35日前〜きょう）。
   `screen_time_raw` に1日1行で入り、同じ日を送り直すと上書き。画面ではまだ使っていない（実機ではまだ確かめていない）
6. お知らせ：スクリーンタイムが先週の分まで入っていない（`screentime`）、先月の通信量がまだ（`mobiledata`）

## 家計・資産の取り込み

- どれも**ブラウザの中で**ファイルを読み、確認してから「取り込む」を押したときだけ Supabase に書く（ファイルはどこにも送らない）
- **Excel**（.xlsx。SheetJS を取り込みを開いたときだけ CDN から読む）：シートの形を推定する
  - 支出（分類 × 月の横長の表）：年・月の見出し行と「1〜12」と並ぶ列から読む。月合計を各月1日の明細として入れる
  - 毎日の支出（1行1日。DATE・Target・項目の列）：日残・月残・支出累計は計算し直すので読まない。初期設定では家計の集計に入れない（支出の表と二重にならないように）
  - 資産（1行1か月。年・月・計画・積立・NISA/一般/現金・分配金…）：計画と拠出は `ld_asset_months`、月末残高は `ld_balances` に
- **MoneyForward ME**：Web の「入出金 → CSV」。大項目／中項目を分類に対応づけ（覚えておく）、ID で重複を防ぐ。計算対象外・振替は集計に入れない
- **SBI証券**：「ポートフォリオ」の CSV。預り区分（NISA・特定）ごとに評価額を合計し、その日の残高として記録。損益はその月の含み益（実績）に
- いずれも個人向けの API がないため CSV。ID・パスワードは保存しない

## Gmail のカード利用通知から自動で取り込む

1. Edge Function `fin-ingest`（コードは `supabase/functions/fin-ingest`）は 2026-11-28 にデプロイ済み（JWT 検証はオフ。キーは `x-ingest-token`、`ldf_` で始まる）。コードを直したら同じ設定でデプロイし直す：
   ```
   supabase functions deploy fin-ingest --no-verify-jwt
   ```
2. お金 → 取り込み → Gmail で「キーを発行」
3. [tools/gmail-capture.gs](tools/gmail-capture.gs) を自分の Google アカウントの Apps Script に貼り、スクリプト プロパティに `INGEST_URL`・`INGEST_TOKEN` を入れる。`dryRun` で読み取りを確認 → `backfill`（過去60日）→ `install`（30分ごと）
4. 送るのは日付・金額・店名・カード名だけ。同じメールは `external_id`（メールの ID）で二重にならない。分類は「毎日の支出 → 目標・項目・自動分類」の店名ルールでつく

## ファイル構成

```
index.html / styles.css / sw.js / manifest.webmanifest / icon*
src/
  main.js        ログイン・レイアウト・画面切り替え
  store.js       データ層（Supabase とデモを同じ API で）
  derived.js     画面をまたぐ計算（シミュレーション・LifeLog 集計）
  sim.js         年齢・学年・自動の節目・教育費・キャッシュフロー・モンテカルロ・ストレステスト
  analysis.js    LifeLog 集計・ツインのスコア・ライフDD の所見
  charts.js      依存なしの SVG チャート
  career.js      キャリアの質問票・ワークシートの定義と採点、セカンドキャリアの試算（画面は pages/career*.js、見た目は career.css）
  ui.js / icons.js / quotes.js / demo.js
  pages/         各画面
  fin.js         家計・資産の集計と取り込み（MoneyForward・SBI証券・Excel の読み取り）
tools/gmail-capture.gs  Gmail のカード利用通知を読む Apps Script（自分の Google アカウントで動かす）
supabase/        マイグレーションの写し・Edge Function
docs/IDEAS.md    コンテンツのアイデア集
```

## メモ

- 旅の記録の地図データ（world-atlas・jpn-atlas）と d3-geo は、旅の記録を開いたときだけ CDN から読み込む。地名検索は OpenStreetMap の Nominatim（つながらないときは Open-Meteo）に、検索ボタンを押したときだけ問い合わせる

- お金の画面は自分の数字で将来を試算するための道具で、特定の金融商品や投資判断をすすめるものではありません
- 学びの Excel 取り込みは、.xlsx を選んだときだけ SheetJS を公式 CDN（cdn.sheetjs.com）から読み込み、ブラウザの中で読み取る（ファイルはどこにも送らない）。書き込む前に中身を一覧で見せる
- 教育費の目安は文部科学省「子供の学習費調査」などをもとにした概算です。前提の画面で進路を選べます
- 内蔵の名言で「（伝）」がついているものは、その人の言葉として広く知られているが出典がはっきりしないものです
