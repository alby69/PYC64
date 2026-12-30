# PYC64 & C64GameEngine Integration ROADMAP

> **Versione:** 2.2  
> **Data:** Dicembre 2026  
> **Visione:** Un motore di gioco per C64 programmabile in Python, che compila in assembly ottimizzato sfruttando componenti "Lego" riutilizzabili di `C64GameEngine`.

---

## Stato Attuale (Verificato)

- **Fase 1 — Fondamenta Compiler, Protocollo & Sync Engine**: ✅ **Completata**
  - Pipeline completo in TypeScript (`Lexer → Parser → Optimizer → Memory Planner → Codegen → PRGBuilder`) con supporto ad array inizializzati (`byte[] = [...]`), puntatori (`&var` / `&fn`) e diagnostica AI.
  - Sincronizzazione automatica con `alby69/C64GameEngine` (`npm run sync-engine` / `scripts/sync-engine.ts` + workflow CI `.github/workflows/ci.yml`), compilazione ACME automatica del runtime engine (`acme` CLI o assembler TS integrato) e generazione dei wrapper DSL.
  - Web IDE completa con editor `.c64`, toggle **Engine ABI**, modal **Assets** integrato, viste BASIC V2 / 6502 Listing / **ACME .ASM** / **Source Map** / PRG Hex / Symbols, simulatore CPU 6502 interattivo e download `.PRG`/`.ASM`/`.BAS`.
- **Fase 2 — Linking Ibrido, Optimizer & Tooling**: ✅ **Completata**
  - Allineamento completo con `alby69/C64GameEngine` (`engine/engine_api.inc`, `engine/modules.tsv`, `docs/memory_map.md`: ZP engine `$02–$1F`, ZP gioco `$20–$7F`).
  - Bridge TypeScript (`src/compiler/c64EngineBridge.ts`) con i 20 moduli engine, 17 vettori ABI core e 26 routine estese (`43/43` simboli risolvibili), parser simboli VICE/ACME e generatore wrapper `.c64`.
  - Linking statico nel `PRGBuilder` (risoluzione simboli `JSR`, unione binaria `engine_binary_base64` con controllo collisioni memoria), script CLI unificato `npm run build-game` (con auto-discovery di `vendor/engine-build`), Source Map 1:1 con stima cicli PAL (`19.656`/frame) ed esportazione ACME `.asm` con flag `ENGINE_USE_*` automatici.
- **Fase 3 — Libreria Standard Level-3 & Giochi Proof of Concept**: ✅ **Completata**
  - Wrapper DSL generabili automaticamente per `engine_api_*` e per i moduli estesi `sprite_mux` (24 sprite virtuali), `tilemap` (RLE, griglie, plot), `collision` (latch `$D01E/$D01F`, AABB, toroidale), `object_pool` (16 entità SoA) e `music_player` (sequenziatore SID Voce 2).
  - Giochi ed esempi in `examples/`: `examples/engine_collect.c64`, `examples/engine_pong.c64`, `examples/engine_showcase.c64`.
- **Fase 4 — Tooling, Ottimizzazione & Asset Pipeline**: ✅ **Completata**
  - Optimizer con constant folding, identità algebriche, loop unrolling e dead code elimination intra-blocco / inter-funzione.
  - Source mapping completo 1:1 (`.c64` line → indirizzi 6502, byte e cicli stimati vs budget PAL `19.656`) integrato in CLI, API e Web IDE.
  - Asset pipeline integrata (`src/compiler/assetPipeline.ts`, `npm run build-assets`, `POST /api/assets/convert` e modal **Assets** in IDE): **PNG / Griglia → Sprite C64 (64B Hi-Res/Multicolor)**, **Tiled JSON / Matrice → Mappa RLE**, **Note / Sequenza → Dati SID PAL**.

---

## Piano Evolutivo Unificato

### Fase 1: Consolidamento e Refactoring
- [x] Refactoring della documentazione in 5 guide principali (`ARCHITECTURE.md`, `API_REFERENCE.md`, `INTEGRATION_GUIDE.md`, `ROADMAP.md`, `CONTRIBUTING.md`) + `docs/reference/`.
- [x] Definizione e allineamento di `docs/engine_memory_map.json` con `C64GameEngine` (`$02–$1F` engine ZP, `$20–$7F` game ZP, `$0300–$03AB`, `$C000+`).
- [x] Modulo ponte `src/compiler/c64EngineBridge.ts` con inventario moduli, jump table `engine_api_*` e generatore wrapper Level-3 DSL (`.c64`).
- [x] Configurazione `monorepo` o `git submodule` locale/CI per collegare automaticamente la build ACME di `C64GameEngine`.

### Fase 2: Compilazione Ibrida e Linking
- [x] Supporto in PYC64 per chiamate ABI esterne (`asm_call`), `engine_mode` e risoluzione indirizzi via `engine_manifest` / `engine_symbols`.
- [x] Esportazione assembly compatibile ACME (`toAcmeAsm()`) e linking binario statico in `PRGBuilder` (`engine_binary_base64` + patch `JSR` + guardie overlap).
- [x] Script CLI unificato `npm run build-game` (`scripts/build-game.ts`) per generare `.prg`, `.asm`, `.sym`, `.map.json` e wrapper DSL.

### Fase 3: Libreria Standard & Giochi Proof of Concept
- [x] Wrapper DSL generabili automaticamente per le routine `engine_api_*` (VIC, SID, Sprite Manager, Input, Text).
- [x] 2+ giochi Proof of Concept in `examples/` (`examples/engine_collect.c64`, `examples/engine_pong.c64`, `examples/engine_showcase.c64`) compatibili con `Engine ABI`.
- [x] Estensione DSL Level-3 dedicata per `sprite_mux` (24 sprite virtuali), `tilemap` RLE, `collision` e `object_pool`.

### Fase 4: Tooling, Ottimizzazione & Debug
- [x] Optimizer con constant folding, identità algebriche, loop unrolling e dead code elimination intra-blocco / inter-funzione.
- [x] Source mapping completo 1:1 (`.c64` line → indirizzi 6502, byte e cicli stimati vs budget PAL `19.656`) integrato in CLI, API e Web IDE.
- [x] Asset pipeline integrata (PNG → sprite C64, Tiled → RLE map, SID music data).
