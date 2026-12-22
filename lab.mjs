// Deliberately separate from wire.mjs, planner actions and normal deployment.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {COUNTRY} from './country.mjs'
import {labKeys,labReceipt} from './build-lab.mjs'
import {acquire} from './wire-local.mjs'

const check=(ok,why)=>{if(!ok)throw Error(why)}
export function debugProcess(list){
  check(Array.isArray(list)&&list.length===1,'需要唯一运行中的 Victoria 3 进程')
  const {ProcessId,CommandLine}=list[0]
  check(Number.isSafeInteger(ProcessId)&&ProcessId>0&&typeof CommandLine==='string'&&
    /(?:^|\s)(?:"-debug_mode"|-debug_mode)(?=\s|$)/i.test(CommandLine),
    '无法确认 Victoria 3 以 -debug_mode 启动，拒绝测试命令')
  return ProcessId
}
function gamePid(){
  check(process.platform==='win32','测试入口仅支持 Windows')
  const query = `$p = @(Get-CimInstance Win32_Process -Filter "Name = 'victoria3.exe'" -ErrorAction Stop | Select-Object ProcessId,CommandLine); ConvertTo-Json -InputObject $p -Compress`
  const output=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',query],
    {encoding:'utf8',windowsHide:true,timeout:10000})
  return debugProcess(JSON.parse(output.replace(/^\uFEFF/,'')))
}

export async function labRequest(args,config,{send,processId,probe,tech}){
  const [kind='status',value,confirm]=args
  if(!config){
    check(kind==='status'&&args.length<=1,'普通版未生成测试指令，禁止操作')
    return {enabled:false,reason:'普通版'}
  }
  check(/^[a-f0-9]{20}$/.test(config.id)&&Array.isArray(config.tag)&&Array.isArray(config.tech),'测试构建清单损坏')
  const query=kind==='status'
  check(query?args.length<=1:['tag','tech'].includes(kind)&&args.length===3&&confirm==='confirm',
    '仅支持 status、tag 国家 confirm、tech 科技键 confirm')
  if(!query){
    check(labKeys[kind].test(value)&&config[kind].includes(value),
      '目标未获本次测试构建授权')
    check(kind!=='tag'||value!==COUNTRY,'已是该国家')
  }
  const pid=processId()
  const player=await probe()
  check(player?.paused&&player.country===COUNTRY,'须先核对玩家标签并暂停游戏')
  const rows=await send({command:'lab_status',label_0:config.id})
  const [key,date,debug,armed,session='0']=rows[0]??[]
  check(rows.length===1&&[4,5].includes(rows[0].length)&&key==='lab_status'&&date===player.date&&
    [debug,armed,session].every(x=>x==='0'||x==='1')&&(session==='0'||armed==='1'),'未收到匹配的调试状态')
  const enabled=debug==='1'&&armed==='1'
  if(query)return {pid,country:COUNTRY,date,debug:debug==='1',enabled,mode:!enabled?'locked':session==='1'?'session':'once',tag:config.tag,tech:config.tech}
  check(enabled,'测试未解锁，须由玩家本人在调试模式的执政手册中开启')
  const inbox=await send({command:'inbox'})
  check(inbox.length===1&&inbox[0].length===3&&inbox[0][0]==='inbox'&&inbox[0][1]===COUNTRY&&inbox[0][2]==='0','请先结束回合并清空事件')
  if(kind==='tech'&&(await tech(value)).done)return {country:COUNTRY,tech:value,changed:false}
  check(processId()===pid,'游戏进程变化，已停止')
  const result=await send({command:'lab_'+kind,chosen:value,label_0:config.id,label_1:'confirm'})
  check(result.length===1&&result[0][0]===labReceipt(kind,value)&&result[0][1]===COUNTRY,'测试命令回执缺失，请核对状态，勿重发')
  if(kind==='tag'){
    const country=result.player?.country
    const confirmed=country===value&&result.player.paused&&result.player.date===date
    return {attempted:true,confirmed,previousCountry:COUNTRY,country:country??null,
      next:confirmed?'设置 VIC3_COUNTRY='+value+' 后执行 probe':'请独立核对玩家身份，勿重发'}
  }
  const after=await tech(value)
  return {attempted:true,confirmed:after.done===true,...after.done===true?{changed:true}:{},country:COUNTRY,tech:value,
    ...after.done?{}:{warning:'未确认科技完成，勿重发'}}
}

async function main(){
  const manifest=new URL('./.vic3-lab.json',import.meta.url)
  const config=fs.existsSync(manifest)?JSON.parse(fs.readFileSync(manifest,'utf8')):null
  const args=process.argv.slice(2)
  if(!config)return labRequest(args,null,{})
  const {exchange,pulse}=await import('./wire.mjs')
  const {operations}=await import('./wire-format.mjs')
  const {runOps}=await import('./ops.mjs')
  // These command names only exist in this dedicated process.
  operations.push('lab_status','lab_tag','lab_tech')
  const release=acquire(fileURLToPath(new URL('./wire.lock',import.meta.url)))
  try{
    return await labRequest(args,config,{send:exchange,processId:gamePid,probe:()=>pulse('loc','probe'),
      tech:key=>runOps('tech',[key],exchange)})
  }finally{release()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(await main()))}
  catch(e){console.error(JSON.stringify({error:e.message}));process.exitCode=1}
}
