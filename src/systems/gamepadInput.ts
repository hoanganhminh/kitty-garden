export interface GamepadSnapshot {
  connected: boolean;
  name: string;
  moveX: number; // -1..1 deadzone-filtered
  moveY: number; // -1..1 deadzone-filtered
  confirmHeld: boolean; // A / Cross (button 0)
  confirmJustPressed: boolean;
  cancelJustPressed: boolean; // B / Circle (button 1)
  actionXJustPressed: boolean; // X / Square (button 2)
  actionYJustPressed: boolean; // Y / Triangle (button 3)
  lbJustPressed: boolean; // L1 / LB (button 4)
  rbJustPressed: boolean; // R1 / RB (button 5)
  startJustPressed: boolean; // Start / Options (button 9)
}

export const DEFAULT_STICK_DEADZONE = 0.22;

/**
 * Applies smooth radial/axis deadzone rescaling so slight stick drift outputs exact `0`.
 */
export function applyAxisDeadzone(value: number, deadzone = DEFAULT_STICK_DEADZONE): number {
  if (!Number.isFinite(value)) return 0;
  const dz = Math.max(0, Math.min(0.8, deadzone));
  const abs = Math.abs(value);
  if (abs <= dz) return 0;
  const norm = (abs - dz) / (1 - dz);
  return Math.max(-1, Math.min(1, Math.sign(value) * norm));
}

export function createEmptyGamepadSnapshot(): GamepadSnapshot {
  return {
    connected: false,
    name: '',
    moveX: 0,
    moveY: 0,
    confirmHeld: false,
    confirmJustPressed: false,
    cancelJustPressed: false,
    actionXJustPressed: false,
    actionYJustPressed: false,
    lbJustPressed: false,
    rbJustPressed: false,
    startJustPressed: false,
  };
}

interface GamepadLike {
  connected: boolean;
  id?: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value?: number }[];
}

/**
 * Pure stateful HTML5 Gamepad API poller safe to call in browser, Electron, Discord & Node/Vitest.
 */
export class GamepadPoller {
  private prev = new Map<number, boolean>();

  poll(mockPad?: GamepadLike | null): GamepadSnapshot {
    const pad = mockPad !== undefined ? mockPad : this.getPrimaryBrowserPad();
    if (!pad || !pad.connected) {
      this.prev.clear();
      return createEmptyGamepadSnapshot();
    }

    const isDown = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
    const rising = (idx: number): boolean => {
      const now = isDown(idx);
      const was = this.prev.get(idx) ?? false;
      this.prev.set(idx, now);
      return now && !was;
    };

    const axX = applyAxisDeadzone(pad.axes[0] ?? 0);
    const axY = applyAxisDeadzone(pad.axes[1] ?? 0);
    const dpadX = (isDown(15) ? 1 : 0) - (isDown(14) ? 1 : 0);
    const dpadY = (isDown(13) ? 1 : 0) - (isDown(12) ? 1 : 0);

    const confirmJustPressed = rising(0);
    return {
      connected: true,
      name: (pad.id ?? 'Controller').slice(0, 32),
      moveX: dpadX !== 0 ? dpadX : axX,
      moveY: dpadY !== 0 ? dpadY : axY,
      confirmHeld: isDown(0),
      confirmJustPressed,
      cancelJustPressed: rising(1),
      actionXJustPressed: rising(2),
      actionYJustPressed: rising(3),
      lbJustPressed: rising(4),
      rbJustPressed: rising(5),
      startJustPressed: rising(9),
    };
  }

  reset(): void {
    this.prev.clear();
  }

  private getPrimaryBrowserPad(): GamepadLike | null {
    try {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
        return null;
      }
      const pads = navigator.getGamepads();
      if (!pads) return null;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) return p;
      }
      return null;
    } catch {
      return null;
    }
  }
}

export const gamepadPoller = new GamepadPoller();
