import {createHash} from 'node:crypto'
import {COUNTRY} from './country.mjs'
import {numeric} from './diplomacy.mjs'
import {reformFields} from './reform-window.mjs'
export const extraOps=['formationStatus','disband','replaceShips','election','lobbies','work','researchQueue','movements','cabinet','formations','mobilize','demobilize','recruit','upgradeUnit','navy','supply','shipQueue','templates','ship']

const round=n=>Math.round(n*100)/100
export function bureaucracy(income,delta){
  if(income==null||delta==null)return {}
  const number=x=>Number(String(x).replace(/[, \u202f\u00a0]/g,'').replace('−','-'))
  const production=number(income),net=number(delta)
  if(!Number.isFinite(production)||!Number.isFinite(net))return {bureaucracy:null}
  return {bureaucracy:{production,usage:round(production-net),net,
    taxWasteEstimatePct:net>=0?0:production>0?round(100*Math.min(1,-net/production)):null}}
}
export function points(progress,cost,weekly,done=false){
  if(done)return {progress:cost==null?+progress:+cost,cost:cost==null?undefined:+cost,remaining:0,weeklyInnovation:weekly==null?undefined:+weekly,weeksEstimate:0}
  if(cost==null)return {progress:+progress}
  const remaining=Math.max(0,+cost-Number(progress))
  return {progress:+progress,cost:+cost,remaining,weeklyInnovation:+weekly,
    weeksEstimate:+weekly>0?Math.ceil(remaining/+weekly):null}
}

