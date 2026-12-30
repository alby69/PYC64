# PYC64 & C64GameEngine Integration ROADMAP

> **Versione:** 2.1  
> **Data:** Dicembre 2026  
> **Visione:** Un motore di gioco per C64 programmabile in Python, che compila in assembly ottimizzato sfruttando componenti "Lego" riutilizzabili di `C64GameEngine`.

---

## Stato Attuale (Verificato)

- **Fase 1 — Fondamenta Compiler, Protocollo & IDE**: ✅ **Completata**
  - Pipeline completo in TypeScript (`Lexer → Parser → Optimizer → Memory Planner → Codegen → PRGBuilder`).
  - API programmatica (`compileSource`, `compileToPrg`, `runPipeline`, `processSdkRequest`) ed endpoint REST (`POST /compile`, `POST /api/ide/compile`, `/health`, `/metrics`, `/api/engine/memory-map`, `/api/engine/bridge`).
  - Web IDE completa con editor `.c64`, toggle **Engine ABI**, viste BASIC V2 / 6502 Listing / **ACME .ASM** / **Source Map** / PRG Hex / Symbols, diagnostica, simulatore CPU 6502 interattivo e download `.PRG`/`.ASM`/`.BAS`.
- **Fase 2 — Linking Ibrido, Optimizer & Tooling**: ✅ **Core Implementato**
  - Allineamento completo con `alby69/C64GameEngine` (`engine/engine_api.inc`, `engine/modules.tsv`, `docs/memory_map.md`: ZP engine `$02–$1F`, ZP gioco `$20–$7F`).
  - Bridge TypeScript (`src/compiler/c64EngineBridge.ts`) con i 20 moduli engine, 17 vettori ABI jump-table, parser simboli VICE/ACME e generatore wrapper `.c64`.
  - Linking statico nel `PRGBuilder` (risoluzione simboli `JSR`, unione binaria `engine_binary_base64` con controllo collisioni memoria), script CLI unificato `npm run build-game`, Source Map 1:1 con stima cicli PAL (`19.656`/frame) ed esportazione ACME `.asm`.
  - Ottimizzatore con constant folding, identità algebriche, loop unrolling e dead code elimination (incluso codice irraggiungibile post-`return`/`break`/`continue`).

---

## Piano Evolutivo Unificato

### Fase 1: Consolidamento e Refactoring
- [x] Refactoring della documentazione in 5 guide principali (`ARCHITECTURE.md`, `API_REFERENCE.md`, `INTEGRATION_GUIDE.md`, `ROADMAP.md`, `CONTRIBUTING.md`) + `docs/reference/`.
- [x] Definizione e allineamento di `docs/engine_memory_map.json` con `C64GameEngine` (`$02–$1F` engine ZP, `$20–$7F` game ZP, `$0300–$03AB`, `$C000+`).
- [x] Modulo ponte `src/compiler/c64EngineBridge.ts` con inventario moduli, jump table `engine_api_*` e generatore wrapper Level-3 DSL (`.c64`).
- [ ] Configurazione `monorepo` o `git submodule` locale/CI per collegare automaticamente la build ACME di `C64GameEngine`.

### Fase 2: Compilazione Ibrida e Linking
- [x] Supporto in PYC64 per chiamate ABI esterne (`asm_call`), `engine_mode` e risoluzione indirizzi via `engine_manifest` / `engine_symbols`.
- [x] Esportazione assembly compatibile ACME (`toAcmeAsm()`) e linking binario statico in `PRGBuilder` (`engine_binary_base64` + patch `JSR` + guardie overlap).
- [x] Script CLI unificato `npm run build-game` (`scripts/build-game.ts`) per generare `.prg`, `.asm`, `.sym`, `.map.json` e wrapper DSL.

### Fase 3: Libreria Standard & Giochi Proof of Concept
- [x] Wrapper DSL generabili automaticamente per le routine `engine_api_*` (VIC, SID, Sprite Manager, Input, Text).
- [x] 2 giochi Proof of Concept in `examples/` (`examples/engine_collect.c64`, `examples/engine_pong.c64`) compatibili con `Engine ABI`.
- [ ] Estensione DSL Level-3 dedicata per `sprite_mux` (24 sprite virtuali), `tilemap` RLE, `collision` e `object_pool`.

### Fase 4: Tooling, Ottimizzazione & Debug
- [x] Optimizer con constant folding, identità algebriche, loop unrolling e dead code elimination intra-blocco / inter-funzione.
- [x] Source mapping completo 1:1 (`.c64` line → indirizzi 6502, byte e cicli stimati vs budget PAL `19.656`) integrato in CLI, API e Web IDE.
- [ ] Asset pipeline integrata (PNG → sprite C64, Tiled → RLE map, SID music data).
