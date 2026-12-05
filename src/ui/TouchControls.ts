import Phaser from 'phaser';
import { sound } from '../audio/SoundEngine.ts';
import { computeJoystickVector, type JoystickState } from '../systems/touchInput.ts';
import { makePixelText, sanitizePixelText } from './PixelUi.ts';

export interface TouchControlsOptions {
  x?: number; // default 38 (bottom-left above dock)
  y?: number; // default 206
  radius?: number; // default 18
  depth?: number; // default 940 (strictly >= 850 for GardenScene uiCam!)
  actionLabel?: string; // if provided, creates right-side action pill (e.g. 'PET ♥' or 'NET ★')
  actionX?: number; // default 446
  actionY?: number; // default 206
  actionFill?: number; // default 0x8c3a4c
  onAction?: () => void;
}

const IDLE_STATE: JoystickState = {
  dx: 0,
  dy: 0,
  magnitude: 0,
  knobX: 0,
  knobY: 0,
  active: false,
};

const ACTION_W = 48;
const ACTION_H = 19;
const ACTION_HIT_W = 56;
const ACTION_HIT_H = 30;

/**
 * Reusable cozy translucent pixel thumb joystick + optional thumb-friendly action pill.
 * Renders cleanly on `uiCam` (`depth >= 850`, `scrollFactor(0)`) with native 1:1 BMFont.
 */
export class TouchControls {
  readonly container: Phaser.GameObjects.Container;

  private readonly scene: Phaser.Scene;
  private readonly stickX: number;
  private readonly stickY: number;
  private readonly radius: number;
  private readonly knobGfx: Phaser.GameObjects.Graphics;
  private readonly baseGfx: Phaser.GameObjects.Graphics;
  private readonly actionBox: Phaser.GameObjects.Container | null = null;
  private readonly actionText: Phaser.GameObjects.BitmapText | null = null;
  private readonly actionRedraw: ((pressed: boolean) => void) | null = null;
  private readonly onAction?: () => void;

  private state: JoystickState = { ...IDLE_STATE };
  private stickPointerId: number | null = null;
  private actionPointerId: number | null = null;
  private visible = true;
  private destroyed = false;

  private readonly handlePointerMove = (ptr: Phaser.Input.Pointer): void => {
    if (this.destroyed || !this.visible) return;
    if (this.stickPointerId !== ptr.id) return;
    this.updateStickFromPointer(ptr.x, ptr.y);
  };

  private readonly handlePointerUp = (ptr: Phaser.Input.Pointer): void => {
    if (this.destroyed) return;
    if (this.stickPointerId === ptr.id) {
      this.resetStick();
    }
    if (this.actionPointerId === ptr.id) {
      this.releaseActionVisual();
    }
  };

  private readonly handleGameOut = (): void => {
    if (this.destroyed) return;
    this.resetStick();
    this.releaseActionVisual();
  };

  private readonly handleShutdown = (): void => {
    this.destroy();
  };

