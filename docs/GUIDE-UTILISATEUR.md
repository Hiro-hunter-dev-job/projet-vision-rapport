# Sky-Transcript : le guide pour tout le monde

Ce guide explique à quoi sert Sky-Transcript et comment s'en servir, sans vocabulaire technique. Pour le fonctionnement interne, voir la [documentation technique](DOCUMENTATION-TECHNIQUE.md).

## 1. À quoi sert Sky-Transcript

Sky-Transcript est un preneur de notes automatique pour tes réunions et tes appels. Il fait trois choses :

1. **Il écrit ce qui se dit**, phrase après phrase, pendant que les gens parlent.
2. **Il garde ce texte** à l'écran, même si tu fermes la page par erreur.
3. **Il rédige un rapport** de la discussion quand tu le demandes, puis le traduit en anglais si tu le veux.

Il n'enregistre pas le son. Il ne garde que le texte.

## 2. Ce qu'il te faut

| Il faut | Pourquoi |
| --- | --- |
| Un ordinateur Windows ou Mac | Sky-Transcript tourne sur ton ordinateur, pas sur un site internet |
| Le navigateur Chrome (ou Edge) | C'est lui qui transforme la voix en texte |
| Un micro | Celui de l'ordinateur suffit |
| Une connexion internet | Pour la reconnaissance de la voix et pour le rapport |
| Node.js | Le petit moteur qui fait tourner Sky-Transcript |
| Claude Code, avec un compte Claude | C'est lui qui rédige le rapport et la traduction |

## 3. Installer (une seule fois)

1. **Installe Node.js** : va sur https://nodejs.org, télécharge la version proposée et installe-la comme n'importe quel logiciel.
2. **Installe Claude Code et connecte-toi** : suis la page officielle https://claude.com/claude-code. Une fois installé, ouvre un terminal, tape `claude`, puis `/login`, et connecte-toi avec ton compte Claude.
3. **Récupère le dossier de Sky-Transcript** et pose-le où tu veux, par exemple sur le Bureau.
4. **Sur Mac seulement, si le double-clic est refusé** : ouvre le Terminal dans le dossier et tape `chmod +x Sky-Transcript.command`. Si le Mac refuse encore, fais un clic droit sur le fichier puis « Ouvrir ».

## 4. Lancer Sky-Transcript

- **Sur Windows** : double-clique sur `Sky-Transcript.bat`.
- **Sur Mac** : double-clique sur `Sky-Transcript.command`.

Une fenêtre noire s'ouvre : c'est le moteur de Sky-Transcript. Laisse-la ouverte. La page de Sky-Transcript s'ouvre ensuite toute seule dans ton navigateur, à l'adresse http://127.0.0.1:4173/.

Si la page s'ouvre dans un autre navigateur que Chrome ou Edge, copie cette adresse et colle-la dans Chrome.

Pour arrêter Sky-Transcript, ferme la fenêtre noire.

## 5. Se servir de Sky-Transcript, pas à pas

### Étape 1 : démarrer

Sur l'écran « Nouvelle discussion » :

1. Écris un titre si tu veux, par exemple « Point avec Martin ». Ce n'est pas obligatoire.
2. Clique sur **« Démarrer l'enregistrement »**.

La première fois, Chrome demande l'autorisation d'utiliser le micro : réponds « Autoriser ».

### Étape 2 : pendant la discussion

- Le bouton du micro indique **« Micro actif »** et le chrono tourne.
- Chaque phrase s'ajoute à la **transcription**, avec l'heure à laquelle elle a été dite. La phrase en cours s'affiche en gris pendant qu'elle est prononcée.
- La page descend toute seule pour suivre la dernière phrase. Si tu remontes pour relire, elle ne bouge plus.
- Tu peux **ajouter une phrase à la main** dans la case sous la transcription.
- Si la discussion est en anglais, choisis **English** dans la petite liste à côté du micro.
- Pour **corriger une phrase** mal écrite, clique sur le crayon au bout de sa ligne : tu peux réécrire le texte, ou supprimer la phrase (deux clics).

