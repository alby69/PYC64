export const Flags = {
  NEGATIVE: 128,
  OVERFLOW: 64,
  UNUSED: 32,
  BREAK: 16,
  DECIMAL: 8,
  INTERRUPT: 4,
  ZERO: 2,
  CARRY: 1,
} as const;

const CYCLES_MAP: Record<number, number> = {
  0x00: 7, 0x08: 3, 0x09: 2, 0x0a: 2, 0x0d: 4, 0x10: 2, 0x18: 2,
  0x20: 6, 0x24: 3, 0x25: 3, 0x28: 4, 0x29: 2, 0x2a: 2, 0x2c: 4, 0x2d: 4,
  0x30: 2, 0x38: 2, 0x40: 6, 0x45: 3, 0x48: 3, 0x49: 2, 0x4a: 2, 0x4c: 3, 0x4d: 4,
  0x50: 2, 0x58: 2, 0x60: 6, 0x65: 3, 0x68: 4, 0x69: 2, 0x6a: 2, 0x6c: 5, 0x6d: 4,
  0x70: 2, 0x78: 2, 0x84: 3, 0x85: 3, 0x86: 3, 0x88: 2, 0x8a: 2, 0x8c: 4, 0x8d: 4,
  0x8e: 4, 0x90: 2, 0x91: 6, 0x94: 4, 0x95: 4, 0x98: 2, 0x99: 5, 0x9d: 5,
  0xa0: 2, 0xa2: 2, 0xa4: 3, 0xa5: 3, 0xa6: 3, 0xa8: 2, 0xa9: 2, 0xaa: 2,
  0xac: 4, 0xad: 4, 0xae: 4, 0xb0: 2, 0xb1: 5, 0xb4: 4, 0xb5: 4, 0xb6: 4,
  0xb8: 2, 0xb9: 4, 0xba: 2, 0xbc: 4, 0xbd: 4, 0xbe: 4, 0xc0: 2, 0xc4: 3,
  0xc5: 3, 0xc6: 5, 0xc8: 2, 0xc9: 2, 0xca: 2, 0xcc: 4, 0xcd: 4, 0xce: 6,
  0xd0: 2, 0xd8: 2, 0xe0: 2, 0xe4: 3, 0xe5: 3, 0xe6: 5, 0xe8: 2, 0xe9: 2,
  0xea: 2, 0xec: 4, 0xed: 4, 0xee: 6, 0xf0: 2, 0xf8: 2,
};

type HexcodeEntry = [string, string];

