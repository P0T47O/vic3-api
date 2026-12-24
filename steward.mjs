import {alerts,guard,opportunities} from './analysis.mjs'
import {dateKey} from './history.mjs'
import {resolve} from './ops.mjs'
import {diplomaticRisks} from './diplomacy.mjs'
import {pmGuidance} from './pm-manager.mjs'
import {treasuryReview} from './treasury.mjs'
import {reason} from './decisions.mjs'

const price=a=>a.type.startsWith('高价缺口 ')
const suppliers={iron:'iron_mine',tools:'tooling_workshop',coal:'coal_mine',wood:'logging_camp',steel:'steel_mill',
  paper:'paper_mill',engines:'motor_industry',glass:'glassworks',electricity:'power_plant'}
const month=day=>Math.floor(day/10000)*12+Math.floor(day/100)%100
const round=x=>Math.round(x*100)/100
export function indicators(s){
  return {gdp:s.stats.gdp,sol:s.stats.sol,unemployed:s.states?.reduce((n,a)=>n+a.unemployed,0),
    reserves:s.stats.reserves,reservePct:s.budget?.reservePct,weekly:s.budget?.weekly,admin:s.budget?.bureaucracy?.net==null?null:round(s.budget.bureaucracy.net),
    literacyPct:s.literacyPct,legitimacy:s.finance.legitimacy,bill:s.enacting?.name??null,research:s.research,queue:s.finance.government}
}
export function nudges(s){
  const list=[]
  const admin=s.budget?.bureaucracy?.net,auth=s.budget?.authorityNet
  if(Number.isFinite(auth)&&auth>=100)list.push('权威闲置 +'+round(auth)+'（可用 decrees/decree 开州法令）')
  if(Number.isFinite(admin)&&admin>=200)list.push('行政盈余 +'+round(admin)+'（可查 institutions 升级机构）')
  if(!s.enacting)list.push('无在审法案（可用 law 查询、enact 立项）')
  if(s.researchQueued===0)list.push(s.research?'当前研究后没有排队项（可用 enqueue 续排）':'研究空闲，暂无排队项')
  if(s.diplomacy?.proposalCount>0)list.push('有 '+s.diplomacy.proposalCount+' 条待回应外交提案（查 proposals）')
  if(s.sites?.length&&!s.sites.some(v=>v.kind==='building_university'&&v.level>0))
    list.push('全国暂无已建成大学（可考虑补建提识字率与创新力）')
  const topUnemployed=s.states?.slice().sort((a,b)=>b.unemployed-a.unemployed)[0]
  if(topUnemployed?.unemployed>=10000)list.push('最高失业州 '+topUnemployed.name+'('+topUnemployed.unemployed+')')
  const lowInfra=s.states?.filter(a=>a.infrastructure>=0).sort((a,b)=>a.infrastructure-b.infrastructure)[0]
  if(lowInfra&&lowInfra.infrastructure<2)list.push('基建余量偏低 '+lowInfra.name+'('+lowInfra.infrastructure+')')
  return list
}

export function brief(s,previous){
  const now=indicators(s),before=previous&&indicators(previous)
  const delta={}
  if(before)for(const k of ['gdp','sol','unemployed','reserves','weekly','literacyPct']){
    if(Number.isFinite(now[k])&&Number.isFinite(before[k])&&now[k]!==before[k])delta[k]=round(now[k]-before[k])
  }
  const coup=s.journalData?.je_ip4_coup
  const tips=nudges(s)
  return {country:s.country,date:s.date,...pmGuidance(s.pmManager),...now,...s.budget?.authorityNet!=null?{authority:s.budget.authorityNet}:{},
    ...s.freeReform?{freeReform:s.freeReform}:{},
    ...s.researchQueued!=null?{researchQueued:s.researchQueued}:{},...before?{from:previous.date,delta}:{},
    ...s.journal.includes('je_ip4_coup')?{coup:{progress:coup?.progress??null,daysLeft:coup?.daysLeft??null,leaderStatus:coup?.leaderStatus}}:{},
    ...tips.length?{nudges:tips}:{}}
}

