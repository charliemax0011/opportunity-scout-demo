import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import worker from '../dist/server/index.js';
import {sqlite} from '../lib/sqlite.mjs';
import {dateWindow} from '../lib/domain.mjs';
const w=dateWindow({});
const today=new Date(w.from+3600000).toUTCString();
const yesterday=new Date(w.from-1000).toUTCString();
function item(key,date,opts={}){
  return '<item><title>Test Co '+key+': '+(opts.title||'Automation contractor for CRM integrations')+'</title><link>https://weworkremotely.com/remote-jobs/test-'+key+'</link><type>'+(opts.type||'Contract')+'</type><region>Anywhere in the World</region><description>We need a contractor to automate document processing and build an internal tool. Budget USD 500. jobs@example.org.</description><pubDate>'+date+'</pubDate></item>';
}
const fixture='<rss version="2.0"><channel>'+item('one',today)+item('two',yesterday)+item('unverified','1 day ago')+item('employee',today,{type:'Full-Time'})+item('one',today)+'</channel></rss>';
function workspace(db=sqlite()){
  const tasks=[];
  const env={DB:db,FETCH:async(url)=>{
    if(String(url).includes('weworkremotely'))return new Response(fixture);
    if(String(url).includes('api.github'))return new Response('Denied',{status:403});
    throw Error('Unexpected source URL');
  },AGENT_TOKEN:'unit-test-agent-token',AGENT_OWNER_ID:'alice',WEBHOOK_SECRET:'unit-test-callback-secret'};
  const call=async(path,{method='GET',data,owner='alice',origin,auth,headers={}}={})=>{
    const res=await worker.fetch(new Request('https://scout.test'+path,{method,headers:{
      ...headers,...(data&&{'content-type':'application/json'}),...(owner&&{'oai-authenticated-user-id':owner}),...(origin&&{origin}),...(auth&&{authorization:auth})},
      body:data?JSON.stringify(data):undefined}),env,{waitUntil(task){tasks.push(task);}});
    return {status:res.status,data:res.headers.get('content-type')?.includes('json')?await res.json():await res.text()};
  };
  return {call,db,drain:async()=>{while(tasks.length)await Promise.all(tasks.splice(0));}};
}
test('scan lifecycle persists exact dated leads, exclusions and partial source failures',async()=>{
  const {call,db,drain}=workspace();
  const options={sources:['wwr','github'],includeEmployment:true};
  const a=await call('/api/scans',{method:'POST',data:options});
  assert.equal(a.status,202);
  await drain();
  const run=(await call('/api/scans/'+a.data.id)).data;
  assert.equal(run.state,'partial');
  assert.equal(run.sources.find(x=>x.source==='github').state,'failed');
  const rss=run.sources.find(x=>x.source==='wwr');
  assert.equal(rss.raw_count,5);
  assert.equal(rss.duplicate_count,1);
  assert.equal(rss.outside_count,1);
  const leads=(await call('/api/opportunities?scan='+run.id)).data;
  assert.equal(leads.length,1);
  assert.equal(leads[0].posted_at,Date.parse(today));
  const missing=(await call('/api/opportunities?dateMode=unverified&scan='+run.id)).data;
  assert.equal(missing.length,1);
  const employees=(await call('/api/opportunities?employment=1&scan='+run.id)).data;
  assert.equal(employees.length,1);
  assert.equal(employees[0].analysis.type,'Employment');
  const again=await call('/api/scans',{method:'POST',data:options});
  await drain();
  const leadsAgain=(await call('/api/opportunities?scan='+again.data.id)).data;
  assert.equal(leadsAgain[0].id,leads[0].id);
  assert.equal(leadsAgain[0].discovered_at,leads[0].discovered_at);
  assert.equal((await call('/api/opportunities?scan='+again.data.id+'&new=1')).data.length,0);
  const yesterday=await call('/api/scans',{method:'POST',data:{preset:'yesterday',sources:['wwr']}});
  await drain();
  const older=(await call('/api/opportunities?scan='+yesterday.data.id)).data;
  assert.equal(older.length,1);
  assert.equal(older[0].data.url,'https://weworkremotely.com/remote-jobs/test-two');
  db.close();
});
test('workspace authorization, persistent pipeline, evidence and approval',async()=>{
  const {call,db,drain}=workspace();
  assert.equal((await call('/api/bootstrap',{owner:null})).status,401);
  assert.equal((await call('/api/scans',{method:'POST',data:{},origin:'https://unrelated.example'})).status,403);
  const job=await call('/api/scans',{method:'POST',data:{sources:['wwr']}});
  await drain();
  const [record]=(await call('/api/opportunities?scan='+job.data.id)).data;
  const url='/api/opportunities/'+record.id;
  assert.equal((await call(url,{owner:'bob'})).status,404);
  assert.equal((await call('/api/scans/'+job.data.id,{owner:'bob'})).status,404);
  await call(url,{method:'PATCH',data:{saved:true,stage:'Contacted',tags:['CRM']}});
  await call(url+'/notes',{method:'POST',data:{body:'Fixture note'}});
  const persisted=(await workspace(db).call(url)).data;
  assert.equal(persisted.saved,true);assert.equal(persisted.stage,'Contacted');
  assert.deepEqual(persisted.tags,['CRM']);assert.equal(persisted.notes[0].body,'Fixture note');
  assert.equal(persisted.references[0].url,record.data.url);
  assert.equal((await call(url+'/handoff',{method:'POST',data:{task:'company_research',approved:true},auth:'Bearer unit-test-agent-token',owner:null})).status,403);
  assert.equal((await call(url+'/handoff',{method:'POST',data:{task:'company_research',approved:true}})).status,201);
  assert.ok((await call('/api/integration/events',{auth:'Bearer unit-test-agent-token',owner:null})).data.some(x=>x.kind==='handoff.approved'));
  const exported=await call('/api/export?scan='+job.data.id+'&format=csv');
  assert.match(exported.data,/test-one/);
  db.close();
});
test('atomic queue prevents simultaneous owner scans and cancellation stops writes',async()=>{
  const {call,db,drain}=workspace();
  const pair=await Promise.all([call('/api/scans',{method:'POST',data:{sources:['wwr']}}),call('/api/scans',{method:'POST',data:{sources:['wwr']}})]);
  assert.equal(pair[0].data.id,pair[1].data.id);
  assert.deepEqual(pair.map(x=>x.status).sort(),[200,202]);
  const result=await call('/api/scans/'+pair[0].data.id+'/cancel',{method:'POST',data:{}});
  await drain();
  assert.equal(result.data.state,'cancelled');
  db.close();
});

