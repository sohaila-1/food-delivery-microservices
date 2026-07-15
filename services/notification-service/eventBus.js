const amqp = require('amqplib');

const EXCHANGE = 'food_delivery_events';
const URL = process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672';

let channelPromise = null;

async function getChannel() {
  if (!channelPromise) {
    channelPromise = (async () => {
      const conn = await amqp.connect(URL);
      const channel = await conn.createChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: false });
      return channel;
    })();
  }
  return channelPromise;
}

async function subscribe(pattern, handler) {
  const channel = await getChannel();
  const { queue } = await channel.assertQueue('', { exclusive: true });
  await channel.bindQueue(queue, EXCHANGE, pattern);
  channel.consume(queue, (msg) => {
    if (!msg) return;
    const payload = JSON.parse(msg.content.toString());
    handler(payload, msg.fields.routingKey);
    channel.ack(msg);
  });
}

module.exports = { subscribe };
