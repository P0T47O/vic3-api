import test from 'node:test'
import assert from 'node:assert/strict'
import {labConfig,buildLab,labReceipt} from './build-lab.mjs'
import {debugProcess,labRequest} from './lab.mjs'
import {COUNTRY} from './country.mjs'
import {packet} from './wire-format.mjs'

const target=COUNTRY==='BAD'?'GBR':'BAD'
const data={country:{BAD:{},GBR:{}},tech:{nationalism:{}}}
const flags=['--dev-tools','--dev-tags='+target,'--dev-tech=nationalism']
const config=labConfig(flags,data)
const tag=['tag',target,'confirm']
const tech=['tech','nationalism','confirm']
test('ordinary builds and standard wire have no lab actions',async()=>{
  assert.equal(labConfig([],data),null)
  const widgets=[]
  buildLab(null,{widgets})
  assert.deepEqual(widgets,[])
  assert.equal((await labRequest([],null,{})).enabled,false)
  await assert.rejects(labRequest(tag,null,{}),/普通版/)
  for(const command of ['lab_tag','lab_status','lab_tech'])assert.throws(()=>packet('loc',{command}),/未知指令/)
})
test('lab targets are literal, catalogued, scoped to one build and never staged',()=>{
  for(const args of [flags.slice(1),['--dev-tools'],[...flags,'--stage'],[...flags,'--dev-tags=*'],
    [...flags,'--dev-tags=ZZZ'],[...flags,'--dev-tech=nationalism }'],[...flags,'--dev-console']])
    assert.throws(()=>labConfig(args,data))
  assert.notEqual(config.id,labConfig(flags,data).id)
  assert.deepEqual(config.tag,[target])
})
test('require exactly one game with an explicit debug argument',()=>{
  const proc={ProcessId:1,CommandLine:'"Victoria 3/victoria3.exe" "-debug_mode" -filewatcher'}
  assert.equal(debugProcess([proc]),1)
  for(const list of [[],[proc,proc],...[null,'-filewatcher','-debug_mode_off','x-debug_mode'].map(CommandLine=>[{...proc,CommandLine}])])
    assert.throws(()=>debugProcess(list))
})
function game({paused=true,debug='1',armed='1',session,pending='0',popup=false,switched=target,done=false}={}){
  const writes=[]
  const player={country:COUNTRY,paused,date:'1847.6.1'}
  return {writes,processId:()=>1,probe:async()=>player,tech:async()=>({done}),
    send:async req=>{
      if(req.command==='lab_status')return [['lab_status',player.date,debug,armed,...session===undefined?[]:[session]]]
      if(req.command==='inbox')return [['inbox',COUNTRY,pending],...popup?[['popup']]:[]]
      writes.push(req)
      if(req.command==='lab_tech')done=true
      return Object.assign([[req.command+'_'+req.chosen,COUNTRY]],{player:{...player,country:switched}})
    }}
}
test('no write before opt-in, exact confirmation, pause, clean inbox and stable PID',async()=>{
  let pid=0
  for(const [args,env] of [[tag.slice(0,2),game()],[['tag','ZZZ','confirm'],game()],
    [tag,{...game(),processId:()=>++pid}],...[{paused:false},{debug:'0'},{armed:'0'},{pending:'1'},{popup:true}].map(x=>[tag,game(x)])]){
    await assert.rejects(labRequest(args,config,env))
    assert.equal(env.writes.length,0)
  }
})
test('hyphenated tech uses its original key and a unique word-only receipt',async()=>{
  const id='pan-nationalism'
  const cfg=labConfig(['--dev-tools','--dev-tech='+id],{tech:{[id]:{}}})
  const receipt=labReceipt('tech',id)
  assert.match(receipt,/^\w+$/)
  assert.notEqual(receipt,labReceipt('tech','pan_nationalism'))
  assert.notEqual(receipt,labReceipt('tech','pan_hnationalism'))
  const calls=[]
  buildLab(cfg,{widgets:[],rx:()=>'',eq:()=>'',and:()=>'',flag:()=>'',sgui:(...args)=>{
    calls.push(args)
    return 'Gui.Execute()'
  }})
  assert.equal(calls[1][0],receipt)
  assert.equal(calls[1][6],'add_technology_researched = pan-nationalism')
  const env=game({session:'1'}),send=env.send
  env.send=async req=>{
    const rows=await send(req)
    if(req.command==='lab_tech')rows[0][0]=receipt
    return rows
  }
  await assert.rejects(labRequest(['tech','pan_nationalism','confirm'],cfg,env))
  const result=await labRequest(['tech',id,'confirm'],cfg,env)
  assert.equal(env.writes[0].chosen,id)
  assert.equal(result.confirmed,true)
  assert.equal(result.changed,true)
})
test('session is explicit and preserves target restrictions and revocation',async()=>{
  const status=env=>labRequest([],config,env)
  assert.equal((await status(game())).mode,'once')
  const env=game({session:'1'})
  assert.equal((await status(env)).mode,'session')
  await assert.rejects(labRequest(['tag','ZZZ','confirm'],config,env))
  assert.equal((await labRequest(tech,config,env)).confirmed,true)
  assert.equal((await labRequest(tag,config,env)).confirmed,true)
  assert.equal(env.writes.length,2)
  assert.equal((await status(game({armed:'0',session:'0'}))).mode,'locked')
  await assert.rejects(status(game({armed:'0',session:'1'})))
  await assert.rejects(labRequest(tag,config,game({debug:'0',session:'1'})))
})
test('read back identity and technology independently; do not repeat a completed tech',async()=>{
  assert.equal((await labRequest(tag,config,game({switched:COUNTRY}))).confirmed,false)
  assert.equal((await labRequest(tag,config,game())).confirmed,true)
  const env=game()
  assert.equal((await labRequest(tech,config,env)).confirmed,true)
  assert.equal((await labRequest(tech,config,env)).changed,false)
  assert.deepEqual(env.writes,[{command:'lab_tech',chosen:'nationalism',label_0:config.id,label_1:'confirm'}])
})
