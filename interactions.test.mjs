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
test('十种定向条款均能区分我方提供和要求对方提供，方向错误不给发送许可',()=>{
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
test('草案追加、改期和按方向移除逐项核实，多条款发送逐组校验，拒绝过期签名',async()=>{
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
  const sent=await run('draft',['send',peer,result.stamp],readDraft(mixed),
    [{command:'draft_bundle',peer,count:'1825',label_0:'0010000000',label_1:'0001000000',label_2:'00',label_3:'2',label_4:'2',label_5:'1'},once])
  assert.equal(sent.confirmed,false)
  assert.deepEqual(sent.articles,result.articles)
  for(const field of [9,10,11,12,13]){
    const changed=structuredClone(mixed)
    changed[0][field]=field===9?'0':'1'
    await assert.rejects(run('draft',['send',peer,result.stamp],readDraft(changed)),/过期|不可用/)
  }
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

test('退出条约必须核对方向、签名和唯一回执，事后重查',async()=>{
  const rows=[['treaties','1'],['agreement',COUNTRY,peer,'友好条约','0','0','1','0','0','0','1'],
    ['article_mutual',COUNTRY,peer,'友好条约','同盟',COUNTRY,peer,'0']]
  const before=[{command:'treaties'},rows],after=[{command:'treaties'},[['treaties','0']]]
  const {stamp}= (await run('treaties',[],before)).items[0]
  assert.ok(stamp)
  const action=[{command:'leave_treaty',index:'1',kind:COUNTRY,peer,chosen:'友好条约'},once]
  const args=['1',stamp]
  await assert.rejects(run('leaveTreaty',['1','old'],before),/变化/)
  const blocked=structuredClone(before)
  blocked[1][1][6]='0'
  await assert.rejects(run('leaveTreaty',args,blocked),/变化/)
  assert.equal((await run('leaveTreaty',args,before,action,after)).confirmed,true)
  assert.equal((await run('leaveTreaty',args,before,action,before)).confirmed,false)
})
test('仅允许取消本国唯一海军登陆，进度变化需重新确认',async()=>{
  const data=[['invasions','1'],['inv_count','1'],['inv_operation',COUNTRY,peer,'加来','1','1','2','0.25','1']]
  const before=[{command:'invasions'},data],action=[{command:'cancel_invasion',peer,region:'加来'},once]
  const [{stamp}]=await run('invasions',[],before)
  assert.ok(stamp)
  const args=[peer,'加来',stamp]
  const duplicate=structuredClone(before)
  duplicate[1][1][1]='2'
  duplicate[1].push(data[2])
  await assert.rejects(run('cancelLanding',args,duplicate),/唯一/)
  for(const [i,v] of [[1,peer],[4,'0'],[7,'0.3'],[8,'0']]){
    const changed=structuredClone(before)
    changed[1][2][i]=v
    await assert.rejects(run('cancelLanding',args,changed),/唯一|变化/)
  }
  assert.equal((await run('cancelLanding',args,before,action,[{command:'invasions'},[['invasions','0']]])).confirmed,true)
  assert.equal((await run('cancelLanding',args,before,action,before)).confirmed,false)
})
test('破产仅预览，绑定当前国家和令牌，截断时仍保留原版预测',async()=>{
  const rows=[['bankruptcy','−1,234.50','12,345','0','1']]
  rows.token='ra1'
  rows.raw='VLERISK;ra1;'+COUNTRY+';vleBegin风险说明vleEnd;ra1;END'
  const before=[{command:'bankruptcy'},rows]
  assert.deepEqual(await run('bankruptcy',[],before),{previewOnly:true,canDeclare:false,recentBankruptcy:true,
    predictedBalance:-1234.5,additionalRadicals:12345,stillInDeficit:true,description:'风险说明'})
  rows.token='rb2'
  assert.equal((await run('bankruptcy',[],before)).description,null)
  await assert.rejects(run('bankruptcy',['confirm']),/仅预览/)
})

test('选举区分无选举、进行中和政党数据缺失，民调保留原始比例',async()=>{
  const req={command:'election'}
  assert.deepEqual(await run('election',[undefined,undefined],[req,[['election','0']]]),{enabled:false,parties:[]})
  const poll=[['election','1'],['election_poll','1836.5.1','2,500','0.80','1','0','2'],
    ['poll_party','乙','1','0.3','600'],['poll_party','甲','0','0.7','1400']]
  const value=await run('election',[],[req,poll])
  assert.equal(value.campaign,true)
  assert.equal(value.eligibleVoters,2500)
  assert.equal(value.pollWarning,undefined)
  const quiet=structuredClone(poll)
  quiet[1][4]='0'
  for(const party of quiet.slice(2))party.splice(3,2,'0','0')
  const outside=await run('election',[],[req,quiet])
  assert.equal(outside.campaign,false)
  assert.match(outside.pollWarning,/均为零/)
  assert.deepEqual(value.parties[0],{name:'甲',pollVotingPowerShare:0.7,pollVoters:1400})
  await assert.rejects(run('election',[],[req,poll.slice(0,-1)]),/不完整/)
})
test('游说团同名不合并，保留方向和满意度',async()=>{
  const data=[['lobbies','2'],['lobby','甲','foreign_anti_country','PRU','1','-5','1'],
    ['lobby','甲','foreign_pro_country','RUS','0','2','3']]
  const result=await run('lobbies',[],[{command:'lobbies'},data])
  assert.equal(result[0].target,'RUS')
  assert.equal(result[1].appeasement,-5)
})
test('海外建设必须匹配所属国、州、建筑和原队列，仅核实追加一级',async()=>{
  const region='加来',kind='building_coal_mine'
  const req={command:'foreign_site',peer,region,kind}
  const data=[['foreign_total','1836.1.1','1'],['foreign_site',peer,region,kind,'0','1'],['foreign_order',COUNTRY,region,kind,'0']]
  const before=[req,data],args=[peer,region,'coal_mine']
  const {stamp,queued}=await run('foreignSite',args,prepare,before)
  assert.equal(queued,0)
  assert.ok(stamp)
  const action=[{command:'invest',peer,region,kind},once]
  const after=structuredClone(data)
  after[0][2]='2'
  after.push(['foreign_order',peer,region,kind,'1'])
  assert.equal((await run('invest',[...args,stamp],prepare,before,action,[req,after])).confirmed,true)
  await assert.rejects(run('invest',[...args,stamp],prepare,[req,after]),/变化/)
  after[3][1]=COUNTRY
  assert.equal((await run('invest',[...args,stamp],prepare,before,action,[req,after])).confirmed,false)
  data[1][1]=COUNTRY
  await assert.rejects(run('invest',[...args,stamp],prepare,before),/不匹配/)
})

test('海峡只允许本国一侧的合法变更，旧签名、缺岸和结果未变均停止',async()=>{
  const options=(n,active)=>Array.from({length:n},(_,i)=>[String(+(active===i)),'1']).flat()
  const bank=(side,tag,toll)=>['strait_'+side,'7','甲岸',tag,...options(4,toll),...options(3,0),...options(3,0)]
  const read=toll=>[{command:'straits'},[['straits','1'],['strait','7','海峡','1','0','0'],
    bank('First',COUNTRY,toll),bank('Second',peer,2)]]
  const [item]=await run('straits',[],read(0))
  assert.equal(item.ourAccess,'Open')
  assert.deepEqual(item.Second.toll.choices,[])
  const args=['7','First','toll','LowTolls',item.stamp]
  const change=[{command:'strait_set',chosen:'7',region:'甲岸',kind:'First_toll_LowTolls'},once]
  await assert.rejects(run('straitSet',args,read(2)),/最新签名/)
  await assert.rejects(run('straitSet',['7','Second',...args.slice(2)],read(0)),/最新签名/)
  await assert.rejects(run('straitSet',args,read(0),change,read(0)),/勿重复/)
  assert.equal((await run('straitSet',args,read(0),change,read(1))).confirmed,true)
  // A shore can have no controller even when the state has an owner.
  const status=read(0)
  status[1][2].splice(4,0,'所有国家')
  status[1][2].fill('0',-6)
  status[1][3].splice(4,0,'非敌国')
  const [withStatus]=await run('straits',[],status)
  assert.equal(withStatus.First.allowedStatus,'所有国家')
  assert.deepEqual(withStatus.First.allowed,{value:'All',choices:[]})
  assert.equal(withStatus.Second.allowedStatus,'非敌国')
  assert.equal(withStatus.First.toll.value,'NoTolls')
  const uncontrolled=read(0)
  uncontrolled[1][3][3]=''
  const [partial]=await run('straits',[],uncontrolled)
  assert.equal(partial.Second.controller,null)
  assert.equal(partial.First.controller,COUNTRY)
  assert.deepEqual(partial.Second.toll.choices,[])
  await assert.rejects(run('straitSet',['7','Second','toll','LowTolls',partial.stamp],uncontrolled),/最新签名/)
  const truncated=read(0)
  truncated[1][3].pop()
  await assert.rejects(run('straits',[],truncated),/不完整/)
  const incomplete=read(0)
  incomplete[1].pop()
  await assert.rejects(run('straits',[],incomplete),/不完整/)
})

test('同名编队按 ID 定位，解散要求显式确认，替换策略幂等',async()=>{
  const req={command:'formation_status'}
  const roster=flag=>[req,[['formation_status','1836.1.1','1','1'],['roster_army','1','甲','100','200','1'],
    ['roster_fleet','2','甲','100','200','1','3',flag,'1']]]
  const before=roster('0'),after=roster('1')
  const [army,fleet]=await run('formationStatus',[],before)
  const args=['1',army.stamp,'confirm']
  await assert.rejects(run('disband',args.slice(0,2),before),/confirm/)
  await assert.rejects(run('disband',['2',army.stamp,'confirm'],before),/confirm/)
  const action=[{command:'formation_disband',chosen:'1',region:'甲',kind:'army'},once]
  await assert.rejects(run('disband',args,before,action,before),/勿重试/)
  assert.equal((await run('disband',args,before,action,[req,[['formation_status','1836.1.1','0','1'],before[1][2]]])).disbanded,true)
  const toggle=['2','on',fleet.stamp]
  assert.equal((await run('replaceShips',toggle,before,[{command:'replace_ships_on',chosen:'2',region:'甲',kind:'fleet'},once],after)).changed,true)
  assert.equal((await run('replaceShips',toggle,after)).changed,false)
})
