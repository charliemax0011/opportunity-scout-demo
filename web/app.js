'use strict';
const $=selector=>document.querySelector(selector);
const main=$('#main'), dialog=$('#detail'), dialogBody=$('#detail-body');
const pages={overview:'Overview',discover:'Discover',saved:'Saved opportunities',pipeline:'Pipeline',history:'Scan history',sources:'Sources',analytics:'Analytics',settings:'Settings',integrations:'Integrations'};
const glyph={overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',discover:'M15.5 15.5 21 21M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',saved:'M6 4h12v17l-6-4-6 4z',pipeline:'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',history:'M3 11a9 9 0 1 1 3 7m-3-3v-4h4m5-5v6l3 2',sources:'M12 5v3m0 8v3M5 12h3m8 0h3M8 8h8v8H8zM3 10v4m18-4v4M10 3h4m-4 18h4',analytics:'M3 20h18M5 16v-4m5 4V8m5 8V4m5 12v-7',settings:'M4 7h16M4 17h16M8 4v6m8 4v6',integrations:'M9 7h-3a4 4 0 0 0 0 8h3m6-8h3a4 4 0 1 1 0 8h-3m-7-4h8'};
const icon=key=>'<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(glyph[key]||glyph.discover)+'"/></svg>';
const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const h=escapeText;
const link=url=>{try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?h(u.href):'#';}catch{return '#';}};
const external=(url,label)=>'<a href="'+link(url)+'" target="_blank" rel="noopener noreferrer">'+h(label)+' ↗</a>';
const locationOptions=['Remote worldwide','Nigeria','United States','United Kingdom','United Arab Emirates','Canada','Europe'];
const datePresets={today:'Today',yesterday:'Yesterday',last3:'Last 3 days',last7:'Last 7 days',last30:'Last 30 days',date:'Custom date',range:'Custom date range'};
const state={page:'overview',scanId:null,scan:null,boot:null,results:[],unverified:[],showUnverified:false,sort:'newest',query:'',stage:'New',timer:null,detailId:null,filter:null,scanSubmitting:false,scanError:null};
let toastTimer, listSeq=0;
const researchSelected=new Set();
const boardKeys=['greenhouse','lever','ashby'];
function notify(msg){$('#toast').textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$('#toast').textContent='';},4000);}
async function request(path,method='GET',data){
  const res=await fetch(path,{method,headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined,cache:'no-store'});
  const value=await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(value.error||'Request failed ('+res.status+').');
  return value;
}
function boot(){return request('/api/bootstrap').then(value=>{state.boot=value;});}
const badge=(label,tone='')=>'<span class="pill '+tone+'">'+h(label)+'</span>';
const tones={queued:'blue',running:'blue',complete:'green',partial:'amber',failed:'red',cancelled:''};
const pretty=s=>s?String(s).charAt(0).toUpperCase()+String(s).slice(1):'';
const format=(ms,time=false)=>ms?new Intl.DateTimeFormat('en-GB',{timeZone:state.boot.prefs.timezone,dateStyle:'medium',...(time&&{timeStyle:'short'})}).format(ms):'Unknown';
const labelSource=id=>state.boot.sourceInfo[id]?.name||id;
const select=(id,options,value)=>'<select id="'+id+'" name="'+id+'">'+Object.entries(options).map(([key,label])=>'<option value="'+h(key)+'"'+(String(value)===key?' selected':'')+'>'+h(label)+'</option>').join('')+'</select>';
const field=(title,content,wide=false)=>'<label class="field'+(wide?' wide':'')+'">'+h(title)+content+'</label>';
const checkbox=(name,value,caption,checked)=>'<label class="check"><input type="checkbox" name="'+name+'" value="'+h(value)+'"'+(checked?' checked':'')+'> '+h(caption)+'</label>';
const empty=(title,description,action='')=>'<div class="empty">'+icon('discover')+'<strong>'+h(title)+'</strong><p>'+h(description)+'</p>'+action+'</div>';
const pageTitle=(section,title,description,action='')=>'<section class="hero"><div><div class="overline">'+h(section)+'</div><h1>'+h(title)+'</h1><p>'+h(description)+'</p></div>'+action+'</section>';
const panel=(title,description,body,action='')=>'<section class="panel"><header class="panel-head"><div><h2>'+h(title)+'</h2>'+(description?'<small>'+h(description)+'</small>':'')+'</div>'+action+'</header>'+body+'</section>';
const btn=(label,attrs='',style='')=>'<button type="button" class="button '+style+'" '+attrs+'>'+label+'</button>';
const table=(heads,rows)=>'<div class="table-wrap"><table class="table"><thead><tr>'+heads.map(x=>'<th scope="col">'+h(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
function nav(){
  $('#nav').innerHTML=Object.entries(pages).map(([key,label],i)=>(i===0?'<div class="nav-group">Discovery</div>':i===5?'<div class="nav-group">Workspace</div>':'')+
    '<a class="nav-link" href="#'+key+'"'+(state.page===key?' aria-current="page"':'')+'>'+icon(key)+h(label)+'</a>').join('');
  $('#breadcrumb').textContent=pages[state.page];
  updateScanControls();
}
function scanActive(){
  return Boolean(state.scan&&['queued','running'].includes(state.scan.state));
}
function updateScanControls(){
  const top=$('#top-scan'), formButton=$('#run-scan'), active=scanActive();
  top.textContent=active?'View active scan':state.page==='discover'?(state.scanSubmitting?'Starting scan…':'Run scan'):'Open scan controls';
  top.disabled=state.page==='discover'&&state.scanSubmitting;
  if(formButton)formButton.disabled=active||state.scanSubmitting;
}
function showScanProgress(){
  const progress=$('#scan-progress');
  if(!progress)return;
  const message=state.scanError?'<div class="msg error" role="alert">'+h(state.scanError)+'</div>':
    state.scanSubmitting&&!state.scan?'<div class="msg" role="status">Starting scan…</div>':'';
  progress.innerHTML=message+(state.scan?scanLog(state.scan):'');
}
const rowScan=x=>'<div class="line-row"><div><strong>'+h(x.options.window.start)+(x.options.window.end!==x.options.window.start?' – '+h(x.options.window.end):'')+'</strong><small>'+h(format(x.created_at,true))+' · '+x.raw+' raw · '+x.verified+' verified</small></div><div class="row">'+badge(pretty(x.state),tones[x.state])+btn('Details','data-scan="'+h(x.id)+'"','tiny')+'</div></div>';
function overview(){
  const m=state.boot.metrics,s=m.summary;
  const stats=[['Posted today',s.today,'Verified original publication','history'],['Qualified opportunities',s.qualified,'Dated requests across all scans','discover'],
    ['High priority',s.priority,'Verified and scored 75 or above','analytics'],['Saved opportunities',s.saved,'Dated requests in your shortlist','saved']];
  const top=state.scan&&['queued','running'].includes(state.scan.state)?'<div class="scan-banner"><div><strong>Scan in progress</strong><small>'+h(state.scan.options.window.start)+' · '+h(state.scan.options.window.timezone)+'</small></div>'+btn('View progress','data-go="discover"','tiny')+'</div>':'';
  return pageTitle('Discovery workspace','Opportunity overview','Find recent requests for your services, verify the original post, and track the opportunities you want to pursue.',btn('Open scan controls','data-go="discover"','primary large'))+
    top+'<section class="stat-grid" aria-label="Opportunity metrics">'+stats.map(([title,n,desc,key])=>'<div class="stat"><div class="stat-label">'+h(title)+icon(key)+'</div><strong>'+Number(n||0)+'</strong><small>'+h(desc)+'</small></div>').join('')+'</section>'+
    '<div class="split">'+panel('Priority opportunities','Latest dated requests scored 75 or above',m.priority.length?m.priority.map(x=>'<div class="line-row"><div><strong>'+h(x.title)+'</strong><small>'+h(labelSource(x.data.source))+' · '+h(format(x.posted_at))+'</small></div><div class="row">'+badge(x.score+' / 100','blue')+btn('View','data-detail="'+h(x.id)+'"','tiny')+'</div></div>').join(''):
      empty('No priority opportunities yet','Run a scan to collect public postings and see how they score.',btn('Discover opportunities','data-go="discover"','subtle tiny')))+
    panel('Recent scans','Real source activity and outcomes',m.recent.length?m.recent.slice(0,5).map(rowScan).join(''):empty('No scans recorded','Choose a posting date and run your first scan.'),btn('History','data-go="history"','tiny'))+'</div>'+
    panel('Source coverage','Latest status for each available connector',Object.keys(state.boot.sourceInfo).map(key=>'<div class="line-row"><div><strong>'+h(labelSource(key))+'</strong><small>'+h(state.boot.sourceInfo[key].method)+'</small></div>'+badge(state.boot.prefs.sources.includes(key)?'Enabled':'Disabled',state.boot.prefs.sources.includes(key)?'blue':'')+'</div>').join(''),btn('Manage','data-go="sources"','tiny'));
}
function getFilter(){
  if(state.filter) return state.filter;
  const p=state.boot.prefs;
  return {mode:'targeted',preset:'today',start:'',end:'',timezone:p.timezone,sources:p.sources,categories:p.services,location:p.location,types:[],keyword:'',exclude:[],minScore:0,currency:'',unit:'',budget:0,contact:false,urgent:false,includeEmployment:false};
}
function fillDate(){
  const form=$('#scan-form');
  if (!form) return;
  const preset=form.elements.preset.value;
  $('#start-field').hidden=!['date','range'].includes(preset);
  $('#end-field').hidden=preset!=='range';
  form.elements.start.required=['date','range'].includes(preset);
  form.elements.end.required=preset==='range';
}
function scanForm(){
  const f=getFilter(),b=state.boot;
  const cityOptions=locationOptions.map(x=>'<option value="'+h(x)+'">').join('');
  return '<form id="scan-form" class="pad"><div class="grid-form">'+field('Original posting date',select('preset',datePresets,f.preset))+
    field('Scan mode',select('mode',{targeted:'Targeted scan',quick:'Quick scan',comprehensive:'Comprehensive scan'},f.mode||'targeted'))+
    field('Time zone','<input name="timezone" value="'+h(f.timezone)+'" placeholder="Africa/Lagos" required>')+
    field('Location eligibility','<input name="location" list="locations" value="'+h(f.location)+'" placeholder="Worldwide · no restriction"><datalist id="locations">'+cityOptions+'</datalist>')+
    '<div class="wide">'+checkbox('includeUnknownLocation','1','Show matches with location to confirm',f.includeUnknownLocation!==false)+'</div>'+
    '<div id="start-field">'+field('Start / exact date','<input name="start" type="date" value="'+h(f.start)+'">')+'</div><div id="end-field">'+field('End date','<input name="end" type="date" value="'+h(f.end)+'">')+'</div></div>'+
    '<div class="form-part"><h3>Services <small>· leave clear for all</small></h3><div class="choice">'+Object.entries(b.services).map(([key,title])=>checkbox('categories',key,title,f.categories.includes(key))).join('')+'</div></div>'+
    '<div class="form-part"><h3>Sources</h3><div class="choice">'+Object.keys(b.sourceInfo).filter(x=>b.prefs.sources.includes(x)).map(x=>checkbox('sources',x,labelSource(x),f.sources.includes(x))).join('')+'</div></div>'+
    '<details class="advanced"><summary>Advanced filters and presets</summary><div class="grid-form">'+
    field('Required keyword','<input name="keyword" maxlength="140" value="'+h(f.keyword)+'" placeholder="e.g. n8n">')+
    field('Exclude keywords','<input name="exclude" value="'+h(f.exclude.join(', '))+'" placeholder="Comma separated">')+
    field('Minimum score','<input name="minScore" type="number" min="0" max="100" value="'+h(f.minScore)+'">')+
    field('Budget minimum','<input name="budget" type="number" min="0" max="100000000" value="'+h(f.budget)+'">')+
    field('Budget currency',select('currency',{'':'Any','$':'$ · unspecified','USD':'USD','GBP':'GBP','EUR':'EUR','NGN':'NGN','CAD':'CAD','AED':'AED'},f.currency))+
    field('Budget unit',select('unit',{'':'Any',fixed:'Fixed',hourly:'Hourly',retainer:'Monthly retainer',annual:'Annual',unspecified:'Unspecified'},f.unit))+
    '<div class="wide choice">'+b.types.filter(x=>x!=='Employment').map(x=>checkbox('types',x,x,f.types.includes(x))).join('')+'</div>'+
    '<div class="wide row">'+checkbox('includeEmployment','1','Collect employment separately',f.includeEmployment)+checkbox('contact','1','Public contact available',f.contact)+checkbox('urgent','1','Explicit urgency',f.urgent)+'</div>'+
    field('Load filter preset',select('load-preset',{'':'Select a preset',...Object.fromEntries(b.presets.map(x=>[x.id,x.name]))},''))+
    field('New preset name','<input name="presetName" maxlength="70" placeholder="Give this search a name">')+
    '<div class="row">'+btn('Save filter preset','data-save-preset','tiny')+'</div></div></details>'+
    '<div class="row form-actions"><button type="submit" class="button primary large" id="run-scan"><span class="play">▷</span> Run scan</button><small>Up to '+b.prefs.limit+' results per view. '+'Rules-based qualification active.'+'</small></div></form>';
}
function readFilter(){
  const fd=new FormData($('#scan-form'));
  return {mode:fd.get('mode'),preset:fd.get('preset'),start:fd.get('start'),end:fd.get('end'),timezone:fd.get('timezone'),location:fd.get('location'),
    sources:fd.getAll('sources'),categories:fd.getAll('categories'),types:fd.getAll('types'),keyword:fd.get('keyword'),
    exclude:String(fd.get('exclude')).split(',').map(x=>x.trim()).filter(Boolean),minScore:Number(fd.get('minScore')),budget:Number(fd.get('budget')),
    currency:fd.get('currency'),unit:fd.get('unit'),includeEmployment:fd.has('includeEmployment'),
    includeUnknownLocation:fd.has('includeUnknownLocation'),contact:fd.has('contact'),urgent:fd.has('urgent')};
}
function sourceLog(x){
  const t=x.telemetry;
  const summary=x.raw_count+' raw · '+x.qualified_count+' dated matches · '+x.unverified_count+' date unverified · '+x.rejected_count+' filtered · '+x.outside_count+' outside dates · '+x.duplicate_count+' duplicates';
  return '<details class="scan-source"><summary><strong>'+h(labelSource(x.source))+'</strong> '+badge(pretty(x.state),tones[x.state])+'<small>'+h(summary)+'</small></summary>'+
    '<div class="pad">'+(x.message?'<p>'+h(x.message)+'</p>':'')+
    (t?'<p class="meta">'+h(t.requests+' requests · '+t.dated+'/'+x.raw_count+' original timestamps · oldest '+format(t.earliest)+' · latest '+format(t.latest)+(t.feedUpdated?' · feed updated '+format(t.feedUpdated,true):'')+(t.rateRemaining!=null?' · '+t.rateRemaining+' quota remaining':''))+'</p>':'')+
    (t?.outcomes?'<ul class="scan-reasons">'+Object.entries(t.outcomes).sort((a,b)=>b[1]-a[1]).map(([reason,n])=>'<li>'+h(n+' · '+reason)+'</li>').join('')+'</ul>':'')+
    (t?.samples?.length?'<p class="meta">Sample of '+t.samples.length+' collected postings</p>'+t.samples.map(p=>'<div class="activity">'+external(p.url,p.title)+'<small>'+h([p.outcome,p.date||'Original date unavailable',p.location||'Location unstated'].join(' · '))+'</small></div>').join(''):
      x.raw_count&&!t?.outcomes?'<p class="meta">This earlier scan saved counts. Individual filtered listings are available for new scans.</p>':'')+'</div></details>';
}
function scanLog(s,inDialog=false){
  const count=key=>s.sources.reduce((n,x)=>n+(x[key]||0),0);
  const ended=s.sources.filter(x=>!['queued','running'].includes(x.state)).length;
  const verified=s.result.count-s.result.unverified;
  const done=!['queued','running'].includes(s.state);
  const outcome=done?(s.state==='failed'?'Source requests failed':verified+' matches with verified dates'):'Scan '+s.state;
  return '<div class="panel"><div class="panel-head"><div><h2>Scan '+h(pretty(s.state).toLowerCase())+'</h2><small>'+h(s.options.window.start)+(s.options.window.end!==s.options.window.start?' – '+h(s.options.window.end):'')+' · '+h(s.options.window.timezone)+' · '+h(pretty(s.options.mode||'targeted'))+' · '+ended+'/'+s.sources.length+' sources finished</small></div>'+
    (!done?btn('Cancel','data-cancel="'+h(s.id)+'"','tiny'):badge(pretty(s.state),tones[s.state]))+'</div><div class="log-grid">'+
    [['Verified matches',verified],['Raw postings',count('raw_count')],['Filtered out',count('rejected_count')],['Outside dates',count('outside_count')],['Duplicates',count('duplicate_count')],['Date unverified',s.result.unverified],['New discoveries',s.result.new],['Successful sources',s.sources.filter(x=>['complete','partial'].includes(x.state)).length],['Source failures',s.sources.filter(x=>x.state==='failed').length],['Needs configuration',s.options.unconfigured?.length||0]].map(([key,n])=>'<div class="log-cell">'+h(key)+'<strong>'+n+'</strong></div>').join('')+'</div>'+
    (done&&!inDialog?'<div class="line-row"><strong>'+h(outcome)+'</strong>'+btn('View results','data-scan-results','tiny')+'</div>':'')+
    '<details class="scan-breakdown"'+(!done||inDialog?' open':'')+'><summary>Source breakdown and collected postings</summary>'+s.sources.map(sourceLog).join('')+
    (s.options.unconfigured?.length?'<p class="pad meta">Needs configuration · '+h(s.options.unconfigured.map(labelSource).join(', '))+'</p>':'')+'</details></div>';
}
function oppCard(x){
  const a=x.analysis,d=x.data,b=a.budget;
  return '<article class="card"><div><div class="row">'+badge(labelSource(d.source),'blue')+badge(x.stage)+(x.locationReview?badge('Location to confirm','amber'):'')+(!x.posted_at&&x.precision!=='day'?badge('Date unverified','amber'):'')+'</div><h3>'+h(x.title)+'</h3><div class="meta">'+h(x.company||d.poster||'Poster not found')+' · '+h(a.type)+' · Published '+h(x.posted_at?format(x.posted_at,true):x.post_day||'date unverified')+' · Discovered '+h(format(x.discovered_at))+'</div>'+
    '<p>'+h(a.requirement)+'</p><div class="meta">'+h(a.categories.map(c=>state.boot.services[c]).join(' · '))+' · '+h(a.location||'Location not verified')+(b?' · '+h(b.evidence):'')+'</div></div>'+
    '<div class="score" title="Evidence-based opportunity score"><strong>'+x.score+'</strong><small> / 100</small></div><div class="actions row">'+btn('View details','data-detail="'+h(x.id)+'"','tiny')+
    '<a class="button tiny" href="'+link(d.url)+'" target="_blank" rel="noopener noreferrer">Original post ↗</a>'+btn(x.saved?'Saved':'Save','data-save="'+h(x.id)+'" data-saved="'+x.saved+'"','tiny '+(x.saved?'subtle':''))+checkbox('research-select',x.id,'Research selection',researchSelected.has(x.id))+'</div></article>';
}
function activeResultPage(){return ['discover','saved','pipeline'].includes(state.page);}
function params(dateMode){
  const p=new URLSearchParams({sort:state.sort,dateMode});
  const f=getFilter();
  if(state.page==='discover'){
    if(state.scanId) p.set('scan',state.scanId);
    else{
      for(const [key,value] of Object.entries({preset:f.preset,start:f.start,end:f.end,timezone:f.timezone,location:f.location,score:f.minScore,budget:f.budget,currency:f.currency,unit:f.unit})) if(value) p.set(key,value);
      for(const [key,values] of [['category',f.categories],['source',f.sources],['type',f.types],['exclude',f.exclude]]) for(const x of values) p.append(key,x);
      if(f.urgent)p.set('urgent','1');
      if(f.contact)p.set('contact','1');
      if(f.includeUnknownLocation===false)p.set('unknownLocation','0');
    }
    if($('[name=employment-results]')?.checked)p.set('employment','1');
    if($('[name=new-results]')?.checked)p.set('new','1');
  }
  if(state.page==='saved') p.set('saved','1');
  if(state.page==='pipeline') p.set('stage',state.stage);
  if(state.query) p.set('q',state.query);
  return p;
}
function resultsShell(){
  return '<div class="results-head" id="results-heading"><h2>'+(state.page==='discover'?'Opportunities':state.page==='saved'?'Shortlist':h(state.stage))+'</h2><div class="results-tools">'+
    '<input class="search-input" id="result-search" type="search" style="width:min(205px,55vw)" aria-label="Search opportunities" placeholder="Search opportunities" value="'+h(state.query)+'">'+
    select('result-sort',{newest:'Newest first',score:'Highest score'},state.sort)+btn('CSV','data-export="csv"','tiny')+btn('JSON','data-export="json"','tiny')+btn('Research existing results','data-research-batch','tiny')+'</div></div>'+
    (state.page==='discover'?'<div class="row" style="margin-bottom:10px">'+checkbox('new-results','1','New in this scan',false)+checkbox('employment-results','1','Separate employment view',false)+checkbox('unverified-results','1','Show unverified dates',state.showUnverified)+'</div>':'')+
    '<div id="results" class="stack" aria-live="polite"></div>';
}
async function refreshResults(){
  if (!activeResultPage()||!$('#results')) return;
  const seq=++listSeq,showUnverified=state.page==='discover'&&state.showUnverified;
  try {
    const [rows,unverified]=await Promise.all([request('/api/opportunities?'+params(state.page==='discover'?'verified':'all')),showUnverified?request('/api/opportunities?'+params('unverified')):[]]);
    if (seq!==listSeq||!$('#results')) return;
    state.results=rows;
    state.unverified=unverified;
    const completed=state.scan&&!['queued','running'].includes(state.scan.state);
    $('#results').innerHTML=(rows.length?rows.map(oppCard).join(''):'<section class="panel">'+empty(state.page==='discover'?(completed?'No verified results for this view':'No matching records yet'):'No opportunities here',
      state.page==='discover'?(completed?'Try another posting window, source, or service. Check the scan log for coverage and errors.':'Run a scan or adjust the posting date and filters.'):'Save an opportunity or move it to this stage from its detail view.')+'</section>')+
      (showUnverified?'<div class="results-head"><h2>Publication date unverified</h2></div>'+ (unverified.length?unverified.map(oppCard).join(''):'<section class="panel">'+empty('No unverified records','Strict dated results are listed separately above.')+'</section>'):'');
  }catch(error){if(seq===listSeq&&$('#results'))$('#results').innerHTML='<div class="msg error">'+h(error.message)+'</div>';}
}
function discover(){
  return pageTitle('Discovery workspace','Discover opportunities','Choose the original posting window and the services and sources you want to search.')+
    '<div id="scan-progress"></div>'+
    panel('Scan configuration','Quick uses fast enabled sources. Comprehensive uses all enabled sources. Targeted uses the selection below.',scanForm())+resultsShell();
}
function simpleResults(page){
  return pageTitle('Opportunity management',page==='saved'?'Saved opportunities':'Opportunity pipeline',page==='saved'?'Your shortlist across all scans. Open an opportunity to keep notes and update its stage.':'Track which requests are ready to review, contacted, won, or archived.')+
    (page==='pipeline'?'<div class="choice">'+state.boot.stages.map(s=>btn(h(s)+' · '+(state.boot.metrics.pipeline.find(x=>x.stage===s)?.count||0),'data-stage="'+h(s)+'"',state.stage===s?'primary tiny':'tiny')).join('')+'</div>':'')+resultsShell();
}
function sources(){
  const b=state.boot;
  return pageTitle('Workspace settings','Sources','Enable connectors, configure company boards, and test real retrieval.')+
    '<form id="sources-form"><div class="source-list">'+Object.entries(b.sourceInfo).map(([key,x])=>{
      const health=b.sourceHealth[key]||{};
      return '<section class="panel pad"><div class="row between"><h3>'+h(x.name)+'</h3>'+badge(health.status||'Unknown',health.status==='Connected and working'?'green':'amber')+'</div>'+
        '<p><strong>'+h(x.method)+'</strong><br>'+h(x.coverage)+'</p>'+
        detailsList([['Freshness',h(x.freshness)],['Date reliability',h(x.date)],['Filters',h(x.filters)],['Limits',h(x.limits)],['Cost',h(x.cost)],['Last success',h(format(health.succeeded,true))],['Last attempt',h(format(health.attempted,true))],
          ['Latest error',h(health.error||'—')],['Average runtime',health.averageMs==null?'—':h(Math.round(health.averageMs/100)/10+' seconds')],['Scan outcomes',health.scans?h(health.scans+' runs · '+health.failures+' failed · '+health.duplicates+' duplicates · '+health.qualified+' qualified'):'—']])+
        (boardKeys.includes(key)?field('Configure board slugs','<input name="board-'+key+'" value="'+h((b.prefs.boards?.[key]||[]).join(', '))+'" placeholder="'+(key==='lever'?'company, eu:company':'company, another-company')+'">'):'')+
        (key==='apify'?'<p class="meta">Setup requires APIFY_API_TOKEN as a Site secret, APIFY_DATASET_ID or APIFY_TASK_ID, and APIFY_ALLOWED_HOSTS for the original job links. '+external('https://console.apify.com/','Open Apify Console')+'</p>':'')+
        '<div class="row form-actions">'+checkbox('sources',key,'Enabled',b.prefs.sources.includes(key))+btn('Test connection','data-test-source="'+key+'"','tiny')+'</div></section>';
    }).join('')+'</div>'+
    '<div class="row form-actions" style="margin-bottom:18px"><button class="button primary">Save source settings</button></div></form>'+
    panel('Other platforms','Access or implementation is required before a platform can run.',table(['Platform','Status'],Object.entries(b.unsupported).map(([key,value])=>[h(key),h(value)])));
}
function analytics(){
  const m=state.boot.metrics,s=m.summary,c=m.coverage;
  const stats=[['Discovered today',s.discoveredToday],['Duplicates excluded',c.duplicates],['Successful source runs',c.successful],['Failed source runs',c.failed],['Partial source runs',c.partial],['Currently contacted',s.contacted],['Currently won',s.won]];
  return pageTitle('Workspace reporting','Analytics','Counts reflect saved scan activity and recorded pipeline status. Source runs can include repeated postings.')+
    '<div class="stat-grid">'+stats.map(([k,n])=>'<div class="stat"><div class="stat-label">'+h(k)+'</div><strong>'+Number(n||0)+'</strong><small>'+ (k==='Discovered today'?'In your timezone · dated requests':'All recorded scans or requests')+'</small></div>').join('')+'</div>'+
    '<div class="split">'+panel('Service categories','One request can match multiple services.',m.category.length?'<div class="pad bars">'+m.category.map(x=>'<div><div class="row between"><strong>'+h(state.boot.services[x.category]||x.category)+'</strong><span>'+x.count+'</span></div><div class="track"><span style="width:'+Math.round(x.count*100/m.category[0].count)+'%"></span></div></div>').join('')+'</div>':empty('No category data','Counts will appear when scans qualify dated requests.'))+
    panel('Source effectiveness','Candidate counts are before cross-source deduplication.',m.sourcePerformance.length?table(['Source','Runs','Complete','Raw','Matches'],m.sourcePerformance.map(x=>[h(labelSource(x.source)),x.runs,x.completed,x.raw,x.qualified])):empty('No source results','Run a scan to compare source outcomes.'))+'</div>';
}
function settings(){
  const {prefs:p,scheduler}=state.boot;
  return pageTitle('Workspace settings','Settings','Set scan defaults, posting-date timezone and scoring weights.')+
    panel('Scan preferences','Applies to new scans and dashboard time labels.','<form id="settings-form" class="pad"><div class="grid-form">'+
    field('Default timezone','<input name="timezone" value="'+h(p.timezone)+'" required>')+
    field('Max results per scan view','<input name="limit" type="number" min="1" max="100" value="'+p.limit+'" required>')+
    field('Default location','<input name="location" value="'+h(p.location)+'" placeholder="Worldwide">')+
    '<div class="wide"><h3>Default service filters</h3><div class="choice">'+Object.entries(state.boot.services).map(([key,title])=>checkbox('services',key,title,p.services.includes(key))).join('')+'</div></div>'+
    '<div class="wide"><h3>Scoring weights</h3><small>Weights are normalized to 100 points.</small></div>'+
    Object.entries(p.weights).map(([key,value])=>field(pretty(key),'<input name="weight-'+key+'" type="number" min="0" max="100" value="'+value+'" required>')).join('')+
    '<div class="wide"><h3>Scheduled scans</h3><small>'+(scheduler?'A background scheduler is available.':'Requires a separately running scheduler. Manual scans are available.')+'</small></div>'+
    field('Local times · comma separated','<input name="times" value="'+h((p.schedule?.times||[]).join(', '))+'" placeholder="08:00, 17:00">',true)+
    '<div class="wide">'+checkbox('scheduled','1','Enable scheduled scans',p.schedule?.enabled===true)+'</div></div><div class="form-actions"><button class="button primary">Save settings</button></div></form>')+
    panel('Intelligence','No model key is needed for scans.','<div class="pad">'+badge('Rules-based qualification active','green')+'<p style="margin-top:8px">Use ChatGPT Work for optional research and import the evidence here.</p></div>');
}
function integrations(){
  const i=state.boot.integration;
  return pageTitle('Workspace settings','Integrations','Use the REST interface to run scans, retrieve evidence and queue reviewed handoffs from Hermes Agent or Rusty OS.')+
    panel('Integration health','Collection and research run through separate paths.','<div class="pad">'+detailsList([
      ['Native model access',badge(i.nativeChatGPT?'Available':'Unavailable for this Site','amber')],
      ['ChatGPT Work handoff',badge('Copy / import available','green')],
      ['Private Site MCP',badge(i.siteMcp?'Connect in ChatGPT if available':'Self-hosted · manual handoff','blue')],
      ['Scan qualification',badge('Rules active','green')],
      ['Automatic AI enrichment',badge('Not configured','amber')],
      ['Apify job listings',badge(i.apify?'Configured for retrieval':'Dataset or task setup needed',i.apify?'blue':'amber')],
      ['Firecrawl evidence',badge(i.firecrawl?'Configured · runs on click':'Not configured','blue')]])+'<div class="form-actions">'+btn('Research existing results','data-research-batch','tiny')+'</div></div>')+
    panel('Agent API','Configure an owner-scoped token to enable external access.','<div class="pad"><pre class="code">POST /api/scans\nGET  /api/scans/{id}\nGET  /api/opportunities?scan={id}\nGET  /api/export?scan={id}&amp;format=json\nGET  /api/integration/events\nPOST /api/integration/webhook\nPOST /api/opportunities/{id}/handoff</pre><p>Open an opportunity to approve a company research, CRM review, proposal draft, or lead review handoff. Agents can read approved events. Outreach text stays copy-only.</p></div>');
}
async function render(){
  if(!state.boot) return;
  const key=location.hash.slice(1).split('?')[0];
  state.page=Object.hasOwn(pages,key)?key:'overview';
  nav();
  const content={overview,discover,saved:()=>simpleResults('saved'),pipeline:()=>simpleResults('pipeline'),
    history:()=>pageTitle('Discovery workspace','Scan history','Inspect posting windows, source coverage, retries and results.')+panel('Scan activity','Latest 60 scan runs.',state.boot.metrics.recent.length?state.boot.metrics.recent.map(rowScan).join(''):empty('No scans recorded','Run a scan from Discover.')),
    sources,analytics,settings,integrations};
  main.innerHTML=content[state.page]();
  fillDate();
  updateScanControls();
  showScanProgress();
  if (activeResultPage()) await refreshResults();
}
function openDialog(content){
  dialogBody.innerHTML=content;
  if(!dialog.open)dialog.showModal();
}
function dialogHead(title){return '<div class="dialog-head"><strong>'+h(title)+'</strong>'+btn('Close','data-close','tiny')+'</div>';}
function detailsList(entries){return '<dl class="detail-list">'+entries.map(([key,value])=>'<dt>'+h(key)+'</dt><dd>'+value+'</dd>').join('')+'</dl>';}
async function viewDetail(id){
  state.detailId=id;
  if(!dialog.open)openDialog(dialogHead('Opportunity details')+'<div class="loading">Loading opportunity…</div>');
  try{
    const x=await request('/api/opportunities/'+id);
    if(state.detailId!==id||!dialog.open)return;
    const a=x.analysis,d=x.data;
    const imported=x.activity.filter(e=>e.kind==='research.work_imported');
    const scraped=x.activity.filter(e=>e.kind==='research.firecrawl_completed');
    openDialog(dialogHead('Opportunity details')+'<div class="dialog-content"><div class="row">'+badge(labelSource(d.source),'blue')+badge(a.type)+badge(x.stage)+'</div>'+
      '<h2 style="margin:8px 0">'+h(x.title)+'</h2><div class="row" style="margin-bottom:12px">'+external(d.url,'Open original request')+btn(x.saved?'Remove from saved':'Save opportunity','data-save="'+h(id)+'" data-saved="'+x.saved+'"','tiny')+'</div>'+
      panel('Original request','Excerpt from the original source','<div class="pad"><blockquote>'+h(d.text||d.title)+'</blockquote>'+detailsList([
        ['Published',h(x.posted_at?format(x.posted_at,true):x.post_day||'Date unverified')],['Raw date and timezone',h(d.publication.raw||'Unavailable')+' · '+h(d.publication.zone||'Timezone unavailable')],
        ['Last updated',h(format(x.last_updated,true))],['First discovered',h(format(x.discovered_at,true))],['Last checked',h(format(x.checked_at,true))],['Budget',h(a.budget?.evidence||'No advertised budget found')],['Location',h(a.location||'Eligibility unverified')]])+'</div>')+
      panel('Qualification and score',a.method==='rules'?'Rules-based assessment':'Archived analysis','<div class="pad"><h3>'+x.score+' / 100</h3>'+
      (a.confidence!==null?'<p>Classification confidence '+Math.round(a.confidence*100)+'%</p>':'')+
      '<p><strong>Requirement</strong> '+h(a.requirement)+'</p><p><strong>Business problem</strong> '+h(a.businessProblem||'Review the quoted request.')+'</p><p><strong>Intent evidence</strong> '+h(a.aiEvidence||a.intentEvidence)+'</p><p><strong>Suggested solution</strong> '+h(a.solution)+'</p>'+
      detailsList(Object.entries(x.scoring.components).map(([k,v])=>[pretty(k)+' '+v.points+' / '+v.max,h(v.reason)]))+'</div>')+
      panel('Company and evidence','Public information attributed to the source','<div class="pad">'+detailsList([['Company / poster',h(x.company||d.poster||'Not found')+(x.company?' · source-listed':'')],['Company website',d.website?external(d.website,d.website)+' · source-listed':'Not verified'],['Public business phone','Not found']])+
      (a.contact.length?a.contact.map(c=>'<div class="activity"><strong>'+h(c.label)+'</strong><br>'+external(c.url,c.value)+' '+btn('Copy','data-copy="'+h(c.value)+'"','tiny')+'</div>').join(''):'<p class="activity">No public contact details found.</p>')+
      x.activity.filter(event=>event.kind==='research.completed').flatMap(event=>event.data.evidence.map(item=>'<div class="activity"><strong>'+h(item.field)+'</strong><br>'+external(item.url,item.value)+' · submitted by an authorized research agent</div>')).join('')+
      x.references.map(ref=>'<div class="activity">'+external(ref.url,labelSource(ref.source))+' · first seen '+h(format(ref.first_seen,true))+'</div>').join('')+'</div>')+
      panel('Research status',imported.length||scraped.length?'Evidence available for review':'Ready for optional research','<div class="pad"><div class="row">'+btn('Prepare Work packet','data-research-one="'+h(id)+'"','tiny')+(state.boot.integration.firecrawl&&d.website?btn('Fetch company evidence','data-firecrawl="'+h(id)+'"','tiny'):'')+'</div>'+
      imported.map(e=>'<div class="activity"><strong>Work import · '+h(format(e.created_at,true))+'</strong>'+
        e.data.facts.map(item=>'<p>'+h(item.field)+' · '+external(item.url,item.value)+'</p><blockquote>'+h(item.quote)+'</blockquote>').join('')+
        e.data.interpretations.map(item=>'<p><strong>Interpretation · '+h(item.field)+'</strong> '+h(item.value)+'</p>').join('')+'</div>').join('')+
      scraped.map(e=>'<div class="activity">'+external(e.data.url,'Company page excerpt')+'<blockquote>'+h(e.data.excerpt)+'</blockquote></div>').join('')+'</div>')+
      panel('Pipeline and notes','Changes are saved to this workspace.','<div class="pad"><form id="pipeline-form" data-id="'+h(id)+'"><div class="grid-form">'+field('Stage',select('record-stage',Object.fromEntries(state.boot.stages.map(s=>[s,s])),x.stage))+
      field('Tags','<input name="tags" value="'+h(x.tags.join(', '))+'" placeholder="Comma separated">')+'<div class="row"><button class="button primary tiny">Save updates</button></div></div></form>'+
      '<form id="note-form" data-id="'+h(id)+'" class="form-part">'+field('Add a note','<textarea name="note" rows="2" maxlength="3000" required></textarea>')+'<div class="form-actions"><button class="button tiny">Add note</button></div></form>'+
      x.notes.map(n=>'<div class="activity"><p>'+h(n.body)+'</p><small>'+h(format(n.created_at,true))+'</small></div>').join('')+
      (x.activity.length?'<details><summary>Activity history</summary>'+x.activity.map(e=>'<div class="activity">'+h(e.kind)+' · '+h(e.data.stage||e.data.task||'')+' · '+h(format(e.created_at,true))+'</div>').join('')+'</details>':'')+'</div>')+
      panel('Copy-only outreach angle','Review and edit before contacting the poster.','<div class="pad"><p>'+h(x.outreach)+'</p><div class="form-actions">'+btn('Copy outreach draft','data-copy="'+h(x.outreach)+'"','tiny')+'</div></div>')+
      panel('Agent handoff','Approving writes an event for an authorized agent to retrieve.','<form id="handoff-form" data-id="'+h(id)+'" class="pad"><div class="row">'+field('Task',select('task',{company_research:'Company research',crm_review:'CRM review',proposal_draft:'Proposal draft',lead_review:'Lead review'},'company_research'))+
      '<button class="button tiny">Approve handoff</button></div></form>')+'</div>');
  }catch(error){if(state.detailId===id&&dialog.open)dialogBody.innerHTML=dialogHead('Opportunity details')+'<div class="pad msg error">'+h(error.message)+'</div>';}
}
async function showResearch(ids) {
  state.detailId=null;
  openDialog(dialogHead('Research with ChatGPT Work')+'<div class="loading">Preparing research workspace…</div>');
  try {
    const packet=ids.length?await request('/api/research/packet','POST',{ids}):null;
    if(!dialog.open)return;
    openDialog(dialogHead('Research with ChatGPT Work')+'<div class="dialog-content">'+
      '<p>'+ (packet?'Copy the packet and paste it into a Work chat. Review the sources in the returned JSON before importing it.':'Select one or more opportunities in Discover or Saved to build a packet. You can also import previously returned research here.')+'</p>'+
      (packet?'<div class="form-actions row">'+btn('Copy research packet','data-copy-packet','primary tiny')+
        '<a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" class="button tiny">Open ChatGPT ↗</a></div>'+
        field('Research packet','<textarea id="work-packet" rows="6" readonly>'+h(JSON.stringify(packet,null,2))+'</textarea>'):'')+
      '<form id="research-import" class="form-part">'+field('Paste returned JSON','<textarea name="research" rows="6" required></textarea>')+
      '<div class="form-actions"><button class="button primary">Import research</button></div></form></div>');
  }catch(error){openDialog(dialogHead('Research with ChatGPT Work')+'<div class="pad msg error">'+h(error.message)+'</div>');}
}
async function viewScan(scanId){
  state.detailId=null;
  openDialog(dialogHead('Scan details')+'<div class="loading">Loading scan…</div>');
  try{
    const scan=await request('/api/scans/'+scanId);
    if(!dialog.open||state.detailId)return;
    openDialog(dialogHead('Scan details')+'<div class="dialog-content">'+scanLog(scan,true)+btn('View scan results','data-use-scan="'+h(scanId)+'"','primary')+'</div>');
  }catch(error){notify(error.message);}
}
function setScanId(id){
  state.scanId=id;
  try{
    if(id)sessionStorage.setItem('scout.scan',id);
    else sessionStorage.removeItem('scout.scan');
  }catch{/* Polling works without browser storage. */}
}
async function poll(id,force=false){
  clearTimeout(state.timer);
  if (!id||id!==state.scanId) return;
  try {
    const record=await request('/api/scans/'+id);
    if(id!==state.scanId)return;
    const wasActive=state.scan&&['queued','running'].includes(state.scan.state);
    state.scan=record;
    state.scanError=null;
    const active=['queued','running'].includes(record.state);
    nav();
    showScanProgress();
    if(state.page==='discover')await refreshResults();
    if(active)state.timer=setTimeout(()=>poll(id),2500);
    else if(wasActive||force){await boot();if(state.page!=='discover')await render();}
  }catch(error){
    if(id!==state.scanId)return;
    state.scanError='Could not refresh scan status. Retrying. '+error.message;
    showScanProgress();
    state.timer=setTimeout(()=>poll(id),6000);
  }
}
async function mutate(path,method,data,refreshDetail=false){
  await request(path,method,data);
  await boot();
  if(refreshDetail&&dialog.open&&state.detailId)await viewDetail(state.detailId);
  if(activeResultPage())await refreshResults();
  else if(!dialog.open)await render();
}
function go(page){if(location.hash==='#'+page)render();else location.hash=page;}
function scrollToScan(){
  $('#scan-progress')?.scrollIntoView({block:'start'});
}
async function launchScan(){
  if(state.scanSubmitting||scanActive())return;
  state.filter=readFilter();
  state.scanSubmitting=true;
  state.scanError=null;
  state.scan=null;
  updateScanControls();
  showScanProgress();
  scrollToScan();
  try{
    const job=await request('/api/scans','POST',state.filter);
    setScanId(job.id);
    await poll(job.id,true);
  }catch(error){
    state.scanError=error.message;
  }finally{
    state.scanSubmitting=false;
    updateScanControls();
    showScanProgress();
  }
}
document.addEventListener('click',async e=>{
  const el=e.target.closest('button');
  if(!el)return;
  const {go:page,detail,scan,save,saved,export:format,cancel,useScan,stage,copy}=el.dataset;
  try{
    if(el.id==='top-scan'){
      if(state.page!=='discover')go('discover');
      else if(scanActive())scrollToScan();
      else $('#scan-form')?.requestSubmit();
      return;
    }
    if('researchBatch' in el.dataset){await showResearch([...researchSelected]);return;}
    if(el.dataset.researchOne){await showResearch([el.dataset.researchOne]);return;}
    if('copyPacket' in el.dataset){await navigator.clipboard.writeText($('#work-packet').value);notify('Research packet copied.');return;}
    if(el.dataset.testSource){
      el.disabled=true;el.textContent='Testing…';
      try{const r=await request('/api/sources/'+el.dataset.testSource+'/test','POST',{});await boot();await render();notify(r.status==='working'?'Retrieved '+r.retrieved+' records.':r.error);}
      finally{el.disabled=false;el.textContent='Test connection';}
      return;
    }
    if(el.dataset.firecrawl){
      el.disabled=true;
      try{await request('/api/opportunities/'+el.dataset.firecrawl+'/research','POST',{});await viewDetail(el.dataset.firecrawl);notify('Public evidence added.');}
      finally{el.disabled=false;}
      return;
    }
    if(page){go(page);return;}
    if('close' in el.dataset){dialog.close();return;}
    if('scanResults' in el.dataset){$('#results-heading')?.scrollIntoView({block:'start'});return;}
    if(detail){await viewDetail(detail);return;}
    if(scan){await viewScan(scan);return;}
    if(useScan){dialog.close();setScanId(useScan);state.scan=null;state.filter=null;go('discover');await poll(useScan,true);return;}
    if(stage){state.stage=stage;await render();return;}
    if(save){await mutate('/api/opportunities/'+save,'PATCH',{saved:saved!=='true'},true);notify(saved==='true'?'Removed from saved.':'Opportunity saved.');return;}
    if(cancel){await request('/api/scans/'+cancel+'/cancel','POST',{});if(state.scanId===cancel)await poll(cancel,true);if(dialog.open&&!state.detailId)await viewScan(cancel);return;}
    if(format){const p=params(state.page==='discover'?'verified':'all');p.set('format',format);location.href='/api/export?'+p;return;}
    if(copy){await navigator.clipboard.writeText(copy);notify('Copied.');return;}
    if('savePreset' in el.dataset){
      const name=$('#scan-form').elements.presetName.value,options=readFilter();
      await request('/api/presets','POST',{name,options});state.filter=options;await boot();await render();notify('Filter preset saved.');
    }
  }catch(error){notify(error.message);}
});
let typing;
document.addEventListener('input',e=>{
  if(e.target.id==='result-search'){state.query=e.target.value;clearTimeout(typing);typing=setTimeout(refreshResults,240);}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.name==='research-select'){
    if(t.checked&&researchSelected.size>=10){t.checked=false;notify('Select up to ten opportunities.');return;}
    if(t.checked)researchSelected.add(t.value);else researchSelected.delete(t.value);
    return;
  }
  if(t.id==='load-preset'){
    const p=state.boot.presets.find(x=>x.id===t.value);
    if(p){state.filter=JSON.parse(p.options);render().catch(error=>notify(error.message));}
    return;
  }
  if(t.closest('#scan-form')){
    fillDate();
    state.filter=readFilter();
    if(!state.scan||!['queued','running'].includes(state.scan.state)){
      setScanId(null);state.scan=null;state.scanError=null;
      showScanProgress();
      if($('#scan-form').checkValidity())refreshResults();
    }
    return;
  }
  if(t.id==='result-sort'){state.sort=t.value;refreshResults();}
  if(t.name==='unverified-results'){state.showUnverified=t.checked;refreshResults();}
  if(['employment-results','new-results'].includes(t.name))refreshResults();
});
document.addEventListener('submit',async e=>{
  const form=e.target;
  if(!['scan-form','settings-form','sources-form','pipeline-form','note-form','handoff-form','research-import'].includes(form.id))return;
  e.preventDefault();
  if(form.id==='scan-form'){await launchScan();return;}
  const submit=form.querySelector('button[type="submit"]')||form.querySelector('button:not([type])');
  if(submit)submit.disabled=true;
  const fd=new FormData(form);
  try{
    if(form.id==='research-import'){
      let result;
      try{result=JSON.parse(String(fd.get('research')));}catch{throw new Error('Paste valid JSON without Markdown fences.');}
      const r=await request('/api/research/import','POST',result);dialog.close();notify('Research saved for '+r.imported+' opportunity record(s).');
    }else if(form.id==='sources-form'){
      await mutate('/api/settings','PATCH',{sources:fd.getAll('sources'),boards:Object.fromEntries(boardKeys.map(key=>[key,String(fd.get('board-'+key)||'').split(',')]))});state.filter=null;notify('Sources updated.');
    }else if(form.id==='settings-form'){
      const data={timezone:fd.get('timezone'),location:fd.get('location'),limit:Number(fd.get('limit')),services:fd.getAll('services'),
        weights:Object.fromEntries(Object.keys(state.boot.prefs.weights).map(key=>[key,Number(fd.get('weight-'+key))])),
        schedule:{enabled:fd.has('scheduled'),times:String(fd.get('times')).split(',').map(x=>x.trim()).filter(Boolean)}};
      await mutate('/api/settings','PATCH',data);state.filter=null;notify('Settings saved.');
    }else if(form.id==='pipeline-form'){
      await mutate('/api/opportunities/'+form.dataset.id,'PATCH',{stage:fd.get('record-stage'),tags:String(fd.get('tags')).split(',')},true);
      notify('Pipeline updated.');
    }else if(form.id==='note-form'){
      await mutate('/api/opportunities/'+form.dataset.id+'/notes','POST',{body:fd.get('note')},true);notify('Note saved.');
    }else{
      await request('/api/opportunities/'+form.dataset.id+'/handoff','POST',{task:fd.get('task'),approved:true});await viewDetail(form.dataset.id);notify('Handoff approved.');
    }
  }catch(error){notify(error.message);}
  finally{if(submit)submit.disabled=false;}
});
window.addEventListener('hashchange',()=>render().catch(error=>notify(error.message)));
dialog.addEventListener('close',()=>{state.detailId=null;});
(async()=>{
  try {
    await boot();
    let recentScan=null;
    try{recentScan=sessionStorage.getItem('scout.scan');}catch{/* Storage can be unavailable in embedded browsers. */}
    setScanId(state.boot.metrics.active||recentScan);
    await render();
    if(state.scanId)await poll(state.scanId);
  }catch(error){
    main.innerHTML='<div class="msg error"><strong>Workspace unavailable</strong><p>'+h(error.message)+'</p><p>Open the private Site from your ChatGPT workspace and reload.</p></div>';
  }
})();
