import type { EngineManifest, EngineRoutineSpec } from './types';

export interface EngineModuleMeta {
  name: string;
  flag: string;
  requires: string[];
  zpBytes: number;
  ramBytes: number;
  description: string;
}

/**
 * Real module inventory synced from alby69/C64GameEngine (engine/modules.tsv)
 */
export const C64_GAME_ENGINE_MODULES: EngineModuleMeta[] = [
  { name: 'vic_driver', flag: 'CORE', requires: [], zpBytes: 6, ramBytes: 10, description: 'VIC-II video driver: init, colors, screen, raster sync, scroll & UDG charset' },
  { name: 'sid_driver', flag: 'CORE', requires: [], zpBytes: 4, ramBytes: 20, description: '3-voice SID audio driver: waveforms, ADSR envelopes, notes & SFX' },
  { name: 'sprite_mgr', flag: 'CORE', requires: [], zpBytes: 5, ramBytes: 25, description: '8 hardware sprite manager ($D000-$D02E) with slot allocation & color/frame' },
  { name: 'input', flag: 'CORE', requires: [], zpBytes: 6, ramBytes: 29, description: 'CIA 1 input driver: joystick ports 1/2, edge debounce & keyboard matrix' },
  { name: 'text', flag: 'CORE', requires: [], zpBytes: 6, ramBytes: 5, description: 'Screen/Color RAM text rendering, cursor, 4/6-digit BCD & decimal output' },
  { name: 'math', flag: 'CORE', requires: [], zpBytes: 4, ramBytes: 5, description: '8/16-bit arithmetic (mul8, div8, abs, clamp), xorshift RNG & 32-angle vectors' },
  { name: 'macros', flag: 'CORE', requires: [], zpBytes: 0, ramBytes: 0, description: 'Shared ACME macros (set_ptr, frame_loop, set_raster_hook)' },
  { name: 'irq', flag: 'ENGINE_USE_IRQ', requires: [], zpBytes: 0, ramBytes: 4, description: 'Unified raster IRQ arbiter ($0314/$0315) with callback registration' },
  { name: 'sprite_mux', flag: 'ENGINE_USE_SPRITE_MUX', requires: [], zpBytes: 5, ramBytes: 270, description: 'VIC-II raster multiplexer for up to 24 virtual sprites ($C000-$C10D)' },
  { name: 'tilemap', flag: 'ENGINE_USE_TILEMAP', requires: [], zpBytes: 4, ramBytes: 6, description: '40x25 screens, RLE decompression, tile lookup & grid rendering' },
  { name: 'collision', flag: 'ENGINE_USE_COLLISION', requires: [], zpBytes: 4, ramBytes: 2, description: 'AABB, toroidal & hardware latch ($D01E/$D01F) collisions' },
  { name: 'music_player', flag: 'ENGINE_USE_MUSIC', requires: [], zpBytes: 3, ramBytes: 7, description: '50 Hz music sequencer on SID Voice 2' },
  { name: 'raster_lanes', flag: 'ENGINE_USE_RASTER_LANES', requires: [], zpBytes: 2, ramBytes: 53, description: 'Independent fine horizontal scroll ($D016) up to 16 raster lanes' },
  { name: 'tile_collision_ext', flag: 'ENGINE_USE_TILE_COLLISION_EXT', requires: ['tilemap'], zpBytes: 4, ramBytes: 2, description: '40x25 attribute-map collision & object pool AABB' },
  { name: 'object_pool', flag: 'ENGINE_USE_OBJECT_POOL', requires: ['sprite_mux'], zpBytes: 4, ramBytes: 164, description: 'Dynamic SoA pool for up to 16 entities integrated with sprite_mux' },
  { name: 'platformer_physics', flag: 'ENGINE_USE_PLATFORMER_PHYSICS', requires: ['tile_collision_ext', 'object_pool'], zpBytes: 2, ramBytes: 4, description: 'Platformer gravity, stepped slopes & ladder descent' },
  { name: 'platformer_player', flag: 'ENGINE_USE_PLATFORMER_PLAYER', requires: ['tile_collision_ext'], zpBytes: 2, ramBytes: 24, description: 'Platformer player FSM (IDLE/WALK/CLIMB/JUMP)' },
  { name: 'engine_api', flag: 'ENGINE_USE_API_TABLE', requires: [], zpBytes: 0, ramBytes: 51, description: 'Relocatable jump table & ABI constants (ENGINE_API_VER)' },
  { name: 'c64assert', flag: 'ENGINE_USE_ASSERT', requires: [], zpBytes: 0, ramBytes: 0, description: 'Runtime assertions & debug_panic controlled by DEBUG_MODE' },
  { name: 'grid_utils', flag: 'ENGINE_USE_GRID_UTILS', requires: [], zpBytes: 4, ramBytes: 0, description: 'NxM grid & cell map rendering to Screen/Color RAM' },
];

