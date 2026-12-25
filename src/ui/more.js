// Everything that is not practice itself: players, goals, the coach, backups
// and this app.
import { day, face, h, icon, plural, row, topBar } from './dom.js';
import { clips, coachSettings, persistent, player, players, prefs } from '../store.js';
import { hosted, installed, isPhone, offlineRow } from './install.js';
import { fetchFilm, opening } from './film.js';

const WEEK = 7 * 864e5;

export async function more() {
  const p = prefs(), { sport } = p, who = await player();
  const [everyone, goals, every, saved, offline] = await Promise.all([players(), clips('goal', sport, who), clips('rep', null, who), persistent(), offlineRow()]);
  const since = p.backedUp ? `Last backup ${day(p.backedUp)}` : 'No backup yet', due = (every.length || goals.length) && Date.now() - (p.backedUp ?? 0) > 2 * WEEK;
  const settings = coachSettings(), changed = Object.values(settings?.checks ?? {}).filter((c) => c.off || c.strict || Object.keys({ ...c.low, ...c.high }).length).length;
  const rules = [settings?.strict === 'loose' ? 'Relaxed' : settings?.strict === 'strict' ? 'Strict' : '', changed && `${plural(changed, 'check')} changed`].filter(Boolean).join(', ');
  const plain = who.name === 'Me';
  const film = h('button', { type: 'button', onclick: async () => { film.disabled = true; await fetchFilm('opening'); await opening(); film.disabled = false; } },
    h('span.tile', {}, icon('film')), h('div', {}, h('strong', {}, 'Watch the opening film')), icon('go'));

  return { el: h('section.page.settings', {}, topBar('More', null),
    h('a.you.card.card-link', { href: '#players' }, face(who.name),
      h('div', {}, h('strong', {}, plain ? 'Your player' : who.name), h('span', {}, everyone.length > 1 ? `${plural(everyone.length, 'player')} on this phone` : plain ? 'Add a name' : 'Players')), icon('go')),
    h('ul.menu', {},
      row('#goals', 'Goals', '', { tile: 'target' }),
      row('#coach', 'Coach’s settings', rules, { tile: 'whistle' })),
    h('ul.menu', {},
      row('#help', 'Help', '', { tile: 'help' }),
      !hosted() && row('#gift', 'Give this app to someone', '', { tile: 'gift' }),
      row('#backup', 'Backup and files', due ? `${since}. Save one to be safe` : '', { tile: 'box', alert: due }),
      offline,
      isPhone() && !installed() && !hosted() && row('#backup', 'Put it on your Home Screen', '', { tile: 'phone' }),
      h('li', {}, film)),
    h('p.small', {}, saved
      ? 'Your videos stay on this phone. They are never uploaded.'
      : 'This browser is not letting the app save, so your videos are gone when you close the page.')) };
}
