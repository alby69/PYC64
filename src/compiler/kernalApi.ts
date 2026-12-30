import { CodeEmitter } from './codeEmitter';
import { ASTNode } from './types';

export interface KernalRoutineSpec {
  name: string;
  kernalName: string;
  addr: number;
  description: string;
  inRegs: string;
  outRegs: string;
}

export const KERNAL_ADDR = {
  READST: 0xffb7,
  SETLFS: 0xffba,
  SETNAM: 0xffbd,
  OPEN: 0xffc0,
  CLOSE: 0xffc3,
  CHKIN: 0xffc6,
  CHKOUT: 0xffc9,
  CLRCHN: 0xffcc,
  CHRIN: 0xffcf,
  CHROUT: 0xffd2,
  LOAD: 0xffd5,
  SAVE: 0xffd8,
  STOP: 0xffe1,
  GETIN: 0xffe4,
  CLALL: 0xffe7,
  PLOT: 0xfff0,
} as const;

export const KERNAL_ROUTINES: Record<string, KernalRoutineSpec> = {
  kernal_print_char: {
    name: 'kernal_print_char',
    kernalName: 'CHROUT',
    addr: KERNAL_ADDR.CHROUT,
    description: 'Stampa un carattere su schermo/canale corrente',
    inRegs: 'A = carattere PETSCII',
    outRegs: '-',
  },
  kernal_chrout: {
    name: 'kernal_chrout',
    kernalName: 'CHROUT',
    addr: KERNAL_ADDR.CHROUT,
    description: 'Alias CHROUT ($FFD2)',
    inRegs: 'A = carattere PETSCII',
    outRegs: '-',
  },
  kernal_read_char: {
    name: 'kernal_read_char',
    kernalName: 'CHRIN',
    addr: KERNAL_ADDR.CHRIN,
    description: 'Legge un carattere dal dispositivo di input corrente',
    inRegs: '-',
    outRegs: 'A = carattere letto',
  },
  kernal_chrin: {
    name: 'kernal_chrin',
    kernalName: 'CHRIN',
    addr: KERNAL_ADDR.CHRIN,
    description: 'Alias CHRIN ($FFCF)',
    inRegs: '-',
    outRegs: 'A = carattere letto',
  },
  kernal_getin: {
    name: 'kernal_getin',
    kernalName: 'GETIN',
    addr: KERNAL_ADDR.GETIN,
    description: 'Legge un tasto dal buffer tastiera (non bloccante)',
    inRegs: '-',
    outRegs: 'A = codice PETSCII (0 se vuoto)',
  },
  kernal_check_stop: {
    name: 'kernal_check_stop',
    kernalName: 'STOP',
    addr: KERNAL_ADDR.STOP,
    description: 'Controlla se il tasto RUN/STOP e premuto',
    inRegs: '-',
    outRegs: 'Flag Z = 1 se premuto -> bool (1/0 in A)',
  },
  kernal_set_cursor: {
    name: 'kernal_set_cursor',
    kernalName: 'PLOT',
    addr: KERNAL_ADDR.PLOT,
    description: 'Imposta la posizione del cursore (Carry=0)',
    inRegs: 'X = colonna, Y = riga',
    outRegs: '-',
  },
  kernal_get_cursor: {
    name: 'kernal_get_cursor',
    kernalName: 'PLOT',
    addr: KERNAL_ADDR.PLOT,
    description: 'Legge la posizione del cursore (Carry=1)',
    inRegs: 'SEC',
    outRegs: 'X = colonna, Y = riga',
  },
  kernal_setlfs: {
    name: 'kernal_setlfs',
    kernalName: 'SETLFS',
    addr: KERNAL_ADDR.SETLFS,
    description: 'Imposta parametri file logico (LFN, Device, Secondary)',
    inRegs: 'A = lfn, X = device, Y = secondary',
    outRegs: '-',
  },
  kernal_setnam: {
    name: 'kernal_setnam',
    kernalName: 'SETNAM',
    addr: KERNAL_ADDR.SETNAM,
    description: 'Imposta nome del file per operazioni I/O',
    inRegs: 'A = lunghezza, X/Y = puntatore stringa',
    outRegs: '-',
  },
  kernal_load: {
    name: 'kernal_load',
    kernalName: 'LOAD',
    addr: KERNAL_ADDR.LOAD,
    description: 'Carica o verifica un file in memoria',
    inRegs: 'A = 0 (load) o 1 (verify), X/Y = indirizzo partenza',
    outRegs: 'A = 0 se OK oppure codice errore (C=1), X/Y = fine',
  },
};

