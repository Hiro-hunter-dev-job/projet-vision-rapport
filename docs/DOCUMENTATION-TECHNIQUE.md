# Sky-Transcript : documentation technique

Pour l'usage courant, voir le [guide utilisateur](GUIDE-UTILISATEUR.md). Ce document décrit l'architecture, le code et ses limites.

## Arborescence complète

```
projet-vision-rapport/
├── .gitattributes               Fins de ligne : LF pour .command, CRLF pour .bat
├── .gitignore                   Fichiers jamais envoyés sur git (node_modules, .env, journaux)
├── README.md                    Présentation rapide et mode d'emploi court
├── Sky-Transcript.bat           Lanceur Windows (double-clic)
├── Sky-Transcript.command       Lanceur Mac (double-clic)
├── package.json                 Nom, version, scripts « start » et « test » ; aucune dépendance
├── server.js                    Serveur local : sert la page et relaie les demandes à Claude Code
├── docs/
│   ├── GUIDE-UTILISATEUR.md     Guide pour tout le monde
│   ├── TEXTE-ESSAI.md           Discussion à lire à voix haute pour un essai, avec le rapport attendu
│   └── DOCUMENTATION-TECHNIQUE.md   Ce document
├── outils/
│   └── navigateur.js            Pilote Chrome ou Edge sans fenêtre, pour les tests de la page
├── public/                      Tout ce que le navigateur reçoit
│   ├── index.html               La page : interface, état, transcription, rapport, traduction
│   └── claude-local.js          Lien avec Claude (rapport) et avec le micro et la visio (dictée)
└── test/
    ├── page.test.js             Tests automatiques de la page, dans un vrai navigateur
    └── server.test.js           Tests automatiques du serveur
```

Il n'y a pas de dossier `node_modules`, pas de fichier de configuration caché et pas d'étape de compilation : ces quinze fichiers sont toute l'application. Le dossier `.git/`, créé par git, n'est pas montré.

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

| Fichier | Rôle |
| --- | --- |
| `server.js` | Serveur HTTP : fichiers statiques, `/api/health`, `/api/sample` |
| `public/index.html` | Interface, état, rendu, consignes envoyées à Claude |
| `public/claude-local.js` | Fournit `window.claude.use('sample')` et `window.claude.use('dictation')` |
| `test/server.test.js` | Tests du serveur (`node --test`) |
| `test/page.test.js` | Tests de la page dans Chrome ou Edge sans fenêtre |
| `outils/navigateur.js` | Lance le navigateur avec un profil temporaire, le pilote par le protocole DevTools, simule le micro |

## 3. Prérequis et lancement

- Node.js 18 ou plus récent.
- Claude Code installé et connecté (`claude`, puis `/login`). Aucune clé API : les appels passent par la session Claude Code de l'utilisateur.
- Chrome ou Edge pour la dictée. Chromium 139 ou plus récent pour la captation du son de la visio.