export const C64_GAME_ENGINE_ZP_RESERVED: number[] = Array.from(
  { length: 0x1f - 0x02 + 1 },
  (_, i) => 0x02 + i
);

/**
 * ABI Jump-Table preset matching C64GameEngine/engine/engine_api.inc
 */
export const C64_GAME_ENGINE_ROUTINES: Record<string, EngineRoutineSpec> = {
  engine_api_vic_init: { params: [], description: 'Initialize VIC-II screen & colors' },
  engine_api_vic_set_border: { params: ['A'], description: 'Set border color ($D020) from A' },
  engine_api_vic_set_bg: { params: ['A'], description: 'Set background color ($D021) from A' },
  engine_api_vic_clear_screen: { params: [], description: 'Clear screen RAM ($0400-$07E7)' },
  engine_api_vic_wait_raster: { params: ['A'], description: 'Wait for raster line in A' },
  engine_api_sid_init: { params: [], description: 'Initialize SID chip ($D400-$D41C)' },
  engine_api_sid_play_sfx: { params: ['A'], description: 'Trigger SFX ID in A' },
  engine_api_sprite_init: { params: [], description: 'Reset all 8 hardware sprite slots' },
  engine_api_sprite_alloc: { params: [], description: 'Allocate free sprite slot (returns slot in A)' },
  engine_api_sprite_move: { params: ['A', 'X', 'Y'], description: 'Move sprite slot A to (X, Y)' },
  engine_api_sprite_enable: { params: ['A'], description: 'Enable sprite slot A' },
  engine_api_sprite_disable: { params: ['A'], description: 'Disable sprite slot A' },
  engine_api_input_init: { params: [], description: 'Initialize CIA 1 joystick/keyboard ports' },
  engine_api_input_read_joy: { params: [], description: 'Read combined joystick ports 1/2' },
  engine_api_text_init: { params: [], description: 'Initialize text cursor & color RAM' },
  engine_api_text_gotoxy: { params: ['A', 'X'], description: 'Move text cursor to row A, col X' },
  engine_api_text_print: { params: ['A', 'X'], description: 'Print 0-terminated string (A=hi, X=lo)' },
};

/**
 * Extended Level-3 C64GameEngine module routines (sprite_mux, tilemap, collision, object_pool, music_player)
 */
