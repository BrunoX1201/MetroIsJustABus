import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { v7 as uuidv7 } from 'uuid';
import {
  buildAcceptedResult, CLIENT_T0, skip, startValidationServiceHarness,
  TRACE_ID_PATTERN, TRIP_1, VALIDATOR, type ValidationServiceHarness,
} from '../support/validations.js';

/** OBS-05 AC-03/08: trace from public staff validation to the authenticated Core boundary. */
let h: ValidationServiceHarness;
before(async () => { if (!skip) h = await startValidationServiceHarness('obs05valtrace'); });
after(async () => { if (h) await h.close(); });

test('OBS-05: public trace replaces spoofed ID and matches the Core call, attempt and business log', { skip }, async () => {
  const ticketId = uuidv7();
  const operationKey = 'obs05-validation-trace-001';
  const clientSuppliedTrace = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const logs: string[] = [];
  const original = console.log;
  console.log = (...values: unknown[]) => { logs.push(values.join(' ')); };
  try {
    const response = await h.callPublic({
      key: operationKey,
      traceId: clientSuppliedTrace,
      body: { ticketId, tripId: TRIP_1, validatorId: VALIDATOR, clientTime: CLIENT_T0 },
    });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    const effective = response.headers.get('x-trace-id') ?? '';
    assert.match(effective, TRACE_ID_PATTERN);
    assert.notEqual(effective, clientSuppliedTrace, 'untrusted client trace must not be adopted');
    assert.equal(h.core.calls.length, 1, 'single synchronous Core request');
    assert.equal(h.core.calls[0]?.headers['x-trace-id'], effective,
      'authenticated Core boundary must receive the effective public trace');
    assert.equal(h.core.calls[0]?.headers.authorization, 'Bearer ' + h.serviceToken);

    const attempt = await h.getAttempt(operationKey);
    assert.ok(attempt);
    assert.equal(attempt.last_trace_id, effective, 'DB technical attempt must carry the same trace');

    const records = logs.flatMap((line): Record<string, unknown>[] => {
      try { return [JSON.parse(line) as Record<string, unknown>]; } catch { return []; }
    });
    const domainLog = records.find((item) =>
      item.service === 'validation-service' && item.msg === 'Ticket validation completed'
      && item.traceId === effective && item.operationId === operationKey);
    assert.ok(domainLog, 'missing correlated JSON domain log');
    assert.equal(domainLog.outcome, 'accepted');
    assert.doesNotMatch(JSON.stringify(records), /aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa|Bearer /,
      'no spoofed correlation ID or bearer secret in JSON logs');
  } finally {
    console.log = original;
  }
});
