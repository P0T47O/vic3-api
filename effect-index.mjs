import fs from 'node:fs'
import path from 'node:path'
import {fields} from './event-index.mjs'
import {scanEffects} from './effect-scan.mjs'
import {pathToFileURL,fileURLToPath} from 'node:url'

const levies=['very_low','low','medium','high','very_high']
const scalar=x=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x)?+x:x
const simple=rows=>Object.fromEntries(rows.filter(([k,,block])=>!block&&k&&k!=='icon').map(([k,v])=>[k,scalar(v)]))
const get=(rows,k)=>rows.find(([key])=>key===k)?.[1]
export function indexEffects(game,load){
  const data={modifiers:{},amendments:{},laws:{},options:{},after:{},immediate:{}},values={},scripts=new Map(),labels=new Map()
  const visit=(dir,fn)=>{
    for(const file of fs.readdirSync(path.join(game,dir),{recursive:true}).filter(x=>x.endsWith('.txt')).sort()){
      for(const row of fields(load(dir+'/'+file)))fn(...row)
    }
  }
  visit('common/script_values',(id,value,nested)=>{if(id&&!nested&&typeof scalar(value)==='number')values[id]=+value})
  visit('common/scripted_effects',(id,body,block)=>{if(id&&block)scripts.set(id,body)})
  const dir='localization/simp_chinese'
  for(const file of fs.readdirSync(path.join(game,dir),{recursive:true}).filter(x=>x.endsWith('.yml')).sort()){
    for(const [,key,value] of load(dir+'/'+file).matchAll(/^\s*([\w.]+):\d*\s*"((?:\\.|[^"\\])*)"/gm))labels.set(key,value)
  }
  const title=(id,depth=0)=>{
    const text=labels.get(id)
    if(!text||depth>4)return id
    return text.replace(/\$([\w.]+)\$|\[(concept_\w+)\]/g,(_,a,b)=>title(a??b,depth+1))
  }
  data.units={}
  visit('common/modifier_type_definitions',(id,body,nested)=>{
    if(!id||!nested)return
    const rows=fields(body)
    data.units[id]={name:title(id),unit:get(rows,'percent')==='yes'?'%':get(rows,'prefix')==='MONEY_PREFIX'?'£':''}
  })
  visit('common/static_modifiers',(id,body,nested)=>{
    if(nested&&id){
      const list=fields(body)
      data.modifiers[id]={name:title(id),terms:simple(list),...list.some(r=>r[2])?{partial:true}:{}}
    }
  })
  visit('common/laws',(id,body,nested)=>{
    if(!nested||!id?.startsWith('law_'))return
    const rows=fields(body)
    const effects=rows.filter(([k,,block])=>block&&k==='modifier').map(([,v])=>simple(fields(v)))
    const item={modifiers:Object.assign({},...effects),institution:get(rows,'institution')}
    if(get(rows,'group')==='lawgroup_taxation')item.taxRates=levies.map(level=>simple(fields(get(rows,'tax_modifier_'+level)??'')))
    data.laws[id]=item
  })
  const scan=rows=>scanEffects(rows,{values,scripts,labels})
  if(fs.existsSync(path.join(game,'common/amendments')))visit('common/amendments',(id,body,block)=>{
    if(!block||!/^amendment_\w+$/.test(id))return
    const item={name:title(id),groups:{}}
    for(const [k,v,nested] of fields(body)){
      if(!nested)continue
      if(['modifier','sponsor_modifier','institution_modifier'].includes(k)||k.startsWith('tax_modifier_')){
        const rows=fields(v)
        const terms=simple(rows)
        for(const key of Object.keys(terms)){
          if(Object.hasOwn(values,terms[key]))terms[key]=values[terms[key]]
          if(!Number.isFinite(terms[key]))item.partial=true
        }
        if(Object.keys(terms).length!==rows.length||item.groups[k])item.partial=true
        item.groups[k]=terms
      }else if(k==='on_activate'||k==='on_deactivate'){
        item[k]=scan(v)
        item.partial=true
      }
    }
    data.amendments[id]=item
  })
  visit('events',(id,body,nested)=>{
    if(!nested||!/^\w+\.\d+$/.test(id))return
    const entries=fields(body)
    if(get(entries,'hidden')==='yes'||!entries.some(([k])=>k==='option'))return
    data.options[id]=entries.filter(([k])=>k==='option').map(([,v])=>{
      const rows=fields(v)
      return {key:rows.find(([name,,block])=>name==='name'&&!block)?.[1],effects:scan(rows)}
    })
    for(const k of ['immediate','after']){
      const raw=get(entries,k)
      if(raw)data[k][id]=scan(raw)
    }
  })
  const all=[...Object.values(data.options).flatMap(arr=>arr.flatMap(o=>o.effects)),...Object.values(data.after).flat(),...Object.values(data.immediate).flat()]
  const used=new Set(all.filter(x=>x.effect==='add_modifier').map(x=>x.name))
  for(const id of Object.keys(data.modifiers))if(!used.has(id))delete data.modifiers[id]
  return data
}
export function writeEffects(folder,data){
  const {modifiers,laws,options,after,immediate,units,amendments}=data
  const offsets={},chunks=[]
  let start=0
  for(const [id,choices] of Object.entries(options)){
    const part=Buffer.from(JSON.stringify({id,choices,after:after[id],immediate:immediate[id]})+'\n')
    offsets[id]=[start,part.length]
    start+=part.length
    chunks.push(part)
  }
  fs.writeFileSync(path.join(folder,'effects.ndjson'),Buffer.concat(chunks))
  fs.writeFileSync(path.join(folder,'effects.json'),JSON.stringify({modifiers,laws,offsets,units,amendments}))
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const game=process.env.VIC3_GAME||'C:/Program Files (x86)/Steam/steamapps/common/Victoria 3/game'
  writeEffects(fileURLToPath(new URL('.',import.meta.url)),indexEffects(game,f=>fs.readFileSync(path.join(game,f),'utf8').replace(/^\uFEFF/,'')))
}
