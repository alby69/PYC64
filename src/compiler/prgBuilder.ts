import { CodeEmitter, PRG_LOAD_ADDR, PRG_CODE_OFFSET } from './codeEmitter';
import { CodeGenerator } from './codeGen';
import { RodataString } from './kernalApi';
import { runtimeLabelsAndBytes } from './runtime';
import { ASTNode, CompileOptions, ExternalImportRecord } from './types';

export class PRGBuilder {
  ast: ASTNode;
  planner: any;
  usesFloat: boolean;
  semScope: any;
  compileOptions: CompileOptions;
  externalImports: ExternalImportRecord[] = [];
  rodataStrings: RodataString[] = [];
  prgEndAddr = PRG_CODE_OFFSET;
  STUB = [0x0b, 0x08, 0x00, 0x00, 0x9e, 0x32, 0x30, 0x36, 0x31, 0x00, 0x00, 0x00];
  e = new CodeEmitter(PRG_CODE_OFFSET);
  fixupErrs: string[] = [];
  built = false;

  constructor(
    ast: ASTNode,
    planner: any,
    usesFloat: boolean,
    semScope: any,
    compileOptions: CompileOptions = {}
  ) {
    this.ast = ast;
    this.planner = planner;
    this.usesFloat = usesFloat;
    this.semScope = semScope;
    this.compileOptions = compileOptions;
  }

  build(): this {
    try {
      this.emitStartup();
      this.emitFuncBodies();
      this.emitRuntime();
      this.emitRodata();
      this.emitBss();
      this.fixupErrs = this.e.resolveFixups();
      this.linkExternalSymbols();
      this.prgEndAddr = PRG_CODE_OFFSET + this.e.here();
      this.validateEngineBinaryLayout();
      this.built = true;
    } catch (err: any) {
      this.fixupErrs.push(`Build error: ${err?.message || String(err)}`);
    }
    return this;
  }

  private linkExternalSymbols(): void {
    const syms = this.compileOptions.engine_symbols;
    if (!syms) return;
    for (const imp of this.externalImports) {
      if (imp.status === 'resolved') continue;
      const addr = syms[imp.symbol] ?? syms[imp.symbol.replace(/^engine_api_/, '')];
      if (typeof addr === 'number') {
        const target = addr & 0xffff;
        this.e.buf[imp.callSiteOffset + 1] = target & 0xff;
        this.e.buf[imp.callSiteOffset + 2] = (target >> 8) & 0xff;
        imp.resolvedAddr = target;
        imp.status = 'resolved';
        for (const le of this.e.listing) {
          if (le.addr === imp.callSiteAddr && le.mnem === 'JSR') {
            le.bytes[1] = target & 0xff;
            le.bytes[2] = (target >> 8) & 0xff;
            le.op = `$${target.toString(16).toUpperCase().padStart(4, '0')}`;
            le.comment = `engine ${imp.symbol}`;
            break;
          }
        }
      }
    }
  }

  private decodeEngineBinary(): { loadAddr: number; payload: Uint8Array } | null {
    const b64 = this.compileOptions.engine_binary_base64;
    if (!b64) return null;
    let raw: Uint8Array;
    if (typeof Buffer !== 'undefined') {
      raw = Uint8Array.from(Buffer.from(b64, 'base64'));
    } else {
      const bin = atob(b64);
      raw = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
    }
    if (typeof this.compileOptions.engine_load_addr === 'number') {
      return { loadAddr: this.compileOptions.engine_load_addr & 0xffff, payload: raw };
    }
    if (raw.length >= 2) {
      const prgLoad = raw[0] | (raw[1] << 8);
      return { loadAddr: prgLoad, payload: raw.slice(2) };
    }
    return null;
  }

  private validateEngineBinaryLayout(): void {
    const eng = this.decodeEngineBinary();
    if (!eng || eng.payload.length === 0) return;
    const engStart = eng.loadAddr;
    const engEnd = engStart + eng.payload.length;
    if (engStart < this.prgEndAddr && engEnd > PRG_LOAD_ADDR) {
      this.fixupErrs.push(
        `Memory overlap: PYC64 PRG ($0801-$${this.prgEndAddr.toString(16).toUpperCase()}) overlaps linked engine binary ($${engStart.toString(16).toUpperCase()}-$${engEnd.toString(16).toUpperCase()})`
      );
    }
  }

  private emitStartup(): void {
    const e = this.e;
    if (!this.usesFloat) {
      e.imm('LDA', 0x36, 'BASIC ROM -> RAM');
      e.zp('STA', 0x01, 'CPU port LORAM=0 HIRAM=1 CHAREN=1');
    }
    const hasMain = (this.ast.funcs || []).some((f: ASTNode) => f.name === 'main');
    if (hasMain) {
      e.jsr('main', 'call main()');
    } else {
      e.imp('BRK', '!!! main() undefined - halt');
    }
    if (!this.usesFloat) {
      e.imm('LDA', 0x37, 'restore BASIC ROM');
      e.zp('STA', 0x01, 'CPU port -> $37');
    }
    e.imp('RTS', 'return to BASIC');
  }

