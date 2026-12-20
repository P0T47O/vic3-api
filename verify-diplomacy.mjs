import assert from 'node:assert/strict'
import {createWire} from './wire.mjs'
import {COUNTRY} from './country.mjs'
import {clauses} from './treaties.mjs'

// No time control, treaty submission or changes to existing drafts.
const args=process.argv.slice(2)
const preview=args[0]==='--preview'
assert.ok(!args.length||preview&&args.length<=2,'用法 node verify-diplomacy.mjs [--preview [国家代码]]')
const {run,query}=createWire()
const initial=await run('probe')
assert.ok(initial.paused&&initial.country===COUNTRY)
assert.equal((await run('inbox')).length,0)
const out={country:COUNTRY,date:initial.date,seek:{},failures:[]}
async function check(key,fn){
  try{return await fn()}catch(e){out.failures.push([key,e.message]);process.exitCode=1}
}
await check('countries',async()=>{
  const {items,total}=await run('countries','3')
  out.countries=total
  const peer=items.find(x=>x.tag!==COUNTRY)
  const profile=await run('country',peer.tag)
  assert.equal(profile.rank,peer.rank)
  assert.equal(profile.gdp,peer.gdp)
})
await check('subjects',async()=>out.subjects=(await run('subjects')).total)
await check('powerBloc',async()=>{
  const {country,bloc}=await run('powerBloc')
  assert.equal(country,COUNTRY)
  out.powerBloc=bloc?{leader:bloc.leader,members:bloc.members.length,principles:bloc.principles.length}:null
})
let sample=[]
for(const id of clauses)await check(id,async()=>{
  const {candidates,total,checked}=await run('seek',id,'4')
  assert.ok(checked>0&&total<=checked&&candidates.length===Math.min(total,4))
  assert.ok(candidates.every(c=>c.tag!==COUNTRY))
  out.seek[id]=total
  if(id==='support_independence')sample=candidates.slice(0,3)
  if(id==='military_access'||id==='support_independence'){
    const page=await run('seek',id,'2','2')
    assert.deepEqual(page.candidates,candidates.slice(2))
  }
})
if(preview){
  out.drafts=[]
  if(args[1])sample.push({tag:args[1],kind:'military_access'})
  for(const {tag,kind='support_independence'} of sample){
    const ok=await check('draft '+tag,async()=>{
      const d=await run('draft','open',tag)
      assert.equal(d.date,initial.date)
      const canAdd=d.available.some(x=>x.id===kind&&x.canAdd)
      const result={tag,kind,canAdd}
      out.drafts.push(result)
      if(canAdd){
        const added=await run('draft','add',tag,kind)
        assert.ok(added.stamp)
        result.acceptance=added.acceptance
        result.response=added.response
        const empty=await run('draft','remove',tag,added.stamp)
        assert.equal(empty.demands+empty.offers+empty.mutual,0)
      }else result.reason=d.blocked.find(x=>x.id===kind)?.reason
      assert.ok((await run('draft','close',tag)).closed)
      return true
    })
    if(!ok)break
  }
}
await check('final',async()=>{
  const p=await run('probe')
  assert.ok(p.paused&&p.country===COUNTRY&&p.date===initial.date)
  const stop=await run('resolve')
  assert.equal(stop.events.length,0)
  out.pendingTurn=stop.pendingTurn
  // Repeated scans can evict a previous snapshot from the game's bounded logs.
  // Only export a new one at rest. Never infer a finished turn from a manual export.
  try{query('turn')}catch(e){
    if(e.code!=='NO_SNAPSHOT'||stop.pendingTurn)throw e
    const snapshot=await run('snapshot')
    assert.equal(snapshot.date,initial.date)
    out.snapshotRefreshed=true
  }
})
console.log(JSON.stringify(out))
