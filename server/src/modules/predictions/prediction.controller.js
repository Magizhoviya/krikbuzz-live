import { createPrediction, getUserPredictions } from './prediction.service.js';

export async function createPredictionController(req, res, next) {
  try {
    const prediction = await createPrediction({
      userId: req.user._id,
      matchId: req.params.id,
      innings: req.body.innings,
      over: req.body.over,
      bucket: req.body.bucket,
    });
    return res.status(201).json({ prediction });
  } catch (err) {
    return next(err);
  }
}

export async function getMyPredictionsController(req, res, next) {
  try {
    const data = await getUserPredictions(req.user._id, req.params.id);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}
