import {invitations} from './agitators.mjs'
import {nationalReport} from './national-notices.mjs'
import {reformNotice} from './reform-window.mjs'
import {calendar,settings,defaults,blocker,urgent,details} from './agenda.mjs'
import {alerts,decode,guard} from './analysis.mjs'
import {dateKey} from './history.mjs'
import {COUNTRY} from './country.mjs'
import {brief,nudges,reviewRisks,strategy,applyOrder,eventRule,matchEvent} from './steward.mjs'
import {review} from './review.mjs'
import {chronicle,saveRecap} from './chronicle.mjs'
import {diplomaticRisks} from './diplomacy.mjs'
import {pmGuidance} from './pm-manager.mjs'

export const stewardOps=['brief','schedule','govern','strategy','remember','review','chronicle','decisions','recap']
const latest=db=>{
  const row=db.survey()
  guard(row?.s.country===COUNTRY,'没有当前国家的完整调查，请先在游戏暂停时执行 brief')
  return row
}
function summary(db,row,cached){
  const {run,s}=row
  const [,prior,earlier]=db.surveys(run,3).reverse()
  const risks=alerts(s,prior,'core',earlier).filter(a=>!a.noticeOnly)
  for(const a of db.journalWarnings(run))if(!risks.some(b=>b.type===a.type&&a.value===b.value))risks.push(a)
  return {run,...cached?{cached:true,latestDate:row.latestDate}:{},...brief(s,prior),
    ...s.panel?.reports?{reportAdvice:'游戏内战报已开启，关键操作请附 --why 简述理由'}:{},
    agitators:s.agitators,diplomacy:s.diplomacy,alerts:risks.filter(a=>a.urgent||!a.type.startsWith('高价缺口 ')).concat(diplomaticRisks(s,prior)),
    expensive:risks.filter(a=>a.type.startsWith('高价缺口 ')).sort((a,b)=>b.exposure-a.exposure).slice(0,3).map(a=>[a.type.slice(5),a.value,a.exposure])}
}

