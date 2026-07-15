# Plateforme de Livraison de Repas — Architecture Microservices

Projet universitaire : conception et prototype d'une architecture microservices pour une
plateforme de livraison de repas (type Uber Eats / Deliveroo).

> L'accent est mis sur la **conception architecturale** (bounded contexts, communication
> inter-services, SAGA, résilience, API Gateway). Le prototype démontre la structure et les
> interactions avec des APIs mockées — il ne s'agit pas d'un produit complet.

## Structure du dépôt

```
.
├── docs/
│   ├── architecture.md        # Documentation d'architecture complète
│   ├── task-split.md          # Répartition des tâches entre les 2 membres
│   ├── adr/                   # Architecture Decision Records
│   ├── diagrams/              # Diagrammes Mermaid (contexte, conteneurs, séquences)
│   └── api/                   # Contrats OpenAPI des services clés
├── services/
│   ├── api-gateway/           # BFF / point d'entrée unique
│   ├── order-service/         # Commandes + orchestration SAGA
│   ├── payment-service/       # Paiement mocké + remboursement
│   ├── restaurant-service/    # Restaurants, menus, acceptation commande
│   ├── delivery-service/      # Livreurs, assignation, tracking simulé
│   └── notification-service/  # Notifications (email/push/SMS simulés) via événements
└── docker-compose.yml
```

## Démarrer le prototype

```bash
docker compose up --build
```

- API Gateway : http://localhost:8081
- RabbitMQ management UI : http://localhost:15672 (guest/guest)

## Documentation

Commencez par [docs/architecture.md](docs/architecture.md) puis [docs/task-split.md](docs/task-split.md)
pour la répartition du travail entre les deux membres du groupe.
