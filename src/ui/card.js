// Progress as one picture, to send to a coach or to keep: the match with the
// goal over time, what got better, and the newest medals.
import { day, plural } from './dom.js';
import { handOver } from './send.js';
import { tell } from '../analysis/compare.js';
import { goalName, MOVES, moveOf } from '../analysis/moves.js';
import { toJpeg } from '../pose/extract.js';
import { BALL, CHALK, HEAD, INK, MIST, PINE, fonts, pill, ring, write } from './share.js';

const W = 1080, PAD = 60, WIDE = W - PAD * 2;

/** parts: as periods() gives them; problems: as trends() does; won: medals, newest first; dates: of the first and last rep. */
export function shareProgress({ who, goal, parts, problems, won, dates }) {
  const w = MOVES[moveOf(goal)], name = goalName(goal), title = who.name === 'Me' ? `My ${w.rep} progress` : `${who.name}’s ${w.rep} progress`;
  handOver({
    title: 'Send your progress', text: '', name: title.replaceAll('’', ''), message: title,
    make: async () => ({ blob: await draw({ title, name, w, parts, problems, won, dates }), ext: 'jpg', preview: 'image' }),
  });
}

async function picture(src) {
  const img = new Image();
  img.src = src;
  try { await img.decode(); return img; } catch { return null; } // the words still say it all
}

async function draw({ title, name, w, parts, problems, won, dates }) {
  const [park, ...metal] = await Promise.all([picture('art/kit.webp'), ...won.slice(0, 4).map((m) => picture(`art/medal-${m.metal}.webp`)), fonts()]);
  const shown = parts.filter((p) => p.score != null), first = shown[0], last = shown.at(-1), reps = parts.reduce((n, p) => n + p.count, 0);
  const better = problems.map((t) => ({ title: tell(t).title, from: Math.round(t.shares[0] * 100), to: Math.round(t.shares.at(-1) * 100) })).filter((t) => t.from - t.to >= 10).sort((a, b) => (b.from - b.to) - (a.from - a.to)).slice(0, 3);
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  const head = (text, y) => write(ctx, text, PAD, y, WIDE, `680 40px ${HEAD}`, 50, '#fff', 1);

  /** Draws from top to bottom; the first time only to learn how tall it gets. */
  const all = () => {
    if (park) {
      const k = Math.max(W / park.width, 460 / park.height);
      ctx.drawImage(park, (W - park.width * k) / 2, 460 - park.height * k, park.width * k, park.height * k);
      const g = ctx.createLinearGradient(0, 60, 0, 462);
      g.addColorStop(0, 'rgba(10,42,34,0)'); g.addColorStop(1, PINE);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, 464);
    }
    let y = write(ctx, title, PAD, 262, WIDE, `720 74px ${HEAD}`, 80, '#fff', 2);
    const from = day(dates[0]), to = day(dates[1]);
    y = write(ctx, `${name}, ${from === to ? from : `${from} to ${to}`}`, PAD, y + 8, WIDE, `470 34px ${HEAD}`, 44, MIST, 1) + 44;

    if (last) {
      ring(ctx, last.score, PAD + 122, y + 122, 112);
      const x = PAD + 290, wide = W - PAD - x;
      let at = write(ctx, 'Match with the goal', x, y + 38, wide, `680 44px ${HEAD}`, 54, '#fff', 2);
      const up = last.score - first.score;
      at = write(ctx, first === last ? plural(reps, w.rep, w.reps) : up > 0 ? `Up from ${first.score}% at first` : `${first.score}% at first`, x, at + 6, wide, `480 34px ${HEAD}`, 44, up > 0 ? BALL : MIST, 1);
      if (first !== last) write(ctx, plural(reps, w.rep, w.reps), x, at, wide, `480 34px ${HEAD}`, 44, MIST, 1);
      y += 290;
    }
    if (shown.length > 2) {
      const H = 210, low = Math.max(0, Math.min(...shown.map((p) => p.score)) - 10), high = Math.min(100, Math.max(...shown.map((p) => p.score)) + 5), span = Math.max(10, high - low);
      const at = shown.map((p, i) => [PAD + 16 + (i / (shown.length - 1)) * (WIDE - 32), y + H - ((p.score - low) / span) * H]);
      const path = () => { ctx.beginPath(); at.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); };
      path(); ctx.lineTo(at.at(-1)[0], y + H + 20); ctx.lineTo(at[0][0], y + H + 20); ctx.closePath();
      ctx.fillStyle = 'rgba(223,240,42,.12)'; ctx.fill();
      path(); ctx.strokeStyle = BALL; ctx.lineWidth = 7; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke();
      for (const [i, [px, py]] of at.entries()) { if (i && i < at.length - 1 && at.length > 9) continue; ctx.beginPath(); ctx.arc(px, py, 11, 0, 7); ctx.fillStyle = BALL; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = PINE; ctx.stroke(); }
      const label = (text, px, side) => { ctx.font = `500 28px ${HEAD}`; ctx.fillStyle = MIST; ctx.textBaseline = 'top'; ctx.textAlign = side; ctx.fillText(text, px, y + H + 34); ctx.textAlign = 'left'; };
      label(from, PAD, 'left'); label(to, W - PAD, 'right');
      y += H + 110;
    }
    if (better.length) {
      ctx.font = `500 28px ${HEAD}`; ctx.fillStyle = MIST; ctx.textBaseline = 'top'; ctx.textAlign = 'right'; ctx.fillText('How often it shows', W - PAD, y + 10); ctx.textAlign = 'left';
      y = head('What got better', y) + 24;
      for (const t of better) {
        const right = t.to ? `${t.from}% to ${t.to}%` : 'Fixed';
        ctx.font = `640 32px ${HEAD}`;
        const wide = ctx.measureText(right).width + 44;
        pill(ctx, W - PAD - wide, y - 6, wide, 56, t.to ? 'rgba(255,255,255,.12)' : BALL);
        ctx.fillStyle = t.to ? '#fff' : INK; ctx.textBaseline = 'middle'; ctx.fillText(right, W - PAD - wide + 22, y + 23);
        y = write(ctx, t.title, PAD, y, WIDE - wide - 30, `470 36px ${HEAD}`, 44, CHALK, 1) + 30;
      }
      y += 26;
    }
    if (won.length) {
      y = head(won.length > 1 ? `${won.length} medals` : 'First medal', y) + 24;
      won.slice(0, 4).forEach((m, i) => {
        const size = 200, x = PAD + i * ((WIDE - size) / 3);
        if (metal[i]) ctx.drawImage(metal[i], x, y, size, size);
        ctx.font = `720 ${m.n > 999 ? 46 : m.n > 99 || m.row === 'match' ? 54 : 66}px ${HEAD}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(m.row === 'match' ? `${m.n}%` : String(m.n), x + size / 2, y + size / 2 + 3);
        ctx.font = `520 26px ${HEAD}`; ctx.fillStyle = MIST; ctx.textBaseline = 'top';
        ctx.fillText({ reps: 'reps', days: 'practice days', weeks: 'weeks in a row', match: 'best match' }[m.row], x + size / 2, y + size + 14);
        ctx.textAlign = 'left';
      });
      y += 200 + 86;
    }
    return write(ctx, 'Made with Softball coach', PAD, y, WIDE, `640 28px ${HEAD}`, 34, BALL) + 50;
  };
  c.width = W; c.height = 10;
  const H = Math.round(all());
  c.height = H;
  ctx.fillStyle = PINE; ctx.fillRect(0, 0, W, H);
  all();
  return toJpeg(c, 0.9);
}
