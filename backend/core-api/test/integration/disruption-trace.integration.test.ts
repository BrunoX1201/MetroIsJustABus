import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { at, D, HOUR, skip, startHarness, type Harness } from '../support/disruptions.js';
import { dep, T1 } from '../support/network.js';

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
