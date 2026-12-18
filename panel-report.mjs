import fs from 'node:fs'
import path from 'node:path'
import {dateKey} from './history.mjs'
import {reportBody,reportFile} from './panel-format.mjs'
import {indicators} from './steward.mjs'
import {isDecision,describe,outcome} from './decisions.mjs'

const metrics=[['gdp','国内生产总值'],['sol','生活水平'],['unemployed','失业人口'],['reserves','国库储备'],
  ['weekly','周结余'],['admin','行政净额'],['literacyPct','识字率 %'],['legitimacy','合法性']]
const number=x=>Number.isFinite(x)?x.toLocaleString('en-US',{maximumFractionDigits:2}):'—'
const day=x=>String(x).replace(/^(\d{4})(\d\d)(\d\d)$/,'$1.$2.$3')
export function panelData(db,run){
  const latest=db.latest()
  if(!latest||latest.run!==run)throw Error('面板局号已变化')
  const until=latest.day
  const all=db.observations(run,until-40000),first=all[0],last=all.at(-1)
  const from=dateKey(first.date),a=indicators(first),b=indicators(last)
  const archive=db.notes(run).filter(x=>x.day<=until&&(x.description||x.strategy?.goal||isDecision(x.op,x.args)))
  const events=archive.filter(x=>x.day>=from)
  const data={archive:first.country+' · 第 '+run+' 局 · 全局 '+archive.length+' 条决策 · 新至旧',country:first.country,period:first.country+' · 第 '+run+' 局   '+day(from)+' — '+day(until),
    coverage:events.length+' 条决策 · '+events.filter(x=>x.why).length+' 条理由 · '+(until-from<40000?'不足四年':'近四年')}
  metrics.forEach(([k,title],i)=>{
    data['stat'+i]=title+'       '+number(a[k])+'   →   '+number(b[k])
  })
  data.ledger=archive.reverse().map(item=>{
    const description=item.strategy?.goal?'战略 '+item.strategy.goal:item.description||describe(item)
    return [day(item.day)+'  '+outcome(item)+'  '+description,
      item.why?'理由   '+item.why:item.error?'报错   '+item.error:'未附理由']
  })
  if(!archive.length)data.ledger.push(['还没有记录到决策。'])
  data.story=Object.values(db.memory(run).recaps??{}).filter(r=>r.until<=until)
    .sort((x,y)=>y.from-x.from).map(r=>[day(r.from)+' — '+day(r.until),r.summary])
  if(!data.story.length)data.story.push(['尚无四年总结。每满四年由执政 Agent 撰写。'])
  return data
}
export function publishPanel(db,folder,country){
  const row=db.actionAnchor(country)
  if(row.run==null)return
  const conf=db.db.prepare("SELECT json_extract(snapshot,'$.panel.reports') AS enabled FROM turns WHERE run=? AND json_type(snapshot,'$.sites')='array' ORDER BY day DESC LIMIT 1").get(row.run)
  if(conf?.enabled==null)return
  const dest=path.join(folder,reportFile)
  const body='\uFEFF'+reportBody(conf.enabled?panelData(db,row.run):{})
  if(!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==body)fs.writeFileSync(dest,body)
  if(conf.enabled)return row.run
}
