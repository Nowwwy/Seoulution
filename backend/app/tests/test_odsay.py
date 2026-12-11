"""ODsay 어댑터·정규화 테스트. 모든 응답은 공개 명세 형태를 흉내 낸 직접 작성한 가짜 데이터다."""

import asyncio
import unittest
from datetime import datetime, timezone

import httpx

from app.schemas.navigation import RouteSearchRequest
from app.services.errors import ApiError
from app.services.odsay_client import OdsayClient
from app.services.route_service import check_coordinate_policy, normalize_paths, search_routes

FAKE_KEY = "fake-key-for-tests"


def request(origin_source="SIMULATION", destination_source="SIMULATION"):
    return RouteSearchRequest.model_validate({
        "origin": {"coordinate": {"lat": 37.1, "lng": 127.1}, "source": origin_source},
        "destination": {"name": "가짜 목적지", "coordinate": {"lat": 37.2, "lng": 127.2}, "source": destination_source},
    })


def fake_path(total, subs, path_type=1, payment=1500):
    return {"pathType": path_type, "info": {"totalTime": total, "payment": payment, "totalWalk": 300, "mapObj": "1:2:3:4"},
            "subPath": subs}


WALK = {"trafficType": 3, "distance": 200, "sectionTime": 3}
SUBWAY = {
    "trafficType": 1, "distance": 4000, "sectionTime": 10, "stationCount": 2, "way": "가짜방면",
    "startName": "가역", "endName": "다역", "startX": 127.1, "startY": 37.1, "endX": 127.2, "endY": 37.2,
    "startID": 11, "endID": 33, "lane": [{"name": "가짜선"}],
    "passStopList": {"stations": [{"index": 0, "stationID": 11, "stationName": "가역", "x": "127.1", "y": "37.1"},
                                  {"index": 1, "stationID": 22, "stationName": "나역", "x": "127.15", "y": "37.15"},
                                  {"index": 2, "stationID": 33, "stationName": "다역", "x": "127.2", "y": "37.2"}]},
}
BUS = {**SUBWAY, "trafficType": 2, "lane": [{"busNo": "000"}, {"busNo": "001"}], "way": "무시됨"}


def ok_body(paths):
    return {"result": {"path": paths}}


class Recorder:
    def __init__(self, responses):
        self.responses = list(responses)
        self.requests: list[httpx.Request] = []

    def __call__(self, req: httpx.Request) -> httpx.Response:
        self.requests.append(req)
        item = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        if isinstance(item, Exception):
            raise item
        return item


def client_with(*responses, max_retries=2):
    recorder = Recorder(responses)
    sleeps: list[float] = []

    async def fake_sleep(seconds):
        sleeps.append(seconds)

    client = OdsayClient(FAKE_KEY, max_retries=max_retries, transport=httpx.MockTransport(recorder), sleep=fake_sleep)
    return client, recorder, sleeps


