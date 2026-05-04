# CCG Game — Jeu de cartes à collectionner numérique

Stack : **React + Vite** (client) · **Node.js + Express + Socket.io** (serveur) · **SQLite** (base de données)

---

## Prérequis

- **Node.js** ≥ 18 (LTS recommandé) → https://nodejs.org
- **npm** ≥ 9 (inclus avec Node)

Vérifier :
```bash
node --version   # doit afficher v18.x ou supérieur
npm --version    # doit afficher 9.x ou supérieur
```

---

## 1. Installation

### Cloner / copier le projet

```bash
# Si vous utilisez git
git clone <votre-repo> ccg-game
cd ccg-game

# Ou décompressez l'archive et entrez dans le dossier
cd ccg-game
```

### Installer les dépendances serveur

```bash
cd server
npm install
```

> **Note** : `better-sqlite3` compile un module natif. Vous aurez besoin de
> Python et d'un compilateur C++ (fournis par défaut sur macOS et Linux).
> Sur **Windows** : installez d'abord `windows-build-tools` :
> ```bash
> npm install --global windows-build-tools
> ```

### Installer les dépendances client

```bash
cd ../client
npm install
```

---

## 2. Initialisation de la base de données

```bash
cd ../server
npm run db:init
```

Ceci crée `server/data/game.db` et insère :
- 18 cartes de démonstration (créatures, sorts, artefacts)
- 1 compte utilisateur : **demo / demo123**
- 1 deck de démarrage

---

## 3. Lancer le projet (développement)

Vous devez démarrer **deux terminaux** :

### Terminal 1 — Serveur

```bash
cd server
npm run dev
```

Sortie attendue :
```
🚀 Serveur CCG démarré sur http://localhost:3001
   WebSocket prêt
   Client attendu sur http://localhost:5173
```

### Terminal 2 — Client

```bash
cd client
npm run dev
```

Sortie attendue :
```
  VITE v5.x.x  ready in XXX ms
  ➜  Local:   http://localhost:5173/
```

### Ouvrir le jeu

Ouvrez **http://localhost:5173** dans votre navigateur.

Pour tester le **1v1**, ouvrez deux onglets (ou deux navigateurs différents) et connectez-vous avec deux comptes différents.

---

## 4. Comptes de test

| Username | Password |
|----------|----------|
| demo     | demo123  |

Pour créer un second compte, utilisez le formulaire d'inscription dans l'application.

---

## 5. Structure du projet

```
ccg-game/
├── client/                   # Frontend React + Vite
│   ├── src/
│   │   ├── components/
│   │   │   ├── App.jsx         # Racine de l'application
│   │   │   ├── Board.jsx       # Plateau de jeu complet
│   │   │   ├── Card.jsx        # Composant carte
│   │   │   ├── PlayerZone.jsx  # Zone héros + board d'un joueur
│   │   │   └── Lobby.jsx       # Connexion + file d'attente
│   │   ├── store/
│   │   │   └── gameStore.js    # État global Zustand
│   │   └── socket.js           # Singleton socket.io-client
│   ├── index.html
│   └── vite.config.js
│
└── server/
    ├── src/
    │   ├── engine/
    │   │   └── GameState.js    # Moteur de jeu (règles, effets, actions)
    │   ├── routes/
    │   │   ├── auth.js         # POST /api/auth/login|register
    │   │   └── api.js          # GET /api/cards, CRUD /api/decks
    │   ├── ws/
    │   │   └── gameSocket.js   # Gestion WebSocket (rooms, matchmaking)
    │   ├── db/
    │   │   ├── db.js           # Instance better-sqlite3
    │   │   ├── init.js         # Script d'initialisation + seed
    │   │   └── schema.sql      # DDL de la base
    │   └── index.js            # Point d'entrée Express
    └── data/
        └── game.db             # Créé par npm run db:init
```

---

## 6. API REST

| Méthode | Route                    | Auth | Description                      |
|---------|--------------------------|------|----------------------------------|
| POST    | /api/auth/register       | —    | Créer un compte                  |
| POST    | /api/auth/login          | —    | Se connecter, retourne un JWT    |
| GET     | /api/cards               | —    | Toutes les cartes                |
| GET     | /api/cards/:id           | —    | Une carte par ID                 |
| GET     | /api/decks               | ✅   | Decks de l'utilisateur connecté  |
| GET     | /api/decks/:id           | ✅   | Un deck avec ses cartes          |
| POST    | /api/decks               | ✅   | Créer un deck                    |
| PUT     | /api/decks/:id           | ✅   | Modifier un deck                 |
| DELETE  | /api/decks/:id           | ✅   | Supprimer un deck                |

