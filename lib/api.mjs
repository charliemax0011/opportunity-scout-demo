import {dateWindow,defaultSettings,locationEligibility,safeUrl,services,stages,types,weights} from './domain.mjs';
import {adapters,sourceInfo,unsupported} from './sources.mjs';
import {apifyReady,boardSlugs,boardSources,configured,fastSources} from './connectors.mjs';
import {firecrawlEvidence,firecrawlReady,importResearch,researchPacket} from './research.mjs';
import {all,event,get,id,json,opportunity,run,scan,stmt,user} from './db.mjs';
import {cancelScan,createScan,processScan,pump} from './scans.mjs';

const headers={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'};
export const response=(body,status=200,more={})=>new Response(json(body),{status,headers:{...headers,...more}});
const bad=(message,status=400)=>Object.assign(new Error(message),{status});
export async function readBody(req) {
  if (!req.headers.get('content-type')?.includes('application/json')) throw bad('Use application/json.',415);
  const reader=req.body?.getReader();
  const parts=[];
  let size=0;
  try {
    if (!reader) throw bad('Expected a JSON object.');
    for (;;) {
      const next=await reader.read();
      if (next.done) break;
      size+=next.value.byteLength;
      if (size>96_000) throw bad('Request too large.',413);
      parts.push(next.value);
    }
    return await new Blob(parts).text();
  } catch(error) {
    if (error.status) throw error;
    throw bad('Invalid JSON request.');
  } finally {await reader?.cancel().catch(()=>{});}
}
export function decodeBody(text) {
  try {
    const data=JSON.parse(text);
    if (!data || typeof data!=='object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {throw bad('Expected a JSON object.');}
}
const body=async req=>decodeBody(await readBody(req));
const str=(value,max=140)=>typeof value==='string'?value.trim().slice(0,max):'';
const bounded=(value,min,max,fallback)=>Number.isInteger(value)&&value>=min&&value<=max?value:fallback;
const list=(arr,allowed)=>Array.isArray(arr)?[...new Set(arr.filter(x=>typeof x==='string'&&allowed.includes(x)))]:[];
const texts=(arr,count,length)=>Array.isArray(arr)?[...new Set(arr.map(x=>str(x,length)).filter(Boolean))].slice(0,count):[];
export function scanOptions(input,prefs,env) {
  let window;
  try {window=dateWindow({...input,timezone:input.timezone||prefs.timezone});}
  catch(error){throw bad(error instanceof RangeError?'Enter a valid IANA timezone.':error.message);}
  const mode=['quick','comprehensive','targeted'].includes(input.mode)?input.mode:'targeted';
  const selected=list(mode==='comprehensive'?prefs.sources:input.sources??prefs.sources,Object.keys(sourceInfo)).filter(x=>prefs.sources.includes(x));
  const applicable=mode==='quick'?selected.filter(x=>fastSources.includes(x)):selected;
  const sources=applicable.filter(x=>configured(x,prefs,env));
  const unconfigured=applicable.filter(x=>!configured(x,prefs,env));
  if (!sources.length) throw bad('Enable and select at least one configured source.');
  return {window,sources,mode,unconfigured,boards:prefs.boards||{},categories:list(input.categories??prefs.services,Object.keys(services)),location:str(input.location??prefs.location),
    types:list(input.types,types),includeEmployment:input.includeEmployment===true,includeUnknownLocation:input.includeUnknownLocation!==false,
    keyword:str(input.keyword),exclude:texts(input.exclude,12,60),
    minScore:bounded(input.minScore,0,100,0),currency:str(input.currency,4),unit:str(input.unit,16),budget:bounded(input.budget,0,100000000,0),
    contact:input.contact===true,urgent:input.urgent===true,limit:bounded(input.limit,1,100,prefs.limit),weights:prefs.weights};
}
function updatePrefs(input,prefs) {
  const next={...prefs};
  if ('timezone' in input) {
    try {next.timezone=dateWindow({timezone:str(input.timezone,100)}).timezone;} catch {throw bad('Enter a valid IANA timezone.');}
  }
  if ('limit' in input) next.limit=bounded(input.limit,1,100,prefs.limit);
  if ('sources' in input) next.sources=list(input.sources,Object.keys(sourceInfo));
  if ('boards' in input) {
    if (!input.boards||typeof input.boards!=='object'||Array.isArray(input.boards)) throw bad('Provide employer board slugs by source.');
    next.boards=Object.fromEntries(boardSources.map(source=>[source,boardSlugs(input.boards[source],source)]));
  }
  if ('services' in input) next.services=list(input.services,Object.keys(services));
  if ('location' in input) next.location=str(input.location);
  if ('weights' in input) {
    if (!input.weights||Object.keys(weights).some(k=>!Number.isInteger(input.weights[k])||input.weights[k]<0||input.weights[k]>100)||
      !Object.keys(weights).some(k=>input.weights[k]>0)) throw bad('Enter valid scoring weights.');
    next.weights=Object.fromEntries(Object.keys(weights).map(k=>[k,input.weights[k]]));
  }
  if ('schedule' in input) {
    const times=texts(input.schedule?.times,6,5).filter(x=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x)).sort();
    if (input.schedule?.enabled===true && !times.length) throw bad('Enter at least one valid scan time.');
    next.schedule={enabled:input.schedule?.enabled===true,times};
  }
  return next;
}
function secureEqual(a,b) {
  if (!a||!b||a.length!==b.length) return false;
  let mismatch=0;
  for (let i=0;i<a.length;i++) mismatch|=a.charCodeAt(i)^b.charCodeAt(i);
  return mismatch===0;
}
export function ownerOf(req,env) {
  const authorization=req.headers.get('authorization');
  if (env.AGENT_TOKEN && secureEqual(authorization,'Bearer '+env.AGENT_TOKEN)) return env.AGENT_OWNER_ID||null;
  if (env.LOCAL_OWNER) return env.LOCAL_OWNER;
  return req.headers.get('oai-authenticated-user-id');
}
export async function loadResults(db,owner,query) {
  const params=[owner], where=['o.owner=?'];
  const scanId=query.get('scan');
  let scanRecord=null;
  if (scanId) {
    scanRecord=await scan(db,owner,scanId);
    if (!scanRecord) throw bad('Scan not found.',404);
    where.push('r.scan_id=?');
    params.push(scanId);
  }
  const dateMode=query.get('dateMode')||'verified';
  const showEmployment=query.get('employment')==='1';
  const includeSaved=query.get('saved')==='1';
  if (dateMode==='unverified') {
    where.push(scanId?'(r.verified=0 OR (o.posted_at IS NULL AND o.precision<>\'day\'))':'o.posted_at IS NULL');
  } else if (scanRecord) {
    where.push("r.verified=1 AND ((o.posted_at>=? AND o.posted_at<?) OR (o.posted_at IS NULL AND o.precision='day'))");
    params.push(scanRecord.options.window.from,scanRecord.options.window.until);
  } else if (!includeSaved && !query.has('stage') && dateMode!=='all') {
    let window;
    try {window=dateWindow({preset:query.get('preset')||'today',start:query.get('start'),end:query.get('end'),timezone:query.get('timezone')||'Africa/Lagos'});}
    catch(error){throw bad(error.message);}
    where.push('o.posted_at>=? AND o.posted_at<?');params.push(window.from,window.until);
  }
  where.push('o.employment=?');params.push(Number(showEmployment));
  if (includeSaved) where.push('o.saved=1');
  if (scanId && query.get('new')==='1') where.push('r.first_discovery=1');
  const stage=str(query.get('stage'),30);
  if (stages.includes(stage)) {where.push('o.stage=?');params.push(stage);}
  const keyword=str(query.get('q'));
  if (keyword) {where.push("instr(lower(o.title||' '||coalesce(o.company,'')||' '||o.data),lower(?))>0");params.push(keyword);}
  const categories=list(query.getAll('category'),Object.keys(services));
  if (categories.length) {where.push("EXISTS(SELECT 1 FROM json_each(o.analysis,'$.categories') WHERE value IN ("+categories.map(()=>'?').join(',')+'))');params.push(...categories);}
  const sourceList=list(query.getAll('source'),Object.keys(sourceInfo));
  if (sourceList.length) {where.push('EXISTS(SELECT 1 FROM source_references s WHERE s.owner=o.owner AND s.opportunity_id=o.id AND s.source IN ('+sourceList.map(()=>'?').join(',')+'))');params.push(...sourceList);}
  const typeList=list(query.getAll('type'),types);
  if (typeList.length) {where.push("json_extract(o.analysis,'$.type') IN ("+typeList.map(()=>'?').join(',')+')');params.push(...typeList);}
  const filters=[['currency',"json_extract(o.analysis,'$.budget.currency')=?"],['unit',"json_extract(o.analysis,'$.budget.unit')=?"]];
  for (const [key,sql] of filters) {
    const value=str(query.get(key));
    if (value) {where.push(sql);params.push(value);}
  }
  for (const [key,column,max] of [['score','o.score',100],['budget',"json_extract(o.analysis,'$.budget.max')",100000000]]) {
    const n=bounded(Number(query.get(key)),0,max,0);
    if(n){where.push(column+'>=?');params.push(n);}
  }
  if(query.get('contact')==='1') where.push("json_array_length(o.analysis,'$.contact')>0");
  if(query.get('urgent')==='1') where.push("json_extract(o.analysis,'$.urgentEvidence') IS NOT NULL");
  for (const word of texts(query.getAll('exclude'),12,60)) {
    where.push("instr(lower(o.title||' '||o.data),lower(?))=0");params.push(word);
  }
  const sort=query.get('sort')==='score'?'o.score DESC,o.posted_at DESC':'o.posted_at DESC,o.score DESC';
  const limit=scanRecord?.options.limit??100;
  const location=scanRecord?.options.location??str(query.get('location'));
  const includeUnknown=scanRecord?.options.includeUnknownLocation??query.get('unknownLocation')!=='0';
  const sql='SELECT o.* FROM opportunities o '+(scanId?'JOIN scan_results r ON r.owner=o.owner AND r.opportunity_id=o.id ':'')+
    'WHERE '+where.join(' AND ')+' ORDER BY '+sort+',o.id LIMIT ? OFFSET ?';
  const pageSize=scanId||!location?limit:100;
  const results=[];
  for(let offset=0;results.length<limit;offset+=pageSize){
    const rows=await all(db,sql,...params,pageSize,offset);
    for(const row of rows){
      const record=opportunity(row);
      const eligibility=locationEligibility(record.analysis.location,location);
      if (!scanId && (eligibility==='restricted'||(!includeUnknown&&eligibility==='unknown'))) continue;
      results.push({...record,locationReview:eligibility==='unknown'});
      if (results.length===limit) break;
    }
    if (scanId||rows.length<pageSize) break;
  }
  return results;
}
async function details(db,owner,opportunityId) {
  const record=opportunity(await get(db,'SELECT * FROM opportunities WHERE owner=? AND id=?',owner,opportunityId));
  if (!record) throw bad('Opportunity not found.',404);
  const [references,notes,activity]=await Promise.all([
    all(db,'SELECT source,url,first_seen,last_seen,raw FROM source_references WHERE owner=? AND opportunity_id=? ORDER BY first_seen',owner,opportunityId),
    all(db,'SELECT id,body,created_at FROM notes WHERE owner=? AND opportunity_id=? ORDER BY created_at DESC LIMIT 100',owner,opportunityId),
    all(db,'SELECT kind,data,created_at FROM events WHERE owner=? AND entity=? ORDER BY created_at DESC LIMIT 100',owner,opportunityId),
  ]);
  return {...record,references:references.map(x=>({...x,raw:JSON.parse(x.raw)})),notes,activity:activity.map(x=>({...x,data:JSON.parse(x.data)})),
    outreach:'Hi'+(record.company?' '+record.company+' team':'')+', I saw your request for '+services[record.analysis.categories[0]]+'. I can help scope the work and suggest an implementation. Are you open to discussing the deliverables and timeline?'+ '\n\n'+record.data.url};
}
async function sourceHealth(env,owner,prefs) {
  const db=env.DB;
  const [scans,checks]=await Promise.all([
    all(db,`SELECT s.source,MAX(s.started_at) attempted,
      MAX(CASE WHEN s.state IN ('complete','partial') THEN s.ended_at END) succeeded,
      AVG(CASE WHEN s.ended_at IS NOT NULL THEN s.ended_at-s.started_at END) averageMs,
      COUNT(*) scans,SUM(s.state='failed') failures,SUM(s.raw_count) raw,SUM(s.duplicate_count) duplicates,SUM(s.qualified_count) qualified
      FROM scan_sources s JOIN scans x ON x.id=s.scan_id WHERE x.owner=? GROUP BY s.source`,owner),
    all(db,`SELECT source,data,created_at FROM (
      SELECT entity source,data,created_at,ROW_NUMBER() OVER (PARTITION BY entity ORDER BY created_at DESC,id DESC) rank
      FROM events WHERE owner=? AND kind='source.test'
    ) WHERE rank=1`,owner),
  ]);
  const out={};
  for(const key of Object.keys(sourceInfo)){
    const scan=scans.find(x=>x.source===key), check=checks.find(x=>x.source===key);
    const latest=scan?await get(db,`SELECT s.state,s.message,s.started_at,s.ended_at FROM scan_sources s JOIN scans x ON x.id=s.scan_id
      WHERE x.owner=? AND s.source=? ORDER BY COALESCE(s.started_at,x.created_at) DESC LIMIT 1`,owner,key):null;
    const test=check?{...JSON.parse(check.data),at:check.created_at}:null;
    const good=Math.max(scan?.succeeded||0,test?.status==='working'?test.at:0)||null;
    const newerTest=test&&test.at>=(latest?.started_at||0);
    const status=!configured(key,prefs,env)?'Requires configuration':
      newerTest&&test.status==='failed'||!newerTest&&latest?.state==='failed'?'Temporarily unavailable':
      good?'Connected and working':key==='apify'?'Configured · test pending':'Available without credentials';
    out[key]={...(scan||{}),status,succeeded:good,attempted:Math.max(scan?.attempted||0,test?.at||0)||null,
      error:newerTest?test.error:latest?.message||null,test};
  }
  return out;
}
async function testSource(env,owner,source,prefs) {
  if(!Object.hasOwn(adapters,source))throw bad('Unknown source.',404);
  if(!configured(source,prefs,env))throw bad(source==='apify'?'Set an Apify token, dataset or task ID, and approved listing hosts in the server environment.':'Configure an employer board slug first.',409);
  const now=Date.now(), lock='source-test:'+owner+':'+source+':'+Math.floor(now/60000);
  const claim=await run(env.DB,"INSERT OR IGNORE INTO events VALUES(?,?,'source.test_requested',?,'{}',?)",lock,owner,source,now);
  if(!claim.meta.changes)throw bad('Wait one minute before retesting this source.',429);
  const telemetry={requests:0,rateRemaining:null};
  let result;
  try {
    const options={...scanOptions({preset:'last7',sources:[source]}, {...prefs,sources:[source]},env),mode:'quick'};
    const {posts,warnings}=await adapters[source]({...env,SCOUT_TELEMETRY:telemetry},options);
    result={status:'working',retrieved:posts.length,error:warnings.join(' · ').slice(0,300)||null};
  } catch(error){result={status:'failed',retrieved:0,error:String(error?.message||'Connection failed.').slice(0,300)};}
  await env.DB.batch([event(env.DB,owner,'source.test',source,{...result,...telemetry,durationMs:Date.now()-now})]);
  return result;
}
async function metrics(db,owner,prefs) {
  const w=dateWindow({timezone:prefs.timezone});
  const [summary,pipeline,coverage,recent,priority,active,category,sourcePerformance]=await Promise.all([
    get(db,`SELECT COUNT(*) qualified, COALESCE(SUM(posted_at>=? AND posted_at<?),0) today,
      COALESCE(SUM(discovered_at>=? AND discovered_at<?),0) discoveredToday, COALESCE(SUM(score>=75),0) priority,
      COALESCE(SUM(saved),0) saved, COALESCE(SUM(stage='Contacted'),0) contacted, COALESCE(SUM(stage='Won'),0) won
      FROM opportunities WHERE owner=? AND employment=0 AND posted_at IS NOT NULL`,w.from,w.until,w.from,w.until,owner),
    all(db,'SELECT stage,COUNT(*) count FROM opportunities WHERE owner=? AND employment=0 GROUP BY stage',owner),
    get(db,`SELECT COALESCE(SUM(s.duplicate_count),0) duplicates,COALESCE(SUM(s.state='complete'),0) successful,
      COALESCE(SUM(s.state='failed'),0) failed,COALESCE(SUM(s.state='partial'),0) partial FROM scan_sources s JOIN scans x ON s.scan_id=x.id WHERE x.owner=?`,owner),
    all(db,`SELECT id,state,created_at,finished_at,options,
      (SELECT COALESCE(SUM(raw_count),0) FROM scan_sources WHERE scan_id=scans.id) raw,
      (SELECT COUNT(*) FROM scan_results WHERE scan_id=scans.id AND verified=1) verified
      FROM scans WHERE owner=? ORDER BY created_at DESC LIMIT 60`,owner),
    all(db,'SELECT * FROM opportunities WHERE owner=? AND employment=0 AND posted_at IS NOT NULL AND score>=75 AND stage<>\'Archived\' ORDER BY posted_at DESC, score DESC LIMIT 5',owner),
    get(db,"SELECT id FROM scans WHERE owner=? AND state IN ('running','queued')",owner),
    all(db,"SELECT j.value AS category,COUNT(*) count FROM opportunities o, json_each(o.analysis,'$.categories') j WHERE o.owner=? AND o.employment=0 AND o.posted_at IS NOT NULL GROUP BY j.value ORDER BY count DESC",owner),
    all(db,"SELECT s.source,COUNT(*) runs,SUM(s.state='complete') completed,SUM(s.raw_count) raw,SUM(s.qualified_count) qualified FROM scan_sources s JOIN scans x ON s.scan_id=x.id WHERE x.owner=? GROUP BY s.source",owner),
  ]);
  return {summary,pipeline,coverage,category,sourcePerformance,recent:recent.map(x=>({...x,options:JSON.parse(x.options)})),priority:priority.map(opportunity),active:active?.id||null};
}
function csv(rows) {
  const encode=value=>{
    let s=String(value??'');
    if (/^[\s]*[=+@-]|^[\t\r\n]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  const cells=[['Title','Company','Source','Published UTC','Date precision','URL','Score','Status','Budget','Location'],
    ...rows.map(x=>[x.title,x.company,sourceInfo[x.data.source]?.name,x.posted_at?new Date(x.posted_at).toISOString():x.post_day,x.precision,x.data.url,x.score,x.stage,x.analysis.budget?.evidence,x.analysis.location])];
  return cells.map(row=>row.map(encode).join(',')).join('\r\n');
}
async function receiveWebhook(req,env) {
  if (!env.WEBHOOK_SECRET || !env.AGENT_OWNER_ID) throw bad('Webhook is not configured.',404);
  const raw=await readBody(req);
  const timestamp=req.headers.get('x-scout-timestamp')||'';
  const signature=req.headers.get('x-scout-signature')||'';
  if (!/^\d{10}$/.test(timestamp)||Math.abs(Date.now()/1000-Number(timestamp))>300||!/^sha256=[a-f0-9]{64}$/.test(signature)) throw bad('Invalid webhook signature or timestamp.',401);
  const bytes=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',bytes.encode(env.WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const digest=Uint8Array.from(signature.slice(7).match(/../g),hex=>parseInt(hex,16));
  if(!await crypto.subtle.verify('HMAC',key,digest,bytes.encode(timestamp+'.'+raw))) throw bad('Invalid webhook signature or timestamp.',401);
  const data=decodeBody(raw);
  const ref=str(data.handoffId,40),delivery=str(data.id,80),owner=env.AGENT_OWNER_ID;
  if (data.type!=='research.completed'||!/^[-a-f0-9]{36}$/.test(ref)||!/^[-a-zA-Z0-9_]{10,80}$/.test(delivery)) throw bad('Invalid research event.');
  const handoff=await get(env.DB,"SELECT entity,data FROM events WHERE id=? AND owner=? AND kind='handoff.approved'",ref,owner);
  if (!handoff||JSON.parse(handoff.data).task!=='company_research') throw bad('Approved company research handoff not found.',404);
  const allowed=['Company website','Company industry','Company location','Company size','Business email','Business phone','Professional profile'];
  const evidence=Array.isArray(data.evidence)?data.evidence.slice(0,12).flatMap(item=>{
    const field=str(item?.field,50),value=str(item?.value,250),url=safeUrl(item?.url);
    return allowed.includes(field)&&value&&url?[{field,value,url}]:[];
  }):[];
  if (!evidence.length) throw bad('Supply at least one sourced business claim.');
  const deliveryId='webhook:'+owner+':'+delivery;
  const result=await run(env.DB,"INSERT OR IGNORE INTO events VALUES(?,?,'research.completed',?,?,?)",deliveryId,owner,handoff.entity,json({handoffId:ref,evidence}),Date.now());
  return response({accepted:true,duplicate:!result.meta.changes},result.meta.changes?201:200);
}
export async function api(req,env,ctx) {
  const url=new URL(req.url), route=url.pathname;
  const db=env.DB;
  if (route==='/api/health' && req.method==='GET') return response({status:db?'ready':'database_unavailable',version:'2.1.0'},db?200:503);
  if (route==='/api/integration/webhook' && req.method==='POST' && db) {
    try {return await receiveWebhook(req,env);}
    catch(error){return response({error:error.status?error.message:'Webhook processing failed.'},error.status||500);}
  }
  const owner=ownerOf(req,env);
  if (!owner) return response({error:'Sign in to access this workspace.'},401);
  if (!db) return response({error:'Database binding is unavailable.'},503);
  if (req.method!=='GET' && ((req.headers.has('origin') && req.headers.get('origin')!==url.origin)||req.headers.get('sec-fetch-site')==='cross-site')) return response({error:'Cross-origin writes are blocked.'},403);
  try {
    const prefs=await user(db,owner);
    if (route==='/api/bootstrap' && req.method==='GET') return response({prefs,services,types,stages,sourceInfo,unsupported,integration:{nativeChatGPT:false,workPacket:true,siteMcp:!env.LOCAL_OWNER,qualification:'rules',firecrawl:firecrawlReady(env),apify:apifyReady(env)},sourceHealth:await sourceHealth(env,owner,prefs),metrics:await metrics(db,owner,prefs),
      presets:await all(db,'SELECT id,name,options FROM presets WHERE owner=? ORDER BY name',owner),scheduler:Boolean(env.SCHEDULER_ACTIVE)});
    if(route==='/api/research/packet' && req.method==='POST') return response(await researchPacket(db,owner,(await body(req)).ids));
    if(route==='/api/research/import' && req.method==='POST') {
      if(env.AGENT_TOKEN&&secureEqual(req.headers.get('authorization'),'Bearer '+env.AGENT_TOKEN))throw bad('Import research from the workspace UI or use the signed callback.',403);
      return response(await importResearch(db,owner,await body(req)),201);
    }
    const connection=route.match(/^\/api\/sources\/([a-z]+)\/test$/);
    if(connection && req.method==='POST') return response(await testSource(env,owner,connection[1],prefs));
    if (route==='/api/scans' && req.method==='POST') {
      const options=scanOptions(await body(req),prefs,env);
      const item=await createScan(db,owner,options);
      ctx.waitUntil(processScan(env,owner,item.id));
      return response(item,item.existing?200:202);
    }
    const scanPath=route.match(/^\/api\/scans\/([a-f0-9-]+)(?:\/(cancel|resume))?$/);
    if (scanPath) {
      const [,scanId,action]=scanPath;
      const item=await scan(db,owner,scanId);
      if(!item) throw bad('Scan not found.',404);
      if (!action && req.method==='GET') {
        if (['queued','running'].includes(item.state) && item.sources.some(s=>s.state==='queued'||(s.state==='running'&&s.lease_until<=Date.now()))) ctx.waitUntil(processScan(env,owner,scanId));
        return response(item);
      }
      if (action==='cancel' && req.method==='POST') {await cancelScan(db,owner,scanId);return response(await scan(db,owner,scanId));}
      if (action==='resume' && req.method==='POST') {ctx.waitUntil(processScan(env,owner,scanId));return response({id:scanId},202);}
    }
    if (route==='/api/opportunities' && req.method==='GET') return response(await loadResults(db,owner,url.searchParams));
    if (route==='/api/export' && req.method==='GET') {
      const rows=await loadResults(db,owner,url.searchParams);
      return url.searchParams.get('format')==='csv'?new Response(csv(rows),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="opportunity-scout.csv"','cache-control':'private, no-store'}}):
        response(rows,200,{'content-disposition':'attachment; filename="opportunity-scout.json"'});
    }
    const opp=route.match(/^\/api\/opportunities\/([a-f0-9]{64})(?:\/(notes|handoff|research))?$/);
    if (opp) {
      const [,oppId,action]=opp;
      if (!action && req.method==='GET') return response(await details(db,owner,oppId));
      if (req.method==='PATCH'||req.method==='POST') {
        const record=await details(db,owner,oppId);
        const data=await body(req);
        if(action==='research' && req.method==='POST') return response(await firecrawlEvidence(env,owner,oppId),201);
        if (!action && req.method==='PATCH') {
          const hasStage=stages.includes(data.stage);
          const hasSaved=typeof data.saved==='boolean';
          const tags=Array.isArray(data.tags)?json(texts(data.tags,15,30)):null;
          if (!hasStage&&!hasSaved&&tags===null) throw bad('Supply a valid stage, save state, or tags.');
          await db.batch([
            stmt(db,'UPDATE opportunities SET stage=COALESCE(?,stage),saved=COALESCE(?,saved),tags=COALESCE(?,tags) WHERE owner=? AND id=?',hasStage?data.stage:null,hasSaved?Number(data.saved):null,tags,owner,oppId),
            event(db,owner,'opportunity.updated',oppId,{...(hasStage&&{stage:data.stage}),...(hasSaved&&{saved:data.saved}),...(tags&&{tags:JSON.parse(tags)})}),
          ]);
        } else if (action==='notes' && req.method==='POST') {
          const note=str(data.body,3000);
          if (!note) throw bad('Enter a note.');
          await db.batch([stmt(db,'INSERT INTO notes VALUES(?,?,?,?,?)',id(),owner,oppId,note,Date.now()),event(db,owner,'opportunity.note_added',oppId,{})]);
        } else if (action==='handoff' && req.method==='POST') {
          const task=str(data.task,100), approved=data.approved===true;
          if(!['company_research','crm_review','proposal_draft','lead_review'].includes(task)) throw bad('Choose a supported task.');
          if (approved && secureEqual(req.headers.get('authorization'),'Bearer '+env.AGENT_TOKEN)) throw bad('Approval must come from the workspace UI.',403);
          const dataOut={schema:'opportunity-scout.handoff.v1',task,state:approved?'approved':'awaiting_approval',opportunityId:oppId,url:record.data.url};
          await db.batch([event(db,owner,'handoff.'+dataOut.state,oppId,dataOut)]);
          return response(dataOut,201);
        } else throw bad('Unsupported method.',405);
        return response(await details(db,owner,oppId));
      }
    }
    if (route==='/api/settings' && req.method==='PATCH') {
      const next=updatePrefs(await body(req),prefs);
      await run(db,'UPDATE users SET preferences=? WHERE id=?',json(next),owner);
      return response(next);
    }
    if (route==='/api/presets' && req.method==='POST') {
      const data=await body(req),name=str(data.name,70);
      if (!name) throw bad('Give the filter preset a name.');
      scanOptions(data.options||{},prefs,env);
      await run(db,'INSERT INTO presets VALUES(?,?,?,?) ON CONFLICT(owner,name) DO UPDATE SET options=excluded.options',id(),owner,name,json(data.options||{}));
      return response({name},201);
    }
    if (route==='/api/integration/events' && req.method==='GET') {
      const after=bounded(Number(url.searchParams.get('after')),0,Number.MAX_SAFE_INTEGER,0);
      return response((await all(db,'SELECT id,kind,entity,data,created_at FROM events WHERE owner=? AND created_at>=? ORDER BY created_at DESC,id LIMIT 100',owner,after)).map(x=>({...x,data:JSON.parse(x.data)})));
    }
    if (route==='/api/integration/tick' && req.method==='POST') {
      if (!env.AGENT_TOKEN || !secureEqual(req.headers.get('authorization'),'Bearer '+env.AGENT_TOKEN)) throw bad('Worker bearer authorization required.',403);
      const active=await all(db,"SELECT id FROM scans WHERE owner=? AND state IN ('queued','running')",owner);
      ctx.waitUntil(Promise.all(active.map(x=>processScan(env,owner,x.id))));
      return response({queued:active.length},202);
    }
    return response({error:'Endpoint not found.'},404);
  } catch(error) {
    if (!error.status) console.error('Request failed',route,error?.name,error?.message);
    return response({error:error.status?error.message:'Request failed. Check service logs and retry.'},error.status||500);
  }
}
export async function scheduled(env, now=Date.now()) {
  for (const record of await all(env.DB,'SELECT id,preferences FROM users WHERE json_extract(preferences,\'$.schedule.enabled\')=1 LIMIT 50')) {
    const prefs={...defaultSettings,...JSON.parse(record.preferences)};
    if (!prefs.sources.length) continue;
    const w=dateWindow({timezone:prefs.timezone},now);
    const time=new Intl.DateTimeFormat('en-GB',{timeZone:prefs.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
    if (!prefs.schedule.times.includes(time)) continue;
    const key=record.id+'|'+w.start+'|'+time;
    const once=await run(env.DB,"INSERT OR IGNORE INTO events VALUES(?,?,\'schedule.trigger\',?,?,?)",key,record.id,key,'{}',now);
    if (once.meta.changes) await createScan(env.DB,record.id,scanOptions({},prefs,env));
  }
  await pump(env);
}
