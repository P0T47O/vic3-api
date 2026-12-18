// The same two data calls are used by the stock EVENT_OPTION_TOOLTIP.
// Keep this separate from the numeric receipt. Unsupported string transport
// must not turn an open event into an empty list or a successful command.
export function tooltipWidget({sgui,rx,pos,count,num,identity,loc}){
  const text=expr=>"MakeScopeFlag(Concatenate('vleBegin',Concatenate("+expr+",'vleEnd')))"
  const token="["+loc('token')+"]"
  const marker='VLET;'+token+';[THIS.GetCountry.GetTagName];['+loc('event_id')+'];'
  const payload=marker+"[SCOPE.GetValue('v_pos')|0];[SCOPE.GetValue('v_count')|0];[SCOPE.GetFlagName('vle_label')];"+token+";[SCOPE.GetFlagName('vle_description')];"+token+';END'
  const headMarker='VLEH;'+token+';[THIS.GetCountry.GetTagName];['+loc('event_id')+'];'
  const headPayload=headMarker+"[SCOPE.GetFlagName('vle_title')];"+token+';END'
  const descMarker='VLED;'+token+';[THIS.GetCountry.GetTagName];['+loc('event_id')+'];'
  const descPayload=descMarker+"[SCOPE.GetFlagName('vle_body')];"+token+';END'
  const first='And('+identity+",EqualTo_int32("+pos+",'(int32)0'))"
  return [
    rx('options',identity,sgui('tooltip_ack',[],{
      v_pos:num(pos),v_count:num(count),vle_label:text('EventOption.GetText'),vle_description:text('EventOption.GetDesc')
    },'',true,'debug_log = "'+payload+'"')),
    rx('options',first,sgui('header_ack',[],{
      vle_title:text('EventWindow.GetTitle')
    },'',false,'debug_log = "'+headPayload+'"')),
    rx('options',first,sgui('body_ack',[],{
      vle_body:text('EventWindow.GetDescription')
    },'',false,'debug_log = "'+descPayload+'"'))
  ].join('\n')
}
export const cleanText=s=>s.replace(/\x15(?:!|[^\s\x15]+\s?)/g,'').replace(/\x16[^\x16!]*![\s\u00a0]?/g,'').replace(/@([\w.]+)!/g,'[$1]').replace(/\u00a0/g,' ').replaceAll('\r','').trim()
export function grabFlagBlock(raw,prefix,token,country,suffix=''){
  if(!/^r[0-9a-f]+$/.test(token)||!/^\w+$/.test(country))return []
  const marker=prefix+';'+token+';'+country+';'+suffix
  const parts=raw.split(marker).slice(1)
  const format=new RegExp('^vleBegin([\\s\\S]*?)vleEnd;'+token+';END\\r?\\n')
  const out=[]
  for(const part of parts){
    const m=format.exec(part)
    if(!m||/VLE[THDRJPB1-7];|VLE-FLUSH/.test(m[0]))return []
    out.push(cleanText(m[1]))
  }
  return out
}
export function tooltips(raw,token,country,id){
  if(!/^r[0-9a-f]+$/.test(token)||!/^\w+\.\d+$/.test(id)||!/^\w+$/.test(country))return []
  const marker='VLET;'+token+';'+country+';'+id+';'
  const parts=raw.split(marker).slice(1)
  const result=[]
  const format=new RegExp('^(\\d+);(\\d+);vleBegin([\\s\\S]*?)vleEnd;'+token+';vleBegin([\\s\\S]*?)vleEnd;'+token+';END\\r?\\n')
  for(const part of parts){
    const m=format.exec(part)
    if(!m||!cleanText(m[3])||/VLE[THDRJPB1-7];|VLE-FLUSH/.test(m[0]))return []
    result.push({index:+m[1]+1,count:+m[2],text:cleanText(m[3]),description:cleanText(m[4])})
  }
  return result.sort((a,b)=>a.index-b.index)
}
export function eventHeader(raw,token,country,id){
  if(!/^\w+\.\d+$/.test(id))return null
  const [title]=grabFlagBlock(raw,'VLEH',token,country,id+';')
  const [description]=grabFlagBlock(raw,'VLED',token,country,id+';')
  return title||description?{...title?{title}:{},...description?{description}:{}}:null
}
export function riskEffect(e){
  return e.hidden||e.uncertain||e.effect==='trigger_event'||e.effect==='unexpanded'||
    e.effect?.startsWith('kill_population')||e.branches?.some(b=>b.kind?.startsWith('random'))||
    e.effect==='add_modifier'&&(!e.terms||!Object.keys(e.terms).length||Object.values(e.terms).some(x=>!Number.isFinite(x)))||
    ['value','amount','percent','days','months','years','multiplier'].some(k=>k in e&&!Number.isFinite(e[k]))
}
export function attachTooltips(options,rows){
  if(!options.length)return options
  const forcedSingle=options.length===1&&options[0].enabled
  const tips=rows.native
  const valid=tips?.length===options.length&&tips.every((t,i)=>t.index===i+1&&t.count===options.length&&
    (!options[i].selectable||options[i].label===t.text))
  return options.map((o,i)=>{
    const single=forcedSingle?{forcedSingle:true}:{}
    const tip=valid?tips[i]:null
    if(!tip?.description){
      if(forcedSingle)return {...o,...tip?{liveLabel:tip.text}:{},...single,effectSource:'scriptOnly'}
      return {...o,...tip?{liveLabel:tip.text}:{},effectSource:'scriptOnly',
        ...o.effects?.length||o.rejection?{}:{manual:true,uncertain:true}}
    }
    const list=o.effects??o.possibleEffects??[]
    const hasHidden=list.some(e=>e.hidden)
    const risk=list.some(riskEffect)
    const warnings=[...(o.warnings??[]).filter(w=>w!=='含条件、未知修正或动态数值，核对游戏提示'),
      ...hasHidden&&!o.rejection?['含隐藏效果，游戏悬停不显示']:[],
      ...risk?['存在需要核对的脚本效果，详见风险明细']:[]]
    const needsManual=!!o.rejection||risk||warnings.length>0||!o.selectable||!o.enabled
    const clean={...o,...single,liveLabel:tip.text,tooltip:tip.description,effectSource:'gameTooltip'}
    if(warnings.length)clean.warnings=[...new Set(warnings)]
    else delete clean.warnings
    if(needsManual){
      clean.manual=true
      clean.uncertain=true
    }else{
      delete clean.manual
      clean.uncertain=false
    }
    return clean
  })
}
