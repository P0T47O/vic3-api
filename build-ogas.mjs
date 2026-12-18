import fs from 'node:fs'

// Only the optional mod's global variable names are embedded. No hard links
// to foreign journal types, effects or script values when OGAS is disabled.
const groups=JSON.parse(fs.readFileSync(new URL('ogas-groups.json',import.meta.url),'utf8').replace(/^\uFEFF/,''))
if(!groups.length||groups.some(k=>!/^pm_tolerance_\w+$/.test(k)))throw Error('OGAS 分组表无效')
const enabled=groups.map(k=>'AND = { has_variable = '+k+' var:'+k+' > 0 }').join('\n      ')
const set=(key,n)=>'set_variable = { name = '+key+' value = '+n+' }'
const pending='has_variable = vle_pm_pending'
const first='NOT = { has_variable = cnm_pm_manage_frequency } NOT = { has_variable = cnm_mod_running_version } NOT = { has_variable = cnm_pm_manage_amount } NOT = { has_variable = cnm_workforce_employment_pm_manager }'
export const ogasOpen=`
      if = { limit = { has_variable = vle_pm_ready } remove_variable = vle_pm_ready }
      set_variable = { name = vle_pm_pending days = 7 }`
export const ogasTriggers=`vle_pm_has_groups = {
    OR = {
      ${enabled}
    }
}
vle_pm_active = {
    has_variable = vle_pm_ready
    has_variable = cnm_pm_manage_frequency
    var:cnm_pm_manage_frequency = 2
    has_variable = cnm_pm_manage_amount
    var:cnm_pm_manage_amount > 0
    vle_pm_has_groups = yes
}`

export function ogasWidgets({sgui,script,widgets}){
  const valid=name=>script(name,'IsValid')
  const guard="And(Not(GameHasMultiplePlayers),GetPlayer.IsValid)"
  // A save load creates the HUD without firing on_game_started_after_lobby.
  // Keep the trigger true after executing so a spent pending marker never
  // re-arms it. Pausing, changing commands and closing menus are not loads.
  sgui('pm_session',ogasOpen+'\n      debug_log = "VLE-PM-SESSION;[THIS.GetCountry.GetTagName];!"')
  widgets.push(`state = {
    name = vle_pm_session_startup
    trigger_when = "[And(${guard},${valid('pm_session')})]"
    on_start = "[${script('pm_session')}]"
  }`)
  const grid=(name,model,match,action)=>`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[DataModelFirst(${model},Select_int32(And(${guard},${valid(name)}),'(int32)256','(int32)0'))]"
    item = { widget = { size = { 1 1 }
      state = {
        name = vle_${name}_startup
        trigger_when = "[And(${guard},And(${valid(name)},${match}))]"
        on_start = "[${action}]"
      }
    } }
  }`
  // The native initialization decision resets unrelated settings too. It is
  // only allowed on a fresh country without any OGAS configuration.
  sgui('pm_boot','',pending+' '+first+' NOT = { has_variable = cnm_auto_construct_manager } NOT = { has_variable = OGAS_building_queue_config } '+
    ' NOT = { OR = { '+groups.map(k=>'has_variable = '+k).join(' ')+' } }')
  const take='Decision.TakeDecision(GetPlayer)'
  const identity="And(Not(EqualTo_string(Localize('cnm_Reset_decision'),'cnm_Reset_decision')),EqualTo_string(Decision.GetName,Localize('cnm_Reset_decision')))"
  widgets.push(grid('pm_boot','GetPlayer.GetDecisions','And('+identity+',IsValid('+take+'))','Execute('+take+')'))
  sgui('pm_start',`
    remove_variable = vle_pm_pending
    ${set('cnm_pm_manage_frequency',2)}
    if = { limit = { var:cnm_pm_manage_amount < 1 } ${set('cnm_pm_manage_amount',1)} }
    ${set('cnm_workforce_employment_pm_manager',1)}
    if = {
      limit = { vle_pm_has_groups = no }
      ${groups.map(k=>set(k,'1.50')).join('\n      ')}
    }
    ${set('vle_pm_ready',1)}
    debug_log = "VLE-OGAS;[THIS.GetCountry.GetTagName];monthly;!"
  `,pending+' has_variable = cnm_pm_manage_frequency has_variable = cnm_pm_manage_amount')
  widgets.push(grid('pm_start','AccessPlayer.AccessActiveJournalEntries',
    "EqualTo_string(JournalEntry.GetName,Localize('je_cnm_pm_manager'))",script('pm_start')))
}
