# Documentation d'Architecture — Plateforme de Livraison de Repas

## 1. Vue d'ensemble

La plateforme met en relation trois types d'utilisateurs — **clients**, **restaurants** et
**livreurs** — autour du cycle de vie d'une commande : navigation dans le catalogue, création de
panier, paiement, préparation, livraison et évaluation.

L'architecture est découpée en **microservices autonomes**, chacun possédant son propre modèle de
données (pas de base partagée), exposés au travers d'une **API Gateway** unique, et communiquant
entre eux en **synchrone (REST)** pour les requêtes qui exigent une réponse immédiate et en
**asynchrone (événements via broker)** pour les workflows métier découplés dans le temps (SAGA,
notifications).

## 2. Analyse du domaine et Bounded Contexts

En appliquant une approche DDD, on identifie les Bounded Contexts suivants à partir des
exigences fonctionnelles du sujet :

| Bounded Context | Responsabilité | Justification du découpage |
|---|---|---|
| **Client** | Inscription/auth, profil, adresses, historique | Cycle de vie et données propres au client, peu couplé aux autres contextes |
| **Restaurant** | Profil, menus, horaires, acceptation/refus, suivi préparation | Le restaurant gère un cycle de vie métier indépendant (menu, dispo) — forte cohésion interne |
| **Catalogue / Recherche** | Recherche par localisation/cuisine/plat | Besoin de performances de lecture différent (recherche) de la gestion transactionnelle du restaurant → séparé pour permettre une optimisation lecture (index, cache) sans impacter le service Restaurant |
| **Commande** | Panier, passage de commande, calcul prix, état de la commande | Cœur transactionnel, orchestrateur naturel de la SAGA "passage de commande" |
| **Paiement** | Intégration paiement externe, remboursements | Isolé pour raisons de sécurité/conformité (PCI-DSS) et car il dépend d'un système tiers |
| **Livreur** | Profil, disponibilités, acceptation propositions, position | Cycle de vie propre au livreur (disponibilité, localisation) |
| **Livraison** | Assignation livreur↔commande, suivi temps réel, confirmation | Orchestration spécifique matching commande/livreur, distincte du profil livreur lui-même |
| **Évaluation** | Notes restaurant/livreur (et client, optionnel) | Faible couplage, peut évoluer indépendamment (ex : ajout modération) |
| **Notification** | Envoi email/push/SMS simulés | Contexte purement technique transverse, consommateur d'événements de tous les autres contextes |

**Pourquoi séparer Livreur et Livraison, alors qu'Uber Eats les confond parfois ?** Le profil
livreur (disponibilité, statut) change à un rythme différent de la mécanique d'assignation
(matching en quasi temps réel). Séparer permet de faire évoluer/scaler l'algorithme d'assignation
indépendamment de la gestion des profils. Pour un projet de cette taille, on documente ce choix
mais le prototype peut regrouper les deux dans un seul service `delivery-service` par pragmatisme
(cf. [ADR-0001](adr/0001-decoupage-microservices.md)).

## 3. Microservices identifiés

### 3.1 `customer-service` (Client)
- **Responsabilités** : inscription/auth, profil, adresses de livraison, historique de commandes (vue en lecture des commandes passées, alimentée par événements du service Commande)
- **Données** : `Customer { id, name, email, passwordHash, addresses[] }`
- **Exposé via** : REST (`/customers`, `/customers/{id}/addresses`)

### 3.2 `restaurant-service` (Restaurant + Catalogue)
- **Responsabilités** : profil restaurant, menus (plats/prix/options), horaires, acceptation/refus de commande, recherche par localisation/cuisine
- **Données** : `Restaurant { id, name, cuisineType, location, openingHours[] }`, `MenuItem { id, restaurantId, name, price, options[] }`
- **Exposé via** : REST (`/restaurants`, `/restaurants/{id}/menu`, `/restaurants/search`)
- **Événements consommés** : `order.created` (pour proposer acceptation/refus)
- **Événements publiés** : `order.accepted`, `order.rejected`

