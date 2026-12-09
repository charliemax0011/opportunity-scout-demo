/* Public demonstration: all example records are fictional and stored locally. */
(()=>{
const meta=demoMetadata,key='opportunity-scout-public-demo-v1',now=Date.now();
const day=ms=>new Date(ms).toISOString().slice(0,10);
const templates=[
 ['Website redesign for a small retailer','Example Retail Co.','website','wwr',88,1200,'New'],
 ['Automate customer enquiries and follow-ups','Sample Services Ltd','automation','freelancer',92,850,'Qualified'],
 ['Build a customer management dashboard','Demo Business Group','crm','github',83,1500,'Reviewed'],
 ['Lead generation campaign setup','Example Home Services','leads','hn',76,600,'Contacted'],
 ['Develop an appointment booking application','Sample Clinic','webapp','freelancer',81,1000,'New'],
 ['Part-time software support contract','Example Software Studio','software','wwr',71,500,'New']
];
function sample(t,i){
 const [title,company,category,source,score,budget,stage]=t;
 const date=now-Math.floor(i/2)*86400000;
 return {id:'sample-'+(i+1),title,company,score,stage,saved:i===1||i===2,posted_at:date,post_day:day(date),precision:'instant',discovered_at:now,checked_at:now,last_updated:date,employment:false,tags:[],notes:[],activity:[],references:[],outreach:'Hello, I saw your request for '+title.toLowerCase()+'. Could you share a little more about your requirements?',data:{source,title,text:'Fictional example: '+company+' is looking for help with '+title.toLowerCase()+'.',url:'https://example.com/',publication:{raw:day(date),zone:'UTC'}},analysis:{type:'Freelance project',categories:[category],location:'Remote worldwide',budget:{currency:'USD',unit:'fixed',amount:budget,evidence:'$'+budget+' fixed (sample)'},requirement:title,method:'rules',confidence:null,businessProblem:'Improve an existing business process.',intentEvidence:'Sample project request.',solution:'Review the requirements and propose an implementation plan.',contact:[]},scoring:{components:{relevance:{points:score,max:100,reason:'Illustrative score for a fictional example.'}}}};
}
const initial=()=>({rows:templates.map(sample),prefs:{...meta.defaultSettings,schedule:{enabled:false,times:[]}},scans:[],presets:[]});
let db=initial();
try{const stored=localStorage.getItem(key);if(stored)db=JSON.parse(stored);}catch{}
const persist=()=>{try{localStorage.setItem(key,JSON.stringify(db))}catch{}};
const counts=(arr,field)=>Object.entries(arr.reduce((a,x)=>{const k=field(x);a[k]=(a[k]||0)+1;return a},{}));
function boot(){
 const rows=db.rows,scans=db.scans;
 return {...meta,prefs:db.prefs,presets:db.presets,scheduler:false,integration:{nativeChatGPT:false,workPacket:false,siteMcp:false,qualification:'rules',firecrawl:false,apify:false},sourceHealth:Object.fromEntries(Object.keys(meta.sourceInfo).map(k=>[k,{status:'Demo only'}])),metrics:{summary:{today:rows.filter(x=>day(x.posted_at)===day(Date.now())).length,qualified:rows.length,priority:rows.filter(x=>x.score>=75).length,saved:rows.filter(x=>x.saved).length,discoveredToday:rows.length,contacted:rows.filter(x=>x.stage==='Contacted').length,won:rows.filter(x=>x.stage==='Won').length},priority:rows.filter(x=>x.score>=75).sort((a,b)=>b.score-a.score).slice(0,5),recent:scans,pipeline:counts(rows,x=>x.stage).map(([stage,count])=>({stage,count})),coverage:{duplicates:0,successful:scans.reduce((a,s)=>a+s.sources.length,0),failed:0,partial:0},category:counts(rows,x=>x.analysis.categories[0]).map(([category,count])=>({category,count})).sort((a,b)=>b.count-a.count),sourcePerformance:[],active:null}};
}
function filtered(p){
 let rows=db.rows.slice(),all=(k,v)=>!p.getAll(k).length||p.getAll(k).includes(v);
 if(p.get('dateMode')==='unverified'||p.get('employment')==='1')return [];
 if(p.get('scan')){const s=db.scans.find(x=>x.id===p.get('scan'));if(s)rows=rows.filter(x=>s.ids.includes(x.id));}
 else if(p.get('preset')){
  const d=day(Date.now()),preset=p.get('preset'),days={today:1,last3:3,last7:7,last30:30};
  let from=days[preset]?day(Date.now()-(days[preset]-1)*86400000):preset==='yesterday'?day(Date.now()-86400000):p.get('start');
  let to=preset==='yesterday'?from:preset==='date'?from:preset==='range'?p.get('end'):d;
  if(from&&to)rows=rows.filter(x=>x.post_day>=from&&x.post_day<=to);
 }
 rows=rows.filter(x=>(!p.get('saved')||x.saved)&&(!p.get('stage')||x.stage===p.get('stage'))&&all('source',x.data.source)&&all('category',x.analysis.categories[0])&&all('type',x.analysis.type)&&x.score>=Number(p.get('score')||0)&&x.analysis.budget.amount>=Number(p.get('budget')||0)&&(!p.get('currency')||p.get('currency')==='USD')&&(!p.get('unit')||p.get('unit')==='fixed')&&!p.get('contact')&&!p.get('urgent')&&(!p.get('q')||(x.title+' '+x.company+' '+x.analysis.requirement).toLowerCase().includes(p.get('q').toLowerCase())));
 return rows.sort((a,b)=>p.get('sort')==='score'?b.score-a.score:b.posted_at-a.posted_at);
}
window.scoutDemoRequest=async(path,method='GET',data={})=>{
 const u=new URL(path,location.origin),p=u.searchParams,r=u.pathname;
 if(r==='/api/bootstrap')return boot();
 if(r==='/api/opportunities')return filtered(p);
 if(r==='/api/settings'&&method==='PATCH'){db.prefs={...db.prefs,...data,schedule:{enabled:false,times:[]}};persist();return db.prefs;}
 if(r==='/api/presets'&&method==='POST'){const item={id:crypto.randomUUID(),name:data.name,options:JSON.stringify(data.options)};db.presets.push(item);persist();return item;}
 if(r==='/api/scans'&&method==='POST'){
  const sources=data.sources||db.prefs.sources;if(!sources.length)throw Error('Select at least one sample source.');
  const q=new URLSearchParams({preset:data.preset||'today',start:data.start||'',end:data.end||'',score:data.minScore||0,budget:data.budget||0});
  sources.forEach(x=>q.append('source',x));(data.categories||[]).forEach(x=>q.append('category',x));(data.types||[]).forEach(x=>q.append('type',x));
  if(data.keyword)q.set('q',data.keyword);if(data.currency)q.set('currency',data.currency);if(data.unit)q.set('unit',data.unit);if(data.contact)q.set('contact','1');if(data.urgent)q.set('urgent','1');
  const rows=filtered(q),today=day(Date.now()),days={today:1,last3:3,last7:7,last30:30};
  const start=data.start|| (data.preset==='yesterday'?day(Date.now()-86400000):day(Date.now()-((days[data.preset]||1)-1)*86400000));
  const end=data.end||(data.preset==='yesterday'||data.preset==='date'?start:today);
  const scan={id:crypto.randomUUID(),state:'complete',created_at:Date.now(),raw:rows.length,verified:rows.length,options:{window:{start,end,timezone:data.timezone||db.prefs.timezone},mode:data.mode||'targeted',unconfigured:[]},ids:rows.map(x=>x.id),result:{count:rows.length,unverified:0,new:0},sources:sources.map(source=>({source,state:'complete',raw_count:rows.filter(x=>x.data.source===source).length,qualified_count:rows.filter(x=>x.data.source===source).length,unverified_count:0,rejected_count:0,outside_count:0,duplicate_count:0,message:'Simulated scan of fictional sample listings.'}))};
  db.scans.unshift(scan);persist();return scan;
 }
 let m=r.match(/^\/api\/scans\/([^/]+)$/);if(m){const s=db.scans.find(x=>x.id===m[1]);if(!s)throw Error('Sample scan not found.');return s;}
 m=r.match(/^\/api\/opportunities\/([^/]+)(?:\/(.*))?$/);
 if(m){const row=db.rows.find(x=>x.id===m[1]);if(!row)throw Error('Sample opportunity not found.');
  if(!m[2]&&method==='PATCH'){for(const k of ['saved','stage','tags'])if(k in data)row[k]=data[k];persist();}
  else if(m[2]==='notes'&&method==='POST'){row.notes.push({body:String(data.body||''),created_at:Date.now()});persist();}
  else if(m[2])throw Error('External integrations are disabled in this demo.');
  return row;
 }
 if(r.startsWith('/api/sources/'))throw Error('Live source retrieval is disabled in this demo.');
 throw Error('This feature requires the configured local application.');
};
window.scoutDemoExport=p=>{
 const rows=filtered(p),csv=p.get('format')==='csv';
 const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const data=csv?['Title,Company,Score,Stage',...rows.map(x=>[x.title,x.company,x.score,x.stage].map(quote).join(','))].join('\r\n'):JSON.stringify(rows,null,2);
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:csv?'text/csv':'application/json'}));a.download='opportunity-scout-sample.'+(csv?'csv':'json');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
})();
