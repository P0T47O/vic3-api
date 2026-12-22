import {createHash} from 'node:crypto'
import {inputs} from './articles.mjs'
import {COUNTRY} from './country.mjs'
import {cleanText} from './event-tooltip.mjs'
import {numeric} from './diplomacy.mjs'

export const terms=[5,10,15,25,50,99]
export const clauses=['alliance','defensive_pact','support_independence','guarantee_independence','foreign_investment_rights','military_access','transit_rights',
  'join_power_bloc','host_power_bloc_embassy','offer_embassy','military_assistance','take_on_debt']
export const mutual=id=>clauses.slice(0,2).includes(id)
const check=(ok,msg='条约数据不完整，停止操作')=>{if(!ok)throw Error(msg)}
const bit=v=>{check(v==='0'||v==='1');return v==='1'}
const nat=v=>{check(/^\d+$/.test(v));return Number(v)}
const tag=v=>{check(typeof v==='string'&&/^[A-Z0-9_]+$/.test(v));return v}
const list=(rows,k)=>rows.filter(r=>r[0]===k).map(r=>r.slice(1))
function one(rows,k,n){
  const matches=list(rows,k)
  check(matches.length===1&&matches[0].length===n)
  return matches[0]
}
const signature=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,16)
export function treaties(rows){
  const total=nat(one(rows,'treaties',1)[0]),heads=list(rows,'agreement')
  check(heads.length===total)
  const parts=['offers','demands','mutual']
  const articles=parts.map(k=>list(rows,'article_'+k))
  const keys=new Set()
  const items=heads.map(row=>{
    check(row.length===9||row.length===10)
    const [left,right,name,index,days,...tail]=row
    const canLeave=tail.length===5?bit(tail.shift()):false
    const [pending,...sizes]=tail
    const key=JSON.stringify(row.slice(0,3))
    check(name&&[tag(left),tag(right)].includes(COUNTRY)&&!keys.has(key),'条约同名或签约国不符，不能可靠归组')
    keys.add(key)
    const result={index:nat(index)+1,name:cleanText(name),left,right,bindingDaysLeft:nat(days),pending:bit(pending),articles:[]}
    parts.forEach((k,i)=>{
      const selected=articles[i].filter(r=>JSON.stringify(r.slice(0,3))===key).sort((a,b)=>a[6]-b[6])
      check(selected.length===nat(sizes[i]))
      selected.forEach((r,j)=>{
        check(r.length===7&&nat(r[6])===j&&r[3]&&r[4]!==r[5]&&[r[4],r[5]].every(c=>[left,right].includes(c)))
        result.articles.push({name:cleanText(r[3]),...k==='mutual'?{mutual:true}:{from:r[4],to:r[5]}})
      })
    })
    result.canLeave=canLeave&&!result.pending&&result.index<=32&&result.name===name
    if(result.canLeave)result.stamp=signature([COUNTRY,result])
    return result
  }).sort((a,b)=>a.index-b.index)
  check(items.every((x,i)=>x.index===i+1)&&items.flatMap(x=>x.articles).length===articles.flat().length)
  return {total,items}
}

