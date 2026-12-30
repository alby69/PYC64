# PYC64 Compiler & Integration Architecture

PYC64 translates a Python-inspired, statically typed subset of Python (`.c64`) into Commodore 64 **6502 machine code (`.prg`)** and **BASIC V2 (`.bas`)**, paired with a Web IDE and 6502 CPU simulator.

---

## 1. Compiler Pipeline

```
Source (.c64)
  │
  ▼
Lexer (src/compiler/lexer.ts)          ──► Indentation tokens (INDENT/DEDENT), hex ($D020), bin (%1010)
  │
  ▼
Parser (src/compiler/parser.ts)        ──► Typed AST (Program, FuncDecl, VarDecl, Struct, Loops)
  │
  ▼
Optimizer (src/compiler/optimizer.ts)  ──► Constant folding & AST cleanup
  │
  ├──► BASICGenerator (basicGen.ts)    ──► C64 BASIC V2 listing
  │
  ▼
Memory Planner (compiler.ts)           ──► Frequency-sorted Zero-Page ($02–$8B) + BSS + reserved engine ZP
  │
  ▼
CodeGenerator (codeGen.ts)             ──► 6502 instruction emission + ABI calls (`asm_call` / externs)
  │
  ▼
PRGBuilder (prgBuilder.ts)             ──► BASIC SYS 2061 stub ($0801) + code + runtime + BSS + fixup resolution
```

### Key Pipeline Stages
1. **Lexer (`lexer.ts`)**: Tokenizes Python-like indentation blocks (suppressing `INDENT`/`DEDENT` inside `[]`/`()`), numbers (`$hex`, `%bin`, floats, ints), strings, operators, and hardware/engine built-ins.
2. **Parser (`parser.ts`)**: Produces a typed AST supporting variable declarations (`var: type = expr`), initialized arrays (`byte[] = [...]`), `def fn(...) -> type:`, `struct`, pointers (`&`, `*`), `if/elif/else`, `while`, and `for ... in range(...)`.
3. **Optimizer (`optimizer.ts`)**: Performs constant folding, algebraic identities, constant-bound loop unrolling, and intra-block / inter-function dead-code elimination (preserving callback targets passed via `&fn`).
4. **Memory Planner (`compiler.ts`)**:
   - Analyzes variable access frequencies and function call-graph reachability.
   - Allocates frequently used scalars to **Zero Page** (`$02–$8B`), avoiding C64 BASIC/KERNAL/float work areas and any **reserved engine Zero-Page addresses** (`$02–$1F` in Engine ABI mode).
   - Places remaining globals, initialized arrays, and strings in **BSS**.
5. **Code Generator & Emitter (`codeGen.ts`, `codeEmitter.ts`)**: Emits MOS 6502 opcodes directly into a byte buffer, lowers `asm_call` and Level-3 engine routines (`sprite_mux`, `tilemap`, `collision`, `object_pool`, `music_player`), tracks labels/fixups, builds a 1:1 `source_map` with PAL cycle estimates (`19,656`/frame), and exports ACME-compatible `.asm` with automatic `ENGINE_USE_*` flags.
6. **PRG Builder (`prgBuilder.ts`)**: Prepends the `$0801` load header and 12-byte `SYS 2061` BASIC bootstrap (`PRG_CODE_OFFSET = $080D`), links only referenced runtime routines, resolves external engine symbols (`engine_symbols`), merges optional `engine_binary_base64` with overlap validation, and outputs the unified `.prg`.

---

## 2. Language Specification

### Supported Types
| Type | Width | Description |
|---|---|---|
| `byte`, `bool` | 1 byte | 8-bit unsigned (`0–255`) / boolean (`True`/`False`) |
| `word`, `uint`, `ptr` | 2 bytes | 16-bit unsigned (`0–65535`) / memory pointer |
| `int` | 2 bytes | 16-bit signed integer |
| `long`, `ulong`, `dword` | 4 bytes | 32-bit integer |
| `q8_8`, `sq8_8`, `q16_8`, `q8_16`, `q16_16` | 2–4 bytes | Fixed-point fractional types |
| `float` | 5 bytes | C64 MFLPT floating point (uses KERNAL/BASIC float routines) |
| `string` | variable | Null-terminated ASCII/PETSCII string |

### Syntax Rules
- **Indentation**: 4 spaces per block (`[]` and `()` allow multi-line literals and calls).
- **Top-level declarations**: `struct`, `def`, typed scalar globals (`score: word = 0`), or initialized/zeroed arrays (`arena_rle: byte[] = [40, 160, 0]`). Entry point is `def main():`.
- **Control flow**: `if / elif / else`, `while cond:`, `for i: byte in range(start, end):`, `break`, `continue`, `return`.

---

## 3. The 4-Level Hardware DSL

| Level | Abstraction | Example |
|---|---|---|
| **Level 0 — Native** | Direct memory & 6502/ABI calls | `poke($D020, 0)`, `peek($DC00)`, `asm_call($C200, x, y)` |
| **Level 1 — Named Symbols** | Hardware & engine memory constants | `MUX_VY: word = $C000`, `POOL_ACTIVE: word = $C140` |
| **Level 2 — Hardware Ops** | Functional VIC-II / SID helpers | `border_color(0)`, `sprite_pos(0, x, y)`, `sid_freq(0, 440)` |
| **Level 3 — Engine Modules** | Dedicated DSL & auto-generated `C64GameEngine` wrappers | `mux_add_sprite(x, y, blk, col)`, `tilemap_unpack_rle(&map, $0400)`, `pool_spawn(...)`, `coll_check_aabb(...)` |
| **Level 4 — Asset & Build Orchestration** | Unified asset pipeline & ACME static linking | `npm run sync-engine`, `npm run build-assets`, `npm run build-game` |

---

## 4. Dual-Repo Architecture: PYC64 + C64GameEngine

Following **KISS** and **DRY**, PYC64 and **C64GameEngine** split responsibilities cleanly:

- **PYC64 (High-Level Orchestrator)**: Compiles game state, scoring, AI, asset data tables, and level logic written in Python-like `.c64` syntax into compact 6502 code.
- **C64GameEngine (Optimized ASM Runtime)**: Provides cycle-critical, pre-tested 6502 modules (`vic_driver`, `sid_driver`, `sprite_mgr`, `sprite_mux`, `tilemap`, `collision`, `object_pool`, `music_player`).

### 3-Layer Integration Bridge
1. **Layer 1 — Sync & Manifest-Driven Wrapper Generation (`c64EngineBridge.ts`, `scripts/sync-engine.ts`)**: Syncs `alby69/C64GameEngine`, builds `engine/engine.asm` (via `acme` CLI or C64GameEngine's TypeScript ACME assembler), parses `.symbols`, and generates Level-3 `.c64` DSL wrappers (`43` ABI routines).
2. **Layer 2 — Hybrid Static Linking (`asm_call` / `PRGBuilder`)**: PYC64 populates target registers/engine Zero-Page slots (`A`, `X`, `Y`, `$09–$1F`, `$FB–$FE`), patches `JSR <addr>` from `engine_symbols`, and merges the relocated engine binary into a single C64 `.prg`.
3. **Layer 3 — Shared Memory Map (`docs/engine_memory_map.json`)**: Both repositories share reserved Zero-Page (`$02–$1F` engine, `$20–$7F` game) and RAM bands (`$C000–$C1DF` mux/pool tables, `$4000+` relocatable engine runtime) with automatic overlap checks in `runPipeline` and `PRGBuilder`.
