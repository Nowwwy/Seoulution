import { useEffect, useRef } from 'react';
import type { Messages } from './i18n.ts';

type Props = {
  m: Messages;
  distance: number;
  source: 'GPS' | 'SIMULATION';
  busy: boolean;
  reconnecting: boolean;
  uncertain: boolean;
  uncertaintyLabel: string;
  autoPending: boolean;
  error: string | null;
  onReroute: () => void;
  onClose: () => void;
};

// 경로 이탈을 확인하면 한 번 알린다. 5초 안에 닫으면 자동 재탐색을 취소한다.
// 재탐색이 실패하면 모달과 기존 경로를 그대로 두고 오류만 보여준다(수동 재시도 가능).
export function DeviationModal({ m, distance, source, busy, reconnecting, uncertain, uncertaintyLabel, autoPending, error, onReroute, onClose }: Props) {
  const rerouteButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    rerouteButton.current?.focus();
    return () => previous?.focus?.();
  }, []);

  return (
    <div className="modal-backdrop">
      <div ref={dialog} className="modal" role="alertdialog" aria-modal="true"
        aria-labelledby="deviation-title" aria-describedby="deviation-body"
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
          if (event.key !== 'Tab' || !dialog.current) return;
          // 모달 안에서만 포커스가 돌도록 한다
          const buttons = Array.from(dialog.current.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
          if (buttons.length === 0) return;
          const first = buttons[0];
          const last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }}>
        <span className="badge">{source === 'GPS' ? m.sourceGps : m.sourceVirtual}</span>
        <h2 id="deviation-title">{m.modalTitle}</h2>
        <div id="deviation-body">
          <p>{m.modalBody(distance)}</p>
          <p>{m.modalSafety}</p>
          {source === 'GPS' && <p className="hint">{m.modalUncertainty}</p>}
        </div>
        {autoPending && !uncertain && !busy && <p role="status">{m.autoReroute}</p>}
        {uncertain && <p role="status">{uncertaintyLabel}</p>}
        {error && <p role="alert">{error}</p>}
        {busy && <p role="status">{reconnecting ? m.reconnecting : m.loadingRoute}</p>}
        <div className="row">
          <button ref={rerouteButton} type="button" disabled={busy || uncertain} onClick={onReroute}>{m.modalReroute}</button>
          <button type="button" className="secondary" onClick={onClose}>{m.modalClose}</button>
        </div>
      </div>
    </div>
  );
}
