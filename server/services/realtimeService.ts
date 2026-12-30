import crypto from 'crypto';
import type http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import type { RealtimeEvent } from '../../src/types';
import { invalidateShopInfoCache } from '../repositories/firestoreRepository';

interface ServerChatMsg {
  id: string;
  roomId: string;
  senderRole: 'customer' | 'admin';
  senderName: string;
  text: string;
  timestamp: number;
}

export interface RealtimeHub {
  broadcast: (event: RealtimeEvent) => void;
  getActiveClientCount: () => number;
}

export function attachRealtimeServer(server: http.Server): RealtimeHub {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clients = new Set<WebSocket>();
  const clientMeta = new WeakMap<WebSocket, { roomId?: string; isAdminSocket?: boolean; name?: string }>();
  const chatRooms = new Map<string, ServerChatMsg[]>();

  function buildThreadSummaries() {
    return Array.from(chatRooms.entries())
      .map(([roomId, msgs]) => {
        const last = msgs[msgs.length - 1];
        const customerMsg = msgs.find((m) => m.senderRole === 'customer');
        return {
          roomId,
          customerName: customerMsg?.senderName || 'Khách hàng',
          lastMessage: last?.text || '',
          lastTimestamp: last?.timestamp || 0,
          unreadCount: msgs.filter((m) => m.senderRole === 'customer').length,
        };
      })
      .sort((a, b) => b.lastTimestamp - a.lastTimestamp)
      .slice(0, 40);
  }

  function broadcast(event: RealtimeEvent): void {
    const serialized = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(serialized);
      }
    }
  }

  function emitToRoomAndAdmins(roomId: string, event: RealtimeEvent): void {
    const serialized = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const meta = clientMeta.get(ws);
      if (meta?.isAdminSocket || meta?.roomId === roomId) {
        ws.send(serialized);
      }
    }
  }

  function emitThreadsToAdmins(): void {
    const payload = JSON.stringify({
      type: 'chat:threads',
      payload: { threads: buildThreadSummaries() },
      timestamp: Date.now(),
    } satisfies RealtimeEvent);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN && clientMeta.get(ws)?.isAdminSocket) {
        ws.send(payload);
      }
    }
  }

  const allowedClientBroadcasts = new Set<RealtimeEvent['type']>([
    'order:created',
    'order:status_changed',
    'product:updated',
    'review:created',
    'voucher:updated',
    'flashsale:updated',
    'shop:updated',
  ]);

  wss.on('connection', (ws) => {
    clients.add(ws);
    clientMeta.set(ws, {});
    ws.send(
      JSON.stringify({
        type: 'connected',
        payload: { activeClients: clients.size },
        timestamp: Date.now(),
      } satisfies RealtimeEvent),
    );
    broadcast({
      type: 'presence',
      payload: { activeClients: clients.size },
      timestamp: Date.now(),
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as Partial<RealtimeEvent>;
        if (!msg.type || !msg.payload || typeof msg.payload !== 'object') return;

        if (msg.type === 'chat:join') {
          const rawRoom = typeof msg.payload.roomId === 'string' ? msg.payload.roomId.trim() : '';
          const validRoom = /^[a-zA-Z0-9_-]{3,80}$/.test(rawRoom) ? rawRoom : '';
          const isAdminSocket = msg.payload.role === 'admin';
          const name = typeof msg.payload.name === 'string' ? msg.payload.name.slice(0, 60) : 'Khách hàng';
          clientMeta.set(ws, { roomId: validRoom || undefined, isAdminSocket, name });

          if (isAdminSocket) {
            ws.send(
              JSON.stringify({
                type: 'chat:threads',
                payload: { threads: buildThreadSummaries() },
                timestamp: Date.now(),
              } satisfies RealtimeEvent),
            );
          }
          if (validRoom) {
            ws.send(
              JSON.stringify({
                type: 'chat:history',
                payload: { roomId: validRoom, messages: chatRooms.get(validRoom) || [] },
                timestamp: Date.now(),
              } satisfies RealtimeEvent),
            );
          }
          return;
        }

        if (msg.type === 'chat:send') {
          const rawRoom = typeof msg.payload.roomId === 'string' ? msg.payload.roomId.trim() : '';
          const text = typeof msg.payload.text === 'string' ? msg.payload.text.trim().slice(0, 500) : '';
          const senderRole = msg.payload.senderRole === 'admin' ? 'admin' : 'customer';
          const senderName =
            typeof msg.payload.senderName === 'string'
              ? msg.payload.senderName.trim().slice(0, 60) || (senderRole === 'admin' ? 'CSKH SỢI' : 'Khách hàng')
              : senderRole === 'admin'
                ? 'CSKH SỢI'
                : 'Khách hàng';
          const rawId = typeof msg.payload.id === 'string' ? msg.payload.id.trim() : '';
          const safeId = /^[a-zA-Z0-9_-]{6,64}$/.test(rawId)
            ? rawId
            : `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
          if (!/^[a-zA-Z0-9_-]{3,80}$/.test(rawRoom) || !text) return;

          const entry: ServerChatMsg = {
            id: safeId,
            roomId: rawRoom,
            senderRole,
            senderName,
            text,
            timestamp: Date.now(),
          };
          const list = chatRooms.get(rawRoom) || [];
          if (!list.some((m) => m.id === entry.id)) {
            list.push(entry);
            if (list.length > 80) list.splice(0, list.length - 80);
            chatRooms.set(rawRoom, list);

            emitToRoomAndAdmins(rawRoom, {
              type: 'chat:message',
              payload: { message: entry },
              timestamp: Date.now(),
            });
            emitThreadsToAdmins();
          }
          return;
        }

        if (allowedClientBroadcasts.has(msg.type)) {
          if (msg.type === 'shop:updated') {
            invalidateShopInfoCache();
          }
          broadcast({
            type: msg.type,
            payload: msg.payload,
            timestamp: Date.now(),
          });
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcast({
        type: 'presence',
        payload: { activeClients: clients.size },
        timestamp: Date.now(),
      });
    });
  });

  return {
    broadcast,
    getActiveClientCount: () => clients.size,
  };
}
