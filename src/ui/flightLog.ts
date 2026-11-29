// The flight log, full screen from the button beside the galaxy map, and the replay player (the death replay
// too): watch, share, keep or delete the clips and photos the ship kept.

import { RECORDER_KINDS, recordsKind, setRecordsKind } from '../game/recorderKinds';
import { addMoment, BUDGET, byTrip, clearUnkept, deleteMoment, listMoments, momentBytes, momentsUnreadable, setSaved, type LoggedMoment } from '../game/flightLog';
import { escapeHtml } from './escape';
import { openShareSheet, shareable, shareRefused } from './shareSheet';
import { isTall, uprightCut } from './upright';
import { tripWeight } from '../game/moments';
import { clipIdOf, myClips, putCard, putVideo, sharedLink, shareTrack, takeDownClip, type MyClip } from '../net/clips';
import { drawClipCard } from './clipCard';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
// Object URLs for the flight log's list, and separately for the replay player:
// redrawing the list must never revoke a video the player is still loading
// (Safari loads a little at a time, so a revoked URL stops it dead).
const logUrls: string[] = [];
const replayUrls: string[] = [];
/** What each object URL holds, so a picture that won't load can be tried again. */
const urlBlobs = new Map<string, Blob>();
const urlIn = (pool: string[]) => (b: Blob) => {
  const u = URL.createObjectURL(b);
  pool.push(u);
  urlBlobs.set(u, b);
  return u;
};
// A thumbnail that won't load (the "?" in Mark's screenshot). An iPhone can fail on a picture straight from
// the flight log's database, so try it again from memory; a clip with no still has nothing to show, so no broken icon.
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const blob = urlBlobs.get(img.src);
    if (!blob) return;
    urlBlobs.delete(img.src);
    if (!blob.type.startsWith('image/')) return img.remove();
    void blob
      .arrayBuffer()
      .then((bytes) => (img.src = URL.createObjectURL(new Blob([bytes], { type: blob.type }))))
      .catch(() => img.remove());
  },
  true,
);
const url = urlIn(logUrls);
const replayUrl = urlIn(replayUrls);
const revoke = (pool: string[]) => {
  while (pool.length) {
    const u = pool.pop()!;
    urlBlobs.delete(u);
    URL.revokeObjectURL(u);
  }
};

const media = (m: LoggedMoment) => (m.video ?? m.photo)!;
const extension = (b: Blob) => ({ 'video/mp4': 'mp4', 'image/png': 'png' })[b.type] ?? 'jpg';
/** When a moment was made, as its file's name has it: in the player's own time. */
const stamp = (t: number) => {
  const d = new Date(t);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}${two(d.getHours())}${two(d.getMinutes())}`;
};
const fileName = (m: LoggedMoment) => `witchspace-${m.system.toLowerCase()}-${stamp(m.created)}.${extension(media(m))}`;
const megabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1048576))} MB`;

/** Plays one of your public clips in the game, over the flight log (set by the game). */
let watchClip: ((id: string) => void) | null = null;
export const setWatchClip = (fn: (id: string) => void) => (watchClip = fn);

/** Opens the kill cam on a moment's track (set by the game). */
let outsideView: ((m: LoggedMoment) => void) | null = null;
export const setOutsideView = (fn: (m: LoggedMoment) => void) => (outsideView = fn);

/**
 * Share a moment: the share sheet, with its card (ui/shareSheet.ts). A cockpit
 * clip can be cut upright there (ui/upright.ts); the cut joins the flight log
 * beside the original. Reconstructions are made upright by the kill cam itself.
 */
export function shareMoment(m: LoggedMoment, onChange?: () => void) {
  // One video at a time: an iPhone can be short of decoders, and the share sheet has its own preview.
  document.querySelector<HTMLVideoElement>('#replay video')?.pause();
  // A photo on a phone goes straight to the phone's own sheet, where Save to Photos is: one tap, not two (Mark).
  const held = m.photo && !m.video ? photosHeld.get(m.id) : undefined;
  if (held && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [held.file] })) {
    // If the phone refuses, our sheet opens with the picture to touch and hold.
    void navigator.share({ files: [held.file], title: m.title }).catch((e) => (e as DOMException)?.name !== 'AbortError' && ourSheet(m, onChange));
    return;
  }
  ourSheet(m, onChange);
}

// Photos on show, copied into memory ahead of the tap: a phone often refuses a file straight from its database.
const photosHeld = new Map<string, ReturnType<typeof shareable>>();
function holdPhotos(moments: LoggedMoment[], all = false) {
  if (all) for (const id of [...photosHeld.keys()]) if (!moments.some((m) => m.id === id)) photosHeld.delete(id);
  for (const m of moments) if (m.photo && !m.video && !photosHeld.has(m.id)) photosHeld.set(m.id, shareable(m.photo, fileName(m)));
}

function ourSheet(m: LoggedMoment, onChange?: () => void) {
  openShareSheet({
    blob: media(m),
    poster: m.poster ?? undefined,
    title: m.title,
    name: fileName(m),
    // A clip with a track can have a page that replays it (net/clips.ts).
    replay: pageFor(m, m.video),
    upright: canUpright(m) ? (onProgress) => makeUpright(m, onProgress, onChange) : undefined,
  });
}

