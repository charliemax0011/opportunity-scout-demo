import {dateMatches, fingerprint, locationEligibility, qualify, score} from './domain.mjs';
import {adapters} from './sources.mjs';
import {all,event,get,id,json,run,stmt} from './db.mjs';
const queueStates="('queued','running')";
const active=db=>all(db,'SELECT id,owner FROM scans WHERE state IN '+queueStates+' ORDER BY created_at LIMIT 10');
export async function createScan(db,owner,options) {
  const scanId=id();
  const now=Date.now();
  try {
    await db.batch([
      stmt(db,'INSERT INTO scans(id,owner,options,created_at) VALUES(?,?,?,?)',scanId,owner,json(options),now),
      ...options.sources.map(source=>stmt(db,'INSERT INTO scan_sources(scan_id,source) VALUES(?,?)',scanId,source)),
      event(db,owner,'scan.queued',scanId,{sources:options.sources,window:options.window}),
    ]);
  } catch (error) {
    const existing=await get(db,'SELECT id FROM scans WHERE owner=? AND state IN '+queueStates,owner);
    if (existing) return {id:existing.id,existing:true};
    throw error;
  }
  return {id:scanId,existing:false};
}
export async function cancelScan(db,owner,scanId) {
  await db.batch([
    stmt(db,"UPDATE scans SET cancelled=1,state='cancelled',finished_at=? WHERE id=? AND owner=? AND state IN "+queueStates,Date.now(),scanId,owner),
    stmt(db,"UPDATE scan_sources SET state='cancelled',lease_until=NULL,ended_at=? WHERE scan_id=? AND state IN "+queueStates+" AND EXISTS(SELECT 1 FROM scans WHERE id=? AND owner=? AND cancelled=1)",Date.now(),scanId,scanId,owner),
  ]);
}
async function finish(db,owner,scanId) {
  const rows=await all(db,'SELECT state FROM scan_sources WHERE scan_id=?',scanId);
  if (rows.some(x=>x.state==='queued'||x.state==='running')) return;
  const success=rows.some(x=>['complete','partial'].includes(x.state));
  const state=rows.every(x=>x.state==='complete')?'complete':success?'partial':'failed';
  // A guarded event and state change share a transaction. A cancelled scan retains its state.
  await db.batch([
    stmt(db,'INSERT INTO events(id,owner,kind,entity,data,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM scans WHERE id=? AND state IN '+queueStates+')',id(),owner,'scan.'+state,scanId,json({state}),Date.now(),scanId),
    stmt(db,'UPDATE scans SET state=?,finished_at=? WHERE id=? AND state IN '+queueStates,state,Date.now(),scanId),
  ]);
}
export async function pump(env) {
  const rows=await active(env.DB);
  await Promise.allSettled(rows.map(row=>processScan(env,row.owner,row.id)));
}
const workingScans=new Set();
export async function processScan(env,owner,scanId) {
  if(workingScans.has(scanId))return;
  workingScans.add(scanId);
  try{await processScanWindow(env,owner,scanId);}finally{workingScans.delete(scanId);}
}
async function processScanWindow(env,owner,scanId) {
  const db=env.DB;
  const scan=await get(db,'SELECT * FROM scans WHERE owner=? AND id=? AND state IN '+queueStates,owner,scanId);
  if (!scan) return;
  const now=Date.now();
  await run(db,"UPDATE scans SET state='running',started_at=COALESCE(started_at,?) WHERE id=? AND state IN "+queueStates,now,scanId);
  await run(db,"UPDATE scan_sources SET state='failed',message='The worker lease expired twice.',ended_at=? WHERE scan_id=? AND state='running' AND lease_until<=? AND attempt>=2",now,scanId,now);
  const rows=await all(db,"SELECT source FROM scan_sources WHERE scan_id=? AND (state='queued' OR (state='running' AND lease_until<=? AND attempt<2))",scanId,now);
  const options=JSON.parse(scan.options);
  const concurrency=3;
  for(let i=0;i<rows.length;i+=concurrency){
    if(i>0&&!env.SCHEDULER_ACTIVE&&Date.now()-now>10_000)break;
    await Promise.allSettled(rows.slice(i,i+concurrency).map(row=>processSource(env,owner,scanId,row.source,options)));
  }
  await finish(db,owner,scanId);
}
async function processSource(env,owner,scanId,source,options) {
  const db=env.DB, now=Date.now();
  const lease=now+55_000;
  const claim=await run(db,"UPDATE scan_sources SET state='running',attempt=attempt+1,started_at=?,lease_until=?,message=NULL WHERE scan_id=? AND source=? AND (state='queued' OR (state='running' AND lease_until<=? AND attempt<2)) AND EXISTS(SELECT 1 FROM scans WHERE id=? AND cancelled=0 AND state='running')",now,lease,scanId,source,now,scanId);
  if (!claim.meta.changes) return;
  const telemetry={requests:0,rateRemaining:null,earliest:null,latest:null,feedUpdated:null,dated:0,unknownDates:0,costUsd:0,outcomes:{},samples:[]};
  const preview=(post,outcome,priority,location=post.location)=>{
    telemetry.outcomes[outcome]=(telemetry.outcomes[outcome]||0)+1;
    const entry={title:post.title,url:post.url,date:post.publication.raw,location,outcome,priority};
    const samples=telemetry.samples;
    if (samples.length<16) samples.push(entry);
    else if (samples.at(-1).priority<priority) samples[samples.length-1]=entry;
    samples.sort((a,b)=>b.priority-a.priority);
  };
  const sourceEnv=Object.assign(Object.create(env),{SCOUT_TELEMETRY:telemetry});
  const counters={raw:0,duplicates:0,outside:0,rejected:0,qualified:0,unverified:0};
  try {
    let collection;
    try {collection=await adapters[source](sourceEnv,options);}
    catch(error) {
      if (!error.retryable||Date.now()-now>5500) throw error;
      await run(db,'UPDATE scan_sources SET message=? WHERE scan_id=? AND source=? AND lease_until=?','Retrying after '+error.message,scanId,source,lease);
      collection=await adapters[source](sourceEnv,options);
    }
    const {posts,warnings}=collection;
    counters.raw=posts.length;
    const timestamps=posts.map(p=>p.publication.ms).filter(ms=>Number.isFinite(ms)&&ms<=now);
    telemetry.dated=timestamps.length;
    telemetry.unknownDates=posts.length-timestamps.length;
    telemetry.earliest=timestamps.length?Math.min(...timestamps):null;
    telemetry.latest=timestamps.length?Math.max(...timestamps):null;
    telemetry.feedUpdated=collection.updated||null;
    await run(db,'UPDATE scan_sources SET raw_count=?,message=? WHERE scan_id=? AND source=? AND lease_until=?',
      counters.raw,'Verifying dates and qualifying candidates',scanId,source,lease);
    const candidates=[], seen=new Set();
    for (const post of posts) {
      if (seen.has(post.externalId)) {counters.duplicates++;preview(post,'Duplicate in source results',0);continue;}
      seen.add(post.externalId);
      const match=post.publication.ms>now?false:dateMatches(post.publication,options.window);
      if (match===false) {counters.outside++;preview(post,'Outside original posting window',1);continue;}
      const analysis=qualify(post);
      const reason=analysis?rejectionReason(post,analysis,options):'No qualifying service request';
      if (reason) {
        counters.rejected++;
        preview(post,reason,analysis?3:2,analysis?.location??post.location);
        continue;
      }
      candidates.push({post,analysis,verified:match===true,scoring:score(post,analysis,options.window,options.weights)});
    }
    candidates.sort((a,b)=>b.scoring.total-a.scoring.total||(b.post.publication.ms||0)-(a.post.publication.ms||0));
    for (const item of candidates) {
      const saved=await persist(db,owner,scanId,item,source,lease,options.window);
      if (saved.cancelled) break;
      if (saved.outside) {counters.outside++;preview(item.post,'Earlier original date on record',1);continue;}
      if (saved.duplicate) counters.duplicates++;
      if (item.verified) counters.qualified++;
      else counters.unverified++;
      preview(item.post,item.verified?'Matched · original date verified':'Matched · publication date unverified',4,item.analysis.location);
    }
    await conclude(db,owner,scanId,source,lease,warnings.length?'partial':'complete',counters,warnings.length?[...new Set(warnings)].join(' · '):null,telemetry);
  } catch (error) {
    await conclude(db,owner,scanId,source,lease,'failed',counters,String(error?.message||'Unexpected collection error').slice(0,300),telemetry);
  }
}
function rejectionReason(post,analysis,options) {
  if (analysis.employment && !options.includeEmployment) return 'Permanent employment excluded';
  if (options.categories.length && !analysis.categories.some(c=>options.categories.includes(c))) return 'Outside selected services';
  const eligibility=locationEligibility(analysis.location,options.location);
  if (eligibility==='restricted') return 'Outside selected location';
  if (eligibility==='unknown' && !options.includeUnknownLocation) return 'Location eligibility unclear';
  if (options.types.length && !options.types.includes(analysis.type)) return 'Outside selected opportunity types';
  if (options.minScore && score(post,analysis,options.window,options.weights).total<options.minScore) return 'Below minimum score';
  if (options.contact && !analysis.contact.length) return 'Public contact unavailable';
  if (options.urgent && !analysis.urgentEvidence) return 'No explicit urgency';
  if (options.currency && analysis.budget?.currency!==options.currency) return 'Budget currency mismatch';
  if (options.unit && analysis.budget?.unit!==options.unit) return 'Budget unit mismatch';
  if (options.budget && (analysis.budget?.max??-1)<options.budget) return 'Budget below minimum or missing';
  const text=(post.title+' '+post.text).toLowerCase();
  if (options.keyword && !text.includes(options.keyword.toLowerCase())) return 'Required keyword missing';
  if (options.exclude.some(term=>text.includes(term.toLowerCase()))) return 'Excluded keyword';
  return null;
}
async function conclude(db,owner,scanId,source,lease,state,c,message,telemetry) {
  const at=Date.now();
  await db.batch([
    stmt(db,`INSERT INTO events(id,owner,kind,entity,data,created_at) SELECT ?,?,'source.scan',?,?,?
      WHERE EXISTS(SELECT 1 FROM scan_sources WHERE scan_id=? AND source=? AND lease_until=? AND state='running')`,
      id(),owner,scanId,json({source,...telemetry}),at,scanId,source,lease),
    stmt(db,'UPDATE scan_sources SET state=?,lease_until=NULL,ended_at=?,raw_count=?,duplicate_count=?,outside_count=?,rejected_count=?,qualified_count=?,unverified_count=?,message=? WHERE scan_id=? AND source=? AND lease_until=?',
      state,at,c.raw,c.duplicates,c.outside,c.rejected,c.qualified,c.unverified,message,scanId,source,lease),
  ]);
}
async function persist(db,owner,scanId,{post,analysis,verified,scoring},source,lease,window) {
  const now=Date.now();
  const fingerprintId=await fingerprint(post);
  const reference=await get(db,'SELECT opportunity_id FROM source_references WHERE owner=? AND source=? AND external_id=?',owner,post.source,post.externalId);
  const opportunityId=reference?.opportunity_id || fingerprintId;
  const evidence={...post,text:post.text.slice(0,900),evidenceUrl:post.url};
  const guard='EXISTS(SELECT 1 FROM scan_sources WHERE scan_id=? AND source=? AND lease_until=? AND state=\'running\')';
  const parts=[scanId,source,lease];
  const p=post.publication;
  const original=await get(db,'SELECT posted_at,data FROM opportunities WHERE owner=? AND id=?',owner,opportunityId);
  if (original?.posted_at!=null && (original.posted_at<window.from || original.posted_at>=window.until)) {
    await run(db,`INSERT INTO source_references(owner,source,external_id,opportunity_id,url,raw,first_seen,last_seen)
      SELECT ?,?,?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(owner,source,external_id) DO UPDATE SET raw=excluded.raw,last_seen=excluded.last_seen`,
      owner,post.source,post.externalId,opportunityId,post.url,json(evidence),now,now,...parts);
    return {outside:true};
  }
  const statements=[
    stmt(db,`INSERT INTO opportunities(owner,id,title,company,posted_at,post_day,precision,last_updated,discovered_at,checked_at,score,employment,data,analysis,scoring)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(owner,id) DO NOTHING`,
      owner,opportunityId,post.title,post.company,p.ms,p.precision==='day'?p.raw:null,p.precision,post.updated?.ms??null,now,now,scoring.total,Number(analysis.employment),json(evidence),json(analysis),json(scoring),...parts),
    stmt(db,`INSERT INTO scan_results(owner,scan_id,opportunity_id,verified,first_discovery,score)
      SELECT owner,?,id,?,(discovered_at=?),? FROM opportunities WHERE owner=? AND id=? AND ${guard}
      ON CONFLICT(scan_id,opportunity_id) DO UPDATE SET verified=MAX(verified,excluded.verified),score=MAX(scan_results.score,excluded.score)`,
      scanId,Number(verified),now,scoring.total,owner,opportunityId,...parts),
    stmt(db,`INSERT INTO source_references(owner,source,external_id,opportunity_id,url,raw,first_seen,last_seen)
      SELECT ?,?,?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(owner,source,external_id) DO UPDATE SET raw=excluded.raw,last_seen=excluded.last_seen`,
      owner,post.source,post.externalId,opportunityId,post.url,json(evidence),now,now,...parts),
    stmt(db,`UPDATE opportunities SET checked_at=?,posted_at=COALESCE(posted_at,?),last_updated=NULLIF(MAX(COALESCE(last_updated,0),COALESCE(?,0)),0),
      score=?, analysis=?,scoring=?,data=CASE WHEN (posted_at IS NULL AND ? IS NOT NULL) OR json_extract(data,'$.url')=? THEN ? ELSE data END,
      precision=CASE WHEN posted_at IS NULL AND ? IS NOT NULL THEN 'instant' ELSE precision END
      WHERE owner=? AND id=? AND ${guard}`,
      now,p.ms,post.updated?.ms??null,scoring.total,json(analysis),json(scoring),p.ms,post.url,json({...evidence,publication:original?.posted_at!=null?JSON.parse(original.data).publication:p}),p.ms,owner,opportunityId,...parts),
  ];
  const result=await db.batch(statements);
  return {duplicate:!result[0].meta.changes,cancelled:!result[1].meta.changes};
}
