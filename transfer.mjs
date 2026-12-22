import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'

const check=(ok,msg='调兵回执不完整，请核对窗口，勿重复提交')=>{if(!ok)throw Error(msg)}
const uint=x=>{check(/^\d+$/.test(x));return Number(x)}
const bit=x=>{check(['0','1'].includes(x));return x==='1'}
const sign=value=>createHash('sha256').update(JSON.stringify([COUNTRY,value])).digest('hex').slice(0,16)
function group(rows,key){return rows.filter(x=>x[0]===key).map(x=>x.slice(1))}
function one(rows,key,n){
  const values=group(rows,key)
  check(values.length===1&&values[0].length===n)
  return values[0]
}
export function transferPanel(rows){
  const [date]=one(rows,'transfer_ready',1)
  check(date)
  if(rows.length===1)return {open:false,date}
  const [army,fleet,left,right,dirty,canConfirm,asksConfirmation,selected,other]=one(rows,'transfer_panel',9).map(bit)
  check(army!==fleet&&left,'调兵窗口源编队未就绪')
  const side=(key,exists)=>{
    const [units,ships]=one(rows,'transfer_size_'+key,2).map(uint)
    const [id,name]=exists?one(rows,'transfer_'+key,2):['new',null]
    check(exists?!!id&&!!name:!group(rows,'transfer_'+key).length)
    return {id,name,units,ships,count:fleet?ships:units}
  }
  const value={date,open:true,type:army?'army':'fleet',left:side('Left',true),right:side('Right',right),
    dirty,canConfirm,asksConfirmation,selected,other}
  check(value.left.id!==value.right.id)
  const merge=value.type==='fleet'&&value.dirty&&right&&value.left.ships===0
  return {...value,stamp:sign(value),...merge?{experimental:true,warning:'舰队全并为实验功能，仅在玩家明确要求时提交'}:{}}
}
const fleetTotal=roster=>roster.reduce((n,x)=>n+(x.type==='fleet'?x.ships:0),0)
export function shipAudit(rows,current,name){
  const total=uint(one(rows,'audit_size',1)[0])
  const ships=[...group(rows,'audit_ship').map(([ship,id,pos])=>({ship,id,pos:uint(pos)})),
    ...group(rows,'audit_unassigned').map(([ship,pos])=>({ship,id:null,pos:uint(pos)}))].sort((x,y)=>x.pos-y.pos)
  check(ships.length===Math.min(total,256)&&ships.every((x,i)=>x.ship&&x.pos===i&&(x.id===null||/^\d+$/.test(x.id))),
    '全国舰船明细缺行或重复，不推断舰船去向')
  const complete=total===ships.length
  const fleets=new Map(current.filter(x=>x.type==='fleet').map(x=>[x.id,x.ships]))
  const observed=new Map()
  for(const {id} of ships)if(id!==null)observed.set(id,(observed.get(id)??0)+1)
  const mismatches=complete?[...new Set([...fleets.keys(),...observed.keys()])].flatMap(id=>{
    const roster=fleets.get(id)??0,listed=observed.get(id)??0
    return roster===listed?[]:[{id,roster,listed}]
  }):null
  return {total,rosterTotal:fleetTotal(current),complete,listed:ships.length,mismatches,
    unassigned:ships.filter(x=>x.id===null).map(x=>x.ship),
    ...name?{name,matches:ships.filter(x=>x.ship===name).map(x=>({fleet:x.id,position:x.pos}))}:{},
    ...!complete?{warning:'仅列出前 256 艘，无法判断其余舰船归属'}:{}}
}
async function trackFleets(theater,source,target,extraFleets){
  const tracked=[source,target,...extraFleets].filter(Boolean)
  let fleets=[]
  try{if(theater)fleets=(await theater()).fleets??[]}catch{} // Preserve the independent roster on a missing theater receipt.
  for(const fleet of tracked){
    const entry=fleets.find(f=>f.id===fleet.id)
    if(entry)Object.assign(fleet,{moving:entry.moving,travelDays:entry.travelDays,status:entry.status})
  }
  const known=!!source&&!!target&&tracked.every(f=>typeof f.moving==='boolean'&&(!f.moving||Number.isFinite(f.travelDays)&&f.travelDays>=0))
  return {extraFleets,allStationary:known?tracked.every(f=>!f.moving):null,
    maxTravelDays:known?Math.max(0,...tracked.filter(f=>f.moving).map(f=>f.travelDays)):null}
}
function fleetState(matches,source,target,expectedSource,expectedTarget,tracking){
  if(matches)return {status:'confirmed',pending:false}
  const extras=tracking.extraFleets??[]
  const pending=tracking.allStationary===false&&extras.length>0&&
    source?.type==='fleet'&&source.ships===expectedSource&&target?.type==='fleet'&&target.ships<expectedTarget&&
    extras.every(x=>x.type==='fleet'&&x.ships>0)&&target.ships+fleetTotal(extras)===expectedTarget
  return pending?{status:'pending',pending:true,warning:'舰船在途，尚未确认交付。停航后只读复查，勿重发或手动合并'}:
    {status:'unverified',pending:false}
}
export async function transfer(args,{read,once,roster,theater}){
  const [mode='status',a,b,c,...rest]=args.filter(v=>v!=null)
  check(!rest.length||mode==='verify'&&rest.length<=2,'调兵参数过多')
  const inspect=async()=>transferPanel(await read('transfer_status'))
  if(mode==='audit'){
    check(!b&&!c,'用法 transfer audit [舰名]')
    return shipAudit(await read('transfer_audit'),await roster(),a)
  }
  if(mode==='verify'){
    check(a&&b&&a!==b&&uint(c)>0,'用法 transfer verify 源舰队ID 目标舰队ID [预期源剩余舰数] 预期目标舰数')
    const expected=rest.length?uint(rest[0]):uint(c)
    check(expected>0,'目标舰数必须为正')
    const ids=rest.length===2?rest[1].split(','):[]
    check(new Set(ids).size===ids.length&&ids.every(id=>/^\d+$/.test(id)&&id!==a&&id!==b),'附加舰队 ID 无效或重复')
    const current=(await roster()).map(x=>({...x})),source=current.find(x=>x.id===a),target=current.find(x=>x.id===b)
    const extras=current.filter(x=>ids.includes(x.id))
    const countsMatch=(rest.length?source?.type==='fleet'&&source.ships===+c:!source)&&target?.type==='fleet'&&target.ships===expected
    const tracking=ids.length?await trackFleets(theater,source,target,extras):{}
    const matches=countsMatch&&!extras.length
    return {source:source??null,target:target??null,expected,...rest.length?{expectedSource:+c}:{},
      ...ids.length?{countsMatch,...tracking}:{},matches,...fleetState(matches,source,target,+c,expected,tracking)}
  }
  const panel=await inspect()
  if(mode==='status')return panel
  if(mode==='open'){
    check(!panel.open&&a&&b&&a!==b&&!c,'用法 transfer open 源ID 目标ID|new，已有窗口请先查看 status')
    const current=await roster(),type=current.find(x=>x.id===a)?.type
    check(type&&(b==='new'||current.some(x=>x.type===type&&x.id===b)),'请选择本国不同的同类编队')
    await once('transfer_open',{chosen:a,kind:type})
    let after=await inspect()
    check(after.left?.id===a&&after.type===type&&!after.dirty,'窗口源编队未确认，请查询 transfer status')
    if(after.right.id!==b&&b!=='new'){
      await once('transfer_target',{chosen:a,peer:b,kind:type})
      after=await inspect()
    }
    check(after.left?.id===a&&after.right.id===b&&!after.dirty,'目标未选中，请查看 transfer status 并关闭窗口')
    return after
  }
  check(panel.open,'请先 transfer open')
  const {left,right,type,stamp}=panel,fields={chosen:left.id,peer:right.id}
  const units=async(expected=left.count)=>{
    const rows=await read('transfer_units',fields)
    check(one(rows,'transfer_units',1)[0]===COUNTRY)
    const fleet=type==='fleet'
    const items=group(rows,fleet?'transfer_unit_Fleet':'transfer_unit_Army').map(([kind,what,pos,selected],i)=>{
      check(kind&&what)
      return {index:i+1,kind,role:fleet?'ship':bit(what)?'conscript':'regular',...fleet?{name:what}:{},position:uint(pos),selected:bit(selected)}
    })
    const category=fleet?'Fleet':'Army',groups=group(rows,'transfer_group_'+category)
    const total=uint(one(rows,'transfer_groups_'+category,1)[0])
    const sizes=new Map(groups.map(([kind,n])=>[kind,uint(n)]))
    check(total===groups.length&&sizes.size===total&&groups.every(g=>g.length===2&&g[0])&&
      [...sizes.values()].reduce((a,b)=>a+b,0)===items.length&&items.every(x=>x.position<sizes.get(x.kind))&&
      (!fleet||items.length===expected)&&new Set(items.map(x=>JSON.stringify([x.kind,x.position]))).size===items.length,
      '源编队单位缺失、重名或列表截断，不能按序号调动')
    return items
  }
  if(mode==='units'){
    const items=await units()
    return {items,listed:items.length,panelCount:left.count,stamp:sign([stamp,items])}
  }
  check(['half','all','unit','confirm','reset','close'].includes(mode),'用法 transfer status|units|half|all|unit|confirm|reset|close')
  const single=mode==='unit'
  if(single)check(a&&b&&!c,'用法 transfer unit 单位序号 单位清单签名')
  else check(a===stamp&&!c&&(mode==='confirm'?b==='confirm':!b),'需要本次预览签名，正式提交须附 confirm')
  if(mode==='close'){
    await once('transfer_close',fields)
    check(!(await inspect()).open,'未确认关闭，请检查窗口')
    return {closed:true}
  }
  const same=x=>x.date===panel.date&&x.left?.id===left.id&&x.right.id===right.id&&x.type===type
  if(mode==='reset'){
    if(!panel.dirty)return panel
    await once('transfer_reset',fields)
    const after=await inspect()
    check(same(after)&&!after.dirty,'重置后请核对调兵窗口')
    return after
  }
  check(!panel.selected&&!panel.other,'窗口已有手动勾选，请先清理选择或关闭')
  if(mode==='confirm'){
    check(panel.dirty&&panel.canConfirm&&right.count>0&&(left.count>0||right.id!=='new'),'原版不允许确认，或新编队将抽空源编队')
    const before=await roster()
    check(before.some(x=>x.id===left.id&&x.type===type)&&(right.id==='new'||before.some(x=>x.id===right.id&&x.type===type)))
    const counts=[left.units,left.ships,right.units,right.ships]
    const prompt=type==='fleet'&&!left.ships&&right.id!=='new'&&panel.asksConfirmation
    const ships=(list,id)=>list.find(x=>x.id===id)?.ships??0
    if(type==='fleet')check(ships(before,left.id)>left.ships&&ships(before,left.id)+ships(before,right.id)===left.ships+right.ships,
      '舰队清单与预览不符，请核对实际舰数')
    if(type==='fleet'&&right.id!=='new'&&left.ships>0&&ships(before,left.id)-left.ships>1)
      check(process.env.VIC3_EXPERIMENTAL_FLEET_TRANSFER==='1',
        '已有舰队间一次调动多艘且保留源舰队仅开放预览。独立副本可设置 VIC3_EXPERIMENTAL_FLEET_TRANSFER=1')
    await once(prompt?'transfer_prompt':'transfer_confirm',{...fields,...Object.fromEntries(counts.map((n,i)=>['label_'+i,String(n)]))})
    if(prompt)return {attempted:true,confirmed:false,experimental:true,confirmationRequested:true,preview:panel,
      warning:'请核对游戏内舰队合并确认框，确认或取消后只读复查，勿重发',
      next:['transfer','verify',left.id,right.id,String(right.ships)].join(' ')}
    const after=(await roster()).map(x=>({...x})),created=after.filter(x=>!before.some(y=>y.id===x.id))
    const src=after.find(x=>x.id===left.id)
    const dst=right.id==='new'?created.length===1&&created[0]:after.find(x=>x.id===right.id)
    const intact=before.every(x=>x.id===left.id||after.some(y=>y.id===x.id))&&created.length===Number(right.id==='new')
    const capacity=(list,id)=>list.find(x=>x.id===id)?.capacity??0
    const moved=capacity(before,left.id)-capacity(after,left.id)
    const changed=type==='fleet'?dst?.ships===right.ships&&(src?.ships??0)===left.ships:
      moved>0&&dst&&dst.capacity-capacity(before,right.id)===moved
    const totals=type==='fleet'?{before:fleetTotal(before),after:fleetTotal(after)}:null
    const mismatch=totals&&totals.before!==totals.after
    const confirmed=!!(!mismatch&&intact&&dst?.type===type&&changed&&(left.count?src?.type===type:!src))
    const extraFleets=type==='fleet'&&right.id!=='new'?created.filter(x=>x.type==='fleet').map(x=>({...x})):[]
    const tracking=extraFleets.length?await trackFleets(theater,src,dst,extraFleets):{}
    const state=totals?fleetState(confirmed,src,dst,left.ships,right.ships,mismatch?{}:tracking):{}
    let window
    try{window=await inspect()}catch{} // A stale or destroyed panel does not override the roster.
    return {attempted:true,confirmed,source:src??null,target:dst||null,preview:panel,panelOpen:window?.open??null,
      ...window?.open?{next:confirmed&&same(window)&&!window.canConfirm?'transfer close '+window.stamp:'transfer status'}:{},
      ...totals?{fleetTotals:totals}:{},
      ...tracking,...state,...panel.experimental?{experimental:true}:{},
      ...mismatch?{next:'transfer audit',warning:'全国编队舰数不守恒，停止写入，核对全国舰船归属，勿重发'}:
        extraFleets.length?{next:['transfer','verify',left.id,right.id,...left.ships?[left.ships,right.ships,extraFleets.map(x=>x.id).join(',')]:[right.ships]].join(' '),
          warning:state.warning??'出现额外舰队，未确认按预览交付。请查 transfer audit 和航行状态，勿重发或自动合并'}:
        !confirmed?{warning:'未核实编队变化，请查 formationStatus、formations 和 transfer status，勿重发'}:{}}
  }
  check(left.count>0&&(mode!=='half'||left.count>=2)&&(right.id!=='new'||mode!=='all'&&left.count>1),
    '不能向新编队移走全部单位，平分至少需要两个单位')
  let expectedUnits
  if(single){
    const items=await units(),unit=items[uint(a)-1]
    check(unit&&sign([stamp,items])===b&&!items.some(x=>x.selected),'单位已变化，请重新查询 transfer units')
    await once('transfer_pick',{...fields,kind:unit.kind,index:String(unit.position),region:unit.name??unit.role})
    const selected=(await units()).filter(x=>x.selected)
    check(selected.length===1&&selected[0].kind===unit.kind&&selected[0].position===unit.position&&selected[0].role===unit.role&&selected[0].name===unit.name,
      '未确认唯一选中单位，请关闭预览')
    if(type==='fleet')await once('transfer_ship',{...fields,kind:unit.kind})
    else{
      expectedUnits=items.filter(x=>x!==unit)
      await once('transfer_move',fields)
    }
  }else await once('transfer_'+mode,fields)
  const after=await inspect()
  if(expectedUnits){
    check(same(after)&&after.dirty&&!after.selected&&!after.other,'单营预览状态异常，勿确认')
    const remaining=await units(after.left.count)
    const composition=xs=>JSON.stringify(xs.map(x=>[x.kind,x.role]).sort())
    check(!remaining.some(x=>x.selected)&&composition(remaining)===composition(expectedUnits),'单营调动后兵种清单不符，勿确认')
    return after
  }
  check(same(after)&&after.dirty&&!after.selected&&!after.other&&after.left.count<left.count&&after.left.count+after.right.count===left.count+right.count&&
    (single?after.left.count===left.count-1:mode==='all'?after.left.count===0:after.left.count>0),'调动预览与预期不符，勿确认')
  return after
}
