import test from 'node:test'
import assert from 'node:assert/strict'
import {COUNTRY} from './country.mjs'
import {seaRoute} from './combat.mjs'
import {runOps} from './ops.mjs'
import {packet} from './wire-format.mjs'
import {parseIncorporation,parseOwnership} from './property.mjs'
import {inspectActions} from './foreign.mjs'
import {blockedReason,parseDraft} from './treaties.mjs'
const peer=COUNTRY==='CHI'?'JAP':'CHI'
test('条约集团资格按来源和目标方向核对实际领袖身份',()=>{
  const rows=[['draft',COUNTRY,peer,'1876','1825','0','1','1','0','0','0','0','0','0','0','0','0'],
    ['draft_leaders',COUNTRY,peer,'0','1'],['blocked_join_power_bloc',peer],['blocked_offer_host_power_bloc_embassy',peer]]
  const draft=parseDraft(rows,peer)
  assert.equal(draft.blocLeaders[peer],true)
  assert.ok(draft.blocked[0].reason.includes(peer+' 是国家集团领袖'))
  assert.ok(draft.blocked[0].reason.includes(COUNTRY+' 不是国家集团领袖'))
  assert.equal(draft.blockedOffers[0].reason,null)
})
const sea=['sea_probe',COUNTRY],marker=['sea_marker','黄海'],panel=['sea_panel','黄海']
test('海区以实时标记或海区面板为准，拒绝缺失、错区与重名',()=>{
  assert.equal(seaRoute([sea],'黄海').ready,false)
  assert.equal(seaRoute([panel,sea],'黄海').route,'panel')
  assert.equal(seaRoute([panel,sea,marker],'黄海').route,'marker')
  assert.throws(()=>seaRoute([sea,marker,marker],'黄海'))
  assert.throws(()=>seaRoute([sea,marker],'东海'))
  assert.throws(()=>seaRoute([marker],'黄海'))
})
test('巡逻选中舰队后重读海区，丢失时不写，派遣后独立核对',async()=>{
  const id='201326860'
  for(const lost of [true,false]){
    let reads=0,sent=0,selected=false
    const run=runOps('patrol',[id,'黄海'],async req=>{
      packet('loc',req)
      switch(req.command){
        case 'theater':return [['theater','0','0','1'],['sea',id,'第三舰队','驻扎',selected?'1':'0','0','0','1','0']]
        case 'missions':return sent?[['missions',id,'0','1','1'],['mission_active',id,'投射力量','1'],['mission_region',id,'黄海']]:
          [['missions',id,'1','0','0'],['mission_item',id,'投射力量']]
        case 'seas':return [['sea_scan',COUNTRY,'1'],['sea_catalog','STATE_YELLOW_SEA','黄海']]
        case 'sea_target':return ++reads===1?[sea,marker]:lost||reads===2?[sea]:[sea,['sea_movement','黄海']]
        case 'fleet_select':selected=true;return [['acted','0']]
        case 'fleet_unselect':selected=false;return [['acted','0']]
        case 'patrol':
          assert.deepEqual(req,{command:'patrol',chosen:id,region:'黄海',kind:'投射力量',index:'movement'})
          sent++
          return [['once',COUNTRY]]
        default:throw Error(req.command)
      }
    })
    if(lost)await assert.rejects(run,/海区标记/)
    else assert.equal((await run).confirmed,true)
    assert.equal(sent,lost?0:1)
    if(lost)assert.equal(selected,false)
    assert.equal(reads,3)
  }
})
test('舰队选中延迟、无响应、冲突和原有选择均不重复操作',async()=>{
  const id='67109092'
  for(const mode of ['delay','missing','conflict','existing','stuck','timeout']){
    let selecting=false,reads=0,selects=0,clears=0,probes=0,sends=0
    const run=runOps(['missing','conflict','timeout'].includes(mode)?'patrol':'patrolCheck',[id,'黄海'],async req=>{
      packet('loc',req)
      switch(req.command){
        case 'theater':{
          if(selecting)reads++
          const selected=mode==='existing'||(selecting&&mode!=='missing'&&reads>=2)
          return [['theater','0','0','2'],['sea',id,'第一舰队','驻扎',selected?'1':'0','0','0','1','0'],
            ['sea','50331850','第三舰队','驻扎',selecting&&mode==='conflict'?'1':'0','0','0','1','0']]
        }
        case 'missions':return [['missions',id,'1','0','0'],['mission_item',id,'投射力量']]
        case 'seas':return [['sea_scan',COUNTRY,'1'],['sea_catalog','STATE_YELLOW_SEA','黄海']]
        case 'sea_target':return ++probes===1?[sea,marker]:[sea,['sea_movement','黄海']]
        case 'fleet_select':selects++;selecting=true;return [['acted','29']]
        case 'fleet_unselect':clears++;selecting=mode==='stuck';return [['acted','30']]
        case 'patrol':sends++;throw Error('timeout')
        default:throw Error(req.command)
      }
    })
    if(['missing','conflict'].includes(mode)){
      await assert.rejects(run,/未确认单支舰队选中/)
      assert.equal(reads,mode==='missing'?3:1)
      assert.equal(probes,1)
    }else if(mode==='stuck')await assert.rejects(run,/未确认恢复/)
    else if(mode==='timeout')await assert.rejects(run,/timeout/)
    else{
      const result=await run
      assert.equal(result.selectionReads,mode==='existing'?1:2)
      assert.equal(result.selection,mode==='existing'?'preserved':'restored')
      assert.equal(result.route,'movement')
      assert.equal(result.attempted,false)
    }
    assert.equal(selects,mode==='existing'?0:1)
    assert.equal(clears,['delay','stuck'].includes(mode)?1:0)
    assert.equal(sends,mode==='timeout'?1:0)
  }
})
test('召回后保留移动天数，取消选择只作用于唯一选中且无任务的舰队',async()=>{
  const id='67109092'
  let selected=true,other=false,busy=false,clears=0
  const read=async req=>{
    packet('loc',req)
    switch(req.command){
      case 'theater':return [['theater','0','0','2'],
        ['sea',id,'第一舰队','running',selected?'1':'0','1','3','1.00000','0'],
        ['sea','50331850','第三舰队','改造船舰',other?'1':'0','0','0','1','0']]
      case 'missions':return busy?[['missions',id,'0','1','1'],['mission_active',id,'投射力量','1'],['mission_region',id,'黄海']]:
        [['missions',id,'1','0','0'],['mission_item',id,'投射力量']]
      case 'fleet_unselect':
        assert.equal(req.chosen,id)
        clears++
        selected=false
        return [['acted','30']]
      default:throw Error(req.command)
    }
  }
  const clear=(target=id)=>runOps('clearFleetSelection',[target],read)
  const {fleets}=await runOps('theater',[],read)
  assert.equal(fleets[0].moving,true)
  assert.equal(fleets[0].travelDays,3)
  assert.equal(fleets[0].status,null)
  assert.equal(fleets[1].status,'改造船舰')
  await assert.rejects(clear('第一舰队'),/舰队 ID/)
  other=true
  await assert.rejects(clear(),/其他编队/)
  other=false
  busy=true
  await assert.rejects(clear(),/有任务/)
  busy=false
  assert.equal(clears,0)
  assert.deepEqual(await clear(),{chosen:id,attempted:true,selected:false})
  assert.deepEqual(await clear(),{chosen:id,attempted:false,selected:false})
  assert.equal(clears,1)
})
test('舰队汇总按 ID 关联，区分在途、投射、召回后移动和无任务',async()=>{
  const id='67109092'
  for(const phase of ['moving','generating','returning','noMission','wrong']){
    const moving=['moving','returning'].includes(phase),active=['moving','generating'].includes(phase)
    const run=runOps('fleetStatus',[id],async req=>{
      packet('loc',req)
      switch(req.command){
        case 'theater':return [['theater','0','0','1'],['sea',id,'第一舰队','状态','0',moving?'1':'0',moving?'3':'0','1','0']]
        case 'missions':return active?[['missions',id,'0','1','1'],['mission_active',id,'投射力量','1'],['mission_region',id,'黄海']]:[['missions',id,'0','0','0']]
        case 'projection':return [['projection','1'],['project_fleet',phase==='wrong'?'8':id,'第一舰队',active?'1':'0',phase==='generating'?'1':'0','0','0']]
        default:throw Error(req.command)
      }
    })
    if(phase==='wrong')await assert.rejects(run,/不匹配/)
    else assert.equal((await run).phase,phase==='returning'?'moving':phase)
  }
})
test('内阁草案政党可按名称或编号调整，同时核对名称与位置',async()=>{
  for(const input of ['自由党','1']){
    let staged=false
    const result=await runOps('cabinet',['addParty',input],async req=>{
      packet('loc',req)
      if(req.command==='cabinet')return [['cabinet','65',staged?'1':'0','0','1','0',staged?'0':'1','0',staged?'1':'0'],
        [staged?'cabinet_removeParty':'cabinet_addParty','自由党','0','1']]
      assert.deepEqual(req,{command:'cabinet_addParty',index:'1',chosen:'自由党'})
      assert(!staged)
      staged=true
      return [['acted','30']]
    })
    assert.equal(result.removeParty[0].name,'自由党')
  }
})
test('清洗整合时间，明确区分建筑不存在与回执不完整',()=>{
  const rows=[['incorporation_total','1'],['incorporation','盛京','167.76','0.14326','0','1','0'],['incorporation_time','盛京','\x15V 12年\x15!']]
  assert.equal(parseIncorporation(rows)[0].timeLeft,'12年')
  const target={region:'京畿',kind:'building_textile_mill'}
  for(const row of [['ownership','京畿','','0','1876','0','0','0','0'],['ownership_missing','京畿']])
    assert.throws(()=>parseOwnership([row],target),/未找到已建建筑/)
  assert.throws(()=>parseOwnership([],target),/不完整/)
})
test('国有化窗口报价只读，分别读取补偿与关系提示，无校验码',async()=>{
  const result=await runOps('nationalizeQuote',[],async req=>{
    packet('loc',req)
    assert.equal(req.command,'nationalize_quote')
    const rows=[['nationalize_quote','1876','1','1','125.25000','1']]
    rows.token='ra1'
    rows.raw='VLEQ;ra1;'+COUNTRY+';0;vleBegin关系变化vleEnd;ra1;END\n'
    return rows
  })
  assert.equal(result.compensationTotal,125.25)
  assert.equal(result.relations,'关系变化')
  assert.equal(result.radicalization,null)
  assert.equal(result.stamp,undefined)
})
function sample(id,effects,valid=true){
  const rows=[['da_check_'+id,peer,'0',valid?'1':'0','0','0']]
  rows.token='r123'
  rows.raw='VLEA;r123;'+COUNTRY+';'+id+';effects;vleBegin'+effects+'vleEnd;r123;END\n'
  return rows
}
test('有效外交命令可使用完整效果说明，缺失或仅有标题时不签发',async()=>{
  for(const op of ['rivalry','embargo','expelDiplomats']){
    const id=op==='expelDiplomats'?'expel_diplomats':op
    for(const body of ['效果：\n• 关系变化','效果：','']){
      const preview=await runOps(op,op==='expelDiplomats'?[peer]:[peer,'on'],async req=>{
        if(req.command==='peer')return [['peer',peer]]
        assert.equal(req.command,'actions')
        const rows=sample(id,body)
        rows.push(['da_context_'+id,peer,'1876','-50'])
        if(id==='expel_diplomats')rows.push(['expulsion',peer,'0'])
        return rows
      })
      assert.equal(!!preview.stamp,body.includes('关系变化'))
    }
  }
})
test('驱逐标志必须与预览对象相同，错配不生成凭证',async()=>{
  await assert.rejects(runOps('expelDiplomats',[peer],async req=>{
    if(req.command==='peer')return [['peer',peer]]
    const rows=sample('expel_diplomats','效果：驱逐外交官')
    rows.push(['da_context_expel_diplomats',peer,'1876','-50'],['expulsion',COUNTRY,'1'])
    return rows
  }),/驱逐标记与目标不符/)
})
test('集团资格和自治占位值均不凭空推断',()=>{
  const id='invite_to_power_bloc',rows=sample(id,'邀请',false)
  rows.push(['invite_bloc_status','0','0'])
  assert.match(inspectActions(rows,peer,id).commandDesc,/尚未加入/)
  const key='da_increase_autonomy_of_subject'
  const result=inspectActions(sample(key,'• 自治权提高至\n• 减少30独立倾向'),peer,key)
  assert.ok(result.incompleteEffects)
  assert.match(result.effects,/目标附庸类型未知/)
  assert.equal(blockedReason('X大不列颠不是国家集团领袖\nX我们是国家集团领袖'),'未满足条件：大不列颠不是国家集团领袖\n未满足条件：我们是国家集团领袖')
})
