# ADR-0004 — Rôle de l'API Gateway

## Statut
Accepté

## Contexte
Le sujet exige de définir le rôle d'une API Gateway (ou BFF) dans l'architecture.

## Décision
Une unique API Gateway sert de point d'entrée pour tous les clients front (web/mobile). Elle route
les requêtes vers les microservices appropriés et agrège certaines réponses pour des vues
composites. Dans le prototype, elle est implémentée en Express (reverse proxy simple), sans
solution lourde type Kong.

## Justification
- Un seul point d'entrée simplifie l'intégration côté front (une seule base URL, un seul point de
  gestion CORS/auth) et masque la topologie interne (les services peuvent être renommés/redécoupés
  sans impacter les clients front).
- Kong/Ocelot apporteraient de la valeur en production (rate limiting natif, plugins d'auth) mais
  représentent une complexité d'installation disproportionnée pour un prototype pédagogique de
  15h/étudiant. Un mock simple suffit à démontrer le rôle architectural.

## Conséquences
- La Gateway ne doit contenir **aucune règle métier** (ex: pas de calcul de prix) — uniquement du
  routage et de l'agrégation, pour ne pas devenir un "monolithe déguisé".
- Si le projet évoluait, la Gateway serait le point naturel où ajouter authentification centralisée
  (JWT), rate limiting, et logging/tracing transverse.
