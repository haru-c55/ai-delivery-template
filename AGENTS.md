# AGENTS.md

人とAIが同じ情報を見て開発するための地図。詳細はリンク先が正で、ここには書き足しすぎない。

## 最初に読むもの
1. 担当チケット `work/tickets/T-xxx.md`
2. チケットの `refs` にある設計書
3. 前回の続きなら、チケット末尾の「作業記録」

## 工程と置き場所
| 工程 | 場所 | ID | スキル |
|---|---|---|---|
| 要件定義 | `docs/01_requirements/` | REQ / NFR | `/requirements` |
| ドメイン設計 | `docs/02_domain/` | DOM | `/domain-modeling` |
| アーキテクチャ設計 | `docs/03_architecture/` | ARC / ADR | `/architecture` |
| 基本設計（画面、API、モック） | `docs/04_basic-design/` | BD / BT / SCR / API | `/basic-design` |
| 詳細設計 | `docs/05_detailed-design/` | DD | `/detailed-design` |
| 実装 | 場所は技術選定で決める。作業は `work/tickets/` | T | `/implement-ticket` |
| 運用設計 | `docs/06_operations-design/` | OPS | `/operations-design` |
| 運用 | `docs/07_operations/` | RB / INC | `/operate` |

構成と言語の候補は `docs/03_architecture/patterns/`。`examples/` は書き方の見本で、実案件の決定として扱わない。

業務ユーザーへの配布と意見の反映は `/business-review`、各工程の承認は `/review-gate`、振り返りは `/retro`。進め方は `docs/00_guide/workflow.md`。

## 守ること
- 設計書を `approved` にできるのは人だけ。AIは `review` までにする。
- 不明点は推測で埋めず、文書の「未決事項」か「確認してほしいこと」に書いて人に聞く。
- 設計書を変えたら `version` を上げ、変更管理表に内容、理由、影響を書く。
- 要件にない機能を足さない。必要なら要件の変更として提案する。
- 1チケット1PR。テストを消したり弱めたりして通さない。
- 構成、言語、製品を勝手に決めない。`docs/03_architecture/ARC-000-technology.md` に従い、未決定なら人に聞く。
- 業務ルールの場所（`delivery.config.json` の `domain`）は、外部ライブラリ、画面、DB、通信に依存しない。
- 用語は `docs/02_domain/glossary.md` に合わせる。
- 秘密情報、個人情報、本番データを文書、テスト、プロンプトに入れない。
- 本番への変更、データ削除、外部送信は、人の承認を得てから行う。

## 確認コマンド
```bash
npm run check       # 文書の整合性（完了前に必ず通す）
npm run package     # 業務ユーザー向けのPDFとExcelを dist/ に作る
npm run trace       # 要件から設計、チケット、テストまでの対応表
# 技術が決まったら、ビルド、静的解析、テスト、画面モックのコマンドをここに足す
```
