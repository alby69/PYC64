import { CodeEmitter } from './codeEmitter';
import { emitKernalCall, isKernalBuiltin, RodataString } from './kernalApi';
import {
  AbiSlot,
  ASTNode,
  CompileOptions,
  ExternalImportRecord,
  TYPE_SIZE,
  isFixedType,
  is32Type,
} from './types';

function encodeLatin1(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    bytes.push(str.charCodeAt(i) & 0xff);
  }
  return bytes;
}

export class CodeGenerator {
  e: CodeEmitter;
  planner: any;
  semScope: any;
  ast: ASTNode;
  compileOptions: CompileOptions;
  externalImports: ExternalImportRecord[] = [];
  rodataStrings: RodataString[] = [];
  private rodataStringMap = new Map<string, string>();
  loopStack: Array<{ start: string; end: string }> = [];
  curFunc: ASTNode | null = null;
  varMap: Record<string, any> = {};

  constructor(
    emitter: CodeEmitter,
    planner: any,
    semScope: any,
    ast: ASTNode,
    compileOptions: CompileOptions = {}
  ) {
    this.e = emitter;
    this.planner = planner;
    this.semScope = semScope;
    this.ast = ast;
    this.compileOptions = compileOptions;
    this.buildVarMap();
  }

  private allocRodataString(str: string): string {
    const existing = this.rodataStringMap.get(str);
    if (existing) return existing;
    const label = `_kstr_${this.rodataStrings.length}`;
    this.rodataStringMap.set(str, label);
    this.rodataStrings.push({
      label,
      bytes: [...encodeLatin1(str), 0],
      comment: `rodata "${str}"`,
    });
    return label;
  }

  private buildVarMap(): void {
    for (const g of this.planner.globals || []) {
      this.varMap[g.name] = g;
    }
    for (const f of this.ast.funcs || []) {
      const layout = this.planner.funcLayouts[f.name];
      if (layout) {
        for (const v of layout.locals) {
          this.varMap[`${f.name}.${v.name}`] = v;
        }
      }
    }
  }

  private getVar(name: string, funcName?: string): any {
    const fn = funcName ?? this.curFunc?.name;
    if (fn) {
      const localKey = `${fn}.${name}`;
      if (this.varMap[localKey]) return this.varMap[localKey];
    }
    if (this.varMap[name]) return this.varMap[name];
    return null;
  }

  private is16(node: ASTNode): boolean {
    const t = node._type || '';
    return ['word', 'int', 'uint'].includes(t) || isFixedType(t);
  }

  private is32(node: ASTNode): boolean {
    return is32Type(node._type || '');
  }

  private ldVarByte(v: any, comment = ''): void {
    if (v.isZP && v.addr !== null && v.addr !== undefined) {
      this.e.zp('LDA', v.addr, comment);
    } else {
      const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
      this.e.abs('LDA', addr, comment);
    }
  }

  private stVarByte(v: any, comment = ''): void {
    if (v.isZP && v.addr !== null && v.addr !== undefined) {
      this.e.zp('STA', v.addr, comment);
    } else {
      const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
      this.e.abs('STA', addr, comment);
    }
  }

  genFunc(f: ASTNode): void {
    this.curFunc = f;
    if (f.line) this.e.currentSourceLine = f.line;
    this.e.label(f.name);
    this.emitBlock(f.body);
    const stmts = f.body?.stmts || [];
    if (!stmts.length || stmts[stmts.length - 1].k !== 'Return') {
      this.e.imp('RTS', `end ${f.name}`);
    }
    this.curFunc = null;
  }

  emitBlock(block: ASTNode): void {
    for (const s of block?.stmts || []) {
      this.emitStmt(s);
    }
  }

  emitStmt(s: ASTNode | null): void {
    if (!s) return;
    if (typeof s.line === 'number' && s.line > 0) {
      this.e.currentSourceLine = s.line;
    }
    if (s.k === 'ExprStmt') {
      this.emitStmt(s.expr);
      return;
    }
    const kind = s.k;
    if (kind === 'VarDecl') this.emitVarDecl(s);
    else if (kind === 'Assign') this.emitAssign(s);
    else if (kind === 'TupleAssign') this.emitTupleAssign(s);
    else if (kind === 'If') this.emitIf(s);
    else if (kind === 'While') this.emitWhile(s);
    else if (kind === 'For') this.emitFor(s);
    else if (kind === 'Return') {
      this.e.imp('RTS', `return from ${this.curFunc?.name ?? '?'}`);
    } else if (kind === 'Call') this.emitCall(s);
    else if (kind === 'MethodCall') this.emitMethodCall(s);
    else if (kind === 'Break') {
      if (this.loopStack.length) {
        this.e.jmp(this.loopStack[this.loopStack.length - 1].end, 'break');
      }
    } else if (kind === 'Continue') {
      if (this.loopStack.length) {
        this.e.jmp(this.loopStack[this.loopStack.length - 1].start, 'continue');
      }
    }
  }

  private emitVarDecl(s: ASTNode): void {
    if (!s.init) return;
    const v = this.getVar(s.name);
    if (!v) return;
    if (this.is16(s)) {
      this.emitWordToZp(s.init, 0xfb);
      this.e.zp('LDA', 0xfb);
      this.stVarByte(v, `${s.name} lo`);
      this.e.zp('LDA', 0xfc);
      if (v.isZP) {
        this.e.zp('STA', v.addr + 1, `${s.name} hi`);
      } else {
        const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
        if (typeof addr === 'string') this.e.abs('STA', `${addr}+1`, `${s.name} hi`);
        else this.e.abs('STA', addr + 1, `${s.name} hi`);
      }
    } else {
      this.emitExprToA(s.init);
      this.stVarByte(v, `${s.name} = ...`);
    }
  }

  private emitAssign(s: ASTNode): void {
    const target = s.target;
    if (target.k === 'ArrayAccess') {
      if (this.is16(target)) {
        this.emitWordToZp(s.value, 0xfb);
        this.e.zp('LDA', 0xfc); this.e.imp('PHA');
        this.e.zp('LDA', 0xfb); this.e.imp('PHA');
        this.emitArrayAddrToFdFe(target);
        this.e.imm('LDY', 0);
        this.e.imp('PLA'); this.e.iny('STA', 0xfd);
        this.e.imp('INY');
        this.e.imp('PLA'); this.e.iny('STA', 0xfd);
      } else {
        this.emitExprToA(s.value);
        this.e.imp('PHA');
        this.emitArrayAddrToFdFe(target);
        this.e.imm('LDY', 0);
        this.e.imp('PLA');
        this.e.iny('STA', 0xfd);
      }
    } else if (target.k === 'FieldAccess') {
      const fVar = this.emitFieldVar(target);
      if (fVar) {
        if (this.is16(target)) {
          this.emitWordToZp(s.value, 0xfb);
          this.e.zp('LDA', 0xfb);
          this.stVarByte(fVar, 'field lo');
          this.e.zp('LDA', 0xfc);
          if (fVar.isZP) {
            this.e.zp('STA', fVar.addr + 1, 'field hi');
          } else {
            const addr = fVar.addr ?? fVar.bss_label ?? 0;
            if (typeof addr === 'string') this.e.abs('STA', `${addr}+1`, 'field hi');
            else this.e.abs('STA', addr + 1, 'field hi');
          }
        } else {
          this.emitExprToA(s.value);
          this.stVarByte(fVar, 'field = ...');
        }
      }
    } else if (target.k === 'UnaryOp' && target.op === '*') {
      if (this.is16(target)) {
        this.emitWordToZp(s.value, 0xfb);
        this.e.zp('LDA', 0xfc); this.e.imp('PHA');
        this.e.zp('LDA', 0xfb); this.e.imp('PHA');
        this.emitWordToFdFe(target.operand);
        this.e.imm('LDY', 0);
        this.e.imp('PLA'); this.e.iny('STA', 0xfd);
        this.e.imp('INY');
        this.e.imp('PLA'); this.e.iny('STA', 0xfd);
      } else {
        this.emitExprToA(s.value);
        this.e.imp('PHA');
        this.emitWordToFdFe(target.operand);
        this.e.imm('LDY', 0);
        this.e.imp('PLA');
        this.e.iny('STA', 0xfd);
      }
    } else {
      if (this.is16(target) || this.is32(target)) {
        this.emitWordAssign(s);
      } else {
        this.emitExprToA(s.value);
        const name = target.name || '';
        const v = this.getVar(name);
        if (v) this.stVarByte(v, `${name} = ...`);
      }
    }
  }

