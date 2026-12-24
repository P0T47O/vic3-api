// Only inspect the native commands and explicit proposal responses.
export function buildDiplomacy({widgets,rx,sgui,flag,num,and,integer,command,once,eq,pick,loc,load,mod}){
  const lord='GetPlayer.GetOverlord',self='GetPlayer.Self',other=lord+'.Self'
  const valid=x=>'IsValid('+x+')'
  const action=(id,a,b)=>"GetCountryDiplomaticAction('"+id+"',"+a+","+b+")"
  const play=(id,a,b)=>valid("GetDiplomaticPlayType('dp_"+id+"').GetStartCommandCountry("+a+","+b+")")
  const pact=(id,a,b)=>flag(action(id,a,b)+'.IsActivePact')
  const country='THIS.GetCountry.'
  const subject=sgui('subject_status',["SCOPE.sCountry('lord').GetTagName","SCOPE.sCountry('lord').GetNameNoFormatting",
    country+'GetSubjectType.GetName',country+'GetLibertyDesireRaw|5',country+'GetWeeklyLibertyDesireChange|5',
    "SCOPE.sCountry('lord').GetDailyRelationsProgress(THIS.GetCountry.Self)|5"],{
    lord:lord+'.MakeScope',v_relations:num(lord+'.GetRelationsWith(GetPlayer)'),
    v_inDamage:pact('damage_relations',other,self),v_outImprove:pact('increase_relations',self,other),
    v_lower:flag('GetPlayer.GetSubjectType.GetLowerAutonomySubjectType('+self+').IsValid'),
    v_reduce:flag(valid(action('da_decrease_autonomy',other,self)+'.ExecuteAction')),
    v_reducePlay:flag(play('reduce_autonomy',other,self)),v_annex:flag(play('annex_subject',other,self)),
    v_raise:flag(valid(action('da_increase_autonomy_of_self',self,other)+'.ExecuteAction')),
    v_raisePlay:flag(play('increase_autonomy',self,other)),v_independent:flag(play('independence',self,other))
  },'',false)
  const models=['AccessPlayer.GetInForceTreaties','AccessPlayer.AccessActiveDiplomaticPlays','AccessPlayer.AccessWars']
  const proposalsModel='TopFrontend.AccessProposals'
  const size=m=>num('GetDataModelSize('+m+')')
  const header=sgui('foreign_status',[country+'GetInfamy|5',country+'GetInfamyLabel'],{
    v_subject:flag('GetPlayer.IsSubject'),v_treaties:size(models[0]),v_plays:size(models[1]),v_wars:size(models[2]),v_split:num(integer(-1))})
  for(const op of ['diplomacy','census']){
    widgets.push(rx(op,null,header),rx(op,and('GetPlayer.IsSubject',lord+'.IsValid'),subject))
  }
  const list=(model,name,left,right,extra={})=>{
    const row=sgui(name,["SCOPE.sCountry('left').GetTagName","SCOPE.sCountry('right').GetTagName"],{
      left:left+'.MakeScope',right:right+'.MakeScope',v_pos:num('PdxGuiWidget.GetIndexInDataModel'),...extra},'',false)
    widgets.push(`dynamicgridbox = {
      size = { 1 1 }
      alpha = 0
      datamodel = "[DataModelFirst(${model},Select_int32(${and(command('diplomacy'),'TimeKeeper.IsPaused')},${integer(256)},${integer(0)}))]"
      item = { widget = { size = { 1 1 }
        ${rx('diplomacy',null,row)}
      } }
    }`)
  }
  list(models[0],'treaty','Treaty.GetFirstCountry','Treaty.GetSecondCountry')
  const kinds=['annex_subject','reduce_autonomy','increase_autonomy','independence']
  const kind=kinds.reduceRight((next,id,i)=>"Select_int32(EqualTo_string(DiplomaticPlay.GetDiplomaticPlayType.GetName,GetDiplomaticPlayType('dp_"+id+"').GetName),"+integer(i+1)+","+next+")",integer(0))
  list(models[1],'play','DiplomaticPlay.GetInitiator','DiplomaticPlay.GetTarget',{v_kind:num(kind)})
  list(models[2],'war','War.GetDiplomaticPlay.GetInitiator','War.GetDiplomaticPlay.GetTarget')

  if(!once||!eq||!pick||!loc)return
  const pos='PdxGuiWidget.GetIndexInDataModel',token='['+loc('token')+']'
  const flagStr=expr=>"MakeScopeFlag(Concatenate('vleBegin',Concatenate("+expr+",'vleEnd')))"
  const pLine=(prefix,vars)=>'debug_log = "'+prefix+';'+token+';[THIS.GetCountry.GetTagName];[SCOPE.GetValue(\'v_pos\')|0];'+vars.map(v=>"[SCOPE.GetFlagName('"+v+"')];"+token+';').join('')+'END"'
  const acceptCmds=['Proposal.GetDiplomaticDemand.AcceptDiplomaticDemand','Proposal.GetDiplomaticAction.AcceptActionProposal','Proposal.GetTreaty.AcceptTreatyProposal']
  const declineCmds=['Proposal.GetDiplomaticDemand.RejectDiplomaticDemand','Proposal.GetDiplomaticAction.DeclineActionProposal','Proposal.GetTreaty.DeclineTreatyProposal']
  const anyValid=cmds=>cmds.reduceRight((a,c)=>a?'Or('+valid(c)+','+a+')':valid(c),'')
  const matchProposal=and('EqualTo_int32(Add_int32('+pos+','+integer(1)+'),'+pick('index',16)+')',eq('Proposal.GetActor.GetTagName','peer'))
  // TopFrontend is only supplied to the game's own topfrontend widget.
  const counter=sgui('proposal_status',[],{v_count:size(proposalsModel)})
  const frontend=[
    rx('census',null,counter),rx('diplomacy',null,counter),
    rx('proposals',null,sgui('proposals',[],{v_count:size(proposalsModel)})),
    `dynamicgridbox = {
      size = { 1 1 }
      alpha = 0
      datamodel = "[DataModelFirst(${proposalsModel},Select_int32(${and(command('proposals'),'TimeKeeper.IsPaused')},${integer(64)},${integer(0)}))]"
      item = { widget = { size = { 1 1 }
        ${rx('proposals',null,sgui('proposal',["SCOPE.sCountry('actor').GetTagName","SCOPE.sCountry('actor').GetNameNoFormatting"],{
          actor:'Proposal.GetActor.MakeScope',v_pos:num(pos),
          v_demand:flag('Proposal.GetDiplomaticDemand.IsValid'),
          v_accept:flag(anyValid(acceptCmds)),
          v_decline:flag(anyValid(declineCmds)),
          v_repudiate:flag(and('Proposal.GetDiplomaticDemand.IsValid','Proposal.GetDiplomaticDemand.WouldRepudiateObligationIfRejected'))
        },'',false))}
        ${rx('proposals','Not(Proposal.GetDiplomaticDemand.IsValid)',sgui('proposal_tip',[],{
          v_pos:num(pos),vle_tip:flagStr('Proposal.GetToolTip')
        },'',false,pLine('VLEP3',['vle_tip'])))}
        ${rx('proposals','Proposal.GetDiplomaticDemand.IsValid',sgui('proposal_txt',[],{
          v_pos:num(pos),vle_tip:flagStr('Proposal.GetToolTip'),vle_desc:flagStr('Proposal.GetDiplomaticDemand.GetProposalDesc')
        },'',false,pLine('VLEP',['vle_tip','vle_desc'])))}
        ${rx('proposals','Proposal.GetDiplomaticDemand.IsValid',sgui('proposal_eff',[],{
          v_pos:num(pos),vle_acc:flagStr('Proposal.GetDiplomaticDemand.GetAcceptedEffectsDesc'),vle_rej:flagStr('Proposal.GetDiplomaticDemand.GetRejectedEffectsDesc')
        },'',false,pLine('VLEP2',['vle_acc','vle_rej'])))}
      } }
    }`,
    ...['proposal_accept','proposal_decline'].map((op,i)=>`dynamicgridbox = {
      size = { 1 1 }
      alpha = 0
      datamodel = "[DataModelFirst(${proposalsModel},Select_int32(${and(command(op),'TimeKeeper.IsPaused')},${integer(64)},${integer(0)}))]"
      item = { widget = { size = { 1 1 }
        ${(i?declineCmds:acceptCmds).map(cmd=>once(op,cmd,matchProposal)).join('\n        ')}
      } }
    }`)
  ]
  const path='gui/topfrontend.gui',source=load(path),anchor='name = "topfrontend"'
  if(source.split(anchor).length!==2)throw Error('未找到唯一的 TopFrontend 提案上下文')
  mod(path,source.replace(anchor,()=>anchor+'\n  widget = { size = { 1 1 } alpha = 0\n'+frontend.join('\n')+'\n  }'))
}
