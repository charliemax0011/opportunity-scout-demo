import {plain,publication,safeUrl} from './domain.mjs';
import {remote} from './http.mjs';

export const extraSources={
  freelancer:{name:'Freelancer Projects',method:'Public active projects API',coverage:'Newest open buyer projects, capped at 45 per scan.',freshness:'Live API snapshot; reposts and future timestamps are excluded from strict dates.',date:'Original submission timestamp',filters:'Recent projects · local category filters',limits:'One request per scan',cost:'No key for tested public search'},
  himalayas:{name:'Himalayas',method:'Public Jobs JSON API',coverage:'Latest jobs and filtered searches; feed lag limits same-day coverage.',freshness:'Browse feed refreshes daily. Search can be fresher.',date:'Source publication timestamp',filters:'Date and employment type · category filters',limits:'1–2 requests per scan; shared public quota',cost:'Free; optional free API key'},
  remotive:{name:'Remotive',method:'Public Jobs API',coverage:'Recent active listings; attribution and source link retained.',freshness:'Public distribution may lag by 24 hours. Limited Today coverage.',date:'Timezone-less publication timestamps remain unverified',filters:'Recent feed · local filters',limits:'Public feed use; cached for 6 hours where supported',cost:'Free public feed'},
  jobicy:{name:'Jobicy',method:'Public Jobs JSON API',coverage:'Recent remote listings; source requests infrequently.',freshness:'Provider publishes with a slight delay. No real-time guarantee.',date:'Explicit publication timestamp',filters:'Latest listings · local filters',limits:'One request per scan; cached for 4 hours where supported',cost:'Free public feed'},
  greenhouse:{name:'Greenhouse Boards',method:'Public Job Board API',coverage:'Only configured employer boards. Job updates are not original dates.',freshness:'Current board snapshot',date:'Usually unverified. The API normally exposes last updated.',filters:'Board slug · local filters',limits:'Up to 3 configured boards',cost:'No key'},
  lever:{name:'Lever Boards',method:'Public Postings API',coverage:'Only configured employer boards. Choose US or EU region.',freshness:'Current board snapshot',date:'Original date normally unavailable',filters:'Board slug · region · local filters',limits:'Up to 3 configured boards',cost:'No key'},
  ashby:{name:'Ashby Boards',method:'Public Posting API',coverage:'Only configured employer boards and listed roles.',freshness:'Current board snapshot',date:'Last published is stored as an update, never as original',filters:'Board slug · local filters',limits:'Up to 3 configured boards',cost:'No key'},
  apify:{name:'Apify Job Listings',method:'Apify REST API · read-only',coverage:'Reads an approved dataset or the latest successful run of an approved Actor task.',freshness:'Depends on the Actor run or dataset refresh',date:'Explicit original publication field only',filters:'Approved listing hosts · local filters',limits:'Up to 50 records and 2 requests per scan',cost:'Scan reads only. Actor runs are managed separately in Apify.'},
};
export const boardSources=['greenhouse','lever','ashby'];
export const fastSources=['wwr','freelancer','himalayas','jobicy'];

