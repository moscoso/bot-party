import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomInt} from 'node:crypto'
import {render,line,read} from './capture.mjs'
import {compare} from './check.mjs'
import {decisions,cuts,metrics,highlights,validate} from './story.mjs'
const root='exports/studio',plan=read('studio/plan.json')
const today=new Date().toISOString().slice(0,10)
const pilot=process.argv.includes('--pilot'), smoke=process.argv.includes('--smoke')
const id=pilot?'pilot':smoke?'scheduler-test':today
const dir=root+'/'+id
const feedback=fs.existsSync(root+'/feedback.jsonl')?fs.readFileSync(root+'/feedback.jsonl','utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse):[]
const cycles=pilot?plan.cycles:smoke?[{...plan.cycles[0],scenes:[84]}]:[plan.cycles.at(-1)]
const state={id,started:new Date(),cwd:process.cwd(),revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,seed:plan.seed,cycles,highlights,metrics,feedbackCount:feedback.length,costUSD:0,pairs:[]}
if(process.argv.includes('--dry')){console.log({id,cycles,cost:0});process.exit()}
fs.mkdirSync(dir,{recursive:true})
const save=(file,obj)=>{
 fs.writeFileSync(file+'.tmp',JSON.stringify(obj,null,2))
 fs.renameSync(file+'.tmp',file)
}
if(fs.existsSync(dir+'/report.json')){console.log('Already complete',id);process.exit()}
const lock=root+'/worker.lock'
if(fs.existsSync(lock)&&Date.now()-fs.statSync(lock).mtimeMs>660000)fs.unlinkSync(lock)
fs.writeFileSync(lock,String(process.pid),{flag:'wx'})
const timer=setTimeout(()=>process.exit(124),600000)
try{
 const checkpoint=dir+'/checkpoint.json'
 const done=fs.existsSync(checkpoint)?read(checkpoint):{}
 save(dir+'/audience.json',cuts)
 save(dir+'/private.json',decisions)
 if(pilot)save(dir+'/review.json',validate(read('studio/pilot.json')))
 for(const c of cycles){
  if(!/^[a-z0-9-]+$/.test(c.candidate)||!/^[a-z0-9-]+$/.test(c.base)||c.scenes.length>2)throw Error('Invalid plan')
  for(const seq of c.scenes){
   const a=line(seq)
   if(a.duration>30000)throw Error('Scene budget')
   for(const v of [c.base,c.candidate]){
    const key=seq+'-'+v
    if(!(fs.existsSync(dir+'/'+key+'.mp4')&&(pilot||done[key]))){
     for(let attempt=0;attempt<2;attempt++){
      if(fs.existsSync(root+'/STOP'))throw Error('Cancelled')
      try{await render(seq,v,dir);break}catch(e){if(attempt)throw e}
     }
    }
    done[key]=a.id
    save(checkpoint,done)
   }
   state.pairs.push(compare(dir,seq,c.base,c.candidate,randomInt(2)))
  }
 }
 state.finished=new Date()
 state.seconds=(state.finished-state.started)/1000
 state.status=pilot?'Exploratory • same-session review':'Awaiting independent review'
 save(dir+'/report.json',state)
 console.log(id,state.status,state.seconds)
}catch(e){
 save(dir+'/failure.json',{at:new Date(),error:String(e.message).split('\n')[0].slice(0,200)})
 throw e
}finally{clearTimeout(timer);fs.unlinkSync(lock)}
