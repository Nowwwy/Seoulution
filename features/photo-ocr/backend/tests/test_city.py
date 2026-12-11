from app.service import Service
from app.providers.city import CityTransit
from app.providers.city_web import CityWeb
from app.providers.device_ocr import literal_evidence
import httpx


def test_bus_pole_printed_ars_number():
    sign = "Myeong-dong Stn. Exit 4\r\n02-149\r\n507\r\n"
    assert literal_evidence(sign, "bus")["stop"] == "02149"
    assert literal_evidence(sign + "02-150\n", "bus")["clear"] is False
    assert literal_evidence("Call 02-149-9999", "bus")["clear"] is False


async def test_city_search_route_qr_and_replan_without_keys():
    svc = Service(env={})
    svc.city.clock = lambda: "13:00"

    async def post(path, data):
        return await svc.request(path, "POST", data)

    async def place(name):
        return (await post("/api/places", {"query": name}))["places"][0]

    async def trip(a, b):
        return await post(
            "/api/journeys", {"origin": a, "destination": b, "lang": "ko"}
        )

    assert (await svc.request("/api/status", "GET"))["city"]
    welcome = await trip(await place("상왕십리역"), await place("홍대"))
    rail = next(
        r for r in welcome["options"] if [s["type"] for s in r["steps"]] == ["subway"]
    )
    assert rail["steps"][0]["nextKo"] == "신당"
    start, goal = await place("강남역"), await place("광화문역")
    t = await trip(start, goal)
    assert any(s["type"] == "bus" for r in t["options"] for s in r["steps"])
    for r in t["options"]:
        for s in r["steps"]:
            if s["type"] != "walk":
                assert len(s["path"]) >= 2 and s["nextKo"]
    line = next((p for p in svc.city.patterns if p[0] == "bus" and p[2] == "143"))
    a, b = line[3][6:8]
    raw = svc.city.path(
        svc.city.point(a),
        svc.city.point(b),
        ("bus",),
        "ko",
        set(range(len(svc.city.patterns))),
    )
    assert raw and any(s["type"] == "bus" for s in raw["steps"])
    assert (await svc.search_places("Hongdae"))[0]["name"] == "홍대입구역"


