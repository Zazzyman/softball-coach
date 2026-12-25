import { ask, choice, fold, h, icon, iconButton, menu, select, toast, topBar } from './dom.js';
import { coachSettings, prefs, saveCoach, setPrefs } from '../store.js';
import { BAT, BUNTING, HITTING, PITCHING } from '../analysis/checks.js';
import { packCoach } from '../backup.js';
import { handOver } from './send.js';
import { onVoices, voiceNow, voices, wake } from '../voice.js';

const GROUPS = [['Hitting and slapping', HITTING], ['Bunting', BUNTING], ['Pitching', PITCHING], ['Bat and ball', BAT]];
const LEVELS = [['loose', 'Relaxed'], ['normal', 'Normal'], ['strict', 'Strict']];

/** A coach's own rules: what is taught, how strictly, and in which words. */
export async function coach() {
  let s = { checks: {}, ...structuredClone(coachSettings() ?? {}) }, group = 0;
  const el = h('section.page', {}), rows = h('ul.checks');

  async function keep() {
    // Only what differs from the app's own rules is stored.
    const checks = Object.fromEntries(Object.entries(s.checks).filter(([, c]) => c.off || c.strict || Object.keys(c.low ?? {}).length || Object.keys(c.high ?? {}).length));
    const strict = s.strict === 'normal' ? undefined : s.strict;
    await saveCoach(strict || Object.keys(checks).length ? { ...(strict ? { strict } : {}), checks } : null);
  }
  const set = (id, change) => { s.checks[id] = { ...s.checks[id], ...change }; return keep(); };

  function row(c) {
    const own = () => s.checks[c.id] ?? {};
    const state = h('span.small');
    const tell = () => {
      const o = own(), words = Object.keys({ ...o.low, ...o.high }).length;
      state.textContent = o.off ? 'Off' : [LEVELS.find(([v]) => v === o.strict)?.[1], words && 'Your words'].filter(Boolean).join(', ');
      li.classList.toggle('off', !!o.off);
    };
    const words = (side) => {
      const kind = c[side];
      if (!kind) return null;
      const field = (key, label, most, tag) => {
        const id = `${c.id}-${side}-${key}`;
        const input = h(tag, { id, maxLength: most, placeholder: kind[key], value: own()[side]?.[key] ?? '', ...(tag === 'input' ? { type: 'text', autocomplete: 'off' } : { rows: 3 }), onchange: async () => {
          const now = { ...own()[side] }, v = input.value.trim();
          if (v && v !== kind[key]) now[key] = v; else { delete now[key]; input.value = ''; }
          await set(c.id, { [side]: now });
          tell();
        } });
        if (tag !== 'input') input.value = own()[side]?.[key] ?? '';
        return h('div.field', {}, h('label', { for: id }, label), input);
      };
      const cue = field('cue', 'Said out loud', 80, 'input');
      return h('fieldset.words', {}, h('legend', {}, kind.title), cue,
        h('button.link', { type: 'button', onclick: () => wake(cue.querySelector('input').value.trim() || kind.cue) }, 'Hear it'),
        field('fix', 'Tip in the review', 400, 'textarea'));
    };
    const panel = h('div.check-panel', { hidden: true });
    const open = iconButton('down', `Change ${c.label.toLowerCase()}`, () => {
      if (!panel.childElementCount) {
        panel.append(...[
          h('label.select', { for: `${c.id}-strict` }, h('span', {}, 'How strict'), menu(`${c.id}-strict`, [[undefined, 'Same as the rest'], ...LEVELS], own().strict, async (v) => { await set(c.id, { strict: v }); tell(); })),
          words('low'), words('high'),
          h('p.small', {}, 'Leave a box empty to keep the app’s own words, shown in gray.')].filter(Boolean));
      }
      panel.hidden = !panel.hidden;
      open.setAttribute('aria-expanded', String(!panel.hidden));
    }, { 'aria-expanded': 'false' });
    const li = h('li', {}, h('div.check-row', {},
      h('label', {}, h('input', { type: 'checkbox', id: `on-${c.id}`, checked: !own().off, onchange: async (e) => { await set(c.id, { off: e.target.checked ? undefined : true }); tell(); } }), h('span', {}, c.label)),
      state, open), panel);
    tell();
    return li;
  }

  /** How the coach sounds on this phone. Each choice is heard at once. */
  const which = h('div', {}), hear = () => wake('Stay back, and let the ball come to you.');
  function listVoices() {
    const all = voices();
    which.replaceChildren(...(all.length > 1 ? [select('voice', 'Whose voice', all, voiceNow(), (id) => { setPrefs({ voiceId: id }); hear(); })] : []));
  }
  const leave = onVoices(listVoices);
  listVoices();

  const list = () => rows.replaceChildren(...GROUPS[group][1].map(row));
  const draw = () => {
    el.replaceChildren(topBar('Coach’s settings', '#more'),
      h('p', {}, 'Make the app teach the way you do.'),
      choice('strict', 'How much to mention', LEVELS, s.strict ?? 'normal', (v) => { s.strict = v; keep(); }),
      h('p.small', {}, 'Relaxed is best for beginners.'),
      fold('What to teach', null, h('p', {}, 'Turn off what you don’t teach, or use your own words.'),
        select('group', 'Show', GROUPS.map(([name], i) => [i, name]), group, (i) => { group = i; list(); }), rows),
      fold('The coach’s voice', null, which,
        choice('talk', 'How fast', [['slow', 'Slower'], ['normal', 'Normal'], ['fast', 'Faster']], prefs().talk, (v) => { setPrefs({ talk: v }); hear(); }),
        h('button.plain', { type: 'button', onclick: hear }, icon('sound'), 'Hear it')),
      fold('Send or reset', null, h('p', {}, 'Send your settings to other phones, or go back to the app’s own.'),
        h('div.row', {},
          h('button.plain', { type: 'button', onclick: () => {
            if (!coachSettings()) return toast('Nothing is changed yet, so there is nothing to send.');
            handOver({ title: 'Send your settings', text: 'Open the file in Softball coach on the other phone, under Backup and files.', name: 'Softball coach settings', make: async () => ({ blob: await packCoach(), ext: 'zip' }) });
          } }, 'Send my settings'),
          h('button.plain', { type: 'button', onclick: async () => {
            if (!(await ask('Go back to the app’s own rules?', 'Your wording and everything you changed here is cleared.', 'Clear my changes'))) return;
            s = { checks: {} };
            await saveCoach(null);
            draw();
          } }, 'Start over'))));
    list();
  };
  draw();
  return { el, leave };
}
