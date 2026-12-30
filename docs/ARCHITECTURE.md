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
1. **Lexer**: Tokenizes Python-like indentation blocks, numbers (`$hex`, `%bin`, floats, ints), strings, operators, and hardware built-ins.
2. **Parser**: Produces an AST supporting typed declarations (`var: type = expr`), `def fn(...) -> type:`, `struct`, arrays, pointers (`&`, `*`), `if/elif/else`, `while`, and `for ... in range(...)`.
3. **Memory Planner**:
   - Analyzes variable access frequencies and function call-graph reachability.
   - Allocates frequently used scalars to **Zero Page** (`$02–$8B`), avoiding C64 BASIC/KERNAL/float work areas and any **reserved engine Zero-Page addresses**.
   - Places remaining globals, arrays, and strings in **BSS**.
4. **Code Generator & Emitter**: Emits MOS 6502 opcodes directly into a byte buffer, tracks labels/fixups, and produces a cycle-accurate disassembly listing and VICE `.sym` label table.
5. **PRG Builder**: Prepends the `$0801` load header and 12-byte `SYS 2061` BASIC bootstrap (`PRG_CODE_OFFSET = $080D`), links only the runtime routines actually referenced by the AST, appends BSS, resolves all jump/branch/lo-hi fixups, and validates memory boundaries against external runtime regions.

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
- **Indentation**: 4 spaces per block.
- **Top-level declarations**: Only `struct`, `def`, or typed global variables (`score: word = 0`) are valid at module scope. Entry point is `def main():`.
- **Control flow**: `if / elif / else`, `while cond:`, `for i: byte in range(start, end):`, `break`, `continue`, `return`.

---

## 3. The 4-Level Hardware DSL

| Level | Abstraction | Example |
|---|---|---|
| **Level 0 — Native** | Direct memory & 6502/ABI calls | `poke($D020, 0)`, `peek($DC00)`, `asm_call($C200, x, y)` |
| **Level 1 — Named Symbols** | Hardware register constants | `BORDER: word = $D020`, `poke(BORDER, 0)` |
| **Level 2 — Hardware Ops** | Functional chip helpers | `border_color(0)`, `sprite_pos(0, x, y)`, `sid_freq(0, 440)` |
| **Level 3 — Components** | Object/engine wrappers (generated from `C64GameEngine` manifest) | `s = Sprite(0); s.enable(1); s.pos(300, 100)` |
| **Level 4 — System Framework** | Declarative game loop, raster IRQs & engine runtime orchestration | PYC64 logic driving `C64GameEngine` ASM modules |

---

## 4. Dual-Repo Architecture: PYC64 + C64GameEngine

Following **KISS** and **DRY**, PYC64 and **C64GameEngine** split responsibilities cleanly:

- **PYC64 (High-Level Orchestrator)**: Compiles game state, scoring, AI, and level logic written in Python-like `.c64` syntax into compact 6502 code.
- **C64GameEngine (Optimized ASM Runtime)**: Provides cycle-critical, pre-tested 6502 modules (`vic_driver`, `sprite_mux`, `tilemap`, `collision`, `sid_driver`).

### 3-Layer Integration Bridge
1. **Layer 1 — Manifest-Driven Wrapper Generation**: `C64GameEngine` publishes a JSON manifest describing its routines, entry addresses, and ABI parameters; PYC64 consumes those definitions without duplicating register code.
2. **Layer 2 — Hybrid ABI Linking (`asm_call` / `engineManifest`)**: PYC64 emits ABI-compliant parameter setup (`A`, `X`, `Y`, and Zero-Page `$FB–$FE`) followed by `JSR <addr>` (direct link) or tracks unresolved external imports for downstream static linking.
3. **Layer 3 — Shared Memory Map (`docs/engine_memory_map.json`)**: Both repositories agree on reserved Zero-Page and RAM bands (e.g. `$C000–$CFFF` for engine code/object pools) so PYC64's Memory Planner and `PRGBuilder` never overwrite engine RAM.
