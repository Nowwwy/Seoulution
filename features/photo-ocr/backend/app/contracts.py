"""Shared contract between the FastAPI server and the React screen.

Adding fields is allowed; renaming or removing them needs both sides' approval.

check result
  { status, onboard, source, reason?,            # reason only when status is unknown
    next,                                        # one of NEXT, the screen draws one card per value
    expected?: {name, nameKo},                   # planned next station (subway)
    location?: {lat, lon, name, nameKo},         # station to get off at (onboard reverse)
    stopTarget?: {lat, lon, name, nameKo, ars},  # planned boarding stop (stopMismatch)
    evidence?: {line, current, next, stop},      # normalized photo reading, max 40 chars each
    card: {ko, prompt},                          # Korean question card + localized "show this" line
    say: {text, ko},                             # localized guidance line + Korean version
    sign?: {id, label, synthetic} }              # set when the photo was a prepared one (GET /api/signs)
signs result:   {signs: [{id, label, type: 'subway'|'bus', synthetic}]}   # image at GET /api/signs/{id}; check with {source:'photo', sign:id}
arrivals result: {trains: [{destination, message, toward}], mock?}   # live trains toward the planned next station, [] when unknown
clarify result: {candidates: [{id, name, nameKo, side: 'forward'|'opposite'}]}   # [] when unverifiable
error body:     {error: <HTTP status>, reason: <ERROR_REASONS>}
"""

LANGS = ['ko', 'en', 'ja', 'zh']

ACTIONS = ['select', 'stage', 'language', 'check', 'confirm-photo', 'clarify', 'alight', 'reroute', 'advance',
           'overview', 'geometry', 'nearby', 'ask', 'arrivals']

# Read-only actions never change the journey or its revision.
READ_ONLY = ['clarify', 'overview', 'geometry', 'nearby', 'arrivals']

# manual = typed, photo = AI sign reading, choice = picked clarify candidate, unsure = "not listed / not sure"
SOURCES = ['qr', 'manual', 'photo', 'choice', 'unsure']

STATUS = ['match', 'reverse', 'unknown', 'stopMatch', 'stopMismatch', 'placeMatch', 'placeMismatch', 'directionMismatch']

REASONS = ['boardTarget', 'unreadable', 'conflict', 'branch', 'notAdjacent', 'noData', 'userUnsure', 'busOnboard',
           'needCurrent', 'laterStop', 'offLeg', 'otherNext', 'pairGap', 'unlabelled', 'currentOnly', 'severalNames']

#  continue     keep going (platform: board here / onboard: stay on)
#  findPlatform board on the side whose next station is `expected`
#  alight       get off at `location` (onboard reverse only)
#  ask          ask once what the next station on the display says
#  clarify      call `clarify` and show the verified adjacent stations
#  card         show the Korean question card to a person nearby
#  walkToStop   move to `stopTarget`, then check again
NEXT = ['showDirection', 'continue', 'findPlatform', 'alight', 'ask', 'clarify', 'card', 'walkToStop']

ERROR_REASONS = ['boardTarget', 'input', 'state', 'stale', 'mustAlight', 'expired', 'method', 'rate', 'provider',
                 'photo', 'setup', 'capacity', 'noRoute', 'format', 'tooLarge']
