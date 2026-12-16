# 導入と運用

[README](../README.md) ｜ [製品別の検証](verification.md) ｜ [結果](worklog.md)

スキルやエージェントだけを別の案件に置く場合は [単体版の使い方](standalone.md) を参照。以下はハーネスで管理する案件向けの手順。

中断時は[要約の作成と再開](continuity.md)で、作業ファイル、未反映差分、試験と禁止範囲を照合する。

案件を切り替えるときは[案件分離](project-isolation.md)を確認する。操作前には[送信](transfer-check.md)と[依存導入](install-check.md)の対象別照合を使う。[Hookの対応範囲と代替制御](hook-coverage.md)を確認し、事後警告を実行前の停止と区別する。

納品前に[Excelの変更と競合](conflicts.md)、[実機と目視の記録](office-field.md)を確認する。

[開発ハーネスの手順](harness.md)に従い、導入後は管理者が品質計画を初期化・記入する。未記入では管理下の編集を保留する。既存の0.16系案件は、通常版への上書きを避けて単一案件の `update --preview` を使用する。

## 開発者が試す

検証版はNode.js 24が必要。導入先のAI製品からも同じ `node` を起動できることを確認する。認証情報、実データ、本番接続がない案件の複製で始める。基本コマンドはWindowsのPowerShellとmacOSのシェルで共通。下記の `../sample` は既に存在する検証用作業ディレクトリに読み替える。

```sh
node --version
node ai-se.mjs install "../sample" --products=codex
node ai-se.mjs install "../sample" --products=codex --apply
node ai-se.mjs doctor "../sample"
```

1行目で環境を調べる。2行目は変更予定ファイルと前後のSHA-256を表示する。導入を認めた対象にのみ3行目を実行する。最後の `filesMatch` は管理ファイルと設定上の競合の確認結果。製品の実行許可は[検証手順](verification.md)で別途確認する。

