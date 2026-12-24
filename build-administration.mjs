import fs from 'node:fs'
import {buildPlays} from './build-plays.mjs'
import {buildTransfer} from './build-transfer.mjs'
import {buildNation} from './build-nation.mjs'
import {buildPeople} from './build-people.mjs'
import {buildStraits} from './straits.mjs'
import {buildOverseas} from './build-overseas.mjs'
import {buildCombat} from './build-combat.mjs'
import {buildCompanies} from './build-companies.mjs'

export function buildAdministration({widgets,latch,loc,eq,integer,num,flag,and,sgui,rx,act,acted,once,command,region,pick,load,mod}){
  const catalog=JSON.parse(fs.readFileSync(new URL('./domains.json',import.meta.url)))
  const size=model=>num('GetDataModelSize('+model+')')
  const pos='PdxGuiWidget.GetIndexInDataModel'
  const valid=a=>'IsValid('+a+')'
  const row=(key,fields,scopes)=>sgui(key,fields,scopes,'',false)
  const list=(op,model,body,guard='TimeKeeper.IsPaused')=>`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[DataModelFirst(${model},Select_int32(${and(command(op),guard)},'(int32)256','(int32)0'))]"
    item = { widget = { size = { 1 1 }
      ${body}
    } }
  }`
  buildPlays({widgets,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted,pick,integer})
  buildTransfer({widgets,load,mod,rx,eq,and,once,flag,num,row,sgui,list,latch,integer})
  buildNation({widgets,rx,sgui,list,once,eq,flag,num,and,loc})
  buildPeople({widgets,rx,sgui,list,once,eq,flag,num,and,loc,latch,command})
  buildStraits({widgets,list,rx,eq,and,flag,size,row,sgui,once})
  buildOverseas({widgets,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted})
  buildCombat({pick,integer,widgets,latch,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted})
  buildCompanies({widgets,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted,loc})
  const country=keys=>keys.map(k=>'THIS.GetCountry.'+k)
  const reform=sgui('free_reform',country(['GetRemainingDaysForFreeGovernmentReformRaw|0','GetGovernmentLegitimacy']),{},'has_free_government_reform = yes',false),
    reformActive=reform.replace('.Execute(','.IsValid(')
  for(const op of ['census','agitators','politics_scan','election'])widgets.push(rx(op,reformActive,reform))
  const elections='AccessPlayer.HasElections',e='AccessPlayer.GetElection.',parties=e+'GetParties'
  widgets.push(rx('election',null,sgui('election',[],{v_enabled:flag(elections)})),
    rx('election',elections,row('election_poll',["SCOPE.GetFlagName('poll_date')"],
      {poll_date:'MakeScopeFlag('+e+'GetDateFormatted)',v_eligible:num(e+'GetEligibleVoters'),v_rawTurnout:'MakeScopeValue('+e+'GetVoterTurnout)',
        v_campaign:flag(e+'IsInCampaignPeriod'),v_previous:flag(e+'HasPreviousElection'),v_count:size(parties)})),
    list('election',parties,rx('election',elections,row('poll_party',["SCOPE.GetFlagName('title')"],{
      title:'MakeScopeFlag(Party.GetNameNoFormatting)',v_pos:num(pos),v_rawShare:'MakeScopeValue(Party.GetCurrentPollVotingPowerShare)',
      v_voters:num('Party.GetCurrentPollNumVoters')})),and('TimeKeeper.IsPaused',elections)))
  const lobbies='AccessPlayer.GetPoliticalLobbies'
  widgets.push(rx('lobbies',null,sgui('lobbies',[],{v_count:size(lobbies)})),
    list('lobbies',lobbies,rx('lobbies',null,row('lobby',["SCOPE.GetFlagName('title')","SCOPE.GetFlagName('category')","SCOPE.sCountry('target').GetTagName"],{
      title:'MakeScopeFlag(PoliticalLobby.GetNameNoFormatting)',category:'MakeScopeFlag(PoliticalLobby.GetType.GetCategory)',
      target:'PoliticalLobby.GetTargetCountry.MakeScope',v_pos:num(pos),v_score:num('PoliticalLobby.GetAppeasement'),v_members:size('PoliticalLobby.GetMembers')}))))
  const journals='AccessPlayer.AccessActiveJournalEntries',buttons='JournalEntry.GetScriptedButtons'
  const petition="EqualTo_string(JournalEntry.GetName,Localize('je_government_petition'))"
  const discard="EqualTo_string(ScriptedButton.GetName,Localize('je_government_petition_go_away_button'))"
  const click='ScriptedButton.ExecuteEffect'
  const flagStr=expr=>"MakeScopeFlag(Concatenate('vleBegin',Concatenate("+expr+",'vleEnd')))"
  const token="["+loc('token')+"]"
  const jeSlot="Add_int32("+pos+","+integer(1)+")"
  const byName=eq('JournalEntry.GetName','chosen')
  const bySlot='EqualTo_int32('+jeSlot+','+pick('index',32)+')'
  const jeTarget="Or("+byName+",And(EqualTo_string("+loc('chosen')+",'__none__'),"+bySlot+"))"
  const jeLine=(prefix,vars)=>'debug_log = "'+prefix+';'+token+';[THIS.GetCountry.GetTagName];[SCOPE.GetValue(\'v_pos\')|0];'+vars.map(v=>"[SCOPE.GetFlagName('"+v+"')];"+token+';').join('')+'END"'
  const btnLine='debug_log = "VLEB;'+token+';[THIS.GetCountry.GetTagName];[SCOPE.GetValue(\'v_btn\')|0];'+['vle_bname','vle_bpos','vle_beff'].map(v=>"[SCOPE.GetFlagName('"+v+"')];"+token+';').join('')+'END"'
  widgets.push(
    rx('journal_live',null,sgui('journal_live',[],{v_count:size(journals)})),
    list('journal_live',journals,[
      rx('journal_live',null,sgui('je_row',[],{
        v_pos:num(pos),v_rawPct:'MakeScopeValue(JournalEntry.GetGoalProgressPercent)',
        v_timeout:flag('JournalEntry.CanTimeOut'),v_progressing:flag('JournalEntry.IsProgressing'),v_buttons:size(buttons),v_matched:flag(jeTarget)
      },'',false)),
      rx('journal_live',null,sgui('je_text',[],{
        v_pos:num(pos),vle_name:flagStr('JournalEntry.GetName'),vle_time:flagStr('JournalEntry.GetTimeoutTooltip'),vle_status:flagStr('JournalEntry.GetStatusDesc')
      },'',false,jeLine('VLEJ',['vle_name','vle_time','vle_status']))),
      rx('journal_live',null,sgui('je_goal',[],{
        v_pos:num(pos),vle_goal:flagStr('JournalEntry.GetGoalDesc'),vle_prog:flagStr('JournalEntry.GetProgressDesc')
      },'',false,jeLine('VLEJ2',['vle_goal','vle_prog']))),
      rx('journal_live',jeTarget,sgui('je_tip',[],{
        v_pos:num(pos),vle_tip:flagStr('JournalEntry.GetTooltip')
      },'',false,jeLine('VLEJD',['vle_tip']))),
      list('journal_live',buttons,[
        rx('journal_live',null,sgui('je_btn',[],{
          v_btn:num(pos),v_selected:flag('ScriptedButton.IsSelected'),v_valid:flag(valid(click))
        },'',false)),
        rx('journal_live',null,sgui('je_btxt',[],{
          v_btn:num(pos),vle_bname:flagStr('ScriptedButton.GetName'),vle_bpos:flagStr('ScriptedButton.GetPossibleDesc'),vle_beff:flagStr('ScriptedButton.GetEffectDesc')
        },'',false,btnLine))
      ].join('\n'),jeTarget)
    ].join('\n')),
    list('journal_click',journals,
      list('journal_click',buttons,once('journal_click',click,
        and(byName,eq('ScriptedButton.GetName','kind'),'EqualTo_int32('+jeSlot+','+pick('count',16)+')')),and(byName,bySlot)))
  )
  widgets.push(list('petition_buttons',journals,[
    rx('petition_buttons',petition,sgui('petition_buttons',[],{v_count:size(buttons)})),
    list('petition_buttons',buttons,rx('petition_buttons',petition,row('petition_button',[],{
      v_discard:flag(discard),v_valid:flag(valid(click))})),petition)
  ].join('\n')),list('petition_withdraw',journals,
    list('petition_withdraw',buttons,once('petition_withdraw',click,and(petition,discard)),petition)))
  // Match the native label in the current data context. Neither type needs
  // to support MakeScope. The command rechecks the label instead of a slot.
  const identify=(domain,name)=>num(Object.keys(catalog[domain]).sort().reduceRight((next,key,i)=>
    "Select_int32(EqualTo_string("+name+",Localize('"+key+"')),"+integer(i+1)+","+next+")",integer(0)))
  const states='AccessPlayer.AccessStates'
  const active='State.AccessDecrees',available='State.GetPotentialDecrees'
  const decreeName='Decree.GetType.GetNameNoFormatting',typeName='DecreeType.GetNameNoFormatting'
  const remove='Decree.GetRemoveCommand',issue='DecreeType.GetSetCommand(State.Self)'
  const own='ObjectsEqual(Decree.GetCountry.Self,GetPlayer.Self)'
  widgets.push(list('decrees',states,[
    rx('decrees',region,sgui('decrees',["SCOPE.sState('region').GetNameNoFormatting","THIS.GetCountry.GetPowerDelta('authority')|5"],
      {region:'State.MakeScope',v_active:size(active),v_available:size(available)})),
    list('decrees',active,rx('decrees',region,row('active_decree',[],{
      v_key:identify('decree',decreeName),v_valid:flag(and(own,valid(remove)))})),region),
    list('decrees',available,rx('decrees',region,row('possible_decree',[],{
      v_key:identify('decree',typeName),v_valid:flag(valid(issue))})),region)
  ].join('\n')))
  for(const [op,model,name,action] of [['decree_on',available,typeName,issue],['decree_off',active,decreeName,remove]]){
    widgets.push(list(op,states,list(op,model,once(op,action,and(region,eq(name,'kind'),action===remove?own:null)),region)))
  }
  const institutions='AccessPlayer.AccessInstitutions',levels='Institution.AccessInvestmentLevels'
  const institution='Institution.GetNameNoFormatting',matchInstitution=eq(institution,'kind')
  const investment='InstitutionInvestmentLevel.',chosen=investment+'GetLevel'
  const change='Institution.StartChangingLevelTo('+chosen+')',cancel='Institution.StopSizeChange'
  const eligible=and('LessThanOrEqualTo_int32('+chosen+',Institution.GetMaxLevel)',
    'Not(EqualTo_int32('+chosen+',Institution.GetInvestmentLevel))','Not('+investment+'IsTargetLevel)')
  widgets.push(rx('institutions',null,sgui('institutions',country(["GetPowerDelta('bureaucracy')|5",
    'GetInstitutionInvestment|5','GetInstitutionInvestmentBureaucracyFactor|5','GetInstitutionInvestmentBureaucracyCost|5']),{v_count:size(institutions)})),
    list('institutions',institutions,[
      rx('institutions',null,row('institution',[],{
        v_key:identify('institution',institution),v_level:num('Institution.GetInvestmentLevel'),v_max:num('Institution.GetMaxLevel'),
        v_cancel:flag(valid(cancel)),v_count:size(levels)})),
      list('institutions',levels,rx('institutions',null,row('investment',[],{
        v_key:identify('institution',institution),v_level:num(chosen),v_target:flag(investment+'IsTargetLevel'),
        v_valid:flag(and(eligible,valid(change)))})))
    ].join('\n')),
    list('institution_stop',institutions,once('institution_stop',cancel,matchInstitution)),
    list('institution_set',institutions,list('institution_set',levels,
      once('institution_set',change,and(matchInstitution,eligible,'EqualTo_int32('+chosen+','+pick('index',10)+')')),matchInstitution)))
  widgets.push(rx('work',null,sgui('work',[],{v_paused:flag('GetPlayer.IsConstructionPaused')})),
    act('work_pause','GetPlayer.PauseConstruction','Not(GetPlayer.IsConstructionPaused)'),
    act('work_resume','GetPlayer.ResumeConstruction','GetPlayer.IsConstructionPaused'))

  // No localised name matching: only queued keys produce rows.
  widgets.push(rx('researchQueue',null,sgui('researchQueue',country(['GetWeeklyInnovation']),{
    v_top:size('AccessPlayer.GetResearchQueueTop'),v_bottom:size('AccessPlayer.GetResearchQueueBottom')})))
  for(const id of Object.keys(catalog.tech)){
    const tech="GetTechnology('"+id+"')."
    const active=tech+'IsResearching(GetPlayer.Self)'
    const queued=tech+'IsInResearchQueue(GetPlayer.Self)'
    widgets.push(rx('researchQueue','Or('+active+','+queued+')',
      row('rq_'+id,['GetProgress','GetCost'].map(k=>tech+k+'(THIS.GetCountry.Self)'),{
        v_order:num(tech+'GetResearchQueuePosition(GetPlayer.Self)'),v_active:flag(active)})))
  }
  const movements='AccessPlayer.AccessPoliticalMovements',movement="SCOPE.sPoliticalMovement('movement')."
  const identity={movement:'PoliticalMovement.MakeScope'}
  const laws=['Success','Stall'].map(k=>'PoliticalMovement.GetAffectedLaws'+k)
  widgets.push(rx('movements',null,sgui('movements',[],{v_count:size(movements)})),
    list('movements',movements,[
      rx('movements',null,row('movement',[movement+'GetNameNoFormatting'],{...identity,
        v_rawSupport:'MakeScopeValue(PoliticalMovement.GetSupport)',v_rawRadicalism:'MakeScopeValue(PoliticalMovement.GetRadicalism)',
        v_for:size(laws[0]),v_against:size(laws[1])})),
      ...laws.map((model,i)=>list('movements',model,rx('movements',null,row(i?'opposes':'backs',
        [movement+'GetNameNoFormatting',"SCOPE.sLaw('bill').GetName"],{...identity,bill:'Law.MakeScope'}))))
    ].join('\n')))

  const panel='gui/politics_panel_reform_government.gui',source=load(panel)
  if(source){
    const anchor='datacontext = "[PoliticsPanel.AccessReformGovernment]"'
    if(source.split(anchor).length!==2)throw Error('未找到唯一内阁面板')
    const open="GetVariableSystem.Exists('reform_government')"
    const toggle="GetVariableSystem.Toggle('reform_government')"
    const confirm='ReformGovernment.Confirm',changed='ReformGovernment.HasMadeAnyChanges'
    const legit='ReformGovernment.GetPredictedLegitimacy',ruler='ReformGovernment.WouldGetNewRuler'
    const allowed=and(open,changed,valid(confirm),'Not('+ruler+')',"Not(LessThan_int32("+legit+",'(int32)25'))")
    widgets.push(rx('cabinet_open',null,"InformationPanelBar.OpenPanelTab('politics','interest_groups')",acted))
    const panelStates=[
      rx('cabinet_start','Not('+open+')','ReformGovernment.Reset',toggle),
      rx('cabinet_start',null,sgui('editing',['THIS.GetCountry.GetTagName'])),
      rx('cabinet_reset',open,'ReformGovernment.Reset',acted),
      rx('cabinet_confirm',allowed,'Execute('+confirm+')',acted)]
    const counts={}
    for(const part of ['Potential','Staged']){
      const add=part==='Potential',name=add?'add':'remove'
      for(const party of [false,true]){
        const op='cabinet_'+name+(party?'Party':'')
        const model='ReformGovernment.Get'+(party?'All'+part+'Parties':'Independent'+part+'InterestGroups')
        const type=party?'Party':'InterestGroup'
        const action='ReformGovernment.'+(add?'Stage':'Unstage')+type+'('+type+'.AccessSelf)'
        const eligible=!add?'TimeKeeper.IsPaused':party?'Party.CanJoinGovernment':and('Not(InterestGroup.IsInsurrectionary)','Not(InterestGroup.IsMarginal)')
        counts['v_'+op]=size(model)
        const selected=party?and('EqualTo_int32(Add_int32('+pos+','+integer(1)+'),'+pick('index',16)+')',
          eq('Party.GetNameNoFormatting','chosen')):eq('InterestGroup.GetNameNoFormatting','chosen')
        panelStates.push(list('cabinet',model,rx('cabinet',open,row(op,
          party?["SCOPE.GetFlagName('party_name')"]:["SCOPE.gsInterestGroup('bloc').GetNameNoFormatting"],{
            ...party?{party_name:'MakeScopeFlag(Party.GetNameNoFormatting)'}:{bloc:'InterestGroup.MakeScope'},v_pos:num(pos),v_ok:flag(eligible)}))))
        panelStates.push(list(op,model,rx(op,and(open,selected,eligible),acted,action)))
      }
    }
    panelStates.push(rx('cabinet',open,sgui('cabinet',[],{v_legit:num(legit),v_changed:flag(changed),v_ruler:flag(ruler),v_ok:flag(allowed),...counts})))
    panelStates.push(rx('cabinet',and(open,reformActive),reform))
    mod(panel,source.replace(anchor,()=>anchor+'\n'+panelStates.join('\n')))
  }

  const army='AccessPlayer.GetMilitaryFormationsArmy',fleet='AccessPlayer.GetMilitaryFormationsFleet'
  const F='MilitaryFormation.',formation="SCOPE.sMilitaryFormation('formation')."
  const selected=eq(F+'GetNameNoFormatting','chosen')
  const group=F+'GetEligibleGroups',unit=F+'GetSelectedUnitTypeForGroup(CombatUnitGroup.Self)'
  const canRecruit=and(unit+'.IsValid',F+'CanRecruitRegularUnit('+unit+')')
  const canConscript=and(unit+'.IsValid',F+'CanRecruitConscriptUnit('+unit+')')
  const roster='formation_status',disband=F+'Disband',replace=F+'ToggleReplaceLostShips'
  widgets.push(rx(roster,null,sgui(roster,['TimeKeeper.GetCurrentDate.GetString'],{v_armies:size(army),v_fleets:size(fleet)})))
  for(const [type,model] of [['army',army],['fleet',fleet]]){
    const selected=and(eq(F+'GetIDString','chosen'),eq(F+'GetNameNoFormatting','region'),eq("'"+type+"'",'kind'))
    widgets.push(list(roster,model,rx(roster,null,row('roster_'+type,["SCOPE.GetFlagName('identity')",formation+'GetNameNoFormatting',
      formation+'GetCurrentManpower',formation+'GetMaxManpower'],{identity:'MakeScopeFlag('+F+'GetIDString)',formation:F+'MakeScope',
      v_disband:flag(valid(disband)),...type==='fleet'?{v_ships:num(F+'GetNumShips'),v_replace:flag(F+'ReplacesLostShips'),v_toggle:flag(valid(replace))}:{}}))),
      list('formation_disband',model,once('formation_disband',disband,selected)))
    if(type==='fleet')for(const state of ['on','off']){
      const cmd='replace_ships_'+state
      widgets.push(list(cmd,model,once(cmd,replace,and(selected,state==='on'?'Not(MilitaryFormation.ReplacesLostShips)':'MilitaryFormation.ReplacesLostShips'))))
    }
  }
  const unitScope={formation:F+'MakeScope'}
  widgets.push(rx('formations',null,sgui('formations',[],{v_army:size(army),v_fleet:size(fleet)})))
  for(const [key,model] of [['army',army],['fleet',fleet]]){
    const info=row(key,['GetNameNoFormatting','GetCurrentManpower','GetMaxManpower',...(key==='fleet'?['GetNumShips']:[])].map(k=>formation+k),
      {...unitScope,v_active:flag(F+'IsMobilized'),v_pending:flag(F+'IsMobilizing'),v_groups:size(group)})
    // A locked group may have no selected unit. Keep its position and its
    // count independent of the optional recruitment check.
    const part=(suffix,scopes={},guard=null)=>rx('formations',guard,
      row(key+'_'+suffix,[formation+'GetNameNoFormatting'],{...unitScope,v_pos:num(pos),...scopes}))
    const extra=key==='army'?[
      part('conscript',{v_expected:num(F+'GetNumExpectedConscriptsUnitsInGroup(CombatUnitGroup.Self)'),v_can:flag(canConscript)}),
      rx('formations',unit+'.IsValid',row('army_unit',[formation+'GetNameNoFormatting',"SCOPE.GetFlagName('group_name')","SCOPE.GetFlagName('unit_name')"],
        {...unitScope,group_name:'MakeScopeFlag(CombatUnitGroup.GetName)',unit_name:'MakeScopeFlag('+unit+'.GetNameNoFormatting)',v_pos:num(pos),v_upgrade:flag(valid(F+'GetUpgradeUnitGroupCommand(CombatUnitGroup.Self)'))}))
    ]:[]
    const details=list('formations',group,[
      part('group'),
      part('count',{v_total:num(F+'GetNumTotalCombatUnitsInGroup(CombatUnitGroup.Self)')}),
      part('eligible',{},canRecruit),
      ...extra
    ].join('\n'))
    const cap=key==='army'?'\n'+rx('formations',null,row('army_conscript_cap',[formation+'GetNameNoFormatting'],{...unitScope,v_max:num(F+'GetMaxConscripts')})):''
    widgets.push(list('formations',model,rx('formations',null,info)+cap+'\n'+details))
  }
  for(const method of ['Mobilize','Demobilize']){
    const op=method.toLowerCase()
    widgets.push(list(op,army,act(op,F+method,selected)))
  }
  const recruit="State.GetBuilding('building_barrack').QueueMilitaryConstruction(MilitaryFormation.Self,"+unit+')'
  const conscript="State.GetBuilding('building_conscription_center').QueueMilitaryConstruction(MilitaryFormation.Self,"+unit+')'
  const selectedGroup='EqualTo_int32(Add_int32('+pos+','+integer(1)+'),'+pick('index',8)+')'
  widgets.push(
    list('recruit','AccessPlayer.AccessStates',list('recruit',army,
      list('recruit',group,once('recruit',recruit,and(region,selected,selectedGroup,canRecruit)),selected),region)),
    list('recruit_conscript','AccessPlayer.AccessStates',list('recruit_conscript',army,
      list('recruit_conscript',group,once('recruit_conscript',conscript,and(region,selected,selectedGroup,canConscript)),selected),region)),
    list('upgrade_unit',army,
      list('upgrade_unit',group,once('upgrade_unit',F+'GetUpgradeUnitGroupCommand(CombatUnitGroup.Self)',and(selected,selectedGroup)),selected))
  )
  const supply=['VeryLow','Low','Medium','High','VeryHigh'].map(k=>'GetPlayer.SetSupplyShipConstructionLevel'+k)
  supply.forEach((a,i)=>widgets.push(act('supply'+(i+1),a)))
  const level=supply.reduceRight((x,a,i)=>'Select_int32(Not(IsValid('+a+')),'+integer(i+1)+','+x+')',integer(0))
  widgets.push(rx('navy',null,sgui('navy',country(['GetCurrentSailors','GetAvailableSailors','GetNeededSailors',
    'GetNeededSailorsForShipConstruction','GetSailorBalanceWithShipConstruction','GetMilitaryShipConstructionGoodsExpenses',
    'GetSupplyShipConstructionGoodsExpenses','GetNumAvailableSupplyShips']),{
    v_deficit:flag('GetPlayer.HasSailorDeficitWithShipConstruction'),v_level:num(level)})))
  const ships='AccessPlayer.GetShipList.GetShipConstructions',templates='AccessPlayer.GetShipList.GetShipTemplates'
  const templateMatch=eq('ShipTemplate.GetNameNoFormatting','kind')
  const queue='ShipTemplate.QueueConstruction',forFleet=queue+'ForFleet(MilitaryFormation.Self)'
  widgets.push(rx('shipQueue',null,sgui('shipQueue',[],{v_count:size(ships)})),
    list('shipQueue',ships,rx('shipQueue',null,row('ship',[],{v_index:num('ShipConstruction.GetPlaceInQueue'),
      v_active:flag('ShipConstruction.IsInProgress'),v_match:flag(eq('ShipConstruction.GetShipTemplate.GetNameNoFormatting','kind'))}))),
    rx('templates',null,sgui('templates',[],{v_count:size(templates)})),
    list('templates',templates,rx('templates',templateMatch,row('template',[],{v_pos:num(pos),v_ok:flag(valid(queue))}))),
    list('ship',templates,once('ship',queue,and(templateMatch,'Not(GetPlayer.HasSailorDeficitWithShipConstruction)'))),
    list('ship_fleet',fleet,list('ship_fleet',templates,once('ship_fleet',forFleet,and(selected,templateMatch,'Not(GetPlayer.HasSailorDeficitWithShipConstruction)')),selected)))
}