  private emitTupleAssign(s: ASTNode): void {
    const targets: ASTNode[] = s.targets || [];
    const val = s.value;
    if (val?.k === 'Call' && val.name === 'kernal_get_cursor') {
      // kernal_get_cursor leaves col in $FB (X) and row in $FC (Y)
      this.emitCall(val);
      const regZps = [0xfb, 0xfc];
      for (let i = 0; i < targets.length && i < regZps.length; i++) {
        const tgt = targets[i];
        const zpSrc = regZps[i];
        if (tgt.k === 'Ident') {
          const v = this.getVar(tgt.name);
          if (v) {
            this.e.zp('LDA', zpSrc, i === 0 ? 'cursor col' : 'cursor row');
            this.stVarByte(v, `${tgt.name} = ${i === 0 ? 'X' : 'Y'}`);
            if (['word', 'int', 'uint'].includes(v.type)) {
              this.e.imm('LDA', 0);
              if (v.isZP) this.e.zp('STA', v.addr + 1, `${tgt.name} hi`);
              else {
                const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
                this.e.abs('STA', typeof addr === 'string' ? `${addr}+1` : addr + 1, `${tgt.name} hi`);
              }
            }
          }
        } else if (tgt.k === 'ArrayAccess') {
          this.e.zp('LDA', zpSrc);
          this.e.imp('PHA');
          this.emitArrayAddrToFdFe(tgt);
          this.e.imm('LDY', 0);
          this.e.imp('PLA');
          this.e.iny('STA', 0xfd);
        } else if (tgt.k === 'FieldAccess') {
          const fVar = this.emitFieldVar(tgt);
          if (fVar) {
            this.e.zp('LDA', zpSrc);
            this.stVarByte(fVar, 'field = cursor');
          }
        }
      }
      return;
    }

    // General fallback: evaluate expression once and assign to first target
    this.emitExprToA(val);
    if (targets[0]?.k === 'Ident') {
      const v = this.getVar(targets[0].name);
      if (v) this.stVarByte(v, `${targets[0].name} = ...`);
    }
  }

  private emitWordAssign(s: ASTNode): void {
    const lhsName = s.target.name || '';
    const v = this.getVar(lhsName);
    if (!v) return;
    const rhs = s.value;

    if (
      rhs.k === 'BinaryOp' &&
      rhs.op === '+' &&
      rhs.left.k === 'Ident' &&
      rhs.left.name === lhsName
    ) {
      this.emitWordToFbFc(rhs.right);
      this.e.imp('CLC');
      if (v.isZP) {
        this.e.zp('LDA', v.addr);
        this.e.zp('ADC', 0xfb);
        this.e.zp('STA', v.addr);
        this.e.zp('LDA', v.addr + 1);
        this.e.zp('ADC', 0xfc);
        this.e.zp('STA', v.addr + 1);
      } else {
        const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
        this.e.abs('LDA', addr);
        this.e.zp('ADC', 0xfb);
        this.e.abs('STA', addr);
        this.e.abs('LDA', typeof addr === 'string' ? `${addr}+1` : addr + 1);
        this.e.zp('ADC', 0xfc);
        this.e.abs('STA', typeof addr === 'string' ? `${addr}+1` : addr + 1);
      }
      return;
    }

    this.emitWordToZp(rhs, 0xfb);
    this.e.zp('LDA', 0xfb);
    if (v.isZP) {
      this.e.zp('STA', v.addr);
      this.e.zp('LDA', 0xfc);
      this.e.zp('STA', v.addr + 1);
    } else {
      const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
      this.e.abs('STA', addr);
      this.e.zp('LDA', 0xfc);
      this.e.abs('STA', typeof addr === 'string' ? `${addr}+1` : addr + 1);
    }
  }

  private emitIf(s: ASTNode): void {
    const endLbl = this.e.uniq('_endif');
    if (s.else) {
      const elseLbl = this.e.uniq('_else');
      this.emitCondBranch(s.cond, elseLbl);
      this.emitBlock(s.then);
      this.e.jmp(endLbl, 'jmp endif');
      this.e.label(elseLbl);
      this.emitBlock(s.else);
    } else {
      this.emitCondBranch(s.cond, endLbl);
      this.emitBlock(s.then);
    }
    this.e.label(endLbl);
  }

  private emitWhile(s: ASTNode): void {
    const startLbl = this.e.uniq('_while');
    const endLbl = this.e.uniq('_wend');
    this.loopStack.push({ start: startLbl, end: endLbl });
    this.e.label(startLbl);
    this.emitCondBranch(s.cond, endLbl);
    this.emitBlock(s.body);
    this.e.jmp(startLbl, 'wend');
    this.e.label(endLbl);
    this.loopStack.pop();
  }

  private emitFor(s: ASTNode): void {
    this.emitStmt(s.init);
    const startLbl = this.e.uniq('_for');
    const endLbl = this.e.uniq('_fend');
    this.loopStack.push({ start: startLbl, end: endLbl });
    this.e.label(startLbl);
    if (s.cond) this.emitCondBranch(s.cond, endLbl);
    this.emitBlock(s.body);
    if (s.incr) this.emitStmt(s.incr);
    this.e.jmp(startLbl, 'fend');
    this.e.label(endLbl);
    this.loopStack.pop();
  }

  private emitCondBranch(cond: ASTNode, targetLbl: string): void {
    if (
      cond.k === 'BinaryOp' &&
      ['<', '>', '<=', '>=', '==', '!=', '&&', '||', 'and', 'or'].includes(cond.op)
    ) {
      const op = cond.op;
      let rightVal: any = null;
      if (cond.right.k === 'Literal') rightVal = cond.right.value;

      this.emitExprToA(cond.left);
      if (typeof rightVal === 'number' && rightVal >= 0 && rightVal <= 255 && cond.right.k === 'Literal') {
        this.e.imm('CMP', rightVal, 'cmp');
      } else if (cond.right.k === 'Ident') {
        const v = this.getVar(cond.right.name);
        if (v && v.isZP) {
          this.e.zp('CMP', v.addr, `cmp ${cond.right.name}`);
        } else {
          this.e.abs('CMP', v?.bss_label ?? `_${cond.right.name}`, `cmp ${cond.right.name}`);
        }
      } else {
        this.e.zp('STA', 0xfb, 'lhs');
        this.emitExprToA(cond.right);
        this.e.zp('STA', 0xfc, 'tmp');
        this.e.zp('LDA', 0xfb, 'lhs');
        this.e.zp('CMP', 0xfc, 'cmp tmp');
      }

      const cmpToBranch: Record<string, string> = {
        '<': 'BCS',
        '>': 'BCC',
        '<=': 'BCC',
        '>=': 'BCS',
        '==': 'BNE',
        '!=': 'BEQ',
      };
      if (op in cmpToBranch) {
        const branchMnem = cmpToBranch[op];
        if (op === '<=') {
          const okLbl = this.e.uniq('_le_ok');
          this.e.branch('BEQ', okLbl);
          this.e.branch('BCS', targetLbl);
          this.e.label(okLbl);
        } else if (op === '>') {
          this.e.branch('BEQ', targetLbl);
          this.e.branch('BCC', targetLbl);
        } else {
          this.e.branch(branchMnem, targetLbl);
        }
      }
      return;
    }

    if (cond.k === 'UnaryOp' && (cond.op === '!' || cond.op === 'not')) {
      this.emitCondBranch(cond.operand, targetLbl);
      return;
    }

    if (cond.k === 'Literal') {
      if (cond.value === 1 || cond.value === true) {
        // always true
      } else {
        this.e.jmp(targetLbl, 'cond false');
      }
      return;
    }

    if (cond.k === 'Call') {
      this.emitCall(cond);
      this.e.imm('CMP', 0, 'test call result');
      this.e.branch('BEQ', targetLbl);
      return;
    }

    if (cond.k === 'Ident') {
      this.emitExprToA(cond);
      this.e.imm('CMP', 0, `test ${cond.name}`);
      this.e.branch('BEQ', targetLbl);
      return;
    }

    if (cond.k === 'BinaryOp' && ['&', '|'].includes(cond.op) && cond.left.k === 'Ident') {
      const varName = cond.left.name;
      const v = this.getVar(varName);
      if (v && typeof cond.right?.value === 'number' && cond.right.k === 'Literal') {
        const mask = cond.right.value;
        if (v.isZP) this.e.zp('LDA', v.addr, `load ${varName}`);
        else this.e.abs('LDA', v.bss_label ?? `_${varName}`, `load ${varName}`);
        this.e.imm('AND', mask & 0xff, `mask $${mask.toString(16).toUpperCase().padStart(2, '0')}`);
        this.e.imm('CMP', 0, 'test');
        this.e.branch('BEQ', targetLbl);
        return;
      }
    }

    this.emitExprToA(cond);
    this.e.imm('CMP', 0, 'test cond');
    this.e.branch('BEQ', targetLbl);
  }

