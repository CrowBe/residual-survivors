import { z } from 'zod';
import { hexColour, nonNegative, nonNegativeInt, positive, positiveInt, unitInterval } from './common';

export const ArenaSchema = z
  .object({
    width: positive,
    height: positive,
  })
  .strict();

export const SimSchema = z
  .object({
    tickHz: positiveInt,
    arena: ArenaSchema,
    pi: positive,
    tau: positive,
    epsilon: positive,
    rng: z
      .object({
        increment: positiveInt,
        shiftA: positiveInt,
        shiftB: positiveInt,
        shiftC: positiveInt,
        mixOr: positiveInt,
        divisor: positive,
      })
      .strict(),
  })
  .strict();

export const PlayerSchema = z
  .object({
    speed: positive,
    radius: positive,
    stability: positive,
    invulnTicks: positiveInt,
    initialFacingX: z.number().finite(),
    initialFacingY: z.number().finite(),
  })
  .strict();

const adverbId = z.string().regex(/^[A-Z]+LY$/);
const verbId = z.string().regex(/^[A-Z]{4,}$/);

export const AdverbModifierSchema = z
  .object({
    id: adverbId,
    moveSpeedMultiplier: positive,
    punchDamageMultiplier: positive,
    punchRangeMultiplier: positive,
    punchArcMultiplier: positive,
    knockbackMultiplier: positive,
    verbDamageMultiplier: positive,
    punchTint: hexColour,
  })
  .strict();

export const AdverbSchema = z
  .object({
    cap: positiveInt,
    offered: z.array(adverbId).min(1),
    modifiers: z.array(AdverbModifierSchema).min(1),
  })
  .strict()
  .superRefine((adverb, ctx) => {
    if (adverb.offered.length > adverb.cap) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Offered Adverbs exceed the cap',
        path: ['offered'],
      });
    }
    const known = new Set<string>();
    for (const modifier of adverb.modifiers) {
      if (known.has(modifier.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate Adverb ${modifier.id}`,
          path: ['modifiers'],
        });
      }
      known.add(modifier.id);
    }
    adverb.offered.forEach((id, index) => {
      if (!known.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Offered Adverb ${id} has no modifier`,
          path: ['offered', index],
        });
      }
    });
  });

export const PunchSchema = z
  .object({
    damage: positive,
    cooldownTicks: positiveInt,
    range: positive,
    halfArcRadians: positive,
    knockback: positive,
    knockbackDecay: unitInterval,
    swingVisualTicks: positiveInt,
    facingIndicatorScale: positive.max(1),
    tint: hexColour,
    swingAlpha: unitInterval,
    indicatorAlpha: unitInterval,
    indicatorStrokeWidth: positive,
  })
  .strict();

export const VerbTierSchema = z
  .object({
    id: verbId,
    cooldownTicks: positiveInt,
    damage: positive,
    radius: positive,
  })
  .strict();

export const VerbSchema = z
  .object({
    id: verbId,
    tiers: z.array(VerbTierSchema).min(1),
  })
  .strict()
  .superRefine((verb, ctx) => {
    const seen = new Set<string>();
    verb.tiers.forEach((tier, index) => {
      if (seen.has(tier.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate Verb tier ${tier.id}`,
          path: ['tiers', index, 'id'],
        });
      }
      seen.add(tier.id);
    });
  });

export const EchoVerbSchema = z
  .object({
    id: verbId,
    tiers: z.array(VerbTierSchema).min(1),
  })
  .strict();

export const EchoSchema = z
  .object({
    cap: nonNegativeInt,
    catalogue: z.array(EchoVerbSchema),
  })
  .strict()
  .superRefine((echoes, ctx) => {
    const seen = new Set<string>();
    echoes.catalogue.forEach((echo, index) => {
      if (seen.has(echo.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate echo Verb ${echo.id}`,
          path: ['catalogue', index, 'id'],
        });
      }
      seen.add(echo.id);
    });
  });

export const PowerupSchema = z
  .object({
    damagePerStack: nonNegative,
    radiusPerStack: nonNegative,
  })
  .strict();

