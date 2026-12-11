import { validateFacilities } from '../../src/shared/facilities.js';
import { distanceToRoute } from '../../src/features/navigation/gps.js';
const keywords={tourist:'관광안내소',police:'파출소',hospital:'병원'};
export async function searchServiceFacilities(input, {fetcher=fetch,key=process.env.KAKAO_REST_API_KEY}={}) {
  if(!key) throw new Error('SERVICE_NOT_CONFIGURED');
  // Sample the remaining corridor, then reject hits outside it. These are facility searches, not walking routes.
  const points=[input.anchor,input.geometry[Math.floor(input.geometry.length/2)],input.geometry.at(-1)];
  const unique=points.filter((p,i)=>points.findIndex(q=>distanceToRoute(p,[q,q])<500)===i);
  const documents=await Promise.all(unique.map(async point=>{
    const url=new URL('https://dapi.kakao.com/v2/local/search/keyword.json');
    url.search=new URLSearchParams({query:keywords[input.category],x:String(point[0]),y:String(point[1]),radius:'2000',size:'15',sort:'distance',...(input.category==='hospital'?{category_group_code:'HP8'}:{})});
    try {
      const response=await fetcher(url,{headers:{Authorization:`KakaoAK ${key}`},signal:AbortSignal.timeout(8000)});
      if(!response.ok) throw new Error('UPSTREAM_UNAVAILABLE');
      const data=await response.json();
      if(!Array.isArray(data.documents)) throw new Error('INVALID_UPSTREAM_DATA');
      return data.documents;
    } catch(error) { throw new Error(error.message==='INVALID_UPSTREAM_DATA'?error.message:'UPSTREAM_UNAVAILABLE'); }
  }));
  const seen=new Set();
  const facilities=documents.flat().filter(p=>{
    if(typeof p.id!=='string' || seen.has(p.id)) return false;
    seen.add(p.id);
    return input.category==='police'?/파출소|지구대/.test(p.category_name || ''):input.category==='tourist'?/관광안내/.test((p.category_name || '')+' '+(p.place_name || '')):p.category_group_code==='HP8';
  }).map(p=>({id:`kakao:${p.id}`,name:p.place_name,address:p.road_address_name || p.address_name,coordinates:[Number(p.x),Number(p.y)]}));
  // Validate before filtering: malformed upstream records must never become plausible coordinates.
  validateFacilities({source:'kakao',facilities:facilities.slice(0,30)});
  const near=facilities.filter(p=>distanceToRoute(p.coordinates,input.geometry)<=1500).sort((a,b)=>distanceToRoute(a.coordinates,[input.anchor,input.anchor])-distanceToRoute(b.coordinates,[input.anchor,input.anchor])).slice(0,20);
  return validateFacilities({source:'kakao',facilities:near});
}
