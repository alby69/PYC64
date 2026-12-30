import { OPS, hex2, hex4, ListingEntry, SourceMapEntry } from './types';

export const PRG_LOAD_ADDR = 0x0801;
export const PRG_CODE_OFFSET = 0x080d;

const RMW_OPS = new Set(['ASL', 'LSR', 'ROL', 'ROR', 'INC', 'DEC']);

function estimateCycles(mnem: string, mode: string): number {
  const m = mnem.toUpperCase();
  if (m === 'JSR' || m === 'RTS' || m === 'RTI') return 6;
  if (m === 'JMP') return mode === 'ind' ? 5 : 3;
  if (m === 'PHA' || m === 'PHP') return 3;
  if (m === 'PLA' || m === 'PLP') return 4;
  if (m === 'BRK') return 7;
  if (mode === 'imp' || mode === 'acc' || mode === 'imm' || mode === 'rel') return 2;
  if (mode === 'zp') return RMW_OPS.has(m) ? 5 : 3;
  if (mode === 'zpx' || mode === 'zpy') return RMW_OPS.has(m) ? 6 : 4;
  if (mode === 'abs') return RMW_OPS.has(m) ? 6 : 4;
  if (mode === 'abx' || mode === 'aby') {
    if (RMW_OPS.has(m)) return 7;
    if (m === 'STA' || m === 'STX' || m === 'STY') return 5;
    return 4;
  }
  if (mode === 'inx') return 6;
  if (mode === 'iny') return m === 'STA' ? 6 : 5;
  return 2;
}

interface Fixup {
  at: number;
  type: 'abs' | 'rel' | 'lo' | 'hi';
  label: string;
  addrOf: number;
  instrEnd?: number;
}

export class CodeEmitter {
  base: number;
  buf: number[] = [];
  labels: Record<string, number> = {};
  fixups: Fixup[] = [];
  listing: ListingEntry[] = [];
  currentSourceLine = 0;
  private uid = 0;

  constructor(baseAddr = PRG_CODE_OFFSET) {
    this.base = baseAddr;
  }

  here(): number {
    return this.buf.length;
  }

  addr(): number {
    return this.base + this.buf.length;
  }

  private b(v: number): void {
    this.buf.push(v & 0xff);
  }

  private w(v: number): void {
    this.b(v);
    this.b((v >> 8) & 0xff);
  }

  data(arr: number[], comment = ''): void {
    const a = this.addr();
    for (const byteVal of arr) this.b(byteVal);
    this.listing.push({
      addr: a,
      bytes: [...arr],
      mnem: '.byte',
      op: arr.map((x) => hex2(x)).join(','),
      comment,
      isData: true,
    });
  }

  label(name: string): void {
    if (name in this.labels) {
      throw new Error(`Duplicate label: '${name}'`);
    }
    this.labels[name] = this.here();
    this.listing.push({
      addr: this.addr(),
      bytes: [],
      mnem: '',
      op: '',
      comment: `${name}:`,
      isLabel: true,
      labelName: name,
    });
  }

  uniq(pfx = '_L'): string {
    const n = this.uid;
    this.uid += 1;
    return `${pfx}${n}`;
  }

  private getOp(mnem: string, mode: string): number {
    const ops = OPS[mnem] || {};
    const op = ops[mode];
    if (op === undefined) {
      throw new Error(`Missing opcode: ${mnem} ${mode}`);
    }
    return op;
  }

  private li(
    addr: number,
    bytes: number[],
    mnem: string,
    op: string,
    mode: string,
    comment = '',
    fixup = false
  ): void {
    this.listing.push({
      addr,
      bytes: [...bytes],
      mnem,
      op,
      mode,
      comment,
      fixup,
      sourceLine: this.currentSourceLine || undefined,
      cycles: estimateCycles(mnem, mode),
    });
  }

  rti(comment = ''): void {
    const a = this.addr();
    this.b(0x40);
    this.li(a, [0x40], 'RTI', '', 'imp', comment);
  }

