export const TT = {
  INT_LIT: 'INT_LIT',
  FLOAT_LIT: 'FLOAT_LIT',
  HEX_LIT: 'HEX_LIT',
  BIN_LIT: 'BIN_LIT',
  STR_LIT: 'STR_LIT',
  KEYWORD: 'KEYWORD',
  TYPE: 'TYPE',
  BUILTIN: 'BUILTIN',
  IDENT: 'IDENT',
  LPAREN: '(',
  RPAREN: ')',
  LBRACK: '[',
  RBRACK: ']',
  COMMA: ',',
  DOT: '.',
  COLON: ':',
  ARROW: '->',
  OP: 'OP',
  CMP: 'CMP',
  ASSIGN: '=',
  AND: 'and',
  OR: 'or',
  NOT: 'not',
  NEWLINE: 'NEWLINE',
  INDENT: 'INDENT',
  DEDENT: 'DEDENT',
  EOF: 'EOF',
} as const;

export type TokenType = (typeof TT)[keyof typeof TT];

export interface Token {
  type: string;
  value: any;
  line: number;
  col: number;
  raw?: string;
}

export const C64PY_KEYWORDS = new Set([
  'def', 'if', 'else', 'elif', 'while', 'for', 'in', 'return',
  'pass', 'and', 'or', 'not', 'break', 'continue', 'True', 'False',
  'struct',
]);

export const C64PY_TYPES = new Set([
  'byte', 'word', 'int', 'float', 'void', 'q8_8', 'sq8_8',
  'uint', 'long', 'ulong', 'dword', 'bool', 'string',
  'q16_8', 'q8_16', 'q16_16',
  'sq16_8', 'sq8_16', 'sq16_16', 'ptr',
]);

export const C64PY_BUILTINS = new Set([
  'print', 'println', 'print_at', 'input',
  'clear_screen', 'border_color', 'screen_color', 'text_color',
  'peek', 'peek16', 'poke', 'poke16',
  'memset', 'memcpy',
  'wait', 'wait_frames', 'rand', 'abs', 'sgn', 'min', 'max',
  'sin', 'cos', 'tan', 'atn', 'sqr', 'log', 'exp', 'floor',
  'float_to_str', 'rnd',
  'fadd', 'fsub', 'fmul', 'fdiv', 'fpow',
  'fp_int', 'fp_frac',
  'kernal_chrout', 'kernal_chrin',
  'kernal_print_char', 'kernal_read_char', 'kernal_check_stop', 'kernal_getin',
  'kernal_set_cursor', 'kernal_get_cursor', 'kernal_setlfs', 'kernal_setnam', 'kernal_load',
  'sei', 'cli',
  'enable_raster_irq', 'disable_raster_irq', 'ack_raster_irq',
  'next_raster', 'set_irq_vector', 'set_nmi_vector',
  'raster_sync', 'sys', 'jsr', 'asm_call',
  'sprite_enable', 'sprite_pos', 'sprite_color', 'sprite_data',
  'sid_note', 'sid_freq', 'sid_vol', 'sid_waveform',
  'plot', 'draw_line', 'draw_box', 'fill_box',
  'mux_init', 'mux_begin_frame', 'mux_add_sprite', 'mux_publish',
  'tilemap_draw_screen', 'tilemap_unpack_rle', 'tilemap_set_lookup',
  'tilemap_render_grid', 'tilemap_fill_row', 'tilemap_copy_row', 'tilemap_plot',
  'coll_poll_hw', 'coll_sprite_hit', 'coll_bg_hit', 'coll_check_aabb', 'coll_check_toroidal',
  'pool_init', 'pool_spawn', 'pool_despawn', 'pool_set_updater', 'pool_update_all', 'pool_draw_all',
  'mus_init', 'mus_start', 'mus_stop', 'mus_tick',
]);

export const FLOAT_KERNAL_BUILTINS = new Set([
  'sqr', 'log', 'exp', 'floor', 'sin', 'cos', 'tan', 'atn',
  'float_to_str', 'rnd', 'fadd', 'fsub', 'fmul', 'fdiv', 'fpow',
]);

export interface ASTNode {
  k: string;
  [key: string]: any;
}