export async function stewardPlan(op,args,{history,execute,send,heldStep,continuation,autoRun,inbox,readOptions,why,
  survey=async()=>decode(await send({command:'census'}))}){
  const [a,b,...rest]=args
  if(op==='recap'){
    guard(rest.length===1,'用法 recap 局号 起始日YYYYMMDD "四年大事记"')
    return history(db=>saveRecap(db,COUNTRY,Number(a),Number(b),rest[0]))
  }
  if(op==='chronicle'||op==='decisions')return history(db=>{
    guard(!rest.some(x=>x!=null),'多余参数')
    const run=a==null?db.latest()?.run:Number(a)
    if(op==='chronicle')return chronicle(db,run,b==null?undefined:Number(b))
    return db.decisions(a==='unlinked'?null:run,b==null?10:Number(b))
  })
  if(op==='review')return history(db=>review(db,a==null?latest(db).run:Number(a),true,b==null?undefined:Number(b)))
  if(op==='brief'&&a==='cached')return history(db=>summary(db,latest(db),true))
  if(op==='strategy'&&a==null)return history(db=>{
    const {run,s}=latest(db),{strategy:spec,rules={},eventAttempt}=db.memory(run)
    return {cached:true,run,country:s.country,date:s.date,strategy:spec??null,
      rules:Object.entries(rules).map(([id,{label,automatic}])=>({id,label,automatic})),eventAttempt}
  })
  guard(rest.every(x=>x==null),'多余参数')
  const useSchedule=a==null||a==='apply'&&b==null
  const apply=b==='apply'||a==='apply'&&b==null
  let limit=Number(useSchedule?3:a)
  if(op==='govern')guard(Number.isInteger(limit)&&limit>=1&&limit<=3&&(b==null||apply),'用法 govern [1..3] [apply]')
  const state=await execute('probe')
  guard(state.paused&&state.country===COUNTRY,'国家不符或游戏未暂停')
  let run,prior,earlier,current,first
  const store={
    read:()=>history(db=>db.memory(run)),
    update:patch=>history(db=>db.remember(run,patch)),
    log:(s,data)=>history(db=>db.note(run,s.date,data))
  }
  const notices=invitations()
  const officeHistory=[]
  const reportInvitations=()=>({...notices.report(store.update),
    ...nationalReport(current.national,store.read().nationalBaseline,store.update,officeHistory)})
  async function scan(){
    const s=await survey()
    if(s.national?.offices)officeHistory.push({date:s.date,offices:s.national.offices})
    guard(s.country===state.country&&(first||s.date===state.date),'调查国家或日期已改变')
    const saved=history(db=>db.save(s))
    guard(run==null||saved.run===run,'存档已变化')
    run=saved.run
    prior=saved.previous
    earlier=saved.earlier
    if(op==='govern')notices.observe(s,first?undefined:store.read().inviteableKeys)
    first??=s
    current=s
    return s
  }
  async function inspect(){
    const rows=await send({command:'inbox'})
    const events=inbox(rows),flag=rows.find(r=>r[0]==='inbox')[2]
    guard(flag==='0'||flag==='1','未确认原回合计时')
    return {events,pendingTurn:flag==='1'}
  }
  function effectiveSchedule(){
    const memory=store.read()
    const overrides=current.panel?.schedule??{}
    const schedule=settings({...memory.schedule,...overrides})
    let planningDue=memory.planningDue
    const interval=overrides.planningMonths??null
    if((memory.panelMonths??null)!==interval){
      planningDue=calendar(current.date,schedule).due
      store.update({panelMonths:interval,planningDue})
    }
    return {schedule,planningDue}
  }
  if(op==='schedule'){
    guard(a==null||a==='set'&&b!=null||a==='reset'&&b==null,'用法 schedule [set "@schedule.json"|reset]')
    await scan()
    if(a){
      const schedule=a==='reset'?defaults:settings(b)
      store.update({schedule,planningDue:calendar(current.date,{...schedule,...current.panel?.schedule}).due})
    }
    const {schedule,planningDue}=effectiveSchedule()
    return {run,date:current.date,...schedule,planningDue:calendar(current.date,schedule,planningDue).due,
      ...current.panel?{panel:current.panel}:{}}
  }
  if(op==='brief'){
    guard(a==null,'用法 brief [cached]')
    await scan()
    return history(db=>summary(db,{run,s:current},false))
  }
  if(op==='strategy'){
    guard(a==='set'||a==='clear','用法 strategy [set JSON|clear]')
    await scan()
    const spec=a==='clear'?null:strategy(b,current)
    store.update({strategy:spec})
    store.log(current,{strategy:spec,why})
    return {run,date:current.date,strategy:spec}
  }
  if(op==='remember'){
    await scan()
    if(a==='clear'){
      store.update({rules:{},eventAttempt:null})
      return {run,cleared:true}
    }
    const {events}=await inspect()
    guard(events.length===1&&events[0].id===a,'需要唯一可核对的同名弹窗')
    const poll=await execute('options',a)
    guard(poll.id===a&&poll.count===events[0].count,'选项已变化')
    const rule=eventRule(poll,Number(b))
    if(why)rule.why=why
    store.update({rules:{...store.read().rules,[a]:rule}})
    return {run,id:a,index:rule.index,label:rule.label,automatic:rule.automatic}
  }
  guard(op==='govern','未知指令')
  let initialInbox=await inspect()
  if(!initialInbox.events.length&&initialInbox.pendingTurn)throw Error('请先执行 '+continuation())
  await scan()
  const {schedule:config,planningDue}=effectiveSchedule()
  const agenda=calendar(first.date,config,planningDue)
  if(!planningDue)store.update({planningDue:agenda.due})
  limit=Math.min(useSchedule?config.planningMonths:limit,agenda.months)
  let held=[],reason,turnAlerts,firstScan=true
  const actions=[],deferred=new Map()
  const signature=events=>events.map(e=>[e.id,e.count,e.daysLeft,e.date].join('/')).sort().join('|')
  async function check(events){
    reason=blocker(events,config)
    if(!reason)for(const e of events){
      try{
        const raw=await readOptions(e.id)
        if(raw.id!==e.id||raw.count!==e.count||urgent(raw)){reason='紧急或选项未核实';break}
      }catch{reason='选项读取失败';break}
    }
    if(!reason&&!heldStep)reason='未启用暂缓通道'
    return !reason
  }
  async function pending(){
    const {events,pendingTurn}=initialInbox??await inspect()
    initialInbox=null
    if(!events.length&&pendingTurn)throw Error('请先执行 '+continuation())
    if(held.some(e=>!events.some(v=>v.id===e.id))){
      reason='暂缓窗口消失'
      return [{manual:true}]
    }
    held=[]
    if(!events.length)return []
    if(pendingTurn||!limit||!await check(events))return events
    held=events
    return []
  }
  async function authorize(events,pendingTurn){
    try{
      const margin=String(config.eventSafetyDays)
      const prep=await send({command:'prepare_hold',count:margin})
      guard(prep.length===1&&prep[0][0]==='prepare_hold'&&prep[0][1]===margin,'暂缓期限未核实')
      for(const e of events){
        const rows=await send({command:'hold',event_id:e.id})
        guard(rows.length===1&&rows[0][0]==='hold'&&rows[0][1]===e.id&&+rows[0][2]===e.count,'暂缓回执不匹配')
      }
      const now=await inspect()
      guard(now.pendingTurn===pendingTurn&&signature(events)===signature(now.events)&&!blocker(now.events,config),'窗口或计时已变化')
      return true
    }catch(e){reason=e.message;return false}
  }
  const evaluate=(s,changed,initial)=>{
    const memory=store.read()
    const {stop,patch,notices,current:risks}=reviewRisks(s,prior,earlier,memory,changed,initial)
    // A small infrastructure deficit or a scheduled research handoff can wait.
    const quiet=a=>a.type.startsWith('基建不足 ')&&a.value>=-2||
      a.type==='研究项目变化'&&s.research&&prior?.researchQueued>0
    const now=stop.filter(a=>!quiet(a))
    const reform=reformNotice(s,store)
    if(reform)now.push(reform)
    notices.push(...stop.filter(quiet))
    for(const a of notices)deferred.set(a.type,a)
    for(const a of now)deferred.delete(a.type)
    if(!initial||now.length||memory.checked!==dateKey(s.date))store.log(s,{risks,stop:now})
    store.update(patch)
    return now
  }
  const step=async()=>{
    if(apply){
      const action=await applyOrder(current,store,pending,execute)
      if(action)actions.push(action)
    }
    let mode='start'
    const attempted=new Set()
    for(;;){
      if(held.length&&!await authorize(held,mode==='continue'))return {event:held[0],pendingTurn:mode==='continue'}
      if(held.length)attempted.add(signature(held))
      let turn
      try{
        turn=await execute('step',mode,120,...(held.length?[heldStep]:[]))
      }catch(e){
        // Only the local preflight can prove that the second launch was never sent.
        if(mode!=='continue'||e.code!=='TURN_NOT_RESUMED')throw e
        const probe=await execute('probe')
        if(!probe.paused||probe.country!==state.country)throw e
        const now=await inspect()
        if(!now.pendingTurn||!now.events.length)throw e
        reason='本月已推进，接续前丢失回合基线；先处理事件，勿重复启动'
        return {event:now.events[0],pendingTurn:true}
      }
      if(!turn.event)return turn
      const now=await inspect()
      if(held.some(e=>!now.events.some(v=>v.id===e.id))){reason='暂缓窗口消失';return turn}
      if(turn.turn?.status==='ended'&&!now.pendingTurn&&now.events.length){
        const probe=await execute('probe')
        if(probe.paused&&probe.date===turn.turn.date&&probe.country===state.country)return turn.turn
      }
      if(turn.turn?.alerts?.length){turnAlerts=turn.turn.alerts;return turn}
      if(!now.pendingTurn||turn.turn?.status!=='running'||!now.events.length||
         continuation()!=='step continue'||!await check(now.events))return turn
      const key=signature(now.events)
      if(attempted.has(key)||attempted.size>=config.maxPendingEvents){reason='恢复后再次暂停';return turn}
      held=now.events
      mode='continue'
    }
  }
  function monthlyScan(){
    if(!firstScan)return scan()
    firstScan=false
    return first
  }
  const result=await autoRun(limit,{scan:monthlyScan,step,pending,mode:'core',evaluate,getEarlier:()=>earlier,
    journalWarnings:()=>history(db=>db.journalWarnings(run,true))})
  const pm=pmGuidance(current?.pmManager??state.pmManager)
  const live=result.status==='interrupted'?null:await inspect()
  const hasEvent=result.status==='event'||!!live?.events.length
  const at=live?.events[0]?.date??current.date
  const left=calendar(at,config,agenda.due)
  const planning=!!live&&(!left.remaining||live.events.length>0&&left.remaining<=config.mergeDays)
  const timing={planning,nextPlanning:planning?left.next:left.due}
  if(planning)store.update({planningDue:left.next})
  if(hasEvent){
    const {events,pendingTurn}=live
    if(!events.length)return {...result,...pm,...timing,reason,status:'interrupted',...result.id??result.event?.id?{transientEvent:result.id??result.event.id}:{},pendingTurn,next:pendingTurn?continuation():'probe',actions}
    if(!current||current.date!==events[0].date)await scan()
    const reform=reformNotice(current,store)
    const choice=await matchEvent(events,store,execute,apply&&!planning&&!reason&&!turnAlerts&&result.status==='event')
    const reports=choice?.closed?[]:await details(events,readOptions)
    for(const report of reports)events.find(e=>e.id===report.id).title=report.title
    const eventDetail=events.length===1?reports[0]:null
    const next=choice?.closed?choice.next:reports.length>1?'resolve': 'inbox'
    const stop={status:choice?.closed?'selected':'event',completed:result.completed,events,choice,
      ...reform?{freeReform:{...current.freeReform,advice:reform.reason}}:{},
      ...timing,...reportInvitations(),date:current.date,reason,alerts:result.alerts??turnAlerts,
      ...planning||events.length>1?{summary:brief(current,first)}:{},
      ...eventDetail?{eventDetail}:reports.length?{eventDetails:reports}:{},
      pendingTurn:choice?.closed?choice.pendingTurn:pendingTurn,next,actions}
    store.log(current,stop)
    return {...stop,...pmGuidance(current?.pmManager??state.pmManager)}
  }
  if(result.status==='interrupted')return {...result,actions,...pm}
  const {date,gdp,sol,weekly,queue,admin,authority,bill,research,researchQueued,delta,coup}=brief(current,first)
  const tips=nudges(current)
  const watch=[...deferred.values()].sort((a,b)=>Number(!!a.queued)-Number(!!b.queued)||
    (b.exposure??0)-(a.exposure??0)).slice(0,2).map(a=>a.type)
  return {status:result.status,...timing,...reportInvitations(),completed:result.completed,date,gdp,sol,weekly,queue,...pm,
    ...current.diplomacy?.influence?{influenceNet:current.diplomacy.influence.net}:{},
    ...current.budget?.reservePct!=null?{reservePct:current.budget.reservePct}:{},
    ...admin!=null?{admin}:{},...authority!=null?{authority}:{},
    bill:current.enacting?`${current.enacting.name}(${Math.round((current.enacting.progress??0)*100)}%)`:bill,
    research:research+(researchQueued!=null?`(+${researchQueued}排队)`:''),
    ...current.journal?.length?{journal:current.journal}:{},
    unemploymentChange:delta.unemployed,coup,alerts:result.alerts?.map(({type,value,reason})=>[type,value,reason].filter(v=>v!==undefined)),
    ...tips.length?{nudges:tips}:{},
    actions:actions.length?actions:undefined,watch:watch.length?watch:undefined}
}
