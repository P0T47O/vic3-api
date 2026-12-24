import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'
import {channels,commands,packet} from './wire-format.mjs'
import {collectCensus} from './census-batches.mjs'
import {deathRows,deathNotice} from './national-notices.mjs'
import {reformNotice} from './reform-window.mjs'
import {logPath,Reader} from './api.mjs'
import {connect,checkpoint,receipts} from './control.mjs'
import {eventRows,eventTitle} from './events.mjs'
import {splitWhy,inheritReason,decisionRecord,isDecision} from './decisions.mjs'
import {session} from './session.mjs'
import {invitations} from './agitators.mjs'
import {nationalReport} from './national-notices.mjs'
import {details,resolveBatch} from './agenda.mjs'
import {randomBytes} from 'node:crypto'
import {supported,runOps,inspectScripts} from './ops.mjs'
import {plannerOps,plan,inbox} from './planner.mjs'
import {withHistory} from './history.mjs'
import {review} from './review.mjs'
import {recapDue} from './chronicle.mjs'
import {publishPanel} from './panel-report.mjs'
import {resumeWatch,resolveStop} from './resume-watch.mjs'
import {COUNTRY} from './country.mjs'
import {pmGuidance} from './pm-manager.mjs'
import {petition,parseJournalLive,mergeJournal,journalButton} from './journal.mjs'
import {petitions,rice,enrichEvent} from './event-trace.mjs'
import {tooltips,eventHeader} from './event-tooltip.mjs'
import {eventOutput} from './event-output.mjs'
import {acquire,lockStatus,recoverLock,planArgument} from './wire-local.mjs'
const journalTitles=JSON.parse(fs.readFileSync(new URL('./journal.json',import.meta.url)))

