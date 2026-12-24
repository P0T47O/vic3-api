import {cleanText} from './event-tooltip.mjs'

const clean=s=>s.replace(/\x15(?:!|[^\s\x15]+\s?)/g,'').replace(/\x16[^\x16!]*!/g,'').replace(/@\w+!/g,'').trim()
function check(ok,msg='外交回执缺失或冲突，请核实模组版本和游戏状态'){if(!ok)throw Error(msg)}
export function numeric(v){
  const n=String(v).replace(/[, \u00a0\u202f]/g,'').replace('−','-')
  check(/^[+-]?\d+(\.\d+)?$/.test(n)&&Number.isFinite(+n))
  return +n
}
const bool=x=>{check(x==='0'||x==='1');return x==='1'}
const tag=x=>{check(typeof x==='string'&&/^[A-Z0-9_]+$/.test(x));return x}
const count=x=>{check(/^\d+$/.test(x));return +x}
export function influence(rows){
  const power=rows.filter(r=>r[0]==='influence')
  check(power.length===1&&power[0].length===3,'影响力回执异常')
  const [,a,b]=power[0],income=numeric(a),net=numeric(b)
  return {income,net,used:+(income-net).toFixed(2)}
}
export function foreignStatus(rows,detail=false){
  const of=name=>rows.filter(r=>r[0]===name)
  if(!of('foreign_status').length&&!detail)return
  const [header]=of('foreign_status')
  check(of('foreign_status').length===1&&(header.length===7||header.length===8))
  const [,infamy,reputation,subject,t,p,w,pr='0']=header
  const reports=of('proposal_status')
  const proposalCount=pr!=='-1'?count(pr):reports.length===1&&reports[0].length===2&&/^\d+$/.test(reports[0][1])?+reports[0][1]:null
  const report={infamy:numeric(infamy),reputation:clean(reputation),isSubject:bool(subject),
    treatyCount:count(t),playCount:count(p),warCount:count(w),proposalCount,
    ...proposalCount===null?{proposalWarning:'提案计数未确认，请核对 proposals'}:{}}
  if(of('influence').length){
    try{report.influence=influence(rows)}catch{report.influenceWarning='影响力回执异常'}
  }
  const [status]=of('subject_status')
  if(report.isSubject){
    check(of('subject_status').length===1&&status.length===17)
    const [,id,name,type,raw,rate,daily,relations,damage,improve,lower,reduce,reducePlay,annex,raise,raisePlay,independent]=status
    const weeklyChange=numeric(rate)
    report.subject={overlord:tag(id),name:clean(name),type:clean(type),libertyDesire:numeric(raw),weeklyChange,
      monthlyEstimate:+(weeklyChange*365/84).toFixed(4),relations:numeric(relations),dailyRelationsProgress:numeric(daily),
      damagingUs:bool(damage),improving:bool(improve),hasLowerAutonomyTier:bool(lower),
      reduceActionValid:bool(reduce),reducePlayValid:bool(reducePlay),annexPlayValid:bool(annex),
      requestAutonomyValid:bool(raise),increasePlayValid:bool(raisePlay),independencePlayValid:bool(independent)}
  }else check(!status)
  if(!detail)return report
  const list=(name,n)=>{
    const entries=of(name).sort((a,b)=>a[3]-b[3])
    check(entries.length===n&&entries.every((r,i)=>r.length===(name==='play'?5:4)&&count(r[3])===i))
    return entries.map(([,a,b,,code])=>{
      if(name==='treaty')return {parties:[tag(a),tag(b)]}
      const item={initiator:tag(a),target:tag(b)}
      if(name==='play'){
        item.kind=['other','annex_subject','reduce_autonomy','increase_autonomy','independence'][count(code)]
        check(item.kind)
      }
      return item
    })
  }
  return {...report,treaties:list('treaty',report.treatyCount),plays:list('play',report.playCount),wars:list('war',report.warCount)}
}

function grabProposalFields(raw,prefix,token,country,pos,fieldCount){
  if(!raw||!/^r[0-9a-f]+$/.test(token)||!/^\w+$/.test(country))return null
  const marker=prefix+';'+token+';'+country+';'+pos+';'
  const parts=raw.split(marker).slice(1)
  if(!parts.length)return null
  const seg='vleBegin([\\s\\S]*?)vleEnd;'+token+';'
  const format=new RegExp('^'+Array(fieldCount).fill(seg).join('')+'END\\r?\\n')
  const m=format.exec(parts[0])
  if(!m||/VLE[THDRJPB1-7];|VLE-FLUSH/.test(m[0]))return null
  return m.slice(1,1+fieldCount).map(cleanText)
}

export function parseProposals(rows,raw,token,country){
  const of=name=>rows.filter(r=>r[0]===name)
  const [header]=of('proposals')
  check(of('proposals').length===1&&header.length===2,'外交提案回执缺失')
  const total=count(header[1])
  const entries=of('proposal').sort((a,b)=>a[3]-b[3])
  check(entries.length===total&&entries.every((r,i)=>r.length===8&&count(r[3])===i),'外交提案列表不完整')
  const items=entries.map(([,actor,actorName,pos,demand,accept,decline,repudiate])=>{
    const item={index:+pos+1,actor:tag(actor),actorName:clean(actorName),isDemand:bool(demand),
      canAccept:bool(accept),canDecline:bool(decline),
      ...bool(demand)&&bool(repudiate)?{wouldRepudiateObligation:true}:{}}
    const [tip='',demandDesc='']=(!item.isDemand&&grabProposalFields(raw,'VLEP3',token,country,pos,1))||
      grabProposalFields(raw,'VLEP',token,country,pos,2)||[]
    if(tip)item.tooltip=tip
    if(item.isDemand&&demandDesc)item.description=demandDesc
    if(item.isDemand){
      const [accepted='',rejected='']=grabProposalFields(raw,'VLEP2',token,country,pos,2)??[]
      if(accepted)item.acceptedEffects=accepted
      if(rejected)item.rejectedEffects=rejected
    }
    return item
  })
  return {count:total,items}
}

export function diplomaticRisks(s,prev){
  const d=s.diplomacy
  if(!d)return []
  const risks=[],v=d.subject,last=prev?.diplomacy?.subject
  function add(type,value){risks.push({type,value,urgent:true})}
  if(d.unavailable){add('外交数据缺失',d.unavailable);return risks}
  if(d.influence?.net<0)add('影响力赤字',d.influence.net)
  if(d.proposalCount===null)add('外交提案计数缺失',null)
  if(d.proposalCount)add('待回应外交提案',d.proposalCount)
  if(d.playCount)add('进行中的外交博弈',d.playCount)
  if(d.warCount)add('进行中的战争',d.warCount)
  if(prev?.diplomacy&&!prev.diplomacy.unavailable&&[last?.overlord,last?.type].join()!==[v?.overlord,v?.type].join())
    add('宗主或附属身份变化',v?[v.overlord,v.type]:null)
  if(!v)return risks
  const peer=v.overlord
  if(v.damagingUs)add('宗主国正在破坏关系 '+peer,v.relations)
  if(v.libertyDesire<25)add('独立倾向低于25 '+peer,v.libertyDesire)
  if(v.annexPlayValid)add('宗主国吞并博弈指令可用 '+peer,v.relations)
  if(v.reduceActionValid||v.reducePlayValid)add('宗主国降低自治指令可用 '+peer,v.libertyDesire)
  if(last?.overlord===peer&&v.relations<=last.relations-5)add('与宗主国关系骤降 '+peer,v.relations)
  return risks
}
