// Keep the transfer popup and the HUD separate. Only Confirm changes the roster.
export function buildTransfer({widgets,load,mod,rx,eq,and,once,flag,num,row,sgui,list,latch,integer}){
  const file='gui/transfer_formation.gui',source=load(file),anchor='name = "transfer_formation_popup"'
  if(source.split(anchor).length!==2)throw Error('无法定位调兵窗口')
  const P='TransferFormationPopup.',F='MilitaryFormation.',L=P+'GetLeftStagedFormation.',R=P+'GetRightStagedFormation.'
  const free=latch.replace('.Execute(','.IsValid(')
  const pulse=(op,guard,action)=>rx(op,and(guard,free),latch,action)
  const text=x=>'MakeScopeFlag('+x+')',field=x=>"SCOPE.GetFlagName('"+x+"')"
  const state='transfer_status',contents=[]
  widgets.push(rx(state,null,sgui('transfer_ready',['TimeKeeper.GetCurrentDate.GetString'])))
  // Query national ownership independently of the two staged formation counts.
  const fleetList='AccessPlayer.GetShipList.GetShips',assigned='Ship.GetFleet.IsValid'
  const shipFields={ship:text('Ship.GetNameNoFormatting'),v_pos:num('PdxGuiWidget.GetIndexInDataModel')}
  widgets.push(rx('transfer_audit',null,sgui('audit_size',[],{v_size:num('GetDataModelSize('+fleetList+')')})),
    list('transfer_audit',fleetList,[
      rx('transfer_audit',assigned,row('audit_ship',[field('ship'),field('fleet_id')],
        {...shipFields,fleet_id:text('Ship.GetFleet.GetIDString')})),
      rx('transfer_audit','Not('+assigned+')',row('audit_unassigned',[field('ship')],shipFields))
    ].join('\n')))
  const from=and(P+'HasLeftFormation',eq(L+'GetMilitaryFormation.GetIDString','chosen'))
  const to='Or('+and('Not('+P+'HasRightFormation)',eq("'new'",'peer'))+','+
    and(P+'HasRightFormation',eq(R+'GetMilitaryFormation.GetIDString','peer'))+')'
  const focus=and(from,to),confirm=P+'Confirm'
  const dirty=P+'CanReset',clear=and('Not('+P+'HasAnyUnitSelectedLeft)','Not('+P+'HasAnyUnitSelectedRight)')
  contents.push(rx(state,null,row('transfer_panel',[],{
    v_army:flag(P+'HasArmyContext'),v_fleet:flag(P+'HasFleetContext'),v_left:flag(P+'HasLeftFormation'),
    v_right:flag(P+'HasRightFormation'),v_dirty:flag(dirty),v_accept:flag('IsValid('+confirm+')'),
    v_prompt:flag('ShouldAskConfirmation('+confirm+')'),v_selected:flag(P+'HasAnyUnitSelectedLeft'),v_other:flag(P+'HasAnyUnitSelectedRight')})))
  for(const [side,ref] of [['Left',L],['Right',R]]){
    contents.push(rx(state,P+'Has'+side+'Formation',row('transfer_'+side,[field('identity'),field('title')],{
      identity:text(ref+'GetMilitaryFormation.GetIDString'),title:text(ref+'GetMilitaryFormation.GetNameNoFormatting')})))
    // Use the same StagedFormation context as the native left/right columns.
    const part=[rx(state,null,row('transfer_size_'+side,[],{
      v_army:num('StagedFormation.GetNumCombatUnitsIfTransferred'),v_navy:num('StagedFormation.GetNumShipsIfTransferred')}))]
    if(side==='Left')for(const naval of [false,true]){
      const category=naval?'Fleet':'Army',active=P+'Has'+category+'Context'
      const group=naval?'StagedShipsWithType.':'StagedUnitsWithType.'
      const model='StagedFormation.'+(naval?'GetShipTypes':'GetUnitTypes')
      const units=group+(naval?'GetShips':'GetStagedCombatUnits')
      const type=group+(naval?'GetShipType':'GetUnitType')+'.GetNameNoFormatting'
      const selected=group+(naval?'IsShipSelected(Ship.Self)':'IsUnitSelected(CombatUnit.Self)')
      const toggle=group+(naval?'ToggleShipSelected(Ship.Self)':'ToggleUnitSelected(CombatUnit.Self)')
      const position='PdxGuiWidget.GetIndexInDataModel'
      const read=row('transfer_unit_'+category,[field('type'),...(naval?[field('ship')]:[])],{
        type:text(type),...naval?{ship:text('Ship.GetNameNoFormatting')}:{v_conscript:flag('CombatUnit.IsConscript')},
        v_pos:num(position),v_selected:flag(selected)})
      const header=row('transfer_group_'+category,[field('type')],{type:text(type),v_size:num('GetDataModelSize('+units+')')})
      part.push(rx('transfer_units',and(active,focus),row('transfer_groups_'+category,[],{v_size:num('GetDataModelSize('+model+')')})),
        list('transfer_units',model,rx('transfer_units',active,header)+'\n'+list('transfer_units',units,rx('transfer_units',active,read)),active))
      if(naval)part.push(list('transfer_ship',model,pulse('transfer_ship',and(active,focus,eq(type,'kind'),
        'GreaterThanZero(StagedShipsWithType.GetNumShipsSelected)'),
        [P+'MoveShips(StagedShipsWithType.AccessSelf)',
          "GetVariableSystem.SetIf('transfer_formation_new_formation','true',Not(TransferFormationPopup.HasRightFormation))",
          "GetVariableSystem.SetIf(Concatenate(TransferFormationPopup.GetRightStagedFormation.GetIDString,'_new_formation'),'true',Not(TransferFormationPopup.HasRightFormation))"]),active))
      const match=and(active,focus,clear,eq(type,'kind'),eq('ToString_int32('+position+')','index'),
        naval?eq('Ship.GetNameNoFormatting','region'):eq("Select_CString(CombatUnit.IsConscript,'conscript','regular')",'region'))
      part.push(list('transfer_pick',model,list('transfer_pick',units,pulse('transfer_pick',match,toggle)),active))
    }
    contents.push('widget = { size = { 1 1 } datacontext = "['+ref.slice(0,-1)+']"\n'+part.join('\n')+'\n}')
  }
  for(const [type,suffix] of [['army','Army'],['fleet','Fleet']]){
    const model='AccessPlayer.GetMilitaryFormations'+suffix
    const eligible=and(eq("'"+type+"'",'kind'),'Not(MilitaryFormation.IsDefeated)')
    widgets.push(list('transfer_open',model,pulse('transfer_open',and(eligible,eq(F+'GetIDString','chosen')),
      'PopupManager.ShowTransferFormation(MilitaryFormation.AccessSelf)')))
    contents.push(list('transfer_target',model,pulse('transfer_target',and(from,eligible,P+'Has'+suffix+'Context',
      'Not('+dirty+')',eq(F+'GetIDString','peer'),'Not(TransferFormationPopup.IsFormationSelected(MilitaryFormation.AccessSelf))'),
      P+'SetSelectedRightFormation(MilitaryFormation.AccessSelf)')))
  }
  const counts=and(focus,dirty,clear,
    eq('ToString_int32('+L+'GetNumCombatUnitsIfTransferred)','label_0'),eq('ToString_int32('+L+'GetNumShipsIfTransferred)','label_1'),
    eq('ToString_int32('+R+'GetNumCombatUnitsIfTransferred)','label_2'),eq('ToString_int32('+R+'GetNumShipsIfTransferred)','label_3'))
  const prompt=and(P+'HasFleetContext',P+'HasRightFormation','EqualTo_int32('+L+'GetNumShipsIfTransferred,'+integer(0)+')',
    'ShouldAskConfirmation('+confirm+')')
  contents.push(rx('transfer_units',focus,sgui('transfer_units',[ 'THIS.GetCountry.GetTagName' ])),
    pulse('transfer_move',and(focus,P+'HasAnyUnitSelectedLeft','Not('+P+'HasAnyUnitSelectedRight)'),P+'MoveSelectedFromLeftToRight'),
    pulse('transfer_half',and(focus,clear),P+'MovePercentageRight('+integer(50)+')'),
    pulse('transfer_all',and(focus,clear,P+'HasRightFormation'),P+'MovePercentageRight('+integer(100)+')'),
    pulse('transfer_reset',and(focus,dirty),P+'Reset'),
    pulse('transfer_close',focus,'PopupManager.HideTransferFormation'),
    pulse('transfer_prompt',and(counts,prompt,'IsValid('+confirm+')'),'PopupManager.AskConfirmation('+confirm+')'),
    once('transfer_confirm',confirm,and(counts,'Not('+prompt+')')))
  mod(file,source.replace(anchor,()=>anchor+'\n'+contents.join('\n')))
}
