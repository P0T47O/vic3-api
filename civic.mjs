export const civicOps=['decrees','decree','institutions','institution']

function check(ok,message='法令或机构回执不完整'){
  if(!ok)throw Error(message)
}
function number(v){
  const text=String(v).replace(/[, \u00a0\u202f]/g,'').replace('−','-')
  check(/^[+-]?\d+(\.\d+)?$/.test(text)&&Number.isFinite(+text))
  return +text
}
function count(v){
  check(/^\d+$/.test(String(v))&&+v<=256)
  return +v
}
function bool(v){
  check(v==='0'||v==='1')
  return v==='1'
}
function unique(items,key){
  check(new Set(items.map(x=>x[key])).size===items.length,'目标重复，停止操作')
}
function keyOf(catalog,index){
  const id=Object.keys(catalog).sort()[count(index)-1]
  check(id,'未识别的游戏名称，请核对模组版本及目录')
  return {id,name:catalog[id].name}
}
function collect(rows,type,width,n){
  const group=rows.filter(r=>r[0]===type)
  check(group.length===count(n)&&group.every(r=>r.length===width))
  return group
}

export function parseDecrees(rows,region,catalog){
  const [[,actual,authority,n,m]]=collect(rows,'decrees',5,1)
  check(actual===region&&rows.length===1+count(n)+count(m),'州名或法令总数不符')
  const group=(type,n,field)=>collect(rows,type,3,n).map(([,key,ok])=>({...keyOf(catalog,key),[field]:bool(ok)}))
  const active=group('active_decree',n,'canRemove'),available=group('possible_decree',m,'canIssue')
  unique([...active,...available],'id')
  return {region,authorityNet:number(authority),active,available}
}
export function parseInstitutions(rows,catalog){
  // 0.9.6 has only the net balance and the list length.
  const headers=rows.filter(r=>r[0]==='institutions')
  check(headers.length===1&&[3,6].includes(headers[0].length))
  const [,admin,...values]=headers[0],n=values.pop()
  const bureaucracyNet=number(admin)
  let costs={}
  if(values.length){
    const [totalLevels,factor,total]=values.map(number)
    check(totalLevels>=0)
    // The UI displays expenses as signed deltas. Expose positive costs.
    const baseCostPerLevel=Math.abs(factor)
    costs={totalLevels,baseCostPerLevel,totalCost:Math.abs(total),
      netAfterBaseLevelEstimate:Math.round((bureaucracyNet-baseCostPerLevel)*1e5)/1e5}
  }
  const levels=rows.filter(r=>r[0]==='investment')
  check(levels.every(r=>r.length===5))
  let expected=0
  const items=collect(rows,'institution',6,n).map(([,key,now,cap,cancel,total])=>{
    const identity=keyOf(catalog,key),level=count(now),maxLevel=count(cap),canStop=bool(cancel)
    const choices=levels.filter(r=>r[1]===key).map(([,k,v,target,valid])=>({
      level:count(v),target:bool(target),valid:bool(valid)
    }))
    expected+=count(total)
    check(choices.length===count(total))
    unique(choices,'level')
    const targets=choices.filter(v=>v.target)
    check(targets.length<=1&&(!canStop||targets.length===1),'机构目标等级未确认')
    const target=targets[0]?.level??level
    const allowed=choices.filter(v=>v.valid&&v.level>=1&&v.level<=maxLevel&&v.level!==level&&v.level!==target)
      .map(v=>v.level).sort((x,y)=>x-y)
    return {...identity,level,maxLevel,target,canStop,allowed}
  })
  check(levels.length===expected&&rows.length===1+items.length+expected)
  unique(items,'id')
  return {bureaucracyNet,...costs,items}
}
export async function runCivic(op,[a,b,c,...more],{data,resolve,read,once,int}){
  check(more.every(x=>x==null),'多余参数')
  const commit=async(command,params,verify)=>{
    try{
      await once(command,params)
      return await verify()
    }catch(e){throw Error('操作结果未确认，请重新查询，勿重复提交。'+e.message)}
  }
  if(op==='decrees'||op==='decree'){
    let region
    try{region=resolve('state',a).name}catch{
      check(typeof a==='string'&&/^[\p{L}· -]{1,60}$/u.test(a),'请指定州名')
      region=a
    }
    const query=async()=>parseDecrees(await read('decrees',{region}),region,data.decree)
    if(op==='decrees'){check(b==null&&c==null,'用法 decrees 州');return query()}
    check(c==='on'||c==='off','用法 decree 州 法令 on|off')
    const {id,name}=resolve('decree',b),on=c==='on'
    const before=await query()
    const active=s=>s.active.find(x=>x.id===id)
    const result=(s,changed)=>({region,id,name,active:on,changed,authorityNet:s.authorityNet})
    if(!!active(before)===on)return result(before,false)
    check(on?before.available.find(x=>x.id===id)?.canIssue:active(before).canRemove,'当前州无法执行该法令操作')
    return commit('decree_'+c,{region,kind:name},async()=>{
      const after=await query()
      check(!!active(after)===on,'法令状态不符')
      return result(after,true)
    })
  }
  const query=async()=>parseInstitutions(await read('institutions'),data.institution)
  if(op==='institutions'){check(a==null&&b==null&&c==null,'用法 institutions');return query()}
  check(c==null,'用法 institution 机构 等级|stop')
  const {id,name}=resolve('institution',a)
  const stop=b==='stop',target=stop?null:int(b,10)
  const status=async()=>{
    const {items,...budget}=await query()
    const item=items.find(x=>x.id===id)
    check(item,'当前国家没有该机构')
    return {...item,...budget}
  }
  const before=await status()
  if(stop?!before.canStop:before.target===target)return {...before,changed:false}
  if(!stop&&!before.allowed.includes(target)){
    const hint=target>before.level&&before.baseCostPerLevel!=null?
      '，行政净额 '+before.bureaucracyNet+'，每级基础成本 '+before.baseCostPerLevel+'，具体限制请核对游戏提示':''
    throw Error('目标等级不可用'+hint+(before.canStop?'，取消当前调整请用 stop':''))
  }
  return commit(stop?'institution_stop':'institution_set',{kind:name,...stop?{}:{index:String(target)}},async()=>{
    const after=await status()
    check(stop?!after.canStop&&after.target===after.level:after.target===target,'机构目标不符')
    return {...after,changed:true}
  })
}
