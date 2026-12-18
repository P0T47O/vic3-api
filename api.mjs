import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'
import { Buffer } from 'node:buffer'
import {journalReport,journalTiming} from './journal.mjs'
import {traceLine} from './event-trace.mjs'
import {eventRows,describe} from './events.mjs'
const catalog=JSON.parse(fs.readFileSync(new URL('./catalog.json',import.meta.url),'utf8'))
const titles=JSON.parse(fs.readFileSync(new URL('./journal.json',import.meta.url),'utf8'))

const alerts=new Set(['default','revolution','diplomacy'])
// Victoria 3 wraps law names in tooltip and style codes with a U+0015 delimiter.
const plain=s=>s.replace(/\x15(?:!|[^\s\x15]+\s?)/g,'').trim()
function compare(s,ref,limit){
  const diff=(a,b)=>+(a-b).toFixed(2)
  const changes=Object.entries(s.goods).filter(([id])=>ref.goods[id]).map(([id,g])=>{
    const p=ref.goods[id]
    return {name:g.name,gapChange:diff(g.gap,p.gap),pctPoints:diff(g.pct,p.pct)}
  }).filter(g=>g.gapChange||g.pctPoints).sort((a,b)=>Math.abs(b.gapChange)-Math.abs(a.gapChange))
  const stats=Object.fromEntries(Object.keys(s.stats).map(k=>[k,diff(s.stats[k],ref.stats[k])]))
  return {from:ref.date,stats,changes:changes.slice(0,limit)}
}

function turnReport(s,base,events,limit){
  const report={status:s.reason==='end'?'ended':base?'running':'untracked',
    ...s.finance,enacting:s.enacting,alerts:events}
  if(s.finance?.government===0) report.governmentIdle=true
  if(!base) return report
  const {from,stats,changes}=compare(s,base,limit)
  report.from=from
  report.delta=stats
  report.delta.investmentPool=s.finance.investmentPool-base.finance.investmentPool
  report.market=changes
  report.laws=Object.entries(s.laws).filter(([k,v])=>v!==base.laws[k]).map(([k,v])=>[k,base.laws[k],v])
  report.journalAdded=s.journal.filter(id=>!base.journal.includes(id)).map(id=>titles[id]??id)
  report.journalRemoved=base.journal.filter(id=>!s.journal.includes(id)).map(id=>titles[id]??id)
  return report
}

export function logPath() {
  if (process.env.VIC3_LOG) return process.env.VIC3_LOG
  const home = os.homedir()
  const docs = [process.env.OneDrive && path.join(process.env.OneDrive,'文档'),
    path.join(home,'OneDrive','文档'), path.join(home,'OneDrive','Documents'), path.join(home,'Documents')]
  const found = docs.filter(Boolean).map(d=>path.join(d,'Paradox Interactive','Victoria 3','logs','debug.log')).find(p=>fs.existsSync(p))
  if (!found) throw Error('未找到游戏日志，请设置 VIC3_LOG')
  return found
}

function number(s) {
  const n = s?.replace(/[,\s\u00a0\u202f]/g,'').replace('−','-')
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(n)) throw Error('无效数据 '+s?.slice(0,48))
  return Number(n)
}

