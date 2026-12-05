import { connect } from 'amqplib';
import { eventSchema, processEvent } from './notifications.js';

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function startConsumer() {
  let running = true;
  let current: Awaited<ReturnType<typeof connect>> | undefined;
  void (async () => {
    while (running) {
      try {
        const url = process.env.RABBITMQ_URL;
        if (!url) throw new Error('RABBITMQ_URL is required');
        const model = await connect(url, { timeout: 3000 });
        current = model;
        const channel = await model.createChannel();
        await channel.assertExchange('metro.events', 'topic', { durable: true });
        await channel.assertExchange('metro.dead', 'fanout', { durable: true });
        await channel.assertQueue('metro.notifications.dead', { durable: true });
        await channel.bindQueue('metro.notifications.dead', 'metro.dead', '');
        await channel.assertQueue('metro.notifications', { durable: true, deadLetterExchange: 'metro.dead' });
        await channel.bindQueue('metro.notifications', 'metro.events', 'disruption.*');
        await channel.bindQueue('metro.notifications', 'metro.events', 'network.*');
        await channel.prefetch(10);
        await channel.consume('metro.notifications', (message) => {
          if (!message) return;
          void (async () => {
            const parsed = eventSchema.safeParse(JSON.parse(message.content.toString()));
            if (!parsed.success) { channel.nack(message, false, false); return; }
            try { await processEvent(parsed.data); channel.ack(message); }
            catch (error) { console.error('notification processing unavailable', error instanceof Error ? error.message : 'unknown'); await wait(1000); channel.nack(message, false, true); }
          })().catch((error: unknown) => { console.error('invalid notification event', error instanceof Error ? error.message : 'unknown'); channel.nack(message, false, false); });
        }, { noAck: false });
        await new Promise<void>((resolve) => { model.once('close', resolve); model.once('error', resolve); });
      } catch (error) { if (running) console.error('notification consumer unavailable', error instanceof Error ? error.message : 'unknown'); }
      finally { current = undefined; }
      if (running) await wait(3000);
    }
  })();
  return () => { running = false; void current?.close().catch(() => {}); };
}
