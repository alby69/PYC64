# PYC64 API Reference

Complete reference for PYC64's TypeScript compiler API, HTTP REST endpoints, and built-in C64 Hardware/Sound functions.

---

## 1. Programmatic Compiler API (`src/compiler/`)

| Function | Module | Description |
|---|---|---|
| `compileSource(src)` | `compiler.ts` | Runs lexer, parser, optimizer, and BASIC generator; returns `CompileResult`. |
| `compileToPrg(src, options?)` | `compiler.ts` | Plans memory (respecting `reservedZp` & `engineManifest`), generates 6502 code, links runtime/engine symbols, and returns `{ prg: Uint8Array \| null, result }`. |
| `runPipeline(src, options?)` | `engine.ts` | Full pipeline returning `EngineResult` (`.prg`, BASIC code, ACME `.asm`, listing, 1:1 `source_map`, labels, `.sym`, `external_imports`, metrics, diagnostics, optional 6502 simulation). |
| `processSdkRequest(payload)` | `engine.ts` | Processes JSON SDK/LLM/Engine compile requests and returns the structured JSON response. |
| `createC64GameEnginePreset(syms?)` | `c64EngineBridge.ts` | Builds the 43-routine `EngineManifest` (core `engine_api_*` + extended Level-3 modules) and ZP/RAM reservation map. |
| `emitKernalCall` / `KERNAL_ROUTINES` | `kernalApi.ts` | Maps `kernal_*` built-in functions to optimal 6502 register loads and `JSR` calls to C64 KERNAL ROM vectors (`$FFBA–$FFF0`). |
| `convertPngToC64Sprite` / `convertTiledMapToRle` / `convertMelodyToSidData` | `assetPipeline.ts` | Converts PNG/grid sprites (64B), Tiled JSON/matrices (RLE), and note sequences (PAL SID triplets) into `.c64` arrays and ACME `!byte` blocks. |

---

## 2. HTTP REST Endpoints (`server.ts`, Port `3000`)

### `GET /health`
Returns `{ "status": "ok" }`.

### `GET /metrics`
Returns `{ "status": "healthy", "compiled_count": number, "average_compile_time_ms": number }`.

### `POST /compile`
SDK/Agent JSON endpoint accepting `source_code`, `options` (`generate_symbols`, `simulate`, `sim_max_steps`, `engine_mode`, `engine_manifest`, `engine_symbols`, `engine_binary_base64`, `engine_load_addr`, `reserved_zp`, `engine_ram_start`), and `context`. Returns `{ version, status, artifacts, metrics, diagnostics }`.

### `POST /api/ide/compile`
IDE endpoint returning `{ success, prg_base64, prg_size, basic_code, acme_asm, listing, source_map, labels, symbols, external_imports, hex_lines, metrics, diagnostics }`.

### `GET /api/engine/memory-map` · `GET /api/engine/bridge`
Returns the shared memory contract (`docs/engine_memory_map.json`), `C64GameEngine` module inventory, ABI presets, and Level-3 `.c64` DSL wrappers.

### `POST /api/assets/convert`
Integrated Asset Pipeline converter accepting `type` (`sprite_png`, `sprite_grid`, `tilemap`, `sid`) and returning C64 byte arrays, `.c64` initialized array declarations, and ACME `!byte` blocks.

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

### C64 KERNAL ROM Routines (`kernalApi.ts`)
- `kernal_print_char(c)` / `kernal_chrout(c)` — Calls `CHROUT` (`$FFD2`, `A = char`).
- `kernal_read_char()` / `kernal_chrin()` — Calls `CHRIN` (`$FFCF`, returns `A`).
- `kernal_getin()` — Non-blocking keyboard scan via `GETIN` (`$FFE4`, returns `A`, `0` if empty).
- `kernal_check_stop()` — Calls `STOP` (`$FFE1`, returns `1` if RUN/STOP pressed else `0`).
- `kernal_set_cursor(x, y)` — Sets cursor via `PLOT` (`$FFF0` with `CLC`, `X = col`, `Y = row`).
- `cx, cy = kernal_get_cursor()` — Reads cursor via `PLOT` (`$FFF0` with `SEC`, `X = col`, `Y = row`).
- `kernal_setlfs(lfn, dev, sec)` — Calls `SETLFS` (`$FFBA`, `A = lfn`, `X = dev`, `Y = sec`).
- `kernal_setnam(name)` / `kernal_setnam(ptr, len)` — Calls `SETNAM` (`$FFBD`, `A = len`, `X/Y = ptr`).
- `kernal_load(addr, name, verify)` — Calls `SETNAM` (if filename provided) + `LOAD` (`$FFD5`, `A = 0/1`, `X/Y = addr`, returns `0` or KERNAL error code).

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

### External Engine ABI & Level-3 Extended DSL (`C64GameEngine` Bridge)
- `asm_call(target, ...args)` — Calls an external 6502 routine by manifest name (e.g. `asm_call("engine_api_sprite_move", id, x, y)`) or fixed 16-bit address (e.g. `asm_call($C200, argA, argX, argY)`).
- **`sprite_mux`** (24 virtual sprites at `$C000–$C10D`): `mux_init()`, `mux_begin_frame()`, `mux_add_sprite(x, y, blk, col)`, `mux_publish()`.
- **`tilemap`** (40x25 RLE & grid rendering): `tilemap_draw_screen(chars_ptr, colors_ptr)`, `tilemap_unpack_rle(rle_ptr, dst_ptr)`, `tilemap_set_lookup(chars_ptr, colors_ptr)`, `tilemap_render_grid(grid_ptr, width, height)`, `tilemap_fill_row(row, ch, col)`, `tilemap_copy_row(row, row_ptr)`, `tilemap_plot(ch, col, row, color)`.
- **`collision`** (`$D01E/$D01F` latch, AABB, toroidal): `coll_poll_hw()`, `coll_sprite_hit(slot)`, `coll_bg_hit(slot)`, `coll_check_aabb(x1, y1, x2, y2, half_w, half_h)`, `coll_check_toroidal(x1, y1, x2, y2, radius)`.
- **`object_pool`** (16 SoA entities): `pool_init(capacity)`, `pool_spawn(x, y, kind, vx, blk, col)`, `pool_despawn(slot)`, `pool_set_updater(fn_ptr)`, `pool_update_all()`, `pool_draw_all()`.
- **`music_player`** (50 Hz Voice 2 sequencer): `mus_init(speed, track_ptr)`, `mus_start()`, `mus_stop()`, `mus_tick()`.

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
