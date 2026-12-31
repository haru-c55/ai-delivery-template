---
id: DB-001
title: データベース設計 申請と承認
status: review
version: 0.1
example: true
refs: [DOM-001, REQ-001, REQ-002, NFR-001]
---
# データベース設計 申請と承認

製品に依存しない範囲で決めている。

## ER図
```mermaid
erDiagram
  REQUEST ||--o{ REQUEST_EVENT : "記録される"
  REQUEST {
    uuid id PK
    string applicant_id "申請者。利用者管理のID"
    string title "件名"
    string reason "申請の理由"
    string status "draft / submitted / approved / rejected"
    int version "同時更新の検知"
    datetime submitted_at "提出前は空"
  }
  REQUEST_EVENT {
    uuid id PK
    uuid request_id FK
    string type "submitted / approved / rejected"
    string actor_id "操作した人"
    string reason "却下の理由"
    datetime occurred_at
  }
```

## テーブル一覧
| テーブル | 役割 | 書き込む部品 | 件数の見込み | 保存期間 | 個人情報 |
|---|---|---|---|---|---|
| REQUEST | 申請の今の状態 | 承認 | 未確認 | 7年 | 利用者のID |
| REQUEST_EVENT | 提出と判断の記録。追記だけ | 承認 | 申請1件に2件 | 7年 | 利用者のID |

## 守る制約と索引
| 対象 | 制約または索引 | 理由 |
|---|---|---|
| REQUEST_EVENT | アプリの権限は、追加と参照だけ | 記録を書き換えさせない（NFR-001） |
| REQUEST_EVENT | `request_id` と `type` の組は1件だけ | 二重の判断を防ぐ最後の守り |
| REQUEST | 更新の条件に `version` を入れる | 先に更新した1人だけを成功させる |

## 未決事項
| 内容 | 決める人 | 期限 |
|---|---|---|
| 申請の件数の見込み | 業務の責任者 | DBの製品を選ぶ前 |

## 変更管理表
| 版 | 日付 | 変更内容 | 理由 | 影響する文書 | 変更者 | 承認者 |
|---|---|---|---|---|---|---|
| 0.1 | 2026-12-31 | 初版 | | | 作成者（例） | |