class NormalizeTest(unittest.TestCase):
    def test_legs_modes_and_fields(self):
        data = ok_body([fake_path(20, [WALK, SUBWAY, WALK, BUS, WALK], path_type=3)])
        [route] = normalize_paths(data, request(), datetime.now(timezone.utc))
        self.assertEqual([leg["mode"] for leg in route["legs"]], ["WALK", "SUBWAY", "WALK", "BUS", "WALK"])
        self.assertEqual((route["totalMinutes"], route["totalFare"], route["transfers"], route["pathType"]), (20, 1500, 1, "SUBWAY_BUS"))
        subway, bus = route["legs"][1], route["legs"][3]
        self.assertEqual((subway["lineName"], subway["directionLabel"], subway["startName"], subway["endName"]), ("가짜선", "가짜방면", "가역", "다역"))
        self.assertEqual([s["name"] for s in subway["stations"]], ["가역", "나역", "다역"])
        self.assertEqual(subway["stations"][1]["coordinate"], {"lat": 37.15, "lng": 127.15})  # x=경도, y=위도
        self.assertEqual(subway["providerStationIds"], {"start": "11", "end": "33"})
        self.assertEqual((bus["lineName"], bus["directionLabel"]), ("000 / 001", None))

    def test_walk_and_all_legs_have_no_geometry(self):
        data = ok_body([fake_path(20, [WALK, SUBWAY, WALK])])
        [route] = normalize_paths(data, request(), datetime.now(timezone.utc))
        self.assertTrue(all(leg["geometry"] is None and leg["geometryStatus"] == "UNAVAILABLE" for leg in route["legs"]))
        self.assertIsNone(route["legs"][0]["start"])  # 도보에 좌표를 지어내지 않는다

    def test_sorted_by_time_then_transfers_and_limited(self):
        paths = [fake_path(30, [SUBWAY]), fake_path(20, [SUBWAY, WALK, BUS]), fake_path(20, [SUBWAY]),
                 fake_path(40, [BUS]), fake_path(50, [BUS])]
        routes = normalize_paths(ok_body(paths), request(), datetime.now(timezone.utc))
        self.assertEqual([(r["totalMinutes"], r["transfers"]) for r in routes], [(20, 0), (20, 1), (30, 0)])

    def test_skips_unknown_traffic_types_and_broken_paths(self):
        paths = [fake_path(10, [{"trafficType": 7}]), fake_path(None, [SUBWAY]), "broken", fake_path(15, [])]
        self.assertEqual(normalize_paths(ok_body(paths), request(), datetime.now(timezone.utc)), [])

    def test_route_ids_unique_and_destination_kept(self):
        routes = normalize_paths(ok_body([fake_path(10, [SUBWAY]), fake_path(12, [BUS])]), request(), datetime.now(timezone.utc))
        self.assertEqual(len({r["routeId"] for r in routes}), 2)
        self.assertTrue(all(r["destination"]["name"] == "가짜 목적지" for r in routes))
        self.assertTrue(all(r["expiresAt"] is None for r in routes))


class PolicyTest(unittest.TestCase):
    def test_google_coordinates_blocked_until_confirmed(self):
        for sources in (("GOOGLE", "SIMULATION"), ("GPS", "GOOGLE")):
            with self.assertRaises(ApiError) as caught:
                check_coordinate_policy(request(*sources), google_confirmed=False)
            self.assertEqual((caught.exception.code, caught.exception.status), ("COMPLIANCE_PENDING", 403))
        check_coordinate_policy(request("GOOGLE", "GOOGLE"), google_confirmed=True)
        check_coordinate_policy(request("GPS", "SIMULATION"), google_confirmed=False)


