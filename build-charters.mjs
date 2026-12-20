// Operate on the same company, charter type and target models as the
// company panel and its right-click menu. Never dispatch by list position.
export function buildCharters({widgets,rx,eq,and,once,flag,size,row,sgui,list,token}){
  const op='charters',write='charter_toggle',types='GetCompanyCharterTypes'
  const name='Company.GetCompanyType.GetNameNoFormatting',title='Company.GetNameNoFormatting'
  const owner=and('TimeKeeper.IsPaused',eq(name,'chosen'),eq(title,'label_0'))
  const str=x=>'MakeScopeFlag('+x+')',text=k=>"SCOPE.GetFlagName('"+k+"')"
  const block=x=>str("Concatenate('vleBegin',Concatenate("+x+",'vleEnd'))")
  const log=(prefix,k)=>'debug_log = "'+prefix+';'+token+';[THIS.GetCountry.GetTagName];'+k+';['+text('charter_text')+'];'+token+';END"'
  const read=[rx(op,owner,sgui('charters_total',[text('company_type'),text('company_title'),'TimeKeeper.GetCurrentDate.GetString',
    'THIS.GetCountry.GetUsedFreeCharters|0',"THIS.GetCountry.GetModifier.GetValueFor('country_free_charters_add')|0"],{
    company_type:str(name),company_title:str(title),v_count:size(types)}))]
  const summaries=[],writes=[]
  for(const kind of ['investment','trade','monopoly','industry','colonization']){
    const region=kind==='colonization',simple=['investment','trade'].includes(kind)
    const cap=kind[0].toUpperCase()+kind.slice(1)
    const match='CompanyCharterType.Is'+cap+'Charter',focus=and(owner,match)
    const active=simple?'Company.HasAny'+cap+'CharterActive':'Company.GetActiveCharters(CompanyCharterType.Self)'
    const potential='CompanyCharterType.GetPotential'+(region?'Regions':'Buildings')+'(Company.Self)'
    const key='charter_'+kind
    summaries.push(rx(op,focus,sgui(key,[text('charter_name')],{
      charter_name:str('CompanyCharterType.GetNameNoFormatting'),charter_text:block('CompanyCharterType.GetEffects'),
      v_rawCost:'MakeScopeValue(CompanyCharterType.GetAuthorityCost(Company.Self))',
      v_active:simple?flag(active):size(active),...(simple?{}:{v_available:size(potential)})
    },'',false,log('VLEH',kind))))
    for(const mode of ['grant','revoke']){
      const revoke=mode==='revoke',model=revoke?active:potential
      const target=region?'StateRegion':'BuildingType'
      const object=revoke?'CompanyCharter.Get'+target:target
      const identity=object+(region?'.GetNameNoFormatting':'.GetKey')
      const cmd=simple?'Company.ToggleCharter(CompanyCharterType.Self)':
        'Company.Toggle'+(region?'Region':'Building')+'Charter(CompanyCharterType.Self,'+object+'.Self)'
      const condition=simple?and(focus,revoke?active:'Not('+active+')'):focus
      const chosen=and(condition,eq("'"+kind+"'",'kind'),eq("'"+mode+"'",'index'),simple?null:eq(identity,'region'))
      const suffix=key+'_'+mode
      const item=rx(op,condition,row(suffix,simple?[]:[text('charter_target')],{
        ...simple?{}:{charter_target:str(identity)},v_valid:flag('IsValid('+cmd+')')}))
      const desc=rx(op,chosen,sgui(suffix+'_desc',[text('company_type')],{
        company_type:str(name),charter_text:block('GetDesc('+cmd+')')},'',false,log('VLEK',kind+'_'+mode)))
      const action=once(write,cmd,chosen)
      const wrap=(signal,body)=>simple?body:list(signal,model,body,focus)
      summaries.push(wrap(op,item+'\n'+desc))
      writes.push(wrap(write,action))
    }
  }
  read.push(list(op,types,summaries.join('\n'),owner))
  widgets.push(list(op,'AccessPlayer.GetCompanies',read.join('\n')),
    list(write,'AccessPlayer.GetCompanies',list(write,types,writes.join('\n'),owner)))
}
