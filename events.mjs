import fs from 'node:fs'
import {letters} from './bindings.mjs'
import {effectDetails,enrichedHints} from './effects.mjs'

let catalog
export function canDeferWindow(id){
  if(id==='vle_sample.1')return true
  catalog??=JSON.parse(fs.readFileSync(new URL('./events.json',import.meta.url),'utf8'))
  return catalog[id]?.staticWindow===true
}
export function eventTitle(id){
  catalog??=JSON.parse(fs.readFileSync(new URL('./events.json',import.meta.url),'utf8'))
  return catalog[id]?.title??id
}
export function eventRows(data){
  return Array.from(data.matchAll(/VLE3;([0-8]);(\w+\.\d+);([A-Z0-9_]+);([^;\r\n]+);(\d+);(paused|running);(?:(-?\d+);([01]);)?!\r?\n/g),
    ([,mode,id,country,date,count,state,days,toggle])=>({mode:+mode,id,country,date,count:+count,paused:state==='paused',...days!=null?{daysLeft:+days,canResume:toggle==='1'}:{}}))
}
export function describe(row){
  catalog??=JSON.parse(fs.readFileSync(new URL('./events.json',import.meta.url),'utf8'))
  const def=catalog[row.id]
  const aligned=def&&def.options.length===row.count
  const result={id:row.id,country:row.country,date:row.date,count:row.count,paused:row.paused,
    title:def?.title??row.id,candidates:def?.options.map((o,i)=>{
      const {label,letter,conditional}=o
      const details=effectDetails(row.id,o,i)
      const {manual,warnings}=details
      const hints=enrichedHints(o,details)
      return {...(aligned&&letter&&!manual?{letter}:{}),label,hints:hints.slice(0,4),...hints.length>4?{more:hints.length-4}:{},manual,warnings,...(conditional?{conditional}:{} )}
    })??[]}
  if(!aligned||!result.candidates.some(o=>o.letter))result.manual=true
  return result
}
export function sameEvent(a,b){
  return ['id','country','date','count'].every(k=>a?.[k]===b?.[k])
}
export function pickMode(event,letter){
  if(!event?.paused||!letters.includes(letter)||!describe(event).candidates.some(o=>o.letter===letter))
    throw Error('事件未暂停、可见选项数不符或缺少唯一静态标签，请手动核实')
  return 3+letters.indexOf(letter)
}
