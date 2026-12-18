import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {recapDue,saveRecap,chronicle} from './chronicle.mjs'
import {COUNTRY} from './country.mjs'
import {stewardPlan} from './govern.mjs'
import {History} from './history.mjs'
import {parsePanel,reportBody,reportFile,reportKeys,uiText} from './panel-format.mjs'
import {panelData,publishPanel} from './panel-report.mjs'

const otherCountry=COUNTRY==='FRA'?'BEL':'FRA'
const date='1月 27, 1844'
function memoryHistory(t){
  const db=new History(':memory:')
  t.after(()=>db.close())
  return db
}
function snapshot(date,options={}){
  return {date,country:COUNTRY,sites:[],stats:{gdp:2000,sol:12,reserves:400},
    finance:{legitimacy:80},states:[{unemployed:20}],budget:{weekly:10,bureaucracy:{net:30}},
    literacyPct:45,...options}
}

const slots=(...args)=>args.map((x,i)=>['ui_slot',String(i),x])
test('面板回执只接受一套完整设置，未选项继承客户端配置',()=>{
  assert.equal(parsePanel([['unrelated']]),undefined)
  const empty=slots('0','0','0','0','0','0')
  assert.deepEqual(parsePanel(empty),{schedule:{},reports:true})
  assert.deepEqual(parsePanel([['unrelated'],...slots('3','2','4','2','1','1')]),{
    schedule:{planningMonths:6,eventPolicy:'immediate',eventSafetyDays:7,maxPendingEvents:5,mergeDays:0},
    reports:true
  })
  assert.deepEqual(parsePanel([...slots('0','0','0','0','0','2')]),{schedule:{},reports:false})
  assert.throws(()=>parsePanel([...empty, ...empty]),/回执不完整/)
  assert.throws(()=>parsePanel([empty[0],...empty.slice(0,-1)]),/回执不完整/)
  assert.throws(()=>parsePanel(empty.slice(0,-1)),/回执不完整/)
  assert.throws(()=>parsePanel([...slots('5','0','0','0','0','0')]),/planningMonths/)
})

test('战报本地化值过滤注入语法与控制字符，并按码点截断',()=>{
  const injection='甲\n"\\[]$#@{}|<>\u2028\u2029\u0000\u202e乙'
  assert.equal(uiText(injection),'甲 乙')
  assert.equal(uiText('𠀀𠀁𠀂𠀃',3),'𠀀𠀁…')
  const body=reportBody({ledger:[[injection]],story:[[injection]],unexpected:'伪造键'})
  const lines=body.trimEnd().split('\n')
  assert.equal(lines[0],'l_simp_chinese:')
  assert.equal(lines.length,reportKeys.length+1)
  assert.match(body,/^ vle_digest_ledger0: "甲 乙"$/m)
  assert.match(body,/^ vle_digest_story0: "甲 乙"$/m)
  assert.doesNotMatch(body,/伪造键/)
})

test('战报覆盖近四年，保留更早的决策和理由',t=>{
  const db=memoryHistory(t)
  db.save(snapshot('1月 26, 1840',{stats:{gdp:999}}))
  db.save(snapshot('1月 27, 1840'))
  db.save(snapshot(date,{stats:{gdp:3500,sol:13,reserves:500}}))
  db.note(1,'1月 26, 1840',{description:'区间外'})
  for(let i=1;i<=8;i++){
    db.note(1,'1月 '+(26+i%2)+', 1844',{description:'决策 '+i,
      ...(i===8?{confirmed:true,why:'保障就业'}:i===7?{error:'回执缺失'}:{})})
  }
  db.note(1,date,{op:'probe'})
  db.note(1,'1月 28, 1844',{description:'超出观察日期'})
  const data=panelData(db,1)
  assert.equal(data.period,COUNTRY+' · 第 1 局   1840.01.27 — 1844.01.27')
  assert.equal(data.coverage,'8 条决策 · 1 条理由 · 近四年')
  assert.match(data.stat0,/2,000\s+→\s+3,500$/)
  assert.deepEqual(Array.from({length:6},(_,i)=>data.ledger[i][0].split('决策 ').at(-1)),
    ['8','7','6','5','4','3'])
  assert.equal(data.ledger[0][0],'1844.01.26  已确认  决策 8')
  assert.equal(data.ledger[0][1],'理由   保障就业')
  assert.equal(data.ledger[1][1],'报错   回执缺失')
  assert.equal(data.ledger[2][1],'未附理由')
  assert.equal(data.ledger.length,9)
  assert.match(data.ledger.at(-1)[0],/区间外/)
})

