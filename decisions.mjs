import fs from 'node:fs'
// Decision metadata stays in the client. It must never become a game argument.
export function reason(text){
  if(typeof text!=='string'||!text.trim()||/[\u0000-\u001f\u007f]/u.test(text)||[...text.trim()].length>160)
    throw Error('决策理由须为 1 至 160 个字符的单行文字')
  return text.trim()
}
export function splitWhy(input){
  const args=[]
  let why
  for(let i=0;i<input.length;i++){
    const v=input[i]
    if(v==='--why'||typeof v==='string'&&v.startsWith('--why=')){
      if(why!==undefined)throw Error('请勿重复指定 --why')
      const text=v==='--why'?input[++i]:v.slice(6)
      if(typeof text==='string'&&text.startsWith('--'))throw Error('--why 后缺少决策理由')
      why=reason(text)
    }else args.push(v)
  }
  return {args,why}
}
export function inheritReason(execute,why){
  if(!why)return execute
  return (op,...args)=>op==='options'||splitWhy(args).why?execute(op,...args):execute(op,...args,'--why',why)
}
const titles={
  personAct:'人物互动',
  decision:'执行国家决议',movement:'调整政治运动',formNation:'成立国家',unifySupport:'调整统一支持',
  interact:'外交互动',
  embargo:'禁运',rivalry:'宿敌关系',expelDiplomats:'驱逐外交官',
  createCompany:'成立公司',removeCompany:'解散公司',charter:'调整公司授权',
  incorporate:'整合州',privatize:'私有化许可',nationalize:'国有化一级',
  expand:'扩建',downsize:'缩减',top:'优先建设',bottom:'延后建设',drop:'取消建设',work:'政府施工',
  research:'研究',enqueue:'加入科研队列',dequeue:'移出科研队列',enact:'推动立法',withdraw:'撤回法案',
  tax:'调整税率',wage:'调整工资',consumption:'消费税',tariff:'关税',subsidy:'贸易补贴',subsidize:'建筑补贴',
  decree:'州法令',institution:'机构投入',cabinet:'内阁改组',switch:'切换生产方式',petition:'政府请愿',
  invite:'邀请鼓动者',proposal:'回应外交提议',journalClick:'日志选择',draft:'条约草案',leaveTreaty:'退出条约',cancelLanding:'取消登陆',transfer:'调动编队单位',article:'条约参数',disband:'解散编队',replaceShips:'舰船损失替换',invest:'海外投资',straitSet:'调整海峡政策',
  improve:'改善关系',stop_improving:'停止改善关系',damage:'破坏关系',stop_damaging:'停止破坏关系',
  colonize:'建立殖民地',colony:'殖民管理',conquer:'发起征服博弈',playStart:'发起外交博弈',addGoal:'追加战争目标',
  primary:'升级主要目标',sway:'拉拢参战',deploy:'派遣军团',order:'作战命令',invade:'海军登陆',
  standDown:'战后复员',peace:'和谈',patrol:'海军任务',recall:'撤回舰队',assign:'指派将领',unassign:'解除指派',
  provision:'调整配给',priority:'补给优先级',raise:'征召',unitType:'默认兵种',upgradeUnit:'升级兵种',
  mobilize:'动员',demobilize:'复员',recruit:'扩编',supply:'补给船投入',ship:'造舰',choose:'事件选择',select:'事件选择'
}
export function isDecision(op,args=[]){
  if(op==='decision'||op==='movement')return args[1]!=null
  if(op==='transfer')return args[0]==='confirm'
  if(op==='article')return ['send','add','remove'].includes(args[0])
  if(op==='charter')return !!args[['investment','trade'].includes(args[2])?3:4]
  if(op==='interact')return !!args[2]
  if(['embargo','rivalry'].includes(op))return !!args[2]
  if(op==='expelDiplomats')return !!args[1]
  if(['createCompany','removeCompany'].includes(op))return !!args[1]
  if(op==='privatize')return ['on','off'].includes(args[2])
  if(op==='nationalize')return !!args[2]
  if(!Object.hasOwn(titles,op))return false
  if(['work','peace','standDown','petition','cabinet','draft'].includes(op)&&!args[0])return false
  if(op==='peace'&&!args[1])return false
  return !(['work','petition','draft','cabinet'].includes(op)&&['status','list'].includes(args[0]))
}
let catalog
function local(kind,value){
  if(typeof value!=='string'||!value)return value
  catalog??=JSON.parse(fs.readFileSync(new URL('./domains.json',import.meta.url),'utf8'))
  const table=catalog[kind]
  return table?.[value]?.name??table?.[kind+'_'+value]?.name??value
}
export function describe(item){
  const {op,args=[],label,title,index}=item
  if(op==='select'||op==='choose'){
    const choice=index??args[1]
    return '事件「'+(title||args[0]||item.event||'未记录')+'」'+(choice!=null?' 选择 '+choice:'')+(label?'「'+label+'」':'')
  }
  const words=args.filter(x=>x!=null&&!(typeof x==='string'&&/^[a-f0-9]{16}$/.test(x)))
  if(['expand','downsize','subsidize','switch','privatize','nationalize'].includes(op)&&words.length>1)words[1]=local('building',words[1])
  if(['research','enqueue','dequeue'].includes(op)&&words.length)words[0]=local('tech',words[0])
  if(['createCompany','removeCompany','charter'].includes(op)&&words.length)words[0]=local('company',words[0])
  if(op==='charter'&&words.length>=3){
    words[1]=words[1]==='grant'?'授予':'撤销'
    words[2]=local('charter',words[2])
  }
  if(['enact','withdraw'].includes(op)&&words.length)words[0]=local('law',words[0])
  if(op==='decree'&&words.length>1)words[1]=local('decree',words[1])
  if(op==='institution'&&words.length)words[0]=local('institution',words[0])
  if(['decree','subsidize','provision','consumption','privatize','embargo','rivalry'].includes(op)&&['on','off'].includes(words.at(-1)))
    words[words.length-1]=words.at(-1)==='on'?'启用':'关闭'
  return [titles[op]??op,...words].join(' ')
}
export function decisionRecord(op,args,meta,result={},error){
  // Never persist the full live option signature or raw batch JSON.
  const params=(op==='select'?args.slice(0,3):args).filter(x=>typeof x==='string'||typeof x==='number')
  const {status,date,event,changed,added,removed,closed,label,next,warning,confirmed,attempted}=result??{}
  const entry={op,args:params,status,date,event:event?.id,changed,added,removed,closed,label,next,warning,
    confirmed,attempted,why:meta.why,error,title:meta.title,index:op==='select'?result?.index:undefined}
  if(isDecision(op,params))entry.description=describe(entry)
  if(op==='personAct'){
    entry.args=params.slice(0,3)
    entry.description=['人物互动',result.name??params[1],result.action??params[2]].join(' ')
  }
  if(['decision','movement','formNation','unifySupport'].includes(op)){
    entry.args=params.slice(0,op==='unifySupport'?3:op==='movement'?2:1)
    entry.description=[titles[op],result.name??params[0],...entry.args.slice(1)].join(' ')
  }
  if(op==='transfer'&&result.preview){
    const {left,right}=result.preview
    entry.description='调动编队 '+left.name+' → '+(result.target?.name||right.name||'新编队')+'（预览 '+left.count+' / '+right.count+'）'
  }
  if(op==='article'&&entry.description){
    const detail=result.article??result
    if(detail.id&&detail.values)entry.description+=' '+detail.from+' → '+detail.to+' '+detail.id+' '+Object.values(detail.values).join(' ')
  }
  return entry
}
export function outcome(x){
  if(x.error)return '报错'
  if(x.op==='transfer'&&x.status==='pending')return '在途'
  if(x.confirmed===false||x.attempted===true&&x.confirmed!==true)return '待核实'
  if(x.changed===false)return '未变更'
  if(x.warning)return '有提示'
  if(x.confirmed||x.changed||x.closed||x.added||x.removed)return '已确认'
  return x.status||'已记录'
}
