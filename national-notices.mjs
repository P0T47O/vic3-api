// Keep native labels local. A missing page must not look like a whole set of new decisions.
export function nationalSnapshot(rows){
  const header=rows.filter(r=>r[0]==='national_counts')
  if(!header.length)return
  const sample={}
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

export function nationalReport(sample,baseline,save){
  if(!sample)return {}
  const next={...baseline},report={}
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
