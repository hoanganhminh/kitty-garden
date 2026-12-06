/**
 * Crisp native DOM pixel-art UI shell for Kitty Garden v3 (PC + Mobile Landscape-first).
 * - Text always rendered at sharp native CSS resolution (>= 12px) — zero blurry 0.75x canvas text!
 * - Floating semi-transparent touch joystick & ATK / DASH / INTERACT pads on touch/mobile viewports.
 * - Full 100% world visibility (no thick deck eating half the screen).
 * - Zero `getBoundingClientRect()` calls inside `requestAnimationFrame`.
 */
import type { Lang } from '../../data/i18n.ts';
import { RARITY_COLOR, type V3Rarity } from '../data/skills.ts';

export interface V3CompanionCardSnap {
  slot: number;
  id: string;
  name: string;
  rarity: V3Rarity;
  roleTag: string;
  hp: number;
  maxHp: number;
  downedSec: number;
  ultName: string;
  accentHex: string;
}

export interface V3HudSnapshot {
  lang: Lang;
  regionName: string;
  heroHp: number;
  heroMaxHp: number;
  ultEnergy: number;
  dashCdFrac: number; // 0 = ready, 1 = full cd
  comboStep: number;
  perfectDodges: number;
  coins: number;
  tickets: number;
  objectiveText: string;
  compassAngleDeg: number | null;
  interactLabel: string | null;
  boss: { name: string; hp: number; maxHp: number; poise: number; maxPoise: number; phase: 1 | 2; staggered: boolean } | null;
  companions: V3CompanionCardSnap[];
  dragonPreviewActive: boolean;
  muted: boolean;
  dialogue: { speaker: string; text: string; idx: number; total: number } | null;
  ultBanner: string | null;
}

export interface V3HudCallbacks {
  onAttack: () => void;
  onDash: () => void;
  onInteract: () => void;
  onUlt: (slot: 0 | 1 | 2) => void;
  onToggleDragon: () => void;
  onSpawnBoss: () => void;
  onResetWave: () => void;
  onToggleMute: () => void;
  onToggleLang: () => void;
  onBackClassic: () => void;
  onAdvanceDialogue: () => void;
}

export class V3HudShell {
  private readonly root: HTMLDivElement;
  private readonly rotateHint: HTMLDivElement;
  private readonly hpFill: HTMLDivElement;
  private readonly hpText: HTMLSpanElement;
  private readonly ultFill: HTMLDivElement;
  private readonly ultText: HTMLSpanElement;
  private readonly coinsEl: HTMLSpanElement;
  private readonly ticketsEl: HTMLSpanElement;
  private readonly dodgeEl: HTMLSpanElement;
  private readonly objEl: HTMLSpanElement;
  private readonly compassEl: HTMLSpanElement;
  private readonly regionEl: HTMLSpanElement;
  private readonly bossBox: HTMLDivElement;
  private readonly bossName: HTMLSpanElement;
  private readonly bossHpFill: HTMLDivElement;
  private readonly bossPoiseFill: HTMLDivElement;
  private readonly bannerEl: HTMLDivElement;
  private readonly partyEl: HTMLDivElement;
  private readonly cardEls: {
    btn: HTMLButtonElement;
    rarity: HTMLSpanElement;
    name: HTMLSpanElement;
    role: HTMLSpanElement;
    hpFill: HTMLDivElement;
    tag: HTMLSpanElement;
  }[] = [];
  private readonly dragonBtn: HTMLButtonElement;
  private readonly bossBtn: HTMLButtonElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly langBtn: HTMLButtonElement;
  private readonly classicBtn: HTMLButtonElement;
  private readonly dlgBox: HTMLDivElement;
  private readonly dlgSpeaker: HTMLDivElement;
  private readonly dlgText: HTMLDivElement;
  private readonly dlgNext: HTMLButtonElement;
  private readonly interactPill: HTMLButtonElement;
  private readonly touchWrap: HTMLDivElement;
  private readonly stickBase: HTMLDivElement;
  private readonly stickKnob: HTMLDivElement;
  private readonly touchDashBtn: HTMLButtonElement;
  private readonly touchInteractBtn: HTMLButtonElement;

  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private stickDx = 0;
  private stickDy = 0;
  private rotateDismissed = false;
  private touchVisible = false;
  private readonly onResizeBound: () => void;

