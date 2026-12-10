import { Application, Assets, Container, Graphics, Sprite, Texture, TextureStyle } from 'pixi.js';
import type { GameData } from '../data/types';
import type { ArcGeometry } from '../sim/geometry';
import { combatStats, verbTier } from '../sim/stats';
import type { SimState } from '../sim/types';
import { facingIndicator, punchSwingTicksRemaining, punchWedge } from './geometry';
import { hitboxShapes } from './hitboxes';


async function loadTexture(url: string): Promise<Texture> {
  const texture = await Assets.load<Texture>(url);
  texture.source.scaleMode = 'nearest';
  return texture;
}

export class GameView {
  private readonly app = new Application();
  private readonly world = new Container();
  private readonly actors = new Container();
  private readonly floor = new Graphics();
  private readonly floorMask = new Graphics();
  private readonly ring = new Graphics();
  private readonly effects = new Graphics();
  private readonly punchGfx = new Graphics();
  private readonly hitboxGfx = new Graphics();
  private readonly bars = new Graphics();
  private hitboxesOn = false;
  private readonly playerSprite = new Sprite();
  private readonly hostileSprites: Sprite[] = [];
  private readonly burnSprites: Sprite[] = [];
  private residual: Texture | null = null;
  private subject: Texture | null = null;
  private walk: Texture[] = [];
  private burn: Texture[] = [];
  private ready = false;
  private spriteAnchor = 0;
  private hexRadix = 0;

  private colour(hex: string): number {
    return Number.parseInt(hex.slice(1), this.hexRadix);
  }

