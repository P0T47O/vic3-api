import fs from 'node:fs'
import {cleanText} from './event-tooltip.mjs'

const titles=JSON.parse(fs.readFileSync(new URL('./journal.json',import.meta.url)))
export function journalTiming(info){
  const {ageDays,timeoutDays,daysLeft}=info
  if(Number.isInteger(ageDays)&&ageDays>=0&&Number.isInteger(timeoutDays)&&timeoutDays>0)
    return {...info,daysLeft:Math.max(0,timeoutDays-ageDays),timeSource:'journal_entry_age'}
  return daysLeft===0?{...info,daysLeft:null}:info
}
export function journalReport(s){
  const entries=s.journal.map(id=>{
    const info=journalTiming(s.journalData?.[id]??{})
    const item={id,title:titles[id]??id,...info}
    if(id==='je_government_petition')return {...item,targetLaw:info.targetLaw??null,daysLeft:info.daysLeft??null,
      consequence:'请愿生效期间无法改组政府。撤销会令请愿失败。'}
    if(id==='je_ip4_coup'){
      const value=info.progress
      return {...item,title:titles[id]??'政变',timeoutDays:730,daysLeft:info.daysLeft??null,
        leaderStatus:info.leaderStatus??'unknown',goal:120,
        progressPct:Number.isFinite(value)?Math.round(value/120*10000)/100:null,
        success:'进度达到 120 触发 ip4_coup.2。可能取消在审法律，改组政府并实施政变方要求的法律。',
        failure:'进度降至 0、领袖死亡或流亡会令政变失败。到期未成也会结束。'}
    }
    return item
  })
  return {active:entries.map(x=>x.title),entries}
}
export function journalAlert(s,id){
  const entry=journalReport(s).entries.find(x=>x.id===id)
  return {type:'新增日志条目',value:id,urgent:true,...entry?{entry}:{}}
}

function grabFields(raw,prefix,token,country,suffix,fieldCount){
  if(!/^r[0-9a-f]+$/.test(token)||!/^\w+$/.test(country))return null
  const marker=prefix+';'+token+';'+country+';'+suffix
  const parts=raw.split(marker).slice(1)
  if(!parts.length)return null
  const seg='vleBegin([\\s\\S]*?)vleEnd;'+token+';'
  const format=new RegExp('^'+Array(fieldCount).fill(seg).join('')+'END\\r?\\n')
  const m=format.exec(parts[0])
  if(!m||/VLE[THDRJPB1-7];|VLE-FLUSH/.test(m[0]))return null
  return m.slice(1,1+fieldCount).map(cleanText)
}

export function parseJournalLive(rows,raw,token,country){
  const [header]=rows.filter(r=>r[0]==='journal_live')
  if(!header)return null
  const total=+header[1]
  const items=rows.filter(r=>r[0]==='je_row').map(([,pos,pct,timeout,progressing,btnCount,matched])=>({
    index:+pos+1,progressPct:+(+pct*100).toFixed(2),canTimeout:timeout==='1',progressing:progressing==='1',buttonsCount:+btnCount,
    ...matched==='1'?{matched:true}:{}
  })).sort((a,b)=>a.index-b.index)
  if(!Number.isInteger(total)||items.length!==total||items.some((x,i)=>x.index!==i+1||!Number.isFinite(x.progressPct)))
    throw Error('活跃日志列表回执不完整')
  for(const item of items){
    const suffix=(item.index-1)+';'
    const head=grabFields(raw,'VLEJ',token,country,suffix,3)
    if(head){
      const [name,timeoutText,statusDesc]=head
      if(name)item.title=name
      if(timeoutText)item.timeoutText=timeoutText
      if(statusDesc)item.status=statusDesc
    }
    const goal=grabFields(raw,'VLEJ2',token,country,suffix,2)
    if(goal){
      const [goalDesc,progressDesc]=goal
      if(goalDesc)item.goal=goalDesc
      if(progressDesc)item.progress=progressDesc
    }
    const [tip]=grabFields(raw,'VLEJD',token,country,suffix,1)??[]
    if(tip)item.tooltip=tip
  }
  const matchedEntries=items.filter(x=>x.matched)
  const detail=matchedEntries.length===1?matchedEntries:items.filter(x=>x.tooltip)
  const btnRows=rows.filter(r=>r[0]==='je_btn').map(([,btnPos,selected,enabled])=>{
    const suffix=btnPos+';'
    const [name='',possibleDesc='',effectDesc='']=grabFields(raw,'VLEB',token,country,suffix,3)??[]
    return {index:+btnPos+1,name:name||null,selected:selected==='1',enabled:enabled==='1',
      ...possibleDesc?{possibleDesc}:{},...effectDesc?{effectDesc}:{}}
  }).sort((a,b)=>a.index-b.index)
  if(btnRows.length&&detail.length===1)detail[0].buttons=btnRows
  for(const item of items)delete item.matched
  return items
}

