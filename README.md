# Sky-Transcript

Écrit toute une discussion en direct, la garde à l'écran, puis en fait le rapport en français et sa traduction en anglais quand on le demande.

Version locale, pour Mac et Windows, partie de l'artefact « Souffleur » de claude.ai puis simplifiée : plus de préparation commerciale, plus de réponses soufflées.

## Documentation

- [Guide pour tout le monde](docs/GUIDE-UTILISATEUR.md) : à quoi sert Sky-Transcript et comment s'en servir, pas à pas.
- [Texte d'essai](docs/TEXTE-ESSAI.md) : une discussion à lire à voix haute pour essayer l'application, avec le rapport attendu.
- [Documentation technique](docs/DOCUMENTATION-TECHNIQUE.md) : arborescence, architecture, serveur, micro, données, tests, limites.

## Ce qu'il faut sur l'ordinateur

1. **Node.js** 18 ou plus récent : https://nodejs.org
2. **Claude Code**, installé et connecté (lancer `claude` dans un terminal, puis `/login`). Sky-Transcript passe par lui pour le rapport et la traduction : pas de clé API, les demandes comptent dans ton abonnement Claude.
3. **Chrome ou Edge** pour le micro. Dans Firefox, la page marche mais sans micro : on tape les phrases.

## Lancer

- **Windows** : double-clic sur `Sky-Transcript.bat`
- **Mac** : double-clic sur `Sky-Transcript.command`. La toute première fois, ouvrir le Terminal dans ce dossier et taper `chmod +x Sky-Transcript.command` (si le Mac refuse encore : clic droit, Ouvrir).
- Ou, partout : `npm start`

La page s'ouvre sur http://127.0.0.1:4173/. Si le navigateur par défaut n'est ni Chrome ni Edge, copier cette adresse dans l'un des deux. Fermer la fenêtre noire arrête Sky-Transcript.

Changer de port : `PORT=5000 npm start` (Mac) ou `set PORT=5000 && npm start` (Windows).

## Utiliser

1. **Nouvelle discussion** : un titre si tu veux, puis « Démarrer l'enregistrement ».
2. **Pendant la discussion** : chaque phrase s'écrit dans la transcription, qui s'affiche en entier. On peut aussi taper une phrase à la main.
3. **Voix des autres en visio** : cliquer sur « Capter aussi la voix des autres », choisir l'onglet de la visio (ou l'écran entier) et cocher « Partager aussi l'audio ». Indispensable avec un casque. Les phrases sont alors étiquetées « Moi » (micro) ou « Autre » (visio).
4. **Voix qui sort d'un téléphone ou d'une enceinte** : cliquer sur « Mode haut-parleur ». Le micro écoute alors sans réduction du bruit, qui efface d'ordinaire ce genre de voix. Le choix est retenu pour les enregistrements suivants. Chrome ou Edge 139 ou plus récent.
5. **Dire qui parle** : toucher l'étiquette d'une ligne (—, Moi, Autre). Pour nommer les personnes à distance, écrire leurs prénoms dans « Personnes à distance » : avec un seul prénom, les lignes « Autre » le prennent ; avec plusieurs, ils s'ajoutent aux choix de l'étiquette.
6. **Corriger une phrase** : le crayon au bout de la ligne permet de réécrire le texte ou de supprimer la phrase.
7. **Mots à connaître** : écrire dans cette case les noms propres, sigles et termes du métier. Claude les écrit correctement dans le nettoyage et le rapport. La liste sert à toutes les discussions.
8. **Traduction en face** : « Traduire en anglais », au-dessus de la transcription, ouvre à droite un volet où chaque phrase est traduite en anglais au fur et à mesure. Tant que le volet est ouvert, les phrases sont envoyées à Claude ; le bouton le referme.
9. **À la fin** : « Arrêter l'enregistrement ». Si le texte est brouillon, « Nettoyer la transcription » : Claude remet la ponctuation et corrige les mots mal entendus, sans rien ajouter ; le texte d'origine est gardé (« Revenir au texte d'origine »).
10. **Le rapport** : « Faire le rapport », puis « Traduire en anglais ». Rien n'est envoyé à Claude avant un clic sur « Nettoyer », « Faire le rapport » ou « Traduire ».
11. **Garder** : « Copier » ou « Télécharger » la transcription et le rapport (fichiers texte), ou « Imprimer / PDF » pour le rapport mis en page (choisir « Enregistrer au format PDF » dans la fenêtre du navigateur ; c'est la langue affichée qui sort).

Le rapport contient, dans cet ordre : En bref, Participants, Décisions, Actions à faire (tableau Qui / Quoi / Pour quand), Points abordés par thème, Questions en suspens, et À vérifier quand un passage de la transcription est douteux. Les onglets Français / English passent d'une langue à l'autre.

La discussion reste affichée, même après un rechargement de la page ou un redémarrage de Sky-Transcript.

- **« Nouvelle discussion »** range la discussion affichée dans « Discussions précédentes » (sur l'écran de départ), d'où on peut la rouvrir ou la supprimer.
- **« Réinitialiser »** l'efface pour de bon.
- Tout ce qui efface ou remplace (réinitialiser, supprimer une phrase ou une discussion, refaire le rapport ou la traduction) demande deux clics.

## À savoir

- **Un seul onglet à la fois** : le navigateur n'accepte qu'une écoute du micro. Si un autre onglet Sky-Transcript est ouvert avec le micro actif, le nouveau attend sans rien écrire ; la page le signale.
- **Le micro envoie l'audio chez Google (Chrome) ou Microsoft (Edge)** : c'est la reconnaissance vocale du navigateur qui écrit les phrases. Il écrit tout ce qu'il entend, y compris les conversations voisines. Pour un échange vraiment confidentiel, taper les phrases.
- **Si le micro n'écrit plus** (internet coupé, micro retiré) : un bandeau rouge s'affiche en bas de l'écran et le titre de l'onglet commence par ⚠. L'écoute repart toute seule quand le service revient.
- Le son lui-même n'est pas enregistré : seul le texte est gardé.
- La transcription est gardée dans le navigateur (sur cet ordinateur, dans ce navigateur seulement). Elle n'est envoyée à Claude (Anthropic) que pour le nettoyage, le rapport et la traduction, à ta demande. Volet anglais ouvert, chaque phrase part chez Claude dès qu'elle est écrite.
- Le serveur n'écoute que sur cet ordinateur (127.0.0.1) et refuse les appels venus d'un autre site.
- La page ne demande plus de confirmer que les participants sont prévenus (choix de l'utilisateur, 8 décembre 2026). La loi, elle, n'a pas changé : en France, capter les paroles de quelqu'un sans son accord est puni par l'article 226-1 du Code pénal. Prévenir les personnes reste à la charge de celui qui enregistre.

## Contenu du dossier

| Fichier | Rôle |
| --- | --- |
| `public/index.html` | La page : transcription, rapport, traduction |
| `public/claude-local.js` | Le lien avec Claude et le micro (reconnaissance vocale du navigateur, son de la visio) |
| `server.js` | Serveur local sans dépendance : sert la page et relaie les demandes à `claude -p` |
| `Sky-Transcript.bat`, `Sky-Transcript.command` | Lanceurs Windows et Mac |
| `test/server.test.js` | Tests du serveur |
| `test/page.test.js` | Tests de la page dans Chrome ou Edge sans fenêtre, micro simulé |
| `outils/navigateur.js` | Pilote du navigateur utilisé par les tests de la page |

`npm test` lance tous les tests (`NAVIGATEUR=edge npm test` pour les faire tourner dans Edge).

## Limites connues

- La reconnaissance vocale fait des erreurs de mots ; le rapport a pour consigne de corriger les évidentes sans rien inventer.
- Sans « Capter aussi la voix des autres », les lignes n'ont pas d'étiquette et le micro n'entend les autres que si leur voix sort des haut-parleurs.
- Le partage du son d'une visio demande Chrome 139 ou plus récent ; sur Mac, le son d'un onglet se partage, celui d'une application (Zoom, Teams) pas toujours.
- Quand deux personnes parlent en même temps, la phrase va à celle dont le son domine.
- L'application ne reconnaît pas les voix : entre plusieurs personnes à distance, c'est à toi d'attribuer les phrases.
- Le nettoyage travaille ligne par ligne : une phrase coupée en deux lignes par la reconnaissance vocale peut recevoir une ponctuation maladroite, à reprendre avec le crayon.
- Le volet anglais fait une demande à Claude toutes les 5 secondes au plus pendant l'enregistrement : la traduction arrive quelques secondes après la phrase. Ce que cela consomme de l'abonnement Claude sur une longue réunion n'a pas été mesuré.
- Le mode haut-parleur ouvre bien le micro sans réduction du bruit (testé), mais son effet réel sur une voix de téléphone n'a pas été mesuré.
- Jamais essayé en conditions réelles : le partage du son d'une vraie visio, le Mac, et une vraie réunion d'une heure au micro (voir le chapitre 9 de la documentation technique).
