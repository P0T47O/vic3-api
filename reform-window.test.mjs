import test from 'node:test'
import assert from 'node:assert/strict'
import {reformFields,reformNotice} from './reform-window.mjs'

function memory(){
  const data={}
  return {read:()=>data,update:patch=>Object.assign(data,patch)}
}
const sample=(date,days,score=43)=>({country:'BEL',date,...reformFields([['free_reform',String(days),String(score)]])})

test('only a unique live free-reform receipt enables the reminder',()=>{
  const row=['free_reform','49','43']
  assert.deepEqual(reformFields([row]),{freeReform:{daysLeft:49,legitimacy:43}})
  for(const rows of [[],[['election','1']],[row,row],[['free_reform','-1','43']],[['free_reform','49','']]])
    assert.deepEqual(reformFields(rows),{})
  assert.equal(reformNotice({country:'BEL',date:'1月 1, 1837'},memory()),undefined)
})
test('same window stops once, low legitimacy receives a single deadline reminder',()=>{
  const db=memory()
  const first=sample('1月 1, 1837',70)
  assert.match(reformNotice(first,db).reason,/70天.*43.*cabinet open/)
  assert.equal(reformNotice(first,db),undefined)
  assert.equal(reformNotice(sample('2月 1, 1837',39),db),undefined)
  assert.match(reformNotice(sample('3月 1, 1837',11),db).type,/即将到期/)
  assert.equal(reformNotice(sample('3月 8, 1837',4),db),undefined)
  assert.ok(reformNotice(sample('1月 1, 1841',70),db))
})
test('healthy cabinet skips second stop, late first observation is not repeated',()=>{
  const db=memory()
  assert.ok(reformNotice(sample('1月 1, 1837',49),db))
  assert.equal(reformNotice(sample('2月 1, 1837',18,82),db),undefined)
  const late=memory()
  assert.ok(reformNotice(sample('2月 1, 1837',18),late))
  assert.equal(reformNotice(sample('2月 2, 1837',17),late),undefined)
})
