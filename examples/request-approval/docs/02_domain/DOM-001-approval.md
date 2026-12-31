---
id: DOM-001
title: ドメインモデル 申請
status: review
example: true
refs: [REQ-001, REQ-002, NFR-001, DOM-000]
---
# ドメインモデル 申請

## 業務の出来事
| 出来事 | きっかけ | 実行する人 | 守るルール |
|---|---|---|---|
| 申請が提出された | 提出 | 申請者 | 件名と理由が必要。下書きのみ |
| 申請が承認された | 承認 | 承認者 | 承認待ちのみ。自分の申請は不可 |
| 申請が却下された | 却下 | 承認者 | 上に加え、理由が必要 |

## 境界づけられたコンテキスト
| コンテキスト | 責務 | 他との関係 |
|---|---|---|
| 承認 | 申請の状態と判断を守る | 利用者のIDだけを受け取る |
| 利用者管理 | 本人確認と権限 | 承認へIDと権限を渡す |

## 集約
- 集約ルート: `ApprovalRequest`
- 一緒に整合性を守る範囲: 申請の内容、状態、判断

## 状態遷移
```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> submitted: 提出
  submitted --> approved: 承認
  submitted --> rejected: 却下
```

実装は `packages/domain/src/approval-request.ts`。
