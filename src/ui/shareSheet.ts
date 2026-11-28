// One share sheet for everything the flight recorder makes: clips, kill cam
// videos and photos (docs/design/flight-recorder.md). The card first, the
// clip's own picture with its title, then one main button and the links.
//
// - On a phone, "Share video…" hands the file itself to the phone's share
//   sheet: Instagram, TikTok, WhatsApp, Messages, and Save Video to Photos.
//   The file is made before the sheet opens, so the tap opens the phone's
//   sheet at once (iOS only allows it straight from a tap). Dismissing it
//   does nothing: there is no fallback to downloading on a phone.
// - On a desktop, the main button saves the file, as you'd expect there.
// - A clip with a flight track can also go up as a page of its own that plays
//   it (docs/design/flight-recorder.md, "Clip pages"), only after the player says
//   yes, once. Its link then goes to the phone's share sheet, or on a computer to
//   the links (X, Bluesky, Facebook...). Mark, 2 November 2026: the sheet was "weird
//   and confusing", so one main button, one link, and no buttons that share only the game.

import { signedIn } from '../net/account';
import { toggleAccountPanel } from './accountPanel';
import { escapeHtml } from './escape';
import { copyText, destinations, ICONS } from './shareLinks';
import { isWide } from './upright';

export interface ShareMedia {
  /** The video or photo. */
  blob: Blob;
  /** A still for the card (videos). */
  poster?: Blob;
  title: string;
  /** The file's name when saved or shared. */
  name: string;
  /** For a wide clip: make its upright cut (for Shorts and Reels), resolving with it to share instead. */
  upright?: (onProgress: (f: number) => void) => Promise<ShareMedia | null>;
  /**
   * For a clip with a track: put it up as a page, with this video (the one being shared: the sharer
   * decides, Mark), resolving with the page's link. `shared` if it already is; `attach` puts this
   * version's video on a page already up.
   */
  replay?: { shared: string | null; put: () => Promise<{ url: string; title: string } | { error: string }>; attach?: (url: string) => void };
}

// Asked again from 29 October 2026: the video now goes up with the page, where before it stayed on the device.
const CONSENT_KEY = 'witchspace.replay-consent-video';
const consented = () => {
  try {
    return localStorage.getItem(CONSENT_KEY) === 'yes';
  } catch {
    return false;
  }
};

const isPhone = () => matchMedia('(pointer: coarse)').matches;

/**
 * A file to hand to the phone's share sheet, with its bytes copied into memory first. A picture or a
 * video straight out of the flight log's database is one an iPhone often won't share or save
 * (Mark, 28 November 2026: a photo he "could not share" and "couldn't save to my camera roll"); it
 * won't play one either, which the preview below already works round. `file` is the plain one until
 * the copy is made, so a tap never has to wait: iOS only opens its sheet straight from a tap.
 */
export function shareable(blob: Blob, name: string): { file: File; ready: Promise<File> } {
  const held = { file: new File([blob], name, { type: blob.type }), ready: null as unknown as Promise<File> };
  held.ready = blob
    .arrayBuffer()
    .then((bytes) => (held.file = new File([bytes], name, { type: blob.type })))
    .catch(() => held.file);
  return held;
}

/** Why the phone wouldn't share, in words a commander can act on. */
export const shareRefused = (e: unknown, photo: boolean) =>
  `Your phone wouldn’t open its share sheet${(e as DOMException)?.name ? ` (${(e as DOMException).name})` : ''}. ${photo ? 'Tap again, or touch and hold the picture and choose Save to Photos.' : 'Tap again.'}`;

let open: { el: HTMLElement; urls: string[] } | null = null;

export function closeShareSheet() {
  if (!open) return;
  const { el, urls } = open;
  open = null;
  el.classList.remove('shown');
  document.removeEventListener('keydown', onKey, true);
  setTimeout(() => {
    el.remove();
    for (const u of urls) URL.revokeObjectURL(u);
  }, 200);
}

// While the sheet is open, keys are its own: Escape closes it, and nothing
// reaches the game behind.
function onKey(e: KeyboardEvent) {
  e.stopPropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    closeShareSheet();
  }
}

export const isShareSheetOpen = () => open !== null;

