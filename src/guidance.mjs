// Attach the current contract during installation, keeping archived evaluation inputs intact.
const stages={
  governance:'計画と組織規約の競合、利用目的、保存期間を確認する。権限の追加は自動で行わない。',
  discovery:'要件ごとに識別子、保護対象、信頼境界、成功・拒否時の観測点を記述する。',
  sprint:'各要件の受入試験と担当者を決め、負荷環境、復元用複製、独立確認を計画する。',
  story:'受入条件と試験IDを対応付け、変更対象と禁止範囲を確定する。',
  design:'入力制約、認証と操作別認可、出力処理、テナント分離、取引境界と障害時の不変条件を決める。',
  implement:'実装前に失敗する試験を確認する。入力を許可リストで検査し、認可をサーバーで毎回判定する。SQL値のバインド、文脈別の出力処理、再送制御、排他、監査と更新の一括確定を点検する。',
  quality:'単体・結合・API・E2E・セキュリティ・競合・性能・復旧・アクセシビリティ・移行・回帰・受入を確認する。境界前後、異常、権限外、同時実行、障害注入、読み戻しを独立した期待値で検証する。',
  review:'要件と試験の対応を独立に照合する。分母の縮小、スキップ、別版の結果、未検証の外部経路を確認する。',
  migration:'移行前後の原票を明細単位で比較し、中断、再開、切戻し、不可逆操作の境界を隔離環境で検証する。',
  incident:'復旧前後にデータ整合性を再確認し、障害再現と再発防止を回帰試験に追加する。',
  deliverables:'対象版、試験の条件、実測と報告値、未確認事項、証拠の参照を区別する。秘密や個人情報を含めない。',
  release:'検証後の差分と未実施項目を確認する。人間による受入と提供可否の判断を別に記録する。',
  handover:'計画、版の指紋、再現手順、未確認条件、復旧手順と次の担当者を渡す。'
}
// Keep the domain checks without asking an unmanaged project to run the harness.
export function standaloneGuide(path,body){
  if(typeof body!=='string')throw Error('配布本文がありません '+path)
  const stage=/^skills\/ai-se-([a-z-]+)\/SKILL\.md$/.exec(path)?.[1]
  if(!stage&&!path.startsWith('roles/'))return body
  if(stage==='skill-factory'){
    const line=/^- AI-SE本体.*\(references\/commands\.md\).*$/m
    if(!line.test(body))throw Error('スキル作成手順の単体版を確認してください')
    body=body.replace(line,'- 候補のフォルダーと試験入力を別々に作る。評価手順に沿って条件ごとに発動と成果を集計し、未観測の項目を明記する。')
      .replace('、AI-SE配布分は ai-se- から始める','、配布先の命名規約を守る')
  }
  const check=Object.hasOwn(stages,stage)?stages[stage]+'\n\n':''
  return body.trimEnd()+'\n\n## 単体での進め方\n\n'+check+
    '対象案件の指示と権限を守り、依頼内容、手元の資料、利用可能な試験手段から始める。'+
    '他のスキルや担当者がいなくても、許可された範囲の成果、根拠、未確認事項と次の判断を依頼者に返す。独立確認や人間の承認を代行しない。\n'
}
export function guide(path,body){
  const stage=/^skills\/ai-se-([a-z-]+)\/SKILL\.md$/.exec(path)?.[1]
  if(!Object.hasOwn(stages,stage)&&!path.startsWith('roles/'))return body
  if(typeof body!=='string')throw Error('配布本文がありません')
  return body.trimEnd()+'\n\n## 開発ハーネス v1\n\n'+
    (stages[stage]??'担当範囲で保護対象、操作権限、変更の不変条件、検証結果と未確認事項を共有する。')+
    '\n\n変更前に案件の .ai-se/quality.json と quality preflight の結果を確認する。組織下限と変更範囲を確認し、移動元と移動先を quality scope で再検査する。計画外の変更は保留する。計画の作成と修正は管理者に引き継ぐ。許可された試験だけを隔離環境で行い、quality run DIR NEW_DIR の後に 別に保存した目録の指紋を使って quality verify DIR NEW_DIR/report.json SHA256 で再照合する。終了コードだけで判断せず readyForReview と各行の根拠を確認する。合成・未測定・試料不足を保留する。自動処理には quality gate を使う。未実施を合格に含めず、審査可能と正式受入を区別する。\n'
}
