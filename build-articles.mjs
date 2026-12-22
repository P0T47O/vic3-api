import {inputs} from './articles.mjs'

export function buildArticles({source,command,safe,body,load,mod,sgui,rx,and,eq,num,flag,integer,loc,latch,once,grid,focus,empty,plain,free,sameDays,L,R,selected}){
  const ids=Object.keys(inputs),A='ArticleDraft.',D='TreatyDraft.',form=[]
  const quote=x=>"'"+x+"'",field=k=>"SCOPE.GetFlagName('"+k+"')",text=x=>'MakeScopeFlag('+x+')'
  const any=xs=>xs.reduceRight((a,b)=>'Or('+b+','+a+')')
  const has=id=>A+'HasType('+quote(id)+')'
  const code=ids.reduceRight((s,id,i)=>'Select_int32('+has(id)+','+integer(i+1)+','+s+')',integer(0))
  const from=A+'GetFirstOrSource',to=A+'GetSecondOrTarget'
  const context=and("PdxGuiWidget.HasContext('TreatyDraft')","Not(PdxGuiWidget.HasContext('WarGoalDraft'))",
    "Not(PdxGuiWidget.HasContext('SwayCountryPanel'))",focus)
  const draftable=and(context,...empty,...plain)
  const allowed=D+'CanIncludeArticleDraft(ArticleDraft.Self)'
  const trigger=(op,guard,action)=>rx(op,and(guard,free),latch,action)
  const data={
    goods:['GetValidGoods','Goods.GetNameNoFormatting','SetGood(Goods.Self)','GetGoods.GetNameNoFormatting'],
    state:['GetValidStates','State.GetNameNoFormatting','SetState(State.Self)','GetState.GetNameNoFormatting'],
    company:['GetValidCompanies','Company.GetNameNoFormatting','SetCompany(Company.Self)','GetCompany.GetNameNoFormatting'],
    building_type:['GetValidBuildingTypes','BuildingType.GetKey','SetBuildingType(BuildingType.Self)','GetBuildingType.GetKey'],
    ship:['GetValidShips','Ship.GetNameNoFormatting','SelectShip(Ship.Self)','GetShip.GetNameNoFormatting']
  }
  const header=sgui('input_header',["SCOPE.sCountry('origin').GetTagName","SCOPE.sCountry('destination').GetTagName"],{
    origin:from+'.MakeScope',destination:to+'.MakeScope',v_code:num(code),v_possible:flag(A+'IsPossible'),
    v_ready:flag(A+'HasAllRequiredInputsSet'),v_allowed:flag(allowed)})
  // Keep integer bounds out of fixed-point scopes. Isolate the getters so one
  // missing value never hides the identity of the input menu or the other bounds.
  const actual=A+'GetQuantity'
  const integerAmount='FixedPointToInt('+actual+')'
  const exact='EqualTo_CFixedPoint('+actual+',IntToFixedPoint('+integerAmount+'))'
  const matchesAmount=key=>and(exact,eq('ToString_int32('+integerAmount+')',key))
  const quantity=[sgui('input_qty',[],{v_raw_amount:'MakeScopeValue('+actual+')'},'',false),
    ...['Min','Max'].map(bound=>sgui('input_'+bound.toLowerCase(),[field('number_text')],
      {number_text:text('ToString_int32('+A+'Get'+bound+'ValidQuantity)')},'',false))]
  const qty=any(['money_transfer','goods_transfer'].map(has))
  const current=k=>A+data[k][3]
  const valueLogs=Object.fromEntries(Object.keys(data).map(k=>[k,sgui('input_'+k,[field('item')],{item:text(current(k))},'',false)]))
  function read(op,guard){
    const parts=[rx(op,guard,header),...quantity.map(log=>rx(op,and(guard,qty),log))]
    for(const k of Object.keys(data)){
      const test=and(guard,A+'RequiresInput('+quote(k)+')',A+'HasInputValue('+quote(k)+')')
      if(k==='ship'&&op==='article_status')continue
      parts.push(rx(op,test,valueLogs[k]))
    }
    return parts.join('\n')
  }
  const known=any(ids.map(has))
  const keyed=[],submit=[],open=[],close='RightClickMenuManager.Close'
  for(const [i,group] of ['Offers','Demands'].entries()){
    const prefix=i===0?'offer_':'',src=i===0?L:R,dst=i===0?R:L
    const direction=and(eq(from+'.GetTagName',i===0?'actor':'peer'),eq(to+'.GetTagName',i===0?'peer':'actor'))
    const unique=and(focus,...plain,...empty.filter((_,j)=>j!==i),
      'EqualTo_int32(GetDataModelSize('+selected[i]+'),'+integer(1)+')',direction,known)
    const options=[],saved={article_review:[read('article_review',unique)],article_remove:[],article_send:[]}
    for(const id of ids){
      const key=prefix+id,chosen=eq(quote(key),'kind')
      const candidate=and(focus,...empty,...plain,'ArticleType.HasType('+quote(id)+')',
        'ArticleType.RequiresAnyInput','ArticleType.IsAvailable('+src+','+dst+')')
      options.push(rx('draft',candidate,sgui('parameter_'+key,[loc('peer')],{},'',false)))
      open.push(trigger('article_open',and(candidate,chosen,eq('Country.GetTagName',i===0?'actor':'peer'),
        'ArticleType.IsVisible(Country.Self,TreatyDraft.GetOtherCountry(Country.Self).Self)'),
        'RightClickMenuManager.ToggleArticleTypeInput(TreatyDraft.Self,ArticleType.Self,Country.Self'+
        ",PdxGuiWidget.AccessSelf,'article_input_right_click_menu_"+(i===0?'right':'left')+"')"))
      const match=and(chosen,has(id),direction)
      keyed.push(match)
      const equalValues=editing=>inputs[id].map((k,j)=>{
        if(k==='quantity')return matchesAmount('label_'+j)
        if(k==='ship'&&editing)return 'EqualTo_int32(ArticleDraft.GetNumSelectedShips,'+integer(1)+')'
        return and(A+'HasInputValue('+quote(k)+')',eq(current(k),'label_'+j))
      })
      submit.push(and(match,...equalValues(true)))
      saved.article_remove.push(trigger('article_remove',and(unique,match,A+'CanBeModified'),D+'RemoveArticle(ArticleDraft.Self)'))
      saved.article_send.push(once('article_send',D+'SendProposal',and(unique,match,sameDays,A+'HasAllRequiredInputsSet',A+'IsPossible',...equalValues(false))))
    }
    const potential=D+'GetPotential'+group
    body.push(grid('draft',potential,options.join('\n')))
    for(const [op,states] of Object.entries(saved))body.push(grid(op,selected[i],states.join('\n')))
    body.push(grid('draft',selected[i],rx('draft',unique,sgui('input_saved_'+group,[loc('peer')],{},'',false))))
  }
  // Use the native button as the menu owner. Never anchor a popup to a synthetic data row.
  const button=/type\s+additional_input_article_button\s*=\s*widget\s*\{[^]*?### ARTICLE BUTTON - NO MAP INTERACTION\s+button\s*=\s*\{/g
  if(source.match(button)?.length!==1)throw Error('条约输入按钮不唯一')
  const active=and(draftable,any(keyed))
  const amount=and(active,qty,eq("'quantity'",'group'))
  const changing=and(command('article_set'),safe,eq('GetPlayer.GetTagName','actor'),amount)
  // OnQuantityChanged receives the value from an editbox event, never as a function argument.
  // Leave the player's own editboxes and focus untouched. Acknowledge only the actual draft value.
  form.push('editbox = { size = { 1 1 } focus_on_visible = no alwaystransparent = yes '+
    'visible = "['+changing+']" text = "[Select_CString('+changing+','+loc('chosen')+',ToString_int32('+integerAmount+'))]" '+
    'text_validator = "[ArticleDraft.GetQuantityValidator]" ontextchanged = "[ArticleDraft.OnQuantityChanged]" }')
  form.push(rx('draft',context,sgui('input_open',[loc('peer')],{},'',false)),
    read('article_status',and(draftable,known)),
    trigger('article_close',active,close),
    trigger('article_dismiss',and(context,any(keyed)),close),
    rx('article_set',and(amount,free,matchesAmount('chosen')),latch))
  const add=and(draftable,sameDays,allowed,A+'IsPossible',A+'HasAllRequiredInputsSet',any(submit))
  // Closing a menu after adding is handled separately so the client can check the resulting article.
  form.push(trigger('article_add',and(add,'Not('+has('ship_transfer')+')'),D+'AddArticleDraft(ArticleDraft.Self)'))
  const shipGuard=and(draftable,has('ship_transfer'))
  form.push(rx('article_status',shipGuard,sgui('input_ship_count',[],{v_n:num(A+'GetNumSelectedShips')},'',false)))
  const file='gui/right_click_menu.gui',anchor='template article_input_items {'
  let menu=load(file)
  // Attach listeners to the game's own item roots instead of constructing unrelated lists.
  for(const [k,[model,name,action]] of Object.entries(data)){
    const match=and(active,eq(quote(k),'group'),A+'RequiresInput('+quote(k)+')',
      k==='building_type'?"ArticleDraft.HasInputValue('company')":null)
    const modelName=A+model
    const safe=k==='building_type'?'ArticleDraft.GetFirstOrSource.CanBuildingTypeBeMonopolized(BuildingType.Self)':
      k==='ship'?'Not(ArticleDraft.IsShipSelected(Ship.Self))':null
    form.push(rx('article_options',match,sgui('input_total_'+k,[],{v_n:num('GetDataModelSize('+modelName+')')})))
    const states=[rx('article_options',match,sgui('input_option_'+k,[field('item')],{
      item:text(name),v_pos:num('PdxGuiWidget.GetIndexInDataModel')},'',false)),
      trigger('article_set',and(match,safe,eq(name,'chosen')),A+action)]
    if(k==='ship')states.push(rx('article_status',and(shipGuard,A+'IsShipSelected(Ship.Self)'),
      sgui('input_picked_ship',[field('item')],{item:text(name)},'',false)),
      trigger('article_add',and(add,has('ship_transfer'),A+'IsShipSelected(Ship.Self)',
        eq(name,'label_0')),D+'AddArticleDraft(ArticleDraft.Self)'))
    const start='type article_input_'+k+'_list ='
    if(menu.split(start).length!==2)throw Error('条约候选模板不唯一 '+k)
    const pos=menu.indexOf(start),end=menu.indexOf('onclick = "[ArticleDraft.'+action+']"',pos)
    const prefix=menu.slice(pos,end),root=/\bitem\s*=\s*\{\s*(?:flow)?container\s*=\s*\{/
    if(end<0||!root.test(prefix)||prefix.includes('\ntype ')||/\n\s*type article_input_/.test(prefix))throw Error('未找到条约候选项 '+k)
    menu=menu.slice(0,pos)+prefix.replace(root,m=>m+'\n'+states.join('\n')+'\n')+menu.slice(end)
  }
  if(menu.split(anchor).length!==2)throw Error('条约输入模板不唯一')
  mod(file,menu.replace(anchor,()=>anchor+'\nwidget = { size = { 1 1 } alpha = 0\n'+form.join('\n')+'\n}'))
  return source.replace(button,m=>m+'\n'+open.join('\n')+'\n')
}