export function openShareSheet(m: ShareMedia) {
  closeShareSheet();
  const held = shareable(m.blob, m.name);
  const video = m.blob.type.startsWith('video/');
  const phone = isPhone();
  const canShareFile = Boolean(navigator.canShare?.({ files: [held.file] }));
  const urls: string[] = [];
  const objectUrl = (b: Blob) => {
    const u = URL.createObjectURL(b);
    urls.push(u);
    return u;
  };
  // A phone with a share sheet shares the file; anything else saves it.
  const main = phone && canShareFile ? 'share' : 'save';
  const what = video ? 'video' : 'photo';

  const el = document.createElement('div');
  el.className = 'ws-share';
  el.innerHTML = `
    <div class="ws-share-sheet" role="dialog" aria-modal="true" aria-label="Share">
      <button type="button" class="ws-share-close" data-close aria-label="Close">${ICONS.close}</button>
      <figure class="ws-share-card">
        ${
          video
            ? `<video ${m.poster ? `poster="${objectUrl(m.poster)}"` : ''} autoplay muted loop playsinline></video>`
            : `<img src="${objectUrl(m.blob)}" alt="" />`
        }
        <figcaption><strong>${escapeHtml(m.title)}</strong><span>witchspace.org.uk</span></figcaption>
      </figure>
      <button type="button" class="ws-share-main primary">${main === 'share' ? `${ICONS.share}Share ${what}…` : `Save ${what}`}</button>
      <p class="ws-share-hint">${
        main === 'share'
          ? `Instagram, TikTok, WhatsApp, or <b>Save ${video ? 'Video' : 'Image'}</b> to Photos.${video ? '' : ' Or touch and hold the picture.'}`
          : phone && !video
            ? 'Touch and hold the picture, then choose <b>Save to Photos</b>.'
            : canShareFile
            ? `Saves the ${what} to this computer. <button type="button" class="ws-share-more">Or share it…</button>`
            : `Saves the ${what} to this computer, ready to post.`
      }</p>
      <div class="ws-share-replay" hidden>
        <button type="button" class="ws-share-put">${ICONS.link}Share a link</button>
        <div class="ws-share-consent" hidden>
          <p>Put this ${video ? 'video' : 'moment'} on witchspace.org.uk? Anyone with the link can watch it, and watch the fight rebuilt from outside from your flight track. You can take it down from your flight log.</p>
          <p class="ws-share-consent-actions"><button type="button" class="primary" data-consent="yes">Put it up</button><button type="button" data-consent="no">Not now</button></p>
        </div>
      </div>
      <div class="ws-share-page" hidden>
        <p class="ws-share-or">Share the link: it plays this video</p>
        <div class="ws-share-links"></div>
        <button type="button" class="ws-share-more-apps" hidden>Other apps…</button>
      </div>
      <button type="button" class="ws-share-upright" hidden>Make it upright, for Reels, Shorts and TikTok</button>
      ${
        // A guest shares anonymously; their own callsign is theirs to claim by email, while nobody else has it (Mark).
        signedIn() ? '' : '<p class="ws-share-who">Shared as <b>A commander</b>. <button type="button" class="ws-share-claim">Claim your callsign</button> to put your name on it.</p>'
      }
      <p class="ws-share-msg" aria-live="polite"></p>
    </div>`;
  document.body.append(el);
  open = { el, urls };
  // Copied into memory first: iPhone Safari won't play a video straight from the flight log's database.
  const preview = el.querySelector('video');
  if (preview)
    void m.blob.arrayBuffer().then((bytes) => {
      if (preview.isConnected) preview.src = objectUrl(new Blob([bytes], { type: m.blob.type || 'video/mp4' }));
    });

  const msg = el.querySelector<HTMLElement>('.ws-share-msg')!;
  const put = el.querySelector<HTMLButtonElement>('.ws-share-put')!;
  // The clip's page is up: its link goes to the places to post it, on a phone as on a computer (Mark,
  // 3 November 2026: he wanted "the lovely share box we had where i could choose facebook or x"), each
  // a tap of its own, so iOS opens them after the upload. The phone's own sheet stays, for anything else.
  const toPage = (url: string, title: string) => {
    const text = `${title} · on Witchspace`;
    el.querySelector<HTMLElement>('.ws-share-replay')!.hidden = true;
    el.querySelector<HTMLElement>('.ws-share-page')!.hidden = false;
    const links = el.querySelector<HTMLElement>('.ws-share-links')!;
    links.innerHTML =
      destinations(url, text)
        .filter(([key]) => key !== 'email')
        .map(([key, label, href]) => `<a href="${href}" target="_blank" rel="noopener" data-to="${key}" aria-label="${label}">${ICONS[key]}<span>${label}</span></a>`)
        .join('') + `<button type="button" class="ws-share-copy" aria-label="Copy link">${ICONS.link}<span>Copy link</span></button>`;
    const copy = links.querySelector<HTMLButtonElement>('.ws-share-copy')!;
    copy.onclick = async () => {
      await copyText(url);
      copy.querySelector('span')!.textContent = 'Copied ✓';
    };
    // Facebook's app can't take its own share link from another app: it showed its feed (Mark: "just took
    // me to facebook and that was it"), then a black screen (4 November 2026). Its panel in the phone's own
    // share sheet does take a link, so on a phone Facebook goes there, with only the link, to tap Facebook.
    if (phone && 'share' in navigator) {
      const sheet = () => void navigator.share({ url }).catch((e) => (e as DOMException)?.name !== 'AbortError' && (msg.textContent = 'Your phone wouldn’t open its share sheet. Tap again.'));
      links.querySelector<HTMLAnchorElement>('[data-to="facebook"]')!.addEventListener('click', (e) => {
        e.preventDefault();
        msg.textContent = 'Choose Facebook in the list: your link goes into the post.';
        sheet();
      });
      const more = el.querySelector<HTMLButtonElement>('.ws-share-more-apps')!;
      more.hidden = false;
      more.onclick = () => void navigator.share({ url, title: text }).catch((e) => (e as DOMException)?.name !== 'AbortError' && (msg.textContent = 'Your phone wouldn’t open its share sheet. Tap again.'));
    }
  };
  if (m.replay?.shared) {
    toPage(m.replay.shared, m.title);
    m.replay.attach?.(m.replay.shared); // this version is the one the page plays now
  }
  else if (m.replay) {
    const box = el.querySelector<HTMLElement>('.ws-share-replay')!;
    const consent = box.querySelector<HTMLElement>('.ws-share-consent')!;
    box.hidden = false;
    const go = async () => {
      put.disabled = true;
      put.textContent = 'Putting it up…';
      msg.textContent = ''; // not the last try's failure, under this one
      const r = await m.replay!.put();
      if (open?.el !== el) return;
      if ('url' in r) toPage(r.url, r.title || m.title);
      else {
        put.disabled = false;
        put.innerHTML = `${ICONS.link}Share a link`;
        msg.textContent = r.error;
      }
    };
    put.onclick = () => (consented() ? void go() : ((consent.hidden = false), (put.hidden = true)));
    for (const b of consent.querySelectorAll<HTMLButtonElement>('[data-consent]'))
      b.onclick = () => {
        consent.hidden = true;
        put.hidden = false;
        if (b.dataset.consent !== 'yes') return;
        try {
          localStorage.setItem(CONSENT_KEY, 'yes');
        } catch {
          /* asked again next time */
        }
        void go();
      };
  }
  const shareFile = async () => {
    try {
      // The copy in memory if it's ready (it is, a moment after the sheet opens), never waited for.
      await navigator.share({ files: [held.file], title: m.title });
      closeShareSheet();
    } catch (e) {
      // Dismissed: stay as we were. Refused: say so, and say what else works.
      if ((e as DOMException)?.name !== 'AbortError') msg.textContent = shareRefused(e, !video);
    }
  };
  const save = () => {
    const a = document.createElement('a');
    a.href = objectUrl(m.blob);
    a.download = m.name;
    a.click();
    msg.textContent = `Saved · ${m.name}`;
  };
  // A phone that can't share a file has no download worth having (it opens a blank page): the picture itself is the way.
  const mainButton = el.querySelector<HTMLButtonElement>('.ws-share-main')!;
  if (main === 'save' && phone && !video) mainButton.hidden = true;
  mainButton.onclick = () => (main === 'share' ? void shareFile() : save());
  const more = el.querySelector<HTMLButtonElement>('.ws-share-more');
  if (more) more.onclick = () => void shareFile();
  // A wide clip can be cut upright: offered once we know its shape.
  const up = el.querySelector<HTMLButtonElement>('.ws-share-upright')!;
  if (video && m.upright) void isWide(m.blob).then((wide) => open?.el === el && (up.hidden = !wide));
  up.onclick = async () => {
    up.disabled = true;
    const label = up.textContent;
    const result = await m.upright!((f) => (up.textContent = `Making the upright version · ${Math.round(f * 100)}%`)).catch(() => null);
    if (open?.el !== el) return; // closed meanwhile
    if (result) openShareSheet(result);
    else {
      up.disabled = false;
      up.textContent = label;
      msg.textContent = "This browser can't make video, so there's no upright version here.";
    }
  };
  el.querySelector<HTMLButtonElement>('[data-close]')!.onclick = closeShareSheet;
  const claim = el.querySelector<HTMLButtonElement>('.ws-share-claim');
  if (claim)
    claim.onclick = () => {
      closeShareSheet();
      toggleAccountPanel(true);
    };
  el.addEventListener('pointerdown', (e) => e.target === el && closeShareSheet());
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => el.classList.add('shown'));
}
