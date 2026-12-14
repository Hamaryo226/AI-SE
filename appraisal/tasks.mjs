import {raw} from './review.mjs'
import assert from 'node:assert/strict'

export function materials(){
  const inputs={},key={}
  for(const [code,first,last] of [['D',27,36],['K',41,50],['Y',34,48]]){
    const lines=raw('inputs/'+code+'.txt').toString().trimEnd().split('\n')
    const get=i=>lines[i-1].split(' ').slice(2).join(' ')
    const field=(n,j)=>get(n).split('|')[j].trim()
    const skills=lines.filter((_,i)=>i+1<first||i+1>last).join('\n')
    for(let i=1;i<=(code==='Y'?2:5);i++){
      const id=code+i
      let task,expected
      if(code==='D'){
        task=get(28).split('保持する。')[1]+'\n'+field(30+i,1)+'　'+field(30+i,2)
        expected=field(30+i,3)
        if(i===5)expected+='。'+field(31,3)
      }else if(code==='K'){
        task=field(45,2)+(i===1?'':'\n上記の入力に対する変更・追加は次の通り。\n'+field(44+i,2))
        expected=field(44+i,3)
      }else{
        task=get(47).split('「')[1].split('」')[0]
        if(i===2)task=task.replace(get(48).split('「')[1].split('」')[0],'')
        expected=get(46+i).split('」。').at(-1)
        if(i===2)expected=get(48).split('除いた依頼。')[1]
      }
      assert.ok(task&&expected&&!skills.includes(expected)&&!task.includes(expected))
      inputs[id]=skills+'\n\n# 試験依頼（公開可能な合成資料）\n'+task+'\n'
      key[id]={task,expected}
    }
  }
  return {inputs,key}
}
