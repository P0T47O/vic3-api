import {reasons} from './plays.mjs'
export function buildPlays({widgets,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted,pick,integer}){
  const peer="GetPlayer.MakeScope.Var('vle_peer').GetState.GetOwner"
  const ready=and(peer+'.IsValid',eq(peer+'.GetTagName','peer'))
  const make=(key,expr,data={})=>row(key,["SCOPE.GetFlagName('caption')"],{caption:'MakeScopeFlag('+expr+')',...data})
  const valid=x=>'IsValid('+x+')'
  widgets.push(rx('casus',ready,sgui('casus',['THIS.GetCountry.GetTagName'])))
  for(const reason of reasons){
    const type="GetDiplomaticPlayType('dp_"+reason+"')",cmd=type+'.GetStartCommandCountry(GetPlayer.Self,'+peer+'.Self)'
    widgets.push(rx('casus',ready,make('cb_'+reason,type+'.GetName',{v_ok:flag(valid(cmd))})),
      once('playStart',cmd,and(ready,eq("'"+reason+"'",'kind'))))
  }
  const model='AccessPlayer.AccessActiveDiplomaticPlays',D='DiplomaticPlay.'
  const match=and(eq(D+'GetInitiator.GetTagName','actor'),eq(D+'GetTarget.GetTagName','kind'))
  const can=D+'CanAddWarGoal(GetPlayer.Self)',sway=D+'CanSwayCountry(GetPlayer.Self,'+peer+'.Self)'
  const details=[],counts={v_progress:num(D+'GetEscalation'),v_can:flag(can)}
  const pos='PdxGuiWidget.GetIndexInDataModel',selected='EqualTo_int32(Add_int32('+pos+','+integer(1)+'),'+pick('index',32)+')'
  const promote='WarGoal.MakeWarGoalPrimaryDemand(GetPlayer.Self)',name='WarGoal.GetNameNoFormatting'
  for(const side of ['Initiator','Target']){
    const members=D+'Access'+side+'Backers'
    counts['v_'+side]=size(members)
    details.push(list('play',members,rx('play',match,make('back_'+side,'Country.GetTagName')),match))
    for(const tier of ['Primary','Secondary']){
      const key=side+tier,goals=D+'Get'+key+'WarGoals'
      counts['v_'+key]=size(goals)
      details.push(list('play',goals,rx('play',match,make('goal_'+key,name,{v_i:num(pos),v_ok:flag(valid(promote))})),match))
      if(key==='InitiatorSecondary')widgets.push(list('primary',model,list('primary',goals,
        once('primary',promote,and(match,selected,eq('WarGoal.GetHolder.GetTagName','actor'))),match)))
    }
  }
  widgets.push(rx('play',null,sgui('play_header',['THIS.GetCountry.GetTagName'])),
    list('play',model,[rx('play',match,make('incident',D+'GetDiplomaticPlayType.GetName',counts)),...details].join('\n')),
    list('goals_open',model,rx('goals_open',and(match,can),'InformationPanelBar.OpenAddWarGoalPanel(DiplomaticPlay.Self,GetPlayer.Self)',acted)),
    list('sway_check',model,rx('sway_check',and(match,ready),sgui('sway_check',[],{v_ok:flag(sway)}))),
    list('sway_open',model,rx('sway_open',and(match,ready,sway),'InformationPanelBar.OpenSwayCountryPanel(DiplomaticPlay.Self,'+peer+'.Self)',acted)))
  for(const ally of [false,true]){
    const file=ally?'gui/sway_country_panel.gui':'gui/add_wargoal_panel.gui',base=load(file)
    const P=ally?'SwayCountryPanel.':'AddWarGoalPanel.',anchor='datacontext = "['+P+'AccessDiplomaticPlay]"'
    if(base.split(anchor).length!==2)throw Error(file+' 入口不唯一')
    const focus=and(match,ally?eq(P+'GetCountry.GetTagName','peer'):null)
    const types=P+(ally?'AccessSwayOfferTypes':'AccessShownWarGoalTypes'),items=P+(ally?'AccessShownSwayOffers':'AccessShownWarGoals')
    const title=ally?'SwayOffer.GetName(GetPlayer.Self,SwayCountryPanel.GetCountry,SwayCountryPanel.GetDiplomaticPlay)':'WarGoalDraft.GetNameNoFormatting'
    const cmd=P+'AccessDiplomaticPlay.'+(ally?'CreateSway(GetPlayer.Self,SwayCountryPanel.GetCountry,SwayOffer.Self)':'AddWarGoal(WarGoalDraft.Self)')
    const action=P+(ally?'SetSwayOfferType(SwayOfferType.Self)':'SetSelectedWarGoalType(WarGoalType.Self)')
    const op=ally?'sways':'goals',set=op+'_type',send=ally?'sway':'addGoal'
    const ok=and(ally?'Not(SwayOffer.RequiresAnyInput)':null,valid(cmd))
    const panel=[
      rx(op,focus,sgui(op,[],{v_types:size(types),v_items:size(items)})),
      list(op,types,rx(op,focus,ally?row('sways_category',[],{v_i:num(pos)}):make('goals_category','WarGoalType.GetNameNoFormatting',{v_i:num(pos)}))),
      list(set,types,rx(set,and(focus,selected),action,acted)),
      list(op,items,rx(op,focus,make(op+'_item',title,{v_i:num(pos),v_ok:flag(ok),...(ally?{
        v_accept:flag('SwayOffer.WouldAcceptSway(SwayCountryPanel.GetDiplomaticPlay.Self,GetPlayer.Self,SwayCountryPanel.GetCountry)')}:{v_rawInfamy:'MakeScopeValue(WarGoalDraft.GetInfamyAmount)'})}))),
      list(send,items,once(send,cmd,and(focus,ok,selected)))]
    mod(file,base.replace(anchor,()=>anchor+'\n'+panel.join('\n')))
  }
}
