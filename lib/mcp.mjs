import {ownerOf,response,readBody,decodeBody} from './api.mjs';
import {all} from './db.mjs';
import {researchPacket} from './research.mjs';

const protocol='2026-07-28';
const scoutTools=[
  {name:'scout_research_shortlist',description:'Read the signed-in owner’s saved opportunities for selecting public research targets. Returns titles, original source URLs and opportunity IDs.',
    inputSchema:{type:'object',properties:{limit:{type:'integer',minimum:1,maximum:20}},additionalProperties:false},annotations:{readOnlyHint:true}},
  {name:'scout_research_packet',description:'Prepare a research packet for up to ten explicitly selected opportunities. Returns original public evidence and the validated import format.',
    inputSchema:{type:'object',required:['ids'],properties:{ids:{type:'array',minItems:1,maxItems:10,items:{type:'string',pattern:'^[a-f0-9]{64}$'}}},additionalProperties:false},annotations:{readOnlyHint:true}},
];
export async function scoutMcp(req,env) {
  if(req.method!=='POST')return new Response('Method not allowed',{status:405,headers:{Allow:'POST'}});
  let rpc;
  const reply=(result,error)=>response({jsonrpc:'2.0',id:rpc?.id??null,...(error?{error}:{result})});
  try {rpc=decodeBody(await readBody(req));}catch{return reply(null,{code:-32700,message:'Invalid JSON'});}
  if(rpc.jsonrpc!=='2.0'||typeof rpc.method!=='string')return reply(null,{code:-32600,message:'Invalid request'});
  if(rpc.method==='server/discover')return reply({supportedVersions:[protocol],capabilities:{tools:{}},serverInfo:{name:'opportunity-scout',version:'2.0.0'}});
  if(rpc.method==='initialize')return reply({protocolVersion:protocol,capabilities:{tools:{}},serverInfo:{name:'opportunity-scout',version:'2.0.0'}});
  if(rpc.method==='notifications/initialized')return new Response(null,{status:202});
  if(rpc.method==='tools/list')return reply({tools:scoutTools});
  if(rpc.method!=='tools/call')return reply(null,{code:-32601,message:'Method not found'});
  const owner=ownerOf(req,env);
  if(!owner||!env.DB)return reply({isError:true,content:[{type:'text',text:'Authenticated workspace access is required.'}]});
  try {
    const {name,arguments:args={}}=rpc.params||{};
    if(!args||typeof args!=='object'||Array.isArray(args))throw new Error('Use an arguments object.');
    let result;
    if(name==='scout_research_shortlist'){
      const limit=Number.isInteger(args.limit)&&args.limit>=1&&args.limit<=20?args.limit:10;
      result=await all(env.DB,"SELECT id,title,company,score,json_extract(data,'$.url') url FROM opportunities WHERE owner=? AND saved=1 AND employment=0 ORDER BY checked_at DESC LIMIT ?",owner,limit);
    }else if(name==='scout_research_packet'){
      result=await researchPacket(env.DB,owner,args.ids);
    }else return reply(null,{code:-32602,message:'Unknown tool'});
    return reply({content:[{type:'text',text:JSON.stringify(result)}]});
  }catch(error){return reply({isError:true,content:[{type:'text',text:error.status?error.message:'Could not prepare the research packet.'}]});}
}