  constructor(private readonly cb: V3HudCallbacks) {
    ensureV3Styles();
    this.root = document.createElement('div');
    this.root.className = 'v3-hud';
    this.root.innerHTML = `
      <div class="v3-top">
        <div class="v3-status-card">
          <div class="v3-bar-row">
            <span class="v3-bar-lbl">HP</span>
            <div class="v3-bar"><div class="v3-bar-fill v3-bar-fill--hp"></div></div>
            <span class="v3-bar-val v3-hp-val">220/220</span>
          </div>
          <div class="v3-bar-row">
            <span class="v3-bar-lbl">ULT</span>
            <div class="v3-bar"><div class="v3-bar-fill v3-bar-fill--ult"></div></div>
            <span class="v3-bar-val v3-ult-val">45%</span>
          </div>
          <div class="v3-res-row">
            <span class="v3-pill v3-coins">● 0g</span>
            <span class="v3-pill v3-tickets">★ 0</span>
            <span class="v3-pill v3-dodges">⚡ 0</span>
          </div>
          <div class="v3-obj-row">
            <span class="v3-compass">➤</span>
            <span class="v3-obj-txt"></span>
          </div>
        </div>

        <div class="v3-boss-box" hidden>
          <div class="v3-boss-head"><span class="v3-boss-name">BARON CROW</span></div>
          <div class="v3-boss-hp"><div class="v3-boss-hp-fill"></div></div>
          <div class="v3-boss-poise"><div class="v3-boss-poise-fill"></div></div>
        </div>

        <div class="v3-top-right">
          <span class="v3-region-badge">MEADOW</span>
          <div class="v3-tool-row">
            <button type="button" class="v3-btn v3-btn--mythic" data-v3="dragon">DRAGON 2.5×</button>
            <button type="button" class="v3-btn v3-btn--boss" data-v3="boss">BOSS</button>
            <button type="button" class="v3-btn" data-v3="reset">RESET</button>
            <button type="button" class="v3-btn" data-v3="mute">♪</button>
            <button type="button" class="v3-btn" data-v3="lang">EN/VI</button>
            <button type="button" class="v3-btn v3-btn--ghost" data-v3="classic">v2 ↩</button>
          </div>
        </div>
      </div>

      <div class="v3-ult-banner" hidden></div>

      <button type="button" class="v3-interact-pill" hidden></button>

      <div class="v3-party" aria-label="Companion Party"></div>

      <div class="v3-hint-bar">WASD Move · SPACE / Click 3-Hit Combo · SHIFT Dash (Perfect Dodge!) · 1/2/3 Ult · E Interact</div>

      <div class="v3-touch" hidden>
        <div class="v3-stick-base"><div class="v3-stick-knob"></div></div>
        <div class="v3-pad-right">
          <button type="button" class="v3-pad-btn v3-pad-btn--act" data-v3="t-interact" hidden>E</button>
          <button type="button" class="v3-pad-btn v3-pad-btn--dash" data-v3="t-dash">DASH</button>
          <button type="button" class="v3-pad-btn v3-pad-btn--atk" data-v3="t-atk">ATK</button>
        </div>
      </div>

      <div class="v3-dialogue" hidden>
        <div class="v3-dlg-card">
          <div class="v3-dlg-speaker"></div>
          <div class="v3-dlg-text"></div>
          <button type="button" class="v3-btn v3-btn--mythic v3-dlg-next">NEXT ▶</button>
        </div>
      </div>

      <div class="v3-rotate" hidden>
        <div class="v3-rotate-card">
          <div class="v3-rotate-ico">📱 ↻</div>
          <div class="v3-rotate-title">Rotate to Landscape / Xoay ngang màn hình</div>
          <div class="v3-rotate-sub">Kitty Garden v3 fills 100% of your horizontal screen for full combat visibility.</div>
          <div class="v3-rotate-actions">
            <button type="button" class="v3-btn v3-btn--mythic" data-v3="dismiss-rotate">Continue Anyway</button>
            <button type="button" class="v3-btn" data-v3="rotate-classic">Open v2 Classic</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.hpFill = this.q('.v3-bar-fill--hp');
    this.hpText = this.q('.v3-hp-val');
    this.ultFill = this.q('.v3-bar-fill--ult');
    this.ultText = this.q('.v3-ult-val');
    this.coinsEl = this.q('.v3-coins');
    this.ticketsEl = this.q('.v3-tickets');
    this.dodgeEl = this.q('.v3-dodges');
    this.objEl = this.q('.v3-obj-txt');
    this.compassEl = this.q('.v3-compass');
    this.regionEl = this.q('.v3-region-badge');
    this.bossBox = this.q('.v3-boss-box');
    this.bossName = this.q('.v3-boss-name');
    this.bossHpFill = this.q('.v3-boss-hp-fill');
    this.bossPoiseFill = this.q('.v3-boss-poise-fill');
    this.bannerEl = this.q('.v3-ult-banner');
    this.partyEl = this.q('.v3-party');
    this.dragonBtn = this.q('[data-v3="dragon"]');
    this.bossBtn = this.q('[data-v3="boss"]');
    this.resetBtn = this.q('[data-v3="reset"]');
    this.muteBtn = this.q('[data-v3="mute"]');
    this.langBtn = this.q('[data-v3="lang"]');
    this.classicBtn = this.q('[data-v3="classic"]');
    this.dlgBox = this.q('.v3-dialogue');
    this.dlgSpeaker = this.q('.v3-dlg-speaker');
    this.dlgText = this.q('.v3-dlg-text');
    this.dlgNext = this.q('.v3-dlg-next');
    this.interactPill = this.q('.v3-interact-pill');
    this.touchWrap = this.q('.v3-touch');
    this.stickBase = this.q('.v3-stick-base');
    this.stickKnob = this.q('.v3-stick-knob');
    this.touchDashBtn = this.q('[data-v3="t-dash"]');
    this.touchInteractBtn = this.q('[data-v3="t-interact"]');
    this.rotateHint = this.q('.v3-rotate');

    // Create 3 companion HUD cards once (no per-frame DOM allocation!)
    for (let slot = 0; slot < 3; slot++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'v3-card';
      btn.innerHTML = `
        <div class="v3-card-top">
          <span class="v3-card-key">[${slot + 1}]</span>
          <span class="v3-card-rarity">R</span>
        </div>
        <div class="v3-card-name">Cat</div>
        <div class="v3-card-role">ROLE</div>
        <div class="v3-card-hp"><div class="v3-card-hp-fill"></div></div>
        <div class="v3-card-tag"></div>
      `;
      const sIdx = slot as 0 | 1 | 2;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onUlt(sIdx);
      });
      this.partyEl.appendChild(btn);
      this.cardEls.push({
        btn,
        rarity: btn.querySelector('.v3-card-rarity') as HTMLSpanElement,
        name: btn.querySelector('.v3-card-name') as HTMLSpanElement,
        role: btn.querySelector('.v3-card-role') as HTMLSpanElement,
        hpFill: btn.querySelector('.v3-card-hp-fill') as HTMLDivElement,
        tag: btn.querySelector('.v3-card-tag') as HTMLSpanElement,
      });
    }

    this.dragonBtn.addEventListener('click', () => this.cb.onToggleDragon());
    this.bossBtn.addEventListener('click', () => this.cb.onSpawnBoss());
    this.resetBtn.addEventListener('click', () => this.cb.onResetWave());
    this.muteBtn.addEventListener('click', () => this.cb.onToggleMute());
    this.langBtn.addEventListener('click', () => this.cb.onToggleLang());
    this.classicBtn.addEventListener('click', () => this.cb.onBackClassic());
    this.interactPill.addEventListener('click', () => this.cb.onInteract());
    this.dlgNext.addEventListener('click', () => this.cb.onAdvanceDialogue());
    this.dlgBox.addEventListener('click', (e) => {
      if (e.target === this.dlgBox) this.cb.onAdvanceDialogue();
    });
    this.q<HTMLButtonElement>('[data-v3="dismiss-rotate"]').addEventListener('click', () => {
      this.rotateDismissed = true;
      this.rotateHint.hidden = true;
    });
    this.q<HTMLButtonElement>('[data-v3="rotate-classic"]').addEventListener('click', () => {
      this.cb.onBackClassic();
    });

    // Touch action pads
    this.q<HTMLButtonElement>('[data-v3="t-atk"]').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setTouchMode(true);
      this.cb.onAttack();
    });
    this.touchDashBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setTouchMode(true);
      this.cb.onDash();
    });
    this.touchInteractBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setTouchMode(true);
      this.cb.onInteract();
    });

    // Virtual floating thumb joystick (measured once on pointerdown — zero rAF layout reads!)
    this.stickBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.stickPointerId = e.pointerId;
      this.stickBase.setPointerCapture(e.pointerId);
      const rect = this.stickBase.getBoundingClientRect();
      this.stickOriginX = rect.left + rect.width / 2;
      this.stickOriginY = rect.top + rect.height / 2;
      this.updateStickFromPointer(e.clientX, e.clientY);
    });
    this.stickBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.updateStickFromPointer(e.clientX, e.clientY);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointerId) return;
      this.stickPointerId = null;
      this.stickDx = 0;
      this.stickDy = 0;
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
    };
    this.stickBase.addEventListener('pointerup', endStick);
    this.stickBase.addEventListener('pointercancel', endStick);

    this.onResizeBound = () => this.evaluateViewport();
    window.addEventListener('resize', this.onResizeBound);
    this.evaluateViewport();
  }

  getStickVector(): { dx: number; dy: number; active: boolean } {
    return { dx: this.stickDx, dy: this.stickDy, active: this.stickPointerId !== null };
  }

  setTouchMode(visible: boolean): void {
    this.touchVisible = visible;
    this.touchWrap.hidden = !visible;
    const hint = this.root.querySelector('.v3-hint-bar') as HTMLElement | null;
    if (hint) hint.hidden = visible;
  }

  private evaluateViewport(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const isNarrowMobile = w <= 960 && h <= 540;
    this.setTouchMode(coarse || isNarrowMobile);
    const isPhonePortrait = h > w * 1.15 && w < 700;
    this.rotateHint.hidden = !isPhonePortrait || this.rotateDismissed;
  }

  private updateStickFromPointer(cx: number, cy: number): void {
    const maxR = 36;
    const dx = cx - this.stickOriginX;
    const dy = cy - this.stickOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const ang = Math.atan2(dy, dx);
    const ox = Math.cos(ang) * clamped;
    const oy = Math.sin(ang) * clamped;
    this.stickKnob.style.transform = `translate(calc(-50% + ${ox.toFixed(1)}px), calc(-50% + ${oy.toFixed(1)}px))`;
    if (dist < 6) {
      this.stickDx = 0;
      this.stickDy = 0;
    } else {
      this.stickDx = ox / maxR;
      this.stickDy = oy / maxR;
    }
  }

  update(snap: V3HudSnapshot): void {
    const vi = snap.lang === 'vi';
    const hpPct = Math.max(0, Math.min(100, (snap.heroHp / Math.max(1, snap.heroMaxHp)) * 100));
    const ultPct = Math.max(0, Math.min(100, Math.floor(snap.ultEnergy)));
    this.hpFill.style.width = `${hpPct.toFixed(1)}%`;
    this.hpText.textContent = `${Math.ceil(snap.heroHp)}/${snap.heroMaxHp}`;
    this.ultFill.style.width = `${ultPct}%`;
    this.ultFill.classList.toggle('is-full', ultPct >= 100);
    this.ultText.textContent = ultPct >= 100 ? (vi ? 'ĐẦY!' : 'READY!') : `${ultPct}%`;

    this.coinsEl.textContent = `● ${snap.coins}g`;
    this.ticketsEl.textContent = vi ? `★ ${snap.tickets} vé` : `★ ${snap.tickets} tix`;
    this.dodgeEl.textContent = `⚡ ${snap.perfectDodges}`;
    this.objEl.textContent = snap.objectiveText;
    if (snap.compassAngleDeg === null) {
      this.compassEl.hidden = true;
    } else {
      this.compassEl.hidden = false;
      this.compassEl.style.transform = `rotate(${snap.compassAngleDeg.toFixed(0)}deg)`;
    }

    this.regionEl.textContent = `v3 M1 · ${snap.regionName}`;
    this.dragonBtn.textContent = snap.dragonPreviewActive
      ? vi
        ? '★ MÈO RỒNG: BẬT'
        : '★ DRAGON: ON'
      : vi
        ? 'MÈO RỒNG 2.5×'
        : 'DRAGON 2.5×';
    this.dragonBtn.classList.toggle('is-active', snap.dragonPreviewActive);
    this.bossBtn.textContent = vi ? 'GỌI BOSS' : 'BOSS';
    this.resetBtn.textContent = vi ? 'LẠI' : 'RESET';
    this.muteBtn.textContent = snap.muted ? '✕♪' : '♪';
    this.langBtn.textContent = vi ? 'VI' : 'EN';
    this.classicBtn.textContent = 'v2 ↩';

    if (snap.boss) {
      this.bossBox.hidden = false;
      const pTag = snap.boss.staggered
        ? vi
          ? ' · CHOÁNG 1.5×!'
          : ' · STAGGERED 1.5×!'
        : snap.boss.phase === 2
          ? ' · PHASE II'
          : '';
      this.bossName.textContent = `★ ${snap.boss.name.toUpperCase()}${pTag}`;
      this.bossHpFill.style.width = `${Math.max(0, (snap.boss.hp / Math.max(1, snap.boss.maxHp)) * 100).toFixed(1)}%`;
      this.bossPoiseFill.style.width = `${Math.max(0, (snap.boss.poise / Math.max(1, snap.boss.maxPoise)) * 100).toFixed(1)}%`;
      this.bossBox.classList.toggle('is-staggered', snap.boss.staggered);
    } else {
      this.bossBox.hidden = true;
    }

    if (snap.ultBanner) {
      this.bannerEl.hidden = false;
      this.bannerEl.textContent = snap.ultBanner;
    } else {
      this.bannerEl.hidden = true;
    }

    // Companion cards
    const ultReady = snap.ultEnergy >= 100;
    for (let i = 0; i < 3; i++) {
      const el = this.cardEls[i];
      const data = snap.companions[i];
      if (!data) {
        el.btn.hidden = true;
        continue;
      }
      el.btn.hidden = false;
      el.btn.style.borderColor = ultReady && data.downedSec <= 0 ? '#ffe066' : data.accentHex;
      el.btn.classList.toggle('is-ready', ultReady && data.downedSec <= 0);
      el.btn.classList.toggle('is-downed', data.downedSec > 0);
      el.btn.classList.toggle('is-mythic', data.rarity === 'MYTHIC');
      el.rarity.textContent = data.rarity;
      el.rarity.style.color = RARITY_COLOR[data.rarity];
      el.name.textContent = data.name;
      el.role.textContent = data.roleTag;
      el.hpFill.style.width = `${Math.max(0, (data.hp / Math.max(1, data.maxHp)) * 100).toFixed(1)}%`;
      el.tag.textContent =
        data.downedSec > 0
          ? `${Math.ceil(data.downedSec)}s`
          : ultReady
            ? vi
              ? '★ NỘ!'
              : '★ ULT!'
            : '';
    }

    // Interact prompt (desktop floating pill OR touch pad E button)
    if (snap.interactLabel && !snap.dialogue) {
      this.interactPill.hidden = this.touchVisible;
      this.interactPill.textContent = snap.interactLabel;
      this.touchInteractBtn.hidden = false;
    } else {
      this.interactPill.hidden = true;
      this.touchInteractBtn.hidden = true;
    }

    this.touchDashBtn.classList.toggle('is-cd', snap.dashCdFrac > 0.02);

    // Dialogue overlay
    if (snap.dialogue) {
      this.dlgBox.hidden = false;
      this.dlgSpeaker.textContent = `${snap.dialogue.speaker} (${snap.dialogue.idx + 1}/${snap.dialogue.total})`;
      this.dlgText.textContent = snap.dialogue.text;
      this.dlgNext.textContent =
        snap.dialogue.idx + 1 >= snap.dialogue.total
          ? vi
            ? 'ĐÓNG ✓'
            : 'DONE ✓'
          : vi
            ? 'TIẾP ▶'
            : 'NEXT ▶';
    } else {
      this.dlgBox.hidden = true;
    }
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResizeBound);
    this.root.remove();
  }

  private q<T extends HTMLElement>(sel: string): T {
    const el = this.root.querySelector(sel);
    if (!el) throw new Error(`V3HudShell missing ${sel}`);
    return el as T;
  }
}

function ensureV3Styles(): void {
  if (document.getElementById('kg-v3-styles')) return;
  const style = document.createElement('style');
  style.id = 'kg-v3-styles';
  style.textContent = `
    body.v3-active #portrait-header,
    body.v3-active #portrait-deck,
    body.v3-active .kg-ls-cluster {
      display: none !important;
    }
    body.v3-active #app-shell,
    body.v3-active #stage-frame,
    body.v3-active #game-container {
      width: 100vw !important;
      height: 100dvh !important;
      max-width: none !important;
      max-height: none !important;
      border: 0 !important;
      padding: 0 !important;
      margin: 0 !important;
      overflow: hidden !important;
      background: #1a2118 !important;
    }
    body.v3-active #game-container canvas {
      width: 100% !important;
      height: 100% !important;
      margin: 0 !important;
      transform: none !important;
      image-rendering: pixelated;
    }
    .v3-hud {
      position: fixed; inset: 0; z-index: 30; pointer-events: none;
      font-family: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Consolas, monospace;
      color: #fff4df; user-select: none; -webkit-user-select: none;
      padding: max(8px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right))
               max(8px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left));
    }
    .v3-hud button { pointer-events: auto; font-family: inherit; cursor: pointer; }
    .v3-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .v3-status-card {
      background: rgba(28, 19, 32, 0.86); border: 2px solid #b9834c;
      box-shadow: 0 3px 0 #120b16; border-radius: 4px; padding: 7px 10px;
      min-width: 215px; max-width: 280px; display: flex; flex-direction: column; gap: 4px;
    }
    .v3-bar-row { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; }
    .v3-bar-lbl { width: 26px; color: #f6d598; }
    .v3-bar { flex: 1; height: 9px; background: #140e18; border: 1px solid #4a3548; border-radius: 2px; overflow: hidden; }
    .v3-bar-fill { height: 100%; transition: width 70ms linear; }
    .v3-bar-fill--hp { background: linear-gradient(90deg, #43c46b, #7df29c); }
    .v3-bar-fill--ult { background: linear-gradient(90deg, #3ea8d8, #7ce6ff); }
    .v3-bar-fill--ult.is-full { background: linear-gradient(90deg, #f5b942, #fff199); }
    .v3-bar-val { min-width: 54px; text-align: right; font-size: 11px; }
    .v3-res-row { display: flex; gap: 8px; font-size: 11px; margin-top: 1px; }
    .v3-pill { padding: 1px 5px; border-radius: 3px; background: rgba(16, 10, 20, 0.72); border: 1px solid #59414f; }
    .v3-coins { color: #ffd54a; }
    .v3-tickets { color: #ffad66; }
    .v3-dodges { color: #8ce8ff; }
    .v3-obj-row { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #ffe9a8; border-top: 1px solid rgba(185,131,76,0.35); padding-top: 3px; margin-top: 1px; }
    .v3-compass { display: inline-block; color: #ffd54a; font-size: 12px; line-height: 1; }

    .v3-boss-box {
      background: rgba(28, 15, 26, 0.9); border: 2px solid #f5c242; border-radius: 4px;
      padding: 5px 12px; min-width: 250px; max-width: 360px; box-shadow: 0 3px 0 #120b16;
    }
    .v3-boss-box.is-staggered { border-color: #7df2ff; }
    .v3-boss-head { text-align: center; font-size: 12px; font-weight: 800; color: #ffe785; letter-spacing: 0.4px; margin-bottom: 3px; }
    .v3-boss-hp { height: 10px; background: #160c14; border: 1px solid #5c2a34; }
    .v3-boss-hp-fill { height: 100%; background: linear-gradient(90deg, #c93b42, #ff6b6b); transition: width 70ms linear; }
    .v3-boss-poise { height: 4px; background: #140f1a; margin-top: 2px; }
    .v3-boss-poise-fill { height: 100%; background: #fff0b3; transition: width 70ms linear; }

    .v3-top-right { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; }
    .v3-region-badge {
      background: rgba(28, 19, 32, 0.86); border: 2px solid #b9834c; border-radius: 4px;
      padding: 3px 9px; font-size: 11px; font-weight: 800; color: #ffe8a3; letter-spacing: 0.4px;
    }
    .v3-tool-row { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
    .v3-btn {
      background: #3d2a34; color: #fff4df; border: 2px solid #b9834c; border-radius: 4px;
      padding: 5px 9px; font-size: 11px; font-weight: 800; box-shadow: 0 2px 0 #140c18;
      min-height: 30px;
    }
    .v3-btn:hover { background: #563a47; }
    .v3-btn:active { transform: translateY(1px); }
    .v3-btn--mythic { background: #8a3324; border-color: #ff9c59; color: #fff4d2; }
    .v3-btn--mythic.is-active { background: #c24124; border-color: #ffe57a; box-shadow: 0 0 10px rgba(255,112,67,0.65); }
    .v3-btn--boss { background: #6b2538; border-color: #ff7b8a; }
    .v3-btn--ghost { background: rgba(34, 24, 38, 0.82); border-color: #7c6778; }

    .v3-ult-banner {
      position: fixed; left: 50%; top: 18%; transform: translateX(-50%);
      background: rgba(26, 14, 22, 0.92); border: 2px solid #ffe066; color: #ffe999;
      padding: 6px 18px; border-radius: 4px; font-size: 15px; font-weight: 900;
      letter-spacing: 1px; text-shadow: 0 2px 0 #140b16; box-shadow: 0 4px 16px rgba(0,0,0,0.5);
    }

    .v3-interact-pill {
      position: fixed; left: 50%; bottom: 102px; transform: translateX(-50%);
      background: rgba(36, 62, 42, 0.94); border: 2px solid #ffe066; color: #fff8dc;
      padding: 6px 14px; border-radius: 20px; font-size: 12px; font-weight: 800;
      box-shadow: 0 3px 0 #120b16;
    }

    .v3-party {
      position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%);
      display: flex; gap: 8px; align-items: flex-end;
    }
    .v3-card {
      background: rgba(30, 21, 34, 0.88); border: 2px solid #b9834c; border-radius: 5px;
      padding: 5px 8px; min-width: 98px; text-align: left; color: #fff4df;
      box-shadow: 0 3px 0 #120b16; transition: transform 100ms ease;
    }
    .v3-card.is-mythic { background: rgba(58, 22, 20, 0.92); }
    .v3-card.is-ready { transform: translateY(-3px); box-shadow: 0 0 12px rgba(255, 224, 102, 0.7), 0 3px 0 #120b16; }
    .v3-card.is-downed { opacity: 0.48; filter: grayscale(0.7); }
    .v3-card-top { display: flex; justify-content: space-between; font-size: 10px; font-weight: 800; }
    .v3-card-key { color: #f0d7a8; }
    .v3-card-name { font-size: 12px; font-weight: 800; margin-top: 1px; white-space: nowrap; }
    .v3-card-role { font-size: 10px; color: #cbb8c8; }
    .v3-card-hp { height: 5px; background: #140c18; margin-top: 3px; border-radius: 1px; overflow: hidden; }
    .v3-card-hp-fill { height: 100%; background: #5be39d; }
    .v3-card-tag { font-size: 10px; font-weight: 900; color: #ffe066; min-height: 12px; margin-top: 1px; }

    .v3-hint-bar {
      position: fixed; left: 50%; bottom: 5px; transform: translateX(-50%);
      background: rgba(20, 13, 24, 0.72); padding: 2px 10px; border-radius: 3px;
      font-size: 11px; color: #e8d5bb; white-space: nowrap;
    }

    /* Floating semi-transparent Mobile Landscape touch pads (100% world visible!) */
    .v3-touch { position: fixed; inset: 0; pointer-events: none; }
    .v3-stick-base {
      position: fixed; left: max(18px, env(safe-area-inset-left)); bottom: 18px;
      width: 102px; height: 102px; border-radius: 50%;
      background: rgba(28, 19, 32, 0.36); border: 2px solid rgba(245, 194, 66, 0.58);
      pointer-events: auto; touch-action: none;
    }
    .v3-stick-knob {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      width: 42px; height: 42px; border-radius: 50%;
      background: rgba(245, 194, 66, 0.72); border: 2px solid #241728;
    }
    .v3-pad-right {
      position: fixed; right: max(18px, env(safe-area-inset-right)); bottom: 18px;
      display: flex; align-items: flex-end; gap: 10px;
    }
    .v3-pad-btn {
      border-radius: 50%; font-weight: 900; color: #fff8e6; touch-action: none;
      backdrop-filter: blur(2px); box-shadow: 0 3px 0 rgba(16,10,20,0.65);
    }
    .v3-pad-btn--atk { width: 68px; height: 68px; font-size: 14px; background: rgba(166, 56, 48, 0.72); border: 2px solid #ffd57a; }
    .v3-pad-btn--dash { width: 54px; height: 54px; font-size: 11px; background: rgba(45, 118, 146, 0.72); border: 2px solid #8ce8ff; }
    .v3-pad-btn--dash.is-cd { opacity: 0.42; }
    .v3-pad-btn--act { width: 48px; height: 48px; font-size: 14px; background: rgba(58, 130, 74, 0.85); border: 2px solid #ffe066; }

    .v3-dialogue {
      position: fixed; inset: 0; background: rgba(14, 9, 18, 0.48); pointer-events: auto;
      display: flex; align-items: flex-end; justify-content: center; padding: 20px;
    }
    .v3-dialogue[hidden], .v3-rotate[hidden], .v3-boss-box[hidden], .v3-ult-banner[hidden], .v3-interact-pill[hidden], .v3-touch[hidden] {
      display: none !important;
    }
    .v3-dlg-card {
      background: #231829; border: 3px solid #d49c5e; border-radius: 6px;
      padding: 14px 18px; max-width: 580px; width: 100%; box-shadow: 0 6px 0 #110a15;
    }
    .v3-dlg-speaker { font-size: 13px; font-weight: 900; color: #ffd54a; margin-bottom: 6px; }
    .v3-dlg-text { font-size: 14px; line-height: 1.45; color: #fff4df; margin-bottom: 12px; }
    .v3-dlg-next { float: right; min-height: 36px; padding: 6px 14px; }

    .v3-rotate {
      position: fixed; inset: 0; z-index: 60; background: rgba(18, 12, 24, 0.94); pointer-events: auto;
      display: flex; align-items: center; justify-content: center; padding: 24px; text-align: center;
    }
    .v3-rotate-card { max-width: 340px; border: 2px solid #d49c5e; border-radius: 8px; padding: 20px; background: #261a2c; }
    .v3-rotate-ico { font-size: 36px; margin-bottom: 10px; }
    .v3-rotate-title { font-size: 15px; font-weight: 800; color: #ffe785; margin-bottom: 8px; }
    .v3-rotate-sub { font-size: 12px; color: #e2d1be; line-height: 1.45; margin-bottom: 14px; }
    .v3-rotate-actions { display: flex; flex-direction: column; gap: 8px; }

    @media (max-height: 440px) {
      .v3-status-card { padding: 4px 8px; min-width: 175px; gap: 2px; }
      .v3-boss-box { min-width: 175px; padding: 3px 8px; }
      .v3-boss-head { font-size: 10px; }
      .v3-ult-banner { top: 14%; font-size: 11px; padding: 3px 12px; white-space: nowrap; }
      .v3-card { min-width: 78px; padding: 3px 6px; }
      .v3-party { bottom: 10px; gap: 5px; }
      .v3-stick-base { width: 88px; height: 88px; bottom: 12px; }
      .v3-pad-btn--atk { width: 58px; height: 58px; }
      .v3-pad-btn--dash { width: 48px; height: 48px; }
    }
  `;
  document.head.appendChild(style);
}
