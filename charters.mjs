import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {cleanText,grabFlagBlock} from './event-tooltip.mjs'

const kinds=['investment','trade','monopoly','industry','colonization']
const simple=k=>k==='investment'||k==='trade'
function check(ok,msg='授权回执不完整或冲突，请检查公司及模组版本'){if(!ok)throw Error(msg)}
function count(x){
  check(/^\d+$/.test(x)&&Number.isSafeInteger(+x))
  return +x
}
function bit(x){check(x==='0'||x==='1');return x==='1'}
const order=(a,b)=>a.target?.localeCompare(b.target)??0
export function parseCharters(rows,item,date,data,request){
  const remaining=new Set(rows.map((_,i)=>i))
  const take=key=>rows.filter((r,i)=>r[0]===key&&remaining.delete(i)).map(r=>r.slice(1))
  const blocks=(prefix,key)=>grabFlagBlock(rows.raw??'',prefix,rows.token,COUNTRY,key+';')
  const heads=take('charters_total')
  check(heads.length===1&&heads[0].length===6)
  const [type,name,day,used,limit,n]=heads[0]
  check(type===item.type&&name===item.name&&day===date,'授权公司或日期不符')
  const free={used:count(used),total:count(limit)}
  free.remaining=Math.max(0,free.total-free.used)
  const items=[]
  for(const kind of kinds){
    const key='charter_'+kind,summary=take(key)
    if(!summary.length)continue
    check(summary.length===1&&summary[0].length===(simple(kind)?3:4))
    const [title,cost,active,possible]=summary[0]
    check(title&&/^-?\d+(\.\d+)?$/.test(cost)&&Number.isFinite(+cost))
    const effects=blocks('VLEH',kind)
    const entry={kind,name:cleanText(title),authorityCost:+cost,cooldownMonths:data.charter?.[kind]?.cooldownMonths??null,
      effects:effects.length===1?effects[0]||null:null}
    for(const mode of ['grant','revoke']){
      const suffix=key+'_'+mode
      const expected=simple(kind)?Number(bit(active)===(mode==='revoke')):count(mode==='grant'?possible:active)
      const targets=take(suffix).map(r=>{
        check(r.length===(simple(kind)?1:2))
        const target=simple(kind)?null:r[0]
        if(!simple(kind))check(target&&(kind==='colonization'||/^building_\w+$/.test(target)))
        return {target,name:data.building?.[target]?.name??target,valid:bit(r.at(-1))}
      }).sort(order)
      check(targets.length===expected&&new Set(targets.map(x=>x.target)).size===expected,'授权目标缺失或重名')
      entry[mode==='grant'?'potential':'active']=targets
      if(request?.kind===kind&&request.mode===mode){
        const matches=take(suffix+'_desc'),target=targets.find(t=>t.target===request.target)
        if(target){
          check(matches.length===1&&matches[0].length===1&&matches[0][0]===type,'授权说明与公司不符')
          const desc=blocks('VLEK',kind+'_'+mode)
          target.description=desc.length===1?desc[0]||null:null
          target.descriptionRead=desc.length===1
        }else check(!matches.length)
      }
    }
    items.push(entry)
  }
  check(items.length===count(n)&&remaining.size===0)
  return {type,name,date,free,total:items.length,items}
}
function activeKeys(report){
  return report.items.flatMap(c=>c.active.map(t=>JSON.stringify([c.kind,t.target]))).sort()
}
export async function runCharter(op,args,{read,once,data,active,item,list}){
  const [,mode,kind,arg,last]=args
  const fields={chosen:item.type,label_0:item.name}
  if(op==='charters'){
    check(args.slice(1).every(x=>x==null),'用法 charters 公司')
    return parseCharters(await read('charters',fields),item,active.date,data)
  }
  check(['grant','revoke'].includes(mode)&&kinds.includes(kind),'用法 charter 公司 grant|revoke investment|trade|industry|monopoly|colonization [目标] [校验码]')
  const plain=simple(kind),stamp=plain?arg:last
  check(!plain||last==null,'投资权和贸易权无需目标')
  check(stamp==null||/^[a-f0-9]{16}$/.test(stamp),'请先省略校验码预览')
  let target=null
  if(!plain){
    check(typeof arg==='string'&&arg.trim(),'请指定 charters 返回的建筑键或州区名称')
    target=arg
    if(kind==='colonization'&&Object.hasOwn(data.state,arg))target=data.state[arg].name
  }
  const params={...fields,kind,index:mode,...plain?{}:{region:target}}
  const before=parseCharters(await read('charters',params),item,active.date,data,{kind,mode,target})
  const entry=before.items.find(c=>c.kind===kind)
  check(entry,'当前公司没有该类授权，请查 charters')
  const granted=entry.active.find(x=>x.target===target)
  const candidate=entry.potential.find(x=>x.target===target)
  check(!granted||!candidate,'同一授权同时出现在有效与候选列表，停止操作')
  const current=!!granted,selected=mode==='grant'?candidate:granted
  const preview={company:item.type,name:item.name,date:active.date,mode,kind,target,active:current,
    authorityCost:entry.authorityCost,free:before.free,cooldownMonths:entry.cooldownMonths,effects:entry.effects}
  if(!selected){
    if(mode==='grant'&&current||mode==='revoke'&&candidate)return {...preview,changed:false,valid:false}
    throw Error('目标未出现在原版授权列表，请查 charters 核对目标')
  }
  preview.valid=selected.valid
  preview.description=selected.description
  if(mode==='revoke'){
    const until=selected.description?.match(/(\d{4}年\s*\d{1,2}月\s*\d{1,2}日)\s*前\s*无法撤销/)
    preview.cooldownUntilText=until?.[1]??null
  }
  if(selected.valid&&selected.descriptionRead&&(selected.description||entry.effects))
    preview.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,preview,activeKeys(before)])).digest('hex').slice(0,16)
  if(stamp==null)return preview
  check(preview.stamp===stamp,'授权不可用、说明缺失或预览已变化，请重新查询')
  try{
    await once('charter_toggle',params)
    const owned=await list()
    check(owned.date===active.date&&owned.items.some(x=>x.type===item.type&&x.name===item.name),'公司或日期已变化')
    const after=parseCharters(await read('charters',fields),item,active.date,data)
    const key=JSON.stringify([kind,target]),keys=activeKeys(before)
    const expected=mode==='grant'?[...keys,key].sort():keys.filter(x=>x!==key)
    check(after.items.map(x=>x.kind).join()===before.items.map(x=>x.kind).join()&&
      JSON.stringify(activeKeys(after))===JSON.stringify(expected),'有效授权列表与预期不符')
    return {company:item.type,mode,kind,target,changed:true,confirmed:true,free:after.free,after:after.items.find(x=>x.kind===kind)}
  }catch(e){throw Error('授权结果未确认，请查 charters，勿重复提交。'+e.message)}
}
