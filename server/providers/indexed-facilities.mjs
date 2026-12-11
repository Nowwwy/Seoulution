import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {nearbyFacilities} from '../../src/shared/facility-area.js';

let index;
export function searchIndexedFacilities(query) {
  index ??= JSON.parse(gunzipSync(readFileSync(new URL('./korea-facilities.json.gz',import.meta.url))));
  return {source:'osm',facilities:nearbyFacilities(index[query.category],query)};
}
