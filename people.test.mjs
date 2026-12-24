import test from 'node:test'
import assert from 'node:assert/strict'
import {COUNTRY} from './country.mjs'
import {people,readPeople} from './people.mjs'
import {deathRows,nationalReport,nationalSnapshot} from './national-notices.mjs'
import {decisionRecord} from './decisions.mjs'

const date='1847.6.1',tag='Character,412',name='张三'
const list=(role,ids=[tag])=>[['people_'+role,date,String(ids.length)],...ids.map(id=>['person_'+role,id,name,'自由派','知识分子'])]
const raw=(rows,tips)=>Object.assign(rows,{token:'r123',raw:Object.entries(tips).map(([k,v])=>
  'VLEX;r123;'+COUNTRY+';person_'+k+';vleBegin'+v+'vleEnd;r123;END\n').join('')})
function game(){
  const state={writes:[],effect:'改变领袖',read:async(cmd,args)=>{
    if(cmd==='people_list')return list(args.kind)
    if(cmd==='person_preview')return raw([['person_preview',date,tag,'退役','1']],{info:'',requirements:'条件',errors:'',effects:state.effect})
    assert.equal(cmd,'person_detail')
    const data=[['person_profile',tag,name,'45','20','3','将领','1','1','1'],['person_trait','勇敢','3'],['person_action','退役','7','1']]
    if(args.kind==='leaders')data.push(['person_succession','1'],['person_successor','传统主义','0'])
    if(args.kind==='generals')data.push(['person_rank',state.writes.length?'新军衔':'旧军衔','20','1'])
    if(args.kind==='hireGeneral')data.push(['person_offer','1'])
    return raw(data,{hire:'招募费用',promote:'晋升费用'})
  },once:async(cmd,args)=>state.writes.push([cmd,args])}
  return state
}
test('reject incomplete, ambiguous and duplicate identities',async()=>{
  const rows=list('generals',[tag,'Character,99'])
  assert.throws(()=>readPeople(rows.slice(0,2),'generals'))
  assert.throws(()=>readPeople(list('generals',[tag,tag]),'generals'))
  const env={read:async()=>rows}
  const roster=await people('people',['generals'],env)
  assert.notEqual(roster.people[0].id,roster.people[1].id)
  await assert.rejects(people('person',['generals',name],env),/不重名/)
})
test('fresh preview binds native index, character and effects; no blind confirmation',async()=>{
  const env=game(),args=['leaders',name,'1']
  const detail=await people('person',args.slice(0,2),env)
  assert.deepEqual(detail.possibleLeaderIdeologies,['传统主义'])
  assert.deepEqual(detail.traits,['勇敢'])
  const {stamp}=await people('person',args,env)
  assert.match(stamp,/^[a-f0-9]{16}$/)
  await assert.rejects(people('personAct',[...args,stamp],env))
  env.effect='另一结果'
  await assert.rejects(people('personAct',[...args,stamp,'confirm'],env))
  assert.equal(env.writes.length,0)
  env.effect='改变领袖'
  const input=[...args,stamp,'confirm']
  const result=await people('personAct',input,env)
  assert.equal(result.confirmed,false)
  assert.deepEqual(env.writes,[['person_do',{kind:'leaders',chosen:name,label_0:tag,index:'7',label_1:'退役'}]])
  const log=decisionRecord('personAct',input,{why:'交接'},result)
  assert.equal(log.description,'人物互动 张三 退役')
  assert.ok(!JSON.stringify(log).includes(stamp))
})
test('missing native tooltip prevents a write signature',async()=>{
  const env=game(),read=env.read
  env.read=(cmd,args)=>cmd==='person_preview'?raw([['person_preview',date,tag,'退役','1']],{info:'仅有名称'}):read(cmd,args)
  assert.equal((await people('person',['leaders',name,'1'],env)).stamp,undefined)
})
test('verify promotions and recruitment from separate native reads',async()=>{
  for(const [role,choice] of [['generals','promote'],['hireGeneral','hire']]){
    const env=game(),args=[role,name,choice]
    const preview=await people('person',args,env)
    assert.equal((await people('personAct',[...args,preview.stamp,'confirm'],env)).confirmed,true)
    assert.equal(env.writes.length,1)
  }
})
test('monthly office notices ignore partial rows, keep intermediate changes and deduplicate',()=>{
  const sample=(id,ok)=>nationalSnapshot([['national_counts','0','0','0'],['watch_count_ruler',date,'1'],
    ['watch_ruler',id,id,'1'],...ok==null?[]:[['watch_action_ruler',id,'退位','0',ok]]])
  let baseline
  const report=(s,h)=>nationalReport(s,baseline,p=>{baseline=p.nationalBaseline},h)
  assert.deepEqual(report(sample('甲','0')),{})
  assert.deepEqual(report(sample('乙',null)),{})
  const result=report(sample('乙','1'),[{date,offices:sample('甲','1').offices}])
  assert.equal(result.newInteractions[0].action,'退位')
  assert.deepEqual(result.officeChanges,[{seat:'ruler',from:'甲',to:'乙'}])
  assert.deepEqual(report(sample('乙','1')),{})
  assert.deepEqual(deathRows('VLEDEATH;GBR;今天;id;甲;!\nVLEDEATH;BAD;今天;id;乙;!\n','GBR'),[{date:'今天',id:'id',name:'甲'}])
})
