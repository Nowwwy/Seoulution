// The direction cone uses the same north-relative angle on both map renderers.
export const headingCone = '<path data-bearing d="M0 -4 L-7 -19 Q0 -24 7 -19 Z" fill="#287be0" fill-opacity=".58" visibility="hidden"/>';

export function rotateCone(cone, heading, mapHeading = 0) {
  if (!cone) return;
  const valid = Number.isFinite(heading);
  cone.setAttribute('visibility', valid ? 'visible' : 'hidden');
  if (valid) cone.setAttribute('transform', `rotate(${heading - (mapHeading || 0)})`);
}
