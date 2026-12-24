import {buildTreaties} from './build-treaties.mjs'
import {buildLab} from './build-lab.mjs'
import {policy} from './build-policy.mjs'
import {census} from './build-census.mjs'
import {buildAdministration} from './build-administration.mjs'
import {buildDiplomacy} from './build-diplomacy.mjs'
import {tooltipWidget} from './event-tooltip.mjs'
export function extend(commands,widgets,load,mod,amendments=[],lab=null){
  const loc=k=>"Localize('vle_"+k+"')"
  const player='GuiScope.SetRoot(GetPlayer.MakeScope)'
  const safe="And(Not(GameHasMultiplePlayers),And(Not(IsPauseMenuShown),And(TimeKeeper.IsPaused,GetScriptedGui('vle_bel').IsValid("+player+".End))))"
  const and=(...xs)=>xs.filter(Boolean).reduceRight((a,b)=>'And('+b+','+a+')')
  const command=k=>"EqualTo_string("+loc('command')+",'"+k+"')"
  const signal=k=>['budget','bill'].includes(k)?'Or('+command(k)+','+command('overview')+')':command(k)
  const integer=i=>"'(int32)"+i+"'"
  const num=v=>'MakeScopeValue(IntToFixedPoint('+v+'))'
  const flag=v=>num("Select_int32("+v+",'(int32)1','(int32)0')")
  const eq=(x,k)=>'EqualTo_string('+x+','+loc(k)+')'
  const receivers=new Set()
  const sgui=(name,fields=[],scopes={},valid='',flush=true,before='',after='')=>{
    if(receivers.has(name))throw Error('重复的游戏脚本名 vle_ops_'+name)
    receivers.add(name)
    const keys=Object.keys(scopes)
    const text=[...fields,...keys.filter(k=>k.startsWith('v_')).map(k=>"SCOPE.GetValue('"+k+"')|"+(k.startsWith('v_raw')?5:['v_in','v_out','v_volume','v_gain'].includes(k)?2:0))].map(x=>'['+x+']').join(';')
    commands.push(`vle_ops_${name} = {
  scope = country
  ${keys.length?'saved_scopes = { '+keys.join(' ')+' }':''}
  is_valid = { is_player = yes ${valid} }
  effect = {
    ${before}
    debug_log = "VLE5;[Localize('vle_token')];${name};[THIS.GetCountry.GetTagName];${text};!"
    ${flush?'vle_flush = yes':''}${after?'\n    '+after:''}
  }
}`)
    return "GetScriptedGui('vle_ops_"+name+"').Execute("+player+keys.map(k=>".AddScope('"+k+"',"+scopes[k]+")").join('')+".End)"
  }
  const acted=sgui('acted',['THIS.GetCountry.GetNumGovernmentConstructionsInQueue'])
  let serial=0
  const rx=(op,cond,action,last)=>`state = {
    name = vle_ops_${op}_${serial++}
    trigger_when = "[${and(signal(op),safe,op==='idle'?null:eq('GetPlayer.GetTagName','actor'),cond)}]"
    on_start = "[${action}]"
    ${last?[].concat(last).map(call=>'on_finish = "['+call+']"').join('\n    '):''}
  }`
  buildLab(lab,{widgets,sgui,rx,eq,flag,and})
  const act=(op,action,cond)=>rx(op,and('IsValid('+action+')',cond),'Execute('+action+')',acted)
  // When a list mutates, the next identical item can take the selected slot.
  // Consume this pulse before dispatch. Only the idle transition releases it.
  const latch=sgui('once',['THIS.GetCountry.GetTagName'],{},'NOT = { has_variable = vle_spent }',true,'set_variable = { name = vle_spent days = 1 }')
  const once=(op,action,cond)=>rx(op,and(cond,'IsValid('+action+')',latch.replace('.Execute(','.IsValid(')),latch,'Execute('+action+')')
  // Start time only after the command file is back at idle.
  const margin=[1,2,3,4,5,6,7].reduceRight((tail,n)=>"Select_int32("+eq("'"+n+"'","count")+","+integer(n)+","+tail+")",integer(7))
  widgets.push(rx('prepare_hold','TimeKeeper.CanTogglePause',sgui('prepare_hold',[],{v_margin:num(margin)},'',true,`
    if = { limit = { has_variable = vle_generation } change_variable = { name = vle_generation add = 1 } }
    else = { set_variable = { name = vle_generation value = 1 } }
    set_variable = { name = vle_margin value = scope:v_margin days = 35 }
  `)))
  for(const batch of [false,true])commands.push(`vle_ops_arm_${batch?'batch':'clock'} = {
    scope = country
    is_valid = { is_player = yes has_variable = vle_turn_pending NOT = { has_variable = vle_clock } }
    effect = {
      ${batch?'set_variable = { name = vle_holding days = 35 }':'if = { limit = { has_variable = vle_holding } remove_variable = vle_holding }'}
      set_variable = { name = vle_clock days = 1 }
      debug_log = "VLE5;[Localize('vle_token')];armed;[THIS.GetCountry.GetTagName];1;!"
      vle_flush = yes
    }
  }`)
  commands.push(`vle_ops_launch = {
    scope = country
    is_valid = { is_player = yes has_variable = vle_clock has_variable = vle_turn_pending }
    effect = { remove_variable = vle_clock vle_ack = { OP = launched } }
  }`)
  const clock=(op,method)=>"GetScriptedGui('vle_ops_"+op+"')."+method+"("+player+".End)"
  const test="GetScriptedGui('vle_midtest')."
  widgets.push(rx('midtest',test+'IsValid('+player+'.End)',test+'Execute('+player+'.End)'))
  widgets.push(rx('run_batch',and('TimeKeeper.CanTogglePause',clock('arm_batch','IsValid')),clock('arm_batch','Execute')),
    rx('run_turn',and('TimeKeeper.CanTogglePause',clock('arm_clock','IsValid')),clock('arm_clock','Execute')),
    rx('idle',and('TimeKeeper.CanTogglePause',clock('launch','IsValid')),clock('launch','Execute'),'TimeKeeper.TogglePause'))
  // A hidden grid misses the idle transition. Keep the receiver mounted.
  const grid=(model,...states)=>{

    widgets.push(`dynamicgridbox = {
      size = { 1 1 }
      alpha = 0
      datamodel = "[DataModelFirst(${model}, Select_int32(TimeKeeper.IsPaused,'(int32)256','(int32)0'))]"
      item = { widget = { size = { 1 1 }
        ${states.join('\n')}
      } }
    }`)
  }
  const S="SCOPE.sState('region').",B="SCOPE.sBuilding('site')."
  const site='State.GetBuilding('+loc('kind')+')',build=site+'.QueueConstruction'
  const region=eq('State.GetNameNoFormatting','region')
  const toggle=site+'.ToggleSubsidies',funded=site+'.IsSubsidized'
  const ownedSite=and(region,eq(site+'.GetBuildingType.GetKey','kind'))
  const integrate='State.IncorporateState',sell=site+'.TogglePrivatization'
  const selling=site+'.CanBePrivatized',buy=site+".NationalizeBuildingLevels('(int32)1')"
  const eligible=and(ownedSite,'Not('+site+'.GetBuildingType.HasCountryMonopoly)')
  const owners=site+'.GetBuildingOwnerships'
  // Quotes belong to the visible selection. The popup does not expose a
  // unique state/building key, so it must never authorize a write.
  const popup='gui/popups.gui',popupSource=load(popup),popupHook='name = "nationalize_building_window"'
  if(popupSource.split(popupHook).length!==2)throw Error('未找到唯一国有化窗口')
  const windowScope='NationalizeBuildingWindow.'
  widgets.push(rx('nationalize_quote',null,sgui('quote_probe',['THIS.GetCountry.GetTagName'])))
  const quote=rx('nationalize_quote',null,sgui('nationalize_quote',['TimeKeeper.GetCurrentDate.GetString'],{
    v_levels:num(windowScope+'GetNumLevelsToNationalize'),v_pay:flag(windowScope+'WillGiveCompensation'),
    v_rawTotal:'MakeScopeValue('+windowScope+'GetCompensationTotal)',v_ok:flag(windowScope+'NationalizeBuildingGroupsIsValid')
  }))
  const quoteTexts=['GetDamagedRelationsListDesc','GetPopRadicalizationListDesc'].map((method,i)=>{
    const block="MakeScopeFlag(Concatenate('vleBegin',Concatenate("+windowScope+method+",'vleEnd')))"
    const log=`debug_log = "VLEQ;[Localize('vle_token')];[THIS.GetCountry.GetTagName];${i};[SCOPE.GetFlagName('quote_text')];[Localize('vle_token')];END"`
    return rx('nationalize_quote',null,sgui('quote_text_'+i,['THIS.GetCountry.GetTagName'],{quote_text:block},'',false,log))
  })
  const quoteRow=(model,body)=>`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[${windowScope+model}]"
    item = { widget = { size = { 1 1 }
      ${body}
    } }
  }`
  const typeKey='NationalizeBuildingTypeGroup.GetBuildingType.GetKey'
  const scopeMatch=and(eq(typeKey,'kind'),"EqualTo_int32(GetDataModelSize(NationalizeBuildingWindow.GetBuildingTypeGroups),'(int32)1')",latch.replace('.Execute(','.IsValid('))
  const typeRows=quoteRow('GetBuildingTypeGroups',[
    rx('nationalize_quote',null,sgui('quote_kind',["SCOPE.GetFlagName('building_key')"],{building_key:'MakeScopeFlag('+typeKey+')'},'',false)),
    rx('quote_all',and(scopeMatch,windowScope+'HasNationalizableGroup'),latch,windowScope+'SetNationalizeToAll'),
    rx('quote_close',scopeMatch,latch,'PopupManager.HideNationalizeBuildingWindow')
  ].join('\n'))
  const groupRows=quoteRow('GetBuildingGroups',rx('nationalize_quote',null,sgui('quote_group',
    ["SCOPE.GetFlagName('owner_name')"],{owner_name:'MakeScopeFlag(NationalizeBuildingGroup.GetName)',
      v_index:num('PdxGuiWidget.GetIndexInDataModel'),
      quote_detail:"MakeScopeFlag(Concatenate('vleBegin',Concatenate(NationalizeBuildingGroup.GetSelectedLevelsDesc,'vleEnd')))"
    },'',false,`debug_log = "VLEQ;[Localize('vle_token')];[THIS.GetCountry.GetTagName];group[SCOPE.GetValue('v_index')|0];[SCOPE.GetFlagName('quote_detail')];[Localize('vle_token')];END"`)))
  mod(popup,popupSource.replace(popupHook,()=>[popupHook,quote,...quoteTexts,typeRows,groupRows].join('\n')))
  // Localize only the static button label. The full tooltip assumes a
  // Building context which the hidden container does not provide.
  const description="MakeScopeFlag(Concatenate('vleBegin',Concatenate(Concatenate(Localize('BUILDING_NATIONALIZE'),GetDesc("+buy+")),'vleEnd')))"
  const token='['+loc('token')+']'
  const detail=`debug_log = "VLEO;${token};[THIS.GetCountry.GetTagName];[SCOPE.GetFlagName('description')];${token};END"`
  widgets.push(rx('incorporation',null,sgui('incorporation_total',[],{v_count:num('GetDataModelSize(AccessPlayer.AccessStates)')})))
  const holder='BuildingOwnership.'
  const ownerRows=['public','private'].map(type=>{
    const gov=type==='public'
    const country=holder+(gov?'GetOwnerCountry':'GetOwnerBuilding.GetState.GetOwner')
    return rx('ownership',and(ownedSite,gov?holder+'IsCountryOwned':'Not('+holder+'IsCountryOwned)'),
      sgui('owner_'+type,[S+'GetNameNoFormatting',B+'GetBuildingType.GetKey',"SCOPE.sCountry('holder').GetTagName"],
        {region:'State.MakeScope',site:site+'.MakeScope',holder:country+'.MakeScope',
          v_index:num('PdxGuiWidget.GetIndexInDataModel'),v_levels:num(holder+'GetLevel')},'',false))
  })
  grid('AccessPlayer.AccessStates',
    rx('incorporation',null,sgui('incorporation',[S+'GetNameNoFormatting',S+'GetBureaucracyCost|2',S+'GetIncorporationProgress|5'],
      {region:'State.MakeScope',v_done:flag('State.IsIncorporated'),v_busy:flag('State.IsIncorporating'),v_can:flag('IsValid('+integrate+')')},'',false)),
    rx('incorporation','State.IsIncorporating',sgui('incorporation_time',[S+'GetNameNoFormatting',S+'GetIncorporationTimeLeft'],{region:'State.MakeScope'},'',false)),
    once('incorporate',integrate,and(region,'State.IsUnincorporated','Not(State.IsIncorporating)')),
    rx('ownership',and(region,'Not('+eq(site+'.GetBuildingType.GetKey','kind')+')'),sgui('ownership_missing',[S+'GetNameNoFormatting'],{region:'State.MakeScope'})),
    rx('ownership',ownedSite,sgui('ownership',[S+'GetNameNoFormatting',B+'GetBuildingType.GetKey',B+'GetExpansionLevel','TimeKeeper.GetCurrentDate.GetString'],
      {region:'State.MakeScope',site:site+'.MakeScope',v_sale:flag(selling),v_toggle:flag(and(eligible,'IsValid('+sell+')')),
        v_buy:flag('IsValid('+buy+')'),v_count:num('GetDataModelSize('+owners+')')})),
    rx('ownership',and(ownedSite,'IsValid('+buy+')'),sgui('ownership_desc',['THIS.GetCountry.GetTagName'],{description},'',false,detail)),
    rx('quote_open',and(ownedSite,'IsValid('+buy+')',latch.replace('.Execute(','.IsValid(')),latch,
      'PopupManager.ShowNationalizeBuildingWindow('+site+'.Self)'),
    `dynamicgridbox = {
      size = { 1 1 }
      datamodel = "[DataModelFirst(${owners},Select_int32(${and(command('ownership'),ownedSite)},'(int32)256','(int32)0'))]"
      item = { widget = { size = { 1 1 }
        ${ownerRows.join('\n')}
      } }
    }`,
    once('privatize_on',sell,and(eligible,'Not('+selling+')')),
    once('privatize_off',sell,and(eligible,selling)),
    once('nationalize',buy,and(ownedSite,'Not('+selling+')')),
    rx('states',null,sgui('states',['GetNameNoFormatting','GetPopulationSize','GetNumJobseekers','GetNumUnemployedWorkingAdults','GetInfrastructureBalance','GetNumFreeArableLand','CalcTaxCapacity','CalcTaxCapacityUsage','CalcTaxCapacityBalance','GetTaxCollectionMult','GetUncollectedTaxAmount','GetTaxWasteAmount'].map(k=>S+k),{region:'State.MakeScope'},'',false)),
    rx('site',region,sgui('site',[S+'GetNameNoFormatting',B+'GetExpansionLevel',B+'GetNoOfEmployed',B+'GetEmployeeCap',B+'GetBalance'],{region:'State.MakeScope',site:site+'.MakeScope',v_can:flag('IsValid('+build+')'),v_shrink:flag('IsValid('+site+'.Downsize)')})),
    rx('subsidize',region,sgui('subsidize',[S+'GetNameNoFormatting',B+'GetBuildingType.GetKey',B+'GetExpansionLevel'],
      {region:'State.MakeScope',site:site+'.MakeScope',v_on:flag(funded),v_can:flag('IsValid('+toggle+')')})),
    once('subsidize_on',toggle,and(ownedSite,'Not('+funded+')')),
    once('subsidize_off',toggle,and(ownedSite,funded)),
    once('downsize',site+'.Downsize',region),
    act('expand',build,region))
  widgets.push(rx('states',null,sgui('states_total',[],{v_count:num('GetDataModelSize(AccessPlayer.AccessStates)')})))
  const Q='ConstructionQueueElement.', qSite=Q+'GetBuilding',qName=qSite+'.GetBuildingType.GetKey'
  const pick=(key,n)=>Array.from({length:n},(_,i)=>i+1).reduceRight((x,i)=>"Select_int32(EqualTo_string("+loc(key)+",'"+i+"'),"+integer(i)+","+x+")",integer(-1))
  const index=pick('index',16)
  widgets.push(rx('queue',null,sgui('total',['THIS.GetCountry.GetNumGovernmentConstructionsInQueue'])),
    rx('privateQueue',null,sgui('private_total',['THIS.GetCountry.GetNumPrivateConstructionsInQueue'])))
  const target=and(eq(Q+'GetState.GetNameNoFormatting','region'),eq(qName,'kind'),eq('ToString_int32('+Q+'GetQueueNumber)','index'))
  for(const [key,model] of [['queue','Government'],['privateQueue','Private']]){
    grid('AccessPlayer.Access'+model+'ConstructionQueue',
      rx(key,null,sgui(key,[S+'GetNameNoFormatting',B+'GetBuildingType.GetKey',B+'GetConstructionProgressPercentage|5'],{region:Q+'GetState.MakeScope',site:qSite+'.MakeScope',
        v_index:num(Q+'GetQueueNumber'),v_pos:num('PdxGuiWidget.GetIndexInDataModel'),v_work:flag(Q+'IsCurrentlyUnderConstruction')},'',false)),
      // Export the native ratio without a GUI float conversion. Keep the
      // per-building reading separate because it is shared by duplicates.
      rx(key,null,sgui(key+'_ratio',[],{v_pos:num('PdxGuiWidget.GetIndexInDataModel'),
        v_rawRatio:'MakeScopeValue('+Q+'CalcPercentComplete)'},'',false)),
      ...key==='queue'?['MoveToTop','MoveToBottom','CancelConstruction'].map((a,i)=>once(['top','bottom','drop'][i],Q+a,target)):[])
  }
  const T='GetTechnology('+loc('tech')+').', tech=k=>T+k+'(GetPlayer.Self)'
  const techActions=['Research','AddToQueueWithUnlocks','RemoveFromQueue'].map(tech)
  widgets.push(rx('technology',null,sgui('technology',["THIS.GetCountry.GetCurrentlyResearchedTechnology.GetName",tech('GetProgress').replace('GetPlayer.Self','THIS.GetCountry.Self'),tech('GetCost').replace('GetPlayer.Self','THIS.GetCountry.Self'),'THIS.GetCountry.GetWeeklyInnovation'],{
    v_done:flag(tech('HasResearchedTech')),v_current:flag(tech('IsResearching')),v_queued:flag(tech('IsInResearchQueue')),
    v_order:num(tech('GetResearchQueuePosition')),v_start:flag('IsValid('+techActions[0]+')'),v_add:flag('IsValid('+techActions[1]+')'),v_remove:flag('IsValid('+techActions[2]+')')
  })),...techActions.map((a,i)=>act(['research','enqueue','dequeue'][i],a)))
  const active='GetPlayer.GetActiveLawFromGroup('+loc('group')+')'
  const match=eq('Law.GetNameNoFormatting','chosen')
  const start='Law.StartEnacting'
  const busy='GetPlayer.GetLawBeingEnacted.IsValid'
  // Match internal keys on the exact law scope. Several concessions share a localized name.
  function readAmendments(op,key,law,guard){
    const checks=amendments.map(id=>{
      if(!/^amendment_\w+$/.test(id))throw Error('无效修正案键')
      return `if = { limit = { scope:checked_law = { has_amendment = amendment_type:${id} } } debug_log = "VLE5;[Localize('vle_token')];${key};[THIS.GetCountry.GetTagName];${id};!" }`
    })
    widgets.push(rx(op,guard,sgui(key+'_count',[],{checked_law:law+'.MakeScope',
      v_total:num('GetDataModelSize('+law+'.GetAllAmendments)')},'',true,checks.join('\n    '))).replace(/ +\n/g,'\n'))
  }
  widgets.push(rx('legislation',null,sgui('law_base',[active.replace('GetPlayer','THIS.GetCountry')+'.GetName'],{v_busy:flag(busy)})))
  grid('AccessPlayer.AccessActiveLawFromGroup('+loc('group')+').GetLawAlternatives',
    rx('legislation',match,sgui('legislation',[active.replace('GetPlayer','THIS.GetCountry')+'.GetName',"SCOPE.sLaw('bill').GetName"],{bill:'Law.MakeScope',v_active:flag('Law.IsActive'),v_busy:flag(busy),v_can:flag('IsValid('+start+')'),v_tech:flag('Law.HasNecessaryTech'),v_laws:flag('Law.HasNecessaryLaws'),v_visible:flag('Law.IsVisible')})),
    rx('legislation',match,sgui('support',[],{v_supported:flag('Law.IsSupported'),v_movement:flag('Law.HasAnyAgitatorOrMovementStance')})),
    act('enact',start,and(match,'Not('+busy+')')))
  widgets.push(rx('bill','Not('+busy+')',sgui('no_bill',['THIS.GetCountry.GetTagName'])))
  const bill='THIS.GetCountry.GetLawBeingEnacted.'
  widgets.push(rx('bill',busy,sgui('bill',['GetName','GetEnactmentPhase','GetEnactmentSetbackCount','GetCheckpointSuccessChance','GetCheckpointAdvanceChance','GetCheckpointDebateChance','GetCheckpointStallChance','GetCheckpointEndDateString'].map(k=>bill+k).concat('THIS.GetCountry.GetLawEnactmentProgress'))))
  widgets.push(act('withdraw','GetPlayer.GetLawBeingEnacted.StopEnacting',and(busy,eq('GetPlayer.GetLawBeingEnacted.GetNameNoFormatting','chosen'))))
  widgets.push(rx('overview',null,sgui('overview',['TimeKeeper.GetCurrentDate.GetString','THIS.GetCountry.GetNumGovernmentConstructionsInQueue','THIS.GetCountry.GetCurrentlyResearchedTechnology.GetName','THIS.GetCountry.GetCurrentlyResearchedTechnology.GetProgress(THIS.GetCountry.Self)'])))
  const levels=['VeryLow','Low','Medium','High','VeryHigh']
  const finance={}
  for(const [op,method] of Object.entries({tax:'SetTaxLevel',wage:'SetGovernmentWageLevel'})){
    const actions=levels.map(s=>'GetPlayer.'+method+s)
    actions.forEach((a,i)=>widgets.push(act(op+(i+1),a)))
    finance['v_'+op]=num(actions.reduceRight((x,a,i)=>'Select_int32(Not(IsValid('+a+')),'+integer(i+1)+','+x+')',integer(0)))
  }
  const riskLog="debug_log = \"VLERISK;[Localize('vle_token')];[THIS.GetCountry.GetTagName];vleBegin[THIS.GetCountry.GetDeclareBankruptcyDesc]vleEnd;[Localize('vle_token')];END\""
  widgets.push(rx('bankruptcy',null,sgui('bankruptcy',['THIS.GetCountry.GetPredictedBalanceFromBankruptcy|2',
    'THIS.GetCountry.GetRadicalizationFromBankruptcy|0'],{v_valid:flag('IsValid(GetPlayer.DeclareBankruptcy)'),
    v_recent:flag("GetPlayer.HasTimedModifier('declared_bankruptcy')")},'',true,riskLog)))
  widgets.push(rx('budget',null,sgui('budget',['PredictWeeklyIncome','GetWeeklyExpenses','PredictConsumptionTaxes','GetConstructionGoodsExpenses','PredictGovernmentWagesExpenses',"GetPowerIncome('bureaucracy')","GetPowerDelta('bureaucracy')",'GetGoldReserveRatio|5'].map(k=>'THIS.GetCountry.'+k),finance)))
  const taxes=sgui('law_tax',['PredictWeeklyIncome','GetWeeklyExpenses','GetPollTaxIncome','GetIncomeTaxIncome',
    'PredictDividendsTaxes','PredictConsumptionTaxes'].map(k=>'THIS.GetCountry.'+k+'|2').concat("THIS.GetCountry.GetActiveLawFromGroup('lawgroup_taxation').GetName"),{v_tax:finance.v_tax})
  widgets.push(rx('legislation',"EqualTo_string("+loc('group')+",'lawgroup_taxation')",taxes),
    rx('bill',busy,taxes))
  buildAdministration({widgets,latch,loc,eq,integer,num,flag,and,sgui,rx,act,acted,once,command,region,pick,load,mod})
  census({widgets,rx,sgui,flag,num,integer,and,command,region,loc,latch,eq})
  buildTreaties({pick,widgets,load,mod,sgui,rx,and,eq,num,flag,integer,command,loc,latch,once,safe})
  buildDiplomacy({widgets,rx,sgui,flag,num,integer,and,command,once,eq,pick,loc,load,mod})
  const pm=policy({commands,widgets,loc,eq,integer,num,flag,and,sgui,rx,act,once,acted,grid,region,pick})
  const menu='gui/switch_production_method_menu.gui'
  const source=load(menu)
  if(source){
    const anchor='type production_methods_right_click_menu_item = container {'
    if(source.split(anchor).length!==2)throw Error('未找到生产方式菜单锚点')
    mod(menu,source.replace(anchor,()=>anchor+'\n'+pm+'\n'))
  }
  const selected=sgui('selected',[loc('event_id')])
  const identity=eq('Event.GetKey','event_id')
  const label=eq('EventOption.GetText','chosen')
  const pos='PdxGuiWidget.GetIndexInDataModel',count='GetDataModelSize(EventWindow.GetOptions)'
  const option=Array.from({length:12},(_,i)=>i).reduceRight((x,i)=>'Select_int32('+eq('EventOption.GetText','label_'+i)+','+integer(i)+','+x+')',integer(-1))
  widgets.push(rx('options',null,sgui('poll',['THIS.GetCountry.GetTagName'])))
  sgui('window',['THIS.GetCountry.GetTagName'])
  widgets.push(rx('inbox',null,sgui('inbox',['THIS.GetCountry.GetTagName'],{v_pending:flag(clock('arm_clock','IsValid'))})))
  const choose=(command,guard)=>rx(command,and(identity,guard,'EventOption.IsEnabled',
    'EqualTo_int32(Add_int32('+pos+','+integer(1)+'),'+index+')','EqualTo_int32('+count+','+pick('count',12)+')'),selected,'EventOption.Select')
  const eventOps=[rx('options',identity,sgui('options',[],{v_pos:num(pos),v_enabled:flag('EventOption.IsEnabled'),
    v_match:num(option),v_count:num(count),v_default:flag('EventOption.IsDefaultOption'),v_highlight:flag('EventOption.IsHighlightedOption')})),
    tooltipWidget({sgui,rx,pos,count,num,identity,loc}),
    choose('select',label),choose('select_default','EventOption.IsDefaultOption'),choose('select_index','TimeKeeper.IsPaused')].join('\n')
  readAmendments('legislation','active_amendment',active,null)
  readAmendments('bill','bill_amendment','GetPlayer.GetLawBeingEnacted',busy)
  return eventOps
}