const root=fileURLToPath(new URL('./vic3_local_economy/',import.meta.url))
const lockPath=path.join(root,'..','wire.lock')
const full=(kind,op)=>'\uFEFF'+packet(kind,op)+'\n'
const parse=data=>[...receipts(data),...eventRows(data)]
const direct=['pause','resume','speed1','speed2','speed3','speed4','speed5']
const eventMode={event:1,arm_event:2,choose_a:3,choose_b:4,choose_c:5,choose_d:6,choose_e:7,choose_f:8}
export function writer(kind,folder=root){
  if(!Object.hasOwn(channels,kind))throw Error('通道无效')
  const dst=path.join(folder,channels[kind])
  return op=>{
    const body=full(kind,op)
    const fd=fs.openSync(dst,'r+')
    try{
      const data=Buffer.from(body,'utf8')
      fs.writeFileSync(fd,data)
      fs.ftruncateSync(fd,data.length)
      fs.fsyncSync(fd)
    }finally{fs.closeSync(fd)}
  }
}
function verifyIdle(folder){
  for(const [k,f] of Object.entries(channels)){
    if(fs.readFileSync(path.join(folder,f),'utf8').trim()!==packet(k,'idle').trim())
      throw Error('通道不在空闲状态，停止并检查 '+k)
  }
}
function wireTimeout(fallback){
  const value=process.env.VIC3_WIRE_TIMEOUT_MS
  if(!value)return fallback
  if(!/^\d+$/.test(value)||Number(value)<1000||Number(value)>60000)throw Error('VIC3_WIRE_TIMEOUT_MS 必须是 1000 至 60000 的整数')
  return Number(value)
}
export async function pulse(kind,op,{file=logPath(),folder=root,timeout=wireTimeout(4500)}={}){
  if(!commands.includes(op)||op==='idle')throw Error('没有这个命令')
  verifyIdle(folder)
  const set=writer(kind,folder)
  const read=checkpoint(file,parse,{rotationGraceMs:400})
  let result,reset=false
  try{
    set(op)
    const until=Date.now()+(direct.includes(op)?450:timeout)
    while(Date.now()<until){
      await sleep(50)
      const rows=read()
      result=rows.find(r=>op==='commit'?r.op?.startsWith('sent_'):
        Object.hasOwn(eventMode,op)?r.mode===eventMode[op]:r.op===op)
      if(result)break
    }
  }finally{set('idle')}
  if(result||direct.includes(op)){
    const until=Date.now()+timeout
    while(Date.now()<until){
      await sleep(60)
      if(read().some(r=>r.op==='idle'&&r.country===(op==='probe'?result?.country:COUNTRY))){reset=true;break}
    }
  }
  if(!result&&!direct.includes(op))throw Error(kind+' 未收到 '+op+' 回执，指令文件已复位，不自动重试')
  if(!reset)throw Error(kind+' '+op+' 未确认空闲，已复位文件，勿重复操作')
  return result??{op,reset}
}
export async function exchange(request,opts){
  if(request.command==='census')return collectCensus(part=>exchangeOne(part,opts))
  return exchangeOne(request,opts)
}
async function exchangeOne(request,{file=logPath(),folder=root,timeout=wireTimeout(3500)}={}){
  verifyIdle(folder)
  const set=writer('loc',folder),token='r'+randomBytes(6).toString('hex')
  const rows=[]
  const launch=['run_turn','run_batch'].includes(request.command)
  const identityChange=['nation_form','national_take','lab_tag'].includes(request.command)
  const identityReceipt=()=>identityChange&&rows.length===1&&rows[0][0]===(request.command==='lab_tag'?'lab_tag_'+request.chosen:'once')
  const nativeDetail=['person_detail','person_preview','national_detail','campaign_detail','nation_detail'].includes(request.command)
  const capture=['census','politics_scan'].includes(request.command)?new Reader(file):null
  let reset=false,launched=false
  let raw=''
  const read=checkpoint(file,(data,chunk)=>{
    if((nativeDetail||['options','bankruptcy','journal_live','proposals','actions','draft','ownership','companies','company_candidates','charters','interests','nationalize_quote'].includes(request.command))&&raw.length<2097152)raw+=chunk
    if(capture)for(const line of data.split('\n').slice(0,-1))if(line.includes('VLE1;'))capture.line(line)
    if(request.command==='inbox')for(const e of eventRows(data)){
      if(e.mode===1&&e.country===COUNTRY&&e.paused)rows.push(['popup',e.id,e.count,e.date,e.daysLeft,e.canResume])
    }
    for(const [,key,op,body] of data.matchAll(new RegExp('VLE5;(\\w+);(\\w+);'+COUNTRY+';([^\\r\\n]*?);!\\r?\\n','g')))
      if(key===token)rows.push([op,...body.split(';')])
    for(const r of receipts(data)){
      if(r.op==='idle'&&(r.country===COUNTRY||identityReceipt()&&(request.command!=='lab_tag'||r.country===request.chosen)))reset=true
      if(r.country===COUNTRY&&r.op==='launched')launched=true
    }
    return []
  },{rotationGraceMs:400})
  try{
    set({...request,token,actor:COUNTRY})
    const until=Date.now()+timeout
    while(Date.now()<until&&!rows.length){await sleep(50);read()}
    if(rows.length&&rows[0][0]!=='acted')await sleep(['people_list','person_detail','person_preview','national_list','national_detail','campaigns','campaign_detail','nation_list','nation_detail','transfer_status','transfer_units','transfer_audit','article_status','article_options','article_review','formation_status','straits','foreign_site','election','lobbies','colonial','overseas','colonies','landing','invasions','standDown','peace','readiness','leaders','casus','play','goals','sways','seas','sea_target','missions','theater','warScore','battles','orders','fronts','draft','draft_check','seek','treaties','country','countries','subjects','interests','projection','power_bloc','actions','bill','diplomacy','proposals','journal_live','petition_buttons','decrees','institutions','queue','privateQueue','states','incorporation','ownership','nationalize_quote','companies','company_candidates','charters','options','inbox','agitators','census','politics_scan','census_sites','flows','researchQueue','movements','cabinet','formations','shipQueue','templates','legislation'].includes(request.command)?650:140)
    read()
    reset=false
  }finally{set('idle')}
  const end=Date.now()+timeout
  while(Date.now()<end&&(!reset||launch&&!launched)){await sleep(50);read()}
  if(launch&&(!launched||rows.length!==1||rows[0][0]!=='armed'))throw Error('未确认回合启动，检查待完成的回合与暂停状态')
  if(!rows.length||!reset)throw Error(request.command+(!rows.length?' 无匹配回执':' 未确认复位')+'，请核实游戏状态，不自动重试')
  if(request.command==='options'){
    rows.native=tooltips(raw,token,COUNTRY,request.event_id)
    rows.header=eventHeader(raw,token,COUNTRY,request.event_id)
  }
  if(['bankruptcy','journal_live','proposals','actions','draft','ownership','companies','company_candidates','charters','interests','nationalize_quote'].includes(request.command)){rows.raw=raw;rows.token=token}
  if(nativeDetail){rows.raw=raw;rows.token=token}
  if(identityReceipt()){
    try{rows.player=await pulse('loc','probe',{file,folder,timeout})}catch{rows.player=null}
  }
  if(capture){
    if(capture.problem||capture.pending||capture.last?.reason!=='manual')throw Error(capture.problem??'本次经济快照不完整')
    rows.snapshot=capture.last
  }
  return rows
}
export function createWire(kind='loc',file=logPath(),opts={}){
  if(kind!=='loc')throw Error('仅支持 loc 热加载')
  const send=op=>pulse(kind,op,{file,...opts})
  const action=connect({file,timeout:1000,dispatch:send})
  const heldStep=Symbol('heldStep')
  let batchClock=false
  const resumeTurn=()=>exchange({command:batchClock?'run_batch':'run_turn'},{file,...opts})
  async function finish(seconds=90){
    const check=await inspectStop()
    if(check.events.length)return {status:'event',event:check.events[0],inbox:check.events,pendingTurn:check.pendingTurn,next:'inbox'}
    if(!check.pendingTurn)throw Error('当前没有待完成计时，勿重复接续')
    const watch=resumeWatch(file,COUNTRY)
    const start=checkpoint(file,watch.read,{rotationGraceMs:400})
    // The mod will only arm this command if its original turn timer still exists.
    await resumeTurn()
    const deadline=Date.now()+seconds*1000
    while(Date.now()<deadline){
      await sleep(150)
      if(!start().length)continue
      await sleep(450)
      const state=await action('pause')
      start()
      const {events,pendingTurn}=await inspectStop()
      if(watch.end)withHistory(db=>db.save(watch.end))
      return resolveStop(state,watch,events,pendingTurn)
    }
    throw Error('未收到结束或事件标记，请核实暂停状态')
  }
  async function inspectStop(){
    const rows=await exchange({command:'inbox'},{file,...opts})
    const events=inbox(rows),pending=rows.find(r=>r[0]==='inbox')?.[2]
    if(!['0','1'].includes(pending))throw Error('无法确认当前回合计时，勿重复启动')
    return {events,pendingTurn:pending==='1'}
  }
  const canFinish=async()=>{
    const {events,pendingTurn}=await inspectStop()
    return !events.length&&pendingTurn
  }
  const client=session(file,action,{resumeTurn,finish,canFinish,record:s=>withHistory(db=>db.save(s))})
  let readDeaths,deaths,deathGap
  function pollDeaths(){
    if(!readDeaths)return
    try{for(const d of readDeaths())deaths.set(JSON.stringify([d.date,d.id]),d)}
    catch{deathGap=true;readDeaths=undefined}
  }
  async function execute(op,...input){
    pollDeaths()
    const {args,why}=splitWhy(input)
    if(why&&!isDecision(op,args)&&!['batch','resolve','strategy','remember'].includes(op))throw Error('仅决策操作支持 --why')
    const meta={why}
    // select --continue can advance to a later snapshot before dispatch returns.
    const anchor=op==='select'&&args.includes('--continue')?withHistory(db=>db.actionAnchor(COUNTRY)):null
    const audit=(result,error)=>withHistory(db=>{
      const data=decisionRecord(op,args,meta,result,error)
      db.recordAction(anchor??db.actionAnchor(COUNTRY),data)
    })
    const record=(['personAct','decision','movement','formNation','unifySupport','transfer','article','incorporate','privatize','nationalize','createCompany','removeCompany','charter','embargo','rivalry','expelDiplomats','interact'].includes(op)&&isDecision(op,args))||['step','finish','choose','expand','downsize','top','bottom','drop','research','enqueue','dequeue',
      'enact','withdraw','tax','wage','select','consumption','tariff','subsidy','improve','stop_improving','damage','stop_damaging','switch',
      'disband','replaceShips','invest','straitSet','leaveTreaty','cancelLanding','colonize','conquer','invade','colony','standDown','peace','assign','unassign','provision','unitType','priority','raise','playStart','addGoal','primary','sway','deploy','order','patrol','recall','draft','decree','institution','invite','subsidize','petition','journalClick','proposal','work','cabinet','mobilize','demobilize','recruit','upgradeUnit','supply','ship'].includes(op)
    let result
    try{result=await dispatch(meta,op,...args)}
    catch(e){
      try{audit(undefined,e.message)}catch{}
      throw e
    }
    if(record){
      try{audit(result)}
      catch(e){throw Error('操作已返回，记录失败，勿重试。'+e.message)}
    }
    return result
  }
  async function dispatch(meta,op,arg,secs,...rest){
      if(['inbox','resolve','invite','agitators'].includes(op)){
        const state=await action('probe')
        if(!state.paused||state.country!==COUNTRY)throw Error('请确认国家并在暂停后查询事件，运行中请等待原回合结束或执行 pause')
      }
      if(op==='resolve'){
        if(secs!=null&&secs!=='--continue'||rest.length)throw Error('用法 resolve "@choices.json" [--continue]')
        if(arg==null){
          const {events,pendingTurn}=await inspectStop()
          return {events,pendingTurn,eventDetails:await details(events,id=>execute('options',id))}
        }
        const result=await resolveBatch(arg,inspectStop,inheritReason(execute,meta.why))
        if(result.status!=='resolved')return result
        const next=result.inbox.length?'inbox':result.pendingTurn?client.continuation():null
        if(secs!=='--continue'||!['finish','step continue'].includes(next))return {...result,next}
        try{
          const continued=next==='finish'?await finish():await execute('step','continue',120)
          return continuedSelection(result,continued,inspectStop,client.continuation)
        }catch(e){return {...result,warning:e.message,next:'probe',pendingTurn:null}}
      }
      if(op==='step'&&rest[0]===heldStep){
        batchClock=true
        try{return await dispatch({},'step',arg,secs)}finally{batchClock=false}
      }
      if(op==='ogas'){
        if(arg&&arg!=='status')throw Error('用法 ogas [status]')
        const {country,date,pmManager}=await action('probe')
        return {country,date,...pmGuidance(pmManager)}
      }
      if(op==='petition')return petition(arg,secs,{journal:()=>execute('journal'),send:req=>exchange(req,{file,...opts})})
      if(op==='journalClick')return journalButton(arg,secs,{readJournal:t=>execute('journal',t),send:req=>exchange(req,{file,...opts})})
      if(plannerOps.includes(op))return plan(op,[arg,secs,...rest],{heldStep,continuation:client.continuation,send:req=>exchange(req,{file,...opts}),why:meta.why,execute:op==='batch'?inheritReason(execute,meta.why):execute})
      if(op==='journal'){
        const state=await client.run('snapshot')
        const result=client.query('journal')
        if(result.country!==state.country||result.date!==state.date)throw Error('日志条目与本次快照不符')
        try{
          const req={command:'journal_live',index:'0',...(arg&&/^[1-9]\d?$/.test(String(arg))?{index:String(arg)}:arg?{chosen:journalTitles[arg]??String(arg)}:{})}
          const rows=await exchange(req,{file,...opts})
          return mergeJournal(result,parseJournalLive(rows,rows.raw,rows.token,COUNTRY))
        }catch(e){
          if(!arg&&e.message.includes('journal_live 无匹配回执'))return result
          throw e
        }
      }
      if(op==='midtest'){
        const rows=await exchange({command:'midtest'},{file,...opts})
        if(rows.length!==1||rows[0][0]!=='midtest')throw Error('测试事件排期未确认')
        return await client.run('step','start',90)
      }
      if(op==='finish')return await finish()
      if(supported.includes(op)){
        const rawArgs=[arg,secs,...rest]
        const autoContinue=op==='select'&&rawArgs.includes('--continue')
        const args=rawArgs.filter(x=>!['--continue','--full'].includes(x))
        if(op==='options'&&!args[0])args[0]=(await send('event')).id
        const result=await runOps(op,args,async req=>{
          const rows=await exchange(req,{file,...opts})
          if(op==='select'&&req.command==='options')meta.title=rows.header?.title||eventTitle(arg)
          return rows
        })
        if(op==='personAct'&&result.attempted){
          try{Object.assign(result,await inspectStop())}
          catch{result.inboxUnknown=true}
        }
        if(op==='options'&&!result.count){
          const {events,pendingTurn}=await inspectStop()
          return {...result,status:events.some(e=>e.id===args[0])?'unresolved':events.length?'changed':'noPopup',
            pendingTurn,inbox:events,next:events.length?'inbox':pendingTurn?client.continuation():'probe'}
        }
        if(op==='options'&&[petitions,rice].includes(result.id)){
          const {events}=await inspectStop()
          const log=new Reader(file).refresh()
          const enriched=enrichEvent(result,events,log.closed?new Map():log.traces,COUNTRY)
          Object.defineProperty(enriched,'wireOptions',{value:result.options})
          return enriched
        }
        if(op!=='select')return result
        try{
          const rows=await exchange({command:'inbox'},{file,...opts})
          const remaining=inbox(rows),pendingTurn=rows.find(r=>r[0]==='inbox')[2]==='1'
          if(autoContinue&&!remaining.length&&pendingTurn){
            const action=client.continuation()
            if(action==='probe')return {...result,pendingTurn,inbox:remaining,next:'probe'}
            const continued=action==='finish'?await finish():await dispatch({},'step','continue',120)
            return continuedSelection(result,continued,inspectStop,client.continuation)
          }
          return {...result,pendingTurn,inbox:remaining,next:remaining.length?'inbox':pendingTurn?client.continuation():null}
        }catch(e){return {...result,pendingTurn:null,next:'inbox',warning:e.message}}
      }
      if(op==='sample'){
        const p=await action('probe')
        if(!p.paused)throw Error('请先暂停')
        return await send('sample')
      }
      const result=await client.run(op,arg,secs)
      if(op==='probe')return {...result,...pmGuidance(result.pmManager)}
      if(op==='step'&&result.status==='ended'&&!result.baselineMissing){
        const {events,pendingTurn}=await inspectStop()
        if(events.length)return {status:'event',event:events[0],turn:result,pendingTurn,inbox:events,next:'inbox'}
        if(pendingTurn)return {status:'interrupted',turn:result,pendingTurn,next:client.continuation()}
      }
      return result
  }
  return {query:client.query,async run(...args){
    const release=acquire(lockPath)
    try{
      let priorOffices
      if(['step','finish','auto','govern','select','resolve','personAct'].includes(args[0])){
        deaths=new Map()
        try{priorOffices=withHistory(db=>{
          const last=db.latest()
          if(last?.s.country===COUNTRY)return db.memory(last.run).nationalBaseline?.offices
        })}catch{/* An unavailable name cache must never prevent gameplay. */}
        try{readDeaths=checkpoint(file,data=>deathRows(data,COUNTRY))}
        catch{deathGap=true}
      }
      const result=await execute(...args)
      // Only standalone steps need an extra sample. govern/auto already poll the census.
      if(args[0]==='step'&&result.status==='ended'&&!result.stoppedAt&&result.date){
        try{
          const agitators=await execute('agitators')
          withHistory(db=>{
            const row=db.latest()
            if(row?.s.country!==COUNTRY||row.s.date!==result.date)return
            const list=invitations()
            list.observe({agitators,date:result.date},db.memory(row.run).inviteableKeys)
            const save=p=>db.remember(row.run,p)
            const reform=reformNotice({...row.s,freeReform:agitators.freeReform},{read:()=>db.memory(row.run),update:save})
            if(reform)result.freeReform={...agitators.freeReform,advice:reform.reason}
            Object.assign(result,list.report(save),nationalReport(agitators.national,db.memory(row.run).nationalBaseline,save))
          })
        }catch(e){result.agitatorsWarning=e.message}
      }
      if(args[0]==='govern'){
        try{
          withHistory(db=>{
            const row=db.survey()
            if(row?.s.country===COUNTRY)review(db,row.run)
          })
        }catch(e){result.reportError=e.message}
      }
      if(!result?.tagChanged&&(['recap','step','finish','brief','govern','schedule','economy','batch','resolve','strategy','auto'].includes(args[0])||isDecision(args[0],args.slice(1)))){
        try{withHistory(db=>{
          const run=publishPanel(db,opts.folder??root,COUNTRY)
          if(run&&['brief','govern','step','finish','auto','recap'].includes(args[0])){
            const due=recapDue(db,run)
            if(due)result.recapDue=due
          }
        })}
        catch(e){process.stderr.write('战报同步失败，勿重发操作。'+e.message+'\n')}
      }
      pollDeaths()
      if(deaths?.size)result.characterDeaths=[...deaths.values()].map(d=>deathNotice(d,priorOffices))
      if(deathGap)result.deathNoticeIncomplete=true
      return result
    }
    finally{readDeaths=deaths=deathGap=undefined;release()}
  }}
}

