// A film of the best swings or pitches of one practice, tall like a phone:
// how it went, then the best ones at full speed and in slow motion, then what
// got better.
import { plural } from './dom.js';
import { handOver } from './send.js';
import { BALL, CHALK, HEAD, INK, MIST, PINE, fonts, ground, pill, record, recorderType, ring, write } from './share.js';
import { ClipView, batPath, bounds, frameAt, shaped } from './figure.js';
import { load } from '../store.js';
import { KEY_MOMENT } from '../analysis/checks.js';
import { MOVES, moveOf } from '../analysis/moves.js';

const W = 720, H = 1280, SEEN = 1110, PAD = 44, SLOW = 0.25, WIPE = 300; // SEEN: how much of the height a rep gets, above its name; WIPE: how long one part takes to cover the next, in ms
const OPEN = 2300, END = 2900;

export const canFilm = () => !!recorderType();

/** top: the best reps, { rep, n, score }, best first; sum: as summarize() gives it; date: in words. */
export function shareReel({ who, move, top, sum, date }) {
  const w = MOVES[move], title = who.name === 'Me' ? 'My practice' : `${who.name}’s practice`;
  handOver({
    title: 'Highlight film', name: `${title} ${date}`.replaceAll('’', ''), message: `${title}, ${date}`, text: '', wait: 'Putting your best ones together. This takes about half a minute.',
    make: (on, signal) => reel({ w, title, date, top, sum }, on, signal),
  });
}

async function reel({ w, title, date, top, sum }, onProgress, signal) {
  const [back] = await Promise.all([picture(`art/${w.sport === 'pitching' ? 'pitch' : 'hit'}.webp`), fonts()]);
  const parts = [{ length: OPEN, draw: opening }];
  // The best one comes last.
  for (const [i, { rep, n, score }] of [...top].reverse().entries()) {
    const clip = await load(rep.id);
    signal.throwIfAborted();
    if (clip) parts.push(await swing(clip, `${w.act} ${n} of ${sum.count}`, score, i === top.length - 1 && top.length > 1 ? `Best ${w.rep}` : ''));
  }
  if (parts.length < 2) throw new Error('nothing to show');
  parts.push({ length: END, draw: ending });
  let at = 0;
  for (const p of parts) { p.from = at; at += p.length; }

  const c = document.createElement('canvas'), ctx = c.getContext('2d', { alpha: false });
  c.width = W; c.height = H;
  const draw = async (ms) => {
    const i = Math.max(0, parts.findLastIndex((p) => ms >= p.from)), p = parts[i], into = ms - p.from, left = p.length - into;
    await p.draw(ctx, into);
    if (i && into < WIPE) wipe(ctx, 0.5 + into / WIPE / 2);
    else if (i < parts.length - 1 && left < WIPE) wipe(ctx, (1 - left / WIPE) / 2);
  };
  try { return await record(c, draw, at, recorderType(), onProgress, signal); } finally { parts.forEach((p) => p.dispose?.()); }

  /** What is behind the words at the start and the end. */
  function stage(ms) {
    ground(ctx, W, H);
    if (back) {
      const k = (Math.max(W / back.width, 900 / back.height)) * (1.04 + ms / 60000);
      ctx.drawImage(back, (W - back.width * k) / 2, (900 - back.height * k) / 2, back.width * k, back.height * k);
      const g = ctx.createLinearGradient(0, 300, 0, 900);
      g.addColorStop(0, 'rgba(6,26,21,0)'); g.addColorStop(1, PINE);
      ctx.fillStyle = g; ctx.fillRect(0, 300, W, 600);
      ctx.fillStyle = PINE; ctx.fillRect(0, 899, W, H - 899);
    }
  }
  function opening(_, ms) {
    stage(ms);
    const u = ease(ms / 600), y = write(ctx, title, PAD, 700 + (1 - u) * 40, W - PAD * 2, `730 76px ${HEAD}`, 82, '#fff', 3);
    write(ctx, `${date}, ${plural(sum.count, w.rep, w.reps)}`, PAD, y + 10, W - PAD * 2, `470 34px ${HEAD}`, 44, CHALK, 2);
    if (sum.score != null) {
      ring(ctx, Math.round(sum.score * ease((ms - 250) / 1000)), PAD + 88, 1100, 80);
      write(ctx, 'average match with the goal', PAD + 210, 1062, W - PAD * 2 - 210, `560 34px ${HEAD}`, 42, '#fff', 2);
    }
  }
  function ending(_, ms) {
    stage(ms + OPEN);
    const u = ease(ms / 600), better = sum.better.slice(0, 2).map((b) => b.check.label);
    let y = write(ctx, better.length ? 'What got better' : 'Nice work', PAD, 700 + (1 - u) * 40, W - PAD * 2, `730 68px ${HEAD}`, 76, '#fff', 2) + 18;
    for (const [i, label] of better.entries()) {
      ctx.globalAlpha = ease((ms - 250 - i * 200) / 400);
      pill(ctx, PAD, y, 52, 52, BALL);
      ctx.strokeStyle = INK; ctx.lineWidth = 6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(PAD + 15, y + 27); ctx.lineTo(PAD + 23, y + 35); ctx.lineTo(PAD + 38, y + 17); ctx.stroke();
      y = write(ctx, label, PAD + 74, y + 4, W - PAD * 2 - 74, `560 38px ${HEAD}`, 46, CHALK, 1) + 24;
      ctx.globalAlpha = 1;
    }
    write(ctx, 'Made with Softball coach', PAD, 1190, W - PAD * 2, `640 28px ${HEAD}`, 34, BALL);
  }
}

