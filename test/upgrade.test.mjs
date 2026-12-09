import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {remote} from '../lib/http.mjs';
import {sqlite} from '../lib/sqlite.mjs';
import {dateWindow,locationEligibility,qualify,publication} from '../lib/domain.mjs';
import {mapFreelancer,mapHimalayas,mapJobicy,boardSlugs} from '../lib/connectors.mjs';

const now=Date.now(), today=dateWindow({preset:'today'},now), yesterday=dateWindow({preset:'yesterday'},now);
const todayAt=Math.floor((today.from+500)/1000), yesterdayAt=Math.floor((yesterday.from+3600000)/1000);
const project=(id,at)=>({id,seo_url:'website-design/Automation-'+id,title:'n8n workflow automation contractor '+id,description:'We need someone to automate workflows and connect the CRM.',time_submitted:at,time_updated:Math.floor(now/1000),budget:{minimum:300,maximum:750},currency:{code:'USD'}});
const jobs=(id,at)=>({id,guid:'https://himalayas.app/companies/example/jobs/'+id,title:'CRM integration contractor '+id,companyName:'Example',description:'Looking for an independent contractor to integrate HubSpot CRM with a web application.',pubDate:at,employmentType:'Contractor',locationRestrictions:['Worldwide']});
function system(overrides={}) {
  const DB=sqlite(),jobsToRun=[];
  const env={DB,SCHEDULER_ACTIVE:true,FETCH:async(url,options)=>{
    const name=new URL(url).hostname;
    if(name==='www.freelancer.com')return Response.json({status:'success',result:{projects:[project(1,todayAt),project(2,yesterdayAt),project(3,Math.ceil(now/1000)+3600)]}});
    if(name==='himalayas.app')return Response.json({jobs:[jobs(9,todayAt),jobs(10,yesterdayAt)],updatedAt:todayAt});
    if(name==='api.github.com')return new Response(null,{status:403});
    if(name==='boards-api.greenhouse.io')return Response.json({jobs:[{id:23,title:'Website contractor',absolute_url:'https://example.org/jobs/23',content:'Seeking a contract website developer to redesign our website.',updated_at:new Date(now).toISOString(),metadata:[{name:'Employment type',value:'Contract'}]}]});
    if(name==='api.firecrawl.dev'){assert.equal(options.headers.Authorization,'Bearer test-secret-never-exposed');return new Response(null,{status:401});}
    throw new Error('Unexpected fixture target');
  },...overrides};
  const call=async(path,method='GET',data,owner='alice')=>{
    const r=await worker.fetch(new Request('https://scout.example'+path,{method,headers:{...(owner&&{'oai-authenticated-user-id':owner}),...(data&&{'content-type':'application/json'})},body:data&&JSON.stringify(data)}),env,{waitUntil(p){jobsToRun.push(p);}});
    return {code:r.status,value:await r.json()};
  };
  const drain=async()=>{while(jobsToRun.length)await Promise.all(jobsToRun.splice(0));};
  return {DB,call,drain};
}
test('source maps preserve explicit dates and advertised structured project budgets',()=>{
  assert.equal(mapFreelancer(project(1,todayAt)).budget.max,750);
  assert.equal(mapFreelancer({...project(1,todayAt),repost_id:3}).publication.ms,null);
  assert.equal(mapHimalayas(jobs(5,todayAt)).publication.ms,todayAt*1000);
  assert.equal(mapJobicy({id:1,url:'https://jobicy.com/jobs/1',jobTitle:'Test contractor',pubDate:'2026-11-01T01:00:00'}).publication.precision,'unknown');
  assert.deepEqual(boardSlugs(['eu:test','https://private.example','test','test'],'lever'),['eu:test','test']);
});
test('comprehensive and targeted scans cover independent adapters, strict Today and Yesterday, and exclude future dates',async()=>{
  const {DB,call,drain}=system();
  await call('/api/settings','PATCH',{sources:['freelancer','himalayas','github','greenhouse'],boards:{greenhouse:['example']}});
  const {value:job}=await call('/api/scans','POST',{preset:'today',mode:'comprehensive'});
  await drain();
  const {value:run}=await call('/api/scans/'+job.id);
  assert.equal(run.state,'partial');
  assert.equal(run.sources.find(x=>x.source==='github').state,'failed');
  assert.equal(run.sources.find(x=>x.source==='freelancer').outside_count,2);
  assert.equal(run.sources.find(x=>x.source==='himalayas').telemetry.feedUpdated,todayAt*1000);
  assert.equal(run.sources.find(x=>x.source==='greenhouse').telemetry.unknownDates,1);
  const {value:strict}=await call('/api/opportunities?scan='+job.id);
  assert.deepEqual(new Set(strict.map(x=>x.data.source)),new Set(['freelancer','himalayas']));
  assert.ok(strict.every(x=>x.posted_at>=today.from&&x.posted_at<today.until));
  const {value:unverified}=await call('/api/opportunities?dateMode=unverified&scan='+job.id);
  assert.equal(unverified[0].data.source,'greenhouse');
  const {value:old}=await call('/api/scans','POST',{preset:'yesterday',mode:'targeted',sources:['freelancer','himalayas']});
  await drain();
  const {value:previous}=await call('/api/opportunities?scan='+old.id);
  assert.equal(previous.length,2);
  assert.ok(previous.every(x=>x.posted_at>=yesterday.from&&x.posted_at<yesterday.until));
  DB.close();
});
test('source health, test throttling and server-only credentials',async()=>{
  const {DB,call}=system({FIRECRAWL_API_KEY:'test-secret-never-exposed',FIRECRAWL_APPROVED:'true',FIRECRAWL_ALLOWED_HOSTS:'example.org'});
  const testResult=await call('/api/sources/freelancer/test','POST',{});
  assert.equal(testResult.value.status,'working');
  assert.equal((await call('/api/sources/freelancer/test','POST',{})).code,429);
  const forbidden=await call('/api/sources/github/test','POST',{},null);
  assert.equal(forbidden.code,401);
  const {value:boot}=await call('/api/bootstrap');
  assert.equal(boot.sourceHealth.freelancer.status,'Connected and working');
  assert.equal(boot.integration.nativeChatGPT,false);
  assert.equal(boot.integration.qualification,'rules');
  assert.equal(boot.integration.firecrawl,true);
  assert.ok(!JSON.stringify(boot).includes('test-secret-never-exposed'));
  DB.close();
});
test('Nigeria scans keep worldwide results and separately label unclear location',async()=>{
  const {DB,call,drain}=system();
  assert.equal(locationEligibility('Worldwide','Nigeria'),'match');
  assert.equal(locationEligibility('South Africa','Nigeria'),'restricted');
  assert.equal(locationEligibility('Remote worldwide, US only','Nigeria'),'restricted');
  assert.equal(locationEligibility('Remote','Nigeria'),'unknown');
  await call('/api/settings','PATCH',{location:'Nigeria'});
  const run=async includeUnknownLocation=>{
    const {value:{id}}=await call('/api/scans','POST',{preset:'today',sources:['freelancer','himalayas'],includeUnknownLocation});
    await drain();
    return {report:(await call('/api/scans/'+id)).value,rows:(await call('/api/opportunities?scan='+id)).value};
  };
  const broad=await run(true);
  assert.equal(broad.rows.find(x=>x.data.source==='freelancer').locationReview,true);
  assert.equal(broad.rows.find(x=>x.data.source==='himalayas').locationReview,false);
  const strict=await run(false);
  assert.deepEqual(strict.rows.map(x=>x.data.source),['himalayas']);
  const telemetry=strict.report.sources.find(x=>x.source==='freelancer').telemetry;
  assert.equal(telemetry.outcomes['Location eligibility unclear'],1);
  assert.equal(telemetry.outcomes['Outside original posting window'],2);
  assert.equal(telemetry.samples[0].outcome,'Location eligibility unclear');
  assert.match(telemetry.samples[0].url,/^https:\/\/www.freelancer.com\/projects\//);
  const browse=(await call('/api/opportunities?location=Nigeria&unknownLocation=0')).value;
  assert.deepEqual(browse.map(x=>x.data.source),['himalayas']);
  assert.equal((await call('/api/scans/'+strict.report.id,'GET',undefined,'bob')).code,404);
  DB.close();
});
test('Apify task reads only the last successful dataset, with bounded results and strict original dates',async()=>{
  const token='test-apify-server-secret';
  const requests=[];
  const {DB,call,drain}=system({APIFY_API_TOKEN:token,APIFY_TASK_ID:'owner~task',APIFY_ALLOWED_HOSTS:'jobs.example.org',
    FETCH:async(url,options)=>{
      const u=new URL(url);
      assert.equal(u.origin,'https://api.apify.com');
      assert.equal(options.headers.Authorization,'Bearer '+token);
      assert.equal(options.method,undefined);
      requests.push(u.pathname);
      if (u.pathname.includes('/actor-tasks/')) {
        assert.equal(u.searchParams.get('status'),'SUCCEEDED');
        return Response.json({data:{status:'SUCCEEDED',defaultDatasetId:'dataset1',finishedAt:new Date(now).toISOString()}});
      }
      assert.equal(u.searchParams.get('limit'),'50');
      const row={title:'Website redesign contractor',companyName:'Example',description:'We need a contractor to redesign a website.',employmentType:'Contractor',location:'Worldwide'};
      return Response.json([
        {...row,jobUrl:'https://jobs.example.org/1',datePosted:new Date(todayAt*1000).toISOString()},
        {...row,title:'CRM integration contractor',description:'We need a contractor to implement CRM integrations.',jobUrl:'https://jobs.example.org/2',createdAt:new Date(todayAt*1000).toISOString()},
        {...row,jobUrl:'https://unauthorized.example.org/3',datePosted:new Date(todayAt*1000).toISOString()},
      ]);
    }});
  await call('/api/settings','PATCH',{sources:['apify']});
  const {value:{id}}=await call('/api/scans','POST',{preset:'today'});
  await drain();
  const {value:report}=await call('/api/scans/'+id);
  assert.equal(report.state,'partial');
  assert.equal(report.result.count,2);
  assert.equal(report.result.unverified,1);
  assert.equal(report.sources[0].telemetry.requests,2);
  assert.match(report.sources[0].message,/1 dataset records/);
  assert.deepEqual(requests,['/v2/actor-tasks/owner~task/runs/last','/v2/datasets/dataset1/items']);
  assert.ok(!JSON.stringify(report).includes(token));
  assert.ok(!JSON.stringify((await call('/api/bootstrap')).value).includes(token));
  assert.equal((await call('/api/opportunities?scan='+id)).value[0].data.url,'https://jobs.example.org/1');
  DB.close();
});
test('unconfigured Apify is skipped and expired authorization is reported',async()=>{
  const missing=system();
  assert.equal((await missing.call('/api/sources/apify/test','POST',{})).code,409);
  missing.DB.close();
  const expired=system({APIFY_API_TOKEN:'expired-token',APIFY_DATASET_ID:'dataset1',APIFY_ALLOWED_HOSTS:'jobs.example.org',FETCH:async()=>new Response(null,{status:401})});
  const {value}=await expired.call('/api/sources/apify/test','POST',{});
  assert.equal(value.status,'failed');
  assert.match(value.error,/HTTP 401/);
  assert.ok(!JSON.stringify(value).includes('expired-token'));
  expired.DB.close();
});
test('owner-scoped Work packets and validated research imports survive later reads',async()=>{
  const {DB,call,drain}=system();
  const {value:job}=await call('/api/scans','POST',{preset:'today',sources:['freelancer']});
  await drain();
  const {value:[row]}=await call('/api/opportunities?scan='+job.id);
  const endpoint='/api/opportunities/'+row.id;
  const {value:packet}=await call('/api/research/packet','POST',{ids:[row.id]});
  assert.equal(packet.opportunities[0].opportunityId,row.id);
  assert.equal((await call('/api/research/packet','POST',{ids:[row.id]},'bob')).code,404);
  const result={schema:'opportunity-scout.research-results.v1',results:[{opportunityId:row.id,facts:[
    {field:'Requested deliverables',value:'CRM workflow automation',quote:'automate workflows and connect the CRM',url:row.data.url}],
    interpretations:[{field:'Complexity',value:'Moderate'}]}]};
  assert.equal((await call('/api/research/import','POST',result,'bob')).code,404);
  assert.equal((await call('/api/research/import','POST',result)).code,201);
  assert.equal((await call(endpoint)).value.activity.find(x=>x.kind==='research.work_imported').data.interpretations[0].value,'Moderate');
  const rpc=(method,params)=>({jsonrpc:'2.0',id:1,method,params});
  const {value:listing}=await call('/mcp','POST',rpc('tools/list',{}),null);
  assert.equal(listing.result.tools.length,2);
  const params={name:'scout_research_packet',arguments:{ids:[row.id]}};
  assert.equal((await call('/mcp','POST',rpc('tools/call',params),null)).value.result.isError,true);
  assert.equal((await call('/mcp','POST',rpc('tools/call',params),'bob')).value.result.isError,true);
  assert.equal(JSON.parse((await call('/mcp','POST',rpc('tools/call',params))).value.result.content[0].text).opportunities[0].opportunityId,row.id);
  DB.close();
});
test('Firecrawl access is opt-in, rate-bounded and reports upstream authorization failure',async()=>{
  const {DB,call,drain}=system({FIRECRAWL_API_KEY:'test-secret-never-exposed',FIRECRAWL_APPROVED:'true',FIRECRAWL_ALLOWED_HOSTS:'example.org'});
  const {value:job}=await call('/api/scans','POST',{preset:'today',sources:['freelancer']});
  await drain();
  const {value:[row]}=await call('/api/opportunities?scan='+job.id);
  const endpoint='/api/opportunities/'+row.id+'/research';
  assert.equal((await call(endpoint,'POST',{})).code,409);
  DB.prepare("UPDATE opportunities SET data=json_set(data,'$.website','https://example.org/') WHERE id=?").bind(row.id).run();
  const blocked=await call(endpoint,'POST',{});
  assert.equal(blocked.code,502);
  assert.match(blocked.value.error,/authorization/);
  assert.equal((await call(endpoint,'POST',{})).code,429);
  DB.close();
});
test('buyer projects can imply a target service, casual discussions cannot',()=>{
  const common={source:'freelancer',title:'Reduce manual spreadsheet entry',text:'Our team manually copies information from online forms into spreadsheets every day.',publication:publication('2026-11-09T09:00:00Z'),url:'https://example.org/'};
  assert.ok(qualify({...common,jobType:'contract',buyerProject:true}).categories.includes('business'));
  assert.equal(qualify(common),null);
});

test('buyer marketplace excludes incidental website references, SEO-led tasks and sales partnerships',()=>{
  const base={source:'freelancer',buyerProject:true,jobType:'contract',url:'https://example.org',publication:publication(null)};
  const rows=[
    ['International Book SEO Article Publishing','I need to publish SEO articles on an author website.'],
    ['Technical SEO Audit & Fixes for Salla E-commerce Store (Arabic Website)','Use CRM reports to audit web application performance.'],
    ['Looking for students who have study material','Upload it to an education marketplace website.'],
    ['Global B2B Sales Partners Wanted','We are looking for someone with lead generation skills.'],
  ];
  for(const [title,text] of rows)assert.equal(qualify({...base,title,text}),null,title);
  assert.ok(qualify({...base,title:'Build a website for my accounting practice',text:'I need a mobile-friendly website.'}).categories.includes('website'));
  assert.ok(qualify({...base,title:'SEO audit',text:'We also need someone to build a new website for a separate business.'}).categories.includes('website'));
});

test('edge-safe HTTP rejects redirects without forwarding provider credentials',async()=>{
  let calls=0;
  const FETCH=async(url,options)=>{
    assert.equal(url,'https://api.example.org/start');
    assert.equal(options.redirect,'manual');
    calls++;
    return new Response(null,{status:302,headers:{Location:'https://unrelated.example.org/'}});
  };
  await assert.rejects(remote({FETCH},'https://api.example.org/start',{headers:{Authorization:'Bearer test'}}),/HTTP 302/);
  assert.equal(calls,1);
});

test('out-of-scope security audits and AI labeling remain separate from implementation',()=>{
  const base={source:'freelancer',buyerProject:true,jobType:'contract',url:'https://example.org',publication:publication(null)};
  assert.equal(qualify({...base,title:'Black-Box SaaS Pen Test',text:'Assess the web application for weaknesses.'}),null);
  assert.equal(qualify({...base,title:'Shape the Future of AI — Finnish Talent Hub',text:'Join our team to support AI agents. We seek language specialists for project-based AI evaluation and data-labeling work.'}),null);
  assert.ok(qualify({...base,title:'Build an annotation platform',text:'We need someone to build a data annotation platform and custom software.'}).categories.includes('software'));
});

test('generic talent pools and content writing are outside the agency scope',()=>{
  const base={source:'jobicy',hiringBoard:true,jobType:'contract',url:'https://example.org',publication:publication(null)};
  assert.equal(qualify({...base,title:'Shape the Future of AI — Finnish Talent Hub',text:'We build AI agents for businesses. Learn about our global opportunities.'}),null);
  assert.equal(qualify({...base,title:'Freelance Copywriter, Pregnancy & Baby',text:'Write copy for our website and SaaS dashboard.'}),null);
});
