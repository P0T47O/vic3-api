import {bindings,orders,letters} from './bindings.mjs'
import {wireState,channels,packet} from './wire-format.mjs'
import {extend} from './build-ops.mjs'
import {ogasWidgets} from './build-ogas.mjs'
import {buildPanel} from './build-panel.mjs'

function inject(source,anchor,addition){
  if(source.split(anchor).length!==2)throw Error('游戏文件结构或版本不同，未找到唯一锚点 '+anchor)
  return source.replace(anchor,()=>anchor+'\n'+addition)
}

export function buildControl(load,mod,events=[],amendments=[],lab=null,holdable=new Set()){
  wireState.i=0
  for(const [channel,file] of Object.entries(channels))mod(file,packet(channel,'idle'))
  const profile=load('input_profile/default.profile')
  const keys=Object.entries(bindings).map(([name,{ctrl,shift,scan}])=>{
    const code='scancode = '+scan
    return '  input_action = { name = "vle_'+name+'" '+(ctrl||shift?'binding = { '+code+' modifier = '+(shift?'shift':'ctrl')+' }':code)+' }'
  })
  mod('input_profile/default.profile',inject(profile,'name="common"',keys.join('\n')))
  const root='GuiScope.SetRoot(GetPlayer.MakeScope).End'
  const script=(name,method='Execute')=>"GetScriptedGui('vle_"+name+"')."+method+"("+root+")"
  const commands=[], widgets=[]
  function sgui(name,effect,valid='always = yes'){
    commands.push('vle_'+name+' = {\n  scope = country\n  is_valid = { is_player = yes '+valid+' }\n  effect = { '+effect+' }\n}')
  }
  function button(name,enabled,...actions){
    return '  button = {\n    size = { 1 1 }\n    alpha = 0\n    input_action = "vle_'+name+'"\n    enabled = "['+enabled+']"\n'+
      actions.map(a=>'    onclick = "['+a+']"').join('\n')+'\n  }'
  }
  const add=(name,guard=script(name,'IsValid'))=>widgets.push(button(name,guard,script(name)),wireState(name,guard,script(name)))
  const clear='if = { limit = { has_variable = vle_job } remove_variable = vle_job } if = { limit = { has_variable = vle_state } remove_variable = vle_state }'
  const ack=name=>'vle_ack = { OP = '+name+' }'
  sgui('bel','', 'always = yes')
  sgui('idle','if = { limit = { has_variable = vle_spent } remove_variable = vle_spent } '+ack('idle'))
  widgets.push(wireState('idle',script('idle','IsValid'),script('idle')))
  sgui('sample','trigger_event = { id = vle_sample.1 popup = yes } '+ack('sample'))
  sgui('midtest',`trigger_event = { id = vle_sample.1 days = 5 popup = yes } debug_log = "VLE5;[Localize('vle_token')];midtest;[THIS.GetCountry.GetTagName];5;!" vle_flush = yes`,'NOT = { has_variable = vle_turn_pending }')
  widgets.push(wireState('sample','TimeKeeper.IsPaused',script('sample')))
  sgui('probe',ack('probe'))
  add('probe')
  sgui('snapshot','vle_snapshot = { REASON = manual } '+ack('snapshot'))
  add('snapshot')
  sgui('start','vle_begin_turn = yes '+ack('start'),'NOT = { has_variable = vle_turn_pending }')
  add('start',"And(TimeKeeper.IsPaused, "+script('start','IsValid')+")")
  sgui('selftest','set_variable = { name = vle_test_due days = 1 } vle_begin_turn = yes '+ack('selftest'),'NOT = { has_variable = vle_turn_pending }')
  add('selftest',"And(TimeKeeper.IsPaused, "+script('selftest','IsValid')+")")
  sgui('due','remove_variable = vle_due','has_variable = vle_due')
  const due=script('due','IsValid')
  // The native event pause may already have fired. Only toggle a running clock.
  widgets.push(`  state = {
    name = vle_stop_clock
    trigger_when = "[And(${due},And(Not(TimeKeeper.IsPaused),TimeKeeper.CanTogglePause))]"
    on_start = "[TimeKeeper.TogglePause]"
  }
  state = {
    name = vle_consume_stop
    trigger_when = "[And(${due},TimeKeeper.IsPaused)]"
    on_start = "[${script('due')}]"
  }`)
  // Set speed once on the running edge. A speed command while paused can
  // resume the game, and a continuous speed check would override manual changes.
  const running="And(Not(GameHasMultiplePlayers),And(Not(TimeKeeper.IsPaused),"+script('ops_arm_clock','IsValid')+"))"
  sgui('speed_report','debug_log = "VLE_SPEED;[THIS.GetCountry.GetTagName];[TimeKeeper.GetCurrentDate.GetString];[TimeKeeper.GetGameSpeed];!"','has_variable = vle_turn_pending')
  widgets.push(`  state = {
    name = vle_turn_speed
    trigger_when = "[And(${running},TimeKeeper.CanSetGameSpeed)]"
    on_start = "[TimeKeeper.SetGameSpeed('(int32)4')]"
  }
  state = {
    name = vle_turn_speed_confirmed
    trigger_when = "[And(${running},EqualTo_int32(TimeKeeper.GetGameSpeed,'(int32)5'))]"
    on_start = "[${script('speed_report')}]"
  }`)
  for(const name of ['pause','resume']){
    const cond=name==='pause'?'Not(TimeKeeper.IsPaused)':'TimeKeeper.IsPaused'
    widgets.push(button(name,'And(TimeKeeper.CanTogglePause, '+cond+')','TimeKeeper.TogglePause'))
    widgets.push(wireState(name,'And(TimeKeeper.CanTogglePause,'+cond+')','TimeKeeper.TogglePause'))
  }
  for(let i=1;i<=5;i++)widgets.push(wireState('speed'+i,'TimeKeeper.CanSetGameSpeed',"TimeKeeper.SetGameSpeed('(int32)"+(i-1)+"')"))
  sgui('cancel',clear+' '+ack('cancel'))
  add('cancel')
  for(const [i,[name,[region,type]]] of Object.entries(orders).entries()){
    const state='s:STATE_'+region+'.region_state:BEL'
    const guard='this = c:BEL exists = '+state
    sgui(name,clear+' set_variable = { name = vle_state value = '+state+' days = 1 } '+
      'set_variable = { name = vle_job value = '+(i+1)+' days = 1 } '+ack(name),guard)
    add(name,'And(TimeKeeper.IsPaused, '+script(name,'IsValid')+')')
    sgui('ready_'+name,clear+' '+ack('sent_'+name),guard+' has_variable = vle_job var:vle_job = '+(i+1)+' var:vle_state = '+state)
    const queue="GetPlayer.MakeScope.Var('vle_state').GetState.GetBuilding('building_"+type+"').QueueConstruction"
    const ready=script('ready_'+name,'IsValid')
    widgets.push('  widget = {\n    visible = "[And(TimeKeeper.IsPaused, '+ready+')]"\n'+
      button('commit','IsValid('+queue+')','Execute('+queue+')',script('ready_'+name))+
      wireState('commit','And(And(TimeKeeper.IsPaused,'+ready+'),IsValid('+queue+'))','Execute('+queue+')',script('ready_'+name))+'\n  }')
  }
  ogasWidgets({sgui,script,widgets})
  const eventOps=extend(commands,widgets,load,mod,amendments,lab)
  const visible='And(Not(GameHasMultiplePlayers), And(GetPlayer.IsValid,Not(IsPauseMenuShown)))'
  const manual=buildPanel({sgui,mod,visible,lab})
  mod('common/scripted_guis/vle_controls.txt',commands.join('\n'))
  mod('common/scripted_effects/vle_control_effects.txt',`
vle_ack = {
  if = {
    limit = { vle_pm_active = yes }
    debug_log = "VLE2;$OP$;[THIS.GetCountry.GetTagName];[TimeKeeper.GetCurrentDate.GetString];[SelectLocalization(TimeKeeper.IsPaused,'vle_paused','vle_running')];[TimeKeeper.GetGameSpeed];[THIS.GetCountry.GetNumGovernmentConstructionsInQueue];OGAS;!"
  }
  else = {
    debug_log = "VLE2;$OP$;[THIS.GetCountry.GetTagName];[TimeKeeper.GetCurrentDate.GetString];[SelectLocalization(TimeKeeper.IsPaused,'vle_paused','vle_running')];[TimeKeeper.GetGameSpeed];[THIS.GetCountry.GetNumGovernmentConstructionsInQueue];AI;!"
  }
  vle_flush = yes
}
vle_flush = {
${Array.from({length:8},()=> '  debug_log = "VLE-FLUSH '+'.'.repeat(464)+'"').join('\n')}
}`)
  for(const lang of ['simp_chinese','english'])mod('localization/'+lang+'/vle_control_l_'+lang+'.yml',
    'l_'+lang+':\n vle_paused: "paused"\n vle_running: "running"')
  const hud=inject(load('gui/ingame_hud.gui'),'pause_border = {}',
    '  widget = {\n    visible = "['+visible+']"\n'+widgets.join('\n')+'\n  }')
  mod('gui/ingame_hud.gui',inject(hud,'topbar_rank = {}',manual))
  const options=load('gui/eventwindow.gui')
  const start=options.indexOf('datamodel = "[EventWindow.GetOptions]"')
  const container=options.indexOf('container = {',start)
  if(start<0||container<0||container-start>200)throw Error('事件窗口结构不匹配')
  const end=container+'container = {'.length
  // ID lookup is confined to the event window. Never replace vanilla event scripts.
  const ids=[...new Set([...events,'vle_turn.1'])]
  mod('common/scripted_guis/vle_event_ids.txt',ids.map((id,i)=>`
vle_ev_${id} = {
  scope = country
  saved_scopes = { vle_mode vle_count vle_days vle_toggle }
  is_valid = { is_player = yes OR = { scope:vle_mode < 3 AND = { scope:vle_mode < 9 has_variable = vle_armed var:vle_armed = ${i+1} } ${holdable.has(id)?`scope:vle_mode = 9 AND = { scope:vle_mode = 10 has_variable = vle_holding has_variable = vle_margin has_variable = vle_hold_${i+1} var:vle_hold_${i+1} = var:vle_generation scope:vle_days > var:vle_margin }`:''} } }
  effect = { vle_note = { ID = ${id} INDEX = ${i+1} } }
}`).join('\n'))
  mod('common/scripted_effects/vle_note.txt',`
vle_note = {
  if = { limit = { has_variable = vle_armed } remove_variable = vle_armed }
  if = { limit = { scope:vle_mode = 2 } set_variable = { name = vle_armed value = $INDEX$ days = 1 } }
  if = {
    limit = { scope:vle_mode = 9 has_variable = vle_generation has_variable = vle_margin scope:vle_days > var:vle_margin scope:vle_toggle = 1 }
    set_variable = { name = vle_hold_$INDEX$ value = var:vle_generation days = 35 }
    debug_log = "VLE5;[Localize('vle_token')];hold;[THIS.GetCountry.GetTagName];$ID$;[SCOPE.GetValue('vle_count')|0];!"
  }
  debug_log = "VLE3;[SCOPE.GetValue('vle_mode')|0];$ID$;[THIS.GetCountry.GetTagName];[TimeKeeper.GetCurrentDate.GetString];[SCOPE.GetValue('vle_count')|0];[SelectLocalization(TimeKeeper.IsPaused,'vle_paused','vle_running')];[SCOPE.GetValue('vle_days')|0];[SCOPE.GetValue('vle_toggle')|0];!"
  vle_flush = yes
}`)
  const ev=(mode,method='Execute')=>`GetScriptedGui(Concatenate('vle_ev_',Event.GetKey)).${method}(GuiScope.SetRoot(GetPlayer.MakeScope).AddScope('vle_mode',MakeScopeValue('(CFixedPoint)${mode}')).AddScope('vle_count',MakeScopeValue(IntToFixedPoint(GetDataModelSize(EventWindow.GetOptions)))).AddScope('vle_days',MakeScopeValue(IntToFixedPoint(Event.GetNumRemainingDays))).AddScope('vle_toggle',MakeScopeValue(IntToFixedPoint(Select_int32(TimeKeeper.CanTogglePause,'(int32)1','(int32)0')))).End)`
  const active='And(Not(GameHasMultiplePlayers),TimeKeeper.IsPaused)'
  const test="And("+active+",EqualTo_string(Event.GetKey,'vle_check.1'))"
  const buttons=letters.map((l,i)=>{
    let match="EqualTo_string(EventOption.GetText,Localize(Concatenate(Event.GetKey,'."+l+"')))"
    if(i<2)match="Or("+match+",And(EqualTo_string(Event.GetKey,'vle_turn.1'),EqualTo_string(EventOption.GetText,Localize('vle_turn.1."+(i?'again':'stop')+"'))))"
    const guard='And('+active+',And(EventOption.IsEnabled,And('+match+','+ev(i+3,'IsValid')+')))'
    const auto=l==='b'?`  state = {
      name = vle_check_b
      trigger_when = "[And(${test},${guard})]"
      on_start = "[${ev(4)}]"
      on_finish = "[EventOption.Select]"
    }\n`:''
    return auto+wireState('choose_'+l,guard,ev(i+3),'EventOption.Select')+'\n'+button('choose_'+l,guard,ev(i+3),'EventOption.Select')
  }).join('\n')
  const pending=script('ops_arm_clock','IsValid')
  const windowControls=`  state = {
    name = vle_allow_hold
    trigger_when = "[And(${active},And(EqualTo_string(Localize('vle_command'),'hold'),And(EqualTo_string(GetPlayer.GetTagName,Localize('vle_actor')),And(EqualTo_string(Event.GetKey,Localize('vle_event_id')),${ev(9,'IsValid')}))))]"
    on_start = "[${ev(9)}]"
  }
  state = {
    name = vle_stop_for_event
    trigger_when = "[And(Not(GameHasMultiplePlayers),And(${pending},And(GreaterThan_int32(GetDataModelSize(EventWindow.GetOptions),'(int32)0'),And(Not(TimeKeeper.IsPaused),And(TimeKeeper.CanTogglePause,Not(${ev(10,'IsValid')}))))))]"
    on_start = "[TimeKeeper.TogglePause]"
  }
  state = {
    name = vle_opened
    trigger_when = "[And(Not(GameHasMultiplePlayers),And(Or(Not(${pending}),TimeKeeper.IsPaused),GreaterThan_int32(GetDataModelSize(EventWindow.GetOptions),'(int32)0')))]"
    on_start = "[${ev(0)}]"
  }
  state = {
    name = vle_check_arm
    trigger_when = "[${test}]"
    duration = 0.8
    on_finish = "[${ev(2)}]"
  }
  ${wireState('event','Not(GameHasMultiplePlayers)',ev(1))}
  state = {
    name = vle_inbox
    trigger_when = "[And(${active},EqualTo_string(Localize('vle_command'),'inbox'))]"
    on_start = "[${script('ops_window')}]"
    on_finish = "[${ev(1)}]"
  }
  ${wireState('arm_event',active,ev(2))}
  ${button('event','Not(GameHasMultiplePlayers)',ev(1))}
  ${button('arm_event',active,ev(2))}`
  mod('gui/eventwindow.gui',inject(options.slice(0,end)+'\n'+buttons+'\n'+eventOps+'\n'+options.slice(end),
    'datacontext = "[EventWindow.GetEvent]"',windowControls))
}
