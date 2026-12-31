---
id: PAT-100
title: 言語の組み合わせ
status: draft
---
# 言語の組み合わせ

構成を決めた後に選ぶ。**顧客の標準とチームの経験を、この表より優先する。**
製品は初期の候補。採用前に、公式の資料でサポート期限とライセンスを確かめる。

| 組み合わせ | 選ぶ理由 | 避ける条件 | 合いやすい構成 |
|---|---|---|---|
| L1 TypeScriptのみ | 少人数で速く作れる。型を共有できる | 重い計算、引き継ぎ先が扱えない | A、B |
| L2 React + Go | 軽いAPI、単純な配布 | 画面だけの小さなアプリ | B、C、D |
| L3 React + Java | 複雑な業務、長期の保守、大人数への引き継ぎ | 数週間の試作、経験者がいない | A、B、C、D |
| L4 React + Python | AI、データ処理の部品が豊富 | 複雑な業務ルールが中心 | E、F |

## 初期の候補
| 項目 | L1 | L2 | L3 | L4 |
|---|---|---|---|---|
| フレームワーク | Next.js、またはHono | net/http + chi | Spring Boot | FastAPI |
| DBアクセス | Drizzle | sqlc | jOOQ、MyBatis | SQLAlchemy |
| DBの変更管理 | Drizzle | Atlas | Flyway | Alembic |
| APIの型生成 | openapi-typescript | oapi-codegen | openapi-generator | FastAPIから出力 |
| テスト | Vitest、Playwright | testing、Testcontainers | JUnit、Testcontainers | pytest |
| 境界の検査 | dependency-cruiser | internalパッケージ | Spring Modulith、ArchUnit | import-linter |
| `domain` の場所の例 | `packages/domain/src` | `backend/internal/order/domain` | `backend/src/main/java/com/example/order/domain` | `backend/src/app/order/domain` |

DBはPostgreSQL、画面のモックはStorybookを共通の候補にする。

## 言語ごとの注意
- **TypeScript:** 型は実行時に消える。API、フォーム、外部データの入口で値を検証する
- **Go:** 状態ごとの型の表現が弱い。項目を非公開にし、作成と変更を関数に限る
- **Java:** ドメインにSpringやJPAの注釈を付けない。値は `record`、状態は `sealed interface` で表す
- **Python:** 型検査をCIで必須にする。依存はuvなどで固定する

## 比べる基準
顧客の標準、チームの経験、保守する人、非機能要件、AIが書いたコードを機械的に検証できるか、サポート期限、費用と移行の手間。
