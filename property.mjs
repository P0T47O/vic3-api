import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {grabFlagBlock,cleanText} from './event-tooltip.mjs'

export const propertyOps=['incorporation','incorporate','ownership','privatize','nationalize','nationalizeQuote']
function check(ok,msg='州或所有权回执不完整，停止操作'){
  if(!ok)throw Error(msg)
}
const natural=x=>/^\d+$/.test(x)&&Number.isSafeInteger(+x)
const decimal=x=>/^-?\d+(?:\.\d+)?$/.test(x)&&Number.isFinite(+x)
const flags=(...xs)=>xs.every(x=>x==='0'||x==='1')
function unique(rows,key,size){
  const matches=rows.filter(r=>r[0]===key)
  check(matches.length===1&&matches[0].length===size)
  return matches[0].slice(1)
}
export function parseIncorporation(rows){
  const [total]=unique(rows,'incorporation_total',2)
  const states=rows.filter(r=>r[0]==='incorporation')
  const times=rows.filter(r=>r[0]==='incorporation_time')
  check(natural(total)&&+total===states.length&&states.length+times.length+1===rows.length)
  check(new Set(states.map(r=>r[1])).size===states.length,'州名重复，无法唯一定位')
  check(times.length===states.filter(r=>r[5]==='1').length)
  return states.map(row=>{
    const [,region,cost,progress,done,busy,can]=row
    check(row.length===7&&region&&decimal(cost)&&decimal(progress)&&flags(done,busy,can)&&!(+done&&+busy))
    const remaining=times.filter(r=>r[1]===region)
    check(remaining.length===+busy&&remaining.every(r=>r.length===3&&r[2]))
    return {region,bureaucracyCost:+cost,progress:+progress,incorporated:!!+done,incorporating:!!+busy,
      canIncorporate:!!+can&&!+done&&!+busy,timeLeft:remaining.length?cleanText(remaining[0][2]):null}
  })
}
export function parseOwnership(rows,target){
  if(rows.length===1&&rows[0][0]==='ownership_missing'&&rows[0][1]===target.region)
    throw Error(target.region+' 未找到已建建筑 '+target.kind+'，请用 site 核对州和建筑类型')
  const [region,kind,level,date,sale,toggle,buy,count]=unique(rows,'ownership',9)
  if(region===target.region&&(!kind||kind===target.kind)&&level==='0'&&count==='0')
    throw Error(region+' 未找到已建建筑 '+target.kind+'，请用 site 核对州和建筑类型')
  check(region===target.region&&kind===target.kind&&natural(level)&&+level>0&&date&&flags(sale,toggle,buy)&&natural(count))
  const owners=rows.filter(r=>['owner_public','owner_private'].includes(r[0])).map(row=>{
    const [type,r,k,country,index,levels]=row
    check(row.length===6&&r===region&&k===kind&&/^\w+$/.test(country)&&natural(index)&&natural(levels)&&+levels>0)
    return {index:+index,country,government:type==='owner_public',levels:+levels}
  }).sort((a,b)=>a.index-b.index)
  check(owners.length===+count&&owners.every((x,i)=>x.index===i)&&owners.reduce((s,x)=>s+x.levels,0)===+level,
    '所有权明细与建筑等级不符，停止操作')
  const governmentLevels=owners.reduce((s,x)=>s+(x.government&&x.country===COUNTRY?x.levels:0),0)
  const result={region,kind,level:+level,date,owners,governmentLevels,privatization:!!+sale,canToggle:!!+toggle,canNationalize:!!+buy}
  const details=grabFlagBlock(rows.raw??'','VLEO',rows.token,COUNTRY)
  if(+buy){
    result.compensation=null
    result.warning='国有化一级。可用 nationalizeQuote 州 建筑 查询原版窗口报价。多级报价不代表一级费用。'
  }
  if(+buy&&details.length===1&&details[0]&&!details[0].includes('BUILDING_NATIONALIZE')&&rows.filter(r=>r[0]==='ownership_desc'&&r[1]===COUNTRY).length===1){
    result.description=details[0]+'（'+region+'，'+kind+'，一级）'
    result.descriptionSource='buildingCommand'
    if(!+sale&&governmentLevels<+level)
      result.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,result])).digest('hex').slice(0,16)
  }
  return result
}
export function parseQuote(rows){
    if(rows.length===1&&rows[0][0]==='quote_probe'&&rows[0][1]===COUNTRY)return {open:false}
    const [date,levels,pay,total,ok]=unique(rows,'nationalize_quote',6)
    check(date&&natural(levels)&&flags(pay,ok)&&decimal(total)&&+total>=0,'国有化窗口回执不完整')
    const detail=i=>{
      const values=grabFlagBlock(rows.raw??'','VLEQ',rows.token,COUNTRY,i+';')
      return values.length===1?values[0]||null:null
    }
    const kinds=rows.filter(r=>r[0]==='quote_kind').map(r=>{
      check(r.length===2&&/^building_\w+$/.test(r[1]),'国有化建筑类型缺失')
      return r[1]
    })
    const groups=rows.filter(r=>r[0]==='quote_group').sort((a,b)=>a.at(-1)-b.at(-1)).map((r,i)=>{
      check(r.length>=3&&r.at(-1)===String(i),'持有人分组位置不符')
      return {name:cleanText(r.slice(1,-1).join(';')),details:detail('group'+i)}
    })
    return {scope:'openWindow',open:true,kinds,groups,date,levels:+levels,willCompensate:pay==='1',compensationTotal:+total,
      canConfirm:ok==='1',relations:detail(0),radicalization:detail(1),
      warning:'仅对应当前原版窗口选择，不验证目标州与建筑，不能据此确认或提交操作。'}
}
async function requestQuote(target,read,once){
  const inspect=async()=>parseQuote(await read('nationalize_quote'))
  check(!(await inspect()).open,'已有国有化窗口，未更改选择。使用不带参数的 nationalizeQuote 查看')
  const before=parseOwnership(await read('ownership',target),target)
  check(before.canNationalize,'该建筑当前不可国有化')
  const verify=quote=>{
    check(quote.open&&quote.kinds.length===1&&quote.kinds[0]===target.kind&&quote.date===before.date,
      '未确认报价窗口的建筑类型或日期，已停止操作')
    return quote
  }
  await once('quote_open',target)
  const initial=verify(await inspect())
  let result=initial
  try{
    if(!initial.levels){
      await once('quote_all',target)
      result=verify(await inspect())
    }
    check(result.levels>0&&result.levels<=before.level,'原版报价没有有效选中等级')
  }finally{
    // Never close an unrelated window if the player changed the selection.
    verify(await inspect())
    await once('quote_close',target)
    check(!(await inspect()).open,'报价已读取，但未确认国有化窗口关闭')
  }
  const after=parseOwnership(await read('ownership',target),target)
  check(after.date===before.date&&after.level===before.level&&JSON.stringify(after.owners)===JSON.stringify(before.owners),
    '获取报价期间持股或日期发生变化，请核实游戏状态')
  return {...result,scope:'buildingPreview',open:false,requested:target,selection:initial.levels?'default':'allEligible',
    warning:'仅为原版窗口所选 '+result.levels+' 级的总报价，未提交国有化。不能据此推算其他持有人的一级价格。'}
}
export async function runProperty(op,args,{read,once,resolve}){
  if(op==='nationalizeQuote'&&args.every(x=>x==null))return parseQuote(await read('nationalize_quote'))
  const [a,b,c]=args
  const stateOp=op==='incorporation'||op==='incorporate'
  check(args.slice(stateOp?1:['ownership','nationalizeQuote'].includes(op)?2:3).every(x=>x==null),'多余参数')
  const states=async()=>parseIncorporation(await read('incorporation'))
  if(op==='incorporation'&&a==null)return states()
  check(typeof a==='string'&&/^[\p{L}\p{N}_· -]{1,80}$/u.test(a),'请提供州名或州 ID')
  let region=a
  try{region=resolve('state',a).name}catch{} // Dynamic state names may only exist in the live list.
  async function apply(command,target,verify){
    try{
      await once(command,target)
      const after=await verify()
      check(after,'读回状态与预期不符')
      return {...after,changed:true,confirmed:true}
    }catch(e){throw Error('执行结果未确认，请复查 '+(stateOp?'incorporation':'ownership')+'，勿重复提交。'+e.message)}
  }
  if(stateOp){
    const query=async()=>{
      const state=(await states()).find(x=>x.region===region)
      check(state,'未找到本国州 '+region)
      return state
    }
    const before=await query()
    if(op==='incorporation')return before
    if(before.incorporated||before.incorporating)return {...before,changed:false}
    check(before.canIncorporate,'当前不允许整合该州')
    return apply('incorporate',{region},async()=>{
      const after=await query()
      return (after.incorporated||after.incorporating)&&after
    })
  }
  const target={region,kind:resolve('building',b).id}
  if(op==='nationalizeQuote')return requestQuote(target,read,once)
  const query=async()=>parseOwnership(await read('ownership',target),target)
  if(op==='privatize')check(c==null||['status','on','off'].includes(c),'用法 privatize 州 建筑 [status|on|off]')
  if(op==='nationalize')check(c==null||typeof c==='string'&&/^[0-9a-f]{16}$/.test(c),'请先查询 nationalize 州 建筑，核对一级国有化说明与校验码')
  const before=await query()
  if(c==null||c==='status')return before
  if(op==='privatize'){
    const wanted=c==='on'
    if(before.privatization===wanted)return {...before,changed:false}
    check(before.canToggle,'当前不允许切换私有化许可')
    return apply('privatize_'+c,target,async()=>{
      const after=await query()
      return after.level===before.level&&after.date===before.date&&after.privatization===wanted&&after
    })
  }
  check(before.stamp===c,'国有化预览失效或条件不满足，请检查私有化许可、持有人和原版说明')
  return apply('nationalize',target,async()=>{
    const after=await query()
    return after.level===before.level&&after.date===before.date&&after.governmentLevels===before.governmentLevels+1&&after
  })
}