Header pour les routes auth : `Authorization: Bearer <token>`

---

## 7. Événements WebSocket

### Client → Serveur

| Événement       | Payload                          | Description                          |
|-----------------|----------------------------------|--------------------------------------|
| `auth`          | `{ token }`                      | Authentifier la connexion WS         |
| `queue:join`    | `{ deckId }`                     | Rejoindre la file de matchmaking     |
| `queue:leave`   | —                                | Quitter la file                      |
| `game:action`   | `{ type, ...params }`            | Envoyer une action de jeu            |

### Serveur → Client

| Événement       | Payload                          | Description                          |
|-----------------|----------------------------------|--------------------------------------|
| `auth:ok`       | `{ username }`                   | Authentification réussie             |
| `queue:waiting` | `{ message }`                    | En attente d'un adversaire           |
| `game:start`    | `{ gameId }`                     | Partie trouvée                       |
| `game:state`    | `GameState (vue joueur)`         | Nouvel état de jeu                   |
| `game:error`    | `{ error }`                      | Action invalide                      |
| `game:forfeit`  | `{ message, winner }`            | Adversaire déconnecté                |

---

## 8. Actions de jeu

```js
// Démarrer son tour (automatique)
{ type: 'START_TURN' }

// Jouer une carte de la main
{ type: 'PLAY_CARD', instanceId: 'xxx', target: null }

// Jouer un sort sur un héros ennemi
{ type: 'PLAY_CARD', instanceId: 'xxx', target: { type: 'player' } }

// Jouer un sort sur une créature
{ type: 'PLAY_CARD', instanceId: 'xxx', target: { instanceId: 'yyy' } }

// Attaquer un héros avec une créature
{ type: 'ATTACK', attackerId: 'xxx', targetType: 'player' }

// Attaquer une créature ennemie
{ type: 'ATTACK', attackerId: 'xxx', targetType: 'creature', targetId: 'yyy' }

// Terminer son tour
{ type: 'END_TURN' }
```

---

## 9. Ajouter vos propres cartes

Éditez `server/src/db/init.js`, section `DEMO_CARDS` :

```js
{
  id: 'card_019',
  name: 'Votre Carte',
  type: 'creature',       // creature | spell | artifact
  cost: 3,
  attack: 4,
  defense: 1,
  hp: 3,
  effect_key: null,       // voir effects disponibles ci-dessous
  effect_params: null,
  rarity: 'rare',         // common | rare | epic | legendary
  description: 'Description de la carte.'
}
```

**Effets disponibles** (dans `GameState.js`) :

| effect_key          | params                          | Description                               |
|---------------------|---------------------------------|-------------------------------------------|
| `damage_target`     | `{ amount: N }`                 | Inflige N dégâts à la cible               |
| `damage_all_enemies`| `{ amount: N }`                 | Inflige N dégâts à toutes les créatures   |
| `heal_player`       | `{ amount: N }`                 | Soigne le héros de N HP                   |
| `buff_attack`       | `{ amount: N }`                 | +N ATK à une créature alliée              |
| `buff_defense`      | `{ amount: N }`                 | +N DEF à une créature alliée              |
| `gain_mana`         | `{ amount: N }`                 | Gagne N mana                              |
| `silence_target`    | `{}`                            | Retire tous les buffs d'une créature      |

Pour ajouter un nouvel effet, ajoutez un `case` dans la méthode `_applyEffect` de `GameState.js`.

Après modification : relancez `npm run db:init` (efface et recrée la base).

---

## 10. Mise en production

### Build du client

```bash
cd client
npm run build
# Génère client/dist/
```

### Variables d'environnement serveur

Créez `server/.env` :
```env
PORT=3001
NODE_ENV=production
JWT_SECRET=changez_moi_en_production_avec_une_longue_chaine_aleatoire
CLIENT_ORIGIN=https://votre-domaine.com
```

### Lancer en production

```bash
cd server
NODE_ENV=production node src/index.js
```

Le serveur sert automatiquement le dossier `client/dist/` en production.

---

## 11. Problèmes courants

**Port déjà utilisé**
```bash
# Changer le port serveur
PORT=3002 npm run dev
# Et mettre à jour vite.config.js proxy target
```

**Erreur better-sqlite3 (module natif)**
```bash
cd server
npm rebuild better-sqlite3
```

**WebSocket ne se connecte pas**
- Vérifiez que le serveur tourne sur le port 3001
- Vérifiez que `CLIENT_ORIGIN` correspond à l'URL du client

**Réinitialiser la base de données**
```bash
cd server
rm -f data/game.db
npm run db:init
```
