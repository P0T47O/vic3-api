import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {numeric} from './diplomacy.mjs'
import {cleanText} from './event-tooltip.mjs'

// These actions use the ordinary native diplomatic command without extra inputs.
export const interactions={
  redeem_obligation:{approval:false,role:'bilateral',redeem:true},
  fund_lobbies:{approval:false,role:'bilateral',pact:true},
  join_power_bloc:{approval:true,role:'bloc'},
  invite_to_power_bloc:{approval:true,role:'bloc'},
  da_increase_autonomy_of_self:{approval:true,role:'subject'},
  da_increase_autonomy_of_subject:{approval:false,role:'overlord',autonomy:true},
  da_decrease_autonomy:{approval:false,role:'overlord',autonomy:true},
  da_request_knowledge_sharing:{approval:true,role:'subject'},
  da_knowledge_sharing:{approval:false,role:'overlord',pact:true},
  da_subject_request_investment_rights:{approval:true,role:'subject'},
  da_overlord_grant_investment_rights:{approval:false,role:'overlord',pact:true},
  request_market_control:{approval:true,role:'market'}
}
function check(ok,message='外交互动回执不完整，停止操作'){
  if(!ok)throw Error(message)
}
function one(rows,key,n){
  const found=rows.filter(r=>r[0]===key)
  check(found.length===1&&found[0].length===n+1)
  return found[0].slice(1)
}
const bit=x=>{check(x==='0'||x==='1');return x==='1'}
const tag=x=>{check(/^[A-Z0-9_]+$/.test(x));return x}
export function powerBloc(rows,country){
  const [who,present]=one(rows,'bloc_status',2)
  check(who===country,'国家集团查询对象错误')
  if(!bit(present)){
    check(rows.length===1)
    return {country,bloc:null}
  }
  const [owner,title,identity,leader,cohesion,count,mandates,total]=one(rows,'bloc_info',8)
  const principles=rows.filter(r=>r[0]==='bloc_principle').sort((a,b)=>a[2]-b[2]).map((r,i)=>{
    check(r.length===3&&r[1]&&r[2]===String(i),'国家集团原则回执不完整')
    return cleanText(r[1])
  })
  check(/^\d+$/.test(mandates)&&/^\d+$/.test(total)&&principles.length===+total)
  check(owner===country&&title&&identity&&/^\d+$/.test(count))
  const members=rows.filter(r=>r[0]==='bloc_member').map(r=>{
    check(r.length===3&&r[2])
    return {tag:tag(r[1]),name:cleanText(r[2])}
  })
  check(members.length===+count&&rows.length===2+members.length+principles.length&&new Set(members.map(x=>x.tag)).size===members.length,'集团成员回执重复或缺失')
  check(country===leader||members.some(x=>x.tag===country),'未找到查询国的成员记录')
  return {country,bloc:{name:cleanText(title),identity:cleanText(identity),leader:tag(leader),
    cohesion:numeric(cohesion),mandates:+mandates,principles,members}}
}
export async function interact(peer,key,stamp,{read,once,inspectActions}){
  check(typeof key==='string','请指定外交行动键')
  const stop=key.startsWith('stop_'),id=stop?key.slice(5):key
  check(Object.hasOwn(interactions,id)&&(!stop||interactions[id].pact),'不支持此操作，请查阅 interact 命令')
  check(stamp==null||typeof stamp==='string'&&/^[0-9a-f]{16}$/.test(stamp),'请先省略校验码查看预览')
  const spec=interactions[id]
  async function inspect(){
    const rows=await read('actions',{peer,kind:id})
    const action=inspectActions(rows,peer,id)
    const [tag,date,subject,overlord]=one(rows,'interaction_'+id,4)
    check(tag===peer&&date&&!(bit(subject)&&bit(overlord)))
    const role=bit(subject)?'subject':bit(overlord)?'overlord':'other'
    const result={...action,date,role}
    if(spec.redeem){
      const [debtor,owed]=one(rows,'obligation_owed',2)
      check(debtor===peer,'义务对象不符')
      result.owedToUs=bit(owed)
    }
    if(role===spec.role){
      const [who,type,desire]=one(rows,'subject_'+id,3)
      check(who===(role==='subject'?COUNTRY:peer)&&type)
      result.subject={country:who,type:cleanText(type),libertyDesire:numeric(desire)}
    }
    return result
  }
  const before=await inspect()
  const result={...before,request:key}
  if(spec.redeem&&!before.owedToUs)return {...result,changed:false,warning:'目标未欠我方义务'}
  const eligible=['market','bloc','bilateral'].includes(spec.role)||before.role===spec.role
  if(!eligible)return {...result,changed:false,effects:undefined,warning:spec.role==='overlord'?
    '目标不是我方附庸，不预估该附庸操作效果':'我方不是目标的附庸，不预估该附庸操作效果'}
  if(spec.pact&&before.active===!stop)return {...result,changed:false}
  if(before.valid&&before.commandDesc&&!before.incompleteEffects&&before.requiresApproval===spec.approval&&before.active===stop)
    result.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,result])).digest('hex').slice(0,16)
  if(stamp==null)return result
  check(stamp===result.stamp,'行动不可用、原版说明缺失或预览已变化，请重新核对')
  try{
    await once('interaction_send',{peer,kind:key})
    if(spec.approval)return {peer,request:key,status:'attempted',attempted:true,confirmed:false,
      warning:'仅确认触发提交，请查看游戏通知和后续状态，勿重复发送'}
    const after=await inspect()
    check(after.date===before.date,'日期已变化')
    if(spec.redeem)check(!after.owedToUs,'未确认目标所欠义务已消耗')
    else if(spec.pact)check(after.role===before.role&&after.active===!stop,'外交协定状态未确认')
    else check(after.role==='overlord'&&after.subject.type!==before.subject.type,'未确认附庸类型变化')
    return {...after,request:key,previousSubject:before.subject,confirmed:true,changed:true}
  }catch(e){throw Error('外交互动结果未确认，先复查游戏状态，勿重复提交。'+e.message)}
}
