import {blocks,options,reportBody,reportFile} from './panel-format.mjs'
import {armKey,sessionKey} from './build-lab.mjs'
const script=(name,method='IsValid')=>"GetScriptedGui('vle_ui_"+name+"')."+method+"(GuiScope.SetRoot(GetPlayer.MakeScope).End)"
const state=(i,j)=>script(i+'_'+j)
const exists=k=>"GetVariableSystem.Exists('vle_ui_"+k+"')"
const set=k=>"GetVariableSystem.Set('vle_ui_"+k+"','yes')"
const clear=k=>"GetVariableSystem.Clear('vle_ui_"+k+"')"
const run=k=>script(k,'Execute')
const ids=(i,choices)=>choices.map((_,j)=>i+'_'+(j+1))
export function censusPanel({widgets,rx}){
  widgets.push(rx('census',null,run('read')))
}

export function buildPanel({sgui,mod,visible,lab=null}){
  // Read flags directly, without nesting GuiScope builders inside AddScope.
  const reads=options.map(([, ,choices],i)=>{
    const log=j=>`debug_log = "VLE5;[Localize('vle_token')];ui_slot;[THIS.GetCountry.GetTagName];${i};${j};!"`
    return ids(i,choices).map((name,j)=>
      (j?'else_':'')+'if = { limit = { has_variable = vle_ui_'+name+' } '+log(j+1)+' }'
    ).join(' ')+' else = { '+log(0)+' }'
  })
  sgui('ui_read',reads.join('\n    '))
  const labels=[]
  const key=value=>{
    if(value.startsWith('vle_digest_'))return value
    const id='vle_manual_'+labels.length
    labels.push(' '+id+': "'+value+'"')
    return id
  }
  const pos=(x,y,w,h)=>'position = { '+x+' '+y+' } size = { '+w+' '+h+' }'
  const show=v=>v?'visible = "['+v+']"':''
  const box=(x,y,w,h,value,style='medium',v='')=>
    'textbox = { '+pos(x,y,w,h)+' using = fontsize_'+style+' elide = right text = "'+key(value)+'" '+show(v)+' }'
  const btn=(x,y,w,value,actions,attr='')=>
    'button = { '+pos(x,y,w,34)+' using = default_button using = fontsize_medium text = "'+key(value)+'" '+attr+' '+
      actions.map(a=>'onclick = "['+a+']"').join(' ')+' }'
  const section=(condition,parts)=>'widget = { size = { 100% 100% } '+show(condition)+'\n'+parts.join('\n')+'\n}'
  const controls=[],reset=[]
  options.forEach(([k,label,choices],i)=>{
    const names=ids(i,choices)
    const unset=names.map(n=>'if = { limit = { has_variable = vle_ui_'+n+' } remove_variable = vle_ui_'+n+' }').join(' ')
    reset.push(unset)
    const y=124+i*53
    controls.push(box(34,y+4,143,30,label))
    const width=Math.floor(470/choices.length)
    choices.forEach(([,value],j)=>{
      const name=names[j]
      sgui('ui_'+name,'','has_variable = vle_ui_'+name)
      // Selection queries are separate from the always-available writer.
      sgui('ui_set_'+name,unset+' set_variable = { name = vle_ui_'+name+' value = 1 }')
      const active=k==='reports'&&j===0?'Not('+state(i,2)+')':state(i,j+1)
      controls.push(btn(181+width*j,y,width-5,value,[run('set_'+name)],'enabled = "[And(TimeKeeper.IsPaused,Not('+active+'))]"'),
        box(181+width*j,y+33,width-5,18,'#gold 已选#!','xsmall',active))
    })
  })
  sgui('ui_reset',reset.join(' '))
  controls.push(btn(34,463,149,'恢复默认',[run('reset')],'enabled = "[TimeKeeper.IsPaused]"'),
    box(200,465,457,28,'未选项沿用客户端设置，战报默认开启。','small'),
    box(34,508,624,24,'暂停时修改，随本国存档保存。下次执政规划时生效。','small'),
    box(34,535,624,24,'紧急事件仍会立即上报。开启战报后由本地客户端更新。','small'))
  const reports=exists('reports'),ledger=exists('ledger')
  const enabled='Not('+state(5,2)+')',current="EqualTo_string(GetPlayer.GetTagName,Localize('vle_digest_country'))"
  const ready='And('+enabled+','+current+')'
  const scroll=(key,headers=[])=>{
    const line=(name,hide=false)=>'textbox = { using = fontsize_small autoresize = yes multiline = yes align = nobaseline minimumsize = { 575 -1 } maximumsize = { 575 -1 } text = "'+name+'" '+
      (hide?show("Not(EqualTo_string(Localize('"+name+"'),'—'))"):'')+' }'
    const content=[...headers.map(h=>line(h)),...Array.from({length:blocks[key]},(_,i)=>line('vle_digest_'+key+i,true))]
    return 'scrollarea = { name = vle_scroll_'+key+' '+pos(30,148,625,386)+' scrollbarpolicy_horizontal = always_off scrollbar_vertical = { using = vertical_scrollbar } scrollwidget = { vbox = { spacing = 12 layoutpolicy_vertical = preferred '+content.join('\n')+' } } }'
  }
  const summary=[box(34,111,626,29,'vle_digest_period','small'),
    scroll('story',['vle_digest_coverage',...Array.from({length:8},(_,i)=>'vle_digest_stat'+i),key('#gold 历届大事记#!')])]
  const log=[box(34,111,626,29,'vle_digest_archive','small'),scroll('ledger')]
  const lock=lab?[armKey(lab),sessionKey(lab)].map(id=>"GetVariableSystem.Clear('"+id+"')"):[]
  const top=[
    box(32,16,lab?190:500,38,'#bold 执政手册#!','large'),
    ...lab?labButtons():[],
    btn(573,15,82,'关闭',[...lock,clear('open')]),
    btn(30,65,196,'执政设置',[clear('reports'),clear('ledger')],'enabled = "['+reports+']"'),
    btn(241,65,196,'决策档案',[set('reports'),set('ledger')],'enabled = "[Not(And('+reports+','+ledger+'))]"'),
    btn(452,65,201,'四年简报',[set('reports'),clear('ledger')],'enabled = "[Not(And('+reports+',Not('+ledger+')))]"'),
    section('Not('+reports+')',controls),
    section(reports,[
      box(36,160,607,30,'请先在执政设置中开启游戏内战报。','medium','Not('+enabled+')'),
      box(36,206,607,30,'等待本国首次调查。由本地客户端同步最近一次记录。','medium','And('+enabled+',Not('+current+'))'),
      section(ready,[section(ledger,log),section('Not('+ledger+')',summary),
        box(34,550,626,24,'本地缓存，按快照日期归档。切换存档后请等待同步。','small')])
    ])
  ]
  function labButtons(){
    const id=armKey(lab),armed="GetVariableSystem.Exists('"+id+"')"
    const session="GetVariableSystem.Exists('"+sessionKey(lab)+"')"
    const tip=key('仅测试副本 · 连续授权允许本次暂停期间多次操作。关闭手册或走时即锁定。换国 '+(lab.tag.join('、')||'无')+'。科技 '+(lab.tech.join('、')||'无'))
    const attr=' tooltip = "'+tip+'" '
    const available=attr+show('And(InDebugMode,Not(Or('+armed+','+session+')))')+' enabled = "[And(TimeKeeper.IsPaused,EqualTo_string(Localize(\'vle_command\'),\'idle\'))]"'
    return [
      btn(225,15,150,'允许一次测试操作',["GetVariableSystem.Set('"+id+"','yes')"],available),
      btn(383,15,176,'本次暂停连续授权',["GetVariableSystem.Set('"+sessionKey(lab)+"','yes')"],available),
      btn(225,15,334,'#red 单次授权 · 点击锁定#!',lock,attr+show(armed)),
      btn(225,15,334,'#red 连续测试中 · 点击锁定#!',lock,attr+show(session))
    ]
  }
  const body='button = { name = vle_manual_button parentanchor = hcenter '+pos(0,88,120,32)+
    ' using = default_button using = fontsize_medium text = "'+key('执政手册')+'" '+show(visible)+
    lock.map(action=>' onclick = "['+action+']"').join('')+
    ' onclick = "[GetVariableSystem.Toggle(\'vle_ui_open\')]" }\n'+
    'widget = { name = vle_manual_window parentanchor = center size = { 686 590 } '+show('And('+visible+','+exists('open')+')')+
    ' background = { using = default_background }\n'+top.join('\n')+'\n}'
  mod('localization/simp_chinese/vle_manual_l_simp_chinese.yml','l_simp_chinese:\n'+labels.join('\n')+'\n')
  mod(reportFile,reportBody())
  return body
}
