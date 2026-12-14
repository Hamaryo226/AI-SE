import {controlBytes,digest} from '../src/policy.mjs'
import {review} from './review.mjs'

const help=[
  'node ai-se.mjs relay hash FILE',
  'node ai-se.mjs relay template DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC',
  'node ai-se.mjs relay preflight DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC FOLDER',
  'node ai-se.mjs relay record DIR HISTORY CHECKPOINT CHECKPOINT_SHA256 SPEC FOLDER',
  'node ai-se.mjs relay inspect DIR HISTORY CHECKPOINT PLAN_SHA256 PLAN FOLDER',
  '読取照合専用。0 は要求した処理の完了、2 は保留あり、1 は入力・証跡の不整合。実行・承認・送付は行いません。'
].join('\n')

export function relay([cmd,...args]){
  try{
    if((cmd===undefined||cmd==='--help')&&!args.length)return help
    if(args.some(a=>a.startsWith('--')))throw Error('引数不正')
    if(cmd==='hash'&&args.length===1)return digest(controlBytes(args[0]))
    if(['template','preflight','record','inspect'].includes(cmd)&&args.length===(cmd==='template'?5:6)){
      const result=review(cmd,...args)
      if(result.status==='hold'||result.readiness==='hold')process.exitCode=2
      return result
    }else throw Error('引数を確認してください。--help で構文を表示します。')
  }catch(e){
    // Never echo a path, role response, arbitrary error message or a JSON source fragment.
    const category=e instanceof SyntaxError?'JSON形式不正':e.code?'資料を参照できません':
      /引数/.test(e.message)?'引数不正。--help で構文を確認してください':
      /兼任|重複|自己/.test(e.message)?'担当の独立性または重複':
      /指紋|不一致|変更|異なり/.test(e.message)?'対象版・指紋・担当の不一致':
      /前提/.test(e.message)?'前提関係不正':'引数・入力項目・規約の不整合'
    throw Error('引き継ぎを停止しました。'+category+'。元資料と保管した指紋を確認してください。')
  }
}

if(import.meta.main){
  try{
    const result=relay(process.argv.slice(2))
    console.log(typeof result==='string'?result:JSON.stringify(result,null,2))
  }catch(error){
    console.error(error.message)
    process.exitCode=1
  }
}
