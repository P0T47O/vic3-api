import {actionNames} from './foreign.mjs'

export function buildForeign({widgets,peer,sgui,rx,and,eq,num,flag,act,loc,integer}){
  const home='THIS.GetCountry.',other="SCOPE.sCountry('peer')."
  const profile=['GetTagName','GetNameNoFormatting','GetCountryScorePosition|0','GetPrestige|2','GetGDP|0','GetTotalPopulation|0','GetBattalions|0','GetNumShips|0']
  const validPeer=and(peer+'.IsValid',eq(peer+'.GetTagName','peer'))
  const income=sgui('influence',[home+"GetPowerIncome('influence')|2",home+"GetPowerDelta('influence')|2"])
  for(const op of ['influence','diplomacy','census'])widgets.push(rx(op,null,income))
  widgets.push(rx('country',validPeer,sgui('country',profile.map(x=>other+x),{peer:peer+'.MakeScope'})),
    rx('country',validPeer,sgui('stance',[other+'GetTagName',other+'GetAttitudeTowards(THIS.GetCountry.Self).GetName'],{
      peer:peer+'.MakeScope',v_relation:num(peer+'.GetRelationsWith(GetPlayer)')})))
  const token="["+loc('token')+"]"
  for(const op of ['countries','subjects']){
    const fields=op==='subjects'?[...profile,'GetSubjectType.GetName','GetLibertyDesireRaw|5','GetWeeklyLibertyDesireChange|5']:profile
    const body=`
      debug_log = "VLE5;${token};world_begin;[THIS.GetCountry.GetTagName];[THIS.GetCountry.GetTagName];!"
      every_country = {
        ${op==='subjects'?'limit = { is_subject_of = root }':''}
        debug_log = "VLE5;${token};nation;[Localize('vle_actor')];${fields.map(x=>'['+home+x+']').join(';')};[THIS.GetCountry.GetIDString];!"
      }`
    widgets.push(rx(op,null,sgui(op,[home+'GetTagName'],{},'',true,body)))
  }
  const pool='AccessPlayer.AccessInterests'
  widgets.push(rx('interests',null,sgui('interests',[],{v_total:num('GetDataModelSize('+pool+')')})))
  const region=sgui('interest',["SCOPE.GetFlagName('area_name')"],{
    area_name:'MakeScopeFlag(Interest.GetStrategicRegion.GetNameNoFormatting)',
    v_pos:num('PdxGuiWidget.GetIndexInDataModel'),v_active:flag('Interest.IsActive')},'',false)
  const tier=sgui('interest_tier',["SCOPE.GetFlagName('tier_name')"],{
    tier_name:'MakeScopeFlag(GetPlayer.GetCurrentInterestTierTypeIn(Interest.GetStrategicRegion.Self).GetNameNoFormatting)',
    v_pos:num('PdxGuiWidget.GetIndexInDataModel')},'',false)
  widgets.push(`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[DataModelFirst(${pool},Select_int32(${and(eq("'interests'",'command'),'TimeKeeper.IsPaused')},${integer(256)},${integer(0)}))]"
    item = { widget = { size = { 1 1 }
      ${rx('interests',null,region)}
      ${rx('interests',null,tier)}
    } }
  }`)
  for(const id of Object.keys(actionNames)){
    const da="GetCountryDiplomaticAction('"+id+"',GetPlayer.Self,"+peer+")"
    const active=da+'.IsActivePact',approval=da+'.RequiresApproval',execute=da+'.ExecuteAction'
    const target=and(validPeer,eq(da+'.GetSecondCountry.GetTagName','peer'))
    const single=eq("'"+id+"'",'kind')
    const selected=and("Or("+eq("'all'",'kind')+","+single+")",target)
    const ai=and(approval,'Not('+active+')','IsValid('+execute+')','Not('+peer+'.IsPlayer)')
    widgets.push(rx('actions',selected,sgui('da_check_'+id,[other+'GetTagName'],{
      peer:peer+'.MakeScope',v_active:flag(active),v_valid:flag('IsValid('+execute+')'),
      v_approval:flag(approval),v_rawCost:'MakeScopeValue('+da+'.GetMaintenanceCost)'})))
    widgets.push(rx('actions',and(selected,ai),sgui('da_ai_'+id,[],{
      v_yes:flag(da+'.WillAIAcceptNoObligation'),v_maybe:flag(da+'.WillAIMaybeAcceptNoObligation')})))
    for(const [field,expr] of [['command','GetDesc('+execute+')'],['effects',da+'.GetEffectsDesc'],['approval',da+'.GetWillAcceptBreakdownNoObligation']]){
      const log=`debug_log = "VLEA;${token};[THIS.GetCountry.GetTagName];${id};${field};[SCOPE.GetFlagName('description')];${token};END"`
      const text="MakeScopeFlag(Concatenate('vleBegin',Concatenate("+expr+",'vleEnd')))"
      widgets.push(rx('actions',and(single,target,field==='approval'?ai:null),
        sgui('da_text_'+field+'_'+id,[home+'GetTagName'],{description:text},'',false,log)))
    }
    if(id==='damage_relations')widgets.push(act('damage',execute,and(target,'Not('+active+')')),
      act('stop_damaging',execute,and(target,active)))
  }
}
