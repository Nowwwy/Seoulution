import { validPoint, localized } from '../../src/shared/contracts.js';

const names = (ko, en, ja, zh) => ({ ko, en, ja, zh });
// Small explicit demo gazetteer; no geocoder or route is fabricated in service mode.
export const demoPlaces = [
  { id: 'myeongdong', name: names('명동','Myeongdong','明洞','明洞'), address: '서울특별시 중구 · 4호선 명동역', coordinates: [126.9864,37.5609], aliases: ['명동역','myeongdong station','ミョンドン'] },
  { id: 'seongsu', name: names('성수','Seongsu','聖水','圣水'), address: '서울특별시 성동구 · 2호선 성수역', coordinates: [127.0559,37.5446], aliases: ['성수역','seongsu station','ソンス'] },
  { id: 'ddp', name: names('동대문디자인플라자','Dongdaemun Design Plaza','東大門デザインプラザ','东大门设计广场'), address: '서울특별시 중구 을지로 · DDP', coordinates: [127.0094,37.5665], aliases: ['ddp','동대문','디디피'] },
  { id: 'gyeongbokgung', name: names('경복궁','Gyeongbokgung','景福宮','景福宫'), address: '서울특별시 종로구 사직로', coordinates: [126.9769,37.5796], aliases: ['경복궁역','palace','キョンボックン'] },
  { id: 'seoul-station', name: names('서울역','Seoul Station','ソウル駅','首尔站'), address: '서울특별시 용산구 한강대로', coordinates: [126.9707,37.5547], aliases: ['seoul','서울'] }
];
export function searchDemoPlaces(query, language) {
  const term = query.normalize('NFKC').trim().toLowerCase();
  return demoPlaces.filter(p => [...Object.values(p.name), ...p.aliases].some(n => n.toLowerCase().includes(term))).map(({ aliases, ...p }) => ({ ...p, label: localized(p.name, language) }));
}
export async function searchServicePlaces(query) {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) throw new Error('SERVICE_NOT_CONFIGURED');
  const url = new URL('https://dapi.kakao.com/v2/local/search/keyword.json');
  url.search = new URLSearchParams({ query, x: '126.997', y: '37.56', radius: '20000', size: '8' }).toString();
  try {
    const response = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data.documents)) throw new Error();
    return data.documents.map(p => ({ id: `kakao:${p.id}`, source:'kakao', kind:p.category_group_code==='SW8'?'rail':p.category_name?.includes('버스정류장')?'bus':'place', name: names(p.place_name,p.place_name,p.place_name,p.place_name), label: p.place_name, address: p.road_address_name || p.address_name, coordinates: [Number(p.x),Number(p.y)] })).filter(p => validPoint(p.coordinates) && typeof p.label === 'string');
  } catch { throw new Error('UPSTREAM_UNAVAILABLE'); }
}

// Public reverse geocoding for the short address of a station; failures never invent one.
const addressCache=new Map();
export async function shortAddress(coordinates) {
  if(!validPoint(coordinates))return '';
  const key=coordinates.map(n=>n.toFixed(4)).join(',');
  if(addressCache.has(key))return addressCache.get(key);
  const promise=(async()=>{
    try {
      const url=new URL('https://photon.komoot.io/reverse');url.search=new URLSearchParams({lon:coordinates[0],lat:coordinates[1],limit:5});
      const response=await fetch(url,{signal:AbortSignal.timeout(5000)});if(!response.ok)return '';
      const data=await response.json(),properties=(data.features || []).map(feature=>feature.properties || {});
      const p=properties.find(p=>p.street) || properties.find(p=>p.city || p.state || p.district) || {};
      return [...new Set([p.state,p.city,p.district,p.street,p.housenumber].filter(Boolean))].join(' ');
    }catch{return '';}
  })();
  addressCache.set(key,promise);if(addressCache.size>100)addressCache.delete(addressCache.keys().next().value);
  const address=await promise;if(!address)addressCache.delete(key);return address;
}
