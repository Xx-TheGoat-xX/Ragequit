# RAGEQUIT

Un jeu de plateforme 2D fait pour énerver. 3 mondes, 30 niveaux, 0 pitié.

Chaque niveau cache des pièges qui te tuent la première fois. On ne les évite pas au réflexe : on les évite parce qu'on sait qu'ils arrivent. Tu vas mourir. Beaucoup.

## Jouer

Aucune installation : ouvre `index.html` dans un navigateur.

Le jeu tient en deux fichiers :

- `index.html` : la page, le canvas et les boutons tactiles ;
- `game.js` : tout le reste (physique, niveaux, rendu, sons).

## Commandes

| Action | Clavier | Mobile |
|---|---|---|
| Bouger | ← → ou Q D (A D en QWERTY) | boutons ◀ ▶ |
| Sauter | ↑, Z (W en QWERTY) ou Espace | bouton saut |
| Recommencer le niveau | R | — |
| Retour au menu | Échap | — |

Un saut court s'obtient en relâchant la touche tôt, un saut long en la gardant appuyée. Certains pièges ne se passent qu'avec un petit saut.

Au menu :

- **Espace** : continuer ;
- **N** : nouvelle partie ;
- **1**, **2**, **3** : aller directement à un monde déjà débloqué.

## Les mondes

1. **La ville** : une ville futuriste néon où l'on saute de toit en toit. Contrôles inversés, plateformes qui s'enfuient, blocs invisibles, presses, gravité inversée.
2. **Le désert** : des dunes, des vers des sables géants, des pigeons qui visent ton point d'atterrissage, des murs qui poussent, des tempêtes, des mirages et de faux écrans de pause.
3. **L'espace** : une station et un champ d'astéroïdes. Basse gravité capricieuse, météorites, portes de sas, un clone qui te poursuit, des lasers, des portails, de l'oxygène limité et un compte à rebours truqué.

## Codes secrets

À taper n'importe quand avec les flèches et les lettres :

- ↑ ↑ ↓ ↓ ← → ← → **B A** : aller au monde 2 ;
- ↑ ↑ ↓ ↓ ← → ← → **A B** : aller au monde 3.

## Sauvegarde

La progression est enregistrée dans le navigateur (`localStorage`) : niveau en cours, meilleur niveau atteint, nombre de morts et temps de jeu.

## Pour les développeurs

Les niveaux sont dans le tableau `LEVELS` de `game.js`. Le monde 2 et le monde 3 y sont ajoutés avec `LEVELS.push(...)`.

Chaque niveau est un objet avec :

- `world` : le numéro du monde (1 si absent) ;
- `name`, `intro` : le titre et le message d'accueil ;
- `width` : la largeur du niveau en pixels ;
- `build()` : renvoie la liste des objets (sols, pics, dangers, objectif…) ;
- `tick(p, s, dt)` : appelée à chaque image, déclenche les pièges selon la position du joueur `p` (`s` garde l'état des pièges) ;
- `onJump(p, s)` : optionnelle, appelée à chaque saut.

Le moteur tourne à pas fixe (1/120 s). Pour qu'un piège reste juste, vérifie qu'il tue quelqu'un qui ne le connaît pas et qu'il laisse passer quelqu'un qui le connaît, avec une marge raisonnable.
