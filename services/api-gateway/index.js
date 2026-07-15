const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { createProxyMiddleware } = require('http-proxy-middleware');

const PORT = process.env.PORT || 8080;

const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://order-service:4001';
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || 'http://payment-service:4002';
const RESTAURANT_SERVICE_URL = process.env.RESTAURANT_SERVICE_URL || 'http://restaurant-service:4003';
const DELIVERY_SERVICE_URL = process.env.DELIVERY_SERVICE_URL || 'http://delivery-service:4004';

const app = express();
app.use(cors());

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// --- Vue agrégée (BFF) : suivi de commande = order + restaurant + delivery ---
// Doit rester avant les proxys génériques pour matcher /v1/orders/:id/summary en priorité.
app.get('/v1/orders/:id/summary', async (req, res) => {
  try {
    const { data: order } = await axios.get(`${ORDER_SERVICE_URL}/orders/${req.params.id}`);
    const [restaurantResult, deliveriesResult] = await Promise.allSettled([
      axios.get(`${RESTAURANT_SERVICE_URL}/restaurants/${order.restaurantId}/menu`),
      axios.get(`${DELIVERY_SERVICE_URL}/deliveries`),
    ]);

    const menu = restaurantResult.status === 'fulfilled' ? restaurantResult.value.data : [];
    const deliveries = deliveriesResult.status === 'fulfilled' ? deliveriesResult.value.data : [];
    const delivery = deliveries.find((d) => d.orderId === order.id) || null;

    res.json({ order, menu, delivery });
  } catch (err) {
    res.status(err.response?.status || 502).json({ error: 'Impossible d\'agréger le résumé de commande' });
  }
});

// --- Routage simple vers chaque microservice ---
const routes = [
  { path: '/v1/orders', target: ORDER_SERVICE_URL, rewrite: { '^/v1/orders': '/orders' } },
  { path: '/v1/payments', target: PAYMENT_SERVICE_URL, rewrite: { '^/v1/payments': '/payments' } },
  { path: '/v1/restaurants', target: RESTAURANT_SERVICE_URL, rewrite: { '^/v1/restaurants': '/restaurants' } },
  { path: '/v1/deliveries', target: DELIVERY_SERVICE_URL, rewrite: { '^/v1/deliveries': '/deliveries' } },
  { path: '/v1/couriers', target: DELIVERY_SERVICE_URL, rewrite: { '^/v1/couriers': '/couriers' } },
];

routes.forEach(({ path, target, rewrite }) => {
  app.use(path, createProxyMiddleware({ target, changeOrigin: true, pathRewrite: rewrite }));
});

app.listen(PORT, () => console.log(`api-gateway listening on ${PORT}`));
