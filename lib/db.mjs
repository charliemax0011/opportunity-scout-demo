import {defaultSettings} from './domain.mjs';
export const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
export const all=async(db,sql,...args)=>(await stmt(db,sql,...args).all()).results;
export const get=(db,sql,...args)=>stmt(db,sql,...args).first();
export const run=(db,sql,...args)=>stmt(db,sql,...args).run();
export const json=JSON.stringify;
export const id=()=>crypto.randomUUID();
export async function user(db,owner) {
  await run(db,'INSERT OR IGNORE INTO users(id,created_at) VALUES(?,?)',owner,Date.now());
  const row=await get(db,'SELECT preferences FROM users WHERE id=?',owner);
  return {...defaultSettings,...JSON.parse(row.preferences)};
}
export const event=(db,owner,kind,entity,data)=>stmt(db,'INSERT INTO events VALUES(?,?,?,?,?,?)',id(),owner,kind,entity,json(data),Date.now());
export function opportunity(row) {
  if (!row) return null;
  return {...row,data:JSON.parse(row.data),analysis:JSON.parse(row.analysis),scoring:JSON.parse(row.scoring),tags:JSON.parse(row.tags),saved:Boolean(row.saved),employment:Boolean(row.employment)};
}
export async function scan(db,owner,scanId) {
  const row=await get(db,'SELECT * FROM scans WHERE id=? AND owner=?',scanId,owner);
  if (!row) return null;
  const sources=await all(db,'SELECT * FROM scan_sources WHERE scan_id=? ORDER BY source',scanId);
  const telemetry=await all(db,"SELECT data FROM events WHERE owner=? AND entity=? AND kind='source.scan'",owner,scanId);
  const bySource=Object.fromEntries(telemetry.map(row=>{const data=JSON.parse(row.data);return [data.source,data];}));
  const result=await get(db,'SELECT COUNT(*) count, COALESCE(SUM(first_discovery),0) new, COALESCE(SUM(1-verified),0) unverified FROM scan_results WHERE scan_id=?',scanId);
  return {...row,options:JSON.parse(row.options),sources:sources.map(s=>({...s,telemetry:bySource[s.source]||null})),result};
}
