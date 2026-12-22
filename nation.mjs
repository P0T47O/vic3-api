import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {grabFlagBlock} from './event-tooltip.mjs'

export const nationalOps=['nationalDecisions','decision','campaigns','movement','nations','nation','unifySupport','formNation']
const check=(ok,msg='国家事务回执不完整，请核对游戏界面，勿重发')=>{if(!ok)throw Error(msg)}
const nat=s=>{check(/^\d+$/.test(s)&&Number.isSafeInteger(+s));return +s}
const bit=s=>{check(['0','1'].includes(s));return s==='1'}
const number=s=>{check(typeof s==='string'&&s.trim()&&Number.isFinite(+s));return +s}
const pct=s=>Math.round(number(s)*10000)/100
const rows=(data,key)=>data.filter(r=>r[0]===key).map(r=>r.slice(1))
function one(data,key,n){
  const matches=rows(data,key)
  check(matches.length===1&&matches[0].length===n)
  return matches[0]
}
function stamp(data){
  return {...data,stamp:createHash('sha256').update(JSON.stringify([COUNTRY,data])).digest('hex').slice(0,16)}
}
function native(data,key){
  const values=grabFlagBlock(data.raw??'','VLEX',data.token,COUNTRY,key+';')
  return values.length===1?values[0]:null
}
function indexed(data,key,n){
  const items=rows(data,key).map(([name,pos,...fields])=>{
    check(name?.trim()&&nat(pos)<=2147483647)
    return {name,position:+pos,fields}
  }).sort((a,b)=>a.position-b.position)
  check(items.length===nat(n)&&new Set(items.map(x=>x.position)).size===items.length,key+' 列表不完整或位置重复')
  return items.map(({name,position,fields},i)=>({name,index:i+1,position,fields}))
}
const fields=x=>({chosen:x.name,index:String(x.position)})
function choose(items,id){
  const matches=items.filter(x=>String(x.index)===id||x.name===id)
  check(matches.length===1&&items.filter(x=>x.name===matches[0].name).length===1,'目标无效或重名，请重新列出并核实')
  return matches[0]
}
function confirm(value,signature,yes){
  check(value.stamp===signature&&yes==='confirm','须使用最新详情签名和 confirm，状态变化请重新预览')
}
function options(data,kind){
  const movement=kind==='campaigns',decision=kind==='national_list'
  const head=one(data,kind,movement?3:2),date=head[0]
  check(date)
  const items=indexed(data,movement?'campaign':decision?'national_option':'nation_option',head.at(-1))
    .map(({fields:f,...item})=>{
      check(f.length===(movement?6:2))
      if(!movement)return {...item,...decision?{canTake:bit(f[0]),ignored:bit(f[1])}:{canForm:bit(f[0]),major:bit(f[1])}}
      const [boost,suppress,canBoost,canSuppress]=f.slice(2).map(bit)
      check(!(boost&&suppress))
      return {...item,supportPct:pct(f[0]),radicalismPct:pct(f[1]),mode:boost?'bolster':suppress?'suppress':'neutral',
        canToggleBolster:canBoost,canToggleSuppress:canSuppress}
    })
  return {date,...movement?{authorityNet:number(head[1])}:{},items}
}
function sorted(data,key){
  return rows(data,key).sort((a,b)=>a[0].localeCompare(b[0]))
}
function formation(data,item,date){
  const [day,can,required,have,total]=one(data,'nation_detail',5)
  check(day===date&&bit(can)===item.canForm)
  const states=sorted(data,'nation_state').map(([name,control,split])=>{check(name);return {name,controlled:bit(control),split:bit(split)}})
  check(states.length===nat(total),'统一州清单不完整，停止操作')
  const value={...item,date,required:nat(required),controlled:nat(have),shortfall:Math.max(0,Number(required)-Number(have)),
    states,conditions:native(data,'formConditions')}
  if(item.major){
    const [self,count,play]=one(data,'nation_major',3)
    const supporters=sorted(data,'supporter')
    value.isCandidate=bit(self)
    value.canLaunchUnificationPlay=bit(play)
    value.candidates=sorted(data,'nominee').map(([country,backing,allowed,n,lead])=>{
      check(country)
      const knownSupporters=supporters.filter(r=>r[1]===country).map(r=>r[0])
      return {country,supported:bit(backing),canToggle:bit(allowed),canLaunchLeadershipPlay:bit(lead),
        supporterCount:nat(n),knownSupporters,complete:knownSupporters.length===+n}
    })
    check(value.candidates.length===nat(count)&&new Set(value.candidates.map(x=>x.country)).size===+count,
      '统一候选人回执缺失或重复')
  }
  return stamp(value)
}
export async function national(op,args,{read,once,countries={}}){
  const input=args.filter(x=>x!=null),[id,a,b,c,d]=input
  const list=async k=>options(await read(k),k)
  const lists={nationalDecisions:'national_list',campaigns:'campaigns',nations:'nation_list'}
  if(Object.hasOwn(lists,op)){
    check(!input.length,'列表命令不接收参数')
    return list(lists[op])
  }
  const move=op==='movement',decision=op==='decision'
  const kind=move?'campaigns':decision?'national_list':'nation_list'
  const usage={movement:[1,4],decision:[1,3],nation:[1],formNation:[3],unifySupport:[5]}
  check(usage[op]?.includes(input.length),'请先查询对应列表，详情只传序号，写入须附签名和 confirm')
  const table=await list(kind),item=choose(table.items,id),{date}=table
  const target=fields(item)
  if(move){
    const data=await read('campaign_detail',target)
    const [day,authority]=one(data,'campaign_detail',2)
    check(date===day&&number(authority)===table.authorityNet)
    const value=stamp({...item,date,authorityNet:table.authorityNet,
      ...Object.fromEntries(['bolsterCost','suppressCost','bolsterEffect','suppressEffect','bolsterReason','suppressReason'].map(k=>[k,native(data,k)]))})
    if(input.length===1)return value
    confirm(value,b,c)
    check(['bolster','suppress','stop'].includes(a),'操作为 bolster、suppress 或 stop')
    const desired=a==='stop'?'neutral':a
    if(item.mode===desired)return {name:item.name,changed:false,mode:desired}
    check(item.mode==='neutral'||a==='stop','请先停止现有干预，再重新预览')
    const action=a==='stop'?item.mode:a
    check(action==='bolster'?item.canToggleBolster:item.canToggleSuppress,'原版当前不允许该动作')
    await once(action+(a==='stop'?'_off':'_on'),target)
    const after=await list(kind),result=choose(after.items,item.name)
    check(after.date===date&&result.mode===desired,'操作后的政治运动状态未确认，勿重发')
    return {name:item.name,date,changed:true,confirmed:true,mode:desired,authorityNet:after.authorityNet,
      authorityDelta:+(after.authorityNet-table.authorityNet).toFixed(5)}
  }
  const data=await read(decision?'national_detail':'nation_detail',target)
  let value
  if(decision){
    const [day,enabled]=one(data,'national_detail',2)
    check(day===date&&bit(enabled)===item.canTake)
    value=stamp({...item,date,description:native(data,'description'),tooltip:native(data,'effects')})
  }else{
    const tags=Object.keys(countries).filter(tag=>countries[tag].name===item.name)
    value=formation(data,{...item,expectedTag:tags.length===1?tags[0]:null},date)
  }
  if(input.length===1)return value
  if(op==='unifySupport'){
    confirm(value,c,d)
    const nominee=value.candidates?.find(x=>x.country===a)
    check(nominee&&!value.isCandidate&&['on','off'].includes(b),'请指定有效统一候选国及 on 或 off')
    if(nominee.supported===(b==='on'))return {name:item.name,country:a,changed:false,supported:nominee.supported}
    check(nominee.canToggle,'当前无法切换统一支持')
    check(b==='off'||!value.candidates.some(x=>x.supported),'请先明确撤回原候选人的支持')
    await once('unify_'+b,{...target,peer:a})
    const updated=await list(kind),fresh=choose(updated.items,item.name)
    check(updated.date===date,'支持后日期变化，请核实，勿重发')
    const after=formation(await read('nation_detail',fields(fresh)),fresh,date)
    check(after.candidates?.find(x=>x.country===a)?.supported===(b==='on'),'统一支持未确认，勿重发')
    return {name:item.name,country:a,date,changed:true,confirmed:true,supported:b==='on'}
  }
  confirm(value,a,b)
  check(decision?value.canTake:value.canForm,'原版当前不允许执行')
  check(decision?value.tooltip:value.conditions!==null,'原版提示缺失，不执行，请在游戏中核实影响')
  const result=await read(decision?'national_take':'nation_form',target)
  check(result.length===1&&result[0][0]==='once'&&result[0][1]===COUNTRY)
  const player=result.player
  const receipt={name:item.name,date,attempted:true,confirmed:false,previousCountry:COUNTRY,country:player?.country??null}
  if(!player?.paused||!player.country||player.date!==date)return {...receipt,warning:'未核实暂停、日期和当前国家，先查 probe，勿重发'}
  if(player.country!==COUNTRY)return {...receipt,tagChanged:true,confirmed:!decision&&player.country===value.expectedTag,
    next:'将 VIC3_COUNTRY 更新为 '+player.country+' 后重新执行 probe，勿沿用旧计划'}
  try{
    const after=await list(kind)
    const remaining=after.items.find(x=>x.name===item.name)
    const consumed=after.date===date&&(!remaining||!(decision?remaining.canTake:remaining.canForm))
    return {...receipt,confirmed:decision&&consumed,stillListed:!!remaining,
      ...decision&&consumed?{}:{warning:'未能从状态变化确认结果，核对事件和当前国家，勿重发'}}
  }catch{return {...receipt,warning:'操作后列表无法复核，请查 probe 和 inbox，勿重发'}}
}
