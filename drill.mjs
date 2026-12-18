import {numeric} from './diplomacy.mjs'
export const drillOps=['readiness','leaders','raise','priority','unitType','provision','assign','unassign']
const priorities=['low','medium','high']
function check(ok,msg='编队回执不完整，请核对编号和游戏状态'){if(!ok)throw Error(msg)}
function one(xs,msg){check(xs.length===1,msg);return xs[0]}
function bit(x){check(x==='1'||x==='0');return x==='1'}
const rows=(data,key)=>data.filter(x=>x[0]===key).map(x=>x.slice(1))
export function readiness(data){
  const [raised,canRaise,count,...levels]=one(rows(data,'readiness'))
  check(levels.length===3)
  const priority=one(priorities.filter((_,i)=>bit(levels[i])))
  const groups=rows(data,'pool').map(([name,n,max,k])=>({name,conscripts:numeric(n),expected:numeric(max),types:numeric(k)}))
  const units=rows(data,'unit_pm').map(([name,ok])=>({name,canSet:bit(ok)}))
  check(groups.length===numeric(count)&&units.length===groups.reduce((s,x)=>s+x.types,0))
  const options=rows(data,'option_pm').map(([name,on,ok])=>({name,active:bit(on),canToggle:bit(ok)}))
  return {raised:bit(raised),canRaise:bit(canRaise),priority,groups,units,options}
}
export function leaders(data){
  const [type,has,n]=one(data.filter(x=>['leaders_Generals','leaders_Admirals'].includes(x[0])))
  const key=type.slice(8)
  const current=rows(data,'current_'+key).map(([name,ok])=>({name,canRemove:bit(ok)}))
  const available=rows(data,'free_'+key).map(([name,ok])=>({name,canAssign:bit(ok)}))
  check(current.length===Number(bit(has))&&available.length===numeric(n))
  return {current:current[0]??null,available}
}
export async function drill(op,[chosen,kind,group],{read,once}){
  check(/^\d+$/.test(chosen),'请指定 theater 中的编队编号')
  const personnel=['leaders','assign','unassign'].includes(op)
  const inspect=async()=>personnel?leaders(await read('leaders',{chosen})):readiness(await read('readiness',{chosen}))
  const before=await inspect()
  if(op==='leaders'||op==='readiness')return before
  const byName=xs=>one(xs.filter(x=>x.name===kind),'请指定唯一的完整名称')
  const fields={chosen}
  if(op!=='raise')fields.kind=kind
  let done
  if(op==='raise'){
    done=x=>x.raised
    check(before.raised||before.canRaise,'暂不可征召，请先检查动员状态和征召编制')
  }else if(op==='priority'){
    check(priorities.includes(kind),'请指定 low / medium / high')
    done=x=>x.priority===kind
  }else if(op==='provision'){
    check(['on','off'].includes(group),'请指定 on 或 off')
    fields.group=group
    done=x=>byName(x.options).active===(group==='on')
    check(done(before)||byName(before.options).canToggle,'当前不能切换该动员选项')
  }else if(op==='unitType'){
    check(byName(before.units).canSet,'当前不可设为默认兵种')
  }else if(op==='assign'){
    done=x=>x.current?.name===kind
    check(done(before)||byName(before.available).canAssign,'当前不可指派')
  }else{
    check(before.current?.name===kind&&before.current?.canRemove,'当前将领姓名不符或不可卸任')
    done=x=>!x.current
  }
  if(done?.(before))return {chosen,changed:false}
  await once(op,fields)
  if(!done)return {chosen,kind,attempted:true,confirmed:false}
  check(done(await inspect()),'已发出命令但未确认，请复查编队，勿重复提交')
  return {chosen,kind,group,changed:true}
}
