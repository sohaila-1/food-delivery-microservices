const express = require('express');
const cors = require('cors');
const { randomUUID } = require('crypto');

const PORT = process.env.PORT || 4002;
// Taux d'échec simulé pour démontrer le Circuit Breaker côté order-service (ADR-0005)
const FAIL_RATE = Number(process.env.PAYMENT_FAIL_RATE || 0.2);

const app = express();
app.use(cors());
app.use(express.json());

const payments = new Map();

app.post('/payments', (req, res) => {
  const { orderId, amount } = req.body;
  if (!orderId || typeof amount !== 'number') {
    return res.status(400).json({ error: 'orderId et amount sont requis' });
  }

  // Simulation d'instabilité du prestataire de paiement externe
  if (Math.random() < FAIL_RATE) {
    return res.status(402).json({ error: 'Paiement refusé (simulation)' });
  }

  const payment = {
    id: randomUUID(),
    orderId,
    amount,
    status: 'COMPLETED',
    refunds: [],
  };
  payments.set(payment.id, payment);
  res.status(201).json(payment);
});

app.post('/payments/:id/refund', (req, res) => {
  const payment = payments.get(req.params.id);
  if (!payment) return res.status(404).json({ error: 'Paiement introuvable' });

  const amount = req.body?.amount ?? payment.amount;
  payment.refunds.push({ amount, date: new Date().toISOString() });
  const totalRefunded = payment.refunds.reduce((sum, r) => sum + r.amount, 0);
  payment.status = totalRefunded >= payment.amount ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

  res.json(payment);
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.listen(PORT, () => console.log(`payment-service listening on ${PORT} (fail rate: ${FAIL_RATE})`));
