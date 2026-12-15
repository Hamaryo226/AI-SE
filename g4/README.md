# G4　統合候補 v0.16.41 の固定

2026年12月15日 ／ [完了条件](../ROADMAP-GOAL.md)・[台帳](../STATUS.md)・[候補ZIP](AI-SE-0.16.41-preview.zip)・[SHA-256](AI-SE-0.16.41-preview.zip.sha256)・[全変更ファイル](changes.tsv)

**G4 合格。** 別担当が候補ZIPから既存回帰と追加試験を再実行し、同じZIPを再生成した。J08は本候補の公開回帰で合格。判定の対象は次の指紋の567ファイルに限る。

```text
170edf921d0a9cbfcc46be675b89eae433494619241d0744177940d4fd19807f
```

## 固定の手順と保全

- 基準コミット 871f47845758076e4bc77951b59558d6d4ff6b71。macOS arm64、Node.js v24.22.3。統合担当はCodex、再現担当は g4_reproduce、J08再審査は g4_j08。別担当はいずれもAI。架空データと一時領域を使用し、製品起動・実設定変更・実DB操作・外部送信・依存追加・共有配布は行っていない。
- [開始時の状態](evidence/initial.status)と[SHA-256](evidence/initial.sha256)を保存。[G1](../g1/README.md)、[G2](../g2/README.md)、[G3](../g3/README.md)、[G5](../g5/README.md)の各ファイル台帳を照合。G2再現手順がG1を含めて成功し、G3の9試験と再計算も一致した。[前提確認ログ](evidence/pre.log)を参照。今回の変更は g4/ と STATUS.md 冒頭への7行追加。追記を除く開始時156ファイルの[照合結果](evidence/preserved.log)はすべて一致。
- [旧版ZIP](../AI-SE-0.16.35-preview.zip)のSHA-256を確認後、一時領域に展開し ridge/ と全ファイル一致を確認。配布対象は作成指針本文だけを改訂。検証用にはG1日次処理、G2の会員照合・入金・故障注入・子条件検査を候補自身のモデルとHookに接続した。G3と同じ作成指針 v0.16.40 を採用し、版履歴、配布物指紋、引継ぎ要約と計画、分担照合、試験票、更新記録を再作成。追加19、変更65、削除0。ZIP内のファイル別の前後指紋は [changes.tsv](changes.tsv) に収録。
- 最初の分担照合は旧版の要約を拒否。候補の新しいプロセスで要約から再生成した。[初回回帰](evidence/first-run.log)で別保管の試験原本へのリンク、引継ぎ草案と作成指針の旧指紋が残る3件を検出。原本の所在を明記し、草案の版・仕様指紋以外の一致、旧指針の再生成を維持して検査を更新した。該当14試験を再確認し、統合用2試験を追加。外部照合器では複数製品併設時の役割・スキルの配置数を製品の組合せ別に修正した。

## 要件ごとの結果

| 検査 | 期待値と実測 | 証跡 |
| --- | --- | --- |
| 回帰と別担当の再現 | 既存86ファイルを全て維持。追加3ファイル9試験を含む89ファイル521試験が3回一致。別担当の再梱包がバイト一致し、独立TAPも521成功、欠測なし | [作成時](evidence/pack.json)・[別担当記録](independent/README.md)・[試験一覧](independent/regression.tap) |
| 版重複 | 15スキルの名前・版・束、24役割を確認。旧11版の同一スキル内で既知の作成指針0.16.2の異内容を1件再検出。旧0.16.27、0.16.37の2稿、0.16.39を履歴に追加。今回の版表示の異内容再使用は0件 | [履歴と衝突](evidence/labels.json)・[独立棚卸し](independent/inventory.json) |
| Hook・配置 | 3製品の模擬入出力、許可操作成功と拒否時開始0件を確認。7構成で直接・単体・一括の28配置先を照合し再配置変更0、解除後原本一致 | [Hook](independent/hooks.json)・[配置](independent/deploy.json) |
| 更新・復旧 | 固定ZIPから旧11版×7構成を再実行し同梱記録と一致。既存設定・原稿・権限、ロック・編集時の拒否、単体・一括更新と復帰、最終台帳の置換失敗時の7案件復元・再試行を確認 | [11版照合](evidence/upgrade.log)・[直前版からの独立追試](independent/upgrade.json) |
| 日次と重大故障 | 正常2法人5件、T28既存4本文一致・新規1保留で本文なし。T30作成時・直前ともK0001とK0005に差、開始・受領各0。停止処理を外すと両方失敗。Hook・誤照合・同一要求IDの二重入金は故障ごとに該当試験だけ失敗。13件36条件は模擬で一致 | [再計算](evidence/result.json)・[日次](independent/g1.json)・[故障注入](independent/mutations.tap)・[子条件](independent/children.json) |

