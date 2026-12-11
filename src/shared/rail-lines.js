// Provider identifiers stay on the route. Resolve spelling variants for station lookups and labels.
const named = {
  '공항철도':['Airport Railroad','空港鉄道','机场铁路'],
  '경의중앙선':['Gyeongui–Jungang Line','京義・中央線','京义中央线'],
  '경춘선':['Gyeongchun Line','京春線','京春线'],
  '신분당선':['Shinbundang Line','新盆唐線','新盆唐线'],
  '경강선':['Gyeonggang Line','京江線','京江线'],
  '우이신설선':['Ui–Sinseol Line','牛耳新設線','牛耳新设线'],
  '서해선':['Seohae Line','西海線','西海线'],
  '수인분당선':['Suin–Bundang Line','水仁・盆唐線','水仁盆唐线'],
  '신림선':['Sillim Line','新林線','新林线'],
  '김포골드라인':['Gimpo Goldline','金浦ゴールドライン','金浦金线'],
  '의정부경전철':['Uijeongbu Light Rail','議政府軽電鉄','议政府轻轨'],
  '용인경전철':['Yongin EverLine','龍仁軽電鉄','龙仁轻轨'],
  '에버라인':['EverLine','エバーライン','爱宝线']
};
export function railLineKey(line) {
  const name=String(line ?? '').trim().replace(/^수도권\s*/, '');
  const number=name.match(/^(인천)?\s*(\d+)(?:호선)?$/);
  if (number) return (number[1] || '')+number[2]+'호선';
  const compact=name.replace(/[\s.．·ㆍ・-]+/gu,'');
  return Object.hasOwn(named,compact) ? compact : name;
}
export function railLineLabel(line, language) {
  const name=railLineKey(line);
  const number=name.match(/^(인천)?(\d+)호선$/);
  if (number) {
    const n=number[2], city=number[1];
    return {ko:(city || '')+n+'호선', en:(city?'Incheon ':'')+'Line '+n,
      ja:(city?'仁川':'')+n+'号線', zh:(city?'仁川':'')+n+'号线'}[language];
  }
  return named[name]?.[['en','ja','zh'].indexOf(language)] || name;
}
