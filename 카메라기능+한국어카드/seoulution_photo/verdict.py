"""Compare literal observations against the selected leg and suggest one next action."""
import asyncio

from .agents.guide import card_prompt, decide, guidance, korean_card
from .agents.photo_context import context_verdict
from .agents.sign_reader import interpret, line_matches
from .agents.verifier import verify
from .providers.board_sign import board_arrow, board_context
from .providers.city import station_index, term
from .providers.openai import normalize_evidence


async def decision(context, evidence, image):
    step = context.to_step()
    index = station_index()
    aboard = context.state == 'aboard'
    observed = normalize_evidence(evidence)
    is_rail = step['type'] == 'subway'
    if is_rail:
        for field in ('current', 'next', 'toward'):
            value = observed[field]
            if value:
                observed[field] = index.rail_names.get(term(value), value)
    observed_fields = {k: observed[k] for k in ('line','current','next','toward','stop')}
    board = None
    if is_rail and not observed['next'] and not evidence.get('_conflict'):
        board = board_context(index, step, evidence, context.lang)

    if evidence.get('_conflict') or (is_rail and observed['line'] and not line_matches(observed['line'], step['linesKo'][0])):
        raw = {'status': 'unknown', 'reason': 'conflict'}
    elif is_rail and not step['railStops']:
        raw = {'status': 'unknown', 'reason': 'noData'}
    elif board:
        arrow = await asyncio.to_thread(board_arrow, index, board, evidence, image)
        raw = {'board': {key: board[key] for key in ('forward','opposite','current')},
               'expected': board['forward'], 'viewedAboard': aboard}
        observed_fields['current'] = board['current']['nameKo']
        if arrow is None:
            raw.update(status='unknown', reason='boardTarget')
            side = (evidence.get('_sceneBoard') or {}).get('sides', {}).get(board['forward']['nameKo'])
            if side in ('left', 'right'):
                raw['pointToSide'] = side
        else:
            target = board['forward'] if arrow else board['opposite']
            observed_fields['toward'] = target['nameKo']
            raw['status'] = 'match' if arrow else 'reverse'
            if not arrow:
                raw['location'] = target
    elif is_rail and evidence.get('_sceneBoard'):
        # A station name board alone cannot verify the direction of the passenger's train.
        raw = {'status':'unknown', 'reason':'unreadable'}
    else:
        raw = context_verdict(index, step, evidence, aboard) if is_rail else None
        if raw is None:
            reading = interpret(observed, step, aboard)
            if reading.get('reason'):
                raw = {'status': 'unknown', 'reason': reading['reason']}
            else:
                raw = await verify(step, reading['value'], aboard, index, context.lang, observed['current'] or '')

    if is_rail and raw.get('reason') == 'unreadable' and not observed['next'] and not observed['toward']:
        if observed['current']:
            raw.update(reason='currentOnly', currentStation=observed['current'])
            # Anchor the planned next station to the photographed station, even mid-leg.
            line=step['linesKo'][0]
            current_id=index.station_id(observed['current'],line)
            following=[b for a,b in zip(step['railStops'],step['railStops'][1:])
                       if a['nameKo']==observed['current']]
            if current_id and len(following)==1:
                next_id=index.station_id(following[0]['nameKo'],line)
                if next_id in index.neighbours.get((current_id.partition('/')[0],current_id),()):
                    raw.update(reason='routeAtSign', expected=following[0])
        else:
            names = index.sign_station_names(evidence.get('unlabelledLines') or [])
            if len(names) == 1:
                raw.update(reason='unlabelled', stationCandidate=names[0])
            elif names:
                raw['reason'] = 'severalNames'
    if is_rail and step['nextKo'] and 'expected' not in raw:
        raw['expected'] = {'name': step['next'], 'nameKo': step['nextKo']}
    if is_rail and not aboard and raw['status'] in ('match', 'reverse') and observed['toward'] and observed['next']:
        side = await verify(step, observed['toward'], False, index, context.lang)
        if side['status'] != raw['status']:
            raw.update(status='unknown', reason='conflict')
    raw['source'] = 'photo'
    raw['evidence'] = observed_fields
    raw['onboard'] = aboard and not bool(raw.get('board'))
    raw['next'] = decide(raw, raw['onboard'], 0, step['type'])
    message = guidance(raw, step, context.lang)
    card = korean_card(step, raw['onboard'], raw)
    if raw['status'] == 'unknown' and observed['next'] and raw.get('reason') != 'conflict':
        card = f"다음 역이 {observed['next']}라고 표시돼요. {step['toKo']}까지 이 열차로 가면 되나요?" if aboard and is_rail else card
    return {'status': raw['status'], 'surface': 'platform' if raw.get('board') else None, 'action': raw['next'], 'message': message['text'], 'messageKo': message['ko'],
            'messages': {lang: guidance(raw, step, lang)['text'] for lang in ('ko','en','ja','zh')},
            'evidence': observed_fields, 'reason': raw.get('reason'), 'reader': evidence.get('reader'),
            'card': {'visible': raw['status']=='unknown', 'ko': card, 'prompt': card_prompt(context.lang)}}
