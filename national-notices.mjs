// Keep native labels local. A missing page must not look like a whole set of new decisions.
export function deathRows(data,country){
  const found=[]
  for(const [,tag,date,id,name] of data.matchAll(/VLEDEATH;(\w+);([^;\r\n]+);([^;\r\n]+);([^;\r\n]*);!\r?\n/g))
    if(tag===country)found.push({date,id,name:name.trim()})
  return found
}
export function deathNotice({date,id,name},offices={}){
  if(name?.trim())return {date,name:name.trim()}
  const matches=new Set(Object.values(offices).filter(o=>o.id===id&&id.trim()&&o.name?.trim()).map(o=>o.name.trim()))
  if(matches.size===1)return {date,name:[...matches][0],nameSource:'priorOffice'}
  return {date,name:null,unknown:true}
}

export function nationalSnapshot(rows){
  const header=rows.filter(r=>r[0]==='national_counts')
  if(!header.length)return
  const sample={}
  const offices=officeSnapshot(rows)
  if(offices)sample.offices=offices
  for(const [i,key] of ['national_option','nation_option','campaign_option'].entries()){
    const entries=rows.filter(r=>r[0]===key),count=header[0][i+1]
    if(header.length!==1||!/^\d+$/.test(count)||+count!==entries.length||
      new Set(entries.map(r=>r[2])).size!==entries.length||
      entries.some(r=>!r[1]||!/^\d+$/.test(r[2])||(i===2?
        r.length!==4||!r[3]||!Number.isFinite(+r[3]):r.length!==5||!['0','1'].includes(r[3])||!['0','1'].includes(r[4]))))continue
    if(i===2)sample.radicalism=entries.map(r=>[r[1],Math.round(+r[3]*10000)/100])
    else sample[i?'nations':'decisions']=entries.filter(r=>r[3]==='1'&&(i||r[4]==='0')).map(r=>r[1])
  }
  return sample
}

export function nationalReport(sample,baseline,save,history=[]){
  if(!sample&&!history.length)return {}
  sample??={}
  const next={...baseline},report={}
  if(sample.offices||history.length){
    const changes=[],available=[]
    const offices={...baseline?.offices}
    for(const frame of [...history,{offices:sample.offices}]){
      const when=frame.date?{date:frame.date}:{}
      for(const [seat,now] of Object.entries(frame.offices??{})){
        const old=offices[seat]
        offices[seat]=now
        if(!old)continue
        if(old.id!==now.id)changes.push({...when,seat,from:old.name,to:now.name})
        else for(const action of now.actions)if(!old.actions.includes(action))
          available.push({...when,seat,name:now.name,action})
      }
    }
    if(changes.length)report.officeChanges=changes
    if(available.length)report.newInteractions=available.slice(0,4)
    if(available.length>4)report.newInteractionsMore=available.length-4
    next.offices=offices
  }
  for(const [key,label] of [['decisions','newDecisions'],['nations','canForm']]){
    if(!sample[key])continue
    const prior=new Set(next[key]),current=[...new Set(sample[key])]
    const fresh=current.filter(name=>!prior.has(name))
    if(fresh.length)report[label]=fresh.slice(0,5)
    if(fresh.length>5)report[label+'More']=fresh.length-5
    next[key]=current
  }
  if(sample.radicalism){
    const prior=new Map(next.radicalism),changes=[]
    next.radicalism=sample.radicalism.map(([name,now])=>{
      const old=prior.get(name)
      if(old==null)return [name,now]
      if(Math.abs(now-old)<10)return [name,old]
      changes.push({name,from:old,to:now})
      return [name,now]
    })
    if(changes.length)report.radicalismChanges=changes.sort((a,b)=>Math.abs(b.to-b.from)-Math.abs(a.to-a.from)).slice(0,3)
  }
  if(Object.keys(next).length)save({nationalBaseline:next})
  return report
}

// Ignore incomplete roles. A missing row is not evidence that a character died.
function officeSnapshot(rows){
  const offices=Object.create(null)
  for(const role of ['ruler','heir','leaders']){
    const heads=rows.filter(r=>r[0]==='watch_count_'+role)
    const people=rows.filter(r=>r[0]==='watch_'+role)
    const actions=rows.filter(r=>r[0]==='watch_action_'+role)
    if(heads.length!==1||!/^\d+$/.test(heads[0][2])||+heads[0][2]!==people.length)continue
    const seats=new Map()
    if(role!=='leaders'&&!people.length)seats.set(role,{id:null,name:null,actions:[]})
    for(const r of people){
      const [,id,name]=r,seat=role==='leaders'?r[3]:role,n=r.at(-1)
      if(!name||!id||!seat||r.length!==(role==='leaders'?5:4)||!/^\d+$/.test(n))continue
      const items=actions.filter(a=>a[1]===id)
      if(items.length!==+n||new Set(items.map(a=>a[3])).size!==+n||
        items.some(a=>a.length!==5||!a[2]||!/^\d+$/.test(a[3])||!['0','1'].includes(a[4])))continue
      seats.set(seat,{id,name,actions:items.filter(a=>a[4]==='1').map(a=>a[2]).sort()})
    }
    if(seats.size===Math.max(people.length,role==='leaders'?0:1))Object.assign(offices,Object.fromEntries(seats))
  }
  return Object.keys(offices).length?offices:null
}