class ClientTest(unittest.IsolatedAsyncioTestCase):
    async def test_success_sends_coordinates_and_key_only_to_allowed_endpoint(self):
        client, recorder, _ = client_with(httpx.Response(200, json=ok_body([fake_path(10, [SUBWAY])])))
        result = await search_routes(client, request(), google_confirmed=False)
        self.assertEqual(len(result["routes"]), 1)
        sent, graphics = recorder.requests
        self.assertEqual(graphics.url.params['mapObject'], '0:0@1:2:3:4')
        self.assertEqual(sent.url.host, "api.odsay.com")
        self.assertTrue(sent.url.path.endswith("/searchPubTransPathT"))
        self.assertEqual({k: sent.url.params[k] for k in ("SX", "SY", "EX", "EY")}, {"SX": "127.1", "SY": "37.1", "EX": "127.2", "EY": "37.2"})
        self.assertNotIn(FAKE_KEY, repr(client))

    async def test_http_200_business_error_is_failure_not_success(self):
        body = {"error": [{"code": "500", "message": "[ApiKeyAuthFailed] fake"}]}
        client, recorder, _ = client_with(httpx.Response(200, json=body))
        with self.assertRaises(ApiError) as caught:
            await client.get("searchPubTransPathT", {"SX": 1})
        self.assertEqual((caught.exception.code, caught.exception.retryable), ("PROVIDER_AUTH_FAILED", False))
        self.assertEqual(len(recorder.requests), 1)  # 인증 오류는 재시도하지 않음

    async def test_no_route_business_error(self):
        client, _, _ = client_with(httpx.Response(200, json={"error": {"code": "-99", "msg": "fake"}}))
        with self.assertRaises(ApiError) as caught:
            await client.get("searchPubTransPathT", {})
        self.assertEqual((caught.exception.code, caught.exception.status), ("NO_ROUTE", 404))

    async def test_retries_5xx_at_most_twice(self):
        client, recorder, sleeps = client_with(httpx.Response(503), httpx.Response(502), httpx.Response(500))
        with self.assertRaises(ApiError) as caught:
            await client.get("searchPubTransPathT", {})
        self.assertEqual((caught.exception.code, caught.exception.retryable), ("UPSTREAM_UNAVAILABLE", True))
        self.assertEqual(len(recorder.requests), 3)
        self.assertEqual(len(sleeps), 2)

    async def test_5xx_then_success(self):
        client, recorder, _ = client_with(httpx.Response(503), httpx.Response(200, json=ok_body([])))
        await client.get("searchPubTransPathT", {})
        self.assertEqual(len(recorder.requests), 2)

    async def test_respects_retry_after_and_gives_up_when_too_long(self):
        client, recorder, sleeps = client_with(httpx.Response(503, headers={"Retry-After": "3"}), httpx.Response(200, json=ok_body([])))
        await client.get("searchPubTransPathT", {})
        self.assertEqual(sleeps, [3.0])
        client, recorder, sleeps = client_with(httpx.Response(503, headers={"Retry-After": "120"}))
        with self.assertRaises(ApiError) as caught:
            await client.get("searchPubTransPathT", {})
        self.assertEqual((len(recorder.requests), sleeps, caught.exception.retry_after), (1, [], 120.0))

    async def test_429_not_retried_and_reports_retry_after(self):
        client, recorder, _ = client_with(httpx.Response(429, headers={"Retry-After": "30"}))
        with self.assertRaises(ApiError) as caught:
            await client.get("searchPubTransPathT", {})
        self.assertEqual((caught.exception.code, caught.exception.status, caught.exception.retry_after), ("QUOTA_EXCEEDED", 429, 30.0))
        self.assertEqual(len(recorder.requests), 1)

    async def test_network_error_retried_and_message_has_no_key(self):
        error = httpx.ConnectError("connection failed for https://api.odsay.com/?apiKey=" + FAKE_KEY)
        client, recorder, _ = client_with(error)
        with self.assertRaises(ApiError) as caught:
            await client.get("searchPubTransPathT", {})
        self.assertEqual(len(recorder.requests), 3)
        self.assertNotIn(FAKE_KEY, caught.exception.message)
        self.assertIsNone(caught.exception.__cause__)

    async def test_concurrent_identical_requests_share_one_call(self):
        gate = asyncio.Event()

        async def slow(req):
            await gate.wait()
            return httpx.Response(200, json=ok_body([]))

        calls = []

        class SlowTransport(httpx.AsyncBaseTransport):
            async def handle_async_request(self, req):
                calls.append(req)
                return await slow(req)

        client = OdsayClient(FAKE_KEY, transport=SlowTransport())
        tasks = [asyncio.create_task(client.get("searchPubTransPathT", {"SX": 1})) for _ in range(3)]
        await asyncio.sleep(0)
        gate.set()
        await asyncio.gather(*tasks)
        self.assertEqual(len(calls), 1)
        await client.get("searchPubTransPathT", {"SX": 1})  # 완료 후 재요청은 허용
        self.assertEqual(len(calls), 2)

    async def test_ipv4_transport_by_default_and_optional(self):
        transport = OdsayClient(FAKE_KEY)._make_transport()
        self.assertIsInstance(transport, httpx.AsyncHTTPTransport)
        self.assertIsNone(OdsayClient(FAKE_KEY, force_ipv4=False)._make_transport())
        injected = httpx.MockTransport(lambda req: httpx.Response(200))
        self.assertIs(OdsayClient(FAKE_KEY, transport=injected)._make_transport(), injected)
        await transport.aclose()

    async def test_rejects_unknown_endpoint_and_missing_key(self):
        client, recorder, _ = client_with(httpx.Response(200, json=ok_body([])))
        with self.assertRaises(ApiError):
            await client.get("https://evil.example/", {})
        with self.assertRaises(ApiError) as caught:
            await OdsayClient(None).get("searchPubTransPathT", {})
        self.assertEqual(caught.exception.code, "PROVIDER_NOT_CONFIGURED")
        self.assertEqual(recorder.requests, [])


if __name__ == "__main__":
    unittest.main()
