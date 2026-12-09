import { z } from 'zod';

export const GlossarySchema = z
  .object({
    sourceRepo: z.string().min(1),
    sourceSha: z.string().regex(/^[0-9a-f]{40}$/),
    sourcePath: z.string().min(1),
    terms: z
      .array(
        z
          .object({
            term: z.string().min(1),
            definition: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
    verbs: z.array(z.string().regex(/^[A-Z]{4,}$/)).min(1),
    adverbs: z.array(z.string().regex(/^[A-Z]+LY$/)).min(1),
  })
  .strict();

export type Glossary = z.infer<typeof GlossarySchema>;
