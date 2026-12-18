import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {bindings,orders} from './bindings.mjs'
import {eventRows,describe,sameEvent,pickMode} from './events.mjs'
import {Reader} from './api.mjs'
import {COUNTRY} from './country.mjs'
import {pmGuidance} from './pm-manager.mjs'

// Only a newly completed line after the command is eligible as a receipt.
export function receipts(data) {
  const rows=[]
  for(const m of data.matchAll(/VLE2;([a-z_]+);([A-Z0-9_]+);([^;\r\n]+);(paused|running);([0-5]);(\d+);(?:(OGAS|AI);)?!\r?\n/g)){
    const [,op,country,date,state,speed,government,pmManager]=m
    rows.push({op,country,date,paused:state==='paused',speed:Number(speed),government:Number(government),...pmManager&&op==='probe'?pmGuidance(pmManager):{}})
  }
  return rows
}

export function checkpoint(file,parse=receipts,{rotationGraceMs=0}={}) {
  // During a rename the archive can appear after the replacement. Only wait
  // before parsing, with the original boundary intact. Never resend a command.
  let uncertainSince
  const unstable=()=>{
    uncertainSince??=Date.now()
    if(Date.now()-uncertainSince<rotationGraceMs)return []
    throw rotated()
  }
  const open=fs.openSync(file,'r')
  let ino,birthtimeMs,offset,proof,tail=''
  function boundary(fd,end){
    const b=Buffer.alloc(Math.min(4096,end))
    if(fs.readSync(fd,b,0,b.length,end-b.length)!==b.length)throw Error('日志边界发生变化，请核对状态')
    return b
  }
  try{
    const st=fs.fstatSync(open,{bigint:true})
    ino=st.ino;birthtimeMs=st.birthtimeMs;offset=Number(st.size)
    proof=boundary(open,offset)
  }finally{fs.closeSync(open)}
  const decoder=new TextDecoder()
  const rotated=()=>Error('游戏日志已轮转，执行结果未知，请先核对状态')
  function append(fd,st){
      if(st.size<offset)throw rotated()
      if(st.size-offset>2097152)throw Error('日志异常增长，执行结果未知')
      const b=new Uint8Array(st.size-offset)
      if(!b.length)return []
      const n=fs.readSync(fd,b,0,b.length,offset)
      offset+=n
      if(n)proof=Buffer.concat([proof,b.subarray(0,n)]).subarray(-4096)
      const chunk=decoder.decode(b.subarray(0,n),{stream:true})
      const data=tail+chunk
      if(data.includes('Log system initialized.')||data.includes('Quit: Quit'))throw Error('游戏会话已改变')
      tail=data.slice(data.lastIndexOf('\n')+1).slice(-1024)
      return parse(data,chunk)
  }
  return ()=>{
    let fd
    // 日志轮转的瞬间 debug.log 可能短暂不存在，下一轮轮询再读即可。
    try{fd=fs.openSync(file,'r')}catch(e){if(e.code==='ENOENT')return [];throw e}
    try{
      const st=fs.fstatSync(fd)
      const id=fs.fstatSync(fd,{bigint:true})
      if(id.ino===ino&&id.birthtimeMs===birthtimeMs&&st.size>=offset&&boundary(fd,offset).equals(proof)){
        uncertainSince=undefined
        if(st.size===offset)return []
        return append(fd,st)
      }
      if(path.basename(file)!=='debug.log')throw rotated()
      // Verify continuity before parsing a single receipt. Multi-file recovery
      // and Windows copy/truncate both require the original byte boundary.
      const parts=[]
      try{
        let newer=st.mtimeMs
        for(let i=1;i<=5;i++){
          const name=path.join(path.dirname(file),'debug.'+i+'.log')
          let old
          try{old=fs.openSync(name,'r')}catch(e){if(e.code==='ENOENT')return unstable();throw e}
          const last=fs.fstatSync(old)
          parts.unshift([old,last])
          if(last.mtimeMs>newer)return unstable()
          newer=last.mtimeMs
          const oldId=fs.fstatSync(old,{bigint:true})
          const same=i===1&&oldId.ino===ino&&oldId.birthtimeMs===birthtimeMs
          if((same||proof.length>=64)&&last.size>=offset&&boundary(old,offset).equals(proof)){
            uncertainSince=undefined
            const rows=[]
            for(const [part,stat] of parts){
              rows.push(...append(part,stat))
              offset=0
              proof=Buffer.alloc(0)
            }
            ino=id.ino;birthtimeMs=id.birthtimeMs
            return rows.concat(append(fd,st))
          }
        }
        return unstable()
      }finally{for(const [part] of parts)fs.closeSync(part)}
    } finally {fs.closeSync(fd)}
  }
}

