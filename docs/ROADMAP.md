# PYC64 & C64GameEngine Integration ROADMAP

> **Versione:** 2.0  
> **Data:** Dicembre 2026  
> **Visione:** Un motore di gioco per C64 programmabile in Python, che compila in assembly ottimizzato sfruttando componenti "Lego" riutilizzabili di `C64GameEngine`.

---

## Stato Attuale (Verificato)

- **Fase 1 — Fondamenta Compiler, Protocollo & IDE**: ✅ **Completata**
  - Pipeline completo in TypeScript (`Lexer → Parser → Optimizer → Memory Planner → Codegen → PRGBuilder`).
  - API programmatica (`compileSource`, `compileToPrg`, `runPipeline`, `processSdkRequest`) ed endpoint REST (`POST /compile`, `POST /api/ide/compile`, `/health`, `/metrics`).
  - Web IDE completa con editor `.c64`, viste BASIC V2 / 6502 Listing / PRG Hex / Symbols, diagnostica, simulatore CPU 6502 interattivo e download `.PRG`/`.BAS`.
- **Fase 2 — Potenziamento Compilatore & Contratti Engine**: 🟡 **In Corso**
  - Allocazione Zero-Page basata su frequenza e reachability + debug symbols VICE (`.sym`).
  - Supporto `asm_call()`, `engine_manifest` ABI calling convention e guardie di memoria condivisa (`docs/engine_memory_map.json`).
  - Da completare: pass di ottimizzazione avanzati (CFG, dead code elimination, loop unrolling) e linking statico multi-oggetto `.o`/`.asm`.

---

## Piano Evolutivo Unificato

### Fase 1: Consolidamento e Refactoring (Q1 2027)
- [x] Refactoring della documentazione in 5 guide principali (`ARCHITECTURE.md`, `API_REFERENCE.md`, `INTEGRATION_GUIDE.md`, `ROADMAP.md`, `CONTRIBUTING.md`) + `docs/reference/`.
- [x] Definizione di `docs/engine_memory_map.json` per riservare Zero-Page e aree RAM dell'engine.
- [ ] Configurazione `monorepo` o `git submodule` per collegare stabilmente `PYC64` e `C64GameEngine`.
- [ ] Estensione di `wizard.py` in `C64GameEngine` per generare automaticamente i wrapper `.c64` (Livello 3 DSL) dai manifest dell'engine.

### Fase 2: Compilazione Ibrida e Linking (Q2 2027)
- [x] Supporto iniziale in PYC64 per chiamate ABI esterne (`asm_call`) e risoluzione indirizzi via `engine_manifest`.
- [ ] Linking statico completo nel `PRGBuilder` con rilocalizzazione e unione binaria degli oggetti `.o` / `.asm` di `C64GameEngine`.
- [ ] Script/Makefile unificato (`build-game`) per compilare `.c64` → `.asm`, assemblare con `C64GameEngine/engine/*.asm` e produrre il `.prg` finale.

### Fase 3: Libreria Standard "Pygame-like" (Q3 2027)
- [ ] Completamento del Livello 3 DSL appoggiato a `C64GameEngine`:
  - [ ] Gestione Sprite con multiplexer dell'engine.
  - [ ] Tilemap e scrolling.
  - [ ] Collisioni AABB e tile-based.
  - [ ] Input joystick/tastiera con debounce.
- [ ] 2–3 giochi Proof of Concept (platformer, shooter) scritti in `.c64` sopra `C64GameEngine`.

### Fase 4: Tooling, Ottimizzazione & Debug (Q4 2027)
- [ ] Dead code elimination, CFG pass e loop unrolling nell'ottimizzatore 6502.
- [ ] Source mapping completo tra indirizzi assembly/runtime e righe sorgente `.c64`.
- [ ] Asset pipeline (PNG → sprite C64, Tiled → RLE map, SID music data).