// Retain all observations locally. Only the escalation decision is coalesced.
export function reviewRisks(s,prior,earlier,memory,changed,initial=false){
  const day=dateKey(s.date),m=month(day)
  const current=alerts(s,prior,'core',earlier).filter(a=>!a.noticeOnly)
  const land=a=>a.type.startsWith('耕地减少')&&a.value?.newUnemployed<1000
  const mild=a=>a.type.startsWith('基建不足 ')&&a.value>=-2&&a.value<0
  const fiscal=treasuryReview(current,memory,m)
  const stop=changed.filter(a=>!a.treasury&&!mild(a)&&(a.urgent||(!price(a)&&!land(a))))
  stop.push(...fiscal.stop)
  const add=a=>{if(!stop.some(b=>b.type===a.type&&b.value===a.value))stop.push(a)}
  const prices={},notices=fiscal.watch,infrastructure={}
  const foreign={}
  for(const risk of diplomaticRisks(s,prior)){
    if(risk.type==='待回应外交提案'){add(risk);continue}
    const previous=memory.foreign?.[risk.type]
    const value=risk.value
    const reset=previous===undefined||
      (risk.type.startsWith('宗主国正在破坏关系')&&(value<=previous-5||value<=0&&previous>0))||
      (risk.type.startsWith('进行中的')&&value>previous)||
      (risk.type==='宗主或附属身份变化'&&JSON.stringify(previous)!==JSON.stringify(value))||
      (risk.type.startsWith('与宗主国关系骤降')&&memory.checked!==day)
    if(reset)add(risk)
    else notices.push(risk)
    foreign[risk.type]=reset?value:previous
  }
  for(const a of current){
    if(mild(a)){
      const priorBest=memory.infrastructure?.[a.type]
      const warn=priorBest==null||a.value<=priorBest-0.5
      infrastructure[a.type]=warn?a.value:Math.max(priorBest,a.value)
      if(warn)add({...a,reason:priorBest==null?'首次轻微缺口':'基建恶化'})
      else notices.push({...a,urgent:false})
      continue
    }
    if(!price(a)){
      // A mid-turn popup can bypass the previous monthly scan.
      if(land(a)&&memory.checked!==day)notices.push(a)
      if(initial&&prior&&memory.checked!==day&&
        (a.urgent||a.type.startsWith('耕地减少')&&!land(a)))add(a)
      if(a.type==='行政力赤字'&&(!initial||memory.checked!==day))add(a)
      if(a.type.startsWith('原料短缺 ')&&prior?.sites&&memory.checked!==day&&
        alerts(prior,null,'core').some(b=>b.type===a.type)&&
        !memory.shortages?.includes(a.type))add(a)
      continue
    }
    const old=memory.prices?.[a.type]
    const key=Object.keys(s.goods).find(k=>s.goods[k].name===a.type.slice(5))
    const queued=!!suppliers[key]&&s.sites.some(v=>v.queued&&v.kind==='building_'+suppliers[key])
    const worse=old&&(a.value>=old.value+10||a.exposure>=Math.max(1,old.exposure*1.5))
    const due=old&&m>=month(old.since)+3
    if(worse&&Object.hasOwn(suppliers,key)&&(!queued||a.exposure>=old.exposure*2))add({...a,reason:'缺口扩大',queued})
    else if(!old||worse||due)notices.push({...a,queued})
    prices[a.type]={...(!old||worse||due?{since:day,value:a.value,exposure:a.exposure}:old),queued}
  }
  const coup=s.journalData?.je_ip4_coup
  if((!initial||memory.checked!==day)&&s.journal.includes('je_ip4_coup')&&(!Number.isFinite(coup?.progress)||coup.progress>=100||coup.daysLeft!=null&&coup.daysLeft<=31))
    add({type:'政变临界或进度未知',value:coup?.progress??null,urgent:true})
  const yearStart=memory.yearStart??day
  const annual=m>=month(yearStart)+12
  if(annual)add({type:'年度复盘',value:yearStart})
  if(memory.strategy?.until&&day>=memory.strategy.until&&(!memory.checked||memory.checked<memory.strategy.until))
    add({type:'计划到期',value:memory.strategy.until})
  const shortages=current.filter(a=>a.type.startsWith('原料短缺 ')&&
    (stop.some(b=>b.type===a.type)||memory.shortages?.includes(a.type))).map(a=>a.type)
  return {stop,notices,patch:{prices,shortages,infrastructure,foreign,treasury:fiscal.treasury,checked:day,yearStart:annual?day:yearStart},current}
}

