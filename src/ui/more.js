// Everything that is not practice itself: players, goals, the coach, backups
// and this app.
import { choice, day, face, h, icon, plural, row, topBar } from './dom.js';
import { clips, coachSettings, persistent, player, players, prefs, sideFor, update } from '../store.js';
import { hosted, installed, isPhone, offlineRow } from './install.js';
import { goalName } from '../analysis/moves.js';
import { fetchFilm, opening } from './film.js';

const WEEK = 7 * 864e5;

export async function more() {
  const p = prefs(), { sport } = p, who = await player();
  const [everyone, goals, every, saved, offline] = await Promise.all([players(), clips('goal', sport, who), clips('rep', null, who), persistent(), offlineRow()]);
  const since = p.backedUp ? `Last backup ${day(p.backedUp)}` : 'No backup yet', due = (every.length || goals.length) && Date.now() - (p.backedUp ?? 0) > 2 * WEEK;
  const settings = coachSettings(), changed = Object.values(settings?.checks ?? {}).filter((c) => c.off || c.strict || Object.keys({ ...c.low, ...c.high }).length).length;
  const rules = [settings?.strict === 'loose' ? 'Relaxed' : settings?.strict === 'strict' ? 'Strict' : '', changed && `${plural(changed, 'check')} changed`].filter(Boolean).join(', ');
  const side = sport === 'hitting' ? 'bats' : 'throws', plain = who.name === 'Me';
  const film = h('button', { type: 'button', onclick: async () => { film.disabled = true; await fetchFilm('opening'); await opening(); film.disabled = false; } },
    h('span.tile', {}, icon('film')), h('div', {}, h('strong', {}, 'Watch the opening again')), icon('go'));

  return { el: h('section.page.settings', {}, topBar('More', null),
    h('a.you.card.card-link', { href: '#players' }, face(who.name),
      h('div', {}, h('strong', {}, plain ? 'Your player' : who.name), h('span', {}, everyone.length > 1 ? `${plural(everyone.length, 'player')} on this phone` : 'Add a name, or more players')), icon('go')),
    choice('side', plain ? (sport === 'hitting' ? 'I bat' : 'I throw') : `${who.name} ${side}`, [['R', 'Right-handed'], ['L', 'Left-handed']], sideFor(sport, who), (v) => update(who.id, { [side]: v, auto: false })),
    h('section.part', {}, h('h2', {}, 'Coaching'), h('ul.menu', {},
      row('#goals', 'Goals', goals.length ? goals.map(goalName).join(', ') : `Add the ${sport === 'hitting' ? 'swings' : 'pitches'} you want to copy`, { tile: 'target' }),
      row('#coach', 'Coach’s settings', rules || 'Reword tips, or turn off what you don’t teach', { tile: 'whistle' }),
      row('#speed', 'Speed and time', 'Time a pitch, or a run to first, from a video', { tile: 'clock' }))),
    h('section.part', {}, h('h2', {}, 'This app'), h('ul.menu', {},
      !hosted() && row('#gift', 'Give this app to someone', 'Make a link with a welcome in their name', { tile: 'gift' }),
      row('#backup', 'Backup and files', due ? `${since}. Save one so nothing gets lost` : since, { tile: 'box', alert: due }),
      offline,
      isPhone() && !installed() && !hosted() && row('#backup', 'Put it on your Home Screen', 'Opens like any other app, even with no signal', { tile: 'phone' }),
      h('li', {}, film))),
    h('p.small', {}, saved
      ? 'Your videos stay on this device. They are never uploaded, and clearing this browser’s data deletes them.'
      : 'Your videos stay on this device. This browser is not letting the app save, so they are gone when you close the page.')) };
}
