import {readFile,writeFile,mkdir,cp,rm} from 'node:fs/promises';

const dir=new URL('../dist/',import.meta.url);
await rm(dir,{recursive:true,force:true});
await mkdir(new URL('server/',dir),{recursive:true});
await mkdir(new URL('.openai/',dir),{recursive:true});
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
const ui={html:await read('web/index.html'),css:await read('web/styles.css'),js:await read('web/app.js')};
const paths=['lib/domain.mjs','lib/http.mjs','lib/connectors.mjs','lib/sources.mjs','lib/research.mjs','lib/db.mjs','lib/scans.mjs','lib/api.mjs','lib/mcp.mjs','worker/index.js'];
const modules=await Promise.all(paths.map(async path=>{
  const source=await read(path);
  return '\n// '+path+'\n'+source.replace(/^import .*;\r?\n/gm,'').replace(/^export (?=(?:async )?(?:function|const)\s)/gm,'');
}));
await writeFile(new URL('server/index.js',dir),'const ui = '+JSON.stringify(ui)+';\n'+modules.join('\n'));
await writeFile(new URL('.openai/hosting.json',dir),JSON.stringify({d1:'DB',r2:null,capabilities:['mcp']}));
await cp(new URL('../drizzle/',import.meta.url),new URL('.openai/drizzle/',dir),{recursive:true});
