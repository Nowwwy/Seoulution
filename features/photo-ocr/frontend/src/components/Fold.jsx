export default function Fold({title,preview,t,children,className='',id,open,onToggle}) {
  return <details id={id} className={'guide-fold '+className} open={open} onToggle={onToggle}>
    <summary><span className="fold-title">{title}</span>
      <small className="fold-open">{t('expandDetails')} ⌄</small><small className="fold-close">{t('collapseDetails')} ⌃</small>
      {preview && <span className="fold-preview">{preview}</span>}
    </summary>{children}
  </details>;
}
