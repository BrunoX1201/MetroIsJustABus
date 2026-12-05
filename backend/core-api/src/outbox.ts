import { connect } from 'amqplib';
import { pool } from './network.js';

let busy = false;
export async function publishOutboxOnce() {
  if (busy) return 0;
  busy = true;
  try {
    const url = process.env.RABBITMQ_URL;
    if (!url) throw new Error('RABBITMQ_URL is required');
    const pending = await pool.query('SELECT id,event_type,payload FROM outbox_events WHERE published_at IS NULL ORDER BY occurred_at LIMIT 50');
    if (!pending.rows.length) return 0;
    const model = await connect(url, { timeout: 3000 });
    try {
      const channel = await model.createConfirmChannel();
      await channel.assertExchange('metro.events', 'topic', { durable: true });
      await channel.assertExchange('metro.dead', 'fanout', { durable: true });
      await channel.assertQueue('metro.notifications', { durable: true, deadLetterExchange: 'metro.dead' });
      await channel.bindQueue('metro.notifications', 'metro.events', 'disruption.*');
      await channel.bindQueue('metro.notifications', 'metro.events', 'network.*');
      for (const event of pending.rows) {
        channel.publish('metro.events', event.event_type, Buffer.from(JSON.stringify(event.payload)), { persistent: true, messageId: event.id, contentType: 'application/json' });
        await channel.waitForConfirms();
        await pool.query('UPDATE outbox_events SET published_at=now() WHERE id=$1 AND published_at IS NULL', [event.id]);
      }
      await channel.close();
      return pending.rows.length;
    } finally { await model.close(); }
  } finally { busy = false; }
}

export function startOutboxRelay() {
  const timer = setInterval(() => { void publishOutboxOnce().catch((error: unknown) => console.error('outbox relay unavailable', error instanceof Error ? error.message : 'unknown')); }, 2000);
  timer.unref();
  return () => clearInterval(timer);
}
