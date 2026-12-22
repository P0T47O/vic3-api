import test from 'node:test'
import assert from 'node:assert/strict'
import {COUNTRY} from './country.mjs'
import {article,articleData,inputs} from './articles.mjs'
import {transfer,transferPanel,shipAudit} from './transfer.mjs'

const peer=COUNTRY==='GBR'?'FRA':'GBR'
const draft={peer,date:'1847.6.1',offers:0,demands:0,mutual:0,bindingDays:1825}
function header(id,offer=true){
  return ['input_header',offer?COUNTRY:peer,offer?peer:COUNTRY,String(Object.keys(inputs).indexOf(id)+1),'1','1','1']
}
test('参数条款保留双方、数额与范围，方向、数额和期限均影响签名',()=>{
  const rows=[header('money_transfer'),['input_quantity','100','1','200']]
  const value=articleData(rows,peer,draft)
  assert.deepEqual(value.values,{quantity:100})
  assert.equal(value.direction,'offer')
  assert.notEqual(value.stamp,articleData([header(value.id,false),rows[1]],peer,draft).stamp)
  assert.notEqual(value.stamp,articleData(rows,peer,{...draft,bindingDays:3650}).stamp)
  assert.notEqual(value.stamp,articleData([rows[0],['input_quantity','120','1','200']],peer,draft).stamp)
  assert.throws(()=>articleData(rows,peer,{...draft,owe:true}))
  assert.throws(()=>articleData(rows,peer,{...draft,offers:1,demands:1},true))
})
test('商品、州、舰船和垄断条款漏参不能提交',()=>{
  for(const id of ['goods_transfer','state_transfer','acquire_monopoly_for_company','ship_transfer']){
    const rows=[header(id)]
    if(id==='goods_transfer')rows.push(['input_quantity','120','1','200'])
    if(id==='ship_transfer')rows.push(['input_ship_count','0'])
    assert.equal(articleData(rows,peer,draft).complete,false)
  }
})
test('正式发送须独立核对已加入的具体条款，拒绝旧签名和遗漏 confirm',async()=>{
  const saved={...draft,demands:1,canSend:true}
  const rows=[header('state_transfer',false),['input_state','甲州']]
  const writes=[]
  const context={resolve:()=>({id:peer}),inspect:async()=>saved,read:async()=>rows,
    once:async(...args)=>writes.push(args)}
  const {stamp}=await article(['review',peer],context)
  await assert.rejects(article(['send',peer,stamp],context))
  rows[1][1]='乙州'
  await assert.rejects(article(['send',peer,stamp,'confirm'],context))
  assert.equal(writes.length,0)
  rows[1][1]='甲州'
  const result=await article(['send',peer,stamp,'confirm'],context)
  assert.equal(result.confirmed,false)
  assert.deepEqual(writes,[['article_send',{peer,kind:'state_transfer',count:'1825',label_0:'甲州'}]])
})
const panel=(a,b)=>[['transfer_ready','1847.6.1'],['transfer_panel','1','0','1','0',b?'1':'0',b?'1':'0','0','0','0'],
  ['transfer_Left','11','甲军'],['transfer_size_Left',String(a),'0'],['transfer_size_Right',String(b),'0']]
test('拆分预览要求单位总数守恒，不能把全部兵力移入新编队',async()=>{
  const before=panel(10,0),stamp=transferPanel(before).stamp
  let current=before
  const writes=[]
  const context={read:async()=>current,once:async op=>{writes.push(op);current=panel(5,5)}}
  await assert.rejects(transfer(['all',stamp],context))
  const after=await transfer(['half',stamp],context)
  assert.equal(after.right.count,5)
  await assert.rejects(transfer(['confirm',stamp,'confirm'],context))
  await assert.rejects(transfer(['confirm',after.stamp],context))
  assert.deepEqual(writes,['transfer_half'])
  current=before
  await assert.rejects(transfer(['half',stamp],{...context,once:async()=>{current=panel(5,4)}}))
})
test('同类调兵不接受跨军种或同一 ID',async()=>{
  const context={read:async()=>[['transfer_ready','1847.6.1']],roster:async()=>[{id:'11',type:'army'},{id:'12',type:'fleet'}]}
  await assert.rejects(transfer(['open','11','11'],context),/已有窗口/)
  await assert.rejects(transfer(['open','11','12'],context),/同类/)
})