export const C64_GAME_ENGINE_EXTENDED_ROUTINES: Record<string, EngineRoutineSpec> = {
  // sprite_mux (ENGINE_USE_SPRITE_MUX = 1, up to 24 virtual sprites at $C000-$C10D)
  mux_init: { params: [], description: 'Initialize 24-sprite raster multiplexer and install IRQ handler' },
  mux_begin_frame: { params: [], description: 'Reset virtual sprite queue (MUX_VCOUNT = 0)' },
  mux_add_sprite: { params: ['A', 'Y'], description: 'Queue virtual sprite (ZP_TMP_X/HI, ZP_TMP_Y, A=block, Y=color)' },
  mux_publish: { params: [], description: 'Sort virtual sprites by Y and publish atomically to raster IRQ' },

  // tilemap (ENGINE_USE_TILEMAP = 1, 40x25 screens & RLE decompression)
  tilemap_draw_screen: { params: [], description: 'Copy 1000B chars (ZP_SRC) + 1000B colors (ZP_DST) to Screen/Color RAM' },
  tilemap_unpack_rle: { params: [], description: 'Decompress [count, val], $00 RLE stream from (ZP_SRC) to (ZP_DST)' },
  tilemap_set_lookup: { params: [], description: 'Store tile->char (ZP_SRC) and tile->color (ZP_DST) lookup pointers' },
  tilemap_render_grid: { params: [], description: 'Render TILE_WIDTH x TILE_HEIGHT tile grid at (ZP_SRC) using lookup tables' },
  tilemap_fill_row: { params: ['A', 'X', 'Y'], description: 'Fill 40-column row A with screen char X and color Y' },
  tilemap_copy_row: { params: ['A'], description: 'Copy 40 bytes from (ZP_SRC) to Screen RAM row A' },
  tilemap_plot: { params: ['A', 'X', 'Y'], description: 'Plot char A at col X, row Y with color ZP_ARG' },

  // collision (ENGINE_USE_COLLISION = 1, AABB, toroidal, and $D01E/$D01F latch)
  coll_poll_hw: { params: [], description: 'Latch VIC-II $D01E/$D01F collision registers into $0354/$0355' },
  coll_sprite_hit: { params: ['A'], description: 'Check latched sprite-sprite collision for slot A (returns 1/0 in A)' },
  coll_bg_hit: { params: ['A'], description: 'Check latched sprite-background collision for slot A (returns 1/0 in A)' },
  coll_check_aabb: { params: ['A', 'X'], description: '8-bit AABB test (ZP_TMP_X/Y vs ZP_ARG/ARG2, A=halfW, X=halfH -> A=1/0)' },
  coll_check_toroidal: { params: ['A'], description: 'Toroidal wrap-around box collision check (A=radius -> A=1/0)' },

  // object_pool (ENGINE_USE_OBJECT_POOL = 1, 16 SoA entities integrated with sprite_mux)
  pool_init: { params: ['A'], description: 'Initialize object pool capacity (1..16) and clear SoA arrays ($C140-$C1DF)' },
  pool_spawn: { params: ['A', 'Y'], description: 'Spawn entity in pool (ZP_TMP_X/HI/Y, ZP_ARG=kind, ZP_ARG2=vx, A=blk, Y=col -> A=slot)' },
  pool_despawn: { params: ['X'], description: 'Free entity slot X (0..15)' },
  pool_set_updater: { params: ['A', 'X'], description: 'Register per-entity update callback (A=<addr, X=>addr)' },
  pool_update_all: { params: [], description: 'Invoke registered updater callback for each active pool slot' },
  pool_draw_all: { params: [], description: 'Queue all active pool entities into sprite_mux' },

  // music_player (ENGINE_USE_MUSIC = 1, 50 Hz Voice 2 sequencer)
  mus_init: { params: ['A', 'X', 'Y'], description: 'Init SID Voice 2 sequencer (A=speed, X=<track, Y=>track)' },
  mus_start: { params: [], description: 'Start music sequencer from step 0' },
  mus_stop: { params: [], description: 'Stop music sequencer and mute Voice 2' },
  mus_tick: { params: [], description: 'Advance music sequencer by 1 frame (50 Hz)' },
};

export const C64_GAME_ENGINE_ALL_ROUTINES: Record<string, EngineRoutineSpec> = {
  ...C64_GAME_ENGINE_ROUTINES,
  ...C64_GAME_ENGINE_EXTENDED_ROUTINES,
};

