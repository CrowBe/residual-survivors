import type { InputFrame } from '../sim/types';

interface StickState {
  id: number;
  x: number;
  y: number;
}

interface DragState {
  id: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
}

export class InputController {
  private readonly keys = new Set<string>();
  private stick: StickState | null = null;
  private drag: DragState | null = null;
  private punchId: number | null = null;
  private disposed = false;

  constructor(
    private readonly canvas: HTMLElement,
    private readonly stickBase: HTMLElement,
    private readonly stickKnob: HTMLElement,
    private readonly punchButton: HTMLElement,
    private readonly dragRadiusPx: number,
  ) {
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.stickBase.addEventListener('pointerdown', this.onPointerDown);
    this.punchButton.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onPointerUp);
  }

  frame(): InputFrame {
    const keyboard = this.keyboardAxis();
    let moveX = keyboard.x;
    let moveY = keyboard.y;
    if (this.stick) {
      moveX = this.stick.x;
      moveY = this.stick.y;
    } else if (this.drag) {
      moveX = this.drag.x;
      moveY = this.drag.y;
    }
    const mag = Math.hypot(moveX, moveY);
    if (mag > 1) {
      moveX /= mag;
      moveY /= mag;
    }
    return { moveX, moveY, punch: this.punchId !== null || keyboard.punch };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stickBase.removeEventListener('pointerdown', this.onPointerDown);
    this.punchButton.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onPointerUp);
  }

  private keyboardAxis(): { x: number; y: number; punch: boolean } {
    const has = (key: string) => this.keys.has(key);
    const x = (has('d') || has('arrowright') ? 1 : 0) - (has('a') || has('arrowleft') ? 1 : 0);
    const y = (has('s') || has('arrowdown') ? 1 : 0) - (has('w') || has('arrowup') ? 1 : 0);
    return { x, y, punch: has(' ') || has('spacebar') };
  }

  private onKeyDown(event: KeyboardEvent): void {
    this.keys.add(event.key.toLowerCase());
    if (event.key.startsWith('Arrow') || event.key === ' ') event.preventDefault();
  }

  private onKeyUp(event: KeyboardEvent): void {
    this.keys.delete(event.key.toLowerCase());
  }

  private onPointerDown(event: PointerEvent): void {
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) return;
    event.preventDefault();
    if (target === this.stickBase) {
      this.stick = { id: event.pointerId, x: 0, y: 0 };
      this.updateStick(event);
    } else if (target === this.punchButton) {
      this.punchId = event.pointerId;
    } else if (target === this.canvas && this.stick === null) {
      this.drag = {
        id: event.pointerId,
        x: 0,
        y: 0,
        originX: event.clientX,
        originY: event.clientY,
      };
    }
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.stick?.id === event.pointerId) this.updateStick(event);
    if (this.drag?.id === event.pointerId) this.updateDrag(event);
  }

  private onPointerUp(event: Event): void {
    const pointerId = event instanceof PointerEvent ? event.pointerId : null;
    if (pointerId === null || this.stick?.id === pointerId) {
      this.stick = null;
      this.stickKnob.style.transform = 'translate(0px, 0px)';
    }
    if (pointerId === null || this.drag?.id === pointerId) this.drag = null;
    if (pointerId === null || this.punchId === pointerId) this.punchId = null;
  }

  private updateStick(event: PointerEvent): void {
    const rect = this.stickBase.getBoundingClientRect();
    const max = rect.width / 2;
    if (max <= 0) return;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const mag = Math.hypot(dx, dy);
    if (mag > max) {
      dx = (dx / mag) * max;
      dy = (dy / mag) * max;
    }
    this.stick = { id: event.pointerId, x: dx / max, y: dy / max };
    this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  private updateDrag(event: PointerEvent): void {
    if (!this.drag) return;
    let dx = event.clientX - this.drag.originX;
    let dy = event.clientY - this.drag.originY;
    const mag = Math.hypot(dx, dy);
    if (mag > this.dragRadiusPx && mag > 0) {
      dx = (dx / mag) * this.dragRadiusPx;
      dy = (dy / mag) * this.dragRadiusPx;
    }
    this.drag = {
      ...this.drag,
      x: dx / this.dragRadiusPx,
      y: dy / this.dragRadiusPx,
    };
  }
}
