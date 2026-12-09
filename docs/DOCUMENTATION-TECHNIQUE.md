# Sky-Transcript : documentation technique

Pour l'usage courant, voir le [guide utilisateur](GUIDE-UTILISATEUR.md). Ce document décrit l'architecture, le code et ses limites.

## Arborescence complète

```
projet-vision-rapport/
├── .gitattributes               Fins de ligne : LF pour .command, CRLF pour .bat
├── .gitignore                   Fichiers jamais envoyés sur git (node_modules, .env, journaux)
├── README.md                    Présentation rapide et mode d'emploi court
├── Sky-Transcript.bat                Lanceur Windows (double-clic)
├── Sky-Transcript.command            Lanceur Mac (double-clic)
├── package.json                 Nom, version, scripts « start » et « test » ; aucune dépendance
├── server.js                    Serveur local : sert la page et relaie les demandes à Claude Code
├── docs/
│   ├── GUIDE-UTILISATEUR.md     Guide pour tout le monde
│   └── DOCUMENTATION-TECHNIQUE.md   Ce document
├── public/                      Tout ce que le navigateur reçoit
│   ├── index.html               La page : interface, état, transcription, rapport, traduction
│   └── claude-local.js          Lien avec Claude (rapport) et avec le micro et la visio (dictée)
└── test/
    └── server.test.js           Tests automatiques du serveur
```

Il n'y a pas de dossier `node_modules`, pas de fichier de configuration caché et pas d'étape de compilation : ces douze fichiers sont toute l'application. Le dossier `.git/`, créé par git, n'est pas montré.

Ce qui n'est **pas** dans le dossier : les discussions, les rapports et les traductions. Ils sont gardés dans le navigateur de l'utilisateur (voir le chapitre 5).

## 1. Vue d'ensemble

Sky-Transcript est une application web locale : une page statique servie par un petit serveur Node, sans dépendance npm ni étape de compilation.

```mermaid
flowchart LR
  subgraph Ordinateur de l'utilisateur
    P[Page public/index.html<br>+ claude-local.js]
    S[server.js<br>127.0.0.1:4173]
    C[Claude Code<br>claude -p]
    L[(localStorage<br>du navigateur)]
  end
  M((Micro)) --> P
  V((Son de la visio<br>getDisplayMedia)) --> P
  P <-->|Web Speech API| G[Service vocal<br>Google ou Microsoft]
  P <--> L
  P -->|POST /api/sample| S
  S -->|stdin / stdout| C
  C <--> A[API Anthropic]
```

Trois responsabilités, trois endroits :

| Rôle | Où | Technologie |
| --- | --- | --- |
| Voix vers texte | Navigateur | Web Speech API (`SpeechRecognition`) |
| Stockage de la discussion | Navigateur | `localStorage` |
| Rapport et traduction | Serveur local puis Claude Code | `claude -p` lancé en sous-processus |

Le serveur n'a aucun état : il sert des fichiers et relaie des demandes.

## 2. Les fichiers de code

| Fichier | Taille | Rôle |
| --- | --- | --- |
| `server.js` | 189 lignes | Serveur HTTP : fichiers statiques, `/api/health`, `/api/sample` |
| `public/index.html` | 336 lignes | Interface, état, rendu, consignes envoyées à Claude |
| `public/claude-local.js` | 125 lignes | Fournit `window.claude.use('sample')` et `window.claude.use('dictation')` |
| `test/server.test.js` | 87 lignes | Tests du serveur (`node --test`) |

## 3. Prérequis et lancement

- Node.js 18 ou plus récent.
- Claude Code installé et connecté (`claude`, puis `/login`). Aucune clé API : les appels passent par la session Claude Code de l'utilisateur.
- Chrome ou Edge pour la dictée. Chromium 139 ou plus récent pour la captation du son de la visio.

```bash
npm start          # lance le serveur et ouvre le navigateur
npm test           # tests du serveur
node server.js --no-open   # sans ouvrir le navigateur
```

