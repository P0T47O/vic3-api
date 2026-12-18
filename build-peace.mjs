export function buildPeace({widgets,panel,rx,sgui,make,focus,att,def,and,eq,once,list,num,size,flag,pick,integer}){
  const W='WarPanel.GetWar.',active=W+'HasActivePeaceDeal',draft='Not('+active+')'
  const cmd=k=>W+k+'(GetPlayer.Self)',ok=x=>'IsValid('+x+')'
  const accept=cmd('WouldAcceptActivePeaceDeal'),press='WarGoal.ToggleIsPressedInPotentialPeaceDeal(GetPlayer.Self)'
  const selected='WarGoal.IsPressedInShownPeaceDeal(GetPlayer)'
  const ops={
    peace_white:['SetWhitePeace',draft],
    peace_send:['ProposePeaceDeal',draft],
    peace_accept:['ToggleAcceptPeace',and(active,'Not('+accept+')')],
    peace_reject:['ToggleAcceptPeace',and(active,accept)],
    peace_surrender:['Capitulate',null]
  }
  widgets.push(rx('peace',null,sgui('peace_scan',['THIS.GetCountry.GetTagName'])))
  panel.push(rx('peace',focus,make('peace',{att,def},{
    v_active:flag(active),v_a:size('WarPanel.AccessAttackersWarGoals'),v_d:size('WarPanel.AccessDefendersWarGoals'),
    v_surrender:flag(ok(cmd('Capitulate')))})),
    rx('peace',and(focus,draft),sgui('peace_draft',[],{
      v_white:flag(W+'HasProposedWhitePeaceDeal(GetPlayer)'),v_canWhite:flag(ok(cmd('SetWhitePeace'))),
      v_canSend:flag(ok(cmd('ProposePeaceDeal'))),v_likely:flag(cmd('WouldProposedPeaceDealBeAccepted')),
      v_whiteLikely:flag(W+'WouldWhitePeaceDealBeAccepted')},'',false)),
    rx('peace',and(focus,active),make('peace_offer',{author:W+'GetCountryProposingPeace.GetTagName'},{
      v_white:flag(W+'HasActiveWhitePeaceDeal'),v_accept:flag(accept),v_can:flag(ok(cmd('ToggleAcceptPeace')))})))
  for(const [op,[method,guard]] of Object.entries(ops))panel.push(once(op,cmd(method),and(focus,guard)))
  const context='datacontext = "[WarGoalPanelPair.AccessWarGoal]"\n'
  const pos='PdxGuiWidget.GetIndexInDataModel'
  const slot='EqualTo_int32(Add_int32('+pos+','+integer(1)+'),'+pick('index',32)+')'
  for(const side of ['Attackers','Defenders']){
    const model='WarPanel.Access'+side+'WarGoals'
    panel.push(list('peace',model,context+rx('peace',focus,make('peace_'+side,{title:'WarGoal.GetNameNoFormatting'},{
      v_pos:num(pos),v_selected:flag(selected),v_enabled:flag(ok(press)),v_executed:flag('WarGoal.IsExecuted')})),focus),
      list('peace_goal',model,context+once('peace_goal',press,and(focus,draft,slot,eq("'"+side+"'",'group'),
        'Or(And('+eq("'on'",'chosen')+',Not('+selected+')),And('+eq("'off'",'chosen')+','+selected+'))')),focus))
  }
}
