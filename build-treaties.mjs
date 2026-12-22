import {buildArticles} from './build-articles.mjs'
import {clauses,mutual,terms} from './treaties.mjs'
export function buildTreaties({pick,widgets,load,mod,sgui,rx,and,eq,num,flag,integer,command,loc,latch,once,safe}){
  const pos=num('PdxGuiWidget.GetIndexInDataModel')
  const size=model=>num('GetDataModelSize('+model+')')
  const text=expr=>'MakeScopeFlag('+expr+')'
  const field=k=>"SCOPE.GetFlagName('"+k+"')"
  const tag=k=>"SCOPE.sCountry('"+k+"').GetTagName"
  const grid=(op,model,body)=>`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[DataModelFirst(${model},Select_int32(${and(command(op),'TimeKeeper.IsPaused')},'(int32)256','(int32)0'))]"
    item = { widget = { size = { 1 1 }
      ${body}
    } }
  }`
  const identity={left:'Treaty.GetLeftCountry.MakeScope',right:'Treaty.GetRightCountry.MakeScope',title:text('Treaty.GetNameNoFormatting')}
  const labels=[tag('left'),tag('right'),field('title')]
  const treaties='AccessPlayer.GetInForceTreaties'
  const rows=[rx('treaties',null,sgui('agreement',labels,{...identity,v_pos:pos,v_days:num('Treaty.GetBindingDaysLeft'),
    v_leave:flag("IsValid(Treaty.WithdrawFromTreaty)"),v_pending:flag('Treaty.IsBindingPeriodPending'),v_offers:size('Treaty.GetOffers'),v_demands:size('Treaty.GetDemands'),v_mutual:size('Treaty.GetMutualAgreements')},'',false))]
  for(const [k,model] of Object.entries({offers:'Offers',demands:'Demands',mutual:'MutualAgreements'})){
    const article=sgui('article_'+k,[...labels,field('article_name'),tag('source'),tag('target')],{...identity,
      article_name:text('Article.GetNameNoFormatting'),source:'Article.GetFirstOrSourceCountry.MakeScope',target:'Article.GetSecondOrTargetCountry.MakeScope',v_pos:pos},'',false)
    rows.push(grid('treaties','Treaty.Get'+model,rx('treaties',null,article)))
  }
  widgets.push(rx('treaties',null,sgui('treaties',[],{v_total:size(treaties)})),grid('treaties',treaties,rows.join('\n')))
  widgets.push(grid('leave_treaty',treaties,once('leave_treaty','Treaty.WithdrawFromTreaty',and(
    eq('Treaty.GetLeftCountry.GetTagName','kind'),eq('Treaty.GetRightCountry.GetTagName','peer'),
    eq('Treaty.GetNameNoFormatting','chosen'),'Not(Treaty.IsBindingPeriodPending)',
    'EqualTo_int32(Add_int32(PdxGuiWidget.GetIndexInDataModel,'+integer(1)+'),'+pick('index',32)+')'))))
  // Only country and article checks are meaningful without a populated draft.
  const origin="SCOPE.sCountry('vle_origin')",other='THIS.GetCountry'
  const bit=expr=>"Select_int32("+expr+","+integer(1)+","+integer(0)+")|0"
  for(const id of clauses){
    const article="GetArticleType('"+id+"')"
    const [src,dst]=mutual(id)?[origin,other]:[other,origin]
    const args='('+src+'.Self,'+dst+'.Self)'
    const fields=[other+'.GetTagName',bit(origin+'.CanSignTreatyWith('+other+'.Self)'),
      bit(article+'.IsVisible'+args),bit(article+'.IsAvailable'+args),
      other+'.GetNameNoFormatting',other+'.GetRelationsWith('+origin+'.Self)|0',
      other+'.GetAttitudeTowards('+origin+'.Self).GetName',other+'.GetCountryScorePosition|0',
      other+'.GetBattalions|0',other+'.GetNumShips|0',other+'.GetGDP|0',other+'.GetIDString']
    // Match the game's any_scope_treaty check, including who provides a directed article.
    const blocked=`any_scope_treaty = {
          binds = scope:vle_origin
          any_scope_article = { has_type = ${id} ${mutual(id)?'':'NOT = { source_country = scope:vle_origin }'} }
        }${id==='support_independence'?`
        has_subject_relation_with = scope:vle_origin
        scope:vle_origin = { is_subject = no }`:''}`
    const tier=clauses.slice(0,4).includes(id)
      ? 'NOT = { highest_overlapping_interest_tier = { target = scope:vle_origin value >= interest_tier_effect_can_sign_'+id+'_min_tier } }':''
    const support=id==='support_independence'?`
      OR = {
        has_truce_with = scope:vle_origin.overlord
        AND = {
          NOT = { overlord ?= scope:vle_origin.overlord }
          OR = {
            country_rank < scope:vle_origin.country_rank
            aggressive_diplomatic_plays_permitted = no
          }
        }
        AND = {
          is_subject = yes
          NOT = { overlord = scope:vle_origin.overlord }
          liberty_desire < 25
        }
      }`:''
    const pact='has_subject_relation_with = scope:vle_origin aggressive_diplomatic_plays_permitted = no scope:vle_origin = { aggressive_diplomatic_plays_permitted = no }'
    const restrictions={
      alliance:pact,defensive_pact:pact,
      guarantee_independence:'is_subject = yes scope:vle_origin = { is_subject = yes }',
      transit_rights:'is_junior_in_customs_union = yes scope:vle_origin = { is_junior_in_customs_union = yes }',
      foreign_investment_rights:`scope:vle_origin = { NOT = { has_strategic_region_interest_tier = {
        strategic_region = prev.capital.region
        value >= interest_tier_effect_can_sign_foreign_investment_rights_min_tier
      } } }`
    }
    const scan=`
      debug_log = "VLE5;[${loc('token')}];seek_begin;[THIS.GetCountry.GetTagName];${id};!"
      every_country = {
        limit = { NOT = { this = scope:vle_origin } exists = capital }
        if = {
          limit = { OR = { ${blocked} ${tier} ${restrictions[id]??""} ${support?`AND = { scope:vle_origin = { is_subject = yes } ${support} }`:``} } }
          debug_log = "VLE5;[${loc('token')}];excluded;[${origin}.GetTagName];[THIS.GetCountry.GetTagName];[THIS.GetCountry.GetIDString];!"
        }
        else = {
          debug_log = "VLE5;[${loc('token')}];candidate;[${origin}.GetTagName];${fields.map(x=>'['+x+']').join(';')};!"
        }
      }`
    widgets.push(rx('seek',eq("'"+id+"'",'kind'),sgui('seek_'+id,
      [bit(article+".HasType('"+id+"')"),bit(article+'.RequiresAnyInput')],{vle_origin:'GetPlayer.MakeScope'},'',true,scan)))
  }
  const peer="GetPlayer.MakeScope.Var('vle_peer').GetState.GetOwner"
  const target=and(peer+'.IsValid',eq(peer+'.GetTagName','peer'))
  const can='GetPlayer.CanSignTreatyWith('+peer+'.Self)'
  const free=latch.replace('.Execute(','.IsValid(')
  widgets.push(rx('draft_check',target,sgui('draft_check',[tag('peer')],{peer:peer+'.MakeScope',v_can:flag(can)})),
    rx('draft_open',and(target,can,free,'Not(GetMetaPlayer.IsObserver)'),latch,
      'InformationPanelBar.OpenTreatyDraftPanelForNewDraft(GetPlayer.Self,'+peer+'.Self)'))

  const panel='gui/treaty_draft_panel.gui',anchor='datacontext = "[TreatyDraftPanel.GetDraft]"'
  const source=load(panel)
  if(source.split(anchor).length!==2)throw Error('未找到唯一条约草案入口')
  const d='TreatyDraft.',l=d+'GetLeftCountry',r=d+'GetRightCountry',L=l+'.Self',R=r+'.Self'
  const focus=and(eq(l+'.GetTagName','actor'),eq(r+'.GetTagName','peer'))
  const [owe,ask,call]=['Owe','AskFor','CallIn'].map(k=>d+'Will'+k+'Obligation('+L+')')
  const threat=d+'WillThreatenNavalHostilities'
  const send=d+'SendProposal'
  const selected=['Offers','Demands','MutualAgreements'].map(k=>d+'GetSelected'+k)
  const empty=selected.map(model=>'IsDataModelEmpty('+model+')')
  const leadership=country=>flag(and(country+'.IsInPowerBloc',country+'.GetPowerBloc.IsLeader('+country+'.Self)'))
  const body=[rx('draft_check',null,sgui('draft_busy',['THIS.GetCountry.GetTagName'])),
    rx('draft',focus,sgui('draft_leaders',[tag('left'),tag('right')],{
      left:l+'.MakeScope',right:r+'.MakeScope',v_left:leadership(l),v_right:leadership(r)},'',false)),
    rx('draft',focus,sgui('draft',[tag('left'),tag('right'),'TimeKeeper.GetCurrentDate.GetString'],{
      left:l+'.MakeScope',right:r+'.MakeScope',v_days:num(d+'GetBindingDays'),v_rawCost:'MakeScopeValue('+d+'GetCost('+L+'))',
      v_score:num(d+'GetAcceptance('+R+')'),v_yes:flag(d+'WillAIAccept('+R+')'),v_maybe:flag(d+'WillAIMaybeAccept('+R+')'),
      v_valid:flag('IsValid('+send+')'),v_owe:flag(owe),v_ask:flag(ask),v_call:flag(call),v_threat:flag(threat),
      v_offers:size(selected[0]),v_demands:size(selected[1]),v_mutual:size(selected[2])}))]
  for(const [k,expr] of Object.entries({positive:d+'GetPositiveAcceptanceBreakdown('+R+')',negative:d+'GetNegativeAcceptanceBreakdown('+R+')',limits:'GetDesc('+send+')'})){
    const token='['+loc('token')+']'
    const log=`debug_log = "VLEDRAFT;${token};[THIS.GetCountry.GetTagName];[${loc('peer')}];${k};[SCOPE.GetFlagName('value_text')];${token};END"`
    body.push(rx('draft',focus,sgui('draft_text_'+k,['THIS.GetCountry.GetTagName'],{value_text:text("Concatenate('vleBegin',Concatenate("+expr+",'vleEnd'))")},'',false,log)))
  }
  const plain=[owe,ask,call,threat].map(x=>'Not('+x+')')
  body.push(rx('draft_close',and(focus,...empty,...plain,free),latch,'InformationPanelBar.ClosePanel'))
  let sameDays
  for(const years of terms){
    const days=years*365,requested=eq("'"+days+"'",'count')
    body.push(rx('draft_term',and(focus,requested,free,...plain),latch,d+'SetBindingDays('+integer(days)+')'))
    const matchDays=and(requested,'EqualTo_int32(TreatyDraft.GetBindingDays,'+integer(days)+')')
    sameDays=sameDays?'Or('+sameDays+','+matchDays+')':matchDays
  }
  // Check the complete set again in the game, including directions and group sizes.
  const bundle=[]
  for(const [index,group] of ['Offers','Demands','MutualAgreements'].entries()){
    const pair=index===2,ours=index!==1,prefix=index===0?'offer_':''
    const src=ours?L:R,dst=ours?R:L
    const args='ArticleType.Self,'+src+','+dst
    const available=and(d+'CanIncludeArticleType('+args+')','ArticleType.IsAvailable('+src+','+dst+')',
      'Not(ArticleType.RequiresAnyInput)','Not('+d+'HasSelectedArticle(ArticleType.Self,'+src+'))')
    const exact=and(...empty.filter((_,i)=>i!==index),"EqualTo_int32(GetDataModelSize("+selected[index]+"),'(int32)1')")
    const ids=clauses.filter(x=>mutual(x)===pair)
    const bits=ids.map(id=>"Select_CString(TreatyDraft.HasSelectedArticle(GetArticleType('"+id+"'),"+src+"),'1','0')")
    const join=xs=>xs.length===1?xs[0]:'Concatenate('+join(xs.slice(0,xs.length>>1))+','+join(xs.slice(xs.length>>1))+')'
    bundle.push(eq(join(bits),'label_'+index),
      'EqualTo_int32(Add_int32(GetDataModelSize('+selected[index]+'),'+integer(1)+'),'+pick('label_'+(index+3),ids.length+1)+')')
    const unavailable=[]
    const parts={draft:[],draft_add:[],draft_send:[],draft_remove:[]}
    for(const id of clauses.filter(x=>mutual(x)===pair)){
      const key=prefix+id
      const isType="HasType('"+id+"')",chosen=eq("'"+key+"'",'kind')
      const potential=and(focus,'ArticleType.'+isType)
      const match=and(focus,'ArticleDraft.GetArticleType.'+isType,
        eq('ArticleDraft.GetFirstOrSource.GetTagName',ours?'actor':'peer'),
        eq('ArticleDraft.GetSecondOrTarget.GetTagName',ours?'peer':'actor'))
      const token='['+loc('token')+']'
      const reason="MakeScopeFlag(Concatenate('vleBegin',Concatenate(Concatenate(ArticleType.GetIsAvailableDesc("+src+","+dst+"),TreatyDraft.GetCanIncludeArticleTypeDesc("+args+")),'vleEnd')))"
      const log=`debug_log = "VLEDRAFT;${token};[THIS.GetCountry.GetTagName];[${loc('peer')}];${key};[SCOPE.GetFlagName('why')];${token};END"`
      unavailable.push(rx('draft',potential,sgui('blocked_'+key,[loc('peer')],{why:reason},'',false,log)))
      parts.draft.push(rx('draft',potential,sgui('option_'+key,[loc('peer')],{v_can:flag(available)},'',false)))
      const edit=eq("'edit'",'index')
      parts.draft_add.push(rx('draft_add',and(potential,chosen,available,'Or('+edit+','+and(...empty)+')',...plain,free),latch,d+'AddArticle('+args+')'))
      parts.draft_remove.push(rx('draft_remove',and(match,'Or('+edit+','+exact+')',chosen,'ArticleDraft.CanBeModified',...plain,free),latch,d+'RemoveArticle(ArticleDraft.Self)'))
      parts.draft_send.push(once('draft_send',send,and(match,exact,chosen,sameDays,...plain)))
    }
    body.push(grid('draft',d+'GetUnavailable'+group,unavailable.join('\n')))
    for(const [op,states] of Object.entries(parts))body.push(grid(op,d+(op==='draft'||op==='draft_add'?'GetPotential':'GetSelected')+group,states.join('\n')))
    const article=sgui('selected_'+group,[tag('from_country'),tag('to_country')],{
      from_country:'ArticleDraft.GetFirstOrSource.MakeScope',to_country:'ArticleDraft.GetSecondOrTarget.MakeScope',
      v_code:num(clauses.reduceRight((tail,id,i)=>"Select_int32(ArticleDraft.GetArticleType.HasType('"+id+"'),"+integer(i+1)+","+tail+")",integer(0)))},'',false)
    body.push(grid('draft',d+'GetSelected'+group,rx('draft',focus,article)))
  }
  body.push(once('draft_bundle',send,and(focus,...plain,sameDays,...bundle)))
  const patched=buildArticles({source,command,safe,body,load,mod,sgui,rx,and,eq,num,flag,integer,loc,latch,once,grid,focus,empty,plain,free,sameDays,L,R,selected})
  mod(panel,patched.replace(anchor,()=>anchor+'\n'+body.join('\n')))
}
