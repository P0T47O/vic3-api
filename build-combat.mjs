import {buildDrill} from './build-drill.mjs'
import {buildPeace} from './build-peace.mjs'
export function buildCombat({pick,integer,widgets,latch,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted}){
  const text=expr=>'MakeScopeFlag('+expr+')'
  const label=key=>"SCOPE.GetFlagName('"+key+"')"
  const make=(op,fields,more={})=>row(op,Object.keys(fields).map(label),{
    ...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,text(v)])),...more})
  const wars='AccessPlayer.AccessWars',army='AccessPlayer.GetMilitaryFormationsArmy',fleet='AccessPlayer.GetMilitaryFormationsFleet'
  const sides=p=>[p+'.GetDiplomaticPlay.GetInitiator.GetTagName',p+'.GetDiplomaticPlay.GetTarget.GetTagName']
  const [left,right]=sides('War')
  widgets.push(rx('theater',null,sgui('theater',[],{v_wars:size(wars),v_armies:size(army),v_fleets:size(fleet)})),
    list('theater',wars,rx('theater',null,make('conflict',{att:left,def:right,title:'War.GetNameNoFormatting'},{
      v_live:size('War.GetActiveBattles'),v_ended:size('War.GetEndedBattles'),
      v_rawSupport:'MakeScopeValue(War.GetWarSupport(GetPlayer.Self))',
      v_rawAttacker:'MakeScopeValue(War.GetWarSupport(War.GetDiplomaticPlay.GetInitiator.Self))',
      v_rawDefender:'MakeScopeValue(War.GetWarSupport(War.GetDiplomaticPlay.GetTarget.Self))'}))),
    list('war_open',wars,rx('war_open',and(eq(left,'kind'),eq(right,'peer')),'WarManager.ToggleWarPanel(War.AccessSelf)',acted)))
  const warMatch=and(eq(left,'kind'),eq(right,'peer'))
  const parties=['Attackers','Defenders'].map(side=>list('warScore','War.Access'+side,
    rx('warScore',warMatch,make('party_'+side,{nation:'WarParticipant.GetCountry.GetTagName'},{
      v_dead:num('WarParticipant.GetNumDead'),v_wounded:num('WarParticipant.GetNumWounded'),
      v_lead:flag('WarParticipant.IsWarLeader'),
      v_rawSupport:'MakeScopeValue(War.GetWarSupport(WarParticipant.GetCountry.Self))',
      v_negotiator:flag('WarParticipant.IsPeaceNegotiator'),
      v_active:flag('War.HasActivePeaceDeal'),
      v_ratify:flag(and('War.HasActivePeaceDeal','WarParticipant.MustRatifyPeaceDeal')),
      v_accept:flag(and('War.HasActivePeaceDeal','WarParticipant.WouldAcceptActivePeaceDeal'))})),warMatch))
  widgets.push(list('warScore',wars,rx('warScore',warMatch,make('warScore',{att:left,def:right},{
    v_a:size('War.AccessAttackers'),v_b:size('War.AccessDefenders')}))+'\n'+parties.join('\n')))
  const battles=['Active','Ended'].map(group=>{
    const model='War.Get'+group+'Battles'
    const info=make('battle_'+group,{battle_name:'Battle.GetName',att:'Battle.GetAttacker.GetTagName',def:'Battle.GetDefender.GetTagName'},{
      v_pos:num('PdxGuiWidget.GetIndexInDataModel'),
      v_ad:'MakeScopeValue(Battle.GetAttackerTotalDead)',v_aw:'MakeScopeValue(Battle.GetAttackerTotalWounded)',
      v_dd:'MakeScopeValue(Battle.GetDefenderTotalDead)',v_dw:'MakeScopeValue(Battle.GetDefenderTotalWounded)',
      ...(group==='Ended'?{v_won:flag('Battle.IsOnWinnerSide(GetPlayer.Self)'),v_lost:flag('Battle.IsOnLoserSide(GetPlayer.Self)')}:{})})
    return list('battles',model,rx('battles',warMatch,info),warMatch)
  })
  widgets.push(list('battles',wars,rx('battles',warMatch,make('battles',{att:left,def:right},{
    v_active:size('War.GetActiveBattles'),v_ended:size('War.GetEndedBattles')}))+'\n'+battles.join('\n')))
  const F='MilitaryFormation.',id=F+'GetIDString',chosen=eq(id,'chosen')
  buildDrill({widgets,rx,eq,and,once,flag,num,size,make,sgui,list,army,fleet,chosen})
  const plays='AccessPlayer.AccessActiveDiplomaticPlays'
  const peaceful=and('IsDataModelEmpty('+wars+')','IsDataModelEmpty('+plays+')')
  const mission=F+'GetNavalMission.GetType.GetNameNoFormatting'
  const raised='Or(MilitaryFormation.IsMobilized,MilitaryFormation.IsMobilizing)'
  widgets.push(rx('standDown',null,sgui('standDown',[],{v_wars:size(wars),v_plays:size(plays),v_armies:size(army),v_fleets:size(fleet)})),
    list('standDown',army,rx('standDown',null,make('stand_army',{fid:id,title:F+'GetNameNoFormatting'},
      {v_active:flag(raised),v_ok:flag('IsValid(MilitaryFormation.Demobilize)')}))),
    list('standDown',fleet,rx('standDown',null,make('stand_fleet',{fid:id,title:F+'GetNameNoFormatting'},
      {v_active:flag(F+'HasNavalMission'),v_ok:flag('IsValid(MilitaryFormation.RemoveNavalMission)')}))+'\n'+
      rx('standDown',F+'HasNavalMission',make('stand_mission',{fid:id,title:mission}))),
    list('stand_demobilize',army,once('stand_demobilize',F+'Demobilize',and(chosen,peaceful,raised))),
    list('stand_recall',fleet,once('stand_recall',F+'RemoveNavalMission',and(chosen,peaceful,F+'HasNavalMission',eq(mission,'kind')))))
  const commander=F+'GetCommander.'
  for(const [kind,model] of [['land',army],['sea',fleet]]){
    const info=make(kind,{fid:id,title:F+'GetNameNoFormatting',location:"SelectLocalization(MilitaryFormation.IsTraveling,'vle_running',MilitaryFormation.GetShortFormationStatusDesc)"},{
      v_selected:flag(F+'IsSelected'),v_moving:flag(F+'IsTraveling'),v_days:num(F+'GetTravelDaysLeft'),
      v_rawOrg:'MakeScopeValue('+F+'GetOrganizationPercentage)',v_leader:flag(F+'HasCommander'),
      ...(kind==='land'?{v_active:flag(F+'IsMobilized'),v_pending:flag(F+'IsMobilizing'),v_ready:flag(F+'CanDeployToFront'),v_fighting:size(F+'GetActiveBattles')}:{})})
    const leader=make(kind+'_leader',{fid:id,person:commander+'GetFullNameNoFormatting'},
      {v_front:flag(commander+'IsAtFront'),v_battle:flag(commander+'IsInBattle')})
    const current=make(kind+'_order',{fid:id,current_order:commander+'GetOrderType.GetNameNoFormatting'})
    const next=make(kind+'_next',{fid:id,next_order:commander+'GetNextOrderType.GetNameNoFormatting'})
    const atFront=make(kind+'_front',{fid:id,front_name:commander+'GetFront.GetNameNoFormatting'})
    widgets.push(list('theater',model,[rx('theater',null,info),rx('theater',F+'HasCommander',leader),
      rx('theater',and(F+'HasCommander',commander+'GetOrderType.IsValid'),current),
      rx('theater',and(F+'HasCommander',commander+'GetNextOrderType.IsValid'),next),
      ...(kind==='land'?[rx('theater',and(F+'HasCommander',commander+'IsAtFront'),atFront)]:[])].join('\n')))
  }
  widgets.push(list('army_select',army,rx('army_select',and(chosen,'Not(MilitaryFormation.IsSelected)'),'InformationPanelBar.OpenMilitaryFormationPanel(MilitaryFormation.Self)',acted)))
  const order='Character.SelectOrder(CommanderOrderType.Self)',orderName='CommanderOrderType.GetNameNoFormatting'
  for(const op of ['orders','order_set']){
    const match=and(chosen,F+'HasCommander')
    const content=op==='orders'?rx(op,match,make('order_item',{fid:id,order_name:orderName},{v_allowed:flag('IsValid('+order+')')})):
      once(op,order,and(match,eq(orderName,'kind')))
    const header=op==='orders'?rx(op,match,make('orders',{fid:id},{v_total:size('Character.AccessOrders')})):''
    widgets.push(list(op,army,`widget = { size = { 1 1 }
      datacontext = "[MilitaryFormation.GetCommander]"
      ${header}
      ${list(op,'Character.AccessOrders',content,match)}
    }`))
  }
  const missions=F+'GetPotentialMissionsTypes',missionName='NavalMissionType.GetNameNoFormatting'
  widgets.push(list('fleet_select',fleet,rx('fleet_select',and(chosen,'Not(MilitaryFormation.IsSelected)'),'InformationPanelBar.OpenMilitaryFormationPanel(MilitaryFormation.Self)',acted)),
    list('missions',fleet,[
      rx('missions',chosen,make('missions',{fid:id},{v_count:size(missions),v_active:flag(F+'HasNavalMission'),v_cancel:flag('IsValid(MilitaryFormation.RemoveNavalMission)')})),
      rx('missions',and(chosen,F+'HasNavalMission'),make('mission_active',{fid:id,mission_name:F+'GetNavalMission.GetType.GetNameNoFormatting'},{v_regions:size(F+'GetNavalMissionSeaRegions')})),
      list('missions',F+'GetNavalMissionSeaRegions',rx('missions',chosen,make('mission_region',{fid:id,area_name:'StateRegion.GetNameNoFormatting'})),and(chosen,F+'HasNavalMission')),
      list('missions',missions,rx('missions',chosen,make('mission_item',{fid:id,mission_name:missionName})),chosen)
    ].join('\n')),
    list('recall',fleet,once('recall','MilitaryFormation.RemoveNavalMission',and(chosen,F+'HasNavalMission',eq(F+'GetNavalMission.GetType.GetNameNoFormatting','kind')))))
  const areas=load('map_data/state_regions/99_seas.txt')
  const province="GetPlayer.MakeScope.Var('vle_patrol_area').GetProvince"
  const assign=province+'.AssignSelectedFleetsToNewMissionInRegion(NavalMissionType.Self)'
  const free=latch.replace('.Execute(','.IsValid(')
  const target=and(chosen,F+'IsSelected','Not(MilitaryFormation.HasNavalMission)',eq(province+'.GetStateRegion.GetNameNoFormatting','region'))
  const send=rx('patrol',and(target,eq(missionName,'kind'),'IsValid('+assign+')',free),latch,
    'PopupManager.ExecuteOrAskConfirmationIfNeeded('+assign+')')
  widgets.push(list('patrol',fleet,list('patrol',missions,send,target),chosen))
  const records=[...areas.matchAll(/^(STATE_[A-Z0-9_]+)\s*=\s*\{[^{}]*?provinces\s*=\s*\{\s*"(x[0-9A-Fa-f]{6})"\s*\}/gm)]
  if(!records.length)throw Error('未找到海洋省份')
  for(const [,key,code] of records){
    widgets.push(rx('sea_target',eq("'"+key+"'",'region'),sgui('target_'+key,['THIS.GetCountry.GetTagName'],{},'exists = p:'+code,true,
      'set_variable = { name = vle_patrol_area value = p:'+code+' days = 1 }')))
  }
  const log=records.map(([,key])=>'debug_log = "VLE5;[Localize(\'vle_token\')];sea_catalog;[THIS.GetCountry.GetTagName];'+key+';[Localize(\''+key+'\')];!"').join('\n')
  widgets.push(rx('seas',null,sgui('sea_scan',['THIS.GetCountry.GetTagName'],{v_count:num("'(int32)"+records.length+"'")},'',true,log)),
    rx('sea_check',null,make('sea_check',{area_name:province+'.GetStateRegion.GetNameNoFormatting'})))
  const file='gui/war_panel.gui',anchor='name = "war_panel"',base=load(file)
  if(base.split(anchor).length!==2)throw Error('战争面板入口不唯一')
  const fronts='WarPanel.AccessFronts',[att,def]=sides('WarPanel.GetWar')
  const focus=and(eq(att,'kind'),eq(def,'peer'))
  const front='Front.GetNameNoFormatting',deploy='Front.GetDeploySelectedFormationsCommand'
  const side=k=>'Front.Get'+k+'Side.'
  const info=make('line',{line_name:front},{
    v_live:size('Front.AccessActiveBattles'),v_ended:size('Front.AccessEndedBattles'),
    v_can:flag('IsValid('+deploy+')'),
    ...Object.fromEntries(['Initiator','Target'].flatMap(k=>[
      ['v_units'+k,num(side(k)+'GetNumUnits')],
      ['v_rawAdvance'+k,'MakeScopeValue('+side(k)+'GetAdvancement)']
    ]))})
  widgets.push(rx('fronts',null,sgui('front_scan',['THIS.GetCountry.GetTagName'])))
  const panel=[rx('fronts',null,make('fronts',{att,def},{v_total:size(fronts)})),
    list('fronts',fronts,rx('fronts',null,info)),
    list('pin_front',fronts,rx('pin_front',and(focus,eq(front,'region')),sgui('pinned',[label('line_name')],
      {line_name:text(front),line_ref:'Front.MakeScope'},'',true,'set_variable = { name = vle_deploy_front value = scope:line_ref days = 1 }')))]
  const saved="GetPlayer.MakeScope.Var('vle_deploy_front').GetFront"
  const deployCmd=saved+'.GetDeploySelectedFormationsCommand'
  const deployTarget=and(chosen,'MilitaryFormation.IsSelected','MilitaryFormation.IsMobilized',
    saved+'.IsValid',eq(saved+'.GetNameNoFormatting','region'))
  const denied=and(deployTarget,latch.replace('.Execute(','.IsValid('),'Not(IsValid('+deployCmd+'))')
  widgets.push(list('deploy',army,once('deploy',deployCmd,deployTarget)+'\n'+
    rx('deploy',denied,sgui('deploy_blocked',['THIS.GetCountry.GetTagName'],{},
      'NOT = { has_variable = vle_spent }',true,'set_variable = { name = vle_spent days = 1 }'))))
  buildPeace({widgets,panel,rx,sgui,make,focus,att,def,and,eq,once,list,num,size,flag,pick,integer})
  mod(file,base.replace(anchor,()=>anchor+'\n'+panel.join('\n')))
}
