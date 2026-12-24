import { z } from 'zod';
import { answerMatchQuestion, SUGGESTED_QUESTIONS } from './ask.service.js';

export const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, 'Enter a question about the match.')
    .max(240, 'Question must be 240 characters or fewer.'),
});

export async function askController(req, res, next) {
  try {
    const result = await answerMatchQuestion(req.params.id, req.body.question);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export function getSuggestedQuestionsController(_req, res) {
  return res.json({ questions: SUGGESTED_QUESTIONS });
}
