const express = require('express');
const cors = require('cors');
const { randomUUID } = require('crypto');
const { publish, subscribe } = require('./eventBus');

const PORT = process.env.PORT || 4004;

const app = express();
app.use(cors());
app.use(express.json());

// --- Données mockées ---
const couriers = new Map();
const deliveries = new Map();

function seed() {
  couriers.set('courier-1', { id: 'courier-1', name: 'Alex', isAvailable: true, position: { lat: 48.86, lng: 2.35 } });
  couriers.set('courier-2', { id: 'courier-2', name: 'Sam', isAvailable: true, position: { lat: 48.85, lng: 2.36 } });
}
seed();

function findAvailableCourier() {
  return [...couriers.values()].find((c) => c.isAvailable);
}

// --- REST API ---
app.get('/couriers', (req, res) => res.json([...couriers.values()]));

app.get('/deliveries', (req, res) => res.json([...deliveries.values()]));

app.get('/deliveries/:id/track', (req, res) => {
  const delivery = deliveries.get(req.params.id);
  if (!delivery) return res.status(404).json({ error: 'Livraison introuvable' });
  res.json(delivery);
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// --- Consommation des événements ---
async function main() {
  await subscribe('order.ready_for_delivery', async (order) => {
    const courier = findAvailableCourier();

    if (!courier) {
      console.log(`[delivery-service] Aucun livreur disponible pour la commande ${order.id} — nouvelle tentative dans 3s`);
      setTimeout(() => publish('order.ready_for_delivery', order), 3000);
      return;
    }

    courier.isAvailable = false;
    const delivery = {
      id: randomUUID(),
      orderId: order.id,
      courierId: courier.id,
      status: 'ASSIGNED',
      trackingPoints: [courier.position],
    };
    deliveries.set(delivery.id, delivery);
    await publish('delivery.assigned', delivery);

    // Simulation du trajet puis confirmation de livraison
    setTimeout(async () => {
      delivery.status = 'COMPLETED';
      courier.isAvailable = true;
      await publish('delivery.completed', delivery);
    }, 3000);
  });

  app.listen(PORT, () => console.log(`delivery-service listening on ${PORT}`));
}

main().catch((err) => {
  console.error('delivery-service failed to start', err);
  process.exit(1);
});
