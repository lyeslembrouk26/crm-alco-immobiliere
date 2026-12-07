# Mise en ligne du CRM sur votre propre serveur (hébergement en Algérie)

Ce guide installe le CRM sur un serveur de l'entreprise, accessible en HTTPS sur votre nom de domaine
(par exemple `https://crm.votre-domaine.com`) depuis le siège, les sales centers et les smartphones des commerciaux.
Toutes les données (prospects, clients, ventes, pièces justificatives) restent sur **votre** serveur, en Algérie.

Durée : une demi-journée, dont l'essentiel en attente (opérateur, DNS). Public : la personne en charge de
l'informatique ou votre prestataire. Aucune compétence en développement n'est nécessaire.

```
 Utilisateurs (siège, sales centers, 4G)
          │  https://crm.votre-domaine.com
          ▼
 Box / routeur fibre ── IP publique FIXE ── ports 80 et 443 redirigés vers le serveur
          │
          ▼
 Serveur Ubuntu (local fermé, sur onduleur)
   ├─ caddy      HTTPS automatique (certificat Let's Encrypt gratuit, renouvelé seul)
   ├─ app        le CRM
   ├─ db         base PostgreSQL (jamais exposée sur le réseau)
   ├─ scheduler  tâches planifiées toutes les 15 min (options, rappels, alertes)
   └─ backup     sauvegarde chaque nuit ──► copie hebdomadaire sur disque externe
```

> **Essayer d'abord sur un PC (Windows/Mac)** : installez Docker Desktop, décompressez le zip, puis double-cliquez sur
> `DEMARRER-CRM-LOCAL.bat` (ou `DEMARRER-CRM-DEMO.bat` avec des données de démonstration). Le CRM s'ouvre sur
> `http://localhost:3000`, accessible uniquement depuis ce PC. `ARRETER-CRM-LOCAL.bat` l'arrête (données conservées).

---

## 1. Ce qu'il faut prévoir