**Si le micro n'écrit plus** (internet coupé, par exemple), un bandeau rouge apparaît en bas de l'écran et le titre de l'onglet commence par ⚠. Tu n'as rien à faire : l'écoute repart toute seule dès que la connexion revient. En attendant, tu peux taper les phrases.

### La traduction anglaise en face (facultative)

Au-dessus de la transcription, clique sur **« Traduire en anglais »**. Un volet s'ouvre à droite : chaque phrase française a sa traduction anglaise en face, sur la même ligne.

- Les phrases déjà écrites sont traduites tout de suite ; les suivantes le sont au fur et à mesure, quelques secondes après avoir été dites.
- Une phrase corrigée au crayon ou nettoyée est retraduite toute seule.
- « Télécharger » et « Copier » donnent alors la transcription dans les deux langues.
- Le volet reste ouvert pour tes prochaines discussions. **« Traduction anglaise : fermer »** le referme ; les traductions déjà faites sont gardées.
- **Tant que le volet est ouvert, chaque phrase est envoyée à Claude dès qu'elle est écrite.** Volet fermé, rien ne part.
- Sur un écran étroit, la traduction s'affiche sous la phrase au lieu d'être à droite.
- Si Claude ne répond pas trois fois de suite, la traduction s'arrête et un bouton « Réessayer » apparaît dans le volet.

Chaque traduction utilise ton abonnement Claude. Pour une réunion longue, si tu n'as pas besoin de l'anglais en direct, ouvre le volet seulement à la fin : tout est alors traduit en une ou deux demandes.

### Étape 3 : arrêter

Clique sur **« Arrêter l'enregistrement »**. Le micro se coupe et la transcription reste affichée. Tu peux reprendre plus tard avec **« Reprendre l'enregistrement »**.

### Étape 4 (facultative) : nettoyer la transcription

La reconnaissance vocale écrit sans ponctuation et se trompe sur certains mots. Une fois l'enregistrement arrêté, clique sur **« Nettoyer la transcription »** : Claude relit chaque phrase, remet la ponctuation et les majuscules, et corrige les mots manifestement mal entendus.

- Il n'ajoute rien, ne résume rien et ne reformule pas : il garde tes mots, même les hésitations.
- Le texte d'origine est gardé. Survole une phrase pour le voir. **« Revenir au texte d'origine »** (deux clics) annule le nettoyage.
- Pour une longue discussion, le nettoyage avance par paquets et affiche où il en est.
- Une phrase que la reconnaissance vocale a coupée en deux lignes peut recevoir une ponctuation maladroite : reprends-la avec le crayon.

**Les mots à connaître.** Au-dessus de la transcription, la case **« Mots à connaître »** reçoit les noms propres, les sigles et les termes de ton métier, séparés par des virgules (par exemple : Karim, Sky-Transcript, clôture annuelle). Claude les écrit alors correctement, dans le nettoyage comme dans le rapport, même si la reconnaissance vocale les a déformés. Tu les écris une fois : la liste sert à toutes tes discussions.

### Étape 5 : faire le rapport

1. Clique sur **« Faire le rapport »**. Il arrive en quelques secondes.
2. Clique sur **« Traduire en anglais »** si tu veux la version anglaise. Deux onglets, Français et English, permettent de passer de l'une à l'autre.

Rien n'est rédigé tant que tu n'as pas cliqué : c'est toujours à ta demande.

Tu peux refaire le rapport ou la traduction. Comme le nouveau remplace l'ancien, il faut cliquer deux fois sur « Refaire ».

### Étape 6 : garder ou partager

| Bouton | Ce qu'il fait |
| --- | --- |
| Copier | Met le texte dans le presse-papiers, pour le coller dans un e-mail |
| Télécharger | Enregistre un fichier texte sur ton ordinateur |
| Imprimer / PDF | Ouvre la fenêtre d'impression ; choisis « Enregistrer au format PDF » pour obtenir un PDF |

Les boutons « Copier » et « Télécharger » existent pour la transcription et pour le rapport.

## 6. Ce que contient le rapport

