import {article} from './articles.mjs'
import {runTreaty,parseDraft} from './treaties.mjs'
import {foreignOps,foreignCommand} from './foreign.mjs'
import {packet} from './wire-format.mjs'
import {COUNTRY} from './country.mjs'
import {foreignStatus,numeric,parseProposals} from './diplomacy.mjs'
export const policyOps=['article','leaveTreaty','seek','treaties','draft',...foreignOps,'diplomacy','proposals','proposal','trade','consumption','tariff','subsidy','relations','improve','stop_improving','methods','pm','switch']
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const levels=['none','low','high','max','subsidy_low','subsidy_high','subsidy_max']
export function parseTrade(values){
  const [goods,taxed,canTax,imports,exports,...info]=values
  check(info.length===16&&[taxed,canTax].every(v=>/^[01]$/.test(v))&&[imports,exports].every(v=>v!==''&&Number.isFinite(+v)),'贸易回执不完整')
  function policy(offset){
    const current=levels[info[offset]],flags=info.slice(offset+1,offset+8)
    check(current&&flags.every(x=>/^[01]$/.test(x)),'贸易档位无法识别')
    return {current,available:levels.filter((_,i)=>flags[i]==='1')}
  }
  return {goods,taxed:taxed==='1',canToggle:canTax==='1',imports:+imports,exports:+exports,import:policy(0),export:policy(8)}
}
const fields=labels=>Object.fromEntries(labels.map((v,i)=>['label_'+i,v]))
function safe(label){
  try{packet('loc',{command:'methods',label_0:label});return true}catch{return false}
}
function groupRows(rows,n){
  const sorted=rows.slice().sort((a,b)=>a[1]-b[1])
  check(sorted.length===n&&sorted.every(([op,pos,,count],i)=>op==='methods'&&+pos===i&&+count===n),'游戏与目录中的生产方式组不一致')
  return sorted
}
export async function runPolicy(op,[a,b,c,d,...extra],{data,resolve,get,read,act,once}){
  if(op==='article')return article([a,b,c,d,...extra],{read,resolve,once,inspect:async peer=>parseDraft(await read('draft',{peer}),peer)})
  if(['leaveTreaty','seek','treaties','draft'].includes(op))return runTreaty(op,[a,b,c,d,...extra],{read,get,resolve,data})
  if(foreignOps.includes(op)){
    check((c==null||['embargo','rivalry','interact'].includes(op))&&d==null&&extra.every(x=>x==null),'多余外交参数')
    return foreignCommand(op,[a,b,c],{read,get,resolve,act,once})
  }
  if(op==='diplomacy')return foreignStatus(await read(op),true)
  if(op==='proposals'||op==='proposal'){
    const list=async()=>{
      const rows=await read('proposals')
      return parseProposals(rows,rows.raw??'',rows.token??'',COUNTRY)
    }
    const before=await list()
    if(op==='proposals')return before
    check(/^[1-9]\d?$/.test(String(a))&&Number(a)<=16&&['accept','decline'].includes(b),'用法 proposal 序号 accept|decline')
    const index=Number(a),target=before.items.find(x=>x.index===index)
    check(target,'该序号的外交提案不存在')
    check(before.items.filter(x=>x.actor===target.actor).length===1,'同一国家有多份提案，无法唯一核对，未提交')
    const accept=b==='accept'
    check(accept?target.canAccept:target.canDecline,'游戏当前不允许'+(accept?'接受':'拒绝')+'该外交提案')
    await once(accept?'proposal_accept':'proposal_decline',{index:String(target.index),peer:target.actor})
    const after=await list()
    check(!after.items.some(x=>x.actor===target.actor),'外交提案回复未确认，请核对 proposals，勿重复提交')
    return {responded:true,action:b,actor:target.actor,actorName:target.actorName,remaining:after.count,proposals:after.items}
  }
  if(['trade','consumption','tariff','subsidy'].includes(op)){
    const {name:goods}=resolve('goods',a)
    let desired,side
    if(op==='consumption')check(['on','off'].includes(b),'消费税请指定 on 或 off')
    if(op==='tariff'||op==='subsidy'){
      check(['import','export'].includes(b),'请指定 import 或 export')
      check(levels.slice(0,4).includes(c),'请指定 none、low、high 或 max')
      side=b
      desired=op==='subsidy'&&c!=='none'?'subsidy_'+c:c
    }
    const status=async()=>{
      const result=parseTrade(await get('trade',{goods}))
      check(result.goods===goods,'商品不符')
      return result
    }
    const before=await status()
    if(op==='trade')return before
    const done=r=>side?r[side].current===desired:r.taxed===(b==='on')
    if(done(before))return {changed:false,...before}
    if(side){
      if(c==='none')check(before[side].current.startsWith('subsidy_')===(op==='subsidy'),'另一种政策正在生效，未改动')
      check(before[side].available.includes(desired),'游戏当前禁止这个档位，可用 '+before[side].available.join('、'))
      await act(side+levels.indexOf(desired),{goods})
    }else{
      check(before.canToggle,'游戏当前不允许切换该商品消费税')
      await act('tax_'+b,{goods})
    }
    const after=await status()
    check(done(after),'未确认政策生效，请查询 trade，勿重复提交')
    return {changed:true,...after}
  }
  if(['relations','improve','stop_improving'].includes(op)){
    const {id:peer,name}=resolve('country',a)
    check(/^[A-Z][A-Z0-9]{2}$/.test(peer)&&peer!==COUNTRY,'请选择其他国家')
    const [tag]=await get('peer',{peer})
    check(tag===peer,'外交目标不符')
    const status=async()=>{
      const rows=await read('relations',{peer})
      const matches=rows.filter(r=>r[0]==='relations')
      const support=rows.filter(r=>r[0]==='support_in'&&r[1]===peer)
      check(matches.length===1&&support.length<=1&&rows.length===1+support.length,'外交方向回执不符')
      const [,country,score,active,can,...extras]=matches[0]
      check(country===peer&&/^-?\d+$/.test(score)&&[active,can].every(x=>/^[01]$/.test(x)),'外交回执不符')
      const basic={country,name,relations:+score,improving:active==='1',canToggle:can==='1'}
      if(!extras.length)return basic
      check(extras.length===4&&extras.slice(0,3).every(x=>/^[01]$/.test(x)),'外交行动回执不完整')
      return {...basic,damagingUs:extras[0]==='1',damagingThem:extras[1]==='1',improvingUs:extras[2]==='1',
        dailyRelationsProgress:numeric(extras[3]),supportsOurIndependence:!!support.length}
    }
    const before=await status()
    if(op==='relations')return before
    const goal=op==='improve'
    if(before.improving===goal)return {changed:false,...before}
    check(before.canToggle,'游戏当前不允许切换改善关系')
    await act(op,{peer})
    const after=await status()
    check(after.improving===goal,'外交行动未确认，请先核对 relations')
    return {changed:true,...after}
  }
  const {id:kind,groups}=resolve('building',b)
  check(groups?.length&&groups.every(g=>data.group[g]),'缺少完整生产方式组')
  let region
  try{region=resolve('state',a).name}catch{
    check(typeof a==='string'&&/^[\p{L}· -]{1,60}$/u.test(a),'州名无效')
    region=a
  }
  const site={kind,region}
  const [state,level]=await get('site',site)
  check(state===region&&Number(level)>0,'该州没有已经建成的目标建筑')
  const details=groups.map((key,i)=>({index:i+1,key,...data.group[key]}))
  const query=async()=>{
    const labels=[...new Set(details.flatMap(g=>g.methods.map(k=>data.method[k].name)).filter(safe))]
    const active=Array(groups.length).fill(null)
    for(let i=0;i<labels.length;i+=12){
      const part=labels.slice(i,i+12)
      const rows=groupRows(await read('methods',{...site,...fields(part)}),groups.length)
      for(const [,pos,match] of rows)if(+match>=0){
        check(!active[+pos]&&part[+match],'生产方式在读取时发生变化')
        active[+pos]=part[+match]
      }
    }
    return details.map(({key,name,index})=>({index,key,name,current:active[index-1]}))
  }
  const current=await query()
  if(op==='methods')return {region,kind,groups:current}
  const choices=details.filter(g=>[String(g.index),g.key,g.name].includes(String(c)))
  check(choices.length===1&&choices[0].index<=12,'请使用 methods 返回的组号或组名')
  const {index,key,methods}=choices[0],old=current[index-1].current
  const labels=methods.map(k=>data.method[k].name)
  check(old&&labels.includes(old)&&labels.length<=12,'当前生产方式或组顺序无法确认')
  const options={...site,index:String(index),...fields(labels.map((v,i)=>safe(v)?v:'__skip_'+i))}
  async function menu(){
    await act('pm_close')
    let rows
    try{
      rows=await read('pm_choices',options)
    }finally{await act('pm_close')}
    const list=rows.sort((x,y)=>x[1]-y[1]).map(([cmd,pos,match,enabled,active],i)=>{
      check(cmd==='pm_choices'&&+pos===i&&/^[01]$/.test(enabled)&&/^[01]$/.test(active),'菜单选项不完整')
      const name=labels[+match],id=methods[+match]
      const known=name&&labels.filter(n=>n===name).length===1
      return {id:known?id:null,name:known?name:null,index:i+1,enabled:!!known&&enabled==='1',active:active==='1'}
    })
    check(list.filter(m=>m.active).length===1&&list.find(m=>m.active)?.name===old,'菜单与目标建筑不匹配，停止操作')
    return list
  }
  const list=await menu()
  if(op==='pm')return {...site,group:key,options:list}
  const targets=list.filter(x=>x.id&&[x.id,x.name,String(x.index)].includes(String(d)))
  check(targets.length===1,'请指定当前菜单中唯一的生产方式名称、序号或 ID')
  const target=targets[0]
  if(target.active)return {changed:false,...site,group:key,current:old}
  check(target.enabled&&target.index<=12,'该生产方式尚不可用')
  try{
    await act('pm_apply',{...options,chosen:target.name,count:String(target.index)})
  }finally{await act('pm_close')}
  const after=await query()
  check(after[index-1].current===target.name&&after.every((g,i)=>i===index-1||g.current===current[i].current),'未确认生产方式变更，请核对 methods')
  return {changed:true,...site,group:key,previous:old,current:target.name}
}
