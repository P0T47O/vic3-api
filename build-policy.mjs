import {buildForeign} from './build-foreign.mjs'
import fs from 'node:fs'
export function policy({commands,widgets,loc,eq,integer,num,flag,and,sgui,rx,act,once,acted,grid,region,pick}){
  const valid=x=>'IsValid('+x+')'
  const toggle='Goods.ToggleTaxation(GetPlayer)'
  const levels=['None','Low','High','Max']
  const rates=dir=>[...levels.map(k=>'Tariffs'+k),...levels.slice(1).map(k=>'Subventions'+k)]
    .map(k=>'GetPlayer.Set'+dir+k+'(Goods.Self)')
  const market='GetPlayer.GetCapital.GetMarket'
  const item=and('Goods.GetMarket.IsSame('+market+')',eq('Goods.GetNameNoFormatting','goods'))
  const trade={v_tax:flag('Goods.IsTaxed(GetPlayer)'),v_can:flag(valid(toggle)),
    v_in:'MakeScopeValue('+market+'.GetImportedAmount(Goods.Self))',
    v_out:'MakeScopeValue('+market+'.GetExportedAmount(Goods.Self))'}
  const changes=[]
  for(const dir of ['Import','Export']){
    const side=dir.toLowerCase()
    trade['v_'+side]=num(rates(dir).reduceRight((other,a,i)=>'Select_int32('+a.replace('.Set','.Has')+','+integer(i)+','+other+')',integer(-1)))
    rates(dir).forEach((a,i)=>{
      trade['v_'+side+i]=flag(valid(a))
      changes.push(act(side+i,a,and(item,'Not('+a.replace('.Set','.Has')+')')))
    })
  }
  grid("AccessPlayer.AccessCapital.AccessMarket.GetTopGoodsByHighestBalance('(int32)100')",
    rx('trade',item,sgui('trade',[loc('goods')],trade)),
    act('tax_on',toggle,and(item,'Not(Goods.IsTaxed(GetPlayer))')),
    act('tax_off',toggle,and(item,'Goods.IsTaxed(GetPlayer)')),...changes)
  const tags=Object.keys(JSON.parse(fs.readFileSync(new URL('./domains.json',import.meta.url))).country)
  for(const tag of tags.filter(t=>/^[A-Z][A-Z0-9]{2}$/.test(t))){
    commands.push(`vle_peer_${tag} = {
      scope = country
      is_valid = { is_player = yes exists = c:${tag} exists = c:${tag}.capital }
      effect = {
        set_variable = { name = vle_peer value = c:${tag}.capital days = 1 }
        debug_log = "VLE5;[Localize('vle_token')];peer;[THIS.GetCountry.GetTagName];${tag};!"
        vle_flush = yes
      }
    }`)
  }
  const prepare="GetScriptedGui(Concatenate('vle_peer_',"+loc('peer')+"))."
  const player='(GuiScope.SetRoot(GetPlayer.MakeScope).End)'
  widgets.push(rx('peer',prepare+'IsValid'+player,prepare+'Execute'+player))
  const peer="GetPlayer.MakeScope.Var('vle_peer').GetState.GetOwner"
  const action="GetCountryDiplomaticAction('increase_relations',GetPlayer.Self,"+peer+")"
  const target=and(peer+'.IsValid',eq(peer+'.GetTagName','peer'),eq(action+'.GetSecondCountry.GetTagName','peer'))
  widgets.push(rx('relations',target,sgui('relations',["SCOPE.sCountry('peer').GetTagName"],{
    peer:peer+'.MakeScope',v_score:num(peer+'.GetRelationsWith(GetPlayer)'),v_active:flag(action+'.IsActivePact'),v_can:flag(valid(action+'.ExecuteAction')),
    v_inDamage:flag("GetCountryDiplomaticAction('damage_relations',"+peer+",GetPlayer.Self).IsActivePact"),
    v_outDamage:flag("GetCountryDiplomaticAction('damage_relations',GetPlayer.Self,"+peer+").IsActivePact"),
    v_inImprove:flag("GetCountryDiplomaticAction('increase_relations',"+peer+",GetPlayer.Self).IsActivePact"),
    v_rawDaily:'MakeScopeValue('+peer+'.GetDailyRelationsProgress(GetPlayer))'
  },'',true,`if = {
      limit = { has_treaty_support_independence_with = { TARGET = scope:peer } }
      debug_log = "VLE5;[Localize('vle_token')];support_in;[THIS.GetCountry.GetTagName];[SCOPE.sCountry('peer').GetTagName];!"
    }`)))
  widgets.push(act('improve',action+'.ExecuteAction',and(target,'Not('+action+'.IsActivePact)')),
    act('stop_improving',action+'.ExecuteAction',and(target,action+'.IsActivePact')))
  buildForeign({widgets,peer,sgui,rx,and,eq,num,flag,act,once,loc,integer})
  const matchIndex=(text,n=12)=>Array.from({length:n},(_,i)=>i).reduceRight((x,i)=>'Select_int32('+eq(text,'label_'+i)+','+integer(i)+','+x+')',integer(-1))
  const groupIndex='PdxGuiWidget.GetIndexInDataModel'
  const method='Building.AccessProductionMethod(ProductionMethodGroup.Self).GetNameNoFormatting'
  const groupMatch=and(region,'EqualTo_int32(Add_int32('+groupIndex+','+integer(1)+'),'+pick('index',12)+')')
  const details=rx('methods',region,sgui('methods',[],{
    v_pos:num(groupIndex),v_match:num(matchIndex(method)),v_count:num('GetDataModelSize(Building.AccessProductionMethodGroups)')}))
  const open=['pm_choices','pm_apply'].map(op=>rx(op,groupMatch,'RightClickMenuManager.ToggleSwitchProductionMethodMenu(Building.AccessSelf, ProductionMethodGroup.AccessSelf, PdxGuiWidget.AccessSelf)')).join('\n')
  const states='TimeKeeper.IsPaused'
  widgets.push(`dynamicgridbox = {
    size = { 1 1 }
    alpha = 0
    datamodel = "[DataModelFirst(AccessPlayer.AccessStates,Select_int32(${states},'(int32)256','(int32)0'))]"
    item = { widget = {
      size = { 1 1 }
      datacontext = "[State.AccessBuilding(${loc('kind')})]"
      dynamicgridbox = {
        size = { 1 1 }
        datamodel = "[Building.AccessProductionMethodGroups]"
        item = { widget = {
          size = { 1 1 }
          ${details}
          ${open}
        } }
      }
    } }
  }`)
  widgets.push(rx('pm_close',null,'RightClickMenuManager.Close',acted))
  const pm='ChangeProductionMethodMenuItem.',name=pm+'AccessMethod.GetNameNoFormatting'
  const check=rx('pm_choices',null,sgui('pm_choices',[],{v_pos:num(groupIndex),v_match:num(matchIndex(name)),v_enabled:flag(pm+'IsValid'),v_active:flag(pm+'IsActive')}))
  const apply=rx('pm_apply',and(eq(name,'chosen'),pm+'IsValid','Not('+pm+'IsActive)',
    'EqualTo_int32(Add_int32('+groupIndex+','+integer(1)+'),'+pick('count',12)+')'),acted,pm+'Execute')
  return check+'\n'+apply
}
