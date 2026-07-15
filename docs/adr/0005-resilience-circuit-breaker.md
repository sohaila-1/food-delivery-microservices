# ADR-0005 — Résilience : Circuit Breaker sur l'appel Paiement

## Statut
Accepté

## Contexte
`payment-service` représente une dépendance externe potentiellement instable (dans la réalité, un
prestataire tiers). Un appel synchrone bloquant sans protection ferait échouer/ralentir toute la
SAGA de commande en cascade si le paiement est lent ou en panne.

## Décision
Ajout d'un **Circuit Breaker** (avec **Timeout** et **Retry** en amont) autour de l'appel
`order-service` → `payment-service` :
- Timeout : 2s par tentative
- Retry : 2 tentatives max, avec léger backoff
- Circuit Breaker : s'ouvre après un seuil d'échecs sur fenêtre glissante ; état *half-open*
  pour tester le rétablissement ; **fallback** = mise en statut `EN_ATTENTE_PAIEMENT` + notification
  client plutôt qu'un échec brutal

## Alternatives considérées
- **Bulkhead** (isolation de pool de ressources) : pertinent en complément mais hors scope pour un
  seul appel externe critique dans ce prototype.
- **Aucune protection** : rejetée, car un `payment-service` lent bloquerait indéfiniment la SAGA et
  dégraderait l'expérience de tous les clients en attente de paiement (effet cascade).

## Justification
Le Circuit Breaker est le pattern le plus démonstratif pour un point de défaillance externe
identifié clairement (paiement), et se prête bien à une démonstration simple dans le prototype
(on peut simuler une panne de `payment-service` et observer l'ouverture du circuit).

## Conséquences
- `order-service` doit gérer explicitement l'état `EN_ATTENTE_PAIEMENT` dans sa machine à états
- Nécessite une librairie de circuit breaker côté implémentation (ex: `opossum` pour Node.js)
- Diagramme de séquence dédié : [diagrams/circuit-breaker-sequence.mmd](../diagrams/circuit-breaker-sequence.mmd)
