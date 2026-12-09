import test from 'node:test';
import assert from 'node:assert/strict';
import {dateMatches,dateWindow,findBudget,plain,publication,qualify,score} from '../lib/domain.mjs';
import {parseWwr} from '../lib/sources.mjs';
import {validateResearchImport} from '../lib/research.mjs';
const now=Date.parse('2026-11-09T10:00:00Z');
const post={source:'wwr',title:'Looking for a freelance automation developer',text:'We need help to automate data transfers between forms and CRM using n8n. Budget: USD 500. Contact jobs@example.org. Remote worldwide.',url:'https://weworkremotely.com/remote-jobs/test-fixture',publication:publication('2026-11-09T04:00:00Z'),jobType:'contract'};
test('Lagos Today and Yesterday use half-open original-date intervals',()=>{
  const today=dateWindow({preset:'today'},now), yesterday=dateWindow({preset:'yesterday'},now);
  assert.equal(new Date(today.from).toISOString(),'2026-11-08T23:00:00.000Z');
  assert.equal(today.from,yesterday.until);
  for(const [iso,inToday,inYesterday] of [['2026-11-08T22:59:59Z',false,true],['2026-11-08T23:00:00Z',true,false],['2026-11-09T22:59:59Z',true,false],['2026-11-09T23:00:00Z',false,false]]){
    assert.equal(dateMatches(publication(iso),today),inToday);assert.equal(dateMatches(publication(iso),yesterday),inYesterday);
  }
});
test('date ranges preserve inclusive calendar days across DST',()=>{
  const w=dateWindow({timezone:'America/New_York',preset:'range',start:'2026-03-07',end:'2026-03-09'},now);
  assert.equal(w.until-w.from,71*3600000);
  assert.equal(dateMatches(publication('2026-03-09T23:59:59-04:00'),w),true);
  assert.equal(dateMatches(publication('2026-03-10T00:00:00-04:00'),w),false);
});
test('day precision uses conservative bounds and unresolved dates stay separate',()=>{
  const w=dateWindow({timezone:'Africa/Lagos',preset:'date',start:'2026-11-09'},now);
  assert.equal(dateMatches(publication('2026-11-09','Africa/Lagos'),w),true);
  assert.equal(dateMatches(publication('2026-11-09','UTC'),w),null);
  assert.equal(dateMatches(publication('2026-11-06','UTC'),w),false);
  for(const raw of ['yesterday','1 day ago','2026-11-09 10:00:00',null])assert.equal(dateMatches(publication(raw),w),null);
  assert.throws(()=>dateWindow({preset:'date',start:'2026-11-31'},now));
});
test('excluded services, employment and seller posts are distinguished',()=>{
  assert.equal(qualify({...post,title:'Looking for an SEO specialist',text:'We need SEO and graphic design.'}),null);
  assert.equal(qualify({...post,title:'Looking for an AI receptionist',text:'We need an AI receptionist and chatbot for the front desk.'}),null);
  assert.equal(qualify({...post,title:'Software developer for hire',text:'I am looking for work.'}),null);
  assert.equal(qualify({...post,title:'Full-stack software engineer',jobType:'employment'}).employment,true);
  const a=qualify(post);
  assert.equal(a.employment,false);
  assert.ok(a.categories.includes('automation'));
  assert.ok(a.categories.includes('crm'));
  assert.equal(a.budget.currency,'USD');
  assert.equal(a.contact[0].value,'jobs@example.org');
  const value=score(post,a,dateWindow({preset:'today'},now));
  assert.ok(value.total>0&&value.total<=100);
  assert.ok(value.components.intent.reason);
});
test('research validation separates facts from interpretations and requires evidence',()=>{
  const record={opportunityId:'a'.repeat(64),facts:[{field:'Company website',value:'Example',url:'https://example.org',quote:'Official company website'}],interpretations:[{field:'Service fit',value:'CRM integration'}]};
  const batch={schema:'opportunity-scout.research-results.v1',results:[record]};
  assert.equal(validateResearchImport(batch)[0].facts[0].url,'https://example.org/');
  assert.throws(()=>validateResearchImport({...batch,results:[{...record,facts:[{...record.facts[0],url:'javascript:alert(1)'}]}]}));
  assert.throws(()=>validateResearchImport({...batch,results:[record,record]}));
});
test('RSS validates feed shape and retains original date and contract flag',()=>{
  const [row]=parseWwr('<rss version="2.0"><channel><item><title>Example: Full-stack contractor</title><link>https://weworkremotely.com/remote-jobs/test-fixture</link><type>Contract</type><region>Anywhere in the World</region><description><![CDATA[<p>We need a full-stack contractor.</p>]]></description><pubDate>Mon, 09 Nov 2026 12:00:00 +0000</pubDate></item></channel></rss>');
  assert.equal(row.jobType,'contract');
  assert.equal(row.company,'Example');
  assert.equal(row.publication.ms,Date.parse('2026-11-09T12:00:00Z'));
  assert.throws(()=>parseWwr('<html>Access denied</html>'));
  assert.equal(findBudget('Budget: $30–50/hour').unit,'hourly');
});

test('source markup is decoded and application logistics do not create false service matches',()=>{
  assert.equal(plain('&lt;p&gt;Scope &amp;amp; timing&lt;/p&gt;&lt;script&gt;bad&lt;/script&gt;'),'Scope & timing');
  assert.equal(qualify({...post,title:'Full-Stack Engineer',text:'Part-time AI code evaluation. Review software generated by an AI system.'}),null);
  assert.equal(qualify({...post,title:'Freelance payment test',text:"We're a software testing company working on websites. No previous software testing experience is required."}),null);
  const accepted=qualify({...post,title:'Full-Stack Engineer',text:'We need a full-stack engineer to build a customer portal. If shortlisted, take a chatbot interview.'});
  assert.ok(accepted.categories.includes('webapp'));
  assert.ok(!accepted.categories.includes('chatbots'));
});