export async function continuedSelection(result,continued,inspect,continuation){
  try{
    const {events,pendingTurn}=await inspect()
    return {...result,continued,pendingTurn,inbox:events,next:events.length?'inbox':pendingTurn?continuation():null}
  }catch(e){
    return {...result,continued,pendingTurn:null,inbox:null,next:'probe',warning:e.message}
  }
}
export function formatCliOutput(op,result,extra,more=[]){
  if(op==='options'&&result.count)return eventOutput(result,extra,more[0])
  const full=[extra,...more].includes('--full')
  if(full||!result||typeof result!=='object')return result
  if(op==='nation'&&result.states){
    const {states,...summary}=result
    return {...summary,totalRegions:states.length,uncontrolled:states.filter(s=>!s.controlled).map(s=>s.name)}
  }
  if(op==='law'&&result.details){
    const {modifiers,currentModifiers,taxRates,...details}=result.details
    return {...result,details}
  }
  if(op==='decrees'&&Array.isArray(result.available)){
    return {region:result.region,authorityNet:result.authorityNet,active:result.active,
      available:result.available.filter(x=>x.canIssue).map(x=>x.name),
      blockedCount:result.available.filter(x=>!x.canIssue).length}
  }
  return result
}

if(typeof process!=='undefined'&&process.argv?.[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const {args:cli,why}=splitWhy(process.argv.slice(2))
    let [op='probe',arg,extra,...more]=cli
    if(why&&!isDecision(op,cli.slice(1))&&!['batch','resolve','strategy','remember'].includes(op))throw Error('仅决策操作支持 --why')
    if(op==='companyInfo'){
      console.log(JSON.stringify(await runOps(op,cli.slice(1),()=>{throw Error('公司目录不应访问游戏')})))
    }else if(op==='lawInfo'||op==='eventInfo'||op==='amendmentInfo'){
      const info=inspectScripts(op,arg)
      console.log(JSON.stringify(op==='eventInfo'?eventOutput(info,extra,more[0]):info))
    }else if(op==='lock'){
      const reset=more.includes('--reset-channels')?()=>{for(const k of Object.keys(channels))writer(k,root)('idle')}:undefined
      console.log(JSON.stringify(arg==='recover'?recoverLock(lockPath,extra,()=>verifyIdle(root),undefined,reset):lockStatus(lockPath)))
    }else{
    if(['strategy','schedule'].includes(op)&&arg==='set')extra=planArgument(extra)
    if(op==='resolve'&&arg!=null)arg=planArgument(arg,'batch')
    if(op==='batch')arg=planArgument(arg,'batch')
    const offline=['history','report','review','decisions','chronicle'].includes(op)||op==='brief'&&arg==='cached'||op==='strategy'&&!arg
    const client=offline?{run:(name,...args)=>plan(name,args,{})}:createWire()
    let param=op==='speed'?Number(arg):arg
    if(op==='choose'){
      const event=client.query('event').lastObserved
      if(!event||!arg||event.id!==arg)throw Error('必须指定日志中最新的事件 ID 和选项')
      param={event,letter:extra}
    }
    const result=await client.run(op,param,supported.includes(op)||plannerOps.includes(op)||op==='petition'||op==='journalClick'||op==='resolve'?extra:op==='step'&&extra?Number(extra):undefined,...more,...why?['--why',why]:[])
    console.log(JSON.stringify(formatCliOutput(op,result,extra,more)))
    }
  }catch(e){console.log(JSON.stringify({error:e.message,...e.details??{}}));process.exitCode=1}
}
