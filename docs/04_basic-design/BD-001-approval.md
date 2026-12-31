---
id: BD-001
title: 基本設計 申請と承認
status: review
example: true
refs: [REQ-001, REQ-002, DOM-001, ARC-001]
---
# 基本設計 申請と承認

## 画面一覧と遷移
```mermaid
flowchart LR
  L[申請一覧 未作成] --> S[SCR-001 申請の詳細]
```

## API一覧
| ID | 操作 | 入力 | 出力 | 権限 | 対応する要件 |
|---|---|---|---|---|---|
| API-001 | `POST /requests/{id}/submit` | なし | 申請 | 申請者本人 | REQ-001 |
| API-002 | `POST /requests/{id}/decision` | 結果、理由 | 申請 | 承認者 | REQ-002 |

実装時はOpenAPIを正とし、この表からはリンクだけにする。

## 権限の表
| 操作 | 申請者本人 | 承認者 | その他 |
|---|---|---|---|
| 閲覧 | ○ | ○ | × |
| 提出 | ○ | × | × |
| 判断 | × | ○（自分の申請以外） | × |
