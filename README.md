# PYC64 — Python-to-C64 Cross-Compiler, C64GameEngine Bridge & Web IDE

PYC64 is a Commodore 64 development toolkit and cross-compiler written in **TypeScript**, translating a statically typed Python-like language (`.c64`) directly into **6502 machine code (`.prg`)**, **BASIC V2 (`.bas`)**, and **ACME-compatible assembly (`.asm`)**.

It integrates natively with **[C64GameEngine](https://github.com/alby69/C64GameEngine)** for cycle-critical assembly routines and with **[C64-Intelligence-SDK](https://github.com/alby69/C64-Intelligence-SDK)** via a structured JSON compilation API and AI-assisted diagnostics.

---

## Key Features

- **Python-like `.c64` Language**: Strong static typing (`byte`, `word`, `int`, `long`, `q8_8`/`sq16_16` fixed-point, `float`, `struct`, pointers `&`/`*`, and initialized arrays `byte[] = [...]`) compiled with frequency-sorted Zero-Page allocation (`$02–$8B`), constant folding, loop unrolling, and dead-code elimination.
- **Web IDE & Interactive 6502 Simulator**: Browser IDE served on port `3000` featuring a `.c64` editor, **Engine ABI** toggle, **Assets** converter modal, live outputs (**BASIC V2**, **6502 Listing**, **ACME `.ASM`**, **Source Map** with PAL `19,656`-cycle budget estimates, **PRG Hex**, **VICE Symbols**), diagnostics, metrics dashboard, and a built-in 6502 CPU + VIC-II simulator.
- **C64GameEngine Hybrid Linking & Level-3 DSL**:
  - Automatic sync and ACME build of `C64GameEngine` (`npm run sync-engine`), supporting both native `acme` CLI and the bundled TypeScript ACME assembler.
  - Static `.prg` linking and JSR symbol patching (`npm run build-game`) aligned with `docs/engine_memory_map.json` (`$02–$1F` engine ZP, `$20–$7F` game ZP, `$C000+` engine buffers).
  - Dedicated Level-3 DSL built-ins for **`sprite_mux`** (24 virtual sprites), **`tilemap`** (40x25 RLE & grid rendering), **`collision`** (`$D01E/$D01F` latch, AABB, toroidal), **`object_pool`** (16 SoA entities), and **`music_player`** (50 Hz SID Voice 2 sequencer).
- **Integrated Asset Pipeline**: Converts **PNG / 24x21 ASCII grids** to 64-byte C64 sprites (Hi-Res & Multicolor), **Tiled JSON / 2D matrices** to `tilemap.asm`-compatible RLE streams, and **note sequences** to PAL SID frequency triplets via CLI (`npm run build-assets`), REST API (`POST /api/assets/convert`), or the IDE **Assets** modal.

---

## Quick Start

Requirements: **Node.js 22+** and **npm**.

```bash
# Install dependencies
npm install

# Start the Express + Vite Web IDE on http://localhost:3000
npm run dev

# TypeScript check and production bundle
npm run lint
npm run build
npm run start
```

### IDE Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+S` | Save file and compile |
| `Ctrl+O` | Open workspace file browser |
| `Ctrl+R` | Compile and launch 6502 simulator |
| `Ctrl+D` | Toggle Project Metrics Dashboard |
| `F1` | Open About & shortcuts |

---

## CLI Workflows (Game Build, Engine Sync & Assets)

```bash
# 1. Sync & assemble C64GameEngine into vendor/engine-build/ (uses ../C64GameEngine, vendor/C64GameEngine, or --pull)
npm run sync-engine -- --pull

# 2. Compile a standalone .c64 program with built-in 6502 smoke simulation
npm run build-game -- test_python.c64 --sim

# 3. Compile & statically link a C64GameEngine game (.prg, .asm, .sym, .map.json + optional DSL wrappers)
npm run build-game -- examples/engine_showcase.c64 --engine-mode --emit-wrappers

# 4. Convert game assets into .c64 arrays and ACME .inc blocks
npm run build-assets -- sprite ship.png --mode hires
npm run build-assets -- tilemap level1.json --name arena_rle
npm run build-assets -- sid "C4:2 E4:2 G4:4 C5:8" --name theme_track
```

---

## Project Structure

| Path | Description |
|---|---|
| `src/compiler/` | Core compiler (`lexer.ts`, `parser.ts`, `optimizer.ts`, `basicGen.ts`, `codeEmitter.ts`, `runtime.ts`, `codeGen.ts`, `prgBuilder.ts`, `compiler.ts`, `engine.ts`), `c64EngineBridge.ts`, and `assetPipeline.ts` |
| `src/sim/` | 6502 CPU, memory bus, and VIC-II/CHROUT simulator (`sim6502.ts`) |
| `src/components/` | Web IDE views & modals (`SimulatorView.tsx`, `DashboardView.tsx`, `AssetPipelineModal.tsx`, `FileBrowserModal.tsx`, `AboutModal.tsx`) |
| `src/App.tsx` | Main `.c64` editor, output tabs, downloads (`.PRG`, `.ASM`, `.BAS`), and IDE state |
| `server.ts` | Express server exposing `/health`, `/metrics`, `/compile`, `/api/ide/compile`, `/api/engine/*`, `/api/assets/convert`, and `/api/files` |
| `scripts/` | CLI tools (`sync-engine.ts`, `build-game.ts`, `asset-pipeline.ts`) |
| `examples/` | Sample `.c64` and `.asm` programs, including `engine_collect.c64`, `engine_pong.c64`, and `engine_showcase.c64` |
| `docs/` | Consolidated documentation & memory contracts |

---

## Documentation (`docs/`)

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Compiler pipeline, language types, 4-level Hardware DSL, and dual-repo bridge architecture.
- [`docs/API_REFERENCE.md`](docs/API_REFERENCE.md) — Programmatic APIs, HTTP REST endpoints, built-in hardware functions, Level-3 DSL, and SID audio API.
- [`docs/INTEGRATION_GUIDE.md`](docs/INTEGRATION_GUIDE.md) — JSON compilation protocol, hybrid linking with `C64GameEngine`, shared memory map, and CLI workflows.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — Development roadmap and verified completion status across all 4 phases.
- [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) — Setup, repository layout, branching rules, and PR checklist.
- [`docs/engine_memory_map.json`](docs/engine_memory_map.json) — Machine-readable Zero-Page & RAM reservation contract shared with `C64GameEngine`.

---

## Authors & Credits

**Author:** Alberto Abate  
**Email:** alberto.abate@gmail.com  
**Repository:** https://github.com/alby69/PYC64  

Original concept by Leonardo Boselli.

---

## License

This project is licensed under the **GNU General Public License v3.0** (`LICENSE`).  
PYC64 originated as an evolution of [YouDevIt/C64C](https://github.com/YouDevIt/C64C) (GPLv3); inherited source history and license notices are preserved in compliance with GPLv3.