export function isKernalBuiltin(name: string): boolean {
  return name in KERNAL_ROUTINES;
}

export interface RodataString {
  label: string;
  bytes: number[];
  comment: string;
}

export interface KernalCodegenContext {
  e: CodeEmitter;
  getVar: (name: string) => any;
  emitExprToA: (node: ASTNode | null) => void;
  emitWordToFbFc: (node: ASTNode) => void;
  allocRodataString: (str: string) => string;
}

function isSimpleByteOperand(node: ASTNode, getVar: (name: string) => any): boolean {
  if (node.k === 'Literal' && (node.kind === 'int' || node.kind === 'bool')) {
    return true;
  }
  if (node.k === 'Ident') {
    const v = getVar(node.name);
    return Boolean(v && !v.isArr && v.type !== 'float');
  }
  return false;
}

function emitSimpleLoadReg(
  e: CodeEmitter,
  reg: 'LDA' | 'LDX' | 'LDY',
  node: ASTNode,
  getVar: (name: string) => any,
  comment = ''
): void {
  if (node.k === 'Literal') {
    const val = node.kind === 'bool' ? (node.value === 1 ? 1 : 0) : Number(node.value) & 0xff;
    e.imm(reg, val, comment);
    return;
  }
  const v = getVar(node.name);
  if (v.isZP && v.addr !== null && v.addr !== undefined) {
    e.zp(reg, v.addr, comment);
  } else {
    const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
    e.abs(reg, addr, comment);
  }
}

export function emitRegArgs(
  ctx: KernalCodegenContext,
  entries: Array<{ reg: 'A' | 'X' | 'Y'; node: ASTNode; comment?: string }>
): void {
  const { e, getVar, emitExprToA } = ctx;
  const allSimple = entries.every((entry) => isSimpleByteOperand(entry.node, getVar));
  if (allSimple) {
    // Load X and Y first, then A (or any order since none clobber each other)
    const ordered = [...entries].sort((a, b) => (a.reg === 'A' ? 1 : b.reg === 'A' ? -1 : 0));
    for (const entry of ordered) {
      const mnem = entry.reg === 'A' ? 'LDA' : entry.reg === 'X' ? 'LDX' : 'LDY';
      emitSimpleLoadReg(e, mnem, entry.node, getVar, entry.comment || `${entry.reg} arg`);
    }
    return;
  }

  // Complex expressions: evaluate X and Y onto the hardware stack, A last
  const nonA = entries.filter((entry) => entry.reg !== 'A');
  const regA = entries.find((entry) => entry.reg === 'A');

  for (const entry of nonA) {
    emitExprToA(entry.node);
    e.imp('PHA', `push ${entry.reg}`);
  }
  if (regA) {
    emitExprToA(regA.node);
  }
  for (let i = nonA.length - 1; i >= 0; i--) {
    const entry = nonA[i];
    if (regA) {
      e.zp('STA', 0xfb, 'save A tmp');
    }
    e.imp('PLA', `pop ${entry.reg}`);
    e.imp(entry.reg === 'X' ? 'TAX' : 'TAY', entry.comment || `${entry.reg} arg`);
    if (regA) {
      e.zp('LDA', 0xfb, 'restore A');
    }
  }
}