test('战报只发布当前国家面板，关闭后清空之前的内容',t=>{
  const db=memoryHistory(t)
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'vic3-panel-'))
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
  const dest=path.join(folder,reportFile)
  fs.mkdirSync(path.dirname(dest),{recursive:true})
  const blank='\uFEFF'+reportBody()
  db.save(snapshot(date,{panel:{reports:true}}))
  db.note(1,date,{description:'国内决策'})
  publishPanel(db,folder,otherCountry)
  assert.equal(fs.existsSync(dest),false)
  publishPanel(db,folder,COUNTRY)
  const published=fs.readFileSync(dest,'utf8')
  assert.match(published,/国内决策/)
  db.save(snapshot(date,{country:otherCountry,panel:{reports:true}}))
  assert.throws(()=>panelData(db,1),/局号已变化/)
  publishPanel(db,folder,COUNTRY)
  assert.equal(fs.readFileSync(dest,'utf8'),published)
  db.save(snapshot(date,{panel:{reports:false}}))
  publishPanel(db,folder,COUNTRY)
  assert.equal(fs.readFileSync(dest,'utf8'),blank)
})

test('schedule 采用同国调查中的面板设置，其余设置继承客户端',async t=>{
  const db=memoryHistory(t)
  let current=snapshot(date)
  const env={history:fn=>fn(db),survey:async()=>current,
    execute:async op=>{
      assert.equal(op,'probe')
      return {paused:true,country:COUNTRY,date}
    }}
  const schedule=(...args)=>stewardPlan('schedule',args,env)
  await schedule('set',{planningMonths:12,eventPolicy:'batch',eventSafetyDays:1})
  const panel=parsePanel([...slots('3','2','0','0','0','1')])
  current=snapshot(date,{panel})
  const result=await schedule()
  assert.deepEqual(result.panel,panel)
  assert.equal(result.planningMonths,6)
  assert.equal(result.eventPolicy,'immediate')
  assert.equal(result.eventSafetyDays,1)
  assert.equal(result.planningDue,18440727)
  current=snapshot(date,{panel,country:otherCountry})
  await assert.rejects(schedule(),/调查国家或日期已改变/)
  current=snapshot(date)
  const inherited=await schedule()
  assert.equal(inherited.planningMonths,12)
  assert.equal(inherited.eventPolicy,'batch')
  assert.equal(inherited.planningDue,18450127)
})

test('全局滚动档案超过初始块数仍保留首尾记录，理由不能注入本地化格式',()=>{
  const body=reportBody({ledger:Array.from({length:1200},(_,i)=>['操作'+i+'结束','理由[GetPlayer]\\n冒号'])})
  assert.equal(body.match(/操作\d+结束/g).length,1200)
  assert.match(body,/操作0结束/)
  assert.match(body,/操作1199结束/)
  assert.doesNotMatch(body,/\[GetPlayer\]/)
  assert.equal(body.trim().split('\n').length,reportKeys.length+1)
})

test('四年一次归档，晚停和闰年不改变周期，保留往届总结并阻止跨国写入',async t=>{
  const db=memoryHistory(t)
  db.save(snapshot('2月 29, 1896'))
  db.save(snapshot('2月 27, 1900'))
  assert.equal(recapDue(db,1),undefined)
  db.save(snapshot('3月 3, 1900'))
  assert.equal(recapDue(db,1).until,19000228)
  const summary='修建铁路后，两西基建转正。失业继续增加。'
  const write=(...args)=>stewardPlan('recap',args,{history:fn=>fn(db)})
  assert.throws(()=>saveRecap(db,otherCountry,1,18960229,summary))
  await assert.rejects(write(1,18960229,' '))
  await assert.rejects(write(1,18960229,'甲'.repeat(401)))
  assert.equal((await write('1','18960229',summary)).changed,true)
  assert.equal((await write(1,18960229,summary)).changed,false)
  await assert.rejects(write(1,18960229,'覆盖'))
  assert.equal(recapDue(db,1),undefined)
  assert.ok(chronicle(db,1,undefined,false).markdown.includes(summary))
  db.save(snapshot('2月 29, 1904'))
  assert.equal(recapDue(db,1).from,19000228)
  await write(1,19000228,'扩建工厂，失业下降。')
  const data=panelData(db,1)
  assert.equal(data.story.length,2)
  assert.equal(data.story[1][1],summary)
  assert.match(reportBody(data),/扩建工厂/)
})