export function createC64GameEnginePreset(
  symbolTable: Record<string, number> = {},
  includeExtended = true
): EngineManifest {
  const sourceRoutines = includeExtended ? C64_GAME_ENGINE_ALL_ROUTINES : C64_GAME_ENGINE_ROUTINES;
  const routines: Record<string, EngineRoutineSpec> = {};
  for (const [name, spec] of Object.entries(sourceRoutines)) {
    const shortName = name.replace(/^engine_api_/, '');
    const addr = symbolTable[name] ?? symbolTable[shortName];
    routines[name] = {
      ...spec,
      ...(typeof addr === 'number' ? { addr } : {}),
    };
  }
  return {
    name: 'C64GameEngine',
    memory: {
      engine_ram_start: 0xc000,
      engine_ram_end: 0xc828,
      reserved_zp: [...C64_GAME_ENGINE_ZP_RESERVED],
    },
    routines,
  };
}

/**
 * Parse VICE .sym / ACME symbol listing lines into { symbolName: addr }
 */
export function parseEngineSymbols(symText: string): Record<string, number> {
  const map: Record<string, number> = {};
  for (const rawLine of symText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    // VICE format: "al C:0813 .engine_api_vic_init" or "al 0813 .label"
    const viceMatch = line.match(/^al\s+(?:C:)?([0-9a-fA-F]{1,4})\s+\.?([A-Za-z0-9_]+)/i);
    if (viceMatch) {
      map[viceMatch[2]] = parseInt(viceMatch[1], 16);
      continue;
    }
    // ACME equate format: "engine_api_vic_init = $0813" (with optional trailing comment)
    const eqMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\$([0-9a-fA-F]{1,4})/);
    if (eqMatch) {
      map[eqMatch[1]] = parseInt(eqMatch[2], 16);
    }
  }
  return map;
}

/**
 * Generate Level-3 PYC64 (.c64) DSL wrapper functions & memory constants from an EngineManifest
 */