// Hooks for a targeted window transport; no coordinates, screenshots or global keys.
export function connect({file,press,dispatch,country=COUNTRY,timeout=3000}){
  if(!file||(typeof dispatch!=='function'&&typeof press!=='function')||!Number.isFinite(timeout)||timeout<1)throw Error('控制器参数无效')
  let busy=false
  const send=dispatch??(async name=>press(bindings[name].key))
  async function request(name,expect=name){
    const event=typeof expect==='number'
    const start=['start','selftest'].includes(name)?new Reader(file):null
    const read=checkpoint(file,event?eventRows:!start?receipts:data=>{
      for(const line of data.split('\n').slice(0,-1))if(line.includes('VLE1;'))start.line(line)
      return receipts(data)
    })
    await send(name)
    const deadline=Date.now()+timeout
    for(;;){
      // An autonomous test event can finish in the same frame as the clock probe.
      const rows=read().filter(row=>row.op!=='idle'&&!(expect==='probe'&&row.country===country&&/^(checked|sampled)_[ab]$/.test(row.op)))
      if(rows.length){
        const r=rows[0]
        if((rows.length!==1&&!(event&&expect>=3&&rows.slice(1).every(x=>x.mode===0)))||
          (event?r.mode:r.op)!==expect||r.country!==country)throw Error('回执不匹配，请核对国家与命令 '+r.country+'/'+(r.op??r.id))
        if(start?.last?.reason==='start'&&!start.pending&&!start.problem&&
          start.last.country===r.country&&start.last.date===r.date)
          Object.defineProperty(r,'startSnapshot',{value:start.last})
        return r
      }
      if(Date.now()>=deadline)throw Error('未收到 '+expect+' 回执，结果未知，不自动重试')
      await sleep(70)
    }
  }
  async function run(op,arg){
    if(op==='event'&&arg===undefined)return describe(await request('event',1))
    if(op==='choose'){
      const {event,letter}=arg??{}
      const mode=pickMode(event,letter)
      if(event.country!==country)throw Error('事件国家不匹配')
      const current=await request('event',1)
      if(!sameEvent(current,event)||!current.paused)throw Error('当前事件已改变或未暂停，已取消选择')
      const armed=await request('arm_event',2)
      if(!sameEvent(armed,event)||!armed.paused)throw Error('预选时事件已改变，已取消选择')
      const sent=await request('choose_'+letter,mode)
      if(!sameEvent(sent,event))throw Error('选择回执异常，请核实，勿重试')
      return {status:'sent',id:sent.id,letter,date:sent.date}
    }
    if(op==='again')op='start'
    if(op==='build'){
      if(!Object.hasOwn(orders,arg)||country!=='BEL')throw Error('只支持比利时 '+Object.keys(orders).join(', '))
    }else if(!['probe','snapshot','start','selftest','pause','resume','speed','cancel'].includes(op))
      throw Error('不支持的动作')
    if(op==='speed'&&(!Number.isInteger(arg)||arg<1||arg>5))throw Error('速度必须为整数 1 至 5')
    if(op!=='speed'&&op!=='build'&&arg!==undefined)throw Error('多余参数')
    const before=await request('probe')
    if(op==='probe')return before
    if(op==='snapshot'||op==='cancel')return request(op)
    if(op==='pause'||op==='resume'||op==='speed'){
      const ok=r=>op==='speed'?r.speed===arg:r.paused===(op==='pause')
      if(ok(before))return {...before,op,changed:false}
      if(op==='speed'&&dispatch)await send('speed'+arg)
      else if(op==='speed')await press(String(arg))
      else await send(op)
      await sleep(160)
      const after=await request('probe')
      if(!ok(after))throw Error('游戏状态未达到目标，请检查弹窗或按键绑定')
      return {...after,op,changed:true}
    }
    if(!before.paused)throw Error('请先暂停游戏')
    if(op!=='build')return request(op)
    let pending=true
    try{
      const armed=await request(arg)
      if(!armed.paused||armed.date!==before.date||armed.government!==before.government)
        throw Error('准备建造期间局势已改变')
      await request('commit','sent_'+arg)
      pending=false
      await sleep(200)
      const after=await request('probe')
      if(!after.paused||after.date!==before.date||after.government!==before.government+1)
        throw Error('已发出建造命令，未确认政府队列增加一项，请核对后再操作')
      return {...after,op,order:arg,previous:before.government}
    }catch(e){
      if(pending){
        try{await request('cancel')}catch{throw Error(e.message+'，未确认解除预选，请勿按 Insert')}
      }
      throw e
    }
  }
  return async (op,arg)=>{
    if(busy)throw Error('已有操作进行中')
    busy=true
    try{return await run(op,arg)}finally{busy=false}
  }
}

export function connectSky(sky,window,file,opts={}){
  if(!window||!/^process:.*[\\/]victoria3\.exe$/i.test(window.app)||window.title!=='Victoria 3')
    throw Error('需要目标 Victoria 3 的窗口')
  const {app,id}=window
  return connect({...opts,file,press:async key=>{
    const matches=(await sky.list_windows()).filter(w=>w.app===app&&w.title==='Victoria 3')
    if(matches.length!==1||matches[0].id!==id)throw Error('游戏窗口已变化，请重新连接')
    const w=await sky.get_window({app,id})
    if(w.title!=='Victoria 3')throw Error('目标窗口不匹配')
    await sky.press_key({window:w,key})
    await sky.get_window_state({window:w,include_screenshot:false,include_text:true})
  }})
}