Le rapport est écrit pour quelqu'un qui n'était pas là. Il suit toujours le même ordre :

1. **En bref** : l'essentiel en quelques phrases.
2. **Participants** : les personnes dont le nom a été prononcé.
3. **Décisions** : ce qui a été décidé.
4. **Actions à faire** : un tableau « Qui, Quoi, Pour quand ».
5. **Points abordés** : les sujets, regroupés par thème.
6. **Questions en suspens** : ce qui est resté sans réponse.
7. **À vérifier** : les passages mal entendus. Cette partie n'apparaît que s'il y en a.

Le rapport ne rapporte que ce qui a été dit. Quand une information manque, il écrit « à préciser » au lieu d'inventer.

## 7. Capter la voix des personnes à distance

Par défaut, Sky-Transcript n'entend que ton micro. Si tu es en visio avec un casque, il n'entend donc pas les autres.

Pour avoir toute la conversation :

1. Ouvre ta visio, de préférence dans un onglet de Chrome.
2. Dans Sky-Transcript, démarre l'enregistrement.
3. Clique sur **« Capter aussi la voix des autres »**.
4. Dans la fenêtre de Chrome, choisis l'onglet de la visio (ou l'écran entier) et **coche « Partager aussi l'audio »**.

Sans cette case cochée, Sky-Transcript ne reçoit aucun son et te demande de recommencer.

### Quand la voix sort d'un téléphone ou d'une enceinte

Si la personne te parle par un téléphone en haut-parleur posé près de l'ordinateur, le micro l'entend souvent mal : il est réglé pour garder ta voix et effacer le reste, qu'il prend pour du bruit.

Clique sur **« Mode haut-parleur »** : le micro écoute alors sans ce nettoyage. Pose le téléphone tout près du micro, volume au maximum. En contrepartie, les bruits de la pièce sont eux aussi mieux entendus.

- Le choix est retenu : le mode se remet tout seul aux enregistrements suivants. Un nouveau clic sur le bouton revient au micro ordinaire.
- Si l'appel peut se passer sur l'ordinateur, « Capter aussi la voix des autres » reste préférable : le son est pris directement, sans passer par le micro. Les deux ne s'utilisent pas en même temps.
- Le bouton n'apparaît que dans Chrome ou Edge récents (version 139 ou plus).

## 8. Savoir qui parle

À gauche de chaque phrase, une petite étiquette indique qui a parlé :

| Étiquette | Signification |
| --- | --- |
| Moi | Le son venait de ton micro |
| Autre | Le son venait de la visio |
| — | Sky-Transcript ne sait pas |

Sky-Transcript ne reconnaît pas les voix. Il regarde seulement d'où vient le son, et seulement quand « Capter aussi la voix des autres » est activé. Sans ce bouton, toutes les lignes portent un tiret.

Pour corriger, touche l'étiquette : elle passe de « — » à « Moi », puis « Autre ».

### Nommer les personnes à distance

Au-dessus de la transcription, la case **« Personnes à distance »** accepte des prénoms séparés par des virgules.

- **Un seul prénom** (tu parles avec Martin) : toutes les lignes « Autre » affichent « Martin », et le rapport l'appelle par son prénom.
- **Plusieurs prénoms** : les lignes venues de la visio restent « Autre ». Touche l'étiquette d'une ligne pour faire défiler les choix : « — », « Moi », « Autre », puis chaque prénom.

C'est toi qui attribues : Sky-Transcript ne sait pas distinguer deux voix à distance.

## 9. Garder une discussion, en démarrer une autre, tout effacer

Le bouton **« Nouvelle discussion »** range la discussion affichée et te ramène à l'écran de départ. Elle apparaît alors dans la liste **« Discussions précédentes »**, avec son titre, sa date et sa durée. Dans cette liste :

- **« Ouvrir »** la réaffiche, avec sa transcription et son rapport ;
- **« Supprimer »** l'efface pour de bon (deux clics).

Les discussions sont gardées dans ton navigateur, sur cet ordinateur. Si le navigateur manque de place, la page te prévient : télécharge ce qui compte et supprime d'anciennes discussions.

