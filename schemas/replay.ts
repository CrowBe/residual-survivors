import { z } from 'zod';
import { nonNegativeInt, positive } from './common';

/** One day is the outer budget. Longer, non-finite or non-positive runs are not replays. */
const MAX_RUN_SECONDS = 86_400;

export const ReplaySchema = z
  .object({
    seed: nonNegativeInt,
    runSeconds: positive.max(MAX_RUN_SECONDS),
    /** Start the run with the main Verb already assumed. The sim still grants it through assumeMainVerb. */
    assumeVerb: z.boolean().optional(),
    policy: z.enum(['kite']).optional(),
    inputs: z
      .array(
        z
          .object({
            n: z.number().int().positive(),
            moveX: z.number().finite(),
            moveY: z.number().finite(),
            punch: z.boolean(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict()
  .superRefine((replay, ctx) => {
    if (!replay.policy && !replay.inputs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A replay needs a policy or an input list',
      });
    }
  });

export type ReplayFile = z.infer<typeof ReplaySchema>;
