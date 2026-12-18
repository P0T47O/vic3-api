import fs from 'node:fs'
import path from 'node:path'
export function domains(game,load,out){
  const names=new Map()
  function files(dir,ext){
    return fs.readdirSync(path.join(game,dir),{recursive:true}).filter(f=>f.endsWith(ext)).map(f=>path.join(dir,f))
  }
  for(const f of files('localization/simp_chinese','.yml')){
    for(const [,k,v] of load(f).matchAll(/^[ \t]*(\w+):\d*\s*"([^"]+)"/gm))names.set(k,v)
  }
  const label=k=>{
    let value=names.get(k)??k
    for(let i=0;i<4&&/^\$\w+\$$/.test(value);i++)value=names.get(value.slice(1,-1))??value
    return value
  }
  const costs=new Map([...load('common/script_values/building_values.txt').matchAll(/^\s*(construction_cost_\w+)\s*=\s*(\d+)\b/gm)].map(([,k,v])=>[k,+v]))
  const data={building:{},tech:{},law:{},state:{},method:{},group:{},country:{},goods:JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url)))}
  for(const f of files('common/country_definitions','.txt')){
    for(const [,tag] of load(f).matchAll(/^([A-Z0-9]{3})\s*=\s*\{/gm))data.country[tag]={name:names.get(tag)??tag}
  }
  for(const f of files('common/production_method_groups','.txt')){
    for(const [,id,body] of load(f).replace(/#[^\n]*/g,'').matchAll(/^(pmg_\w+)\s*=\s*\{([\s\S]*?)^\}/gm)){
      const methods=body.match(/\bproduction_methods\s*=\s*\{([^}]*)\}/)?.[1].match(/\bpm_\w+/g)??[]
      data.group[id]={name:label(id),methods}
      for(const k of methods)data.method[k]={name:label(k)}
    }
  }
  for(const [type,dir] of Object.entries({building:'buildings',tech:'technology/technologies',law:'laws'})){
    for(const f of files('common/'+dir,'.txt')){
      for(const [,id,body] of load(f).replace(/#[^\n]*/g,'').matchAll(/^(\w+)\s*=\s*\{([\s\S]*?)^\}/gm)){
        const group=body.match(/\bgroup\s*=\s*(lawgroup_\w+)/)?.[1]
        const category=body.match(/\bcategory\s*=\s*(\w+)/)?.[1]
        if(type==='law'&&(!id.startsWith('law_')||!group)||type==='tech'&&!category||type==='building'&&!id.startsWith('building_'))continue
        data[type][id]={name:names.get(id)??id,...type==='tech'?{category,era:Number(body.match(/\bera\s*=\s*era_(\d+)/)?.[1])}:type==='law'?{group}:{}}
        if(type==='building'){
          const cost=body.match(/\brequired_construction\s*=\s*(\w+)/)?.[1]
          const baseCost=costs.get(cost)??Number(cost)
          if(baseCost>0)data.building[id].baseCost=baseCost
        }
        if(type==='building')data.building[id].groups=body.match(/\bproduction_method_groups\s*=\s*\{([^}]*)\}/)?.[1].match(/\bpmg_\w+/g)??[]
      }
    }
  }
  for(const [k,name] of names)if(/^STATE_[A-Z_]+$/.test(k))data.state[k]={name}
  for(const type of ['institution','decree']){
    const ids=new Set()
    for(const file of files('common/'+type+'s','.txt')){
      for(const [,id] of load(file).matchAll(/^(\w+)\s*=\s*\{/gm))if(id.startsWith(type+'_'))ids.add(id)
    }
    data[type]=Object.fromEntries([...ids].sort().map(id=>[id,{name:label(id)}]))
    if(!ids.size)throw Error('未能索引 '+type)
  }
  if(!data.law.law_free_trade||!data.tech.railways||!data.building.building_steel_mill||!data.state.STATE_WALLONIA)throw Error('游戏目录数据不完整')
  fs.writeFileSync(out?path.join(out,'domains.json'):new URL('./domains.json',import.meta.url),JSON.stringify(data,null,2))
}

