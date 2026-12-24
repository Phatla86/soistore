import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeChatMessages } from './chat';
import type { ChatMessage } from '../types';

test('mergeChatMessages deduplicates WS and Firestore messages sharing the same ID', () => {
  const wsMsg: ChatMessage = {
    id: 'msg-100-abc123',
    roomId: 'cust_u1',
    senderRole: 'customer',
    senderName: 'Khách',
    text: 'Shop ơi tư vấn size',
    timestamp: 1000,
  };
  const fsMsg: ChatMessage = {
    ...wsMsg,
    timestamp: 1050,
  };

  const merged = mergeChatMessages([wsMsg], [fsMsg], 'cust_u1');
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'msg-100-abc123');
  assert.equal(merged[0].timestamp, 1000);
});

test('mergeChatMessages preserves existing messages when WS history arrives empty or partial', () => {
  const olderFs: ChatMessage = {
    id: 'msg-1',
    roomId: 'cust_u1',
    senderRole: 'admin',
    senderName: 'CSKH',
    text: 'Chào bạn',
    timestamp: 500,
  };
  const newerWs: ChatMessage = {
    id: 'msg-2',
    roomId: 'cust_u1',
    senderRole: 'customer',
    senderName: 'Khách',
    text: 'Mình cao 1m7',
    timestamp: 900,
  };

  const merged = mergeChatMessages([olderFs], [newerWs], 'cust_u1');
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((m) => m.id),
    ['msg-1', 'msg-2'],
  );
});
