import amqp, { type Channel, type ChannelModel } from 'amqplib';

export const EVENTS_EXCHANGE = 'metro.events';
export const DEAD_LETTER_EXCHANGE = 'metro.dlx';

// STUB (TASK-DIS-04, red phase).
export async function connect(url: string): Promise<ChannelModel> {
  return amqp.connect(url);
}
export async function assertTopology(channel: Channel): Promise<void> {
  void channel;
}
export async function assertConsumerQueue(channel: Channel, options: { queue: string; bindingKeys: string[] }): Promise<void> {
  await channel.assertQueue(options.queue, { durable: true });
  await channel.assertQueue(`${options.queue}.dlq`, { durable: true });
}
