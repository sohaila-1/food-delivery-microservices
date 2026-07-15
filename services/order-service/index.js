const express = require('express');
const cors = require('cors');
const axios = require('axios');
const CircuitBreaker = require('opossum');
const { randomUUID } = require('crypto');
const { publish, subscribe } = require('./eventBus');

const PORT = process.env.PORT || 4001;
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://payment-service:4002';

const app = express();
app.use(cors());
app.use(express.json());

// --- Store en mémoire (mock, pas de vraie BDD) ---
const orders = new Map();

// --- Circuit Breaker autour de l'appel à payment-service (ADR-0005) ---
async function chargePayment({ orderId, amount }) {
  const { data } = await axios.post(`${PAYMENT_SERVICE_URL}/payments`, { orderId, amount }, { timeout: 2000 });
  return data;
}

async function refundPayment(paymentId) {
  const { data } = await axios.post(`${PAYMENT_SERVICE_URL}/payments/${paymentId}/refund`, {}, { timeout: 2000 });
  return data;
}

const breaker = new CircuitBreaker(chargePayment, {
  timeout: 2000, // ADR-0005: timeout
  errorThresholdPercentage: 50,
  resetTimeout: 10000, // fenêtre avant de repasser en half-open
  rollingCountTimeout: 10000,
});

breaker.fallback(() => ({ status: 'FALLBACK', reason: 'circuit_open_or_failed' }));

breaker.on('open', () => console.log('[circuit-breaker] OPEN — payment-service indisponible'));
breaker.on('halfOpen', () => console.log('[circuit-breaker] HALF_OPEN — test de rétablissement'));
breaker.on('close', () => console.log('[circuit-breaker] CLOSED — payment-service rétabli'));

function computeTotalPrice(items) {
  const DELIVERY_FEE = 2.5;
  const itemsTotal = items.reduce((sum, i) => sum + (i.quantity || 1) * 8, 0); // prix mocké par item
  return itemsTotal + DELIVERY_FEE;
}

// --- REST API ---
app.post('/orders', async (req, res) => {
  const { customerId, restaurantId, items, deliveryAddress } = req.body;
  if (!customerId || !restaurantId || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'customerId, restaurantId et items sont requis' });
  }

  const order = {
    id: randomUUID(),
    customerId,
    restaurantId,
    items,
    deliveryAddress,
    totalPrice: computeTotalPrice(items),
    status: 'RECUE',
    sagaState: 'AWAITING_PAYMENT',
    createdAt: new Date().toISOString(),
  };
  orders.set(order.id, order);
  await publish('order.created', order);

  // Étape SAGA 2 : appel paiement via circuit breaker
  const paymentResult = await breaker.fire({ orderId: order.id, amount: order.totalPrice });

  if (paymentResult.status === 'COMPLETED') {
    order.paymentId = paymentResult.id;
    order.status = 'PAYEE';
    order.sagaState = 'AWAITING_RESTAURANT_ACCEPTANCE';
    await publish('order.paid', order);
  } else {
    order.status = 'EN_ATTENTE_PAIEMENT';
    order.sagaState = 'PAYMENT_FAILED_OR_CIRCUIT_OPEN';
  }

  res.status(201).json(order);
});

app.get('/orders', (req, res) => {
  const { customerId } = req.query;
  const all = [...orders.values()];
  res.json(customerId ? all.filter((o) => o.customerId === customerId) : all);
});

app.get('/orders/:id', (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Commande introuvable' });
  res.json(order);
});

app.post('/orders/:id/cancel', async (req, res) => {
  const order = orders.get(req.params.id);
  if (!order) return res.status(404).json({ error: 'Commande introuvable' });
  if (['LIVREE', 'ANNULEE'].includes(order.status)) {
    return res.status(409).json({ error: `Commande non annulable dans l'état ${order.status}` });
  }
  order.status = 'ANNULEE';
  order.sagaState = 'CANCELLED';
  await publish('order.cancelled', order);
  res.json(order);
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// --- Consommation des événements (suite de la SAGA) ---
async function main() {
  await subscribe('order.accepted', (evt) => {
    const order = orders.get(evt.id);
    if (!order) return;
    order.status = 'EN_PREPARATION';
    order.sagaState = 'AWAITING_DELIVERY_ASSIGNMENT';
  });

  await subscribe('order.rejected', async (evt) => {
    const order = orders.get(evt.id);
    if (!order) return;
    // Compensation : remboursement car le restaurant a refusé après paiement
    console.log(`[saga:compensation] Remboursement de la commande ${order.id} (refus restaurant)`);
    if (order.paymentId) {
      try {
        await refundPayment(order.paymentId);
      } catch (err) {
        console.error(`[saga:compensation] Échec du remboursement pour ${order.id}`, err.message);
      }
    }
    order.status = 'ANNULEE';
    order.sagaState = 'COMPENSATED_REFUNDED';
    await publish('order.cancelled', order);
  });

  await subscribe('delivery.assigned', (evt) => {
    const order = orders.get(evt.orderId);
    if (!order) return;
    order.status = 'EN_LIVRAISON';
    order.sagaState = 'AWAITING_DELIVERY_COMPLETION';
  });

  await subscribe('delivery.completed', (evt) => {
    const order = orders.get(evt.orderId);
    if (!order) return;
    order.status = 'LIVREE';
    order.sagaState = 'DONE';
  });

  app.listen(PORT, () => console.log(`order-service listening on ${PORT}`));
}

main().catch((err) => {
  console.error('order-service failed to start', err);
  process.exit(1);
});