const fields=(obj,keys)=>guard(obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).every(k=>keys.includes(k)),'计划含未知字段或格式不符')
export function strategy(input,s){
  const spec=typeof input==='string'?JSON.parse(input):input
  fields(spec,['goal','notes','until','minAdmin','minWeeks','orders'])
  const {goal,notes='',until,minAdmin=0,minWeeks=30,orders=[]}=spec
  guard(typeof goal==='string'&&goal.trim()&&goal.length<=240&&typeof notes==='string'&&notes.length<=1200,'目标或策略笔记无效')
  guard(Number.isInteger(until)&&until>dateKey(s.date)&&until<=19361231&&until%100>=1&&
    until%100<=[0,31,28,31,30,31,30,31,31,30,31,30,31][Math.floor(until/100)%100],'请指定未来到期日 YYYYMMDD')
  guard([minAdmin,minWeeks].every(v=>Number.isFinite(v)&&v>=0)&&minWeeks>=26,'行政力或储备下限无效')
  guard(Array.isArray(orders)&&orders.length<=12,'最多十二条建设计划')
  const seen=new Set()
  return {goal,notes,until,minAdmin,minWeeks,orders:orders.map(o=>{
    fields(o,['region','kind','belowQueue','why'])
    const {region,belowQueue}=o,kind=resolve('building',o.kind).id
    guard(s.sites.some(v=>v.region===region&&v.kind===kind),'只能指定已存在的州和建筑')
    guard(!seen.has(region+kind)&&Number.isInteger(belowQueue)&&belowQueue>=1&&belowQueue<=24,'重复目标或队列门槛无效')
    seen.add(region+kind)
    return {region,kind,belowQueue,...o.why===undefined?{}:{why:reason(o.why)}}
  })}
}

export function nextOrder(s,spec){
  if(!spec||dateKey(s.date)>=spec.until||!Number.isFinite(s.budget.bureaucracy?.net)||
    !Number.isFinite(s.budget.weekly)||!Number.isFinite(s.stats.reserves)||s.budget.bureaucracy.net<spec.minAdmin||s.stats.reserves<0||
    (s.budget.weekly<0&&s.stats.reserves< -s.budget.weekly*spec.minWeeks))return
  const choices=opportunities(s)
  return spec.orders.find(o=>!o.attempted&&s.finance.government<o.belowQueue&&
    choices.some(v=>v.kind===o.kind&&v.region===o.region&&v.jobseekers>=v.jobs))
}

// Record intent before sending. An ambiguous response must survive a process restart.
export async function applyOrder(s,store,pending,execute){
  const {strategy:spec}=store.read()
  if(spec?.orders.some(o=>o.attempted&&!o.confirmed))throw Error('上次建设未核实，请查 queue 后更新战略')
  const order=nextOrder(s,spec)
  if(!order)return
  const {region,kind}=order
  const queue=await execute('queue')
  guard(Array.isArray(queue)&&queue.length===s.finance.government,'队列已变化，停止执行计划')
  if(queue.some(v=>v.region===region&&v.kind===kind))return
  guard(!(await pending()).length,'新事件待处理，停止执行计划')
  order.attempted=s.date
  store.update({strategy:spec})
  const result=await execute('expand',region,kind,1,...order.why?['--why',order.why]:[])
  guard(result.added===1&&result.government===queue.length+1,'请先核对扩建回执')
  order.confirmed=true
  store.update({strategy:spec})
  return {region,kind,added:1}
}

// The vanilla hippo notification has only a tooltip. Never infer safety from empty hints.
const automatic=new Set(['expedition_events.83','vle_sample.1'])
export function eventRule(poll,index){
  const {id,count,options}=poll
  guard(options.length===count&&count>0&&options.every(o=>o.selectable&&o.enabled&&o.label&&!o.manual),'只能记忆全部标签可核验的事件')
  guard(Number.isInteger(index)&&options[index-1]?.index===index,'无效的事件序号')
  return {index,label:options[index-1].label,signature:JSON.stringify(options),automatic:automatic.has(id)}
}
export async function matchEvent(events,store,execute,apply){
  if(events.length!==1||!events[0].id)return
  const {id,count,date}=events[0],memory=store.read(),rule=memory.rules?.[id]
  if(!rule)return
  const poll=await execute('options',id)
  if(poll.id!==id||poll.count!==count||rule.signature!==JSON.stringify(poll.options))return {changed:true}
  const {index,label}=rule
  if(!apply||!automatic.has(id)||!memory.strategy||dateKey(date)>=memory.strategy.until)return {suggested:index,label}
  guard(!memory.eventAttempt,'上次事件选择未核实，请检查 inbox 后清除规则')
  store.update({eventAttempt:{id,date,index}})
  const result=await execute('select',id,index,undefined,rule.signature,...rule.why?['--why',rule.why]:[])
  guard(result.closed&&result.id===id&&result.label===label&&result.index===index,'未核实选择，检查 inbox')
  store.update({eventAttempt:null})
  return result
}
