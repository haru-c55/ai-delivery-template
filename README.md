# ai-delivery-template

要件定義から運用までを、少人数とAIエージェントで進めるためのひな形。
特定のクラウドやAIサービスに依存しない。設計書はMarkdown、手順はスキル、整合性はスクリプトで確かめる。

## 使い始める
```bash
npm install
npm run check
npm run storybook
```
Node.js 22.18以上が必要。

1. 例題（申請と承認）を見て、工程のつながりをつかむ
2. 例題の文書とコードを消すか、自分の案件に置き換える
3. Claude Codeなら `/requirements` から始める。ほかのAIには `AGENTS.md` と `.claude/skills/<名前>/SKILL.md` を読ませる

例題の文書には `example: true` が付いていて、承認の確認が免除される。**実案件の文書には付けない。**

## 構成
| 場所 | 内容 |
|---|---|
| `AGENTS.md` | 人とAIの共通の地図 |
| `docs/` | 工程ごとの設計書と `_template.md` |
| `work/tickets/` | 作業の単位と引き継ぎの記録 |
| `packages/domain` | 業務ルール（依存なしのTypeScript） |
| `packages/ui` | 画面モックとStorybook |
| `.claude/skills/` | 工程ごとの手順 |
| `scripts/check-docs.mjs` | ID、参照、承認、要件の抜けを検査 |

## 含まないもの
DB、APIサーバー、認証、デプロイ先は案件ごとに違うため入れていない。`/architecture` で決め、ADRに残してから追加する。
