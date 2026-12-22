import test from 'node:test'
import assert from 'node:assert/strict'
import {COUNTRY} from './country.mjs'
import {national} from './nation.mjs'
import {nationalReport,nationalSnapshot} from './national-notices.mjs'
import {decisionRecord,isDecision} from './decisions.mjs'

const date='1月 1, 1836'
const msg=(data,key,message)=>Object.assign(data,{token:'r0123',raw:'VLEX;r0123;'+COUNTRY+';'+key+';vleBegin'+message+'vleEnd;r0123;END\n'})
const sent=tag=>Object.assign([['once',COUNTRY]],{player:{country:tag,date,paused:true}})
test('决议与战报区分预览和执行，未核实的提示不可提交',async()=>{
  let count=0,tip='权威力 +10\n持续一年'
  const env={read:async(op,args)=>{
    if(op==='national_list')return [['national_list',date,'1'],['national_option','举办展览','7',count?'0':'1','0']]
    if(op==='national_detail')return msg([['national_detail',date,'1']],'effects',tip)
    assert.equal(op,'national_take')
    assert.deepEqual(args,{chosen:'举办展览',index:'7'})
    count++
    return sent(COUNTRY)
  }}
  const show=()=>national('decision',['1'],env)
  const first=await show()
  assert.equal(first.tooltip,tip)
  assert.equal(isDecision('decision',['1']),false)
  await assert.rejects(national('decision',['1',first.stamp],env))
  tip='新的效果'
  await assert.rejects(national('decision',['1',first.stamp,'confirm'],env))
  tip=''
  await assert.rejects(national('decision',['1',(await show()).stamp,'confirm'],env))
  assert.equal(count,0)
  tip='新的效果'
  const args=['1',(await show()).stamp,'confirm']
  const result=await national('decision',args,env)
  assert.equal(result.confirmed,true)
  assert.equal(count,1)
  assert.equal(decisionRecord('decision',args,{},result).description,'执行国家决议 举办展览')
})
test('列表缺失、同名、非法位置均不能触发写入',async()=>{
  const item=['national_option','展览','2','1','0']
  for(const entries of [[item],[item,item],[item,['national_option','展览','3','1','0']]]){
    const env={read:async op=>{assert.equal(op,'national_list');return [['national_list',date,'2'],...entries]}}
    await assert.rejects(national('decision',['1','wrong','confirm'],env))
  }
})
test('强化、幂等、互斥与停止均按运动最新状态处理',async()=>{
  let boosted=false
  const calls=[]
  const env={read:async op=>op==='campaigns'?[['campaigns',date,boosted?'30':'130','1'],
    ['campaign','改革','3','0.14','0.67',boosted?'1':'0','0','1','1']]:
    msg([['campaign_detail',date,boosted?'30':'130']],'bolsterCost','100 权威力'),
    once:async op=>{calls.push(op);boosted=op==='bolster_on'}}
  const get=()=>national('movement',['改革'],env)
  const change=async mode=>national('movement',['1',mode,(await get()).stamp,'confirm'],env)
  assert.equal((await get()).bolsterCost,'100 权威力')
  assert.equal((await change('bolster')).authorityDelta,-100)
  assert.equal((await change('bolster')).changed,false)
  await assert.rejects(change('suppress'),/先停止/)
  assert.equal((await change('stop')).mode,'neutral')
  assert.deepEqual(calls,['bolster_on','bolster_off'])
})
function fixture(){
  const target=COUNTRY==='GER'?'ITA':'GER'
  let backing=false,formed=false
  const env={countries:{[target]:{name:'新国家'}},read:async op=>{
    if(op==='nation_list')return [['nation_list',date,'1'],['nation_option','新国家','0','1','1']]
    if(op==='nation_detail')return msg([['nation_detail',date,'1','1','1','2'],['nation_major','0','1','0'],
      ['nation_state','甲','1','0'],['nation_state','乙','0','1'],['nominee','PRU',backing?'1':'0','1','1','0'],
      ['supporter','SAX','PRU']],'formConditions','控制至少一个州')
    assert.equal(op,'nation_form')
    formed=true
    return sent(target)
  },once:async(op,fields)=>{assert.equal(fields.peer,'PRU');backing=op==='unify_on'}}
  return {env,target,formed:()=>formed,show:()=>national('nation',['1'],env)}
}
test('统一支持核对候选国、撤回和旧签名',async()=>{
  const {env,show}=fixture()
  const initial=await show()
  assert.equal(initial.shortfall,0)
  assert.deepEqual(initial.candidates[0].knownSupporters,['SAX'])
  const support=(code,mode,stamp)=>national('unifySupport',['1',code,mode,stamp,'confirm'],env)
  await assert.rejects(support('FRA','on',initial.stamp))
  assert.equal((await support('PRU','on',initial.stamp)).supported,true)
  await assert.rejects(support('PRU','off',initial.stamp))
  assert.equal((await support('PRU','off',(await show()).stamp)).supported,false)
})
test('成立国家以新标签核对结果，旧身份不再读写',async()=>{
  const {env,target,show,formed}=fixture()
  const x=await show()
  await assert.rejects(national('formNation',['1',x.stamp],env))
  assert.equal(formed(),false)
  const result=await national('formNation',['1',x.stamp,'confirm'],env)
  assert.equal(result.confirmed,true)
  assert.equal(result.country,target)
  assert.equal(result.tagChanged,true)
})
test('提醒按可用状态去重，忽略玩家关闭通知的决议，残缺列表保留原基线',()=>{
  let baseline
  const sample=(rad,rows=[['national_option','展览','5','1','0'],['national_option','忽略','6','1','1']])=>
    nationalSnapshot([['national_counts','2','1','1'],...rows,['nation_option','新国家','2','1','0'],['campaign_option','改革','0',rad]])
  const report=s=>nationalReport(s,baseline,p=>{baseline=p.nationalBaseline})
  assert.deepEqual(report(sample('0.2')),{newDecisions:['展览'],canForm:['新国家']})
  assert.deepEqual(report(sample('0.26',[])),{})
  assert.deepEqual(report(sample('0.30')),{radicalismChanges:[{name:'改革',from:20,to:30}]})
  assert.deepEqual(report(sample('0.30')),{})
})