### 3.3 `order-service` (Commande) — orchestrateur SAGA
- **Responsabilités** : panier, création de commande, calcul du prix total (repas + livraison), suivi d'état (`REÇUE → EN_PRÉPARATION → EN_LIVRAISON → LIVRÉE / ANNULÉE`), **orchestration de la SAGA** de passage de commande
- **Données** : `Order { id, customerId, restaurantId, items[], totalPrice, status, sagaState }`
- **Exposé via** : REST (`/orders`, `/orders/{id}`)
- **Événements publiés** : `order.created`, `order.paid`, `order.cancelled`
- **Événements consommés** : `payment.completed`, `payment.failed`, `order.accepted`, `order.rejected`, `delivery.assigned`

### 3.4 `payment-service` (Paiement)
- **Responsabilités** : appel à un prestataire de paiement externe (mocké), gestion des remboursements partiels/totaux
- **Données** : `Payment { id, orderId, amount, status, refunds[] }`
- **Exposé via** : REST (`/payments`, `/payments/{id}/refund`)
- **Résilience** : appelé par `order-service` derrière un **Circuit Breaker** (cf. §7)

### 3.5 `delivery-service` (Livreur + Livraison)
- **Responsabilités** : profils livreurs, disponibilités, assignation d'un livreur disponible à une commande prête, suivi de position simulé, confirmation de livraison
- **Données** : `Courier { id, name, isAvailable, position }`, `Delivery { id, orderId, courierId, status, trackingPoints[] }`
- **Exposé via** : REST (`/couriers`, `/deliveries`, `/deliveries/{id}/track`)
- **Événements consommés** : `order.ready_for_delivery`
- **Événements publiés** : `delivery.assigned`, `delivery.completed`