  private emitCall(s: ASTNode): void {
    const name: string = s.name;
    const args: ASTNode[] = s.args || [];

    if (name === 'poke') {
      const addrVal = args[0]?.k === 'Literal' ? args[0].value : null;
      const byteVal = args.length > 1 && args[1].k === 'Literal' ? args[1].value : null;

      if (addrVal !== null) {
        if (byteVal !== null) {
          this.e.imm('LDA', byteVal & 0xff, `poke val`);
        } else {
          this.emitExprToA(args[1]);
        }
        if (addrVal < 0x100) this.e.zp('STA', addrVal & 0xff, `poke $${addrVal.toString(16)}`);
        else this.e.abs('STA', addrVal & 0xffff, `poke $${addrVal.toString(16)}`);
      } else {
        this.emitExprToA(args[1]);
        this.e.imp('PHA');
        this.emitWordToFdFe(args[0]);
        this.e.imm('LDY', 0);
        this.e.imp('PLA');
        this.e.iny('STA', 0xfd);
      }
      return;
    }

    if (name === 'poke16') {
      if (args[0]?.k === 'Literal') {
        const addr = args[0].value;
        this.emitWordToFbFc(args[1]);
        this.e.zp('LDA', 0xfb);
        this.e.abs('STA', addr);
        this.e.zp('LDA', 0xfc);
        this.e.abs('STA', addr + 1);
      } else {
        this.emitWordToZp(args[1], 0xfb);
        this.e.zp('LDA', 0xfc); this.e.imp('PHA');
        this.e.zp('LDA', 0xfb); this.e.imp('PHA');
        this.emitWordToFdFe(args[0]);
        this.e.imm('LDY', 0);
        this.e.imp('PLA'); this.e.iny('STA', 0xfd);
        this.e.imp('INY');
        this.e.imp('PLA'); this.e.iny('STA', 0xfd);
      }
      return;
    }

    if (name === 'peek') {
      const addrVal = args[0]?.k === 'Literal' ? args[0].value : null;
      if (addrVal !== null) {
        if (addrVal < 0x100) this.e.zp('LDA', addrVal & 0xff, `peek`);
        else this.e.abs('LDA', addrVal & 0xffff, `peek`);
      } else {
        this.emitWordToFbFc(args[0]);
        this.e.imm('LDY', 0);
        this.e.iny('LDA', 0xfb);
      }
      return;
    }

    if (name === 'peek16') {
      if (args[0]?.k === 'Literal') {
        const addr = args[0].value;
        this.e.abs('LDA', addr);
        this.e.zp('STA', 0xfb);
        this.e.abs('LDA', addr + 1);
        this.e.zp('STA', 0xfc);
      } else {
        this.emitWordToFbFc(args[0]);
        this.e.imm('LDY', 0);
        this.e.iny('LDA', 0xfb);
        this.e.zp('STA', 0xfd);
        this.e.imp('INY');
        this.e.iny('LDA', 0xfb);
        this.e.zp('STA', 0xfc);
        this.e.zp('LDA', 0xfd);
        this.e.zp('STA', 0xfb);
      }
      return;
    }

    if (name === 'print') {
      if (args.length && args[0].k === 'Literal' && args[0].kind === 'str') {
        const sVal = args[0].value;
        this.e.jsr('_print_str', `print "${sVal}"`);
        this.e.data([...encodeLatin1(sVal), 0], `str "${sVal}"`);
        return;
      }
      if (args.length) {
        this.emitExprToA(args[0]);
        this.e.jsr('_print_byte', 'print byte');
      }
      return;
    }

    if (name === 'println') {
      if (args.length && args[0].k === 'Literal' && args[0].kind === 'str') {
        const sVal = args[0].value;
        this.e.jsr('_print_str', `println "${sVal}"`);
        this.e.data([...encodeLatin1(sVal), 0], `str "${sVal}"`);
      } else if (args.length) {
        this.emitExprToA(args[0]);
        this.e.jsr('_print_byte', 'println byte');
      }
      this.e.imm('LDA', 0x0d, 'newline');
      this.e.jsr(0xffd2, 'KERNAL CHROUT');
      return;
    }

    if (name === 'clear_screen') {
      this.e.jsr('_cls', 'clear_screen');
      return;
    }
    if (name === 'bitmap_clear') {
      this.e.jsr('_bitmap_clear', 'bitmap_clear');
      return;
    }
    if (name === 'border_color' && args.length) {
      this.emitExprToA(args[0]);
      this.e.abs('STA', 0xd020, 'border color');
      return;
    }
    if (name === 'screen_color' && args.length) {
      this.emitExprToA(args[0]);
      this.e.abs('STA', 0xd021, 'screen color');
      return;
    }
    if (name === 'text_color' && args.length) {
      this.emitExprToA(args[0]);
      this.e.abs('STA', 0x0286, 'text color');
      return;
    }
    if ((name === 'wait_frames' || name === 'wait') && args.length) {
      this.emitExprToA(args[0]);
      this.e.jsr('_wait_frames', 'wait frames');
      return;
    }
    if (name === 'sprite_collision_sprite') {
      this.e.abs('LDA', 0xd01e, 'sprite-sprite collision');
      return;
    }
    if (name === 'sprite_collision_data') {
      this.e.abs('LDA', 0xd01f, 'sprite-data collision');
      return;
    }
    if (name === 'raster_line') {
      this.e.abs('LDA', 0xd012, 'raster line');
      return;
    }
    if (name === 'sid_random') {
      this.e.abs('LDA', 0xd41b, 'sid random');
      return;
    }
    if (name === 'raster_irq' && args.length) {
      this.emitWordToFbFc(args[0]);
      this.e.zp('LDA', 0xfb); this.e.abs('STA', 0xd012);
      this.e.abs('LDA', 0xd011); this.e.imm('AND', 0x7f); this.e.zp('STA', 0xfd);
      this.e.zp('LDA', 0xfc);
      for (let i = 0; i < 7; i++) this.e.acc('ASL');
      this.e.zp('ORA', 0xfd); this.e.abs('STA', 0xd011);
      return;
    }
    if (name === 'scroll_x' && args.length) {
      this.e.abs('LDA', 0xd016); this.e.imm('AND', 0xf8); this.e.zp('STA', 0xfb);
      this.emitExprToA(args[0]); this.e.imm('AND', 0x07); this.e.zp('ORA', 0xfb);
      this.e.abs('STA', 0xd016);
      return;
    }
    if (name === 'scroll_y' && args.length) {
      this.e.abs('LDA', 0xd011); this.e.imm('AND', 0xf8); this.e.zp('STA', 0xfb);
      this.emitExprToA(args[0]); this.e.imm('AND', 0x07); this.e.zp('ORA', 0xfb);
      this.e.abs('STA', 0xd011);
      return;
    }
    if (name === 'screen_size' && args.length >= 2) {
      this.emitExprToA(args[0]);
      this.e.imm('CMP', 40); this.e.abs('LDA', 0xd016);
      const lblC38 = this.e.uniq('_sc38');
      this.e.branch('BNE', lblC38);
      this.e.imm('ORA', 0x08); this.e.abs('STA', 0xd016);
      const lblCend = this.e.uniq('_sce');
      this.e.jmp(lblCend);
      this.e.label(lblC38); this.e.imm('AND', 0xf7); this.e.abs('STA', 0xd016); this.e.label(lblCend);

      this.emitExprToA(args[1]);
      this.e.imm('CMP', 25); this.e.abs('LDA', 0xd011);
      const lblR24 = this.e.uniq('_sr24');
      this.e.branch('BNE', lblR24);
      this.e.imm('ORA', 0x08); this.e.abs('STA', 0xd011);
      const lblRend = this.e.uniq('_sre');
      this.e.jmp(lblRend);
      this.e.label(lblR24); this.e.imm('AND', 0xf7); this.e.abs('STA', 0xd011); this.e.label(lblRend);
      return;
    }
    if (name === 'sprite_enable' && args.length >= 2) {
      this.e.imm('LDA', 0x15); this.e.zp('STA', 0xfc);
      this.e.imm('LDA', 0xd0); this.e.zp('STA', 0xfd);
      this.emitExprToA(args[0]); this.e.zp('STA', 0xfe, 'idx -> $FE');
      this.emitExprToA(args[1]); this.e.imp('TAX', 'on/off -> X');
      this.e.zp('LDA', 0xfe, 'idx');
      this.e.jsr('_set_sprite_bit', 'call set_sprite_bit');
      return;
    }
    if (name === 'sprite_pos' && args.length >= 3) {
      this.emitWordToFbFc(args[1]);
      this.emitExprToX(args[2]);
      this.emitExprToA(args[0]);
      this.e.jsr('_set_sprite_pos', 'call set_sprite_pos');
      return;
    }
    if (name === 'sprite_color' && args.length >= 2) {
      this.emitExprToA(args[1]); this.e.imp('TAX', 'color -> X');
      this.emitExprToA(args[0]); this.e.imp('TAY', 'idx -> Y');
      this.e.imp('TXA');
      this.e.aby('STA', 0xd027, 'STA $D027,Y');
      return;
    }
    if (name === 'sprite_pointer' && args.length >= 2) {
      this.emitExprToA(args[1]); this.e.imp('TAX', 'ptr -> X');
      this.emitExprToA(args[0]); this.e.imp('TAY', 'idx -> Y');
      this.e.imp('TXA');
      this.e.aby('STA', 0x07f8, 'STA $07F8,Y');
      return;
    }
    if (name === 'bitmap_mode' && args.length) {
      const onVal = args[0].k === 'Literal' ? args[0].value : null;
      this.e.abs('LDA', 0xd011, 'read SCROLY');
      if (onVal) this.e.imm('ORA', 0x20, 'set BMM');
      else this.e.imm('AND', 0xdf, 'clear BMM');
      this.e.abs('STA', 0xd011, 'write SCROLY');
      return;
    }
    if (name === 'multicolor_mode' && args.length) {
      const onVal = args[0].k === 'Literal' ? args[0].value : null;
      this.e.abs('LDA', 0xd016, 'read SCROLX');
      if (onVal) this.e.imm('ORA', 0x10, 'set MCM');
      else this.e.imm('AND', 0xef, 'clear MCM');
      this.e.abs('STA', 0xd016, 'write SCROLX');
      return;
    }
    if (name === 'sprite_multicolor' && args.length >= 2) {
      this.e.imm('LDA', 0x1c); this.e.zp('STA', 0xfc);
      this.e.imm('LDA', 0xd0); this.e.zp('STA', 0xfd);
      this.emitExprToA(args[0]); this.e.zp('STA', 0xfe);
      this.emitExprToA(args[1]); this.e.imp('TAX');
      this.e.zp('LDA', 0xfe);
      this.e.jsr('_set_sprite_bit', 'call set_sprite_bit');
      return;
    }
    if (name === 'sprite_stretch' && args.length >= 3) {
      this.emitExprToA(args[0]); this.e.zp('STA', 0xfe);
      this.e.imm('LDA', 0x1d); this.e.zp('STA', 0xfc);
      this.e.imm('LDA', 0xd0); this.e.zp('STA', 0xfd);
      this.emitExprToA(args[1]); this.e.imp('TAX');
      this.e.zp('LDA', 0xfe);
      this.e.jsr('_set_sprite_bit', 'X stretch');
      this.e.imm('LDA', 0x17); this.e.zp('STA', 0xfc);
      this.e.imm('LDA', 0xd0); this.e.zp('STA', 0xfd);
      this.emitExprToA(args[2]); this.e.imp('TAX');
      this.e.zp('LDA', 0xfe);
      this.e.jsr('_set_sprite_bit', 'Y stretch');
      return;
    }
    if (name === 'sprite_config' && args.length >= 2) {
      this.emitExprToA(args[0]); this.e.abs('STA', 0xd025, 'sprite multicolor 0');
      this.emitExprToA(args[1]); this.e.abs('STA', 0xd026, 'sprite multicolor 1');
      return;
    }
    if (name === 'sid_volume' && args.length) {
      this.e.abs('LDA', 0xd418);
      this.e.imm('AND', 0xf0);
      this.e.zp('STA', 0xfb);
      this.emitExprToA(args[0]);
      this.e.imm('AND', 0x0f);
      this.e.zp('ORA', 0xfb);
      this.e.abs('STA', 0xd418);
      return;
    }
    if (name === 'sid_setup' && args.length >= 5) {
      this.emitExprToA(args[1]);
      for (let i = 0; i < 4; i++) this.e.acc('ASL');
      this.e.zp('STA', 0xfd);
      this.emitExprToA(args[2]); this.e.zp('ORA', 0xfd); this.e.imp('TAY');
      this.emitExprToA(args[0]); this.e.imm('LDX', 5);
      this.e.jsr('_set_sid_reg');

      this.emitExprToA(args[3]);
      for (let i = 0; i < 4; i++) this.e.acc('ASL');
      this.e.zp('STA', 0xfd);
      this.emitExprToA(args[4]); this.e.zp('ORA', 0xfd); this.e.imp('TAY');
      this.emitExprToA(args[0]); this.e.imm('LDX', 6);
      this.e.jsr('_set_sid_reg');
      return;
    }
    if (name === 'sid_freq' && args.length >= 2) {
      this.emitWordToFbFc(args[1]);
      this.e.zp('LDA', 0xfb); this.e.imp('TAY');
      this.emitExprToA(args[0]); this.e.imm('LDX', 0);
      this.e.jsr('_set_sid_reg');
      this.e.zp('LDA', 0xfc); this.e.imp('TAY');
      this.emitExprToA(args[0]); this.e.imm('LDX', 1);
      this.e.jsr('_set_sid_reg');
      return;
    }
    if (name === 'sid_pw' && args.length >= 2) {
      this.emitWordToFbFc(args[1]);
      this.e.zp('LDA', 0xfb); this.e.imp('TAY');
      this.emitExprToA(args[0]); this.e.imm('LDX', 2);
      this.e.jsr('_set_sid_reg');
      this.e.zp('LDA', 0xfc); this.e.imp('TAY');
      this.emitExprToA(args[0]); this.e.imm('LDX', 3);
      this.e.jsr('_set_sid_reg');
      return;
    }
    if (name === 'sid_gate' && args.length >= 3) {
      this.emitExprToA(args[1]); this.e.zp('STA', 0xfd);
      this.emitExprToA(args[2]); this.e.zp('ORA', 0xfd); this.e.imp('TAY');
      this.emitExprToA(args[0]); this.e.imm('LDX', 4);
      this.e.jsr('_set_sid_reg');
      return;
    }
    if (name === 'sid_clear') {
      this.e.imm('LDA', 0); this.e.imm('LDX', 24);
      const lblL = this.e.uniq('_sidc');
      this.e.label(lblL);
      this.e.abx('STA', 0xd400);
      this.e.imp('DEX');
      this.e.branch('BPL', lblL);
      return;
    }
    if (name === 'vic_bank' && args.length) {
      this.emitExprToA(args[0]); this.e.zp('STA', 0xfb);
      this.e.imm('LDA', 3); this.e.imp('SEC'); this.e.zp('SBC', 0xfb);
      this.e.imm('AND', 0x03); this.e.zp('STA', 0xfb);
      this.e.abs('LDA', 0xdd00); this.e.imm('AND', 0xfc); this.e.zp('ORA', 0xfb);
      this.e.abs('STA', 0xdd00);
      return;
    }
    if (name === 'sid_filter' && args.length >= 3) {
      this.emitWordToFbFc(args[0]);
      this.e.zp('LDA', 0xfb); this.e.imm('AND', 0x07); this.e.abs('STA', 0xd415);
      this.e.zp('LDA', 0xfb); this.e.acc('LSR'); this.e.acc('LSR'); this.e.acc('LSR'); this.e.zp('STA', 0xfd);
      this.e.zp('LDA', 0xfc);
      for (let i = 0; i < 5; i++) this.e.acc('ASL');
      this.e.zp('ORA', 0xfd); this.e.abs('STA', 0xd416);
      this.emitExprToA(args[1]);
      for (let i = 0; i < 4; i++) this.e.acc('ASL');
      this.e.zp('STA', 0xfd);
      this.e.abs('LDA', 0xd417); this.e.imm('AND', 0x0f); this.e.zp('ORA', 0xfd); this.e.abs('STA', 0xd417);
      this.emitExprToA(args[2]); this.e.zp('STA', 0xfe);
      this.e.zp('LDA', 0xfe); this.e.imm('AND', 0x0f); this.e.zp('STA', 0xfd);
      this.e.abs('LDA', 0xd417); this.e.imm('AND', 0xf0); this.e.zp('ORA', 0xfd); this.e.abs('STA', 0xd417);
      this.e.zp('LDA', 0xfe); this.e.imm('AND', 0x70); this.e.zp('STA', 0xfd);
      this.e.abs('LDA', 0xd418); this.e.imm('AND', 0x8f); this.e.zp('ORA', 0xfd); this.e.abs('STA', 0xd418);
      return;
    }
    if (name === 'sei') {
      this.e.imp('SEI', 'sei');
      return;
    }
    if (name === 'cli') {
      this.e.imp('CLI', 'cli');
      return;
    }
    if (isKernalBuiltin(name)) {
      emitKernalCall(
        {
          e: this.e,
          getVar: (n: string) => this.getVar(n),
          emitExprToA: (node: ASTNode | null) => this.emitExprToA(node),
          emitWordToFbFc: (node: ASTNode) => this.emitWordToFbFc(node),
          allocRodataString: (str: string) => this.allocRodataString(str),
        },
        name,
        args
      );
      return;
    }
    if (name === 'print_at') {
      if (args.length >= 2) {
        this.emitExprToX(args[0], 'col -> X');
        this.emitExprToY(args[1], 'row -> Y');
        this.e.imp('CLC', 'PLOT set cursor');
        this.e.jsr(0xfff0, 'KERNAL PLOT');
      }
      if (args.length >= 3) {
        const text = args[2];
        if (text.k === 'Literal' && text.kind === 'str') {
          const sVal = text.value;
          this.e.jsr('_print_str', `print_at "${sVal}"`);
          this.e.data([...encodeLatin1(sVal), 0], `str "${sVal}"`);
        }
      }
      return;
    }

    if (name === 'asm_call' && args.length >= 1) {
      const target = args[0];
      const callArgs = args.slice(1);
      if (target.k === 'Literal' && target.kind === 'str') {
        this.emitExternalAbiCall(String(target.value), callArgs);
      } else if (target.k === 'Literal' && typeof target.value === 'number') {
        const addr = target.value & 0xffff;
        this.emitAbiArgs(callArgs, ['A', 'X', 'Y']);
        this.e.jsr(addr, `asm_call $${addr.toString(16).toUpperCase().padStart(4, '0')}`);
      }
      return;
    }

    // Level-3 Extended Engine DSL: sprite_mux (24 virtual sprites)
    if (name === 'mux_init') {
      this.emitEngineExternalJump('mux_init', 'mux_init()');
      return;
    }
    if (name === 'mux_begin_frame') {
      this.emitEngineExternalJump('mux_begin_frame', 'mux_begin_frame()');
      return;
    }
    if (name === 'mux_publish') {
      this.emitEngineExternalJump('mux_publish', 'mux_publish()');
      return;
    }
    if (name === 'mux_add_sprite' && args.length >= 4) {
      this.emitWordToFbFc(args[0]);
      this.e.zp('LDA', 0xfb);
      this.e.zp('STA', 0x09, 'ZP_TMP_X');
      this.e.zp('LDA', 0xfc);
      this.e.imm('AND', 0x01);
      this.e.zp('STA', 0x0c, 'ZP_TMP_HI (X msb)');
      this.emitExprToA(args[1]);
      this.e.zp('STA', 0x0a, 'ZP_TMP_Y');
      this.emitExprToA(args[2]);
      this.e.imp('PHA', 'save blk');
      this.emitExprToY(args[3], 'col -> Y');
      this.e.imp('PLA', 'blk -> A');
      this.emitEngineExternalJump('mux_add_sprite', 'mux_add_sprite(x, y, blk, col)');
      return;
    }

    // Level-3 Extended Engine DSL: tilemap (40x25, RLE, grid, row, plot)
    if (name === 'tilemap_draw_screen' && args.length >= 2) {
      this.emitWordToZp(args[0], 0x11);
      this.emitWordToZp(args[1], 0x13);
      this.emitEngineExternalJump('tilemap_draw_screen', 'tilemap_draw_screen(chars, colors)');
      return;
    }
    if (name === 'tilemap_unpack_rle' && args.length >= 2) {
      this.emitWordToZp(args[0], 0x11);
      this.emitWordToZp(args[1], 0x13);
      this.emitEngineExternalJump('tilemap_unpack_rle', 'tilemap_unpack_rle(rle, dst)');
      return;
    }
    if (name === 'tilemap_set_lookup' && args.length >= 2) {
      this.emitWordToZp(args[0], 0x11);
      this.emitWordToZp(args[1], 0x13);
      this.emitEngineExternalJump('tilemap_set_lookup', 'tilemap_set_lookup(chars, colors)');
      return;
    }
    if (name === 'tilemap_render_grid' && args.length >= 1) {
      this.emitWordToZp(args[0], 0x11);
      if (args.length >= 2) {
        this.emitExprToA(args[1]);
        this.e.abs('STA', 0x035f, 'TILE_WIDTH');
      }
      if (args.length >= 3) {
        this.emitExprToA(args[2]);
        this.e.abs('STA', 0x0360, 'TILE_HEIGHT');
      }
      this.emitEngineExternalJump('tilemap_render_grid', 'tilemap_render_grid(grid, w, h)');
      return;
    }
    if (name === 'tilemap_fill_row' && args.length >= 3) {
      this.emitExprToA(args[0]);
      this.e.imp('PHA', 'save row');
      this.emitExprToA(args[1]);
      this.e.imp('PHA', 'save char');
      this.emitExprToY(args[2], 'col -> Y');
      this.e.imp('PLA');
      this.e.imp('TAX', 'char -> X');
      this.e.imp('PLA', 'row -> A');
      this.emitEngineExternalJump('tilemap_fill_row', 'tilemap_fill_row(row, ch, col)');
      return;
    }
    if (name === 'tilemap_copy_row' && args.length >= 2) {
      this.emitWordToZp(args[1], 0x11);
      this.emitExprToA(args[0]);
      this.emitEngineExternalJump('tilemap_copy_row', 'tilemap_copy_row(row, ptr)');
      return;
    }
    if (name === 'tilemap_plot' && args.length >= 4) {
      this.emitExprToA(args[3]);
      this.e.zp('STA', 0x1e, 'ZP_ARG (color)');
      this.emitExprToA(args[0]);
      this.e.imp('PHA', 'save char');
      this.emitExprToA(args[1]);
      this.e.imp('PHA', 'save col');
      this.emitExprToY(args[2], 'row -> Y');
      this.e.imp('PLA');
      this.e.imp('TAX', 'col -> X');
      this.e.imp('PLA', 'char -> A');
      this.emitEngineExternalJump('tilemap_plot', 'tilemap_plot(ch, col, row, color)');
      return;
    }

    // Level-3 Extended Engine DSL: collision (HW latch $D01E/$D01F, AABB, toroidal)
    if (name === 'coll_poll_hw') {
      this.emitEngineExternalJump('coll_poll_hw', 'coll_poll_hw()');
      return;
    }
    if (name === 'coll_sprite_hit' && args.length >= 1) {
      this.emitExprToA(args[0]);
      this.emitEngineExternalJump('coll_sprite_hit', 'coll_sprite_hit(slot)');
      return;
    }
    if (name === 'coll_bg_hit' && args.length >= 1) {
      this.emitExprToA(args[0]);
      this.emitEngineExternalJump('coll_bg_hit', 'coll_bg_hit(slot)');
      return;
    }
    if (name === 'coll_check_aabb' && args.length >= 6) {
      this.emitExprToA(args[0]);
      this.e.zp('STA', 0x09, 'ZP_TMP_X');
      this.emitExprToA(args[1]);
      this.e.zp('STA', 0x0a, 'ZP_TMP_Y');
      this.emitExprToA(args[2]);
      this.e.zp('STA', 0x1e, 'ZP_ARG');
      this.emitExprToA(args[3]);
      this.e.zp('STA', 0x1f, 'ZP_ARG2');
      this.emitExprToA(args[4]);
      this.e.imp('PHA', 'save halfW');
      this.emitExprToX(args[5], 'halfH -> X');
      this.e.imp('PLA', 'halfW -> A');
      this.emitEngineExternalJump('coll_check_aabb', 'coll_check_aabb(x1,y1,x2,y2,hw,hh)');
      return;
    }
    if (name === 'coll_check_toroidal' && args.length >= 5) {
      this.emitExprToA(args[0]);
      this.e.zp('STA', 0x09, 'ZP_TMP_X');
      this.emitExprToA(args[1]);
      this.e.zp('STA', 0x0a, 'ZP_TMP_Y');
      this.emitExprToA(args[2]);
      this.e.zp('STA', 0x1e, 'ZP_ARG');
      this.emitExprToA(args[3]);
      this.e.zp('STA', 0x1f, 'ZP_ARG2');
      this.emitExprToA(args[4]);
      this.emitEngineExternalJump('coll_check_toroidal', 'coll_check_toroidal(x1,y1,x2,y2,r)');
      return;
    }

    // Level-3 Extended Engine DSL: object_pool (16 SoA entities integrated with sprite_mux)
    if (name === 'pool_init' && args.length >= 1) {
      this.emitExprToA(args[0]);
      this.emitEngineExternalJump('pool_init', 'pool_init(capacity)');
      return;
    }
    if (name === 'pool_spawn' && args.length >= 6) {
      this.emitWordToFbFc(args[0]);
      this.e.zp('LDA', 0xfb);
      this.e.zp('STA', 0x09, 'ZP_TMP_X');
      this.e.zp('LDA', 0xfc);
      this.e.imm('AND', 0x01);
      this.e.zp('STA', 0x0c, 'ZP_TMP_HI');
      this.emitExprToA(args[1]);
      this.e.zp('STA', 0x0a, 'ZP_TMP_Y');
      this.emitExprToA(args[2]);
      this.e.zp('STA', 0x1e, 'ZP_ARG (kind)');
      this.emitExprToA(args[3]);
      this.e.zp('STA', 0x1f, 'ZP_ARG2 (vx)');
      this.emitExprToA(args[4]);
      this.e.imp('PHA', 'save blk');
      this.emitExprToY(args[5], 'col -> Y');
      this.e.imp('PLA', 'blk -> A');
      this.emitEngineExternalJump('pool_spawn', 'pool_spawn(x,y,kind,vx,blk,col)');
      return;
    }
    if (name === 'pool_despawn' && args.length >= 1) {
      this.emitExprToX(args[0], 'slot -> X');
      this.emitEngineExternalJump('pool_despawn', 'pool_despawn(slot)');
      return;
    }
    if (name === 'pool_set_updater' && args.length >= 1) {
      this.emitWordToFbFc(args[0]);
      this.e.zp('LDA', 0xfb, '<callback -> A');
      this.e.zp('LDX', 0xfc, '>callback -> X');
      this.emitEngineExternalJump('pool_set_updater', 'pool_set_updater(fn)');
      return;
    }
    if (name === 'pool_update_all') {
      this.emitEngineExternalJump('pool_update_all', 'pool_update_all()');
      return;
    }
    if (name === 'pool_draw_all') {
      this.emitEngineExternalJump('pool_draw_all', 'pool_draw_all()');
      return;
    }

    // Level-3 Extended Engine DSL: music_player (50 Hz Voice 2 sequencer)
    if (name === 'mus_init' && args.length >= 2) {
      this.emitExprToA(args[0]);
      this.e.imp('PHA', 'save speed');
      this.emitWordToFbFc(args[1]);
      this.e.zp('LDX', 0xfb, '<track -> X');
      this.e.zp('LDY', 0xfc, '>track -> Y');
      this.e.imp('PLA', 'speed -> A');
      this.emitEngineExternalJump('mus_init', 'mus_init(speed, track)');
      return;
    }
    if (name === 'mus_start') {
      this.emitEngineExternalJump('mus_start', 'mus_start()');
      return;
    }
    if (name === 'mus_stop') {
      this.emitEngineExternalJump('mus_stop', 'mus_stop()');
      return;
    }
    if (name === 'mus_tick') {
      this.emitEngineExternalJump('mus_tick', 'mus_tick()');
      return;
    }

    // Engine routine declared in engine_manifest
    const manifestRoutine = this.compileOptions.engine_manifest?.routines?.[name];
    if (manifestRoutine) {
      this.emitExternalAbiCall(name, args);
      return;
    }

    // User-defined function call
    const targetFunc = (this.ast.funcs || []).find((f: ASTNode) => f.name === name);
    if (targetFunc) {
      this.e.jsr(name, `call ${name}()`);
    }
  }