export function generateC64DslWrappers(manifest: EngineManifest): string {
  const lines: string[] = [
    '# Auto-generated PYC64 Level-3 DSL Wrappers for C64GameEngine',
    '# Do not edit manually — regenerate from engine_api.inc / manifest',
    '',
    '# C64GameEngine Shared RAM Constants (c64hw.inc)',
    'MUX_VY: word = $C000',
    'MUX_VX_LO: word = $C018',
    'MUX_VX_HI: word = $C030',
    'MUX_VCOUNT: word = $C108',
    'MUX_FRM: word = $C10D',
    'POOL_ACTIVE: word = $C140',
    'POOL_X_LO: word = $C150',
    'POOL_X_HI: word = $C160',
    'POOL_Y: word = $C170',
    'POOL_VX: word = $C180',
    'POOL_VY: word = $C190',
    'POOL_STATE: word = $C1A0',
    'POOL_TIMER: word = $C1B0',
    'POOL_ACTIVE_N: word = $0385',
    'COLL_SPR_CACHE: word = $0354',
    'COLL_BG_CACHE: word = $0355',
    '',
  ];

  const extendedSignatures: Record<string, { sig: string; body: string }> = {
    mux_init: { sig: 'def dsl_mux_init():', body: '    mux_init()' },
    mux_begin_frame: { sig: 'def dsl_mux_begin_frame():', body: '    mux_begin_frame()' },
    mux_add_sprite: {
      sig: 'def dsl_mux_add_sprite(x: word, y: byte, blk: byte, col: byte):',
      body: '    mux_add_sprite(x, y, blk, col)',
    },
    mux_publish: { sig: 'def dsl_mux_publish():', body: '    mux_publish()' },
    tilemap_draw_screen: {
      sig: 'def dsl_tilemap_draw_screen(chars_ptr: word, colors_ptr: word):',
      body: '    tilemap_draw_screen(chars_ptr, colors_ptr)',
    },
    tilemap_unpack_rle: {
      sig: 'def dsl_tilemap_unpack_rle(rle_ptr: word, dst_ptr: word):',
      body: '    tilemap_unpack_rle(rle_ptr, dst_ptr)',
    },
    tilemap_set_lookup: {
      sig: 'def dsl_tilemap_set_lookup(chars_ptr: word, colors_ptr: word):',
      body: '    tilemap_set_lookup(chars_ptr, colors_ptr)',
    },
    tilemap_render_grid: {
      sig: 'def dsl_tilemap_render_grid(grid_ptr: word, width: byte, height: byte):',
      body: '    tilemap_render_grid(grid_ptr, width, height)',
    },
    tilemap_fill_row: {
      sig: 'def dsl_tilemap_fill_row(row: byte, ch: byte, col: byte):',
      body: '    tilemap_fill_row(row, ch, col)',
    },
    tilemap_copy_row: {
      sig: 'def dsl_tilemap_copy_row(row: byte, row_ptr: word):',
      body: '    tilemap_copy_row(row, row_ptr)',
    },
    tilemap_plot: {
      sig: 'def dsl_tilemap_plot(ch: byte, col: byte, row: byte, color: byte):',
      body: '    tilemap_plot(ch, col, row, color)',
    },
    coll_poll_hw: { sig: 'def dsl_coll_poll_hw():', body: '    coll_poll_hw()' },
    coll_sprite_hit: {
      sig: 'def dsl_coll_sprite_hit(slot: byte) -> byte:',
      body: '    return coll_sprite_hit(slot)',
    },
    coll_bg_hit: {
      sig: 'def dsl_coll_bg_hit(slot: byte) -> byte:',
      body: '    return coll_bg_hit(slot)',
    },
    coll_check_aabb: {
      sig: 'def dsl_coll_check_aabb(x1: byte, y1: byte, x2: byte, y2: byte, half_w: byte, half_h: byte) -> byte:',
      body: '    return coll_check_aabb(x1, y1, x2, y2, half_w, half_h)',
    },
    coll_check_toroidal: {
      sig: 'def dsl_coll_check_toroidal(x1: byte, y1: byte, x2: byte, y2: byte, radius: byte) -> byte:',
      body: '    return coll_check_toroidal(x1, y1, x2, y2, radius)',
    },
    pool_init: { sig: 'def dsl_pool_init(capacity: byte):', body: '    pool_init(capacity)' },
    pool_spawn: {
      sig: 'def dsl_pool_spawn(x: word, y: byte, kind: byte, vx: byte, blk: byte, col: byte) -> byte:',
      body: '    return pool_spawn(x, y, kind, vx, blk, col)',
    },
    pool_despawn: { sig: 'def dsl_pool_despawn(slot: byte):', body: '    pool_despawn(slot)' },
    pool_set_updater: {
      sig: 'def dsl_pool_set_updater(fn_ptr: word):',
      body: '    pool_set_updater(fn_ptr)',
    },
    pool_update_all: { sig: 'def dsl_pool_update_all():', body: '    pool_update_all()' },
    pool_draw_all: { sig: 'def dsl_pool_draw_all():', body: '    pool_draw_all()' },
    mus_init: {
      sig: 'def dsl_mus_init(speed: byte, track_ptr: word):',
      body: '    mus_init(speed, track_ptr)',
    },
    mus_start: { sig: 'def dsl_mus_start():', body: '    mus_start()' },
    mus_stop: { sig: 'def dsl_mus_stop():', body: '    mus_stop()' },
    mus_tick: { sig: 'def dsl_mus_tick():', body: '    mus_tick()' },
  };

  for (const [name, spec] of Object.entries(manifest.routines || {})) {
    if (spec.description) lines.push(`# ${spec.description}`);
    if (extendedSignatures[name]) {
      lines.push(extendedSignatures[name].sig);
      lines.push(extendedSignatures[name].body);
      lines.push('');
      continue;
    }
    const fnName = name.replace(/^engine_api_/, 'eng_');
    const slots = spec.params || [];
    const params = slots.map((slot, idx) => {
      const pName = `arg${idx}`;
      const pType = slot === 'FBFC' || slot === 'FDFE' ? 'word' : 'byte';
      return `${pName}: ${pType}`;
    });
    const callArgs = [`"${name}"`, ...slots.map((_, idx) => `arg${idx}`)];
    lines.push(`def ${fnName}(${params.join(', ')}):`);
    lines.push(`    asm_call(${callArgs.join(', ')})`);
    lines.push('');
  }
  return lines.join('\n');
}