export function emitKernalCall(
  ctx: KernalCodegenContext,
  name: string,
  args: ASTNode[]
): boolean {
  const { e, emitExprToA, emitWordToFbFc, allocRodataString } = ctx;

  if (name === 'kernal_print_char' || name === 'kernal_chrout') {
    if (args.length >= 1) {
      emitExprToA(args[0]);
      e.jsr(KERNAL_ADDR.CHROUT, 'KERNAL CHROUT');
    }
    return true;
  }

  if (name === 'kernal_read_char' || name === 'kernal_chrin') {
    e.jsr(KERNAL_ADDR.CHRIN, 'KERNAL CHRIN');
    return true;
  }

  if (name === 'kernal_getin') {
    e.jsr(KERNAL_ADDR.GETIN, 'KERNAL GETIN');
    return true;
  }

  if (name === 'kernal_check_stop') {
    e.jsr(KERNAL_ADDR.STOP, 'KERNAL STOP (Z=1 if pressed)');
    const yesLbl = e.uniq('_kstop_yes');
    const doneLbl = e.uniq('_kstop_done');
    e.branch('BEQ', yesLbl, 'STOP pressed');
    e.imm('LDA', 0x00, 'False');
    e.branch('BEQ', doneLbl, 'always');
    e.label(yesLbl);
    e.imm('LDA', 0x01, 'True');
    e.label(doneLbl);
    return true;
  }

  if (name === 'kernal_set_cursor') {
    if (args.length >= 2) {
      emitRegArgs(ctx, [
        { reg: 'X', node: args[0], comment: 'col -> X' },
        { reg: 'Y', node: args[1], comment: 'row -> Y' },
      ]);
      e.imp('CLC', 'PLOT set cursor');
      e.jsr(KERNAL_ADDR.PLOT, 'KERNAL PLOT');
    }
    return true;
  }

  if (name === 'kernal_get_cursor') {
    e.imp('SEC', 'PLOT get cursor');
    e.jsr(KERNAL_ADDR.PLOT, 'KERNAL PLOT');
    e.zp('STX', 0xfb, 'col -> $FB');
    e.zp('STY', 0xfc, 'row -> $FC');
    e.imp('TXA', 'col -> A');
    return true;
  }

  if (name === 'kernal_setlfs') {
    if (args.length >= 3) {
      emitRegArgs(ctx, [
        { reg: 'A', node: args[0], comment: 'lfn -> A' },
        { reg: 'X', node: args[1], comment: 'dev -> X' },
        { reg: 'Y', node: args[2], comment: 'sec -> Y' },
      ]);
      e.jsr(KERNAL_ADDR.SETLFS, 'KERNAL SETLFS');
    }
    return true;
  }

  if (name === 'kernal_setnam') {
    if (args.length >= 1) {
      const nameArg = args[0];
      if (nameArg.k === 'Literal' && nameArg.kind === 'str') {
        const strVal = String(nameArg.value ?? '');
        if (strVal.length === 0) {
          e.imm('LDA', 0x00, 'empty filename');
          e.jsr(KERNAL_ADDR.SETNAM, 'KERNAL SETNAM');
        } else {
          const strLbl = allocRodataString(strVal);
          e.imm('LDA', strVal.length & 0xff, `len("${strVal}")`);
          e.imm('LDX', `<${strLbl}`, '<filename');
          e.imm('LDY', `>${strLbl}`, '>filename');
          e.jsr(KERNAL_ADDR.SETNAM, 'KERNAL SETNAM');
        }
      } else {
        emitWordToFbFc(nameArg);
        if (args.length >= 2) {
          emitExprToA(args[1]);
        } else {
          e.imm('LDA', 0x00, 'filename len');
        }
        e.zp('LDX', 0xfb, '<filename -> X');
        e.zp('LDY', 0xfc, '>filename -> Y');
        e.jsr(KERNAL_ADDR.SETNAM, 'KERNAL SETNAM');
      }
    }
    return true;
  }

  if (name === 'kernal_load') {
    if (args.length >= 1) {
      // Optional inline SETNAM when signature kernal_load(addr, name, verify) is used
      let verifyNode: ASTNode | null = null;
      if (args.length >= 3) {
        emitKernalCall(ctx, 'kernal_setnam', [args[1]]);
        verifyNode = args[2];
      } else if (args.length === 2) {
        if (args[1].k === 'Literal' && args[1].kind === 'str') {
          emitKernalCall(ctx, 'kernal_setnam', [args[1]]);
        } else {
          verifyNode = args[1];
        }
      }

      emitWordToFbFc(args[0]);
      if (verifyNode) {
        emitExprToA(verifyNode);
      } else {
        e.imm('LDA', 0x00, '0 = LOAD');
      }
      e.zp('LDX', 0xfb, '<load addr -> X');
      e.zp('LDY', 0xfc, '>load addr -> Y');
      e.jsr(KERNAL_ADDR.LOAD, 'KERNAL LOAD');
      const errLbl = e.uniq('_kload_err');
      e.branch('BCS', errLbl, 'C=1 on error (A=err)');
      e.imm('LDA', 0x00, '0 = load OK');
      e.label(errLbl);
    }
    return true;
  }

  return false;
}
