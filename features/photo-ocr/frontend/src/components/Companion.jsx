import { useState } from 'react';
import { sectorQuestion } from '../lib/journey.js';

export default function Companion({trip,phase,t,on,gpsAlert,task,detail}) {
  const [question,setQuestion]=useState('');
  const [turns,setTurns]=useState([]);
  const photoResult = !gpsAlert && trip.result?.source === 'photo' ? trip.result : null;
  const context = photoResult?.say.text || detail;
  const phrase=(gpsAlert && (trip.aboard?'다음 정차 지점에서 내리려고 해요. 어디에서 내려야 하나요?':'예정 경로에서 벗어난 것 같아요. 어디로 가야 하나요?'))
    || photoResult?.card.ko || task?.phrase || sectorQuestion(trip,phase) || '이곳에서 어느 쪽으로 가야 하나요?';
  async function send(event) {
    event.preventDefault();
    const text=question.trim();
    if (!text) return;
    const answer=await on.ask(text);
    if (!answer) return;
    setTurns(history=>[...history.slice(-9),{text,answer}]);
    setQuestion('');
  }
  function now() {
    setTurns(history=>[...history.slice(-9),{text:t('showThisStep'),answer:{say:{text:context},card:{ko:phrase}}}]);
  }
  return <section className="companion" id="korean-help" aria-label={t('companion')}>
    <blockquote className="chat-bubble" lang="ko">{phrase}</blockquote>
    <p className="card-context">{context}</p>
    <button type="button" className="secondary" onClick={()=>on.openCard({ko:phrase,prompt:t('help')})}>{t('showCard')}</button>
    <button type="button" className="link" onClick={now}>{t('showThisStep')}</button>
    <div className="chat-transcript" role="log" aria-live="polite">{turns.map(({text,answer},i)=>
      <div key={i}><p className="chat-user">{text}</p><div className="answer" tabIndex={-1}>
        <p>{answer.say?.text || t(answer.places?.length?'nearby':'noPlaces')}</p>
        {answer.card?.ko && <button className="link" onClick={()=>on.openCard(answer.card)}>{t('showCard')}</button>}
      </div></div>)}</div>
    <form className="ask-box" onSubmit={send}>
      <input aria-label={t('askLabel')} maxLength="200" value={question} onChange={e=>setQuestion(e.target.value)} placeholder={t('askHint')}/>
      <button className="secondary" disabled={!question.trim()}>{t('askBtn')}</button></form>
  </section>;
}
