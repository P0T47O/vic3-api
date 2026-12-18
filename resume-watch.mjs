import {Reader} from './api.mjs'
import {eventRows} from './events.mjs'

// Only observe bytes appended since this resume. A monthly, manual or
// emergency snapshot also contains VLE1;E, so require the full typed frame.
export function resumeWatch(file,country){
  const reader=new Reader(file)
  let end,alert,popup
  const read=data=>{
    for(const line of data.split('\n').slice(0,-1)){
      if(line.includes('VLE3;')){
        const e=eventRows(line+'\n').find(x=>x.country===country&&x.mode===0)
        if(e)popup=e
      }
      if(!line.includes('VLE1;'))continue
      const prev=reader.last
      reader.line(line)
      const s=reader.last
      if(!s||s===prev||s.country!==country)continue
      if(s.reason==='end')end=s
      if(['default','revolution','diplomacy'].includes(s.reason))alert=s
    }
    return end||alert||popup?[true]:[]
  }
  return {read,get end(){return end},get alert(){return alert},get popup(){return popup}}
}

export function resolveStop(state,watch,events,pendingTurn){
  const base={state,date:state.date,baselineMissing:true,pendingTurn,inbox:events}
  if(!state.paused)throw Error('未确认停表，勿重复启动')
  if(events.length)return {...base,status:'event',event:events[0],next:'inbox'}
  if(pendingTurn)return {...base,status:watch.alert?'attention':'interrupted',
    alert:watch.alert?.reason,next:'finish'}
  if(watch.end?.country===state.country&&watch.end.date===state.date)
    return {...base,status:'ended',event:null}
  return {...base,status:'interrupted',next:'probe',reason:'未核对到同一日期的回合结束快照，勿重复启动'}
}
