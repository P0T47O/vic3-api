import {actionNames} from './foreign.mjs'
import {interactions} from './interactions.mjs'

export function buildForeign({widgets,peer,sgui,rx,and,eq,num,flag,act,once,loc,integer}){
  const home='THIS.GetCountry.',other="SCOPE.sCountry('peer')."
  const profile=['GetTagName','GetNameNoFormatting','GetCountryScorePosition|0','GetPrestige|2','GetGDP|0','GetTotalPopulation|0','GetBattalions|0','GetNumShips|0']
  const validPeer=and(peer+'.IsValid',eq(peer+'.GetTagName','peer'))
  const income=sgui('influence',[home+"GetPowerIncome('influence')|2",home+"GetPowerDelta('influence')|2"])
  for(const op of ['influence','diplomacy','census'])widgets.push(rx(op,null,income))
  widgets.push(rx('country',validPeer,sgui('country',profile.map(x=>other+x),{peer:peer+'.MakeScope'})),
    rx('country',validPeer,sgui('stance',[other+'GetTagName',other+'GetAttitudeTowards(THIS.GetCountry.Self).GetName'],{
      peer:peer+'.MakeScope',v_relation:num(peer+'.GetRelationsWith(GetPlayer)')})))
  const token="["+loc('token')+"]"
  for(const self of [true,false]){
    const who=self?'GetPlayer':peer,bloc=who+'.GetPowerBloc',members=bloc+'.GetMembers'
    const focus=and(eq(self?"'home'":"'peer'",'kind'),self?null:validPeer)
    const present=and(focus,who+'.IsInPowerBloc')
    const key=self?'home':'peer'
    widgets.push(rx('power_bloc',focus,sgui('bloc_status_'+key,[other+'GetTagName'],
      {peer:who+'.MakeScope',v_present:flag(who+'.IsInPowerBloc')})),
      rx('power_bloc',present,sgui('bloc_info_'+key,[other+'GetTagName',"SCOPE.GetFlagName('title')",
        "SCOPE.GetFlagName('identity')","SCOPE.sCountry('leader').GetTagName"],{
        peer:who+'.MakeScope',title:'MakeScopeFlag('+bloc+'.GetNameNoFormatting)',
        identity:'MakeScopeFlag('+bloc+'.GetIdentity.GetNameNoFormatting)',leader:bloc+'.GetLeader.MakeScope',
        v_rawCohesion:'MakeScopeValue('+bloc+'.GetCohesion)',v_count:num('GetDataModelSize('+members+')'),
        v_mandates:num(bloc+'.GetNumMandates'),v_principles:num('GetDataModelSize('+bloc+'.GetPrinciples)')})))
    const member=sgui('bloc_member_'+key,[other+'GetTagName',other+'GetNameNoFormatting'],{peer:'Country.MakeScope'},'',false)
    const principle=sgui('bloc_principle_'+key,["SCOPE.GetFlagName('principle_name')"],
      {principle_name:'MakeScopeFlag(PowerBlocPrinciple.GetNameNoFormatting)',v_pos:num('PdxGuiWidget.GetIndexInDataModel')},'',false)
    for(const [model,receipt] of [[members,member],[bloc+'.GetPrinciples',principle]])widgets.push(`dynamicgridbox = {
      size = { 1 1 }
      alpha = 0
      datamodel = "[DataModelFirst(${model},Select_int32(${and(eq("'power_bloc'",'command'),'TimeKeeper.IsPaused',present)},'(int32)256','(int32)0'))]"
      item = { widget = { size = { 1 1 }
        ${rx('power_bloc',present,receipt)}
      } }
    }`)
  }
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
  const area='Interest.GetStrategicRegion.Self'
  const detail=and(eq("'involvement'",'kind'),eq('Interest.GetStrategicRegion.GetNameNoFormatting','region'))
  const source=sgui('interest_source',["SCOPE.GetFlagName('area_name')"],{
    area_name:'MakeScopeFlag(Interest.GetStrategicRegion.GetNameNoFormatting)',
    description:"MakeScopeFlag(Concatenate('vleBegin',Concatenate(GetPlayer.GetTargetInvolvementDescIn("+area+"),'vleEnd')))",
    v_rawGrowth:'MakeScopeValue(GetPlayer.GetInvolvementGrowth('+area+'))'
  },'',false,`debug_log = "VLEI;${token};[THIS.GetCountry.GetTagName];[SCOPE.GetFlagName('description')];${token};END"`)
  const involvement=sgui('interest_involvement',[],{
    v_pos:num('PdxGuiWidget.GetIndexInDataModel'),
    v_rawCurrent:'MakeScopeValue(GetPlayer.GetCurrentInvolvementIn('+area+'))',
    v_rawTarget:'MakeScopeValue(GetPlayer.GetTargetInvolvementIn('+area+'))',
    v_rawUpper:'MakeScopeValue(GetPlayer.GetCurrentInterestTierTypeIn('+area+').GetUpperBound)',
    v_rawMaximum:"MakeScopeValue(GetDefine('NDiplomacy','INTEREST_MAX_INVOLVEMENT'))"
  },'',false)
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
      ${rx('interests',null,involvement)}
      ${rx('interests',detail,source)}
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
      const spec=interactions[id]
      const role=spec?.role==='overlord'?peer+'.IsSubjectOf(GetPlayer.Self)':spec?.role==='subject'?'GetPlayer.IsSubjectOf('+peer+'.Self)':null
      const relevant=id==='da_knowledge_sharing'?role:field==='effects'&&id.includes('autonomy')?role:null
      const receipt=rx('actions',and(single,target,relevant,field==='approval'?ai:null),
        sgui('da_text_'+field+'_'+id,[home+'GetTagName'],{description:text},'',false,log))
      widgets.push(id==='da_knowledge_sharing'?`widget = { size = { 1 1 } datacontext = "[${peer}]" ${receipt} }`:receipt)
    }
    if(Object.hasOwn(interactions,id)){
      const spec=interactions[id]
      const subject='GetPlayer.IsSubjectOf('+peer+'.Self)',overlord=peer+'.IsSubjectOf(GetPlayer.Self)'
      const role=spec.role==='overlord'?overlord:spec.role==='subject'?subject:null
      if(id==='invite_to_power_bloc')widgets.push(rx('actions',and(single,target),sgui('invite_bloc_status',[],{
        v_member:flag('GetPlayer.IsInPowerBloc'),v_leader:flag(and('GetPlayer.IsInPowerBloc','GetPlayer.GetPowerBloc.IsLeader(GetPlayer.Self)'))})))
      const obligation=spec.redeem?`if = {
        limit = { scope:peer = { owes_obligation_to = root } }
        debug_log = "VLE5;${token};obligation_owed;[THIS.GetCountry.GetTagName];[${other}GetTagName];1;!"
      }
      else = { debug_log = "VLE5;${token};obligation_owed;[THIS.GetCountry.GetTagName];[${other}GetTagName];0;!" }`:''
      widgets.push(rx('actions',and(single,target),sgui('interaction_'+id,[other+'GetTagName','TimeKeeper.GetCurrentDate.GetString'],
        {peer:peer+'.MakeScope',v_subject:flag(subject),v_overlord:flag(overlord)},'',true,obligation)))
      if(role)widgets.push(rx('actions',and(single,target,role),sgui('subject_'+id,
        [other+'GetTagName',other+'GetSubjectType.GetName',other+'GetLibertyDesireRaw|5'],
        {peer:(spec.role==='overlord'?peer:'GetPlayer')+'.MakeScope'})))
      const allowed=and(target,role,spec.approval?approval:'Not('+approval+')')
      widgets.push(once('interaction_send',execute,and(single,allowed,'Not('+active+')')))
      if(spec.pact)widgets.push(once('interaction_send',execute,and(eq("'stop_"+id+"'",'kind'),allowed,active)))
    }
    if(['embargo','rivalry','expel_diplomats'].includes(id)){
      const unilateral=and(target,'Not('+approval+')')
      const expel=id==='expel_diplomats'
      const expelled=expel?sgui('expelled',[other+'GetTagName'],{peer:peer+'.MakeScope'},
        'has_diplomats_expelled = scope:peer').replace('.Execute(','.IsValid('):null
      // A nested scripted GUI validity check can replace the outer peer scope.
      const marker=expel?`if = {
        limit = { has_diplomats_expelled = scope:peer }
        debug_log = "VLE5;${token};expulsion;[THIS.GetCountry.GetTagName];[${other}GetTagName];1;!"
      }
      else = { debug_log = "VLE5;${token};expulsion;[THIS.GetCountry.GetTagName];[${other}GetTagName];0;!" }`:''
      widgets.push(rx('actions',and(single,target),sgui('da_context_'+id,
        [other+'GetTagName','TimeKeeper.GetCurrentDate.GetString'],{peer:peer+'.MakeScope',
          v_relations:num(peer+'.GetRelationsWith(GetPlayer)')},'',true,marker)))
      if(expel)widgets.push(once(id,execute,and(unilateral,'Not('+expelled+')')))
      else widgets.push(once(id+'_on',execute,and(unilateral,'Not('+active+')')),
        once(id+'_off',execute,and(unilateral,active)))
    }
    if(id==='damage_relations')widgets.push(act('damage',execute,and(target,'Not('+active+')')),
      act('stop_damaging',execute,and(target,active)))
  }
}
