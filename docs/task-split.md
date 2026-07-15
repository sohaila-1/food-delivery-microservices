# Répartition des tâches (groupe de 2)

Charge estimée totale : ~30h (15h/étudiant). Découpage par **domaine métier** (chacun porte un
bout de bout en bout : conception + doc + code + diagrammes) plutôt que par type de livrable,
pour que chacun maîtrise vraiment son morceau à l'oral.

Un tronc commun est fait à deux. Le reste est réparti en **Lot A** et **Lot B**.

## Tronc commun (à faire ensemble, ~3h)

- [ ] Lecture du sujet, identification des Bounded Contexts (fait dans [architecture.md](architecture.md))
- [ ] Choix des patterns transverses : communication sync/async, SAGA (orchestration), résilience,
      API Gateway (déjà proposés dans `architecture.md` — à valider/adapter ensemble)
- [ ] Diagramme de contexte système (niveau 1) — [diagrams/context-diagram.mmd](diagrams/context-diagram.mmd)
- [ ] Relecture croisée finale de la documentation avant rendu
- [ ] Slides de présentation (structure commune, chacun présente son lot)

## Lot A — Parcours transactionnel : Commande, Paiement, Gateway

**Responsable suggéré : Membre A**

Bounded contexts : **Commande**, **Paiement**, **Gateway**.

- [ ] Modèle de données `order-service` (panier, commande, états)
- [ ] Modèle de données `payment-service` (paiement, remboursement)
- [ ] Contrats OpenAPI : `docs/api/order-service.yaml`, `docs/api/payment-service.yaml`
- [ ] Implémentation prototype : `services/order-service`, `services/payment-service`, `services/api-gateway`
- [ ] **SAGA (orchestration)** : `order-service` comme orchestrateur du processus "passage de commande"
      (Commande → Paiement → Acceptation restaurant → Assignation livreur), avec compensations
- [ ] **Pattern de résilience** : Circuit Breaker + Retry sur l'appel `order-service` → `payment-service`
- [ ] Diagrammes de séquence : SAGA + Circuit Breaker (`diagrams/saga-order-sequence.mmd`,
      `diagrams/circuit-breaker-sequence.mmd`)
- [ ] ADRs : `0002-communication-inter-services.md`, `0003-saga-orchestration.md`,
      `0005-resilience-circuit-breaker.md`
- [ ] Section documentation associée dans `architecture.md` (services Commande/Paiement/Gateway)
- [ ] Slides : partie SAGA + résilience + démo API Gateway

## Lot B — Offre & Exécution : Restaurant, Livraison, Notifications

**Responsable suggéré : Membre B**

Bounded contexts : **Restaurant** (+ Catalogue/Recherche), **Livraison** (+ Livreur), **Notification**,
et rapidement **Client**/**Évaluation** (services plus légers, mockés a minima).

- [ ] Modèle de données `restaurant-service` (restaurants, menus, horaires, acceptation commande)
- [ ] Modèle de données `delivery-service` (livreurs, disponibilités, assignation, position simulée)
- [ ] Contrat OpenAPI : `docs/api/restaurant-service.yaml`
- [ ] Implémentation prototype : `services/restaurant-service`, `services/delivery-service`,
      `services/notification-service`
- [ ] **Communication asynchrone via événements** (RabbitMQ) : publication d'événements de
      commande/livraison, consommation par `notification-service`
- [ ] Configuration du broker dans `docker-compose.yml` (RabbitMQ) + vérification que
      l'infra démarre correctement (`docker compose up`)
- [ ] Diagramme de conteneurs (niveau 2) — [diagrams/container-diagram.mmd](diagrams/container-diagram.mmd)
- [ ] ADR : `0001-decoupage-microservices.md`, `0004-api-gateway.md` (rôle du gateway côté
      agrégation catalogue/recherche)
- [ ] Section documentation associée dans `architecture.md` (services Restaurant/Livraison/
      Notification/Client/Évaluation)
- [ ] Slides : partie messagerie événementielle + démo notifications + diagramme conteneurs

## Points d'intégration à synchroniser

Ces points touchent le travail des deux : à caler ensemble tôt pour éviter les blocages de dernière
minute.

| Sujet | A doit fournir à B | B doit fournir à A |
|---|---|---|
| Événements de commande | Format de l'événement `order.created`, `order.paid` publié par `order-service` | Format de l'événement `order.accepted` publié par `restaurant-service`, `delivery.assigned` par `delivery-service` |
| API Gateway | Routes exposées côté Commande/Paiement | Routes exposées côté Restaurant/Livraison |
| docker-compose.yml | Service `order-service`, `payment-service`, `api-gateway` | Service `restaurant-service`, `delivery-service`, `notification-service`, `rabbitmq` |

## Suggestion de planning (si ~2 semaines avant rendu)

1. **Semaine 1** : tronc commun + conception détaillée de chaque lot en parallèle + contrats API
   (à échanger entre A et B avant de coder)
2. **Semaine 2** : implémentation du prototype, intégration via `docker-compose up`, diagrammes de
   séquence finalisés, rédaction ADRs, montage des slides, répétition orale (15 min max)
