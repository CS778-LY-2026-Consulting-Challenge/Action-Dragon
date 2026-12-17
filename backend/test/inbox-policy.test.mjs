import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventFor, otherParty, notify } from '../src/modules/notifications/events.ts';

const trade = { ownerId: 'owner', requesterId: 'buyer' };

test('notifications go to the other participant', () => {
  assert.equal(otherParty(trade, 'buyer'), 'owner');
  assert.equal(otherParty(trade, 'owner'), 'buyer');
  assert.throws(() => otherParty(trade, 'stranger'));
});

test('reviews, venue changes, first confirmation and retries are silent', () => {
  for (const state of ['PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'COMPLETED'])
    assert.equal(eventFor(state, state), null);
});

test('all allowed shared transitions have the expected event', () => {
  assert.equal(eventFor(null, 'PENDING'), 'TRADE_REQUESTED');
  for (const state of ['ACCEPTED', 'DECLINED', 'CANCELLED'])
    assert.equal(eventFor('PENDING', state), 'TRADE_' + state);
  for (const state of ['COMPLETED', 'CANCELLED'])
    assert.equal(eventFor('ACCEPTED', state), 'TRADE_' + state);
  assert.throws(() => eventFor('PENDING', 'COMPLETED'));
});

test('the event writer uses a stable key and the caller transaction', async () => {
  const writes = [];
  const tx = { $executeRaw: async (sql, ...params) => writes.push([sql.join('?'), params]) };
  for (const id of ['a', 'a', 'b'])
    await notify(tx, trade, 't', 'buyer', { type: 'MESSAGE_RECEIVED', messageId: id });
  await notify(tx, trade, 't', 'owner', { type: 'TRADE_COMPLETED' });
  assert.deepEqual(writes[0], writes[1]);
  assert.deepEqual(writes[0][1], ['owner', 'buyer', 't', 'a', 'MESSAGE_RECEIVED', 'message/a']);
  assert.equal(writes[2][1].at(-1), 'message/b');
  assert.deepEqual(writes[3][1], [
    'buyer',
    'owner',
    't',
    null,
    'TRADE_COMPLETED',
    'trade/t/TRADE_COMPLETED',
  ]);
  assert.match(writes[3][0], /ON CONFLICT \(recipient_id, event_key\) DO NOTHING/);
});

test('a notification database failure propagates to the caller', async () => {
  const tx = {
    $executeRaw: async () => {
      throw new Error('rollback');
    },
  };
  await assert.rejects(notify(tx, trade, 't', 'buyer', { type: 'TRADE_REQUESTED' }), /rollback/);
});