const canUpright = (m: LoggedMoment) => Boolean(m.video) && !m.tags.includes('reconstruction') && !m.tags.includes('upright');

/** Cut a cockpit clip upright for Shorts and Reels (ui/upright.ts); the cut joins your moments beside it. */
async function makeUpright(m: LoggedMoment, onProgress: (f: number) => void, onChange?: () => void) {
  const cut = await uprightCut(m.video!, m.title, onProgress);
  if (!cut) return null;
  const when = Date.now();
  const made: LoggedMoment = { ...m, id: `${when}-upright`, created: when, tags: [...m.tags, 'upright'], video: cut.video, poster: cut.poster, seconds: cut.seconds, photo: undefined, track: undefined, saved: false };
  await addMoment(made);
  onChange?.();
  return { blob: cut.video, poster: cut.poster ?? undefined, title: m.title, name: fileName(made).replace(/\.mp4$/, '-upright.mp4'), replay: pageFor(m, cut.video) };
}

/**
 * Watch it from outside only where there's something to watch (Mark and Marketing's walkthrough):
 * a fight, the Falcon or another Legend, the Marshals, or being shot down by someone. Never a survey, a photo
 * or a crash into a planet with nothing in it.
 */
export const worthWatching = (m: LoggedMoment) =>
  Boolean(m.track) && (m.events.some((e) => e.kind === 'kill' || e.kind === 'legend' || e.kind === 'marshals') || m.events.some((e) => e.kind === 'death' && Boolean(e.subject)));

const tidy = (title: string) => title.replace(/^(CMDR [^:]+|A commander): /, '');
const length = (m: LoggedMoment) => (m.video ? `${Math.round(m.seconds)} s${m.tags.includes('upright') ? ' · upright' : ''}` : 'Photo');

/**
 * More, behind one button (docs/design/flight-recorder.md, "Moments"): star it, watch it from
 * outside, the upright cut, save the video, or let it go. A sheet of its own over the moments.
 */
export function openMore(m: LoggedMoment, onChange: () => void) {
  document.querySelector('.moment-more')?.remove();
  const el = document.createElement('div');
  el.className = 'moment-more';
  const what = m.video ? 'video' : 'photo';
  el.innerHTML = `<div class="moment-more-sheet" role="dialog" aria-modal="true" aria-label="More">
      <p class="moment-more-title">${escapeHtml(tidy(m.title))}</p>
      <button type="button" data-more="star" aria-pressed="${m.saved}"><i>${m.saved ? '★' : '☆'}</i><b>${m.saved ? 'Starred' : 'Star it'}</b><span>${m.saved ? 'Kept forever · tap to unstar' : 'Keep it forever'}</span></button>
      ${worthWatching(m) && outsideView ? '<button type="button" data-more="outside"><i>◎</i><b>Watch it from outside</b><span>The fight rebuilt, from any angle</span></button>' : ''}
      ${canUpright(m) ? '<button type="button" data-more="upright"><i>▯</i><b>Upright</b><span>For Reels, Shorts and TikTok</span></button>' : ''}
      <button type="button" data-more="save"><i>↓</i><b>Save the ${what}</b><span>${what === 'video' ? 'To Photos or Files' : 'To Photos or Files'}</span></button>
      <button type="button" data-more="delete" class="moment-let-go"><i>✕</i><b>Let it go</b><span>Deleted from this device</span></button>
      <button type="button" data-more="close" class="moment-more-close">Close</button>
    </div>`;
  document.body.append(el);
  const close = () => el.remove();
  // Ready before the tap: an iPhone shares a file only straight from a tap, and not one straight out of the database.
  const held = shareable(media(m), fileName(m));
  el.addEventListener('pointerdown', (e) => e.target === el && close());
  el.querySelectorAll<HTMLButtonElement>('[data-more]').forEach((b) => {
    b.onclick = async () => {
      const act = b.dataset.more;
      if (act === 'close') return close();
      if (act === 'star') {
        await setSaved(m.id, !m.saved);
        close();
        return onChange();
      }
      if (act === 'outside') {
        close();
        return outsideView?.(m);
      }
      if (act === 'save') {
        // On a phone, Save Video is in its share sheet; a download would leave the game for a blank file page (Mark's screenshot).
        if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [held.file] })) {
          // Said out loud if the phone refuses: it used to fail without a word.
          await navigator.share({ files: [held.file], title: m.title }).catch((e) => {
            if ((e as DOMException)?.name !== 'AbortError') b.querySelector('span')!.textContent = shareRefused(e, what === 'photo');
          });
          return;
        }
        const a = document.createElement('a');
        a.href = url(media(m));
        a.download = fileName(m);
        a.click();
        b.querySelector('span')!.textContent = `Saved · ${fileName(m)}`;
        return;
      }
      if (act === 'upright') {
        b.disabled = true;
        const result = await makeUpright(m, (f) => (b.querySelector('span')!.textContent = `Making it · ${Math.round(f * 100)}%`), onChange).catch(() => null);
        close();
        if (result) openShareSheet(result);
        return;
      }
      if (act === 'delete') {
        if (!b.dataset.armed) {
          b.dataset.armed = '1';
          b.querySelector('b')!.textContent = 'Let it go? Tap again';
          return;
        }
        await deleteMoment(m.id);
        close();
        onChange();
      }
    };
  });
}