  async mount(canvas: HTMLCanvasElement, data: GameData): Promise<void> {
    this.hexRadix = data.view.hexRadix;
    this.spriteAnchor = data.view.spriteAnchor;
    TextureStyle.defaultOptions.scaleMode = 'nearest';
    await this.app.init({
      canvas,
      resizeTo: window,
      background: this.colour(data.view.background),
      antialias: false,
      roundPixels: true,
      autoDensity: true,
      preference: 'webgl',
      preserveDrawingBuffer: true,
      resolution: Math.min(window.devicePixelRatio || 1, data.view.maxResolution),
    });
    this.app.ticker.stop();
    this.actors.sortableChildren = true;
    this.playerSprite.anchor.set(this.spriteAnchor);
    this.floor.mask = this.floorMask;
    this.world.addChild(
      this.floorMask,
      this.floor,
      this.ring,
      this.punchGfx,
      this.effects,
      this.actors,
      this.hitboxGfx,
      this.bars,
    );
    this.actors.addChild(this.playerSprite);
    this.app.stage.addChild(this.world);
    this.residual = await loadTexture(data.view.sprites.residual);
    this.subject = await loadTexture(data.view.sprites.subject);
    this.walk = await Promise.all(data.view.sprites.subjectWalk.map((url) => loadTexture(url)));
    this.burn = await Promise.all(data.view.sprites.burn.map((url) => loadTexture(url)));
    for (const texture of this.burn) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(this.spriteAnchor);
      sprite.visible = false;
      this.effects.addChild(sprite);
      this.burnSprites.push(sprite);
    }
    this.playerSprite.texture = this.residual;
    this.ready = true;
  }

  setHitboxOverlay(enabled: boolean): void {
    this.hitboxesOn = enabled;
  }

  draw(state: SimState, data: GameData): void {
    if (!this.ready || !this.residual || !this.subject) return;
    const view = data.view;
    const scale = view.worldScale;
    const screen = this.app.screen;
    this.world.scale.set(scale);
    this.world.position.set(
      screen.width / 2 - state.player.x * scale,
      screen.height / 2 - state.player.y * scale - view.cameraLift,
    );
    this.drawFloor(data);
    this.drawPunch(state, data);
    this.drawActors(state, data);
    this.drawBurn(state, data);
    this.drawHitboxes(state, data);
    this.drawBars(state, data);
    this.app.render();
  }

  private drawFloor(data: GameData): void {
    const view = data.view;
    const radius = data.sim.arenaRadius;
    const g = this.floor;
    g.clear();
    this.floorMask.clear();
    this.floorMask.circle(0, 0, radius).fill(this.colour(view.untinted));
    g.circle(0, 0, radius).fill(this.colour(view.floor));
    const lines = view.gridLines;
    const step = (radius * 2) / lines;
    let i = 0;
    while (i <= lines) {
      const offset = -radius + step * i;
      const grid = { width: view.gridStrokeWidth, color: this.colour(view.grid), alpha: view.gridAlpha };
      g.moveTo(offset, -radius).lineTo(offset, radius).stroke(grid);
      g.moveTo(-radius, offset).lineTo(radius, offset).stroke(grid);
      i += 1;
    }
    this.ring.clear();
    this.ring.circle(0, 0, radius).stroke({
      width: view.ringStrokeWidth,
      color: this.colour(view.arenaRing),
      alpha: view.ringAlpha,
    });
  }

  private drawActors(state: SimState, data: GameData): void {
    const view = data.view;
    this.syncHostileSprites(state.hostiles.length);
    for (let i = 0; i < state.hostiles.length; i += 1) {
      const hostile = state.hostiles[i];
      const sprite = this.hostileSprites[i];
      if (!hostile || !sprite || !this.subject || !this.residual) continue;
      sprite.visible = true;
      sprite.position.set(hostile.x, hostile.y);
      sprite.zIndex = hostile.y;
      const frames = hostile.kind === 'boss' && this.walk.length > 0 ? this.walk : null;
      if (hostile.kind === 'boss') {
        const frameList = frames ?? [this.subject];
        const frame = frameList[Math.floor(state.tick / view.walkFrameTicks) % frameList.length] ?? this.subject;
        sprite.texture = frame;
        sprite.tint = this.colour(view.bossTint);
      } else {
        sprite.texture = this.residual;
        sprite.tint = hostile.kind === 'powered' ? this.colour(view.poweredTint) : this.colour(view.untinted);
      }
      const size = hostile.radius * 2 * view.spriteScale;
      sprite.width = size;
      sprite.height = size;
    }
    const moving = Math.hypot(state.player.vx, state.player.vy) > data.sim.epsilon;
    const bob =
      moving && state.tick % view.bobPeriodTicks < view.bobHalfTicks ? view.bobPixels : 0;
    const blink =
      state.player.invulnTicks > 0 && state.tick % view.blinkPeriodTicks < view.blinkHalfTicks;
    this.playerSprite.position.set(state.player.x, state.player.y - bob);
    this.playerSprite.zIndex = state.player.y;
    this.playerSprite.tint = this.colour(view.untinted);
    this.playerSprite.alpha = blink ? view.blinkAlpha : 1;
    const playerSize = state.player.radius * 2 * view.spriteScale;
    this.playerSprite.width = playerSize;
    this.playerSprite.height = playerSize;
  }

  private wedgePath(arc: ArcGeometry): void {
    const facing = Math.atan2(arc.facingY, arc.facingX);
    this.punchGfx
      .moveTo(arc.x, arc.y)
      .arc(arc.x, arc.y, arc.range, facing - arc.halfArcRadians, facing + arc.halfArcRadians)
      .lineTo(arc.x, arc.y);
  }

  private drawPunch(state: SimState, data: GameData): void {
    const g = this.punchGfx;
    g.clear();
    const wedge = punchWedge(state, data);
    const indicator = facingIndicator(state, data);
    const color = this.colour(wedge.tint);
    if (indicator.range > 0) {
      this.wedgePath(indicator);
      g.fill({ color, alpha: data.punch.indicatorAlpha });
      g.stroke({ width: data.punch.indicatorStrokeWidth, color, alpha: data.punch.indicatorAlpha });
    }
    const remaining = punchSwingTicksRemaining(state, data);
    if (remaining <= 0 || wedge.range <= 0) return;
    const alpha = data.punch.swingAlpha * (remaining / data.punch.swingVisualTicks);
    if (alpha <= 0) return;
    this.wedgePath(wedge);
    g.fill({ color, alpha });
  }

  private drawHitboxes(state: SimState, data: GameData): void {
    const g = this.hitboxGfx;
    g.clear();
    if (!this.hitboxesOn) return;
    const shapes = hitboxShapes(state, data);
    const view = data.view;
    const stroke = { width: view.hitboxStrokeWidth, alpha: view.hitboxAlpha };
    g.circle(shapes.player.x, shapes.player.y, shapes.player.radius).stroke({
      ...stroke,
      color: this.colour(view.hitboxPlayer),
    });
    for (const hostile of shapes.hostiles) {
      g.circle(hostile.x, hostile.y, hostile.radius).stroke({ ...stroke, color: this.colour(view.hitboxHostile) });
    }
    const arc = shapes.arc;
    const facing = Math.atan2(arc.facingY, arc.facingX);
    g.moveTo(arc.x, arc.y)
      .arc(arc.x, arc.y, arc.range, facing - arc.halfArcRadians, facing + arc.halfArcRadians)
      .lineTo(arc.x, arc.y)
      .stroke({ ...stroke, color: this.colour(view.hitboxArc) });
  }

  private drawBurn(state: SimState, data: GameData): void {
    const g = this.effects;
    g.clear();
    for (const sprite of this.burnSprites) sprite.visible = false;
    const held = state.player.verb;
    if (!held || held.id !== data.verb.id || this.burn.length === 0) return;
    const stats = combatStats(data, state.player);
    const heat = held.cooldown / verbTier(data, held.tier).cooldownTicks;
    const view = data.view;
    g.circle(state.player.x, state.player.y, stats.burnRadius).stroke({
      width: view.burnStrokeWidth,
      color: this.colour(view.burn),
      alpha: view.burnStrokeAlpha + heat * view.burnHeatAlpha,
    });
    const count = this.burnSprites.length;
    for (let i = 0; i < count; i += 1) {
      const sprite = this.burnSprites[i];
      const texture = this.burn[i % this.burn.length];
      if (!sprite || !texture) continue;
      const angle =
        (state.tick / data.sim.tickHz) * data.sim.tau * view.burnTurnsPerSecond + (data.sim.tau * i) / count;
      const orbit = stats.burnRadius * view.burnOrbitFraction;
      sprite.texture = texture;
      sprite.visible = true;
      sprite.position.set(state.player.x + Math.cos(angle) * orbit, state.player.y + Math.sin(angle) * orbit);
      sprite.width = view.burnSpritePx;
      sprite.height = view.burnSpritePx;
      sprite.alpha = view.burnSpriteAlpha + heat * view.burnHeatAlpha;
      sprite.tint = this.colour(view.burn);
    }
  }

  private drawBars(state: SimState, data: GameData): void {
    const g = this.bars;
    g.clear();
    const draw = (x: number, y: number, radius: number, stability: number, max: number) => {
      const width = data.view.barWidth;
      const height = data.view.barHeight;
      const left = x - width / 2;
      const top = y - radius * data.view.spriteScale - height * data.view.barLift;
      const fraction = max > 0 ? Math.max(0, Math.min(1, stability / max)) : 0;
      g.rect(left, top, width, height).fill({ color: this.colour(data.view.barBackground), alpha: data.view.barBackgroundAlpha });
      const fill = fraction < data.view.stabilityLowFraction ? data.view.stabilityLow : data.view.stabilityHigh;
      g.rect(left, top, width * fraction, height).fill(this.colour(fill));
    };
    for (const hostile of state.hostiles) {
      draw(hostile.x, hostile.y, hostile.radius, hostile.stability, hostile.maxStability);
    }
    for (const pickup of state.pickups) {
      const fill = pickup.kind === 'material' ? data.view.material : data.view.powerup;
      const size = data.view.pickupSize;
      const half = size / 2;
      g.rect(pickup.x - half, pickup.y - half, size, size).fill(this.colour(fill));
    }
  }

  private syncHostileSprites(count: number): void {
    while (this.hostileSprites.length < count) {
      const sprite = new Sprite(this.residual ?? Texture.EMPTY);
      sprite.anchor.set(this.spriteAnchor);
      this.actors.addChild(sprite);
      this.hostileSprites.push(sprite);
    }
    for (let i = 0; i < this.hostileSprites.length; i += 1) {
      const sprite = this.hostileSprites[i];
      if (!sprite) continue;
      sprite.visible = i < count;
    }
  }
}
