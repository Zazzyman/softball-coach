/** A softball seen close up, seams and stitches drawn from the real curve. */
export function ball() {
  const R = 200, C = 200;
  const seam = (side) => {
    // One seam as an arc of a circle whose middle sits outside the ball.
    const cx = C + side * 262, r = 178;
    const pts = [];
    for (let a = -62; a <= 62; a += 1) {
      const t = (a * Math.PI) / 180;
      pts.push([cx - side * r * Math.cos(t), C + r * Math.sin(t), t]);
    }
    return { pts, cx, side };
  };
  const inside = ([x, y]) => Math.hypot(x - C, y - C) < R - 3;
  let lines = '', stitches = '';
  for (const { pts, side } of [seam(-1), seam(1)]) {
    const on = pts.filter(inside);
    lines += `<path d="M${on.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}" fill="none" stroke="#a9b414" stroke-width="2.5"/>`;
    on.forEach(([x, y, t], i) => {
      if (i % 5 !== 2) return;
      const n = [-side * Math.cos(t), Math.sin(t)], along = [side * Math.sin(t), Math.cos(t)];
      for (const s of [-1, 1]) {
        const x1 = x + n[0] * 2.5 * s, y1 = y + n[1] * 2.5 * s;
        const x2 = x + n[0] * 17 * s + along[0] * 9, y2 = y + n[1] * 17 * s + along[1] * 9;
        stitches += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
      }
    });
  }
  const wrap = document.createElement('div');
  wrap.className = 'ball';
  wrap.innerHTML = `<svg viewBox="0 0 400 400" aria-hidden="true">
    <defs><radialGradient id="shine" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#f6ff6b"/><stop offset=".55" stop-color="#e2f02c"/><stop offset="1" stop-color="#b3bf17"/></radialGradient></defs>
    <circle cx="200" cy="200" r="200" fill="url(#shine)"/>${lines}
    <path d="${stitches}" stroke="#c8102e" stroke-width="5.500" stroke-linecap="round" fill="none"/></svg>`;
  return wrap;
}

/** Where to stand the phone, seen from above. */
export function setupPicture(sport) {
  const wrap = document.createElement('div');
  wrap.className = 'setup-picture';
  const hit = sport === 'hitting';
  // People seen from above: shoulders, cap and brim, feet, and the bat or arm.
  const person = (extra) => `<g stroke="#1c1d12" stroke-width="2.5" stroke-linejoin="round">${extra}
      <rect x="-27" y="-11" width="54" height="22" rx="11" fill="#fff"/>
      <path d="M-8 6a12 12 0 0 1 16 0l1 11H-9z" fill="#c8102e"/><circle r="11" fill="#c8102e"/></g>`;
  const text = (x, y, words, anchor = 'start') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${words}</text>`;
  wrap.innerHTML = `<svg viewBox="0 0 360 220" role="img" aria-label="${hit ? 'Seen from above: the phone stands across the plate, facing the batter’s chest.' : 'Seen from above: the phone stands on the throwing-arm side, level with the pitcher.'}">
    <rect width="360" height="220" fill="#c9783f"/><rect width="360" height="22" fill="#5f8f2f"/>
    <path d="M131 184 58 46M157 184l${hit ? 73 : 110}-138" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="5 6"/>
    <path d="M236 78h92m-15-10 15 10-15 10" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${text(236, 62, hit ? 'to the pitcher' : 'to the catcher')}
    ${hit
    ? `<rect x="108" y="48" width="74" height="56" fill="none" stroke="#fff" stroke-width="3"/>
       <path d="M160 118h-20l-12 11 12 11h20z" fill="#fff"/>
       <g transform="translate(145 76)">${person('<path d="M-22 6-52-14" stroke-width="7" stroke="#f0d9a0" stroke-linecap="round"/><path d="M-26 0-18 13M24 2-16 14" stroke-width="6" stroke="#8a5a3c"/>')}</g>`
    : `<circle cx="144" cy="78" r="44" fill="#b5652f"/><rect x="118" y="62" width="7" height="32" fill="#fff"/>
       <g transform="translate(146 78) rotate(-90)">${person('<path d="M-24 2-32 24" stroke-width="7" stroke="#8a5a3c" stroke-linecap="round"/><circle cx="-33" cy="28" r="7" fill="#e6f531"/>')}</g>`}
    <rect x="124" y="184" width="40" height="14" rx="4" fill="#1c1d12"/><circle cx="144" cy="188" r="3" fill="#e6f531"/>
    ${text(176, 197, 'your phone, 10 to 15 ft')}
  </svg>`;
  return wrap;
}