/** A swipe to the left lets a moment go (Mark: "Swipe one away to let it go"): it slides off, then it's deleted. */
function swipeAway(li: HTMLElement, m: LoggedMoment, onGone: () => void) {
  let x0: number | null = null;
  let y0 = 0;
  let dx = 0;
  li.addEventListener('touchstart', (e) => {
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
    dx = 0;
  }, { passive: true });
  li.addEventListener('touchmove', (e) => {
    if (x0 === null) return;
    dx = e.touches[0].clientX - x0;
    if (Math.abs(e.touches[0].clientY - y0) > Math.abs(dx)) {
      x0 = null; // a scroll, not a swipe
      li.style.transform = '';
      return;
    }
    if (dx < 0) li.style.transform = `translateX(${dx}px)`;
    li.classList.toggle('going', dx < -90);
  }, { passive: true });
  li.addEventListener('touchend', async () => {
    if (x0 === null) return;
    x0 = null;
    if (dx < -90) {
      li.style.transform = 'translateX(-110%)';
      li.style.opacity = '0';
      await deleteMoment(m.id);
      setTimeout(onGone, 200);
    } else {
      li.style.transform = '';
      li.classList.remove('going');
    }
  });
}

/**
 * The service worker serves stored clips at an address, a piece at a time (public/sw.js): what an
 * iPhone's player needs, since in a Home Screen app it won't play a video from memory (Mark's
 * screenshot: "the player said unsupported"). Registered as the flight log loads; it takes charge
 * at once, so the first clip opened can use it.
 */
if ('serviceWorker' in navigator && location.protocol !== 'file:') void navigator.serviceWorker.register('/sw.js').catch(() => {});
const clipAddress = (id: string) => (navigator.serviceWorker?.controller ? `/flight-log/clip/${encodeURIComponent(id)}` : null);

/** Put a playing video into `holder`: from the service worker's address, or else from memory; a short note there if it can't play. */
async function mountVideo(holder: HTMLElement, clip: Blob, poster: Blob | null, id?: string) {
  const say = (why: string) => {
    const note = holder.querySelector('.replay-loading');
    if (note) note.textContent = `This clip won't play here (${why}). Share or save it to watch it.`;
  };
  const address = id ? clipAddress(id) : null;
  let bytes: ArrayBuffer | null = null;
  if (!address) {
    try {
      bytes = await clip.arrayBuffer();
    } catch (e) {
      return say(`it couldn't be read from this device: ${(e as Error).name || 'error'}`);
    }
  }
  if (!holder.isConnected) return;
  const video = document.createElement('video');
  Object.assign(video, { controls: true, muted: true, playsInline: true, autoplay: true, loop: false });
  video.setAttribute('playsinline', '');
  if (poster) video.poster = replayUrl(poster);
  video.src = address ?? replayUrl(new Blob([bytes!], { type: clip.type || 'video/mp4' }));
  // In as soon as its file is ready, with the still as its poster (a phone may not load it until tapped).
  const note = holder.querySelector('.replay-loading');
  holder.replaceChildren(video, ...(note ? [note] : []));
  if (note) note.textContent = '';
  video.onerror = () => say(`the player said ${['', 'aborted', 'network', 'decode', 'unsupported'][video.error?.code ?? 0] || 'error'}${address ? ', from its address' : ', from memory'}`);
  video.load();
  void video.play().catch(() => {}); // muted autoplay; if the browser holds it, the controls are there
}

