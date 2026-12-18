import {cleanText} from './event-tooltip.mjs'
import {COUNTRY} from './country.mjs'
import {numeric} from './diplomacy.mjs'
export const reasons=['humiliation','open_market','regime_change','ban_slavery','make_protectorate','force_nationalization','give_foreign_investment_rights','independence','increase_autonomy','reduce_autonomy','annex_subject']
export const playOps=['casus','playStart','play','goals','addGoal','primary','sways','sway']
function check(ok,msg='博弈数据不完整，请核对游戏面板'){if(!ok)throw Error(msg)}
function unique(xs){check(xs.length===1,'目标不存在或不唯一，请先复核博弈或面板');return xs[0]}
const rows=(all,key)=>all.filter(x=>x[0]===key).map(x=>x.slice(1))
const bit=v=>{check(['0','1'].includes(v));return v==='1'}
export function parsePlay(all,kind){
  const [reason,progress,can,...counts]=unique(rows(all,'incident'))
  check(counts.length===6)
  const result={defender:kind,reason,escalation:numeric(progress),canAdd:bit(can)}
  for(const side of ['Initiator','Target']){
    const obj=result[side.toLowerCase()]={backers:rows(all,'back_'+side).map(x=>x[0])}
    check(obj.backers.length===numeric(counts.shift()))
    for(const tier of ['Primary','Secondary']){
      const goals=rows(all,'goal_'+side+tier).map(fields=>{
        const [i,ok]=fields.slice(-2)
        const name=cleanText(fields.slice(0,-2).join(';'))
        return {name,index:numeric(i)+1,canPromote:bit(ok)&&side==='Initiator'&&tier==='Secondary'}
      }).sort((a,b)=>a.index-b.index)
      check(goals.length===numeric(counts.shift())&&goals.every((g,i)=>g.name&&g.index===i+1))
      obj[tier.toLowerCase()]=goals
    }
  }
  return result
}
export function parseMenu(all,key){
  const counts=unique(rows(all,key))
  // Native formatted captions can contain semicolons. Only the numeric tail is fixed.
  const split=(suffix,fields)=>{
    if(key==='sways'&&suffix==='_category'&&fields.length===1)return ['拉拢类别 '+(numeric(fields[0])+1),fields[0]]
    const tail=suffix==='_item'?3:1
    check(fields.length>tail)
    return [fields.slice(0,-tail).join(';'),...fields.slice(-tail)]
  }
  const parse=(suffix,n)=>{const xs=rows(all,key+suffix).map(x=>split(suffix,x)).map(([name,i,ok,extra])=>({index:numeric(i)+1,name:cleanText(name),
    ...suffix==='_item'?{valid:bit(ok),...key==='sways'?{accepts:bit(extra)}:{infamy:numeric(extra)}}:{}})).sort((a,b)=>a.index-b.index)
    check(xs.length===numeric(n)&&xs.every((x,i)=>x.index===i+1&&x.name));return xs}
  return {types:parse('_category',counts[0]),items:parse('_item',counts[1])}
}
export async function plays(op,args,{get,read,once,act}){
  const [kind,b,c]=args
  const tag=x=>check(/^[A-Z][A-Z0-9]{2}$/.test(x)&&x!==COUNTRY,'请指定其他国家的三位标签')
  tag(kind)
  async function pin(peer){tag(peer);check((await get('peer',{peer}))[0]===peer)}
  const status=async()=>parsePlay(await read('play',{kind}),kind)
  if(op==='casus'||op==='playStart'){
    await pin(kind)
    const data=await read('casus',{peer:kind}),available=[]
    for(const id of reasons){const [name,ok]=unique(rows(data,'cb_'+id));if(bit(ok))available.push({id,name})}
    if(op==='casus')return {target:kind,available}
    check(available.some(x=>x.id===b),'战争理由不可用')
    await once('playStart',{peer:kind,kind:b})
    return status()
  }
  const current=await status()
  if(op==='play')return current
  if(op==='primary'){
    const item=unique(current.initiator.secondary.filter(x=>x.name===b))
    check(item.canPromote,'不可升级为主要要求')
    check(item.index<=32)
    await once(op,{kind,index:String(item.index)})
    const after=await status()
    check(after.initiator.primary.some(x=>x.name===b),'升级未确认，请复核')
    return after
  }
  const ally=['sways','sway'].includes(op),key=ally?'sways':'goals',fields=ally?{kind,peer:b}:{kind}
  const arg=ally?c:b
  if(ally){
    await pin(b)
    if(!bit((await get('sway_check',fields))[0])){check(op==='sways','当前不可拉拢');return {...fields,canSway:false,backing:current.initiator.backers.includes(b)}}
  }else check(current.canAdd,'当前不能添加战争目标')
  const menu=async()=>parseMenu(await read(key,fields),key)
  if(op===key){
    const search=arg?.startsWith('find=')?arg.slice(5):null
    if(!arg||search!==null)await act(ally?'sway_open':'goals_open',fields)
    else{
      check((await menu()).types.some(x=>String(x.index)===arg&&x.index<=32),'请选择当前面板列出的类别序号')
      await act(key+'_type',{...fields,index:arg})
    }
    const result=await menu()
    if(search)return {total:result.items.length,items:result.items.filter(x=>x.name.includes(search))}
    return result
  }
  const item=unique((await menu()).items.filter(x=>x.name===arg))
  check(item.valid,'当前选项不可用')
  check(item.index<=32,'超出可操作范围')
  await once(op,{...fields,index:String(item.index)})
  if(ally)return {target:kind,peer:b,offer:item.name,attempted:true,confirmed:false}
  const after=await status()
  const total=x=>x.initiator.primary.length+x.initiator.secondary.length
  check(total(after)>total(current),'追加未确认，请复核博弈，勿重复提交')
  return after
}
