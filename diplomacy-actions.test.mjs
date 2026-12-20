import test from 'node:test'
import assert from 'node:assert/strict'
import {runOps,supported} from './ops.mjs'
import {COUNTRY} from './country.mjs'
import {isDecision} from './decisions.mjs'
import {packet} from './wire-format.mjs'
import {projection,involvementSources} from './foreign.mjs'

const tag=COUNTRY==='FRA'?'GBR':'FRA'
async function run(op,args,steps){
  assert.ok(supported.includes(op))
  const sent=[]
  try{
    return await runOps(op,args,async req=>{
      sent.push(req)
      packet('loc',req)
      return steps[sent.length-1]?.[1]
    })
  }finally{assert.deepEqual(sent,steps.map(x=>x[0]))}
}
const peer=[{command:'peer',peer:tag},[['peer',tag]]]
function inspect(kind,active=false,{date='1836.1.1',desc='原版说明',can='1',approval='0',relations='10'}={}){
  const expel=kind==='expel_diplomats'
  const rows=[['da_check_'+kind,tag,active&&!expel?'1':'0',can,approval,'0'],
    ['da_context_'+kind,tag,date,relations,...expel?[active?'1':'0']:[]]]
  rows.token='r42'
  rows.raw='VLEA;r42;'+COUNTRY+';'+kind+';command;vleBegin'+desc+'vleEnd;r42;END\n'
  return [{command:'actions',peer:tag,kind},rows]
}
const write=command=>[{command,peer:tag},[['once',COUNTRY]]]
for(const op of ['embargo','rivalry'])for(const mode of ['on','off']){
  test(op+' '+mode+' 预览、单次提交、读回及幂等检查',async()=>{
    const args=[tag,mode],initial=mode==='off',before=inspect(op,initial),after=inspect(op,!initial)
    const {stamp}=await run(op,args,[peer,before])
    assert.match(stamp,/^[a-f0-9]{16}$/)
    assert.equal(isDecision(op,args),false)
    assert.ok(isDecision(op,[...args,stamp]))
    const result=await run(op,[...args,stamp],[peer,before,write(op+'_'+mode),after])
    assert.ok(result.confirmed)
    assert.equal(result.active,!initial)
    assert.equal((await run(op,args,[peer,after])).changed,false)
  })
}
test('外交行动拒绝过期、缺原版说明、需批准、禁用和跨操作校验码',async()=>{
  const {stamp}=await run('embargo',[tag,'on'],[peer,inspect('embargo')])
  for(const opts of [{date:'1836.1.2'},{desc:''},{approval:'1'},{can:'0'},{relations:'15'}])
    await assert.rejects(run('embargo',[tag,'on',stamp],[peer,inspect('embargo',false,opts)]),/预览已变化/)
  await assert.rejects(run('rivalry',[tag,'on',stamp],[peer,inspect('rivalry')]),/预览已变化/)
  await assert.rejects(run('embargo',[tag,'on',stamp,'extra'],[]),/多余/)
})
test('驱逐外交官读取专用标志，关系下降不足以确认成功',async()=>{
  const id='expel_diplomats',before=inspect(id)
  const {stamp}=await run('expelDiplomats',[tag],[peer,before])
  assert.ok(stamp)
  const submit=active=>run('expelDiplomats',[tag,stamp],[peer,before,write(id),inspect(id,active,{relations:'-20',can:'0'})])
  await assert.rejects(submit(false),/勿重复提交/)
  const result=await submit(true)
  assert.equal(result.previousRelations,10)
  assert.ok(result.expelled&&result.confirmed)
})
const fleetRows=()=>[['projection','2'],['project_fleet','7','第一舰队','1','1','400','1'],
  ['project_region','7','华北','400','700','1100'],['project_fleet','8','第二舰队','1','0','500','0']]
const fleets=[{command:'projection'},fleetRows()]
function region(){
  const rows=[['interests','1'],['interest','华北','0','1'],['interest_tier','边缘存在','0'],
    ['interest_involvement','0','600','1100','1000','10000'],['interest_source','华北','10']]
  rows.token='r42'
  rows.raw='VLEI;r42;'+COUNTRY+';vleBegin陆军：700\n舰队：400（上限为2,500）vleEnd;r42;END\n'
  return [{command:'interests',kind:'involvement',region:'华北'},rows]
}
test('投射任务区分已派出与产生参与度，缺少地区明细时拒绝',async()=>{
  assert.equal((await run('projection',['8'],[fleets])).generating,false)
  assert.equal(projection(fleetRows())[0].coverage[0].net,400)
  assert.throws(()=>projection(fleetRows().filter(r=>r[0]!=='project_region')))
})
test('黄海实测回归：东北亚净变化可高于舰队贡献，华北目标达标时当前值仍可能不足',async()=>{
  const sample=[{command:'projection'},[['projection','1'],['project_fleet','67109092','第一舰队','1','1','1399.805','2'],
    ['project_region','67109092','东北亚','1399.805','7550.82946','9250.63446'],
    ['project_region','67109092','华北','1399.805','1723.875','3123.68']]]
  const [ne]=projection(sample[1])[0].coverage
  assert.equal(ne.contribution,1399.805)
  assert.equal(ne.net,1699.805)
  const north=region()
  north[1][2][1]='积极参与'
  north[1][3]=['interest_involvement','0','1426.96798','3123.68','2500','10000']
  north[1][4][2]='33.93424'
  north[1].raw=''
  const result=await run('involvement',['华北','2500'],[north,sample])
  assert.equal(result.assessment,'growing')
  assert.equal(result.additionalTarget,0)
  assert.equal(result.gap,1073.03202)
  assert.equal(result.supporting[0].neededForGoal,true)
})
test('参与度按目标判断门槛和撤回舰队的影响，不把未来目标当作当前资格',async()=>{
  const result=await run('involvement',['华北'],[region(),fleets])
  assert.equal(result.assessment,'growing')
  assert.deepEqual(result.breakdown.fleets,{value:400,cap:2500})
  assert.equal(result.supporting.length,1)
  assert.equal(result.supporting[0].neededForGoal,true)
  const high=await run('involvement',['华北','2500'],[region(),fleets])
  assert.equal(high.additionalTarget,1400)
  assert.equal(high.assessment,'shortfall')
  const missing=region()
  missing[1].raw=''
  assert.equal((await run('involvement',['华北'],[missing,fleets])).sources,null)
})
test('来源仅解析能唯一识别的项目，保留零值，不合计重复行',()=>{
  assert.deepEqual(involvementSources('舰队：300\n舰队：100\n陆军：0\n条款、外交条约和国家集团成员身份：120\n未知：80'),
    {armies:{value:0,cap:null},diplomacy:{value:120,cap:null}})
})
