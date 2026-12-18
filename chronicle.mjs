import fs from 'node:fs'
import {dateKey} from './history.mjs'
import {indicators} from './steward.mjs'
import {isDecision,describe,outcome} from './decisions.mjs'
import {eventTitle} from './events.mjs'

const fields=[['gdp','GDP'],['sol','生活水平'],['unemployed','失业人口'],['reserves','国库储备'],['weekly','周结余'],['admin','行政净额'],['literacyPct','识字率（%）'],['legitimacy','合法性']]
const dayText=n=>String(n).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')
const num=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:2}):'—'
const change=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?(b>a?'+':'')+num(b-a):'—'
export const safeText=v=>String(v??'').replace(/[\r\n]+/g,' ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/([\\|*_`\[\]])/g,'\\$1')
function anniversary(key,years){
  const next=key+10000*years,year=Math.floor(next/10000)
  return next%10000===229&&!(year%4===0&&(year%100!==0||year%400===0))?next-1:next
}
// Anchor every term to the first observation, even if a planning stop falls late.
export function recapDue(db,run){
  const {first,last}=db.db.prepare('SELECT min(day) AS first,max(day) AS last FROM turns WHERE run=?').get(run)
  if(!first)return
  const recaps=db.memory(run).recaps??{}
  for(let i=0;anniversary(first,i+4)<=last;i+=4){
    const from=anniversary(first,i),until=anniversary(first,i+4)
    if(!recaps[from])return {run,from,until,command:'recap '+run+' '+from,request:'追加一段带引号的本期大事记，结合上下文概述重大决策和结果，最多400字'}
  }
}
export function saveRecap(db,country,run,from,text){
  if(!Number.isSafeInteger(run)||db.actionAnchor(country).run!==run)throw Error('当前国家或局号不符')
  const summary=typeof text==='string'?text.replace(/\s+/g,' ').trim():''
  if(!summary||[...summary].length>400)throw Error('大事记需要 1 至 400 字')
  const recaps=db.memory(run).recaps??{}
  if(recaps[from]?.summary===summary)return {run,from,changed:false}
  const due=recapDue(db,run)
  if(!due||from!==due.from)throw Error('请按 recapDue 的局号和起日提交，已归档的大事记不会被覆盖')
  const {until}=due
  db.remember(run,{recaps:{...recaps,[from]:{from,until,summary}}})
  return {run,from,until,changed:true}
}
export function chronicle(db,run,start,write=true){
  if(!Number.isSafeInteger(run)||run<=0)throw Error('请指定有效局号')
  const all=db.observations(run)
  if(!all.length)throw Error('没有该局历史快照')
  const first=dateKey(all[0].date),last=dateKey(all.at(-1).date)
  if(start!=null&&!all.some(s=>dateKey(s.date)===start))throw Error('起点没有快照，请使用 YYYYMMDD')
  const from=start??Math.max(first,anniversary(last,-4)),end=anniversary(from,4)
  const samples=all.filter(s=>dateKey(s.date)>=from&&dateKey(s.date)<=end)
  const a=samples[0],b=samples.at(-1),country=a.country
  if(!/^[A-Z0-9_]+$/.test(country))throw Error('无效历史标识')
  const begin=dateKey(a.date),until=dateKey(b.date),complete=begin===from&&until===end
  const decisions=db.notes(run).filter(x=>x.day>=begin&&x.day<=until&&(x.day<end||end===last)&&
    (x.strategy?.goal||x.description||isDecision(x.op,x.args)))
  const reasons=decisions.filter(x=>x.why).length
  const errors=decisions.filter(x=>x.error).length
  const v=indicators(a),w=indicators(b)
  const lines=['# '+country+' · 第 '+run+' 局执政简报','',dayText(begin)+' 至 '+dayText(until)+
    ' · '+(complete?'四年':'不足四年，按现有快照统计')+' · '+samples.length+' 份快照','',
    '共 '+decisions.length+' 条决策记录，其中 '+reasons+' 条附有理由，'+errors+' 条报错。未记录的理由不作推断。','',
    '## 期初与期末','','| 指标 | 期初 | 期末 | 变化 |','|---|---:|---:|---:|']
  const stories=Object.values(db.memory(run).recaps??{}).filter(r=>r.until>from&&r.until<=Math.min(end,last))
  const insert=lines.indexOf('## 期初与期末')
  if(stories.length)lines.splice(insert,0,'## AI 执政大事记','',...stories.flatMap(r=>[dayText(r.from)+' 至 '+dayText(r.until),'',safeText(r.summary),'']))
  for(const [key,label] of fields){
    let delta=change(v[key],w[key])
    if(key==='literacyPct'&&delta!=='—')delta+=' 个百分点'
    if(key==='gdp'&&v.gdp>0&&Number.isFinite(w.gdp))delta+='（'+change(0,(w.gdp/v.gdp-1)*100)+'%）'
    lines.push('| '+[label,num(v[key]),num(w[key]),delta].join(' | ')+' |')
  }
  lines.push('','缺失值用 — 表示。指标取自区间两端，操作日期按关联快照归档。','',
    '## 年度纪要','','每年最多列出 5 项，优先保留有理由的决策、战略、事件及重大行动。完整流水见 review。')
  const score=x=>(x.why?8:0)+(x.strategy?6:['select','enact','withdraw','conquer','peace','invade','colonize','playStart','research'].includes(x.op)?4:0)+(x.error?1:0)
  for(let i=0;i<4;i++){
    const left=anniversary(from,i),right=anniversary(from,i+1)
    if(left>until||i&&left===until&&until===last&&!decisions.some(x=>x.day===until))break
    const list=decisions.filter(x=>x.day>=left&&(x.day<right||i===3&&x.day===right))
    const picks=list.slice().sort((x,y)=>score(y)-score(x)).slice(0,5).sort((x,y)=>x.day-y.day)
    const startSample=samples.find(x=>dateKey(x.date)===left),endSample=samples.find(x=>dateKey(x.date)===Math.min(right,until))
    lines.push('','### 第 '+(i+1)+' 年 · '+list.length+' 条记录','')
    if(startSample&&endSample&&startSample!==endSample){
      const u=indicators(startSample),t=indicators(endSample)
      lines.push('GDP 变化 '+change(u.gdp,t.gdp)+'，生活水平变化 '+change(u.sol,t.sol)+'，失业人口变化 '+change(u.unemployed,t.unemployed)+'。','')
    }
    for(const x of picks){
      const oldId=x.op==='select'&&!x.title&&x.args?.[0]
      const title=x.strategy?'战略 · '+x.strategy.goal:(x.description||describe(oldId?{...x,title:eventTitle(oldId)}:x))+'（'+outcome(x)+'）'
      lines.push('- '+dayText(x.day)+' '+safeText(title)+(x.why?'。理由：'+safeText(x.why):''))
    }
    if(!picks.length)lines.push('此段没有已记录的决策。')
  }
  const file='reviews/'+country+'-'+run+'-'+begin+'-brief.md'
  const markdown=lines.join('\n')+'\n'
  if(write){
    fs.mkdirSync(new URL('reviews/',import.meta.url),{recursive:true})
    fs.writeFileSync(new URL(file,import.meta.url),markdown)
  }
  return {file,run,country,begin,until,complete,decisions:decisions.length,reasons,errors,...write?{}:{markdown}}
}