function buildHexcodes(nmosOnly: boolean): Record<number, HexcodeEntry> {
  const h: Record<number, HexcodeEntry> = {};
  for (let i = 0; i < 256; i++) h[i] = ['', ''];

  h[0x00] = ['brk', 'implicit']; h[0x10] = ['bpl', 'relative'];
  h[0x20] = ['jsr', 'absolute']; h[0x30] = ['bmi', 'relative'];
  h[0x40] = ['rti', 'implicit']; h[0x50] = ['bvc', 'relative'];
  h[0x60] = ['rts', 'implicit']; h[0x70] = ['bvs', 'relative'];
  h[0x80] = ['bra', 'relative']; h[0x90] = ['bcc', 'relative'];
  h[0xa0] = ['ldy', 'immediate']; h[0xb0] = ['bcs', 'relative'];
  h[0xc0] = ['cpy', 'immediate']; h[0xd0] = ['bne', 'relative'];
  h[0xe0] = ['cpx', 'immediate']; h[0xf0] = ['beq', 'relative'];

  h[0x01] = ['ora', 'zeropageindexedindirectx']; h[0x11] = ['ora', 'zeropageindexedindirecty'];
  h[0x21] = ['and', 'zeropageindexedindirectx']; h[0x31] = ['and', 'zeropageindexedindirecty'];
  h[0x41] = ['eor', 'zeropageindexedindirectx']; h[0x51] = ['eor', 'zeropageindexedindirecty'];
  h[0x61] = ['adc', 'zeropageindexedindirectx']; h[0x71] = ['adc', 'zeropageindexedindirecty'];
  h[0x81] = ['sta', 'zeropageindexedindirectx']; h[0x91] = ['sta', 'zeropageindexedindirecty'];
  h[0xa1] = ['lda', 'zeropageindexedindirectx']; h[0xb1] = ['lda', 'zeropageindexedindirecty'];
  h[0xc1] = ['cmp', 'zeropageindexedindirectx']; h[0xd1] = ['cmp', 'zeropageindexedindirecty'];
  h[0xe1] = ['sbc', 'zeropageindexedindirectx']; h[0xf1] = ['sbc', 'zeropageindexedindirecty'];

  h[0x12] = ['ora', 'zeropageindirect']; h[0x32] = ['and', 'zeropageindirect'];
  h[0x52] = ['eor', 'zeropageindirect']; h[0x72] = ['adc', 'zeropageindirect'];
  h[0x92] = ['sta', 'zeropageindirect']; h[0xa2] = ['ldx', 'immediate'];
  h[0xb2] = ['lda', 'zeropageindirect']; h[0xd2] = ['cmp', 'zeropageindirect'];
  h[0xf2] = ['sbc', 'zeropageindirect'];

  h[0x04] = ['tsb', 'zeropage']; h[0x14] = ['trb', 'zeropage'];
  h[0x24] = ['bit', 'zeropage']; h[0x34] = ['bit', 'zeropagex'];
  h[0x64] = ['stz', 'zeropage']; h[0x74] = ['stz', 'zeropagex'];
  h[0x84] = ['sty', 'zeropage']; h[0x94] = ['sty', 'zeropagex'];
  h[0xa4] = ['ldy', 'zeropage']; h[0xb4] = ['ldy', 'zeropagex'];
  h[0xc4] = ['cpy', 'zeropage']; h[0xe4] = ['cpx', 'zeropage'];

  h[0x05] = ['ora', 'zeropage']; h[0x15] = ['ora', 'zeropagex'];
  h[0x25] = ['and', 'zeropage']; h[0x35] = ['and', 'zeropagex'];
  h[0x45] = ['eor', 'zeropage']; h[0x55] = ['eor', 'zeropagex'];
  h[0x65] = ['adc', 'zeropage']; h[0x75] = ['adc', 'zeropagex'];
  h[0x85] = ['sta', 'zeropage']; h[0x95] = ['sta', 'zeropagex'];
  h[0xa5] = ['lda', 'zeropage']; h[0xb5] = ['lda', 'zeropagex'];
  h[0xc5] = ['cmp', 'zeropage']; h[0xd5] = ['cmp', 'zeropagex'];
  h[0xe5] = ['sbc', 'zeropage']; h[0xf5] = ['sbc', 'zeropagex'];

  h[0x06] = ['asl', 'zeropage']; h[0x16] = ['asl', 'zeropagex'];
  h[0x26] = ['rol', 'zeropage']; h[0x36] = ['rol', 'zeropagex'];
  h[0x46] = ['lsr', 'zeropage']; h[0x56] = ['lsr', 'zeropagex'];
  h[0x66] = ['ror', 'zeropage']; h[0x76] = ['ror', 'zeropagex'];
  h[0x86] = ['stx', 'zeropage']; h[0x96] = ['stx', 'zeropagey'];
  h[0xa6] = ['ldx', 'zeropage']; h[0xb6] = ['ldx', 'zeropagey'];
  h[0xc6] = ['dec', 'zeropage']; h[0xd6] = ['dec', 'zeropagex'];
  h[0xe6] = ['inc', 'zeropage']; h[0xf6] = ['inc', 'zeropagex'];

  h[0x08] = ['php', 'implicit']; h[0x18] = ['clc', 'implicit'];
  h[0x28] = ['plp', 'implicit']; h[0x38] = ['sec', 'implicit'];
  h[0x48] = ['pha', 'implicit']; h[0x58] = ['cli', 'implicit'];
  h[0x68] = ['pla', 'implicit']; h[0x78] = ['sei', 'implicit'];
  h[0x88] = ['dey', 'implicit']; h[0x98] = ['tya', 'implicit'];
  h[0xa8] = ['tay', 'implicit']; h[0xb8] = ['clv', 'implicit'];
  h[0xc8] = ['iny', 'implicit']; h[0xd8] = ['cld', 'implicit'];
  h[0xe8] = ['inx', 'implicit']; h[0xf8] = ['sed', 'implicit'];

  h[0x09] = ['ora', 'immediate']; h[0x19] = ['ora', 'absolutey'];
  h[0x29] = ['and', 'immediate']; h[0x39] = ['and', 'absolutey'];
  h[0x49] = ['eor', 'immediate']; h[0x59] = ['eor', 'absolutey'];
  h[0x69] = ['adc', 'immediate']; h[0x79] = ['adc', 'absolutey'];
  h[0x89] = ['bit', 'immediate']; h[0x99] = ['sta', 'absolutey'];
  h[0xa9] = ['lda', 'immediate']; h[0xb9] = ['lda', 'absolutey'];
  h[0xc9] = ['cmp', 'immediate']; h[0xd9] = ['cmp', 'absolutey'];
  h[0xe9] = ['sbc', 'immediate']; h[0xf9] = ['sbc', 'absolutey'];

  h[0x0a] = ['asl', 'accumulator']; h[0x1a] = ['ina', 'accumulator'];
  h[0x2a] = ['rol', 'accumulator']; h[0x3a] = ['dea', 'accumulator'];
  h[0x4a] = ['lsr', 'accumulator']; h[0x5a] = ['phy', 'implicit'];
  h[0x6a] = ['ror', 'accumulator']; h[0x7a] = ['ply', 'implicit'];
  h[0x8a] = ['txa', 'implicit']; h[0x9a] = ['txs', 'implicit'];
  h[0xaa] = ['tax', 'implicit']; h[0xba] = ['tsx', 'implicit'];
  h[0xca] = ['dex', 'implicit']; h[0xda] = ['phx', 'implicit'];
  h[0xea] = ['nop', 'implicit']; h[0xfa] = ['plx', 'implicit'];

  h[0x0c] = ['tsb', 'absolute']; h[0x1c] = ['trb', 'absolute'];
  h[0x2c] = ['bit', 'absolute']; h[0x3c] = ['bit', 'absolutex'];
  h[0x4c] = ['jmp', 'absolute']; h[0x6c] = ['jmp', 'absoluteindirect'];
  h[0x7c] = ['jmp', 'absoluteindexedindirect']; h[0x8c] = ['sty', 'absolute'];
  h[0x9c] = ['stz', 'absolute']; h[0xac] = ['ldy', 'absolute'];
  h[0xbc] = ['ldy', 'absolutex']; h[0xcc] = ['cpy', 'absolute'];
  h[0xec] = ['cpx', 'absolute'];

  h[0x0d] = ['ora', 'absolute']; h[0x1d] = ['ora', 'absolutex'];
  h[0x2d] = ['and', 'absolute']; h[0x3d] = ['and', 'absolutex'];
  h[0x4d] = ['eor', 'absolute']; h[0x5d] = ['eor', 'absolutex'];
  h[0x6d] = ['adc', 'absolute']; h[0x7d] = ['adc', 'absolutex'];
  h[0x8d] = ['sta', 'absolute']; h[0x9d] = ['sta', 'absolutex'];
  h[0xad] = ['lda', 'absolute']; h[0xbd] = ['lda', 'absolutex'];
  h[0xcd] = ['cmp', 'absolute']; h[0xdd] = ['cmp', 'absolutex'];
  h[0xed] = ['sbc', 'absolute']; h[0xfd] = ['sbc', 'absolutex'];

  h[0x0e] = ['asl', 'absolute']; h[0x1e] = ['asl', 'absolutex'];
  h[0x2e] = ['rol', 'absolute']; h[0x3e] = ['rol', 'absolutex'];
  h[0x4e] = ['lsr', 'absolute']; h[0x5e] = ['lsr', 'absolutex'];
  h[0x6e] = ['ror', 'absolute']; h[0x7e] = ['ror', 'absolutex'];
  h[0x8e] = ['stx', 'absolute']; h[0x9e] = ['stz', 'absolutex'];
  h[0xae] = ['ldx', 'absolute']; h[0xbe] = ['ldx', 'absolutey'];
  h[0xce] = ['dec', 'absolute']; h[0xde] = ['dec', 'absolutex'];
  h[0xee] = ['inc', 'absolute']; h[0xfe] = ['inc', 'absolutex'];

  if (nmosOnly) {
    const cmosOnly = [
      0x04, 0x0c, 0x14, 0x1c, 0x1a, 0x3a, 0x5a, 0x7a, 0xda, 0xfa,
      0x64, 0x74, 0x9c, 0x9e, 0x80, 0x89, 0x34, 0x3c,
      0x12, 0x32, 0x52, 0x72, 0x92, 0xb2, 0xd2, 0xf2, 0x7c,
    ];
    for (const op of cmosOnly) h[op] = ['', ''];
  }
  return h;
}

