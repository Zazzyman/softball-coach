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

const INK = '#1c1d12', BALL = '#e6f531', RED = '#c8102e';
const HEAD = '"Barlow Condensed", "Arial Narrow", sans-serif', TEXT = 'Barlow, system-ui, sans-serif';
const TYPES = [['video/mp4;codecs=avc1.42E01F', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm']];

export function shareRep({ clip, goal, result, who, mine, theirs }) {
  const w = MOVES[moveOf(clip)], whose = who.name === 'Me' ? `My ${w.rep}` : `${who.name}’s ${w.rep}`, title = `${whose}, ${day(clip.created)}`;
  // Copies, so that the page behind can go on being used.
  const views = [mine, theirs].filter(Boolean).map((v) => new ClipView(v.clip, { box: v.box, flip: v.flip }));
  const faults = result?.faults.slice(0, 3) ?? [];
  const tips = faults.map((f) => `${tell(f).title}: ${tell(f).fix}`).join('\n');
  const type = globalThis.MediaRecorder && HTMLCanvasElement.prototype.captureStream && TYPES.find(([t]) => MediaRecorder.isTypeSupported(t));
  const parts = { views, clip, goal, faults, title, score: result?.score };
  handOver({
    title: `Send this ${w.rep}`, name: title.replaceAll('’', ''), text: 'It shows the video of the player, so only send it to people who may see it.', message: [title, tips].filter(Boolean).join('\n'),
    kinds: [
      type && { title: 'Video with tips', about: goal ? 'Slow motion next to the goal, stopping at each thing to fix' : 'Slow motion', make: (on, signal) => film(parts, type, on, signal) },
      { title: 'Picture with tips', about: 'One picture with the main things to fix', make: async () => ({ blob: await poster(parts), ext: 'jpg', preview: 'image' }) },
      { title: 'File for Softball coach', about: 'A coach opens it in their own app and goes through it frame by frame', make: async () => ({ blob: await packRep(clip, goal), ext: 'zip' }) },
    ].filter(Boolean),
  });
}

const fonts = () => Promise.all([document.fonts?.load(`700 40px ${HEAD}`), document.fonts?.load(`600 20px ${TEXT}`), document.fonts?.load(`400 20px ${TEXT}`)]).catch(() => {});

/** Writes text in lines no wider than width; returns where the next line goes. */
function write(ctx, text, x, y, width, font, height, colour, most = 99) {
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
    const pad = width / 80, wide = ctx.measureText(name).width + pad * 2;
    ctx.fillStyle = BALL; ctx.fillRect(n * (each + 6) + pad, pad, wide, width / 26);
    ctx.fillStyle = INK; ctx.textBaseline = 'middle'; ctx.fillText(name, n * (each + 6) + pad * 2, pad + width / 51);
  });
}

async function poster(parts) {
  await fonts();
  const { clip, faults, title, score } = parts, W = 1080, H0 = 660, pad = 48, text = W - pad * 2;
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  /** Lays the words out; on the first pass only to learn how tall it gets. */
  const words = () => {
    let y = write(ctx, title, pad, H0 + 40, text - 200, `700 60px ${HEAD}`, 62, INK) + 4;
    if (score != null) { write(ctx, `${score}%`, W - pad - 150, H0 + 40, 160, `700 72px ${HEAD}`, 72, INK); write(ctx, 'match', W - pad - 150, H0 + 108, 160, `600 26px ${TEXT}`, 30, INK); y = Math.max(y, H0 + 142); }
    if (!faults.length) y = write(ctx, parts.goal ? 'This one matched the goal.' : 'Not compared with a goal yet.', pad, y + 20, text, `400 32px ${TEXT}`, 42, INK);
    for (const [n, f] of faults.entries()) {
      const t = tell(f);
      ctx.fillStyle = RED; ctx.fillRect(pad, y + 28, 8, 40);
      y = write(ctx, t.title, pad + 26, y + 24, text - 26, `700 ${n ? 42 : 50}px ${HEAD}`, n ? 46 : 54, INK);
      y = write(ctx, t.fix, pad + 26, y + 4, text - 26, `400 30px ${TEXT}`, 39, INK);
    }
    return write(ctx, 'Made with Softball coach', pad, y + 36, text, `600 24px ${TEXT}`, 30, INK) + 36;
  };
  c.width = W; c.height = 10;
  const H = Math.round(words());
  c.height = H;
  ctx.fillStyle = BALL; ctx.fillRect(0, 0, W, H);
  words();
  const t = faults[0] && tell(faults[0]);
  await panels(ctx, parts, clip.analysis.times[t?.phase] ?? clip.analysis.times[KEY_MOMENT[moveOf(clip)]], W, H0, t?.joints ?? []);
  return toJpeg(c, 0.88);
}

const SLOW = 0.3, STOP = 3400; // speed of the slow motion; how long a tip stays, in ms

/** Plays the rep onto a canvas and records it, so it takes as long as it lasts. */
async function film(parts, [mimeType, ext], onProgress, signal) {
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
    ctx.fillStyle = BALL; ctx.fillRect(0, 0, W, H);
    await panels(ctx, parts, t ? times[t.phase] : Math.min(last, first + (ms / 1000) * SLOW * stretch), W, H0, t?.joints ?? []);
    if (t) {
      const y = write(ctx, t.title, 28, H0 + 24, W - 56, `700 44px ${HEAD}`, 46, INK, 2);
      write(ctx, t.fix, 28, y + 8, W - 56, `400 25px ${TEXT}`, 32, INK, 5);
    } else {
      const y = write(ctx, title, 28, H0 + 24, W - 56, `700 44px ${HEAD}`, 46, INK, 2);
      write(ctx, score == null ? 'Slow motion' : `${score}% match with the goal, in slow motion`, 28, y + 8, W - 56, `400 25px ${TEXT}`, 32, INK);
    }
  };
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
  } finally { if (recorder.state !== 'inactive') recorder.stop(); }
  await ended;
  stream.getTracks().forEach((t) => t.stop());
  const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
  if (blob.size < 2000) throw new Error('empty recording');
  return { blob, ext, preview: 'video' };
}
