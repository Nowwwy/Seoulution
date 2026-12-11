export const stationQuery = value => /(?:역|駅|站|驛)(?:\s*\d+번?\s*출구)?$|\bstation\b/iu.test(String(value || '').trim());
export const readableAddress = value => typeof value==='string' && /[\p{L}]/u.test(value) ? value.trim() : '';