```bash
npm start          # lance le serveur et ouvre le navigateur
npm test           # tests du serveur et de la page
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

L'état vit dans l'objet `S`. La partie durable est écrite dans `localStorage` sous la clé `souffleur.session` à chaque phrase, à chaque correction, à l'arrêt, après le rapport, après la traduction et à la fermeture de la page. Les clés gardent le préfixe `souffleur`, ancien nom de l'application : les renommer ferait disparaître les discussions déjà enregistrées.

```json
{
  "title": "Point projet",
  "startedAt": 1796739950000,
  "elapsed": 754000,
  "segs": [ { "id": 1, "sp": "moi", "text": "Bonjour.", "at": 1200 },
            { "id": 2, "sp": "autre", "name": "Julie", "text": "Bonjour.", "at": 3400 } ],
  "report": "## En bref\n…",
  "reportEn": "## In brief\n…",
  "people": [ "Martin", "Julie" ]
}
```

- `sp` vaut `"moi"`, `"autre"` ou `null` : c'est ce que la mesure du son a trouvé, ou ce que l'utilisateur a choisi.
- `orig`, facultatif, est le texte reconnu avant le nettoyage par Claude ; il n'existe que sur les phrases que le nettoyage a changées.
- `en`, facultatif, est la traduction anglaise de la phrase faite par le volet anglais ; une chaîne vide signifie que Claude a oublié la ligne. Elle est effacée dès que `text` change.
- `name`, facultatif, est un prénom choisi à la main pour cette ligne ; il passe avant `sp` à l'affichage.
- `people` est la liste des prénoms saisis dans « Personnes à distance » (12 au plus). Avec un seul prénom, les lignes `"autre"` sans `name` l'affichent.
- Les mots à connaître sont gardés à part, sous la clé `souffleur.terms`, parce qu'ils servent à toutes les discussions ; le choix du mode haut-parleur sous `souffleur.hp`, celui du volet anglais sous `souffleur.en`.
- Les discussions rangées sont gardées chacune sous une clé `souffleur.archive.<startedAt>`, au même format.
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
| Nouvelle discussion | gestionnaire de `#b-archive` | Copie la session sous sa clé d'archive puis vide la session courante ; une discussion vide n'est pas gardée |
| Ouvrir une ancienne | gestionnaire de `#histList`, `load()` | L'archive redevient la session courante, à l'arrêt |
| Réinitialiser | gestionnaire de `#b-new` | Deux clics en moins de 5 s ; supprime la clé de stockage |

Tout ce qui efface ou remplace passe par `twice(bouton, libellé)` : le premier clic arme le bouton (rouge, 5 secondes), le second agit.

`hear(text, speaker)` ajoute une phrase si l'enregistrement est en cours. Pendant l'enregistrement, seule la ligne concernée est touchée dans la page : `hear()` ajoute une ligne, `renderPartial()` met à jour la phrase en cours, un clic sur une étiquette ou le crayon ne réécrit que sa ligne. `renderTr()`, qui redessine tout, ne sert qu'au chargement, à l'arrêt et au changement de discussion. Avant ce changement, tout était redessiné à chaque mot entendu : 91 ms par mot avec 3 000 phrases, contre 0,1 ms maintenant (mesure dans Chrome sans fenêtre). `follow()` ne fait défiler la page que si l'utilisateur était déjà en bas.

Le crayon d'une ligne (`[data-edit]`) remplace le texte par un petit formulaire : enregistrer, annuler (ou Échap), supprimer en deux clics.

### Nettoyage de la transcription

`cleanTr()`, lancé par « Nettoyer la transcription » une fois l'enregistrement arrêté, envoie les phrases à Claude par lots de 120 (`LOT`), l'un après l'autre, au format `numéro| texte`. La consigne demande la ponctuation, les majuscules et la correction des mots manifestement mal reconnus, sans reformuler, résumer, ajouter ni supprimer ; elle transmet les mots à connaître.

La réponse n'est jamais crue sur parole. Une ligne n'est remplacée que si :

- elle revient avec son numéro (une ligne oubliée garde son texte) ;
- la phrase n'a été ni modifiée ni supprimée par l'utilisateur pendant l'attente ;
- sa longueur reste proche de l'original (entre 0,6 fois moins 5 caractères et 1,5 fois plus 20) : au-delà, c'est un résumé ou une réécriture, et l'original est gardé.

Le texte d'avant est rangé dans `orig` et affiché au survol. « Revenir au texte d'origine » le rétablit partout. Si un lot échoue, les lots déjà faits restent appliqués et le message le dit. Une réponse sans aucune ligne au bon format est une erreur.

Limite connue : le nettoyage ne déplace pas de mots d'une ligne à l'autre. Une phrase coupée en deux lignes par la reconnaissance vocale peut donc recevoir une ponctuation fausse en fin de ligne.

### Volet anglais

