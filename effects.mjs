import fs from 'node:fs'
import {numeric} from './diplomacy.mjs'
let data
function catalog(){
  if(!data){
    const url=new URL('./effects.json',import.meta.url)
    if(!fs.existsSync(url))throw Error('缺少本地效果索引，请先执行 node effect-index.mjs')
    data=JSON.parse(fs.readFileSync(url))
  }
  return data
}
let cached
function script(id){
  if(cached?.id===id)return cached
  const range=catalog().offsets[id]
  if(!Array.isArray(range))return
  const [start,size]=range,buf=Buffer.alloc(size)
  const file=fs.openSync(new URL('effects.ndjson',import.meta.url),'r')
  try{
    if(fs.readSync(file,buf,0,size,start)!==size)throw Error('事件效果索引不完整')
  }finally{fs.closeSync(file)}
  const item=JSON.parse(buf)
  if(item.id!==id)throw Error('事件效果索引不一致，请运行 node effect-index.mjs')
  return cached=item
}
const strata={lower:'下等阶层',middle:'中等阶层',upper:'上等阶层'}
const pct=x=>+(x*100).toFixed(4)+'%'
function display(values,multiplier=1){
  return Object.entries(values).map(([k,x])=>{
    const {name=k,unit}=catalog().units[k]??{}
    if(!Number.isFinite(x)||!Number.isFinite(multiplier))return name+' '+x+' × '+multiplier
    const n=+(x*multiplier).toFixed(7)
    return name+' '+(n>0?'+':'')+(unit==='%'?pct(n):unit==='£'?'£'+n:n)
  })
}
const groupLabels={modifier:'法律效果',sponsor_modifier:'提案集团',institution_modifier:'机构',
  tax_modifier_very_low:'税档1',tax_modifier_low:'税档2',tax_modifier_medium:'税档3',tax_modifier_high:'税档4',tax_modifier_very_high:'税档5'}
