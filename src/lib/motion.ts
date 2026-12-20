export const dur = {
  tap: 0.09,
  ui: 0.16,
  move: 0.24,
  view: 0.42,
} as const;

export const ease = {
  settle: "power4.out",
  exit: "power2.in",
  stamp: "back.out(2.4)",
} as const;

export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function motionDuration(seconds: number): number {
  return reducedMotion() ? 0 : seconds;
}
