# 何と比較したか

2026年12月14日（日本時間）。[Claude Code公式ガイド](https://code.claude.com/docs/en/skills#run-evals-with-skill-creator)は、作成と評価を支援する skill-creator を公式マーケットプレイスのプラグインとして案内している。利用者が「標準」と呼んだ対象は、この公式プラグインと解釈した。すべてのClaude Code環境で初期状態から使えるとは仮定しない。

## 使用した範囲

- [公式プラグインの本文](https://github.com/anthropics/claude-plugins-official/blob/main/plugins/skill-creator/skills/skill-creator/SKILL.md)の公開テキストを読み、利用可能だった Anthropic 管理の Claude Desktop 向け anthropic-skills 1.0.0 の skill-creator と比較した。公開側は main の閲覧時点の内容。コミットの固定や配布パッケージの一致は確認していない。1.0.0 はローカルのプラグイン集合の版であり、Claude Code側の版を示さない。
- 比較範囲は冒頭から「Package and Present」節の直前まで。作成、テスト設計、独立比較、結果からの改善、説明文の最適化を含む。公開テキストの表示行番号を除き、両者から空白類を除いた22,296文字が一致した。Markdownの空白、改行、後続の配布手順・環境別手順には差があり得る。後続の配布手順は実際に異なった。公式側の試行には、この一致範囲のローカル本文を元の改行・空白のまま渡した。[照合値](guide.json)の prefixSHA256 が当該入力。外部の本文、スクリプト、プラグインを検証版に再収録していない。
- AI-SEは[0.5の審査候補](../factory-v5/recheck/ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md)と[改訂後の候補](ai-se-skill-factory.revision/ai-se-skill-factory/SKILL.md)の本文を渡した。いずれも作成者に同じ7資料と同一の出力形式を指定し、作成指針に同梱された追加資料は使っていない。
- 比較で実行したのは各手順による設計、共通の生成器での出力、別の担当者による使用、採点と再試験。製品版の全工程を再現していない。公式手順が想定するClaudeによる評価、Pythonの集計・ビューア、利用者のフィードバック、説明文の自動調整は実行していない。実行環境の制約に合わせ、Node.jsの照合・集計と別セッションでの採点を全条件で使用した。外部のモデルに案件資料を送る操作は行っていない。

## 再照合

承認済みの作成手順ファイルが既に手元にある場合だけ、検証版のルートから次を実行できる。

```sh
node tools/guide-check.mjs "比較対象のフォルダー/SKILL.md"
```

ファイルをテキストとして読み、元のバイト列、改行をLFに統一した比較範囲、空白を除いた範囲のハッシュを出力する。終了値0は空白を除いた範囲の一致、2は差異、1は読込失敗・形式不明。元の入力を厳密に再現する場合は prefixSHA256 も照合する。名前だけが同じ版や将来の更新版で同一結果を主張せず、別試験を作成する。ハッシュは配布元の真正性を証明しない。
