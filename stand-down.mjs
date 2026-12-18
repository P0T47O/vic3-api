import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {numeric} from './diplomacy.mjs'
import {cleanText} from './event-tooltip.mjs'

function check(x,msg='复员数据不完整'){if(!x)throw Error(msg)}
const rows=(all,key)=>all.filter(r=>r[0]===key).map(r=>r.slice(1))
function bit(x){check(x==='1'||x==='0');return x==='1'}
export function standDownReport(all){
  const header=rows(all,'standDown')
  check(header.length===1&&header[0].length===4)
  const [wars,plays,armies,fleets]=header[0].map(numeric)
  const units=[]
  const ids=new Set()
  for(const [key,count] of [['army',armies],['fleet',fleets]]){
    const members=rows(all,'stand_'+key)
    check(members.length===count)
    for(const [id,title,active,enabled] of members){
      check(/^\d+$/.test(id)&&!ids.has(id)&&title)
      ids.add(id)
      if(!bit(active))continue
      const unit={id,name:cleanText(title),action:key==='army'?'demobilize':'recall',allowed:bit(enabled)}
      if(key==='fleet'){
        const missions=rows(all,'stand_mission').filter(x=>x[0]===id)
        check(missions.length===1&&missions[0][1])
        unit.mission=cleanText(missions[0][1])
      }
      units.push(unit)
    }
  }
  units.sort((a,b)=>Number(a.id)-Number(b.id))
  const report={wars,plays,units}
  const stamp=createHash('sha256').update(JSON.stringify([COUNTRY,report])).digest('hex').slice(0,16)
  return {...report,stamp}
}

export async function standDown([id,stamp,...rest],{read,once}){
  const inspect=async()=>standDownReport(await read('standDown'))
  const before=await inspect()
  if(!id)return before
  check(!before.wars&&!before.plays,'仍有战争或博弈，停止战后复员')
  check(before.stamp===stamp&&rest.every(x=>x==null),'请先核对 standDown 并传入最新 stamp')
  const unit=before.units.find(x=>x.id===id)
  check(unit?.allowed,'编队不在可复员或撤回列表')
  await once('stand_'+unit.action,{chosen:id,...unit.mission?{kind:unit.mission}:{}})
  const after=await inspect()
  return {id,action:unit.action,confirmed:!after.units.some(x=>x.id===id),after}
}
