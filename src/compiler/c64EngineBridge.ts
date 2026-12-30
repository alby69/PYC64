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

export function createC64GameEnginePreset(
  symbolTable: Record<string, number> = {}
): EngineManifest {
  const routines: Record<string, EngineRoutineSpec> = {};
  for (const [name, spec] of Object.entries(C64_GAME_ENGINE_ROUTINES)) {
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
    // ACME equate format: "engine_api_vic_init = $0813"
    const eqMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\$([0-9a-fA-F]{1,4})/);
    if (eqMatch) {
      map[eqMatch[1]] = parseInt(eqMatch[2], 16);
    }
  }
  return map;
}

/**
 * Generate Level-3 PYC64 (.c64) DSL wrapper functions from an EngineManifest
 */
export function generateC64DslWrappers(manifest: EngineManifest): string {
  const lines: string[] = [
    '# Auto-generated PYC64 Level-3 DSL Wrappers for C64GameEngine',
    '# Do not edit manually — regenerate from engine_api.inc / manifest',
    '',
  ];
  for (const [name, spec] of Object.entries(manifest.routines || {})) {
    const fnName = name.replace(/^engine_api_/, 'eng_');
    const slots = spec.params || [];
    const params = slots.map((slot, idx) => {
      const pName = `arg${idx}`;
      const pType = slot === 'FBFC' || slot === 'FDFE' ? 'word' : 'byte';
      return `${pName}: ${pType}`;
    });
    const callArgs = [`"${name}"`, ...slots.map((_, idx) => `arg${idx}`)];
    if (spec.description) lines.push(`# ${spec.description}`);
    lines.push(`def ${fnName}(${params.join(', ')}):`);
    lines.push(`    asm_call(${callArgs.join(', ')})`);
    lines.push('');
  }
  return lines.join('\n');
}