  private emitAbiArgs(callArgs: ASTNode[], slots: AbiSlot[]): void {
    const pairs: Array<{ arg: ASTNode; slot: AbiSlot }> = [];
    for (let i = 0; i < callArgs.length && i < slots.length; i++) {
      pairs.push({ arg: callArgs[i], slot: slots[i] });
    }
    const orderWeight = (slot: AbiSlot): number => {
      if (slot === 'FBFC' || slot === 'FDFE' || slot === 'FB' || slot === 'FC' || slot === 'FD' || slot === 'FE') {
        return 0;
      }
      if (slot === 'Y') return 1;
      if (slot === 'X') return 2;
      return 3; // 'A' evaluated last so X/Y/ZP setup does not clobber Accumulator
    };
    pairs.sort((a, b) => orderWeight(a.slot) - orderWeight(b.slot));

    for (const { arg, slot } of pairs) {
      if (slot === 'FBFC') this.emitWordToFbFc(arg);
      else if (slot === 'FDFE') this.emitWordToFdFe(arg);
      else if (slot === 'FB') {
        this.emitExprToA(arg);
        this.e.zp('STA', 0xfb, 'ABI $FB');
      } else if (slot === 'FC') {
        this.emitExprToA(arg);
        this.e.zp('STA', 0xfc, 'ABI $FC');
      } else if (slot === 'FD') {
        this.emitExprToA(arg);
        this.e.zp('STA', 0xfd, 'ABI $FD');
      } else if (slot === 'FE') {
        this.emitExprToA(arg);
        this.e.zp('STA', 0xfe, 'ABI $FE');
      } else if (slot === 'Y') {
        this.emitExprToY(arg, 'ABI Y');
      } else if (slot === 'X') {
        this.emitExprToX(arg, 'ABI X');
      } else {
        this.emitExprToA(arg);
      }
    }
  }

