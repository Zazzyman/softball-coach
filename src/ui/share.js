// Makes something to send from a rep: a slow-motion video with the tips on it,
// a picture with the tips, or a file that opens in someone else's app.
import { day } from './dom.js';
import { handOver } from './send.js';
import { ClipView, frameAt, matchTime } from './figure.js';
import { packRep } from '../backup.js';
import { KEY_MOMENT } from '../analysis/checks.js';
import { MOVES, moveOf } from '../analysis/moves.js';
import { tell } from '../analysis/compare.js';
import { toJpeg } from '../pose/extract.js';

export const INK = '#0a1f19', PINE = '#0a2a22', BALL = '#dff02a', CHALK = '#f4f7f1', MIST = '#a9bdb4';
export const HEAD = '"Mona Sans", system-ui, sans-serif', TEXT = HEAD;
/** The first kind of video this browser can make, [type, ending], or nothing. */
export const recorderType = () => globalThis.MediaRecorder && HTMLCanvasElement.prototype.captureStream && TYPES.find(([t]) => MediaRecorder.isTypeSupported(t));
const TYPES = [['video/mp4;codecs=avc1.42E01F', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm']];

export function shareRep({ clip, goal, result, who, mine, theirs }) {
  const w = MOVES[moveOf(clip)], whose = who.name === 'Me' ? `My ${w.rep}` : `${who.name}’s ${w.rep}`, title = `${whose}, ${day(clip.created)}`;
  // Copies, so that the page behind can go on being used.
  const views = [mine, theirs].filter(Boolean).map((v) => new ClipView(v.clip, { box: v.box, flip: v.flip }));
  const faults = result?.faults.slice(0, 3) ?? [];
  const tips = faults.map((f) => `${tell(f).title}: ${tell(f).fix}`).join('\n');
  const type = recorderType();
  const parts = { views, clip, goal, faults, title, score: result?.score };
  handOver({
    title: `Send this ${w.rep}`, name: title.replaceAll('’', ''), text: 'Only send it to people who may see this player’s video.', message: [title, tips].filter(Boolean).join('\n'),
    kinds: [
      type && { title: 'Video with tips', about: goal ? 'Slow motion, next to the goal' : 'Slow motion', make: (on, signal) => film(parts, type, on, signal) },
      { title: 'Picture with tips', about: 'The main things to fix', make: async () => ({ blob: await poster(parts), ext: 'jpg', preview: 'image' }) },
      { title: 'File for Softball coach', about: 'For a coach who has this app too', make: async () => ({ blob: await packRep(clip, goal), ext: 'zip' }) },
    ].filter(Boolean),
  });
}

export const fonts = () => Promise.all([document.fonts?.load(`700 40px ${HEAD}`), document.fonts?.load(`450 20px ${TEXT}`)]).catch(() => {});

/** Writes text in lines no wider than width; returns where the next line goes. */
export function write(ctx, text, x, y, width, font, height, colour, most = 99) {
  ctx.font = font; ctx.fillStyle = colour; ctx.textBaseline = 'top';
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (ctx.measureText(next).width <= width || !lines.at(-1)) lines[lines.length - 1] = next; else lines.push(word);
  }
  if (lines.length > most) { lines.length = most; lines[most - 1] = `${lines[most - 1].replace(/[.,]?\s?\S*$/, '')}…`; }
  lines.forEach((l, i) => ctx.fillText(l, x, y + i * height));
  return y + lines.length * height;
}

export function pill(ctx, x, y, w, h, colour, r = h / 2) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fillStyle = colour; ctx.fill();
}
/** The match with the goal, as the same ring the app shows. */
export function ring(ctx, score, x, y, r) {
  ctx.lineWidth = r * 0.19; ctx.lineCap = 'round';
  for (const [to, colour] of [[1, 'rgba(255,255,255,.14)'], [score / 100, BALL]]) { ctx.strokeStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * to); ctx.stroke(); }
  ctx.font = `700 ${r * 0.62}px ${HEAD}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`${score}%`, x, y + r * 0.03);
  ctx.textAlign = 'left';
}
/** The dark ground everything stands on. */
export function ground(ctx, W, H) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#12402f'); g.addColorStop(0.5, PINE); g.addColorStop(1, '#061a15');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

/** Puts the frame views side by side at the top, each with its name. */
async function panels(ctx, { views, clip, goal }, time, width, height, mark) {
  const i = frameAt(clip, time);
  await views[0].show(i, { mark });
  if (goal) await views[1].show(frameAt(goal, matchTime(clip.analysis, goal.analysis, time)), { mark });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  const each = (width - (views.length - 1) * 6) / views.length;
  views.forEach(({ canvas: c }, n) => {
    const k = Math.min(each / c.width, height / c.height), x = n * (each + 6) + (each - c.width * k) / 2;
    ctx.drawImage(c, x, (height - c.height * k) / 2, c.width * k, c.height * k);
    const name = n ? 'Goal' : 'You';
    ctx.font = `600 ${width / 40}px ${TEXT}`;
    const pad = width / 60, tall = width / 23, wide = ctx.measureText(name).width + pad * 2, left = n * (each + 6) + pad;
    pill(ctx, left, pad, wide, tall, n ? CHALK : BALL);
    ctx.fillStyle = INK; ctx.textBaseline = 'middle'; ctx.fillText(name, left + pad, pad + tall / 2);
  });
}

async function poster(parts) {
  await fonts();
  const { clip, faults, title, score } = parts, W = 1080, H0 = 660, pad = 48, text = W - pad * 2;
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  /** Lays the words out; on the first pass only to learn how tall it gets. */
  const words = () => {
    let y = write(ctx, title, pad, H0 + 52, text - 220, `700 54px ${HEAD}`, 62, '#fff') + 4;
    if (score != null) {
      y = Math.max(write(ctx, 'Match with the goal', pad, y + 4, text - 220, `450 29px ${TEXT}`, 38, MIST), H0 + 214);
      ring(ctx, score, W - pad - 82, H0 + 130, 74);
    }
    if (!faults.length) y = write(ctx, parts.goal ? 'This one matched the goal.' : 'Not compared with a goal yet.', pad, y + 20, text, `450 32px ${TEXT}`, 42, CHALK);
    for (const [n, f] of faults.entries()) {
      const t = tell(f);
      pill(ctx, pad, y + 30, 48, 48, n ? 'rgba(255,255,255,.12)' : BALL);
      ctx.font = `700 26px ${HEAD}`; ctx.fillStyle = n ? '#fff' : INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n + 1), pad + 24, y + 55); ctx.textAlign = 'left';
      y = write(ctx, t.title, pad + 72, y + 30, text - 72, `680 ${n ? 38 : 43}px ${HEAD}`, n ? 46 : 51, '#fff');
      y = write(ctx, t.fix, pad + 72, y + 4, text - 72, `430 29px ${TEXT}`, 40, MIST);
    }
    return write(ctx, 'Made with Softball coach', pad, y + 44, text, `600 24px ${TEXT}`, 30, BALL) + 40;
  };
  c.width = W; c.height = 10;
  const H = Math.round(words());
  c.height = H;
  ground(ctx, W, H);
  words();
  const t = faults[0] && tell(faults[0]);
  await panels(ctx, parts, clip.analysis.times[t?.phase] ?? clip.analysis.times[KEY_MOMENT[moveOf(clip)]], W, H0, t?.joints ?? []);
  return toJpeg(c, 0.88);
}

const SLOW = 0.3, STOP = 3400; // speed of the slow motion; how long a tip stays, in ms

async function film(parts, type, onProgress, signal) {
  await fonts();
  await Promise.all(parts.views.map((v) => v.ready()));
  signal.throwIfAborted();
  const { clip, faults, title, score } = parts, { times, stretch } = clip.analysis, W = 720, H0 = 450, H = 720;
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { alpha: false });
  c.width = W; c.height = H;
  const first = clip.frames[0].t, last = clip.frames.at(-1).t, playing = ((last - first) / stretch / SLOW) * 1000;
  // What to show when: the whole move first, then one stop for each fault.
  const total = playing + 500 + faults.length * STOP;
  const draw = async (ms) => {
    const n = ms < playing + 500 ? -1 : Math.min(faults.length - 1, Math.floor((ms - playing - 500) / STOP)), t = n >= 0 && faults.length ? tell(faults[n]) : null;
    ground(ctx, W, H);
    await panels(ctx, parts, t ? times[t.phase] : Math.min(last, first + (ms / 1000) * SLOW * stretch), W, H0, t?.joints ?? []);
    if (t) {
      const y = write(ctx, t.title, 32, H0 + 30, W - 64, `700 37px ${HEAD}`, 43, '#fff', 2);
      write(ctx, t.fix, 32, y + 8, W - 64, `450 24px ${TEXT}`, 33, MIST, 5);
    } else {
      if (score != null) ring(ctx, score, W - 104, H0 + 104, 62);
      const y = write(ctx, title, 32, H0 + 38, W - (score == null ? 64 : 230), `700 37px ${HEAD}`, 43, '#fff', 3);
      write(ctx, score == null ? 'Slow motion' : 'Match with the goal, in slow motion', 32, y + 8, W - (score == null ? 64 : 230), `450 24px ${TEXT}`, 33, MIST);
    }
  };
  return record(c, draw, total, type, onProgress, signal);
}

/** Plays draw(ms) onto a canvas and records it, so it takes as long as it lasts. */
export async function record(c, draw, total, [mimeType, ext], onProgress, signal) {
  await draw(0);
  const stream = c.captureStream(30), recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4e6 }), chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const ended = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = (e) => reject(e.error ?? new Error('recording')); });
  recorder.start(500);
  try {
    const began = performance.now();
    for (let ms = 0; ms < total; ms = performance.now() - began) {
      signal.throwIfAborted();
      await draw(ms);
      onProgress(ms / total);
      await new Promise((r) => setTimeout(r, 25)); // unlike frames, this goes on in the background
    }
    if (recorder.state !== 'inactive') recorder.stop();
    await ended;
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
  }
  const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
  if (blob.size < 2000) throw new Error('empty recording');
  return { blob, ext, preview: 'video' };
}
