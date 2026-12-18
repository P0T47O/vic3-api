import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectScripts,runOps} from './ops.mjs'
import {eventOutput} from './event-output.mjs'
import {attachTooltips} from './event-tooltip.mjs'
import {lawAmendments,tooltipAmendments} from './effects.mjs'
import {urgent} from './agenda.mjs'
import {scanEffects} from './effect-scan.mjs'

const ransom='amendment_individual_redemption_payments',concession='amendment_generic_sponsor_polstr_increase'
test('现行法律和在审法案的效果分开，数量不一致必须提示',async()=>{
  const rows=[['active_amendment',ransom],['active_amendment_count','1'],['law_base','佃农','1'],
    ['bill_amendment',concession],['bill_amendment_count','1'],['bill','农奴制','1','0','20','20','20','40','日期','0']]
  const law=await runOps('law',['serfdom'],async()=>rows)
  assert.equal(law.currentLawEffects.amendments[0].id,ransom)
  const bill=await runOps('bill',[],async()=>rows)
  assert.equal(bill.amendments[0].id,concession)
  assert.equal(bill.amendmentWarning,undefined)
  assert.ok(lawAmendments([],'bill_amendment').amendmentWarning)
  assert.ok(lawAmendments([['bill_amendment_count','2']],'bill_amendment').amendmentWarning)
})

test('私人赎回付款展示四项效果，原生提示与风险分页不吞掉后段代价',()=>{
  const item=inspectScripts('eventInfo','labor_rights.3').candidates[1]
  const effect=item.effects.find(e=>e.type===ransom)
  assert.equal(effect.scope,'currently_enacting_law')
  assert.equal(effect.sponsor,'scope:serf_owners')
  assert.equal(effect.amendment.summary.length,4)
  const text=effect.amendment.summary.join(' ')
  for(const pat of [/贵族生活水平 \+3/,/农业.*自给农生活水平 -2/,/牧场.*自给农生活水平 -2/,/政治运动.*\+35%/])assert.match(text,pat)
  const rows={native:[{index:1,count:1,text:'妥协',description:'立法成功率提高'}]}
  const options=attachTooltips([{...item,label:'妥协',enabled:true,selectable:true,effects:[...Array(15).fill({effect:'unexpanded'}),effect]}],rows)
  const out=eventOutput({options,count:1})
  assert.equal(out.options[0].amendmentChanges[0].type,ransom)
  assert.equal(out.options[0].manual,true)
  assert.equal(urgent(out),true)
})

test('政治让步区分提案集团、国家和重名候选，不把动态键当作零代价',()=>{
  const a=inspectScripts('eventInfo','agitators_law_events.7').candidates[0]
  assert.match(a.hints.join(' '),/权威力花费 \+50.*提案集团.*\+20%/)
  const v=tooltipAmendments({tooltip:'政治让步被添加到佃农'})
  assert.ok(v.manual&&v.tooltipAmendments.length>1)
  assert.ok(inspectScripts('amendmentInfo','amendment_unknown').partial)
  const [e]=scanEffects('active_law:lawgroup_citizenship ?= { add_amendment = { type = scope:ig.var:negotiation_amendment_type } }')
  assert.equal(e.effect,'add_amendment')
  assert.equal(e.uncertain,true)
})
