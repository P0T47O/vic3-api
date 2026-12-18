import fs from 'node:fs'
import {dateKey} from './history.mjs'
import {safeText} from './chronicle.mjs'
import {outcome} from './decisions.mjs'
import {brief,indicators} from './steward.mjs'

const cell=v=>String(v??'—').replaceAll('|','\\|').replace(/[\r\n]/g,' ')
export function review(db,run,write=true,start){
  const all=db.observations(run,start)
  if(!all.length)throw Error('尚无快照，请先执行 brief')
  const first=all[0],last=all.at(-1),notes=db.notes(run).filter(x=>start==null||x.day>=start)
  if(start!=null&&dateKey(first.date)!==start)throw Error('起点没有快照')
  const {strategy}=db.memory(run)
  const months=new Map()
  const lines=['# '+first.country+' 执政记录 · 第 '+run+' 局','',
    '记录覆盖 '+first.date+' 至 '+last.date+'。同月优先列最后一次完整调查，没有完整调查时列最后一次基础快照。未采集的字段用 — 表示。','']
  if(strategy)lines.push('## 当前战略','',cell(strategy.goal),'',cell(strategy.notes),'','到期日 '+strategy.until,'')
  lines.push('## 月度记录','','| 日期 | GDP | 生活水平 | 失业 | 储备 | 周结余 | 行政净额 | 识字率 % | 合法性 | 法案 | 科研 | 政府队列 |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---:|')
  for(const s of all){
    const m=Math.floor(dateKey(s.date)/100)
    if(s.states||!months.get(m)?.states)months.set(m,s)
  }
  const fullMonths=[...months.values()].filter(s=>s.states).length
  for(const s of months.values()){
    const v=indicators(s)
    lines.push('| '+[s.date+(s.states?'':'（基础）'),v.gdp,v.sol,v.unemployed,v.reserves,v.weekly,v.admin,v.literacyPct,v.legitimacy,v.bill,v.research,v.queue].map(cell).join(' | ')+' |')
  }
  // An event later in the same month must not move the anniversary.
  const byDay=new Map(all.map(s=>[dateKey(s.date),s]))
  const annual=[]
  for(let day=dateKey(first.date)+10000;day<=dateKey(last.date);day+=10000){
    const before=byDay.get(day-10000),after=byDay.get(day)
    if(before&&after){
      const a=indicators(before),b=indicators(after)
      annual.push([before.date+' → '+after.date,...['gdp','sol','unemployed','reserves','weekly'].map(k=>
        Number.isFinite(a[k])&&Number.isFinite(b[k])?+(b[k]-a[k]).toFixed(2):'—')])
    }else lines.push('','缺少周年当日快照，跳过 '+(day-10000)+' → '+day+'。')
  }
  lines.push('','## 周年变化','','| 实际区间 | GDP | 生活水平 | 失业 | 储备 | 周结余 |','|---|---:|---:|---:|---:|---:|')
  for(const row of annual)lines.push('| '+row.join(' | ')+' |')
  lines.push('','## 操作、事件与风险','','日期为关联的最近快照日期，事件回执另有日期时以回执为准。历史快照无法还原未记录的操作。','')
  for(const {day,...item} of notes){
    if(item.risks){
      const reasons=item.stop.map(a=>a.type+' '+JSON.stringify(a.value))
      if(reasons.length)lines.push('- '+day+' 停表，'+cell(reasons.join('，')))
      else lines.push('- '+day+' 继续观察，'+item.risks.length+' 项风险')
    }else if(item.description||item.strategy?.goal){
      const action=item.description?item.description+'（'+outcome(item)+'）':'战略 · '+item.strategy.goal
      lines.push('- '+day+' '+safeText(action)+(item.why?'。理由：'+safeText(item.why):'')+
        [item.status,item.error,item.warning,item.next].filter(Boolean).map(v=>' · '+safeText(v)).join(''))
    }else if(item.op){
      lines.push('- '+day+' '+[item.op,...(item.args??[]),item.label,item.event,item.status,item.error,item.warning,item.next].filter(x=>x!=null).map(cell).join(' '))
    }else lines.push('- '+day+' '+cell(JSON.stringify(item)))
  }
  const file='reviews/'+first.country+'-'+run+(start==null?'':'-'+start)+'.md'
  if(!/^[A-Z0-9_]+$/.test(first.country)||!Number.isInteger(run))throw Error('无效历史标识')
  if(write){
    fs.mkdirSync(new URL('reviews/',import.meta.url),{recursive:true})
    fs.writeFileSync(new URL(file,import.meta.url),lines.join('\n')+'\n')
  }
  return {file,run,monthsObserved:months.size,fullMonths,basicMonths:months.size-fullMonths,records:notes.length,years:annual.length,...brief(last,first)}
}
