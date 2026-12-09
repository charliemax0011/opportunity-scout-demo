import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {timingSafeEqual} from 'node:crypto';
import worker from '../dist/server/index.js';
import {sqlite} from '../lib/sqlite.mjs';
import {scheduled} from '../lib/api.mjs';

const dev=process.argv.includes('--dev');
const portArg=process.argv.indexOf('--port');
const hostArg=process.argv.indexOf('--host');
const port=Number(process.env.PORT||(portArg>=0?process.argv[portArg+1]:3000));
const host=process.env.BIND_HOST||(hostArg>=0?process.argv[hostArg+1]:'127.0.0.1');
const pass=process.env.SCOUT_PASSWORD;
if (!dev && (!pass||pass.length<16)) throw new Error('Set SCOUT_PASSWORD to a strong password of at least 16 characters.');
const localOwner=process.env.SCOUT_OWNER||'workspace-owner';
const db=sqlite(process.env.SCOUT_DB||(dev?'.scout-preview.sqlite':'opportunity-scout.sqlite'));
const env={...process.env,DB:db,LOCAL_OWNER:localOwner,AGENT_OWNER_ID:localOwner,SCHEDULER_ACTIVE:true};
const secret=Buffer.from('Basic '+Buffer.from('scout:'+pass).toString('base64'));
const token=Buffer.from('Bearer '+process.env.AGENT_TOKEN);
function compare(input,expected) {
  const incoming=Buffer.from(input||'');
  return incoming.length===expected.length&&timingSafeEqual(incoming,expected);
}
const server=createServer(async(req,res)=>{
  try{
    if(!dev&&!compare(req.headers.authorization,secret)&&!(process.env.AGENT_TOKEN&&compare(req.headers.authorization,token))){
      res.writeHead(401,{'WWW-Authenticate':'Basic realm="Opportunity Scout", charset="UTF-8"','Cache-Control':'no-store'});
      res.end('Authentication required.');
      return;
    }
    const base=process.env.PUBLIC_ORIGIN||'http://'+req.headers.host;
    const url=new URL(req.url,base);
    if(url.origin!==new URL(base).origin){res.writeHead(400);res.end();return;}
    const headers=new Headers(req.headers);
    headers.delete('oai-authenticated-user-id');
    headers.delete('oai-authenticated-user-email');
    const incoming=new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)&&{body:Readable.toWeb(req),duplex:'half'})});
    const output=await worker.fetch(incoming,env,{waitUntil(p){Promise.resolve(p).catch(error=>console.error('Background job failed:',error.message));}});
    res.writeHead(output.status,Object.fromEntries(output.headers));
    if(output.body)Readable.fromWeb(output.body).pipe(res);
    else res.end();
  }catch(error){console.error(error.message);if(!res.headersSent)res.writeHead(500);res.end('Request failed.');}
});
server.listen(port,host,()=>console.log('Opportunity Scout listening on http://'+host+':'+port));
let working=false;
const tick=async()=>{
  if(working)return;
  working=true;
  try{await scheduled(env);}catch(error){console.error('Scheduler:',error.message);}
  finally{working=false;}
};
const timer=setInterval(tick,20_000);
timer.unref();
tick();
