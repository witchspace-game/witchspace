import { sfx } from '../audio/sound';
import { cmdr, currentSystem, game, modern } from '../core';
import { saveCommander } from '../game/commander';
import { jettison, jettisonable } from '../game/jettison';
import { flight, player } from '../scene';
import { flash } from '../ui/hud';
import { freshlyScooped, spillCargo } from './adrift';
import { radio } from './comms';

// Jettison (8, or the drawer): the cargo bay asks what should go, with what the law objects to
// first, and puts it out astern as canisters (Mark, 29 November 2026). Company cargo stays aboard.

const CHOICES = 4; // goods offered on the card
const ASTERN = 70; // metres behind the ship: clear of the scoops

function putOut(id: string, atMost = Infinity) {
  const c = cmdr();
  const out = jettison(c, id, currentSystem(), atMost);
  if (!out) return;
  saveCommander(c);
  const at = player.obj.position.clone().addScaledVector(player.forward(), -ASTERN);
  const astern = player.forward().multiplyScalar(-120);
  if (out.stolen) spillCargo(at, astern, { [id]: out.stolen }, true);
  if (out.clean) spillCargo(at, astern, { [id]: out.clean });
  sfx.beep();
  flash(out.text, 2.5);
}

export function openJettison() {
  if (!game.commander) return;
  const list = jettisonable(cmdr(), currentSystem());
  if (!list.length) return flash(Object.keys(cmdr().cargo).length ? 'Nothing to jettison · company cargo stays aboard' : 'Nothing to jettison · the hold is empty', 2);
  // The police have just told you to be rid of what you scooped: one press does it, no questions (flight/combat.ts).
  if (flight.scanAgainAt > flight.elapsed) {
    const fresh = freshlyScooped().goods;
    const wanted = list.filter((j) => fresh[j.id] && / · (illegal here|stolen)$/.test(j.label));
    if (wanted.length) return wanted.forEach((j) => putOut(j.id, fresh[j.id]));
  }
  // Classic has no radio cards: the first on the list goes.
  if (!modern() || list.length === 1) return putOut(list[0].id);
  const until = Date.now() + 15_000;
  radio('computer', 'Cargo bay', 'Jettison what?', {
    answers: list.slice(0, CHOICES).map((j) => ({ label: j.label, done: 'Jettisoned', until, run: () => (putOut(j.id), null) })),
  });
}