test('调兵提交按容量守恒核实，不以窗口关闭代替结果',async()=>{
  const current=panel(10,4),stamp=transferPanel(current).stamp
  for(const [newCapacity,confirmed] of [[2000,true],[1000,false],[0,false]]){
    let sent=false
    const context={read:async()=>current,once:async op=>{assert.equal(op,'transfer_confirm');sent=true},
      roster:async()=>sent?[{id:'11',type:'army',capacity:4000},{id:'12',type:'army',capacity:newCapacity}]:
        [{id:'11',type:'army',capacity:6000}]}
    const result=await transfer(['confirm',stamp,'confirm'],context)
    assert.equal(result.confirmed,confirmed)
    assert.equal(result.panelOpen,true)
  }
})
test('征召潜力与可选营数不一致时按分组计数，漏行拒绝',async()=>{
  const rows=[['transfer_units',COUNTRY],['transfer_groups_Army','1'],['transfer_group_Army','步兵','2'],
    ['transfer_unit_Army','步兵','0','0','0'],['transfer_unit_Army','步兵','1','1','0']]
  const context={read:async op=>op==='transfer_units'?rows:panel(14,0)}
  const x=await transfer(['units'],context)
  assert.equal(x.listed,2)
  assert.equal(x.panelCount,14)
  assert.equal(x.items[1].role,'conscript')
  rows.pop()
  await assert.rejects(transfer(['units'],context),/缺失/)
})
const naval=(a,b,prompt='0')=>[['transfer_ready','1847.6.1'],['transfer_panel','0','1','1','1','1','1',prompt,'0','0'],
  ['transfer_Left','11','甲舰队'],['transfer_Right','12','乙舰队'],
  ['transfer_size_Left','0',String(a)],['transfer_size_Right','0',String(b)]]
test('单舰按舰型和位置选中后走舰船移动回调',async()=>{
  const calls=[]
  const context={read:async op=>op==='transfer_units'?[['transfer_units',COUNTRY],['transfer_groups_Fleet','1'],
    ['transfer_group_Fleet','护卫舰','2'],['transfer_unit_Fleet','护卫舰','复仇','0',calls.length?'1':'0'],
    ['transfer_unit_Fleet','护卫舰','复仇','1','0']]:calls.length===2?naval(1,4):naval(2,3),
    once:async(op,fields)=>calls.push([op,fields.kind])}
  const {stamp}=await transfer(['units'],context)
  await transfer(['unit','1',stamp],context)
  assert.deepEqual(calls,[['transfer_pick','护卫舰'],['transfer_ship','护卫舰']])
})
test('舰队全并请求原版二次确认，后续核对只读且拒绝未生效的合并',async()=>{
  const current=naval(0,121,'1'),calls=[]
  let roster=[{id:'11',type:'fleet',ships:59},{id:'12',type:'fleet',ships:62}]
  const context={read:async()=>current,roster:async()=>roster,once:async op=>calls.push(op)}
  const x=await transfer(['confirm',transferPanel(current).stamp,'confirm'],context)
  assert.equal(x.confirmed,false)
  assert.equal(x.confirmationRequested,true)
  const args=x.next.split(' ').slice(1)
  assert.equal((await transfer(args,context)).matches,false)
  roster=[{id:'12',type:'fleet',ships:121}]
  assert.equal((await transfer(args,context)).matches,true)
  assert.deepEqual(calls,['transfer_prompt'])
})
test('数量无回执时提示只读核对且不重试',async()=>{
  const calls=[],context={inspect:async()=>draft,resolve:()=>({id:peer}),
    read:async()=>[header('money_transfer'),['input_quantity','100','1','200']],
    once:async op=>{calls.push(op);throw Error('无回执')}}
  const {stamp}=await article(['status',peer],context)
  await assert.rejects(article(['set',peer,'quantity','101',stamp],context),/article status/)
  assert.deepEqual(calls,['article_set'])
})

