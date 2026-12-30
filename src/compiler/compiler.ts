import { Lexer } from './lexer';
import { Parser, ParseError } from './parser';
import { optimizeAst } from './optimizer';
import { BASICGenerator } from './basicGen';
import { PRGBuilder } from './prgBuilder';
import { ASTNode, CompileOptions, CompilerErrorItem, TYPE_SIZE } from './types';

export class CompileResult {
  tokens: any[] = [];
  lexErrors: CompilerErrorItem[] = [];
  ast: ASTNode | null = null;
  parseErrors: CompilerErrorItem[] = [];
  sem: any = null;
  planner: any = null;
  builder: PRGBuilder | null = null;
  usesFloat = false;
  basicCode = '';
  success = false;
}

export function analyzeAst(ast: ASTNode | null) {
  let usesFloat = false;
  const localVars = 0;
  let globalVars = 0;
  let callCount = 0;
  let funcCount = 0;
  let maxDepth = 0;
  let depth = 0;

  function walk(node: any): void {
    if (!node || typeof node !== 'object') return;
    maxDepth = Math.max(maxDepth, depth);
    const k = node.k || '';
    if (k === 'Program') {
      for (const g of node.globals || []) walk(g);
      for (const f of node.funcs || []) walk(f);
    } else if (k === 'VarDecl') {
      globalVars += 1;
      const initNode = node.init;
      if (node.type === 'float' || (initNode && typeof initNode === 'object' && initNode.kind === 'float')) {
        usesFloat = true;
      }
      if (initNode) walk(initNode);
    } else if (k === 'FuncDecl') {
      funcCount += 1;
      if (node.ret === 'float') usesFloat = true;
      walk(node.body);
    } else if (k === 'Block' || k === 'then' || k === 'else') {
      for (const s of node.stmts || []) walk(s);
    } else if (k === 'TupleAssign') {
      for (const tgt of node.targets || []) walk(tgt);
      if (node.value) walk(node.value);
    } else if (['Assign', 'BinaryOp', 'UnaryOp', 'PostfixOp', 'Cast'].includes(k)) {
      for (const child of ['target', 'value', 'left', 'right', 'operand', 'expr']) {
        if (child in node) walk(node[child]);
      }
    } else if (k === 'Call') {
      callCount += 1;
      if (
        ['sin', 'cos', 'tan', 'sqr', 'log', 'exp', 'floor', 'rnd', 'fadd', 'fsub', 'fmul', 'fdiv', 'fpow', 'float_to_str'].includes(
          node.name
        )
      ) {
        usesFloat = true;
      }
      for (const a of node.args || []) walk(a);
    } else if (k === 'Literal') {
      if (node.kind === 'float') usesFloat = true;
    } else if (['If', 'While', 'DoWhile', 'For'].includes(k)) {
      for (const child of ['cond', 'then', 'else', 'body', 'init', 'incr']) {
        if (child in node) {
          depth += 1;
          walk(node[child]);
          depth -= 1;
        }
      }
    } else if (['Return', 'Break', 'Continue', 'ExprStmt'].includes(k)) {
      for (const child of ['value', 'expr']) {
        if (child in node) walk(node[child]);
      }
    }
  }

  walk(ast);
  return {
    usesFloat,
    globalVars,
    localVars: Math.max(0, localVars - globalVars),
    callCount,
    funcCount,
    maxDepth,
  };
}

export function compileSource(src: string): CompileResult {
  const result = new CompileResult();

  const lexer = new Lexer(src);
  const { tokens, errors: lexErrors } = lexer.tokenize();
  result.tokens = tokens;
  result.lexErrors = lexErrors;
  if (lexErrors.length > 0) return result;

  try {
    const parser = new Parser(tokens);
    let ast = parser.parse();
    result.ast = ast;
    result.parseErrors = parser.errors;
    if (parser.errors.length > 0) return result;

    try {
      ast = optimizeAst(ast) || ast;
      result.ast = ast;
    } catch {
      // non-fatal
    }

    try {
      const qk = analyzeAst(ast);
      result.usesFloat = qk.usesFloat;
    } catch {
      result.usesFloat = false;
    }

    try {
      const basicGen = new BASICGenerator(ast);
      result.basicCode = basicGen.generate();
    } catch {
      result.basicCode = '';
    }

    result.success = true;
  } catch (e: any) {
    if (e instanceof ParseError) {
      result.parseErrors.push({ msg: e.message, line: e.line || 0, col: e.col || 0, phase: 'parser' });
    } else {
      result.parseErrors.push({ msg: e?.message || String(e), line: 0, col: 0, phase: 'parser' });
    }
  }
  return result;
}

