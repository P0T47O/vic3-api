import {roster} from './agitators.mjs'
import {reformFields} from './reform-window.mjs'
import {nationalSnapshot} from './national-notices.mjs'
import {journalAlert} from './journal.mjs'
import {reserveLevel,treasuryAlerts} from './treasury.mjs'
import {foreignStatus} from './diplomacy.mjs'
import {bureaucracy} from './administration.mjs'
import fs from 'node:fs'
import {COUNTRY} from './country.mjs'
import {parsePanel} from './panel-format.mjs'
const data=JSON.parse(fs.readFileSync(new URL('./domains.json',import.meta.url)))
export function guard(ok,msg){if(!ok)throw Error(msg)}
const plain=s=>s.replace(/\x15(?:!|[^\s\x15]+\s?)/g,'').trim()
function numeric(x){
  const value=String(x).replace(/[, \u202f\u00a0]/g,'').replace('−','-')
  guard(/^[+-]?\d+(\.\d+)?$/.test(value)&&Number.isFinite(+value),'无效读数 '+x)
  return +value
}
function bool(x){guard(x==='0'||x==='1','无效布尔值');return x==='1'}
const round=n=>Math.round(n*100)/100
const title=id=>data.building[id]?.name??id
const rowsOf=(rows,k)=>rows.filter(row=>row[0]===k)
function unique(rows,k){
  const selected=rowsOf(rows,k)
  guard(selected.length===1,'回执数量异常 '+k)
  return selected[0].slice(1)
}
export function decode(rows){
  const s=rows.snapshot
  const header=unique(rows,'census')
  const [date]=header,[nStates,nGroups]=header.slice(-2)
  guard(s?.country===COUNTRY&&s.date===date&&s.finance&&s.reason==='manual','经济快照与实时数据不一致')
  const states=rowsOf(rows,'area').map(([,name,...raw])=>{
    const [population,jobseekers,unemployed,infrastructure,land,...counts]=raw.map(numeric)
    guard(name&&counts.length===5,'州数据缺失')
    counts.forEach((n,i)=>guard(rows.filter(r=>r[1]===name&&(r[0]==='site'+i||r[0]==='vacant'+i)).length===n,'建筑列表缺行 '+name))
    return {name,population,jobseekers,unemployed,infrastructure:round(infrastructure),land}
  })
  guard(states.length===numeric(nStates)&&states.length===new Set(states.map(x=>x.name)).size,'州列表不完整')
  const index=new Map()
  for(const row of rows.filter(x=>/^site[0-4]$/.test(x[0]))){
    const [,region,kind,l,e,c,b,can,queued,short,gain]=row
    const level=numeric(l)
    if(!level)continue
    guard(kind&&states.some(a=>a.name===region),'在营建筑缺少标识')
    const value={region,kind,level,employed:numeric(e),capacity:numeric(c),balance:round(numeric(b)),
      canExpand:bool(can),queued:bool(queued),shortage:bool(short),gain:numeric(gain)}
    const key=region+'/'+kind
    guard(!index.has(key)||JSON.stringify(index.get(key))===JSON.stringify(value),'重复建筑数据冲突 '+key)
    index.set(key,value)
  }
  const shortages=new Map()
  for(const [,region,kind,good,max] of rowsOf(rows,'missing_input')){
    const site=index.get(region+'/'+kind)
    if(!site?.shortage)continue
    if(!shortages.has(site))shortages.set(site,new Map())
    shortages.get(site).set(good,max==='1')
  }
  for(const [site,goods] of shortages)
    site.missingInputs=[...goods].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([name])=>name)
  const factions=decodeGroups(rows,s,nGroups)
  return finishCensus(rows,s,header,states,index,factions)
}
export function decodePolitics(rows){
  const s=rows.snapshot
  const [date,nGroups]=unique(rows,'politics_scan')
  guard(s?.country===COUNTRY&&s.date===date&&s.finance&&s.reason==='manual','政治快照与实时数据不一致')
  return {...s,...reformFields(rows),factions:decodeGroups(rows,s,nGroups),agitators:roster(rows)}
}
function decodeGroups(rows,s,nGroups){
  const factions=rows.filter(r=>['faction','reform'].includes(r[0])).map(([type,name,clout,approval,gov,marginal,impact])=>{
    guard(name&&!!s.enacting===(type==='reform'),'集团与法案不匹配')
    return {name,clout:round(numeric(clout)*100),approval:numeric(approval),government:bool(gov),
      marginal:bool(marginal),...(type==='reform'?{approvalChange:numeric(impact)}:{})}
  }).sort((a,b)=>b.clout-a.clout)
  guard(factions.length===numeric(nGroups)&&new Set(factions.map(x=>x.name)).size===factions.length,'集团数据不完整')
  return factions
}
function finishCensus(rows,s,header,states,index,factions){
  const [,income,cost,construction,research]=header
  let diplomacy
  try{diplomacy=foreignStatus(rows)}catch(e){diplomacy={unavailable:e.message}}
  const meta=rowsOf(rows,'census_meta')[0]
  const authorityNet=meta?.[1]!=null?round(numeric(meta[1])):undefined
  const researchQueued=meta?.[2]!=null?numeric(meta[2]):undefined
  const panel=parsePanel(rows),national=nationalSnapshot(rows)
  return {...s,...reformFields(rows),...national?{national}:{},...panel?{panel}:{},agitators:roster(rows),states,sites:[...index.values()],factions,research:plain(research),...researchQueued!=null?{researchQueued}:{},diplomacy,
    budget:{...reserveLevel(meta?.[3]),...bureaucracy(...header.slice(5,-2)),...authorityNet!=null?{authorityNet}:{},income:round(numeric(income)),expenses:round(numeric(cost)),construction:round(numeric(construction)),
      weekly:round(numeric(income)-numeric(cost))}}
}
export function flows(rows,target){
  const [region,kind,level,nIn,nOut]=unique(rows,'flows')
  guard(region===target.region&&kind===target.kind&&numeric(level)>0,'原料数据与目标不匹配')
  const items=(key,count)=>{
    const found=rowsOf(rows,key)
    guard(found.length===numeric(count),'商品明细缺行')
    return found.map(([,name,v])=>{
      guard(name,'未识别的商品')
      return {name,volume:numeric(v),perLevel:round(numeric(v)/numeric(level))}
    })
  }
  return {region,kind,level:+level,inputs:items('input',nIn),outputs:items('output',nOut)}
}
export function economy(s){
  const {weekly}=s.budget
  const pressure=Object.values(s.goods).filter(g=>g.gap<0&&g.pct>0)
    .sort((a,b)=>a.gap*a.price-b.gap*b.price).slice(0,5)
    .map(g=>({name:g.name,deficit:-g.gap,premium:g.pct}))
  return {date:s.date,pmManager:s.pmManager??'AI',...s.stats,literacyPct:s.literacyPct,...s.budget,pool:s.finance.investmentPool,government:s.finance.government,private:s.finance.privateQueue,
    ...(weekly<0?{reserveWeeks:round(Math.max(0,s.stats.reserves)/-weekly)}:{}),pressure}
}
export function industry(s,filter){
  const list=filter?s.sites.filter(v=>[v.region,v.kind,title(v.kind),v.kind.replace(/^building_/,'')].includes(filter)):s.sites
  const byType=new Map()
  for(const v of list){
    const t=byType.get(v.kind)??{kind:v.kind,name:title(v.kind),levels:0,employed:0,capacity:0,balance:0}
    t.levels+=v.level;t.employed+=v.employed;t.capacity+=v.capacity;t.balance=round(t.balance+v.balance)
    byType.set(v.kind,t)
  }
  const groups=Array.from(byType.values()).sort((a,b)=>b.balance-a.balance)
  return {date:s.date,sites:list.length,types:groups.length,employed:groups.reduce((sum,g)=>sum+g.employed,0),
    capacity:groups.reduce((sum,g)=>sum+g.capacity,0),...(filter?{details:list}:{top:groups.slice(0,5),losses:groups.filter(x=>x.balance<0).slice(-4).reverse()})}
}
export function opportunities(s){
  const selected=[]
  for(const v of s.sites){
    if(!v.canExpand||v.queued||v.shortage||v.gain<=0||v.balance<=0||!v.capacity||v.employed/v.capacity<.85)continue
    const area=s.states.find(t=>t.name===v.region)
    if(area.infrastructure<=0)continue
    const jobs=Math.ceil(v.capacity/v.level)
    const labor=area.unemployed>=jobs?'失业人口充足':area.jobseekers>=jobs?'需吸纳在职求职者':'求职者不足'
    selected.push({region:v.region,kind:v.kind,name:title(v.kind),revenueImpact:v.gain,
      staffing:round(100*v.employed/v.capacity),jobs,jobseekers:area.jobseekers,unemployed:area.unemployed,labor,
      infrastructure:area.infrastructure})
  }
  return selected.sort((a,b)=>Number(b.jobseekers>=b.jobs)-Number(a.jobseekers>=a.jobs)||b.revenueImpact-a.revenueImpact)
}
export function politics(s){
  const gov=s.factions.filter(f=>f.government)
  const weight=groups=>round(groups.reduce((n,g)=>n+g.clout,0))
  return {date:s.date,legitimacy:s.finance.legitimacy,...s.freeReform?{freeReform:s.freeReform}:{},governmentClout:weight(gov),enacting:s.enacting,
    ...(s.enacting?{cloutGainingApproval:weight(s.factions.filter(g=>g.approvalChange>0)),cloutLosingApproval:weight(s.factions.filter(g=>g.approvalChange<0))}:{}),
    groups:s.factions.map(({name,clout,approval,government,approvalChange})=>({name,clout,approval,government,approvalChange}))}
}
function gameDay(date){
  const m=/^(\d+)月\s*(\d+),\s*(\d+)$/.exec(date)
  return m?Date.UTC(+m[3],+m[1]-1,+m[2])/86400000:NaN
}
export function alerts(s,prev,mode='normal',earlier){
  const result=treasuryAlerts(s,prev,earlier)
  const add=(type,value,urgent=false)=>result.push({type,value,...urgent?{urgent:true}:{}})
  const admin=s.budget?.bureaucracy
  if(admin?.net<0)add('行政力赤字',admin.net,admin.taxWasteEstimatePct>=10)
  if(s.finance.government===0)add('政府建设队列空闲',0,true)
  if(!s.research)add('研究空闲',0,true)
  if(s.finance.legitimacy<50)add('政府合法性偏低',s.finance.legitimacy,s.finance.legitimacy<25)
  if(s.budget.weekly<0&&s.stats.reserves< -s.budget.weekly*26)add('储备不足26周',s.stats.reserves,true)
  for(const a of s.states)if(a.infrastructure<0)add('基建不足 '+a.name,a.infrastructure,true)
  for(const v of s.sites)if(v.shortage){
    add('原料短缺 '+v.region+title(v.kind),v.level)
    if(v.missingInputs?.length)result.at(-1).reason='缺少'+v.missingInputs.slice(0,2).join('、')
  }
  for(const [id,g] of Object.entries(s.goods))if(g.pct>=50&&g.buy>=10&&g.gap<0){
    const exposure=Math.round(-g.gap*g.price)
    result.push({type:'高价缺口 '+g.name,value:g.pct,exposure,noticeOnly:mode==='core'?!['wood','iron','steel','coal','tools','engines','fabric','glass','explosives','electricity','paper'].includes(id)&&exposure<s.budget.expenses*.10:mode!=='strict'&&exposure<s.budget.expenses*.05})
  }
  for(const g of s.factions)if(g.approval<=-10&&g.clout>=10)add('强烈不满 '+g.name,g.approval)
  if(prev){
    for(const area of s.states){
      const past=prev.states?.find(a=>a.name===area.name)
      if(!past||area.unemployed<=past.unemployed)continue
      const newUnemployed=area.unemployed-past.unemployed
      if(area.land<past.land){
        add('耕地减少且失业上升 '+area.name,{landLost:past.land-area.land,newUnemployed})
        continue
      }
      const old=earlier?.states?.find(a=>a.name===area.name)
      const span=gameDay(s.date)-gameDay(earlier?.date)
      const monthly=[gameDay(s.date)-gameDay(prev.date),gameDay(prev.date)-gameDay(earlier?.date)]
        .every(days=>days>=28&&days<=31)
      if(old&&span>0&&(span<=28||monthly)&&earlier.country===s.country&&past.land<old.land&&area.land<old.land&&past.unemployed<=old.unemployed)
        add('耕地减少后失业上升 '+area.name,{landLost:old.land-area.land,newUnemployed,from:earlier.date,lagged:true})
    }
    if(prev.stats.gdp>0&&s.stats.gdp<prev.stats.gdp*.95)add('GDP下降超过5%',round(100*(s.stats.gdp/prev.stats.gdp-1)),true)
    if(s.stats.sol<=prev.stats.sol-.25)add('生活水平下降',round(s.stats.sol-prev.stats.sol),true)
    if(prev.research!==s.research)add('研究项目变化',[prev.research,s.research],true)
    if(prev.enacting?.name!==s.enacting?.name)add('法案状态变化',[prev.enacting?.name??null,s.enacting?.name??null],true)
    for(const [k,v] of Object.entries(s.laws))if(prev.laws[k]&&prev.laws[k]!==v)add('法律变化 '+k,v,true)
    for(const id of s.journal)if(!prev.journal.includes(id))result.push(journalAlert(s,id))
  }
  return result
}
