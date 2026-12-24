import {agitatorCommand,invitations} from './agitators.mjs'
import {nationalReport} from './national-notices.mjs'
import {reformNotice} from './reform-window.mjs'
import {guard,decode,decodePolitics,flows,economy,industry,opportunities,politics,alerts} from './analysis.mjs'
import {resolve} from './ops.mjs'
import {eventTitle} from './events.mjs'
import {splitWhy} from './decisions.mjs'
import {withHistory} from './history.mjs'
import {diplomaticRisks} from './diplomacy.mjs'
import {stewardOps,stewardPlan} from './govern.mjs'
export const plannerOps=[...stewardOps,'agitators','invite','economy','industry','opportunities','politics','alerts','history','report','auto','inbox','batch','flows']
const bounded=(n,max,def)=>{
  const v=Number(n??def)
  guard(Number.isInteger(v)&&v>=1&&v<=max,'数量范围 1 到 '+max)
  return v
}
export function inbox(rows){
  guard(rows.filter(([op])=>op==='inbox').length===1,'未确认待处理事件列表')
  const found=rows.filter(([op])=>op==='popup').map(([,id,count,date,daysLeft,canResume])=>({id,date,count,title:eventTitle(id),...daysLeft!=null?{daysLeft,canResume}:{}}))
  const windows=rows.filter(([op])=>op==='window').length
  if(windows>found.length)found.push({manual:true,unknown:windows-found.length})
  return found
}
export async function autoRun(limit,{scan,step,pending,mode='normal',getEarlier,journalWarnings=()=>[],evaluate}){
  guard(['normal','core','strict'].includes(mode),'预警模式为 normal、core 或 strict')
  let transient=new Set()
  const events=await pending()
  if(events.length)return {status:'event',completed:0,events}
  const first=await scan()
  const actionable=xs=>new Map(xs.filter(x=>!x.noticeOnly).map(x=>[x.type,x]))
  let earlier,previous=first,known=actionable(alerts(first,null,mode))
  let initial=alerts(first).filter(x=>x.urgent).concat(journalWarnings())
  if(evaluate)initial=evaluate(first,initial,true)
  if(initial.length)return {status:'attention',completed:0,date:first.date,alerts:initial}
  function result(status,completed,s,extra={}){
    return {status,completed,from:first.date,date:s.date,
      gdpChange:s.stats.gdp-first.stats.gdp,reserveChange:s.stats.reserves-first.stats.reserves,
      weekly:s.budget?.weekly,government:s.finance.government,...extra}
  }
  for(let i=1;i<=limit;i++){
    const turn=await step()
    if(turn.event){
      const ended=turn.turn?.status==='ended'
      return {status:'event',completed:i-1+Number(ended),from:first.date,date:turn.event.date,id:turn.event.id,title:turn.event.title,continueTurn:turn.pendingTurn??!ended}
    }
    if(turn.status!=='ended'||turn.stoppedAt||turn.from!==previous.date){
      return result('interrupted',i-1,previous,{turn})
    }
    const next=await scan()
    guard(next.date===turn.date&&next.country===previous.country,'回合终点与采集日期不一致')
    const all=alerts(next,previous,mode,earlier??getEarlier?.())
    for(const warning of journalWarnings()){
      if(!all.some(x=>x.type===warning.type&&x.value===warning.value))all.push(warning)
    }
    if(mode==='core'){
      const firstSeen=new Set()
      for(const a of all)if(a.type.startsWith('原料短缺 ')&&!known.has(a.type)&&!transient.has(a.type)){
        firstSeen.add(a.type)
        a.noticeOnly=true
      }
      transient=firstSeen
    }
    let changed=all.filter(a=>!a.noticeOnly&&(a.urgent||!known.has(a.type)||
      (a.exposure&&a.value>=known.get(a.type).value+10)))
    for(const a of turn.alerts??[])changed.push({type:'游戏提醒',value:a.event})
    if(evaluate)changed=evaluate(next,changed,false)
    if(changed.length)return result('attention',i,next,{alerts:changed})
    const open=await pending()
    if(open.length)return result('event',i,next,{events:open})
    earlier=previous
    previous=next
    known=actionable(all)
  }
  return result('limit',limit,previous)
}
const batchOps=['expand','downsize','top','bottom','drop','research','enqueue','dequeue','tax','wage','enact','withdraw',
  'consumption','tariff','subsidy','subsidize','decree','institution','journalClick','proposal','recruit','upgradeUnit','improve','stop_improving','switch']