export function amendmentDetails(id,full=false){
  const item=catalog().amendments?.[id]
  if(!item?.groups)return {id,partial:true,warning:'修正案键动态或缺失，请核对原生提示和本地索引'}
  const summary=Object.entries(item.groups).flatMap(([k,v])=>display(v).map(s=>
    (groupLabels[k]??k)+' '+s.replace(/@\w+!/g,'')))
  if(item.on_activate)summary.push('另有生效脚本')
  if(item.on_deactivate)summary.push('另有撤销脚本')
  return {id,name:item.name,summary,...item.partial?{partial:true,warning:'含脚本或动态效果，静态数值不完整'}:{},...full?item:{}}
}
export function tooltipAmendments(o){
  if(!o.tooltip)return o
  const script=o.effects??o.possibleEffects??[]
  const known=new Set(script.filter(e=>e.amendment?.name).map(e=>e.amendment.name))
  const keys=[...new Set(o.tooltip.match(/\bamendment_\w+/g)??[])]
  const index=catalog().amendments??{}
  const hits=keys.length?keys.filter(k=>!script.some(e=>e.amendment?.id===k)):
    Object.keys(index).filter(k=>!known.has(index[k].name)&&index[k].name.length>=3&&o.tooltip.includes(index[k].name))
  if(!hits.length)return o
  return {...o,manual:true,uncertain:true,tooltipAmendments:hits.map(k=>amendmentDetails(k)),
    warnings:[...(o.warnings??[]),keys.length?'按原生提示中的修正案键补充，核对增减方向':'按原生提示文本匹配候选，同名效果不能叠加或视为已确认']}
}
export function lawAmendments(rows,key){
  const count=rows.find(r=>r[0]===key+'_count')?.[1]
  if(count==null)return {amendmentWarning:'没有修正案数量回执，不能判断是否存在修正案'}
  const list=rows.filter(r=>r[0]===key).map(r=>amendmentDetails(r[1]))
  const complete=/^\d+$/.test(count)&&+count===list.length&&new Set(list.map(x=>x.id)).size===list.length
  return {amendments:list,amendmentCount:+count,...complete?{}:{amendmentWarning:'原生数量与可识别的修正案不一致，须核对法律面板'}}
}
export function enrichedHints(option,details){
  if(!details.effects?.length)return option?.hints?.filter(h=>h&&h!=='?')??[]
  return details.effects.map(v=>{
    const modifiers=v.effect==='add_modifier'&&catalog().modifiers[v.name]
    const timing=['days','weeks','months','years'].filter(k=>k in v).map(k=>v[k]+({days:'天',weeks:'周',months:'个月',years:'年'})[k])
    const tags=[v.previewOnly?'仅展示':null,v.hidden?'隐藏':null,v.conditional?'条件分支':null,
      ...(v.branches??[]).filter(b=>b.chancePct!=null).map(b=>b.chancePct+'%')]
    const amount=v.percent!=null?(Number.isFinite(v.percent)?pct(v.percent):v.percent):v.amount??v.value
    return [...tags,v.effect,modifiers?.name??v.name??v.id??v.key,strata[v.strata]??v.strata,v.pop_type,
      amount,...timing,v.is_decaying==='yes'?'逐渐衰减':null,
      ...modifiers?display(modifiers.terms,v.multiplier):[],v.amendment?.name,...v.amendment?.summary??[]].filter(x=>x!=null).join(' ')
  })
}
export function effectDetails(id,option,index){
  if(!option)return {}
  const arr=script(id)?.choices
  if(!arr)return id.startsWith('vle_')?{}:{manual:true,uncertain:true,warnings:['无匹配效果索引']}
  const row=index==null?arr.find(o=>o.key===option.key):arr[index]
  if(!row||row.key!==option.key)return {manual:true,uncertain:true,warnings:['选项索引不匹配']}
  if(!row.effects.length)return {effects:[],manual:true,uncertain:true,warnings:['未提取到直接效果，不能据此判断无影响']}
  return summarize(row.effects)
}
export function sharedEffects(id,includeImmediate=false){
  const item=script(id)
  return {...includeImmediate&&item?.immediate?.length?{onOpen:summarize(item.immediate)}:{},
    ...item?.after?.length?{afterChoice:summarize(item.after)}:{}}
}
function summarize(list){
  let lethal=false,uncertain=false
  const warnings=[]
  const effects=list.map(raw=>{
    const v={...raw}
    if(v.effect==='add_amendment'||v.effect==='remove_amendment'){
      if(v.effect==='add_amendment')v.amendment=amendmentDetails(v.type)
      warnings.push(v.effect==='remove_amendment'?'涉及移除修正案，请确认具体对象':'涉及新增修正案，须核对生效后的代价及提案集团收益')
      v.uncertain=true
    }
    if(v.effect.startsWith('kill_population')){
      lethal=true
      const amount=Number.isFinite(v.percent)?pct(v.percent):v.amount??v.value
      warnings.push((v.previewOnly?'仅提示 ':v.conditional?'可能 ':'')+(strata[v.strata]??v.strata??v.pop_type??'受影响群体未明')+'人口死亡 '+(amount??'数值未知'))
      if(!amount||!v.strata||v.effect.includes('percent')&&!Number.isFinite(v.percent))uncertain=true
    }
    if(v.effect==='add_modifier'){
      const def=catalog().modifiers[v.name]
      if(def)v.terms=def.terms
      if(!def||def.partial||!Object.keys(def.terms).length||Object.values(def.terms).some(x=>!Number.isFinite(x)))uncertain=true
    }
    if(v.uncertain||v.conditional||v.previewOnly||v.effect==='trigger_event'||v.effect==='tooltip'&&(!v.text||/[\[$]/.test(v.text))||
      ['days','weeks','months','years','amount','value','percent','multiplier'].some(k=>k in v&&!Number.isFinite(v[k])))uncertain=true
    if(/^add_(radicals|loyalists|devastation)/.test(v.effect)&&![v.value,v.amount,v.percent].some(Number.isFinite))uncertain=true
    return v
  })
  if(uncertain)warnings.push('含条件、未知修正或动态数值，核对游戏提示')
  return {effects,...warnings.length?{warnings,manual:true,uncertain}:{}}
}
export function lawDetails(id,rows=[],previous){
  const base=catalog().laws[id]
  if(!base)return {unavailable:'没有该法律的静态词条'}
  const result={...base,source:'gameScripts'}
  result.modifierSummary=display(base.modifiers)
  const prior=catalog().laws[previous]
  if(prior)result.currentModifiers=prior.modifiers
  if(!base.taxRates)return result
  const tax=rows.find(r=>r[0]==='law_tax')
  const rate=+tax?.at(-1)
  const impact={warning:'改变税基。消费税只对已征税商品生效，财政读数在暂停时可能尚未结算。',legitimacyDelta:null,radicalsDelta:null,solDelta:null}
  if(id==='law_consumption_based_taxation')impact.warning='高风险：仅保留已征税商品的消费税，取消土地、人头、所得和股息税税基。请先核对现有税收与周结余。'
  if(prior?.taxRates)impact.currentRates=prior.taxRates
  if(tax?.length===9&&Number.isInteger(rate)&&rate>=1&&rate<=5){
    const [income,expenses,poll,wages,dividends,consumption]=tax.slice(1,7).map(numeric)
    const current=prior?.taxRates?.[rate-1],next=base.taxRates[rate-1]
    Object.assign(impact,{rate,current,next,weeklyTaxes:{poll,wages,dividends,consumption},weeklyNet:+(income-expenses).toFixed(2)})
    if(current&&next){
      impact.removedBases=Object.keys(current).filter(k=>current[k]&&!next[k])
      if(id==='law_consumption_based_taxation'&&current.tax_consumption_add===next.tax_consumption_add){
        impact.directRevenueAtRisk=+(poll+wages+dividends).toFixed(2)
        impact.staticWeeklyNetEstimate=+(income-expenses-impact.directRevenueAtRisk).toFixed(2)
        impact.assumption='按当前税档、商品征税和其他收支不变估算，未模拟税损、人口行为和二次效应'
      }
    }
  }
  result.fiscal=impact
  return result
}
