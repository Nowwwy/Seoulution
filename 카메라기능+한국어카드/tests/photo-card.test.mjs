import test from "node:test";
import assert from "node:assert/strict";
import {legFromODsay} from "../web/photo-card.mjs";

test("passes station order from the selected subway leg", () => {
  const leg = legFromODsay({trafficType:1, lane:[{name:"수도권 4호선"}], startName:"충무로", endName:"명동",
    passStopList:{stations:[{stationName:"충무로"},{stationName:"명동"}]}});
  assert.deepEqual(leg.stops, ["충무로","명동"]);
  assert.equal(leg.stopCode, "");
});

test("empty station list remains empty and bus ARS keeps its leading zero", () => {
  const leg = legFromODsay({trafficType:2,lane:[{busNo:507}],startName:"A",endName:"B",startArsID:"02-149"});
  assert.deepEqual(leg.stops, []);
  assert.equal(leg.stopCode, "02149");
});

test("rejects walking and does not fill in missing stations", () => {
  assert.throws(() => legFromODsay({trafficType:3}));
  const leg = legFromODsay({trafficType:1, lane:[{name:"2호선"}], startName:"A", endName:"C",
    passStopList:{stations:[{stationName:"A"}, {}, {stationName:"C"}]}});
  assert.deepEqual(leg.stops, []);
});
