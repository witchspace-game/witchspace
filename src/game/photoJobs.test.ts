import { describe, expect, it } from 'vitest';
import { galaxy } from '../galaxy/generate';
import { newCommander } from './commander';
import { afterJump, board, deliver, loseContracts, photoAnswers, photoBoard, photographed, take, TICK, type Contract } from './contracts';
import { jobStrip } from './jobs';

const lave = galaxy(0).find((s) => s.name === 'Lave')!;
const NOW = 1_800_000_000_000;

/** The first photo assignment to come up on Lave's board. */
function offer(): { o: Contract; now: number } {
  for (let i = 0; i < 60; i++) {
    const now = NOW + i * TICK;
    const [o] = photoBoard(newCommander('modern'), lave, now);
    if (o) return { o, now };
  }
  throw new Error('no photo assignment in five hours');
}

describe('photo assignments', () => {
  it('are on the board from the seed and the clock, the same for everyone, and not in Classic', () => {
    const { o, now } = offer();
    expect(photoBoard(newCommander('modern'), lave, now)).toEqual([o]);
    expect(photoBoard(newCommander('classic'), lave, now)).toEqual([]);
    expect(o.photo).toBeTruthy();
    expect(o.qty).toBe(0);
    // Kept apart from the haulage board, which the website shows.
    expect(board(newCommander('modern'), lave, now).some((x) => x.photo)).toBe(false);
  });

  it('are judged by what was in view and how far off, never the picture', () => {
    const { o } = offer();
    const { ship, within } = o.photo!;
    expect(photoAnswers(o, [{ ship, range: within }])).toBe(true);
    expect(photoAnswers(o, [{ ship, range: within + 1 }])).toBe(false);
    expect(photoAnswers(o, [{ ship: 'coriolis', range: 10 }])).toBe(false);
    expect(photoAnswers(o, [])).toBe(false);
  });

  it('are answered when the camera fires and paid at any station, once', () => {
    const { o, now } = offer();
    const c = newCommander('modern');
    expect(take(c, o, 0)).toBeNull();
    expect(photoBoard(c, lave, now)).toEqual([]);
    expect(jobStrip(c, lave)!.step.next).toMatch(/tap the camera/);
    // Docking without the picture pays nothing.
    const before = c.credits;
    expect(deliver(c, lave, now)).toEqual([]);
    // A photo of something else changes nothing.
    expect(photographed(c, [{ ship: 'coriolis', range: 100 }])).toEqual([]);
    const said = photographed(c, [{ ship: o.photo!.ship, range: o.photo!.within - 50 }]);
    expect(said[0]).toMatch(/wanted/);
    expect(photographed(c, [{ ship: o.photo!.ship, range: 10 }])).toEqual([]);
    expect(jobStrip(c, lave)!.step.next).toBe('Dock at any station to be paid');
    const elsewhere = galaxy(0).find((s) => s.name === 'Diso')!;
    expect(deliver(c, elsewhere, now)[0]).toMatch(/handed in/);
    expect(c.credits).toBe(before + o.pay);
    expect(c.contracts).toEqual([]);
  });

  it('survive the loss of your ship (a photograph is not cargo) and lapse when long overdue', () => {
    const { o } = offer();
    const c = newCommander('modern');
    take(c, o, 0);
    expect(loseContracts(c)).toEqual([]);
    expect(c.contracts).toHaveLength(1);
    for (let i = 0; i < o.jumps + 5; i++) afterJump(c);
    expect(c.contracts).toEqual([]);
  });
});

describe('the Titanoboa and the Falcon as subjects', () => {
  it('Wexley-Yorozu asks for the Titanoboa at her yard when one is building near, and only a photo taken there counts', async () => {
    const { photoJobs, TITAN_WITHIN } = await import('./photoJobs');
    const { yardsOf } = await import('./yards');
    const { systemAt } = await import('../galaxy/generate');
    const yard = yardsOf(0, NOW).find((y) => y.stage !== 'finished')!;
    expect(yard).toBeTruthy();
    const there = systemAt(0, yard.system);
    let o: Contract | undefined;
    let now = NOW;
    // The yard's own station posts one within a few hours (while she is still building).
    for (let i = 0; i < 40 && !o; i++) {
      now = NOW + i * TICK;
      o = photoJobs(newCommander('modern'), there, now).find((x) => x.photo?.ship === 'titanoboa');
    }
    expect(o, 'a Titanoboa assignment').toBeTruthy();
    expect(o!.company).toBe('wy');
    expect(o!.photo!.at).toBe(there.index);
    expect(o!.label).toMatch(new RegExp(`over ${there.name}`));
    const c = newCommander('modern');
    expect(take(c, o!, 0)).toBeNull();
    const seen = [{ ship: 'titanoboa', range: TITAN_WITHIN - 100 }];
    // The same picture somewhere else is not the one asked for.
    expect(photographed(c, seen, { galaxy: 0, index: (there.index + 1) % 256 })).toEqual([]);
    expect(photographed(c, [{ ship: 'titanoboa', range: TITAN_WITHIN + 500 }], there)).toEqual([]);
    expect(jobStrip(c, there)!.step.next).toMatch(/Fly to the yard/);
    expect(photographed(c, seen, there)[0]).toMatch(/Titanoboa Wexley-Yorozu wanted/);
    expect(deliver(c, lave, now)[0]).toMatch(/handed in/);
  });

  it('the newsroom pays for the Falcon without a contract, at the dock, once a day', async () => {
    const { FALCON_PHOTO } = await import('./contracts');
    const c = newCommander('modern');
    const close = [{ ship: 'falcon', range: FALCON_PHOTO.within - 1 }];
    expect(photographed(c, [{ ship: 'falcon', range: FALCON_PHOTO.within + 1 }], lave, NOW)).toEqual([]);
    expect(photographed(c, close, lave, NOW)[0]).toMatch(/Falcon, on film/);
    expect(photographed(c, close, lave, NOW + 1000)).toEqual([]);
    const before = c.credits;
    expect(deliver(c, lave, NOW)[0]).toMatch(/newsroom/);
    expect(c.credits).toBe(before + FALCON_PHOTO.pay);
    expect(deliver(c, lave, NOW)).toEqual([]);
    expect(photographed(c, close, lave, NOW + FALCON_PHOTO.every - 1)).toEqual([]);
    expect(photographed(c, close, lave, NOW + FALCON_PHOTO.every)).toHaveLength(1);
    // Classic has no Falcon.
    expect(photographed(newCommander('classic'), close, lave, NOW)).toEqual([]);
  });
});