  private emitFuncBodies(): void {
    const cg = new CodeGenerator(
      this.e,
      this.planner,
      this.semScope,
      this.ast,
      this.compileOptions
    );
    for (const f of this.ast.funcs || []) {
      const layout = this.planner.funcLayouts[f.name];
      const info = `ret=${f.ret || 'void'}  frame=${layout ? layout.frameBytes : 0}B`;
      try {
        cg.genFunc(f);
        if (this.e.listing.length) {
          this.e.listing[this.e.listing.length - 1].comment = `${f.name}()  ${info}`;
        }
      } catch (err: any) {
        this.e.imp('NOP', `[CODEGEN ERR] ${f.name}: ${err?.message || err}`);
        this.e.imp('RTS', '');
      }
    }
    this.externalImports = cg.externalImports;
    this.rodataStrings = cg.rodataStrings;
  }

  private needsRoutine(name: string): boolean {
    return (this.ast.funcs || []).some((f: ASTNode) => this.findCall(f.body, name));
  }

  private findCall(node: any, name: string): boolean {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node)) return node.some((item) => this.findCall(item, name));
    if (node.k === 'Call' && node.name === name) return true;
    if (node.k === 'MethodCall') {
      const map: Record<string, string> = {
        enable: 'sprite_enable',
        pos: 'sprite_pos',
        color: 'sprite_color',
        expand: 'sprite_stretch',
        play_note: 'sid_freq',
        set_adsr: 'sid_setup',
      };
      if (map[node.method] === name) return true;
    }
    const keys = ['stmts', 'args', 'then', 'else', 'body', 'init', 'incr', 'expr', 'cond', 'left', 'right', 'operand', 'value', 'target'];
    return keys.some((k) => node[k] && this.findCall(node[k], name));
  }

  private findMul(node: any): boolean {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node)) return node.some((item) => this.findMul(item));
    if (node.k === 'BinaryOp' && node.op === '*') return true;
    const keys = ['stmts', 'args', 'then', 'else', 'body', 'init', 'incr', 'expr', 'cond', 'left', 'right', 'operand', 'value', 'target'];
    return keys.some((k) => node[k] && this.findMul(node[k]));
  }

  private findArrayAccess(node: any): boolean {
    if (!node || typeof node !== 'object') return false;
    if (Array.isArray(node)) return node.some((item) => this.findArrayAccess(item));
    if (node.k === 'ArrayAccess') return true;
    const keys = ['stmts', 'args', 'then', 'else', 'body', 'init', 'incr', 'expr', 'cond', 'left', 'right', 'operand', 'value', 'target'];
    return keys.some((k) => node[k] && this.findArrayAccess(node[k]));
  }

  private emitRuntime(): void {
    const builtinToRuntime: Record<string, string> = {
      clear_screen: '_cls',
      print_at: '_print_str',
      print: '_print_str',
      println: '_print_str',
      wait: '_wait_frames',
      wait_frames: '_wait_frames',
      bitmap_clear: '_bitmap_clear',
      sprite_enable: '_set_sprite_bit',
      sprite_pos: '_set_sprite_pos',
      sprite_multicolor: '_set_sprite_bit',
      sprite_stretch: '_set_sprite_bit',
      sid_setup: '_set_sid_reg',
      sid_freq: '_set_sid_reg',
      sid_pw: '_set_sid_reg',
      sid_gate: '_set_sid_reg',
    };
    const needed = new Set<string>();
    for (const [builtin, rt] of Object.entries(builtinToRuntime)) {
      if (this.needsRoutine(builtin)) needed.add(rt);
    }
    if (this.needsRoutine('print') || this.needsRoutine('println')) {
      needed.add('_print_byte');
    }
    const hasMul = (this.ast.funcs || []).some(
      (f: ASTNode) => this.findMul(f.body) || this.findArrayAccess(f.body)
    );
    if (hasMul) needed.add('_mul_byte');
    if (needed.size === 0) return;

    const rtBase = this.e.here();
    const { labels: runtimeLabels, bytes: runtimeBytes } = runtimeLabelsAndBytes(
      this.e.base + rtBase
    );
    this.e.data(runtimeBytes, 'runtime library');

    for (const [name, offset] of Object.entries(runtimeLabels)) {
      if (needed.has(name) || name === '_get_mask') {
        const addr = rtBase + offset;
        this.e.labels[name] = addr;
        this.e.listing.push({
          addr: this.e.base + addr,
          bytes: [],
          mnem: '',
          op: '',
          comment: `${name}: (runtime)`,
          isLabel: true,
          labelName: name,
        });
      }
    }
  }

  private emitRodata(): void {
    for (const s of this.rodataStrings) {
      this.e.label(s.label);
      this.e.data(s.bytes, s.comment);
    }
  }

  private emitBss(): void {
    for (const g of this.planner.globals || []) {
      if (g.isZP) {
        this.e.labels[`_${g.name}`] = g.addr - this.e.base;
      }
    }
    for (const [fname, layout] of Object.entries<any>(this.planner.funcLayouts || {})) {
      for (const v of layout.locals || []) {
        if (v.isZP && v.addr !== null && v.addr !== undefined) {
          this.e.labels[`_${fname}_${v.name}`] = v.addr - this.e.base;
        }
      }
    }

    const bssVars = (this.planner.globals || []).filter((g: any) => !g.isZP);
    if (bssVars.length || this.planner.usesFloat) {
      this.e.label('__bss');
    }
    if (this.planner.usesFloat) {
      this.e.label('_ftmp');
      this.e.data([0, 0, 0, 0, 0], 'float tmp buf');
    }
    for (const g of bssVars) {
      const lbl = `_${g.name}`;
      g.bss_label = lbl;
      this.e.label(lbl);
      const astDecl = (this.ast.globals || []).find((node: ASTNode) => node.name === g.name);
      const arrInit: number[] | null = astDecl?.arrInit ?? null;
      const bytes = new Array(g.size).fill(0);
      if (Array.isArray(arrInit) && arrInit.length > 0) {
        const is16Elem = ['word', 'int', 'uint'].includes(g.type);
        let writeIdx = 0;
        for (const val of arrInit) {
          if (is16Elem) {
            if (writeIdx + 1 < bytes.length) {
              bytes[writeIdx++] = val & 0xff;
              bytes[writeIdx++] = (val >> 8) & 0xff;
            }
          } else {
            if (writeIdx < bytes.length) {
              bytes[writeIdx++] = val & 0xff;
            }
          }
        }
      }
      this.e.data(bytes, `${g.type}${g.isArr ? `[${g.arrCount || 0}]` : ''} ${g.name}`);
    }
    if (this.planner.usesFloat) {
      for (const [fname, layout] of Object.entries<any>(this.planner.funcLayouts || {})) {
        for (const v of layout.locals || []) {
          if (!v.isArr && v.addr === null) {
            const lbl = `_${fname}_${v.name}`;
            this.e.label(lbl);
            this.e.data(new Array(v.size || 1).fill(0), `${v.type} ${fname}::${v.name}`);
            v.bss_label = lbl;
          }
        }
      }
    }
  }

  toAcmeAsm(): string {
    const flags = new Set<string>();
    for (const imp of this.externalImports) {
      if (imp.symbol.startsWith('mux_')) flags.add('ENGINE_USE_SPRITE_MUX');
      else if (imp.symbol.startsWith('tilemap_')) flags.add('ENGINE_USE_TILEMAP');
      else if (imp.symbol.startsWith('coll_')) flags.add('ENGINE_USE_COLLISION');
      else if (imp.symbol.startsWith('pool_')) {
        flags.add('ENGINE_USE_SPRITE_MUX');
        flags.add('ENGINE_USE_OBJECT_POOL');
      } else if (imp.symbol.startsWith('mus_')) flags.add('ENGINE_USE_MUSIC');
    }
    return this.e.toAcmeAsm({
      engineMode: Boolean(this.compileOptions.engine_mode || this.compileOptions.engine_manifest),
      engineFlags: Array.from(flags),
    });
  }

  toPrg(): Uint8Array {
    const code = this.e.toBytes();
    const eng = this.decodeEngineBinary();
    if (!eng || eng.payload.length === 0) {
      const prg = new Uint8Array(2 + this.STUB.length + code.length);
      prg[0] = PRG_LOAD_ADDR & 0xff;
      prg[1] = (PRG_LOAD_ADDR >> 8) & 0xff;
      for (let i = 0; i < this.STUB.length; i++) prg[2 + i] = this.STUB[i];
      for (let i = 0; i < code.length; i++) prg[2 + this.STUB.length + i] = code[i];
      return prg;
    }

    const pycEnd = PRG_CODE_OFFSET + code.length;
    const engStart = eng.loadAddr;
    const engEnd = engStart + eng.payload.length;
    const minAddr = Math.min(PRG_LOAD_ADDR, engStart);
    const maxAddr = Math.max(pycEnd, engEnd);
    const imageSize = maxAddr - minAddr;
    const prg = new Uint8Array(2 + imageSize);
    prg[0] = minAddr & 0xff;
    prg[1] = (minAddr >> 8) & 0xff;

    const stubOffset = PRG_LOAD_ADDR - minAddr;
    for (let i = 0; i < this.STUB.length; i++) prg[2 + stubOffset + i] = this.STUB[i];
    const codeOffset = PRG_CODE_OFFSET - minAddr;
    for (let i = 0; i < code.length; i++) prg[2 + codeOffset + i] = code[i];
    const engOffset = engStart - minAddr;
    for (let i = 0; i < eng.payload.length; i++) prg[2 + engOffset + i] = eng.payload[i];
    return prg;
  }
}
