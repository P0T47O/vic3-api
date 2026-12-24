import * as fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { journalEffect } from './build-journal.mjs'
import {ogasTriggers} from './build-ogas.mjs'
import { calendarEffects } from './turn-calendar.mjs'
import { buildControl } from './build-control.mjs'
import {labConfig} from './build-lab.mjs'
import { indexEvents } from './event-index.mjs'
import { domains } from './domains.mjs'
import { indexEffects,writeEffects } from './effect-index.mjs'
import {traceCopies,traceFiles} from './event-trace.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const stage=process.argv.includes('--stage')
const devArgs=process.argv.slice(2).filter(x=>x.startsWith('--dev-'))
if(stage&&devArgs.length)throw Error('发布构建不能包含测试指令')
const here=stage?path.join(root,'stage',process.argv.includes('--event-trace')?'':'standard'):root
if(!stage&&fs.existsSync(path.join(root,'wire.lock')))throw Error('通道正在使用，暂不生成模组')
fs.mkdirSync(here,{recursive:true})
const labFile=path.join(here,'.vic3-lab.json')
if(fs.existsSync(labFile))fs.writeFileSync(labFile,'null\n')
const game = process.argv.slice(2).find(x=>!x.startsWith('--')) || String.raw`C:\Program Files (x86)\Steam\steamapps\common\Victoria 3\game`
const load = p => fs.readFileSync(path.join(game,p),'utf8').replace(/^\uFEFF/, '')
const names = new Map(Array.from(load('localization/simp_chinese/goods_l_simp_chinese.yml')
  .matchAll(/^\s*(\w+):\d*\s*"([^"]+)"/gm), m => [m[1],m[2]]))
const catalog = {}
for (const [,id,body] of load('common/goods/00_goods.txt').matchAll(/^(\w+)\s*=\s*\{([^{}]*)\}/gm)) {
  if (/\b(?:local|fixed_price)\s*=\s*yes/.test(body)) continue
  const base = Number(body.match(/\bcost\s*=\s*(\d+)/)?.[1])
  if (!base) throw Error('缺少基础价格 '+id)
  catalog[id] = {name:names.get(id) || id,base}
}
const ids = Object.keys(catalog)
if (!catalog.groceries || !catalog.iron || ids.length < 40) throw Error('商品定义解析不完整')
fs.writeFileSync(path.join(here,'catalog.json'), JSON.stringify(catalog,null,2))
function mod(file, data) {
  const dst = path.join(here,'vic3_local_economy',file)
  fs.mkdirSync(path.dirname(dst),{recursive:true})
  const next=(file.endsWith('.json')?'':'\uFEFF')+data.trim()+'\n'
  if(fs.existsSync(dst)&&fs.readFileSync(dst,'utf8').replaceAll('\r\n','\n')===next)return
  fs.writeFileSync(dst,next)
}
if(process.argv.includes('--event-trace'))traceCopies(load,mod)
else if(traceFiles.some(f=>fs.existsSync(path.join(here,'vic3_local_economy',f))))
  throw Error('输出目录已有事件追踪副本。请使用 --event-trace 更新，或先移走这两个副本再生成普通版')
mod('LICENSE',fs.readFileSync(path.join(root,'LICENSE'),'utf8'))
mod('.metadata/metadata.json', JSON.stringify({
  name:devArgs.length?'Vic3 API [TEST ONLY]':'Victoria 3 Local Economy', id:'vic3_local_economy', version:'0.21.1',
  supported_game_version:'1.15.*', short_description:'Single player local market snapshots',
  tags:[],relationships:[],game_custom_data:{multiplayer_synchronized:true}
},null,2))

const values = [], lines = []
for (const id of ids) {
  const scope = 'market.mg:'+id+'.market_goods_'
  const key = 'vle_'+id+'_'
  values.push(`${key}buy = { value = ${scope}buy_orders }
${key}sell = { value = ${scope}sell_orders }
${key}pct = {
  value = 0
  if = {
    limit = { ${scope}pricier > 0 }
    add = ${scope}pricier
  }
  else = { subtract = ${scope}cheaper }
  multiply = 100
}`)
  const fields = ['buy','sell','pct'].map(f=>`[THIS.GetCountry.MakeScope.ScriptValue('${key}${f}')|2]`)
  lines.push(`  debug_log = "VLE1;G;${id};${fields.join(';')};!"`)
}
mod('common/script_values/vle_values.txt', values.join('\n'))
const groups=Array.from(load('common/law_groups/00_laws.txt').matchAll(/^lawgroup_(\w+)\s*=\s*\{/gm),m=>m[1])
  .filter(g=>!['edo_social_system','caste_hegemony'].includes(g))
const journal=new Set(),timed=new Map()
for(const f of fs.readdirSync(path.join(game,'common/journal_entries'),{recursive:true})){
  if(!f.endsWith('.txt')) continue
  for(const [,id,body] of load('common/journal_entries/'+f).replace(/#[^\n]*/g,'').matchAll(/^(je_\w+)\s*=\s*\{([\s\S]*?)(?=^je_\w+\s*=\s*\{|(?![\s\S]))/gm)){
    journal.add(id)
    if(/^\s*timeout\s*=/m.test(body))timed.set(id,Number(body.match(/^\s*timeout\s*=\s*(\d+)\s*$/m)?.[1])||true)
  }
}
const titles={}
for(const f of fs.readdirSync(path.join(game,'localization/simp_chinese'),{recursive:true})){
  if(!f.endsWith('.yml')) continue
  for(const [,id,title] of load('localization/simp_chinese/'+f).replaceAll('[ROOT.GetCountry.GetNameNoFlag]','本国').matchAll(/^\s*(je_\w+):\d*\s*"([^"\[\]$]+)"/gm))
    if(journal.has(id)&&title.length<60)titles[id]=title
}
fs.writeFileSync(path.join(here,'journal.json'),JSON.stringify(titles,null,2))
mod('common/scripted_triggers/vle_ogas.txt',ogasTriggers)
mod('common/scripted_effects/vle_effects.txt',`
vle_snapshot = {
  debug_log = "VLE1;B;[THIS.GetCountry.GetTagName];[TimeKeeper.GetCurrentDate.GetString];${ids.length};!"
  debug_log = "VLE1;T;$REASON$;!"
  if = { limit = { vle_pm_active = yes } debug_log = "VLE1;PM;OGAS;!" }
  else = { debug_log = "VLE1;PM;AI;!" }
  debug_log = "VLE1;C;[THIS.GetCountry.GetGDP|0];[THIS.GetCountry.GetTotalPopulation|0];[THIS.GetCountry.GetAverageSoLByPopulation|2];[THIS.GetCountry.GetGoldReserves|0];!"
  debug_log = "VLE1;R;[THIS.GetCountry.GetIncorporatedLiteracyRate|5];!"
  debug_log = "VLE1;F;[THIS.GetCountry.GetInvestmentPool|0];[THIS.GetCountry.GetGovernmentLegitimacy];[THIS.GetCountry.GetNumGovernmentConstructionsInQueue];[THIS.GetCountry.GetNumPrivateConstructionsInQueue];!"
  if = {
    limit = { exists = currently_enacting_law }
    debug_log = "VLE1;A;[THIS.GetCountry.GetLawBeingEnacted.GetName];[THIS.GetCountry.GetLawEnactmentProgress|3];!"
  }
${groups.map(g=>`  debug_log = "VLE1;L;${g};[THIS.GetCountry.GetActiveLawFromGroup('lawgroup_${g}').GetName];!"`).join('\n')}
${[...journal].sort().map(id=>journalEffect(id,timed.get(id))).join('\n')}
${lines.join('\n')}
  debug_log = "VLE1;E;!"
  vle_flush = yes
}
${calendarEffects()}
vle_begin_turn = {
  if = { limit = { has_variable = vle_due } remove_variable = vle_due }
  set_variable = { name = vle_turn_pending days = 40 }
  vle_snapshot = { REASON = start }
  vle_schedule_month = yes
}`)
mod('events/vle_turn.txt',`
namespace = vle_turn
vle_turn.2 = {
  type = country_event
  hidden = yes
  trigger = { is_player = yes has_variable = vle_turn_pending }
  immediate = {
    remove_variable = vle_turn_pending
    if = { limit = { has_variable = vle_holding } remove_variable = vle_holding }
    set_variable = { name = vle_due days = 2 }
    vle_snapshot = { REASON = end }
  }
}
# Compatibility only for reports already present in old saves.
vle_turn.1 = {
  type = country_event
  placement = ROOT
  title = vle_turn.1.t
  desc = vle_turn.1.d
  flavor = vle_turn.1.f
  duration = 3
  event_image = { video = "unspecific_signed_contract" }
  icon = "gfx/interface/icons/event_icons/event_trade.dds"
  trigger = { is_player = yes has_variable = vle_turn_pending }
  immediate = {
    remove_variable = vle_turn_pending
    vle_snapshot = { REASON = end }
  }
  option = { name = vle_turn.1.stop default_option = yes }
  option = {
    name = vle_turn.1.again
    trigger = { NOT = { has_variable = vle_turn_pending } }
    hidden_effect = { vle_begin_turn = yes }
  }
}`)
mod('common/on_actions/vle_actions.txt',`
on_character_death = { on_actions = { vle_character_death } }
vle_character_death = {
  trigger = {
    exists = owner
    owner = { is_player = yes }
    OR = {
      is_ruler_of_own_country = yes
      is_heir_of_own_country = yes
      is_interest_group_leader = yes
      is_commander = yes
      has_role_of_type = agitator
    }
  }
  effect = {
    save_scope_as = vle_deceased
    owner = {
      debug_log = "VLEDEATH;[THIS.GetCountry.GetTagName];[TimeKeeper.GetCurrentDate.GetString];[SCOPE.sCharacter('vle_deceased').GetTooltipTag];[SCOPE.sCharacter('vle_deceased').GetFullNameNoFormatting];!"
    }
  }
}
on_game_started_after_lobby = { on_actions = { vle_open } }
vle_open = {
  effect = {
    every_country = {
      limit = { is_player = yes }
      vle_snapshot = { REASON = open }
    }
  }
}
on_monthly_pulse_country = { on_actions = { vle_month } }
vle_month = {
  trigger = { is_player = yes NOT = { has_variable = vle_turn_pending } }
  effect = { vle_snapshot = { REASON = monthly } }
}
on_country_default = { on_actions = { vle_default } }
vle_default = {
  trigger = { is_player = yes has_variable = vle_turn_pending }
  effect = { vle_snapshot = { REASON = default } }
}
on_revolution_start = { on_actions = { vle_revolution } }
vle_revolution = {
  trigger = { is_player = yes has_variable = vle_turn_pending }
  effect = { vle_snapshot = { REASON = revolution } }
}
on_diplomatic_play_started = { on_actions = { vle_diplomacy } }
vle_diplomacy = {
  effect = {
    scope:target ?= {
      if = {
        limit = { is_player = yes has_variable = vle_turn_pending }
        vle_snapshot = { REASON = diplomacy }
      }
    }
  }
}`)
mod('common/decisions/vle_decisions.txt',`
vle_check_decision = {
  is_shown = { is_player = yes }
  possible = { NOT = { has_variable = vle_turn_pending } }
  when_taken = {
    hidden_effect = {
      set_variable = { name = vle_test_due days = 1 }
      vle_begin_turn = yes
      vle_ack = { OP = selftest }
    }
  }
  ai_chance = { value = 0 }
}
vle_turn_decision = {
  is_shown = { is_player = yes }
  possible = { NOT = { has_variable = vle_turn_pending } }
  when_taken = { hidden_effect = { vle_begin_turn = yes } }
  ai_chance = { value = 0 }
}
vle_snapshot_decision = {
  is_shown = { is_player = yes }
  possible = { always = yes }
  when_taken = { hidden_effect = { vle_snapshot = { REASON = manual } } }
  ai_chance = { value = 0 }
}`)
for (const [lang,title,desc] of [
  ['simp_chinese','导出本国经济快照','将本国经济与市场订单写入本机 debug.log，可在暂停时重复使用。'],
  ['english','Export economy snapshot','Write domestic and market data to the local debug.log. Repeatable while paused.']
]) mod('localization/'+lang+'/vle_l_'+lang+'.yml', `l_${lang}:
 vle_snapshot_decision: "${title}"
 vle_snapshot_decision_desc: "${desc}"
 vle_snapshot_decision_tooltip: "${desc}"`)
for(const [lang,strings] of [
  ['simp_chinese',['开启月度回合','记录当前数据，一个游戏月后静默导出报告并请求暂停。','月度回合结束','本国经济、建设、法律和日志快照已导出。','请检查待处理事件和外交提议。选择下一回合后，计时从今天开始。','结束计时，返回游戏','再安排一个月后的报告']],
  ['english',['Start a monthly turn','Log a report silently in one month and request a pause.','End of turn','Economy, construction, laws and journal exported.','Check pending events and proposals before starting another turn.','Stop scheduling','Schedule another report in one month']]
]){
  const keys=['vle_turn_decision','vle_turn_decision_desc','vle_turn.1.t','vle_turn.1.d','vle_turn.1.f','vle_turn.1.stop','vle_turn.1.again','vle_turn_decision_tooltip']
  mod('localization/'+lang+'/vle_turn_l_'+lang+'.yml','l_'+lang+':\n'+keys.map((k,i)=>' '+k+': "' +(strings[i]??strings[1])+'"').join('\n'))
}
domains(game,load,here)
const lab=devArgs.length?labConfig(devArgs,JSON.parse(fs.readFileSync(path.join(here,'domains.json'),'utf8'))):null
const effectIndex=indexEffects(game,load)
writeEffects(here,effectIndex)
const events=indexEvents(game,load)
mod('events/vle_check.txt',`
namespace = vle_check
vle_check.1 = {
  type = country_event
  placement = ROOT
  title = vle_check.1.t
  desc = vle_check.1.d
  flavor = vle_check.1.f
  duration = 3
  event_image = { video = "unspecific_signed_contract" }
  icon = "gfx/interface/icons/event_icons/event_trade.dds"
  trigger = { is_player = yes }
  option = { name = vle_check.1.a default_option = yes hidden_effect = { vle_ack = { OP = checked_a } } }
  option = { name = vle_check.1.b hidden_effect = { vle_ack = { OP = checked_b } } }
}`)
for(const lang of ['simp_chinese','english'])mod('localization/'+lang+'/vle_check_l_'+lang+'.yml',
  'l_'+lang+':\n vle_check_decision: "自检：同日暂停与选项"\n vle_check_decision_desc: "一个月后叠加测试事件，仅对该测试事件自动选乙。请手动恢复时间。"\n vle_check_decision_tooltip: "仅用于本地自检"\n vle_check.1.t: "同日暂停测试"\n vle_check.1.d: "仅记录所选项目，不修改国家数据。"\n vle_check.1.f: "本地接口自检"\n vle_check.1.a: "记录甲"\n vle_check.1.b: "记录乙"')
events['vle_check.1']={title:'同日暂停测试',options:['a','b'].map((letter,i)=>({letter,label:i?'记录乙':'记录甲',hints:['仅写日志']}))}
mod('events/vle_sample.txt',loadSample())
function loadSample(){
  return fs.readFileSync(path.join(here,'vic3_local_economy/events/vle_check.txt'),'utf8').trim()
    .replaceAll('vle_check','vle_sample').replaceAll('checked_','sampled_')
}
for(const lang of ['simp_chinese','english'])mod('localization/'+lang+'/vle_sample_l_'+lang+'.yml',
  'l_'+lang+':\n vle_sample.1.t: "外部命令测试"\n vle_sample.1.d: "等待外部选择，两个选项仅写日志。"\n vle_sample.1.f: "本地接口测试"\n vle_sample.1.a: "记录甲"\n vle_sample.1.b: "记录乙"')
events['vle_sample.1']={...events['vle_check.1'],title:'外部命令测试',staticWindow:true}
events['vle_turn.1']={title:'旧版回合报告',options:[{letter:'a',label:'结束计时，返回游戏',hints:[]},{letter:'b',label:'再安排一个月后的报告',hints:[]}]}
fs.writeFileSync(path.join(here,'events.json'),JSON.stringify(events))
buildControl(load,mod,Object.keys(events),Object.keys(effectIndex.amendments),lab,
  new Set(Object.keys(events).filter(id=>events[id].staticWindow)))
if(lab){
  fs.writeFileSync(labFile,JSON.stringify(lab))
  console.warn('仅限单人测试副本，禁止发布。测试范围',lab.tag,lab.tech)
}
console.log('本地事件索引',Object.keys(events).length)
console.log('已生成本地模组，市场商品数',ids.length,path.join(here,'vic3_local_economy'))


