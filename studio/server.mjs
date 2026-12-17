import http from 'node:http'
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const test=process.argv.includes('--test')
const root=test?process.env.STUDIO_TEST_ROOT:'exports/studio', host=test?'127.0.0.1:4188':'127.0.0.1:4187'
fs.mkdirSync(root,{recursive:true})
const read=p=>JSON.parse(fs.readFileSync(p))
const feedback=root+'/feedback.jsonl'
const server=http.createServer(async(req,res)=>{
 try{
 if(req.headers.host!==host)throw Error()
 const p=req.url
 if(req.method==='POST'&&p==='/feedback'&&req.headers.origin==='http://'+host&&req.headers['content-type']==='application/json'){
  let body=''
  for await(const chunk of req){body+=chunk;if(body.length>5000)throw Error()}
  const {kind,note,choice,again,run,pair}=JSON.parse(body)
  if(!['Preference','Instruction','Experiment','Observation'].includes(kind)||!['A','B','Neither','Skip'].includes(choice)||typeof note!=='string'||typeof again!=='boolean'||typeof run!=='string'||typeof pair!=='string')throw Error()
  fs.appendFileSync(feedback,JSON.stringify({at:new Date(),kind,note,choice,again,run,pair})+'\n')
  return res.end('Saved')
 }
 if(req.method!=='GET')throw Error()
 if(p==='/data'){
  const runs=[]
  for(const d of fs.readdirSync(root).filter(x=>/^(pilot|gaze|\d{4}-\d\d-\d\d)$/.test(x))){
   const get=n=>fs.existsSync(root+'/'+d+'/'+n+'.json')?read(root+'/'+d+'/'+n+'.json'):null
   const report=get('report')
   for(const pair of report?.pairs||[]){
    if(/^[a-z0-9-]+$/.test(pair.name))pair.check=get(pair.name+'.mp4')
   }
   runs.push({id:d,report,failure:get('failure'),review:get('review'),cuts:get('audience')})
  }
  res.setHeader('Content-Type','application/json')
  return res.end(JSON.stringify({runs,findings:read('studio/findings.json'),notes:fs.existsSync(feedback)?fs.readFileSync(feedback,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[]}))
 }
 if(p==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync('studio/index.html'))}
 if(!/^\/(pilot|gaze|\d{4}-\d\d-\d\d)\/[a-z0-9-]+\.(mp4|jpg)$/.test(p))throw Error()
 const size=fs.statSync(root+p).size
 const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
 const start=range?+range[1]:0,end=range?.[2]?Math.min(size-1,+range[2]):size-1
 if(start>end)throw Error()
 if(range){res.statusCode=206;res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)}
 res.setHeader('Content-Length',end-start+1)
 res.setHeader('Accept-Ranges','bytes')
 res.setHeader('Content-Type',p.endsWith('jpg')?'image/jpeg':'video/mp4')
 fs.createReadStream(root+p,{start,end}).pipe(res)
 }catch{res.writeHead(400).end()}
})
let attempted=''
function tick(){
 const now=new Date(),date=now.toLocaleDateString('sv-SE')
 const lock=root+'/worker.lock'
 if(now.getHours()===0&&now.getMinutes()<40||attempted===date||fs.existsSync(root+'/'+date+'/report.json')||(fs.existsSync(lock)&&Date.now()-fs.statSync(lock).mtimeMs<660000)||fs.existsSync(root+'/STOP'))return
 attempted=date
 const log=fs.openSync(root+'/schedule.log','a')
 fs.writeSync(log,now.toISOString()+' '+process.cwd()+' '+process.version+'\n')
 const job=spawn(process.execPath,['studio/run.mjs'],{windowsHide:true,stdio:['ignore',log,log]})
 job.on('exit',code=>{fs.writeSync(log,'exit '+code+'\n');fs.closeSync(log)})
}
server.listen(test?4188:4187,'127.0.0.1',()=>{
 console.log('http://'+host)
 if(process.argv.includes('--nightly')){setInterval(tick,30000);tick()}
})
