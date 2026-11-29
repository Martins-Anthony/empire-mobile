# ⚔️ Empire Mobile

Jeu de stratégie **4X solo** (inspiré Civilization / Age of Empires), **pensé d'abord pour le téléphone** : installez-le sur votre écran d'accueil (PWA) et jouez en plein écran, même hors-ligne.

## 🎮 Principe

Vous dirigez un empire sur une carte hexagonale générée procéduralement. **Victoire par domination** : éliminez les 3 civilisations IA (conquérez leurs villes). Des campements barbares rôdent : rasez-les pour des bonus… mais attention à leurs renforts.

## ✨ Fonctionnalités

- Carte hexagonale procédurale (océans, côtes, plaines, prairies, déserts, toundras, collines, montagnes, forêts, ressources)
- Brouillard de guerre, caméra pinch/pan, minicarte cliquable
- Villes : population, nourriture, production, file de production (unités + bâtiments), cases travaillées automatiquement
- Unités : éclaireur, guerrier, archer, épéiste, cavalier, colon, ouvrier — points de mouvement, combat avec bonus de terrain, XP/niveaux, villes qui tirent sur les assaillants
- Ouvriers : aménagements (fermes, mines, scieries, campements, pâturages, plantations, comptoirs)
- 13 technologies en 4 ères, 6 bâtiments
- 3 civilisations IA + barbares, 3 niveaux de difficulté
- Rendu Canvas soigné : dégradés, particules, dégâts flottants, secousse d'écran, vagues animées, vignette
- Sons synthétisés en WebAudio (coupure possible)
- Sauvegarde automatique à chaque tour (localStorage) + « Continuer » au lancement
- PWA installable hors-ligne (manifest + service worker)

## 🕹️ Contrôles (mobile)

- **Toucher** une unité/ville pour la sélectionner
- Cases **bleues** = atteignables → toucher pour déplacer ; cases **rouges** = cibles → toucher pour attaquer (archers à distance 2)
- **Glisser** = déplacer la carte, **pincer** = zoomer
- Barre du bas : actions contextuelles (fonder une ville, aménager, dormir, licencier) + **⏭️ Fin du tour**
- Barre du haut : or, science, recherche (🌐), menu ☰

## 🚀 Lancer le projet

```bash
npm install
npm run dev        # serveur de dev (http://localhost:5173)
npm run build      # build de production dans dist/
npm run preview    # sert le build
npm run sim        # simulation headless IA vs IA (tests de logique)
npm run icons      # régénère les icônes PNG de la PWA
```

Pour jouer sur téléphone en local : `npm run dev -- --host` puis ouvrez l'IP affichée sur votre mobile (même réseau). Pour la PWA hors-ligne : servez `dist/` (HTTPS requis, ou GitHub Pages).

## 🧱 Architecture

```
src/core/    logique pure (testable sans DOM, aucune dépendance navigateur)
  rng.ts       PRNG + bruit de valeur (génération procédurale)
  hex.ts       maths hexagonales (axiales, wrap horizontal)
  mapgen.ts    génération de la carte
  data.ts      tables : terrains, unités, bâtiments, technologies, ressources
  rules.ts     rendements, déplacements (BFS), combat, vision, villes
  actions.ts   actions joueur/IA (déplacer, attaquer, fonder, produire…)
  ai.ts        IA des civilisations + barbares
  sim.ts       orchestration d'un tour, économie, victoire
  state.ts     création de partie, sérialisation
src/ui/      interface (navigateur uniquement)
  render.ts    rendu Canvas (carte pré-rendue, brouillard, unités, particules, minicarte)
  input.ts     tactile : tap, drag, pinch, molette
  hud.ts       barres, panneaux (ville, technologies), modales, toasts
  audio.ts     effets sonores WebAudio
  storage.ts   sauvegarde localStorage
  main.ts      contrôleur + boucle de jeu
scripts/simulate.ts   tests headless (IA vs IA multi-seeds + parcours joueur)
```

## 🗺️ Feuille de route

- [ ] Unités navales et batailles maritimes
- [ ] Plus de conditions de victoire (scientifique, culturelle…)
- [ ] Cartes plus grandes, scénarios
- [ ] **Multijoueur** (rooms en temps réel, tour par tour asynchrone)
- [ ] Compte/classements et sauvegardes cloud

## 📄 Licence

MIT
