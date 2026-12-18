import {riskEffect} from './event-tooltip.mjs'
// Bound only the command-line rendering. Internal review and signature
// comparisons always run on the complete response.
export function eventOutput(report,section,offset=0){
  const listKey=report.live===false?'candidates':'options'
  const rows=report[listKey]
  const pageSize=12
  function format(obj,key){
    if(!obj)return obj
    const changes=(obj.effects??obj.possibleEffects??[]).filter(e=>e.amendment||e.effect==='remove_amendment')
    if(changes.length&&section==null&&(obj.effectSource==='gameTooltip'||(obj.effects??obj.possibleEffects).length>pageSize||JSON.stringify(obj.effects??obj.possibleEffects).length>6000))obj={...obj,[obj.possibleEffects?'possibleAmendmentChanges':'amendmentChanges']:changes,manual:true}
    if(section==null&&obj.effectSource==='gameTooltip'){
      const copy={...obj}
      const list=copy.effects??copy.possibleEffects
      if(list){
        const hidden=list.filter(e=>e.hidden&&!changes.includes(e))
        const risk=list.filter(e=>!e.hidden&&!changes.includes(e)&&riskEffect(e))
        if(hidden.length)copy[copy.possibleEffects?'possibleHiddenEffects':'hiddenEffects']=hidden.slice(0,pageSize)
        if(risk.length)copy[copy.possibleEffects?'possibleRiskEffects':'riskEffects']=risk.slice(0,pageSize)
        if(hidden.length>pageSize||risk.length>pageSize)copy.page={section:key,next:0,total:list.length,warning:'风险摘要未列全，请从偏移 0 查看完整分区'}
        copy.effectCount=list.length
      }
      delete copy.effects
      delete copy.possibleEffects
      delete copy.hints
      delete copy.possibleHints
      return copy
    }
    const name=obj.effects?'effects':'possibleEffects'
    const list=obj[name]
    if(!list)return obj
    if(section==null&&list.length<=pageSize&&JSON.stringify(list).length<=6000)return obj
    const copy={...obj}
    const start=section==null?0:Number(offset)
    const end=Math.min(start+(section==null?3:pageSize),list.length)
    copy[name]=list.slice(start,end)
    for(const field of ['hints','possibleHints'])if(copy[field])copy[field]=copy[field].slice(start,end)
    if(copy.warnings)copy.warnings=[...new Set(copy.warnings)]
    copy.page={section:key,offset:start,end,total:list.length}
    if(end<list.length){
      copy.page.next=end
      copy.page.warning='明细未完，分支可能互斥，请按相同事件和分区续读'
      copy.manual=true
    }
    return copy
  }
  if(section==null)return {...report,...report.onOpen?{onOpen:format(report.onOpen,'onOpen')}:{},
    ...report.afterChoice?{afterChoice:format(report.afterChoice,'afterChoice')}:{},
    [listKey]:rows.map((o,i)=>format(o,i+1))}
  const obj=['onOpen','afterChoice'].includes(section)?report[section]:
    /^[1-9]\d*$/.test(section)?rows[Number(section)-1]:undefined
  if(!obj||!/^\d+$/.test(String(offset))||+offset>=(obj.effects??obj.possibleEffects??[0]).length&&+offset!==0)
    throw Error('分区或偏移无效，先查询该事件的列表')
  return {id:report.id,title:report.title,live:report.live,count:rows.length,context:report.context,
    warning:report.warning,section,detail:format(obj,section)}
}
