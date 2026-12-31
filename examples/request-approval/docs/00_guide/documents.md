---
id: DOC-001
title: 作る設計書の一覧
kind: deliverables
status: review
version: 0.1
example: true
---
# 作る設計書の一覧

| 設計書 | 作る条件 | 決定 | リンクまたは理由 |
|---|---|---|---|
| 体制と関係者 | 必ず | 作る | [PJ-001](../01_requirements/PJ-001-organization.md) |
| 要件定義 | 必ず | 作る | [RD-001](../01_requirements/RD-001-request-approval.md) |
| 計画とリスク | 必ず | 作る | [PLN-001](../01_requirements/PLN-001-plan.md) |
| 見積書 | 必ず | 作る | [EST-001](../01_requirements/EST-001-estimate.md) |
| 用語集 | 必ず | 作る | [DOM-000](../02_domain/glossary.md) |
| ドメインモデル | 業務のルールや状態がある | 作る | [DOM-001](../02_domain/DOM-001-approval.md) |
| 全体構成図 | 必ず | 作る | [ARC-001](../03_architecture/ARC-001-overview.md) |
| 共通部品の設計 | 複数の機能か、複数の人で作る | 作る | [CMN-001](../03_architecture/CMN-001-common.md) |
| 画面設計とモック | 画面がある | 作る | [BD-001](../04_basic-design/BD-001-approval.md) |
| 画面遷移図 | 画面が3つ以上ある | 不要 | 画面が2つで、業務の流れの図で足りる |
| API仕様（OpenAPI） | HTTPのAPIを作る | 作る | [openapi.yaml](../../api/openapi.yaml) |
| エラー定義 | 必ず | 作る | [ERR-001](../04_basic-design/ERR-001-errors.md) |
| ER図 | データを保存する | 作る | [DB-001](../04_basic-design/DB-001-database.md) |
| シーケンス図 | 複数の部品や外部をまたぐ、非同期、失敗時の戻しが複雑 | 作る | [DD-001](../05_detailed-design/DD-001-decide.md) |
| 外部連携 | 他のシステムとつなぐ | 不要 | 利用者管理は認証として扱い、ほかの連携はない |
| バッチ | 時刻や大量データで動く処理がある | 不要 | 該当する処理がない |
| 帳票 | 印刷物やファイルを出力する | 不要 | 要件にない |
| テスト計画 | 必ず | 作る | [TP-001](../08_test/TP-001-plan.md) |
| 受け入れテスト | 必ず | 作る | [UAT-001](../08_test/UAT-001-approval.md) |
| 移行と切り替え | 今のシステムやデータから移る | 不要 | メールからのデータ移行はしない |
| 運用設計 | 必ず | 作る | [OPS-001](../06_operations-design/OPS-001-approval.md) |
| 費用の管理（FinOps） | クラウドやAIなど、使った分だけ費用がかかる | 作る | [FIN-001](../06_operations-design/FIN-001-finops.md) |
| 可観測性の設計 | 本番で動かす | 作る | [OBS-001](../06_operations-design/OBS-001-observability.md) |
| 障害対応の手順書 | 本番で動かす | 作る | [RB-001](../07_operations/runbooks/RB-001-high-error-rate.md) |
| 本番前の確認 | 初めて公開する、構成を大きく変える | 作る | |

## 変更管理表
| 版 | 日付 | 変更内容 | 理由 | 影響する文書 | 変更者 | 承認者 |
|---|---|---|---|---|---|---|
| 0.1 | 2026-12-31 | 初版 | | | 作成者（例） | |
