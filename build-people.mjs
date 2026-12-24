// Bind to native character data models. Interaction indices are local to one character.
export function buildPeople({widgets,rx,sgui,list,once,eq,flag,num,and,loc,latch,command}){
  const C='Character.',I='CharacterInteraction.',ig='AccessPlayer.AccessAllInterestGroups'
  const id=C+'GetTooltipTag',name=C+'GetFullNameNoFormatting',date='TimeKeeper.GetCurrentDate.GetString'
  const pos='PdxGuiWidget.GetIndexInDataModel',size=x=>num('GetDataModelSize('+x+')')
  const text=x=>'MakeScopeFlag('+x+')',field=k=>"SCOPE.GetFlagName('"+k+"')"
  const who="SCOPE.sCharacter('person').",person={person:C+'MakeScope'}
  const row=(k,f,s)=>sgui(k,f,s,'',false)
  const identity=and(eq(id,'label_0'),eq(name,'chosen'))
  const traits=C+'AccessTraits',actions=C+'GetInteractions',ideologies='InterestGroup.GetPossibleLeaderIdeologies'
  const allowed=I+'IsCommandValid(Character.Self)',option=I+'GetName'
  const promote=C+'GetPromoteCommand',hire=C+'GetRecruitCommandNoFormation'
  const valid=x=>'IsValid('+x+')'
  const chosen=and(identity,eq('ToString_int32('+pos+')','index'),eq(option,'label_1'))
  const gate=latch.replace('.Execute(','.IsValid(')
  const wrap=(ctx,body)=>'widget = { size = { 1 1 } datacontext = "['+ctx+']" '+body+' }'
  const block=(k,expr)=>{
    const t='['+loc('token')+']'
    const log='debug_log = "VLEX;'+t+';[THIS.GetCountry.GetTagName];'+k+';['+field('message')+'];'+t+';END"'
    return sgui('tip_'+k,[],{message:text("Concatenate('vleBegin',Concatenate("+expr+",'vleEnd'))")},'',false,log)
  }
  const profile=sgui('person_profile',[who+'GetTooltipTag',who+'GetFullNameNoFormatting',who+'GetAge',who+'GetPopularity|2',
    who+'GetProminence|2',who+'GetPrimaryRoleTitle'],{...person,v_traits:size(traits),v_actions:size(actions),v_valid:flag(C+'IsValid')})
  const trait=row('person_trait',[field('title')],{title:text('CharacterTrait.GetNameNoFormatting'),v_pos:num(pos)})
  const action=row('person_action',[field('title')],{title:text(option),v_pos:num(pos),v_valid:flag(allowed)})
  const rank=row('person_rank',[who+'GetRankName',who+'GetCommandLimitRaw'],{...person,v_promote:flag(valid(promote))})
  const formation=row('person_formation',[field('fid')],{fid:text(C+'GetMilitaryFormation.GetIDString'),
    v_travel:flag(C+'IsTravellingToFormation'),v_front:flag(C+'IsAtFront'),v_battle:flag(C+'IsInBattle')})
  const offer=row('person_offer',[],{v_hire:flag(valid(hire))})
  const succession=row('person_successor',[field('title')],{title:text('PotentialLeaderIdeology.GetIdeology.GetNameNoFormatting'),v_pos:num(pos)})
  const successionCount=row('person_succession',[],{v_total:size(ideologies)})
  const detail='person_detail',preview='person_preview',doIt='person_do'
  const tips=rx(preview,chosen,sgui('person_preview',[date,who+'GetTooltipTag',field('title')],{...person,title:text(option),v_valid:flag(allowed)}))+'\n'+
    [['requirements',I+'GetRequirements(Character.Self)'],['errors',I+'GetCommandDesc(Character.Self)'],
    ['effects',I+'GetEffects(Character.Self)'],['info',I+'GetInfo']].map(([k,x])=>rx(preview,chosen,block('person_'+k,x))).join('\n')
  const groupName='InterestGroup.GetNameNoFormatting'
  const groups=row('person_group',[field('group')],{group:text(groupName),v_count:size('InterestGroup.GetAgitators')})
  const tipPromote=block('person_promote','GetDesc('+promote+')')
  const tipHire=block('person_hire','GetDesc('+hire+')')
  for(const [role,model] of Object.entries({
    ruler:'AccessPlayer.AccessRuler',heir:'AccessPlayer.AccessHeir',leaders:'InterestGroup.AccessLeader',
    agitators:'InterestGroup.GetAgitators',generals:'AccessPlayer.GetAssignedGenerals',admirals:'AccessPlayer.GetAssignedAdmirals',
    freeGenerals:'AccessPlayer.GetUnassignedGenerals',freeAdmirals:'AccessPlayer.GetUnassignedAdmirals',
    hireGeneral:'AccessPlayer.AccessGeneralsOffer',hireAdmiral:'AccessPlayer.AccessAdmiralsOffer'
  })){
    const single=['ruler','heir','leaders'].includes(role),grouped=['leaders','agitators'].includes(role)
    const candidate=role.startsWith('hire'),officer=!candidate&&!single&&!grouped
    const key=eq("'"+role+"'",'kind')
    const count=single&&!grouped?flag(model+'.IsValid'):size(grouped?ig:model)
    const header=sgui('people_'+role,[date],{v_total:count})
    const entry=row('person_'+role,[who+'GetTooltipTag',who+'GetFullNameNoFormatting',who+'GetIdeology.GetNameNoFormatting',
      who+'GetInterestGroup.GetNameNoFormatting'],person)
    const route=(op,contents,watch=false)=>{
      const active=watch?'TimeKeeper.IsPaused':and('TimeKeeper.IsPaused',key)
      const body=single?wrap(model,contents):list(op,model,contents,active)
      if(grouped)return list(op,ig,(role==='agitators'&&op==='people_list'?rx(op,key,groups):'')+'\n'+body,active)
      // Hidden widgets can miss the idle transition on repeated queries.
      return single?'widget = { size = { 1 1 } alpha = 0 '+body+' }':body
    }
    const match=and(key,C+'IsValid',identity)
    const read='people_list'
    widgets.push(rx(read,key,header),route(read,rx(read,and(key,C+'IsValid'),entry)))
    if(single){
      const watchCount=row('watch_count_'+role,[date],{v_total:count})
      const watched=row('watch_action_'+role,[who+'GetTooltipTag',field('title')],{...person,title:text(option),v_pos:num(pos),v_ok:flag(allowed)})
      const watch=row('watch_'+role,[who+'GetTooltipTag',who+'GetFullNameNoFormatting',...grouped?[field('group')]:[]],
        {...person,...grouped?{group:text(groupName)}:{},v_actions:size(actions)})
      for(const op of ['census','agitators']){
        widgets.push(rx(op,null,watchCount),route(op,rx(op,C+'IsValid',watch)+'\n'+
          list(op,actions,rx(op,C+'IsValid',watched),C+'IsValid'),true))
      }
    }
    const extra=officer?[rx(detail,match,rank),rx(detail,match,tipPromote),
      rx(detail,and(match,C+'HasMilitaryFormation'),formation)].join('\n'):candidate?rx(detail,match,offer)+'\n'+rx(detail,match,tipHire):
      role==='leaders'?rx(detail,match,successionCount)+'\n'+list(detail,ideologies,rx(detail,match,succession),match):''
    widgets.push(route(detail,[rx(detail,match,profile),extra,list(detail,traits,rx(detail,match,trait),match),
      list(detail,actions,rx(detail,match,action),match)].join('\n')))
    if(candidate){
      widgets.push(route('person_hire',rx('person_hire',and(match,valid(hire),gate),latch,C+'RecruitCharacterNoFormation')))
      continue
    }
    if(officer)widgets.push(route('person_promote',once('person_promote',promote,match)))
    widgets.push(route(preview,list(preview,actions,tips,match)))
    widgets.push(route(doIt,list(doIt,actions,rx(doIt,and(key,chosen,allowed,gate),latch,I+'ExecuteCommand(Character.Self)'),match)))
  }
}
