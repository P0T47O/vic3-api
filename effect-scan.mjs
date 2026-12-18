import {fields} from './event-index.mjs'

const compact=s=>s.replace(/"(?:\\.|[^"\\])*"|#[^\n]*/g,m=>m.startsWith('#')?'':m).replace(/\s+/g,' ').trim()
const get=(rows,k)=>rows.find(([name])=>name===k)?.[1]
const meta=new Set(['ai_chance','default_option','highlighted_option','exclusive','trigger','limit','fallback','weight_modifier'])
const number=x=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(x)?Number(x):x
const nested=/^(?:scope:|var:|s:|c:|ig:|cu:|root\b|this\b|prev\b|owner\b|capital\b|leader\b|ruler\b|overlord\b|market\b|every_|random_|ordered_)/i
const times=new Set(['days','weeks','months','years','percent','amount','value','multiplier','chance','size','duration'])
const argsOf=children=>Object.fromEntries(children.filter(([k])=>k).map(([k,v,block])=>[k,block?compact(v):v]))

// Keep paths and numeric units. Do not add mutually exclusive outcomes or
// confuse AI option weights, preview-only effects and actual random draws.
export function scanEffects(source,{values={},scripts=new Map(),labels=new Map()}={}){
  const out=[]
  const resolve=x=>Object.hasOwn(values,x)?values[x]:number(x)
  function scan(rows,ctx={},depth=0){
    if(depth>24||out.length>=1500){
      if(!out.some(v=>v.effect==='unexpanded'))out.push({...ctx,effect:'unexpanded',uncertain:true})
      return
    }
    for(const [k,v,block,optional] of rows){
      if(!k||meta.has(k)||k==='name')continue
      const child=block?fields(v):[]
      const when=get(child,'limit')??get(child,'trigger')
      const descend=patch=>scan(child,{...ctx,...patch},depth+1)
      const path=branch=>({conditional:true,branches:[...(ctx.branches??[]),branch]})
      if(k==='show_as_tooltip'||k==='hidden_effect'){
        descend(k==='hidden_effect'?{hidden:true}:{previewOnly:true})
      }else if(k==='custom_tooltip'||k==='custom_description'){
        const key=block?get(child,'text'):v
        if(key)out.push({...ctx,effect:'tooltip',key,...labels.has(key)?{text:labels.get(key)}:{}})
        if(block)scan(child.filter(([name])=>!['text','subject','object'].includes(name)),ctx,depth+1)
      }else if(block&&['if','else_if','else','trigger_if','trigger_else','trigger_else_if','while'].includes(k)){
        descend(path({kind:k,...when?{condition:compact(when)}:{}}))
      }else if(block&&k==='random_list'){
        const items=child.filter(([name,,b])=>b&&name!=='modifier'&&name!=='trigger')
        const fixed=items.length>0&&items.every(([weight,body])=>Number.isFinite(resolve(weight))&&resolve(weight)>=0&&!fields(body).some(([p])=>['trigger','limit','modifier','weight_modifier'].includes(p)))
        const sum=fixed&&items.reduce((n,[w])=>n+resolve(w),0)
        for(const [w,body] of items){
          const entry=fields(body),weight=resolve(w),condition=get(entry,'trigger')??get(entry,'limit')
          const branch={kind:k,weight,...sum?{chancePct:+(weight*100/sum).toFixed(5)}:{dynamic:true},
            ...condition?{condition:compact(condition)}:{}}
          scan(entry.filter(([name])=>!['modifier','weight_modifier'].includes(name)),{...ctx,...path(branch)},depth+1)
        }
      }else if(block&&k==='random'){
        const rate=resolve(get(child,'chance'))
        const fixed=Number.isFinite(rate)&&!child.some(([key])=>key==='modifier')
        scan(child.filter(([key])=>!['chance','modifier'].includes(key)),{...ctx,...path({kind:k,...fixed?{chancePct:rate}:{dynamic:true,expression:compact(v)}})},depth+1)
      }else if(scripts.has(k)){
        const args=argsOf(child)
        const expanded=scripts.get(k).replace(/\$([\w]+)\$/g,(m,name)=>Object.hasOwn(args,name)?args[name]:m)
        if(ctx.via?.includes(k)||expanded.includes('$')||expanded.includes('[[')||!block&&v!=='yes'){
          out.push({...ctx,effect:k,args:block?args:v,uncertain:true})
        }else{
          const expandedRows=fields(expanded)
          if(!expandedRows.length)out.push({...ctx,effect:k,uncertain:true})
          else scan(expandedRows,{...ctx,via:[...(ctx.via??[]),k]},depth+1)
        }
      }else if(block&&(nested.test(k)||k==='currently_enacting_law'||k.startsWith('active_law:'))){
        const scope=ctx.scope?ctx.scope+' → '+k:k
        descend({scope,...when||optional||/^(random_|ordered_)/.test(k)?path({kind:k,...when?{condition:compact(when)}:{}}):{}})
      }else{
        const args=block?argsOf(child):k==='add_modifier'?{name:v}:{value:v}
        for(const key of Object.keys(args))if(times.has(key))args[key]=resolve(args[key])
        const unsafe=block&&(child.some(([, ,nested])=>nested)||Object.keys(args).length!==child.length||!child.length)
        const known=/^(?:add_modifier|remove_modifier|kill_population\w*|add_(?:radicals|loyalists|devastation|treasury|money|approval|relations|infamy|liberty_desire|debt|investment_pool|tax_waste|journal_entry|technology_progress)\w*|set_variable|remove_variable|trigger_event|change_relations|activate_law|add_enactment_\w+)$/.test(k)
        out.push({...ctx,...args,effect:k,...unsafe?{expression:compact(v)}:{},...unsafe||!known?{uncertain:true}:{}})
      }
    }
  }
  scan(typeof source==='string'?fields(source):source)
  return out
}