  constructor(scene: Phaser.Scene, opts: TouchControlsOptions = {}) {
    this.scene = scene;
    this.stickX = Math.round(opts.x ?? 38);
    this.stickY = Math.round(opts.y ?? 206);
    this.radius = Math.max(12, Math.round(opts.radius ?? 18));
    this.onAction = opts.onAction;

    // Ensure at least 2 simultaneous pointers for move + action multi-touch on phones
    if (scene.input.manager && scene.input.manager.pointersTotal < 3) {
      scene.input.addPointer(1);
    }

    const depth = opts.depth ?? 940;
    this.container = scene.add.container(0, 0).setDepth(depth).setScrollFactor(0);

    // 1. Cozy translucent dark-walnut & brass pixel thumbstick base
    this.baseGfx = scene.add.graphics();
    this.drawBase(false);
    this.container.add(this.baseGfx);

    // 2. Draggable golden-wood thumbstick knob
    this.knobGfx = scene.add.graphics();
    this.drawKnob(0, 0, false);
    this.container.add(this.knobGfx);

    // 3. Generous invisible circular touch hit zone (radius + 14px so thumbs never miss!)
    const hitRadius = this.radius + 14;
    const stickHit = scene.add
      .zone(this.stickX, this.stickY, hitRadius * 2, hitRadius * 2)
      .setInteractive(
        new Phaser.Geom.Circle(hitRadius, hitRadius, hitRadius),
        Phaser.Geom.Circle.Contains,
      );
    stickHit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (this.destroyed || !this.visible) return;
      if (this.stickPointerId !== null) return;
      sound.unlock();
      this.stickPointerId = ptr.id;
      this.drawBase(true);
      this.updateStickFromPointer(ptr.x, ptr.y);
    });
    this.container.add(stickHit);

    // 4. Optional right-side cozy action pill (e.g. 'PET ♥' or 'NET ★') with enlarged 56x30 hit box
    if (opts.actionLabel) {
      const ax = Math.round(opts.actionX ?? 446);
      const ay = Math.round(opts.actionY ?? 206);
      const fill = opts.actionFill ?? 0x8c3a4c;
      const hoverFill = Phaser.Display.Color.IntegerToColor(fill).brighten(16).color;

      const box = scene.add.container(ax, ay);
      const bg = scene.add.graphics();
      const redraw = (pressed: boolean) => {
        const oy = pressed ? 1 : 0;
        const hw = ACTION_W / 2;
        const hh = ACTION_H / 2;
        bg.clear();
        if (!pressed) {
          bg.fillStyle(0x120c16, 0.5);
          bg.fillRect(-hw + 1, -hh + 2, ACTION_W, ACTION_H);
        }
        // Crisp dark-ink rounded-corner pixel pill
        bg.fillStyle(0x1c1420, 0.94);
        bg.fillRect(-hw + 1, -hh + oy, ACTION_W - 2, ACTION_H);
        bg.fillRect(-hw, -hh + 1 + oy, ACTION_W, ACTION_H - 2);
        // Brass/gold beveled border
        bg.fillStyle(pressed ? 0xffe478 : 0xd49c54, 0.95);
        bg.fillRect(-hw + 1, -hh + 1 + oy, ACTION_W - 2, ACTION_H - 2);
        // Rich translucent body fill
        bg.fillStyle(pressed ? hoverFill : fill, 0.9);
        bg.fillRect(-hw + 2, -hh + 2 + oy, ACTION_W - 4, ACTION_H - 4);
        // Subtle warm top highlight strip
        bg.fillStyle(0xffe8c2, 0.28);
        bg.fillRect(-hw + 2, -hh + 2 + oy, ACTION_W - 4, 1);
      };
      redraw(false);
      box.add(bg);

      const labelTxt = makePixelText(scene, 0, -1, sanitizePixelText(opts.actionLabel), {
        font: 'pixel_sm_outline',
        size: 13,
        color: '#fff8e6',
        originX: 0.5,
        originY: 0.5,
        align: 'center',
      });
      box.add(labelTxt);

      // Enlarged 56x30 invisible hit target for effortless mobile thumb tapping (>= 44px scaled)
      const hit = scene.add
        .rectangle(0, 0, ACTION_HIT_W, ACTION_HIT_H, 0x000000, 0)
        .setInteractive({ useHandCursor: true });
      hit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
        if (this.destroyed || !this.visible) return;
        sound.unlock();
        this.actionPointerId = ptr.id;
        redraw(true);
        scene.tweens.killTweensOf(box);
        box.setScale(0.92);
        this.onAction?.();
      });
      hit.on('pointerup', (ptr: Phaser.Input.Pointer) => {
        if (this.actionPointerId === ptr.id) {
          this.releaseActionVisual();
        }
      });
      hit.on('pointerout', (ptr: Phaser.Input.Pointer) => {
        if (this.actionPointerId === ptr.id) {
          this.releaseActionVisual();
        }
      });
      box.add(hit);

      this.container.add(box);
      this.actionBox = box;
      this.actionText = labelTxt;
      this.actionRedraw = redraw;
    }

    scene.input.on('pointermove', this.handlePointerMove);
    scene.input.on('pointerup', this.handlePointerUp);
    scene.input.on('pointerupoutside', this.handlePointerUp);
    scene.input.on('gameout', this.handleGameOut);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown);
  }

  getVector(): { dx: number; dy: number; magnitude: number; active: boolean } {
    return {
      dx: this.state.dx,
      dy: this.state.dy,
      magnitude: this.state.magnitude,
      active: this.state.active,
    };
  }

  isPointerCaptured(pointerId: number): boolean {
    return this.stickPointerId === pointerId || this.actionPointerId === pointerId;
  }

  setActionLabel(label: string): void {
    if (this.destroyed || !this.actionText?.active) return;
    this.actionText.setText(sanitizePixelText(label));
  }

  setVisible(visible: boolean): void {
    if (this.destroyed) return;
    this.visible = visible;
    this.container.setVisible(visible);
    if (!visible) {
      this.resetStick();
      this.releaseActionVisual();
    }
  }

  isVisible(): boolean {
    return this.visible && !this.destroyed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stickPointerId = null;
    this.actionPointerId = null;
    this.state = { ...IDLE_STATE };

    this.scene.input?.off('pointermove', this.handlePointerMove);
    this.scene.input?.off('pointerup', this.handlePointerUp);
    this.scene.input?.off('pointerupoutside', this.handlePointerUp);
    this.scene.input?.off('gameout', this.handleGameOut);
    this.scene.events?.off(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown);

    if (this.container.active) {
      this.container.destroy(true);
    }
  }

  private updateStickFromPointer(ptrX: number, ptrY: number): void {
    this.state = computeJoystickVector(this.stickX, this.stickY, ptrX, ptrY, this.radius, 3.5);
    this.drawKnob(this.state.knobX, this.state.knobY, true);
  }

  private resetStick(): void {
    const wasHeld = this.stickPointerId !== null;
    this.stickPointerId = null;
    this.state = { ...IDLE_STATE };
    if (!this.destroyed && this.baseGfx.active && this.knobGfx.active) {
      if (wasHeld) this.drawBase(false);
      this.drawKnob(0, 0, false);
    }
  }

  private releaseActionVisual(): void {
    this.actionPointerId = null;
    if (this.destroyed || !this.actionBox?.active) return;
    this.actionRedraw?.(false);
    this.scene.tweens.killTweensOf(this.actionBox);
    this.scene.tweens.add({
      targets: this.actionBox,
      scaleX: 1,
      scaleY: 1,
      duration: 180,
      ease: 'Back.Out',
    });
  }

  private drawBase(active: boolean): void {
    const g = this.baseGfx;
    const cx = this.stickX;
    const cy = this.stickY;
    const r = this.radius;
    g.clear();

    // Soft drop shadow
    g.fillStyle(0x100914, 0.36);
    g.fillCircle(cx + 1, cy + 2, r + 3);
    // Dark ink outer ring
    g.fillStyle(0x1c1420, active ? 0.92 : 0.8);
    g.fillCircle(cx, cy, r + 3);
    // Warm walnut translucent socket fill
    g.fillStyle(0x2b1d24, active ? 0.74 : 0.62);
    g.fillCircle(cx, cy, r + 2);
    // Subtle recessed center shadow disc
    g.fillStyle(0x1a1118, 0.38);
    g.fillCircle(cx, cy, Math.max(6, r - 5));
    // Brass inner highlight ring + brighter upper bevel arc
    g.lineStyle(1, active ? 0xf5c242 : 0xc78d57, active ? 0.92 : 0.78);
    g.strokeCircle(cx, cy, r + 1);
    g.lineStyle(1, 0xffe4a8, active ? 0.65 : 0.42);
    g.beginPath();
    g.arc(cx, cy, r, Math.PI * 1.15, Math.PI * 1.85, false);
    g.strokePath();

    // 4 crisp directional diamond/pip ticks (N / S / E / W)
    const tickD = Math.max(8, r - 4);
    const pipColor = active ? 0xffe484 : 0xf2dfc0;
    const pipAlpha = active ? 0.88 : 0.62;
    g.fillStyle(pipColor, pipAlpha);
    // North
    g.fillRect(cx - 1, cy - tickD, 2, 2);
    // South
    g.fillRect(cx - 1, cy + tickD - 1, 2, 2);
    // West
    g.fillRect(cx - tickD, cy - 1, 2, 2);
    // East
    g.fillRect(cx + tickD - 1, cy - 1, 2, 2);
  }

  private drawKnob(offsetX: number, offsetY: number, active: boolean): void {
    const g = this.knobGfx;
    const kx = Math.round(this.stickX + offsetX);
    const ky = Math.round(this.stickY + offsetY);
    const kr = 8;
    g.clear();

    // Subtle directional tether dot halfway when pushed
    if (active && Math.hypot(offsetX, offsetY) > 6) {
      g.fillStyle(0xf5c242, 0.28);
      g.fillCircle(
        Math.round(this.stickX + offsetX * 0.45),
        Math.round(this.stickY + offsetY * 0.45),
        3,
      );
    }

    // Knob contact shadow
    g.fillStyle(0x120a16, 0.45);
    g.fillCircle(kx + 1, ky + 2, kr);
    // Crisp dark ink outline
    g.fillStyle(0x1c1420, 0.96);
    g.fillCircle(kx, ky, kr);
    // Golden brass outer rim
    g.fillStyle(active ? 0xffe066 : 0xd99e4b, 0.96);
    g.fillCircle(kx, ky, kr - 1);
    // Warm golden-wood core
    g.fillStyle(active ? 0xc78338 : 0x9c6234, 0.96);
    g.fillCircle(kx, ky, kr - 2);
    // Inner top sunlit highlight glint
    g.fillStyle(0xfff4d2, active ? 0.95 : 0.78);
    g.fillRect(kx - 3, ky - 4, 3, 2);
    g.fillRect(kx - 4, ky - 2, 2, 1);
  }
}