export async function runExtra(op,args,{read,get,act,once,resolve,data,check,int,one,plain,queue}){
  const [a,b,c,d]=args
  const rowsOf=(rows,key)=>rows.filter(r=>r[0]===key)
  const header=(rows,key)=>one(rowsOf(rows,key)).slice(1)
  const complete=(items,n,key)=>{
    check(Number.isInteger(+n)&&items.length===+n,key+' 回执不完整')
    return items
  }
  const named=(items,name)=>one(items.filter(x=>x.name===name))
  if(['formationStatus','disband','replaceShips'].includes(op)){
    const status=async()=>{
      const rows=await read('formation_status'),[date,armies,fleets]=header(rows,'formation_status')
      check(date&&armies&&fleets,'编制总数缺失')
      const list=['army','fleet'].flatMap((type,i)=>complete(rowsOf(rows,'roster_'+type),[armies,fleets][i],type)
        .map(([,id,name,current,max,disband,ships,replace,toggle])=>{
          check(id&&name&&[disband,...i?[replace,toggle]:[]].every(x=>['0','1'].includes(x)),'编制状态缺失')
          const item={type,id,name,manpower:numeric(current),capacity:numeric(max),canDisband:disband==='1',
            ...i?{ships:numeric(ships),replaceLostShips:replace==='1',canToggle:toggle==='1'}:{}}
          if(item.canDisband||item.canToggle)item.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,date,item])).digest('hex').slice(0,16)
          return item
        }))
      check(new Set(list.map(x=>x.id)).size===list.length,'编制 ID 重复')
      return list
    }
    const before=await status()
    if(op==='formationStatus')return before
    const item=one(before.filter(x=>x.id===a))
    const target={chosen:a,region:item.name,kind:item.type}
    if(op==='disband'){
      check(item.canDisband&&b&&item.stamp===b&&c==='confirm'&&args.slice(3).every(x=>x==null),'解散须使用 disband ID 最新签名 confirm')
      await once('formation_disband',target)
      const after=await status()
      check(after.length===before.length-1&&after.every(x=>x.id!==a&&before.some(y=>y.id===x.id)),'未确认解散，请核实编制，勿重试')
      return {id:a,name:item.name,disbanded:true}
    }
    check(item.type==='fleet'&&['on','off'].includes(b)&&args.slice(3).every(x=>x==null),'用法 replaceShips 舰队ID on|off 签名')
    if(item.replaceLostShips===(b==='on'))return {...item,changed:false}
    check(item.canToggle&&c&&item.stamp===c,'请复查舰队状态和最新签名')
    await once('replace_ships_'+b,target)
    const after=one((await status()).filter(x=>x.id===a))
    check(after.name===item.name&&after.replaceLostShips===(b==='on'),'未确认舰船替换策略，勿重试')
    return {...after,changed:true}
  }
  if(op==='election'||op==='lobbies'){
    check(args.every(x=>x==null),'此查询不接受操作参数')
    const data=await read(op)
    const [value]=header(data,op)
    const sorted=(key,n,index)=>complete(rowsOf(data,key),numeric(n),key).sort((a,b)=>a[index]-b[index]).map((r,i)=>{
      check(r[1]&&numeric(r[index])===i,key+' 序号或名称异常')
      return r
    })
    if(op==='lobbies')return sorted('lobby',value,4).map(([,name,category,target,,score,members])=>{
      check(category&&target,'游说团目标信息缺失')
      return {name,category,target,appeasement:numeric(score),memberGroups:numeric(members)}
    })
    check(['0','1'].includes(value),'选举状态未知')
    if(value==='0'){
      check(data.filter(r=>r[0]!=='free_reform').length===1,'选举状态冲突')
      return {enabled:false,parties:[],...reformFields(data)}
    }
    const [date,eligible,turnout,campaign,previous,n]=header(data,'election_poll')
    check(date&&[campaign,previous].every(v=>['0','1'].includes(v)),'选举信息缺失')
    const parties=sorted('poll_party',n,2).map(([,name,,share,voters])=>({
      name,pollVotingPowerShare:numeric(share),pollVoters:numeric(voters)
    }))
    return {enabled:true,date,campaign:campaign==='1',hasPrevious:previous==='1',...reformFields(data),
      eligibleVoters:numeric(eligible),turnout:numeric(turnout),parties,
      ...parties.length&&parties.every(x=>!x.pollVotingPowerShare&&!x.pollVoters)
        ?{pollWarning:'本期各党民调均为零，不能据此判断选举结果或支持度'}:{}}
  }
  if(op==='work'){
    const status=async()=>({paused:(await get('work'))[0]==='1'})
    const before=await status()
    if(!a||a==='status')return before
    check(['pause','resume'].includes(a),'使用 work pause 或 work resume')
    if(before.paused===(a==='pause'))return before
    await act('work_'+a)
    const after=await status()
    check(after.paused!==before.paused,'暂停状态未确认，请先检查 work')
    return after
  }
  if(op==='researchQueue'){
    const rows=await read(op),[weekly,top,bottom]=header(rows,op)
    const items=rows.filter(r=>r[0].startsWith('rq_')).map(([k,progress,cost,order,active])=>{
      const tech=k.slice(3)
      return {tech,name:data.tech[tech]?.name,position:+order,active:active==='1',...points(progress,cost,weekly)}
    }).sort((x,y)=>Number(y.active)-Number(x.active)||x.position-y.position)
    check(new Set(items.map(x=>x.tech)).size===items.length,'科技重复')
    const active=items.filter(x=>x.active).length
    check(active<=1,'同时收到多个在研科技')
    const expected=+top + +bottom + active
    return {weeklyInnovation:+weekly,items,expected,complete:expected===items.length}
  }
  if(op==='movements'){
    const rows=await read(op),[n]=header(rows,op)
    const items=rowsOf(rows,'movement').map(([,name,support,radicalism,yes,no])=>{
      const titles=(key,count)=>complete(rowsOf(rows,key).filter(r=>r[1]===name),count,key).map(r=>plain(r[2]))
      check(name&&Number.isFinite(+support)&&Number.isFinite(+radicalism),'政治运动数据无效')
      return {name:plain(name),supportPct:round(+support*100),radicalismPct:round(+radicalism*100),
        backs:titles('backs',yes),opposes:titles('opposes',no)}
    })
    return complete(items,n,op)
  }
  if(op==='cabinet'){
    const preview=async(submitted=false)=>{
      let rows
      try{rows=await read('cabinet')}
      catch(e){
        if(!e.message.includes('cabinet 无匹配回执'))throw e
        // A preview can briefly unmount while the panel rebuilds. Never retry a change.
        try{rows=await read('cabinet')}
        catch(err){throw Error((submitted?'内阁草案变更结果未知，勿重复提交':'尚未提交本次变更')+'。请核对 cabinet status 和 politics，检查面板或请愿限制。'+err.message)}
      }
      const [legit,changes,ruler,ok,...counts]=header(rows,'cabinet')
      const groups={}
      for(const [i,k] of ['add','addParty','remove','removeParty'].entries()){
        const list=complete(rowsOf(rows,'cabinet_'+k),counts[i],k)
        groups[k]=list.map(r=>({index:+r.at(-2)+1,...r.length===4?{name:plain(r[1])}:{},allowed:r.at(-1)==='1'}))
          .sort((x,y)=>x.index-y.index)
        check(groups[k].every((x,j)=>x.index===j+1),'内阁候选序号不完整')
      }
      return {predictedLegitimacy:+legit,changed:changes==='1',newRuler:ruler==='1',canConfirm:ok==='1',...reformFields(rows),...groups}
    }
    if(!a||a==='open'){
      await act('cabinet_open')
      await read('cabinet_start')
      return preview()
    }
    const before=await preview()
    if(a==='status')return before
    if(a==='reset'){await act('cabinet_reset');return preview(true)}
    if(a==='confirm'){
      check(before.canConfirm&&before.changed&&!before.newRuler&&before.predictedLegitimacy>=25,'不允许确认当前改组')
      check(String(b)===String(before.predictedLegitimacy),'请附上预览的合法性数值作为确认')
      await act('cabinet_confirm')
      return {submitted:true,predictedLegitimacy:before.predictedLegitimacy,next:'politics'}
    }
    check(['add','remove','addParty','removeParty'].includes(a),'请先运行 cabinet 查看可选操作')
    const party=a.endsWith('Party')
    if(!party&&!before[a].some(x=>x.name===b)){
      const opposite=a==='add'?'remove':'add'
      if(before[opposite].some(x=>x.name===b))return {...before,warning:'已在目标预览列表，未重复操作。实际在朝情况请查 politics'}
      throw Error('当前草案无此独立集团，核对 cabinet status 的政党列表与 politics，未提交')
    }
    check(typeof b==='string'&&b.trim(),'请指定成员名称或政党编号')
    const target=party&&/^\d+$/.test(b)?one(before[a].filter(x=>x.index===int(b,16))):named(before[a],b)
    if(party)check(target.name&&target.index<=16&&before[a].filter(x=>x.name===target.name).length===1,'政党名称缺失、重复或超出前 16 项，请核对模组和草案')
    check(target.allowed,'该成员当前不可调整')
    try{await act('cabinet_'+a,party?{index:String(target.index),chosen:target.name}:{chosen:target.name})}
    catch(e){throw Error('内阁草案变更结果未知，请查 cabinet status，勿重复提交。'+e.message)}
    const after=await preview(true)
    check(after[a].length<before[a].length&&!after[a].some(x=>x.name===target.name),'内阁预览未确认，请核实 cabinet status')
    if(party)check(after[a==='addParty'?'removeParty':'addParty'].some(x=>x.name===target.name),'未确认政党已转入目标列表，请核实 cabinet status')
    return after
  }
  async function formations(){
    const rows=await read('formations'),[armies,fleets]=header(rows,'formations')
    const list=(key,n)=>complete(rowsOf(rows,key),n,key).map(([,label,current,max,...tail])=>{
      const name=plain(label),[active,pending,count]=tail.slice(-3)
      check(name&&Number.isFinite(+current)&&Number.isFinite(+max),'编制读数无效')
      const parts=suffix=>rowsOf(rows,key+'_'+suffix).filter(r=>r[1]===label)
      const positions=parts('group')
      const conscripts=parts('conscript')
      const units=parts('unit')
      const capRow=key==='army'?rowsOf(rows,'army_conscript_cap').find(r=>r[1]===label):null
      const groups=positions.map(([, ,index,total,eligible])=>{
        const values=parts('count').filter(r=>r[2]===index)
        const value=total??(values.length===1?values[0][3]:undefined)
        const cRow=conscripts.find(r=>r[2]===index)
        const uRow=units.find(r=>r[4]===index)
        return {index:+index+1,...uRow?.[2]?{groupName:plain(uRow[2])}:{},...uRow?.[3]?{unitType:plain(uRow[3])}:{},
          count:/^\d+$/.test(value)?+value:null,
          canRecruit:eligible==='1'||parts('eligible').some(r=>r[2]===index),
          ...cRow?{expectedConscripts:+cRow[3],canRecruitConscript:cRow[4]==='1'}:{},
          ...uRow?{canUpgrade:uRow[5]==='1'}:{}}
      }).sort((x,y)=>x.index-y.index)
      const positionsComplete=groups.length===+count&&groups.every((g,i)=>g.index===i+1)
      const groupsComplete=positionsComplete&&groups.every(g=>g.count!==null)
      return {name,current:+current,max:+max,...capRow?{maxConscripts:+capRow[2]}:{},...key==='fleet'?{ships:+tail[0]}:{mobilized:active==='1',mobilizing:pending==='1'},
        groups,positionsComplete,groupsComplete,expectedGroups:+count}
    })
    return {armies:list('army',armies),fleets:list('fleet',fleets)}
  }
  if(op==='formations')return formations()
  if(['mobilize','demobilize','recruit','upgradeUnit'].includes(op)){
    const army=async()=>named((await formations()).armies,a)
    const before=await army()
    if(op==='upgradeUnit'){
      const matches=before.groups.filter(g=>b&&g.groupName===b)
      check(/^\d+$/.test(b)||matches.length===1,'请使用 formations 返回的唯一分组名称或分组序号')
      const index=int(/^\d+$/.test(b)?b:matches[0].index,8),group=one(before.groups.filter(g=>g.index===index))
      check(before.positionsComplete&&group.canUpgrade,'该分组当前没有可升级兵种或数据不完整')
      await once('upgrade_unit',{chosen:a,index:String(index)})
      const afterGroup=one((await army()).groups.filter(g=>g.index===index))
      check(!afterGroup.canUpgrade||afterGroup.unitType!==group.unitType,'兵种升级未确认，请先核实 formations，勿重复操作')
      return {army:a,index,previousUnit:group.unitType??null,unitType:afterGroup.unitType??null,upgraded:true}
    }
    if(op==='recruit'){
      const index=int(b,8),group=one(before.groups.filter(g=>g.index===index))
      const isConscript=d==='conscript'
      check(d==null||isConscript,'用法 recruit 军团名 分组序号 州名 [conscript]')
      check(before.positionsComplete&&(isConscript?group.canRecruitConscript:group.canRecruit),'分组回执不完整或当前不能增编')
      let region
      try{region=resolve('state',c).name}catch{region=c}
      check(region&&typeof region==='string','请指定州名')
      if(isConscript){
        await once('recruit_conscript',{chosen:a,index:String(index),region})
        const afterGroup=one((await army()).groups.filter(g=>g.index===index))
        check(afterGroup.expectedConscripts===group.expectedConscripts+1,'未确认新增征召兵，请检查 formations，勿重复操作')
        return {army:a,index,region,kind:'conscript',expectedConscripts:afterGroup.expectedConscripts,added:1}
      }
      const start=await queue()
      await once(op,{chosen:a,index:String(index),region})
      const after=await queue()
      const count=items=>items.filter(x=>x.region===region&&x.kind==='building_barrack').length
      check(count(after)===count(start)+1,'未确认新增兵营，请检查编制与 queue，勿重复操作')
      return {army:a,index,region,added:1}
    }
    const goal=op==='mobilize'
    if((before.mobilized||before.mobilizing)===goal)return before
    await act(op,{chosen:a})
    const after=await army()
    check((after.mobilized||after.mobilizing)===goal,'动员状态未确认，检查 formations')
    return after
  }
  const navy=async()=>{
    const row=await get('navy')
    check(row.length===10&&row.every(v=>v!==''&&Number.isFinite(+v)),'海军读数缺失')
    const [sailors,available,needed,constructionNeed,balance,militaryExpenses,supplyExpenses,supplyShips,deficit,supply]=row.map(Number)
    return {sailors,available,needed,constructionNeed,balance,militaryExpenses,supplyExpenses,supplyShips,deficit:!!deficit,supply}
  }
  if(op==='navy')return navy()
  if(op==='supply'){
    const level=int(a,5),before=await navy()
    if(before.supply===level)return before
    await act('supply'+level)
    const after=await navy()
    check(after.supply===level,'补给船档位未确认，请先核实 navy')
    return after
  }
  const ships=async()=>{
    const rows=await read('shipQueue',a?{kind:a}:{}),[count]=header(rows,'shipQueue')
    const items=rowsOf(rows,'ship').map(([,i,active,match])=>({position:+i,active:active==='1',...a?{matches:match==='1'}:{}}))
    return complete(items,count,'造船队列').sort((x,y)=>x.position-y.position)
  }
  if(op==='shipQueue')return ships()
  check(typeof a==='string'&&a,'请提供舰船设计的完整游戏内名称')
  const rows=await read('templates',{kind:a}),[total]=header(rows,'templates')
  const matches=rowsOf(rows,'template').map(([,i,ok])=>({index:+i+1,canBuild:ok==='1'}))
  if(op==='templates')return {name:a,total:+total,matches}
  const design=one(matches)
  check(!(await navy()).deficit,'现有水手不足')
  if(b)named((await formations()).fleets,b)
  else check(design.canBuild,'当前不能建造该设计')
  const before=await ships()
  await once(b?'ship_fleet':'ship',{kind:a,...b?{chosen:b}:{}})
  const after=await ships()
  check(after.length===before.length+1&&after.filter(x=>x.matches).length===before.filter(x=>x.matches).length+1,'未核实造船结果，请检查 shipQueue，勿重复操作')
  return {name:a,fleet:b,added:1}
}
