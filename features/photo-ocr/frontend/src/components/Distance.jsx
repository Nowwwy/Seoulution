import { meters } from '../lib/geo.js';

/** Straight-line distance from the traveler's measured location, always labelled approximate. */
export default function Distance({ t, here, target }) {
  if (!here || !target) return null;
  return (
    <p className="distance">
      <strong>{t('straight')} {meters(here, target)} m</strong>
      <small>{t('approxNote')}</small>
    </p>
  );
}
