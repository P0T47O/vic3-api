// Run only with the game and launcher closed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { logPath } from './api.mjs'

const action=process.argv[2]
if(!['enable','disable','status'].includes(action)) throw Error('用法 node playset.mjs enable|disable|status')
const mod=fileURLToPath(new URL('./vic3_local_economy',import.meta.url))
const file=path.resolve(path.dirname(logPath()),'..','content_load.json')
const raw=fs.readFileSync(file,'utf8')
const cfg=JSON.parse(raw.replace(/^\uFEFF/,''))
if(!Array.isArray(cfg.enabledMods)) throw Error('未知的加载列表格式')
// The launcher may list the local mod via a Documents/mod directory junction.
function canonical(dir){
  try{return fs.realpathSync.native(dir).toLowerCase()}
  catch{return path.resolve(dir).toLowerCase()}
}
const local=canonical(mod)
const matches=m=>typeof m?.path==='string'&&canonical(m.path)===local
const active=cfg.enabledMods.some(matches)
if(action==='enable'&&process.argv.includes('--check-duplicates')){
  for(const entry of cfg.enabledMods){
    if(typeof entry?.path!=='string'||matches(entry))continue
    const metadata=path.join(entry.path,'.metadata','metadata.json')
    if(!fs.existsSync(metadata))continue
    const other=JSON.parse(fs.readFileSync(metadata,'utf8').replace(/^\uFEFF/,''))
    if(other.id==='vic3_local_economy')throw Error('已有另一份模组处于启用状态，请先核对 '+entry.path)
  }
}
if(action==='status'||(action==='enable')===active) {
  console.log(active?'已启用':'未启用')
} else {
  if(action==='enable'){
    fs.accessSync(path.join(mod,'.metadata','metadata.json'))
    cfg.enabledMods.push({path:mod})
  } else {
    cfg.enabledMods=cfg.enabledMods.filter(m=>!matches(m))
  }
  const backup=file+'.vle-'+Date.now()+'.bak'
  fs.copyFileSync(file,backup,fs.constants.COPYFILE_EXCL)
  const tmp=backup+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(cfg,null,2),{flag:'wx'})
  if(fs.readFileSync(file,'utf8')!==raw) throw Error('加载列表已改变，取消写入')
  fs.renameSync(tmp,file)
  console.log('已更新，备份位于 '+backup)
}

