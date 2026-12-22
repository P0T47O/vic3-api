import {COUNTRY} from './country.mjs'
import {createHash} from 'node:crypto'

// Parameter order is also the order used by the in-game submit guard.
export const inputs={
  money_transfer:['quantity'],goods_transfer:['goods','quantity'],state_transfer:['state'],
  ship_transfer:['ship'],acquire_monopoly_for_company:['company','building_type']
}
const check=(ok,msg='条款输入回执不完整，请检查面板')=>{if(!ok)throw Error(msg)}
const list=(rows,key)=>rows.filter(r=>r[0]===key).map(r=>r.slice(1))
const bit=x=>{check(x==='1'||x==='0');return x==='1'}
const int=x=>{check(/^-?\d+$/.test(x)&&Number.isSafeInteger(+x));return +x}
const sign=x=>createHash('sha256').update(JSON.stringify([COUNTRY,x])).digest('hex').slice(0,16)
const plain=d=>!d.owe&&!d.ask&&!d.call&&!d.threat
const count=d=>d.offers+d.demands+d.mutual
const keyOf=(direction,id)=>direction==='offer'?'offer_'+id:id

export function articleData(rows,peer,draft,review=false){
  const headers=list(rows,'input_header')
  check(headers.length===1&&headers[0].length===6,'未找到唯一条款，请核对国家、输入窗口和草案')
  const [from,to,code,possible,ready,canAdd]=headers[0],id=Object.keys(inputs)[int(code)-1]
  check(id&&from!==to&&[from,to].every(c=>c===COUNTRY||c===peer)&&peer!==COUNTRY,'条款方向或类型异常')
  const direction=from===COUNTRY?'offer':'demand'
  check(draft.peer===peer&&plain(draft)&&count(draft)===(review?1:0)&&
    (!review||(direction==='offer'?draft.offers:draft.demands)===1),'仅支持无额外条件的单项参数草案')
  const value={id,direction,from,to,values:{},possible:bit(possible),ready:bit(ready),
    canAdd:!review&&bit(canAdd),date:draft.date,bindingDays:draft.bindingDays}
  for(const field of inputs[id]){
    const parts=list(rows,field==='ship'&&!review?'input_picked_ship':'input_'+field)
    check(parts.length<=1)
    if(field==='quantity'){
      const fields=['input_qty','input_min','input_max'].map(k=>list(rows,k))
      const legacy=parts.length===1&&parts[0].length===3&&fields.every(group=>!group.length)
      check(legacy||(!parts.length&&fields.every(group=>group.length===1&&group[0].length===1)),
        '数量或范围回执缺失或重复，请勿提交')
      const [raw,lower,upper]=legacy?parts[0]:fields.map(group=>group[0][0])
      check(/^-?\d+(?:\.\d+)?$/.test(raw)&&Number.isFinite(+raw),'条款当前数量不是有效数值')
      const qty=Number(raw),min=int(lower),max=int(upper)
      check(min<=max,'原版数量上下限异常')
      value.range={min,max}
      value.values.quantity=qty
    }else{
      if(parts.length)check(parts[0].length===1&&parts[0][0])
      value.values[field]=parts[0]?.[0]??null
    }
  }
  if(id==='ship_transfer'&&!review){
    const selected=list(rows,'input_ship_count')
    check(selected.length===1&&selected[0].length===1)
    value.shipCount=int(selected[0][0])
    check(value.shipCount<=1,'一次仅处理一艘军舰，先关闭输入窗口')
  }
  if(review)Object.assign(value,{canSend:draft.canSend,ourCost:draft.ourCost,acceptance:draft.acceptance,response:draft.response})
  value.complete=value.ready&&Object.values(value.values).every(x=>x!=null)&&
    (!value.range||Number.isSafeInteger(value.values.quantity)&&value.values.quantity>0&&value.values.quantity>=value.range.min&&value.values.quantity<=value.range.max)
  return {...value,stamp:sign(value)}
}

