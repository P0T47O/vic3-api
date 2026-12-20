export const extraOps=['work','researchQueue','movements','cabinet','formations','mobilize','demobilize','recruit','upgradeUnit','navy','supply','shipQueue','templates','ship']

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
      return {predictedLegitimacy:+legit,changed:changes==='1',newRuler:ruler==='1',canConfirm:ok==='1',...groups}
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
      const index=int(b,8),group=one(before.groups.filter(g=>g.index===index))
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
