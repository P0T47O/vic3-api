import {Reader} from './api.mjs'
import {connectSky,checkpoint} from './control.mjs'
import {describe} from './events.mjs'
import {setTimeout as sleep} from 'node:timers/promises'

// Serialize the full turn. A native popup interrupts the existing clock.
export function session(file,action,{resumeTurn,finish,record,canFinish}={}){
  const r=new Reader(file)
  let busy=false
  const query=(...args)=>r.refresh().query(...args)
  async function step(mode,seconds){
    if(!['start','again','continue','selftest'].includes(mode)||!Number.isInteger(seconds)||seconds<1||seconds>900)
      throw Error('请指定 start、again、continue 或 selftest，等待范围 1 到 900 秒')
    const previous=r.refresh().last
    const testAck=mode==='selftest'?checkpoint(file):null
    const ignore=r.popup
    let base,acknowledged=0
    if(mode==='continue'){
      if(!r.baseline&&finish&&!r.closed&&!r.pending&&!r.problem){
        // A cold load may already have produced manual snapshots. Only the
        // live timer and empty inbox can authorise resuming in that case.
        const safe=canFinish?await canFinish():!r.popup&&!r.last
        if(safe)return await finish(seconds)
      }
      if(!r.baseline||r.closed||r.pending||r.problem)throw Object.assign(Error('没有可安全继续的回合，请核实 probe、inbox 和计时，勿重复启动'),{code:'TURN_NOT_RESUMED'})
      const state=await action('probe')
      if(state.country!==r.baseline.country)throw Error('国家已变化')
      base=r.baseline
      acknowledged=r.alerts.length
    }else{
      const receipt=await action(mode==='selftest'?'selftest':'start')
      r.refresh()
      if(receipt.startSnapshot&&!r.pending&&!r.closed&&!r.problem&&(!r.last||r.last===previous)){
        r.useConfirmedStart(receipt.startSnapshot)
      }
      if(!r.last)throw Error('已收到启动回执但快照缺失，请先查 inbox 和 step continue，勿重复启动')
      const summary=r.query('summary')
      if(r.pending||r.last===previous||summary.closed||receipt.country!==summary.country||
        receipt.date!==summary.date||r.last.reason!=='start'||!receipt.paused)
        throw Error('未确认同一国家、日期的新快照，已中止')
      base=r.last
      record?.(base)
    }
    try{await (resumeTurn?resumeTurn():action('resume'))}catch(e){
      // An event can pause again before resume's verification probe arrives.
      r.refresh()
      if((!r.popup||r.popup===ignore)&&r.last?.reason!=='end')throw e
    }
    let result=await r.wait(seconds,acknowledged,{ignore})
    if(result.status==='timeout'&&seconds>=30)result=await r.wait(8,acknowledged,{ignore})
    if(result.status==='timeout')return {...result,reason:'等待超时，可能有事件暂停，游戏也可能仍在运行'}
    const report=result.turn??result
    if(report.country!==base.country||report.from!==base.date)throw Error('报告与本次回合不匹配')
    if(report.status==='ended'&&r.last?.date===report.date)record?.(r.last)
    if(!result.event&&report.status==='running'&&report.alerts?.length>acknowledged&&resumeTurn){
      const state=await action('pause')
      return {status:'attention',turn:report,state}
    }
    if(testAck&&report.status==='ended'&&(!result.event||result.event.id==='vle_check.1')){
      const until=Date.now()+3000
      while(Date.now()<until){
        const ack=testAck().find(x=>x.op==='checked_b'&&x.country===report.country&&x.date===report.date)
        if(ack){
          r.refresh()
          return r.popup?{status:'event',event:describe(r.popup),turn:report,selftest:ack.op}:{...report,selftest:ack.op,paused:ack.paused}
        }
        await sleep(80)
      }
      throw Error('同日测试未收到选项结算回执，请核对事件窗口')
    }
    if(result.event){
      if(!resumeTurn)return result
      // A popup log can precede the actual clock stop. The inbox receiver
      // only runs while paused. pause probes first and never resumes time.
      const state=await action('pause')
      if(!state.paused||state.country!==base.country)throw Error('事件停表未确认，请查 probe，勿重发推进')
      // A burst of event localization logs can evict the start snapshot while
      // pause is being acknowledged. Preserve the observed event, never start
      // another turn or infer completion from the pause date.
      r.refresh()
      if(!r.last&&!r.closed&&!r.problem&&!r.pending){
        return {...result,baselineMissing:true,next:'inbox',stoppedAt:state.date}
      }
      const latest=r.query('turn')
      if(report.status==='running'&&latest.status==='ended'&&latest.from===base.date&&latest.country===base.country){
        if(r.last?.reason==='end')record?.(r.last)
        result.turn=latest
      }
      return result
    }
    if(report.status==='ended'){
      // HUD normally stops the clock. This idempotent fallback never toggles a paused game.
      if(resumeTurn)await sleep(400)
      const state=await action('pause')
      if(!state.paused||state.country!==base.country)throw Error('静默回合结束，尚未确认停表')
      if(state.date!==report.date)report.stoppedAt=state.date
      if(r.refresh().popup&&r.popup!==ignore&&r.popup.country===base.country)
        return {status:'event',event:describe(r.popup),turn:report}
    }
    return report
  }
  const run=async(op,arg,seconds=90)=>{
    if(busy)throw Error('本连接仍在执行上一条命令')
    busy=true
    try{
      if(op==='step')return await step(arg??'start',seconds)
      if(op==='choose'){
        const sent=await action('choose',arg)
        await sleep(300)
        const next=r.refresh().popup
        if(next&&next.country===arg.event.country)return {...sent,next:describe(next)}
        return sent
      }
      if(op!=='snapshot')return await action(op,arg)
      if(arg!==undefined)throw Error('多余参数')
      const previous=r.refresh().last
      const receipt=await action('snapshot')
      const summary=query('summary')
      if(r.pending||r.last===previous||summary.closed||receipt.country!==summary.country||
        receipt.date!==summary.date||r.last.reason!=='manual')
        throw Error('未确认同一国家、日期的新快照，已中止')
      record?.(r.last)
      return summary
    }finally{busy=false}
  }
  return {query,run,continuation(){
    r.refresh()
    if(r.problem||r.closed||r.pending)return 'probe'
    return r.baseline?'step continue':'finish'
  }}
}
export const connectGame=(sky,window,file,opts)=>session(file,connectSky(sky,window,file,opts))
