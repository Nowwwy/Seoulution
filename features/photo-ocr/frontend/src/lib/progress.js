import { useEffect, useState } from 'react';
import { storage } from '../api.js';
import { progressLeg, journeyFraction } from './itinerary.js';
import { transferAt, transferTasks } from './transfer.js';

export function useJourneyProgress(trip,gps) {
  const steps=trip?.route?.steps || [], index=trip?.index ?? 0, step=steps[index];
  const info=step && transferAt(steps,index);
  const leg=trip && progressLeg(trip);
  const [memory,setMemory]=useState(null);
  // Session storage retains indoor confirmations through reloads and language changes.
  const saved=memory?.leg===leg ? memory.value : Number(storage.get('transfer:'+leg)) || 0;
  const cursor=Math.max(0,Math.min(transferTasks.length,saved));
  const transfer=info && !trip.aboard && cursor<transferTasks.length ? info : null;
  function setCursor(value) {
    storage.set('transfer:'+leg,String(value));
    setMemory({leg,value});
  }
  const checkpoint='ride:'+leg;
  const [last,setLast]=useState(null);
  const trusted=trip?.aboard && gps.leg===leg && !['gpsOff','stopReverse'].includes(gps.state);
  const observed=trusted && Number.isInteger(gps.stopIndex) ? gps.stopIndex : 0;
  const remembered=trip?.aboard ? Math.max(Number(storage.get(checkpoint)) || 0,last?.key===checkpoint ? last.index : 0,observed) : 0;
  useEffect(()=>{
    if (!trip?.aboard) { storage.remove(checkpoint); setLast(null); return; }
    if (observed>0 && observed>Number(storage.get(checkpoint))) {
      storage.set(checkpoint,String(observed)); setLast({key:checkpoint,index:observed});
    }
  },[checkpoint,trip?.aboard,observed]);

  const fraction = journeyFraction(trip, cursor, remembered);
  return {leg,transfer,cursor,setCursor,fraction,stopIndex:remembered};
}
