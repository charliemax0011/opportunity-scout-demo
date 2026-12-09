import {plain, publication, safeUrl} from './domain.mjs';
import {remote} from './http.mjs';
import {additionalAdapters,extraSources} from './connectors.mjs';
export const sourceInfo = {
  wwr:{name:'We Work Remotely',method:'Public RSS',coverage:'Recent feed only. Contract and permanent listings are separated.',freshness:'Live RSS snapshot',date:'Original RSS publication',filters:'Recent feed · local filters',limits:'1 request, with 2 fallback feeds',cost:'Free'},
  hn:{name:'Hacker News',method:'Algolia Search API',coverage:'Indexed hiring-thread comments and Ask HN stories. Query and page caps apply.',freshness:'Search indexing may lag',date:'Original creation timestamp',filters:'Date and hiring keywords',limits:'Bounded query fan-out',cost:'Free'},
  github:{name:'GitHub Issues',method:'Public REST Search',coverage:'Public open issues with explicit paid or contractor signals. Shared IP rate limits apply.',freshness:'Search index may lag',date:'Original issue creation',filters:'Date, label, search phrases',limits:'1–2 search requests; shared IP rate limits',cost:'Free; optional GitHub token'},
  ...extraSources,
};
export const unsupported = {
  'LinkedIn Jobs':'Requires approved partner access','Indeed':'Requires approved partner access','ZipRecruiter':'Requires API access',
  'Glassdoor':'Unavailable','Monster':'Unavailable','Dice':'Requires approved access','SimplyHired':'Unavailable',
  'Wellfound':'Unavailable','Jobberman':'Unavailable','Upwork':'Requires approved API access',
  'Guru':'Unavailable','PeoplePerHour':'Unavailable','Contra':'Unavailable','Workana':'Unavailable','Malt':'Unavailable',
  'Toptal':'Unavailable','Fiverr':'No suitable public request feed configured','Reddit':'Requires approved API access',
  'X / Twitter':'Requires API access','Facebook':'Requires authorized access','Discord':'Requires authorized community access',
  'Search discovery':'Optional Firecrawl key and approval required','CWINE':'Platform identification needed; Twine is a possible match',
};
const queries={
  automation:'automation',business:'workflow',agents:'AI agent',chatbots:'chatbot',website:'website',
  webapp:'full stack',ads:'paid ads',crm:'CRM',leads:'lead generation',sales:'sales automation',
  software:'software developer',systems:'AI platform',remote:'contract',
};
export const xml=(body,tag)=>body.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\/'+tag+'>','i'))?.[1] || '';
export function parseWwr(xmlBody) {
  if (!/<rss[\s>]/i.test(xmlBody)) throw new Error('Response was not an RSS feed.');
  return [...xmlBody.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0,150).flatMap(([,item])=>{
    const url=safeUrl(plain(xml(item,'link')));
    const title=plain(xml(item,'title'),300);
    if (!url || !title || new URL(url).hostname!=='weworkremotely.com') return [];
    const jobType=plain(xml(item,'type')||xml(item,'job_type')||xml(item,'wwr:type')).toLowerCase();
    const body=plain(xml(item,'description'));
    const heading=title.split(/:\s+/,2);
    const declared=jobType==='contract'||jobType.includes('freelance')?'contract':/full.time|permanent/.test(jobType)?'employment':null;
    return [{source:'wwr',externalId:url,url,title:heading.length===2?heading[1]:title,
      company:heading.length===2?heading[0]:null,text:body,publication:publication(plain(xml(item,'pubDate'))),
      updated:null,poster:null,profile:null,website:safeUrl(body.match(/\bURL:\s*(https?:\/\/[^\s<>]+)/i)?.[1]),location:plain(xml(item,'region')||xml(item,'region_restriction')||xml(item,'wwr:region'))||null,
      jobType:declared,hiringBoard:true}];
  });
}
function hnPost(hit,thread) {
  const id=String(hit.objectID);
  if (!/^\d+$/.test(id)) return null;
  const body=plain(thread?hit.comment_text:hit.story_text);
  const poster=/^[a-z0-9_-]{1,60}$/i.test(hit.author||'')?hit.author:null;
  const head=body.split('\n')[0];
  const company=thread&&head.includes('|')?head.split('|')[0].trim().slice(0,120):null;
  return {source:'hn',externalId:id,url:'https://news.ycombinator.com/item?id='+id,
    title:thread?(head.length>15?head.slice(0,210):'Hiring thread reply by '+(poster||'an HN user')):plain(hit.title,280),
    text:body,publication:publication(hit.created_at),updated:null,poster,company,
    profile:poster?'https://news.ycombinator.com/user?id='+encodeURIComponent(poster):null,location:null,jobType:null,hiringBoard:thread};
}
function hnUrl(params) {return 'https://hn.algolia.com/api/v1/search_by_date?'+new URLSearchParams(params);}
async function hn(env,{window,categories,includeEmployment}) {
  const dates='created_at_i>='+Math.floor(window.from/1000)+',created_at_i<'+Math.ceil(window.until/1000);
  const topics=categories.slice(0,2).map(c=>queries[c]).filter(Boolean);
  const initial=await Promise.allSettled([
    remote(env,hnUrl({tags:'story,author_whoishiring',query:'Who is hiring',hitsPerPage:'12',numericFilters:'created_at_i<'+Math.ceil(window.until/1000)})),
    ...[...new Set(['looking for freelancer',...topics.map(t=>'hiring '+t)])].map(query=>remote(env,hnUrl({tags:'ask_hn',query,hitsPerPage:'25',numericFilters:dates}))),
  ]);
  const threads=(initial[0].value?.hits||[]).filter(hit=>/^Ask HN: Who is hiring\?/i.test(hit.title||'')).slice(0,3);
  const replies=await Promise.allSettled(threads.flatMap(hit=>[...new Set(['contract','freelance',...(includeEmployment?topics.slice(0,1):[])])].map(query=>remote(env,hnUrl({tags:'comment,story_'+hit.objectID,query,hitsPerPage:'40',numericFilters:dates})))));
  if (![...initial,...replies].some(x=>x.status==='fulfilled')) throw initial[0].reason;
  const warnings=[...initial,...replies].filter(x=>x.status==='rejected').map(x=>x.reason?.message||'Subquery failed');
  const convert=(results,isThread)=>results.flatMap(x=>(x.value?.hits||[]).map(hit=>hnPost(hit,isThread)).filter(Boolean));
  return {posts:[...convert(initial.slice(1),false),...convert(replies,true)],warnings};
}
function githubPost(item) {
  const url=safeUrl(item.html_url);
  if (!url || new URL(url).hostname!=='github.com' || !/^\/[^/]+\/[^/]+\/issues\/\d+$/.test(new URL(url).pathname)) return null;
  const poster=/^[a-z0-9-]{1,60}$/i.test(item.user?.login||'')?item.user.login:null;
  return {source:'github',externalId:String(item.id),url,title:plain(item.title,280),text:plain(item.body),
    publication:publication(item.created_at),updated:publication(item.updated_at),poster,profile:poster?'https://github.com/'+poster:null,
    company:null,location:null,jobType:null,hiringBoard:false};
}
async function github(env,{window,categories,mode}) {
  const from=new Date(window.from).toISOString().slice(0,10);
  const to=new Date(window.until-1).toISOString().slice(0,10);
  const base='is:issue is:open in:title,body created:'+from+'..'+to+' ';
  const headers={Accept:'application/vnd.github+json','User-Agent':'Opportunity-Scout/2.0','X-GitHub-Api-Version':'2022-11-28'};
  if (env.GITHUB_SEARCH_TOKEN) headers.Authorization='Bearer '+env.GITHUB_SEARCH_TOKEN;
  const terms=mode==='comprehensive'&&categories.length?[base+'label:bounty',base+'"'+queries[categories[0]]+'" "paid"']:[base+'label:bounty'];
  const all=await Promise.allSettled(terms.map(q=>remote(env,'https://api.github.com/search/issues?'+new URLSearchParams({q,sort:'created',order:'desc',per_page:'25'}),{headers},'json',10000)));
  if (!all.some(x=>x.status==='fulfilled')) throw all[0].reason;
  return {posts:all.flatMap(x=>(x.value?.items||[]).map(githubPost).filter(Boolean)),
    warnings:all.flatMap(x=>x.status==='rejected'?[x.reason?.message||'Subquery failed']:x.value?.incomplete_results?['GitHub flagged incomplete results']:[])};
}
async function wwr(env) {
  const base='https://weworkremotely.com/';
  const fetchFeed=async path=>parseWwr(await remote(env,base+path,{},'text',10000));
  try {
    return {posts:await fetchFeed('remote-jobs.rss'),warnings:[]};
  } catch (error) {
    if (!error.retryable && !['TimeoutError','AbortError','TypeError'].includes(error.name)) throw error;
    const feeds=await Promise.allSettled(['categories/remote-programming-jobs.rss','categories/remote-sales-and-marketing-jobs.rss'].map(fetchFeed));
    if (feeds.every(feed=>feed.status==='rejected')) throw error;
    return {posts:feeds.flatMap(feed=>feed.value||[]),warnings:['Main RSS feed was unreachable. Coverage is limited to the category feeds that responded.',
      ...feeds.filter(feed=>feed.status==='rejected').map(feed=>feed.reason.message)]};
  }
}
export const adapters={wwr,hn,github,...additionalAdapters};
