const express = require('express');
const cors = require('cors');
const { randomUUID } = require('crypto');
const { publish, subscribe } = require('./eventBus');

const PORT = process.env.PORT || 4003;
const AUTO_ACCEPT_RATE = Number(process.env.RESTAURANT_AUTO_ACCEPT_RATE || 0.9);

const app = express();
app.use(cors());
app.use(express.json());

// --- Données mockées (seed) ---
const restaurants = new Map();
const menuItems = new Map();
const pendingOrders = new Map(); // orderId -> order snapshot (pour accept/reject manuel)

function seed() {
  const r1 = { id: 'rest-1', name: 'Pizza Bella', cuisineType: 'Italienne', location: 'Paris 11e', openingHours: ['11:00-14:30', '18:30-22:30'] };
  const r2 = { id: 'rest-2', name: 'Sushi Zen', cuisineType: 'Japonaise', location: 'Paris 3e', openingHours: ['11:30-22:00'] };
  restaurants.set(r1.id, r1);
  restaurants.set(r2.id, r2);
  menuItems.set(r1.id, [
    { id: 'item-1', restaurantId: r1.id, name: 'Margherita', description: 'Tomate, mozzarella, basilic', price: 9.5, options: ['extra fromage'] },
    { id: 'item-2', restaurantId: r1.id, name: 'Regina', description: 'Jambon, champignons', price: 11, options: [] },
  ]);
  menuItems.set(r2.id, [
    { id: 'item-3', restaurantId: r2.id, name: 'Saumon avocat', description: '8 pièces', price: 12, options: [] },
  ]);
}
seed();

// --- REST API ---
app.get('/restaurants', (req, res) => {
  const { location, cuisineType } = req.query;
  let list = [...restaurants.values()];
  if (location) list = list.filter((r) => r.location.toLowerCase().includes(String(location).toLowerCase()));
  if (cuisineType) list = list.filter((r) => r.cuisineType.toLowerCase() === String(cuisineType).toLowerCase());
  res.json(list);
});

app.post('/restaurants', (req, res) => {
  const restaurant = { id: randomUUID(), openingHours: [], ...req.body };
  restaurants.set(restaurant.id, restaurant);
  res.status(201).json(restaurant);
});

app.get('/restaurants/:id/menu', (req, res) => {
  res.json(menuItems.get(req.params.id) || []);
});

async function acceptOrder(order) {
  console.log(`[restaurant-service] Commande ${order.id} acceptée par ${order.restaurantId}`);
  await publish('order.accepted', order);
  // Simule le temps de préparation puis marque la commande prête pour livraison
  setTimeout(async () => {
    await publish('order.ready_for_delivery', order);
  }, 2000);
}

async function rejectOrder(order) {
  console.log(`[restaurant-service] Commande ${order.id} refusée par ${order.restaurantId}`);
  await publish('order.rejected', order);
}

app.post('/restaurants/:restaurantId/orders/:orderId/accept', async (req, res) => {
  const order = pendingOrders.get(req.params.orderId);
  if (!order) return res.status(404).json({ error: 'Commande introuvable ou déjà traitée' });
  pendingOrders.delete(order.id);
  await acceptOrder(order);
  res.json({ status: 'accepted' });
});

app.post('/restaurants/:restaurantId/orders/:orderId/reject', async (req, res) => {
  const order = pendingOrders.get(req.params.orderId);
  if (!order) return res.status(404).json({ error: 'Commande introuvable ou déjà traitée' });
  pendingOrders.delete(order.id);
  await rejectOrder(order);
  res.json({ status: 'rejected' });
});

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// --- Consommation des événements ---
async function main() {
  await subscribe('order.paid', (order) => {
    pendingOrders.set(order.id, order);
    // Simulation de la décision du restaurant (dans un vrai produit : action manuelle via back-office)
    setTimeout(() => {
      if (!pendingOrders.has(order.id)) return; // déjà traité manuellement entre temps
      pendingOrders.delete(order.id);
      if (Math.random() < AUTO_ACCEPT_RATE) {
        acceptOrder(order);
      } else {
        rejectOrder(order);
      }
    }, 1500);
  });

  app.listen(PORT, () => console.log(`restaurant-service listening on ${PORT}`));
}

main().catch((err) => {
  console.error('restaurant-service failed to start', err);
  process.exit(1);
});
