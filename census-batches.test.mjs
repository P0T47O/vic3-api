import test from 'node:test'
import assert from 'node:assert/strict'
import {collectCensus} from './census-batches.mjs'
import {plan} from './planner.mjs'
import {decode,decodePolitics} from './analysis.mjs'
import {packet} from './wire-format.mjs'
import {COUNTRY} from './country.mjs'

const date='1月 1, 1838'
const snapshot={country:COUNTRY,date,reason:'manual',finance:{legitimacy:61},enacting:null}
function core(count){
  const rows=[['census',date,'100','90','10','科技','8','1',String(count),'1'],
    ['faction','知识分子','0.15','4','1','0']]
  rows.snapshot=snapshot
  for(let i=0;i<count;i++)rows.push(['area','州'+i,'100','1','0','2','1','1','1','0','0','0'])
  return rows
}
function chunk({command,...params}){
  assert.equal(command,'census_sites')
  const names=Object.values(params)
  assert(names.length<=8)
  return names.flatMap(n=>[['site_batch',n,date],['vacant1',n],
    ['site0',n,'building_textile_mills','1','10','20','5','1','0','0','10']])
}
test('大国分批采集，空槽计数不纳入经营数据',async()=>{
  let calls=0
  const rows=await collectCensus(async req=>{
    packet('loc',req)
    return ++calls===1?core(73):chunk(req)
  })
  const report=decode(rows)
  assert.equal(calls,11)
  assert.equal(report.states.length,73)
  assert.equal(report.sites.length,73)
  assert.equal(report.budget.weekly,10)
})
test('建筑回执跨日、错州、缺行、重复或未复位时立即停止，不重发',async()=>{
  for(const breakBatch of [r=>r[0][2]='次日',r=>r[1][1]='外州',r=>r.pop(),r=>r.push(r[0]),()=>{throw Error('未确认复位')}]){
    let calls=0
    await assert.rejects(collectCensus(async req=>{
      if(++calls===1)return core(17)
      const rows=chunk(req)
      if(calls===3)breakBatch(rows)
      return rows
    }),/第 2\/3 批.*州8/)
    assert.equal(calls,3)
  }
})
test('改组后 politics 只查政治快照和运动，不采集建筑、不写综合历史',async()=>{
  const rows=[['politics_scan',date,'1'],['faction','知识分子','0.15','4','1','0'],['exiles','0','0']]
  rows.snapshot=snapshot
  const result=await plan('politics',[],{
    send:async req=>{packet('loc',req);assert.equal(req.command,'politics_scan');return rows},
    execute:async op=>{assert.equal(op,'movements');return []},
    history:()=>assert.fail('不应写入部分调查')
  })
  assert.equal(result.legitimacy,61)
  assert.equal(result.governmentClout,15)
  assert.equal(result.groups[0].government,true)
  rows[0][2]='2'
  assert.throws(()=>decodePolitics(rows),/集团数据不完整/)
})
test('在审法案保留集团支持变化和检查点，错日期拒绝',async()=>{
  const rows=[['politics_scan',date,'1'],['reform','知识分子','0.15','4','1','0','2']]
  rows.snapshot={...snapshot,enacting:{name:'专职警察部队'}}
  const p=await plan('politics',[],{send:async()=>rows,execute:async op=>op==='bill'?{enacting:'专职警察部队',success:20}:[]})
  assert.equal(p.cloutGainingApproval,15)
  assert.equal(p.checkpoint.success,20)
  rows[0][1]='次日'
  assert.throws(()=>decodePolitics(rows),/不一致/)
})