« Traduire en anglais » (`#b-tren`) ouvre un volet à droite : chaque ligne `.seg` reçoit une cinquième case `.en`, et la page s'élargit (`#live.wide`). Sous 820 px de large, la case passe sous la phrase. Le choix est retenu sous `souffleur.en`.

Volet ouvert, `enPump()` envoie à Claude les phrases sans traduction (`en` absent), par lots de 60 (`ENLOT`), au même format `numéro| texte` que le nettoyage, avec les trois phrases précédentes pour le contexte et les mots à connaître. Une seule demande à la fois ; pendant l'enregistrement, `enSoon()` espace les demandes d'au moins 5 secondes (`ENGAP`), si bien que les phrases arrivées entre-temps partent ensemble. Enregistrement arrêté, il n'y a pas d'attente.

- Une ligne absente de la réponse reçoit `en: ""` (affichée « — ») pour ne pas être redemandée sans fin.
- Une phrase modifiée ou supprimée pendant l'attente est ignorée ; corriger, nettoyer ou rétablir une phrase efface son `en`, et elle est retraduite.
- Après une erreur, nouvel essai 20 secondes plus tard ; à la troisième erreur de suite, la traduction s'arrête (`enHalt`) et le bouton « Réessayer » apparaît.
- Volet fermé, rien n'est envoyé ; les traductions restent dans la discussion.

Cette traduction n'utilise pas `S.busy` : elle tourne en fond pendant un nettoyage ou un rapport (le serveur accepte 4 demandes à la fois).

### Rapport et traduction

`makeReport()` envoie une consigne unique à `/api/sample` : les règles (ne rien inventer, corriger les erreurs évidentes de reconnaissance, ne pas écrire les étiquettes entre crochets), la liste des personnes à distance et les mots à connaître s'ils sont remplis, les sept rubriques attendues, puis la transcription avec l'heure et l'étiquette de chaque ligne (Moi, Autre ou un prénom). `translate()` envoie le rapport français avec la consigne de garder la même mise en forme.

Si l'utilisateur change de discussion pendant que Claude écrit, la réponse est ignorée : chaque appel retient le `startedAt` de départ et le compare à l'arrivée.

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
| `onPartial`, `onFinal`, `onState` | Texte provisoire, phrase finale `{ text, speaker }`, état `listening`, `retrying` ou `idle` |
| `setLang(code)`, `lang` | Langue de reconnaissance |
| `canVisio`, `addVisio()`, `stopVisio()`, `onVisio`, `visio` | Captation du son de la visio |
| `canRaw`, `addRaw()`, `stopRaw()`, `onRaw`, `raw` | Mode haut-parleur : micro ouvert sans réduction du bruit |

Le navigateur arrête l'écoute de lui-même après un silence. Tant que le micro est voulu, `onend` relance une nouvelle écoute après 250 ms.

En cas de panne du service vocal (internet coupé, le plus souvent), la relance ne s'arrête jamais d'elle-même :

- à partir de la 3e erreur d'affilée, l'état `retrying` est émis et l'attente entre deux essais passe de 1 à 5 secondes ;
- la page affiche alors un bandeau d'alerte fixé en bas de l'écran (`#micAlert`) et préfixe le titre de l'onglet par ⚠ ;
- l'écoute est jugée rétablie quand une parole arrive ou qu'elle tient 4 secondes sans erreur : l'état `listening` est émis sans la marque `fragile`, et l'alerte disparaît ;
- un refus du micro ou un micro absent arrête l'écoute et émet `idle` avec `reason` (`not_granted`, `no_microphone`), que la page affiche aussi dans le bandeau.

Avant ce changement, la relance s'arrêtait après 6 erreurs sans aucun message : le chrono tournait, plus rien ne s'écrivait.

### Captation du son de la visio

`addVisio()` :

1. demande le son partagé par `getDisplayMedia` (onglet ou écran, avec audio) ;
2. ouvre le micro par `getUserMedia` avec annulation d'écho ;
3. mélange les deux dans un `AudioContext` vers une piste unique ;
4. relance la reconnaissance sur cette piste avec `SpeechRecognition.start(MediaStreamTrack)`.

