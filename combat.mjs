import {cleanText} from './event-tooltip.mjs'
import {numeric} from './diplomacy.mjs'
import {COUNTRY} from './country.mjs'
import {negotiate} from './peace.mjs'
export const combatOps=['peace','seas','missions','patrol','recall','theater','warScore','battles','fronts','orders','order','deploy']
function guard(ok,msg='战场回执不完整，请检查面板或模组版本'){if(!ok)throw Error(msg)}
const rows=(all,k)=>all.filter(x=>x[0]===k).map(x=>x.slice(1))
const unique=(xs,msg)=>{guard(xs.length===1,msg);return xs[0]}
function head(all,k,n){
  const row=unique(rows(all,k))
  guard(row.length===n)
  return row
}
const bit=v=>{guard(v==='0'||v==='1');return v==='1'}
const number=v=>{guard(v!=null&&v!=='');return numeric(v)}
export function theater(all){
  const [nw,na,nf]=head(all,'theater',3).map(number)
  const wars=rows(all,'conflict').map(([attacker,defender,title,live,ended,support,attackerSupport,defenderSupport])=>({
    attacker,defender,title:cleanText(title),battles:number(live),ended:number(ended),ourSupport:number(support),attackerSupport:number(attackerSupport),defenderSupport:number(defenderSupport)
  }))
  function forces(type,total){
    const items=rows(all,type).map(([id,name,...fields])=>{
      // Localized status can contain format directives such as "\x15v; 0%".
      const trailer=type==='land'?9:5
      guard(fields.length>trailer)
      const status=fields.slice(0,-trailer).join(';')
      const [selected,moving,days,org,leader,active,pending,ready,fighting]=fields.slice(-trailer)
      guard(/^\d+$/.test(id)&&name)
      const related=k=>rows(all,type+'_'+k).filter(r=>r[0]===id)
      const item={id,name:cleanText(name),status:bit(moving)?null:cleanText(status),selected:bit(selected),moving:bit(moving),
        travelDays:number(days),organization:number(org)}
      if(type==='land')Object.assign(item,{mobilized:bit(active),mobilizing:bit(pending),canDeploy:bit(ready),battles:number(fighting)})
      if(bit(leader)){
        const [,person,front,battle]=unique(related('leader'))
        item.commander=cleanText(person)
        item.inBattle=bit(battle)
        if(bit(front)&&type==='land')item.front=cleanText(unique(related('front'))[1])
        if(related('next').length)item.nextOrder=cleanText(unique(related('next'))[1])
        if(related('order').length)item.order=cleanText(unique(related('order'))[1])
      }
      return item
    })
    guard(items.length===total&&new Set(items.map(x=>x.id)).size===total)
    return items
  }
  guard(wars.length===nw)
  return {wars,armies:forces('land',na),fleets:forces('sea',nf)}
}
export function parseFronts(all,war){
  const [a,b,total]=head(all,'fronts',3)
  guard(a===war.attacker&&b===war.defender,'战争面板不匹配，请关闭其他战争面板')
  const lines=rows(all,'line').map(([name,live,ended,deploy,left,advance,right,defense])=>{
    guard(name)
    return {name:cleanText(name),battles:number(live),ended:number(ended),canDeploySelected:bit(deploy),
      attacker:{units:number(left),advance:number(advance)},defender:{units:number(right),advance:number(defense)}}
  })
  guard(lines.length===number(total))
  return {...war,lines}
}
export async function combat(op,[a,b,c,...rest],{read,act,once}){
  guard(rest.every(x=>x==null),'参数过多')
  const inspect=async()=>theater(await read('theater'))
  if(op==='theater')return inspect()
  async function seas(){
    const all=await read('seas')
    const [country,count]=head(all,'sea_scan',2)
    guard(country===COUNTRY&&number(count)===rows(all,'sea_catalog').length)
    const items=rows(all,'sea_catalog').map(([key,name])=>({key,name:cleanText(name)}))
    guard(items.length&&new Set(items.map(x=>x.key)).size===items.length)
    return items
  }
  if(op==='seas'){
    const items=(await seas()).filter(x=>!a||x.name.includes(a)||x.key.includes(a))
    return {total:items.length,items}
  }
  const state=await inspect()
  if(['missions','patrol','recall'].includes(op)){
    const fleet=unique(state.fleets.filter(f=>f.id===a||f.name===a),'请用 theater 中的唯一舰队 ID 或名称')
    const chosen=fleet.id
    const inspectFleet=async()=>{
      const all=await read('missions',{chosen})
      const [id,n,active,cancel]=head(all,'missions',4)
      const options=rows(all,'mission_item').map(([fid,name])=>{
        guard(fid===id&&name)
        return cleanText(name)
      })
      guard(id===chosen&&options.length===number(n))
      const current=bit(active)?head(all,'mission_active',3):null
      guard(!current||current[0]===id)
      const regions=rows(all,'mission_region').map(([fid,area])=>{guard(fid===id&&area);return cleanText(area)})
      guard(regions.length===(current?number(current[2]):0))
      return {id,options,current:current?cleanText(current[1]):null,regions,canRecall:bit(cancel)}
    }
    const before=await inspectFleet()
    if(op==='missions')return before
    if(op==='recall'){
      guard(before.canRecall&&before.current&&before.current===b,'请指定当前可撤销的任务名称')
      await once('recall',{chosen,kind:b})
      const after=await inspectFleet()
      return {attempted:true,confirmed:!after.current,after}
    }
    const kind=c??'投射力量'
    guard(!before.current&&before.options.filter(x=>x===kind).length===1,'舰队已有任务或无法匹配任务，先查 missions')
    const areas=await seas()
    const area=unique(areas.filter(x=>x.name===b||x.key===b),'海区不存在或重名，先查 seas')
    guard(areas.filter(x=>x.name===area.name).length===1,'无法唯一定位海区')
    guard(head(await read('sea_target',{region:area.key}),'target_'+area.key,1)[0]===COUNTRY)
    guard(head(await read('sea_check'),'sea_check',1)[0]===area.name,'海区回读不符')
    guard(![...state.armies,...state.fleets].some(x=>x.selected&&x!==fleet),'已有其他编队被选中')
    if(!fleet.selected)await act('fleet_select',{chosen})
    const fresh=await inspect()
    const choice=unique([...fresh.armies,...fresh.fleets].filter(f=>f.selected),'未确认单支舰队选中')
    guard(fresh.fleets.includes(choice)&&choice.id===chosen)
    await once('patrol',{chosen,kind,region:area.name})
    const after=await inspectFleet()
    return {attempted:true,confirmed:after.current===kind&&after.regions.length===1&&after.regions[0]===area.name,requested:area.name,after}
  }
  const army=s=>unique(s.armies.filter(x=>x.id===a||x.name===a),'请用 theater 中的唯一陆军 ID 或名称')
  if(op==='orders'||op==='order'){
    const unit=army(state)
    guard(unit.commander&&c==null,'请确认将领和参数')
    const chosen=unit.id
    const all=await read('orders',{chosen})
    const [id,n]=head(all,'orders',2)
    const options=rows(all,'order_item').map(([fid,name,valid])=>{
      guard(fid===chosen&&name)
      return {name:cleanText(name),allowed:bit(valid)}
    })
    guard(id===chosen&&options.length===number(n))
    if(op==='orders')return {id,commander:unit.commander,current:unit.order,options}
    guard(unique(options.filter(x=>x.name===b),'请用 orders 中的唯一命令名').allowed,'将领命令不可用')
    if(unit.order===b&&!unit.nextOrder)return {changed:false,unit}
    await once('order_set',{chosen,kind:b})
    const after=army(await inspect())
    return {attempted:true,confirmed:after.order===b||after.nextOrder===b,unit:after}
  }
  const filter=op==='deploy'?c:a
  const war=unique(state.wars.filter(x=>!filter||x.attacker===filter||x.defender===filter),'请用 theater 确认唯一战争，必要时指定交战方代码')
  const target={kind:war.attacker,peer:war.defender}
  if(op==='peace')return negotiate(target,[b,c],{act,read,once,inspect})
  if(op==='warScore'){
    const all=await read(op,target)
    const [att,def,n,m]=head(all,op,4)
    guard(att===war.attacker&&def===war.defender)
    const parties=(side,count)=>{
      const list=rows(all,'party_'+side).map(([tag,dead,wounded,leader,score,negotiator,active,ratify,accept])=>({
        tag,leader:bit(leader),support:number(score),dead:number(dead),wounded:number(wounded),
        ...(negotiator===undefined?{}:{negotiator:bit(negotiator),...(bit(active)?{mustRatify:bit(ratify),accepting:bit(accept)}:{})})
      }))
      guard(list.length===number(count))
      return list
    }
    return {...war,attackers:parties('Attackers',n),defenders:parties('Defenders',m)}
  }
  if(op==='battles'){
    const all=await read('battles',target)
    const [left,right,n,m]=head(all,'battles',4)
    guard(left===war.attacker&&right===war.defender)
    const group=(type,total)=>{
      const items=rows(all,'battle_'+type).sort((a,b)=>a[1]-b[1])
      guard(items.length===Math.min(256,number(total)))
      return items.map(([name,attacker,defender,index,ad,aw,dd,dw,won,lost],i)=>{
        guard(name&&number(index)===i)
        return {name:cleanText(name),attacker:{tag:attacker,dead:number(ad),wounded:number(aw)},defender:{tag:defender,dead:number(dd),wounded:number(dw)},...type==='Ended'?{result:bit(won)?'won':bit(lost)?'lost':'other'}:{}}
      })
    }
    return {...war,active:group('Active',n),results:group('Ended',m).slice(-10),truncated:+n>256||+m>10}
  }
  const fronts=async()=>{
    let all=await read('fronts')
    guard(head(all,'front_scan',1)[0]===COUNTRY)
    if(!rows(all,'fronts').length){
      await act('war_open',target)
      all=await read('fronts')
    }
    return parseFronts(all,war)
  }
  if(op==='fronts')return fronts()
  guard(op==='deploy'&&b,'用法 deploy 陆军ID 前线名 [交战方代码]')
  const unit=army(state)
  const selected=s=>[...s.armies,...s.fleets].filter(x=>x.selected)
  if(unit.front===b&&!unit.moving)return {attempted:false,target:b,confirmed:true,unit}
  guard(unit.mobilized&&unit.canDeploy,'请先动员并确认可部署')
  guard(!selected(state).some(u=>u!==unit),'已有其他编队被选中，停止派遣')
  const line=report=>unique(report.lines.filter(x=>x.name===b),'前线不存在或重名')
  line(await fronts())
  const args={...target,region:b}
  guard(head(await read('pin_front',args),'pinned',1)[0]===b,'未确认前线目标')
  if(!army(await inspect()).selected)await act('army_select',{chosen:unit.id})
  const current=await inspect()
  guard(unique(selected(current),'未确认单支编队选中')===army(current)&&army(current).id===unit.id,'编队选择变化')
  await once('deploy',{...args,chosen:unit.id})
  const after=army(await inspect())
  return {attempted:true,target:b,confirmed:after.front===b,unit:after}
}
