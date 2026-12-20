import test from 'node:test'
import assert from 'node:assert/strict'
import {runOps,supported} from './ops.mjs'
import {packet} from './wire-format.mjs'
import {COUNTRY} from './country.mjs'
import {isDecision} from './decisions.mjs'
import {parseCompanies} from './companies.mjs'

const date='1836.1.1',type='开平矿务局',id='company_kaiping_mining'
const coal='building_coal_mine',ack=[['once',COUNTRY]]
function empty(open='1'){return [['companies_total',date,'0',open]]}
function owned(){
  return [['companies_total',date,'1','1'],
    ['companies_industry',type,coal,'0','8'],
    ['companies_item',type,'新矿业','16.2','0','1','1','45.2','60','0.3','-32.7']]
}
function candidates(){
  return [['company_candidates_total',date,'1','1'],
    ['company_candidates_item',type,'0','1','2'],
    ['company_candidates_industry',type,'building_railway','1'],
    ['company_candidates_industry',type,coal,'0']]
}
function desc(rows,body='核实操作'){
  rows.push([rows[0][0].replace('_total','_desc'),type])
  rows.token='r12'
  rows.raw='VLEC;r12;'+COUNTRY+';vleBegin'+body+'vleEnd;r12;END\n'
  return rows
}
async function run(op,args,...steps){
  assert.ok(supported.includes(op))
  const seen=[]
  try{
    return await runOps(op,args,async req=>{
      packet('loc',req)
      seen.push([req.command,req.chosen])
      return steps[seen.length-1]?.[1]
    })
  }finally{assert.deepEqual(seen,steps.map(([command,,chosen])=>[command,chosen]))}
}
const home=rows=>['companies',rows]
const options=rows=>['company_candidates',rows,type]
const creation=()=>[home(empty()),options(desc(candidates()))]
const removal=()=>[home(owned()),['companies',desc(owned()),type]]
test('本国公司查询保留改名、繁荣度、生产率、利润和产业等级',async()=>{
  const x=await run('company',['新矿业'],...removal())
  assert.equal(x.id,id)
  assert.equal(x.prosperity,45.2)
  assert.equal(x.targetProsperity,60)
  assert.equal(x.productivity,'16.2')
  assert.equal(x.profit,-32.7)
  assert.deepEqual(x.buildings,[{building:coal,levels:8}])
  assert.equal((await run('companies',[undefined,undefined],home(empty()))).total,0)
})
test('候选查询按需打开面板，区分筛选后空列表与未打开面板',async()=>{
  const result=await run('companyCandidates',[],home(empty('0')),['companies_open',[['acted','0']]],
    ['company_candidates',[['company_candidates_total',date,'0','1']]])
  assert.equal(result.scope,'filtered')
  assert.equal(result.total,0)
  assert.throws(()=>parseCompanies([['company_candidates_total',date,'0','0']],true,{}))
  const choice=await run('companyCandidates',[id],...creation())
  assert.equal(choice.buildings[0].building,coal)
  assert.equal(choice.description,'核实操作')
})
test('按类型 ID 成立，按自定义名称解散，分别读回核实',async()=>{
  const create=await run('createCompany',[id],...creation())
  assert.match(create.stamp,/^[0-9a-f]{16}$/)
  const created=await run('createCompany',[id,create.stamp],...creation(),['company_create',ack,type],home(owned()))
  assert.ok(created.confirmed)
  assert.equal(created.company.name,'新矿业')
  const remove=await run('removeCompany',['新矿业'],...removal())
  assert.notEqual(remove.stamp,create.stamp)
  const removed=await run('removeCompany',['新矿业',remove.stamp],...removal(),['company_remove',ack,type],home(empty()))
  assert.equal(removed.total,0)
  assert.ok(removed.confirmed)
  assert.equal(isDecision('removeCompany',[type]),false)
  assert.equal(isDecision('createCompany',[id,create.stamp]),true)
})
test('原版禁用或无说明时不给校验码，说明变化拒绝提交',async()=>{
  const blocked=candidates()
  blocked[1][3]='0'
  for(const rows of [desc(blocked),candidates()]){
    const preview=await run('createCompany',[type],home(empty()),options(rows))
    assert.equal(preview.stamp,undefined)
  }
  const {stamp}=await run('createCompany',[id],...creation())
  await assert.rejects(run('createCompany',[id,stamp],home(empty()),options(desc(candidates(),'费用变化'))),/预览已变化/)
})
test('公司重名、产业缺失或序号重复均拒绝',()=>{
  const duplicate=owned()
  duplicate[0][2]='2'
  duplicate.push([...duplicate[2]])
  assert.throws(()=>parseCompanies(duplicate,false,{}),/重名/)
  assert.throws(()=>parseCompanies(candidates().slice(0,3),true,{}))
  const broken=candidates()
  broken[2][3]='0'
  assert.throws(()=>parseCompanies(broken,true,{}))
})
function filtered(available='0'){
  const rows=candidates()
  rows[0].push(available,'0','0','0','0','0','0')
  return ['company_candidates',rows]
}
test('公司面板筛选先读状态，切换后核实，重复请求不再操作',async()=>{
  const current=await run('companyFilter',[],home(empty()),filtered())
  assert.equal(current.filters.available,false)
  const toggle=['company_filter',[['acted','0']],'available']
  const result=await run('companyFilter',['available','on'],home(empty()),filtered(),toggle,filtered('1'))
  assert.equal(result.before.filters.available,false)
  assert.equal(result.filters.available,true)
  assert.equal(result.confirmed,true)
  assert.equal((await run('companyFilter',['available','on'],home(empty()),filtered('1'))).attempted,false)
  assert.equal((await run('companyFilter',['available','off'],home(empty()),filtered('1'),toggle,filtered())).filters.available,false)
  await assert.rejects(run('companyFilter',['available','on'],home(empty()),filtered(),toggle,filtered()),/勿直接重试/)
  await assert.rejects(run('companyFilter',['unknown','off']),/筛选键/)
  await assert.rejects(run('companyFilter',[],home(empty()),['company_candidates',candidates()]),/同步更新/)
  assert.throws(()=>parseCompanies(filtered('2')[1],true,{}))
})
test('公司搜索只在当前面板范围筛选产业、名称、类型 ID 和可成立状态',async()=>{
  for(const term of ['开平','KAIPING','building_coal_mine']){
    const result=await run('companySearch',[term,'available'],home(empty()),filtered())
    assert.equal(result.items[0].id,id)
  }
  const none=await run('companySearch',['*','blocked'],home(empty()),filtered())
  assert.equal(none.total,0)
  assert.equal(none.panelTotal,1)
  await assert.rejects(run('companySearch',['*','bad']),/用法/)
})
test('公司繁荣和威望商品状态按原版标志读取，旧数据不误报为否',()=>{
  const rows=owned()
  assert.equal(parseCompanies(rows,false,{}).items[0].prosperous,null)
  rows[2].push('1','0')
  const item=parseCompanies(rows,false,{}).items[0]
  assert.equal(item.prosperous,true)
  assert.equal(item.producingPrestigeGoods,false)
  rows[2][11]='2'
  assert.throws(()=>parseCompanies(rows,false,{}))
})
test('解散后公司仍存在或缺少执行回执时不重发',async()=>{
  const {stamp}=await run('removeCompany',[id],...removal())
  for(const tail of [[['company_remove',[],type]],[['company_remove',ack,type],home(owned())]])
    await assert.rejects(run('removeCompany',[id,stamp],...removal(),...tail),/勿重复提交/)
  await assert.rejects(run('removeCompany',[id,stamp,'多余']),/参数过多/)
})