| Variable d'environnement | Effet | Défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute | `4173` |
| `NO_OPEN=1` | N'ouvre pas le navigateur | navigateur ouvert |
| `CLAUDE_BIN` | Chemin de l'exécutable Claude Code | recherche automatique |
| `SKY_TRANSCRIPT_FAKE=1` | Remplace Claude par une réponse fixe (tests) | désactivé |

Si le port est déjà pris, le serveur suppose que Sky-Transcript tourne déjà, rouvre la page et quitte avec le code 0.

## 4. Le serveur (`server.js`)

### Routes

| Méthode et chemin | Réponse |
| --- | --- |
| `GET /api/health` | `{ ok, brain, mode }` ; `brain` vaut `false` si Claude Code est introuvable |
| `POST /api/sample` | Corps JSON `{ prompt, tier }` ; réponse `text/plain` envoyée au fil de l'eau |
| `GET` ou `HEAD` autre chemin | Fichier de `public/`, `/` renvoyant `index.html` |
| Autre | `405` |

`tier` vaut `quick` (modèle `haiku`) ou `default` (modèle `sonnet`). L'interface actuelle n'utilise que `default`.

### Appel à Claude Code

`findClaude()` cherche l'exécutable dans `CLAUDE_BIN`, le `PATH`, `~/.local/bin`, `~/.claude/local`, puis `/opt/homebrew/bin` et `/usr/local/bin` hors Windows.

Chaque demande lance un sous-processus :

```
claude -p --model <haiku|sonnet> --system-prompt "<consigne fixe>" --tools ""
       --strict-mcp-config --setting-sources ""
       --output-format stream-json --include-partial-messages --verbose
```

- La demande est écrite sur l'entrée standard, jamais en argument : pas de limite de longueur de ligne de commande, pas d'injection par le shell.
- `--tools ""`, `--strict-mcp-config` et `--setting-sources ""` désactivent les outils, les serveurs MCP et les réglages de l'utilisateur. Claude ne fait que produire du texte.
- Le répertoire de travail est le dossier temporaire du système, pour ne charger aucun `CLAUDE.md` de projet.
- La sortie est lue ligne par ligne. Les événements `stream_event` de type `content_block_delta` / `text_delta` sont relayés au navigateur ; l'événement `result` signale la fin ou l'erreur.
- Si l'exécutable est un `.cmd` ou `.bat` (installation npm sous Windows), le sous-processus passe par le shell avec des arguments entre guillemets. Ce cas n'a pas été testé.

### Limites et erreurs

| Limite | Valeur |
| --- | --- |
| Taille du corps | 2 Mo (`413` au-delà) |
| Appels simultanés | 4 (`429` au-delà) |
| Durée d'un appel | 180 s (`504` au-delà) |

L'en-tête de réponse n'est envoyé qu'au premier morceau de texte. Une erreur survenue avant donne donc un vrai code HTTP avec un corps `{ error, code }` :

| `code` | Statut | Cause |
| --- | --- | --- |
| `rate_limited` | 429 | Limite d'usage Claude ou trop d'appels simultanés |
| `not_granted` | 401 | Claude Code non connecté |
| `unavailable` | 503 | Claude Code introuvable ou impossible à lancer |
| `timeout` | 504 | Délai dépassé |
| `error` | 400, 415, 502 | Demande invalide ou erreur de Claude |

Si le navigateur ferme la connexion, le sous-processus est arrêté.

### Sécurité

- Écoute sur `127.0.0.1` uniquement.
- En-tête `Host` exigé égal à `127.0.0.1` ou `localhost` (protection contre le DNS rebinding).
- En-tête `Origin`, s'il est présent, exigé égal à l'origine du serveur : un autre site ouvert dans le navigateur ne peut pas consommer le quota Claude.
- `Content-Type: application/json` exigé sur `POST /api/sample`.
- Fichiers statiques : le chemin est normalisé et doit rester sous `public/`.
- Pas d'authentification : tout programme local peut appeler le serveur.

## 5. La page (`public/index.html`)

Un seul fichier : HTML, CSS et JavaScript sans bibliothèque. Deux vues, pilotées par l'ancre de l'adresse : `#discussion` et `#rapport`.

### État et stockage

