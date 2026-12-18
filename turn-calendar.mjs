// Victoria 3 uses zero-based month triggers, one-based dates and 365-day years.
// Its "months = 1" event delay is fixed at 30 days. Trigger delays must be
// integer literals, so select a native event at the start of a turn.
export const monthLengths=[31,28,31,30,31,30,31,31,30,31,30,31]
export function monthDays(month,day){
  if(!Number.isInteger(month)||month<1||month>12||!Number.isInteger(day)||day<1||day>monthLengths[month-1])
    throw Error('无效游戏日期')
  return monthLengths[month-1]-Math.max(0,day-monthLengths[month%12])
}
const anyMonth=months=>'OR = { '+months.map(i=>'month = '+i).join(' ')+' }'
export function calendarEffects(){
  const timers=[28,29,30,31].map(n=>`vle_schedule_${n} = {
  trigger_event = { id = vle_turn.2 days = ${n} }
  if = {
    limit = { has_variable = vle_test_due }
    remove_variable = vle_test_due
    trigger_event = { id = vle_check.1 days = ${n} popup = yes }
  }
}`)
  // The calendar exposes no day-of-month trigger. Only seven starting
  // dates per year have no corresponding day in the following month.
  const short=monthLengths.flatMap((days,i)=>{
    const next=monthLengths[(i+1)%12]
    return Array.from({length:Math.max(0,days-next)},(_,j)=>({month:i,day:days-j}))
  })
  const branches=[]
  for(let year=1836;year<=1936;year++){
    const cases=short.map(({month,day},i)=>
      `      ${i?'else_if':'if'} = { limit = { month = ${month} game_date >= ${year}.${month+1}.${day} } vle_schedule_${monthDays(month+1,day)} = yes }`)
    branches.push(`    ${branches.length?'else_if':'if'} = {
      limit = { year = ${year} }
${cases.join('\n')}
      else = { vle_schedule_31 = yes }
    }`)
  }
  return `${timers.join('\n')}
vle_schedule_month = {
  if = { limit = { month = 1 } vle_schedule_28 = yes }
  else_if = { limit = { ${anyMonth(monthLengths.flatMap((n,i)=>n===30?[i]:[]))} } vle_schedule_30 = yes }
  else_if = {
    limit = { ${anyMonth([...new Set(short.map(x=>x.month))])} }
${branches.join('\n')}
    else = { vle_schedule_31 = yes }
  }
  else = { vle_schedule_31 = yes }
}`
}
