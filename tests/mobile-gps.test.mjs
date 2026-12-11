import test from 'node:test';
import assert from 'node:assert/strict';
import { compassHeading, createCompass, createGPS, movingCourse, quaternionHeading } from '../src/features/navigation/gps.js';
import { trackJourney } from '../src/features/navigation/journey-path.js';
import { createSurfaceFocus } from '../src/shared/sectors.js';

test('phone bearing uses absolute north, adjusts for screen rotation and withholds unknown compass readings', () => {
  assert.equal(compassHeading({alpha:270, absolute:true}), 90);
  assert.equal(compassHeading({alpha:270, absolute:true}, 90), 180);
  assert.equal(compassHeading({webkitCompassHeading:350, webkitCompassAccuracy:8}, 90), 80);
  assert.equal(compassHeading({alpha:70, absolute:false}), null);
  assert.equal(compassHeading({webkitCompassHeading:42, webkitCompassAccuracy:-1}), null);
  assert.equal(compassHeading({alpha:90, beta:90, absolute:true}),270);
});

test('one geolocation watch works before boarding and rejects cached, out-of-order, and malformed samples', async t => {
  let ok, fail, watches=0, clears=0, permissions=0;
  const events = new EventTarget();
  let gps;
  t.after(()=>gps?.stop());
  for (const [name, value] of Object.entries({
    window:events, isSecureContext:true, DeviceOrientationEvent:{requestPermission:async()=>{permissions++;return 'granted';}},
  })) {
    const before=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{configurable:true,value});
    t.after(()=>{if(before)Object.defineProperty(globalThis,name,before);else delete globalThis[name];});
  }
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
    watchPosition(success,error,options) { ok=success; fail=error; watches++; assert.equal(options.maximumAge,0); return 2; },
    clearWatch() { clears++; }
  }});
  t.after(()=>delete navigator.geolocation);
  const fixes=[], statuses=[], bearings=[];
  gps=createGPS(p=>fixes.push(p),s=>statuses.push(s),h=>bearings.push(h));
  const now=Date.now(), at=(timestamp,accuracy=8)=>({coords:{latitude:37.55,longitude:127,accuracy},timestamp});
  gps.start(); gps.start(); await Promise.resolve();
  assert.equal(watches,1); assert.equal(permissions,1);
  ok(at(now+25000)); ok(at(now-25000)); ok(at(now-8000)); ok(at(now-8000)); ok(at(now-9000)); ok(at(now-100,NaN)); ok(at(now));
  assert.deepEqual(fixes.map(p=>p.timestamp),[now-8000,now]);
  events.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'),{alpha:270,beta:0,gamma:0}));
  assert.deepEqual(bearings,[null,90]);
  fail({code:1});
  assert.equal(statuses.at(-1),'denied'); assert.equal(gps.active,false); assert.equal(clears,1);
  events.dispatchEvent(Object.assign(new Event('deviceorientationabsolute'),{alpha:5}));
  ok(at(now+1));
  assert.deepEqual(bearings,[null,90,null]); assert.equal(fixes.length,2);
});

const step={kind:'walk',from:{coordinates:[127,37.5]},to:{coordinates:[127.01,37.5]},
  geometry:[[127,37.5],[127.01,37.5]], geometryStatus:'VERIFIED'};
const route={steps:[step,{kind:'arrive',from:step.to,to:step.to}]};

test('an accurate fix along the walk only previews boarding within reach of its endpoint',()=>{
  const focus=createSurfaceFocus(), state={route,stepIndex:0};
  const sample=(coordinates,time)=>focus.observe(state,{coordinates,timestamp:time,accuracy:5},time);
  assert.equal(sample(step.from.coordinates,1000),null);
  assert.equal(sample(step.from.coordinates,4000),null);
  assert.equal(sample(step.to.coordinates,7000),null);
  assert.equal(sample(step.to.coordinates,9000),1);
});

