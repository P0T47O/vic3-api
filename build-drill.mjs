export function buildDrill({widgets,rx,eq,and,once,flag,num,size,make:record,sgui,list,army,fleet,chosen}){
  const make=(k,expr,data)=>record(k,{caption:expr},data)
  const F='MilitaryFormation.',on=x=>'IsValid('+x+')'
  const groups=F+'GetEligibleGroups',unit=F+'GetEligibleTypesByGroup(CombatUnitGroup.Self)'
  const opt='MobilizationOption.',title=opt+'GetNameNoFormatting',toggle=opt+'Toggle(MilitaryFormation.AccessSelf)',active=opt+'IsActivated(MilitaryFormation.AccessSelf)'
  const select=F+'GetSetDefaultUnitTypeCommand(CombatUnitType.Self)',unitName='CombatUnitType.GetNameNoFormatting'
  const opts=(op,body)=>list(op,'GetMobilizationOptionGroups',list(op,'MobilizationOptionGroup.GetMobilizationOptions',body,chosen),chosen)
  const units=(op,body)=>list(op,groups,list(op,unit,body,chosen),chosen)
  const data={v_raised:flag(F+'HasRaisedConscripts'),v_can:flag(on(F+'RaiseConscripts')),v_groups:size(groups)}
  const scoped=(op,body,model=army)=>widgets.push(list(op,model,body))
  for(const key of ['low','medium','high']){
    const cmd=F+"SelectSupplyPriority('"+key+"')"
    data['v_'+key]=flag(F+"IsSupplyPrioritySelected('"+key+"')")
    scoped('priority',once('priority',cmd,and(chosen,eq("'"+key+"'",'kind'))))
  }
  scoped('readiness',[
    rx('readiness',chosen,sgui('readiness',[],data)),
    list('readiness',groups,rx('readiness',chosen,make('pool','CombatUnitGroup.GetName',{
      v_now:num(F+'GetNumConscriptsUnitsInGroup(CombatUnitGroup.Self)'),v_cap:num(F+'GetNumExpectedConscriptsUnitsInGroup(CombatUnitGroup.Self)'),v_types:size(unit)})),chosen),
    opts('readiness',rx('readiness',chosen,make('option_pm',title,{v_active:flag(active),v_can:flag(on(toggle))}))),
    units('readiness',rx('readiness',chosen,make('unit_pm',unitName,{v_can:flag(on(select))})))
  ].join('\n'))
  scoped('raise',once('raise',F+'RaiseConscripts',chosen))
  scoped('unitType',units('unitType',once('unitType',select,and(chosen,eq(unitName,'kind')))))
  scoped('provision',opts('provision',once('provision',toggle,and(chosen,eq(title,'kind'),"Or(And("+active+",EqualTo_string(Localize('vle_group'),'off')),And(Not("+active+"),EqualTo_string(Localize('vle_group'),'on')))"))))
  for(const [type,model] of [['Generals',army],['Admirals',fleet]]){
    const pool=F+'AccessCountry.GetUnassigned'+type,cmd='Character.AssignToFormation(MilitaryFormation.Self)'
    const person='Character.GetFullNameNoFormatting',remove=F+'GetCommander.UnassignFromFormation',has=F+'HasCommander'
    scoped('leaders',[rx('leaders',chosen,sgui('leaders_'+type,[],{v_has:flag(has),v_num:size(pool)})),
      rx('leaders',and(chosen,has),make('current_'+type,F+'GetCommander.GetFullNameNoFormatting',{v_can:flag(on(remove))})),
      list('leaders',pool,rx('leaders',chosen,make('free_'+type,person,{v_ok:flag(on(cmd))})),chosen)].join('\n'),model)
    scoped('assign',list('assign',pool,once('assign',cmd,and(chosen,eq(person,'kind'))),chosen),model)
    scoped('unassign',once('unassign',remove,and(chosen,has,eq(F+'GetCommander.GetFullNameNoFormatting','kind'))),model)
  }
}
