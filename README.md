<div align="center">

<br />

<img src="assets/sprites/bat.png" alt="Sonar Wing Bat Emblem" width="96" />

# 🦇 SONAR WING 3D

### *Navigate Pitch-Black Caverns by Sound • 3D Spatial Echolocation • YouTube Playables Ready*

[![Play Live](https://img.shields.io/badge/▶%20PLAY%20LIVE-GitHub%20Pages-00f5d4?style=for-the-badge&labelColor=04131c)](https://rahulk08319-cell.github.io/Sonar-Wing/)
[![YouTube Playables](https://img.shields.io/badge/YouTube%20Playables-SDK%20v1-ff0000?style=for-the-badge&logo=youtube&logoColor=white)](https://developers.google.com/youtube/gaming/playables)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.186.1-111111?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)

<p>
  Fly blind through pitch-black subterranean caverns illuminated strictly by your acoustic sonar waves.<br />
  Manage your pulse budget, sing resonant melodies to unlock Ancient Echo Doors, outsmart sleeping owls and Boss Bats, and follow spectral flocks through the endless Blind Swarm abyss.
</p>

[🎮 **Play Live on GitHub Pages**](https://rahulk08319-cell.github.io/Sonar-Wing/) •
[✨ **Features**](#-features) •
[🕹️ **Controls**](#-controls) •
[📺 **YouTube Playables SDK**](#-youtube-playables-sdk-v1) •
[🛠️ **Build & Run**](#-build--local-development)

</div>

---

## ✨ Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🌊 3D Acoustic Sonar &amp; Shader Lighting</h3>
      <ul>
        <li><strong>Dynamic Visibility Polygons:</strong> Quick quiet taps paint tight local walls; held loud pulses illuminate distant rock faces—at the risk of waking sleeping cavern owls.</li>
        <li><strong>WebGL PBR &amp; UnrealBloom:</strong> Custom GLSL sonar rim shaders reveal stalactites, moving boulders, crystals, moths, and ancient relics in real time.</li>
        <li><strong>Spatial 3D Web Audio:</strong> Dual-chamber procedural convolution reverb, wall-proximity resonance, cave drips, and HRTF directional echoes adapt dynamically to cavern enclosure.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>🦉 4 Distinct Game Modes</h3>
      <ul>
        <li><strong>Campaign:</strong> Progress through ever-deeper procedural caverns packed with stalactites, swinging pendulums, side tunnels, and hidden Ancient Relics.</li>
        <li><strong>Daily Cave:</strong> Date-seeded daily challenge with streak tracking and a global fewest-pulses leaderboard.</li>
        <li><strong>Blind Swarm:</strong> Endless pitch-black abyss where a guiding flock of spectral bats chirps along the safe corridor past void rifts.</li>
        <li><strong>Cave Editor:</strong> Paint custom caverns, configure pulse budgets, share/import compact <code>SW1:</code> codes, and test-fly immediately.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🎵 Ancient Echo Doors &amp; Boss Bats</h3>
      <ul>
        <li><strong>Musical Echo Doors:</strong> Approach sealed stone doors, listen to multi-phrase modal melodies (Pentatonic, Lydian, Hirajoshi, Dorian, Phrygian, and more), and sing notes back to unlock rare stashes.</li>
        <li><strong>Ancient Boss Bats:</strong> Counter-ping telegraphed shockwaves or stun guardians with timed loud pulses to pacify the cavern nest.</li>
        <li><strong>Spectral Hum Guides:</strong> Hold Hum to summon glowing ghost bats that drift toward hidden moths or the cavern exit.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>💎 Abilities, Skins, Trails &amp; Badges</h3>
      <ul>
        <li><strong>3 Echolocation Abilities:</strong> Unlock and trigger <em>Phantom Decoy</em>, <em>Directional Beam</em>, and <em>Sonar Wave Burst</em> without spending sonar pulses.</li>
        <li><strong>Custom Loadout:</strong> <strong>7 Bat Skins</strong> (from <em>Midnight Cyan</em> to prismatic <em>Astral Crown</em>) and <strong>7 Wing Trails</strong> unlocked through gameplay milestones.</li>
        <li><strong>11 Achievement Badges:</strong> Track progress across daily streaks, pulse efficiency, boss pacification, and relic discovery.</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🕹️ Controls

| Action | Desktop (Keyboard / Mouse) | Mobile / Touch | Gamepad |
| :--- | :--- | :--- | :--- |
| **Fly / Steer** | `W` `A` `S` `D` / Arrow Keys / Drag | Drag anywhere on canvas | Left Stick |
| **Emit Sonar Pulse** | `Space` / Click canvas (hold for loud pulse) | Tap / hold `PULSE` button | `A` / `RB` |
| **Echolocation Ability** | `Q` / `E` | Tap `DECOY` / `BEAM` / `BURST` button | `X` / `Y` |
| **Hum (Spectral Guides)** | Hold `H` or `Shift` | Hold `HUM` button | `B` / `LB` |
| **Sing Echo Door Notes** | `1`–`4` or `Z` `X` `C` `V` | On-screen Note Song Bar | — |
| **Audio Mute / Restart** | `M` (Mute) • `R` (Restart) | Top-right HUD `SFX` / `MENU` | — |

---

## 📺 YouTube Playables SDK v1

`Sonar Wing 3D` is integrated with the **YouTube Playables SDK (`https://www.youtube.com/game_api/v1`)** and compiled as a **CSP-compliant, self-contained bundle** (`three` bundled in `dist/bundle.js`, zero external CDN script dependencies).

<details>
<summary><strong>Implemented SDK APIs &amp; Certification Checklist</strong></summary>

| Category | SDK API | Implementation |
| :--- | :--- | :--- |
| **Bootstrap** | `<script src="https://www.youtube.com/game_api/v1">` | Loaded first in `index.html` `<head>` before any game script (`ytgame` is never overwritten). |
| **Type Safety** | `ytgame` TypeScript declarations | Full v1 declarations in `src/ytgame.d.ts` and safe wrapper in `src/ytPlayables.ts`. |
| **Lifecycle** | `ytgame.game.firstFrameReady()` | Called after the initial frame paint in `src/main.ts` before asset/save loading finishes. |
| **Lifecycle** | `ytgame.game.gameReady()` | Called strictly after `firstFrameReady()`, once 3D assets, save data, and locale finish loading and `#boot-splash` is hidden. |
| **Environment** | `ytgame.IN_PLAYABLES_ENV` | Forks persistence between YouTube cloud save and local/`localStorage` fallback (`src/platform.ts`). |
| **Cloud Save** | `ytgame.game.loadData()` / `saveData()` | Validates well-formed UTF-16 (`ensureWellFormedUtf16`) and trims payloads to stay strictly `<= 3 MiB`. |
| **Audio Sync** | `isAudioEnabled()` &amp; `onAudioEnabledChange()` | Synchronizes Web Audio + ambient audio immediately while preserving user mute preference (`src/audio.ts`). |
| **System Events** | `onPause()` &amp; `onResume()` | Suspends simulation &amp; audio, shows `#pause-overlay`, clears inputs, and flushes cloud save via `flushSaveData()`. |
| **Locale** | `ytgame.system.getLanguage()` | Applies in-memory BCP-47 UI localization (`src/i18n.ts` — never reads `navigator.language`, never persisted in cloud save). |
| **Engagement** | `ytgame.engagement.sendScore()` | Submits integer scores aligned with `bestScore` in the UI (`<= Number.MAX_SAFE_INTEGER`). |
| **Engagement** | `ytgame.engagement.openYTContent()` | Safely wrapped in `src/ytPlayables.ts` for `VIDEO` and `PLAYABLE` content. |
| **Health** | `logError()` &amp; `logWarning()` | Rate-limited reporting wired to global `error` / `unhandledrejection` hooks and SDK fallbacks. |
| **Monetization** | `requestInterstitialAd()` | Called at post-clear and post-Game Over transitions (`>= 5s` run duration, 75s cooldown) with simulation and audio paused. |
| **Monetization** | `requestRewardedAd(rewardId)` | Opt-in rewarded buttons: **Revive (+4 Pulses)** (`sonar-wing-revive-pulses-v1`) and **2X Score Bonus** (`sonar-wing-double-score-v1`). |

</details>

---

## 📁 Project Structure

```text
Sonar_Wing/
├── index.html                 # Root entry (YouTube Playables SDK v1 + HUD/UI overlays)
├── dist/
│   └── bundle.js              # Self-contained esbuild bundle (Three.js + game logic)
├── assets/
│   ├── audio/                 # Cavern ambience loop
│   ├── fonts/                 # Local Chakra Petch & Space Mono TTF fonts
│   ├── models/                # GLB 3D models (bat, boss_bat, moth, owl)
│   ├── sprites/               # UI & emblem sprites
│   └── textures/              # PBR rock albedo, normal & roughness maps
├── src/
│   ├── main.ts                # Boot pipeline & Playables lifecycle (firstFrameReady -> gameReady)
│   ├── game.ts                # Core simulation, physics, boss encounters, ads & score hooks
│   ├── renderer3D.ts          # Three.js WebGL + EffectComposer + UnrealBloom renderer
│   ├── sonarShader.ts         # Custom GLSL sonar illumination & Fresnel rim shaders
│   ├── sonar.ts               # Visibility polygon raycasting & acoustic reflection sampling
│   ├── audio.ts               # Spatial 3D Web Audio synthesizer & convolution reverb
│   ├── caveGen.ts             # Procedural cavern, Daily Cave, Puzzle Door & Blind Swarm generator
│   ├── caveMesh3D.ts          # 3D subterranean geometry builder
│   ├── caveEditor.ts          # Interactive grid cave editor & SW1 share-code serializer
│   ├── cosmetics.ts           # Echolocation abilities, Bat Skins & Wing Trails
│   ├── achievements.ts        # 11 progression badges
│   ├── platform.ts            # Cloud save (ytgame.game.saveData/loadData) & local fallback
│   ├── ui.ts                  # HUD, modals, results & rewarded ad UI controller
│   ├── i18n.ts                # ytgame.system.getLanguage() locale dictionary
│   ├── ytPlayables.ts         # YouTube Playables SDK v1 wrapper
│   ├── ytgame.d.ts            # Official YouTube Playables TypeScript declarations
│   └── types.ts               # Shared interfaces & state snapshots
├── package.json
├── tsconfig.json
├── .nojekyll                  # Ensures GitHub Pages serves dist/ and assets cleanly
└── LICENSES.txt
```

---

## 🛠️ Build & Local Development

```bash
# Install dependencies
npm install

# Run strict TypeScript typechecking
npm run typecheck

# Bundle self-contained dist/bundle.js (esbuild)
npm run build

# Serve locally on any static HTTP server (e.g., port 8080)
npx http-server . -p 8080 -c-1
```

> **Note:** Outside YouTube Playables, `https://www.youtube.com/game_api/v1` acts as a local no-op stub and saves automatically fall back to `localStorage`.

---

<div align="center">
  <sub>Built with TypeScript, Three.js, WebGL Shaders, and Spatial Web Audio • Live on <a href="https://rahulk08319-cell.github.io/Sonar-Wing/">GitHub Pages</a></sub>
</div>
