// Turns a video file into a clip: numbered pictures, each with its body points.

export const PICTURE = 640; // longest side of a stored picture

/**
 * Opens a video file and waits until its first picture is there. Some iPhones
 * stop at the length and size, and hold the pictures back until the video is
 * played or moved, so it gets a nudge where that happens.
 */
export async function openVideo(file, patience = 20000) {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  for (const a of ['muted', 'playsinline']) video.setAttribute(a, '');
  video.preload = 'auto';
  const url = URL.createObjectURL(file);
  video.close = () => { video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
  const timers = [], signs = ['loadeddata', 'canplay', 'playing', 'timeupdate', 'seeked'];
  try {
    await new Promise((resolve, reject) => {
      let open = false;
      const look = () => { if (video.readyState >= 2 && video.videoWidth) { open = true; resolve(); } };
      const nudge = async () => {
        look();
        if (open) return;
        await video.play().catch(() => {});
        if (open) return;
        video.pause();
        if (video.readyState >= 1) video.currentTime = 0.01;
      };
      for (const s of signs) video.addEventListener(s, look);
      video.addEventListener('loadedmetadata', () => timers.push(setTimeout(nudge, 300)));
      video.addEventListener('error', () => reject(new Error('unreadable')));
      for (const ms of [1500, 4000, 8000]) timers.push(setTimeout(nudge, ms));
      timers.push(setInterval(look, 500), setTimeout(() => reject(new Error('unreadable')), patience));
      video.src = url;
      video.load();
    });
  } catch (e) { video.close(); throw e; } finally { timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); }
  video.pause();
  if (!isFinite(video.duration)) { // some recordings only know their length at the end
    await seek(video, 1e7);
    await seek(video, 0);
  }
  return video;
}

/**
 * Moves a video to a time and waits for the picture there. A browser can say
 * it has arrived just before the new picture shows, so this waits for that too
 * where the browser tells.
 */
export async function seek(video, time) {
  const to = Math.min(Math.max(0, time), Math.max(0, (video.duration || time) - 0.001));
  if (Math.abs(video.currentTime - to) < 1e-4 && video.readyState >= 2) return;
  const tells = video.requestVideoFrameCallback && (video.silent ?? 0) < 3;
  await new Promise((resolve) => {
    let there = false, shown = false, late;
    const done = () => { clearTimeout(timer); clearTimeout(late); video.removeEventListener('seeked', arrived); if (tells && !shown) video.cancelVideoFrameCallback(asked); resolve(); };
    const arrived = () => {
      there = true;
      if (!tells || shown) return done();
      late = setTimeout(() => { video.silent = (video.silent ?? 0) + 1; done(); }, 120);
    };
    const asked = tells && video.requestVideoFrameCallback(() => { shown = true; video.silent = 0; if (there) done(); });
    const timer = setTimeout(done, 3000);
    video.addEventListener('seeked', arrived);
    video.currentTime = to;
  });
}

/** crop: { x, y, w, h } in shares of the picture. */
export function pictureSize(video, crop = FULL, longest = PICTURE) {
  const w = video.videoWidth * crop.w, h = video.videoHeight * crop.h;
  const k = Math.min(1, longest / Math.max(w, h)) || 1;
  // Small sources are enlarged to a workable size, so far-off players track.
  const up = Math.max(w, h) * k < 360 ? 360 / (Math.max(w, h) * k) : 1;
  return { width: Math.round(w * k * up), height: Math.round(h * k * up) };
}
export const FULL = { x: 0, y: 0, w: 1, h: 1 };

export function draw(ctx, video, crop = FULL) {
  const { videoWidth: W, videoHeight: H } = video;
  ctx.drawImage(video, crop.x * W, crop.y * H, crop.w * W, crop.h * H, 0, 0, ctx.canvas.width, ctx.canvas.height);
}

/** A picture of a canvas that is drawn on again right away. Null if the browser never gets to it. */
export const quickJpeg = (canvas, quality = 0.72, patience = 5000) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve(null), patience);
  canvas.toBlob((blob) => { clearTimeout(timer); resolve(blob); }, 'image/jpeg', quality);
});

/** Opens a stored picture. A phone short of memory can fail at it once and manage a moment later. */
export async function openPicture(blob) {
  for (let left = 3; ; left--) {
    try { return await createImageBitmap(blob); } catch (e) {
      if (!left) throw e;
      await new Promise((r) => { setTimeout(r, 150); });
    }
  }
}

let direct = false;
/**
 * The same for a canvas that waits for it. Chrome leaves toBlob until the page
 * is idle, which can take a second for each picture. Once that shows, the older
 * way is used instead: it holds up the page a little, but is done at once.
 */
export async function toJpeg(canvas, quality = 0.72) {
  const blob = !direct && await quickJpeg(canvas, quality, 200);
  if (blob) return blob;
  direct = true;
  const bytes = atob(canvas.toDataURL('image/jpeg', quality).split(',')[1]);
  return new Blob([Uint8Array.from(bytes, (c) => c.charCodeAt(0))], { type: 'image/jpeg' });
}

/**
 * Reads pictures at a steady rate between start and end and finds the player
 * in each. pictures: false skips storing them, for a quick first look.
 */
export async function extract(video, pose, { start = 0, end = video.duration, fps = 30, crop = FULL, pictures = true, onProgress = () => {}, signal } = {}) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, pictureSize(video, crop));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  await pose.restart();
  const total = Math.max(1, Math.floor((end - start) * fps));
  const frames = [];
  for (let i = 0; i < total; i++) {
    signal?.throwIfAborted();
    const t = start + (i + 0.5) / fps;
    await seek(video, t);
    draw(ctx, video, crop);
    const found = pose.detect(canvas, t);
    frames.push({ t, ...found, jpeg: pictures ? await toJpeg(canvas) : null });
    onProgress((i + 1) / total, canvas, found.p);
  }
  return { width: canvas.width, height: canvas.height, frames };
}
