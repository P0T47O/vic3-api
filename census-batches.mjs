import {COUNTRY} from './country.mjs'

// A fresh wire token and idle acknowledgement delimit each group of states.
// Never publish a partial survey or retry after a missing acknowledgement.
export async function collectCensus(read){
  const rows=await read({command:'census'})
  const heads=rows.filter(r=>r[0]==='census'),areas=rows.filter(r=>r[0]==='area')
  const date=rows.snapshot?.date
  if(heads.length!==1||!date||heads[0][1]!==date||rows.snapshot.country!==COUNTRY||
     +heads[0].at(-2)!==areas.length||areas.some(r=>!r[1]||r.length!==12)||
     new Set(areas.map(r=>r[1])).size!==areas.length)
    throw Error('全国调查日期、国家或州列表异常，未读取建筑')
  if(rows.some(r=>/^site\d/.test(r[0])))throw Error('检测到旧版全量建筑回执，请同步更新客户端与模组')
  const size=8
  for(let start=0;start<areas.length;start+=size){
    const group=areas.slice(start,start+size)
    const names=group.map(r=>r[1])
    try{
      const part=await read({command:'census_sites',...Object.fromEntries(names.map((name,i)=>['label_'+i,name]))})
      const seen=new Set(),counts=new Map(names.map(n=>[n,[0,0,0,0,0]]))
      for(const row of part){
        const [key,name]=row
        if(!counts.has(name))throw Error('出现非本批州')
        if(key==='missing_input'){
          if(row.length!==5||!row[2]||!row[3]?.trim()||!['0','1'].includes(row[4]))throw Error('短缺商品回执异常')
          rows.push(row)
          continue
        }
        if(key==='site_batch'){
          if(row.length!==3||row[2]!==date||seen.has(name))throw Error('日期变化或州回执重复')
          seen.add(name)
          continue
        }
        const m=/^(site|vacant)([0-4])$/.exec(key)
        if(!m||row.length!==(m[1]==='site'?11:2))throw Error('建筑回执格式异常')
        counts.get(name)[+m[2]]++
        rows.push(row)
      }
      for(const area of group){
        if(!seen.has(area[1])||counts.get(area[1]).some((n,i)=>n!==Number(area[7+i])))
          throw Error('建筑列表不完整 '+area[1])
      }
    }catch(e){
      throw Error('建筑调查第 '+(start/size+1)+'/'+Math.ceil(areas.length/size)+' 批（'+names.join('、')+'）失败，未保存本次调查。'+e.message)
    }
  }
  return rows
}
