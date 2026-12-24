import { z } from 'zod';
import { BUCKETS } from './prediction.scoring.js';

export const createPredictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(20),
  bucket: z.enum(BUCKETS, {
    errorMap: () => ({ message: 'Bucket must be 0-5, 6-10, or 11+.' }),
  }),
});
