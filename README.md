# Relic Rush 3D

A 3D endless jungle temple runner built with **React**, **Three.js**, **TypeScript**, and **Tailwind CSS**—featuring rigged `.glb` explorers, risk-vs-reward bridge gauntlets, four superpowers, and synthesized Web Audio SFX.

**[Play Live Demo](https://zaderugved30-hue.github.io/relic-rush-3d/)**

## Features
- **3-Lane Procedural Temple World:** Mossy stone flagstones, ancient pillars, flickering torches, jungle mist, and object pooling for smooth 60 FPS gameplay.
- **Risk vs. Reward Paths:** Elevated amber-lit stone bridges spawn periodically with denser obstacles, **3x Gold Relics**, and a guaranteed Superpower Orb at the end.
- **4 Collectible Superpowers:**
  - **Relic Magnet (8s):** Pulls nearby coins across all 3 lanes.
  - **Stone Shield (10s):** Absorbs and shatters one fatal obstacle hit.
  - **Temple Dash (5s):** 1.8x burst speed with temporary invincibility.
  - **2x Multiplier (12s):** Doubles score and relic gains.
- **3 Playable Rigged 3D Explorers:**
  - **Kael** *(Explorer)* — Balanced stats.
  - **Zara** *(Shadow Runner)* — +25% Magnet pull radius.
  - **Bram** *(Relic Guardian)* — +3s Stone Shield duration.
- **Custom `.glb` Model Upload:** Swap any character's 3D model directly from the Main Menu or Settings (persisted locally via IndexedDB).
- **Web Audio SFX:** Synthesized chimes, jump whooshes, slide scrapes, and collision hits with an in-game mute toggle.

## Controls
- **PC:** `Arrow Keys` or `WASD` to move, jump, and slide; `Space` or `Esc` to pause.
- **Mobile:** Swipe Left / Right / Up / Down anywhere on screen.

## Tech Stack
- React + TypeScript + Vite
- Three.js (`GLTFLoader`, `SkeletonUtils`, `AnimationMixer`, procedural PBR textures)
- Tailwind CSS
- Web Audio API + IndexedDB + `localStorage`

## Run Locally
```bash
git clone [https://github.com/zaderugved30-hue/relic-rush-3d.git](https://github.com/zaderugved30-hue/relic-rush-3d.git)
cd relic-rush-3d
npm install
npm run dev
```
