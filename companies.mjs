import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {cleanText,grabFlagBlock} from './event-tooltip.mjs'

import {companyFilters} from './company-filters.mjs'
import {runCharter} from './charters.mjs'
export const companyOps=['companies','company','companyInfo','companyCandidates','companySearch','companyFilter','createCompany','removeCompany','charters','charter']
const check=(ok,msg='公司回执不完整或冲突，请保持暂停并检查公司面板')=>{if(!ok)throw Error(msg)}
const bit=s=>s==='1'||s==='0'
const natural=s=>/^\d+$/.test(s)&&Number.isSafeInteger(+s)
const number=s=>/^-?\d+(\.\d+)?$/.test(s)&&Number.isFinite(+s)
function ordered(rows,index,count){
  check(natural(count)&&rows.length===+count)
  rows.sort((a,b)=>+a[index]-b[index])
  check(rows.every((r,i)=>natural(r[index])&&+r[index]===i))
  return rows
}
export function parseCompanies(rows,candidate,catalog,chosen){
  const key=candidate?'company_candidates':'companies'
  const group=suffix=>rows.filter(r=>r[0]===key+'_'+suffix)
  const totals=group('total'),items=group('item'),industries=group('industry'),details=group('desc')
  const profiles=group('profile'),extensions=group('extension'),goods=group('prestige'),hq=group('hq')
  check(totals.length===1&&totals[0].length>=4&&rows.length===1+items.length+industries.length+details.length+profiles.length+extensions.length+goods.length+hq.length)
  check(profiles.length<=1&&(profiles.length||!extensions.length&&!goods.length&&!hq.length))
  const [,date,total,open,...flags]=totals[0]
  const keys=Object.keys(companyFilters)
  check(!flags.length||candidate&&flags.length===keys.length&&flags.every(bit))
  const filters=flags.length?Object.fromEntries(keys.map((k,i)=>[k,flags[i]==='1'])):null
  check(date&&bit(open)&&(!candidate||open==='1'))
  const types=new Set(items.map(r=>r[1]))
  check(types.size===items.length&&industries.every(r=>types.has(r[1])),'公司类型重名或产业不匹配，停止操作')
  const result=ordered(items,candidate?2:4,total).map(r=>{
    const type=r[1],index=candidate?2:4
    const [,can,count]=r.slice(index)
    check(type&&bit(can)&&(candidate?r.length===5:[11,13].includes(r.length)))
    const matches=Object.keys(catalog).filter(k=>catalog[k].name===type)
    const buildings=ordered(industries.filter(x=>x[1]===type),3,count).map(row=>{
      const [,,building,,levels,additional]=row
      check(/^building_\w+$/.test(building)&&(candidate?row.length===4:
        natural(levels)&&(row.length===5||row.length===6&&bit(additional))))
      return {building,...candidate?{}:{levels:+levels},...additional==null?{}:{additional:additional==='1'}}
    })
    check(new Set(buildings.map(x=>x.building)).size===buildings.length)
    const base={type,id:matches.length===1?matches[0]:null,buildings}
    if(candidate)return {...base,canCreate:can==='1'}
    const [prosperity,target,change,profit,...status]=r.slice(7)
    check(status.every(bit))
    check(r[2]&&r[3]&&[prosperity,target,change,profit].every(number))
    return {...base,name:r[2],productivity:cleanText(r[3]),prosperity:+prosperity,
      targetProsperity:+target,prosperityChange:+change,profit:+profit,canRemove:can==='1',
      prosperous:status.length?status[0]==='1':null,producingPrestigeGoods:status.length?status[1]==='1':null}
  })
  if(profiles.length){
    const [,name,n,m,dlc]=profiles[0],item=result.find(x=>x.type===name)
    check(profiles[0].length===5&&chosen&&item&&name===chosen&&bit(dlc)&&hq.length===(candidate?0:1))
    if(!candidate){
      check(hq[0].length===2&&hq[0][1])
      item.headquarters=cleanText(hq[0][1])
    }
    const values=(list,count)=>ordered(list,2,count).map(r=>{check(r.length===3&&r[1]);return cleanText(r[1])})
    item.potentialBuildings=values(extensions,n)
    check(item.potentialBuildings.every(k=>/^building_\w+$/.test(k)))
    item.prestigeGoods=values(goods,m)
    item.charterDlc=dlc==='1'
    item.effects={}
    for(const key of ['prosperity','throughput','construction']){
      const blocks=grabFlagBlock(rows.raw??'','VLEF',rows.token,COUNTRY,key+';')
      item.effects[key]=blocks.length===1?blocks[0]||null:null
    }
  }
  const descriptions=grabFlagBlock(rows.raw??'','VLEC',rows.token,COUNTRY)
  if(chosen&&details.length===1&&details[0].length===2&&details[0][1]===chosen&&descriptions.length===1&&descriptions[0]){
    const item=result.find(x=>x.type===chosen)
    if(item)item.description=descriptions[0]
  }
  return {date,panelOpen:open==='1',scope:candidate?'filtered':'owned',...(candidate?{filters}:{}),total:+total,items:result}
}

