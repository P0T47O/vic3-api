import {nationalSnapshot} from './national-notices.mjs'
import {reformFields} from './reform-window.mjs'
const key=p=>JSON.stringify([p.name,p.ideology])

export function roster(rows){
  const heads=rows.filter(r=>r[0]==='exiles')
  const people=rows.filter(r=>r[0]==='inviteable')
  if(!heads.length&&!people.length)return undefined
  const [,slots,total]=heads[0]??[]
  if(heads.length!==1||!/^\d+$/.test(slots)||!/^\d+$/.test(total))
    return {unavailable:'鼓动者计数缺失'}
  if(+slots===0)return {slots:0,available:[]}
  if(+total!==people.length||people.some(r=>r.length!==3||!r[1]?.trim()||!r[2]?.trim()))
    return {unavailable:'可邀请人数或意识形态回执不完整'}
  return {slots:+slots,available:people.map(([,name,ideology])=>({name,ideology}))}
}

export async function agitatorCommand(op,args,send){
  const read=async()=>{
    const rows=await send({command:'agitators'}),data=roster(rows)
    if(!data||data.unavailable)throw Error(data?.unavailable??'需要 0.10.3 模组的鼓动者回执')
    Object.defineProperty(data,'national',{value:nationalSnapshot(rows)})
    Object.defineProperty(data,'freeReform',{value:reformFields(rows).freeReform})
    return data
  }
  if(op==='agitators')return read()
  const [name,ideology,...extra]=args
  if(!name||!ideology||extra.some(x=>x!=null))throw Error('用法 invite "完整姓名" "意识形态"')
  const before=await read()
  const matches=p=>p.name===name&&p.ideology===ideology
  if(before.available.filter(matches).length!==1)throw Error('不可邀请、同名同意识形态或人物已变化')
  const ack=await send({command:'invite',chosen:name,label_0:ideology})
  if(ack.length!==1||ack[0][0]!=='once')throw Error('邀请回执异常，勿重试')
  const after=await read()
  if(after.slots!==before.slots-1||after.available.some(matches))throw Error('未确认邀请结果，请检查政治面板，勿重试')
  return {name,ideology,invited:true,slots:after.slots}
}

// Keep only newcomers still eligible at the latest monthly observation.
export function invitations(){
  let previous,latest
  const fresh=new Map()
  return {
    observe(s,baseline=[]){
      latest=s.agitators
      if(!latest?.available)return
      previous??=new Set(baseline)
      const now=new Set(latest.available.map(key))
      for(const k of fresh.keys())if(!now.has(k))fresh.delete(k)
      for(const p of latest.available)if(!previous.has(key(p)))fresh.set(key(p),{...p,since:s.date})
      previous=now
    },
    report(save){
      if(!latest?.available)return latest?.unavailable?{agitatorsWarning:latest.unavailable}:{}
      save({inviteableKeys:[...previous]})
      return fresh.size?{newAgitators:[...fresh.values()]}:{}
    }
  }
}