export class Reader {
  constructor(file=logPath()) {
    this.file=file
    this.reset()
  }
  reset(){
    this.traces=new Map()
    this.tail=Buffer.alloc(0)
    this.offset=0
    this.proof=Buffer.alloc(0)
    this.last=null
    this.completed=null
    this.prev=null
    this.pending=null
    this.problem=null
    this.closed=false
    this.baseline=null
    this.alerts=[]
    this.popup=null
  }
  useConfirmedStart(snapshot){
    if(snapshot?.reason!=='start'||this.problem||this.closed||this.pending)throw Error('不能恢复未确认的起始快照')
    // An empty replacement has already been examined by refresh(). Mark it
    // consumed so its first write will not reset the just-confirmed baseline.
    if(!this.identity&&this.emptyIdentity)this.identity=this.emptyIdentity
    this.last=this.baseline=snapshot
    this.alerts=[]
    this.popup=null
  }
  line(raw) {
    // A fresh live response after a quit marker starts an independent session.
    if (raw.includes('Log system initialized.')||(this.closed&&/VLE2;probe;[A-Z0-9_]+;[^;]+;(paused|running);[0-5];\d+;(?:(?:OGAS|AI);)?!/.test(raw))) {
      this.traces.clear()
      this.last=this.prev=this.pending=this.problem=this.completed=null
      this.closed=false
      this.baseline=null
      this.alerts=[]
      this.popup=null
    }
    if (raw.includes('Quit: Quit from inside game')||raw.includes('Quit: Quit event from OS')) this.closed=true
    if(this.popup&&raw.includes(';selected;'+this.popup.country+';'+this.popup.id+';!')&&raw.includes('VLE5;'))this.popup=null
    if(raw.includes('VLE6;')||raw.includes(';selected;'))traceLine(this.traces,raw)
    if(raw.includes('VLE3;')){
      const [row]=eventRows(raw+'\n')
      if(row&&row.mode!==2)this.popup=row.mode<2?row:null
      return
    }
    const start=raw.indexOf('VLE1;')
    if(start<0) return
    const end=raw.indexOf(';!',start)
    if(end<0) return
    const [kind,...a]=raw.slice(start+5,end).split(';')
    if(kind==='B'){
      this.pending={country:a[0],date:a[1],count:Number(a[2]),goods:{},laws:{},journal:[],enacting:null}
      this.problem=null
      return
    }
    const s=this.pending
    if(!s) return
    try {
      if(kind==='T'){
        s.reason=a[0]
      } else if(kind==='PM'){
        s.pmManager=a[0]==='OGAS'?'OGAS':'AI'
      } else if(kind==='F'){
        // Early builds included a UI-only balance prediction that returned a spurious zero.
        if(a.length!==4 && a.length!==5) throw Error('财政数据不完整')
        const [investmentPool,legitimacy,government,privateQueue]=a.slice(-4).map(number)
        s.finance={investmentPool,legitimacy,government,privateQueue}
      } else if(kind==='A'){
        s.enacting={name:plain(a[0]),progress:number(a[1])}
      } else if(kind==='L'){
        if(/^[a-z][a-z_]+$/.test(a[0])&&a[1])s.laws[a[0]]=plain(a[1])
      } else if(kind==='J'){
        if(/^je_\w+$/.test(a[0]))s.journal.push(a[0])
      } else if(kind==='R'){
        if(a.length===1&&/^\d+(?:\.\d+)?$/.test(a[0]))s.literacyPct=+(number(a[0])*100).toFixed(2)
      } else if(kind==='D'&&/^je_\w+$/.test(a[0])){
        const [id,key,value]=a
        const entry=((s.journalData??={})[id]??={})
        if(['progress','daysLeft','ageDays','timeoutDays'].includes(key)&&/^-?\d[\d,\s\u00a0\u202f]*(?:\.\d+)?$/.test(value)){
          const v=number(value)
          if(key!=='daysLeft'||v>=0)entry[key]=v
        }
        if(['leader','targetLaw','petitioner'].includes(key)&&value)entry[key]=plain(value)
        if(key==='abandoned'&&value==='1')entry.abandoned=true
        if(key==='leaderStatus'&&['alive','dead','exiled','unknown'].includes(value))entry.leaderStatus=value
      } else if(kind==='C'){
        if(a.length!==4) throw Error('国家数据不完整')
        const [gdp,population,sol,reserves]=a.map(number)
        s.stats={gdp,population,sol,reserves}
      } else if(kind==='G'){
        const [id,...rest]=a
        if(!Object.hasOwn(catalog,id)||rest.length!==3||s.goods[id]) throw Error('商品无效或重复 '+id)
        const [buy,sell,pct]=rest.map(number)
        const {name,base}=catalog[id]
        s.goods[id]={name,buy,sell,gap:+(sell-buy).toFixed(2),pct,price:+(base*(1+pct/100)).toFixed(2)}
      } else if(kind==='E'){
        if(!s.country||!s.date||!s.stats||!s.count||s.count!==Object.keys(s.goods).length) throw Error('快照不完整')
        if(s.reason&&!s.finance)throw Error('缺少财政数据')
        for(const key of Object.keys(s.journalData??{}))s.journalData[key]=journalTiming(s.journalData[key])
          const afterEnd=s.reason==='monthly'&&this.last?.reason==='end'&&
            this.last.country===s.country&&this.last.date===s.date
          if(this.last?.country!==s.country||['open','start','monthly'].includes(s.reason)){
          this.baseline=null
          this.alerts=[]
        }
        if(s.reason==='open'||s.reason==='start')this.popup=null
        if(s.reason==='start')this.baseline=s
        if(alerts.has(s.reason))this.alerts.push({date:s.date,event:s.reason})
        if(s.reason==='end'){
          this.completed=turnReport(s,this.baseline,this.alerts,3)
          this.baseline=null
          this.alerts=[]
        }
          // A monthly snapshot can be emitted on the very same tick as the stop.
          // Keep the completed report including the original baseline and deltas.
          if(afterEnd)s.reason='end'
          this.prev=this.last?.country===s.country?this.last:null
        this.last=s
        this.pending=null
      }
    } catch(err){this.problem=err.message;this.pending=null}
  }
  feed(buf){
    const data=Buffer.concat([this.tail,buf])
    let i=0, j
    while((j=data.indexOf(10,i))>=0){
      this.line(data.toString('utf8',i,j))
      i=j+1
    }
    this.tail=Buffer.from(data.subarray(Math.max(i,data.length-4096)))
  }
  refresh(){
    let fd
    // 日志轮转的瞬间 debug.log 可能短暂不存在，下次刷新再读。
    try{fd=fs.openSync(this.file,'r')}catch(e){if(e.code==='ENOENT')return this;throw e}
    try{
      const {ino,size,birthtimeMs,mtimeMs}=fs.fstatSync(fd)
      const identity=ino+':'+birthtimeMs
      // A paused game can leave the new file empty indefinitely. Read the
      // completed segment now, but don't reparse 5 archives every wait tick.
      const live=path.basename(this.file)==='debug.log'
      let emptyStamp
      if(!size&&live){
        const last=fs.statSync(path.join(path.dirname(this.file),'debug.1.log'),{throwIfNoEntry:false})
        emptyStamp=[identity,mtimeMs,last?.ino,last?.birthtimeMs,last?.mtimeMs,last?.size].join(':')
        if(this.emptyStamp===emptyStamp)return this
      }
      const check=Buffer.alloc(this.proof.length)
      const replaced=identity!==this.identity||size<this.offset||
        (check.length&&(fs.readSync(fd,check,0,check.length,this.offset-check.length)!==check.length||!check.equals(this.proof)))
      if(replaced || (size===this.offset && mtimeMs!==this.modified)){
        this.reset()
        // An empty replacement gets another read when its header arrives.
        this.identity=size?identity:null
        this.emptyIdentity=size?null:identity
        // Reassemble all contiguous retained segments in order. Do not
        // carry a baseline through a game restart, even on the same date.
        if(live){
          const head=Buffer.alloc(Math.min(4096,size))
          if(size)fs.readSync(fd,head,0,head.length,0)
          const parts=[]
          if(!head.includes('Log system initialized.'))for(let n=1;n<=5;n++){
            const old=path.join(path.dirname(this.file),'debug.'+n+'.log')
            let buf
            try{buf=fs.readFileSync(old)}catch(e){if(e.code==='ENOENT')break;throw e}
            parts.unshift(buf)
            if(buf.includes('Log system initialized.'))break
          }
          for(const buf of parts)this.feed(buf)
        }
      }
      this.emptyStamp=emptyStamp
      this.modified=mtimeMs
      if(this.offset===size)return this
      const buf=Buffer.allocUnsafe(32768)
      while(this.offset<size){
        const n=fs.readSync(fd,buf,0,Math.min(buf.length,size-this.offset),this.offset)
        if(!n) break
        this.feed(buf.subarray(0,n))
        this.proof=Buffer.concat([this.proof,buf.subarray(0,n)]).subarray(-256)
        this.offset+=n
      }
    } finally {fs.closeSync(fd)}
    return this
  }
  async wait(seconds=90,acknowledged=0,watch=false){
    seconds=Number(seconds)
    acknowledged=Number(acknowledged)
    if(!Number.isInteger(acknowledged)||acknowledged<0)throw Error('已读提醒数应为非负整数')
    if(!Number.isInteger(seconds)||seconds<1||seconds>900)throw Error('等待秒数范围为 1 到 900')
    const end=Date.now()+seconds*1000
    let seen=null
    let settleAt=0
    while(true){
      this.refresh()
      if(this.problem)throw Error(this.problem)
      if(this.closed)throw Error('游戏已退出')
      if(this.last&&!this.pending){
        const report=this.query('turn')
        const popup=watch&&this.popup&&this.popup!==watch.ignore&&this.popup.country===report.country
        if(popup||report.status==='ended'||report.alerts.length>acknowledged){
          if(watch&&!settleAt)settleAt=Date.now()+300
          if(watch&&Date.now()<settleAt){await sleep(50);continue}
          if(!popup)return report
          return {status:'event',event:describe(this.popup),turn:report}
        }
        if(report.status!=='running')throw Error('尚未开启月度回合')
        if(seen&&(this.baseline.date!==seen.date||this.baseline.country!==seen.country))throw Error('回合基准已改变')
        seen=this.baseline
      }
      if(Date.now()>=end)return {status:'timeout',lastDate:this.last?.date,checkGame:true}
      await sleep(watch?100:500)
    }
  }
  query(op='summary',...args){
    if(op==='event')return {lastObserved:this.popup?describe(this.popup):null,closed:this.closed}
    if(this.problem) throw Error(this.problem)
    if(this.pending && (!this.last || this.pending.country!==this.last.country)) throw Error('快照尚未写完，请稍后重试')
    const s=this.last
    if(!s) throw Object.assign(Error('当前日志没有快照。暂停时可运行 node wire.mjs snapshot 补采，先查 inbox，勿重复推进。'),{code:'NO_SNAPSHOT'})
    const info={country:s.country,date:s.date}
    if(this.pending) info.pendingDate=this.pending.date
    if(this.closed) info.closed=true
    const rows=Object.entries(s.goods)
    const top=Number(args[0]??5)
    if(op==='summary') return {...info,...s.stats,goods:s.count,...s.pmManager?{pmManager:s.pmManager}:{},...s.literacyPct==null?{}:{literacyPct:s.literacyPct}}
    if(['turn','laws','journal','budget'].includes(op)&&!s.reason)throw Error('该快照不包含回合数据，请用新版模组导出')
    if(op==='laws'){
      for(const k of args)if(!Object.hasOwn(s.laws,k))throw Error('未知法律组 '+k)
      return {...info,enacting:s.enacting,laws:args.length?Object.fromEntries(args.map(k=>[k,s.laws[k]])):s.laws}
    }
    if(op==='journal')return {...info,...journalReport(s)}
    if(op==='budget')return {...info,...s.finance,reserves:s.stats.reserves}
    if(op==='turn')return {...info,...(s.reason==='end'?this.completed:turnReport(s,this.baseline,this.alerts,3))}
    if(op==='goods'){
      if(!args.length) throw Error('请指定商品名')
      const goods=args.map(q=>{
        const row=rows.find(([id,g])=>id===q||g.name===q)
        if(!row) throw Error('快照无此商品 '+q)
        return row
      })
      return {...info,goods:Object.fromEntries(goods)}
    }
    if(!Number.isInteger(top)||top<1||top>100) throw Error('条数范围为 1 到 100')
    if(op==='deficit'||op==='surplus'){
      const sign=op==='deficit'?1:-1
      return {...info,[op]:rows.filter(([,g])=>sign*g.gap<0).sort((a,b)=>sign*(a[1].gap-b[1].gap))
        .slice(0,top).map(([,g])=>({name:g.name,gap:g.gap,pct:g.pct}))}
    }
    if(op==='delta'){
      if(!this.prev) throw Error('需要同一国家的两份连续快照')
      return {...info,...compare(s,this.prev,top)}
    }
    throw Error('可用查询 turn, event, budget, laws, journal, summary, goods, deficit, surplus, delta')
  }
}
if(typeof process!=='undefined' && process.argv?.[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  const reader=new Reader()
  const run=async argv=>{
    try{console.log(JSON.stringify(argv[0]==='wait'?await reader.wait(argv[1],argv[2],{}):reader.refresh().query(...argv)));return true}
    catch(e){
      if(argv[0]==='journal'&&!reader.last&&!reader.pending&&!reader.problem&&!reader.closed){
        const {COUNTRY}=await import('./country.mjs')
        const {withHistory}=await import('./history.mjs')
        const cached=withHistory(db=>db.cachedJournal(COUNTRY))
        if(cached){console.log(JSON.stringify(cached));return true}
      }
      console.log(JSON.stringify({error:e.message}));return false
    }
  }
  if(args[0]==='stdio'){
    for await(const line of createInterface({input:process.stdin})) await run(line.trim().split(/\s+/))
  } else if(!await run(args)) process.exitCode=1
}