export interface SimHistoryEntry {
  pc: number;
  line: string;
  registers: {
    a: number;
    x: number;
    y: number;
    sp: number;
    flags: number;
  };
}

export class Dis6502 {
  mem: Uint8Array;
  labels: Record<number, string> = {};
  hexcodes = buildHexcodes(false);

  constructor(mem: Uint8Array, symbols?: Record<string, number>) {
    this.mem = mem;
    if (symbols) {
      for (const [label, offset] of Object.entries(symbols)) {
        this.labels[offset] = label;
      }
    }
  }

  disassembleLine(address: number): { text: string; length: number } {
    const a = address & 0xffff;
    const opcodeHex = this.mem[a];
    const opL = this.mem[(a + 1) & 0xffff];
    const opH = this.mem[(a + 2) & 0xffff];
    const op16 = opL + (opH << 8);
    const [rawOp, addrmode] = this.hexcodes[opcodeHex];

    let opcode = rawOp;
    let operandText = '';
    let length = 1;

    if (!opcode) {
      opcode =
        opcodeHex > 32 && opcodeHex < 127
          ? `db   $${opcodeHex.toString(16).toUpperCase().padStart(2, '0')} ;"${String.fromCharCode(opcodeHex)}"`
          : `db   $${opcodeHex.toString(16).toUpperCase().padStart(2, '0')}`;
    } else {
      const hex8 = `$${opL.toString(16).padStart(2, '0')}`;
      const hex16 = `$${op16.toString(16).padStart(4, '0')}`;
      const lab8 = this.labels[opL] ?? hex8;
      const lab16 = this.labels[op16] ?? hex16;

      switch (addrmode) {
        case 'zeropage': operandText = lab8; length = 2; break;
        case 'zeropagex': operandText = `${lab8},x`; length = 2; break;
        case 'zeropagey': operandText = `${lab8},y`; length = 2; break;
        case 'zeropageindexedindirectx': operandText = `(${lab8},x)`; length = 2; break;
        case 'zeropageindexedindirecty': operandText = `(${lab8}),y`; length = 2; break;
        case 'zeropageindirect': operandText = `(${lab8})`; length = 2; break;
        case 'immediate': operandText = `#${hex8}`; length = 2; break;
        case 'absolute': operandText = lab16; length = 3; break;
        case 'absolutex': operandText = `${lab16},x`; length = 3; break;
        case 'absolutey': operandText = `${lab16},y`; length = 3; break;
        case 'absoluteindirect': operandText = `(${lab16})`; length = 3; break;
        case 'absoluteindexedindirect': operandText = `(${lab16},x)`; length = 3; break;
        case 'relative': {
          const off = opL > 0x7f ? opL - 256 : opL;
          const dest = (a + 2 + off) & 0xffff;
          const val = this.labels[dest] ?? hex8;
          operandText = `${val} ; $${dest.toString(16).padStart(4, '0')}`;
          length = 2;
          break;
        }
        case 'accumulator': operandText = 'a'; length = 1; break;
        case 'implicit': operandText = ''; length = 1; break;
      }
    }

    const label = this.labels[a] ? `${this.labels[a]}:` : '';
    const opBytes =
      length === 1
        ? '     '
        : length === 2
        ? `${opL.toString(16).padStart(2, '0')}   `
        : `${opL.toString(16).padStart(2, '0')} ${opH.toString(16).padStart(2, '0')}`;

    const text = `${label.padEnd(11)}${a.toString(16).padStart(4, '0')} ${opcodeHex
      .toString(16)
      .padStart(2, '0')} ${opBytes} ${opcode.padEnd(5)}${operandText}`;
    return { text, length };
  }
}

