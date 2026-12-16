# CRM Promotion immobilière — ALCO Immobilière | أملاك

CRM complet pour promoteur immobilier, du premier contact à la remise des clés et au service après-vente :
prospects, accueil en sales center, fiche 360°, scoring, pipeline, réservations sans double vente,
contrats de vente sur plans (VSP), échéanciers, appels de fonds, encaissements, programmes et chantier,
grille de disponibilités, liste d'attente, campagnes et apporteurs, SAV, objectifs, agenda et rapports de direction.

Identité ALCO intégrée (logos, palette, motif d'arc) — et **marque blanche** : logos et informations société
modifiables dans Paramètres, sans toucher au code, pour revendre le CRM à d'autres promoteurs.

**Stack** : Next.js 16 (App Router, Server Actions) · React 19 · Tailwind CSS v4 · PostgreSQL 14+ · Drizzle ORM · ExcelJS · Nodemailer

---

## Mise en service ALCO (données réelles)

`npm run db:alco` (lancé automatiquement à chaque déploiement Vercel, Docker et Codespaces) :
- **première fois** : supprime toutes les données de démonstration, crée les 13 comptes de l'équipe (mot de passe initial `ALCO2027`, changement obligatoire à la première connexion), les résidences Soléane (65 %), Océane (0 %) et Auréane (2 %) à Ouled Fayet, les lots communiqués et les 828 prospects de l'ancien CRM (`src/db/data/alco-prospects.json`) ;
- **ensuite** : ajoute seulement les comptes manquants, sans jamais toucher aux données saisies.

Droits complets (rôle Administrateur) : Riad Birik Chaouch, Amina Amrane, Lyes Lembrouk. Marketing : Racha Rebiai, Salim Said. Commerciaux : Aicha Benadjaoud, Amina Mettai, Ibtissem Belkadi, Malik Menadi, Nour Sirtoual, Said Mentouri, Sihem Harfouche, Zina Smail.

## Tester en ligne (GitHub Codespaces)

1. Sur la page du dépôt GitHub : bouton vert **Code › Codespaces › Create codespace on main**.
2. Patientez 3 à 5 minutes (installation + base de démonstration). Le CRM s'ouvre tout seul dans un nouvel onglet (sinon : onglet **Ports**, ligne 3000, icône 🌐).
3. Connexion : votre e-mail **@alcoimmobiliere.com** et le mot de passe initial **ALCO2027** (nouveau mot de passe personnel demandé à la première connexion).

Le lien de démo est privé (réservé à votre compte GitHub). Pour le montrer à un client : onglet Ports › clic droit sur 3000 › Port visibility › Public. Pensez à arrêter le codespace après la démo.

## Mise en ligne (serveur de l'entreprise)

Installation clé en main sur un serveur Ubuntu avec Docker, HTTPS automatique sur votre nom de domaine,
tâches planifiées et sauvegardes quotidiennes : **[DEPLOIEMENT.md](DEPLOIEMENT.md)**.

```bash
sudo bash deploy/install.sh     # installe, configure (.env aléatoire) et démarre le CRM
sudo bash deploy/status.sh      # état : services, certificat, sauvegardes, disque
```

## Installation (poste de développement)

```bash
npm install
cp .env.example .env        # renseigner DATABASE_URL, AUTH_SECRET, SITE_API_KEY, CRON_SECRET, COMPANY_NAME
npm run db:migrate          # crée / met à jour les tables
npm run db:seed             # compte admin, référentiels, échéancier type, modèles de messages
npm run db:demo             # (facultatif) jeu de démonstration complet
npm run dev                 # http://localhost:3000
```

Production sans Docker : `npm run build && npm start` derrière un proxy HTTPS qui transmet l'en-tête `Host`
(le cookie de session est `secure` en production ; le serveur refuse de démarrer sans `AUTH_SECRET` de 32 caractères minimum).

**Mise à jour depuis la version précédente** : `npm install && npm run db:migrate && npm run db:seed` — les données existantes sont conservées.

Compte administrateur : `admin@crm.local` / `Admin2026!` (modifiable via `ADMIN_EMAIL` / `ADMIN_PASSWORD` avant le seed).
Il n'est créé que si aucun administrateur n'existe ; hors démonstration, son mot de passe est provisoire et doit être changé à la première connexion.

Démonstration (`npm run db:demo`, mot de passe `Demo2026!`) :

| Compte | Rôle |
|---|---|
| karim@demo.dz · sara@demo.dz · yanis@demo.dz | Commerciaux |
| nadia@demo.dz | Hôtesse d'accueil |
| dg@demo.dz | Directeur |
| marketing@demo.dz | Responsable marketing |
| adv@demo.dz | Administration des ventes / recouvrement |
| sav@demo.dz | Service après-vente |

`npm run db:reset-demo` vide la base et recharge la démonstration (refusé en production).

---

## Modules

### Pilotage
- **Tableau de bord** : prospects du jour / du mois / clients (% vs mois dernier), leads à contacter et délai moyen de premier contact, accueil en sales center (attente, prise en charge, affluence par jour / semaine / mois / année, par hôtesse et sales center), répartition du pipeline et temps de cycle, leads par mois, sources, classement des commerciaux, objectifs du mois (commercial). Onglets d'actions : appels à passer, RDV du jour, rappels urgents, leads à contacter, documents manquants, options à échéance, contrats en attente.
- **Direction & rapports** : CA signé, encaissé, reste à encaisser, impayés, taux d'écoulement, stock libre valorisé, prix moyen au m², conversion ; ventes et encaissements par mois ; entonnoir ; sources → ventes ; motifs de perte ; écoulement par programme ; performance par commercial (leads, RDV, ventes, CA, conversion, délai de 1er contact, objectif). Export Excel.
- **Agenda** : RDV, relances, fins d'option, échéances clients, livraisons et phases de chantier ; filtre par collaborateur ; export **.ics** (Google Agenda, Outlook, téléphone).

### Commercial
- **Prospects / Clients** : vues Tableau, Cartes, Pipeline ; recherche, filtres (commercial, résidence, source, étape, campagne, température, priorité, jamais contactés), tri, pagination ; **actions groupées** (réattribution, étape, archivage) ; archives ; import / export Excel ; création avec **dédoublonnage** et **affectation automatique** (par résidence, au moins chargé ou tour de rôle, commerciaux absents exclus).
- **Fiche 360°** : étape (motif obligatoire si perdu), commercial, conversion ; actions rapides (appel, WhatsApp, email, **messages types** personnalisés, mail de bienvenue) ; suggestions ; 11 onglets — Informations (profil, identité pour le contrat, intention, suivi, **consentements loi 18-07**, plusieurs projets confrontés au stock), Timeline, Activités (accueil Arrivée / Prise en charge / Départ, envoi de position), Documents, Tâches, RDV, Réservations & ventes, **Financement** (simulateur de crédit et capacité d'emprunt), SAV, Audit, Score. Menu « Plus » : **proposition commerciale** imprimable, liste d'attente, impression de la fiche, **fusion de doublons**, archivage, **anonymisation**.
- **Pipeline** : 6 KPI, Kanban glisser-déposer, vue tableau avec étape modifiable.
- **Réservations & options** : option bloquante (durée paramétrable, expiration automatique, rappel avant échéance, prolongation), réservation contractuelle, **remise soumise à validation de la direction** au-delà d'un seuil, bon d'option / de réservation imprimable.
- **Ventes & contrats** : dossier de vente (depuis une réservation ou en vente directe) → contrat signé → acte notarié → livré ; échéancier VSP généré automatiquement ; commissions commerciale et apporteur ; livraison avec **réserves transformées en tickets SAV** ; PV de livraison ; **désistement** (lot remis en vente, remboursement signalé, liste d'attente prévenue).
- **Encaissements** : échéances (en retard, exigibles, partielles, à venir, payées), journal par période et par mode de paiement, par résidence ; **reçus numérotés** avec montant en lettres ; imputation automatique sur les tranches les plus anciennes ; annulation tracée (chèque impayé…).

### Produit
- **Programmes** : fiche résidence (permis, dates, avancement, visuel, brochure, sales center) ; **phases de chantier** — déclarer une phase atteinte émet les **appels de fonds** de toutes les ventes concernées, avec lettres imprimables en lot ; gestion des lots (blocs, séries, orientation) ; **révision des prix** en % avec historique.
- **Disponibilités** : grille de vente par bloc et par étage, couleur = statut, valorisation par statut, fiche lot (historique, prix, liste d'attente, réservation directe).
- **Liste d'attente** : prospects dont le besoin n'est pas couvert ; notification automatique dès qu'un lot correspondant se libère.

### Marketing
- **Campagnes** : budget, période, canal, code UTM ; leads, qualifiés, RDV, ventes, CA, coût par lead, coût par vente, ROI.
- **Apporteurs d'affaires** : leads apportés, ventes, commission due.
- **Modèles de messages** WhatsApp / email / SMS avec variables (`{prenom}`, `{residence}`, `{date_rdv}`, `{lien_maps}`…), avertissement si le consentement manque.

### Après-vente & administration
- **SAV** : tickets (réclamations, réserves, administratif…), priorités avec délais cibles, assignation, échanges, alertes hors délai.
- **Objectifs & commissions** : objectifs mensuels par commercial (leads, RDV, ventes, CA), réalisé, commissions commerciales et apporteurs.
- **Utilisateurs** : rôles, disponibilité, résidences couvertes, commission personnalisée.
- **Paramètres** : société et mentions légales (RC, NIF, NIS, AI, agrément, RIB), logos, règles commerciales, échéancier type, phases de chantier, référentiels (sources, typologies, banques, catégories SAV…), sales centers, intégrations.
- **Journal d'audit** : connexions, étapes, réservations, ventes, encaissements, prix, paramètres, utilisateurs.
- **Recherche globale** (Ctrl K) : contacts, lots, réservations, ventes, reçus, tickets.

---

## Règles métier clés

- **Aucune double vente** : verrou `SELECT … FOR UPDATE` sur le lot + index uniques PostgreSQL (un seul engagement actif par lot ; une seule vente non désistée par lot).
- **Échéancier VSP** : modèle indicatif (20 / 15 / 25 / 15 / 15 / 10 %) rattaché aux phases du chantier, entièrement paramétrable. Vérifiez qu'il correspond à vos contrats.
- **Tâches automatiques** (au plus toutes les 5 minutes à la navigation, ou via `GET /api/cron?key=CRON_SECRET`) : expiration des options, rappels avant expiration, alertes de premier contact (SLA), échéances en retard, tickets SAV hors délai.
- **Scoring** sur 100 en 6 composantes avec pénalités explicites et historique.

## Droits par rôle

| Rôle | Accès |
|---|---|
| Administrateur | Tout, y compris paramètres, utilisateurs, audit, anonymisation |
| Directeur | Commercial + finance, validation des remises, stock et prix, paramètres |
| Marketing | Toutes les fiches, campagnes, modèles, rapports, réservations |
| Commercial | Ses fiches et les non attribuées, options / réservations, ses ventes, ses objectifs |
| Hôtesse | Accueil des visiteurs, création de prospects, stock |
| ADV | Ventes, contrats, échéanciers, encaissements, appels de fonds, prolongation d'options |
| SAV | Tickets SAV et réserves |

Les contrôles sont faits côté serveur (actions et routes), pas seulement dans l'interface.

## Contrôle qualité (version livrée)

- TypeScript strict (y compris variables et paramètres inutilisés) : 0 erreur.
- ESLint avec analyse des types (promesses non attendues, règles des hooks React) : 0 erreur, 0 avertissement.
- `npm audit` (production et développement) : 0 vulnérabilité.
- Build Next.js depuis l'archive, sans base ni `.env` : 0 avertissement.
- Tests de bout en bout : parcours métier par rôle, comptes et mots de passe, page de connexion, téléversements et imports,
  tous les écrans et documents imprimables (aucune erreur serveur ni JavaScript, aucun débordement sur téléphone),
  adresses modifiées à la main (paramètres invalides, identifiants inexistants → page 404), installation production sur base vierge.

## Comptes utilisateurs

- **Création** (Utilisateurs) : email = identifiant, rôle, mot de passe provisoire généré (🎲) et message d'invitation copiable (📋).
- **Première connexion** : changement de mot de passe obligatoire (10 caractères, lettres et chiffres) avant tout accès au CRM.
- **Mon compte** : chacun change son mot de passe et son téléphone ; un changement ou une réinitialisation ferme les autres sessions.
- **Départ** : compte désactivé = accès coupé immédiatement, historique conservé.
- **Secours serveur** : `npm run users -- list` · `npm run users -- reset-password email` (réactive le compte, mot de passe provisoire).

## Intégrations

- **Site web** : `POST /api/public/leads` avec l'en-tête `x-api-key: SITE_API_KEY` (exemple complet dans Paramètres → Site web). Champs : nom, prenom, telephone, email, residence, typologie, budget, message, origine, `utm_campaign`, consentement.
- **Planificateur** : intégré à l'installation Docker (service `scheduler`) ; sinon `*/15 * * * * curl -s "https://votre-crm/api/cron?key=CRON_SECRET"`.
- **Supervision** : `GET /api/health` (application + base de données, sans authentification).
- **Email** : SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) pour le mail de bienvenue ; les modèles s'ouvrent dans WhatsApp, la messagerie ou les SMS du poste.
- **Agenda** : export `.ics` depuis la page Agenda.

## Sécurité & données personnelles

Mots de passe bcrypt, session signée (cookie httpOnly, 12 h) révoquée après changement de mot de passe, mot de passe provisoire obligatoire
à changer, limitation des tentatives (par identifiant et par adresse IP), comptes désactivables instantanément, en-têtes de sécurité HTTP,
pages non indexées (robots.txt), journal d'audit, consentements horodatés par canal, anonymisation (droit à l'effacement),
contrôle des fichiers téléversés (type et taille).

À sauvegarder : la base PostgreSQL **et** le dossier `uploads/` (pièces justificatives, visuels, logos) — automatisé par le service `backup`
de l'installation Docker (voir DEPLOIEMENT.md §8).

## Marque blanche (revente)

1. Une base PostgreSQL par promoteur, `COMPANY_NAME` et `AUTH_SECRET` propres.
2. `npm run db:migrate && npm run db:seed`.
3. Paramètres → Société (mentions légales, logos, **page de connexion** : visuel, légende, signature), Règles, Échéancier & phases, Référentiels, Sales centers ; Programmes ; Utilisateurs.

Les logos ALCO par défaut sont dans `public/brand/` (couleur, fond sombre, emblème) ; les logos téléversés les remplacent partout (menu, connexion, documents).
La page de connexion et le bandeau du tableau de bord utilisent par défaut la perspective de la Résidence Océane (`public/brand/oceane.jpg`).

## Interface

- **Connexion** : visuel de la résidence fondu dans un ciel de nuit, salutation selon l'heure d'Alger, affichage du mot de passe, alerte Verr. Maj, aide « mot de passe oublié ».
- **Tableau de bord** : bandeau d'accueil (salutation, date, priorités du jour cliquables : RDV, appels, rappels, leads à contacter, options qui expirent).
- **Navigation** : squelettes de chargement instantanés, page d'erreur avec référence, page 404, menu qui garde l'écran actif visible.
- **Mobile** : installable sur l'écran d'accueil du téléphone (manifest, icône, couleur de thème).
- **Polices** (EB Garamond, Montserrat, JetBrains Mono, Tajawal) servies par le CRM lui-même : aucun appel à Google, fonctionne aussi en réseau local.

## Arborescence

```
src/db            schéma Drizzle, migrations, seed, reset, outil comptes (users-cli)
src/lib           règles métier : scoring, stock, échéanciers, crédit, maintenance, permissions, paramètres
src/app/(crm)     écrans du CRM (dont Mon compte)
src/app/actions   server actions (toutes les écritures, avec contrôle des droits)
src/app/print     documents imprimables (bons, propositions, échéanciers, reçus, appels de fonds, PV)
src/app/api       export / import Excel, documents, site web, cron, santé, agenda, logos
drizzle/          migrations SQL
public/brand/     logos ALCO
deploy/           installation serveur : install, update, status, sauvegarde, restauration, Caddyfile
Dockerfile, docker-compose.yml   image et pile de production (db, app, caddy, scheduler, backup)
```