const HostileStatsSchema = z
  .object({
    speed: positive,
    radius: positive,
    stability: positive,
    contactDamage: positive,
  })
  .strict();

export const EnemiesSchema = z
  .object({
    common: HostileStatsSchema.extend({
      materialChance: unitInterval,
    }).strict(),
    powered: HostileStatsSchema.strict(),
    boss: HostileStatsSchema.extend({
      scheduleSeconds: z.array(nonNegativeInt).min(1),
    }).strict(),
  })
  .strict();

export const SpawnSampleSchema = z
  .object({
    t: nonNegative,
    perSecond: nonNegative,
    count: nonNegativeInt,
  })
  .strict();

export const SpawnSchema = z
  .object({
    entityCap: positiveInt,
    /** When a drop would push the live count past entityCap, discard it. A drop may take the slot the dying hostile frees. */
    pickupAtCap: z.literal('discard'),
    poweredChance: unitInterval,
    maxSpawnPerTick: positiveInt,
    placementAttempts: positiveInt,
    spawnInset: nonNegative,
    edgeMargin: positive,
    minPlayerDistance: nonNegative,
    samples: z.array(SpawnSampleSchema).min(1),
  })
  .strict()
  .superRefine((spawn, ctx) => {
    for (let i = 1; i < spawn.samples.length; i += 1) {
      const prev = spawn.samples[i - 1];
      const curr = spawn.samples[i];
      if (!prev || !curr) continue;
      if (curr.t <= prev.t) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Spawn samples must be strictly increasing in t',
          path: ['samples', i, 't'],
        });
      }
    }
  });

export const PickupsSchema = z
  .object({
    materialAmount: positive,
    magnetRadius: positive,
    magnetSpeed: positive,
    collectRadius: positive,
  })
  .strict();

export const RunSchema = z
  .object({
    seconds: positive,
    defaultSeed: z.number().int(),
  })
  .strict();

export const BotSchema = z
  .object({
    orbitRadiansPerTick: positive,
    edgeFraction: unitInterval,
    edgeWeight: nonNegative,
    punchPadding: nonNegative,
  })
  .strict();

export const LoopSchema = z
  .object({
    maxSubsteps: positiveInt,
    msPerSecond: positive,
    dragRadiusPx: positive,
    secondsPerMinute: positiveInt,
  })
  .strict();

export const ReplayExpectSchema = z
  .object({
    file: z.string().min(1),
    requirePhase: z.enum(['playing', 'won', 'lost']).optional(),
    minSurvivedSeconds: nonNegative.optional(),
    maxSurvivedSeconds: nonNegative.optional(),
    dpsMin: z.number().finite(),
    dpsMax: z.number().finite(),
    requiresFullRun: z.boolean().optional(),
    burnShareMin: unitInterval.optional(),
    burnShareMax: unitInterval.optional(),
  })
  .strict()
  .superRefine((row, ctx) => {
    if (row.dpsMax < row.dpsMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'dpsMax must be >= dpsMin',
        path: ['dpsMax'],
      });
    }
    if (row.burnShareMin !== undefined && row.burnShareMax !== undefined && row.burnShareMax < row.burnShareMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'burnShareMax must be >= burnShareMin',
        path: ['burnShareMax'],
      });
    }
    if (
      row.minSurvivedSeconds !== undefined &&
      row.maxSurvivedSeconds !== undefined &&
      row.maxSurvivedSeconds < row.minSurvivedSeconds
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'maxSurvivedSeconds must be >= minSurvivedSeconds',
        path: ['maxSurvivedSeconds'],
      });
    }
  });

export const GatesSchema = z
  .object({
    idleMaxSurvivedSeconds: positive,
    frameSampleCap: positiveInt,
    circle: z
      .object({
        radiusFraction: unitInterval,
        seed: z.number().int(),
        runSeconds: positive,
      })
      .strict(),
    replays: z.array(ReplayExpectSchema).min(1),
  })
  .strict();