const PHOTO_NOTE = 'Taken with your ship camera. It stays on this device unless you share it.';
/** The moment on show and its neighbours, for the arrow keys (the swipes are on the box itself). */
let turnPage: ((by: number) => void) | null = null;
document.addEventListener('keydown', (e) => {
  if (!turnPage || $('#replay').hidden || (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight')) return;
  e.stopPropagation();
  turnPage(e.code === 'ArrowLeft' ? -1 : 1);
}, true);

/**
 * The replay player over everything: the death replay, or a moment from the log. `note` replaces the line under it.
 * With `around` (the moments it sits among, in the order shown) it turns like a photo album (Mark, 29 November 2026:
 * "Why can't we scroll through using swipe gestures?"): swipe left or right, or the arrows, for the next and the last;
 * swipe down to close. Everything a moment can do is on its own page, so the log itself is only pictures.
 */
export function openReplay(m: LoggedMoment, heading: string, onChange?: () => void, note = 'Only the view is recorded. It stays on this device unless you share it.', around?: LoggedMoment[]) {
  const box = $('#replay');
  revoke(replayUrls);
  const at = around ? around.findIndex((x) => x.id === m.id) : -1;
  const album = around && at >= 0 && around.length > 1 ? around : null;
  const go = (by: number) => {
    const next = album?.[at + by];
    if (next) openReplay(next, heading, onChange, next.photo ? PHOTO_NOTE : undefined, album!);
  };
  turnPage = album ? go : null;
  const kept = () => (m.saved ? '★ Starred' : '☆ Star it');
  const phone = matchMedia('(pointer: coarse)').matches;
  box.innerHTML = `<div class="replay-card${around ? ' album' : ''}" role="dialog" aria-modal="true" aria-label="${escapeHtml(heading)}">
    <p class="replay-heading">${escapeHtml(heading)}${album ? ` <span class="replay-count">${at + 1} of ${album.length}</span>` : ''}${around ? '<button type="button" class="replay-x" data-act="close" aria-label="Close">✕</button>' : ''}</p>
    ${m.video ? `<div class="replay-video">${m.poster ? `<img src="${replayUrl(m.poster)}" alt="" />` : ''}<p class="replay-loading">Loading the clip&hellip;</p></div>` : `<img src="${replayUrl(media(m))}" alt="${escapeHtml(tidy(m.title))}" />`}
    ${album ? `<p class="replay-turn"><button type="button" data-turn="-1" aria-label="The one before"${at > 0 ? '' : ' disabled'}>‹</button><span>${phone ? 'Swipe for the next' : 'Arrow keys for the next'}</span><button type="button" data-turn="1" aria-label="The next one"${at < album.length - 1 ? '' : ' disabled'}>›</button></p>` : ''}
    <h3>${escapeHtml(tidy(m.title))}</h3>
    <p class="replay-meta">${[...new Set(m.events.map((e) => e.text))].filter((t) => t !== tidy(m.title)).map(escapeHtml).join(' · ')}</p>
    <div class="replay-actions">
      <button type="button" class="primary" data-act="share">Share</button>
      <button type="button" data-act="keep" aria-pressed="${m.saved}">${kept()}</button>
      ${worthWatching(m) && outsideView ? `<button type="button" data-act="outside">${around ? 'Replay the fight in 3D' : 'Watch it from outside'}</button>` : ''}
      ${around && canUpright(m) ? '<button type="button" data-act="upright">Make a tall version</button>' : ''}
      ${around && !phone ? '<button type="button" data-act="save">Save the file</button>' : ''}
      ${around ? '<button type="button" class="replay-let-go" data-act="delete">Let it go</button>' : '<button type="button" data-act="close">Close</button>'}
    </div>
    <p class="replay-note">${escapeHtml(note)}</p>
  </div>`;
  box.hidden = false;
  // iPhone Safari won't play a video straight from the flight log's database
  // (it reads it a range at a time, and a stored blob can't serve ranges), but
  // the same file plays once it's copied into memory: so copy it first. The
  // player goes in only once its file is ready, with the still showing till
  // then: an empty player on an iPhone shows "can't play" and may stay that
  // way (Mark's screenshots). If it fails, say why, so it can be fixed.
  const holder = box.querySelector<HTMLElement>('.replay-video');
  if (holder && m.video) void mountVideo(holder, m.video, m.poster, m.id);
  const close = () => {
    box.hidden = true;
    box.innerHTML = '';
    turnPage = null;
    revoke(replayUrls);
  };
  box.querySelector<HTMLButtonElement>('[data-act="share"]')!.onclick = () => shareMoment(m, onChange);
  box.querySelector<HTMLButtonElement>('[data-act="keep"]')!.onclick = async (e) => {
    m.saved = !m.saved;
    await setSaved(m.id, m.saved);
    (e.target as HTMLButtonElement).textContent = kept();
    (e.target as HTMLButtonElement).setAttribute('aria-pressed', String(m.saved));
    onChange?.();
  };
  for (const b of box.querySelectorAll<HTMLButtonElement>('[data-act="close"]')) b.onclick = close;
  for (const b of box.querySelectorAll<HTMLButtonElement>('[data-turn]')) b.onclick = () => go(Number(b.dataset.turn));
  const outside = box.querySelector<HTMLButtonElement>('[data-act="outside"]');
  if (outside) outside.onclick = () => outsideView?.(m);
  const tall = box.querySelector<HTMLButtonElement>('[data-act="upright"]');
  if (tall)
    tall.onclick = async () => {
      tall.disabled = true;
      const result = await makeUpright(m, (f) => (tall.textContent = `Making it · ${Math.round(f * 100)}%`), onChange).catch(() => null);
      close();
      if (result) openShareSheet(result);
    };
  const save = box.querySelector<HTMLButtonElement>('[data-act="save"]');
  if (save)
    save.onclick = () => {
      const a = document.createElement('a');
      a.href = url(media(m));
      a.download = fileName(m);
      a.click();
      save.textContent = 'Saved';
    };
  const letGo = box.querySelector<HTMLButtonElement>('[data-act="delete"]');
  if (letGo)
    letGo.onclick = async () => {
      if (!letGo.dataset.armed) {
        letGo.dataset.armed = '1';
        letGo.textContent = m.saved ? 'Starred · tap again to let it go' : 'Tap again to let it go';
        return;
      }
      await deleteMoment(m.id);
      // On to its neighbour, or closed after the last one.
      const left = (album ?? []).filter((x) => x.id !== m.id);
      const next = left[Math.min(at, left.length - 1)];
      if (next) openReplay(next, heading, onChange, next.photo ? PHOTO_NOTE : undefined, left);
      else close();
      onChange?.();
    };
  box.onclick = (e) => e.target === box && close();
  // Swipes, as a phone's photos do: sideways turns the page, down closes.
  let from: { x: number; y: number } | null = null;
  box.ontouchstart = (e) => (from = around && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null);
  box.ontouchend = (e) => {
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from.x;
    const dy = e.changedTouches[0].clientY - from.y;
    from = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    else if (dy > 90 && dy > Math.abs(dx) * 1.5 && (box.querySelector('.replay-card')?.scrollTop ?? 0) <= 0) close();
  };
}

export const isReplayOpen = () => !$('#replay').hidden;
export function closeReplay() {
  const box = $('#replay');
  turnPage = null;
  box.hidden = true;
  box.innerHTML = '';
  revoke(replayUrls);
}

/**
 * Your clips on witchspace.org.uk, at the top of the flight log, and a mark on each moment that's up
 * (Mark: "I don't know how to take down my own clips. I don't even know where my clips are?"). From
 * the server, so a clip shared from another device signed in as you shows too. Take it down: gone
 * from its page and the live feed; Put it back undoes that.
 */
let allClips = false;

/** Select mode in the flight log: several moments let go at once (desktop has no swipe). */
let selecting = false;
/** The recorder's settings, folded away until asked for; open across redraws once opened. */
let recorderOpen = false;
const picked = new Set<string>();

/** The game's count of kills in a moment, which the server believes up to what the track shows (the clip's title). */
const killsOf = (m: LoggedMoment) => m.events.filter((e) => e.kind === 'kill').length;

/**
 * A moment's page, playing the video being shared (Mark: the sharer decides what view goes up: the
 * cockpit clip, its upright cut, or a reconstruction they filmed). Only a moment with its own flight track.
 */
function pageFor(m: LoggedMoment, video: Blob | undefined) {
  if (!m.track) return undefined;
  return {
    shared: sharedLink(m.id),
    put: async () => {
      const r = await shareTrack(m.id, m.track!, m.seconds, killsOf(m));
      if ('url' in r) {
        void sendCard(r.url, r.title, m);
        if (video) void sendVideo(r.url, video, m);
      }
      return r;
    },
    attach: video ? (url: string) => void sendVideo(url, video, m) : undefined,
  };
}

/** Which version's video each clip has up, kept on this device so the same one isn't sent twice. */
const VIDEOS_KEY = 'witchspace.clip-videos';
const videosUp = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(VIDEOS_KEY) ?? '{}');
  } catch {
    return {};
  }
};