  private emitEngineExternalJump(symbol: string, comment?: string): void {
    const routine = this.compileOptions.engine_manifest?.routines?.[symbol];
    const resolvedFromSymbols =
      this.compileOptions.engine_symbols?.[symbol] ??
      this.compileOptions.engine_symbols?.[symbol.replace(/^engine_api_/, '')];
    const finalAddr =
      typeof routine?.addr === 'number'
        ? routine.addr
        : typeof resolvedFromSymbols === 'number'
        ? resolvedFromSymbols
        : null;

    const callSiteOffset = this.e.here();
    const callSiteAddr = this.e.addr();
    if (finalAddr !== null) {
      const addr = finalAddr & 0xffff;
      this.externalImports.push({
        symbol,
        resolvedAddr: addr,
        callSiteOffset,
        callSiteAddr,
        status: 'resolved',
      });
      this.e.jsr(addr, comment || `engine ${symbol}`);
    } else {
      this.externalImports.push({
        symbol,
        resolvedAddr: null,
        callSiteOffset,
        callSiteAddr,
        status: 'unresolved',
      });
      this.e.jsr(0x0000, comment || `extern ${symbol} (link stub)`);
    }
  }

  private emitExternalAbiCall(symbol: string, callArgs: ASTNode[]): void {
    const routine = this.compileOptions.engine_manifest?.routines?.[symbol];
    const slots: AbiSlot[] = routine?.params?.length ? routine.params : ['A', 'X', 'Y'];
    this.emitAbiArgs(callArgs, slots);
    this.emitEngineExternalJump(symbol);
  }

