import {api,scheduled} from '../lib/api.mjs';
import {scoutMcp} from '../lib/mcp.mjs';
import {ui} from './ui.generated.mjs';

const assets={
  '/': ['text/html; charset=utf-8', 'html'],
  '/assets/scout.css': ['text/css; charset=utf-8', 'css'],
  '/assets/scout.js': ['text/javascript; charset=utf-8', 'js'],
};
export default {
  async fetch(req,env,ctx) {
    const path=new URL(req.url).pathname;
    if(path==='/mcp')return scoutMcp(req,env);
    if (path.startsWith('/api/')) return api(req,env,ctx);
    const asset=assets[path];
    if (!asset || !['GET','HEAD'].includes(req.method)) return new Response('Not found',{status:404});
    return new Response(req.method==='HEAD'?null:ui[asset[1]],{headers:{
      'content-type':asset[0],
      'cache-control':'private, no-store',
      'x-content-type-options':'nosniff',
      'referrer-policy':'no-referrer',
      'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'",
    }});
  },
  scheduled(_event,env,ctx) {ctx.waitUntil(scheduled(env));},
};
