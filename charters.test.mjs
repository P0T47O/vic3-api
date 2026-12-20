import test from 'node:test'
import assert from 'node:assert/strict'
import {runOps} from './ops.mjs'
import {COUNTRY} from './country.mjs'
import {packet} from './wire-format.mjs'
import {isDecision} from './decisions.mjs'
import {parseCompanies} from './companies.mjs'

const date='1877.3.1',type='开平矿务局',name='新矿业',id='company_kaiping_mining'
const block=(prefix,key,text)=>prefix+';r123;'+COUNTRY+';'+key+';vleBegin'+text+'vleEnd;r123;END\n'
const company=()=>[['companies_total',date,'1','0'],['companies_item',type,name,'1.25','0','1','0','50','70','0.1','500','1','0']]
const targetFor=k=>k==='colonization'?'北京':['industry','monopoly'].includes(k)?'building_iron_mine':null
function fixture(kind,{active=false,valid=true,desc='授权说明',cost='25',effect='授权效果',fault}={}){
  const target=targetFor(kind),mode=active?'revoke':'grant'
  const key='charter_'+kind
  const rows=[['charters_total',type,name,date,'1','3','1'],[key,'原版授权名',cost,active?'1':'0',...target?[active?'0':'1']:[]],
    [key+'_'+mode,...target?[target]:[],valid?'1':'0']]
  rows.raw=block('VLEH',kind,effect)
  rows.token='r123'
  if(desc!=null){
    rows.push([key+'_'+mode+'_desc',type])
    rows.raw+=block('VLEK',kind+'_'+mode,desc)
  }
  if(fault)fault(rows)
  return rows
}
function setup(kind,mode,options={},after={}){
  const active=mode==='revoke',target=targetFor(kind)
  const args=[id,mode,kind,...target?[target]:[]]
  const base={chosen:type,label_0:name}
  const params={...base,kind,index:mode,...target?{region:target}:{}}
  let writes=0
  const run=stamp=>runOps('charter',stamp?[...args,stamp]:args,async req=>{
    packet('loc',req)
    switch(req.command){
      case 'companies':return company()
      case 'charters':
        assert.deepEqual(req,{command:'charters',...writes?base:params})
        return writes?fixture(kind,{active:!active,desc:null,...after}):fixture(kind,{active,...options})
      case 'charter_toggle':
        assert.deepEqual(req,{command:'charter_toggle',...params})
        writes++
        return [['once',COUNTRY]]
      default:throw Error(req.command)
    }
  })
  return {run,args,writes:()=>writes}
}
for(const kind of ['trade','investment','monopoly','industry','colonization']){
  test(kind+' 授予和撤销均绑定公司、目标、费用与方向，提交一次后独立读回',async()=>{
    for(const mode of ['grant','revoke']){
      const {args,run,writes}=setup(kind,mode)
      const preview=await run()
      assert.equal(preview.free.remaining,2)
      assert.equal(preview.target,targetFor(kind))
      assert.equal(preview.effects,'授权效果')
      assert.equal(preview.description,'授权说明')
      assert.equal(preview.cooldownMonths,kind==='colonization'?null:60)
      assert.match(preview.stamp,/^[0-9a-f]{16}$/)
      assert.equal(isDecision('charter',args),false)
      assert.equal(isDecision('charter',[...args,preview.stamp]),true)
      assert.equal(writes(),0)
      const changed=await run(preview.stamp)
      assert.equal(changed.confirmed,true)
      assert.equal(changed.after.active.length,mode==='grant'?1:0)
      assert.equal(writes(),1)
    }
  })
}
test('授权读取允许无目标，拒绝回执缺项、错公司、重名和不完整说明',async()=>{
  const rows=fixture('industry',{desc:null})
  const run=()=>runOps('charters',[id],async req=>req.command==='companies'?company():rows)
  assert.equal((await run()).items[0].potential[0].name,'铁矿')
  rows[0][2]='另一家公司'
  await assert.rejects(run(),/公司或日期/)
  rows[0][2]=name
  rows[1][4]='2'
  await assert.rejects(run(),/缺失或重名/)
  rows.push([...rows[2]])
  await assert.rejects(run(),/缺失或重名/)
  const bad=setup('investment','grant',{fault:r=>{r.raw=r.raw.split('VLEK')[0]}})
  assert.equal((await bad.run()).stamp,undefined)
  const absent=setup('monopoly','grant',{desc:null})
  await assert.rejects(absent.run(),/授权说明/)
})
test('冷却中不给签名，费用变化拦截旧签名，执行后未变化不重发',async()=>{
  const frozen=setup('industry','revoke',{valid:false,desc:'1880年3月1日前无法撤销'})
  const blocked=await frozen.run()
  assert.equal(blocked.stamp,undefined)
  assert.equal(blocked.cooldownUntilText,'1880年3月1日')
  const {stamp}=await setup('industry','grant').run()
  const changed=setup('industry','grant',{cost:'30'})
  await assert.rejects(changed.run(stamp),/预览已变化/)
  assert.equal(changed.writes(),0)
  const stuck=setup('industry','grant',{},{active:false})
  await assert.rejects(stuck.run(stamp),/勿重复提交/)
  assert.equal(stuck.writes(),1)
})
test('五类授权一起读取，原版空列表与缺少回执分开处理',async()=>{
  const rows=[['charters_total',type,name,date,'0','0','5']]
  for(const k of ['industry','trade','investment','monopoly','colonization'])rows.push(...fixture(k,{desc:null}).slice(1))
  const run=()=>runOps('charters',[id],async req=>req.command==='companies'?company():rows)
  assert.equal((await run()).items.length,5)
  rows.splice(1)
  await assert.rejects(run(),/回执/)
  rows[0][6]='0'
  assert.equal((await run()).total,0)
})
test('公司目录仅查本地数据，区分基础产业、扩展产业与繁荣奖励',async()=>{
  const result=await runOps('companyInfo',[id],()=>assert.fail('不应访问游戏'))
  assert.deepEqual(result.potentialBuildings.map(x=>x.building),['building_iron_mine','building_lead_mine'])
  assert.equal(result.prosperityEffects[0].key,'country_tech_spread_mult')
  assert.equal(result.prosperityEffects[0].value,0.1)
})
test('实时公司详情核对总部、潜在产业、商品和原版效果',async()=>{
  const rows=company()
  rows[1][6]='1'
  rows.push(['companies_industry',type,'building_iron_mine','0','4','1'])
  rows.push(['companies_profile',type,'1','1','1'],['companies_hq','河北'],['companies_extension','building_iron_mine','0'],['companies_prestige','精密工具','0'])
  rows.token='r123'
  rows.raw=block('VLEF','prosperity','科技扩散 +10%')+block('VLEF','construction','+15%')
  const info=parseCompanies(rows,false,{},type).items[0]
  assert.equal(info.headquarters,'河北')
  assert.equal(info.buildings[0].additional,true)
  assert.deepEqual(info.potentialBuildings,['building_iron_mine'])
  assert.deepEqual(info.prestigeGoods,['精密工具'])
  assert.equal(info.effects.prosperity,'科技扩散 +10%')
  assert.equal(info.effects.construction,'+15%')
  assert.equal(info.effects.throughput,null)
  rows.pop()
  assert.throws(()=>parseCompanies(rows,false,{},type),/回执/)
})