test('the selected journey ignores duplicate and future fixes and needs confirmed departure and return samples',()=>{
  const history=[];
  const at=(offset,accuracy,time,now=time)=>{
    const d=trackJourney(history.at(-1),{coordinates:[127.005,37.5+offset/111195],accuracy,timestamp:time},route,now);
    history.push(d); return d;
  };
  assert.equal(at(0,8,1000).phase,'ON_ROUTE');
  assert.equal(at(145,100,3000).uncertain,true);
  assert.equal(at(130,7,5000).phase,'SUSPECT');
  const first=history.at(-1);
  assert.equal(at(0,7,5000),first);
  assert.equal(at(0,7,12000,6000),first);
  assert.equal(at(135,7,7000).phase,'SUSPECT');
  assert.equal(at(140,7,9000).phase,'OFF_ROUTE');
  assert.equal(at(0,80,11000).phase,'OFF_ROUTE');
  assert.equal(at(20,5,13000).phase,'OFF_ROUTE');
  assert.equal(at(18,5,15000).phase,'ON_ROUTE');
});

test('a transfer drawn at a single platform does not mask departure from the rest of the route',()=>{
  const anchor=step.to, transfer={kind:'transfer',from:anchor,to:anchor,geometry:[anchor.coordinates,anchor.coordinates]};
  const plan={steps:[step,transfer]}, far={coordinates:[127.006,37.53],accuracy:8,timestamp:2000};
  assert.equal(trackJourney(null,far,plan,2000).phase,'OFF_ROUTE');
  const missing={...transfer,geometry:null,geometryStatus:'UNAVAILABLE'};
  assert.equal(trackJourney(null,far,{steps:[step,missing]},2000).uncertain,true);
});

test('a 12 m walk keeps the current card at its origin and previews an unambiguous arrival',()=>{
  const end=[127,37.5+12/111195], foot={...step,to:{coordinates:end},geometry:[step.from.coordinates,end]};
  const state={route:{steps:[foot,{kind:'arrive',from:foot.to,to:foot.to}]},stepIndex:0};
  const focus=createSurfaceFocus(), sample=(metres,accuracy,time)=>focus.observe(state,{
    coordinates:[127,37.5+metres/111195],timestamp:time,accuracy
  },time);
  for (const [time,metres] of [[1000,0],[3200,1],[5400,-1],[7600,1]]) assert.equal(sample(metres,8,time),null);
  assert.equal(sample(12,8,10000),null);
  assert.equal(sample(12,8,12200),null);
  assert.equal(sample(11,3,14500),null);
  assert.equal(sample(12,3,16700),1);
  assert.equal(state.stepIndex,0);
});

function compassHarness(t, globals) {
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
  const changes=[], compass=createCompass((...values)=>changes.push(values));
  t.after(()=>compass.stop());
  for (const [key,value] of Object.entries({window:new EventTarget(),...globals})) {
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{if(original)Object.defineProperty(globalThis,key,original);else delete globalThis[key];});
  }
  return {compass,changes,send:(type,values)=>window.dispatchEvent(Object.assign(new Event(type),values))};
}

test('upright compass and absolute quaternion project phone facing horizontally in portrait and landscape',()=>{
  for (const alpha of [0,90,180,270]) {
    const deg=Math.PI/180, half=alpha*deg/2, q=Math.SQRT1_2;
    const compass=(360-alpha)%360;
    assert.equal(compassHeading({absolute:true,alpha,beta:90,gamma:0}),compass);
    assert.ok(Math.abs(quaternionHeading([Math.cos(half)*q,Math.sin(half)*q,Math.sin(half)*q,Math.cos(half)*q])-compass)<.00001);
  }
  assert.equal(quaternionHeading([0,0,0,1],90),90);
  assert.equal(quaternionHeading([0,0,0,0]),null);
  assert.equal(quaternionHeading([NaN,0,0,1]),null);
  assert.equal(compassHeading({type:'deviceorientation',alpha:0,beta:0,gamma:0,absolute:false}),null);
});

