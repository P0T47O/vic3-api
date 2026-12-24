import fs from 'node:fs'
import path from 'node:path'
import {letters} from './bindings.mjs'

// Shallow Clausewitz assignments. Nested option scopes cannot become extra options.
export function fields(body){
  const result=[]
  const token=/"(?:\\.|[^"\\])*"|#[^\n]*|\?=|[{}=]|[^\s{}=#"?]+|\?/g
  let key,eq,depth=0,start
  for(const m of body.matchAll(token)){
    const s=m[0]
    if(s.startsWith('#'))continue
    if(s==='{'){
      if(depth++===0)start=m.index+1
    }else if(s==='}'){
      if(--depth===0){
        if(key&&eq)result.push([key,body.slice(start,m.index),true,eq==='?='])
        key=null;eq=false
      }
    }else if(!depth){
      if(s==='='||s==='?=')eq=s
      else if(eq){
        result.push([key,s.replace(/^"|"$/g,''),false])
        key=null;eq=false
      }else key=s
    }
  }
  return result
}
const value=(rows,key)=>rows.find(([k,_,nested])=>k===key&&!nested)?.[1]
const short=s=>s?.replace(/\[[^\]]+\]/g,'…').replace(/#[\w!]+ ?/g,'').replace(/\\n/g,' ').trim().slice(0,94)
function hints(rows,loc,depth=0){
  const result=new Set()
  for(const [k,v,nested] of rows){
    if(!k||/^(name|ai_chance|trigger|limit|default_option|highlighted_option|show_as_tooltip|flavor|custom_tooltip)$/.test(k))continue
    if(nested&&depth<5){
      const child=fields(v)
      if(/^(if|else_if|else|random_list|random|hidden_effect|\d+|scope:.*|root|owner|s:.*|c:.*|every_.*|random_.*)$/.test(k)){
        for(const x of hints(child,loc,depth+1))result.add(x)
      }else{
        const name=value(child,'name')??value(child,'id')
        const val=value(child,'value')??value(child,'amount')
        const label=short(loc.get(name))||name
        result.add([k,label,val].filter(Boolean).join(' '))
      }
    }else if(!nested)result.add(k+' '+v)
    if(result.size>=5)break
  }
  return [...result].slice(0,5)
}

// Postponing a live window may outlive its named scopes. Only opt in when
// all display keys can be resolved to static text at build time.
export function staticWindow(id,rows,choices,loc){
  if(['treaty_of_london_events.2','lobby_events.11','agitators_election_events.1'].includes(id))return false
  const simple=key=>!!key&&!!loc.get(key)?.trim()&&!/[\[\]$]/.test(loc.get(key))
  if(!choices.every(o=>simple(value(o,'name'))))return false
  for(const [field,suffix] of [['title','t'],['desc','d'],['flavor','f']]){
    const parts=rows.filter(r=>r[0]===field)
    if(parts.length>1||parts.some(r=>r[2]))return false
    const key=parts[0]?.[1]??id+'.'+suffix
    if(field==='flavor'&&!parts.length&&!loc.has(key))continue
    if(!simple(key))return false
  }
  return true
}
export function parseEvents(source,loc=new Map()){
  const events={}
  for(const [id,body] of fields(source)){
    if(!/^\w+\.\d+$/.test(id))continue
    const rows=fields(body)
    if(value(rows,'hidden')==='yes')continue
    const choices=rows.filter(([k])=>k==='option').map(([,v])=>fields(v))
    if(!choices.length)continue
    const title=value(rows,'title')||id+'.t'
    const options=choices.map(rows=>{
      const key=value(rows,'name')
      const raw=loc.get(key)
      const letter=letters.find(l=>id+'.'+l===key)
      const entry={key,label:short(raw)||key||'动态选项',hints:hints(rows,loc)}
      if(rows.some(([k])=>k==='trigger'))entry.conditional=true
      if(letter&&raw&&!/[\[\]$#\\]/.test(raw)&&raw.trim())entry.letter=letter
      return entry
    })
    for(const o of options)if(options.filter(x=>x.label===o.label||x.key===o.key).length!==1)delete o.letter
    events[id]={title:short(loc.get(title))||id,options,...staticWindow(id,rows,choices,loc)?{staticWindow:true}:{}}
  }
  return events
}

export function indexEvents(game,load){
  const all=(dir,ext)=>fs.readdirSync(path.join(game,dir),{recursive:true})
    .filter(f=>f.endsWith(ext)).sort().map(f=>dir+'/'+f)
  const loc=new Map(),events={}
  for(const f of all('localization/simp_chinese','.yml'))
    for(const [,k,v] of load(f).matchAll(/^\s*([\w.]+):\d*\s*"((?:\\.|[^"\\])*)"/gm))loc.set(k,v)
  for(const f of all('events','.txt'))Object.assign(events,parseEvents(load(f),loc))
  if(!Object.keys(events).length)throw Error('事件索引为空')
  return events
}
