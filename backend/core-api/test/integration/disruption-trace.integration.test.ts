import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { at, D, HOUR, skip, startHarness, type Harness } from '../support/disruptions.js';
import { dep, T1 } from '../support/network.js';
import { createTestAccount } from '../support/accounts.js';

let h: Harness;
before(async () => { if (!skip) h = await startHarness('obs05trace'); });
after(async () => { if (h) await h.close(); });

test('should persist the public request trace as the disruption outbox correlation id', { skip }, async () => {
  const occurrence = dep(T1, D).getTime();
  const response = await h.call('POST', '/v1/disruptions', {
    token: h.st1.token,
    key: 'obs05-trace-key-0001',
    body: {
      type: 'delay',
      tripIds: [T1],
      startsAt: at(occurrence - HOUR),
      endsAt: at(occurrence + HOUR),
      delayMinutes: 10,
      description: 'Ensaio de trace',
    },
  });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const traceId = response.headers.get('X-Trace-Id');
  assert.match(traceId ?? '', /^(?!0{32}$)[a-f0-9]{32}$/);
  const event = (await h.events()).find((item) =>
    item.eventType === 'disruption.registered' && item.payload.disruptionId === response.body.id);
  assert.ok(event, 'The same transaction must persist the disruption event');
  assert.ok('correlationId' in event, 'The event must include the correlation field');
  assert.equal(event.correlationId, traceId,
    'The event must carry the HTTP trace, not a different operation UUID');
});

test('should log a successful ticket purchase with the response trace without personal data (AC-10)', { skip }, async () => {
  const passenger = await createTestAccount(h.db.pool, { role: 'passenger' });
  const result = await h.db.pool.query<{ id: string }>(
    'SELECT id FROM ticket_types WHERE on_sale = true ORDER BY id LIMIT 1',
  );
  const ticketTypeId = result.rows[0]?.id;
  assert.ok(ticketTypeId, 'Test seed must provide a ticket type on sale');
  const logged: string[] = [];
  const original = console.log;
  console.log = (...values: unknown[]) => { logged.push(values.join(' ')); };
  let response: Awaited<ReturnType<Harness['call']>>;
  try {
    response = await h.call('POST', '/v1/ticket-purchases', {
      token: passenger.token,
      key: 'obs05-purchase-trace-0001',
      body: { ticketTypeId },
    });
  } finally {
    console.log = original;
  }
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const traceId = response.headers.get('X-Trace-Id');
  assert.match(traceId ?? '', /^(?!0{32}$)[a-f0-9]{32}$/);
  const logs = logged.flatMap((line): Record<string, unknown>[] => {
    try { return [JSON.parse(line) as Record<string, unknown>]; } catch { return []; }
  });
  const completed = logs.find((line) => line.traceId === traceId
    && line.service === 'core-api' && line.msg === 'Ticket purchase completed');
  assert.ok(completed, 'The business result must be correlated to the HTTP response trace');
  assert.equal(completed.code, 'issued');
  const payload = JSON.stringify(completed);
  assert.ok(!payload.includes(passenger.accountId), 'Do not log passenger identifier');
  assert.ok(!payload.includes(response.body.ticket.id), 'Do not log ticket identifier');
  assert.ok(!payload.includes(passenger.token), 'Do not log bearer tokens');
  assert.ok(!payload.includes('Idempotency-Key'), 'Do not log request headers');
});
