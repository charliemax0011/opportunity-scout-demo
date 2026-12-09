import worker from '../dist/server/index.js';
import {sqlite} from '../lib/sqlite.mjs';

const source=process.argv[2]||'wwr';
const env={DB:sqlite(),LOCAL_OWNER:'live-check'};
const jobs=[];
async function request(path,options){
  const response=await worker.fetch(new Request('https://scout.local'+path,options),env,{waitUntil(task){jobs.push(task);}});
  return {status:response.status,body:await response.json()};
}
const queued=await request('/api/scans',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({preset:'last7',sources:[source]})});
if(queued.status!==202)throw Error(JSON.stringify(queued));
await Promise.all(jobs);
const run=(await request('/api/scans/'+queued.body.id)).body;
const rows=(await request('/api/opportunities?scan='+run.id)).body;
console.log(JSON.stringify({window:run.options.window,state:run.state,sources:run.sources,results:rows.map(row=>({
  title:row.title,company:row.company,originalDate:new Date(row.posted_at).toISOString(),url:row.data.url
}))},null,2));
env.DB.close();
if(run.state==='failed')process.exitCode=1;