export class Sim6502 {
  pc = 0x0000;
  a = 0x00;
  x = 0x00;
  y = 0x00;
  sp = 0xff;
  cc = 0x00;
  mem = new Uint8Array(65536);
  hexcodes = buildHexcodes(true);

  read(addr: number): number {
    return this.mem[addr & 0xffff];
  }

  write(addr: number, val: number): void {
    this.mem[addr & 0xffff] = val & 0xff;
  }

  initMemory(address: number, data: Uint8Array): void {
    for (let i = 0; i < data.length; i++) {
      this.mem[(address + i) & 0xffff] = data[i];
    }
  }

  private setFlag(flag: number, cond: any): void {
    if (cond) this.cc |= flag;
    else this.cc &= 0xff ^ flag;
  }

  setC(t: any) { this.setFlag(Flags.CARRY, t); }
  setZ(t: any) { this.setFlag(Flags.ZERO, t); }
  setI(t: any) { this.setFlag(Flags.INTERRUPT, t); }
  setD(t: any) { this.setFlag(Flags.DECIMAL, t); }
  setV(t: any) { this.setFlag(Flags.OVERFLOW, t); }
  setN(t: any) { this.setFlag(Flags.NEGATIVE, t); }

  private makeNz(val: number): void {
    const v = val & 0xff;
    this.setN(v & 0x80);
    this.setZ(v === 0);
  }

  push(val: number): void {
    this.write(0x100 + this.sp, val & 0xff);
    this.sp = (this.sp - 1) & 0xff;
  }