  private emitExprToA(node: ASTNode | null): void {
    if (!node) {
      this.e.imm('LDA', 0, 'nil');
      return;
    }
    const kind = node.k;
    if (kind === 'Literal') {
      let val = node.value;
      if (node.kind === 'bool') val = val === 1 ? 1 : 0;
      this.e.imm('LDA', val & 0xff, `lit $${(val & 0xff).toString(16).toUpperCase()}`);
    } else if (kind === 'Ident') {
      const v = this.getVar(node.name);
      if (v) {
        this.ldVarByte(v, `ld ${node.name}`);
      } else {
        this.e.imm('LDA', 0, `?${node.name}`);
      }
    } else if (kind === 'ArrayAccess') {
      if (this.is16(node)) {
        this.emitArrayAddrToFdFe(node);
        this.e.imm('LDY', 0);
        this.e.iny('LDA', 0xfd);
        this.e.zp('STA', 0xfb);
        this.e.imp('INY');
        this.e.iny('LDA', 0xfd);
        this.e.zp('STA', 0xfc);
        this.e.zp('LDA', 0xfb);
      } else {
        this.emitArrayAddrToFdFe(node);
        this.e.imm('LDY', 0);
        this.e.iny('LDA', 0xfd);
      }
    } else if (kind === 'FieldAccess') {
      const fVar = this.emitFieldVar(node);
      if (fVar) {
        if (this.is16(node)) {
          this.ldVarByte(fVar);
          this.e.zp('STA', 0xfb);
          if (fVar.isZP) {
            this.e.zp('LDA', fVar.addr + 1);
          } else {
            const addr = fVar.addr ?? fVar.bss_label ?? 0;
            this.e.abs('LDA', typeof addr === 'string' ? `${addr}+1` : addr + 1);
          }
          this.e.zp('STA', 0xfc);
          this.e.zp('LDA', 0xfb);
        } else {
          this.ldVarByte(fVar);
        }
      }
    } else if (kind === 'BinaryOp') {
      this.emitBinopToA(node);
    } else if (kind === 'UnaryOp') {
      if (node.op === '-') {
        this.emitExprToA(node.operand);
        this.e.imm('EOR', 0xff);
        this.e.imp('CLC');
        this.e.imm('ADC', 1);
      } else if (node.op === '!' || node.op === 'not') {
        this.emitExprToA(node.operand);
        this.e.imm('CMP', 0);
        this.e.imm('LDA', 0);
        this.e.branch('BNE', this.e.uniq('_not'));
        this.e.imm('LDA', 1);
      } else if (node.op === '&') {
        const operand = node.operand;
        if (operand.k === 'Ident') {
          const v = this.getVar(operand.name);
          if (v) {
            const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
            if (typeof addr === 'string') {
              this.e.imm('LDA', `<${addr}`);
              this.e.zp('STA', 0xfb);
              this.e.imm('LDA', `>${addr}`);
              this.e.zp('STA', 0xfc);
            } else {
              this.e.imm('LDA', addr & 0xff);
              this.e.zp('STA', 0xfb);
              this.e.imm('LDA', (addr >> 8) & 0xff);
              this.e.zp('STA', 0xfc);
            }
            this.e.zp('LDA', 0xfb);
          }
        } else if (operand.k === 'FieldAccess') {
          const fVar = this.emitFieldVar(operand);
          if (fVar) {
            const addr = fVar.addr ?? fVar.bss_label ?? 0;
            if (typeof addr === 'string') {
              this.e.imm('LDA', `<${addr}`);
              this.e.zp('STA', 0xfb);
              this.e.imm('LDA', `>${addr}`);
              this.e.zp('STA', 0xfc);
            } else {
              this.e.imm('LDA', addr & 0xff);
              this.e.zp('STA', 0xfb);
              this.e.imm('LDA', (addr >> 8) & 0xff);
              this.e.zp('STA', 0xfc);
            }
            this.e.zp('LDA', 0xfb);
          }
        } else if (operand.k === 'ArrayAccess') {
          this.emitArrayAddrToFdFe(operand);
          this.e.zp('LDA', 0xfd);
          this.e.zp('STA', 0xfb);
          this.e.zp('LDA', 0xfe);
          this.e.zp('STA', 0xfc);
          this.e.zp('LDA', 0xfb);
        }
      } else if (node.op === '*') {
        if (this.is16(node)) {
          this.emitWordToFdFe(node.operand);
          this.e.imm('LDY', 0);
          this.e.iny('LDA', 0xfd);
          this.e.zp('STA', 0xfb);
          this.e.imp('INY');
          this.e.iny('LDA', 0xfd);
          this.e.zp('STA', 0xfc);
          this.e.zp('LDA', 0xfb);
        } else {
          this.emitWordToFdFe(node.operand);
          this.e.imm('LDY', 0);
          this.e.iny('LDA', 0xfd);
        }
      } else {
        this.emitExprToA(node.operand);
      }
    } else if (kind === 'Call') {
      this.emitCall(node);
    } else if (kind === 'MethodCall') {
      this.emitMethodCall(node);
    } else if (kind === 'Cast') {
      this.emitExprToA(node.expr);
    } else {
      this.e.imm('LDA', 0, `?${kind}`);
    }
  }

