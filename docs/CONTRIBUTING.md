# Contributing to PYC64

Guidelines for developing, testing, and maintaining PYC64.

---

## 1. Development Setup

Requirements: **Node.js 22+** and **npm**.

```bash
npm install       # Install dependencies
npm run dev       # Start Express + Vite dev server on http://0.0.0.0:3000
npm run lint      # Run TypeScript type checking (tsc --noEmit)
npm run build     # Build production frontend bundle (vite build)
npm run start     # Run production server (PORT=3000)

# Tooling & Integration CLIs
npm run sync-engine   # Sync & build C64GameEngine binary + symbols
npm run build-game    # Compile & link a .c64 game to .prg/.asm/.sym/.map.json
npm run build-assets  # Convert PNG/grid sprites, Tiled maps, and SID tracks
```

---

## 2. Project Structure

| Path | Purpose |
|---|---|
| `src/compiler/` | Core compiler (`lexer.ts`, `parser.ts`, `optimizer.ts`, `basicGen.ts`, `codeEmitter.ts`, `runtime.ts`, `codeGen.ts`, `prgBuilder.ts`, `compiler.ts`, `engine.ts`), `c64EngineBridge.ts`, and `assetPipeline.ts` |
| `src/sim/` | 6502 CPU & C64 memory/VIC/CHROUT simulator (`sim6502.ts`) |
| `src/components/` | Web IDE screens & modals (`SimulatorView.tsx`, `DashboardView.tsx`, `AssetPipelineModal.tsx`, `FileBrowserModal.tsx`, `AboutModal.tsx`) |
| `src/App.tsx` | Main `.c64` editor, Engine ABI toggle, output tabs (BASIC, Listing, ACME `.ASM`, Source Map, Hex, Symbols), diagnostics & downloads |
| `scripts/` | Unified build & sync CLIs (`sync-engine.ts`, `build-game.ts`, `asset-pipeline.ts`) |
| `server.ts` | Express server exposing `/health`, `/metrics`, `/compile`, `/api/ide/compile`, `/api/engine/*`, `/api/assets/convert`, `/api/files` |
| `examples/` | Sample `.c64` and `.asm` programs (`engine_collect.c64`, `engine_pong.c64`, `engine_showcase.c64`, etc.) |
| `docs/` | Consolidated technical documentation (`ARCHITECTURE.md`, `API_REFERENCE.md`, `INTEGRATION_GUIDE.md`, `ROADMAP.md`, `CONTRIBUTING.md`, `engine_memory_map.json`) |

---

## 3. Git & Branching Workflow

- PYC64 originated as an independent evolution of `YouDevIt/C64C` (`GPLv3`), rewritten in TypeScript to compile a Python-like language for C64.
- Keep `main` always buildable (`npm run lint && npm run build`).
- Use short-lived feature branches (`feat/...`, `fix/...`), merge cleanly into `main`, and prune merged branches to avoid drift.
- Upstream GPLv3 attribution and license headers must be preserved on redistributed code.

---

## 4. Pull Request Checklist

1. `npm run lint` passes with zero errors.
2. `npm run build` succeeds cleanly.
3. Sample programs in `examples/` and `test_python.c64` compile without regressions via `npm run build-game`.
4. Documentation in `README.md` and `docs/` is updated if compiler syntax, ABI, CLI scripts, or REST endpoints change.
