---
name: basic-design
description: 基本設計とStorybookの画面モックを作る。画面、API、権限、メッセージを決めるときに使う。
---
# 基本設計とモック
1. 要件、ドメインモデル、ARCを読む。
2. 画面の一覧と遷移を作り、要件を満たす最少の画面にする。
3. 画面ごとに `screens/_template.md` から `SCR-xxx` を作る。
4. `packages/ui/src` に部品とStoryを作る。Storyのタイトルは `画面/SCR-xxx 名前`。
5. 通常、読み込み中、0件、エラー、権限なしのうち、該当する状態をすべてStoryにする。
6. モックは `@app/domain` のルールで動かし、画面に業務ルールを書き写さない。
7. APIと権限の表を `BD-xxx` に書く。
8. `npm run build-storybook` を通し、実際に表示して確かめてから人に見せる。