export const TerrainSchema = z
  .object({
    tile: z
      .object({
        size: positive,
        colourA: hexColour,
        colourB: hexColour,
      })
      .strict(),
    obstacles: z
      .object({
        countMin: positiveInt,
        countMax: positiveInt,
        radiusMin: positive,
        radiusMax: positive,
        startClearRadius: nonNegative,
        spacing: nonNegative,
        edgeInset: nonNegative,
        placementAttempts: positiveInt,
      })
      .strict(),
  })
  .strict()
  .superRefine((terrain, ctx) => {
    if (terrain.obstacles.countMax < terrain.obstacles.countMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'countMax must be >= countMin',
        path: ['obstacles', 'countMax'],
      });
    }
    if (terrain.obstacles.radiusMax < terrain.obstacles.radiusMin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'radiusMax must be >= radiusMin',
        path: ['obstacles', 'radiusMax'],
      });
    }
  });

export const ViewSchema = z
  .object({
    background: hexColour,
    floor: hexColour,
    outside: hexColour,
    grid: hexColour,
    obstacle: hexColour,
    poweredTint: hexColour,
    bossTint: hexColour,
    burn: hexColour,
    material: hexColour,
    powerup: hexColour,
    stabilityHigh: hexColour,
    stabilityLow: hexColour,
    stabilityLowFraction: unitInterval,
    hudScale: positive,
    maxResolution: positive,
    spriteScale: positive,
    bobPixels: nonNegative,
    bobPeriodTicks: positiveInt,
    bobHalfTicks: nonNegativeInt,
    blinkPeriodTicks: positiveInt,
    blinkHalfTicks: nonNegativeInt,
    blinkAlpha: unitInterval,
    walkFrameTicks: positiveInt,
    burnSpritePx: positive,
    spriteAnchor: unitInterval,
    gridStrokeWidth: positive,
    gridAlpha: unitInterval,
    ringStrokeWidth: positive,
    ringAlpha: unitInterval,
    untinted: hexColour,
    hexRadix: positiveInt,
    burnStrokeWidth: positive,
    burnStrokeAlpha: unitInterval,
    burnHeatAlpha: unitInterval,
    burnTurnsPerSecond: positive,
    burnOrbitFraction: unitInterval,
    burnSpriteAlpha: unitInterval,
    barWidth: positive,
    barHeight: positive,
    barLift: positive,
    barBackground: hexColour,
    barBackgroundAlpha: unitInterval,
    pickupSize: positive,
    gridLines: positiveInt,
    secondsPerMinute: positiveInt,
    hitboxStrokeWidth: positive,
    hitboxAlpha: unitInterval,
    hitboxPlayer: hexColour,
    hitboxHostile: hexColour,
    hitboxArc: hexColour,
    sprites: z
      .object({
        residual: z.string().min(1),
        subject: z.string().min(1),
        subjectWalk: z.array(z.string().min(1)),
        burn: z.array(z.string().min(1)).min(1),
      })
      .strict(),
  })
  .strict();

export const RenderSchema = z
  .object({
    elevationDeg: z.number().finite(),
    yawDeg: z.number().finite(),
    outputPx: positiveInt,
    renderPx: positiveInt,
    padding: positive,
    alphaCutoff: nonNegativeInt,
    ambient: nonNegative,
    directional: nonNegative,
    lightYawDeg: z.number().finite(),
    lightElevDeg: z.number().finite(),
    recenter: z.boolean(),
    lockHipXZ: z.boolean(),
    expression: z
      .object({
        cellWidth: positiveInt,
        cellHeight: positiveInt,
        burnRow: nonNegativeInt,
        burnColumns: z.array(nonNegativeInt).min(1),
      })
      .strict(),
    walkFractions: z.array(unitInterval).min(1),
  })
  .strict();

export const GameDataSchema = z
  .object({
    sim: SimSchema,
    player: PlayerSchema,
    adverbs: AdverbSchema,
    punch: PunchSchema,
    verb: VerbSchema,
    echoes: EchoSchema,
    powerup: PowerupSchema,
    enemies: EnemiesSchema,
    spawn: SpawnSchema,
    pickups: PickupsSchema,
    run: RunSchema,
    bot: BotSchema,
    loop: LoopSchema,
    gates: GatesSchema,
    view: ViewSchema,
    render: RenderSchema,
    terrain: TerrainSchema,
  })
  .strict();

export type GameData = z.infer<typeof GameDataSchema>;
