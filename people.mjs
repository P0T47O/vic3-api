import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {grabFlagBlock,cleanText} from './event-tooltip.mjs'

export const personOps=['people','person','personAct']
export const roles=['ruler','heir','leaders','agitators','generals','admirals','freeGenerals','freeAdmirals','hireGeneral','hireAdmiral']
const hash=x=>createHash('sha256').update(JSON.stringify([COUNTRY,x])).digest('hex').slice(0,16)
const check=(ok,msg='人物数据不完整，停止操作')=>{if(!ok)throw Error(msg)}
const number=x=>{check(x?.trim()&&Number.isFinite(+x));return +x}
const count=x=>{check(/^\d+$/.test(x)&&+x<=256);return +x}
const bit=x=>{check(['0','1'].includes(x));return x==='1'}
const rows=(data,key)=>data.filter(r=>r[0]===key).map(r=>r.slice(1))
function one(data,key,n){
  const all=rows(data,key)
  check(all.length===1&&all[0].length===n,key+' 回执缺失或重复')
  return all[0]
}
function indexed(data,key,total,extra=0){
  const list=rows(data,key)
  check(list.length===count(total)&&new Set(list.map(x=>x[1])).size===list.length)
  return list.map(r=>{
    check(r.length===2+extra&&r[0]?.trim()&&/^\d+$/.test(r[1])&&Number.isSafeInteger(+r[1]))
    return {name:r[0],position:+r[1],...extra?{allowed:bit(r[2])}:{}}
  }).sort((a,b)=>a.position-b.position)
}
function tip(data,k){
  const blocks=grabFlagBlock(data.raw??'','VLEX',data.token,COUNTRY,'person_'+k+';')
  return blocks.length===1?blocks[0]:null
}
export function readPeople(data,role){
  const [date,total]=one(data,'people_'+role,2)
  let expected=count(total)
  if(role==='agitators'){
    const groups=rows(data,'person_group')
    check(groups.length===expected&&new Set(groups.map(g=>g[0])).size===expected)
    expected=groups.reduce((n,g)=>n+count(g[1]),0)
  }
  const people=rows(data,'person_'+role).map(r=>{
    check(r.length===4&&r[0]?.trim()&&r[1]?.trim())
    const [tag,name,ideology,group]=r
    return {id:hash(tag),name,ideology:cleanText(ideology)||null,group:cleanText(group)||null,tag}
  }).sort((a,b)=>a.id.localeCompare(b.id))
  check(date&&people.length===expected&&new Set(people.map(x=>x.id)).size===expected,'人物身份重复或清单缺行，拒绝操作')
  return {role,date,people}
}
function select(list,key){
  const matches=list.filter(p=>p.id===key||p.name===key)
  check(matches.length===1,'请用 people 返回的唯一人物 id 或不重名的全名')
  return matches[0]
}
const fields=(role,p)=>({kind:role,chosen:p.name,label_0:p.tag})
export async function people(op,args,{read,once}){
  const [role,key,choice,stamp,confirm]=args
  if(op==='people'&&!role)return {roles}
  check(roles.includes(role),'人物类别无效，请用 people 查看')
  const writing=op==='personAct'
  if(writing)check(args.length===5&&confirm==='confirm'&&/^[a-f0-9]{16}$/.test(stamp),'人物操作需要最新预览签名及 confirm')
  else check(args.slice(op==='people'?1:3).every(x=>x==null),'多余的人物查询参数')
  const roster=async kind=>readPeople(await read('people_list',{kind}),kind)
  const {date,people:list}=await roster(role)
  if(op==='people')return {role,date,people:list.map(({tag,...p})=>p)}
  const p=select(list,key),base=fields(role,p)
  const data=await read('person_detail',base)
  const [tag,name,age,popularity,prominence,title,traits,total,valid]=one(data,'person_profile',9)
  check(tag===p.tag&&name===p.name&&bit(valid),'人物身份已变化或已失效')
  const profile={role,date,id:p.id,name,group:p.group,ideology:p.ideology,age:number(age),popularity:number(popularity),
    prominence:number(prominence),title:cleanText(title),traits:indexed(data,'person_trait',traits).map(x=>cleanText(x.name))}
  const actions=indexed(data,'person_action',total,1).map((x,i)=>({...x,index:String(i+1)}))
  if(role==='leaders')profile.possibleLeaderIdeologies=indexed(data,'person_successor',one(data,'person_succession',1)[0]).map(x=>x.name)
  if(role.startsWith('hire')){
    actions.length=0
    actions.push({index:'hire',name:'招募至待命将领',allowed:bit(one(data,'person_offer',1)[0])})
  }else if(/generals|admirals/i.test(role)){
    const [rank,limit,ok]=one(data,'person_rank',3)
    Object.assign(profile,{rank,commandLimit:number(limit)})
    if(rows(data,'person_formation').length){
      const [id,moving,front,battle]=one(data,'person_formation',4)
      check(/^\d+$/.test(id))
      profile.formation={id,moving:bit(moving),atFront:bit(front),inBattle:bit(battle)}
    }
    actions.push({index:'promote',name:'晋升',allowed:bit(ok)})
  }
  if(choice==null)return {...profile,actions:actions.map(({position,...x})=>x)}
  const action=actions.find(x=>x.index===choice)
  check(action,'无此人物互动，先查询 person')
  const native=action.position!=null
  const params=native?{...base,index:String(action.position),label_1:action.name}:base
  let details
  if(native){
    const raw=await read('person_preview',params)
    const [day,actor,title,ok]=one(raw,'person_preview',4)
    check(day===date&&actor===tag&&title===action.name&&bit(ok)===action.allowed,'预览期间人物或动作已改变')
    details=Object.fromEntries(['requirements','errors','effects','info'].map(k=>[k,tip(raw,k)]))
  }else details={description:tip(data,choice)}
  const preview={...profile,action:action.name,index:choice,allowed:action.allowed,details}
  const signature=hash([preview,params])
  const complete=Object.values(details).every(x=>x!==null)
  if(!writing)return {...preview,...complete&&action.allowed?{stamp:signature}:!complete?{warning:'原版说明读取不完整，不签发操作签名'}:{}}
  check(complete&&action.allowed&&stamp===signature,'互动不可用、说明缺失或签名过期，请重新预览')
  await once(native?'person_do':'person_'+choice,params)
  const result={attempted:true,confirmed:false,name,action:action.name,id:p.id,date}
  try{
    if(choice==='hire'){
      const pool=await roster(role==='hireGeneral'?'freeGenerals':'freeAdmirals')
      result.confirmed=pool.people.some(x=>x.id===p.id&&x.name===p.name)
    }else if(choice==='promote'){
      const after=await read('person_detail',base)
      const [newRank]=one(after,'person_rank',3)
      if(one(after,'person_profile',9)[0]===tag&&newRank&&profile.rank&&newRank!==profile.rank){
        result.confirmed=true
        result.rank=newRank
      }
    }else{
      const now=await roster(role)
      result.stillListed=now.people.some(x=>x.id===p.id)
    }
  }catch{result.readbackIncomplete=true}
  if(!result.confirmed)result.warning='仅确认已请求，可能有原版弹窗或事件。核对人物与 inbox，勿重发'
  return result
}
