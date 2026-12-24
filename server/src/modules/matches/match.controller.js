import { getMatchDetail, getMatchScorecard, listMatches } from './match.service.js';

export async function listMatchesController(_req, res, next) {
  try {
    const matches = await listMatches();
    return res.json({ matches });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchController(req, res, next) {
  try {
    const detail = await getMatchDetail(req.params.id);
    return res.json(detail);
  } catch (err) {
    return next(err);
  }
}

export async function getScorecardController(req, res, next) {
  try {
    const scorecard = await getMatchScorecard(req.params.id);
    return res.json(scorecard);
  } catch (err) {
    return next(err);
  }
}