export async function runCompany(op,args,{read,act,once,data}){
  const [input,stamp]=args
  const create=op==='createCompany',write=create||op==='removeCompany'
  const candidates=create||op==='companyCandidates'
  const filter=op==='companyFilter',search=op==='companySearch'
  const charter=op==='charter'||op==='charters'
  check(args.slice(charter?5:write||filter||search?2:op==='companies'?0:1).every(x=>x==null),'公司命令参数过多')
  if(write)check(stamp==null||typeof stamp==='string'&&/^[0-9a-f]{16}$/.test(stamp),'请先省略校验码查看公司操作预览')
  check(data.company,'请先重新构建公司目录')
  const list=async(candidate=false,chosen)=>{
    const rows=await read(candidate?'company_candidates':'companies',chosen?{chosen}:{})
    return parseCompanies(rows,candidate,data.company,chosen)
  }
  if(op==='companies')return list()
  if(filter||search){
    const mode=args[1]
    if(filter)check(input==null&&mode==null||Object.hasOwn(companyFilters,input)&&['on','off'].includes(mode),'请用 companyFilter 查询筛选键，再指定键和 on 或 off')
    if(search)check((input==null||typeof input==='string'&&input.trim())&&(mode==null||['all','available','blocked'].includes(mode)),'用法 companySearch [名称、ID 或产业键] [all|available|blocked]')
    const active=await list()
    if(!active.panelOpen)await act('companies_open')
    const before=await list(true)
    check(active.date===before.date,'游戏日期已变化，请重新查询')
    if(search){
      const query=input==='*'?'':input?.trim().toLowerCase()??''
      const items=before.items.filter(x=>(!mode||mode==='all'||x.canCreate===(mode==='available'))&&
        [x.type,x.id,...x.buildings.map(b=>b.building)].some(s=>s?.toLowerCase().includes(query)))
      return {...before,panelTotal:before.total,total:items.length,items}
    }
    check(before.filters,'当前模组未返回筛选状态，请同步更新模组')
    const summary=({date,filters,total})=>({date,filters,total})
    if(input==null||before.filters[input]===(mode==='on'))return {...summary(before),attempted:false}
    try{
      await act('company_filter',{chosen:input,kind:mode})
      const after=await list(true)
      check(after.date===before.date&&after.filters?.[input]===(mode==='on'),'原版筛选状态未达到预期')
      return {...summary(after),attempted:true,confirmed:true,before:summary(before)}
    }catch(e){
      const error=Error('筛选变更未确认，请用 companyFilter 核对，勿直接重试。'+e.message)
      error.details={before:summary(before)}
      throw error
    }
  }
  const allCandidates=op==='companyCandidates'&&input==null
  check(allCandidates||typeof input==='string'&&input.trim(),'请输入公司名称或 company_ 开头的类型 ID')
  const key=Object.hasOwn(data.company,input)?input:null
  const label=key?data.company[key].name:input
  const catalog=id=>{
    const entry=data.company[id]
    const names=ids=>ids.map(building=>({building,name:data.building?.[building]?.name??building}))
    return {id,...entry,buildings:names(entry.buildings),potentialBuildings:names(entry.potentialBuildings??[])}
  }
  if(op==='companyInfo'){
    const ids=key?[key]:Object.keys(data.company).filter(k=>data.company[k].name===label)
    check(ids.length===1,'请用 list company 搜索唯一公司类型 ID')
    return {source:'catalog',...catalog(ids[0])}
  }
  const enrich=item=>item.id?{...item,catalog:catalog(item.id)}:item
  if(key)check(Object.values(data.company).filter(x=>x.name===label).length===1,'公司类型目录存在同名项，无法按 ID 唯一定位')
  const active=await list()
  const pick=(report,value)=>{
    const hits=report.items.filter(x=>x.type===value||!key&&x.name===value)
    check(hits.length===1,report.scope==='filtered'?'候选中没有唯一匹配项，请核对公司面板筛选条件':'本国公司中没有唯一匹配项')
    return hits[0]
  }
  if(charter)return runCharter(op,args,{read,once,data,active,item:pick(active,label),list})
  let item
  if(candidates){
    if(!active.panelOpen)await act('companies_open')
    const choices=await list(true,label)
    check(active.date===choices.date,'游戏日期已变化，请重新查询')
    if(allCandidates)return choices
    item=enrich(pick(choices,label))
    if(!write)return item
    check(!active.items.some(x=>x.type===item.type),'该类型公司已经存在')
  }else{
    const selected=pick(active,label)
    const detail=await list(false,selected.type)
    check(detail.date===active.date&&detail.total===active.total&&detail.items.every(x=>active.items.some(y=>y.type===x.type&&y.name===x.name)),'公司列表已变化，请重新查询')
    item=enrich(pick(detail,selected.type))
    check(item.name===selected.name&&item.type===selected.type)
    if(op==='company'){
      const {description,...info}=item
      return info
    }
  }
  const preview={action:op,date:active.date,company:item}
  const types=active.items.map(x=>x.type).sort()
  if((create?item.canCreate:item.canRemove)&&item.description)
    preview.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,preview,types])).digest('hex').slice(0,16)
  if(stamp==null)return preview
  check(stamp===preview.stamp,'公司操作不可用、说明缺失或预览已变化，请重新核对')
  try{
    await once(create?'company_create':'company_remove',{chosen:item.type})
    const after=await list()
    const expected=create?[...types,item.type].sort():types.filter(t=>t!==item.type)
    check(after.date===active.date&&JSON.stringify(after.items.map(x=>x.type).sort())===JSON.stringify(expected),'本国公司列表与预期不符')
    return {action:op,date:after.date,changed:true,confirmed:true,total:after.total,
      company:create?after.items.find(x=>x.type===item.type):item}
  }catch(e){throw Error('公司操作结果未确认，请用 companies 复查，勿重复提交。'+e.message)}
}
