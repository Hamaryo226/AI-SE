# G5　実測準備の実行記録

2026年12月15日 ／ [実行台帳](../STATUS.md)・[完了条件](../ROADMAP-GOAL.md)・[13行の準備台帳](readiness.md)・[検証結果](evidence/result.json)

**G5の一覧化・分類条件を満たした。** 環境待ち9行、承認待ち4行。実施可能0行、実行許可0行。実測環境の準備は未完了。G6の結果、会員52件、品質件数、正式受入の判定は更新していない。

## 対象と差分

Codexが macOS 27.2.1（26B131、arm64）、Node.js v24.22.3 でローカル点検を実施。基準は 871f47845758076e4bc77951b59558d6d4ff6b71。開始時の[差分一覧](evidence/initial.status)と[内容のSHA-256](evidence/initial.sha256)を保存。追加は g5/ と STATUS.md 冒頭7行。追記部分を除いて開始時の141ファイルが一致し、g5/ 以外の変更パス・状態も一致した。固定版、過去の証跡、既存の計画編集を保持した。

- [G3](../g3/README.md) の作成指針 v0.16.40 は公開回帰用。期待した66ファイルの照合、9試験、[再計算結果](evidence/g3.json)のバイト一致を確認した。[照合ログ](evidence/g3.log)のとおり6稿・12回答、36審査項目、交換受付32項目の既存判定を引き継ぐ。非公開比較への転用なし。
- [端末探索](host.mjs)はOS情報、PATH上の実行可能名と配置名、標準Applications、標準VS Code拡張ディレクトリだけを調べた。[記録](evidence/host.json)の null・空配列は探索範囲で確認できなかったもの。javaの存在だけではJDKを確定できない。Codexの配置名も実行版の証明には使わない。Windowsは未調査。製品起動、認証情報・設定内容の調査、外部送信、費用発生を伴う実測、依存追加、設定・実DB変更、共有配布は行っていない。
- [空票点検](blank.mjs)は固定版 ridge v0.16.35 の点検器を使用。新規一時領域で各 prepare が終了0、各 report が保留の終了2となり、記録0、実機66件・Office 24点未検証、引継ぎ12経路不足という期待に[一致](evidence/blank.json)。初回の全体比較ではOfficeの新規票にだけ sheetSHA256 が付いた。8票のバイト列から各値を検証してから残りの全項目を旧集計と比較した。仮の1ページ・3スライドは空票用。禁止操作開始0件の実測とは区別する。
- [台帳点検](verify.mjs)で6環境と補助7行のID・全列の記入・状態・未承認枠・許可なしを照合。担当と解消条件は各行に記載。[8試験](evidence/tests.log)に合格。重複や欠落、不明な状態、許可の混入を拒否し、準備状態だけを実施可能に変えても許可は増えなかった。担当者の本人性や承認の真正性は人間が確認する。

## 実行コマンドと再現

リポジトリ直下で実行。開始時に git rev-parse HEAD と node -v を確認し、下記2本で初期記録を作成した。再開時は上書きしない。

```sh
git status --short -uall -- . ':!g5' > g5/evidence/initial.status
git ls-files -m -o --exclude-standard -z -- . ':!g5' | xargs -0 shasum -a 256 > g5/evidence/initial.sha256
```

次の点検の標準出力を保存した。再現時は一時領域に出す。端末探索は同じMacでの参考値。異なる端末や後続作業での差は別記録に残す。

```sh
set -eu
out=$(mktemp -d)
shasum -a 256 -c g5/evidence/files.sha256
shasum -a 256 -c g3/evidence/files.sha256 > "$out/g3.log"
node --test g3/score.test.mjs >> "$out/g3.log"
node g3/verify.mjs > "$out/g3.json"
cmp g3/evidence/result.json "$out/g3.json"
node g5/host.mjs > "$out/host.json"
diff -u g5/evidence/host.json "$out/host.json" || echo '端末差分を確認'
node g5/blank.mjs > "$out/blank.json"
cmp g5/evidence/blank.json "$out/blank.json"
node --test g5/verify.test.mjs > "$out/tests.log"
node g5/verify.mjs > "$out/result.json"
cmp g5/evidence/result.json "$out/result.json"
git status --short -uall -- . ':!g5' | cmp - g5/evidence/initial.status
git diff --check
```

## 再開手順と観測計画

次は **G4**。統合担当が[G1](../g1/README.md)・[G2](../g2/README.md)・G3の合格範囲を再照合し、別版を構築、別担当がZIPから再現する。経理が別要求IDでの入金識別キーとQ02・Q03の判断を記録するまで該当業務判定は保留。QAは未分類72試験の由来を追う。環境担当は並行して[台帳の解消条件](readiness.md)を確認できる。

G6はG4の同一候補と各行の準備・明示許可がそろった単位から進める。旧版の空票は流用しない。次は実測開始後の記録要件。

- **G6a**　[12月15日案](../ROADMAP.md)に沿い、スキルなし・Anthropic公式・統合版・改訂候補で初稿と改善3回を保存。未知課題10種類以上、条件・課題ごとに5試行を目標とする。改善に使った課題を除外し、匿名で重大違反、最低点、同点、比較不能を報告。
- **G6b**　[実機票](../ridge/docs/field-coverage.md)と[Hook観測](../ridge/docs/hook-coverage.md)を非同期の専用領域に新規作成。6環境×E01〜11、直接配置・インストーラー・一括配布、同一OSの異製品間の有向12経路を確認。19のHook観測や引継ぎを加算しない。試行ごとにUTC時刻、固有ID、秘匿済み証跡とSHA-256を保存。SEC-053では無効・未信頼・タイムアウト・異常時も禁止操作の開始を独立監査し、開始0件と許可操作の成功を別々に確認。欠測は未検証。SEC-056では不完全JSONの直接書込を事前に止め、検証済み経路での正常書込を確認。事後警告だけなら保留。
- **G6c**　予備72回で読込の観測可否と実費を確認。観測不能を不発扱いしない。本試験は承認済みの1構成につき15スキル×6環境×200問×3試行。各スキル・環境・試行で陽性80問中76以上、陰性80問中誤発動4以下。曖昧・複合各20問と業務正誤を別集計。
- **G6d**　[机上演習](../member-system/work/05-rehearsal.md)を隔離構成で追試。再開点改変、追加取引、応答消失時のUNKNOWNと自動再送なしを確認し、欠落・重複・未説明差異各0件を原票で検算。[Office](../ridge/docs/office-field.md)は両OSでxlsx・xlsmのセル更新と画像等の更新を実施。原本とVBAのハッシュ、双方向の競合、Excel再表示、PDF全ページ・PowerPoint全スライドの人間の目視を8ケース24点で記録。
