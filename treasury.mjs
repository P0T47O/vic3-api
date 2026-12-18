// Native ratio is the same fixed point fraction as the game's gold bar.
export function reserveLevel(raw){
  if(raw==null||!/^\d+(?:\.\d+)?$/.test(String(raw)))return {}
  return {reservePct:+(Number(raw)*100).toFixed(3)}
}
function month(date){
  const m=/^(\d+)月\s*\d+,\s*(\d+)$/.exec(date)
  return m?+m[2]*12+ +m[1]:NaN
}
export function treasuryAlerts(s,prev,earlier){
  const {reservePct,weekly,expenses}=s.budget??{}
  const reserves=s.stats?.reserves
  const risks=[]
  if(reservePct>=90)risks.push({type:reservePct>=100?'国库达到上限':'国库接近上限',value:reservePct,
    treasury:'capacity',tier:reservePct>=100?2:1,reason:'储备占上限百分比'})
  const last=[prev,earlier].find(x=>x?.country===s.country&&month(s.date)-month(x?.date)===1)
  if(expenses>0&&reserves>=26*expenses&&weekly>=expenses*0.05&&last?.budget?.weekly>0&&reserves>last.stats?.reserves){
    risks.push({type:'财政闲置',treasury:'idle',tier:1,
      value:{weeksOfExpenses:+(reserves/expenses).toFixed(1),weekly,surplusPct:+(weekly/expenses*100).toFixed(1)},
      reason:'连续盈余且储备增长，评估就业投资、公共服务或减税'})
  }
  return risks
}
export function treasuryReview(current,memory,m){
  const treasury={...memory.treasury},stop=[],watch=[]
  for(const risk of current.filter(a=>a.treasury)){
    const last=treasury[risk.treasury]
    if(!last||risk.tier>last.tier||m-last.month>=6){
      stop.push(risk)
      treasury[risk.treasury]={month:m,tier:risk.tier}
    }else watch.push(risk)
  }
  return {treasury,stop,watch}
}
