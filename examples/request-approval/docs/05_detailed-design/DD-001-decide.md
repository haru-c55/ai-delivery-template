---
id: DD-001
title: 詳細設計 申請の提出と判断
status: review
version: 0.2
example: true
refs: [REQ-001, REQ-002, NFR-001, BD-001, BT-001, ERR-001, DB-001, SCR-001, SCR-002]
---
# 詳細設計 申請の提出と判断

## 処理の流れ
### 提出
```mermaid
sequenceDiagram
  participant UI as 画面
  participant API
  participant D as ドメイン
  participant DB
  UI->>API: createRequest（件名、理由）
  API->>DB: 下書きを保存
  API-->>UI: 番号と版
  UI->>API: submitRequest（版）
  API->>DB: 申請を取得
  API->>D: submit()
  D-->>API: 新しい申請
  API->>DB: 状態の更新と記録の追記（同じトランザクション）
  API-->>UI: 承認待ちの申請
```
件名や理由が空なら、下書きは残り、提出だけが失敗する。画面は同じ下書きを使って再び提出する。

### 判断
```mermaid
sequenceDiagram
  participant UI as 画面
  participant API
  participant D as ドメイン
  participant DB
  UI->>API: decideRequest（結果、理由、版）
  API->>DB: 申請を取得
  API->>D: decide()
  alt ルールに合わない
    D-->>API: エラーコード
    API-->>UI: 403 / 409 / 422
  else ルールに合う
    D-->>API: 新しい申請
    API->>DB: 版が同じなら更新し、記録を追記
    alt 先に更新されていた
      DB-->>API: 更新0件
      API-->>UI: 409 VERSION_CONFLICT
    else 更新できた
      API-->>UI: 更新後の申請
    end
  end
```

## 異常系
| 条件 | エラーコード | 途中までの処理の戻し方 |
|---|---|---|
| 自分の申請を判断 | `SELF_APPROVAL` | 何も書かない |
| 却下の理由がない | `DECISION_REASON_REQUIRED` | 何も書かない |
| すでに判断済み | `INVALID_STATE` | 何も書かない |
| 他の人が先に更新 | `VERSION_CONFLICT` | 更新と記録の両方を取り消す |
| 記録の追記に失敗 | `INTERNAL_ERROR` | 状態の更新も取り消す |

## トランザクションと同時更新
版番号による楽観ロック。2人が同時に判断したら、先の1人だけを成功させる。

## テスト観点
| 要件 | 観点 | 種類 |
|---|---|---|
| REQ-001 | 提出、必須項目 | 単体 |
| REQ-002 | 承認、却下、自分の申請、二重の判断 | 単体 |
| REQ-002 | 同時の判断 | 結合（未作成） |

## 変更管理表
| 版 | 日付 | 変更内容 | 理由 | 影響する文書 | 変更者 | 承認者 |
|---|---|---|---|---|---|---|
| 0.1 | 2026-12-31 | 初版 | | | 作成者（例） | |
| 0.2 | 2026-12-31 | 提出の流れと、失敗したときの流れを追加。エラーはコードで書く | 正常な判断の流れしかなかったため | ERR-001、DB-001 | 作成者（例） | |
