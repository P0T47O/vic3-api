import {censusPanel} from './build-panel.mjs'
// Build the large lists only for the requested paused frame. The idle ack drains the final rows.
export function census({widgets,rx,sgui,flag,num,integer,and,command,region,loc,latch,eq}){
  censusPanel({widgets,rx})
  const models=['Urban','CappedRural','UncappedRural','Development','Coastal']
  const size=m=>num('GetDataModelSize('+m+')')
  const model=k=>'State.Access'+k+'Buildings'
  const area="SCOPE.sState('region').",building="SCOPE.sBuilding('site')."
  const read=(key,fields,scopes)=>sgui(key,fields,scopes,'',false)
  const poll=(op,model,contents,guard='TimeKeeper.IsPaused')=>`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[DataModelFirst(${model},Select_int32(${and(command(op),guard)},'(int32)256','(int32)0'))]"
    item = { widget = { size = { 1 1 }
      ${contents}
    } }
  }`
  // Use exactly the availability check from the vanilla exile pool.
  const pool='GetExilePool.GetExiles'
  const allowed="Character.GetInteraction('invite_exile').IsCommandValid(Character.Self)"
  const slots='GetPlayer.GetEmptyAgitatorSlots'
  const vacant="GreaterThan_int32("+slots+",'(int32)0')"
  const who="SCOPE.sCharacter('candidate')."
  const roster=sgui('exiles',[],{v_slots:num(slots),v_total:num('GetExilePool.GetNumInviteableExiles')})
  const person=read('inviteable',[who+'GetFullNameNoFormatting',who+'GetIdeology.GetNameNoFormatting'],{candidate:'Character.MakeScope'})
  for(const op of ['census','agitators']){
    widgets.push(rx(op,null,roster),poll(op,pool,rx(op,allowed,person),and('TimeKeeper.IsPaused',vacant)))
  }
  const target=and(allowed,eq('Character.GetFullNameNoFormatting','chosen'),eq('Character.GetIdeology.GetNameNoFormatting','label_0'),
    latch.replace('.Execute(','.IsValid('))
  widgets.push(poll('invite',pool,rx('invite',target,latch,"Character.GetInteraction('invite_exile').ExecuteCommand(Character.Self)"),
    and('TimeKeeper.IsPaused',vacant)))
  const stateModel='AccessPlayer.AccessStates',igModel='AccessPlayer.AccessAllInterestGroups'
  const meta=sgui('census_meta',["THIS.GetCountry.GetPowerDelta('authority')|2"],
    {v_rq:num('Add_int32(GetDataModelSize(AccessPlayer.GetResearchQueueTop),GetDataModelSize(AccessPlayer.GetResearchQueueBottom))'),
      v_rawReserve:'MakeScopeValue(GetPlayer.GetGoldReserveRatio)'},'',false)
  const summary=sgui('census',['TimeKeeper.GetCurrentDate.GetString','THIS.GetCountry.PredictWeeklyIncome',
    'THIS.GetCountry.GetWeeklyExpenses','THIS.GetCountry.GetConstructionGoodsExpenses','THIS.GetCountry.GetCurrentlyResearchedTechnology.GetName',"THIS.GetCountry.GetPowerIncome('bureaucracy')","THIS.GetCountry.GetPowerDelta('bureaucracy')"],
    {v_states:size(stateModel),v_groups:size(igModel)},'',true,'vle_snapshot = { REASON = manual }')
  widgets.push(rx('census',null,meta),rx('census',null,summary))
  const country=rx('census',null,read('area',['GetNameNoFormatting','GetPopulationSize','GetNumJobseekers',
    'GetNumUnemployedWorkingAdults','GetInfrastructureBalance','GetNumFreeArableLand'].map(k=>area+k),
    {region:'State.MakeScope',...Object.fromEntries(models.map((m,i)=>['v_count'+i,size(model(m))]))}))
  const sites=models.map((k,i)=>{
    const data=read('site'+i,[area+'GetNameNoFormatting',building+'GetBuildingType.GetKey',building+'GetExpansionLevel',
      building+'GetNoOfEmployed',building+'GetEmployeeCap',building+'GetBalance'],{
      region:'State.MakeScope',site:'Building.MakeScope',v_valid:flag('IsValid(Building.QueueConstruction)'),
      v_queued:flag('Building.HasConstructionQueued'),v_short:flag('Building.HasAnyInputShortage'),
      v_gain:'MakeScopeValue(Building.GetBuildingType.GetExpansionRevenueImpact(Building.Self,Building.GetState))'})
    return poll('census',model(k),rx('census',null,data))
  })
  widgets.push(poll('census',stateModel,[country,...sites].join('\n')))
  const ig="SCOPE.gsInterestGroup('bloc')."
  const busy='GetPlayer.GetLawBeingEnacted.IsValid'
  const group=active=>read(active?'reform':'faction',[ig+'GetNameNoFormatting',ig+'GetClout',ig+'GetApprovalValue'],{
    bloc:'InterestGroup.MakeScope',v_gov:flag('InterestGroup.IsInGovernment'),v_marginal:flag('InterestGroup.IsMarginal'),
    ...active?{v_impact:num('InterestGroup.GetApprovalValueDeltaFromEnactment(GetPlayer.GetLawBeingEnacted.GetLawType.Self)')}:{}})
  widgets.push(poll('census',igModel,rx('census',busy,group(true))+'\n'+rx('census','Not('+busy+')',group(false))))
  const consume='Building.AccessConsumedGoods',produce='Building.AccessProducedGoods'
  const header=rx('flows',region,sgui('flows',[area+'GetNameNoFormatting',building+'GetBuildingType.GetKey',building+'GetExpansionLevel'],
    {region:'State.MakeScope',site:'Building.MakeScope',v_incount:size(consume),v_outcount:size(produce)}))
  const goods=[consume,produce].map((m,i)=>poll('flows',m,rx('flows',region,read(i?'output':'input',["SCOPE.sGoods('product').GetNameNoFormatting"],
    {product:'Goods.MakeScope',v_volume:'MakeScopeValue(Building.Get'+(i?'Production':'Consumption')+'(Goods.Self))'})),and(region,'TimeKeeper.IsPaused')))
  widgets.push(poll('flows',stateModel,`datacontext = "[State.AccessBuilding(${loc('kind')})]"
    ${header}
    ${goods.join('\n')}`))
}

