// The profile belongs to the current player country. An unset value inherits the client schedule.
export const options=[
  ['planningMonths','规划间隔',[[1,'每月'],[3,'每季'],[6,'半年'],[12,'每年']]],
  ['eventPolicy','事件处理',[['batch','集中处理'],['immediate','立即上报']]],
  ['eventSafetyDays','提前上报',[[1,'1 天'],[3,'3 天'],[5,'5 天'],[7,'7 天']]],
  ['maxPendingEvents','积压上限',[[3,'3 件'],[5,'5 件'],[8,'8 件'],[12,'12 件']]],
  ['mergeDays','合并窗口',[[0,'不合并'],[7,'7 天'],[15,'15 天']]],
  ['reports','游戏内战报',[[1,'开启'],[0,'关闭']]]
]
export function parsePanel(rows){
  const matches=rows.filter(r=>r[0]==='ui_slot')
  if(!matches.length)return
  const slots=options.map((_,i)=>matches.find(r=>r[1]===String(i)&&r.length===3)?.[2])
  if(matches.length!==options.length||slots.some(x=>!/^\d$/.test(x)))throw Error('游戏内配置回执不完整')
  const schedule={}
  let reports=true
  options.forEach(([key,,choices],i)=>{
    if(slots[i]==='0')return
    const item=choices[Number(slots[i])-1]
    if(!item)throw Error('未知的游戏内设置 '+key)
    if(key==='reports')reports=!!item[0]
    else schedule[key]=item[0]
  })
  return {schedule,reports}
}
export const reportFile='localization/simp_chinese/vle_digest_l_simp_chinese.yml'
export const blocks={ledger:128,story:32}
export const reportKeys=['country','period','coverage','archive',...Array.from({length:8},(_,i)=>'stat'+i),
  ...Object.entries(blocks).flatMap(([name,n])=>Array.from({length:n},(_,i)=>name+i))]
export function uiText(input,max=38){
  const text=String(input??'').normalize('NFC').replace(/[\p{C}\u2028\u2029"\\\[\]$#@{}|<>]/gu,' ').replace(/\s+/gu,' ').trim()
  return [...text].length<=max?text:[...text].slice(0,max-1).join('')+'…'
}
// Only the serializer may insert localization line breaks. Keep blocks together
// in the native scroll area and grow the batch size instead of losing old rows.
export function reportBody(data={}){
  const chunks={}
  for(const [key,count] of Object.entries(blocks)){
    const rows=data[key]??[],size=Math.max(key==='ledger'?6:1,Math.ceil(rows.length/count))
    for(let i=0;i<rows.length;i+=size){
      chunks[key+i/size]=rows.slice(i,i+size).map(lines=>lines.map(t=>uiText(t,500)).join('\\n')).join('\\n\\n')
    }
  }
  return 'l_simp_chinese:\n'+reportKeys.map(k=>' vle_digest_'+k+': "'+(chunks[k]??uiText(data[k]??(k==='country'?'NONE':'—'),90))+'"').join('\n')+'\n'
}
