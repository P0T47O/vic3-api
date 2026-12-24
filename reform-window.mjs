// Only the vanilla has_free_government_reform trigger authorizes this row.
// Never infer eligibility from election dates, vote totals or low legitimacy.
export function reformFields(rows){
  const hits=rows.filter(r=>r[0]==='free_reform')
  if(hits.length!==1||hits[0].length!==3)return {}
  const [,days,score]=hits[0]
  if(!/^\d+$/.test(days)||!Number.isSafeInteger(+days)||!score?.trim()||!(+score>=0&&+score<=100))return {}
  return {freeReform:{daysLeft:+days,legitimacy:+score}}
}

// Estimate an end day only for matching successive samples. The display always
// uses the actual countdown from the game, including its last day.
export function reformNotice(s,store){
  if(!s?.freeReform)return
  const {daysLeft,legitimacy}=s.freeReform
  const date=/^(\d{1,2})月\s*(\d{1,2}),\s*(\d{4})$/.exec(s.date)
  if(!date)return
  const day=Date.UTC(+date[3],+date[1]-1,+date[2])/86400000
  const end=day+daysLeft,old=store.read().reformNotice
  const same=old&&old.country===s.country&&day>=old.day&&Math.abs(old.end-end)<=2
  const lastChance=daysLeft<=35&&legitimacy<50
  if(same&&(!lastChance||old.lastChance||old.day===day))return
  store.update({reformNotice:{country:s.country,day,end,lastChance}})
  return {type:same?'无代价政府改革即将到期':'选后无代价政府改革',value:daysLeft,
    reason:'剩余'+daysLeft+'天，合法性'+legitimacy+'。改组不新增激进派，先用 cabinet open 比较合法性与立法支持，再决定是否改组'}
}