export const N = {
  Program(globals_: ASTNode[], funcs: ASTNode[]): ASTNode {
    return { k: 'Program', globals: globals_, funcs };
  },
  FuncDecl(name: string, params: any[], ret: string, body: ASTNode, line = 0): ASTNode {
    return { k: 'FuncDecl', name, params, ret, body, line };
  },
  VarDecl(
    type_: string,
    name: string,
    init: ASTNode | null = null,
    isArr = false,
    arrSize: ASTNode | null = null,
    arrInit: any = null,
    line = 0
  ): ASTNode {
    return { k: 'VarDecl', type: type_, name, init, isArr, arrSize, arrInit, line };
  },
  Block(stmts: ASTNode[]): ASTNode {
    return { k: 'Block', stmts };
  },
  Assign(target: ASTNode, value: ASTNode, line = 0): ASTNode {
    return { k: 'Assign', target, value, line };
  },
  TupleAssign(targets: ASTNode[], value: ASTNode, line = 0): ASTNode {
    return { k: 'TupleAssign', targets, value, line };
  },
  If(cond: ASTNode, then_: ASTNode, else_: ASTNode | null = null, line = 0): ASTNode {
    return { k: 'If', cond, then: then_, else: else_, line };
  },
  While(cond: ASTNode, body: ASTNode, line = 0): ASTNode {
    return { k: 'While', cond, body, line };
  },
  DoWhile(body: ASTNode, cond: ASTNode, line = 0): ASTNode {
    return { k: 'DoWhile', body, cond, line };
  },
  For(init: ASTNode, cond: ASTNode, incr: ASTNode, body: ASTNode, line = 0): ASTNode {
    return { k: 'For', init, cond, incr, body, line };
  },
  Return(value: ASTNode | null = null, line = 0): ASTNode {
    return { k: 'Return', value, line };
  },
  Break(line = 0): ASTNode {
    return { k: 'Break', line };
  },
  Continue(line = 0): ASTNode {
    return { k: 'Continue', line };
  },
  Call(name: string, args: ASTNode[], line = 0): ASTNode {
    return { k: 'Call', name, args, line };
  },
  BinaryOp(op: string, left: ASTNode, right: ASTNode): ASTNode {
    return { k: 'BinaryOp', op, left, right };
  },
  UnaryOp(op: string, operand: ASTNode): ASTNode {
    return { k: 'UnaryOp', op, operand };
  },
  PostfixOp(op: string, operand: ASTNode): ASTNode {
    return { k: 'PostfixOp', op, operand };
  },
  Literal(kind: string, value: any, raw?: string): ASTNode {
    return { k: 'Literal', kind, value, raw: raw ?? String(value) };
  },
  Ident(name: string, line = 0): ASTNode {
    return { k: 'Ident', name, line };
  },
  ArrayAccess(name: string, idx: ASTNode, line = 0): ASTNode {
    return { k: 'ArrayAccess', name, idx, line };
  },
  Cast(type_: string, expr: ASTNode, line = 0): ASTNode {
    return { k: 'Cast', type: type_, expr, line };
  },
  ExprStmt(expr: ASTNode, line = 0): ASTNode {
    return { k: 'ExprStmt', expr, line };
  },
};

export const TYPE_SIZE: Record<string, number> = {
  byte: 1, word: 2, int: 2, uint: 2, bool: 1,
  float: 5, string: 2, void: 0,
  long: 4, ulong: 4, dword: 4,
  q8_8: 2, q16_8: 3, q8_16: 3, q16_16: 4,
  sq8_8: 2, sq16_8: 3, sq8_16: 3, sq16_16: 4,
};

export function isFixedType(t?: string): boolean {
  return /^(q|sq)/.test(t || '');
}

export function fpFracBits(t?: string): number {
  const m = (t || '').match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : 0;
}

export function fpScale(t?: string): number {
  return 1 << fpFracBits(t);
}

export function isSignedFp(t?: string): boolean {
  return (t || '').startsWith('sq');
}

export function is32Type(t?: string): boolean {
  return t === 'long' || t === 'ulong' || t === 'dword';
}

