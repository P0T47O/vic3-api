import {COUNTRY} from './country.mjs'
import {createHash} from 'node:crypto'

const rules={
  toll:['NoTolls','LowTolls','MediumTolls','HighTolls'],
  access:['Open','NoMilitary','Closed'],
  allowed:['NoEnemies','OnlyAllies','OnlyController']
}
const sides=['First','Second']
export function buildStraits({widgets,list,rx,eq,and,flag,size,row,sgui,once}){
  const model='AccessPlayer.AccessFirstMarket.GetStraits'
  const id='Strait.GetIDString'
  const labels=keys=>keys.map(k=>"SCOPE.GetFlagName('"+k+"')")
  const identity={identifier:'MakeScopeFlag('+id+')'}
  const reads=[rx('straits',null,row('strait',labels(['identifier','title']),{...identity,
    title:'MakeScopeFlag(Strait.GetNameNoFormatting)',v_open:flag('Strait.HasOpenAccess(GetPlayer.Self)'),
    v_civil:flag('Strait.HasNoMilitaryAccess(GetPlayer.Self)'),v_closed:flag('Strait.HasNoAccess(GetPlayer.Self)')}))]
  const writes=[]
  for(const side of sides){
    const state='Strait.Get'+side+'State',owner='Strait.Get'+side+'Controller'
    const scopes={...identity,allowed_status:'MakeScopeFlag(Strait.GetStateAllowedCountriesStatus('+state+'.Self))',region:'MakeScopeFlag('+state+'.GetNameNoFormatting)',controller:owner+'.MakeScope'}
    const mine=eq(owner+'.GetTagName','actor')
    for(const [key,options] of Object.entries(rules)){
      const [test,set,who]=key==='toll'?['ControllerHasTollRate','SetControllerTollRate',owner]:
        key==='access'?['StateHasAccess','SetStateAccess',state]:['StateHasAllowedCountries','SetStateAllowedCountries',state]
      for(const [i,value] of options.entries()){
        const action='Strait.'+set+value+'('+who+'.Self)'
        const current='Strait.'+test+value+'('+who+'.Self)'
        scopes['v_'+key+i]=flag(current)
        scopes['v_can_'+key+i]=flag(and(mine,'IsValid('+action+')'))
        writes.push(once('strait_set',action,and(eq(id,'chosen'),mine,eq(state+'.GetNameNoFormatting','region'),
          eq("'"+side+'_'+key+'_'+value+"'",'kind'),'Not('+current+')')))
      }
    }
    reads.push(rx('straits',null,row('strait_'+side,[...labels(['identifier','region']),"SCOPE.sCountry('controller').GetTagName","SCOPE.GetFlagName('allowed_status')"],scopes)))
  }
  widgets.push(rx('straits',null,sgui('straits',[],{v_count:size(model)})),
    list('straits',model,reads.join('\n')),list('strait_set',model,writes.join('\n')))
}

function check(ok,msg='海峡回执不完整或存在重名'){if(!ok)throw Error(msg)}
function current(keys,bits){
  check(bits.length===keys.length&&bits.every(x=>x==='0'||x==='1'))
  const values=keys.filter((_,i)=>bits[i]==='1')
  return values.length===1?values[0]:null
}
export function parseStraits(rows){
  const heads=rows.filter(x=>x[0]==='straits'),items=rows.filter(x=>x[0]==='strait')
  check(heads.length===1&&/^\d+$/.test(heads[0][1])&&items.length===+heads[0][1]&&
    rows.length===1+items.length*3&&new Set(items.map(x=>x[1])).size===items.length)
  return items.map(([,id,name,...bits])=>{
    check(id&&name)
    const result={id,name,ourAccess:current(rules.access,bits)}
    for(const side of sides){
      const found=rows.filter(x=>x[0]==='strait_'+side&&x[1]===id)
      check(found.length===1)
      const [,,state,controller,...values]=found[0]
      check(state&&controller!=null)
      const info=result[side]={state,controller:controller||null}
      if(values.length===21)info.allowedStatus=values.shift()||null
      check(values.every(x=>x==='1'||x==='0'))
      for(const [key,options] of Object.entries(rules)){
        const pairs=values.splice(0,options.length*2)
        check(pairs.length===options.length*2)
        const active=pairs.filter((_,i)=>i%2===0)
        const value=key==='allowed'&&info.allowedStatus==='所有国家'&&active.every(x=>x==='0')
          ?'All':current(options,active)
        info[key]={value,choices:value&&controller===COUNTRY?options.filter((x,i)=>x!==value&&pairs[2*i+1]==='1'):[]}
      }
      check(!values.length)
    }
    if(sides.some(s=>Object.keys(rules).some(k=>result[s][k].choices.length)))
      result.stamp=createHash('sha256').update(JSON.stringify([COUNTRY,result])).digest('hex').slice(0,16)
    return result
  })
}
export async function straits(op,args,{read,once}){
  const query=async()=>parseStraits(await read('straits'))
  if(op==='straits')return query()
  const [chosen,side,key,value,stamp,...extra]=args
  check(chosen&&sides.includes(side)&&Object.hasOwn(rules,key)&&rules[key].includes(value)&&stamp&&!extra.length,
    '用法 straitSet ID First|Second toll|access|allowed 目标值 签名')
  const inspect=async()=>(await query()).find(x=>x.id===chosen)
  const before=await inspect()
  check(before?.stamp===stamp&&before[side][key].choices.includes(value),'请按 straits 的最新签名和本国可选操作执行')
  const region=before[side].state
  await once('strait_set',{chosen,region,kind:[side,key,value].join('_')})
  const after=(await inspect())?.[side]
  check(after?.state===region&&after.controller===COUNTRY&&after[key].value===value,'未确认海峡政策变化，先检查 straits，勿重复提交')
  return {id:chosen,side,region,key,value,confirmed:true}
}
