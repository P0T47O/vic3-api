import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {cleanText} from './event-tooltip.mjs'
import {numeric} from './diplomacy.mjs'
import {parsePlay} from './plays.mjs'

export const overseasOps=['colonial','colonies','colony','overseas','colonize','conquer','landing','invade','invasions','cancelLanding','foreignSite','invest']
function check(ok,msg='海外行动回执不完整'){if(!ok)throw Error(msg)}
const rows=(data,key)=>data.filter(x=>x[0]===key).map(x=>x.slice(1))
const unique=(xs,msg)=>{check(xs.length===1,msg);return xs[0]}
function head(data,key,n){const h=unique(rows(data,key));check(h.length===n);return h}
function bit(x){check(x==='1'||x==='0');return x==='1'}
function actor(data,key){check(head(data,key,1)[0]===COUNTRY)}
export function colonial(data,filter){
  const count=numeric(head(data,'colonial',1)[0]),all=rows(data,'colonial_item')
  check(count===all.length,'全球殖民候选数据不完整，不能判断有哪些可用目标')
  const options=new Map()
  for(const [peer,state,region,zone,can] of all){
    check(peer&&state&&region&&zone)
    if(!bit(can))continue
    const item={peer,state,region,zone:cleanText(zone)}
    const key=item.zone+'|'+region
    if(!options.has(key)||options.get(key).peer>peer)options.set(key,item)
  }
  const targets=[...options.values()].sort((a,b)=>a.zone.localeCompare(b.zone,'zh')||a.region.localeCompare(b.region,'zh'))
  const total=targets.length
  if(filter)return {total,items:targets.filter(x=>filter==='all'||Object.values(x).some(v=>v.includes(filter)))}
  const zones=Object.entries(Object.groupBy(targets,x=>x.zone)).map(([zone,xs])=>({
    zone,count:xs.length,examples:xs.slice(0,2).map(x=>x.peer+' '+x.state)
  }))
  return {total,zones}
}
export function coast(data,peer){
  const [n,decentralized]=head(data,'overseas',2)
  const states=rows(data,'coast').map(([owner,state,region,colony,conquer,land,count])=>{
    check(owner===peer&&state&&region)
    return {state,region,canColonize:bit(colony),canConquer:bit(conquer),canInvade:bit(land),invasions:numeric(count)}
  })
  check(states.length===numeric(n)&&states.length>0)
  return {peer,decentralized:bit(decentralized),states}
}
function growth(data){
  actor(data,'colonies')
  return rows(data,'growing').map(([state,region,n,p,b,c])=>({state,region,days:numeric(n),paused:bit(p),blockedByInterest:bit(b),canToggle:bit(c)}))
}
export function planner(data){
  const [sea,naval,valid,na,nf]=head(data,'landing',5)
  function forces(type,n){
    const units=rows(data,'landing_'+type).map(([id,name,ok,selected])=>({id,name,available:bit(ok),selected:bit(selected)}))
    check(units.filter(x=>x.selected).length===numeric(n)&&new Set(units.map(x=>x.id)).size===units.length)
    return units.filter(x=>x.available||x.selected)
  }
  return {canNaval:bit(sea),naval:bit(naval),canStart:bit(valid),armies:forces('army',na),fleets:forces('fleet',nf)}
}
export function operations(data){
  const n=numeric(head(data,'invasions',1)[0]),counts=rows(data,'inv_count')
  const list=rows(data,'inv_operation').map(([attacker,defender,state,naval,armies,fleets,progress,cancel])=>({
    attacker,defender,state,naval:bit(naval),armies:numeric(armies),fleets:numeric(fleets),progress:numeric(progress),canCancel:cancel!=null&&bit(cancel)&&attacker===COUNTRY&&bit(naval)
  }))
  check(counts.length===n&&list.length===counts.reduce((sum,[x])=>sum+numeric(x),0))
  for(const x of list)if(x.canCancel){
    x.canCancel=list.filter(y=>y.naval&&y.attacker===COUNTRY&&y.defender===x.defender&&y.state===x.state).length===1
    if(x.canCancel)x.stamp=createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16)
  }
  return list
}
export async function overseas(op,[peer,region,army,fleet,...rest],{read,get,once,act,resolve}){
  check(rest.every(x=>x==null),'参数过多')
  const colonies=async()=>growth(await read('colonies'))
  const invasions=async()=>operations(await read('invasions'))
  if(op==='colonies')return colonies()
  if(op==='invasions')return invasions()
  if(op==='cancelLanding'){
    check(peer&&region&&army&&fleet==null,'用法 cancelLanding 防守国 州名 签名')
    const match=x=>x.naval&&x.attacker===COUNTRY&&x.defender===peer&&x.state===region
    const target=unique((await invasions()).filter(match),'未找到唯一的本国登陆行动')
    check(target.canCancel&&target.stamp===army,'原版不允许取消或登陆状态已变化，请重新查看 invasions')
    await once('cancel_invasion',{peer,region})
    const confirmed=!(await invasions()).some(match)
    return {peer,region,confirmed,...!confirmed?{warning:'未确认取消，请核实 invasions，勿重复提交'}:{}}
  }
  if(op==='colonial'){
    check((await get('colonial_scan'))[0]===COUNTRY)
    try{return colonial(await read('colonial'),peer)}
    finally{await get('colonial_clear')}
  }
  if(op==='colony'){
    check(['pause','resume'].includes(region),'用法 colony 州名 pause|resume')
    const status=async()=>unique((await colonies()).filter(x=>x.state===peer),'请指定唯一的殖民地')
    const before=await status(),paused=region==='pause'
    if(before.paused===paused)return {changed:false,...before}
    check(before.canToggle,'当前不可切换殖民进度')
    await once('colony_toggle',{region:peer,kind:region})
    const after=await status()
    check(after.paused===paused,'未确认殖民进度切换，先复查')
    return {changed:true,...after}
  }
  check(/^[A-Z][A-Z0-9]{2}$/.test(peer)&&peer!==COUNTRY,'请指定其他国家标签')
  check((await get('peer',{peer}))[0]===peer)
  if(op==='foreignSite'||op==='invest'){
    check(region&&army&&(op==='invest'?!!fleet:fleet==null),'用法 foreignSite 国家 州 建筑，或 invest 国家 州 建筑 签名')
    const kind=resolve('building',army).id,fields={peer,region,kind}
    const inspect=async()=>{
      const data=await read('foreign_site',fields)
      const [date,total]=head(data,'foreign_total',2)
      const [owner,state,id,level,allowed]=head(data,'foreign_site',5)
      check(date&&owner===peer&&state===region&&id===kind,'海外州、所属国或建筑不匹配')
      const queue=rows(data,'foreign_order').sort((a,b)=>a[3]-b[3])
      check(queue.length===numeric(total)&&queue.every(([o,r,k,i],pos)=>o&&r&&k&&numeric(i)===pos),'政府队列不完整')
      const result={...fields,date,level:numeric(level),canInvest:bit(allowed),government:queue.length,
        queued:queue.filter(([o,r,k])=>o===peer&&r===region&&k===kind).length}
      if(result.canInvest)result.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,result,queue])).digest('hex').slice(0,16)
      return {result,queue}
    }
    const {result,queue}=await inspect()
    if(op==='foreignSite')return result
    check(result.canInvest&&result.stamp===fleet,'原版不允许建设或投资条件已变化，请重查 foreignSite')
    await once('invest',fields)
    const after=await inspect()
    const confirmed=after.result.date===result.date&&after.result.queued===result.queued+1&&
      JSON.stringify(after.queue.map(x=>x.slice(0,3)))===JSON.stringify([...queue.map(x=>x.slice(0,3)),[peer,region,kind]])
    return {...fields,confirmed,queued:after.result.queued,...!confirmed?{warning:'未确认海外项目入列，请核对政府队列，勿重复下单'}:{}}
  }
  const info=coast(await read('overseas',{peer}),peer)
  if(op==='overseas')return info
  const target=unique(info.states.filter(x=>x.state===region),'请用 overseas 中唯一的州名')
  const fields={peer,region}
  if(op==='colonize'){
    check(target.canColonize,'原版不允许在此建立殖民地')
    await once(op,fields)
    const colony=(await colonies()).find(x=>x.region===target.region)
    return {attempted:true,confirmed:!!colony,colony}
  }
  if(op==='conquer'){
    check(target.canConquer,'当前不能以征服该州为由发起博弈')
    await once(op,fields)
    return parsePlay(await read('play',{kind:peer}),peer)
  }
  check(target.canInvade,'当前不是有效入侵目标')
  if(op==='invade')check(/^\d+$/.test(army)&&/^\d+$/.test(fleet),'用法 invade 国家 州名 陆军ID 舰队ID')
  const status=async()=>planner(await read('landing'))
  await act('landing_open',fields)
  let submitted=false
  try{
    let plan=await status()
    if(op==='landing')return {...fields,...plan}
    check(plan.canNaval&&!target.invasions,'不允许海军登陆或已有入侵行动')
    for(const [type,key,chosen] of [['fleet','fleets',fleet],['army','armies',army]]){
      const unit=unique(plan[key].filter(x=>x.id===chosen),'该编队不可用于登陆')
      check(!plan[key].some(x=>x.selected&&x.id!==chosen),'已有其他编队被选中')
      if(!unit.selected){
        check(unit.available)
        await act('landing_'+type,{chosen})
        plan=await status()
      }
    }
    const exact=(units,id)=>unique(units.filter(x=>x.selected),'登陆编队选择不唯一').id===id
    check(plan.naval&&plan.canStart&&exact(plan.armies,army)&&exact(plan.fleets,fleet),'登陆未就绪，已停止')
    submitted=true
    await once('landing_start',fields)
    const current=(await invasions()).find(x=>x.attacker===COUNTRY&&x.defender===peer&&x.state===region&&x.naval)
    return {attempted:true,confirmed:!!current,current}
  }finally{if(!submitted)await act('landing_close',fields)}
}
