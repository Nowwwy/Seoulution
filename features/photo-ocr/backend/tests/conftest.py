import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.guard import ApiError  # noqa: E402
from app.service import Service  # noqa: E402

IMAGE = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='


class Journey:
    def __init__(self, request, trip):
        self.request = request
        self.trip = trip
        self.current = trip
        self.url = '/api/journeys/' + trip['id']

    async def act(self, action, **body):
        self.current = await self.request(self.url, {'action': action, 'rev': self.current['rev'], **body})
        return self.current

    async def read(self, action, **body):
        return await self.request(self.url, {'action': action, 'rev': self.current['rev'], **body})


class Harness:
    def __init__(self, env=None, **kwargs):
        self.service = Service(env={'SEOULUTION_MOCK': '1', **(env or {})}, **kwargs)

    async def request(self, path, body=None, address='127.0.0.1'):
        return await self.service.request(path, 'POST' if body is not None else 'GET', body, address)

    async def place(self, name):
        return (await self.request('/api/places', {'query': name}))['places'][0]

    async def start(self, origin, destination, lang):
        trip = await self.request('/api/journeys', {'origin': await self.place(origin),
                                                    'destination': await self.place(destination), 'lang': lang})
        return Journey(self.request, trip)

    async def photo(self, outcome):
        return await self.request('/api/mock/photo', {'outcome': outcome})


@pytest.fixture
def harness():
    return Harness


async def rejects(awaitable, status, reason=None):
    with pytest.raises(ApiError) as caught:
        await awaitable
    assert caught.value.status == status
    if reason:
        assert caught.value.reason == reason
