import {COUNTRY} from './country.mjs'
import {influence,numeric} from './diplomacy.mjs'
import {cleanText} from './event-tooltip.mjs'

export const actionNames={
  increase_relations:'改善关系', damage_relations:'破坏关系', rivalry:'宣布宿敌', embargo:'禁运',
  expel_diplomats:'驱逐外交官', redeem_obligation:'兑现义务', fund_lobbies:'资助游说团',
  join_power_bloc:'加入势力集团', invite_to_power_bloc:'邀请加入势力集团',
  da_increase_autonomy_of_self:'要求提高本国自治', da_decrease_autonomy:'降低附庸自治',
  da_increase_autonomy_of_subject:'提高附庸自治', da_request_knowledge_sharing:'请求知识共享',
  da_knowledge_sharing:'知识共享', request_market_control:'请求市场控制权',
  da_subject_request_investment_rights:'请求投资权', da_overlord_grant_investment_rights:'授予投资权'
}
export const foreignOps=['influence','countries','subjects','interests','country','actions','action','damage','stop_damaging']
const check=(ok,msg='外交回执缺失或不完整')=>{if(!ok)throw Error(msg)}
const all=(rows,k)=>rows.filter(r=>r[0]===k)
function one(rows,k,n){
  const group=all(rows,k)
  check(group.length===1&&group[0].length===n+1,'外交回执不完整 '+k)
  return group[0].slice(1)
}
const bool=x=>{check(x==='0'||x==='1');return x==='1'}
function name(s){check(typeof s==='string');const v=cleanText(s);check(v&&v!=='?');return v}
function profile(row){
  const [tag,label,rank,prestige,gdp,population,battalions,ships]=row
  check(row.length===8&&/^[A-Z0-9_]+$/.test(tag))
  return {tag,name:name(label),rank:numeric(rank),prestige:numeric(prestige),gdp:numeric(gdp),
    population:numeric(population),battalions:numeric(battalions),ships:numeric(ships)}
}
export function directory(rows,op,limit=12,offset=0){
  check(/^\d+$/.test(String(limit))&&/^\d+$/.test(String(offset))&&Number.isInteger(+limit)&&+limit>=1&&+limit<=50&&Number.isInteger(+offset)&&+offset>=0,'用法 countries 或 subjects [1..50] [偏移量]')
  check(one(rows,op,1)[0]===COUNTRY&&one(rows,'world_begin',1)[0]===COUNTRY)
  const items=all(rows,'nation').map(([, ...r])=>{
    const width=op==='countries'?8:11
    const objectId=r.length===width+1?r.pop():undefined
    check(r.length===width&&(objectId===undefined||/^\d+$/.test(objectId)))
    const entry=profile(r.slice(0,8))
    if(objectId)entry.objectId=objectId
    if(op==='countries')return entry
    return {...entry,subjectType:name(r[8]),libertyDesire:numeric(r[9]),weeklyChange:numeric(r[10])}
  })
  const counts=new Map()
  for(const item of items)counts.set(item.tag,(counts.get(item.tag)??0)+1)
  for(const item of items)if(counts.get(item.tag)>1)item.ambiguousTag=true
  check(items.every(p=>!!p.objectId===!!items[0].objectId)&&new Set(items.map(p=>p.objectId??p.tag)).size===items.length&&(op!=='countries'||items.some(p=>p.tag===COUNTRY)))
  items.sort((a,b)=>(a.rank>0?a.rank:Infinity)-(b.rank>0?b.rank:Infinity)||b.gdp-a.gdp||a.tag.localeCompare(b.tag))
  return {total:items.length,offset:+offset,items:items.slice(+offset,+offset+ +limit)}
}
export function interests(rows){
  const [total]=one(rows,'interests',1)
  const items=all(rows,'interest').map(([,region,pos,active])=>({region:name(region),pos:numeric(pos),active:bool(active)})).sort((a,b)=>a.pos-b.pos)
  check(items.length===numeric(total)&&items.every((x,i)=>x.pos===i),'利益地区列表不完整')
  const result={total:items.length,active:items.filter(x=>x.active).map(x=>x.region),inactive:items.filter(x=>!x.active).map(x=>x.region)}
  const tiers=all(rows,'interest_tier').sort((a,b)=>a[2]-b[2])
  if(tiers.length){
    check(tiers.length===items.length&&tiers.every((r,i)=>r.length===3&&numeric(r[2])===i),'利益等级列表不完整')
    result.tiers=tiers.map((r,i)=>[items[i].region,name(r[1])])
  }
  return result
}
function textField(rows,id,field){
  const {token,raw}=rows
  if(!/^r[0-9a-f]+$/.test(token)||!raw)return
  const parts=raw.split('VLEA;'+token+';'+COUNTRY+';'+id+';'+field+';vleBegin')
  if(parts.length!==2)return
  const end=parts[1].indexOf('vleEnd;'+token+';END')
  if(end<0||/VLE\w;|VLE-FLUSH/.test(parts[1].slice(0,end)))return
  return cleanText(parts[1].slice(0,end))||undefined
}
export function inspectActions(rows,peer,only){
  const ids=only?[only]:Object.keys(actionNames)
  const missing=[],items=[]
  for(const id of ids){
    const k='da_check_'+id
    if(!all(rows,k).length){missing.push(id);continue}
    const [target,a,v,r,cost]=one(rows,k,5)
    check(target===peer,'行动对象不符')
    const active=bool(a),valid=bool(v),requiresApproval=bool(r)
    const item={id,name:actionNames[id],active,valid,requiresApproval,maintenance:numeric(cost)}
    if(requiresApproval&&!active&&valid){
      const key='da_ai_'+id
      if(all(rows,key).length){
        const [yes,maybe]=one(rows,key,2).map(bool)
        item.acceptanceNoObligation=yes?'yes':maybe?'maybe':'no'
      }else item.acceptanceNoObligation='unknown'
    }
    if(only){
      item.commandDesc=textField(rows,id,'command')
      item.effects=textField(rows,id,'effects')
      item.acceptanceDetails=textField(rows,id,'approval')
      if(!valid&&!item.commandDesc)item.warning='未取得原生限制说明，原因未知'
    }
    items.push(item)
  }
  check(items.length,'未取得对应行动，请核对目标和模组版本')
  if(only)return {peer,...items[0]}
  const usable=items.filter(x=>x.valid||x.active)
  return {peer,items:usable,blocked:items.filter(x=>!x.valid&&!x.active).map(x=>x.id),...missing.length?{missing}:{}}
}
export async function foreignCommand(op,[a,b],{read,get,resolve,act}){
  if(op==='influence')return influence(await read(op))
  if(op==='countries'||op==='subjects')return directory(await read(op),op,a,b)
  if(op==='interests')return interests(await read(op))
  const {id:peer}=resolve('country',a)
  check(/^[A-Z][A-Z0-9]{2}$/.test(peer)&&peer!==COUNTRY,'请选择其他国家')
  if(op==='action')check(Object.hasOwn(actionNames,b),'支持的行动 '+Object.keys(actionNames).join(' '))
  check((await get('peer',{peer}))[0]===peer,'外交目标不符')
  if(op==='country'){
    const rows=await read(op,{peer}),p=profile(one(rows,'country',8))
    check(p.tag===peer,'国家回执不符')
    if(!all(rows,'stance').length)return {...p,attitudeToUs:null,warning:'未取得态度与关系回执'}
    const [tag,attitude,relations]=one(rows,'stance',3)
    check(tag===peer)
    return {...p,attitudeToUs:name(attitude),relations:numeric(relations)}
  }
  const query=async id=>inspectActions(await read('actions',{peer,kind:id??'all'}),peer,id)
  if(op==='actions'||op==='action')return query(op==='action'?b:undefined)
  check(op==='damage'||op==='stop_damaging')
  check(b==null,'破坏关系只接受一个目标国家')
  const goal=op==='damage',before=await query('damage_relations')
  if(before.active===goal)return {peer,changed:false,damaging:goal}
  check(before.valid,before.commandDesc||'游戏不允许切换破坏关系')
  await act(op,{peer})
  const after=await query('damage_relations')
  check(after.active===goal,'破坏关系状态未确认，核对 relations，勿重复执行')
  return {peer,changed:true,damaging:goal}
}
