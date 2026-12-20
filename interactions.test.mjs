import test from 'node:test'
import assert from 'node:assert/strict'
import {COUNTRY} from './country.mjs'
import {runOps,supported} from './ops.mjs'
import {packet} from './wire-format.mjs'
import {interactions,powerBloc} from './interactions.mjs'
import {clauses,parseDraft} from './treaties.mjs'
import {isDecision} from './decisions.mjs'

const peer=COUNTRY==='FRA'?'GBR':'FRA'
const prepare=[{command:'peer',peer},[['peer',peer]]]
const once=[['once',COUNTRY]]
async function run(op,args,...steps){
  const requests=[]
  assert.ok(supported.includes(op))
  try{
    return await runOps(op,args,async req=>{
      requests.push(req)
      packet('loc',req)
      return steps[requests.length-1][1]
    })
  }finally{assert.deepEqual(requests,steps.map(x=>x[0]))}
}
test('国家集团区分未加入、成员和领袖，拒绝缺行和重复成员',async()=>{
  const none=await run('powerBloc',[undefined,undefined],[{command:'power_bloc',kind:'home'},[['bloc_status_home',COUNTRY,'0']]])
  assert.equal(none.bloc,null)
  const rows=[['bloc_status',peer,'1'],['bloc_info',peer,'集团','贸易联盟',COUNTRY,'65.5','2','3','1'],
    ['bloc_member',COUNTRY,'甲'],['bloc_member',peer,'乙'],['bloc_principle','内部贸易','0']]
  const report=await run('powerBloc',[peer],prepare,[{command:'power_bloc',peer,kind:'peer'},rows.map(([k,...rest])=>[k+'_peer',...rest])])
  assert.equal(report.bloc.leader,COUNTRY)
  assert.equal(report.bloc.cohesion,65.5)
  assert.deepEqual(report.bloc.principles,['内部贸易'])
  assert.equal(report.bloc.mandates,3)
  assert.throws(()=>powerBloc(rows.slice(0,4),peer))
  assert.throws(()=>powerBloc([...rows.slice(0,3),rows[4]],peer))
  assert.throws(()=>powerBloc([...rows.slice(0,3),rows[2],rows[4]],peer))
})
function inspect(id,{role=interactions[id].role,active=false,type='保护国',approval=interactions[id].approval,date='1836.1.1',owed=true}={}){
  const rows=[['da_check_'+id,peer,active?'1':'0','1',approval?'1':'0','0'],
    ['interaction_'+id,peer,date,role==='subject'?'1':'0',role==='overlord'?'1':'0']]
  if(interactions[id].redeem)rows.push(['obligation_owed',peer,owed?'1':'0'])
  if(['subject','overlord'].includes(role))rows.push(['subject_'+id,role==='subject'?COUNTRY:peer,type,'15'])
  rows.raw='VLEA;r1;'+COUNTRY+';'+id+';command;vleBegin确认原版条件vleEnd;r1;END\n'
  rows.token='r1'
  return [{command:'actions',peer,kind:id},rows]
}
const send=kind=>[{command:'interaction_send',peer,kind},once]
for(const [id,spec] of Object.entries(interactions)){
  test(id+' 核对行动方向与确认方式',async()=>{
    const before=inspect(id)
    const preview=await run('interact',[peer,id],prepare,before)
    assert.match(preview.stamp,/^[a-f0-9]{16}$/)
    assert.equal(isDecision('interact',[peer,id]),false)
    assert.ok(isDecision('interact',[peer,id,preview.stamp]))
    const steps=[prepare,before,send(id)]
    if(!spec.approval)steps.push(inspect(id,{active:!!spec.pact,type:'自治领',owed:false}))
    const result=await run('interact',[peer,id,preview.stamp],...steps)
    assert.equal(result.confirmed,!spec.approval)
    if(spec.approval)assert.equal(result.status,'attempted')
    if(spec.pact){
      const key='stop_'+id,active=inspect(id,{active:true})
      const stop=await run('interact',[peer,key],prepare,active)
      assert.notEqual(stop.stamp,preview.stamp)
      const after=await run('interact',[peer,key,stop.stamp],prepare,active,send(key),before)
      assert.equal(after.active,false)
    }
  })
}
test('兑现义务核对债务方向及消耗，拒绝错国和重复提交',async()=>{
  const id='redeem_obligation',before=inspect(id)
  const absent=await run('interact',[peer,id],prepare,inspect(id,{owed:false}))
  assert.equal(absent.stamp,undefined)
  const wrong=inspect(id)
  wrong[1][2][1]=COUNTRY
  await assert.rejects(run('interact',[peer,id],prepare,wrong),/义务对象不符/)
  const {stamp}=await run('interact',[peer,id],prepare,before)
  await assert.rejects(run('interact',[peer,id,stamp],prepare,before,send(id),before),/勿重复提交/)
})
test('拒绝宗主方向错误、批准规则变化、校验码过期和无效撤销',async()=>{
  const id='da_knowledge_sharing'
  for(const opts of [{role:'subject'},{approval:true}]){
    const p=await run('interact',[peer,id],prepare,inspect(id,opts))
    assert.equal(p.stamp,undefined)
  }
  const {stamp}=await run('interact',[peer,id],prepare,inspect(id))
  await assert.rejects(run('interact',[peer,id,stamp],prepare,inspect(id,{date:'1836.2.1'})),/重新核对/)
  await assert.rejects(run('interact',[peer,'stop_join_power_bloc'],prepare),/不支持/)
})
test('自治度须读回附庸类型变化，未变化不重发',async()=>{
  const id='da_increase_autonomy_of_subject',initial=inspect(id)
  const {stamp}=await run('interact',[peer,id],prepare,initial)
  await assert.rejects(run('interact',[peer,id,stamp],prepare,initial,send(id),initial),/勿重复提交/)
})
function draft(id,offer=true){
  const rows=[['draft',COUNTRY,peer,'1836.1.1','1825','25','1','1','0','1','0','0','0','0',id&&offer?'1':'0',id&&!offer?'1':'0','0']]
  if(id)rows.push(['selected_'+(offer?'Offers':'Demands'),offer?COUNTRY:peer,offer?peer:COUNTRY,String(clauses.indexOf(id)+1)])
  return rows
}
const readDraft=rows=>[{command:'draft',peer},rows]
test('九种定向条款均能区分我方提供和要求对方提供，方向错误不给发送许可',()=>{
  for(const id of clauses.slice(2)){
    const rows=draft(id)
    const offer=parseDraft(rows,peer),demand=parseDraft(draft(id,false),peer)
    assert.equal(offer.selected.from,COUNTRY)
    assert.equal(demand.selected.from,peer)
    assert.notEqual(offer.stamp,demand.stamp)
    rows[1][1]=peer
    assert.throws(()=>parseDraft(rows,peer),/方向/)
  }
})
test('主动提供条款的添加、发送和移除传递相同方向，不复用反向校验码',async()=>{
  const id='foreign_investment_rights',kind='offer_'+id,empty=draft()
  empty.push(['option_offer_'+id,peer,'1'])
  const open=readDraft(draft(id))
  const result=await run('draft',['offer',peer,id],readDraft(empty),[{command:'draft_add',peer,kind},once],open)
  assert.equal(result.selected.to,peer)
  await assert.rejects(run('draft',['send',peer,result.stamp],readDraft(draft(id,false))),/过期/)
  const sent=await run('draft',['send',peer,result.stamp],open,[{command:'draft_send',peer,kind,count:'1825'},once])
  assert.equal(sent.confirmed,false)
  const cleared=await run('draft',['remove',peer,result.stamp],open,[{command:'draft_remove',peer,kind},once],readDraft(empty))
  assert.equal(cleared.offers,0)
})
test('草案追加、改期和按方向移除逐项核实，拒绝过期签名和多条款发送',async()=>{
  const id='military_access',other='foreign_investment_rights',kind='offer_'+other
  const first=draft(id,false)
  first.push(['option_'+kind,peer,'1'])
  const stamp=parseDraft(first,peer).stamp
  const mixed=draft(id,false)
  mixed[0][14]='1'
  mixed.push(draft(other)[1])
  const add=[{command:'draft_add',peer,kind,index:'edit'},once]
  await assert.rejects(run('draft',['offer',peer,other],readDraft(first)),/追加/)
  await assert.rejects(run('draft',['offer',peer,other,stamp],readDraft(first),add,readDraft(draft(other))),/勿重试/)
  const result=await run('draft',['offer',peer,other,stamp],readDraft(first),add,readDraft(mixed))
  assert.deepEqual(result.articles.map(x=>x.key),[id,kind])
  assert.equal(result.selected,undefined)
  assert.notEqual(result.stamp,stamp)
  await assert.rejects(run('draft',['send',peer,result.stamp],readDraft(mixed)),/多条款/)
  await assert.rejects(run('draft',['remove',peer,stamp,kind],readDraft(mixed)),/过期/)
  await assert.rejects(run('draft',['remove',peer,result.stamp],readDraft(mixed)),/完整 key/)
  const changed=structuredClone(mixed)
  changed[0][4]='3650'
  const term=await run('draft',['term',peer,'10'],readDraft(mixed),[{command:'draft_term',peer,count:'3650'},once],readDraft(changed))
  assert.equal(term.changed,true)
  const remaining=structuredClone(first)
  remaining[0][4]='3650'
  const after=await run('draft',['remove',peer,term.stamp,kind],readDraft(changed),[{command:'draft_remove',peer,kind,index:'edit'},once],readDraft(remaining))
  assert.equal(after.selected.id,id)
  assert.equal(after.selected.from,peer)
})
test('拒绝双向条款作为单边提供以及重复条款回执',()=>{
  const rows=draft('offer_embassy')
  rows.push(rows[1])
  assert.equal(parseDraft(rows,peer).stamp,undefined)
  rows[0][14]='2'
  assert.equal(parseDraft(rows,peer).stamp,undefined)
  assert.throws(()=>parseDraft(draft('alliance'),peer))
})
