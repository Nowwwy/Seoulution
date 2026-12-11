import { useEffect, useRef } from 'react';

/** Full-screen Korean question card to show a person nearby. */
export default function KoreanCardDialog({ t, card, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    if (card && !node.open) node.showModal();
    if (!card && node.open) node.close();
  }, [card]);
  return (
    <dialog ref={dialog} className="card-dialog" aria-label={t('showCard')} onClose={onClose}>
      {card && <>
        <p className="card-prompt">{card.prompt}</p>
        <p className="card-text" lang="ko">{card.ko}</p>
        <form method="dialog"><button className="primary">{t('closeCard')}</button></form>
      </>}
    </dialog>
  );
}
