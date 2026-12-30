# PYC64 Integration Guide (C64GameEngine & C64-Intelligence-SDK)

PYC64 serves both as a standalone compiler/IDE and as an integrable compilation service for **C64GameEngine** (ASM runtime linking) and **C64-Intelligence-SDK** (JSON protocol & AI diagnostics).

---

## 1. JSON Compilation Protocol (`POST /compile`)

### Request Format
```json
{
  "source_code": "def main():\n    border_color(0)\n    asm_call(\"engine_init\")",
  "options": {
    "generate_symbols": true,
    "simulate": false,
    "engine_ram_start": 49152,
    "reserved_zp": [251, 252],
    "engine_manifest": {
      "name": "C64GameEngine",
      "memory": {
        "engine_ram_start": 49152,
        "reserved_zp": [16, 17, 18]
      },
      "routines": {
        "engine_init": { "addr": 49152, "params": [] },
        "engine_sprite_move": { "addr": 49664, "params": ["A", "FBFC", "X"] }
      }
    }
  },
  "context": {
    "session_id": "unique-session-123",
    "validate": true
  }
}
```

### Response Format
```json
{
  "version": "1.0",
  "status": "success",
  "artifacts": {
    "prg_base64": "...",
    "basic_code": "10 SYS 2061",
    "symbols": "al C:080D .main",
    "external_imports": [
      { "symbol": "engine_sprite_move", "resolved_addr": 49664, "status": "resolved" }
    ]
  },
  "metrics": {
    "compile_time_ms": 12,
    "binary_size_bytes": 184,
    "prg_end_addr": 2233
  },
  "diagnostics": []
}
```

---

## 2. Integrating with C64GameEngine

PYC64 connects to `C64GameEngine` through three decoupled contracts so neither repository needs tight internal coupling:

### Layer 1: Manifest-Driven DSL Wrappers
`C64GameEngine` describes exported 6502 routines in a JSON manifest (routine name, address or symbolic label, parameter ABI slots, and reserved memory). PYC64 accepts that manifest directly in `options.engine_manifest` or via generated `.c64` Level 3 helper functions calling `asm_call(...)`.

### Layer 2: Hybrid Linking & ABI Calling Convention
When `.c64` code calls `asm_call("engine_sprite_move", id, x, y)` or calls a routine declared in `engine_manifest.routines`:
- PYC64 populates the target registers/zero-page slots (`A`, `X`, `Y`, `FBFC`, `FDFE`) in order.
- If the manifest provides a numeric `addr`, PYC64 emits `JSR $ADDR` directly.
- If the routine address is not yet linked (symbolic static link step), PYC64 emits a placeholder `JSR $0000` annotated in `artifacts.external_imports` and raises a clear linker warning/diagnostic with relocation offsets so the unified build step can patch/link the `.o`/`.asm` objects.

### Layer 3: Shared Memory Map (`docs/engine_memory_map.json`)
To prevent memory collisions between PYC64 variables/code and the C64GameEngine ASM runtime:
- **PYC64 Zero-Page Pool**: `$02–$8B` (excluding C64 system/BASIC/float vectors and any `reserved_zp` listed by the engine).
- **PYC64 Scratch Temporaries**: `$FB–$FE` (caller-saved across `asm_call`).
- **PYC64 Program + BSS**: Starts at `$080D` (`PRG_CODE_OFFSET`) and grows upward.
- **Engine Reserved Region**: Configured via `engine_ram_start` (default `$C000`). If PYC64's compiled `prg_end_addr` reaches or exceeds `engine_ram_start`, PYC64 emits a diagnostic warning before runtime corruption can occur.

---

## 3. Automated Engine Sync & Unified Build (`sync-engine` & `build-game`)

1. Sync and assemble `alby69/C64GameEngine` (using local sibling `../C64GameEngine`, `vendor/C64GameEngine`, `C64_GAME_ENGINE_DIR`, or `--pull` from GitHub):
   ```bash
   npm run sync-engine
   ```
   This compiles `engine/engine.asm` (via native `acme` CLI or the built-in TypeScript ACME assembler) into `vendor/engine-build/engine.prg`, `vendor/engine-build/engine.symbols`, and `vendor/engine-build/c64gameengine_dsl.c64`.
2. Build and statically link any `.c64` game:
   ```bash
   npm run build-game -- examples/engine_showcase.c64 --engine-mode
   ```
3. Convert game assets into `.c64` initialized arrays and ACME `.inc` files:
   ```bash
   npm run build-assets -- sprite ship.png --mode hires
   npm run build-assets -- tilemap level1.json
   npm run build-assets -- sid "C4:2 E4:2 G4:4" --name theme_track
   ```

---

## 4. AI Self-Healing Diagnostics

When compilation fails, `runPipeline` attaches structured hints to `diagnostics` entries (`suggestion`, `fix_type`, `confidence`) for undefined variables, type mismatches, and syntax errors so an AI orchestrator or developer can repair `.c64` code automatically.
