// What a welcome link carries: [name, from, message], as text in the part after
// the #, which browsers never send to a server.
export const clean = (v, most) => (typeof v === 'string' ? [...v.replace(/\s+/g, ' ').trim()].slice(0, most).join('') : '');
export function writeWelcome({ to, from, note }) {
  const bytes = new TextEncoder().encode(JSON.stringify([clean(to, 40), clean(from, 40), clean(note, 200)]));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** What a welcome link says, or null where it is damaged. */
export function readWelcome(code) {
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const [to, from, note] = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return clean(to, 40) ? { to: clean(to, 40), from: clean(from, 40), note: clean(note, 200) } : null;
  } catch { return null; }
}