function analyzeVariableFrequencies(ast: ASTNode): Record<string, number> {
  const freqs: Record<string, number> = {};
  function walk(node: any): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node.k === 'Ident') {
      freqs[node.name] = (freqs[node.name] || 0) + 1;
    } else if (node.k === 'ArrayAccess') {
      freqs[node.name] = (freqs[node.name] || 0) + 1;
      walk(node.idx);
    } else {
      for (const v of Object.values(node)) {
        if (v && typeof v === 'object') walk(v);
      }
    }
  }
  walk(ast);
  return freqs;
}

function buildReachability(ast: ASTNode): Record<string, Set<string>> {
  const directCalls: Record<string, Set<string>> = {};
  function collectCalls(node: any, callsSet: Set<string>): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) collectCalls(item, callsSet);
      return;
    }
    if (node.k === 'Call') callsSet.add(node.name);
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') collectCalls(v, callsSet);
    }
  }

  for (const f of ast.funcs || []) {
    const fCalls = new Set<string>();
    collectCalls(f.body, fCalls);
    directCalls[f.name] = fCalls;
  }

  const reachable: Record<string, Set<string>> = {};
  for (const f of ast.funcs || []) {
    const visited = new Set<string>();
    const queue = Array.from(directCalls[f.name] || []);
    while (queue.length) {
      const curr = queue.shift()!;
      if (!visited.has(curr)) {
        visited.add(curr);
        if (directCalls[curr]) {
          for (const next of directCalls[curr]) queue.push(next);
        }
      }
    }
    reachable[f.name] = visited;
  }
  return reachable;
}

