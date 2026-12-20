import {COUNTRY} from './country.mjs'
import {influence,numeric} from './diplomacy.mjs'
import {cleanText,grabFlagBlock} from './event-tooltip.mjs'
import {createHash} from 'node:crypto'
import {interact,powerBloc} from './interactions.mjs'

export const actionNames={
  increase_relations:'改善关系', damage_relations:'破坏关系', rivalry:'宣布宿敌', embargo:'禁运',
  expel_diplomats:'驱逐外交官', redeem_obligation:'兑现义务', fund_lobbies:'资助游说团',
  join_power_bloc:'加入势力集团', invite_to_power_bloc:'邀请加入势力集团',
  da_increase_autonomy_of_self:'要求提高本国自治', da_decrease_autonomy:'降低附庸自治',
  da_increase_autonomy_of_subject:'提高附庸自治', da_request_knowledge_sharing:'请求知识共享',
  da_knowledge_sharing:'知识共享', request_market_control:'请求市场控制权',
  da_subject_request_investment_rights:'请求投资权', da_overlord_grant_investment_rights:'授予投资权'
}
export const foreignOps=['powerBloc','interact','influence','countries','subjects','interests','involvement','projection','country','actions','action','damage','stop_damaging','embargo','rivalry','expelDiplomats']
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
  const scores=all(rows,'interest_involvement').sort((a,b)=>a[1]-b[1])
  if(scores.length||!items.length){
    check(scores.length===items.length,'地区参与度列表不完整')
    result.involvement=scores.map((r,i)=>{
      check(r.length===6&&numeric(r[1])===i,'地区参与度位置不符')
      const [current,target,upper,maximum]=r.slice(2).map(numeric)
      check(current>=0&&target>=0&&upper>0&&upper<=maximum&&current<=upper,'地区参与度或等级上限异常')
      const nextThreshold=upper===maximum?null:upper
      return {region:items[i].region,tier:result.tiers?.[i][1]??null,current,target,
        trend:target>current?'rising':target<current?'falling':'stable',nextThreshold,
        gap:nextThreshold===null?null:+(upper-current).toFixed(5),
        targetGap:nextThreshold===null?null:+Math.max(0,upper-target).toFixed(5)}
    })
  }else result.involvement=null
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
      if(id.includes('autonomy')&&item.effects&&/(?:成为一个|自治权(?:提高至|降低到))\s*(?:\n|$)/.test(item.effects)){
        item.effects=item.effects.replace(/(成为一个|自治权(?:提高至|降低到))(?=[ \t]*(?:\n|$))/g,'$1【目标附庸类型未知】')
        item.incompleteEffects=true
      }
      if(!valid&&id==='invite_to_power_bloc'&&all(rows,'invite_bloc_status').length){
        const [member,leader]=one(rows,'invite_bloc_status',2).map(bool)
        if(!leader){
          item.commandDesc=member?'我方不是国家集团领袖，不能邀请其他国家':'我方尚未加入国家集团，无法以领袖身份邀请其他国家'
          item.descriptionSource='blocStatus'
        }
      }
      if(valid&&!item.commandDesc&&item.effects&&!item.incompleteEffects&&
        item.effects.replace(/^(?:效果|如果接受|如果拒绝)[：:]\s*/gm,'').trim()){
        item.commandDesc=item.effects
        item.descriptionSource='effects'
      }
      if(!valid&&!item.commandDesc)item.warning='未取得原生限制说明，原因未知'
    }
    items.push(item)
  }
  check(items.length,'未取得对应行动，请核对目标和模组版本')
  if(only)return {peer,...items[0]}
  const usable=items.filter(x=>x.valid||x.active)
  return {peer,items:usable,blocked:items.filter(x=>!x.valid&&!x.active).map(x=>x.id),...missing.length?{missing}:{}}
}
export function projection(rows){
  const [count]=one(rows,'projection',1)
  const fleets=all(rows,'project_fleet'),regions=all(rows,'project_region')
  check(fleets.length===numeric(count)&&new Set(fleets.map(r=>r[1])).size===fleets.length,'舰队列表不完整')
  check(rows.length===1+fleets.length+regions.length&&regions.every(r=>fleets.some(f=>f[1]===r[1])),'舰队与地区不匹配')
  return fleets.map(row=>{
    const [,id,title,mission,active,power,total]=row
    check(row.length===7&&/^\d+$/.test(id)&&numeric(power)>=0)
    const coverage=regions.filter(r=>r[1]===id).map(r=>{
      check(r.length===6)
      const [contribution,withoutFleet,withFleet]=r.slice(3).map(numeric)
      check([contribution,withoutFleet,withFleet].every(v=>v>=0))
      return {region:name(r[2]),contribution,withoutFleet,withFleet,net:+(withFleet-withoutFleet).toFixed(5)}
    })
    check(coverage.length===numeric(total)&&new Set(coverage.map(x=>x.region)).size===coverage.length,'投射地区缺失或重名')
    return {id,name:name(title),onMission:bool(mission),generating:bool(active),power:numeric(power),coverage}
  })
}
// Keep the native text authoritative. Missing or rounded lines cannot be
// reconstructed by subtracting other sources from the target.
export function involvementSources(text){
  const result={},seen=new Set()
  for(const line of (text??'').split('\n')){
    const m=line.trim().match(/^(?:[•·\-]\s*)?(军队|陆军|陆军部队|舰队|海军|[^：:]*所有权和宣称|[^：:]*(?:GDP|国内生产总值)|[^：:]*(?:国家|势力)集团成员身份)[：:]\s*([+\-−]?\d[\d,]*(?:\.\d+)?)(?:（上限为\s*(\d[\d,]*(?:\.\d+)?)）)?\s*$/u)
    if(!m)continue
    const key=/舰队|海军/.test(m[1])?'fleets':/军队|陆军/.test(m[1])?'armies':
      m[1].includes('宣称')?'ownershipAndClaims':m[1].includes('成员身份')?'diplomacy':'gdp'
    if(seen.has(key)){delete result[key];continue}
    seen.add(key)
    result[key]={value:numeric(m[2]),cap:m[3]?numeric(m[3]):null}
  }
  return result
}
async function analyzeRegion(region,threshold,read){
  check(typeof region==='string'&&region.trim(),'请从 interests 选择完整地区名')
  check(threshold==null||/^[1-9]\d{0,4}$/.test(String(threshold))&&+threshold<=10000,'目标参与度应为 1 到 10000 的整数')
  const rows=await read('interests',{kind:'involvement',region})
  const matches=interests(rows).involvement?.filter(x=>x.region===region)
  check(matches?.length===1,'地区不存在、重名或参与度数据缺失，请查 interests')
  const current=matches[0],goal=threshold==null?current.nextThreshold:+threshold
  const sources=grabFlagBlock(rows.raw??'','VLEI',rows.token,COUNTRY)
  const [area,growth]=one(rows,'interest_source',2)
  check(name(area)===region,'参与度来源地区不符')
  const fleets=projection(await read('projection'))
  const supporting=fleets.filter(x=>x.onMission&&x.generating).flatMap(f=>
    f.coverage.filter(x=>x.region===region).map(x=>({id:f.id,name:f.name,...x,
      neededForGoal:goal==null?null:x.withFleet>=goal&&x.withoutFleet<goal})))
  const assessment=goal==null?'highest':current.current>=goal?
    (current.target>=goal?'reached':'atRisk'):current.target>=goal?'growing':'shortfall'
  const source=sources.length===1&&sources[0]||null
  return {...current,growth:numeric(growth),goal,assessment,
    additionalTarget:goal==null?null:+Math.max(0,goal-current.target).toFixed(5),
    sources:source,breakdown:involvementSources(source),supporting}
}
async function unilateral(op,peer,mode,stamp,read,once){
  const expel=op==='expelDiplomats',id=expel?'expel_diplomats':op
  check(expel||['on','off'].includes(mode),'请指定 on 或 off，省略校验码先预览')
  check(stamp==null||typeof stamp==='string'&&/^[0-9a-f]{16}$/.test(stamp),'校验码格式错误，请重新预览')
  const goal=expel||mode==='on'
  async function inspect(){
    const rows=await read('actions',{peer,kind:id})
    const action=inspectActions(rows,peer,id)
    const separate=expel&&all(rows,'expulsion').length>0
    const [tag,date,relations,legacy]=one(rows,'da_context_'+id,expel&&!separate?4:3)
    check(tag===peer&&date,'外交上下文不匹配')
    const [markerPeer,expelled]=separate?one(rows,'expulsion',2):[peer,legacy]
    check(markerPeer===peer,'驱逐标记与目标不符')
    return {...action,date,relations:numeric(relations),...expel?{expelled:bool(expelled)}:{}}
  }
  const before=await inspect()
  const preview={...before,request:expel?'expel':mode}
  const state=x=>expel?x.expelled:x.active
  if(state(before)===goal)return {...preview,changed:false}
  if(before.valid&&!before.requiresApproval&&before.commandDesc)
    preview.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,preview])).digest('hex').slice(0,16)
  if(stamp==null)return preview
  check(preview.stamp===stamp,'外交行动不可用、说明缺失或预览已变化，请重新查询')
  try{
    await once(expel?id:id+'_'+mode,{peer})
    const after=await inspect()
    check(after.date===before.date&&state(after)===goal,'外交状态未按预期变化')
    return {...after,changed:true,confirmed:true,previousRelations:before.relations}
  }catch(e){throw Error('结果未确认，请省略校验码复查，勿重复提交。'+e.message)}
}
export async function foreignCommand(op,[a,b,c],{read,get,resolve,act,once}){
  if(op==='powerBloc'){
    check(b==null,'用法 powerBloc [国家]')
    const country=a==null?COUNTRY:resolve('country',a).id
    const home=country===COUNTRY
    if(!home)check((await get('peer',{peer:country}))[0]===country,'国家集团查询目标不符')
    const rows=await read('power_bloc',home?{kind:'home'}:{kind:'peer',peer:country})
    const suffix=home?'_home':'_peer'
    check(rows.every(r=>r[0].endsWith(suffix)),'国家集团回执对象不符')
    return powerBloc(rows.map(([key,...data])=>[key.slice(0,-suffix.length),...data]),country)
  }
  if(op==='involvement')return analyzeRegion(a,b,read)
  if(op==='projection'){
    check(b==null&&(a==null||/^\d+$/.test(String(a))),'用法 projection [舰队ID]')
    const fleets=projection(await read(op))
    if(a==null)return fleets
    const fleet=fleets.find(x=>x.id===String(a))
    check(fleet,'未找到舰队')
    return fleet
  }
  if(op==='influence')return influence(await read(op))
  if(op==='countries'||op==='subjects')return directory(await read(op),op,a,b)
  if(op==='interests')return interests(await read(op))
  const {id:peer}=resolve('country',a)
  check(/^[A-Z][A-Z0-9]{2}$/.test(peer)&&peer!==COUNTRY,'请选择其他国家')
  if(op==='action')check(Object.hasOwn(actionNames,b),'支持的行动 '+Object.keys(actionNames).join(' '))
  check((await get('peer',{peer}))[0]===peer,'外交目标不符')
  if(op==='interact')return interact(peer,b,c,{read,once,inspectActions})
  if(op==='expelDiplomats')return unilateral(op,peer,null,b,read,once)
  if(op==='embargo'||op==='rivalry')return unilateral(op,peer,b,c,read,once)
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
