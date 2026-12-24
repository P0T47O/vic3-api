import test from 'node:test'
import assert from 'node:assert/strict'
import {packet} from './wire-format.mjs'
import {readPeople} from './people.mjs'
import {deathNotice,deathRows} from './national-notices.mjs'
import {parseEvents} from './event-index.mjs'
import {defaults,blocker} from './agenda.mjs'
import {parseProposals} from './diplomacy.mjs'

test('native handle is allowed only for the exact character identity parameter',()=>{
  const handle='dw_1011126391,hB+/AQ=='
  for(const command of ['person_detail','person_preview','person_do','person_promote','person_hire'])
    assert.ok(packet('loc',{command,label_0:handle}).includes(handle))
  for(const req of [{command:'person_do',chosen:handle},{command:'people_list',label_0:handle},
    ...['a=b',handle+';',handle+'[x]',handle+'\\',handle+'"'].map(label_0=>({command:'person_do',label_0}))])
    assert.throws(()=>packet('loc',req))
})
test('heir formatting removed and unnamed death resolved only from matching identity',()=>{
  const data=readPeople([['people_heir','today','1'],['person_heir','id','甲','温和派','\x15title 无政治阵营\x15!']],'heir')
  assert.equal(data.people[0].group,'无政治阵营')
  const [death]=deathRows('VLEDEATH;BEL;today;id; ;!\n','BEL')
  assert.equal(deathNotice(death,{a:{id:'id',name:'甲'}}).name,'甲')
  assert.equal(deathNotice(death,{a:{id:'other',name:'乙'}}).unknown,true)
  assert.equal(deathNotice(death,{a:{id:'id',name:'甲'},b:{id:'id',name:'乙'}}).name,null)
})
test('defer only known static text, never the three BEL crash families',()=>{
  const safe=(id,desc,extra='')=>parseEvents(id+' = { title = t desc = d '+extra+' option = { name = a } }',
    new Map([['t','标题'],['d',desc],['a','选项']]))[id].staticWindow
  assert.equal(defaults.eventPolicy,'immediate')
  assert.equal(blocker([],defaults),'即时上报')
  assert.ok(safe('stable.1','正文'))
  assert.ok(!safe('stable.1',"[SCOPE.sCharacter('x').GetFullName]"))
  assert.ok(!safe('stable.1','$other$'))
  assert.ok(!safe('stable.1','正文','flavor = { trigger = yes }'))
  for(const id of ['treaty_of_london_events.2','lobby_events.11','agitators_election_events.1'])
    assert.ok(!safe(id,'正文'))
})
test('non-demand invitations never reuse diplomatic demand descriptions',()=>{
  const rows=[['proposals','1'],['proposal','GBR','英国','0','0','1','1','1']]
  for(const raw of ['VLEP3;ra;BEL;0;vleBegin邀请vleEnd;ra;END\n',
    'VLEP;ra;BEL;0;vleBegin邀请vleEnd;ra;vleBegin战争要求vleEnd;ra;END\n']){
    const [item]=parseProposals(rows,raw,'ra','BEL').items
    assert.equal(item.tooltip,'邀请')
    assert.equal(item.description,undefined)
    assert.equal(item.wouldRepudiateObligation,undefined)
  }
})
