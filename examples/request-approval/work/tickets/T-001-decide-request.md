---
id: T-001
title: 申請の提出と判断のルール、作成と詳細の画面モックを作る
status: review
example: true
refs: [REQ-001, REQ-002, DOM-001, SCR-001, SCR-002, DD-001]
---
# T-001 申請の提出と判断のルール、作成と詳細の画面モックを作る

## 受け入れ条件
- [x] REQ-001、REQ-002の受け入れ条件が、単体テストになっている
- [x] SCR-001、SCR-002の画面の状態が、Storybookで見られる

## 対象外
API、DB、認証、申請一覧、同時更新の結合テスト。

## 触ってよい範囲
`packages/domain`、`packages/ui`（この例題のフォルダ内）

## 作業記録
- ひな形の作成時: ドメインとモックを実装。次は `/architecture` でAPIとDBを決める
