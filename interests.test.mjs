import test from 'node:test'
import assert from 'node:assert/strict'
import {interests} from './foreign.mjs'

const base=[['interests','2'],['interest','华北','1','1'],['interest','华南','0','1'],
  ['interest_tier','积极参与','0'],['interest_tier','霸权支配','1']]
const first=['interest_involvement','0','1650.2','2700','2500','10000']
const second=['interest_involvement','1','9500','8500','10000','10000']
test('地区参与度按位置合并，目标已达标时保留当前差额，最高级没有下一门槛',()=>{
  const {involvement:[a,b]}=interests([...base,second,first])
  assert.deepEqual(a,{region:'华南',tier:'积极参与',current:1650.2,target:2700,trend:'rising',nextThreshold:2500,gap:849.8,targetGap:0})
  assert.equal(b.trend,'falling')
  assert.equal(b.nextThreshold,null)
  assert.equal(b.gap,null)
  assert.equal(b.targetGap,null)
})
test('兼容旧模组，缺行、重复和非法上限不当作零',()=>{
  assert.equal(interests(base).involvement,null)
  assert.deepEqual(interests([['interests','0']]).involvement,[])
  assert.throws(()=>interests([...base,first]))
  assert.throws(()=>interests([...base,first,first]))
  assert.throws(()=>interests([...base,second,[...first.slice(0,4),'0','10000']]))
  const stable=interests([...base,second,['interest_involvement','0','1500','1500','2500','10000']])
  assert.equal(stable.involvement[0].targetGap,1000)
  assert.equal(stable.involvement[0].trend,'stable')
})
