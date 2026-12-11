"""Minimal MCP server over stdio (newline-delimited JSON-RPC 2.0), plan p.9: applied after the core flow works.

Exposes the same transit tools as the HTTP API, through the same service code and harness checks.

    python -m app.mcp_server          uses .env keys
    python -m app.mcp_server --mock   sample data only
"""
from __future__ import annotations

import asyncio
import json
import os
import sys

from .contracts import LANGS
from .guard import ApiError
from .main import BACKEND, load_env_file
from .service import Service


def create_tools(service: Service) -> list[dict]:
    async def call(path, body=None):
        return await service.request(path, 'POST' if body is not None else 'GET', body, '127.0.0.1')

    async def act(journey_id, action, **body):
        url = '/api/journeys/' + journey_id
        current = await call(url)
        return await call(url, {'action': action, 'rev': current['rev'], **body})

    def summary(trip):
        result = trip.get('result')
        return {
            'journey_id': trip['id'], 'lang': trip['lang'], 'origin': trip['origin']['name'], 'destination': trip['destination']['name'],
            'step_index': trip['index'],
            'steps': [{'type': s['type'], 'from': s['fromKo'], 'to': s['toKo'], 'lines': s['linesKo']} for s in trip['route']['steps']],
            'result': result and {'status': result['status'], 'reason': result.get('reason'), 'next': result['next'],
                                  'say': result['say'], 'get_off_at': (result.get('location') or {}).get('nameKo')},
        }

    async def plan(origin, destination, lang):
        start = (await call('/api/places', {'query': origin}))['places']
        end = (await call('/api/places', {'query': destination}))['places']
        if not start or not end:
            return {'error': 'place not found'}
        return summary(await call('/api/journeys', {'origin': start[0], 'destination': end[0], 'lang': lang}))

    async def card(journey_id):
        reply = await act(journey_id, 'ask', text='help')
        return reply['answer'].get('card')

    jid = {'type': 'string', 'description': 'journey_id returned by plan_journey'}
    return [
        {'name': 'search_place', 'description': 'Search a place in the Seoul area by name.',
         'inputSchema': {'type': 'object', 'required': ['query'], 'additionalProperties': False,
                         'properties': {'query': {'type': 'string', 'minLength': 2, 'maxLength': 100}}},
         'handler': lambda query: call('/api/places', {'query': query})},
        {'name': 'plan_journey', 'description': 'Start a public-transit journey. Destination and language are kept for the whole journey.',
         'inputSchema': {'type': 'object', 'required': ['origin', 'destination', 'lang'], 'additionalProperties': False,
                         'properties': {'origin': {'type': 'string'}, 'destination': {'type': 'string'}, 'lang': {'type': 'string', 'enum': LANGS}}},
         'handler': plan},
        {'name': 'verify_direction', 'description': 'Compare the next station on a sign or train display with the planned route. '
                                                    'Returns match, reverse or unknown and the action to take now.',
         'inputSchema': {'type': 'object', 'required': ['journey_id', 'next_station', 'aboard'], 'additionalProperties': False,
                         'properties': {'journey_id': jid, 'next_station': {'type': 'string', 'maxLength': 100}, 'aboard': {'type': 'boolean'}}},
         'handler': lambda journey_id, next_station, aboard: _then(act(journey_id, 'check', source='manual', value=next_station, aboard=aboard), summary)},
        {'name': 'list_adjacent', 'description': 'The two verified neighbouring stations of the boarding station.',
         'inputSchema': {'type': 'object', 'required': ['journey_id'], 'additionalProperties': False, 'properties': {'journey_id': jid}},
         'handler': lambda journey_id: act(journey_id, 'clarify')},
        {'name': 'get_off_and_reroute', 'description': 'After a confirmed wrong-direction result on board, get off and route again to the same destination.',
         'inputSchema': {'type': 'object', 'required': ['journey_id'], 'additionalProperties': False, 'properties': {'journey_id': jid}},
         'handler': lambda journey_id: _then(act(journey_id, 'alight'), summary)},
        {'name': 'korean_card', 'description': 'Korean sentence to show a person nearby for the current step.',
         'inputSchema': {'type': 'object', 'required': ['journey_id'], 'additionalProperties': False, 'properties': {'journey_id': jid}},
         'handler': card},
    ]


async def _then(awaitable, transform):
    return transform(await awaitable)


def _valid(schema: dict, args) -> bool:
    if not isinstance(args, dict) or any(key not in args for key in schema['required']):
        return False
    for key, value in args.items():
        rule = schema['properties'].get(key)
        if not rule:
            return False
        if rule['type'] == 'string':
            if not isinstance(value, str) or ('enum' in rule and value not in rule['enum']):
                return False
            if not rule.get('minLength', 0) <= len(value) <= rule.get('maxLength', 200):
                return False
        elif rule['type'] == 'boolean' and not isinstance(value, bool):
            return False
    return True


async def serve():
    load_env_file(BACKEND / '.env')
    if '--mock' in sys.argv:
        os.environ['SEOULUTION_MOCK'] = '1'
    service = Service()
    tools = {tool['name']: tool for tool in create_tools(service)}

    def write(message):
        sys.stdout.write(json.dumps(message, ensure_ascii=False) + '\n')
        sys.stdout.flush()

    async def handle(message):
        mid, method, params = message.get('id'), message.get('method'), message.get('params') or {}
        if method == 'initialize':
            return write({'jsonrpc': '2.0', 'id': mid, 'result': {
                'protocolVersion': params.get('protocolVersion', '2025-06-18'), 'capabilities': {'tools': {}},
                'serverInfo': {'name': 'seoulution', 'version': '0.2.0'},
                'instructions': 'Transit direction checks for travelers in Seoul. Never state a direction the tools did not return.'}})
        if method == 'ping':
            return write({'jsonrpc': '2.0', 'id': mid, 'result': {}})
        if method == 'tools/list':
            return write({'jsonrpc': '2.0', 'id': mid, 'result': {'tools': [
                {k: t[k] for k in ('name', 'description', 'inputSchema')} for t in tools.values()]}})
        if method == 'tools/call':
            tool = tools.get(params.get('name'))
            if not tool:
                return write({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32602, 'message': 'Unknown tool'}})
            args = params.get('arguments') or {}
            if not _valid(tool['inputSchema'], args):
                return write({'jsonrpc': '2.0', 'id': mid, 'result': {'isError': True, 'content': [{'type': 'text', 'text': 'Invalid arguments'}]}})
            try:
                result = await tool['handler'](**args)
                return write({'jsonrpc': '2.0', 'id': mid, 'result': {'content': [{'type': 'text', 'text': json.dumps(result, ensure_ascii=False)}]}})
            except ApiError as failure:
                return write({'jsonrpc': '2.0', 'id': mid, 'result': {'isError': True, 'content': [
                    {'type': 'text', 'text': f'Error {failure.status} {failure.reason}'}]}})
        if mid is not None:
            write({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32601, 'message': 'Method not found'}})

    print('seoulution MCP server ready' + (' (mock data)' if service.mock else ''), file=sys.stderr)
    loop = asyncio.get_running_loop()
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            break
        if not line.strip():
            continue
        try:
            message = json.loads(line)
        except ValueError:
            write({'jsonrpc': '2.0', 'id': None, 'error': {'code': -32700, 'message': 'Parse error'}})
            continue
        try:
            await handle(message)
        except Exception:  # noqa: BLE001
            write({'jsonrpc': '2.0', 'id': message.get('id'), 'error': {'code': -32603, 'message': 'Internal error'}})


if __name__ == '__main__':
    asyncio.run(serve())
