// The charge sheet (Mark, 29 November 2026: he surrendered under a Marshals warrant and "didn't really see
// anything happen. Was I fined? Do I have a record?"). What you answered for and what it cost, on the
// screen until you put it away, where a line of text used to pass in five seconds.

import { commodityById } from '../economy/commodities';
import { EQUIPMENT } from '../game/commander';
import type { Settlement } from '../game/law';
import { escapeHtml } from './escape';

const STATUS = { offender: 'Offender', fugitive: 'Fugitive' } as const;
const cr = (n: number) => `${n.toLocaleString()} Cr`;
const nameOf = (id: string) => commodityById(id)?.name ?? EQUIPMENT.find((e) => e.id === id)?.name ?? id;

/** The sentence, line by line: a heading and what it means. Kept apart from the page so it can be tested. */
export function sentence(s: Settlement, where: string): { head: string; note: string }[] {
  const lines: { head: string; note: string }[] = [];
  if (s.full > 0)
    lines.push({
      head: `Fine · ${cr(s.fine)}`,
      note: s.fine < s.full ? `Cut to your means, from ${cr(s.full)}` : s.owed > 0 ? `You paid ${cr(s.paid)} of it` : 'Paid in full',
    });
  if (s.confiscated.length) lines.push({ head: 'Confiscated', note: s.confiscated.map(nameOf).join(', ') });
  if (s.owed > 0) lines.push({ head: 'Equipment impounded', note: `You couldn't pay ${cr(s.owed)}. It's held at this station until you do.` });
  if (s.was !== 'clean')
    lines.push({
      head: 'Record cleared',
      note: `Clean in ${where}${s.warrant ? ', and the Marshals warrant is lifted' : ''}. What you did stays on file.`,
    });
  return lines;
}

/** Show it over the Station screen. `lead` is how it came about: "You surrendered", "Hold inspected". */
export function openChargeSheet(s: Settlement, lead: string, where: string, onRecord?: () => void) {
  document.querySelector('.charge-sheet')?.remove();
  const el = document.createElement('div');
  el.className = 'moment-more rap-sheet charge-sheet';
  const charges = s.charges.length
    ? s.charges
        .map((o) => `<li><b>${escapeHtml(o.what)}</b><span class="rap-made ${o.made}">${STATUS[o.made]}${o.warrant ? ' · Marshals warrant' : ''}</span></li>`)
        .join('')
    : s.confiscated.length
      ? '<li><b>Carrying what the law here forbids</b></li>'
      : `<li><b>${s.was === 'fugitive' ? 'Wanted here' : 'A record here'}</b>${s.warrant ? '<span class="rap-made fugitive">Marshals warrant</span>' : ''}</li>`;
  el.innerHTML = `<div class="moment-more-sheet" role="dialog" aria-modal="true" aria-label="Charge sheet">
      <p class="rap-when">${escapeHtml(where)} police · ${escapeHtml(lead)}</p>
      <h3>Charge sheet</h3>
      <div class="charge-cols">
        <div><h4>Charges</h4><ul class="rap-list">${charges}</ul></div>
        <div><h4>Sentence</h4><ul class="rap-now">${sentence(s, where)
          .map((l) => `<li><b>${escapeHtml(l.head)}</b><span>${escapeHtml(l.note)}</span></li>`)
          .join('')}</ul></div>
      </div>
      <div class="charge-done">
        <button type="button" class="charge-ok">Understood</button>
        ${onRecord ? '<button type="button" class="charge-record ghost">Your record</button>' : ''}
      </div>
    </div>`;
  document.body.append(el);
  const close = () => el.remove();
  el.querySelector<HTMLButtonElement>('.charge-ok')!.onclick = close;
  const record = el.querySelector<HTMLButtonElement>('.charge-record');
  if (record)
    record.onclick = () => {
      close();
      onRecord!();
    };
}