L'état vit dans l'objet `S`. La partie durable est écrite dans `localStorage` sous la clé `souffleur.session` à chaque phrase, à l'arrêt, après le rapport, après la traduction et à la fermeture de la page.

```json
{
  "title": "Point projet",
  "startedAt": 1796739950000,
  "elapsed": 754000,
  "segs": [ { "id": 1, "sp": "moi", "text": "Bonjour.", "at": 1200 } ],
  "report": "## En bref\n…",
  "reportEn": "## In brief\n…"
}
```

- `sp` vaut `"moi"`, `"autre"` ou `null`.
- `at` et `elapsed` sont en millisecondes depuis le début de l'enregistrement.
- La langue de dictée est gardée à part, sous la clé `souffleur.lang`.
- `localStorage` est propre à l'origine : `http://127.0.0.1:4173` et `http://localhost:4173` ont deux mémoires distinctes.

Au chargement, une discussion trouvée en mémoire est affichée à l'arrêt ; l'enregistrement ne reprend que sur clic.

### Cycle de vie

| Action | Fonction | Effet |
| --- | --- | --- |
| Démarrer | gestionnaire de `#b-start`, puis `run()` | Crée la session, lance le chrono et le micro |
| Arrêter | `stop()` | Fige `elapsed`, coupe le micro et la captation, sauvegarde |
| Reprendre | `run()` | Repart de `elapsed` |
| Réinitialiser | gestionnaire de `#b-new` | Deux clics en moins de 5 s ; supprime la clé de stockage |

`hear(text, speaker)` ajoute une phrase si l'enregistrement est en cours. `renderTr()` redessine toute la transcription et ne fait défiler la page que si l'utilisateur était déjà en bas.

### Rapport et traduction

`makeReport()` envoie une consigne unique à `/api/sample` : les règles (ne rien inventer, corriger les erreurs évidentes de reconnaissance, ne pas écrire les étiquettes entre crochets), les sept rubriques attendues, puis la transcription avec l'heure et l'étiquette de chaque ligne. `translate()` envoie le rapport français avec la consigne de garder la même mise en forme.

La réponse est du Markdown, affiché pendant qu'il arrive par `md()`, un petit convertisseur maison qui gère les titres, les puces, le gras et les tableaux. Tout le texte passe par `esc()` avant insertion dans la page.

L'impression (`window.print()`) utilise une feuille de style `@media print` qui ne garde que la feuille du rapport dans la langue affichée.

### Un seul onglet à la fois

Le navigateur n'exécute qu'une reconnaissance vocale à la fois : une seconde attend sans erreur. La page s'en protège de deux façons :

- un `BroadcastChannel` nommé `sky-transcript` : à l'ouverture du micro, l'onglet demande qui écoute, et un onglet déjà à l'écoute répond ;
- un délai de 8 secondes au bout duquel un message explique l'attente.

## 6. Micro et visio (`public/claude-local.js`)

Ce fichier remplace les deux fonctions que claude.ai fournissait à l'artefact d'origine.

### `sample(prompt, { modelTier, onText })`

Appelle `POST /api/sample`, lit la réponse en flux et appelle `onText({ text })` avec le texte cumulé. Renvoie `{ text }`. En cas d'erreur, lève une `Error` portant le `code` du serveur. Disponible seulement si `/api/health` annonce `brain: true`.

### `dictation`

Enveloppe `SpeechRecognition` (ou `webkitSpeechRecognition`), avec `continuous` et `interimResults` activés. Renvoie `null` si le navigateur ne le propose pas.

| Membre | Rôle |
| --- | --- |
| `start()`, `stop()` | Promesses ; `start()` échoue avec `not_granted` ou `no_microphone` |
| `onPartial`, `onFinal`, `onState` | Texte provisoire, phrase finale `{ text, speaker }`, état `listening` ou `idle` |
| `setLang(code)`, `lang` | Langue de reconnaissance |
| `canVisio`, `addVisio()`, `stopVisio()`, `onVisio`, `visio` | Captation du son de la visio |