  pushAddr(addr: number): void {
    this.push((addr >> 8) & 0xff);
    this.push(addr & 0xff);
  }

  pull(): number {
    this.sp = (this.sp + 1) & 0xff;
    return this.read(0x100 + this.sp);
  }

  pullAddr(): number {
    const lo = this.pull();
    const hi = this.pull();
    return lo + (hi << 8);
  }

  private relAddr(op8: number, addr: number): number {
    const off = op8 & 0x80 ? op8 - 256 : op8;
    return (addr + off) & 0xffff;
  }

  private getOperand(addrmode: string, op8: number, op16: number): { operand: number; addr: number; length: number } {
    let addr = 0;
    let operand = 0;
    let length = 1;
    switch (addrmode) {
      case 'zeropageindexedindirectx': {
        const ind = (op8 + this.x) & 0xff;
        addr = (this.read((ind + 1) & 0xff) << 8) + this.read(ind);
        operand = this.read(addr);
        length = 2;
        break;
      }
      case 'zeropageindexedindirecty': {
        const ind = op8 & 0xff;
        addr = (((this.read((ind + 1) & 0xff) << 8) + this.read(ind)) + this.y) & 0xffff;
        operand = this.read(addr);
        length = 2;
        break;
      }
      case 'zeropage': addr = op8; operand = this.read(addr); length = 2; break;
      case 'zeropagex': addr = (op8 + this.x) & 0xff; operand = this.read(addr); length = 2; break;
      case 'zeropagey': addr = (op8 + this.y) & 0xff; operand = this.read(addr); length = 2; break;
      case 'immediate': operand = op8; length = 2; break;
      case 'absolutey': addr = (op16 + this.y) & 0xffff; operand = this.read(addr); length = 3; break;
      case 'absolute': addr = op16; operand = this.read(addr); length = 3; break;
      case 'absolutex': addr = (op16 + this.x) & 0xffff; operand = this.read(addr); length = 3; break;
      case 'accumulator': operand = this.a; length = 1; break;
      case 'implicit': operand = op8; length = 1; break;
    }
    return { operand, addr, length };
  }

  private getOperand16(addrmode: string, op16: number): { addr: number; length: number } {
    if (addrmode === 'absolute') return { addr: op16, length: 3 };
    if (addrmode === 'indirect' || addrmode === 'absoluteindirect') {
      const lo = this.read(op16);
      const hiAddr = (op16 & 0xff00) | ((op16 + 1) & 0xff);
      const hi = this.read(hiAddr);
      return { addr: (hi << 8) + lo, length: 3 };
    }
    return { addr: op16, length: 3 };
  }

