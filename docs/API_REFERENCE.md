# PYC64 API Reference

Complete reference for PYC64's TypeScript compiler API, HTTP REST endpoints, and built-in C64 Hardware/Sound functions.

---

## 1. Programmatic Compiler API (`src/compiler/`)

| Function | Module | Description |
|---|---|---|
| `compileSource(src)` | `compiler.ts` | Runs lexer, parser, optimizer, and BASIC generator; returns `CompileResult`. |
| `compileToPrg(src, options?)` | `compiler.ts` | Plans memory (respecting `reservedZp` & `engineManifest`), generates 6502 code, links runtime, and returns `{ prg: Uint8Array \| null, result }`. |
| `runPipeline(src, options?)` | `engine.ts` | Full pipeline returning `EngineResult` (`.prg`, BASIC code, listing, labels, `.sym`, metrics, diagnostics, optional 6502 simulation). |
| `processSdkRequest(payload)` | `engine.ts` | Processes JSON SDK/LLM/Engine compile requests and returns the structured JSON response. |

---

## 2. HTTP REST Endpoints (`server.ts`, Port `3000`)

### `GET /health`
Returns `{ "status": "ok" }`.

### `GET /metrics`
Returns `{ "status": "healthy", "compiled_count": number, "average_compile_time_ms": number }`.

### `POST /compile`
SDK/Agent JSON endpoint accepting `source_code`, `options` (`generate_symbols`, `simulate`, `sim_max_steps`, `engine_manifest`, `reserved_zp`, `engine_ram_start`), and `context`. Returns `{ version, status, artifacts, metrics, diagnostics }`.

### `POST /api/ide/compile`
IDE endpoint returning `{ success, prg_base64, prg_size, basic_code, listing, labels, symbols, hex_lines, metrics, diagnostics }`.

### `GET /api/files` · `POST /api/files` · `DELETE /api/files?name=...`
Workspace file management for `.c64` and `.asm` source buffers.

---

## 3. Built-in Hardware, Graphics & Engine Functions

### Screen, Text & System
- `clear_screen()` — Clears PETSCII screen memory.
- `print(val)` / `println(val)` — Prints string literal or byte value via KERNAL `CHROUT`.
- `print_at(col, row, "TEXT")` — Positions cursor (`KERNAL PLOT`) and prints string.
- `border_color(color)` — Writes VIC-II `$D020`.
- `screen_color(color)` — Writes VIC-II `$D021`.
- `text_color(color)` — Writes `$0286`.
- `wait_frames(n)` / `wait(n)` — Waits `n` raster frames.
- `poke(addr, val)` / `poke16(addr, val)` — Writes 8-bit / 16-bit value to memory.
- `peek(addr)` / `peek16(addr)` — Reads 8-bit / 16-bit value from memory.
- `sei()` / `cli()` — Disables / enables CPU interrupts.
- `kernal_chrout(ch)` / `kernal_chrin()` — Direct KERNAL I/O.

### Sprites, Raster & VIC-II
- `sprite_enable(idx, on)` — Enables/disables sprite `0–7` (`$D015`).
- `sprite_pos(idx, x, y)` — Sets 9-bit X and 8-bit Y position (`$D000–$D010`).
- `sprite_color(idx, color)` — Sets sprite color (`$D027+idx`).
- `sprite_pointer(idx, ptr)` — Sets sprite data pointer (`$07F8+idx`).
- `sprite_multicolor(idx, on)` / `sprite_stretch(idx, x2, y2)` / `sprite_config(mc0, mc1)`
- `vic_bank(bank)` — Selects VIC-II 16KB bank `0–3` via CIA2 `$DD00`.
- `raster_line()` — Reads current raster line (`$D012`).
- `raster_irq(line)` — Configures target raster IRQ compare line.
- `scroll_x(px)` / `scroll_y(px)` — Sets fine scroll (`$D016` / `$D011`).
- `bitmap_mode(on)` / `multicolor_mode(on)` / `bitmap_clear()`
- `sprite_collision_sprite()` / `sprite_collision_data()` — Reads `$D01E` / `$D01F`.

### External Engine ABI (`C64GameEngine` Bridge)
- `asm_call(target, ...args)` — Calls an external 6502 routine by manifest name (e.g. `asm_call("engine_sprite_move", id, x, y)`) or fixed 16-bit address (e.g. `asm_call($C200, argA, argX, argY)`).
  - Default register ABI when calling by address: `arg0 -> A`, `arg1 -> X`, `arg2 -> Y`.
  - When defined in `engine_manifest.routines`, each parameter can target `A`, `X`, `Y`, `FB`, `FC`, `FD`, `FE`, `FBFC` (16-bit word in `$FB/$FC`), or `FDFE` (16-bit word in `$FD/$FE`).

---

## 4. Sound API (MOS 6581/8580 SID)

### Global Controls
- `sid_volume(vol: byte)` — Master volume `0–15` (`$D418` low nibble).
- `sid_random()` — Reads Oscillator 3 noise/random byte (`$D41B`).
- `sid_clear()` — Clears all 25 SID registers (`$D400–$D418`).
- `sid_filter(cutoff: word, resonance: byte, mode: byte)` — Configures 11-bit cutoff (`0–2047`), 4-bit resonance (`0–15`), voice routing bits (`1, 2, 4`), and filter mode (`16=LP, 32=BP, 64=HP`).

### Voice Controls (`voice` = `0`, `1`, or `2`)
- `sid_setup(voice: byte, attack: byte, decay: byte, sustain: byte, release: byte)` — Sets ADSR (`0–15` each).
- `sid_freq(voice: byte, freq: word)` — Sets 16-bit frequency (`0–65535`).
- `sid_pw(voice: byte, width: word)` — Sets 12-bit pulse width (`0–4095`).
- `sid_gate(voice: byte, waveform: byte, on: byte)` — Controls gate bit (`1=on, 0=release`) and waveform (`16=Triangle, 32=Sawtooth, 64=Pulse, 128=Noise`).
