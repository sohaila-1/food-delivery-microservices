const express = require('express');
const { subscribe } = require('./eventBus');

const PORT = process.env.PORT || 4005;

const app = express();
const sentNotifications = [];

// Mapping événement métier -> canal(aux) et destinataire (simulation, cf. sujet §9)
const NOTIFICATION_RULES = {
  'order.created': { channel: 'Email', to: 'client', message: 'Votre commande a bien été reçue.' },
  'order.paid': { channel: 'Push', to: 'restaurant', message: 'Nouvelle commande payée à préparer.' },
  'order.accepted': { channel: 'Push', to: 'client', message: 'Votre commande a été acceptée par le restaurant.' },
  'order.rejected': { channel: 'Email', to: 'client', message: 'Votre commande a été refusée, remboursement en cours.' },
  'delivery.assigned': { channel: 'Push', to: 'client+livreur', message: 'Un livreur a été assigné à votre commande.' },
  'delivery.completed': { channel: 'SMS', to: 'client', message: 'Votre commande a été livrée. Bon appétit !' },
};

function simulateSend(payload, routingKey) {
  const rule = NOTIFICATION_RULES[routingKey];
  if (!rule) return;
  const notification = {
    id: sentNotifications.length + 1,
    routingKey,
    channel: rule.channel,
    to: rule.to,
    message: rule.message,
    payloadRef: payload.id || payload.orderId,
    sentAt: new Date().toISOString(),
  };
  sentNotifications.push(notification);
  console.log(`[notification:${rule.channel}] -> ${rule.to} : "${rule.message}" (ref=${notification.payloadRef})`);
}

app.get('/notifications', (req, res) => res.json(sentNotifications.slice(-50)));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

async function main() {
  await subscribe('#', simulateSend);
  app.listen(PORT, () => console.log(`notification-service listening on ${PORT}`));
}

main().catch((err) => {
  console.error('notification-service failed to start', err);
  process.exit(1);
});
