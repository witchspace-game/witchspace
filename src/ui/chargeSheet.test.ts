import { describe, expect, it } from 'vitest';
import type { Settlement } from '../game/law';
import { sentence } from './chargeSheet';

const base: Settlement = { fine: 1500, full: 1500, paid: 1500, confiscated: [], impounded: [], owed: 0, was: 'fugitive', warrant: true, charges: [] };

describe('the charge sheet', () => {
  it('says what you paid, and that the record and the warrant are gone', () => {
    const lines = sentence(base, 'Lave');
    expect(lines[0]).toEqual({ head: 'Fine · 1,500 Cr', note: 'Paid in full' });
    expect(lines.at(-1)!.note).toBe('Clean in Lave, and the Marshals warrant is lifted. What you did stays on file.');
  });

  it('says when a fine was cut to your means', () => {
    expect(sentence({ ...base, fine: 100, paid: 100 }, 'Lave')[0].note).toBe('Cut to your means, from 1,500 Cr');
  });

  it('lists what was taken and what is held', () => {
    const lines = sentence({ ...base, was: 'clean', warrant: false, fine: 150, full: 150, paid: 50, owed: 100, confiscated: ['narcotics'], impounded: ['ecm'] }, 'Lave');
    expect(lines.map((l) => l.head)).toEqual(['Fine · 150 Cr', 'Confiscated', 'Equipment impounded']);
    expect(lines[1].note).toBe('Narcotics');
  });
});