export function mergeJournal(report,live){
  if(!live)return report
  const byTitle=new Map()
  for(const e of report.entries){
    if(!byTitle.has(e.title))byTitle.set(e.title,[])
    byTitle.get(e.title).push(e)
  }
  const used=new Set()
  const entries=live.map(l=>{
    const pool=(byTitle.get(l.title)??[]).filter(e=>!used.has(e))
    const base=pool.length===1?pool[0]:null
    if(base)used.add(base)
    return {...base,...l,title:l.title??base?.title}
  })
  for(const e of report.entries)if(!used.has(e))entries.push(e)
  return {active:entries.map(x=>x.title),entries}
}

export async function journalButton(entryArg,buttonArg,{readJournal,send}){
  const list=await readJournal()
  const byIndex=/^[1-9]\d?$/.test(String(entryArg))?list.entries.filter(e=>e.index===Number(entryArg)):[]
  const entryMatches=byIndex.length?byIndex:list.entries.filter(e=>e.id===entryArg||e.title===entryArg||titles[entryArg]===e.title)
  if(entryMatches.length!==1)throw Error('未找到唯一的活跃日志条目 '+entryArg)
  const target=entryMatches[0]
  if(!target.title||!Number.isInteger(target.index)||target.index<1||target.index>32||
    list.entries.filter(e=>e.title===target.title).length!==1)throw Error('日志身份不明确或超出可操作范围，未提交')
  const detail=await readJournal(target.index)
  const entry=detail.entries.find(e=>e.index===target.index)
  if(entry?.title!==target.title||entry.id!==target.id||detail.entries.filter(e=>e.title===target.title).length!==1)
    throw Error('日志条目已变化，未提交')
  if(!entry?.buttons?.length)throw Error('该日志条目没有可操作的脚本按钮')
  const btns=entry.buttons.filter(b=>String(b.index)===String(buttonArg)||b.name===buttonArg)
  if(btns.length!==1)throw Error('未找到唯一的日志按钮 '+buttonArg)
  const btn=btns[0]
  if(btn.index>16||entry.buttons.filter(b=>b.index===btn.index).length!==1)throw Error('按钮序号无效或重复，未提交')
  if(!btn.name)throw Error('未能读取按钮原生名称，禁止盲点')
  if(!btn.enabled)throw Error('日志按钮当前不可用：'+(btn.possibleDesc??btn.name))
  const receipt=await send({command:'journal_click',chosen:entry.title,index:String(entry.index),kind:btn.name,count:String(btn.index)})
  if(receipt.length!==1||receipt[0][0]!=='once')throw Error('日志按钮回执未确认，请先复核 journal，勿重复点击')
  const after=await readJournal(entry.index)
  return {clicked:true,entry:entry.title,button:btn.name,index:btn.index,after:after.entries.find(e=>e.title===entry.title&&e.id===entry.id)??null}
}

export async function petition(action='status',law,{journal,send}){
  if(!['status','withdraw'].includes(action))throw Error('用法 petition [status|withdraw 目标法律名称]')
  const current=async()=>{
    const entries=(await journal()).entries.filter(e=>e.id==='je_government_petition')
    if(entries.length>1)throw Error('当前请愿不唯一，停止操作')
    return entries[0]
  }
  const entry=await current()
  if(!entry||entry.abandoned)return {active:false,changed:false,entry}
  if(action==='withdraw'&&(!entry.targetLaw||law!==entry.targetLaw))throw Error('请先核对 petition 返回的目标法律全名，未撤销')
  const rows=await send({command:'petition_buttons'})
  const headers=rows.filter(r=>r[0]==='petition_buttons')
  const buttons=rows.filter(r=>r[0]==='petition_button')
  const discard=buttons.filter(r=>r[1]==='1')
  if(headers.length!==1||+headers[0][1]!==buttons.length||discard.length>1)throw Error('请愿按钮回执不完整，未撤销')
  const canWithdraw=discard[0]?.[2]==='1'
  if(action==='status')return {active:true,entry,canWithdraw}
  if(!canWithdraw)throw Error('撤销请愿按钮不可用')
  const check=await current()
  if(check?.targetLaw!==law||check.abandoned||check.petitioner!==entry.petitioner)throw Error('请愿已变化，未撤销')
  const receipt=await send({command:'petition_withdraw'})
  const after=await current()
  if(receipt.length!==1||receipt[0][0]!=='once'||after&&!after.abandoned)
    throw Error('请愿撤销结果未确认，请先核对 journal，勿重复操作')
  return {active:false,changed:true,withdrawn:law}
}