Deux reconnaissances en parallèle, une par source, ne fonctionnent pas : lors des essais, une seule recevait des résultats. D'où le mélange en une piste.

### Mode haut-parleur

Par défaut, `SpeechRecognition.start()` laisse le navigateur ouvrir le micro, avec ses filtres ; la page ne peut pas les régler. Une voix qui sort d'un téléphone ou d'une enceinte est alors souvent effacée comme un bruit de fond.

`addRaw()` ouvre le micro par `getUserMedia` avec `echoCancellation: false` et `noiseSuppression: false` (`autoGainControl` reste actif pour remonter un son faible), puis relance la reconnaissance sur cette piste avec `SpeechRecognition.start(MediaStreamTrack)`, comme pour la visio. D'où la même exigence : Chromium 139 ou plus récent (`canRaw`).

- Le mode et la captation de la visio s'excluent : démarrer l'un arrête l'autre. La visio garde son propre micro avec annulation d'écho, nécessaire quand le son sort des haut-parleurs.
- La page retient le choix sous la clé `souffleur.hp` : `run()` rouvre le micro en mode haut-parleur à chaque enregistrement, `stop()` le rend.
- Ce mode ne donne pas d'étiquette « Moi » / « Autre » : il n'y a qu'une source de son.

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
| Transcription et mots à connaître | Anthropic, par Claude Code | Au clic sur « Nettoyer la transcription » |
| Chaque phrase, les trois précédentes et les mots à connaître | Anthropic, par Claude Code | Au fur et à mesure, tant que le volet anglais est ouvert |
| Transcription, titre, prénoms et mots à connaître | Anthropic, par Claude Code | Au clic sur « Faire le rapport » |
| Rapport français | Anthropic, par Claude Code | Au clic sur « Traduire en anglais » |
| Polices | Google Fonts | Au chargement de la page |

Le son n'est ni enregistré ni stocké par l'application. Le serveur n'écrit aucun journal.

## 8. Tests

`npm test` lance 21 tests, avec Claude remplacé par un faux.

**Serveur** (`test/server.test.js`, 7 tests) :

- service de la page et des fichiers statiques ;
- refus de sortir de `public/` ;
- `/api/health` ;
- réponse au fil de l'eau ;
- refus des demandes vides, mal formées ou venues d'une autre origine ;
- transmission du code d'erreur ;
- absence de Claude Code.

**Page** (`test/page.test.js`, 14 tests) dans un vrai navigateur, sans fenêtre :

- écriture des phrases dites ou tapées, et conservation après rechargement ;
- panne du micro : alerte, puis reprise toute seule ;
- micro refusé en cours de route ;
- correction et suppression d'une phrase, étiquettes et prénoms ;
- nettoyage de la transcription : correction, texte d'origine gardé, ligne oubliée ou réponse trop longue refusées, mots à connaître transmis ;
- nettoyage d'une longue transcription par lots ;
- volet anglais : rien ne part volet fermé, traduction en face, phrase suivante traduite seule, retraduction après correction, téléchargement dans les deux langues ;
- rapport, traduction, deux clics pour les refaire ;
- discussions précédentes : garder, rouvrir, supprimer ;
- changement de discussion pendant la rédaction du rapport ;
- boutons « Télécharger » ;
- feuille d'impression et fabrication du PDF ;
- mode haut-parleur : réglages de la piste donnée à la reconnaissance, choix retenu ;
- vitesse avec 3 000 phrases.

`outils/navigateur.js` lance Chrome (ou Edge) avec `--headless=new` et un profil temporaire, puis le pilote par le protocole DevTools à travers le `WebSocket` intégré à Node : aucune dépendance. Le profil temporaire garantit que les tests ne voient ni les discussions ni le micro de l'utilisateur. La reconnaissance vocale est remplacée par un faux (`window.__sr`) que le test commande : `dire(texte)`, `couper(erreur)`, `panne`. Le micro lui-même est un faux périphérique du navigateur (`--use-fake-device-for-media-stream`).

