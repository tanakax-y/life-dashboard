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

## 画面

| 画面 | 中身 |
|---|---|
| ホーム | 今日の言葉・今日の心得・人生の現在地・デジタルツイン（6面）・カウントダウン・今週の自分・お金の見通し・気をつけたいこと・目標・やりたいこと |
| 未来年表 | 自分と家族の年齢・学年・出来事・職歴・旅・年間収支・年末資産を年ごとに（過去の年も：なし〜生まれてから。過去の年末資産は記録した残高）／カウントダウンと準備リスト／人生カレンダー・残り時間 |
| 振り返り・棚卸 | 振り返り年表（出来事・職歴・旅・LifeLog の月次）／旅の記録（世界地図・都道府県マップ・一覧。時期・誰と・感想・コメント・写真リンク）／人生曲線／キャリア棚卸（Will・Can・Must、棚卸の問い）／スキル |
| 夢・目標 | ビジョン・価値観／ライフバランス（人生の輪）／目標（人生〜今期）／やりたいことリスト |
| 本・心得・名言 | 読書記録（Google Books 検索）／自分の心得／名言集 |
| 学び | 学習ロードマップ（年月 × テーマ：予定・受験・本・結果・メモ、重要の黄色、方針メモ）／LifeLog の毎日の記録（日付 × 項目をテーマごとに、週末の色分け）と月の実績（日数・時間 vs 月の目標）／スコアの推移・資格の一覧／Excel（月次シート）・CSV・貼り付けからの取り込み |
| お金・CF | バランスシート／キャッシュフロー（教育費・出来事の費用込み）／モンテカルロ（1,000通り）＋what-if／前提の編集 |
| リスク・DD | ライフDD（自動所見と総合評価）／リスク台帳（ヒートマップ）／ストレステスト |
| ログ分析 | LifeLog の時間・習慣・タスク・メモ、ヘルスケアの推移 |
| 設定 | プロフィール・家族・LifeLog 連携（アクションの分類）・ヘルスケア連携・JSON 書き出し |

アイデアの一覧と今後の候補は [docs/IDEAS.md](docs/IDEAS.md)。

## データ（Supabase）

- LifeDashboard のテーブルは `ld_` プレフィックス（`ld_profile`, `ld_people`, `ld_events`, `ld_trips`, `ld_career`, `ld_skills`, `ld_list_items`, `ld_quotes`, `ld_risks`, `ld_goals`, `ld_wheel`, `ld_accounts`, `ld_balances`, `ld_cf_plans`）
- LifeLog のテーブル（`tb_`）は**読むだけ**：`tb_actions`, `tb_logs`, `tb_daily_items`, `tb_daily_values`, `tb_items`, `tb_memos`
- 学び：`ld_learn_subjects`（テーマ＝ロードマップの列。keywords で LifeLog の項目を自動で対応づけ、月の目標日数・時間）、`ld_learn_entries`（年月 × テーマのマス。month は月初、受験は score・passed）、`ld_learn_memos`（期間の方針メモ）。LifeLog の項目との対応づけの上書きは `ld_profile.settings.learnMap`
- ヘルスケア：`health_metrics_daily`（1日×指標で1行）、`health_ingest_tokens`（取り込みキーのハッシュ）
- どのテーブルも RLS で「自分の行だけ」。スキーマは [supabase/migrations](supabase/migrations) に写しあり
- 金額の単位は**万円**
- 誕生日が1900年より前・1年より先（2121年のような打ち間違い）のときは画面に⚠を出し、その人を年齢・学年・教育費の計算から外す。出産予定日は1年先まで入れられる

## iPhone ヘルスケア連携

1. Edge Function `health-ingest` は 2026-11-28 にデプロイ済み（JWT 検証はオフ。キーは独自ヘッダ `x-ingest-token` で確認）。
   コードを直したら、同じ設定でデプロイし直す：
   ```
   supabase functions deploy health-ingest --no-verify-jwt
   ```
2. LifeDashboard の 設定 → iPhone ヘルスケア連携 で「キーを発行」（キーは発行時に一度だけ表示）
3. iPhone の「ショートカット」で毎朝のオートメーションを作り、ヘルスケアの値を
   `POST https://aowozgaddvxfrmxvhdms.supabase.co/functions/v1/health-ingest`（ヘッダ `x-ingest-token`）に送る
   本文の例：`{"date":"2026-11-27","metrics":{"steps":8123,"sleep_hours":6.8,"weight_kg":70.2}}`
4. CSV（`日付,指標,値`）を設定画面に貼って取り込むこともできます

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
  ui.js / icons.js / quotes.js / demo.js
  pages/         各画面
supabase/        マイグレーションの写し・Edge Function
docs/IDEAS.md    コンテンツのアイデア集
```

## メモ

- 旅の記録の地図データ（world-atlas・jpn-atlas）と d3-geo は、旅の記録を開いたときだけ CDN から読み込む。地名検索は OpenStreetMap の Nominatim（つながらないときは Open-Meteo）に、検索ボタンを押したときだけ問い合わせる

- お金の画面は自分の数字で将来を試算するための道具で、特定の金融商品や投資判断をすすめるものではありません
- 学びの Excel 取り込みは、.xlsx を選んだときだけ SheetJS を公式 CDN（cdn.sheetjs.com）から読み込み、ブラウザの中で読み取る（ファイルはどこにも送らない）。書き込む前に中身を一覧で見せる
- 教育費の目安は文部科学省「子供の学習費調査」などをもとにした概算です。前提の画面で進路を選べます
- 内蔵の名言で「（伝）」がついているものは、その人の言葉として広く知られているが出典がはっきりしないものです