Le navigateur arrête l'écoute de lui-même après un silence. Tant que le micro est voulu, `onend` relance une nouvelle écoute après 250 ms ; au bout de 6 erreurs sans résultat, la relance s'arrête.

### Captation du son de la visio

`addVisio()` :

1. demande le son partagé par `getDisplayMedia` (onglet ou écran, avec audio) ;
2. ouvre le micro par `getUserMedia` avec annulation d'écho ;
3. mélange les deux dans un `AudioContext` vers une piste unique ;
4. relance la reconnaissance sur cette piste avec `SpeechRecognition.start(MediaStreamTrack)`.

Deux reconnaissances en parallèle, une par source, ne fonctionnent pas : lors des essais, une seule recevait des résultats. D'où le mélange en une piste.

### Savoir qui parle

Chaque source passe par un `AnalyserNode`. Toutes les 100 ms, le volume (moyenne quadratique) du micro et de la visio est mesuré et gardé 90 secondes.

Quand une phrase est finale, `quiParle(début, fin)` compte les mesures de la période :

- volume de la visio au-dessus du seuil (0,012) : mesure comptée pour « autre » ;
- sinon, volume du micro au-dessus du seuil : mesure comptée pour « moi » ;
- moins de 3 mesures actives : pas de réponse (`null`) ;
- sinon, la majorité l'emporte, « autre » en cas d'égalité.

Le début de la phrase est l'instant du premier résultat provisoire, reculé de 1,5 s pour compenser le retard de la reconnaissance. Sans captation de la visio, aucune étiquette n'est donnée.

## 7. Données qui sortent de l'ordinateur

| Donnée | Destinataire | Quand |
| --- | --- | --- |
| Son du micro et de la visio | Service vocal du navigateur (Google pour Chrome, Microsoft pour Edge) | Tant que le micro est actif |
| Transcription et titre | Anthropic, par Claude Code | Au clic sur « Faire le rapport » |
| Rapport français | Anthropic, par Claude Code | Au clic sur « Traduire en anglais » |
| Polices | Google Fonts | Au chargement de la page |

Le son n'est ni enregistré ni stocké par l'application. Le serveur n'écrit aucun journal.

## 8. Tests

`npm test` lance 7 tests sur le serveur, avec Claude remplacé par une réponse fixe :

- service de la page et des fichiers statiques ;
- refus de sortir de `public/` ;
- `/api/health` ;
- réponse au fil de l'eau ;
- refus des demandes vides, mal formées ou venues d'une autre origine ;
- transmission du code d'erreur ;
- absence de Claude Code.

La page et la dictée n'ont pas de tests automatiques. Elles ont été vérifiées à la main dans Chrome 157 sous Windows.

## 9. État des vérifications

| Point | État |
| --- | --- |
| Serveur, rapport, traduction, persistance, réinitialisation | Vérifié dans Chrome sous Windows |
| Dictée au micro | Vérifiée dans une version antérieure de la page ; même code |
| Étiquettes « Moi » / « Autre » | Vérifiées avec une source de son simulée |
| Partage réel du son d'une visio | Non vérifié |
| Mac, Edge, Firefox | Non vérifié |
| Impression et PDF | Non vérifié |
| Boutons « Télécharger » | Non vérifiés |
| Discussion de plus de quelques minutes | Non vérifié |

## 10. Limites connues et pistes

- **Qualité de la transcription** : elle dépend du service vocal du navigateur ; aucune ponctuation fiable, des mots erronés.
- **Personnes à distance** : toutes étiquetées « Autre ». Les distinguer demanderait un service de reconnaissance avec séparation des voix, ou l'import de la transcription de l'outil de visio.
- **Latence** : chaque demande démarre un processus Claude Code, soit environ 2 secondes avant le premier mot.
- **Taille** : `localStorage` est limité à quelques mégaoctets par origine, ce qui suffit pour de longues discussions en texte ; la page prévient si l'écriture échoue.
- **Une seule discussion à la fois** : pas d'historique. Une liste de discussions demanderait un stockage par identifiant, par exemple IndexedDB.
- **Dépendance à internet** : la dictée et le rapport ne fonctionnent pas hors ligne.
