// Native single-player commands. Only the selected detail emits multiline text.
export function buildNation({widgets,rx,sgui,list,once,eq,flag,num,and,loc}){
  const size=m=>num('GetDataModelSize('+m+')'),valid=x=>'IsValid('+x+')'
  const pos='PdxGuiWidget.GetIndexInDataModel',index=eq('ToString_int32('+pos+')','index')
  const field=k=>"SCOPE.GetFlagName('"+k+"')",text=x=>'MakeScopeFlag('+x+')'
  const row=(key,fields,scopes)=>sgui(key,fields,scopes,'',false)
  const block=(key,expr)=>{
    const t='['+loc('token')+']'
    const log='debug_log = "VLEX;'+t+';[THIS.GetCountry.GetTagName];'+key+';['+field('message')+'];'+t+';END"'
    return sgui('tip_'+key,[],{message:text("Concatenate('vleBegin',Concatenate("+expr+",'vleEnd'))")},'',false,log)
  }
  const d='GetPlayer.GetDecisions',f='AccessPlayer.AccessFormableCountries',m='AccessPlayer.AccessPoliticalMovements'
  const D='Decision.',F='CountryFormation.',M='PoliticalMovement.'
  const take=D+'TakeDecision(GetPlayer)',form=F+'FormCountry(GetPlayer)'
  const support=F+'SupportCandidate(GetPlayer,Country.Self)',major=F+'IsMajorFormation'
  const candidate=F+'IsCandidateForFormation(GetPlayer)',backing=F+'IsSupportingCandidate(GetPlayer,Country.Self)'
  const candidates=F+'AccessFormationCandidates',members=F+'AccessFormationCultureCountries',states=F+'AccessFormationStateRegions'
  const identity=name=>and(index,eq(name,'chosen'))
  const date='TimeKeeper.GetCurrentDate.GetString',aut="THIS.GetCountry.GetPowerDelta('authority')|5"
  const tag="SCOPE.sCountry('other').GetTagName",other='Country.MakeScope'
  const dKey=identity(D+'GetName'),fKey=identity(F+'GetName'),mKey=identity(M+'GetNameNoFormatting')
  const enabled=valid(take),canForm=valid(form)
  // One lightweight row per entry joins the existing monthly census. No extra pulses.
  const header=row('national_counts',[],{v_d:size(d),v_f:size(f),v_m:size(m)})
  const base=(key,name,scopes)=>row(key,[field('title')],{title:text(name),v_index:num(pos),...scopes})
  const decision=base('national_option',D+'GetName',{v_allowed:flag(enabled),v_ignored:flag('GetPlayer.IsIgnoringDecision(Decision.Self)')})
  const nation=base('nation_option',F+'GetName',{v_allowed:flag(canForm),v_major:flag(major)})
  const movement=base('campaign_option',M+'GetNameNoFormatting',{v_rawRad:'MakeScopeValue('+M+'GetRadicalism)'})
  for(const op of ['census','agitators']){
    widgets.push(rx(op,null,header))
    for(const [model,log] of [[d,decision],[f,nation],[m,movement]])
      widgets.push(list(op,model,rx(op,null,log)))
  }
  const table=(op,model,log)=>widgets.push(rx(op,null,sgui(op,[date],{v_total:size(model)})),list(op,model,rx(op,null,log)))
  table('national_list',d,decision)
  table('nation_list',f,nation)
  const detail=(op,model,key,main,fields,extra=[])=>{
    const lines=[rx(op,key,main),...Object.entries(fields).map(([id,expr])=>rx(op,key,block(id,expr))),...extra]
    widgets.push(list(op,model,lines.join('\n')))
  }
  detail('national_detail',d,dKey,sgui('national_detail',[date],{v_valid:flag(enabled)}),
    {description:D+'GetDesc',effects:D+'GetTooltip(GetPlayer)'})
  widgets.push(list('national_take',d,once('national_take',take,dKey)))
  const bolster=M+'ToggleBolstering',suppress=M+'ToggleSuppression',boosted=M+'IsBolstered',suppressed=M+'IsSuppressed'
  const neutral=and('Not('+boosted+')','Not('+suppressed+')')
  const campaign=base('campaign',M+'GetNameNoFormatting',{
    v_rawSupport:'MakeScopeValue('+M+'GetSupport)',v_rawRad:'MakeScopeValue('+M+'GetRadicalism)',
    v_boost:flag(boosted),v_suppress:flag(suppressed),v_canBoost:flag(valid(bolster)),v_canSuppress:flag(valid(suppress))})
  widgets.push(rx('campaigns',null,sgui('campaigns',[date,aut],{v_total:size(m)})),list('campaigns',m,rx('campaigns',null,campaign)))
  detail('campaign_detail',m,mKey,sgui('campaign_detail',[date,aut]),{
    bolsterCost:'GetPlayer.GetBolsteringCostDesc',suppressCost:'GetPlayer.GetSuppressionCostDesc',
    bolsterEffect:M+'GetBolsteringEffectDesc',suppressEffect:M+'GetSuppressionEffectDesc',
    bolsterReason:'GetDesc('+bolster+')',suppressReason:'GetDesc('+suppress+')'})
  for(const [op,action,guard] of [['bolster_on',bolster,neutral],['bolster_off',bolster,boosted],
    ['suppress_on',suppress,neutral],['suppress_off',suppress,suppressed]])
    widgets.push(list(op,m,once(op,action,and(mKey,guard))))
  const op='nation_detail'
  // Nested grids have their own item indices. The outer name is unique
  // by client check; never compare a child index with the formation index.
  const chosenFormation=eq(F+'GetName','chosen')
  const chosenMajor=and(chosenFormation,major)
  const nominees=list(op,candidates,rx(op,major,row('nominee',[tag],{other,
    v_support:flag(backing),v_valid:flag(and('Not('+candidate+')',valid(support))),
    v_total:num(F+'GetNumSupportingCountries(Country.Self)'),v_lead:flag(and(candidate,'Not(Country.IsLocalPlayer)',F+'CanLaunchLeadershipPlay(Country.Self)'))})),chosenMajor)
  const countries=list(op,members,rx(op,and(major,F+'IsSupportingAnyCandidate(Country.Self)'),
    row('supporter',[tag,"SCOPE.sCountry('leader').GetTagName"],{other,leader:F+'GetSupportedCandidateCountry(Country.Self).MakeScope'})),chosenMajor)
  const regions=list(op,states,rx(op,null,row('nation_state',[field('region_name')],{
    region_name:text('StateRegion.GetNameNoFormatting'),v_control:flag(F+'ControlsStateRegion(GetPlayer,StateRegion.Self)'),v_split:flag('StateRegion.IsSplitState')})),chosenFormation)
  detail(op,f,fKey,sgui(op,[date],{v_can:flag(canForm),v_required:num(F+'GetNumRequiredStates'),
    v_have:num(F+'GetNumControlledStates(GetPlayer)'),v_states:size(states)}),{formConditions:F+'GetFormDesc(GetPlayer)'},[
      rx(op,chosenMajor,row('nation_major',[],{v_self:flag(candidate),v_count:size(candidates),v_play:flag(F+'CanLaunchUnificationPlay')})),
      regions,nominees,countries])
  widgets.push(list('nation_form',f,once('nation_form',form,fKey)))
  for(const [cmd,test] of [['unify_on','Not('+backing+')'],['unify_off',backing]]){
    widgets.push(list(cmd,f,list(cmd,candidates,once(cmd,support,and(major,eq(F+'GetName','chosen'),
      eq('Country.GetTagName','peer'),'Not('+candidate+')',test)),chosenMajor)))
  }
}
