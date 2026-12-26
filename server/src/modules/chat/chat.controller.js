import { getRecentChat, postChatMessage } from './chat.service.js';

export async function getChatController(req, res, next) {
  try {
    const result = await getRecentChat(req.params.id, {
      limit: req.query.limit,
      before: req.query.before,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export function createPostChatController(getEventBus) {
  return async function postChatController(req, res, next) {
    try {
      const message = await postChatMessage({
        user: req.user,
        matchId: req.params.id,
        text: req.body.text,
        eventBus: getEventBus(),
      });
      return res.status(201).json({ message });
    } catch (err) {
      return next(err);
    }
  };
}
