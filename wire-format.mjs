
// IDs are fixed local commands. No external script, console text or path is accepted.
export const commands=['idle','probe','snapshot','start','pause','resume','event','arm_event',
  'choose_a','choose_b','choose_c','choose_d','choose_e','choose_f',
  'cancel','iron','wood','engines','construction','commit','selftest','sample',
  'speed1','speed2','speed3','speed4','speed5']
export const channels={
  value:'common/script_values/vle_wire.txt',
  loc:'localization/simp_chinese/vle_wire_l_simp_chinese.yml',
  sgui:'common/scripted_guis/vle_wire.txt'
}
export const parameters={actor:'BEL',kind:'building_steel_mill',region:'瓦隆尼亚',tech:'railways',law:'law_free_trade',group:'lawgroup_trade_policy',token:'r0',index:'1',count:'0',event_id:'vle_sample.1',chosen:'__none__',
  goods:'烈酒',peer:'FRA',...Object.fromEntries(Array.from({length:12},(_,i)=>['label_'+i,'__none_'+i+'__']))}
export const operations=[
  'people_list','person_detail','person_preview','person_do','person_promote','person_hire',
  'national_list','national_detail','national_take','campaigns','campaign_detail',
  'bolster_on','bolster_off','suppress_on','suppress_off','nation_list','nation_detail','nation_form','unify_on','unify_off',
  'transfer_open','transfer_target','transfer_status','transfer_units','transfer_pick','transfer_move','transfer_audit',
  'transfer_half','transfer_all','transfer_reset','transfer_close','transfer_confirm','transfer_ship','transfer_prompt',
  'article_open','article_status','article_options','article_set','article_add','article_review',
  'article_remove','article_close','article_dismiss','article_send',
  'fleet_unselect',
  'nationalize_quote','quote_open','quote_all','quote_close',
  'power_bloc','interaction_send',
  'projection','embargo_on','embargo_off','rivalry_on','rivalry_off','expel_diplomats',
  'companies','companies_open','company_candidates','company_filter','charters','charter_toggle','company_create','company_remove',
  'incorporation','incorporate','ownership','privatize_on','privatize_off','nationalize',
  'colonial_scan','colonial_clear','colonial','overseas','colonies','colony_toggle','colonize','conquer','landing_open','landing','landing_army','landing_fleet','landing_start','landing_close','invasions',
  'standDown','stand_demobilize','stand_recall','peace','peace_goal','peace_accept','peace_reject','peace_white','peace_send','peace_surrender',
  'readiness','leaders','assign','unassign','provision','unitType','priority','raise',
  'casus','playStart','play','goals_open','goals','goals_type','addGoal','primary','sway_check','sway_open','sways','sways_type','sway',
  'seas','sea_target','fleet_select','missions','patrol','recall','theater','warScore','battles','orders','order_set','war_open','fronts','army_select','pin_front','deploy',
  'formation_status','formation_disband','replace_ships_on','replace_ships_off','straits','strait_set','foreign_site','invest','election','lobbies','bankruptcy','cancel_invasion','leave_treaty','draft_bundle','seek','treaties','draft_check','draft_open','draft_close','draft','draft_add','draft_term','draft_remove','draft_send',
  'influence','countries','subjects','country','interests','actions','damage','stop_damaging',
  'diplomacy','proposals','proposal_accept','proposal_decline',
  'journal_live','journal_click',
  'subsidize','subsidize_on','subsidize_off','petition_buttons','petition_withdraw',
  'decrees','decree_on','decree_off','institutions','institution_set','institution_stop',
  'downsize','privateQueue','select_index','work','work_pause','work_resume','researchQueue','movements',
  'cabinet','cabinet_open','cabinet_start','cabinet_reset','cabinet_confirm','cabinet_add','cabinet_remove','cabinet_addParty','cabinet_removeParty',
  'formations','recruit','recruit_conscript','upgrade_unit','mobilize','demobilize','navy','supply1','supply2','supply3','supply4','supply5','shipQueue','templates','ship','ship_fleet','midtest','prepare_hold','hold','run_batch','run_turn','overview','withdraw','bill','states','site','expand','queue','top','bottom','drop','technology','research','enqueue','dequeue','legislation','enact','budget','options','select',
  'agitators','invite','census','politics_scan','census_sites','flows','inbox','methods','pm_close','pm_choices','pm_apply','peer','relations','improve','stop_improving','trade','tax_on','tax_off','select_default',
  ...['import','export'].flatMap(k=>[0,1,2,3,4,5,6].map(i=>k+i)),
  ...['tax','wage'].flatMap(k=>[1,2,3,4,5].map(i=>k+i))]
export function packet(channel,op){
  if(channel==='loc'){
    const {command,...params}=typeof op==='string'?{command:op}:op
    if(typeof op==='string'?!commands.includes(command):!operations.includes(command))throw Error('未知指令')
    for(const [k,v] of Object.entries(params)){
      if(!Object.hasOwn(parameters,k)||typeof v!=='string')throw Error('非法参数')
      // Native character handles contain base64 padding. Do not relax the general label grammar.
      if(k==='label_0'&&['person_detail','person_preview','person_do','person_promote','person_hire'].includes(command)&&
        /^dw_\d{1,20},[A-Za-z0-9+/]{6}==$/.test(v))continue
      if(!/^[\p{L}\p{N}\p{P} ]{1,140}$/u.test(v)||/["\\#;\[\]@%{}]/.test(v))throw Error('非法参数 '+k)
    }
    return 'l_simp_chinese:\n'+Object.entries({command,...parameters,...params}).map(([k,v])=>' vle_'+k+': "'+v+'"').join('\n')
  }
  const n=commands.indexOf(op)
  if(n<0||!Object.hasOwn(channels,channel))throw Error('未知传输格式或命令')
  if(channel==='value')return 'vle_command = { value = '+n+' }'
  return commands.map((k,i)=>'vle_in_'+k+' = { scope = country is_valid = { always = '+(n===i?'yes':'no')+' } effect = { } }').join('\n')
}
export function wireState(name,guard,first,last){
  if(!commands.includes(name))throw Error('未注册的游戏动作 '+name)
  const root='GuiScope.SetRoot(GetPlayer.MakeScope).End'
  const valid=k=>"GetScriptedGui('vle_"+k+"').IsValid("+root+")"
  const value="EqualTo_int32(FixedPointToInt(GetPlayer.MakeScope.ScriptValue('vle_command')),'(int32)"+commands.indexOf(name)+"')"
  const loc="EqualTo_string(Localize('vle_command'),'"+name+"')"
  const logic=name==='idle'?'And':'Or'
  const signal=logic+'('+value+','+logic+'('+loc+','+valid('in_'+name)+'))'
  const safe='And(Not(GameHasMultiplePlayers),And(Not(IsPauseMenuShown),'+valid('bel')+'))'
  return '  state = {\n    name = vle_rx_'+name+'_'+wireState.i+++'\n    trigger_when = "[And('+safe+',And('+signal+','+guard+'))]"\n    on_start = "['+first+']"\n'+
    (last?'    on_finish = "['+last+']"\n':'')+'  }'
}
wireState.i=0

