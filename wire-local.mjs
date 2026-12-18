import fs from 'node:fs'
import {randomUUID} from 'node:crypto'

export function lockStatus(file,alive=pid=>process.kill(pid,0)){
  let owner
  try{owner=JSON.parse(fs.readFileSync(file,'utf8'))}
  catch(e){
    if(e.code==='ENOENT')return {locked:false}
    if(!(e instanceof SyntaxError))throw e
  }
  if(!Number.isSafeInteger(owner?.pid)||owner.pid<=0||!/^[-a-f0-9]{36}$/.test(owner?.nonce))
    return {locked:true,stale:null,warning:'旧锁或内容不完整，无法验证持有者。先核对游戏和客户端进程及通道，不自动删除'}
  let stale=false
  try{alive(owner.pid)}catch(e){stale=e.code==='ESRCH'?true:null}
  return {locked:true,pid:owner.pid,since:owner.since,stale,...stale?{nonce:owner.nonce}:{}}
}
export function recoverLock(file,nonce,checkIdle,alive,resetChannels){
  const verify=()=>{
    const lock=lockStatus(file,alive)
    if(!lock.stale||lock.nonce!==nonce)throw Error('锁仍在占用、身份未知或已变化，未清理')
  }
  verify()
  let reset=false
  try{checkIdle()}
  catch(e){
    if(typeof resetChannels!=='function')
      throw Error(e.message+'（确认旧进程已退出且游戏未在执行命令时，可加 --reset-channels 强制复位通道）')
    resetChannels()
    reset=true
    checkIdle()
  }
  verify()
  fs.unlinkSync(file)
  return {recovered:true,...reset?{resetChannels:true}:{},next:'probe',warning:'仅清理孤锁，先核对暂停和待处理事件，勿重发上次操作'}
}
export function acquire(file){
  const nonce=randomUUID()
  try{fs.writeFileSync(file,JSON.stringify({pid:process.pid,nonce,since:new Date().toISOString()}),{flag:'wx'})}
  catch(e){
    if(e.code!=='EEXIST')throw e
    throw Error('通道已锁定，请先运行 node wire.mjs lock 查看持有者，勿重发操作')
  }
  return ()=>{
    if(JSON.parse(fs.readFileSync(file,'utf8')).nonce!==nonce)throw Error('锁已变化，未清理，勿重发操作')
    fs.unlinkSync(file)
  }
}
export function planArgument(value,command='strategy'){
  if(value?.startsWith('@'))value=fs.readFileSync(value.slice(1),'utf8')
  else if(value==='-')value=fs.readFileSync(0,'utf8')
  try{return JSON.parse(value?.replace(/^\uFEFF/,''))}
  catch{throw Error(command==='batch'?'批次 JSON 无效，PowerShell 可用 node wire.mjs batch "@batch.json" 读取 UTF-8 文件':'计划 JSON 无效，PowerShell 可用 node wire.mjs strategy set "@plan.json" 读取 UTF-8 文件')}
}