/** Put a clip's video up (the one being shared, wide or upright), unless that very one is already there. */
async function sendVideo(url: string, video: Blob, m: LoggedMoment) {
  const id = clipIdOf(url);
  if (!id) return;
  const up = videosUp();
  if (up[id] === video.size) return;
  if (!(await putVideo(id, video, await isTall(video), killsOf(m)))) return;
  try {
    localStorage.setItem(VIDEOS_KEY, JSON.stringify({ ...videosUp(), [id]: video.size }));
  } catch {
    /* sent again next time, which is harmless */
  }
}

/** Clips whose card this session has drawn (or tried to), so the log doesn't draw one twice. */
const carded = new Set<string>();

/** Draw a shared clip's card from its moment and put it up beside the clip (ui/clipCard.ts). */
async function sendCard(url: string, title: string, m: LoggedMoment) {
  const id = clipIdOf(url);
  if (!id || carded.has(id)) return;
  carded.add(id);
  const jpeg = await drawClipCard(m, title);
  if (jpeg) await putCard(id, jpeg);
}

async function showPublic(el: HTMLElement, moments: LoggedMoment[]) {
  const box = el.querySelector<HTMLElement>('.log-public');
  if (!box) return;
  const clips = await myClips();
  if (!box.isConnected || !clips?.length) return;
  const up = clips.filter((c) => c.up);
  // Each clip's picture, from the moment it was shared from, when that's still on this device.
  const posters = new Map<string, string>();
  const upAt = new Map(clips.filter((c) => c.up).map((c) => [c.url, c]));
  for (const m of moments) {
    const link = sharedLink(m.id);
    if (link) posters.set(link, url(m.poster ?? media(m)));
    // A clip shared before clips had cards of their own gets one now, from its moment, while that's still here.
    const c = link ? upAt.get(link) : undefined;
    if (c && c.card === false) void sendCard(c.url, c.title, m);
    // And its video, for clips shared before pages played them (Mark's first), while the moment's still here.
    if (c && c.video === false && m.video) void sendVideo(c.url, m.video, m);
  }
  const when = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const row = (c: MyClip) => `<li data-clip="${c.id}" class="${c.up ? '' : 'down'}">
      <a href="${escapeHtml(c.url)}" target="_blank" rel="noopener">
        <span class="clip-thumb">${posters.has(c.url) ? `<img src="${posters.get(c.url)}" alt="" />` : c.image ? `<img src="${escapeHtml(c.image)}" alt="" loading="lazy" />` : ''}</span>
        <span class="clip-text"><span class="clip-title">${escapeHtml(c.title.replace(/^CMDR [^:]+: /, ''))}</span>
        <span class="clip-meta">${c.up ? `♥ ${c.hearts} · ${when(c.created)}` : 'Taken down · only you can see it'}</span></span>
      </a>
      <button type="button" class="clip-act" data-${c.up ? 'down' : 'up'}="${c.id}">${c.up ? 'Take down' : 'Put back'}</button>
    </li>`;
  // A long list folds to the newest three.
  const fold = clips.length > 4 && !allClips;
  box.innerHTML = `<h3>On witchspace.org.uk</h3><p class="clip-sub">${up.length} up · anyone with the link can watch them</p>
    <ul>${(fold ? clips.slice(0, 3) : clips).map(row).join('')}</ul>
    ${clips.length > 4 ? `<button type="button" class="clip-more">${fold ? `Show all ${clips.length}` : 'Show fewer'}</button>` : ''}`;
  box.hidden = false;
  // The moments here that are up get a mark: public, with their hearts.
  const byUrl = new Map(up.map((c) => [c.url, c]));
  for (const m of moments) {
    const link = sharedLink(m.id);
    const c = link ? byUrl.get(link) : undefined;
    const strong = c && el.querySelector(`li[data-id="${m.id}"] strong`);
    if (strong && !strong.querySelector('.log-public-mark')) strong.insertAdjacentHTML('beforeend', ` <em class="log-public-mark" title="${escapeHtml(c.url)}">Public · ♥ ${c.hearts}</em>`);
  }
  box.onclick = async (e) => {
    // A clip's link plays it here, over the flight log, and closing comes back to it: opening the page itself
    // reloaded the game at the title screen in the Home Screen app (Mark). Long-press still copies the link.
    const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('li[data-clip] a');
    if (link && watchClip) {
      e.preventDefault();
      watchClip(link.closest<HTMLElement>('li[data-clip]')!.dataset.clip!);
      return;
    }
    if ((e.target as HTMLElement).closest('.clip-more')) {
      allClips = !allClips;
      void showPublic(el, moments);
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-down], button[data-up]');
    if (!b) return;
    const down = Boolean(b.dataset.down);
    if (down && !b.dataset.armed) {
      b.dataset.armed = '1';
      b.textContent = 'Sure? Tap again';
      return;
    }
    b.disabled = true;
    const r = await takeDownClip((b.dataset.down ?? b.dataset.up)!, down);
    if ('error' in r) {
      b.disabled = false;
      b.textContent = r.error;
      return;
    }
    for (const mark of el.querySelectorAll('.log-public-mark')) mark.remove();
    void showPublic(el, moments);
  };
}