test('research webhook requires valid signature, approval and idempotent delivery',async()=>{
  const {call,db,drain}=workspace();
  const job=await call('/api/scans',{method:'POST',data:{sources:['wwr']}});
  await drain();
  const [record]=(await call('/api/opportunities?scan='+job.data.id)).data;
  const url='/api/opportunities/'+record.id;
  await call(url+'/handoff',{method:'POST',data:{task:'company_research',approved:true}});
  const [event]=(await call('/api/integration/events')).data.filter(x=>x.kind==='handoff.approved');
  const data={id:'test-delivery-001',type:'research.completed',handoffId:event.id,evidence:[{field:'Company website',value:'Example Inc.',url:'https://example.org'}]};
  const time=String(Math.floor(Date.now()/1000));
  const signature='sha256='+createHmac('sha256','unit-test-callback-secret').update(time+'.'+JSON.stringify(data)).digest('hex');
  const headers={'x-scout-timestamp':time,'x-scout-signature':signature};
  assert.equal((await call('/api/integration/webhook',{method:'POST',data,owner:null})).status,401);
  assert.equal((await call('/api/integration/webhook',{method:'POST',data,owner:null,headers})).status,201);
  assert.equal((await call('/api/integration/webhook',{method:'POST',data,owner:null,headers})).data.duplicate,true);
  const records=(await call(url)).data.activity.filter(x=>x.kind==='research.completed');
  assert.equal(records.length,1);
  assert.equal(records[0].data.evidence[0].url,'https://example.org/');
  db.close();
});
