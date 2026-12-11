import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
const root=fileURLToPath(new URL('../',import.meta.url));
const python=process.env.OCR_PYTHON || resolve(root,process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python');
const children=new Set(); let stopping=false;
function launch(command,args,env) {
 const child=spawn(command,args,{cwd:root,stdio:'inherit',env});children.add(child);
 child.on('error',error=>{console.error(error.message);stop(1);});
 child.on('exit',code=>{children.delete(child);if(!stopping) stop(code || 0);});return child;
}
function stop(code=0) {if(stopping)return;stopping=true;for(const child of children)child.kill('SIGTERM');process.exitCode=code;}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
let env={...process.env};
async function startPython(command,module,appDir,healthPath,childEnv) {
 const port=await new Promise((resolve,reject)=>{const socket=createServer();socket.once('error',reject);socket.listen(0,'127.0.0.1',()=>{const port=socket.address().port;socket.close(()=>resolve(port));});});
 const url='http://127.0.0.1:'+port;
 launch(command,['-m','uvicorn',module,'--app-dir',appDir,'--host','127.0.0.1','--port',String(port),'--no-access-log'],childEnv);
 for(let attempt=0;attempt<250 && !stopping;attempt++) {
  try { if((await fetch(url+healthPath)).ok) return url+'/'; } catch {}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw new Error('Could not start '+module+'. Check the Python dependencies.');
}
try {
 if(process.argv.includes('--service') && !env.NAVIGATION_URL && (env.ODSay_API_KEY || existsSync(resolve(root,'backend/.env')))) {
  const executable=env.NAVIGATION_PYTHON || (existsSync(python)?python:process.platform==='win32'?'python':'python3');
  env.NAVIGATION_URL=await startPython(executable,'app.main:app',resolve(root,'backend'),'/api/health',env);
 }
 if(!env.PHOTO_OCR_URL && existsSync(python)) {
  env.PHOTO_OCR_URL=await startPython(python,'seoulution_photo.api:app',resolve(root,'카메라기능+한국어카드'),'/openapi.json',
   {...env, PHOTO_CARD_OPENAI_KEY:env.OPENAI_API_KEY || '',
    OPENAI_API_KEY:env.PHOTO_OCR_USE_CLOUD==='1'?(env.OPENAI_API_KEY || ''):''});
 } else if(!env.PHOTO_OCR_URL) console.log('Camera recognition needs npm run setup:ocr.');
 if(!stopping) launch(process.execPath,['server/index.mjs',...process.argv.slice(2)],env);
} catch(error) {console.error(error.message);stop(1);}
