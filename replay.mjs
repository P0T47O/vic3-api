import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {alerts,guard} from './analysis.mjs'
import {History,dateKey} from './history.mjs'
import {autoRun,inbox} from './planner.mjs'
import {stewardPlan} from './govern.mjs'
import {COUNTRY} from './country.mjs'
import {monthLengths} from './turn-calendar.mjs'

// No game connection. The timeline is fixed, so this measures notification behaviour only.
export function timeline(db,run,start,months){
  guard(Number.isInteger(months)&&months>0&&months<=1200,'月数无效')
  const query=db.prepare("SELECT snapshot FROM turns WHERE run=? AND day=? AND json_type(snapshot,'$.sites')='array'")
  const result=[]
  let day=start
  for(let i=0;i<=months;i++){
    const row=query.get(run,day)
    guard(row,'缺少完整调查 '+day)
    const s=JSON.parse(row.snapshot)
    guard(s.country===COUNTRY&&dateKey(s.date)===day,'国家或日期不匹配')
    result.push(s)
    const month=Math.floor(day/100)%100
    day=(Math.floor(day/100)+(month===12?89:1))*100+Math.min(day%100,monthLengths[month%12])
  }
  return result
}
export async function replay(rows,govern){
  const db=new History(':memory:')
  let i=0,calls=0,chars=0
  const delivered=new Set(),critical=[]
  const scan=()=>rows[i]
  const step=async()=>({status:'ended',from:rows[i].date,date:rows[++i].date})
  for(let j=1;j<rows.length;j++){
    for(const risk of alerts(rows[j],rows[j-1],'core',rows[j-2]))if(risk.urgent)critical.push(j+' '+risk.type+' '+risk.value)
  }
  try{
    while(i<rows.length-1){
      const n=Math.min(3,rows.length-1-i)
      const result=govern?await stewardPlan('govern',[n],{
        history:f=>f(db),autoRun,inbox,survey:scan,
        send:async req=>{guard(req.command==='inbox','未知模拟请求');return [['inbox',COUNTRY,'0']]},
        execute:async op=>{
          if(op==='probe')return {country:COUNTRY,date:rows[i].date,paused:true}
          guard(op==='step','离线回放禁止执行其他操作')
          return step()
        }
      }):await autoRun(n,{mode:'core',scan,step,getEarlier:()=>rows[i-2],pending:async()=>[]})
      calls++
      chars+=JSON.stringify(result).length
      for(const a of result.alerts??[]){
        const [type,value]=Array.isArray(a)?a:[a.type,a.value]
        delivered.add(i+' '+type+' '+value)
      }
      guard(result.completed>0,'回放遇到需先处理的阻塞 '+JSON.stringify(result))
    }
    return {calls,chars,urgent:critical.length,missed:critical.filter(x=>!delivered.has(x))}
  }finally{db.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2).map(Number)
  const db=new DatabaseSync(fileURLToPath(new URL('./history.sqlite',import.meta.url)),{readOnly:true})
  try{
    const rows=timeline(db,...args)
    const auto=await replay(rows,false),govern=await replay(rows,true)
    console.log(JSON.stringify({country:COUNTRY,from:rows[0].date,to:rows.at(-1).date,auto,govern}))
    if(govern.missed.length)process.exitCode=1
  }finally{db.close()}
}