async def test_external_walk_and_poi_validate_responses():
    def handler(r):
        if r.url.host == "photon.komoot.io":
            return httpx.Response(
                200,
                json={
                    "features": [
                        {
                            "geometry": {"coordinates": [126.976, 37.58]},
                            "properties": {"name": "궁궐", "city": "서울"},
                        }
                    ]
                },
            )
        return httpx.Response(
            200,
            json={
                "code": "Ok",
                "routes": [
                    {
                        "distance": 126,
                        "geometry": {
                            "coordinates": [[126.976, 37.58], [126.977, 37.58]]
                        },
                    }
                ],
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        web = CityWeb(client)
        a = (await web.places("궁궐"))[0]
        walk = await web.walk(a, {**a, "lon": 126.977})
        assert (
            a["name"] == "궁궐" and walk["meters"] == 126 and len(walk["points"]) == 2
        )


def test_patterns_follow_branch_and_service_windows():
    c = CityTransit()
    active = c.active_patterns("13:00")
    assert not [p for p in active if c.patterns[p][2] == "N31"]
    assert any(c.patterns[p][2] == "N31" for p in c.active_patterns("01:00"))
    assert c.neighbours["6호선", "6호선/615"] == {"6호선/610"}
    assert "2호선/201" in c.neighbours["2호선", "2호선/243"]


def test_platform_ocr_requires_unambiguous_role():
    s = literal_evidence("4호선 현재 역 명동\n회현 방면", "subway")
    assert (s["line"], s["current"], s["toward"], s["next"]) == ("4호선", "명동", "회현", None)
    assert not literal_evidence("회현 방면\n충무로 방면", "subway")["clear"]
    assert not literal_evidence("충무로 / 회현 방면", "subway")["clear"]
    assert not literal_evidence("상행·하행", "subway")["clear"]
    assert literal_evidence("다음 역\n충무로", "subway")["next"] == "충무로"
    bus = literal_evidence("507번 버스\n이번 정류장 명동역4번출구\n다음 정류장 충무로역2번출구", "bus")
    assert bus["clear"] and bus["line"] == "507" and bus["current"] == "명동역4번출구"


async def test_keyless_field_photo_and_recovery(monkeypatch):
    from app.providers import openai
    from app import service as module
    import pytest

    svc = Service(env={})
    svc.city.clock = lambda: "13:00"
    svc.device_ocr = svc.photo_enabled = True
    monkeypatch.setattr(openai, "_respond", lambda *args: pytest.fail("free mode contacted GPT"))
    observed = "4호선 현재 역 명동\n회현 방면"

    async def local_reader(_, kind):
        return literal_evidence(observed, kind)

    monkeypatch.setattr(module, "read_device_photo", local_reader)
    origin = (await svc.search_places("명동역"))[0]
    goal = (await svc.search_places("성수역"))[0]
    t = await svc.request("/api/journeys", "POST", {"origin": origin, "destination": goal, "lang": "ja"})
    url = "/api/journeys/" + t["id"]
    opt = next(i for i, r in enumerate(t["options"]) if r["steps"][0]["type"] == "subway" and r["steps"][0]["fromKo"] == "명동")

    async def act(action, **data):
        nonlocal t
        t = await svc.request(url, "POST", {"action": action, "rev": t["rev"], **data})
        return t.get("result")

    await act("select", option=opt)
    async def photo():
        return await act("check", source="photo", image="data:image/jpeg;base64,YQ==")

    assert (await photo())["next"] == "findPlatform"
    observed = "4호선 현재 역 Myeong-dong\n다음 역 Chungmuro"
    assert (await photo())["status"] == "match"
    observed = "4호선\n다음 역 회현\n충무로 방면"
    assert (await photo())["reason"] == "conflict"
    observed = "4호선\n동대문역사문화공원 방면"
    assert (await photo())["status"] == "match"
    await act("stage", aboard=True)
    assert (await photo())["status"] == "unknown"
    observed = "4호선 현재 역 명동\n다음 역 회현"
    result = await photo()
    assert (result["next"], result["location"]["nameKo"], result["reader"]) == ("alight", "회현", "device")
    await act("alight")
    assert t["lang"] == "ja" and t["destination"] == goal and t["origin"]["lat"] != origin["lat"]
    await svc.client.aclose()


async def test_known_wrong_bus_pole_gives_real_walking_origin():
    svc = Service(env={})
    svc.city.clock = lambda: "13:00"
    a, b = [(await svc.search_places(name))[0] for name in ("명동역", "동대문역사문화공원역")]
    t = await svc.request("/api/journeys", "POST", {"origin": a, "destination": b, "lang": "en"})
    url = "/api/journeys/" + t["id"]
    async def act(action, **data):
        nonlocal t
        t = await svc.request(url, "POST", {"action": action, "rev": t["rev"], **data})
        return t.get("result")
    i = next(i for i, r in enumerate(t["options"]) if any(s["stopCode"] == "02149" for s in r["steps"]))
    await act("select", option=i)
    while t["route"]["steps"][t["index"]]["type"] == "walk":
        await act("advance")
    r = await act("check", source="qr", value="02150")
    assert (r["observedStop"]["ars"], r["stopTarget"]["ars"]) == ("02150", "02149")
    assert (await act("check", source="qr", value="99998")).get("observedStop") is None
    assert (await act("check", source="manual", value="02149"))["busDirection"]["line"] == "507"
    step = t["route"]["steps"][t["index"]]
    evidence = {"current":step["fromKo"], "next":step["nextKo"], "line":"507", "clear":True, "unreadable":[]}
    assert svc.city.onboard_pair(step, evidence, "en")["status"] == "match"
    assert svc.city.onboard_pair(step, {**evidence, "line":"700"}, "en") is None
    await svc.client.aclose()


async def test_configured_key_selects_gpt_and_free_mode_skips_it():
    from app.providers.openai import read_photo
    import json
    calls = []

    def handle(request):
        calls.append(request)
        assert request.headers["authorization"] == "Bearer test-only"
        assert json.loads(request.content)["store"] is False
        reading = {"clear": True, "toward": "회현", "unreadable": []}
        return httpx.Response(200, json={"output":[{"content":[{"type":"output_text","text":json.dumps(reading)}]}]})

    image = "data:image/jpeg;base64,YQ=="
    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as client:
        assert (await read_photo(image, "subway", {}, client))["unavailable"]
        assert not calls
        assert (await read_photo(image, "subway", {"OPENAI_API_KEY":"test-only"}, client))["toward"] == "회현"
        assert len(calls) == 1


def test_platform_arrow_requires_a_visible_arrow_between_the_two_names():
    from io import BytesIO
    from pathlib import Path
    from PIL import Image, ImageDraw, ImageOps
    from app.providers.platform_sign import platform_arrow
    photo = Path(__file__).resolve().parents[1] / "signs/chungmuro-line4-photo.jpg"
    words = [{"t":"충무로","x":384,"y":309,"w":117,"h":41},
             {"t":"동대문역사문화공원","x":800,"y":304,"w":204,"h":24}]
    assert platform_arrow(photo.read_bytes(), words)["toward"] == "동대문역사문화공원"
    with Image.open(photo) as image:
        reflected = BytesIO()
        ImageOps.mirror(image).save(reflected, "PNG")
        mirrored_words = [{**w, "x": image.width-w["w"]-w["x"]} for w in words]
        assert platform_arrow(reflected.getvalue(), mirrored_words)["toward"] == "동대문역사문화공원"
        ImageDraw.Draw(image).rectangle((691, 308, 740, 350), fill="#eeeeee")
        hidden = BytesIO()
        image.save(hidden, "PNG")
        assert platform_arrow(hidden.getvalue(), words) == {}


async def test_hongdae_rodeo_progress_uses_selected_leg_and_station_pair():
    svc = Service(env={})
    svc.city.clock = lambda: "13:00"
    origin, goal = [svc.city.search(s)[0][0] for s in ("홍대", "압구정로데오역")]

    async def start(first):
        nonlocal trip, url
        trip = await svc.request("/api/journeys", "POST", {"origin": origin, "destination": goal, "lang": "ko"})
        url = "/api/journeys/" + trip["id"]
        index = next(i for i, r in enumerate(trip["options"]) if r["steps"][0]["nextKo"] == first)
        await act("select", option=index)

    async def act(action, **data):
        nonlocal trip
        trip = await svc.request(url, "POST", {"action": action, "rev": trip["rev"], **data})
        return trip.get("result")

    trip, url = None, None
    await start("신촌")
    assert (await act("check", source="manual", value="다음역이 을지로입구"))["reason"] == "laterStop"
    await act("stage", aboard=True)
    result = await act("ask", text="다음 역은 을지로입구예요")
    assert result["reason"] == "needCurrent" and result["observedNext"] == "을지로입구"
    result = await act("ask", text="시청")
    assert result["confirmedPair"] and "시청 → 을지로입구" in trip["answer"]["say"]["ko"]
    result = await act("ask", text="현재 역은 시청, 다음 역은 을지로입구")
    assert result["confirmedPair"]
    assert (await act("check", source="manual", current="을지로3가", value="을지로입구"))["next"] == "alight"
    assert (await act("check", source="manual", current="홍대입구", value="을지로입구"))["reason"] == "pairGap"

    async def reader(image, kind):
        return evidence

    evidence = literal_evidence("현재 역: 시청\n다음 역은 을지로입구입니다", "subway")
    svc.photo_enabled, svc.read_photo = True, reader
    async def photo():
        return await act("check", source="photo", image="data:image/jpeg;base64,YQ==")

    assert (await photo())["confirmedPair"]
    evidence["line"] = "9호선"
    assert (await photo())["reason"] == "conflict"
    evidence = {**literal_evidence("", "subway"), "unlabelledLines": ["을지로 입구"]}
    assert (await photo())["stationCandidate"] == "을지로입구"
    evidence["unlabelledLines"].append("시청")
    assert "stationCandidate" not in (await photo())
    await start("합정")
    await act("stage", aboard=True)
    result = await act("check", source="manual", value="을지로입구")
    assert result["reason"] == "offLeg" and "당산" in result["say"]["ko"]
    await svc.client.aclose()


def test_unlabelled_bilingual_station_board_with_station_code():
    city = CityTransit()
    assert city.sign_station_names(["(423) 충 무 로 역 Chungmuro Station", "忠武路"]) == ["충무로"]
    assert city.sign_station_names(["충무로역사박물관"]) == []
    assert set(city.sign_station_names(["충무로 | 명동"])) == {"충무로", "명동"}