const ease = (u) => { const x = Math.min(1, Math.max(0, u)); return 1 - (1 - x) ** 3; };

async function picture(src) {
  const img = new Image();
  img.src = src;
  try { await img.decode(); return img; } catch { return null; }
}

/** A slanted band that runs across, and hides the cut. u from 0 to 1; at a half all is covered. */
function wipe(ctx, u) {
  const lean = 180, x = -W - lean * 2 + u * (W + lean) * 2, wide = W + lean * 2;
  const band = (from, to, colour) => { ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(from + lean, 0); ctx.lineTo(to + lean, 0); ctx.lineTo(to, H); ctx.lineTo(from, H); ctx.closePath(); ctx.fill(); };
  band(x - 46, x + wide + 46, BALL);
  band(x, x + wide, PINE);
}

/** One rep: at full speed first, then slowly around the moment that counts. */
async function swing(clip, name, score, flag) {
  const a = clip.analysis, move = moveOf(clip), key = a.times[KEY_MOMENT[move]], s = a.stretch, end = clip.frames.at(-1).t;
  const full = [Math.max(clip.frames[0].t, key - 1.1 * s), Math.min(end, key + 0.55 * s)], slow = [Math.max(full[0], key - 0.42 * s), Math.min(end, key + 0.34 * s)];
  // Only the pictures that will be seen, so that three clips fit into a phone's memory.
  const i = frameAt(clip, full[0]), j = frameAt(clip, full[1]) + 1;
  const shown = { ...clip, frames: clip.frames.slice(i, j), bat: clip.bat && { ...clip.bat, tips: clip.bat.tips?.slice(i, j) ?? [] } };
  const view = new ClipView(shown, { box: shaped(bounds(clip), clip, W / SEEN) }), path = MOVES[move].bat ? batPath(shown) : null;
  await view.ready();
  const one = ((full[1] - full[0]) / s) * 1000 + 250, two = ((slow[1] - slow[0]) / s / SLOW) * 1000 + 350;
  return {
    length: one + two, dispose: () => view.dispose(),
    async draw(ctx, ms) {
      const second = ms >= one, t = second ? Math.min(slow[1], slow[0] + ((ms - one) / 1000) * SLOW * s) : Math.min(full[1], full[0] + (ms / 1000) * s);
      await view.show(frameAt(shown, t), second ? { path } : { body: false });
      ctx.fillStyle = PINE; ctx.fillRect(0, 0, W, H);
      const { canvas: c } = view, k = Math.min(W / c.width, SEEN / c.height), tall = c.height * k, y = (SEEN - tall) / 2;
      ctx.drawImage(c, (W - c.width * k) / 2, y, c.width * k, tall);
      const g = ctx.createLinearGradient(0, y + tall - 70, 0, y + tall);
      g.addColorStop(0, 'rgba(10,42,34,0)'); g.addColorStop(1, PINE);
      ctx.fillStyle = g; ctx.fillRect(0, y + tall - 70, W, 71);
      if (flag) { ctx.font = `680 34px ${HEAD}`; const wide = ctx.measureText(flag).width + 52; pill(ctx, PAD, 48, wide, 66, BALL); ctx.fillStyle = INK; ctx.textBaseline = 'middle'; ctx.fillText(flag, PAD + 26, 82); }
      write(ctx, name, PAD, H - 150, W - PAD * 2 - 190, `700 50px ${HEAD}`, 56, '#fff', 1);
      write(ctx, second ? 'Slow motion' : 'Full speed', PAD, H - 88, W - PAD * 2 - 170, `480 32px ${HEAD}`, 40, MIST, 1);
      if (score != null) ring(ctx, score, W - PAD - 66, H - 96, 62);
    },
  };
}