export const OPS: Record<string, Record<string, number>> = {
  ADC: { imm: 0x69, zp: 0x65, zpx: 0x75, abs: 0x6D, abx: 0x7D, aby: 0x79, inx: 0x61, iny: 0x71 },
  AND: { imm: 0x29, zp: 0x25, zpx: 0x35, abs: 0x2D, abx: 0x3D, aby: 0x39, inx: 0x21, iny: 0x31 },
  ASL: { acc: 0x0A, zp: 0x06, zpx: 0x16, abs: 0x0E, abx: 0x1E },
  BCC: { rel: 0x90 },
  BCS: { rel: 0xB0 },
  BEQ: { rel: 0xF0 },
  BIT: { zp: 0x24, abs: 0x2C },
  BMI: { rel: 0x30 },
  BNE: { rel: 0xD0 },
  BPL: { rel: 0x10 },
  BRK: { imp: 0x00 },
  BVC: { rel: 0x50 },
  BVS: { rel: 0x70 },
  CLC: { imp: 0x18 },
  CLD: { imp: 0xD8 },
  CLI: { imp: 0x58 },
  CLV: { imp: 0xB8 },
  CMP: { imm: 0xC9, zp: 0xC5, zpx: 0xD5, abs: 0xCD, abx: 0xDD, aby: 0xD9, inx: 0xC1, iny: 0xD1 },
  CPX: { imm: 0xE0, zp: 0xE4, abs: 0xEC },
  CPY: { imm: 0xC0, zp: 0xC4, abs: 0xCC },
  DEC: { zp: 0xC6, zpx: 0xD6, abs: 0xCE, abx: 0xDE },
  DEX: { imp: 0xCA },
  DEY: { imp: 0x88 },
  EOR: { imm: 0x49, zp: 0x45, zpx: 0x55, abs: 0x4D, abx: 0x5D, aby: 0x59, inx: 0x41, iny: 0x51 },
  INC: { zp: 0xE6, zpx: 0xF6, abs: 0xEE, abx: 0xFE },
  INX: { imp: 0xE8 },
  INY: { imp: 0xC8 },
  JMP: { abs: 0x4C, ind: 0x6C },
  JSR: { abs: 0x20 },
  LDA: { imm: 0xA9, zp: 0xA5, zpx: 0xB5, abs: 0xAD, abx: 0xBD, aby: 0xB9, inx: 0xA1, iny: 0xB1 },
  LDX: { imm: 0xA2, zp: 0xA6, zpy: 0xB6, abs: 0xAE, aby: 0xBE },
  LDY: { imm: 0xA0, zp: 0xA4, zpx: 0xB4, abs: 0xAC, abx: 0xBC },
  LSR: { acc: 0x4A, zp: 0x46, zpx: 0x56, abs: 0x4E, abx: 0x5E },
  NOP: { imp: 0xEA },
  ORA: { imm: 0x09, zp: 0x05, zpx: 0x15, abs: 0x0D, abx: 0x1D, aby: 0x19, inx: 0x01, iny: 0x11 },
  PHA: { imp: 0x48 },
  PHP: { imp: 0x08 },
  PLA: { imp: 0x68 },
  PLP: { imp: 0x28 },
  ROL: { acc: 0x2A, zp: 0x26, zpx: 0x36, abs: 0x2E, abx: 0x3E },
  ROR: { acc: 0x6A, zp: 0x66, zpx: 0x76, abs: 0x6E, abx: 0x7E },
  RTI: { imp: 0x40 },
  RTS: { imp: 0x60 },
  SBC: { imm: 0xE9, zp: 0xE5, zpx: 0xF5, abs: 0xED, abx: 0xFD, aby: 0xF9, inx: 0xE1, iny: 0xF1 },
  SEC: { imp: 0x38 },
  SED: { imp: 0xF8 },
  SEI: { imp: 0x78 },
  STA: { zp: 0x85, zpx: 0x95, abs: 0x8D, abx: 0x9D, aby: 0x99, inx: 0x81, iny: 0x91 },
  STX: { zp: 0x86, zpy: 0x96, abs: 0x8E, aby: 0x9E },
  STY: { zp: 0x84, zpx: 0x94, abs: 0x8C },
  TAX: { imp: 0xAA },
  TAY: { imp: 0xA8 },
  TSX: { imp: 0xBA },
  TXA: { imp: 0x8A },
  TXS: { imp: 0x9A },
  TYA: { imp: 0x98 },
};

export function hex2(n: number): string {
  return '$' + (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function hex4(n: number): string {
  return '$' + (n & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

export interface CompilerErrorItem {
  msg: string;
  line: number;
  col: number;
  phase: string;
}

export interface ListingEntry {
  addr: number;
  bytes: number[];
  mnem: string;
  op: string;
  mode?: string;
  comment?: string;
  fixup?: boolean;
  isData?: boolean;
  isLabel?: boolean;
  labelName?: string;
  sourceLine?: number;
  cycles?: number;
}

export interface SourceMapEntry {
  source_line: number;
  start_addr: number;
  end_addr: number;
  bytes: number;
  estimated_cycles: number;
  instructions: number;
}

export type AbiSlot = 'A' | 'X' | 'Y' | 'FB' | 'FC' | 'FD' | 'FE' | 'FBFC' | 'FDFE';

export interface EngineRoutineSpec {
  addr?: number;
  params?: AbiSlot[];
  description?: string;
}

export interface EngineManifest {
  name?: string;
  memory?: {
    engine_ram_start?: number;
    engine_ram_end?: number;
    reserved_zp?: number[];
  };
  routines?: Record<string, EngineRoutineSpec>;
}

export interface ExternalImportRecord {
  symbol: string;
  resolvedAddr: number | null;
  callSiteOffset: number;
  callSiteAddr: number;
  status: 'resolved' | 'unresolved';
}

export interface CompileOptions {
  generate_symbols?: boolean;
  simulate?: boolean;
  sim_max_steps?: number;
  reserved_zp?: number[];
  engine_ram_start?: number;
  engine_manifest?: EngineManifest;
  engine_mode?: boolean;
  engine_symbols?: Record<string, number>;
  engine_binary_base64?: string;
  engine_load_addr?: number;
}
