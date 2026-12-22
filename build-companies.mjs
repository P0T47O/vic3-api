import {companyFilters} from './company-filters.mjs'
import {buildCharters} from './build-charters.mjs'
export function buildCompanies({widgets,load,mod,rx,eq,and,once,flag,num,size,row,sgui,list,acted,loc}){
  const text=k=>"SCOPE.GetFlagName('"+k+"')"
  const str=x=>'MakeScopeFlag('+x+')'
  const fixed=x=>'MakeScopeValue('+x+')'
  const date='TimeKeeper.GetCurrentDate.GetString'
  const panelOpen="InformationPanelBar.IsPanelOpen('companies')"
  const player='AccessPlayer.GetCompanies'
  const choices='CompaniesPanel.GetFilteredCompanyTypes'
  const filterFlags={},buttons=[]
  for(const [key,group] of Object.entries(companyFilters)){
    const suffix=group+"Filter('"+key+"')"
    const selected='CompaniesPanel.Is'+suffix.replace('Filter(', 'FilterSelected(')
    filterFlags['v_'+key]=flag(selected)
    for(const mode of ['on','off']){
      const guard=and('TimeKeeper.IsPaused',panelOpen,eq("'"+key+"'",'chosen'),eq("'"+mode+"'",'kind'),
        mode==='on'?'Not('+selected+')':selected)
      buttons.push(rx('company_filter',guard,'CompaniesPanel.Set'+suffix,acted))
    }
  }
  const pos=num('PdxGuiWidget.GetIndexInDataModel')
  const token='['+loc('token')+']'
  buildCharters({widgets,rx,eq,and,once,flag,num,size,row,sgui,list,token})
  widgets.push(rx('companies_open',null,"InformationPanelBar.OpenPanelTab('companies','default')",acted))
  function receivers(candidate){
    const op=candidate?'company_candidates':'companies'
    const types=candidate?choices:player
    const type=candidate?'CompanyType':'Company.GetCompanyType'
    const name=type+'.GetNameNoFormatting'
    const action='GetPlayer.'+(candidate?'CreateCompany':'RemoveCompany')+'('+type+'.Self)'
    const valid='IsValid('+action+')'
    const industries=candidate?'CompanyType.AccessBuildingTypes(GetPlayer.Self)':'Company.GetBuildingTypes'
    const fields=[text('company_type')]
    const scopes={company_type:str(name),v_position:pos,v_can:flag(valid),v_count:size(industries)}
    if(!candidate){
      fields.push(text('company_name'),text('productivity'))
      Object.assign(scopes,{company_name:str('Company.GetNameNoFormatting'),
        productivity:str('Company.GetFormattedProductivity'),v_rawProsperity:fixed('Company.GetProsperity'),
        v_rawTarget:fixed('Company.GetTargetProsperity'),v_rawChange:fixed('Company.GetProsperityChange'),
        v_rawProfit:fixed('Company.GetProfit'),v_prosperous:flag('Company.IsProsperous'),
        v_prestige:flag('Company.IsProducingPrestigeGoods')})
    }
    const summary=rx(op,null,sgui(op+'_total',[date],{v_total:size(types),v_open:flag(panelOpen),...(candidate?filterFlags:{})}))
    const main=rx(op,null,row(op+'_item',fields,scopes))
    const building=rx(op,null,row(op+'_industry',[text('company_type'),text('building_key')],{
      company_type:str(name),building_key:str('BuildingType.GetKey'),v_position:pos,
      ...candidate?{}:{v_levels:num('BuildingType.GetNumLevelsOwnedByCompanyRaw(Company.Self)'),
        v_additional:flag('Company.HasAdditionalIndustry(BuildingType.Self)')}}))
    const payload=`debug_log = "VLEC;${token};[THIS.GetCountry.GetTagName];[SCOPE.GetFlagName('description')];${token};END"`
    const description=str("Concatenate('vleBegin',Concatenate(GetDesc("+action+"),'vleEnd'))")
    const selected=eq(name,'chosen')
    const desc=rx(op,selected,sgui(op+'_desc',[text('company_type')],{company_type:str(name),description},'',false,payload))
    const potential='CompanyType.GetPotentialBuildingTypes(GetPlayer.Self)'
    const goods=(candidate?type:'Company')+'.GetPrestigeGoods'
    const profileFields={
      prosperity:type+'.GetProsperityModifier.GetDesc',
      throughput:'GetPlayer.GetCompanyThroughputBonusFormatted',
      construction:'GetPlayer.GetCompanyConstructionEfficiencyBonusFormatted'
    }
    const profileScopes={company_type:str(name),v_extensions:size(potential),v_goods:size(goods),
      v_dlc:flag("HasDlcFeature('mp1_charter_companies')")}
    const logs=[]
    for(const [key,expr] of Object.entries(profileFields)){
      profileScopes['profile_'+key]=str("Concatenate('vleBegin',Concatenate("+expr+",'vleEnd'))")
      logs.push('debug_log = "VLEF;'+token+';[THIS.GetCountry.GetTagName];'+key+';['+text('profile_'+key)+'];'+token+';END"')
    }
    const profile=rx(op,selected,sgui(op+'_profile',[text('company_type')],profileScopes,'',false,logs.join('\n')))
    const extension=list(op,potential,rx(op,selected,row(op+'_extension',[text('building_key')],{
      building_key:str('BuildingType.GetKey'),v_pos:pos})),selected)
    const prestige=list(op,goods,rx(op,selected,row(op+'_prestige',[text('goods_name')],{
      goods_name:str('Goods.GetNameNoFormatting'),v_pos:pos})),selected)
    const hq=candidate?'':rx(op,selected,row(op+'_hq',[text('headquarters')],{headquarters:str('Company.GetState.GetNameNoFormatting')}))
    // GetPotentialBuildingTypes requires the native CompanyType context.
    const detail=candidate?profile+'\n'+extension:
      'widget = { size = { 1 1 } datacontext = "[Company.GetCompanyType]"\n'+profile+'\n'+extension+'\n}'
    const read=list(op,types,[main,desc,detail,prestige,hq,list(op,industries,building)].join('\n'))
    // Keep the target mounted across the idle transition used by once().
    const write=once(candidate?'company_create':'company_remove',action,selected)
    return {read:summary+'\n'+read,write}
  }
  const current=receivers(false),potential=receivers(true)
  widgets.push(current.read,`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[${player}]"
    item = { widget = { size = { 1 1 }
      ${current.write}
    } }
  }`)
  const file='gui/companies_panel.gui'
  let source=load(file)
  for(const [anchor,body] of [['name = "companies_panel"',[potential.read,...buttons].join('\n')],['type potential_company_item = flowcontainer {',potential.write]]){
    if(source.split(anchor).length!==2)throw Error('未找到唯一公司面板挂载点 '+anchor)
    source=source.replace(anchor,()=>anchor+'\n'+body+'\n')
  }
  mod(file,source)
}
