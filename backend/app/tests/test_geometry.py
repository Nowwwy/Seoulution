import unittest

import httpx

from app.services.route_service import search_routes
from app.tests.test_odsay import BUS, SUBWAY, WALK, client_with, fake_path, ok_body, request


def lane(kind, sections):
    return {"class": kind, "section": [{"graphPos": [{"x": x, "y": y} for x,y in section]} for section in sections]}


class ShapeTests(unittest.IsolatedAsyncioTestCase):
    async def test_sections_are_matched_by_class_endpoints_and_direction(self):
        raw = fake_path(10, [WALK, SUBWAY, WALK, BUS, WALK])
        raw['info']['mapObj'] = '126:37@1:2:3:4@11:1:4:7'
        bus = lane(1, [[(127.1,37.1),(127.12,37.13),(127.2,37.2)]])
        subway = lane(2, [[(127.2,37.2),(127.17,37.17)],[(127.13,37.13),(127.1,37.1)]])
        c, seen, _ = client_with(httpx.Response(200,json=ok_body([raw])),
                                 httpx.Response(200,json={"result":{"lane":[bus,subway]}}))
        r, = (await search_routes(c,request(),google_confirmed=False))['routes']
        walk, rail, _, bus, _ = r['legs']
        self.assertEqual(seen.requests[-1].url.params['mapObject'],'0:0@1:2:3:4@11:1:4:7')
        self.assertIsNone(walk['geometry'])
        self.assertEqual(rail['geometry']['coordinates'], [[[127.1,37.1],[127.13,37.13]],[[127.17,37.17],[127.2,37.2]]])
        self.assertEqual(bus['geometry']['coordinates'][0][1],[127.12,37.13])
        self.assertNotIn('_mapObj', r)

    async def test_wrong_lane_and_quota_keep_instructions_and_do_not_invent_shapes(self):
        for response in (httpx.Response(429),httpx.Response(200,json={'result':{'lane':[lane(2,[[(126,36),(126.1,36.1)]])]}})):
            c,_,_ = client_with(httpx.Response(200,json=ok_body([fake_path(12,[SUBWAY])])),response)
            r, = (await search_routes(c,request(),google_confirmed=False))['routes']
            self.assertIsNone(r['legs'][0]['geometry'])
            self.assertEqual(r['legs'][0]['lineName'],'가짜선')

    async def test_opt_in_walk_uses_odsay_geometry(self):
        raw=fake_path(12,[WALK,SUBWAY])
        req=request()
        req.origin.coordinate.lng=127.099
        coords=[{'x':127.099,'y':37.1},{'x':127.1,'y':37.1}]
        resp={'path':[{'hasPathResult':True,
                       'shortest':{'routes':[{'coordinate':coords}],'summary':{'distance':95,'duration':84}},
                       'recommend':{'routes':[{'coordinate':coords[::-1]}]}}]}
        c,seen,_=client_with(httpx.Response(200,json=ok_body([raw])),httpx.Response(200,json={'result':{'lane':[]}}),
                             httpx.Response(200,json={'result':resp}))
        r,=(await search_routes(c,req,google_confirmed=False,walks=True))['routes']
        self.assertEqual(r['legs'][0]['geometrySource'],'ODSAY_WALK')
        self.assertEqual(seen.requests[-1].url.params['opt'], 'short,reco')
        self.assertEqual(r['legs'][0]['distanceMeters'], 95)
        self.assertEqual(r['legs'][0]['sectionMinutes'], 2)

    async def test_outdoor_walk_uses_gate_without_moving_the_rail_or_nearby_destination(self):
        req = request()
        req.origin.coordinate.lng = 127.095
        rail = {**SUBWAY, 'startExitNo':'3','startExitX':127.098,'startExitY':37.1,
                'endExitNo':'4','endExitX':127.205,'endExitY':37.2}
        raw = fake_path(15, [WALK,rail,WALK])
        c,_,_ = client_with(httpx.Response(200,json=ok_body([raw])),
                            httpx.Response(200,json={'result':{'lane':[]}}))
        route, = (await search_routes(c,req,google_confirmed=False))['routes']
        approach, ride, finish = route['legs']
        self.assertEqual(approach['end']['lng'], 127.098)
        self.assertEqual(approach['endGateNo'], '3')
        self.assertEqual(ride['start']['lng'], 127.1)
        self.assertEqual(finish['start'], ride['end'])
        self.assertNotIn('startGateNo',finish)

    async def test_line_type_survives_normalization_and_matches_the_displayed_shape(self):
        sections = [[(127.1, 37.1), (127.2, 37.2)]]
        rail = {**SUBWAY, 'lane': [{'name': '5호선', 'subwayCode': '5'}]}
        bus = {**BUS, 'lane': [{'busNo': '2016', 'type': 12},
                               {'busNo': '463', 'type': '11', 'busLaneColor': '2864c8'}]}
        raw = fake_path(15, [rail, bus])
        shapes = [{**lane(2, sections), 'type': 2}, {**lane(1, sections), 'type': '11'},
                  {**lane(2, sections), 'type': 5}]
        c, seen, _ = client_with(httpx.Response(200, json=ok_body([raw])),
                                 httpx.Response(200, json={'result': {'lane': shapes}}))
        itinerary, = (await search_routes(c, request(), google_confirmed=False))['routes']
        rail_leg, bus_leg = itinerary['legs']
        self.assertEqual(rail_leg['geometryLineType'], 5)
        self.assertEqual(rail_leg['lineOptions'], [{'name': '5호선', 'type': 5}])
        self.assertEqual(bus_leg['geometryLineType'], 11)
        self.assertEqual(bus_leg['lineOptions'], [{'name': '2016', 'type': 12},
                                                  {'name': '463', 'type': 11, 'color': '#2864C8'}])
        self.assertEqual(bus_leg['lineName'], '2016 / 463')
        self.assertEqual(len(seen.requests), 2)