Le bouton **« Réinitialiser »**, lui, efface la discussion affichée sans la ranger : transcription, rapport, traduction et titre.

Comme c'est définitif, il faut cliquer deux fois : au premier clic, le bouton devient rouge et affiche « Cliquer encore pour tout effacer ». Si tu ne recliques pas dans les 5 secondes, rien n'est effacé.

Si tu veux seulement passer à autre chose, utilise plutôt « Nouvelle discussion ».

## 10. Confidentialité : où vont tes paroles

| Quoi | Où ça va |
| --- | --- |
| Le son du micro et de la visio | Chez Google (avec Chrome) ou Microsoft (avec Edge), qui le transforment en texte |
| Le texte de la discussion | Il reste dans ton navigateur, sur ton ordinateur |
| Le texte, quand tu cliques sur « Nettoyer », « Faire le rapport » ou « Traduire » | Chez Anthropic, l'éditeur de Claude, qui fait le travail demandé |
| Chaque phrase, tant que le volet « Traduction anglaise » est ouvert | Chez Anthropic, au fur et à mesure |
| Le son lui-même | Il n'est enregistré nulle part par Sky-Transcript |

À retenir :

- **Le micro écrit tout ce qu'il entend**, y compris les conversations voisines dans la pièce.
- **Pour un échange très confidentiel**, coupe le micro et tape les phrases à la main : rien ne part alors chez Google ou Microsoft.
- **Enregistrer quelqu'un sans son accord est interdit en France** (article 226-1 du Code pénal). Sky-Transcript ne te le demande pas, mais prévenir les personnes reste ta responsabilité.

## 11. Problèmes fréquents

| Ce que tu vois | Ce qu'il faut faire |
| --- | --- |
| Un bandeau rouge « Le micro n'écrit plus rien » | La connexion internet est coupée ou le service vocal ne répond pas. L'écoute repart toute seule ; en attendant, tape les phrases |
| « Micro : démarrage… » qui dure | Un autre onglet Sky-Transcript utilise déjà le micro. Ferme-le : celui-ci démarrera tout seul |
| Aucune phrase ne s'écrit | Vérifie que l'enregistrement est démarré, que le bouton indique « Micro actif » et que tu es dans Chrome ou Edge |
| La voix d'un téléphone en haut-parleur ne s'écrit pas | Active le « Mode haut-parleur » (chapitre 7), téléphone tout près du micro et volume au maximum |
| Il manque la voix des autres | Utilise « Capter aussi la voix des autres » (chapitre 7) |
| « Aucun son partagé » | Recommence le partage en cochant « Partager aussi l'audio » |
| « Micro refusé » | Clique sur le cadenas à gauche de l'adresse, dans Chrome, et autorise le micro |
| « Claude est indisponible » | Claude Code n'est pas installé ou pas connecté : ouvre un terminal, tape `claude` puis `/login`, et relance Sky-Transcript |
| « Trop de demandes » | Attends une minute et recommence |
| La page ne s'ouvre pas | Vérifie que la fenêtre noire est toujours ouverte, puis va sur http://127.0.0.1:4173/ |
| Des mots sont mal écrits | C'est normal : la reconnaissance vocale se trompe parfois. Utilise « Nettoyer la transcription » après l'arrêt, remplis « Mots à connaître », ou corrige une phrase avec le crayon au bout de la ligne ; le rapport corrige aussi les erreurs évidentes et signale les passages douteux |
| J'ai rechargé la page | Rien n'est perdu : la discussion est toujours là. Clique sur « Reprendre l'enregistrement » |

## 12. Petit lexique

- **Transcription** : le texte de ce qui a été dit, mot pour mot.
- **Rapport** : le résumé organisé de la discussion.
- **Onglet** : une page ouverte dans le navigateur.
- **Visio** : un appel vidéo (Meet, Teams, Zoom…).
- **Fenêtre noire** : le terminal, qui fait tourner Sky-Transcript tant qu'il est ouvert.
- **Claude** : l'intelligence artificielle d'Anthropic qui rédige le rapport.