export async function article(args,{read,resolve,inspect,once}){
  const [mode,target,a,b,c,...extra]=args.filter(x=>x!=null)
  const {id:peer}=resolve('country',target)
  check(peer!==COUNTRY&&/^[A-Z][A-Z0-9]{2}$/.test(peer)&&!extra.length,'请指定其他国家，勿传多余参数')
  const draft=()=>inspect(peer)
  const cancelHint=(direction,id)=>'可放弃未加入草案的输入：article cancel '+peer+' '+direction+' '+id+' confirm'
  const status=async(review=false)=>{
    const d=await draft()
    const rows=await read(review?'article_review':'article_status',{peer})
    let result
    try{result=articleData(rows,peer,d,review)}
    catch(error){
      const headers=list(rows,'input_header')
      if(!review&&d.inputOpen&&!count(d)&&headers.length===1){
        const [from,to,code]=headers[0],id=Object.keys(inputs)[Number(code)-1]
        if(id&&from!==to&&[from,to].every(tag=>tag===peer||tag===COUNTRY))
          throw Error(error.message+'。'+cancelHint(from===COUNTRY?'offer':'demand',id))
      }
      throw error
    }
    if(review&&d.inputOpen)result.inputOpen=true
    return result
  }
  const fields=x=>({peer,kind:keyOf(x.direction,x.id)})
  if(mode==='cancel'){
    check(['offer','demand'].includes(a)&&Object.hasOwn(inputs,b)&&c==='confirm',
      '用法 article cancel 国家 offer|demand 条款ID confirm')
    const d=await draft()
    check(d.peer===peer&&d.inputOpen&&plain(d)&&!count(d),'仅可放弃空白草案中的未提交输入')
    // article_close checks both countries, direction, article type and empty draft
    // in the live menu. No quantity read or generic popup dismissal is required.
    await once('article_close',{peer,kind:keyOf(a,b)})
    const after=await draft()
    check(after.peer===peer&&!after.inputOpen&&plain(after)&&!count(after),'未确认退出，请查 draft status，勿重发')
    return {peer,closed:true,empty:true,discarded:b,direction:a}
  }
  if(mode==='open'){
    check(['offer','demand'].includes(a)&&Object.hasOwn(inputs,b)&&!c,'用法 article open 国家 offer|demand 条款ID')
    const d=await draft()
    check(!count(d)&&plain(d)&&!d.inputOpen,'需要没有输入窗口的空白草案')
    const kind=keyOf(a,b)
    check(d.inputOptions?.includes(kind),'该方向没有可用的参数条款，请检查 draft status')
    await once('article_open',{peer,kind})
    const x=await status()
    check(x.id===b&&x.direction===a,'输入窗口与请求不符，请关闭核实')
    return x
  }
  if(mode==='status'||mode==='review')return status(mode==='review')
  check(['options','set','add','send','remove','close'].includes(mode),'用法 article open|status|options|set|add|close|cancel|review|send|remove 国家 ...')
  const review=['remove','send'].includes(mode)
  if(mode==='close'){
    const d=await draft()
    if(d.inputOpen&&count(d)===1){
      const saved=articleData(await read('article_review',{peer}),peer,d,true)
      check(a===saved.stamp&&!b&&!c,'先核实已加入的条款签名')
      await once('article_dismiss',fields(saved))
      return status(true)
    }
  }
  const x=await status(review)
  check(!x.inputOpen,'先使用 article close 关闭输入窗口并重查草案')
  if(mode==='options'||mode==='set'){
    check(inputs[x.id].includes(a),'请指定条款需要的字段')
    let value
    if(a==='quantity'){
      if(mode==='options')return {...x.range,stamp:x.stamp}
      check(c===x.stamp&&/^[1-9]\d{0,9}$/.test(b)&&+b>=x.range.min&&+b<=x.range.max,'数量超出原版范围或签名已变化')
      value=+b
    }else{
      const rows=await read('article_options',{...fields(x),group:a})
      const total=list(rows,'input_total_'+a),items=list(rows,'input_option_'+a).sort((l,r)=>+l[1]-r[1])
      // Filtering preserves backing positions. Use the model size for completeness
      // and retain native positions in the signature, never as user-facing indices.
      check(total.length===1&&total[0].length===1,'候选总数回执缺失或重复')
      const expected=int(total[0][0])
      check(expected<=256,'候选超过 256 项，不选择')
      check(items.length===expected,'候选列表不完整。应有 '+expected+'，收到 '+items.length)
      const positions=new Set()
      for(const item of items){
        check(item.length===2&&item[0]?.trim(),'候选名称缺失或字段异常')
        const pos=int(item[1])
        check(pos>=0&&pos<=2147483647,'候选位置越界')
        check(!positions.has(pos),'候选位置重复 '+pos+'，不选择')
        positions.add(pos)
      }
      const stamp=sign([x.stamp,a,items])
      const choices=items.map(([name],i)=>({index:i+1,name,unique:items.filter(y=>y[0]===name).length===1}))
      if(mode==='options')return {field:a,choices,stamp}
      const item=choices[int(b)-1]
      check(c===stamp&&item?.unique,'请用最新 options 序号与签名，同名目标不操作')
      value=item.name
    }
    if(x.values[a]===value)return x
    check(a!=='ship'||!x.shipCount,'一次仅处理一艘船，请关闭后重新选择')
    try{await once('article_set',{...fields(x),group:a,chosen:String(value)})}
    catch(error){
      if(a!=='quantity')throw error
      throw Error(error.message+'。数量写入未确认，请只读查询 article status '+peer+'，勿重发或发送草案')
    }
    const after=await status()
    check(after.id===x.id&&after.direction===x.direction&&after.values[a]===value,'未核实输入值，请检查 article status，勿重复提交')
    return after
  }
  check(a===x.stamp&&!c&&(mode==='send'?b==='confirm':!b),'请核对最新签名，发送还需明确 confirm')
  if(mode==='close'||mode==='remove'){
    await once(mode==='close'?'article_close':'article_remove',fields(x))
    const d=await draft()
    check(!count(d)&&plain(d)&&!d.inputOpen,'未确认输入窗口关闭或草案清空')
    return {peer,empty:true}
  }
  check(x.complete&&x.possible,'参数尚未填妥或游戏不允许此条款')
  const values=Object.values(x.values)
  const request={...fields(x),count:String(x.bindingDays),...Object.fromEntries(values.map((v,i)=>['label_'+i,String(v)]))}
  if(mode==='add'){
    check(x.canAdd,'游戏不允许加入草案')
    await once('article_add',request)
    const updated=await draft()
    if(updated.inputOpen)await once('article_dismiss',fields(x))
    const after=await status(true)
    check(after.id===x.id&&after.direction===x.direction&&after.bindingDays===x.bindingDays&&
      JSON.stringify(after.values)===JSON.stringify(x.values),'未确认参数，请先查看 article review，勿发送')
    return after
  }
  check(mode==='send'&&x.canSend,'不支持的操作或原版不允许发送')
  await once('article_send',request)
  return {peer,article:x,status:'attempted',confirmed:false,warning:'已尝试发送，请核对提案与 treaties，勿重复提交'}
}
