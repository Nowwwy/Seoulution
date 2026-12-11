import test from 'node:test';
import assert from 'node:assert/strict';
import { service } from '../server/providers/service.mjs';
import { demoRoute } from '../server/providers/demo.mjs';

test('configured service adapter normalizes valid responses, keeps keys server-side and rejects demo responses', async t => {
  const savedFetch = globalThis.fetch, savedURL = process.env.ROUTE_API_URL, savedKey = process.env.ROUTE_API_KEY;
  t.after(() => {
    globalThis.fetch = savedFetch;
    if (savedURL === undefined) delete process.env.ROUTE_API_URL; else process.env.ROUTE_API_URL = savedURL;
    if (savedKey === undefined) delete process.env.ROUTE_API_KEY; else process.env.ROUTE_API_KEY = savedKey;
  });
  process.env.ROUTE_API_URL = 'https://route-adapter.example/routes';
  process.env.ROUTE_API_KEY = 'test-only-secret';
  const response = { ...demoRoute({}), source: 'service' };
  let captured;
  globalThis.fetch = async (url, options) => { captured = options; return new Response(JSON.stringify(response)); };
  const input = { origin: '명동', destination: '성수', language: 'ko' };
  const route = await service.route(input);
  assert.equal(route.source, 'service');
  assert.equal(captured.headers.Authorization, 'Bearer test-only-secret');
  assert.equal(JSON.stringify(route).includes('test-only-secret'), false);
  response.source = 'demo';
  await assert.rejects(service.route(input), /INVALID_UPSTREAM_DATA/);
  globalThis.fetch = async () => { throw new Error('sensitive upstream message'); };
  await assert.rejects(service.route(input), /UPSTREAM_UNAVAILABLE/);
  process.env.ROUTE_API_URL = 'http://insecure.example/routes';
  await assert.rejects(service.route(input), /SERVICE_NOT_CONFIGURED/);
});