| 指定名 | 単独配置時のスキル | 専門役割 | Hook |
|---|---|---|---|
| codex | .agents/skills | .codex/agents/*.toml | .codex/hooks.json |
| claude | .claude/skills | .claude/agents/*.md | .claude/settings.json |
| copilot | .github/skills | .github/agents/*.agent.md | .github/hooks/ai-se.json |

複数製品は `--products=codex,claude,copilot` のようにカンマ区切りで指定。初回省略時は全製品。Copilotを他製品と併設する場合、スキルは他製品の配置場所を兼用する。実際の一覧で欠落や重複を確認する。特にVS CodeがClaude側の設定も読み込む場合は、単独の検証環境に分けて確認する。プロジェクトルートからセッションを開始する。CodexとVS CodeのHookコマンドはルートからの相対指定のため、別の作業ディレクトリで実行すると失敗し得る。

[配布3方式と復元手順](deploy.md)では台帳なしの直接配置でも計画ファイルを使って差分照合と解除ができる。手作業による直接配置では各スキルのディレクトリを同梱資料ごとコピーする。役割とHookも必要な場合は空の複製に上記CLIで対象製品を指定して展開し、生成された差分と `.ai-se/runtime` を確認して適用する。既存設定への単純な上書きは禁止。手作業で配置した場合、CLIでの差分管理・復旧は利用できない。

## 案件の設定

導入先の `.ai-se/policies/` に organization.json、customer.json、project.json、sprint.json を必要な階層だけ用意する。次は合成データ専用の組織設定例。実際のファイルには許可された項目だけを記載する。

```json
{
  "commands": ["pwd", "git status --short", "git diff --check"],
  "destinations": ["https://review.invalid"],
  "classes": ["synthetic"],
  "packages": [],
  "denyTools": ["WebFetch"],
  "parallel": "needed"
}
```

- 組織で初期許可リストを設定する。下位の許可リストは積集合、禁止ツールは和集合。下位からの緩和要求は診断結果に残る。パッケージと送信先は初期状態で空。並列設定は off、needed、active の順。方針を利用者とエージェントに伝え、製品の実行権限でも制限する。自動で並列実行を開始する設定ではない。
- 事前Hookは一部の読取・編集、作業場所、保護パス、許可済みの単一コマンドを検査する。標準コマンドは[初期値](../src/policy.mjs)参照。配布済みスキルの単一ファイル読取には専用経路がある。未知のツールや許可外コマンドは拒否し、許可範囲内では製品側の確認を維持する。変更後Hookは直接編集された小さなファイルのJSON形式と競合記号を確認し、問題を通知する。シェル内の全変更の追跡や自動取消は行わない。
- これらは開発補助。作業ツリーの規約は書き換え可能であり、汎用検索で得られる内容までは制御しない。Hook未起動、タイムアウト、直接操作、AIへの入力前の情報も含め、必須制限は管理者が保護した設定・ファイル権限、ネットワークの許可先、CIやリポジトリ側の権限で実施する。実効性を確認できるまで実顧客情報を投入しない。
- CLIはネットワーク接続やパッケージ取得を行わない。社内プロキシは製品側・端末側の管理設定を使う。認証情報は規約ファイルに含めない。接続確認は許可されたテスト宛先と合成データだけで行う。

## 申請の照合

[ストーリー](story.md)と[依存パッケージ](dependencies.md)は request で新規の未署名申請を作れる。入力の同一オブジェクト内に重複する JSON キーがあれば、エスケープ表記が異なる場合も拒否する。申請の作成と署名は別工程。スキルの候補審査は[検査と比較](skill-review.md)を参照。

```sh
node ai-se.mjs identity "../sample" trusted-reviewer.pem
node ai-se.mjs check "../sample" request.json
node ai-se.mjs check "../sample" request.json receipt.json trusted-reviewer.pem
```

申請には project、operation、target、revision、scope を文字列で記載する。revision は操作対象全体の版またはハッシュ、scope は許可する範囲。0.2系で範囲を記載していなかった申請は承認を取り直す。操作は install、send、design、push、merge、schema、production、delivery、publish。install は版付き直接・推移依存の一覧 dependencies に target 自身も含める。依存の完全性は別途ロックファイルと照合する。

send と push は target に HTTPS の宛先、classification にデータ区分を指定する。許可リストはオリジンで照合し、署名には宛先全体を含める。push は push と send 両方の権限が必要。他の操作でも顧客提出など外部送信を伴う場合は、同じ対象版と範囲で送信部分を別途 send として照合する。照合対象にない通信や宛先変更を許可済みと扱わない。

署名対象は文字列配列 `["ai-se/v1", 申請ファイルのSHA-256, approver, at, expires]` をJSON.stringifyしたUTF-8列。日時はタイムゾーン付きのISO 8601形式。独立した承認者がEd25519で署名し、receipt.json に approver、at、expires、Base64の signature を記録する。秘密鍵をリポジトリやAIに渡さない。利用者が任意に指定した公開鍵だけでは承認者の権限を保証できない。管理者管理の鍵と承認者・案件の紐付け、失効状態、対象版を別途確認する。

管理者が隔離した実行環境で identity の root、policyHash、keyHash（Ed25519公開鍵のSPKI DERに対するSHA-256）と原本を突き合わせ、案件外に承認者一覧を置く。次の例の仮値は実際の値に置き換える。失効時は active を false にする。規約変更時は再審査する。

```json
{
  "format": "ai-se/approvers/v1",
  "project": "demo",
  "root": "/approved/workspace/demo",
  "policyHash": "適用規約のSHA-256",
  "grants": [
    {"approver": "reviewer-1", "active": true, "operations": ["send"], "keyHash": "公開鍵のSHA-256"}
  ]
}
```

管理者が環境変数 `AI_SE_APPROVERS` に一覧の絶対パスを指定する。一覧が未設定の場合は署名が一致しても保留。終了値0は署名・対象・案件・適用規約・権限の一致、2は保留・拒否、1はエラー。照合による自動実行やHookの解除は行わない。実行コードや環境変数・一覧を利用者が差し替えられる端末では、組織としての許可を証明できない。保護したCI等で再確認し、実行対象と申請が同じこと、承認の使い回しがないことを確認する。

## 管理者の更新と復旧

```sh
node ai-se.mjs update "../sample"
node ai-se.mjs rollback "../sample"
node ai-se.mjs uninstall "../sample"
node ai-se.mjs fleet fleet.json
```

いずれも表示のみ。実行時にだけ `--apply` を追加する。更新後は現在と直前の版を入れ替えられる。解除時は既存の設定ファイルを元の内容に戻す。管理外のファイルと空のディレクトリは残す。管理ファイルにローカル変更がある場合は、差分を別に保存し、担当者が統合するまで保留する。プロセス強制終了時は作業ツリーと導入前の控えを照合し、他の処理が動作していないことを確認してから復旧する。

台帳と一世代のバックアップは導入先の `.ai-se/state/` にあり、既存設定を含むため共有禁止。既存設定に秘密情報がある場合は複製先への導入前に取り除く。台帳はGit管理外で、別のチェックアウトには引き継がれない。組織管理では展開担当の管理用チェックアウトを固定する。

```json
{
  "version": "0.15.0",
  "operation": "install",
  "targets": [
    {"dir": "../team-a", "products": ["codex"]},
    {"dir": "../team-b", "products": ["claude", "copilot"]}
  ]
}
```

配布先の相対パスはコマンド実行ディレクトリ基準。計画時に全対象を検査し、適用中に失敗した場合は以後の処理を停止する。通常の書込失敗では先行案件も逆順に復元する。第三者による変更や復元未完了の報告があれば控えと照合する。部分成功の配列は返さない。入れ子、未知の項目、製品指定の明示的な null、UNCパスは拒否する。顧客環境に展開する前に設定の競合、導入版のハッシュ、復元検査、顧客の承認記録を確認する。

0.3系では台帳の版、製品、管理ファイル、原設定と直前バックアップの組合せをSHA-256で検査する。署名による発行元確認は別途必要。0.1・0.2系の旧形式はこの検査値がないため、引き継ぎ時に保管した控えと突き合わせる。通常の書込失敗時は今回の変更を逆順に戻し、他者が編集中のファイルには触れず、復元できなかったパスを表示する。その場合は控え・現在値・変更計画を比較し、統合後に再診断する。