function detail(rows,peer,key){
  const {raw,token}=rows
  if(!raw||!/^r[0-9a-f]+$/.test(token))return
  const parts=raw.split('VLEDRAFT;'+token+';'+COUNTRY+';'+peer+';'+key+';vleBegin')
  if(parts.length!==2)return
  const end=parts[1].indexOf('vleEnd;'+token+';END')
  if(end<0||/VLE\w*;|VLE-FLUSH/.test(parts[1].slice(0,end)))return
  return cleanText(parts[1].slice(0,end))||undefined
}
// The red X in a native trigger list negates a requirement. It does not
// describe the country's current identity.
export function blockedReason(raw){
  if(!raw)return null
  return [...new Set(raw.split('\n').map(line=>line.replace(/^(\s*)[X✗✘]\s*/, '$1未满足条件：')))].join('\n')||null
}
export function parseDraft(rows,peer){
  const [left,right,date,days,cost,score,yes,maybe,valid,owe,ask,call,threat,offers,demands,both]=one(rows,'draft',16)
  check(left===COUNTRY&&right===peer&&peer!==COUNTRY&&date,'条约双方或日期不符')
  const d={peer,date,bindingDays:nat(days),ourCost:numeric(cost),acceptance:numeric(score),
    response:bit(yes)?'yes':bit(maybe)?'maybe':'no',canSend:bit(valid),
    owe:bit(owe),ask:bit(ask),call:bit(call),threat:bit(threat),
    offers:nat(offers),demands:nat(demands),mutual:nat(both)}
  const inputKeys=Object.keys(inputs).flatMap(id=>[id,'offer_'+id])
  d.inputOptions=inputKeys.filter(k=>list(rows,'parameter_'+k).some(([tag])=>tag===peer))
  d.inputOpen=list(rows,'input_open').length>0
  const selected=[]
  if(list(rows,'draft_leaders').length){
    const [actor,target,us,them]=one(rows,'draft_leaders',4)
    check(actor===COUNTRY&&target===peer,'国家集团身份与草案双方不符')
    d.blocLeaders={[actor]:bit(us),[target]:bit(them)}
  }
  for(const group of ['MutualAgreements','Demands','Offers']){
    for(const [from,to,code] of list(rows,'selected_'+group)){
      const id=clauses[nat(code)-1]
      selected.push([id,from,to,group])
    }
  }
  const count=d.offers+d.demands+d.mutual
  const complete=selected.length===count&&selected.every(([id])=>id)&&
    new Set(selected.map(([id,,,group])=>group+':'+id)).size===count
  if(complete){
    for(const [group,n] of [['Offers',d.offers],['Demands',d.demands],['MutualAgreements',d.mutual]])
      check(selected.filter(x=>x[3]===group).length===n,'条款方向计数不符')
    d.articles=selected.map(([id,from,to,group])=>{
      const ours=group!=='Demands'
      check(mutual(id)===(group==='MutualAgreements')&&from===(ours?COUNTRY:peer)&&to===(ours?peer:COUNTRY),'条款方向不符')
      return {key:(group==='Offers'?'offer_':'')+id,id,from,to}
    }).sort((a,b)=>a.key.localeCompare(b.key))
    if(count===1){
      const {id,from,to}=d.articles[0]
      d.selected={id,from,to}
    }
  }else if(count===1&&['Offers','Demands'].some(k=>list(rows,'input_saved_'+k).length===1)){
    d.parameterized=true
    d.next='article review '+peer
  }else d.warning='条款未知、重复或回执不完整，已禁止编辑和发送'
  const editable=complete&&!d.inputOpen&&!d.owe&&!d.ask&&!d.call&&!d.threat
  const canAdd=(key,can)=>bit(can)&&editable&&!d.articles.some(x=>x.key===key)
  d.available=clauses.flatMap(id=>list(rows,'option_'+id).map(([target,can])=>{
    check(target===peer)
    return {id,canAdd:canAdd(id,can)}
  }))
    .sort((a,b)=>a.id.localeCompare(b.id))
  check(new Set(d.available.map(x=>x.id)).size===d.available.length)
  d.availableOffers=clauses.filter(id=>!mutual(id)).flatMap(id=>list(rows,'option_offer_'+id).map(([target,can])=>{
    check(target===peer)
    return {id,canAdd:canAdd('offer_'+id,can)}
  }))
  check(new Set(d.availableOffers.map(x=>x.id)).size===d.availableOffers.length)
  d.blockedOffers=clauses.filter(id=>list(rows,'blocked_offer_'+id).length).map(id=>({id,reason:blockedReason(detail(rows,peer,'offer_'+id))}))
  d.blocked=clauses.filter(id=>list(rows,'blocked_'+id).length).map(id=>({id,reason:blockedReason(detail(rows,peer,id))}))
  if(d.blocLeaders)for(const [group,from,to] of [[d.blocked,peer,COUNTRY],[d.blockedOffers,COUNTRY,peer]]){
    for(const entry of group){
      if(!['join_power_bloc','host_power_bloc_embassy'].includes(entry.id))continue
      const reasons=(entry.reason??'').split('\n').filter(line=>line&&!line.includes('是国家集团领袖'))
      if(d.blocLeaders[from])reasons.push(from+' 是国家集团领袖，不能作为此条款的来源国')
      if(!d.blocLeaders[to])reasons.push(to+' 不是国家集团领袖，不能作为此条款的目标国')
      entry.reason=reasons.join('\n')||null
    }
  }
  for(const k of ['positive','negative','limits'])d[k]=detail(rows,peer,k)
  if(count&&editable)
    d.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,d])).digest('hex').slice(0,16)
  return d
}
const names=['同盟','防御条约','支持独立','保障独立','外国投资权','军事通行权','过境权','加入国家集团','接纳国家集团使馆','提供使馆','军事援助','承担债务']
async function seek([key,limit='5',offset='0',extra],read,countries){
  const kind=clauses[names.indexOf(key)]??key
  check(clauses.includes(kind)&&/^(?:[1-9]|1\d|20)$/.test(limit)&&/^\d{1,5}$/.test(offset)&&extra==null,
    '用法 seek 条款 [数量1-20] [跳过数]，可选 '+clauses.join(', '))
  const rows=await read('seek',{kind})
  const end='seek_'+kind
  check(rows[0]?.[0]==='seek_begin'&&one(rows,'seek_begin',1)[0]===kind&&rows.at(-1)?.[0]===end)
  const [known,input]=one(rows,end,2)
  check(bit(known)&&!bit(input),'条款未知或需要额外参数')
  const seen=new Set(),eligible=[],counts=new Map()
  const entries=rows.slice(1,-1)
  let unaddressable=0,hasIds
  for(const [type,peer,...fields] of entries){
    const width=type==='excluded'?0:10
    check((type==='excluded'||type==='candidate')&&tag(peer)!==COUNTRY)
    hasIds??=fields.length===width+1
    check(fields.length===width+Number(hasIds))
    const identity=hasIds?fields.at(-1):peer
    check((!hasIds||/^\d+$/.test(identity))&&!seen.has(identity))
    seen.add(identity)
    counts.set(peer,(counts.get(peer)??0)+1)
  }
  const ambiguousTags=[...counts.keys()].filter(k=>counts.get(k)>1)
  for(const [type,peer,sign,visible,available,name,relations,attitude,rank,army,navy,gdp] of entries){
    if(type==='excluded')continue
    if(![sign,visible,available].map(bit).every(Boolean))continue
    if(counts.get(peer)>1||!/^[A-Z][A-Z0-9]{2}$/.test(peer)||!Object.hasOwn(countries,peer)){unaddressable++;continue}
    check(name&&relations&&rank&&army&&navy&&gdp)
    eligible.push({tag:peer,name:cleanText(name),relations:numeric(relations),attitude:cleanText(attitude),
      rank:numeric(rank),battalions:numeric(army),ships:numeric(navy),gdp:numeric(gdp)})
  }
  check(seen.size,'未读到其他国家，无法判断候选')
  const tie=kind==='foreign_investment_rights'?'gdp':'battalions'
  eligible.sort((a,b)=>b.relations-a.relations||b[tie]-a[tie]||a.rank-b.rank||a.tag.localeCompare(b.tag))
  const candidates=eligible.slice(+offset,+offset + +limit)
  return {kind,direction:mutual(kind)?'mutual':'peerToPlayer',checked:seen.size,unaddressable,...ambiguousTags.length?{ambiguousTags}:{},
    total:eligible.length,order:['relations',tie,'rank','tag'],candidates,
    ...(+offset+candidates.length<eligible.length?{nextOffset:+offset+candidates.length}:{}),
    acceptance:null,note:'初筛，需 draft open 国家 后核对可添加条款，draft add 国家 '+kind+' 后看接受分'}
}

