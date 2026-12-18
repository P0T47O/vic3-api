import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {cleanText} from './event-tooltip.mjs'
import {numeric} from './diplomacy.mjs'

function check(ok,msg='和谈回执不完整，请检查战争面板'){if(!ok)throw Error(msg)}
const rows=(all,k)=>all.filter(r=>r[0]===k).map(r=>r.slice(1))
function head(all,k,n){
  const xs=rows(all,k)
  check(xs.length===1&&xs[0].length===n)
  return xs[0]
}
function bit(x){check(x==='0'||x==='1');return x==='1'}
export function parsePeace(all,target){
  check(head(all,'peace_scan',1)[0]===COUNTRY)
  const [attacker,defender,live,a,d,surrender]=head(all,'peace',6)
  check(attacker===target.kind&&defender===target.peer)
  const active=bit(live)
  const goals=(side,count)=>{
    const list=rows(all,'peace_'+side).map(row=>{
      const [pos,pressed,enabled,executed]=row.slice(-4)
      const name=cleanText(row.slice(0,-4).join(';'))
      check(name)
      return {slot:numeric(pos)+1,name,selected:bit(pressed),canChange:bit(enabled)&&!active,executed:bit(executed)}
    }).sort((x,y)=>x.slot-y.slot)
    check(list.length===numeric(count)&&list.every((x,i)=>x.slot===i+1))
    return list.map(({slot,...x})=>({id:side[0]+slot,...x}))
  }
  const report={attacker,defender,active,canSurrender:bit(surrender),goals:[...goals('Attackers',a),...goals('Defenders',d)]}
  report.noDemands=report.goals.every(x=>!x.selected)
  if(active){
    const [from,white,accept,change]=head(all,'peace_offer',4)
    check(from&&!rows(all,'peace_draft').length)
    Object.assign(report,{from,white:bit(white),accepting:bit(accept),canRespond:bit(change)})
  }else{
    const [white,set,send,likely,whiteLikely]=head(all,'peace_draft',5).map(bit)
    check(!rows(all,'peace_offer').length)
    Object.assign(report,{white,canSetWhite:set,canSend:send,wouldAccept:likely,wouldAcceptWhite:whiteLikely})
  }
  const stamp=createHash('sha256').update(JSON.stringify([COUNTRY,report])).digest('hex').slice(0,16)
  return {...report,stamp}
}

export async function negotiate(target,[action,token,...rest],{act,read,once,inspect}){
  check(rest.every(x=>x==null),'和谈参数过多')
  const status=async()=>{
    let all=await read('peace',target)
    if(!rows(all,'peace').length){
      check(head(all,'peace_scan',1)[0]===COUNTRY)
      await act('war_open',target)
      all=await read('peace',target)
    }
    return parsePeace(all,target)
  }
  const before=await status()
  if(!action)return before
  check(token===before.stamp,'请重新查询 peace，核对条款并传入最新 stamp')
  const goal=/^([AD])([1-9]\d*)=(on|off)$/.exec(action)
  if(goal){
    const [,side,index,chosen]=goal,id=side+index
    const item=before.goals.find(x=>x.id===id)
    check(!before.active&&item&&+index<=32,'无法编辑该要求')
    if(item.selected===(chosen==='on'))return {changed:false,...before}
    check(item.canChange&&!item.executed,'不能切换此项要求')
    await once('peace_goal',{...target,index,group:side==='A'?'Attackers':'Defenders',chosen})
    const after=await status()
    check(!after.active&&after.goals.some(x=>x.id===id&&x.name===item.name&&x.selected!==item.selected),'条款变更未确认，先复查')
    return {changed:true,...after}
  }
  if(action==='white'){
    check(!before.active,'请先处理已提出的和约')
    if(before.noDemands)return {changed:false,...before}
    check(before.canSetWhite,'当前不可设置白和')
    await once('peace_white',target)
    const after=await status()
    check(!after.active&&after.noDemands,'未确认清空和谈要求，先复查')
    return {changed:true,...after}
  }
  if(action==='accept'||action==='reject'){
    check(before.active,'没有生效中的和谈提案')
    if(before.accepting===(action==='accept'))return {changed:false,...before}
    check(before.canRespond,'当前不可回应')
  }else if(action==='send')check(!before.active&&before.canSend,'当前不可提交和约')
  else check(action==='surrender'&&before.canSurrender,'操作无效或不可投降')
  await once('peace_'+action,target)
  const state=await inspect()
  const stillAtWar=state.wars.some(x=>x.attacker===target.kind&&x.defender===target.peer)
  if(!stillAtWar)return {action,attempted:true,stillAtWar,remainingWars:state.wars.length}
  const after=await status()
  return {action,attempted:true,stillAtWar,after}
}