export async function batch(input,pending,execute){
  const items=typeof input==='string'?JSON.parse(input):input
  guard(Array.isArray(items)&&items.length>0&&items.length<=12,'请提交 1 到 12 条动作')
  for(const item of items){
    guard(Array.isArray(item),'批次中含非法动作')
    const {args:row}=splitWhy(item)
    guard(batchOps.includes(row[0])&&row.length>=2&&row.length<=5&&
      row.every(v=>typeof v==='string'||Number.isFinite(v)),'批次中含未知动作或非法参数')
  }
  const done=[]
  for(const [op,...args] of items){
    try{
      const events=await pending()
      if(events.length)return {status:'event',completed:done,next:done.length+1,events}
      const result=await execute(op,...args)
      done.push({op,...result.changed!==undefined?{changed:result.changed}:{},...result.added?{added:result.added}:{}})
    }catch(e){return {status:'stopped',completed:done,failed:done.length+1,...e.details?{partial:e.details}:{},error:e.message}}
  }
  return {status:'completed',completed:done}
}
export async function plan(op,args,{send,execute,heldStep,history=withHistory,continuation=()=>'step continue',why}){
  const [a,b]=args
  if(['agitators','invite'].includes(op))return agitatorCommand(op,args,send)
  if(stewardOps.includes(op))return stewardPlan(op,args,{send,execute,heldStep,history,continuation,autoRun,inbox,why,readOptions:id=>execute('options',id)})
  const pending=async()=>{
    const rows=await send({command:'inbox'})
    const events=inbox(rows)
    if(!events.length&&op==='auto'&&rows.some(r=>r[0]==='inbox'&&r[2]==='1'))throw Error('上次回合尚未结束，请先执行 '+continuation())
    return events
  }
  const readFlows=async target=>flows(await send({command:'flows',...target}),target)
  if(op==='inbox')return pending()
  if(op==='history')return history(db=>db.list(bounded(a,60,8),b==null?undefined:bounded(b,999999,1)))
  if(op==='report')return history(db=>{
    const row=db.survey()
    guard(row,'缺少完整的经营快照，请先运行 economy')
    const {s,run,latestDate}=row
    const candidates=opportunities(s).slice(0,3).map(({region,name,revenueImpact,labor})=>({region,name,revenueImpact,labor}))
    const {weekly,pressure}=economy(s)
    return {cached:true,run,date:s.date,latestDate,...s.stats,literacyPct:s.literacyPct,weekly,pool:s.finance.investmentPool,government:s.finance.government,
      research:s.research,bill:s.enacting?.name??null,legitimacy:s.finance.legitimacy,pressure:pressure.slice(0,3),
      candidates,alerts:alerts(s).filter(a=>!a.noticeOnly).map(a=>a.type)}
  })
  if(op==='batch')return batch(a,pending,execute)
  if(op==='flows'){
    const kind=resolve('building',b).id
    let region
    try{region=resolve('state',a).name}catch{guard(typeof a==='string'&&/^[\p{L}· -]{1,60}$/u.test(a),'州名无效');region=a}
    return readFlows({kind,region})
  }
  const notices=invitations()
  const officeHistory=[]
  let prior,earlier,run,national
  async function scan(){
    const snapshot=decode(await send({command:'census'}))
    national=snapshot.national
    if(national?.offices)officeHistory.push({date:snapshot.date,offices:national.offices})
    const saved=history(db=>db.save(snapshot))
    if(op==='auto'){
      guard(run==null||run===saved.run,'存档已变化')
      notices.observe(snapshot,run==null?history(db=>db.memory(saved.run).inviteableKeys):undefined)
    }
    run=saved.run
    prior=saved.previous
    earlier=saved.earlier
    return snapshot
  }
  if(op==='auto'){
    const evaluate=(s,alerts)=>{
      const notice=reformNotice(s,{read:()=>history(db=>db.memory(run)),update:p=>history(db=>db.remember(run,p))})
      return notice?[...alerts,notice]:alerts
    }
    const result=await autoRun(bounded(a,24,3),{scan,pending,evaluate,mode:b,journalWarnings:()=>history(db=>db.journalWarnings(run,true)),getEarlier:()=>earlier,step:()=>execute('step','start',120)})
    if(['attention','limit'].includes(result.status)){
      const save=p=>history(db=>db.remember(run,p))
      Object.assign(result,notices.report(save),nationalReport(national,history(db=>db.memory(run).nationalBaseline),save,officeHistory))
    }
    return result
  }
  if(op==='politics'){
    const s=decodePolitics(await send({command:'politics_scan'}))
    const bill=s.enacting?await execute('bill'):null
    guard(!bill||bill.enacting===s.enacting.name,'在审法案已经改变，请重新查询')
    let movements
    try{movements=await execute('movements')}catch(e){movements={unavailable:e.message}}
    return {...politics(s),agitators:s.agitators,movements,checkpoint:bill?{date:bill.date,phase:bill.phase,setbacks:bill.setbacks,
      success:bill.success,advance:bill.advance,debate:bill.debate,stall:bill.stall}:null}
  }
  const s=await scan()
  if(op==='economy')return economy(s)
  if(op==='alerts'){
    const all=alerts(s,prior,'normal',earlier).concat(diplomaticRisks(s,prior))
    for(const warning of history(db=>db.journalWarnings(run)))if(!all.some(a=>a.type===warning.type&&a.value===warning.value))all.push(warning)
    return {date:s.date,from:prior?.date,...s.freeReform?{freeReform:s.freeReform}:{},alerts:all}
  }
  if(op==='industry'){
    let key=a
    if(a)try{key=resolve('state',a).name}catch{}
    const result=industry(s,key)
    guard(!a||result.sites,'查无该州或该类在营建筑')
    return result
  }
  if(op==='opportunities'){
    const n=bounded(a,8,3)
    const list=opportunities(s).slice(0,n)
    for(const v of list){
      const flow=await readFlows({region:v.region,kind:v.kind})
      const goods=Object.values(s.goods)
      v.inputs=flow.inputs.map(x=>({name:x.name,perLevel:x.perLevel,premium:goods.find(g=>g.name===x.name)?.pct}))
      v.outputs=flow.outputs.map(x=>{
        const item=goods.find(g=>g.name===x.name)
        return {name:x.name,perLevel:x.perLevel,deficit:item?-item.gap:null}
      })
    }
    return {date:s.date,candidates:list}
  }
  throw Error('未知查询')
}
