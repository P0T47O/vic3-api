export function buildOverseas({widgets,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted}){
  const out=(key,names,data={})=>row(key,Object.keys(names).map(k=>"SCOPE.GetFlagName('"+k+"')"),
    {...Object.fromEntries(Object.entries(names).map(([k,x])=>[k,'MakeScopeFlag('+x+')'])),...data})
  const peer="GetPlayer.MakeScope.Var('vle_peer').GetState.GetOwner"
  const ready=and(peer+'.IsValid',eq(peer+'.GetTagName','peer'))
  const model='Country.AccessStates',home='AccessPlayer.AccessStates'
  const title='State.GetNameNoFormatting',area='State.GetStateRegion.GetNameNoFormatting'
  const match=and(eq('State.GetOwner.GetTagName','peer'),eq(title,'region'))
  const colony='State.GetStateRegion.Colonize',pause='State.TogglePauseColonization'
  const seize="GetDiplomaticPlayType('dp_conquer_state').GetStartCommandState(GetPlayer,State.Self)"
  const ok=x=>'IsValid('+x+')',canLand='State.IsValidInvasionTarget'
  const building="State.GetBuilding(Localize('vle_kind'))"
  const atSite=and(match,eq(building+'.GetBuildingType.GetKey','kind'))
  const construct=building+'.QueueConstruction'
  const queue='AccessPlayer.AccessGovernmentConstructionQueue',q='ConstructionQueueElement.'
  widgets.push(rx('foreign_site',ready,sgui('foreign_total',['TimeKeeper.GetCurrentDate.GetString'],{v_count:size(queue)})),
    list('foreign_site',queue,rx('foreign_site',ready,out('foreign_order',{
      owner:q+'GetState.GetOwner.GetTagName',title:q+'GetState.GetNameNoFormatting',building:q+'GetBuilding.GetBuildingType.GetKey'
    },{v_pos:num('PdxGuiWidget.GetIndexInDataModel')})),ready))
  const candidates="GetPlayer.MakeScope.GetList('vle_colony_candidates')"
  const clear='clear_variable_list = vle_colony_candidates'
  const catalog=`${clear}
  every_state = {
    limit = { owner ?= { is_country_type = decentralized } }
    root = { add_to_variable_list = { name = vle_colony_candidates target = prev } }
  }`
  widgets.push(rx('colonial_scan',null,sgui('colonial_scan',['THIS.GetCountry.GetTagName'],{},'',true,catalog)),
    rx('colonial_clear',null,sgui('colonial_clear',['THIS.GetCountry.GetTagName'],{},'',true,clear)),
    rx('colonial',null,sgui('colonial',[],{v_total:size(candidates)})),
    list('colonial',candidates,'datacontext = "[Scope.GetState]"\n'+rx('colonial',null,
      out('colonial_item',{owner:'State.GetOwner.GetTagName',title,area,zone:'State.GetStateRegion.GetStrategicRegion.GetName'},
        {v_can:flag(ok(colony))}))),
    'widget = { size = { 1 1 } datacontext = "['+peer+']"\n'+rx('overseas',ready,sgui('overseas',[],{v_total:size(model),v_decentralized:flag(peer+'.IsColonizable')}))+'\n'+
    list('overseas',model,rx('overseas',ready,out('coast',{owner:'State.GetOwner.GetTagName',title,area},{
      v_colony:flag(ok(colony)),v_conquer:flag(ok(seize)),v_land:flag(canLand),v_invasions:size('State.GetInvasions')})),ready)+'\n'+
    list('foreign_site',model,rx('foreign_site',atSite,row('foreign_site',["SCOPE.sState('region').GetOwner.GetTagName",
      "SCOPE.sState('region').GetNameNoFormatting","SCOPE.GetFlagName('building_key')","SCOPE.sBuilding('site').GetExpansionLevel"],
      {region:'State.MakeScope',site:building+'.MakeScope',building_key:'MakeScopeFlag('+building+'.GetBuildingType.GetKey)',v_allowed:flag(ok(construct))})),ready)+'\n'+
    list('invest',model,once('invest',construct,atSite),ready)+'\n'+
    list('colonize',model,once('colonize',colony,match),ready)+'\n'+
    list('conquer',model,once('conquer',seize,match),ready)+'\n'+
    list('landing_open',model,rx('landing_open',and(match,canLand),'PopupManager.ShowInvasionPlannerPopup(State.Self)',acted),ready)+'\n}',
    rx('colonies',null,sgui('colonies',['THIS.GetCountry.GetTagName'])),
    list('colonies',home,rx('colonies','Or(State.IsGrowingColony,State.IsColonizationPaused)',
      out('growing',{title,area},{v_days:num('State.GetColonyProgressAsDays'),v_paused:flag('State.IsColonizationPaused'),
        v_blocked:flag('State.IsColonyProgressBlockedByInactiveInterest'),v_can:flag(ok(pause))}))),
    list('colony_toggle',home,once('colony_toggle',pause,and(eq(title,'region'),
      'Or(And('+eq("'pause'",'kind')+',Not(State.IsColonizationPaused)),And('+eq("'resume'",'kind')+',State.IsColonizationPaused))'))),
    )
  const wars='AccessPlayer.AccessWars'
  widgets.push(rx('invasions',null,sgui('invasions',[],{v_wars:size(wars)})),
    list('invasions',wars,rx('invasions',null,row('inv_count',[],{v_n:size('War.GetInvasions')}))+'\n'+
      list('invasions','War.GetInvasions',rx('invasions',null,out('inv_operation',{
        attacker:'Invasion.GetInvaderCountry.GetTagName',defender:'Invasion.GetInvadedCountry.GetTagName',
        title:'Invasion.GetTargetState.GetNameNoFormatting'},{v_naval:flag('Invasion.IsNavalInvasion'),
        v_armies:size('Invasion.GetInvadingArmies'),v_fleets:size('Invasion.GetInvadingFleets'),v_rawProgress:'MakeScopeValue(Invasion.GetProgress)',v_cancel:flag(ok('Invasion.Cancel'))})))))
  widgets.push(list('cancel_invasion',wars,list('cancel_invasion','War.GetInvasions',
    once('cancel_invasion','Invasion.Cancel',and('Invasion.IsNavalInvasion',
      eq('Invasion.GetInvaderCountry.GetTagName','actor'),eq('Invasion.GetInvadedCountry.GetTagName','peer'),
      eq('Invasion.GetTargetState.GetNameNoFormatting','region'))))))
  const file='gui/invasion_planner.gui',anchor='name = "invasion_planner_popup"',base=load(file)
  if(base.split(anchor).length!==2)throw Error('登陆面板入口不唯一')
  const P='InvasionPlannerPopup.',F='MilitaryFormation.',id=F+'GetIDString'
  const can=P+'CanMilitaryFormationBeSelected(MilitaryFormation.Self)',naval=P+'HasNavalInvasionContext'
  const start=P+'StartInvasion',army=P+'GetSelectedArmies',fleet=P+'GetSelectedFleets'
  const panel=[rx('landing',null,sgui('landing',[],{v_sea:flag(P+'CanNavalInvade'),v_naval:flag(naval),
    v_start:flag(ok(start)),v_army:size(army),v_fleet:size(fleet)})),
    rx('landing_close',null,acted,'PopupManager.HideInvasionPlannerPopup')]
  for(const type of ['Army','Fleet']){
    const op='landing_'+type.toLowerCase(),selected=P+'IsMilitaryFormationSelected(MilitaryFormation.Self)'
    const formations='AccessPlayer.GetMilitaryFormations'+type
    panel.push(list('landing',formations,rx('landing',null,out(op,{fid:id,title:F+'GetNameNoFormatting'},
      {v_pick:flag(can),v_selected:flag(selected)}))),
      list(op,formations,rx(op,and(eq(id,'chosen'),can,'Not('+selected+')'),P+'OnSelected'+type+'(MilitaryFormation.AccessSelf)',acted)))
  }
  const single=m=>"EqualTo_int32(GetDataModelSize("+m+"),'(int32)1')"
  panel.push(once('landing_start',start,and(naval,single(army),single(fleet))))
  mod(file,base.replace(anchor,()=>anchor+'\n'+panel.join('\n')))
}