  private emitBinopToA(node: ASTNode): void {
    const op = node.op;
    const left = node.left;
    const right = node.right;
    const rightVal = right.k === 'Literal' ? right.value : null;

    if (op === '+' && typeof rightVal === 'number' && rightVal < 256) {
      this.emitExprToA(left);
      this.e.imp('CLC');
      this.e.imm('ADC', rightVal & 0xff, `+ $${(rightVal & 0xff).toString(16)}`);
      return;
    }
    if (op === '-' && typeof rightVal === 'number' && rightVal < 256) {
      this.emitExprToA(left);
      this.e.imp('SEC');
      this.e.imm('SBC', rightVal & 0xff, `- $${(rightVal & 0xff).toString(16)}`);
      return;
    }
    if (op === '&' && typeof rightVal === 'number') {
      this.emitExprToA(left);
      this.e.imm('AND', rightVal & 0xff, `& $${(rightVal & 0xff).toString(16)}`);
      return;
    }
    if (op === '|' && typeof rightVal === 'number') {
      this.emitExprToA(left);
      this.e.imm('ORA', rightVal & 0xff, `| $${(rightVal & 0xff).toString(16)}`);
      return;
    }
    if (op === '^' && typeof rightVal === 'number') {
      this.emitExprToA(left);
      this.e.imm('EOR', rightVal & 0xff, `^ $${(rightVal & 0xff).toString(16)}`);
      return;
    }
    if (op === '<<' && typeof rightVal === 'number') {
      this.emitExprToA(left);
      for (let i = 0; i < rightVal; i++) this.e.acc('ASL', '<<');
      return;
    }
    if (op === '>>' && typeof rightVal === 'number') {
      this.emitExprToA(left);
      for (let i = 0; i < rightVal; i++) this.e.acc('LSR', '>>');
      return;
    }
    if (op === '*') {
      this.emitExprToA(left);
      if (typeof rightVal === 'number' && rightVal >= 0 && rightVal < 256) {
        this.e.zp('STA', 0xfc, 'tmp');
        this.e.imm('LDA', rightVal, `mul $${rightVal.toString(16)}`);
        this.e.jsr('_mul_byte', 'mul byte');
      } else {
        this.e.zp('STA', 0xfb, 'lhs');
        this.emitExprToA(right);
        this.e.zp('STA', 0xfc, 'tmp');
        this.e.zp('LDA', 0xfb, 'restore');
        this.e.jsr('_mul_byte', 'mul');
      }
      return;
    }
    if (op === '+') {
      this.emitExprToA(right);
      this.e.zp('STA', 0xfc, 'tmp');
      this.emitExprToA(left);
      this.e.imp('CLC');
      this.e.zp('ADC', 0xfc, '+');
      return;
    }
    if (op === '-') {
      this.emitExprToA(right);
      this.e.zp('STA', 0xfc, 'tmp');
      this.emitExprToA(left);
      this.e.imp('SEC');
      this.e.zp('SBC', 0xfc, '-');
      return;
    }
    if (['&', '|', '^'].includes(op)) {
      this.emitExprToA(left);
      this.e.zp('STA', 0xfc, 'tmp');
      this.emitExprToA(right);
      if (op === '&') this.e.zp('AND', 0xfc, '&');
      else if (op === '|') this.e.zp('ORA', 0xfc, '|');
      else this.e.zp('EOR', 0xfc, '^');
      return;
    }

    this.emitExprToA(left);
  }

  private emitExprToX(node: ASTNode, comment = ''): void {
    this.emitExprToA(node);
    this.e.imp('TAX', comment);
  }

  private emitExprToY(node: ASTNode, comment = ''): void {
    this.emitExprToA(node);
    this.e.imp('TAY', comment);
  }

  private emitWordToFbFc(node: ASTNode): void {
    this.emitWordToZp(node, 0xfb);
  }

  private emitWordToFdFe(node: ASTNode): void {
    this.emitWordToZp(node, 0xfd);
  }

