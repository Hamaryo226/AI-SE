# スキルとエージェントの単体版

AI-SE本体がない案件でも、必要なスキル1つ、エージェント1人から使える。使う製品が対応する形式を選ぶ。案件の権限・承認・検証手順は引き続き守る。単体版にはHookによる操作制御、品質ゲート、管理台帳、自動更新は付かない。ハーネス管理中の案件には混在させない。

## 手動で持ち出す

ZIPを新しいフォルダーに展開する。次の配置先は対象案件のルートからの相対パス。同名のものがあれば上書きせず、先に差分を確認する。

| 製品 | skills/ 以下の必要なフォルダーの配置先 | エージェントの取得元 | そのファイルの配置先 |
|---|---|---|---|
| Codex | `.agents/skills/` | `agents/codex/*.toml` | `.codex/agents/` |
| Claude Code | `.claude/skills/` | `agents/claude/*.md` | `.claude/agents/` |
| GitHub Copilot | `.github/skills/` | `agents/copilot/*.agent.md` | `.github/agents/` |

- 影響調査だけなら `skills/ai-se-impact/` を丸ごとコピーする。Codexなら `.agents/skills/ai-se-impact/SKILL.md` と同じ階層に `references/` と `assets/` が残る。移行スキルの任意の明細突合にはNode.jsを使う。
- レビュー担当だけなら、例えば `agents/codex/ai-se-reviewer.toml` の1ファイルをコピーする。Codexでの登録名は `ai_se_reviewer`。他の役割やスキルを追加する必要はない。
- 複数の場所を探索する製品では同名スキルを重複配置しない。対応機能が使えない場合は、SKILL.md の本文やエージェントの指示本文を依頼に添え、必要な資料も渡す。

## コマンドで選ぶ場合

展開先でNode.js 24を使う。以下はそれぞれ独立した例。既存の案件フォルダーを指定する。指定するIDはファイル名から拡張子を除いたハイフン区切りの名前。各例は配置予定を表示するだけで、末尾に `--apply` を付けると書き込む。

```sh
node install.mjs ../sample --product=codex --skills=ai-se-impact
node install.mjs ../sample --product=claude --agents=ai-se-reviewer
node install.mjs ../sample --product=copilot --skills=ai-se-design,ai-se-quality --agents=ai-se-qa
```

両方の選択指定を省略するとその製品の全件を配置する。AI-SEのソースから直接配置する場合は `node install.mjs` を `node ai-se.mjs standalone` に置き換える。配置後は展開先も配置コマンドも不要。既存の設定は変更しない。同じ内容はそのまま残し、異なるファイル、リンク、管理領域のある案件では書き込みを保留する。

## 確認と取り外し

製品で案件を開き直し、利用可能な項目に選んだ名前があることを確認する。例えば影響調査を指定し「会員番号の桁数変更の影響を、変更を加えず調べて」と依頼する。影響表の列に沿った根拠と未調査範囲を確認する。製品の発動記録が取れない場合は自動選択の成否を未確認とする。

配置時の `changes` は新しく追加するファイルの一覧。取り外す場合はこの一覧と現在の差分を確認し、自分が追加して以後編集していないファイルだけを除く。更新時も手元の変更を先に退避する。
