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
if(!env.PHOTO_OCR_URL && existsSync(python)) {
 const port=await new Promise((resolve,reject)=>{const socket=createServer();socket.once('error',reject);socket.listen(0,'127.0.0.1',()=>{const port=socket.address().port;socket.close(()=>resolve(port));});});
 env.PHOTO_OCR_URL=`http://127.0.0.1:${port}`;
 // The optional cloud reader stays off unless explicitly enabled for this app.
 const ocrEnv={...env,PYTHONPATH:resolve(root,'카메라기능+한국어카드'),OPENAI_API_KEY:env.PHOTO_OCR_USE_CLOUD==='1'?(env.OPENAI_API_KEY || ''):''};
 launch(python,['-m','uvicorn','seoulution_photo.api:app','--host','127.0.0.1','--port',String(port),'--no-access-log'],ocrEnv);
 let ready=false;
 for(let attempt=0;attempt<100 && !stopping;attempt++) {
  try{const response=await fetch(env.PHOTO_OCR_URL+'/openapi.json');if(response.ok){ready=true;break;}}catch{}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 if(!ready){console.error('OCR service could not start. Run npm run setup:ocr.');stop(1);}
} else if(!env.PHOTO_OCR_URL) console.log('Camera recognition needs npm run setup:ocr. Route demo remains available.');
if(!stopping) launch(process.execPath,['server/index.mjs',...process.argv.slice(2)],env);
