export const petitions='government_petition_events.1',rice='tenpo_events.8'
export const traceFiles=['events/agitators_events/government_petition_events.txt','events/japan_events/ep2_tenpo_events.txt']
export function traceCopies(load,mod){
  const prefix=id=>'VLE6;'+id+';[THIS.GetCountry.GetTagName];[TimeKeeper.GetCurrentDate.GetString];'
  const line=(law,repeat)=>'debug_log = "'+prefix(petitions)+"[SCOPE.gsInterestGroup('government_petition_ig').GetName];[SCOPE.sLaw('government_petition_law').GetName];"+law+';'+repeat+';!"'
  const choice=repeat=>`if = {
        limit = { exists = scope:government_petition_law_2 }
        ${line("[SCOPE.sLaw('government_petition_law_2').GetName]",repeat)}
      }
      else = { ${line('-',repeat)} }`
  const extra=[`if = {
      limit = { is_player = yes exists = scope:government_petition_ig exists = scope:government_petition_law }
      if = {
        limit = { scope:government_petition_ig = { has_variable = government_petition_rejected } }
        ${choice(1)}
      }
      else = { ${choice(0)} }
    }`,`if = {
      limit = { is_player = yes exists = scope:tenpo_unrest_state_scope }
      debug_log = "${prefix(rice)}[SCOPE.sState('tenpo_unrest_state_scope').GetNameNoFormatting];!"
    }`]
  const copies=traceFiles.map((file,i)=>{
    const id=i?rice:petitions,src=load(file)
    const at=src.indexOf('\n'+id+' = {')
    const end=src.indexOf('\n}',at)
    const body=src.slice(at,end)
    const match=[...body.matchAll(/\n\timmediate = \{[\s\S]*?\n\t\}(?=\s*(?:cancellation_trigger|option) = \{)/g)]
    if(at<0||end<0||match.length!==1||!match[0][0].includes('save_scope_as = '+(i?'tenpo_unrest_state_scope':'government_petition_law')))
      throw Error('无法确认原版事件锚点 '+id)
    const offset=at+match[0].index+match[0][0].lastIndexOf('\n')
    return src.slice(0,offset)+'\n    '+extra[i]+src.slice(offset)
  })
  copies.forEach((text,i)=>mod(traceFiles[i],text))
}
export function traceLine(map,raw){
  const selected=raw.match(/VLE5;\w+;selected;(\w+);(\w+\.\d+);!/)
  if(selected)map.delete(selected[2]+'/'+selected[1])
  const match=raw.match(/VLE6;(\w+\.\d+);(\w+);([^;]+);([^\r\n]+?);!/)
  if(!match)return
  const [,id,country,date,body]=match,key=id+'/'+country
  const parts=body.replace(/\x15(?:!|[^\s\x15]+\s?)/g,'').split(';').map(x=>x.trim())
  if(![rice,petitions].includes(id))return
  map.set(key,{date,parts,ambiguous:map.get(key)?.date===date})
}
export function enrichEvent(poll,events,map,country){
  const same=events.filter(e=>e.id===poll.id)
  const trace=map.get(poll.id+'/'+country)
  const verified=same.length===1&&same[0].count===poll.count&&trace&&!trace.ambiguous&&trace.date===same[0].date&&trace.parts.every(Boolean)
  const base={...poll,context:null,warning:'现场作用域未核实，请核对弹窗'}
  if(!verified)return base
  if(poll.id===rice&&trace.parts.length===1)return {...poll,context:{state:trace.parts[0]}}
  const [petitioner,targetLaw,alternative,rejected]=trace.parts
  if(poll.id!==petitions||trace.parts.length!==4||!['0','1'].includes(rejected)||poll.count!==(alternative==='-'?2:3))return base
  const repeated=rejected==='1'
  return {...poll,title:petitioner+'向政府请愿',context:{petitioner,targetLaw,alternative:alternative==='-'?null:alternative,repeated},
    options:poll.options.map(o=>o.index===poll.count?{...o,repeated}:{...o,targetLaw:o.index===1?targetLaw:alternative})}
}
