import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {journalReport,journalAlert} from './journal.mjs'
import {guard} from './analysis.mjs'
const path=fileURLToPath(new URL('./history.sqlite',import.meta.url))
export function dateKey(date){
  const m=/^(\d{1,2})月\s*(\d{1,2}),\s*(\d{4})$/.exec(date)
  guard(m&&+m[1]<=12&&+m[1]>0&&+m[2]>0&&+m[2]<=31,'未识别的游戏日期 '+date)
  return +m[3]*10000+ +m[1]*100+ +m[2]
}
export class History{
  constructor(file=path){
    this.db=new DatabaseSync(file)
    this.db.exec('CREATE TABLE IF NOT EXISTS turns (run INTEGER, day INTEGER, country TEXT, snapshot TEXT NOT NULL, PRIMARY KEY(run,day))')
    this.db.exec('CREATE TABLE IF NOT EXISTS je_state (run INTEGER PRIMARY KEY, snapshot TEXT NOT NULL, pending TEXT NOT NULL)')
    this.db.exec('CREATE TABLE IF NOT EXISTS stewardship (run INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    this.db.exec('CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY, run INTEGER, day INTEGER, data TEXT NOT NULL)')
  }
  memory(run){
    const row=this.db.prepare('SELECT data FROM stewardship WHERE run=?').get(run)
    return row?JSON.parse(row.data):{}
  }
  remember(run,patch){
    const data={...this.memory(run),...patch}
    this.db.prepare('INSERT OR REPLACE INTO stewardship VALUES (?,?)').run(run,JSON.stringify(data))
    return data
  }
  note(run,date,data){
    this.db.prepare('INSERT INTO actions(run,day,data) VALUES (?,?,?)').run(run,dateKey(date),JSON.stringify(data))
  }
  notes(run){
    return this.db.prepare('SELECT day,data FROM actions WHERE run=? ORDER BY id').all(run).map(r=>({day:r.day,...JSON.parse(r.data)}))
  }
  actionAnchor(country){
    const row=this.db.prepare('SELECT run,day,country FROM turns ORDER BY run DESC,day DESC LIMIT 1').get()
    return row?.country===country?row:{country,run:null,day:null}
  }
  recordAction({country,run,day},entry){
    if(run==null&&!entry.description&&!entry.why)return
    this.db.prepare('INSERT INTO actions(run,day,data) VALUES (?,?,?)').run(run,day,JSON.stringify({...entry,country}))
  }
  decisions(run,limit){
    if(run!==null&&(!Number.isSafeInteger(run)||run<1)||!Number.isInteger(limit)||limit<1||limit>100)
      throw Error('请指定局号或 unlinked，条数为 1 到 100')
    return this.db.prepare(`SELECT day,data FROM actions WHERE run IS ?
      AND (json_extract(data,'$.description') IS NOT NULL OR json_extract(data,'$.why') IS NOT NULL)
      ORDER BY id DESC LIMIT ?`).all(run,limit).reverse().map(r=>({day:r.day,...JSON.parse(r.data)}))
  }
  surveys(run,limit=1201){
    return this.db.prepare("SELECT snapshot FROM turns WHERE run=? AND json_type(snapshot,'$.sites')='array' ORDER BY day DESC LIMIT ?")
      .all(run,limit).reverse().map(r=>JSON.parse(r.snapshot))
  }
  observations(run,start=0){
    return this.db.prepare("SELECT json_remove(snapshot,'$.goods','$.sites','$.factions') AS data FROM turns WHERE run=? AND day>=? ORDER BY day")
      .all(run,start).map(r=>JSON.parse(r.data))
  }
  cachedJournal(country){
    const last=this.latest()
    if(!last||last.s.country!==country)return null
    const row=this.db.prepare('SELECT snapshot FROM je_state WHERE run=?').get(last.run)
    const s=row?JSON.parse(row.snapshot):last.s
    if(!Array.isArray(s.journal)||s.country!==country)return null
    return {cached:true,source:'history.sqlite',country,date:s.date,run:last.run,...journalReport(s)}
  }
  journalWarnings(run,consume=false){
    const row=this.db.prepare('SELECT * FROM je_state WHERE run=?').get(run)
    if(!row)return []
    const s=JSON.parse(row.snapshot),pending=JSON.parse(row.pending)
    const warnings=pending.map(id=>journalAlert(s,id))
    if(consume&&pending.length)this.db.prepare("UPDATE je_state SET pending='[]' WHERE run=? AND snapshot=? AND pending=?").run(run,row.snapshot,row.pending)
    return warnings
  }
  latest(){
    const r=this.db.prepare('SELECT * FROM turns ORDER BY run DESC,day DESC LIMIT 1').get()
    return r&&{run:r.run,day:r.day,s:JSON.parse(r.snapshot)}
  }
  survey(){
    const latest=this.latest()
    if(!latest)return null
    const r=this.db.prepare("SELECT snapshot FROM turns WHERE run=? AND json_type(snapshot,'$.sites')='array' ORDER BY day DESC LIMIT 1").get(latest.run)
    if(!r)return null
    const s=JSON.parse(r.snapshot)
    return {run:latest.run,s,latestDate:latest.s.date}
  }
  save(s){
    this.db.exec('BEGIN IMMEDIATE')
    try{
      const result=this.saveTurn(s)
      this.db.exec('COMMIT')
      return result
    }catch(e){this.db.exec('ROLLBACK');throw e}
  }
  saveTurn(s){
    const day=dateKey(s.date),tail=this.latest()
    let run=tail?.run??1
    if(tail&&(tail.s.country!==s.country||day<tail.day))run++
    const full=s.sites?" AND json_type(snapshot,'$.sites')='array'":""
    const prior=this.db.prepare('SELECT snapshot FROM turns WHERE run=? AND day<?'+full+' ORDER BY day DESC LIMIT ?').all(run,day,s.sites?2:1)
    const [previous,earlier]=prior.map(row=>JSON.parse(row.snapshot))
    // Journal delivery is independent of survey freshness. Reading economy
    // repeatedly must not acknowledge a new entry on behalf of auto.
    if(Array.isArray(s.journal)){
      const row=this.db.prepare('SELECT * FROM je_state WHERE run=?').get(run)
      const priorIds=row?JSON.parse(row.snapshot).journal:tail?.run===run?tail.s.journal:null
      const pending=new Set(row?JSON.parse(row.pending):[])
      const {country,date,journal,journalData}=s
      for(const id of journal)if(priorIds?!priorIds.includes(id):id==='je_ip4_coup')pending.add(id)
      for(const id of pending)if(!journal.includes(id))pending.delete(id)
      this.db.prepare('INSERT OR REPLACE INTO je_state VALUES (?,?,?)').run(run,JSON.stringify({country,date,journal,journalData}),JSON.stringify([...pending]))
    }
    // A lighter turn report must not replace the complete survey on the same day.
    if(s.sites||!tail?.s.sites||day!==tail.day||run!==tail.run)
      this.db.prepare('INSERT OR REPLACE INTO turns VALUES (?,?,?,?)').run(run,day,s.country,JSON.stringify(s))
    return {run,previous,earlier}
  }
  list(limit=8,run=this.latest()?.run){
    if(!run)return []
    return this.db.prepare('SELECT snapshot FROM turns WHERE run=? ORDER BY day DESC LIMIT ?').all(run,limit).reverse().map(r=>{
      const s=JSON.parse(r.snapshot)
      return {run,date:s.date,gdp:s.stats.gdp,sol:s.stats.sol,reserves:s.stats.reserves,pool:s.finance.investmentPool,
        weekly:s.budget?.weekly,queue:s.finance.government,bill:s.enacting?.name??null}
    })
  }
  close(){this.db.close()}
}
export function withHistory(fn){
  const db=new History()
  try{return fn(db)}finally{db.close()}
}
