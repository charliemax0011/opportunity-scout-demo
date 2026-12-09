export const services = {
  automation: 'AI Automation', business: 'Business Automation', agents: 'Custom AI Agents',
  chatbots: 'AI Chatbots', website: 'Website Development', webapp: 'Web Application Development',
  ads: 'Paid Advertising', crm: 'CRM Integration', leads: 'Lead Generation', sales: 'Sales Automation',
  software: 'Custom Software', systems: 'Custom AI Systems', remote: 'Remote Technical Projects',
};
export const stages = ['New','Qualified','Reviewed','Contacted','Follow-Up','Won','Lost','Archived'];
export const types = ['Freelance project','Contractor request','Agency hiring request','Business service request','Startup project','Remote contract','Part-time contract','Technical consulting','Employment'];
export const weights = {relevance:20,intent:25,urgency:5,value:10,contact:5,evidence:15,freshness:8,location:5,fit:7};
export const defaultSettings = {timezone:'Africa/Lagos',limit:50,weights,sources:['wwr','hn','freelancer','himalayas','remotive','jobicy','github'],services:[],location:'',boards:{}};
const dayMs = 86400000;

function localDay(ms, zone) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:zone, year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(ms);
  const get = kind => parts.find(part => part.type === kind).value;
  return [get('year'),get('month'),get('day')].join('-');
}
function parseDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1970-01-01' || day > '2099-12-31') throw new Error('Enter a valid calendar date.');
  const ms = Date.parse(day+'T00:00:00Z');
  if (!Number.isFinite(ms) || isoDay(ms)!==day) throw new Error('Enter a valid calendar date.');
  return ms;
}
const isoDay = ms => new Date(ms).toISOString().slice(0,10);
function startOfDay(day, zone) {
  const mid = Date.parse(day+'T00:00:00Z');
  let left = mid - 2*dayMs, right = mid + 2*dayMs;
  while (left < right) {
    const m = Math.floor((left+right)/2);
    if (localDay(m,zone) < day) left=m+1;
    else right=m;
  }
  return left;
}
export function dateWindow(input, now=Date.now()) {
  const timezone = input.timezone || defaultSettings.timezone;
  const today = localDay(now,timezone);
  const base = parseDay(today);
  const preset = input.preset || 'today';
  let start=today, end=today;
  const days = {today:1,last3:3,last7:7,last30:30};
  if (Object.hasOwn(days,preset)) start=isoDay(base-(days[preset]-1)*dayMs);
  else if (preset==='yesterday') start=end=isoDay(base-dayMs);
  else if (preset==='date' || preset==='range') {
    start=input.start;
    end=preset==='date'?start:input.end;
  } else throw new Error('Unknown posting date preset.');
  const startDay=parseDay(start), endDay=parseDay(end);
  if (endDay<startDay || endDay-startDay>=366*dayMs) throw new Error('Choose an ordered range of up to 366 days.');
  return {preset,timezone,start,end,from:startOfDay(start,timezone),until:startOfDay(isoDay(endDay+dayMs),timezone)};
}
export function dateMatches(publication, window) {
  if (publication.precision==='instant') return publication.ms>=window.from && publication.ms<window.until;
  if (publication.precision==='day') {
    try {
      parseDay(publication.raw);
      if (publication.zone) {
        const from=startOfDay(publication.raw,publication.zone);
        const until=startOfDay(isoDay(parseDay(publication.raw)+dayMs),publication.zone);
        if (from>=window.from && until<=window.until) return true;
        if (from>=window.until || until<=window.from) return false;
      }
    } catch { /* ambiguous source data */ }
  }
  return null;
}
export function publication(raw, zone=null) {
  if (typeof raw==='string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return {raw,zone,precision:'day',ms:null};
  const explicitZone=typeof raw==='string' && /(?:Z|[+-]\d{2}:?\d{2}| GMT| UTC)$/i.test(raw);
  const ms=explicitZone?Date.parse(raw):NaN;
  return {raw:typeof raw==='string'?raw.slice(0,100):null,zone:zone||(explicitZone?raw.match(/(?:Z|[+-]\d{2}:?\d{2}| GMT| UTC)$/i)[0].trim():null),precision:Number.isFinite(ms)?'instant':'unknown',ms:Number.isFinite(ms)?ms:null};
}
export function safeUrl(value) {
  try {
    const u=new URL(value);
    if (!['http:','https:'].includes(u.protocol) || u.username || u.password) return null;
    return u.href;
  } catch {return null;}
}
export function plain(value, max=9000) {
  const entities={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
  const decode=text=>text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(_,v)=>{
    if (v[0]!=='#') return entities[v.toLowerCase()];
    const n=v[1].toLowerCase()==='x'?parseInt(v.slice(2),16):Number(v.slice(1));
    return n>0 && n<=0x10ffff && !(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
  });
  const raw=String(value??'').slice(0,60000).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1');
  return decode(decode(raw))
    .replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi,' ')
    .replace(/<\/(?:p|li|div|h[1-6])>|<br\s*\/?>/gi,'\n')
    .replace(/<[a-z!/][^>]{0,1000}>/gi,' ')
    .replace(/[ \t\r]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{2,}/g,'\n').trim().slice(0,max);
}
const patterns = {
  automation:/\b(ai automation|n8n|zapier|make\.com|intelligent automation|document processing|automate[^.\n]{0,35}(?:data entry|documents|reports|manual|workflow))\b/i,
  business:/\b(workflow automation|business process automation|systems integration|automate[^.\n]{0,55}(?:process|spreadsheet|forms?|reporting|operations)|manually[^.\n]{0,45}(?:transfer|cop(?:y|ies|ying))[^.\n]{0,75}(?:spreadsheets?|crm))\b/i,
  agents:/\b(ai agents?|agentic|llm[- ]powered|rag|retrieval.augmented|knowledge assistant|(?:ai|llm) assistant)\b/i,
  chatbots:/\b(chatbots?|conversational ai|support bot|discord bot|telegram bot|whatsapp bot)\b/i,
  website:/\b(web(?:sites?| design(?:ers?)?| developers?| development)|landing page|shopify|wordpress|e.commerce|frontend developer|webflow)\b/i,
  webapp:/\b(web (?:app(?:lication)?s?|platform|portal)|saas|admin (?:panel|dashboard)|internal platform|customer portal|portal[^.\n]{0,65}(?:manage orders|log in|track orders)|full[- ]?stack|build (?:an? |our )?mvp|react developer)\b/i,
  ads:/\b((?:google|meta|facebook|instagram|tiktok) ads|ppc|paid (?:advertising|acquisition|media|lead generation|search|social)|conversion tracking|performance market(?:ing|er))\b/i,
  crm:/\b(crm|salesforce|hubspot|gohighlevel|zoho|customer database|lead pipeline)\b/i,
  leads:/\b(lead gen(?:eration)?|lead (?:capture|qualification|enrichment|routing)|prospect research)\b/i,
  sales:/\b(sales automation|sales pipeline automation|lead (?:follow.up|reactivation)|sales intelligence dashboard)\b/i,
  software:/\b(custom (?:business )?software|software (?:engineer|developer|development)|internal (?:tool|app)|api (?:integration|development)|backend (?:engineer|developer|system)|desktop app|database.driven)\b/i,
  systems:/\b(multi.agent (?:orchestration|systems?)|agent orchestration|ai operating system|internal ai platform|unified ai workspace|ai transformation|ai command center|enterprise (?:ai|knowledge system)|agent management dashboard|dashboard[^.\n]{0,50}(?:control|manage|orchestrate)[^.\n]{0,45}(?:agents|ai))\b/i,
};
const buyer=/\b(we(?:'re| are) (?:hiring|looking|seeking)|looking for|seeking (?:a|an|someone|help)|we need|need (?:a|an|help|someone)|wanted|hiring|paid bounty|paid contract|contract opportunity|commission(?:ing)?|request for proposal|\[hiring\])\b/i;
const seller=/\b(for hire|hire me|i(?:'m| am) (?:available|looking for (?:work|a (?:job|role)))|i (?:can build|offer|provide) (?:you|my services)|seeking employment)\b/i;
const external=/\b(freelance(?:r)?|contractor|contract basis|contract position|contract role|contract job|remote contract|paid contract|consultant|consulting|fixed.price|paid bounty|(?:3|6|12)[ -]month contract|contract[- ]to[- ]hire|independent contractor)\b/i;
const perm=/\b(full[- ]time|permanent|salaried|employee|internship)\b/i;
const project=/\b(build|create|redesign|implement|integrate|set up|develop|automate|migrate|fix|manage|connect)\b/i;
const unwanted=/\b(ai receptionist|voice receptionist|search engine optimization|seo|data entry|virtual assistant|social media management|graphic design)\b/i;
const annotation=/\b(ai (?:code |model |response |image )?evaluation|ai training work|rate (?:the |ai[- ]generated )?responses|data annotation|data[- ]labell?ing|train(?:ing)? (?:ai|llm) models)\b/i;
const manualTesting=/\b(?:prueba de pagos|no (?:previous |prior )?(?:software )?testing experience|manual (?:payment|checkout) testing|record your screen.{0,45}upload)\b/i;
const companyIntro=/^(?:we(?:'re| are) (?!hiring|looking|seeking)|(?:about us|our company|who we are)\b)/i;
const logistics=/\b(?:shortlisted|application process|how to apply|coding challenge|interview (?:process|round)|apply (?:here|now))\b/i;
const offScopeTitle=/\b(?:sales partners? wanted|commission[- ]only sales|affiliate partners?|distributors? wanted|study material|looking for students|paid survey|product reviewer|copywrit(?:er|ing)|content writ(?:er|ing)|talent (?:hub|pool|community|network)|(?:black[- ]box )?(?:penetration|pen)[ -]test(?:ing)?|vulnerability assessment)\b/i;
const extraService=/\b(?:also (?:need|want|require|looking|build|create|redesign|develop|implement)|in addition|separately|as well as)\b/i;
const webDelivery=/\b(?:web(?:site)? (?:developer|designer|development|redesign|migration|maintenance|repair)|(?:build|create|develop|redesign|migrate|fix|set up|launch|need)\b[^.]{0,70}\b(?:website|landing page|shopify|wordpress|webflow|e.commerce))\b/i;
const scam=/\b(pay (?:an? |the )?(?:registration|application|training) fee|buy (?:our |the )?gift cards|send (?:your )?(?:seed phrase|private key)|guaranteed daily profit)\b/i;
const urgent=/\b(urgent|asap|immediately|this week|start tomorrow|deadline)\b/i;
export function qualify(post) {
  const allText=post.title+'\n'+post.text;
  if (offScopeTitle.test(post.title) || /\b(?:interviewer|recruiter|ai (?:data )?trainer|annotation specialist)\b/i.test(post.title) || scam.test(allText) || seller.test(post.title) || (!post.jobType && seller.test(post.text.slice(0,550)))) return null;
  const contract=post.jobType==='contract' || external.test(allText);
  const permanent=post.jobType==='employment' || (!contract && perm.test(allText));
  const explicit=Boolean(post.buyerProject || post.jobType || (post.hiringBoard && post.company)) || buyer.test(post.title) || buyer.test(post.text.slice(0,1700));
  if (!explicit || (post.source==='github' && !contract)) return null;
  const employment=permanent || (!contract && post.hiringBoard);
  const lines=allText.split(/\n|(?<=[.!?])\s+/).filter(Boolean);
  if (manualTesting.test(allText)) return null;
  if (annotation.test(allText) && !/\b(?:build|implement|develop)\s+(?:an? |the )?(?:ai )?(?:evaluation|annotation|training) (?:system|platform|tool|pipeline)\b/i.test(allText)) return null;
  const scope=lines.filter(line=>!logistics.test(line)&&!companyIntro.test(line));
  const excludedTitle=unwanted.test(post.title);
  const candidates=excludedTitle?scope.filter(line=>extraService.test(line)&&project.test(line)&&!unwanted.test(line)):scope;
  const preferred=[...candidates.filter(line=>buyer.test(line)||project.test(line)),...candidates];
  const matches=Object.entries(patterns).flatMap(([key,pattern])=>{
    const line=preferred.find(value=>pattern.test(value) && (key!=='website'||webDelivery.test(value)) && (!unwanted.test(value) || extraService.test(value)));
    return line?[[key,line.slice(0,350)]]:[];
  });
  if (!matches.length || (!employment && !contract && !project.test(allText))) return null;
  if (contract && /\bremote\b/i.test(allText)) matches.push(['remote',matches[0][1]]);
  const categories=matches.map(([category])=>category);
  const proof=lines.find(line=>buyer.test(line)) || (post.buyerProject?'Active buyer project on '+post.source+': '+post.title:post.title);
  const restriction=lines.find(line=>/\b(?:must (?:reside|live|be (?:located|based))|(?:applicants|candidates) (?:must|should) be|remote.{0,35}\((?:united states|united kingdom|canada|us|uk|eu)\)|(?:united states|united kingdom|canada|u\.s\.|us|uk|eu)[ -]only)\b/i.test(line));
  const location=restriction?.slice(0,160) || post.location || (post.hiringBoard ? lines[1]?.match(/\|\s*((?:remote|onsite|hybrid)[^|]{0,120})/i)?.[1] : null) || null;
  const budget=post.budget||findBudget(allText);
  const type=employment?'Employment':post.buyerProject?'Freelance project':/\bconsult(?:ant|ing)\b/i.test(post.title)?'Technical consulting':
    /\bpart[- ]time\b/i.test(allText)&&contract?'Part-time contract':
    contract&&/\bremote\b/i.test(allText)?'Remote contract':
    /\bfreelance\b/i.test(allText)?'Freelance project':contract?'Contractor request':
    /\bagency\b/i.test(proof)?'Agency hiring request':/\bstartup\b/i.test(proof)?'Startup project':'Business service request';
  const urgentEvidence=lines.find(line=>urgent.test(line))?.slice(0,300) || null;
  const profile=post.profile?{label:'Public poster profile',value:post.poster||post.profile,url:post.profile}:null;
  const email=/\b((?:hello|info|contact|sales|careers|jobs|hiring|recruiting|team|hr)@[a-z0-9.-]+\.[a-z]{2,})\b/i.exec(post.text)?.[1];
  const contact=[profile,email?{label:'Published business email',value:email,url:post.url}:null].filter(Boolean);
  return {categories, type, employment, requirement:matches[0][1], businessProblem:null,
    evidence:matches.map(([category,excerpt])=>({category,excerpt})), intentEvidence:proof.slice(0,350), urgentEvidence,
    location, budget, contact, method:'rules',confidence:null,
    solution:'Review the stated scope for '+services[categories[0]]+' and confirm deliverables, constraints, and timeline before proposing an implementation.'};
}
export function findBudget(text) {
  const m=text.match(/\b(?:budget(?:ed)?|project fee|rate|compensation)\s*[:=–-]?\s*(?:up to\s*)?(USD|GBP|EUR|NGN|CAD|AED|\$|£|€|₦)\s*([\d,]+(?:\.\d+)?)\s*(?:(?:-|–|to)\s*(?:(?:USD|GBP|EUR|NGN|CAD|AED|\$|£|€|₦)\s*)?([\d,]+(?:\.\d+)?))?\s*(\/\s*(?:hr|hour|month|year)|per\s+(?:hour|month|year)|hourly|monthly|annually|yearly)?/i);
  if (!m) return null;
  const currency={'$':'$','£':'GBP','€':'EUR','₦':'NGN'}[m[1]] || m[1].toUpperCase();
  const unit=/year|annual/i.test(m[4]||'')?'annual':/month/i.test(m[4]||'')?'retainer':/h(?:r|our)/i.test(m[4]||'')?'hourly':/budget|project fee/i.test(m[0])?'fixed':'unspecified';
  const min=Number(m[2].replaceAll(',','')), max=Number((m[3]||m[2]).replaceAll(',',''));
  return Number.isFinite(min)&&Number.isFinite(max)&&max>=min ? {currency,min,max,unit,evidence:m[0].trim()} : null;
}
export function locationEligibility(location, requested) {
  if (!requested || /^worldwide$/i.test(requested)) return 'match';
  if (!location || /^(?:remote(?: work)?|wfh|not specified|unknown|n\/a)(?:[.!])?$/i.test(location.trim())) return 'unknown';
  const global=/\b(?:worldwide|anywhere(?: in the world)?|global|international)\b/i.test(location);
  const restricted=/\b(?:only|except|excluding|within|must (?:reside|live|be (?:located|based))|based in|anywhere in (?!the world\b))\b/i.test(location);
  if (/\b(?:except|excluding)\b/i.test(location)) return 'unknown';
  if (global && !restricted) return 'match';
  const rules={
    'Nigeria':/\b(?:nigeria|west africa|africa[- ]wide)\b|^(?:remote[ :,–-]+)?africa$/i,
    'United States':/\b(united states|u\.s\.|usa|us)\b/i,
    'United Kingdom':/\b(united kingdom|uk|u\.k\.)\b/i,
    'United Arab Emirates':/\b(united arab emirates|uae|dubai|abu dhabi)\b/i,
    'Europe':/\b(europe|european union|eu|germany|france|spain|italy|netherlands|poland|portugal|ireland|sweden|denmark|finland|norway|austria|belgium|switzerland)\b/i,
  };
  if (/^remote worldwide$/i.test(requested)) return 'restricted';
  const rule=Object.entries(rules).find(([name])=>name.toLowerCase()===requested.toLowerCase())?.[1];
  const match=rule?rule.test(location):location.toLowerCase().includes(requested.toLowerCase());
  return match?'match':'restricted';
}
export const matchesLocation=(location,requested)=>locationEligibility(location,requested)==='match';
export function score(post, analysis, window, config=weights) {
  const f={
    relevance:[Math.min(1,0.65+0.12*(analysis.categories.length-1)),analysis.categories.map(c=>services[c]).join(', ')],
    intent:[analysis.employment?.45:post.jobType==='contract'?.95:.85,analysis.intentEvidence],
    urgency:[analysis.urgentEvidence?.85:0,analysis.urgentEvidence||'No explicit deadline or urgency found'],
    value:[analysis.budget?.9:.2,analysis.budget?.evidence||'No advertised budget found'],
    contact:[analysis.contact.length?.85:0,analysis.contact.map(c=>c.label).join(', ')||'No public contact found'],
    evidence:[post.publication.precision==='instant'?.95:.3,post.publication.precision==='instant'?'Original timestamp and permalink':'Original timestamp uncertain'],
    freshness:[post.publication.ms===null?0:Math.max(.1,Math.min(1,1-(Math.min(Date.now(),window.until)-post.publication.ms)/(30*dayMs))),post.publication.raw||'Original date missing'],
    location:[matchesLocation(analysis.location,'Remote worldwide')?1:analysis.location?.55:.15,analysis.location||'Location eligibility unverified'],
    fit:[analysis.requirement.length>=45?.9:.55,analysis.requirement],
  };
  const total=Object.values(config).reduce((a,b)=>a+b,0);
  const components=Object.fromEntries(Object.entries(f).map(([key,[signal,reason]])=>[key,{points:Math.round(signal*config[key]*1000/total)/10,max:Math.round(config[key]*1000/total)/10,reason}]));
  return {total:Math.min(100,Math.round(Object.values(components).reduce((sum,c)=>sum+c.points,0))),components};
}
export async function fingerprint(post) {
  const text=[post.company||'',post.title,post.text.slice(0,1600)].join('|').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(n=>n.toString(16).padStart(2,'0')).join('');
}