| Élément | Recommandation |
|---|---|
| Serveur | Tour ou serveur récent : 4 cœurs, 8 Go de RAM (16 conseillés), 2 SSD de 500 Go en **RAID 1** (miroir). Suffisant pour 5 à 80 utilisateurs. |
| Système | **Ubuntu Server 24.04 LTS** (gratuit, mises à jour de sécurité jusqu'en 2029). |
| Onduleur | 30 minutes d'autonomie minimum. Dans le BIOS du serveur : *Restore on AC power loss* = **Power On** (redémarrage seul au retour du courant). |
| Connexion | Fibre professionnelle avec **adresse IP publique fixe** (option à demander à votre opérateur). Une connexion 4G/5G ne convient pas : l'adresse change et n'est pas joignable de l'extérieur. |
| Nom de domaine | Accès à la gestion DNS du domaine (chez le fournisseur où il a été acheté). |
| Sauvegarde | Un disque externe (idéalement chiffré) pour la copie hebdomadaire hors du serveur. |
| Local | Pièce fermée à clé et ventilée. |

> **Variante datacenter.** Si vous préférez louer un serveur (VPS) chez un hébergeur situé en Algérie,
> la procédure est identique : sautez simplement la redirection de ports (§3.2), l'hébergeur fournit l'IP publique.

---

## 2. Préparer le serveur

1. Installez **Ubuntu Server 24.04 LTS** depuis une clé USB. Pendant l'installation, cochez **Install OpenSSH server**
   et créez un utilisateur administrateur (ex. `admin`).
2. Donnez au serveur une **adresse locale fixe** (ex. `192.168.1.10`) : réservation DHCP dans la box, ou configuration réseau d'Ubuntu.
3. Mettez le système à jour et activez les mises à jour de sécurité automatiques :
   ```bash
   sudo apt update && sudo apt full-upgrade -y
   sudo apt install -y unattended-upgrades unzip rsync && sudo dpkg-reconfigure -plow unattended-upgrades
   ```

---

## 3. Réseau : IP fixe, redirection de ports, DNS

### 3.1 IP publique fixe
Notez l'adresse IP fixe attribuée par l'opérateur (ex. `105.XXX.XXX.XXX`).

### 3.2 Redirection de ports sur la box / le routeur
Dans l'interface de la box (rubrique *NAT*, *Port forwarding* ou *Redirection de ports*) :

| Port externe | Protocole | Vers | Port interne |
|---|---|---|---|
| 80 | TCP | 192.168.1.10 | 80 |
| 443 | TCP | 192.168.1.10 | 443 |
| 443 | UDP (facultatif, HTTP/3) | 192.168.1.10 | 443 |

**Ne redirigez jamais** le port 22 (SSH), 5432 (base de données) ou 3000 : l'administration du serveur se fait depuis le réseau local.

### 3.3 Enregistrement DNS
Chez le fournisseur du nom de domaine, créez un enregistrement :

| Type | Nom | Valeur | TTL |
|---|---|---|---|
| A | `crm` | votre IP publique fixe | 3600 |

Vérification depuis n'importe quel PC (quelques minutes à quelques heures après) : `nslookup crm.votre-domaine.com` doit afficher l'IP fixe.

> Si ce sous-domaine est déjà utilisé par un autre service (par exemple un CRM existant), choisissez-en un autre
> (`app.`, `gestion.`…) le temps de la transition, puis basculez-le le jour J (§10).

---

## 4. Copier le CRM sur le serveur

Depuis un PC Windows, envoyez le fichier `.zip` du CRM sur le serveur avec **WinSCP** (connexion SFTP à `192.168.1.10`,
utilisateur `admin`) ou copiez-le avec une clé USB. Puis, sur le serveur :

```bash
sudo unzip crm-alco-immobiliere.zip -d /opt
cd /opt/crm-promoteurs
```

---

## 5. Installer et démarrer

```bash
sudo bash deploy/install.sh
```

Le script pose trois questions (adresse du CRM, email de l'administrateur, nom de la société), puis :

1. installe Docker ;
2. ferme le pare-feu sauf SSH, HTTP (80) et HTTPS (443) ;
3. crée le fichier `.env` avec des secrets aléatoires (lisible par root uniquement) ;
4. vérifie l'IP publique et le DNS ;
5. construit et démarre le CRM (5 à 15 minutes la première fois).

Il affiche à la fin l'adresse du CRM, l'identifiant et le **mot de passe provisoire** de l'administrateur. Notez-les.

Contrôlez ensuite l'installation, puis ouvrez l'adresse depuis un smartphone en 4G (donc depuis l'extérieur) :

```bash
sudo bash deploy/status.sh
```

Le certificat HTTPS est obtenu automatiquement dès que le DNS et les ports 80/443 sont en place.
Le script est relançable sans risque : un `.env` existant est conservé.

---

## 6. Premiers réglages (compte administrateur)

1. Connectez-vous : le CRM vous demande aussitôt de **choisir votre propre mot de passe**.
2. **Paramètres** → Société & identité (raison sociale, RC, NIF, NIS, AI, RIB, logos, visuel de la page de connexion), Règles commerciales,
   Échéancier & phases, Référentiels, Sales centers, Site web & automatisations.
3. **Programmes** → résidences, bâtiments, lots et prix catalogue.
4. **Utilisateurs** → un compte par personne (§7).

> Ne chargez pas les données de démonstration sur le serveur de production : la base doit rester vierge de données fictives.

---

## 7. Créer un compte pour chaque personne

Menu **Administration → Utilisateurs**, bloc *Nouvel utilisateur* :

1. Saisissez le **nom complet**, l'**email** (c'est l'identifiant de connexion), le téléphone professionnel et le **rôle**.
2. Cliquez sur 🎲 pour générer un **mot de passe provisoire**, puis sur 📋 pour copier le **message d'invitation**
   (adresse du CRM, identifiant, mot de passe).
3. Cliquez sur **Créer**, puis envoyez le message à la personne par WhatsApp ou email.
4. À sa première connexion, la personne doit **choisir son propre mot de passe** (10 caractères minimum, lettres et chiffres).
   Tant que ce n'est pas fait, le reste du CRM lui est inaccessible.

| Rôle | Accès |
|---|---|
| Administrateur | Tout, y compris paramètres, utilisateurs, journal d'audit et anonymisation |
| Directeur | Tout le commercial et la finance, validation des remises, stock et prix |
| Marketing | Tous les prospects, campagnes, modèles de messages, rapports, réservations |
| Commercial | Ses fiches (et les non attribuées), options et réservations, ses ventes, ses objectifs |
| Hôtesse d'accueil | Accueil des visiteurs, création de prospects, consultation du stock |
| ADV | Ventes, contrats, échéanciers, encaissements, appels de fonds |
| SAV | Tickets SAV et réserves à la livraison |

Sur téléphone, chacun peut installer le CRM comme une application : ouvrir l'adresse dans Chrome (Android) ou Safari (iPhone),
puis menu → **Ajouter à l'écran d'accueil**.

Pour un commercial, cochez les **résidences couvertes** (affectation automatique des leads) et passez-le en *Absent*
pendant ses congés : il ne reçoit plus de nouveaux leads.

**Règles d'or** : un compte par personne, jamais de compte partagé (hôtesses comprises). Chaque action est enregistrée
au nom de son auteur dans le journal d'audit.

| Situation | Que faire |
|---|---|
| Mot de passe oublié | Utilisateurs → ouvrir la fiche → 🎲 → 📋 → **Enregistrer**. Les sessions ouvertes de la personne sont fermées et elle choisira un nouveau mot de passe. |
| Changer son mot de passe | Chacun le fait depuis **Mon compte** (clic sur son nom en haut du menu). Ses autres sessions sont alors fermées. |
| Départ d'un collaborateur | Passez le compte en **Compte désactivé** : l'accès est coupé immédiatement, l'historique est conservé. Réattribuez ses fiches : Prospects → filtre Commercial → tout sélectionner → *Action groupée* → **Réattribuer à…** |
| Plus aucun administrateur ne peut se connecter | Sur le serveur : `sudo docker compose exec app npm run users -- reset-password email@votre-domaine.com` (affiche un mot de passe provisoire). Liste des comptes : `sudo docker compose exec app npm run users -- list` |

---

## 8. Sauvegardes et restauration

**Automatique** : chaque nuit à partir de 2 h, le serveur sauvegarde la base et les documents dans `/opt/crm-promoteurs/backups/`
(`crm-AAAA-MM-JJ.dump` et `documents-AAAA-MM-JJ.tar.gz`), conservés 14 jours (réglable : `BACKUP_HOUR`, `BACKUP_KEEP_DAYS` dans `.env`).

**Manuelle** (faite aussi automatiquement avant chaque mise à jour) :
```bash
sudo bash deploy/backup-now.sh
```

**Copie hors du serveur — indispensable** (vol, incendie, panne de disque) : une fois par semaine, branchez le disque externe puis
```bash
sudo bash deploy/backup-copy.sh /media/admin/NOM_DU_DISQUE
```
Rangez ce disque dans un autre local, sous clé. Les sauvegardes contiennent des données personnelles : utilisez un disque chiffré.

**Restauration** (remplace toutes les données actuelles, après une sauvegarde de sécurité automatique) :
```bash
sudo bash deploy/restore.sh backups/crm-2026-11-20.dump backups/documents-2026-11-20.tar.gz
```
Testez une restauration une fois par trimestre, sur un PC de test, pour vous assurer que les sauvegardes sont exploitables.

---

## 9. Mettre à jour le CRM

1. Décompressez la nouvelle version puis remplacez les fichiers du CRM, en conservant `.env` et `backups/` :
   ```bash
   sudo rm -rf /tmp/crm-maj && sudo unzip -q crm-alco-immobiliere.zip -d /tmp/crm-maj
   sudo rsync -a --delete --exclude .env --exclude backups /tmp/crm-maj/crm-promoteurs/ /opt/crm-promoteurs/
   ```
2. Lancez la mise à jour : sauvegarde, reconstruction, migrations de la base et redémarrage sont automatiques.
   ```bash
   cd /opt/crm-promoteurs && sudo bash deploy/update.sh
   ```

---

## 10. Changer l'adresse du CRM

1. Créez (ou modifiez) l'enregistrement DNS `A` de la nouvelle adresse vers l'IP fixe du serveur.
2. Modifiez la ligne `CRM_DOMAIN=` du fichier `.env` (`sudo nano /opt/crm-promoteurs/.env`).
3. Appliquez : `cd /opt/crm-promoteurs && sudo docker compose up -d caddy` — le nouveau certificat est obtenu en quelques secondes.

---

## 11. Sécurité et protection des données (loi 18-07)

- **Données en Algérie.** Hébergé sur votre serveur, le CRM n'envoie pas de données personnelles hors du territoire
  (la loi 18-07 soumet les transferts à l'étranger à l'autorisation préalable de l'ANPDP).
- **Pas d'intermédiaire étranger** devant le CRM : n'ajoutez ni proxy/CDN ni tunnel hébergé à l'étranger, les données y transiteraient.
- **Emails** : si vous renseignez un serveur SMTP, les emails envoyés par le CRM passent par cette messagerie. Si elle est hébergée
  à l'étranger, tenez-en compte dans votre démarche de conformité (ou laissez `SMTP_HOST` vide).
- **Déclaration ANPDP** : la déclaration du traitement « gestion des prospects et des clients » et la désignation d'un délégué
  à la protection des données relèvent de l'entreprise. Faites-la valider par votre conseil juridique.
- **Ce que le CRM fait déjà** : HTTPS obligatoire, mots de passe hachés (bcrypt), comptes nominatifs, mot de passe provisoire à changer,
  fermeture des sessions après changement de mot de passe, blocage des tentatives répétées, journal d'audit, consentements horodatés
  par canal, anonymisation sur demande, droits par rôle, pages non indexées par les moteurs de recherche. Les polices et les images
  sont servies par le CRM lui-même : aucune requête vers un service étranger pendant l'utilisation.
- **Côté serveur** : SSH accessible uniquement depuis le réseau local (port 22 non redirigé), mises à jour automatiques,
  local fermé, onduleur, copie des sauvegardes sur disque chiffré.
- **Option** : chiffrement complet du disque à l'installation d'Ubuntu. Il protège en cas de vol du serveur, mais une phrase secrète
  sera demandée à chaque démarrage (pas de redémarrage automatique après une coupure de courant).

---

## 12. Recevoir les demandes du site web dans le CRM

Le formulaire de contact du site envoie les demandes à `https://crm.votre-domaine.com/api/public/leads` avec l'en-tête
`x-api-key`. Récupérez la clé sur le serveur et transmettez-la à votre développeur web :

```bash
sudo grep SITE_API_KEY /opt/crm-promoteurs/.env
```

L'exemple complet (champs, format) se trouve dans **Paramètres → Site web & automatisations**.

---

## 13. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| « Connexion non sécurisée » ou site injoignable depuis l'extérieur | DNS pas encore actif, ou ports 80/443 non redirigés | `nslookup crm.votre-domaine.com`, vérifier la redirection de ports, `sudo docker compose logs --tail 50 caddy`, puis `sudo docker compose restart caddy` |
| Fonctionne en 4G mais pas depuis les PC du bureau | La box ne sait pas « revenir » vers le réseau local (NAT loopback) | Ajoutez dans la box une entrée DNS locale `crm.votre-domaine.com → 192.168.1.10`, ou, sur chaque PC, la ligne `192.168.1.10 crm.votre-domaine.com` dans `C:\Windows\System32\drivers\etc\hosts` |
| Les formulaires ne s'enregistrent pas ; `Invalid Server Actions request` dans les journaux | Un proxy supplémentaire placé devant le CRM réécrit l'en-tête Host | Transmettre l'en-tête d'origine (nginx : `proxy_set_header Host $host;` et `proxy_set_header X-Forwarded-Host $host;`) |
| Erreur 502 | Application en cours de démarrage ou arrêtée | Patienter une minute ; sinon `sudo docker compose logs --tail 100 app` |
| Après une coupure de courant | Redémarrage automatique en 2 à 3 minutes | Sinon : `cd /opt/crm-promoteurs && sudo docker compose up -d` |
| « Trop de tentatives » à la connexion | Protection contre les essais de mots de passe | Attendre 15 minutes (ou `sudo docker compose restart app`) |
| Disque presque plein | Documents, sauvegardes, anciennes images | `df -h`, `sudo docker system prune -f`, réduire `BACKUP_KEEP_DAYS` |

---

## 14. Commandes utiles

Toutes depuis `/opt/crm-promoteurs` :

| Action | Commande |
|---|---|
| État général | `sudo bash deploy/status.sh` |
| Journaux de l'application | `sudo docker compose logs -f app` |
| Redémarrer le CRM | `sudo docker compose restart app` |
| Arrêter / démarrer tout | `sudo docker compose down` / `sudo docker compose up -d` |
| Sauvegarde immédiate | `sudo bash deploy/backup-now.sh` |
| Copie vers disque externe | `sudo bash deploy/backup-copy.sh /media/...` |
| Restaurer | `sudo bash deploy/restore.sh backups/crm-….dump backups/documents-….tar.gz` |
| Mettre à jour | `sudo bash deploy/update.sh` |
| Comptes (secours) | `sudo docker compose exec app npm run users -- list` |

Le fichier `deploy/env.production.example` décrit chaque réglage du fichier `.env`.