  private emitWordToZp(node: ASTNode, zpAddr: number): void {
    if (node.k === 'Literal') {
      const val = node.value;
      this.e.imm('LDA', val & 0xff);
      this.e.zp('STA', zpAddr);
      this.e.imm('LDA', (val >> 8) & 0xff);
      this.e.zp('STA', zpAddr + 1);
    } else if (node.k === 'UnaryOp' && node.op === '&') {
      const operand = node.operand;
      if (operand.k === 'Ident') {
        const v = this.getVar(operand.name);
        if (v) {
          const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
          if (typeof addr === 'string') {
            this.e.imm('LDA', `<${addr}`);
            this.e.zp('STA', zpAddr);
            this.e.imm('LDA', `>${addr}`);
            this.e.zp('STA', zpAddr + 1);
          } else {
            this.e.imm('LDA', addr & 0xff);
            this.e.zp('STA', zpAddr);
            this.e.imm('LDA', (addr >> 8) & 0xff);
            this.e.zp('STA', zpAddr + 1);
          }
          return;
        }
        const targetFunc = (this.ast.funcs || []).find((f: ASTNode) => f.name === operand.name);
        if (targetFunc) {
          this.e.imm('LDA', `<${targetFunc.name}`);
          this.e.zp('STA', zpAddr);
          this.e.imm('LDA', `>${targetFunc.name}`);
          this.e.zp('STA', zpAddr + 1);
          return;
        }
      }
      this.emitExprToA(node);
      this.e.zp('LDA', 0xfb);
      this.e.zp('STA', zpAddr);
      this.e.zp('LDA', 0xfc);
      this.e.zp('STA', zpAddr + 1);
    } else if (node.k === 'Ident') {
      const v = this.getVar(node.name);
      if (v) {
        if (v.isArr) {
          const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
          if (typeof addr === 'string') {
            this.e.imm('LDA', `<${addr}`);
            this.e.zp('STA', zpAddr);
            this.e.imm('LDA', `>${addr}`);
            this.e.zp('STA', zpAddr + 1);
          } else {
            this.e.imm('LDA', addr & 0xff);
            this.e.zp('STA', zpAddr);
            this.e.imm('LDA', (addr >> 8) & 0xff);
            this.e.zp('STA', zpAddr + 1);
          }
          return;
        }
        if (v.isZP) {
          this.e.zp('LDA', v.addr);
          this.e.zp('STA', zpAddr);
          if (this.is16(node)) {
            this.e.zp('LDA', v.addr + 1);
            this.e.zp('STA', zpAddr + 1);
          } else {
            this.e.imm('LDA', 0);
            this.e.zp('STA', zpAddr + 1);
          }
        } else {
          const addr = v.addr ?? v.bss_label ?? `_${v.name}`;
          this.e.abs('LDA', addr);
          this.e.zp('STA', zpAddr);
          if (this.is16(node)) {
            this.e.abs('LDA', typeof addr === 'string' ? `${addr}+1` : addr + 1);
            this.e.zp('STA', zpAddr + 1);
          } else {
            this.e.imm('LDA', 0);
            this.e.zp('STA', zpAddr + 1);
          }
        }
      } else {
        const targetFunc = (this.ast.funcs || []).find((f: ASTNode) => f.name === node.name);
        if (targetFunc) {
          this.e.imm('LDA', `<${targetFunc.name}`);
          this.e.zp('STA', zpAddr);
          this.e.imm('LDA', `>${targetFunc.name}`);
          this.e.zp('STA', zpAddr + 1);
        }
      }
    } else if (node.k === 'ArrayAccess') {
      this.emitArrayAddrToFdFe(node);
      this.e.imm('LDY', 0);
      this.e.iny('LDA', 0xfd);
      this.e.zp('STA', zpAddr);
      if (this.is16(node)) {
        this.e.imp('INY');
        this.e.iny('LDA', 0xfd);
        this.e.zp('STA', zpAddr + 1);
      } else {
        this.e.imm('LDA', 0);
        this.e.zp('STA', zpAddr + 1);
      }
    } else if (node.k === 'FieldAccess') {
      const fVar = this.emitFieldVar(node);
      if (fVar) {
        this.ldVarByte(fVar);
        this.e.zp('STA', zpAddr);
        if (this.is16(node)) {
          if (fVar.isZP) {
            this.e.zp('LDA', fVar.addr + 1);
          } else {
            const addr = fVar.addr ?? fVar.bss_label ?? 0;
            this.e.abs('LDA', typeof addr === 'string' ? `${addr}+1` : addr + 1);
          }
          this.e.zp('STA', zpAddr + 1);
        } else {
          this.e.imm('LDA', 0);
          this.e.zp('STA', zpAddr + 1);
        }
      }
    } else if (node.k === 'UnaryOp' && node.op === '*') {
      this.emitWordToFdFe(node.operand);
      this.e.imm('LDY', 0);
      this.e.iny('LDA', 0xfd);
      this.e.zp('STA', zpAddr);
      if (this.is16(node)) {
        this.e.imp('INY');
        this.e.iny('LDA', 0xfd);
        this.e.zp('STA', zpAddr + 1);
      } else {
        this.e.imm('LDA', 0);
        this.e.zp('STA', zpAddr + 1);
      }
    } else {
      this.emitExprToA(node);
      this.e.zp('STA', zpAddr);
      if (this.is16(node)) {
        this.e.zp('LDA', 0xfc);
        this.e.zp('STA', zpAddr + 1);
      } else {
        this.e.imm('LDA', 0);
        this.e.zp('STA', zpAddr + 1);
      }
    }
  }

  private emitMethodCall(node: ASTNode): void {
    const builtInMap: Record<string, string> = {
      enable: 'sprite_enable',
      pos: 'sprite_pos',
      color: 'sprite_color',
      expand: 'sprite_stretch',
      play_note: 'sid_freq',
      set_adsr: 'sid_setup',
    };
    if (node.method in builtInMap) {
      this.emitCall({
        k: 'Call',
        name: builtInMap[node.method],
        args: [node.obj, ...(node.args || [])],
        line: node.line || 0,
      });
    }
  }

  private emitArrayAddrToFdFe(node: ASTNode): void {
    const v = this.getVar(node.name);
    if (!v) return;
    const idxs: ASTNode[] = node.idxs ?? [node.idx];
    const elemSize = TYPE_SIZE[v.type] ?? 1;

    if (idxs.length === 1) {
      const idx = idxs[0];
      if (idx.k === 'Literal') {
        const offset = idx.value * elemSize;
        this.e.imm('LDA', offset & 0xff);
        this.e.zp('STA', 0xfb);
        this.e.imm('LDA', (offset >> 8) & 0xff);
        this.e.zp('STA', 0xfc);
      } else {
        this.emitExprToA(idx);
        if (elemSize === 1) {
          this.e.zp('STA', 0xfb);
          this.e.imm('LDA', 0);
          this.e.zp('STA', 0xfc);
        } else if (elemSize === 2) {
          this.e.acc('ASL');
          this.e.zp('STA', 0xfb);
          this.e.imm('LDA', 0);
          this.e.acc('ROL');
          this.e.zp('STA', 0xfc);
        } else {
          this.e.zp('STA', 0xfc, 'tmp');
          this.e.imm('LDA', elemSize);
          this.e.jsr('_mul_byte');
          this.e.zp('STA', 0xfb);
          this.e.imm('LDA', 0);
          this.e.zp('STA', 0xfc);
        }
      }
    } else {
      const dims: number[] = v.arrDims || [];
      this.emitExprToA(idxs[0]);
      this.e.zp('STA', 0xfb);
      for (let dIdx = 1; dIdx < idxs.length; dIdx++) {
        const dimSize = dIdx < dims.length ? dims[dIdx] : 1;
        this.e.zp('LDA', 0xfb);
        this.e.zp('STA', 0xfc);
        this.e.imm('LDA', dimSize);
        this.e.jsr('_mul_byte');
        this.e.zp('STA', 0xfb);

        this.emitExprToA(idxs[dIdx]);
        this.e.zp('STA', 0xfc);
        this.e.zp('LDA', 0xfb);
        this.e.imp('CLC');
        this.e.zp('ADC', 0xfc);
        this.e.zp('STA', 0xfb);
      }
      if (elemSize > 1) {
        this.e.zp('LDA', 0xfb);
        this.e.zp('STA', 0xfc);
        this.e.imm('LDA', elemSize);
        this.e.jsr('_mul_byte');
        this.e.zp('STA', 0xfb);
      }
      this.e.imm('LDA', 0);
      this.e.zp('STA', 0xfc);
    }

    this.e.imp('CLC');
    const baseAddr = v.addr ?? v.bss_label ?? `_${v.name}`;
    if (typeof baseAddr === 'string') {
      this.e.zp('LDA', 0xfb);
      this.e.imm('ADC', `<${baseAddr}`);
      this.e.zp('STA', 0xfd);
      this.e.zp('LDA', 0xfc);
      this.e.imm('ADC', `>${baseAddr}`);
      this.e.zp('STA', 0xfe);
    } else {
      this.e.zp('LDA', 0xfb);
      this.e.imm('ADC', baseAddr & 0xff);
      this.e.zp('STA', 0xfd);
      this.e.zp('LDA', 0xfc);
      this.e.imm('ADC', (baseAddr >> 8) & 0xff);
      this.e.zp('STA', 0xfe);
    }
  }

  private getStructInfo(typeName: string): ASTNode | null {
    return (this.ast.structs || []).find((s: ASTNode) => s.name === typeName) || null;
  }

  private resolveFieldAndVar(node: ASTNode): [any, number, string] {
    if (node.k === 'Ident') {
      const v = this.getVar(node.name);
      return [v, 0, v ? v.type : 'unknown'];
    }
    if (node.k === 'FieldAccess') {
      const [v, parentOffset, parentType] = this.resolveFieldAndVar(node.obj);
      if (!v) return [null, 0, 'unknown'];
      const structInfo = this.getStructInfo(parentType);
      if (!structInfo) return [null, 0, 'unknown'];
      let fieldOffset = 0;
      let fieldType = 'unknown';
      let currentOffset = 0;
      for (const f of structInfo.fields || []) {
        if (f.name === node.field) {
          fieldOffset = currentOffset;
          fieldType = f.type;
          break;
        }
        let inc = TYPE_SIZE[f.type] ?? 1;
        const subStruct = this.getStructInfo(f.type);
        if (subStruct) {
          inc = (subStruct.fields || []).reduce(
            (acc: number, sf: any) => acc + (TYPE_SIZE[sf.type] ?? 1),
            0
          );
        }
        currentOffset += inc;
      }
      return [v, parentOffset + fieldOffset, fieldType];
    }
    return [null, 0, 'unknown'];
  }

  private emitFieldVar(node: ASTNode): any {
    const [v, offset, fType] = this.resolveFieldAndVar(node);
    if (!v) return null;
    const baseAddr = v.addr ?? v.bss_label ?? `_${v.name}`;
    const newAddr =
      typeof baseAddr === 'string'
        ? offset > 0
          ? `${baseAddr}+${offset}`
          : baseAddr
        : baseAddr + offset;
    return {
      name: `${v.name}_field`,
      type: fType,
      isZP: v.isZP,
      addr: newAddr,
    };
  }
}