export function compileToPrg(
  src: string,
  options: CompileOptions = {}
): { prg: Uint8Array | null; result: CompileResult } {
  const result = compileSource(src);
  if (!result.success || result.lexErrors.length || result.parseErrors.length || !result.ast) {
    return { prg: null, result };
  }

  const ast = result.ast;
  const qk = analyzeAst(ast);
  const usesFloat = qk.usesFloat;

  const symbols: Record<string, any> = {};
  const scope = {
    define: (name: string, info: any) => {
      symbols[name] = info;
    },
    lookup: (name: string) => symbols[name],
  };

  for (const g of ast.globals || []) {
    scope.define(g.name, { type: g.type, kind: 'var', isArr: Boolean(g.isArr), line: g.line || 0 });
  }
  for (const f of ast.funcs || []) {
    scope.define(f.name, { type: f.ret || 'void', kind: 'func', params: f.params || [], line: f.line || 0 });
  }

  const engineReservedZp = [
    ...(options.reserved_zp || []),
    ...(options.engine_manifest?.memory?.reserved_zp || []),
  ];

  class SimplePlanner {
    globals: any[] = [];
    funcLayouts: Record<string, any> = {};
    bssSize = 0;
    usesFloat = usesFloat;
    zpNext = 0x02;
    zpEnd = 0x8b;
    zpBlack = new Set<number>();
    frequencies = analyzeVariableFrequencies(ast);
    reachable = buildReachability(ast);
    allocatedZpByFunc: Record<string, Set<number>> = {};
    zpLocalsStart = 0x02;

    constructor() {
      this.initBlacklist();
    }

    private initBlacklist(): void {
      const blk = [0x00, 0x01];
      for (let i = 0x03; i < 0x07; i++) blk.push(i);
      blk.push(0x54);
      for (let i = 0x61; i < 0x8b; i++) blk.push(i);
      for (let i = 0x90; i < 0xfb; i++) blk.push(i);
      blk.push(0xfb, 0xfc, 0xfd, 0xfe, 0xff);
      if (this.usesFloat) {
        blk.push(0x12);
        for (let i = 0x22; i < 0x2b; i++) blk.push(i);
        blk.push(0x55, 0x56);
        for (let i = 0x57; i < 0x61; i++) blk.push(i);
        for (let i = 0x8b; i < 0x90; i++) blk.push(i);
      }
      for (const zpAddr of engineReservedZp) {
        if (typeof zpAddr === 'number' && zpAddr >= 0 && zpAddr <= 0xff) {
          blk.push(zpAddr & 0xff);
        }
      }
      this.zpBlack = new Set(blk);
    }

    private zpAlloc(n: number, fName: string | null = null): number | null {
      let start = fName === null ? this.zpNext : this.zpLocalsStart;
      const interferingZp = new Set<number>();
      if (fName !== null) {
        for (const addr of this.allocatedZpByFunc[fName] || []) {
          interferingZp.add(addr);
        }
        for (const [otherFunc, reachableSet] of Object.entries(this.reachable)) {
          if (otherFunc === fName) continue;
          if (this.reachable[fName]?.has(otherFunc) || reachableSet.has(fName)) {
            for (const addr of this.allocatedZpByFunc[otherFunc] || []) {
              interferingZp.add(addr);
            }
          }
        }
      }
      while (start + n <= this.zpEnd) {
        let ok = true;
        for (let i = 0; i < n; i++) {
          const addr = start + i;
          if (this.zpBlack.has(addr) || interferingZp.has(addr)) {
            start = addr + 1;
            ok = false;
            break;
          }
        }
        if (ok) {
          if (fName !== null) {
            if (!this.allocatedZpByFunc[fName]) this.allocatedZpByFunc[fName] = new Set();
            for (let i = 0; i < n; i++) this.allocatedZpByFunc[fName].add(start + i);
          } else {
            this.zpNext = start + n;
          }
          return start;
        }
      }
      return null;
    }

    plan(): this {
      const globalsToPlan: Array<[number, ASTNode, number, number]> = [];
      for (const g of ast.globals || []) {
        const t = g.type;
        const arrCnt = g.isArr ? g.arrSize?.value || 0 : 0;
        const base = TYPE_SIZE[t] ?? 1;
        const size = g.isArr ? base * Math.max(arrCnt, 1) : base;
        const freq = this.frequencies[g.name] || 0;
        globalsToPlan.push([freq, g, size, arrCnt]);
      }
      globalsToPlan.sort((a, b) => b[0] - a[0]);

      const globalsMap: Record<string, any> = {};
      for (const [, g, size, arrCnt] of globalsToPlan) {
        const t = g.type;
        let addr: number | null = null;
        let isZP = false;
        if (!g.isArr && t !== 'string' && t !== 'float') {
          addr = this.zpAlloc(size);
          if (addr !== null) isZP = true;
        }
        if (!isZP) this.bssSize += size;
        globalsMap[g.name] = {
          name: g.name,
          type: t,
          size,
          addr,
          isZP,
          isArr: Boolean(g.isArr),
          arrCount: g.isArr ? Math.max(arrCnt, 0) : 0,
          kind: 'global',
        };
      }
      for (const g of ast.globals || []) {
        this.globals.push(globalsMap[g.name]);
      }

      this.zpLocalsStart = this.zpNext;

      for (const f of ast.funcs || []) {
        const rawLocals: any[] = [];
        this.collectLocals(f.body, rawLocals);
        const allToAlloc: any[] = [];

        for (const p of f.params || []) {
          const pSize = TYPE_SIZE[p.type] ?? 1;
          allToAlloc.push({
            name: p.name,
            type: p.type,
            size: pSize,
            kind: 'param',
            freq: this.frequencies[p.name] || 0,
          });
        }
        for (const v of rawLocals) {
          allToAlloc.push({
            ...v,
            freq: this.frequencies[v.name] || 0,
          });
        }
        allToAlloc.sort((a, b) => b.freq - a.freq);

        const allocatedLocals: any[] = [];
        for (const v of allToAlloc) {
          let addr: number | null = null;
          let isZP = false;
          if (!v.isArr && v.type !== 'float') {
            addr = this.zpAlloc(v.size, f.name);
            if (addr !== null) isZP = true;
          }
          allocatedLocals.push({
            name: v.name,
            type: v.type,
            size: v.size,
            kind: v.kind,
            isArr: Boolean(v.isArr),
            arrCount: v.arrCount || 0,
            addr,
            isZP,
          });
        }
        const frame = allocatedLocals
          .filter((v) => !v.isArr)
          .reduce((acc, v) => acc + v.size, 0);
        if (this.usesFloat) this.bssSize += frame;
        this.funcLayouts[f.name] = {
          locals: allocatedLocals,
          frameBytes: frame,
          ret: f.ret || 'void',
        };
      }
      return this;
    }

    private collectLocals(node: any, out: any[]): void {
      if (!node || typeof node !== 'object') return;
      if (node.k === 'VarDecl') {
        const base = TYPE_SIZE[node.type] ?? 1;
        const cnt = node.isArr ? node.arrSize?.value || 0 : 0;
        const sz = node.isArr ? base * Math.max(cnt, 1) : base;
        out.push({
          name: node.name,
          type: node.type,
          size: sz,
          kind: 'local',
          isArr: Boolean(node.isArr),
          arrCount: cnt,
          addr: null,
          isZP: false,
        });
        return;
      }
      if (node.k === 'Block') {
        for (const s of node.stmts || []) this.collectLocals(s, out);
      } else if (node.k === 'If') {
        this.collectLocals(node.then, out);
        this.collectLocals(node.else, out);
      } else if (node.k === 'While' || node.k === 'DoWhile') {
        this.collectLocals(node.body, out);
      } else if (node.k === 'For') {
        this.collectLocals(node.init, out);
        this.collectLocals(node.body, out);
      }
    }
  }

  const planner = new SimplePlanner().plan();
  const builder = new PRGBuilder(ast, planner, usesFloat, scope, options).build();
  result.planner = planner;
  result.builder = builder;

  if (builder.fixupErrs.length > 0) {
    result.success = false;
    return { prg: null, result };
  }

  return { prg: builder.toPrg(), result };
}
