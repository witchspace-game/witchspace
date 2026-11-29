import type { Viewer } from './viewer';

// A ship's page, and a ship's preview page: on paper she's first a drawing, as in her manual; a moment after she's in view she catches light and
// flies, and the switch takes her back to the drawing and out again.
export function lightSwitch(v: Viewer, view: HTMLElement) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ship-light';
  view.append(button);
  const set = (on: boolean) => {
    v.light(on);
    view.classList.toggle('lit', on);
    button.textContent = on ? 'The drawing' : 'Light her up';
    button.setAttribute('aria-pressed', String(on));
  };
  set(false);
  button.addEventListener('click', () => set(!view.classList.contains('lit')));
  const seen = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    seen.disconnect();
    setTimeout(() => set(true), 1600);
  }, { threshold: 0.6 });
  seen.observe(view);
}
