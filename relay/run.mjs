import {controlBytes,digest} from '../preview/src/policy.mjs'
import {review} from './review.mjs'

const help=[
  'node relay/run.mjs hash FILE',
  'node relay/run.mjs template DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC',
  'node relay/run.mjs record DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC FOLDER',
  'node relay/run.mjs inspect DIR HISTORY CHECKPOINT PLAN_SHA256 PLAN FOLDER',
  '読取照合専用。0 は要求した処理の完了、2 は保留あり、1 は入力・証跡の不整合。実行・承認・送付は行いません。'
].join('\n')

if(import.meta.main){
  try{
    const [cmd,...args]=process.argv.slice(2)
    if(!cmd||cmd==='--help')console.log(help)
    else if(cmd==='hash'&&args.length===1)console.log(digest(controlBytes(args[0])))
    else if(['template','record','inspect'].includes(cmd)&&args.length===(cmd==='template'?5:6)){
      const result=review(cmd,...args)
      console.log(JSON.stringify(result,null,2))
      if(cmd==='inspect'&&(result.hold.length||result.withheld.length||result.attention.blockers||
          result.attention.conflicts||result.attention.unresolved))process.exitCode=2
    }else throw Error('引数を確認してください。--help で構文を表示します。')
  }catch(e){
    // Never echo a path, role response, arbitrary error message or a JSON source fragment.
    const category=e instanceof SyntaxError?'JSON形式不正':e.code?'資料を参照できません':
      /引数/.test(e.message)?'引数不正。--help で構文を確認してください':
      /兼任|重複|自己/.test(e.message)?'担当の独立性または重複':
      /指紋|不一致|変更|異なり/.test(e.message)?'対象版・指紋・担当の不一致':
      /前提/.test(e.message)?'前提関係不正':'引数・入力項目・規約の不整合'
    console.error('引き継ぎを停止しました。'+category+'。元資料と保管した指紋を確認してください。')
    process.exitCode=1
  }
}
