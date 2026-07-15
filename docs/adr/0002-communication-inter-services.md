# ADR-0002 — Communication inter-services

## Statut
Accepté

## Contexte
Il faut choisir, pour chaque type d'interaction entre services, un mode (synchrone/asynchrone) et
un protocole (REST, gRPC, événements).

## Décision
- **REST synchrone** pour toute requête initiée par un client front nécessitant une réponse
  immédiate (consultation catalogue, création de commande, appel `order-service` →
  `payment-service`).
- **Événements asynchrones via RabbitMQ** (exchange de type *topic*) pour la diffusion des
  changements d'état métier consommés par plusieurs services indépendants (notifications, SAGA,
  mise à jour de vues de lecture).
- **Pas de gRPC** dans ce projet : la taille de l'équipe et le volume d'appels ne justifient pas la
  complexité additionnelle (génération de stubs, etc.) par rapport à REST ; gRPC serait pertinent
  pour de la communication interne à très fort volume/latence critique.

## Justification
- REST reste le standard le plus simple à documenter (OpenAPI) et à mocker pour un prototype.
- RabbitMQ est choisi plutôt que Kafka pour le broker (cf. techno suggérée) : plus simple à opérer
  pour un projet court, suffisant pour le volume et les garanties (at-least-once) attendues ici.
  Kafka serait envisagé en extension bonus si un vrai besoin de replay/partitionnement apparaissait.

## Conséquences
- Un service qui doit réagir à un événement métier doit implémenter un consommateur RabbitMQ
  (queue liée à l'exchange topic par routing key, ex: `order.*`, `delivery.*`).
- Le flux de passage de commande mélange volontairement synchrone (déclenchement, paiement) et
  asynchrone (acceptation restaurant, assignation livreur) — documenté explicitement dans
  `architecture.md` §4 pour éviter toute ambiguïté lors de la soutenance.
