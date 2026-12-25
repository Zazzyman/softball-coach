// Gets a finished file out of the app: the phone's share sheet where there is
// one, a download otherwise, or the page host's own way of saving files.
import { h, toast } from './dom.js';

const hosted = globalThis.claude?.use ? globalThis.claude.use('downloads').catch(() => null) : null;
const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${Math.round(n / 1e5) / 10} MB`);
const safe = (name) => name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'softball';

/** Buttons for a finished file. They need a tap of their own; browsers insist. */
export async function outlets(blob, name, { text = '', done = () => {} } = {}) {
  const file = new File([blob], name, { type: blob.type });
  if (hosted) {
    const saver = await hosted;
    if (!saver) return [h('p.problem', {}, 'This page cannot save files here. Open it in Safari or Chrome, signed in to your own account, and try again.')];
    return [h('button.main', { type: 'button', onclick: async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      try { await saver.save({ filename: name, data: blob }); done(); toast('Saved. Look for it in your files or downloads.'); } catch (err) {
        if (err.code !== 'declined') toast(err.code === 'too_large' ? 'That file is too big to save here. Try the smaller choice.' : 'The file could not be saved here. Open this page in Safari or Chrome and try again.');
      } finally { button.disabled = false; }
    } }, 'Save the file')];
  }
  const out = [];
  if (navigator.canShare?.({ files: [file] })) {
    out.push(h('button.main', { type: 'button', onclick: async () => {
      try { await navigator.share({ files: [file], ...(text ? { text } : {}) }); done(); } catch (e) { if (e.name !== 'AbortError') toast('It could not be sent from here. Save it instead.'); }
    } }, 'Send'));
  }
  const url = URL.createObjectURL(file);
  out.push(h(out.length ? 'a.button.plain' : 'a.button.main', { href: url, download: name, onclick: done }, 'Save to this device'));
  out.release = () => URL.revokeObjectURL(url);
  return out;
}

/**
 * A box that makes a file, or lets the player choose which one, and hands it over.
 * kinds: [{ title, about, make }]; or give make itself for a single kind.
 * wait: what to say meanwhile. make(onProgress, signal) resolves { blob, ext, preview: 'video' | 'image' }.
 */
export function handOver({ title, text, name, message = '', wait = 'Getting it ready…', make, kinds, done }) {
  const stop = new AbortController(), body = h('div.hand-over');
  let release = () => {};
  const box = h('dialog.ask', { 'aria-label': title, onclose: () => { stop.abort(); release(); box.remove(); } }, body);
  const close = h('button.plain', { type: 'button', onclick: () => box.close() }, 'Close');

  const choose = () => body.replaceChildren(h('h2', {}, title), h('p', {}, text),
    h('ul.menu', {}, kinds.map((k) => h('li', {}, h('button', { type: 'button', onclick: () => start(k.make) }, h('div', {}, h('strong', {}, k.title), h('span', {}, k.about)))))), h('div.row', {}, close));

  async function start(work) {
    const fill = h('i');
    body.replaceChildren(h('h2', {}, title), h('p', { role: 'status' }, wait), h('div.bar.big', {}, fill), h('div.row', {}, close));
    try {
      const { blob, ext, preview } = await work((u) => { fill.style.width = `${Math.round(u * 100)}%`; }, stop.signal);
      if (stop.signal.aborted) return;
      const buttons = await outlets(blob, `${safe(name)}.${ext}`, { text: message, done });
      const url = preview && URL.createObjectURL(blob);
      release = () => { buttons.release?.(); if (url) URL.revokeObjectURL(url); };
      const show = preview === 'video' ? h('video', { src: url, controls: true, loop: true, muted: true, autoplay: true, playsInline: true }) : preview === 'image' ? h('img', { src: url, alt: 'What will be sent' }) : null;
      show?.setAttribute('playsinline', '');
      // Some browsers say they can make a video and then make one that does not play.
      if (preview === 'video') show.onerror = () => failed('Your browser could not make this video.');
      body.replaceChildren(h('h2', {}, 'Ready'), ...(show ? [show] : [h('p', {}, text)]), h('p.small', {}, `${ext.toUpperCase()}, ${size(blob.size)}`),
        h('div.row', {}, close, ...buttons));
    } catch (e) {
      if (stop.signal.aborted) return;
      console.error(e);
      failed(e.message === 'too big' ? 'That is too much for one file. Try the smaller choice.' : 'It could not be made on this device.');
    }
  }
  const failed = (text) => { if (box.open) body.replaceChildren(h('h2', {}, title), h('p.problem', { role: 'alert' }, text), h('div.row', {}, close, kinds && h('button.main', { type: 'button', onclick: choose }, 'Choose another'))); };
  document.body.append(box);
  if (kinds) choose(); else start(make);
  box.showModal();
}
