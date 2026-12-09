import { z } from 'zod';

export const positive = z.number().finite().positive();
export const nonNegative = z.number().finite().nonnegative();
export const unitInterval = z.number().finite().min(0).max(1);
export const positiveInt = z.number().int().positive();
export const nonNegativeInt = z.number().int().nonnegative();
export const hexColour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
