import { z } from 'zod';
import { hexColour, positive } from './common';

const palette = z.record(z.string(), hexColour).refine((entries) => Object.keys(entries).length > 0, 'palette must be non-empty');
const proportions = z
  .record(z.string(), z.number().finite())
  .refine((entries) => Object.keys(entries).length > 0, 'proportions must be non-empty');

export const ImportRenderSchema = z
  .object({
    silhouette: z
      .object({
        palette,
        proportions,
      })
      .strict(),
    camera: z
      .object({
        near: z.number().finite(),
        far: z.number().finite(),
      })
      .strict()
      .superRefine((camera, ctx) => {
        if (!(camera.near < camera.far)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'camera.near must be less than camera.far',
            path: ['near'],
          });
        }
      }),
    clearColour: z.number().int().nonnegative(),
    lightColour: z.number().int().nonnegative(),
    halfTurnDegrees: positive,
    cameraFit: positive,
    minOpaque: positive,
  })
  .strict();

export type ImportRender = z.infer<typeof ImportRenderSchema>;
