import { CodeEmitter, PRG_LOAD_ADDR, PRG_CODE_OFFSET } from './codeEmitter';
import { CodeGenerator } from './codeGen';
import { runtimeLabelsAndBytes } from './runtime';
import { ASTNode, CompileOptions, ExternalImportRecord } from './types';

export class PRGBuilder {
  ast: ASTNode;
  planner: any;
  usesFloat: boolean;
  semScope: any;
  compileOptions: CompileOptions;
  externalImports: ExternalImportRecord[] = [];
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
      this.emitBss();
      this.fixupErrs = this.e.resolveFixups();
      this.prgEndAddr = PRG_CODE_OFFSET + this.e.here();
      this.built = true;
    } catch (err: any) {
      this.fixupErrs.push(`Build error: ${err?.message || String(err)}`);
    }
    return this;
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
      const zeros = new Array(g.size).fill(0);
      this.e.data(zeros, `${g.type}${g.isArr ? `[${g.arrCount || 0}]` : ''} ${g.name}`);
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

  toPrg(): Uint8Array {
    const code = this.e.toBytes();
    const prg = new Uint8Array(2 + this.STUB.length + code.length);
    prg[0] = PRG_LOAD_ADDR & 0xff;
    prg[1] = (PRG_LOAD_ADDR >> 8) & 0xff;
    for (let i = 0; i < this.STUB.length; i++) prg[2 + i] = this.STUB[i];
    for (let i = 0; i < code.length; i++) prg[2 + this.STUB.length + i] = code[i];
    return prg;
  }
}