  execute(): string | null {
    const address = this.pc;
    this.pc = (this.pc + 1) & 0xffff;
    const opcode = this.read(address);
    const op8 = this.read((address + 1) & 0xffff);
    const hi = this.read((address + 2) & 0xffff);
    const op16 = op8 + (hi << 8);
    const [instr, addrmode] = this.hexcodes[opcode];
    if (!instr) return 'not_instruction';

    switch (instr) {
      case 'adc': {
        const carryin = this.cc & Flags.CARRY;
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        const sum = this.a + operand + carryin;
        this.setC(sum > 255);
        const res = sum & 0xff;
        const acc = this.a;
        this.a = res;
        this.makeNz(res);
        this.setV(((acc ^ res) & (operand ^ res) & 0x80) === 0x80);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'and': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.a = (this.a & operand) & 0xff;
        this.makeNz(this.a);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'asl': {
        if (addrmode === 'accumulator') {
          this.setC(this.a & 0x80);
          this.a = (this.a << 1) & 0xff;
          this.makeNz(this.a);
        } else {
          const { operand, addr, length } = this.getOperand(addrmode, op8, op16);
          this.setC(operand & 0x80);
          const res = (operand << 1) & 0xff;
          this.write(addr, res);
          this.makeNz(res);
          this.pc = (this.pc + length - 1) & 0xffff;
        }
        break;
      }
      case 'bcc': this.pc = (this.pc + 1) & 0xffff; if (!(this.cc & Flags.CARRY)) this.pc = this.relAddr(op8, this.pc); break;
      case 'bcs': this.pc = (this.pc + 1) & 0xffff; if (this.cc & Flags.CARRY) this.pc = this.relAddr(op8, this.pc); break;
      case 'beq': this.pc = (this.pc + 1) & 0xffff; if (this.cc & Flags.ZERO) this.pc = this.relAddr(op8, this.pc); break;
      case 'bmi': this.pc = (this.pc + 1) & 0xffff; if (this.cc & Flags.NEGATIVE) this.pc = this.relAddr(op8, this.pc); break;
      case 'bne': this.pc = (this.pc + 1) & 0xffff; if (!(this.cc & Flags.ZERO)) this.pc = this.relAddr(op8, this.pc); break;
      case 'bpl': this.pc = (this.pc + 1) & 0xffff; if (!(this.cc & Flags.NEGATIVE)) this.pc = this.relAddr(op8, this.pc); break;
      case 'bvc': this.pc = (this.pc + 1) & 0xffff; if (!(this.cc & Flags.OVERFLOW)) this.pc = this.relAddr(op8, this.pc); break;
      case 'bvs': this.pc = (this.pc + 1) & 0xffff; if (this.cc & Flags.OVERFLOW) this.pc = this.relAddr(op8, this.pc); break;
      case 'bit': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.setZ((this.a & operand) === 0);
        this.setN(operand & 0x80);
        this.setV(operand & 0x40);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'brk': {
        this.pushAddr((this.pc + 1) & 0xffff);
        this.push(this.cc | Flags.BREAK | Flags.UNUSED);
        this.pc = this.read(0xfffe) + (this.read(0xffff) << 8);
        this.setI(true);
        break;
      }
      case 'clc': this.setC(false); break;
      case 'cld': this.setD(false); break;
      case 'cli': this.setI(false); break;
      case 'clv': this.setV(false); break;
      case 'cmp': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.setC(this.a >= operand);
        this.makeNz((this.a - operand) & 0xff);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'cpx': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.setC(this.x >= operand);
        this.makeNz((this.x - operand) & 0xff);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'cpy': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.setC(this.y >= operand);
        this.makeNz((this.y - operand) & 0xff);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'dec': {
        const { operand, addr, length } = this.getOperand(addrmode, op8, op16);
        const res = (operand - 1) & 0xff;
        this.makeNz(res);
        this.write(addr, res);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'dex': this.x = (this.x - 1) & 0xff; this.makeNz(this.x); break;
      case 'dey': this.y = (this.y - 1) & 0xff; this.makeNz(this.y); break;
      case 'eor': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.a = (this.a ^ operand) & 0xff;
        this.makeNz(this.a);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'inc': {
        const { operand, addr, length } = this.getOperand(addrmode, op8, op16);
        const res = (operand + 1) & 0xff;
        this.makeNz(res);
        this.write(addr, res);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'inx': this.x = (this.x + 1) & 0xff; this.makeNz(this.x); break;
      case 'iny': this.y = (this.y + 1) & 0xff; this.makeNz(this.y); break;
      case 'jmp': {
        const { addr } = this.getOperand16(addrmode, op16);
        this.pc = addr;
        break;
      }
      case 'jsr': {
        const { addr, length } = this.getOperand16(addrmode, op16);
        this.pc = (this.pc + length - 1) & 0xffff;
        this.pushAddr((this.pc - 1) & 0xffff);
        this.pc = addr;
        break;
      }
      case 'lda': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.a = operand;
        this.makeNz(operand);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'ldx': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.x = operand;
        this.makeNz(operand);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'ldy': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.y = operand;
        this.makeNz(operand);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'lsr': {
        if (addrmode === 'accumulator') {
          this.setC(this.a & 0x01);
          this.a = (this.a >> 1) & 0xff;
          this.makeNz(this.a);
        } else {
          const { operand, addr, length } = this.getOperand(addrmode, op8, op16);
          this.setC(operand & 0x01);
          const res = (operand >> 1) & 0xff;
          this.write(addr, res);
          this.makeNz(res);
          this.pc = (this.pc + length - 1) & 0xffff;
        }
        break;
      }
      case 'nop': break;
      case 'ora': {
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        this.a = (this.a | operand) & 0xff;
        this.makeNz(this.a);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'php': this.push(this.cc | Flags.BREAK | Flags.UNUSED); break;
      case 'pha': this.push(this.a); break;
      case 'plp': this.cc = this.pull(); break;
      case 'pla': this.a = this.pull(); this.makeNz(this.a); break;
      case 'rol': {
        const carryIn = this.cc & Flags.CARRY;
        if (addrmode === 'accumulator') {
          const carryOut = this.a & 0x80;
          this.a = ((this.a << 1) & 0xff) | carryIn;
          this.setC(carryOut);
          this.makeNz(this.a);
        } else {
          const { operand, addr, length } = this.getOperand(addrmode, op8, op16);
          const carryOut = operand & 0x80;
          const res = ((operand << 1) & 0xff) | carryIn;
          this.setC(carryOut);
          this.write(addr, res);
          this.makeNz(res);
          this.pc = (this.pc + length - 1) & 0xffff;
        }
        break;
      }
      case 'ror': {
        const carry = this.cc & Flags.CARRY ? 0x80 : 0;
        if (addrmode === 'accumulator') {
          const carryOut = this.a & 0x01;
          this.a = (this.a >> 1) | carry;
          this.setC(carryOut);
          this.makeNz(this.a);
        } else {
          const { operand, addr, length } = this.getOperand(addrmode, op8, op16);
          const carryOut = operand & 0x01;
          const res = (operand >> 1) | carry;
          this.setC(carryOut);
          this.write(addr, res);
          this.makeNz(res);
          this.pc = (this.pc + length - 1) & 0xffff;
        }
        break;
      }
      case 'rti': this.cc = this.pull(); this.pc = this.pullAddr(); break;
      case 'rts': this.pc = (this.pullAddr() + 1) & 0xffff; break;
      case 'sbc': {
        const carryin = !(this.cc & Flags.CARRY) ? 1 : 0;
        const { operand, length } = this.getOperand(addrmode, op8, op16);
        const diff = this.a - operand - carryin;
        const carryout = diff < 0;
        const res = diff & 0xff;
        this.setC(!carryout);
        const acc = this.a;
        this.a = res;
        this.makeNz(res);
        this.setV(((acc ^ res) & ((255 - operand) ^ res) & 0x80) === 0x80);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'sec': this.setC(true); break;
      case 'sed': this.setD(true); break;
      case 'sei': this.setI(true); break;
      case 'sta': {
        const { addr, length } = this.getOperand(addrmode, op8, op16);
        this.write(addr, this.a);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'stx': {
        const { addr, length } = this.getOperand(addrmode, op8, op16);
        this.write(addr, this.x);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'sty': {
        const { addr, length } = this.getOperand(addrmode, op8, op16);
        this.write(addr, this.y);
        this.pc = (this.pc + length - 1) & 0xffff;
        break;
      }
      case 'tax': this.x = this.a; this.makeNz(this.a); break;
      case 'tay': this.y = this.a; this.makeNz(this.a); break;
      case 'tsx': this.x = this.sp; this.makeNz(this.sp); break;
      case 'txa': this.a = this.x; this.makeNz(this.x); break;
      case 'txs': this.sp = this.x; break;
      case 'tya': this.a = this.y; this.makeNz(this.y); break;
    }
    return null;
  }
}

export class C64Simulator {
  outputBuffer = '';
  sim: Sim6502;
  dis: Dis6502;
  history: SimHistoryEntry[] = [];
  maxHistory = 100;
  totalCycles = 0;
  cursorCol = 0;
  cursorRow = 0;
  halted = false;
  inputQueue: number[] = [];
  stopPressed = false;
  lastLfs: { lfn: number; dev: number; sec: number } | null = null;
  lastFilename = '';
  virtualFiles = new Map<string, Uint8Array>();

  constructor(prg?: Uint8Array | null, symbols?: Record<string, number>) {
    this.sim = new Sim6502();
    this.dis = new Dis6502(this.sim.mem, symbols);
    if (prg) this.loadPrg(prg);
  }

  loadPrg(prg: Uint8Array): void {
    if (prg.length < 2) return;
    const loadAddr = prg[0] + (prg[1] << 8);
    const data = prg.slice(2);
    this.sim.initMemory(loadAddr, data);
    this.sim.pc = loadAddr === 0x0801 ? 0x080d : loadAddr;
  }

  step(): boolean {
    if (this.halted) return false;
    const pc = this.sim.pc;
    const opcode = this.sim.mem[pc & 0xffff];
    this.totalCycles += CYCLES_MAP[opcode] ?? 3;

    const { text: line } = this.dis.disassembleLine(pc);
    this.history.push({
      pc,
      line,
      registers: {
        a: this.sim.a,
        x: this.sim.x,
        y: this.sim.y,
        sp: this.sim.sp,
        flags: this.sim.cc,
      },
    });
    if (this.history.length > this.maxHistory) this.history.shift();

    // KERNAL Traps
    if (pc === 0xffba) {
      // SETLFS (A=lfn, X=dev, Y=sec)
      if (this.history.length) this.history.pop();
      this.lastLfs = { lfn: this.sim.a, dev: this.sim.x, sec: this.sim.y };
      this.sim.mem[0xb8] = this.sim.a;
      this.sim.mem[0xba] = this.sim.x;
      this.sim.mem[0xb9] = this.sim.y;
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (pc === 0xffbd) {
      // SETNAM (A=len, X/Y=ptr)
      if (this.history.length) this.history.pop();
      const len = this.sim.a & 0xff;
      const ptr = (this.sim.x & 0xff) | ((this.sim.y & 0xff) << 8);
      let fname = '';
      for (let i = 0; i < len; i++) {
        fname += String.fromCharCode(this.sim.mem[(ptr + i) & 0xffff]);
      }
      this.lastFilename = fname;
      this.sim.mem[0xb7] = len;
      this.sim.mem[0xbb] = this.sim.x & 0xff;
      this.sim.mem[0xbc] = this.sim.y & 0xff;
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (pc === 0xffcf) {
      // CHRIN
      if (this.history.length) this.history.pop();
      const nextCh = this.inputQueue.length > 0 ? this.inputQueue.shift()! : 0x0d;
      this.sim.a = nextCh & 0xff;
      this.sim.setZ(this.sim.a === 0);
      this.sim.setN((this.sim.a & 0x80) !== 0);
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (pc === 0xffd2) {
      // CHROUT
      if (this.history.length) this.history.pop();
      const ch = this.sim.a;
      if (ch === 0x0d) {
        this.outputBuffer += '\n';
        this.cursorRow += 1;
        this.cursorCol = 0;
      } else if (ch === 0x93) {
        this.outputBuffer += '[CLS]\n';
        this.cursorRow = 0;
        this.cursorCol = 0;
      } else if (ch >= 32 && ch <= 126) {
        this.outputBuffer += String.fromCharCode(ch);
        this.cursorCol += 1;
      }
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (pc === 0xffd5) {
      // LOAD (A=0 load / 1 verify, X/Y=start addr)
      if (this.history.length) this.history.pop();
      const verifyOnly = (this.sim.a & 0xff) !== 0;
      const startAddr = (this.sim.x & 0xff) | ((this.sim.y & 0xff) << 8);
      const data = this.virtualFiles.get(this.lastFilename);
      if (data) {
        if (!verifyOnly) {
          this.sim.initMemory(startAddr, data);
        }
        const endAddr = (startAddr + data.length) & 0xffff;
        this.sim.x = endAddr & 0xff;
        this.sim.y = (endAddr >> 8) & 0xff;
        this.sim.setC(false);
        this.sim.a = 0;
      } else {
        this.sim.setC(true);
        this.sim.a = 4; // FILE NOT FOUND
      }
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (pc === 0xffe1) {
      // STOP
      if (this.history.length) this.history.pop();
      this.sim.setZ(this.stopPressed);
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (pc === 0xffe4) {
      // GETIN
      if (this.history.length) this.history.pop();
      if (this.inputQueue.length > 0) {
        this.sim.a = this.inputQueue.shift()! & 0xff;
        this.sim.setZ(this.sim.a === 0);
        this.sim.setN((this.sim.a & 0x80) !== 0);
      } else {
        this.sim.a = 0;
        this.sim.setZ(true);
      }
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (pc === 0xfff0) {
      // PLOT
      if (this.history.length) this.history.pop();
      if (!(this.sim.cc & Flags.CARRY)) {
        this.cursorCol = this.sim.x;
        this.cursorRow = this.sim.y;
      } else {
        this.sim.x = this.cursorCol;
        this.sim.y = this.cursorRow;
      }
      this.sim.pc = (this.sim.pullAddr() + 1) & 0xffff;
      return true;
    }

    if (opcode === 0x60 && this.sim.sp === 0xff) {
      this.halted = true;
      return false;
    }
    if (opcode === 0x00) {
      this.halted = true;
      return false;
    }

    this.sim.execute();
    return true;
  }

  run(maxSteps = 10000): number {
    let steps = 0;
    while (steps < maxSteps) {
      const pc = this.sim.pc;
      const opcode = this.sim.mem[pc & 0xffff];
      if (pc >= 0xff00) {
        if (!this.step()) break;
        steps += 1;
        continue;
      }
      if (opcode === 0x60 && this.sim.sp === 0xff) {
        this.halted = true;
        break;
      }
      if (opcode === 0x00) {
        this.halted = true;
        break;
      }
      if (!this.step()) break;
      steps += 1;
    }
    return steps;
  }

  getState() {
    return {
      pc: this.sim.pc,
      sp: this.sim.sp,
      a: this.sim.a,
      x: this.sim.x,
      y: this.sim.y,
      flags: this.sim.cc,
      borderColor: this.sim.mem[0xd020] & 0x0f,
      screenColor: this.sim.mem[0xd021] & 0x0f,
      totalCycles: this.totalCycles,
      halted: this.halted,
      outputBuffer: this.outputBuffer,
      history: this.history,
    };
  }
}