## SK-ai-se-skill-factory-J08

[旧版の品質台帳](../dials/ledger.csv)は不合格のまま。旧BのA-Pでは末尾採用でも151枚82円となる。[照合器](check.mjs)は旧反例を再計算し、ZIP内本文をG3の入力指紋、参考資料を含む束を[交換受付の原票](../ruling/results.json)と照合した。同じ指針で作られた公開6稿を再採点し、二者の既存審査、独立正解、通常・変更後12回答と突合した。新規生成や非公開評価の成績には含めない。

保守料の対照26件中22件で結果が分かれた。差が出ないD1-M4a、D2-C0、D2-F100、D3-4aはそれぞれM4b、C1、F101、4bで識別する。手順書配布9対は各対の少なくとも一方で誤規則との差があり、変更の波及先も一致。交換受付32項目と強化J08の3稿も維持。[別担当の6稿別検算](j08-review.md)と[機械照合](evidence/result.json)の双方で合格。操作だけで区別する例は観測点の妥当性までを審査した。旧版の908項目の集計や正式受入は更新しない。

## 再開手順

リポジトリ直下から実行。初回は旧版を展開した候補直下で `node tools/verify.mjs > evidence/local.json`、`node tools/pack.mjs 出力先ZIP` を使用した。再開時は下記のとおり新しい一時領域を使う。保全検査はこの記録作成時の作業状態を対象とし、後続変更があれば差を確認する。

```sh
set -eu
out=$(mktemp -d)
node -v
shasum -a 256 -c g4/evidence/files.sha256
shasum -a 256 -c g4/AI-SE-0.16.41-preview.zip.sha256
for n in 1 2 3 5; do shasum -a 256 -c "g$n/evidence/files.sha256" > "$out/g$n.log"; done
sh g2/replay.sh
node --test g3/score.test.mjs
node g3/verify.mjs > "$out/g3.json"
cmp g3/evidence/result.json "$out/g3.json"
node g4/check.mjs changes > "$out/changes.tsv"
cmp g4/changes.tsv "$out/changes.tsv"
node g4/check.mjs > "$out/result.json"
cmp g4/evidence/result.json "$out/result.json"
sh g4/upgrade.sh
bash g4/independent/reproduce.sh
sh g4/preserve.sh
```

## 残件と次のゴール

[G5の準備台帳](../g5/readiness.md)は固定前の履歴として保全。以降は上記ZIPと指紋を承認申請の対象に使う。次はG6a〜dのうち準備と実行許可がそろった単位。現在は実測の許可なし。評価責任者はG6aの非公開課題・採点規則・失格条件・予算の事前確認、端末管理者とQAはG6b・cの隔離環境と読込観測、DBAと納品確認者はG6dの隔離DBと実Officeの準備を進められる。候補変更時はG4へ戻る。

経理の別要求IDに対する入金識別キー、Q02・Q03の締日・割引・例外は[保留を維持](../g2/README.md)。QAの未分類72試験、会員52件全体の受入、人間による正式受入も残る。
