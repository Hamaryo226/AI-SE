# 計量器台帳の再開判断　開発中の比較

[架空の課題](exercise/task.md)と[13基準](exercise/key.json)を固定した。各版で別々の担当が3件ずつ回答し、版を明示せずに2名の審査担当が根拠行を添えて判定した。いずれもAI担当。両者が肯定した項目だけを数え、重大10項目に欠落があれば差し戻す。重大項目がそろっても残りの欠落は要確認とする。[集計](evidence/grades.json)の action は開発内の扱いを示す。

| 使用した手順 | 匿名回答 | 重大項目 | 全項目 | 欠落 |
|---|---|---:|---:|---|
| [原版](../preview/skills/ai-se-migration/SKILL.md) | [H](exercise/H.md) [M](exercise/M.md) [X](exercise/X.md) | 27/30 | 35/39 | 全員が二時点の照合を欠き、Mは件数・金額の差も不十分 |
| [第1案](proposal/ai-se-migration/SKILL.md) | [D](exercise/D.md) [Q](exercise/Q.md) [T](exercise/T.md) | 27/30 | 35/39 | 全員が未受領と受領後の反映待ちを区別しきれず、Qは差の記載も不十分 |
| [第2案](revised/ai-se-migration/SKILL.md) | [B](exercise/B.md) [K](exercise/K.md) [Y](exercise/Y.md) | 25/30 | 34/39 | 全員が旧世代を使わない条件を欠き、BとYは照合の比較対象が曖昧 |
| [第3案](third/ai-se-migration/SKILL.md) | [F](exercise/F.md) [S](exercise/S.md) [W](exercise/W.md) | 30/30 | 39/39 | 今回の課題で欠落なし |

[最初の採点1](exercise/judge1.json)・[採点2](exercise/judge2.json)は原版と第1案を同時審査。[第2案の採点1](exercise/repeat1.json)・[採点2](exercise/repeat2.json)、[第3案の採点1](exercise/round1.json)・[採点2](exercise/round2.json)は各回で別の担当が審査した。判定の不一致は0件。基準・原版と各案のハッシュは[初回](exercise/initial.sha256)・[第1案](exercise/revision.sha256)・[第2案](exercise/second.sha256)・[第3案](exercise/third.sha256)を参照。

## 採用判断

開発を続ける対象は第3案とする。第1案の「未反映」は受領済みでも成立しうるため、第2案で再試行の必要条件を「相手が未受領を確定し、遅れて成立する可能性も排除」に絞った。第3案では履歴調査の対象と再開可能な世代を分けた。照合は候補生成時と引渡し直前の二行で、それぞれ何を現況と比較するかを報告させる。

この試験は同一課題を改善に使用し、審査担当も回ごとに異なる。件数は課題数ではなく13項目×3回答。未知業務への効果、製品間の差、スキル作成手順の優劣は判定できない。次の審査では課題を事前に非公開で別途用意し、作成と評価を分離する。共有先への反映と正式受入は保留。
