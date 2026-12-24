import type { ChatMessage } from '../types';

export function mergeChatMessages(
  existing: ChatMessage[],
  incoming: ChatMessage[],
  roomId?: string,
): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();

  for (const msg of existing) {
    if (!msg || typeof msg.id !== 'string') continue;
    if (roomId && msg.roomId !== roomId) {
      byId.set(msg.id, msg);
      continue;
    }
    byId.set(msg.id, msg);
  }

  for (const msg of incoming) {
    if (!msg || typeof msg.id !== 'string') continue;
    const prev = byId.get(msg.id);
    if (!prev) {
      byId.set(msg.id, msg);
    } else {
      // Keep the earliest timestamp if both WS & Firestore resolved the same msgId
      byId.set(msg.id, {
        ...prev,
        ...msg,
        timestamp: Math.min(prev.timestamp || msg.timestamp, msg.timestamp || prev.timestamp),
      });
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-80);
}