  imp(mnem: string, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'imp');
    this.b(op);
    this.li(a, [op], mnem, '', 'imp', comment);
  }

  acc(mnem: string, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'acc');
    this.b(op);
    this.li(a, [op], mnem, 'A', 'acc', comment);
  }

  imm(mnem: string, val: number | string, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'imm');
    if (typeof val === 'string' && (val.startsWith('<') || val.startsWith('>'))) {
      const ftype = val.startsWith('<') ? 'lo' : 'hi';
      const lbl = val.slice(1);
      this.b(op);
      this.fixups.push({ at: this.here(), type: ftype, label: lbl, addrOf: a });
      this.b(0);
      this.li(a, [op, 0], mnem, `#${val}`, 'imm', comment, true);
      return;
    }
    const v = Number(val) & 0xff;
    this.b(op);
    this.b(v);
    this.li(a, [op, v], mnem, `#${hex2(v)}`, 'imm', comment);
  }

  zp(mnem: string, zpA: number, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'zp');
    const v = zpA & 0xff;
    this.b(op);
    this.b(v);
    this.li(a, [op, v], mnem, hex2(v), 'zp', comment);
  }

  zpx(mnem: string, zpA: number, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'zpx');
    const v = zpA & 0xff;
    this.b(op);
    this.b(v);
    this.li(a, [op, v], mnem, `${hex2(v)},X`, 'zpx', comment);
  }

  zpy(mnem: string, zpA: number, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'zpy');
    const v = zpA & 0xff;
    this.b(op);
    this.b(v);
    this.li(a, [op, v], mnem, `${hex2(v)},Y`, 'zpy', comment);
  }

  abs(mnem: string, target: number | string, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'abs');
    this.b(op);
    if (typeof target === 'string') {
      this.fixups.push({ at: this.here(), type: 'abs', label: target, addrOf: a });
      this.b(0);
      this.b(0);
      this.li(a, [op, 0, 0], mnem, target, 'abs', comment, true);
    } else {
      const v = target & 0xffff;
      this.w(v);
      this.li(a, [op, v & 0xff, (v >> 8) & 0xff], mnem, hex4(v), 'abs', comment);
    }
  }

  abx(mnem: string, target: number | string, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'abx');
    this.b(op);
    if (typeof target === 'string') {
      this.fixups.push({ at: this.here(), type: 'abs', label: target, addrOf: a });
      this.b(0);
      this.b(0);
      this.li(a, [op, 0, 0], mnem, `${target},X`, 'abx', comment, true);
    } else {
      const v = target & 0xffff;
      this.w(v);
      this.li(a, [op, v & 0xff, (v >> 8) & 0xff], mnem, `${hex4(v)},X`, 'abx', comment);
    }
  }

  aby(mnem: string, target: number | string, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'aby');
    this.b(op);
    if (typeof target === 'string') {
      this.fixups.push({ at: this.here(), type: 'abs', label: target, addrOf: a });
      this.b(0);
      this.b(0);
      this.li(a, [op, 0, 0], mnem, `${target},Y`, 'aby', comment, true);
    } else {
      const v = target & 0xffff;
      this.w(v);
      this.li(a, [op, v & 0xff, (v >> 8) & 0xff], mnem, `${hex4(v)},Y`, 'aby', comment);
    }
  }

  inx(mnem: string, zpA: number, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'inx');
    const v = zpA & 0xff;
    this.b(op);
    this.b(v);
    this.li(a, [op, v], mnem, `(${hex2(v)},X)`, 'inx', comment);
  }

  iny(mnem: string, zpA: number, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'iny');
    const v = zpA & 0xff;
    this.b(op);
    this.b(v);
    this.li(a, [op, v], mnem, `(${hex2(v)}),Y`, 'iny', comment);
  }

  jsr(target: number | string, comment = ''): void {
    const a = this.addr();
    const op = OPS.JSR.abs;
    this.b(op);
    if (typeof target === 'string') {
      this.fixups.push({ at: this.here(), type: 'abs', label: target, addrOf: a });
      this.b(0);
      this.b(0);
      this.li(a, [op, 0, 0], 'JSR', target, 'abs', comment, true);
    } else {
      const v = target & 0xffff;
      this.w(v);
      this.li(a, [op, v & 0xff, (v >> 8) & 0xff], 'JSR', hex4(v), 'abs', comment);
    }
  }

  jmp(target: number | string, comment = ''): void {
    const a = this.addr();
    const op = OPS.JMP.abs;
    this.b(op);
    if (typeof target === 'string') {
      this.fixups.push({ at: this.here(), type: 'abs', label: target, addrOf: a });
      this.b(0);
      this.b(0);
      this.li(a, [op, 0, 0], 'JMP', target, 'abs', comment, true);
    } else {
      const v = target & 0xffff;
      this.w(v);
      this.li(a, [op, v & 0xff, (v >> 8) & 0xff], 'JMP', hex4(v), 'abs', comment);
    }
  }

  branch(mnem: string, lbl: string, comment = ''): void {
    const a = this.addr();
    const op = this.getOp(mnem, 'rel');
    this.b(op);
    const instrEnd = this.here() + 1;
    this.fixups.push({ at: this.here(), type: 'rel', label: lbl, addrOf: a, instrEnd });
    this.b(0);
    this.li(a, [op, 0], mnem, lbl, 'rel', comment, true);
  }

  resolveFixups(): string[] {
    const errs: string[] = [];
    for (const f of this.fixups) {
      let lbl = f.label;
      let offset = 0;
      const plus = typeof lbl === 'string' ? lbl.indexOf('+') : -1;
      if (plus > 0) {
        offset = parseInt(lbl.slice(plus + 1), 10) || 0;
        lbl = lbl.slice(0, plus);
      }
      if (!(lbl in this.labels)) {
        errs.push(`Unresolved label: '${f.label}'`);
        continue;
      }
      const tgt = this.labels[lbl];
      const tgtAddr = this.base + tgt + offset;
      if (f.type === 'lo' || f.type === 'hi') {
        const byteVal = f.type === 'lo' ? tgtAddr & 0xff : (tgtAddr >> 8) & 0xff;
        this.buf[f.at] = byteVal;
        for (const le of this.listing) {
          if (le.fixup && le.addr === f.addrOf) {
            le.bytes[1] = byteVal;
            le.op = `#${hex2(byteVal)}`;
            le.fixup = false;
            break;
          }
        }
      } else if (f.type === 'abs') {
        this.buf[f.at] = tgtAddr & 0xff;
        this.buf[f.at + 1] = (tgtAddr >> 8) & 0xff;
        for (const le of this.listing) {
          if (le.fixup && le.addr === f.addrOf) {
            le.bytes[1] = tgtAddr & 0xff;
            le.bytes[2] = (tgtAddr >> 8) & 0xff;
            le.op = hex4(tgtAddr);
            le.fixup = false;
            break;
          }
        }
      } else {
        const delta = tgt - (f.instrEnd ?? 0);
        if (delta < -128 || delta > 127) {
          errs.push(`Branch out of range: '${f.label}' (Δ=${delta})`);
        } else {
          this.buf[f.at] = delta & 0xff;
          for (const le of this.listing) {
            if (le.fixup && le.addr === f.addrOf) {
              le.bytes[1] = delta & 0xff;
              le.fixup = false;
              break;
            }
          }
        }
      }
    }
    return errs;
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.buf);
  }

  byteCount(): number {
    return this.buf.length;
  }

  generateSymbols(): string {
    const lines: string[] = [];
    for (const [name, offset] of Object.entries(this.labels)) {
      const addr = (this.base + offset) & 0xffff;
      lines.push(`al ${addr.toString(16).toUpperCase().padStart(4, '0')} .${name}`);
    }
    return lines.join('\n');
  }

  buildSourceMap(): SourceMapEntry[] {
    const byLine = new Map<number, SourceMapEntry>();
    for (const entry of this.listing) {
      if (entry.isLabel || !entry.sourceLine) continue;
      const line = entry.sourceLine;
      const byteLen = entry.bytes?.length || 0;
      const cyc = entry.cycles || 0;
      const existing = byLine.get(line);
      if (!existing) {
        byLine.set(line, {
          source_line: line,
          start_addr: entry.addr,
          end_addr: entry.addr + byteLen,
          bytes: byteLen,
          estimated_cycles: cyc,
          instructions: entry.isData ? 0 : 1,
        });
      } else {
        existing.start_addr = Math.min(existing.start_addr, entry.addr);
        existing.end_addr = Math.max(existing.end_addr, entry.addr + byteLen);
        existing.bytes += byteLen;
        existing.estimated_cycles += cyc;
        if (!entry.isData) existing.instructions += 1;
      }
    }
    return Array.from(byLine.values()).sort((a, b) => a.source_line - b.source_line);
  }

  toAcmeAsm(opts: { engineMode?: boolean; engineFlags?: string[] } = {}): string {
    const lines: string[] = [
      '; =====================================================================',
      '; Generated by PYC64 Cross-Compiler (ACME 0.96+ compatible assembly)',
      '; =====================================================================',
      `* = ${hex4(this.base)}`,
    ];
    if (opts.engineMode) {
      lines.push('ENGINE_USE_API_TABLE = 1');
      for (const flag of opts.engineFlags || []) {
        lines.push(`${flag} = 1`);
      }
      lines.push('; Link with C64GameEngine: !src "engine/engine.asm"');
    }
    lines.push('');

    for (const entry of this.listing) {
      if (entry.isLabel) {
        const lbl = entry.labelName || entry.comment?.replace(/:.*/, '') || '';
        if (lbl) lines.push(`${lbl}:`);
        continue;
      }
      const lineTag = entry.sourceLine ? `[L${entry.sourceLine}] ` : '';
      const cycTag = !entry.isData && entry.cycles ? ` (${entry.cycles}c)` : '';
      const comment = `${lineTag}${entry.comment || ''}${cycTag}`.trim();
      const commentSuffix = comment ? ` ; ${comment}` : '';

      if (entry.isData) {
        const byteList = entry.bytes.map((b) => hex2(b)).join(', ');
        lines.push(`    !byte ${byteList}${commentSuffix}`);
      } else {
        const opStr = entry.op ? ` ${entry.op}` : '';
        lines.push(`    ${entry.mnem.toLowerCase()}${opStr}${commentSuffix}`);
      }
    }
    return lines.join('\n');
  }
}
