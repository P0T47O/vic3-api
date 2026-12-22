import {randomBytes} from 'node:crypto'

export const labKeys={tag:/^[A-Z][A-Z0-9]{2}$/,tech:/^(?=.{1,80}$)[a-z][a-z0-9_]*(?:-[a-z0-9_]+)*$/}
// VLE5 operation names must be word characters. Keep literal IDs in all game effects.
export const labReceipt=(kind,id)=>kind==='tech'&&id.includes('-')
  ?'lab_techx_'+id.replaceAll('_','_u').replaceAll('-','_h')
  :'lab_'+kind+'_'+id

// No effect text comes from the wire. Only catalog IDs explicitly named for
// this build can become script literals. The ordinary build emits no handlers.
export function labConfig(args,data){
  const enabled=args.includes('--dev-tools')
  const options=args.filter(x=>x.startsWith('--dev-'))
  if(!options.length)return null
  if(!enabled||args.includes('--stage')||options.some(x=>x!=='--dev-tools'&&!/^--dev-(tags|tech)=/.test(x)))
    throw Error('调试接口只允许在独立测试目录显式构建，不能打包到 stage')
  const select=(flag,table,re)=>{
    const values=args.filter(x=>x.startsWith(flag)).flatMap(x=>x.slice(flag.length).split(','))
    if(values.some(x=>!re.test(x)||!Object.hasOwn(table,x)))throw Error(flag+' 包含未知或非法目标')
    return [...new Set(values)]
  }
  const tag=select('--dev-tags=',data.country,labKeys.tag)
  const tech=select('--dev-tech=',data.tech,labKeys.tech)
  if(!tag.length&&!tech.length||tag.length+tech.length>32)throw Error('测试构建需明确指定 1 到 32 个允许的国家或科技')
  return {id:randomBytes(10).toString('hex'),tag,tech}
}
export const armKey=lab=>'vle_lab_'+lab.id
export const sessionKey=lab=>armKey(lab)+'_session'

export function buildLab(lab,{widgets,sgui,rx,eq,flag,and}){
  if(!lab)return
  const key=armKey(lab)
  const once="GetVariableSystem.Exists('"+key+"')"
  const session="GetVariableSystem.Exists('"+sessionKey(lab)+"')"
  const switchOn="Or("+once+","+session+")"
  const open="GetVariableSystem.Exists('vle_ui_open')"
  const match=eq("'"+lab.id+"'",'label_0')
  const gate=and('InDebugMode',open,switchOn,match,eq("'confirm'",'label_1'))
  const clear="GetVariableSystem.Clear('"+key+"')"
  const allowed=and('InDebugMode','Not(GameHasMultiplePlayers)','TimeKeeper.IsPaused','Not(IsPauseMenuShown)',open)
  for(const id of [key,sessionKey(lab)]){
    widgets.push("state = { name = "+id+"_close trigger_when = \"["+and("GetVariableSystem.Exists('"+id+"')",'Not('+allowed+')')+"]\" on_start = \"[GetVariableSystem.Clear('"+id+"')]\" }")
  }
  widgets.push(rx('lab_status',match,sgui('lab_status',['TimeKeeper.GetCurrentDate.GetString'],{
    v_debug:flag('InDebugMode'),v_armed:flag(and(allowed,switchOn)),v_session:flag(and(allowed,session))})))
  for(const kind of ['tag','tech'])for(const id of lab[kind]){
    const country=kind==='tag'
    const condition=country?'exists = c:'+id+' c:'+id+' = { is_player = no }':'NOT = { has_technology_researched = '+id+' }'
    const effect=country?'play_as = c:'+id:'add_technology_researched = '+id
    const guard='NOT = { has_variable = vle_turn_pending } '+condition
    // Log the old tag before play_as. The client always reads back independently.
    const action=sgui(labReceipt(kind,id),['THIS.GetCountry.GetTagName'],{},guard,true,'',effect)
    widgets.push(rx('lab_'+kind,and(gate,eq("'"+id+"'",'chosen'),action.replace('.Execute(','.IsValid(')),action,clear))
  }
}
