# ADR-0003 — SAGA en orchestration pour le passage de commande

## Statut
Accepté

## Contexte
Le passage de commande implique 4 services (Commande, Paiement, Restaurant, Livraison) et doit
rester cohérent sans transaction ACID distribuée. Le sujet impose de choisir entre orchestration
et chorégraphie pour le pattern SAGA.

## Décision
Orchestration centralisée par `order-service`, qui possède un champ `sagaState` sur l'agrégat
`Order` et pilote explicitement chaque étape (appel paiement, attente acceptation restaurant,
attente assignation livreur) ainsi que les compensations en cas d'échec.

## Alternatives considérées
- **Chorégraphie** (chaque service réagit aux événements des autres sans chef d'orchestre) : plus
  découplée, mais avec 4 services et plusieurs chemins de compensation, la logique de workflow se
  retrouve éclatée dans chaque service, ce qui rend le débogage et la présentation du flux plus
  difficiles pour un projet évalué à l'oral. Écartée pour cette raison, mais mentionnée dans la
  doc comme alternative valable à plus grande échelle (moins de couplage vers un orchestrateur).

## Justification du choix
- Un point unique (`order-service`) permet de répondre facilement à "où en est ma commande ?"
- Simplifie la démonstration du pattern à l'oral (un seul flux à dérouler)
- Les compensations (remboursement si restaurant refuse, notification si pas de livreur) sont
  centralisées et donc plus faciles à tester dans le prototype

## Conséquences
- `order-service` devient un point de couplage logique plus fort (il "connaît" le workflow complet)
  — acceptable ici car c'est son rôle métier naturel (bounded context Commande = propriétaire du
  processus de commande).
- Nécessite une bonne définition des événements consommés/publiés (cf. `architecture.md` §3.3) pour
  que l'orchestrateur reste découplé techniquement des autres services (il réagit à leurs
  événements, il ne les appelle pas tous en synchrone).
