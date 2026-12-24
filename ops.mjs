import fs from 'node:fs'
import {packet} from './wire-format.mjs'
import {propertyOps,runProperty} from './property.mjs'
import {companyOps,runCompany} from './companies.mjs'
import {policyOps,runPolicy} from './policy.mjs'
const data=JSON.parse(fs.readFileSync(new URL('./domains.json',import.meta.url)))
import {playOps,plays} from './plays.mjs'
import {transfer} from './transfer.mjs'
import {nationalOps,national} from './nation.mjs'
import {people,personOps} from './people.mjs'
import {straits} from './straits.mjs'
import {overseasOps,overseas} from './overseas.mjs'
import {standDown} from './stand-down.mjs'
import {drillOps,drill} from './drill.mjs'
import {combatOps,combat} from './combat.mjs'
import {extraOps,runExtra,bureaucracy,points} from './administration.mjs'
import {civicOps,runCivic} from './civic.mjs'
import {effectDetails,lawDetails,enrichedHints,sharedEffects,amendmentDetails,lawAmendments,tooltipAmendments} from './effects.mjs'
import {petitions} from './event-trace.mjs'
import {COUNTRY as playerTag} from './country.mjs'
import {numeric as nativeNumber} from './diplomacy.mjs'
import {attachTooltips,cleanText as nativeText} from './event-tooltip.mjs'
import {reserveLevel} from './treasury.mjs'
let events
export const supported=[...personOps,...nationalOps,'transfer','straits','straitSet',...companyOps,...propertyOps,...overseasOps,'standDown',...drillOps,...playOps,...combatOps,...policyOps,...extraOps,...civicOps,'subsidize','privateQueue','downsize','overview','withdraw','list','states','site','expand','queue','top','bottom','drop','tech','research','enqueue','dequeue','law','bill','enact','bankruptcy','budget','tax','wage','options','select']
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const plain=s=>s.replace(/\x15(?:!|[^\s\x15]+\s?)/g,'').trim()
const lawByName=(name,group)=>{
  const found=Object.entries(data.law).filter(([,law])=>law.name===name&&(!group||group===law.group))
  if(found.length===1)return found[0][0]
}
const one=rows=>{check(rows.length===1,'回执数量异常，停止操作');return rows[0]}
const int=(v,max)=>{
  check(/^[1-9]\d{0,2}$/.test(String(v))&&Number(v)<=max,'请输入 1 到 '+max+' 的整数')
  return Number(v)
}
export function resolve(type,arg){
  check(Object.hasOwn(data,type)&&typeof arg==='string'&&!!arg,'请提供有效的 '+type+' 名称或 ID')
  const id=arg.toLowerCase()
  const rows=Object.entries(data[type]).filter(([k,v])=>k.toLowerCase()===id||k.toLowerCase()===type+'_'+id||v.name===arg)
  check(rows.length===1,'未找到唯一的 '+type+' 项目 '+arg)
  return {id:rows[0][0],...rows[0][1]}
}
export function eventPacket(id,definition){
  check(/^\w+\.\d+$/.test(id)&&definition,'未知事件 ID')
  const params={event_id:id}
  definition.options.slice(0,12).forEach(({label},i)=>{
    const rejection=id===petitions&&i===2&&label===definition.options[3]?.label&&definition.options.length===4
    if(!label||!rejection&&definition.options.filter(o=>o.label===label).length!==1)return
    const test={['label_'+i]:label}
    try{packet('loc',{command:'options',...test});Object.assign(params,test)}catch{}
  })
  return params
}
export function inspectScripts(op,key){
  if(op==='amendmentInfo'){
    check(/^amendment_\w+$/.test(key),'请提供 amendment_ 开头的修正案键')
    return {live:false,...amendmentDetails(key,true)}
  }
  if(op==='lawInfo'){
    const {id,name,group}=resolve('law',key)
    return {law:id,name,group,live:false,details:lawDetails(id)}
  }
  events??=JSON.parse(fs.readFileSync(new URL('./events.json',import.meta.url)))
  const def=events[key]
  check(op==='eventInfo'&&/^\w+\.\d+$/.test(key)&&def,'未知事件 ID')
  return {id:key,title:def.title,live:false,...sharedEffects(key,true),candidates:def.options.map((o,i)=>{
    const details=effectDetails(key,o,i)
    return {key:o.key,label:o.label,conditional:o.conditional,hints:enrichedHints(o,details),...details}
  })}
}
export function parseOptions(rows,definition,params){
  one(rows.filter(r=>r[0]==='poll'))
  const options=rows.filter(r=>r[0]==='options').map(([,pos,enabled,match,count,def,highlight])=>{
    const o=definition.options[+match]
    const ok=o&&params['label_'+match]===o.label&&enabled==='1'
    const petition=params.event_id===petitions&&[2,3].includes(+count)&&definition.options.length===4
    const reject=petition&&+pos===+count-1
    const candidate=petition?definition.options[reject?2:+pos]:definition.options.length===+count?definition.options[+pos]:null
    const details=effectDetails(params.event_id,ok?o:candidate,definition.options.indexOf(ok?o:candidate))
    const hints=enrichedHints(ok?o:candidate,details)
    if(petition){
      details.manual=true
      if(reject){
        details.rejection={first:details.effects,repeated:effectDetails(petitions,definition.options[3],3).effects}
        delete details.effects
        hints.push('拒绝请愿，20 年内再次拒绝该集团的惩罚更重')
      }else hints.push((+pos===0?'接受请愿':'接受折中法案')+'，请愿期间无法改组政府')
    }
    if(!ok&&details.effects){
      details.possibleEffects=details.effects
      delete details.effects
      details.uncertain=true
    }
    return {index:Number(pos)+1,enabled:enabled==='1',selectable:!!ok,count:+count,...details,
      ...(def==='1'?{default:true}:{}),...(highlight==='1'?{highlighted:true}:{}),
      ...(ok?{label:o.label,hints}:{manual:true,...candidate?{possibleLabel:candidate.label,possibleHints:hints}:{}})}
  }).sort((a,b)=>a.index-b.index)
  check(options.every((o,i)=>o.index===i+1&&o.count===options.length),'事件列表不完整，停止选择')
  return attachTooltips(options.map(({count,...o})=>({...o,selectable:o.selectable&&options.filter(x=>x.label===o.label).length===1})),rows).map(tooltipAmendments)
}
export function parseQueue(rows,key='queue'){
  const progress=new Map()
  for(const [op,pos,value] of rows){
    const raw=op===key+'_ratio'
    if(!raw&&op!==key+'_progress'&&!op.startsWith(key+'_pct'))continue
    const ratio=raw?+value:+value/100
    check(!progress.has(+pos)&&/^\d+(?:\.\d+)?$/.test(value)&&ratio<=1,'队列进度回执冲突')
    progress.set(+pos,ratio)
  }
  const total=Number(one(rows.filter(r=>r[0]===(key==='queue'?'total':'private_total')))[1])
  const entries=rows.filter(r=>r[0]===key)
  const items=entries.map(row=>{
    const [,region,kind]=row
    const [index,pos,active]=row.slice(row.length===7?4:3)
    const site=row.length===7&&/^\d+(?:\.\d+)?$/.test(row[3])?+row[3]:null
    const unique=entries.filter(r=>r[1]===region&&r[2]===kind).length===1
    const direct=progress.has(+pos)
    const fraction=direct?progress.get(+pos):unique&&active==='1'?site:null,cost=data.building[kind]?.baseCost
    const valid=Number.isFinite(fraction)&&fraction>=0&&fraction<=1
    return {index:+index,region,kind,...pos==null?{}:{position:+pos+1,active:active==='1',
      progress:valid?fraction:null,progressSource:valid?(direct?'item':'building'):null,baseCost:cost,remainingEstimate:valid&&cost?Math.ceil(cost*(1-fraction)-1e-8):null}}
  }).sort((a,b)=>a.index-b.index)
  check(items.length===total&&items.every((x,i)=>x.index===i+1&&x.kind&&x.region&&(x.position==null||x.position===x.index)),'建造队列数据不完整，停止操作')
  return items
}
const same=(a,b)=>a.region===b.region&&a.kind===b.kind
const matches=(a,b)=>a.length===b.length&&a.every((x,i)=>same(x,b[i]))
export async function runOps(op,args,exchange){
  const read=(command,fields)=>exchange({command,...fields})
  const get=async(command,fields)=>{
    const r=one(await read(command,fields))
    check(r[0]===command,'回执类型不符')
    return r.slice(1)
  }
  async function act(command,fields){
    const r=one(await read(command,fields))
    check(r[0]==='acted','未确认执行，请核实当前状态')
    return Number(r[1])
  }
  const queue=async()=>parseQueue(await read('queue'))
  const [a,b,c]=args
  const once=async(command,fields)=>{
    const [result]=one(await read(command,fields))
    check(result!=='deploy_blocked','游戏当前不允许将所选军团派往该前线，未发出派遣命令')
    check(result==='once','未收到唯一执行回执，请先复核，勿重复操作')
  }
  if(nationalOps.includes(op))return national(op,args,{read,once,countries:data.country})
  if(personOps.includes(op))return people(op,args,{read,once})
  if(op==='transfer')return transfer(args,{read,once,roster:()=>runOps('formationStatus',[],exchange),
    theater:()=>runOps('theater',[],exchange)})
  if(op==='straits'||op==='straitSet')return straits(op,args,{read,once})
  if(op==='bankruptcy'){
    check(args.every(x=>x==null),'bankruptcy 仅预览，不接受执行参数')
    const rows=await read('bankruptcy')
    const [key,balance,radicals,valid,recent,...extra]=one(rows)
    check(key==='bankruptcy'&&!extra.length&&[valid,recent].every(x=>['0','1'].includes(x)),'破产预览数据不完整')
    const {token,raw}=rows
    const parts=raw?.split('VLERISK;'+token+';'+playerTag+';vleBegin')
    const text=parts?.length===2?parts[1]:null,end=text?.indexOf('vleEnd;'+token+';END')
    const description=end>0&&!/VLE\w*;|VLE-FLUSH/.test(text.slice(0,end))?nativeText(text.slice(0,end)):null
    const predictedBalance=nativeNumber(balance)
    return {previewOnly:true,canDeclare:valid==='1',recentBankruptcy:recent==='1',predictedBalance,
      stillInDeficit:predictedBalance<0,additionalRadicals:nativeNumber(radicals),description:description||null}
  }
  if(propertyOps.includes(op))return runProperty(op,args,{read,once,resolve})
  if(companyOps.includes(op))return runCompany(op,args,{read,act,once,data})
  if(overseasOps.includes(op))return overseas(op,args,{read,get,act,once,resolve})
  if(op==='standDown')return standDown(args,{read,once})
  if(drillOps.includes(op))return drill(op,args,{read,once})
  if(playOps.includes(op))return plays(op,args,{read,act,once,get})
  if(combatOps.includes(op))return combat(op,args,{read,act,once})
  if(civicOps.includes(op))return runCivic(op,args,{data,resolve,read,once,int})
  if(extraOps.includes(op))return runExtra(op,args,{read,get,act,once,resolve,data,check,int,one,plain,queue})
  if(policyOps.includes(op))return runPolicy(op,args,{data,resolve,get,read,act,once})
  if(op==='overview'){
    const rows=await read(op)
    const [,date,government,current,progress]=one(rows.filter(r=>r[0]===op))
    const cached=async({command})=>rows.filter(([k])=>k===command||command==='bill'&&(k==='no_bill'||k.startsWith('bill_amendment')))
    const {income,expenses,tax,wage}=await runOps('budget',[],cached)
    const bill=await runOps('bill',[],cached)
    return {date,government:+government,research:plain(current),points:+progress,tax,wage,
      income:Math.round(income),expenses:Math.round(expenses),bill:bill.enacting,success:bill.success,checkpoint:bill.date}
  }
  if(op==='list'){
    check(Object.hasOwn(data,a),'可用目录 '+Object.keys(data).join('、'))
    const entries=Object.entries(data[a]).filter(([id,v])=>(id+' '+Object.values(v).join(' ')).toLowerCase().includes(String(b??'').toLowerCase()))
    return {total:entries.length,items:entries.slice(0,25).map(([id,v])=>[id,v.name])}
  }
  if(op==='states'){
    const rows=await read('states')
    const states=rows.filter(r=>r[0]==='states')
    check(states.length===+one(rows.filter(r=>r[0]==='states_total'))[1],'州列表不完整')
    return states.map(([,region,pop,jobs,unemployed,infra,land,capacity,used,balance,mult,lost,waste])=>({region,pop:+pop,jobseekers:+jobs,unemployed:+unemployed,infrastructure:+infra,freeLand:+land,taxCapacity:+capacity,taxCapacityUsage:+used,taxCapacityBalance:+balance,taxCollectionMult:+mult,uncollectedTaxes:+lost,taxWasteAmount:+waste}))
  }
  if(op==='queue')return queue()
  if(op==='privateQueue'){
    const items=parseQueue(await read(op),op),counts=new Map()
    for(const {region,kind} of items){
      const key=region+'/'+kind
      if(!counts.has(key))counts.set(key,{region,kind,count:0,agricultural:/_(plantation|farm|ranch|paddy)$/.test(kind)})
      counts.get(key).count++
    }
    return {items,groups:[...counts.values()]}
  }
  if(['top','bottom','drop'].includes(op)){
    const index=int(a,256),before=await queue(),item=before[index-1]
    check(item,'该队列位置不存在')
    if((op==='top'&&index===1)||(op==='bottom'&&index===before.length))return {changed:false,item}
    check(item.position===index||!before.some(x=>same(x,item)&&x.index!==index),'重复项目需要新版位置回执')
    const expected=before.filter(x=>x!==item)
    if(op==='top')expected.unshift(item)
    if(op==='bottom')expected.push(item)
    await (item.position?once:act)(op,{region:item.region,kind:item.kind,index:String(index)})
    const after=await queue()
    check(matches(expected,after)&&after.every((x,i)=>expected[i].progressSource!=='item'||(x.progressSource==='item'&&expected[i].progress===x.progress)),'实际队列与预期不符，请检查 queue，勿重试')
    return {changed:true,item:{index:item.index,region:item.region,kind:item.kind},queueCount:after.length}
  }
  if(['site','expand','downsize','subsidize'].includes(op)){
    const kind=resolve('building',b).id
    let region
    try{region=resolve('state',a).name}catch{
      check(typeof a==='string'&&/^[\p{L}· -]{1,60}$/u.test(a),'州名称无效')
      region=a
    }
    const target={region,kind}
    if(op==='subsidize'){
      check((c==null||['status','on','off'].includes(c))&&args.slice(3).every(v=>v==null),'用法 subsidize 州 建筑 [status|on|off]')
      const query=async()=>{
        const [r,k,level,on,can]=await get('subsidize',target)
        check(r===region&&k===kind&&/^[1-9]\d*$/.test(level)&&[on,can].every(v=>['0','1'].includes(v)),'找不到已建建筑或补贴状态不完整')
        return {...target,level:+level,subsidized:on==='1',canToggle:can==='1'}
      }
      const before=await query()
      if(!c||c==='status')return before
      if(before.subsidized===(c==='on'))return {...before,changed:false}
      check(before.canToggle,'当前建筑不允许切换补贴')
      try{
        await once('subsidize_'+c,target)
        const after=await query()
        check(after.level===before.level&&after.subsidized===(c==='on'),'建筑状态与预期不符')
        return {...after,changed:true}
      }catch(e){throw Error('请核对 subsidize 状态，勿重复提交。'+e.message)}
    }
    const n=op!=='site'?int(c??1,5):0
    const [name,level,employees,capacity,balance,can,shrink]=await get('site',target)
    check(name===region,'州名称核对失败')
    if(!n)return {...target,level:+level,employees:+employees,capacity:+capacity,balance:+balance,canExpand:can==='1',canDownsize:shrink==='1'}
    if(op==='downsize'){
      check(+level>=n&&shrink==='1','当前不允许缩减到该等级')
      let current=+level
      try{
        for(let i=0;i<n;i++){
          await once(op,target)
          const [state,next]=await get('site',target)
          check(state===region&&+next===current-1,'缩减后等级不符')
          current--
        }
      }catch(e){throw Error('已确认缩减 '+(+level-current)+' 级，请先核实 site。'+e.message)}
      return {...target,level:current,removed:n}
    }
    check(can==='1','当前无法建设该建筑')
    const before=await queue()
    let added=0
    try{
      for(let i=1;i<=n;i++){
        const count=await act('expand',target)
        check(count===before.length+i,'队列数量没有按预期增加')
        added++
      }
      const after=await queue()
      check(matches([...before,...Array(n).fill(target)],after),'新增项目与预期不符')
      return {...target,added,government:after.length}
    }catch(e){
      let gov
      if(added>0)try{gov=(await queue()).length}catch{}
      const err=Error('已收到 '+added+' 项增量回执，请先核对 queue。'+e.message)
      if(added>0)err.details={...target,added,requested:n,partial:true,...gov!=null?{government:gov}:{},reason:e.message}
      throw err
    }
  }
  if(['tech','research','enqueue','dequeue'].includes(op)){
    const {id:tech,name}=resolve('tech',a)
    const status=async()=>{
      const row=await get('technology',{tech})
      const [current,progress,done,active,queued,position,start,add,remove]=[...row.slice(0,2),...row.slice(-7)]
      return {tech,name,current:plain(current),...points(progress,row.length===11?row[2]:undefined,row.length===11?row[3]:undefined,done==='1'),done:done==='1',active:active==='1',queued:queued==='1',position:+position,
        canResearch:start==='1',canEnqueue:add==='1',canDequeue:remove==='1'}
    }
    const before=await status()
    if(op==='tech')return before
    check(({research:before.canResearch,enqueue:before.canEnqueue,dequeue:before.canDequeue})[op],'当前科技状态不允许该操作')
    let prevQueued=[]
    const readQueue=async()=>{
      const q=await runOps('researchQueue',[],exchange)
      check(q.complete,'科研队列回执不完整')
      return q.items
    }
    if(op==='research'&&!['--clear-queue','clear-queue'].includes(b)){
      try{
        const rq=await readQueue()
        check(!before.current||rq.some(x=>x.active),'未核实当前在研项')
        prevQueued=rq.map(x=>x.tech).filter(id=>id!==tech)
      }catch(e){throw Error('无法核实原科研队列，未切换。'+e.message)}
    }
    await act(op,{tech})
    const after=await status()
    check(op==='dequeue'?!after.queued:op==='research'?after.active:after.queued||after.active,'未确认科技变更，请先查询 tech')
    if(op==='research'&&prevQueued.length){
      const restored=[]
      let missing=null
      try{
        const verify=async()=>{
          const items=await readQueue()
          check(items.some(x=>x.active&&x.tech===tech),'在研项目已变化')
          return prevQueued.filter(id=>!items.some(x=>x.tech===id))
        }
        missing=await verify()
        for(const q of prevQueued){
          if(!missing.includes(q))continue
          const row=await get('technology',{tech:q})
          check(row.at(-2)==='1','暂不能恢复 '+q)
          missing=null
          await act('enqueue',{tech:q})
          missing=await verify()
          check(!missing.includes(q),'未确认恢复 '+q)
          restored.push(q)
        }
        check(!missing.length,'队列再次变化')
      }catch(e){
        const err=Error('科研已切换，恢复未确认，请先查 researchQueue，勿重发。'+e.message)
        err.details={partial:true,tech,restoredQueue:restored,missingQueue:missing,expectedQueue:prevQueued}
        throw err
      }
      if(restored.length)return {...after,restoredQueue:restored}
    }
    return after
  }
  if(op==='bill'){
    const rows=await read('bill')
    const [type,name,phase,setbacks,success,advance,debate,stall,date,progress]=one(rows.filter(r=>['bill','no_bill'].includes(r[0])))
    if(type==='no_bill')return {enacting:null}
    check(type==='bill','法案回执有误')
    const law=lawByName(plain(name)),tax=rows.find(r=>r[0]==='law_tax')
    const prior=tax&&data.law[law]?.group==='lawgroup_taxation'?lawByName(plain(tax[7]),'lawgroup_taxation'):undefined
    return {enacting:plain(name),law,...lawAmendments(rows,'bill_amendment'),details:lawDetails(law,rows,prior),phase:+phase,setbacks:+setbacks,success:+success,advance:+advance,debate:+debate,stall:+stall,date,progress:+progress}
  }
  if(op==='withdraw'){
    const {name:chosen}=resolve('law',a)
    const before=await runOps('bill',[],exchange)
    check(before.enacting===chosen,'指定法案与审议中的法案不同，取消操作')
    await act(op,{chosen})
    const after=await runOps('bill',[],exchange)
    check(after.enacting===null,'尚未确认撤案，请检查 bill')
    return {withdrawn:chosen}
  }
  if(op==='law'||op==='enact'){
    const {id:law,group,name:chosen}=resolve('law',a)
    const target={law,group,chosen}
    let rows
    try{rows=await read('legislation',target)}
    catch(e){
      if(op!=='law'||!e.message.includes('legislation 无匹配回执'))throw e
      return {law,name:chosen,live:false,canEnact:null,reasons:[e.message],details:lawDetails(law)}
    }
    if(!rows.some(r=>r[0]==='legislation')){
      const [,current,busy]=one(rows.filter(r=>r[0]==='law_base'))
      const active=plain(current)===chosen
      check(op==='law','没有核实可立项的候选法案，未提交')
      return {law,name:chosen,current:plain(current),currentLawEffects:lawAmendments(rows,'active_amendment'),active,busy:busy==='1',canEnact:active?false:null,
        reasons:[active?'已生效':'未匹配当前候选列表，可能是隐藏、地区限定或动态名称'],
        details:lawDetails(law,rows,lawByName(plain(current),group))}
    }
    const [,current,name,active,busy,can,tech,laws,visible]=one(rows.filter(r=>r[0]==='legislation'))
    const [,support,stance]=rows.find(r=>r[0]==='support')??[]
    const reasons=[]
    if(active==='1')reasons.push('已生效')
    if(busy==='1')reasons.push('已有法案审议中')
    if(can==='0'){
      if(tech==='0')reasons.push('缺少前置科技')
      if(laws==='0')reasons.push('前置法律不符')
      if(visible==='0')reasons.push('法案不可见')
      if(support==='0')reasons.push('缺少立法支持')
      if(!reasons.length)reasons.push('其他游戏限制')
    }
    check(plain(name)===chosen,'法律名称不匹配')
    if(op==='law')return {law,name:chosen,current:plain(current),currentLawEffects:lawAmendments(rows,'active_amendment'),details:lawDetails(law,rows,lawByName(plain(current),group)),active:active==='1',busy:busy==='1',canEnact:active==='0'&&busy==='0'&&can==='1',reasons,...support==null?{}:{supported:support==='1',agitatorOrMovementStance:stance==='1'}}
    check(busy==='0','已有法案在审议，不自动替换')
    check(active==='0'&&can==='1','当前不能启动该法案')
    await act('enact',target)
    const after=await runOps('bill',[],exchange)
    check(after.enacting===chosen,'未确认法案启动，请先检查 bill')
    return after
  }
  if(['budget','tax','wage'].includes(op)){
    const level=op==='budget'?null:int(a,5)
    const status=async()=>{
      const row=await get('budget')
      const [income,expenses,consumption,construction,wages]=row,[tax,wage]=row.slice(-2)
      return {income:+income,expenses:+expenses,consumption:+consumption,construction:+construction,wages:+wages,...bureaucracy(...row.slice(5,-2)),...reserveLevel(row.length===10?row[7]:null),tax:+tax,wage:+wage}
    }
    const before=await status()
    if(!level||before[op]===level)return before
    await act(op+level)
    const after=await status()
    check(after[op]===level,'财政档位未确认，请先检查 budget')
    return after
  }
  if(op==='options'||op==='select'){
    events??=JSON.parse(fs.readFileSync(new URL('./events.json',import.meta.url)))
    const def=events[a]??(op==='options'?{title:a,options:[]}:null),params=eventPacket(a,def)
    let header
    const poll=async()=>{
      const rows=await read('options',params)
      header=rows.header??header
      return parseOptions(rows,def,params)
    }
    const options=await poll()
    const shared=sharedEffects(a)
    const forcedSingle=options.length===1&&options[0].enabled
    if(shared.afterChoice?.manual)for(const o of options)o.manual=true
    if(op==='options'){
      const needDescWarn=options.some(o=>!o.tooltip)
      return {id:a,title:header?.title||def.title,...header?.description?{description:header.description.slice(0,500)}:{},
        count:options.length,...forcedSingle?{forcedSingle:true}:{},options,...shared,
        ...needDescWarn?{warning:'部分选项未取得原生说明。脚本值可能受目标、条件或隐藏效果影响，不能视为实局结算'}:{}}
    }
    if(args[3]!=null)check(JSON.stringify(options)===args[3],'事件选项已变化，停止使用记忆')
    const byDefault=b==='default',byIndex=!byDefault&&(c!=null||forcedSingle&&!options[0].selectable&&String(b)==='1')
    if(byIndex&&c!=null)check(int(c,12)===options.length,'可见选项数量变化，停止选择')
    const o=byDefault?one(options.filter(v=>v.default)):options[int(b,12)-1]
    check(!byDefault||(!o.warnings?.length&&!shared.afterChoice?.manual&&a!==petitions&&(!o.manual||a.startsWith('vle_'))),'涉及人口死亡、未核实效果或请愿，请查 options 并明确指定序号及可见总数（单项用 1）')
    check((byDefault||byIndex?o?.enabled:o?.selectable)&&options.length<=12,'事件已变化、选项不可用或标签不唯一，停止选择')
    const index=o.index
    const result=one(await read(byDefault?'select_default':byIndex?'select_index':'select',{event_id:a,...byDefault||byIndex?{}:{chosen:o.label},index:String(index),count:String(options.length)}))
    check(result[0]==='selected'&&result[1]===a,'选项回执不匹配，勿重试')
    check(!(await poll()).length,'该事件仍可见，结果未知，勿重复选择')
    return {id:a,index,label:o.label,...byIndex?{byIndex:true}:{},...byDefault?{default:true}:{},closed:true}
  }
  throw Error('未知操作')
}
