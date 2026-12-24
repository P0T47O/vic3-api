import {createHash} from 'node:crypto'
import {reason} from './decisions.mjs'
import {monthLengths} from './turn-calendar.mjs'
import {dateKey} from './history.mjs'
import {guard} from './analysis.mjs'
import {eventOutput} from './event-output.mjs'
import {canDeferWindow} from './events.mjs'

export const defaults={planningMonths:3,eventPolicy:'immediate',eventSafetyDays:3,maxPendingEvents:8,mergeDays:15}
export function settings(input){
  guard(input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).every(k=>Object.hasOwn(defaults,k)),'规划配置含未知项')
  const c={...defaults,...input}
  guard(['batch','immediate'].includes(c.eventPolicy),'eventPolicy 仅支持 batch 或 immediate')
  for(const [k,min,max] of [['planningMonths',1,12],['eventSafetyDays',1,7],['maxPendingEvents',1,12],['mergeDays',0,15]])
    guard(Number.isInteger(c[k])&&c[k]>=min&&c[k]<=max,k+' 范围 '+min+' 到 '+max)
  return c
}
const month=d=>Math.floor(d/10000)*12+Math.floor(d/100)%100-1
const ordinal=d=>Math.floor(d/10000)*365+monthLengths.slice(0,month(d)%12).reduce((a,b)=>a+b,0)+d%100
function advance(d,n){
  let day=d%100
  for(let i=1;i<=n;i++)day=Math.min(day,monthLengths[(month(d)+i)%12])
  const m=month(d)+n
  return Math.floor(m/12)*10000+(m%12+1)*100+day
}
export function calendar(date,config,due){
  const day=dateKey(date)
  due??=advance(day,config.planningMonths)
  const remaining=Math.max(0,ordinal(due)-ordinal(day))
  const months=Math.max(0,month(due)-month(day)+(month(day)===month(due)&&day<due?1:0))
  let next=due
  do{next=advance(next,config.planningMonths)}while(next<=day)
  return {due,remaining,months,next}
}
export function blocker(events,c){
  if(c.eventPolicy!=='batch')return '即时上报'
  if(events.length>=c.maxPendingEvents)return '积压上限'
  if(new Set(events.map(e=>e.id)).size!==events.length)return '同名窗口'
  for(const e of events){
    if(!e.id||!e.date||!e.count||e.manual||!Number.isInteger(e.daysLeft))return '窗口或期限未知'
    if(!e.canResume)return '游戏不允许恢复'
    if(e.daysLeft<=c.eventSafetyDays)return '即将到期'
    if(/revolut|civil_war|coup|diplomat|annex|secession|petition|^vle_(turn|check)|^war_/i.test(e.id))return '紧急事件'
    if(!canDeferWindow(e.id))return '动态或未知事件，立即处理'
  }
}
export function urgent(report){
  if(!report?.count||report.options?.length!==report.count||!report.options.some(o=>o.enabled))return true
  if(report.options.some(o=>o.enabled&&!o.tooltip&&(o.manual||o.uncertain||!o.effects?.length)))return true
  return /add_amendment|remove_amendment|tooltipAmendments|kill_population|kill_character|start_war|annex_country|start_diplomatic_play|civil_war|revolution|secession|coup|死亡|吞并|政变|内战|分离运动|外交博弈|革命/i.test(JSON.stringify(report))
}
export const stamp=(date,report)=>createHash('sha256').update(JSON.stringify([date,report])).digest('hex').slice(0,16)
export async function details(events,read){
  const list=[]
  for(const e of events){
    if(!e.id||events.filter(x=>x.id===e.id).length!==1)continue
    try{
      const raw=await read(e.id)
      if(raw?.id===e.id&&raw.count===e.count&&raw.count)
        list.push({...eventOutput(raw),stamp:stamp(e.date,raw)})
    }catch{} // Keep the inbox entry. A missing detail never authorizes selection.
  }
  return list
}
export async function resolveBatch(items,inspect,execute){
  guard(Array.isArray(items)&&items.length>0&&items.length<=12,'提交 1 至 12 个 [事件ID,序号,stamp]')
  const ids=new Set()
  for(const item of items){
    guard(Array.isArray(item)&&[3,4].includes(item.length)&&typeof item[0]==='string'&&!ids.has(item[0])&&
      Number.isInteger(item[1])&&item[1]>0&&item[1]<=12&&typeof item[2]==='string'&&/^[a-f0-9]{16}$/.test(item[2]),'批量选择格式无效或事件重复')
    if(item.length===4)reason(item[3])
    ids.add(item[0])
  }
  const completed=[]
  let state=await inspect()
  const key=events=>events.map(e=>JSON.stringify([e.id,e.count,e.date,e.daysLeft])).sort().join('|')
  async function verify([id,index,expected]){
    const matches=state.events.filter(e=>e.id===id)
    guard(matches.length===1&&!state.events.some(e=>!e.id||e.manual),'窗口缺失、重名或未识别')
    const [e]=matches,raw=await execute('options',id)
    guard(raw.id===id&&raw.count===e.count&&raw.options?.[index-1]?.enabled&&stamp(e.date,raw)===expected,'事件或选项已变化')
    return raw
  }
  try{
    for(const item of items)await verify(item)
    for(const item of items){
      const [id,index]=item,raw=await verify(item)
      const result=await execute('select',id,index,raw.count,JSON.stringify(raw.wireOptions??raw.options),...(item.length===4?['--why',item[3]]:[]))
      guard(result.closed&&!result.warning,'选择回执不完整，请核对，勿重试')
      completed.push([id,index])
      const expected=key(state.events.filter(e=>e.id!==id))
      state=await inspect()
      guard(key(state.events)===expected,'弹窗列表已变化')
    }
  }catch(e){
    return {status:'interrupted',completed,warning:e.message,next:'inbox'}
  }
  return {status:'resolved',completed,inbox:state.events,pendingTurn:state.pendingTurn}
}