test('数量与上下限分行读取，任何一行缺失或重复都不能取得签名',()=>{
  const rows=[header('money_transfer'),['input_qty','105'],['input_min','1'],['input_max','2147483647']]
  assert.deepEqual(articleData(rows,peer,draft).range,{min:1,max:2147483647})
  for(const row of rows.slice(1)){
    assert.throws(()=>articleData(rows.filter(x=>x!==row),peer,draft))
    assert.throws(()=>articleData([...rows,row],peer,draft))
  }
})
test('缺数量时只允许明确指定方向和条款放弃输入，不读金额或关闭整个草案',async()=>{
  const writes=[]
  const context={resolve:()=>({id:peer}),inspect:async()=>({...draft,inputOpen:!writes.length}),
    read:async()=>[header('money_transfer')],once:async(...args)=>writes.push(args)}
  await assert.rejects(article(['status',peer],context),/article cancel/)
  const args=['cancel',peer,'offer','money_transfer','confirm']
  await assert.rejects(article(args.slice(0,-1),context))
  await assert.rejects(article(args,{...context,inspect:async()=>({...draft,offers:1,inputOpen:true})}))
  const result=await article(args,{...context,read:async()=>assert.fail('不应读取条款细节')})
  assert.equal(result.closed,true)
  assert.deepEqual(writes,[['article_close',{peer,kind:'offer_money_transfer'}]])
  await assert.rejects(article(args,context))
})
test('舰船核对保留同名舰、无归属舰及编队计数差异，缺行时拒绝推断',()=>{
  const rows=[['audit_size','3'],['audit_ship','复仇','11','1'],['audit_ship','复仇','12','0'],['audit_unassigned','胜利','2']]
  const fleets=[{id:'11',type:'fleet',ships:1},{id:'12',type:'fleet',ships:0}]
  const x=shipAudit(rows,fleets,'复仇')
  assert.deepEqual(x.matches.map(x=>x.fleet),['12','11'])
  assert.deepEqual(x.unassigned,['胜利'])
  assert.deepEqual(x.mismatches,[{id:'12',roster:0,listed:1}])
  assert.throws(()=>shipAudit(rows.slice(0,-1),fleets))
})
test('单舰可直接提交，舰数减少不得当成在途，多舰部分调动仍需实验开关',async()=>{
  const key='VIC3_EXPERIMENTAL_FLEET_TRANSFER',old=process.env[key]
  const current=naval(58,63),args=['confirm',transferPanel(current).stamp,'confirm']
  const writes=[],context={read:async()=>current,once:async op=>writes.push(op),
    roster:async()=>[{id:'11',type:'fleet',ships:writes.length?58:59},{id:'12',type:'fleet',ships:62}]}
  try{
    delete process.env[key]
    const multi=naval(57,64)
    await assert.rejects(transfer(['confirm',transferPanel(multi).stamp,'confirm'],{...context,read:async()=>multi}),/多艘/)
    assert.equal(writes.length,0)
    const result=await transfer(args,context)
    assert.equal(result.confirmed,false)
    assert.equal(result.status,'unverified')
    assert.equal(result.pending,false)
    assert.equal(result.next,'transfer audit')
    assert.deepEqual(result.fleetTotals,{before:121,after:120})
    assert.deepEqual(writes,['transfer_confirm'])
  }finally{if(old==null)delete process.env[key];else process.env[key]=old}
})