/** The flight log, its own tab when docked. */
export async function renderFlightLog(opts: {
  available: boolean;
  unavailable: string;
  enabled: boolean;
  intro: boolean;
  onToggle: (on?: boolean) => void;
  /** Recording in HD, or stepped down to SD (and whether HD can be tried again). */
  quality?: { hd: boolean; canRetry: boolean; retry: () => void };
}) {
  const el = $('#flight-log');
  revoke(logUrls);
  const moments = await listMoments();
  holdPhotos(moments, true);
  const toggle = opts.available ? `<button type="button" class="log-toggle" aria-pressed="${opts.enabled}" aria-label="Flight recorder">${opts.enabled ? 'On' : 'Off'}</button>` : '';
  const q = opts.available && opts.enabled ? opts.quality : undefined;
  // Said only when it matters (Mark: "I'm very confused about the quality"): HD is the norm and needs no label.
  const quality = q && !q.hd ? `<p class="rec-note log-quality">Recording smaller for now (480p): HD was slowing the game.${q.canRetry ? ' <button type="button" class="log-hd">Try HD</button>' : ''}</p>` : '';
  // One line, not a paragraph of rules (Mark: "brilliantly elegant and intuitive").
  const how = 'Your ship keeps your best moments. Share one, star it, or let it go.';
  let head: string;
  if (!opts.available) head = `<p class="meta">${escapeHtml(opts.unavailable)} Photos (P) still come here.</p>`;
  else if (opts.intro)
    head = `<div class="log-intro"><p><strong>${how}</strong></p><p class="small">Everything stays on this device unless you share it. What you don't star clears after a week.</p>
      <p class="log-intro-actions"><button type="button" class="primary" data-intro="on">Keep it on</button><button type="button" data-intro="off">Turn it off</button></p></div>`;
  else if (momentsUnreadable) head = '<p class="meta">This device wouldn’t open your moments just now. Close the game and open it again.</p>';
  else if (!moments.length) head = `<p class="meta">${opts.enabled ? how : 'The flight recorder is off. Photos (P) still come here.'}</p>`;
  else head = '';
  // The recorder: its switch, how full this device is, and clearing out.
  const used = moments.reduce((n, m) => n + momentBytes(m), 0);
  if (opts.available && !opts.intro)
    head += `<details class="log-recorder"${recorderOpen ? ' open' : ''}>
      <summary><strong>Flight recorder</strong><span>${opts.enabled ? 'On' : 'Off'}${moments.length ? ` · ${moments.length} ${moments.length === 1 ? 'moment' : 'moments'}` : ''}</span><i>Settings</i></summary>
      <div class="rec-row"><span>Keep my best moments</span>${toggle}</div>
      ${quality}
      ${moments.length ? `<div class="rec-meter" role="meter" aria-valuemin="0" aria-valuemax="${BUDGET}" aria-valuenow="${used}" aria-label="Space used on this device"><span style="width:${Math.min(100, (used / BUDGET) * 100).toFixed(1)}%"></span></div>
      <div class="rec-row rec-small"><span>${megabytes(used)} of ${megabytes(BUDGET)} on this device</span>${moments.some((m) => !m.saved) ? '<button type="button" class="log-clear">Clear unstarred</button>' : ''}</div>` : ''}
      ${opts.enabled ? `<div class="rec-kinds" role="group" aria-label="What the recorder keeps"><span>Keeps</span>${RECORDER_KINDS.map((k) => `<button type="button" class="rec-kind" data-kind="${k.kind}" aria-pressed="${recordsKind(k.kind)}">${k.label}</button>`).join('')}</div>
      <p class="rec-note">Moments you keep by hand, and photos, always save.</p>` : ''}
    </details>
    ${moments.length ? `<div class="log-tools"><p class="rec-note">Tap one to open it${matchMedia('(pointer: coarse)').matches ? ', then swipe for the next' : ''}. What you don't star clears after a week.</p>${selecting ? `<span>${picked.size} selected</span><button type="button" class="log-select-all">All unstarred</button><button type="button" class="log-delete-picked danger"${picked.size ? '' : ' disabled'}>Let ${picked.size || ''} go</button><button type="button" class="log-select-done">Done</button>` : '<button type="button" class="log-select">Select</button>'}</div>` : ''}`;
  // The library, trip by trip (Mark: "the library should be somewhere else"; the dock shows only this trip).
  const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  if (moments.length) {
    head += byTrip(moments)
      .map(
        (t) => `<h3 class="log-trip">${day(t.moments[t.moments.length - 1].created)} · ${[...new Set(t.moments.map((m) => m.system).reverse())].map(escapeHtml).join(' → ')}</h3>
      <ul class="log-list">${t.moments
        .map(
          (m) => `<li data-id="${m.id}"${selecting ? ` class="picking${picked.has(m.id) ? ' picked' : ''}"` : ''}>
          ${selecting ? `<input type="checkbox" class="log-pick" aria-label="Select ${escapeHtml(tidy(m.title))}"${picked.has(m.id) ? ' checked' : ''} />` : ''}
          <button type="button" class="log-play" aria-label="${m.video ? 'Watch' : 'View'} ${escapeHtml(tidy(m.title))}"><img src="${url(m.poster ?? media(m))}" alt="" />${m.video ? `<span>${Math.round(m.seconds)} s${m.tags.includes('upright') ? ' · tall' : ''}</span>` : ''}${m.saved ? '<b class="log-starred" aria-label="Starred">★</b>' : ''}</button>
          <strong>${escapeHtml(tidy(m.title))}</strong>
        </li>`,
        )
        .join('')}</ul>`,
      )
      .join('');
  }
  el.innerHTML = `<section class="log-public" hidden aria-live="polite"></section>${head}`;
  void showPublic(el, moments);
  el.querySelector<HTMLButtonElement>('.log-toggle')?.addEventListener('click', () => opts.onToggle());
  el.querySelector<HTMLDetailsElement>('.log-recorder')?.addEventListener('toggle', (e) => (recorderOpen = (e.target as HTMLDetailsElement).open));
  el.querySelector<HTMLButtonElement>('.log-hd')?.addEventListener('click', () => {
    q?.retry();
    void renderFlightLog(opts);
  });
  for (const b of el.querySelectorAll<HTMLButtonElement>('[data-intro]')) b.onclick = () => opts.onToggle(b.dataset.intro === 'on');
  const clear = el.querySelector<HTMLButtonElement>('.log-clear');
  if (clear)
    clear.onclick = async () => {
      if (!clear.dataset.armed) {
        clear.dataset.armed = '1';
        clear.textContent = 'Clear every unstarred moment?';
        return;
      }
      await clearUnkept();
      void renderFlightLog(opts);
    };
  for (const b of el.querySelectorAll<HTMLButtonElement>('.rec-kind')) {
    b.onclick = () => {
      const kind = RECORDER_KINDS.find((x) => x.kind === b.dataset.kind)!.kind;
      setRecordsKind(kind, !recordsKind(kind));
      b.setAttribute('aria-pressed', String(recordsKind(kind)));
    };
  }
  const again = () => void renderFlightLog(opts);
  el.querySelector<HTMLButtonElement>('.log-select')?.addEventListener('click', () => {
    selecting = true;
    picked.clear();
    again();
  });
  el.querySelector<HTMLButtonElement>('.log-select-done')?.addEventListener('click', () => {
    selecting = false;
    picked.clear();
    again();
  });
  el.querySelector<HTMLButtonElement>('.log-select-all')?.addEventListener('click', () => {
    for (const m of moments) if (!m.saved) picked.add(m.id);
    again();
  });
  const letGo = el.querySelector<HTMLButtonElement>('.log-delete-picked');
  if (letGo)
    letGo.onclick = async () => {
      if (!letGo.dataset.armed) {
        letGo.dataset.armed = '1';
        letGo.textContent = `Let ${picked.size} go? ${[...picked].some((id) => moments.find((m) => m.id === id)?.saved) ? 'Starred ones too. ' : ''}Tap again`;
        return;
      }
      for (const id of picked) await deleteMoment(id);
      picked.clear();
      selecting = false;
      again();
    };
  for (const li of el.querySelectorAll<HTMLLIElement>('li[data-id]')) {
    const m = moments.find((x) => x.id === li.dataset.id)!;
    const refresh = () => void renderFlightLog(opts);
    if (selecting) {
      // Selecting: a tap anywhere on a moment picks it.
      li.onclick = (e) => {
        e.preventDefault();
        if (picked.has(m.id)) picked.delete(m.id);
        else picked.add(m.id);
        refresh();
      };
      continue;
    }
    li.querySelector<HTMLButtonElement>('.log-play')!.onclick = () => openReplay(m, 'Your moments', refresh, m.photo ? PHOTO_NOTE : undefined, moments);
  }
}

