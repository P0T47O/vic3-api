import test from 'node:test'
import assert from 'node:assert/strict'
import {COUNTRY} from './country.mjs'
import {runOps,supported} from './ops.mjs'
import {packet} from './wire-format.mjs'
import {isDecision,describe} from './decisions.mjs'
import {parseIncorporation,parseOwnership} from './property.mjs'

const region='佛兰德',kind='building_logging_camp',target={region,kind}
const args=['flanders','logging_camp']
function state(done='0',busy='0',can='1'){
  const rows=[['incorporation_total','1'],['incorporation',region,'15.20','0.25',done,busy,can]]
  if(busy==='1')rows.push(['incorporation_time',region,'3年'])
  return rows
}
function building(gov=1,sale='0',toggle='1'){
  const rows=[['ownership',region,kind,'3','1836.1.1',sale,toggle,'1','2'],
    ['owner_private',region,kind,'FRA','1',String(3-gov)],['owner_public',region,kind,COUNTRY,'0',String(gov)],
    ['ownership_desc',COUNTRY]]
  rows.token='ra1'
  rows.raw='VLEO;ra1;'+COUNTRY+';vleBegin国有化一级\n补偿说明vleEnd;ra1;END\r\n'
  return rows
}
const ack=[['once',COUNTRY]]
function scripted(...steps){
  const exchange=async request=>{
    packet('loc',request)
    const [command,response]=steps.shift()
    assert.equal(request.command,command)
    if(command==='incorporate')assert.equal(request.region,region)
    else if(command!=='incorporation'&&command!=='nationalize_quote')assert.deepEqual({region:request.region,kind:request.kind},target)
    return response
  }
  return async(op,params)=>{
    assert.ok(supported.includes(op))
    try{return await runOps(op,params,exchange)}
    finally{assert.equal(steps.length,0)}
  }
}
const closed=[['quote_probe',COUNTRY]]
const quote=rows=>['nationalize_quote',rows]
function popup(levels=0,type=kind){
  const rows=[...closed,['nationalize_quote','1836.1.1',String(levels),'1',String(levels*120),'1'],
    ['quote_kind',type],['quote_group','私人持有','0']]
  rows.token='ra2'
  rows.raw='VLEQ;ra2;'+COUNTRY+';group0;vleBegin每级120vleEnd;ra2;END\n'
  return rows
}
test('自动报价只选择预览并关闭新窗口，核对持股，不提交国有化',async()=>{
  for(const initial of [0,1]){
    const final=popup(initial||2)
    const run=scripted(quote(closed),['ownership',building()],['quote_open',ack],quote(popup(initial)),
      ...initial?[]:[['quote_all',ack],quote(final)],quote(final),['quote_close',ack],quote(closed),['ownership',building()])
    const result=await run('nationalizeQuote',args)
    assert.equal(result.selection,initial?'default':'allEligible')
    assert.equal(result.compensationTotal,initial?120:240)
    assert.equal(result.groups[0].details,'每级120')
    assert.equal(result.open,false)
    assert.equal(result.stamp,undefined)
  }
})
test('关闭时返回明确状态，已有窗口、类型不符或持股变化时停止',async()=>{
  assert.deepEqual(await scripted(quote(closed))('nationalizeQuote',[]),{open:false})
  await assert.rejects(scripted(quote(popup(1)))('nationalizeQuote',args),/已有/)
  await assert.rejects(scripted(quote(closed),['ownership',building()],['quote_open',ack],
    quote(popup(1,'building_coal_mine')))('nationalizeQuote',args),/建筑类型/)
  await assert.rejects(scripted(quote(closed),['ownership',building()],['quote_open',ack],
    quote(popup(1)),quote(popup(1)),['quote_close',ack],quote(closed),['ownership',building(2)])('nationalizeQuote',args),/持股/)
})
test('整合州读取费用，提交后确认已经开始，重复请求不写入',async()=>{
  const busy=state('0','1','0')
  const run=scripted(['incorporation',state()],['incorporate',ack],['incorporation',busy])
  const result=await run('incorporate',['flanders'])
  assert.equal(result.bureaucracyCost,15.2)
  assert.equal(result.timeLeft,'3年')
  assert.equal(result.confirmed,true)
  assert.equal((await scripted(['incorporation',busy])('incorporate',[region])).changed,false)
  assert.equal((await scripted(['incorporation',state()])('incorporation',[undefined,undefined])).length,1)
})
test('缺州、重名、缺时间和禁止整合均停止',async()=>{
  assert.throws(()=>parseIncorporation(state().slice(0,1)))
  assert.throws(()=>parseIncorporation([['incorporation_total','2'],state()[1],state()[1]]),/重复/)
  assert.throws(()=>parseIncorporation(state('0','1').slice(0,2)))
  await assert.rejects(scripted(['incorporation',state('0','0','0')])('incorporate',[region]),/不允许/)
})
test('私有化开关只执行一次，禁止时仍可查询',async()=>{
  for(const wanted of ['on','off']){
    const off=building(),on=building(1,'1')
    const [before,after]=wanted==='on'?[off,on]:[on,off]
    const run=scripted(['ownership',before],['privatize_'+wanted,ack],['ownership',after])
    assert.equal((await run('privatize',[...args,wanted])).privatization,wanted==='on')
    assert.equal((await scripted(['ownership',after])('privatize',[...args,wanted])).changed,false)
  }
  const blocked=building(1,'0','0')
  assert.equal((await scripted(['ownership',blocked])('ownership',args)).canToggle,false)
  await assert.rejects(scripted(['ownership',blocked])('privatize',[...args,'on']),/不允许/)
})
test('国有化预览绑定国家、日期、说明和持有量，重新核对后仅确认一级',async()=>{
  const preview=await scripted(['ownership',building()])('nationalize',args)
  assert.match(preview.stamp,/^[a-f0-9]{16}$/)
  assert.equal(preview.owners[0].government,true)
  const changed=building()
  changed[0][4]='1836.1.2'
  const other=building()
  other.raw=other.raw.replace('补偿说明','费用变化')
  for(const rows of [changed,other,building(2),building(1,'1')])
    await assert.rejects(scripted(['ownership',rows])('nationalize',[...args,preview.stamp]),/失效/)
  const run=scripted(['ownership',building()],['nationalize',ack],['ownership',building(2)])
  const after=await run('nationalize',[...args,preview.stamp])
  assert.equal(after.governmentLevels,2)
  assert.equal(after.confirmed,true)
})
test('缺少说明不给校验码，持股不完整、重复、错州均报错',()=>{
  const rows=building()
  rows.raw=''
  assert.equal(parseOwnership(rows,target).stamp,undefined)
  for(const [i,value] of [[1,'错州'],[4,'0'],[5,'1']]){
    const invalid=building()
    invalid[1][i]=value
    assert.throws(()=>parseOwnership(invalid,target))
  }
})
test('无唯一执行回执或读回没有变化时不重发',async()=>{
  const {stamp}=parseOwnership(building(),target)
  for(const steps of [[['nationalize',[]]],[['nationalize',ack],['ownership',building()]]])
    await assert.rejects(scripted(['ownership',building()],...steps)('nationalize',[...args,stamp]),/勿重复提交/)
})
test('预览不记为决策，决策描述隐藏校验码，拒绝多余参数',async()=>{
  assert.equal(isDecision('nationalize',args),false)
  assert.equal(isDecision('privatize',[...args,'status']),false)
  const params=[...args,'1234567890abcdef']
  assert.ok(isDecision('nationalize',params))
  assert.doesNotMatch(describe({op:'nationalize',args:params}),/1234567890abcdef/)
  await assert.rejects(scripted()('nationalize',[...params,'2']),/多余/)
})