export async function runTreaty(op,args,{read,resolve,get,data}){
  if(op==='seek')return seek(args,read,data.country)
  const agreements=async()=>treaties(await read('treaties'))
  if(op==='treaties')return agreements()
  if(op==='leaveTreaty'){
    const [index,stamp,...extra]=args
    check(/^[1-9]\d*$/.test(index)&&stamp&&extra.every(x=>x==null),'用法 leaveTreaty 序号 签名')
    const item=(await agreements()).items[Number(index)-1]
    check(item?.canLeave&&item.stamp===stamp,'条约已变化或不可退出，请重新查询 treaties')
    const {name,left,right}=item
    const receipt=await read('leave_treaty',{index:String(index),chosen:name,kind:left,peer:right})
    check(receipt.length===1&&receipt[0][0]==='once','退出回执异常，请核实，勿重试')
    const confirmed=!(await agreements()).items.some(x=>x.name===name&&x.left===left&&x.right===right)
    return {name,left,right,confirmed,...!confirmed?{warning:'尚未确认退出，请核实通知与 treaties，勿重复提交'}:{}}
  }
  const [mode,target,value,extra,...rest]=args
  check(['open','close','status','add','offer','term','remove','send'].includes(mode)&&rest.every(x=>x==null)&&
    (extra==null||['add','offer','remove'].includes(mode)),'用法 draft open|close|status|add|offer|term|remove|send 国家 [条款、年数或签名] [追加签名或移除键]')
  const {id:peer}=resolve('country',target)
  check(/^[A-Z][A-Z0-9]{2}$/.test(peer)&&peer!==COUNTRY,'请选择其他国家')
  const inspect=async()=>parseDraft(await read('draft',{peer}),peer)
  const pulse=async(command,fields={})=>{
    const rows=await read(command,{peer,...fields})
    check(rows.length===1&&rows[0][0]==='once','未确认唯一条约操作，请核实面板，勿重试')
  }
  if(mode==='status')return inspect()
  if(mode==='open'){
    check(value==null&& (await get('peer',{peer}))[0]===peer,'外交目标不符')
    const rows=await read('draft_check',{peer})
    const [who,allowed]=one(rows,'draft_check',2)
    check(who===peer&&bit(allowed),'游戏不允许与该国新建条约')
    check(!list(rows,'draft_busy').length,'请先完成或关闭现有条约草案')
    await pulse('draft_open')
    return inspect()
  }
  const before=await inspect()
  check(!before.inputOpen,'请先关闭条款参数窗口')
  const keys=before.articles?.map(x=>x.key)
  const matches=(after,expected)=>after.date===before.date&&after.articles&&!after.owe&&!after.ask&&!after.call&&!after.threat&&
    JSON.stringify(after.articles.map(x=>x.key).sort())===JSON.stringify([...expected].sort())
  if(mode==='close'){
    check(value==null&&!before.offers&&!before.demands&&!before.mutual&&!before.owe&&!before.ask&&!before.call&&!before.threat,'仅关闭无附加条件的空白草案，请先核实并移除条款')
    check((await get('peer',{peer}))[0]===peer,'外交目标不符')
    await pulse('draft_close')
    const rows=await read('draft_check',{peer})
    check(one(rows,'draft_check',2)[0]===peer&&!list(rows,'draft_busy').length,'未确认面板关闭，请核实状态')
    return {peer,closed:true}
  }
  if(mode==='add'||mode==='offer'){
    const offer=mode==='offer'
    check(clauses.includes(value)&&(offer?before.availableOffers:before.available).some(x=>x.id===value&&x.canAdd),'该方向的条款当前不可添加')
    check(keys.length?before.stamp&&extra===before.stamp:extra==null,'追加条款须提供当前草案签名，请重新查看')
    const kind=offer?'offer_'+value:value
    await pulse('draft_add',{kind,...keys.length?{index:'edit'}:{}})
    const after=await inspect()
    check(matches(after,[...keys,kind])&&after.bindingDays===before.bindingDays,'未确认完整条款或方向，请核实草案，勿重试')
    return after
  }
  if(mode==='term'){
    check(terms.map(String).includes(String(value))&&before.stamp,'需要可编辑的非空草案，年数 5、10、15、25、50、99')
    const days=Number(value)*365
    if(before.bindingDays===days)return {...before,changed:false}
    await pulse('draft_term',{count:String(days)})
    const after=await inspect()
    check(after.bindingDays===days&&matches(after,keys),'约束期或条款方向未核实，请检查草案')
    return {...after,changed:true}
  }
  check(before.stamp&&before.stamp===value,'签名已过期或草案含额外条件，请重新查看')
  if(mode==='remove'){
    const kind=extra??(keys.length===1?keys[0]:null)
    check(keys.includes(kind),'请指定 articles 中要移除的完整 key')
    await pulse('draft_remove',{kind,...keys.length>1?{index:'edit'}:{}})
    const after=await inspect()
    check(matches(after,keys.filter(x=>x!==kind)),'未确认撤销条款，请检查面板')
    return after
  }
  const count=String(before.bindingDays)
  check(before.canSend,'原版发送按钮不可用')
  check(terms.some(x=>x*365===before.bindingDays),'未知约束期，未发送')
  if(keys.length===1)await pulse('draft_send',{kind:keys[0],count})
  else{
    const fields={count}
    for(const [i,n] of [before.offers,before.demands,before.mutual].entries()){
      fields['label_'+i]=clauses.filter(id=>mutual(id)===(i===2))
        .map(id=>keys.includes((i===0?'offer_':'')+id)?'1':'0').join('')
      fields['label_'+(i+3)]=String(n+1)
    }
    await pulse('draft_bundle',fields)
  }
  return {peer,...before.selected?{kind:before.selected.id,selected:before.selected}:{articles:before.articles},status:'attempted',confirmed:false,warning:'仅确认触发发送，须核实游戏通知与生效条约，勿重复提交'}
}
