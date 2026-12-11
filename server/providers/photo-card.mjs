import { validatePhotoResult } from '../../src/features/recognition/photo-card.js';
const maxBytes=12*1024*1024;
export function photoInput(input) {
 if(!input || typeof input.image!=='string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(input.image) || input.image.length<100) throw new Error('INVALID_IMAGE');
 const raw=Buffer.from(input.image.slice(input.image.indexOf(',')+1),'base64');
 if(raw.length>maxBytes) throw new Error('BODY_TOO_LARGE');
 const c=input.context,l=c?.leg;
 if(!c || !['ko','en','ja','zh'].includes(c.lang) || !['platform','aboard'].includes(c.state) || !l || !['subway','bus'].includes(l.mode) || ['line','board','alight'].some(k=>typeof l[k]!=='string' || !l[k].trim() || l[k].length>100) || !Array.isArray(l.stops) || l.stops.length>250 || l.stops.some(s=>typeof s!=='string' || !s || s.length>100) || !/^(?:[0-9]{5})?$/.test(l.stopCode || '')) throw new Error('INVALID_INPUT');
 return {raw,mime:input.image.slice(5,input.image.indexOf(';')),context:{leg:{mode:l.mode,line:l.line,board:l.board,alight:l.alight,stops:l.stops,stopCode:l.stopCode || ''},state:c.state,lang:c.lang}};
}
export async function checkPhoto(input,{url=process.env.PHOTO_OCR_URL,fetcher=fetch}={}) {
 const parsed=photoInput(input);
 if(!url) throw new Error('SERVICE_NOT_CONFIGURED');
 let endpoint;
 try{endpoint=new URL(url);if(endpoint.protocol!=='https:' && !(endpoint.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(endpoint.hostname)))throw new Error();}catch{throw new Error('SERVICE_NOT_CONFIGURED');}
 endpoint.pathname='/api/photo-card/check';endpoint.search='';endpoint.hash='';
 const form=new FormData();form.set('photo',new Blob([parsed.raw],{type:parsed.mime}),'sign.'+parsed.mime.split('/')[1]);form.set('context',JSON.stringify(parsed.context));
 let response;
 try {response=await fetcher(endpoint,{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(90000)});}catch{throw new Error('UPSTREAM_UNAVAILABLE');}
 if(!response.ok) throw new Error([413,415,422].includes(response.status)?'INVALID_IMAGE':'UPSTREAM_UNAVAILABLE');
 let data;try{const text=await response.text();if(Buffer.byteLength(text)>100000)throw new Error();data=JSON.parse(text);}catch{throw new Error('INVALID_UPSTREAM_DATA');}
 return validatePhotoResult(data);
}