### 3.6 `review-service` (Évaluation)
- **Responsabilités** : notation restaurant/livreur par le client après commande
- **Données** : `Review { id, orderId, targetType, targetId, rating, comment }`
- **Exposé via** : REST (`/reviews`)
- **Événements consommés** : `delivery.completed` (ouvre la fenêtre d'évaluation)

### 3.7 `notification-service` (Notification)
- **Responsabilités** : envoi de notifications (email/push/SMS simulés) suite aux événements métier
- **Données** : aucune persistance nécessaire (service réactif, log des envois en mémoire pour la démo)
- **Événements consommés** : `order.created`, `order.accepted`, `delivery.assigned`, `delivery.completed`, ... (tous les événements pertinents, en s'abonnant au(x) topic(s) du broker)

### 3.8 `api-gateway`
- **Rôle** : point d'entrée unique pour les clients front (web/mobile), routage vers les services,
  agrégation légère (BFF) pour les vues composites (ex: détail commande = infos order + restaurant
  + delivery), gestion transverse (auth, rate limiting en théorie — mocké dans le prototype)
- Voir [§8](#8-api-gateway) pour le détail du rôle.

## 4. Communication inter-services

| Scénario | Mode | Protocole | Justification |
|---|---|---|---|
| Client consulte catalogue/menu | Synchrone | REST (via Gateway) | Réponse immédiate nécessaire pour l'UX |
| Client passe une commande | Synchrone (déclenchement) puis asynchrone (suite du workflow) | REST puis événements | Le POST initial doit renvoyer un ID de commande tout de suite ; le reste du parcours (paiement, acceptation, livraison) est découplé dans le temps |
| `order-service` → `payment-service` (débit) | Synchrone | REST (avec Circuit Breaker + Retry) | Le paiement doit être confirmé avant de poursuivre la SAGA — mais protégé car service tiers potentiellement instable |
| Diffusion des changements d'état de commande | Asynchrone | Événements (RabbitMQ, exchange topic) | Plusieurs consommateurs indépendants (Notification, Review, Delivery) doivent réagir sans coupler l'émetteur à leurs disponibilités |
| Notifications (email/push/SMS) | Asynchrone | Événements | Ne doit jamais bloquer/faire échouer le flux métier principal |
| Suivi temps réel de livraison par le client | Synchrone (polling REST) dans le prototype ; SSE/WebSocket envisageable en évolution | REST | Simplicité pour le prototype ; un vrai temps réel utiliserait WebSocket/SSE (hors scope du tronc commun) |

Voir [ADR-0002](adr/0002-communication-inter-services.md) pour le détail des arbitrages.

## 5. Gestion des données

Chaque microservice possède **sa propre base de données** (pattern *Database per Service*) :
pas d'accès direct à la base d'un autre service, uniquement via API ou événements. Le prototype
utilise des stores en mémoire (mockés) pour rester simple, mais la documentation prévoit
PostgreSQL par service en cible réelle.

**Cohérence** : puisqu'il n'y a pas de transaction distribuée classique (2PC) entre bases
indépendantes, la plateforme adopte une **cohérence éventuelle**, rendue explicite et pilotée par
le pattern **SAGA** pour le processus critique de passage de commande (§6), et par la
réplication de données en lecture seule là où c'est utile (ex : `customer-service` maintient une
vue "historique de commandes" alimentée par les événements `order.*`, en *CQRS* léger, sans aller
requêter `order-service` à chaque affichage).

## 6. Transactions distribuées — SAGA "Passage de commande"

**Processus concerné** : de la validation du panier jusqu'à l'assignation d'un livreur.

**Choix : SAGA en orchestration**, pilotée par `order-service`, plutôt qu'une chorégraphie pure.

**Justification** : le processus a une séquence claire et un propriétaire naturel (la commande),
la chorégraphie deviendrait vite difficile à suivre avec 4 services impliqués et des cas de
compensation ; l'orchestration centralise la logique de workflow et simplifie l'observabilité
(un seul endroit où lire l'état d'avancement : `Order.sagaState`).

### Étapes de la SAGA

1. `order-service` crée la commande (statut `REÇUE`) → publie `order.created`
2. `order-service` appelle `payment-service` (via Circuit Breaker) pour débiter le client
   - Succès → statut `PAYÉE`, publie `order.paid`
   - Échec → statut `ANNULÉE`, fin de la SAGA (rien à compenser en amont)
3. `restaurant-service` consomme `order.paid`, décide accepter/refuser
   - Accepté → publie `order.accepted`, `order-service` passe en `EN_PRÉPARATION`
   - Refusé → publie `order.rejected` → **compensation** : `order-service` appelle
     `payment-service` pour un remboursement total, statut `ANNULÉE`
4. Quand le restaurant marque la commande prête, `order-service` publie
   `order.ready_for_delivery`
5. `delivery-service` consomme l'événement, assigne un livreur disponible, publie
   `delivery.assigned` → `order-service` passe en `EN_LIVRAISON`
   - Si aucun livreur disponible après un délai (timeout) → **compensation** : notifier le client,
     éventuellement rembourser si délai dépassé (règle métier simplifiée dans le prototype)
6. À la confirmation de livraison, `delivery-service` publie `delivery.completed` →
   `order-service` passe en `LIVRÉE`, `review-service` ouvre la possibilité d'évaluation

Diagramme de séquence détaillé : [diagrams/saga-order-sequence.mmd](diagrams/saga-order-sequence.mmd).
Justification complète : [ADR-0003](adr/0003-saga-orchestration.md).

## 7. Résilience

**Points de défaillance identifiés** :
- `payment-service` est un point critique dépendant d'un prestataire externe (latence, panne)
- `delivery-service` peut être temporairement indisponible ou sans livreur disponible
- Le broker de messages est un point de défaillance partagé (mitigé par la nature asynchrone : les
  services peuvent retraiter les messages à la reconnexion)

**Pattern implémenté : Circuit Breaker + Retry + Timeout** sur l'appel `order-service` →
`payment-service` :
- **Timeout** : l'appel à `payment-service` échoue si pas de réponse sous 2s
- **Retry** : jusqu'à 2 tentatives avec backoff court en cas d'échec transitoire
- **Circuit Breaker** : si le taux d'échec dépasse un seuil sur une fenêtre glissante, le circuit
  s'ouvre (les appels échouent immédiatement pendant une fenêtre de "cooldown") pour éviter de
  saturer un service tiers déjà en difficulté ; un état *half-open* teste périodiquement le
  rétablissement
- **Fallback** : en cas de circuit ouvert, la commande est mise en statut `EN_ATTENTE_PAIEMENT` et
  le client est notifié, plutôt que de faire échouer immédiatement toute la commande

Voir [diagrams/circuit-breaker-sequence.mmd](diagrams/circuit-breaker-sequence.mmd) et
[ADR-0005](adr/0005-resilience-circuit-breaker.md).

## 8. API Gateway

Rôle assigné à l'`api-gateway` dans cette architecture :
- **Point d'entrée unique** pour les clients front (web/mobile) — masque la topologie interne des
  microservices
- **Routage** des requêtes vers le service approprié
- **Agrégation (BFF)** pour des vues composites (ex : écran de suivi de commande combinant
  `order-service` + `restaurant-service` + `delivery-service`)
- **Préoccupations transverses** (à terme) : authentification/JWT, rate limiting, logging centralisé
- **Ne contient aucune logique métier** — reste un composant d'infrastructure

Dans le prototype, l'API Gateway est un service Express minimal qui fait office de reverse proxy
+ agrégateur simple (pas de Kong/Ocelot, pour rester dans le budget du projet).

## 9. Contrats d'API

Documentés en OpenAPI dans [docs/api/](api/) pour les 3 services clés :
- [order-service.yaml](api/order-service.yaml)
- [payment-service.yaml](api/payment-service.yaml)
- [restaurant-service.yaml](api/restaurant-service.yaml)

**Versionnement** : préfixe d'URL `/v1/...` sur toutes les routes exposées par la Gateway.
**Rétrocompatibilité** : ajout de champs optionnels toléré sans montée de version ; tout
changement cassant (suppression/renommage de champ, changement de type) exige une nouvelle
version majeure (`/v2/...`) coexistant avec `/v1/...` le temps de la migration des clients.

## 10. Infrastructure de déploiement

`docker-compose.yml` à la racine du dépôt lance :
- Les 6 microservices (`api-gateway`, `order-service`, `payment-service`, `restaurant-service`,
  `delivery-service`, `notification-service`)
- `rabbitmq` (broker de messages, protocole AMQP, interface de management sur le port 15672)

Voir [README.md](../README.md) pour la commande de lancement.

## 11. Diagrammes

### Diagramme de contexte (niveau 1)
![Diagramme de contexte](diagrams/context-diagram.png)
Source : [context-diagram.mmd](diagrams/context-diagram.mmd)

### Diagramme de conteneurs (niveau 2)
![Diagramme de conteneurs](diagrams/container-diagram.png)
Source : [container-diagram.mmd](diagrams/container-diagram.mmd)

### Séquence SAGA passage de commande
![Séquence SAGA](diagrams/saga-order-sequence.png)
Source : [saga-order-sequence.mmd](diagrams/saga-order-sequence.mmd)

### Séquence Circuit Breaker
![Séquence Circuit Breaker](diagrams/circuit-breaker-sequence.png)
Source : [circuit-breaker-sequence.mmd](diagrams/circuit-breaker-sequence.mmd)

## 12. Architecture Decision Records

- [ADR-0001 — Découpage en microservices](adr/0001-decoupage-microservices.md)
- [ADR-0002 — Communication inter-services](adr/0002-communication-inter-services.md)
- [ADR-0003 — SAGA en orchestration](adr/0003-saga-orchestration.md)
- [ADR-0004 — Rôle de l'API Gateway](adr/0004-api-gateway.md)
- [ADR-0005 — Résilience : Circuit Breaker](adr/0005-resilience-circuit-breaker.md)

## 13. Répartition du travail

Voir [task-split.md](task-split.md) pour la répartition détaillée entre les deux membres du groupe.
