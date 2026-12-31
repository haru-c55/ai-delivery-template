# ai-delivery-template

要件定義から運用までを、少人数とAIエージェントで進めるためのひな形。
特定のクラウドやAIサービスに依存しない。設計書はMarkdown、手順はスキル、整合性はスクリプトで確かめる。

## 使い始める
<!-- template:start -->
**新しい案件で使うとき**
```bash
git clone --depth 1 <このリポジトリ> <案件の名前> && cd <案件の名前>
rm -rf .git && git init -b main && git add -A && git commit -m "ひな形から開始"
npm run init -- "案件名"    # 名前を入れ、例題とその設定を消し、検査まで行う
```
例題も残すなら `--keep-examples` を付ける。

**このひな形と例題を試すとき**
<!-- template:end -->
```bash
npm install
npm run check               # 文書、OpenAPI、エラー定義の検査
npx playwright install --only-shell chromium   # 初回だけ。PDFの作成に使う
npm run package             # 業務ユーザー向けのPDFとExcelを作る
npm run estimate            # 見積書の量から、金額を計算するExcelを作る（uvが必要）
```
<!-- template:start -->
```bash
npm run example:check
npm run example:trace
npm run example:storybook   # http://localhost:6006
npm run example:package     # 業務ユーザー向けのPDFとExcelを作る
```
<!-- template:end -->
Node.js 22.18以上が必要。検査に使うだけで、**案件の開発言語は決めていない。**

<!-- template:start -->
先に `examples/request-approval` を見て、工程のつながりをつかむ。
<!-- template:end -->

1. Claude Codeなら `/requirements` から始める。ほかのAIには `AGENTS.md` と `.claude/skills/<名前>/SKILL.md` を読ませる
2. [作る設計書の一覧](docs/00_guide/documents.md)で、要るものと要らないものを決める
3. `/architecture` で[構成パターン](docs/03_architecture/patterns/README.md)と[言語](docs/03_architecture/patterns/languages.md)を選び、`ARC-000-technology.md` を埋める。承認されるまで実装には着手できない

<!-- template:start -->
例題の文書には `example: true` が付いていて、承認の確認が免除される。**実案件の文書には付けない。**
<!-- template:end -->

## 構成
| 場所 | 内容 |
|---|---|
| `AGENTS.md` | 人とAIの共通の地図 |
| `docs/` | 工程ごとの設計書と `_template.md` |
| `api/` | OpenAPI。APIの入力、出力、エラーの原本 |
| `work/tickets/` | 作業の単位と引き継ぎの記録 |
| `docs/03_architecture/patterns/` | 6つの構成パターンと4つの言語の組み合わせ |
| `delivery.config.json` | 業務ルールの置き場所。依存の検査に使う |
| `tools/` | 配布用のPDFとExcel、見積もりのExcelの作成、返ってきたExcelの取り込み |
| `.claude/skills/` | 工程ごとの手順 |
| `scripts/check-docs.mjs` | ID、参照、承認、技術選定、要件の抜け、ドメインの依存、合意、変更依頼を検査 |
| `tools/check-api.mjs` | OpenAPI、エラー定義、API一覧、業務ルールのコードの食い違いを検査 |

## 置き場所と共有
案件ごとに、組織の非公開リポジトリへ置く。詳しくは [ナレッジの置き場所と共有](docs/00_guide/knowledge-sharing.md)。

## 検査できる言語
テストと要件の対応、ドメインの依存は、TypeScript / JavaScript、Go、Java、Pythonを調べる。
ほかの言語は `scripts/check-docs.mjs` の `LANGUAGES` に足す。importの記述だけを見るので、完全修飾名での直接利用などは見つけられない。

## 含まないもの
DB、APIサーバー、認証、デプロイ先は案件ごとに違うため入れていない。`/architecture` で決め、ADRに残してから追加する。