test('blocked compass explains denial, uses a measured moving GPS course, then recovers on a new user gesture',async t=>{
  let grant=false, requests=0;
  const {compass,changes,send}=compassHarness(t,{DeviceOrientationEvent:{requestPermission:async()=>{requests++;return grant?'granted':'denied';}}});
  compass.start();await Promise.resolve();
  assert.deepEqual(changes.at(-1),[null,null,'denied']);
  send('deviceorientation',{alpha:120,absolute:false});
  assert.deepEqual(changes.at(-1),[null,null,'denied']);
  const moving={heading:133,speed:2,accuracy:8};
  compass.fix(moving,Date.now());
  assert.deepEqual(changes.at(-1),[133,'course','denied']);
  compass.fix({...moving,speed:0},Date.now());
  assert.deepEqual(changes.at(-1),[null,null,'denied']);
  for(const fix of [{...moving,heading:NaN},{...moving,speed:null},{...moving,accuracy:100}]) assert.equal(movingCourse(fix),null);
  compass.fix(moving,Date.now()); t.mock.timers.tick(10001); compass.refresh();
  assert.deepEqual(changes.at(-1),[null,null,'denied']);
  grant=true;compass.start(true);await Promise.resolve();
  send('deviceorientation',{webkitCompassHeading:49,webkitCompassAccuracy:8});
  compass.fix(moving,Date.now());
  assert.equal(requests,2);assert.deepEqual(changes.at(-1),[49,'compass','active']);
});

test('silent event API can switch to a real absolute sensor and then hand back to native compass events',async t=>{
  let sensor, stops=0;
  const {compass,changes,send}=compassHarness(t,{DeviceOrientationEvent:{requestPermission(){throw new TypeError('method unavailable');}},
    AbsoluteOrientationSensor:class { constructor(){sensor=this;} start(){} stop(){stops++;} }});
  compass.start();t.mock.timers.tick(1200);
  sensor.quaternion=[0,0,-Math.SQRT1_2,Math.SQRT1_2];sensor.onreading();
  assert.deepEqual(changes.at(-1),[90,'compass','active']);
  send('deviceorientationabsolute',{alpha:35,beta:90,gamma:0,absolute:true});
  assert.deepEqual(changes.at(-1),[325,'compass','active']);assert.equal(stops,1);
});

test('silent, unsupported and unresolved permission states allow a later heading without inventing north',async t=>{
  let promiseNeverReturns=true;
  const {compass,changes,send}=compassHarness(t,{DeviceOrientationEvent:{requestPermission:()=>promiseNeverReturns?new Promise(()=>{}):Promise.resolve('granted')}});
  compass.start();t.mock.timers.tick(4000);
  assert.deepEqual(changes.at(-1),[null,null,'unavailable']);
  promiseNeverReturns=false;compass.start(true);await Promise.resolve();
  send('deviceorientation',{webkitCompassHeading:13,webkitCompassAccuracy:3});
  assert.deepEqual(changes.at(-1),[13,'compass','active']);
  compass.stop();
  delete globalThis.DeviceOrientationEvent;
  compass.start();
  assert.deepEqual(changes.at(-1),[null,null,'unsupported']);
  send('deviceorientation',{webkitCompassHeading:85,webkitCompassAccuracy:3});
  assert.deepEqual(changes.at(-1),[85,'compass','active']);
});

test('a legacy permission method can grant its supported form within the compass gesture',async t=>{
  const calls=[];
  const {compass,changes,send}=compassHarness(t,{DeviceOrientationEvent:{requestPermission(...args){
    calls.push(args);
    if (args.length) throw new TypeError();
    return Promise.resolve('granted');
  }}});
  compass.start();await Promise.resolve();
  assert.deepEqual(calls,[[true],[]]);
  send('deviceorientation',{webkitCompassHeading:208,webkitCompassAccuracy:4});
  assert.deepEqual(changes.at(-1),[208,'compass','active']);
});
