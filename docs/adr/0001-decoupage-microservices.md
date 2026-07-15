# ADR-0001 — Découpage en microservices

## Statut
Accepté

## Contexte
Le sujet exige d'identifier des Bounded Contexts (DDD) et de proposer un découpage en
microservices justifié par la cohésion/couplage, plutôt qu'un découpage arbitraire ou technique.

## Décision
On découpe selon 8 Bounded Contexts métier (Client, Restaurant, Catalogue/Recherche, Commande,
Paiement, Livreur, Livraison, Évaluation) + 1 contexte technique transverse (Notification).

Pour le **prototype**, on regroupe pragmatiquement :
- Restaurant + Catalogue/Recherche → un seul service `restaurant-service`
- Livreur + Livraison → un seul service `delivery-service`

## Justification
- **Paiement** est isolé de **Commande** : dépendance à un prestataire externe, exigences de
  sécurité/conformité différentes, cycle de déploiement propre (ex: rotation de clés API).
- **Restaurant** et **Catalogue/Recherche** ont une forte cohésion en pratique (même données
  sources : menus, restaurants) ; les séparer en cible réelle se justifierait par des besoins de
  scalabilité en lecture différents (recherche = beaucoup de lecture, cache), mais pour le
  prototype le bénéfice ne compense pas la complexité additionnelle.
- **Livreur** et **Livraison** : même raisonnement pragmatique — regroupés dans le prototype,
  séparables en cible si l'algorithme de matching devient complexe et doit scaler
  indépendamment du CRUD de profils livreurs.
- **Notification** reste séparé car c'est un consommateur pur d'événements, sans état métier
  propre, réutilisable par tous les autres contextes.

## Conséquences
- 6 services dans le prototype au lieu de 9 en cible théorique — réduit la charge d'implémentation
  tout en gardant la démonstration des patterns clés (SAGA, résilience, événements).
- La documentation (`architecture.md`) présente les 9 bounded contexts pour montrer la
  compréhension du découpage complet, même si le code n'implémente que 6 services.
