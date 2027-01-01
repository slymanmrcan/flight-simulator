import type { Direction } from '@/controls/GamepadInput';

const steps = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;

/** Start at the main action, so the first two presses can already begin a flight. */
export function focusPrimary(dialog: HTMLElement) {
  dialog.querySelector<HTMLElement>('.actions button:not([hidden])')?.focus();
}

/** Move keyboard focus to the nearest control in a direction, or adjust the focused one. */
export function moveFocus(dialog: HTMLElement, direction: Direction) {
  const [dx, dy] = steps[direction];
  const current = document.activeElement;
  const focused = current instanceof HTMLElement && current !== dialog && dialog.contains(current);
  if (dx && focused) {
    if (current instanceof HTMLInputElement) {
      current.valueAsNumber += ((Number(current.max) - Number(current.min)) / 20) * dx;
      current.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (current instanceof HTMLSelectElement) {
      const next = current.selectedIndex + dx;
      if (next < 0 || next >= current.options.length) return;
      current.selectedIndex = next;
      current.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
  }
  if (!focused) {
    focusPrimary(dialog);
    return;
  }
  const choices = [...dialog.querySelectorAll<HTMLElement>('button, select, input')].filter(
    (element) => element.getClientRects().length && !element.matches(':disabled'),
  );
  const from = current.getBoundingClientRect();
  let best: HTMLElement | undefined;
  let shortest = Infinity;
  for (const choice of choices) {
    if (choice === current) continue;
    const to = choice.getBoundingClientRect();
    // Measure the gap between facing edges, and sideways only where the two do not overlap.
    const ahead = dx
      ? (to.left + to.right - from.left - from.right) * 0.5 * dx
      : (to.top + to.bottom - from.top - from.bottom) * 0.5 * dy;
    if (ahead < 6) continue;
    const aside = dx
      ? Math.max(0, to.top - from.bottom, from.top - to.bottom)
      : Math.max(0, to.left - from.right, from.left - to.right);
    // Prefer the first of several controls directly below a wide one.
    const order = dx ? 0 : Math.abs(to.left - from.left) * 0.01;
    const distance = ahead + aside * 3 + order;
    if (distance < shortest) {
      shortest = distance;
      best = choice;
    }
  }
  if (!best) {
    // Long help text has nothing to focus, so the same press scrolls it.
    dialog.scrollBy(0, dy * 90);
    return;
  }
  best.focus();
  best.scrollIntoView({ block: 'nearest' });
}