- Choisir le navigateur : `NAVIGATEUR=edge npm test` ou `NAVIGATEUR=chrome npm test` ; `BROWSER_BIN` donne un chemin précis.
- Sans Chrome ni Edge, ou avec Node plus ancien que 22, les tests de la page sont sautés ; ceux du serveur tournent toujours.

## 9. État des vérifications

État au 9 décembre 2026.

| Point | État |
| --- | --- |
| Serveur | Tests automatiques |
| Écriture, conservation, correction, prénoms, historique, rapport, traduction, confirmations | Tests automatiques dans Chrome et Edge sous Windows, micro simulé |
| Alerte et reprise après une panne du micro | Tests automatiques avec une panne simulée ; pas essayé avec une vraie coupure d'internet |
| Boutons « Télécharger » | Tests automatiques dans Chrome et Edge |
| Impression et PDF | Feuille d'impression testée automatiquement ; un PDF fabriqué par Chrome a été relu à l'œil (en-tête, encadré, tableau, rubriques) |
| Vitesse sur une longue discussion | Mesurée avec 3 000 et 6 000 phrases simulées : 0,1 ms par mot entendu, 4 à 8 ms par phrase |
| Dictée au vrai micro | Vérifiée dans une version antérieure ; la relance après erreur a changé depuis et n'a été rejouée qu'avec le micro simulé |
| Nettoyage de la transcription | Tests automatiques avec un faux Claude, plus un essai réel sur 9 phrases abîmées le 9 décembre 2026 : ponctuation remise, « carime » corrigé en « Karim », rien d'ajouté, réponse en 3 secondes. Pas essayé sur une vraie longue discussion |
| Mode haut-parleur | Test automatique dans Chrome et Edge : le micro est bien ouvert sans réduction du bruit ni annulation d'écho. Essayé par l'utilisateur avec un téléphone : fonctionne « à peu près » |
| Vraie réunion d'une heure ou plus au micro | Non vérifié : seul le service vocal réel dira s'il tient la durée |
| Étiquettes « Moi » / « Autre » | Vérifiées avec une source de son simulée |
| Partage réel du son d'une visio | Non vérifié : la fenêtre de partage du navigateur demande un choix humain |
| Mac | Non vérifié |
| Firefox (page sans micro) | Non vérifié |

## 10. Limites connues et pistes

- **Qualité de la transcription** : elle dépend du service vocal du navigateur ; aucune ponctuation fiable, des mots erronés. Le nettoyage par Claude et les mots à connaître la rattrapent après coup, pas pendant l'enregistrement ; les phrases se corrigent aussi à la main.
- **Personnes à distance** : la mesure du son ne distingue que le micro et la visio. Les prénoms s'attribuent à la main. Les distinguer automatiquement demanderait un service de reconnaissance avec séparation des voix, ou l'import de la transcription de l'outil de visio.
- **Volet anglais** : chaque demande démarre un processus Claude Code. Sur une heure de réunion, cela peut faire plusieurs centaines de demandes ; la part de l'abonnement que cela consomme n'a pas été mesurée. La traduction se fait ligne par ligne : une phrase coupée en deux lignes est traduite en deux morceaux.
- **Latence** : chaque demande démarre un processus Claude Code, soit environ 2 secondes avant le premier mot.
- **Taille** : `localStorage` est limité à quelques mégaoctets par origine, pour la discussion en cours et toutes les discussions rangées. C'est assez pour des dizaines de longues discussions en texte ; la page prévient si l'écriture échoue. Passer à IndexedDB lèverait cette limite.
- **Historique propre au navigateur** : les discussions rangées ne se retrouvent ni dans un autre navigateur ni sur un autre ordinateur, et disparaissent si l'on efface les données du site.
- **Dépendance à internet** : la dictée et le rapport ne fonctionnent pas hors ligne.