/**
 * This trip: on docking, only what the ship kept since you launched, to keep,
 * share or delete there and then (Mark: "when you dock you should only see
 * clips from the last trip ... then you can triage and do some file husbandry
 * straight away"). Done, Esc or a swipe down leaves anything untouched as it
 * is: unkept, gone in a week. A quiet trip kept nothing, so it never opens.
 */
export async function openTrip(since: number, opts: { onClose: () => void; onLibrary: () => void; onChange: () => void }) {
  const box = $('#trip-sheet');
  // The best first, and big (Mark: the three kills came last, after the death).
  const moments = (await listMoments()).filter((m) => m.created >= since).sort((a, b) => tripWeight(b.events) - tripWeight(a.events) || b.created - a.created);
  if (!moments.length) return closeTrip();
  holdPhotos(moments);
  revoke(tripUrls);
  const [best, ...rest] = moments;
  const star = (m: LoggedMoment) => `<button type="button" class="moment-star" data-act="keep" aria-pressed="${m.saved}" aria-label="${m.saved ? 'Starred: kept forever' : 'Star it to keep it forever'}">${m.saved ? '★' : '☆'}</button>`;
  box.innerHTML = `<div class="trip-grip" aria-hidden="true"></div>
    <header class="trip-head"><h3>Your moments</h3><span>This trip · ${moments.length}</span><button type="button" class="trip-close" aria-label="Done">✕</button></header>
    <ul class="trip-list">
      <li data-id="${best.id}" class="trip-best">
        <button type="button" class="trip-play" aria-label="${best.video ? 'Watch' : 'View'} ${escapeHtml(tidy(best.title))}"><img src="${tripUrl(best.poster ?? media(best))}" alt="" /><span>${length(best)}</span></button>
        ${star(best)}
        <strong>${escapeHtml(tidy(best.title))}</strong>
        <small>${escapeHtml(best.events.map((e) => e.text).join(' · '))}</small>
        <span class="trip-actions"><button type="button" class="primary" data-act="share">Share</button><button type="button" data-act="more">More</button></span>
      </li>
      ${rest
        .map(
          (m) => `<li data-id="${m.id}">
        <button type="button" class="trip-play" aria-label="${m.video ? 'Watch' : 'View'} ${escapeHtml(tidy(m.title))}"><img src="${tripUrl(m.poster ?? media(m))}" alt="" /><span>${length(m)}</span></button>
        <strong>${escapeHtml(tidy(m.title))}</strong>
        <span class="trip-actions">${star(m)}<button type="button" data-act="share">Share</button><button type="button" data-act="more" aria-label="More">⋯</button></span>
      </li>`,
        )
        .join('')}
    </ul>
    <p class="trip-note">Swipe one away to let it go · ☆ keeps it forever</p>
    <footer class="trip-foot"><button type="button" class="trip-library">All your moments</button><button type="button" class="primary trip-done">Done</button></footer>`;
  box.hidden = false;
  const again = () => {
    opts.onChange();
    void openTrip(since, opts);
  };
  const done = () => {
    closeTrip();
    opts.onClose();
  };
  box.querySelector<HTMLButtonElement>('.trip-close')!.onclick = done;
  box.querySelector<HTMLButtonElement>('.trip-done')!.onclick = done;
  box.querySelector<HTMLButtonElement>('.trip-library')!.onclick = () => {
    closeTrip();
    opts.onLibrary();
  };
  for (const li of box.querySelectorAll<HTMLLIElement>('li[data-id]')) {
    const m = moments.find((x) => x.id === li.dataset.id)!;
    li.querySelector<HTMLButtonElement>('.trip-play')!.onclick = () => openReplay(m, 'This trip', again, m.photo ? PHOTO_NOTE : undefined);
    li.querySelector<HTMLButtonElement>('[data-act="share"]')!.onclick = () => shareMoment(m, again);
    li.querySelector<HTMLButtonElement>('[data-act="keep"]')!.onclick = async () => {
      await setSaved(m.id, !m.saved);
      again();
    };
    li.querySelector<HTMLButtonElement>('[data-act="more"]')!.onclick = () => openMore(m, again);
    swipeAway(li, m, again);
  }
  // A swipe down on the sheet's top dismisses it, as a phone's sheets do.
  let y0: number | null = null;
  const top = box.querySelector<HTMLElement>('.trip-head')!;
  for (const el of [top, box.querySelector<HTMLElement>('.trip-grip')!]) {
    el.ontouchstart = (e) => (y0 = e.touches[0].clientY);
    el.ontouchend = (e) => {
      if (y0 !== null && e.changedTouches[0].clientY - y0 > 50) done();
      y0 = null;
    };
  }
}

const tripUrls: string[] = [];
const tripUrl = urlIn(tripUrls);

export function closeTrip() {
  const box = document.querySelector<HTMLElement>('#trip-sheet');
  if (!box || box.hidden) return;
  box.hidden = true;
  box.innerHTML = '';
  revoke(tripUrls);
}

export const isTripOpen = () => !document.querySelector<HTMLElement>('#trip-sheet')?.hidden;