export function boardSlugs(value,source) {
  if (!Array.isArray(value)) return [];
  const re=source==='lever'?/^(?:eu:)?[a-z\d][a-z\d_-]{0,63}$/i:/^[a-z\d][a-z\d_-]{0,63}$/i;
  return [...new Set(value.filter(x=>typeof x==='string').map(x=>x.trim().toLowerCase()).filter(x=>re.test(x)))].slice(0,3);
}
const apifyId=value=>typeof value==='string'&&/^[a-z0-9_-]{1,80}(?:~[a-z0-9_-]{1,80})?$/i.test(value);
const apifyHosts=env=>String(env.APIFY_ALLOWED_HOSTS||'').toLowerCase().split(',').map(s=>s.trim()).filter(s=>/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(s));
export const apifyReady=env=>Boolean(env?.APIFY_API_TOKEN && (apifyId(env.APIFY_TASK_ID)||apifyId(env.APIFY_DATASET_ID)) && apifyHosts(env).length);
export const configured=(source,prefs,env)=>source==='apify'?apifyReady(env):!boardSources.includes(source)||Boolean(prefs?.boards?.[source]?.length);
const epoch=(value,units=1000)=>{
  if (typeof value!=='number'||!Number.isFinite(value)||value<1||value>4102444800000/units) return publication(null);
  return publication(new Date(value*units).toISOString(),'UTC');
};
const textList=value=>Array.isArray(value)?value.filter(x=>typeof x==='string').slice(0,20).join(', '):'';
const jobType=value=>{
  const s=String(value||'').replace(/[_-]/g,' ').toLowerCase();
  return /contract|freelanc|temporary/.test(s)?'contract':/full\s*time|permanent|part\s*time|internship/.test(s)?'employment':null;
};
function posting(source,row) {
  const title=plain(row.title,280), url=safeUrl(row.url);
  if (!title||!url||row.id==null||!String(row.id).trim()) return null;
  return {source,externalId:String(row.id).slice(0,260),url,title,company:plain(row.company,140)||null,
    text:plain(row.text),publication:row.date||publication(null),updated:row.updated||null,
    location:plain(row.location,200)||null,jobType:row.type||null,hiringBoard:row.board!==false,
    buyerProject:row.board===false,website:safeUrl(row.website),budget:row.budget||null};
}
const records=(value,map)=>value.slice(0,150).map(map).filter(Boolean);
const checkedArray=(value,kind)=>{if(!Array.isArray(value))throw new Error(kind+' response was missing its listings array.');return value;};
const feedOptions=seconds=>({headers:{Accept:'application/json'},cf:{cacheEverything:true,cacheTtl:seconds}});
export function mapHimalayas(x) {
  const url=safeUrl(x.guid);
  if (!url || new URL(url).hostname!=='himalayas.app') return null;
  return posting('himalayas',{id:x.guid,url,title:x.title,company:x.companyName,text:x.description||x.excerpt,
    date:epoch(x.pubDate),type:jobType(x.employmentType),location:textList(x.locationRestrictions)});
}
export function mapJobicy(x) {
  const url=safeUrl(x.url);
  if (!url || new URL(url).hostname!=='jobicy.com') return null;
  return posting('jobicy',{id:x.id,url,title:x.jobTitle,company:x.companyName,text:x.jobDescription||x.jobExcerpt,
    date:publication(x.pubDate),type:jobType(x.jobType),location:x.jobGeo});
}
export function mapFreelancer(x) {
  if (!Number.isSafeInteger(x.id)||x.id<1||typeof x.seo_url!=='string'||!/^[-a-z0-9]+\/[-a-z0-9]+$/i.test(x.seo_url)) return null;
  const raw=x.budget,currency=x.currency?.code;
  const budget=raw&&typeof currency==='string'&&/^[A-Z]{3}$/.test(currency)&&Number.isFinite(raw.minimum)&&Number.isFinite(raw.maximum)&&raw.minimum>=0&&raw.maximum>=raw.minimum?
    {min:raw.minimum,max:raw.maximum,currency,unit:x.type==='hourly'?'hourly':'fixed',evidence:currency+' '+raw.minimum+'–'+raw.maximum+' · advertised project budget'}:null;
  const date=x.repost_id?publication(null):epoch(x.time_submitted);
  return posting('freelancer',{id:x.id,url:'https://www.freelancer.com/projects/'+x.seo_url,title:x.title,text:x.description||x.preview_description,
    date,updated:epoch(x.time_updated),type:'contract',board:false,budget});
}
export function mapApify(row,hosts) {
  if (!row || typeof row!=='object') return null;
  const url=safeUrl(row.originalUrl||row.jobUrl||row.url);
  if (!url) return null;
  const target=new URL(url);
  if (target.protocol!=='https:' || target.port || !hosts.includes(target.hostname)) return null;
  return posting('apify',{id:url,url,title:row.title||row.jobTitle,company:row.companyName||(typeof row.company==='string'?row.company:row.company?.name),
    text:row.description||row.jobDescription||row.descriptionText,date:publication(row.originalPublishedAt||row.datePosted),
    type:jobType(row.employmentType||row.jobType),location:typeof row.location==='string'?row.location:textList(row.locationRestrictions)});
}
async function apify(env) {
  if (!apifyReady(env)) throw new Error('Set an Apify token, dataset or task ID, and approved listing hosts in the server environment.');
  const base='https://api.apify.com/v2/';
  const options={headers:{Accept:'application/json',Authorization:'Bearer '+env.APIFY_API_TOKEN}};
  let dataset=env.APIFY_DATASET_ID, updated=null;
  if (apifyId(env.APIFY_TASK_ID)) {
    const {data}=await remote(env,base+'actor-tasks/'+encodeURIComponent(env.APIFY_TASK_ID)+'/runs/last?status=SUCCEEDED',options);
    if (data?.status!=='SUCCEEDED'||!apifyId(data?.defaultDatasetId)) throw new Error('The Apify task has no successful run with a dataset.');
    dataset=data.defaultDatasetId;
    updated=publication(data.finishedAt).ms;
  }
  const value=await remote(env,base+'datasets/'+encodeURIComponent(dataset)+'/items?format=json&clean=true&desc=true&limit=50',options);
  const rows=checkedArray(value,'Apify').slice(0,50);
  const hosts=apifyHosts(env);
  const posts=rows.map(row=>mapApify(row,hosts)).filter(Boolean);
  const skipped=rows.length-posts.length;
  if (skipped && !posts.length) throw new Error('The Apify dataset returned records, but none had an approved original listing link and a title.');
  return {posts,updated,warnings:skipped?[skipped+' dataset records lacked an approved listing link or title.']:[]};
}
function mapBoard(source,x,slug) {
  if(source==='greenhouse') return posting(source,{id:slug+':'+x.id,title:x.title,url:x.absolute_url,text:x.content,company:x.company_name||slug,
    updated:publication(x.updated_at),location:x.location?.name,type:jobType(x.metadata?.find(y=>/employment type/i.test(y.name||''))?.value)});
  if(source==='lever') return posting(source,{id:slug+':'+x.id,title:x.text,url:x.hostedUrl,text:x.descriptionPlain||x.description,company:slug,
    location:x.categories?.location,type:jobType(x.categories?.commitment)});
  return x.isListed===false?null:posting(source,{id:slug+':'+x.id,title:x.title,url:x.jobUrl,text:x.descriptionPlain||x.descriptionHtml,company:slug,
    updated:publication(x.publishedAt),location:x.location,type:jobType(x.employmentType)});
}
async function employerBoards(source,env,options) {
  const slugs=boardSlugs(options.boards?.[source],source);
  if (!slugs.length) throw new Error('Configure at least one employer board slug.');
  const response=await Promise.allSettled(slugs.map(async slug=>{
    const url=source==='greenhouse'?'https://boards-api.greenhouse.io/v1/boards/'+slug+'/jobs?content=true':
      source==='ashby'?'https://api.ashbyhq.com/posting-api/job-board/'+slug:
      'https://api.'+(slug.startsWith('eu:')?'eu.':'')+'lever.co/v0/postings/'+slug.replace(/^eu:/,'')+'?mode=json';
    let data;
    try {data=await remote(env,url,feedOptions(900),'json',8000);}
    catch(error){
      if(source!=='greenhouse'||!error.message.includes('size limit'))throw error;
      const index=await remote(env,url.split('?')[0],feedOptions(900),'json',8000);
      const selected=checkedArray(index.jobs,source).filter(x=>Number.isSafeInteger(x.id)&&/contract|software|web|automation|marketing|data|crm|engineer/i.test(x.title||'')).slice(0,6);
      const details=await Promise.allSettled(selected.map(x=>remote(env,url.replace(/\?.*$/,'/'+x.id),feedOptions(900),'json',6500)));
      if(selected.length&&details.every(x=>x.status==='rejected'))throw details[0].reason;
      return {posts:details.flatMap(x=>x.value?[mapBoard(source,x.value,slug)].filter(Boolean):[]),warnings:['Large board. Examined up to six relevant roles from its index.']};
    }
    return {posts:records(checkedArray(source==='lever'?data:data.jobs,source),x=>mapBoard(source,x,slug)),warnings:[]};
  }));
  if(response.every(r=>r.status==='rejected')) throw response[0].reason;
  return {posts:response.flatMap(r=>r.value?.posts||[]),warnings:response.flatMap((r,i)=>r.status==='rejected'?[slugs[i]+': '+r.reason.message]:r.value.warnings)};
}
export const additionalAdapters={
  apify,
  freelancer:async env=>{
    const url='https://www.freelancer.com/api/projects/0.1/projects/active/?limit=45&sort_field=time_submitted&full_description=true';
    const value=await remote(env,url,{headers:{Accept:'application/json'}},'json',12000);
    if(value.status!=='success')throw new Error('Freelancer did not return a successful project response.');
    return {posts:records(checkedArray(value.result?.projects,'Freelancer'),mapFreelancer),warnings:[]};
  },
  himalayas:async(env,options)=>{
    const contract=options.includeEmployment?'':'&employmentType=contractor';
    const base=options.mode==='quick'?'https://himalayas.app/jobs/api?limit=40':'https://himalayas.app/jobs/api/search?limit=45'+contract;
    const headers={Accept:'application/json'};
    if(env.HIMALAYAS_API_KEY)headers.Authorization='Bearer '+env.HIMALAYAS_API_KEY;
    const value=await remote(env,base,{headers},'json',12000);
    return {posts:records(checkedArray(value.jobs,'Himalayas'),mapHimalayas),warnings:[],updated:epoch(value.updatedAt).ms};
  },
  remotive:async env=>{
    const data=await remote(env,'https://remotive.com/api/remote-jobs?limit=45',feedOptions(21600),'json',10000);
    const jobs=checkedArray(data.jobs,'Remotive');
    return {posts:records(jobs,x=>{
      const url=safeUrl(x.url);
      if(!url||new URL(url).hostname!=='remotive.com')return null;
      return posting('remotive',{id:x.id,url,title:x.title,company:x.company_name,text:x.description,date:publication(x.publication_date),
        type:jobType(x.job_type),location:x.candidate_required_location});
    }),warnings:[]};
  },
  jobicy:async env=>{
    const value=await remote(env,'https://jobicy.com/api/v2/remote-jobs?count=50',feedOptions(14400),'json',12000);
    return {posts:records(checkedArray(value.jobs,'Jobicy'),mapJobicy),warnings:[],updated:publication(value.lastUpdate).ms};
  },
  greenhouse:(env,options)=>employerBoards('greenhouse',env,options),
  lever:(env,options)=>employerBoards('lever',env,options),
  ashby:(env,options)=>employerBoards('ashby',env,options),
};