test('原生数量允许定点小数显示，非整值不作截断提交',()=>{
  const rows=[header('money_transfer'),['input_qty','100.00000'],['input_min','100'],['input_max','66217']]
  const result=articleData(rows,peer,draft)
  assert.equal(result.values.quantity,100)
  assert.equal(result.complete,true)
  rows[1][1]='100.50000'
  assert.equal(articleData(rows,peer,draft).complete,false)
  rows[1][1]=''
  assert.throws(()=>articleData(rows,peer,draft))
})
test('垄断权列表允许原生位置跳号，按稳定键选择，拒绝重复、缺行和旧签名',async()=>{
  const keys=['building_textile_mill','building_trade_center','building_coal_mine','building_dye_plantation']
  const rows=keys.map((key,i)=>['input_option_building_type',key,String([0,1,2,4][i])])
  const writes=[]
  const context={inspect:async()=>draft,resolve:()=>({id:peer}),
    read:async op=>op==='article_options'?[['input_total_building_type','4'],...rows]:
      [header('acquire_monopoly_for_company'),['input_company','甲公司'],
        ...writes.length?[['input_building_type',writes[0].chosen]]:[]],
    once:async(op,fields)=>writes.push(fields)}
  const query=()=>article(['options',peer,'building_type'],context)
  const result=await query()
  assert.equal(result.choices[3].name,keys[3])
  const set=()=>article(['set',peer,'building_type','4',result.stamp],context)
  rows[3][2]='2'
  await assert.rejects(query())
  rows[3][2]='5'
  await assert.rejects(set())
  const last=rows.pop()
  await assert.rejects(query())
  assert.equal(writes.length,0)
  last[2]='4'
  rows.unshift(last)
  assert.equal((await set()).values.building_type,keys[3])
})
test('调动另建第三支舰队时返回额外舰队与航行信息，不能当成到达',async()=>{
  const key='VIC3_EXPERIMENTAL_FLEET_TRANSFER',old=process.env[key]
  const current=naval(58,63),fleet=(id,ships)=>({id,type:'fleet',ships})
  let list=[fleet('11',59),fleet('12',62)]
  const context={read:async()=>current,roster:async()=>list,
    once:async()=>{list=[fleet('11',58),fleet('12',62),fleet('13',1)]},
    theater:async()=>({fleets:[{id:'11',moving:true,travelDays:40},{id:'12',moving:true,travelDays:40},
      {id:'13',moving:true,travelDays:28,status:null}]})}
  try{
    delete process.env[key]
    const x=await transfer(['confirm',transferPanel(current).stamp,'confirm'],context)
    assert.equal(x.confirmed,false)
    assert.equal(x.pending,true)
    assert.equal(x.status,'pending')
    assert.equal(x.extraFleets[0].id,'13')
    assert.equal(x.extraFleets[0].travelDays,28)
    assert.equal(x.maxTravelDays,40)
    assert.equal(x.next,'transfer verify 11 12 58 63 13')
    assert.deepEqual(x.fleetTotals,{before:121,after:121})
    const verify=()=>transfer(x.next.split(' ').slice(1),context)
    assert.equal((await verify()).matches,false)
    context.theater=async()=>({fleets:list.map(({id})=>({id,moving:id!=='13',travelDays:id==='13'?0:10}))})
    const day30=await verify()
    assert.equal(day30.allStationary,false)
    assert.equal(day30.status,'pending')
    assert.equal(day30.maxTravelDays,10)
    context.theater=async()=>({fleets:list.map(({id})=>({id,moving:false,travelDays:0}))})
    assert.equal((await verify()).allStationary,true)
    assert.equal((await verify()).status,'unverified')
    assert.equal((await verify()).matches,false)
    list=[fleet('11',58),fleet('12',63),fleet('13',1)]
    assert.equal((await verify()).countsMatch,true)
    assert.equal((await verify()).matches,false)
    list=[fleet('11',58),fleet('12',63)]
    assert.equal((await verify()).matches,true)
    assert.equal((await verify()).status,'confirmed')
    context.theater=async()=>{throw Error('无回执')}
    assert.equal((await verify()).allStationary,null)
  }finally{if(old==null)delete process.env[key];else process.env[key]=old}
})

test('参数条款默认开放，仍校验草案方向及可用条款',async()=>{
  const writes=[]
  const context={resolve:()=>({id:peer}),inspect:async()=>({...draft,inputOptions:['offer_money_transfer']}),
    read:async()=>[header('money_transfer'),['input_qty','100.00000'],['input_min','100'],['input_max','200']],
    once:async(...args)=>writes.push(args)}
  await assert.rejects(article(['open',peer,'demand','money_transfer'],context))
  const result=await article(['open',peer,'offer','money_transfer'],context)
  assert.equal(result.values.quantity,100)
  assert.deepEqual(writes,[['article_open',{peer,kind:'offer_money_transfer'}]])
})

test('41 项商品跳过位置 21 和 32，按连续序号选中，保留缺行、重名、旧签名保护',async()=>{
  const rows=Array.from({length:43},(_,i)=>['input_option_goods',i===22?'发动机':i===42?'鱼类':'商品'+i,String(i)])
    .filter(row=>!['21','32'].includes(row[2]))
  const writes=[]
  const context={inspect:async()=>draft,resolve:()=>({id:peer}),
    read:async op=>op==='article_options'?[['input_total_goods','41'],...rows]:
      [header('goods_transfer'),['input_qty','10.00000'],['input_min','10'],['input_max','10'],
        ...writes.length?[['input_goods',writes[0].chosen]]:[]],
    once:async(op,fields)=>writes.push(fields)}
  const query=()=>article(['options',peer,'goods'],context)
  const set=stamp=>article(['set',peer,'goods','22',stamp],context)
  const {choices,stamp}=await query()
  assert.equal(choices[21].name,'发动机')
  assert.equal(choices[40].name,'鱼类')
  const last=rows.pop()
  await assert.rejects(query(),/列表不完整/)
  rows.push(last)
  last[2]='22'
  await assert.rejects(query(),/位置重复/)
  last[2]='43'
  await assert.rejects(set(stamp),/最新/)
  last[2]='42'
  last[1]='发动机'
  await assert.rejects(set((await query()).stamp),/同名/)
  assert.equal(writes.length,0)
  last[1]='鱼类'
  rows.reverse()
  assert.equal((await set(stamp)).values.goods,'发动机')
  assert.equal(writes.length,1)
})
