import { getRecentChat, postChatMessage } from './chat.service.js';

export async function getChatController(req, res, next) {
  try {
    const messages = await getRecentChat(req.params.id, req.query.limit);
    return res.json({ messages });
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
