import { ASTNode } from './types';

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export function optimizeAst(ast: ASTNode | null): ASTNode | null {
  if (!ast) return null;
  let res = foldConstants(ast);
  res = unrollLoops(res);
  res = eliminateDeadCode(res);
  return res;
}

export function foldConstants(node: ASTNode | null): ASTNode | null {
  if (!node) return null;

  if (node.k === 'Program') {
    for (const g of node.globals || []) foldConstants(g);
    for (const f of node.funcs || []) foldConstants(f);
  } else if (node.k === 'VarDecl') {
    if (node.init) node.init = foldConstants(node.init);
  } else if (node.k === 'FuncDecl') {
    node.body = foldConstants(node.body);
  } else if (node.k === 'Block') {
    const newStmts: ASTNode[] = [];
    for (const s of node.stmts || []) {
      const ns = foldConstants(s);
      if (ns) newStmts.push(ns);
    }
    node.stmts = newStmts;
  } else if (node.k === 'ExprStmt') {
    node.expr = foldConstants(node.expr);
  } else if (node.k === 'Assign' || node.k === 'TupleAssign') {
    node.value = foldConstants(node.value);
  } else if (node.k === 'If') {
    node.cond = foldConstants(node.cond);
    node.then = foldConstants(node.then);
    if (node.else) node.else = foldConstants(node.else);
  } else if (node.k === 'While') {
    node.cond = foldConstants(node.cond);
    node.body = foldConstants(node.body);
  } else if (node.k === 'For') {
    if (node.init) node.init = foldConstants(node.init);
    if (node.cond) node.cond = foldConstants(node.cond);
    if (node.incr) node.incr = foldConstants(node.incr);
    node.body = foldConstants(node.body);
  } else if (node.k === 'Return') {
    if (node.value) node.value = foldConstants(node.value);
  } else if (node.k === 'Call') {
    node.args = (node.args || []).map((a: ASTNode) => foldConstants(a));
  } else if (node.k === 'BinaryOp') {
    node.left = foldConstants(node.left);
    node.right = foldConstants(node.right);

    if (node.left?.k === 'Literal' && node.right?.k === 'Literal') {
      const lval = node.left.value;
      const rval = node.right.value;
      const op = node.op;
      if (typeof lval === 'number' && typeof rval === 'number') {
        let res: number | null = null;
        if (op === '+') res = lval + rval;
        else if (op === '-') res = lval - rval;
        else if (op === '*') res = lval * rval;
        else if (op === '/' || op === '//') res = rval !== 0 ? Math.floor(lval / rval) : 0;
        else if (op === '%') res = rval !== 0 ? lval % rval : 0;
        else if (op === '&') res = Math.trunc(lval) & Math.trunc(rval);
        else if (op === '|') res = Math.trunc(lval) | Math.trunc(rval);
        else if (op === '^') res = Math.trunc(lval) ^ Math.trunc(rval);
        else if (op === '<<') res = Math.trunc(lval) << Math.trunc(rval);
        else if (op === '>>') res = Math.trunc(lval) >> Math.trunc(rval);
        else if (op === '==') res = lval === rval ? 1 : 0;
        else if (op === '!=') res = lval !== rval ? 1 : 0;
        else if (op === '<') res = lval < rval ? 1 : 0;
        else if (op === '>') res = lval > rval ? 1 : 0;
        else if (op === '<=') res = lval <= rval ? 1 : 0;
        else if (op === '>=') res = lval >= rval ? 1 : 0;
        else if (op === 'and') res = lval && rval ? 1 : 0;
        else if (op === 'or') res = lval || rval ? 1 : 0;

        if (res !== null) {
          let kind = Number.isInteger(res) ? 'int' : 'float';
          if (['==', '!=', '<', '>', '<=', '>=', 'and', 'or'].includes(op)) {
            kind = 'bool';
          }
          return { k: 'Literal', value: res, kind, _type: node._type || kind, raw: String(res) };
        }
      }
    } else if (node.right?.k === 'Literal' && typeof node.right.value === 'number') {
      const rval = node.right.value;
      if ((node.op === '+' || node.op === '-') && rval === 0) return node.left;
      if (node.op === '*' && rval === 1) return node.left;
      if (node.op === '*' && rval === 0) {
        return { k: 'Literal', value: 0, kind: 'int', _type: node._type || 'int', raw: '0' };
      }
    } else if (node.left?.k === 'Literal' && typeof node.left.value === 'number') {
      const lval = node.left.value;
      if (node.op === '+' && lval === 0) return node.right;
      if (node.op === '*' && lval === 1) return node.right;
      if (node.op === '*' && lval === 0) {
        return { k: 'Literal', value: 0, kind: 'int', _type: node._type || 'int', raw: '0' };
      }
    }
  } else if (node.k === 'UnaryOp') {
    node.operand = foldConstants(node.operand);
    if (node.operand?.k === 'Literal') {
      const val = node.operand.value;
      const op = node.op;
      if (op === '-' && typeof val === 'number') {
        return { k: 'Literal', value: -val, kind: 'int', _type: node._type || 'int', raw: String(-val) };
      } else if (op === '!' || op === 'not') {
        return { k: 'Literal', value: val ? 0 : 1, kind: 'bool', _type: 'bool', raw: val ? '0' : '1' };
      }
    }
  }
  return node;
}

export function unrollLoops(node: ASTNode | null): ASTNode | null {
  if (!node) return null;
  const k = node.k;
  if (k === 'Program') {
    for (const g of node.globals || []) unrollLoops(g);
    node.funcs = (node.funcs || []).map((f: ASTNode) => unrollLoops(f)).filter(Boolean);
  } else if (k === 'FuncDecl') {
    node.body = unrollLoops(node.body);
  } else if (k === 'Block') {
    const newStmts: ASTNode[] = [];
    for (const s of node.stmts || []) {
      const ns = unrollLoops(s);
      if (ns) {
        if (ns.k === 'Block' && !ns.is_unrolled) {
          newStmts.push(...(ns.stmts || []));
        } else {
          newStmts.push(ns);
        }
      }
    }
    node.stmts = newStmts;
  } else if (k === 'VarDecl') {
    if (node.init) node.init = unrollLoops(node.init);
  } else if (k === 'Assign' || k === 'TupleAssign') {
    node.value = unrollLoops(node.value);
  } else if (k === 'While') {
    node.cond = unrollLoops(node.cond);
    node.body = unrollLoops(node.body);
  } else if (k === 'If') {
    node.cond = unrollLoops(node.cond);
    node.then = unrollLoops(node.then);
    if (node.else) node.else = unrollLoops(node.else);
  } else if (k === 'Return') {
    if (node.value) node.value = unrollLoops(node.value);
  } else if (k === 'Call') {
    node.args = (node.args || []).map((a: ASTNode) => unrollLoops(a));
  } else if (k === 'BinaryOp') {
    node.left = unrollLoops(node.left);
    node.right = unrollLoops(node.right);
  } else if (k === 'UnaryOp') {
    node.operand = unrollLoops(node.operand);
  } else if (k === 'For') {
    const { init, cond, incr, body } = node;
    if (
      init?.k === 'Assign' &&
      init.target?.k === 'Ident' &&
      init.value?.k === 'Literal' &&
      Number.isInteger(init.value.value) &&
      cond?.k === 'BinaryOp' &&
      cond.op === '<' &&
      cond.left?.k === 'Ident' &&
      cond.left.name === init.target.name &&
      cond.right?.k === 'Literal' &&
      Number.isInteger(cond.right.value)
    ) {
      const loopVar = init.target.name;
      const startVal = init.value.value;
      const endVal = cond.right.value;
      const isSimpleIncr =
        incr?.k === 'Assign' &&
        incr.target?.k === 'Ident' &&
        incr.target.name === loopVar &&
        incr.value?.k === 'BinaryOp' &&
        incr.value.op === '+' &&
        incr.value.left?.k === 'Ident' &&
        incr.value.left.name === loopVar &&
        incr.value.right?.k === 'Literal' &&
        incr.value.right.value === 1;

      if (isSimpleIncr && endVal - startVal <= 4 && endVal - startVal > 0) {
        const unrolledStmts: ASTNode[] = [];
        for (let val = startVal; val < endVal; val++) {
          unrolledStmts.push({
            k: 'Assign',
            target: { k: 'Ident', name: loopVar, line: node.line || 0 },
            value: { k: 'Literal', kind: 'int', value: val, raw: String(val) },
            line: node.line || 0,
          });
          const copiedBody = deepClone(body);
          if (copiedBody.k === 'Block') {
            unrolledStmts.push(...(copiedBody.stmts || []));
          } else {
            unrolledStmts.push(copiedBody);
          }
        }
        return { k: 'Block', stmts: unrolledStmts, is_unrolled: true };
      }
    }
  }
  return node;
}

export function eliminateDeadCode(ast: ASTNode | null): ASTNode | null {
  if (!ast) return null;
  const simplified = simplifyConditionals(ast);
  if (!simplified) return null;

  if (simplified.k === 'Program') {
    for (const f of simplified.funcs || []) {
      const decls = new Set<string>();
      const refs = new Set<string>();
      findLocalDeclsAndRefs(f.body, decls, refs);
      for (const p of f.params || []) refs.add(p.name);
      f.body = removeUnusedLocalDecls(f.body, refs);
    }
  }

  return eliminateUnusedGlobalsAndFuncs(simplified);
}

function simplifyConditionals(node: ASTNode | null): ASTNode | null {
  if (!node) return null;
  const k = node.k;
  if (k === 'Program') {
    for (const g of node.globals || []) simplifyConditionals(g);
    node.funcs = (node.funcs || []).map((f: ASTNode) => simplifyConditionals(f)).filter(Boolean);
  } else if (k === 'FuncDecl') {
    node.body = simplifyConditionals(node.body);
  } else if (k === 'Block') {
    const newStmts: ASTNode[] = [];
    for (const s of node.stmts || []) {
      const ns = simplifyConditionals(s);
      if (ns) {
        if (ns.k === 'Block') newStmts.push(...(ns.stmts || []));
        else newStmts.push(ns);
        if (ns.k === 'Return' || ns.k === 'Break' || ns.k === 'Continue') {
          break;
        }
      }
    }
    node.stmts = newStmts;
  } else if (k === 'VarDecl') {
    if (node.init) node.init = simplifyConditionals(node.init);
  } else if (k === 'Assign' || k === 'TupleAssign') {
    if (node.value) node.value = simplifyConditionals(node.value);
  } else if (k === 'While') {
    node.cond = simplifyConditionals(node.cond);
    node.body = simplifyConditionals(node.body);
  } else if (k === 'For') {
    if (node.init) node.init = simplifyConditionals(node.init);
    if (node.cond) node.cond = simplifyConditionals(node.cond);
    if (node.incr) node.incr = simplifyConditionals(node.incr);
    node.body = simplifyConditionals(node.body);
  } else if (k === 'Return') {
    if (node.value) node.value = simplifyConditionals(node.value);
  } else if (k === 'Call') {
    node.args = (node.args || []).map((a: ASTNode) => simplifyConditionals(a));
  } else if (k === 'BinaryOp') {
    node.left = simplifyConditionals(node.left);
    node.right = simplifyConditionals(node.right);
  } else if (k === 'UnaryOp') {
    node.operand = simplifyConditionals(node.operand);
  } else if (k === 'If') {
    node.cond = simplifyConditionals(node.cond);
    node.then = simplifyConditionals(node.then);
    if (node.else) node.else = simplifyConditionals(node.else);

    const cond = node.cond;
    if (cond?.k === 'Literal') {
      const val = cond.value;
      const isTruthy = val !== 0 && val !== '0' && val !== false && val !== null;
      if (isTruthy) return simplifyConditionals(node.then);
      if (node.else) return simplifyConditionals(node.else);
      return null;
    }
  }
  return node;
}

function findLocalDeclsAndRefs(node: any, decls: Set<string>, refs: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) findLocalDeclsAndRefs(item, decls, refs);
    return;
  }
  const k = node.k;
  if (k === 'VarDecl') {
    decls.add(node.name);
    if (node.init) findLocalDeclsAndRefs(node.init, decls, refs);
  } else if (k === 'Ident') {
    refs.add(node.name);
  } else if (k === 'ArrayAccess') {
    refs.add(node.name);
    findLocalDeclsAndRefs(node.idx, decls, refs);
  } else {
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') findLocalDeclsAndRefs(v, decls, refs);
    }
  }
}

function hasSideEffects(node: any): boolean {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some((item) => hasSideEffects(item));
  if (node.k === 'Call') return true;
  return Object.values(node).some((v) => v && typeof v === 'object' && hasSideEffects(v));
}

function removeUnusedLocalDecls(node: any, usedRefs: Set<string>): any {
  if (!node || typeof node !== 'object') return node;
  if (node.k === 'Block') {
    const newStmts: any[] = [];
    for (const s of node.stmts || []) {
      if (s.k === 'VarDecl' && !usedRefs.has(s.name)) {
        if (s.init && hasSideEffects(s.init)) {
          newStmts.push({ k: 'ExprStmt', expr: s.init, line: s.line || 0 });
        }
        continue;
      }
      const simplified = removeUnusedLocalDecls(s, usedRefs);
      if (simplified) newStmts.push(simplified);
    }
    node.stmts = newStmts;
  } else {
    for (const [kKey, v] of Object.entries(node)) {
      if (Array.isArray(v)) {
        node[kKey] = v.map((item) => removeUnusedLocalDecls(item, usedRefs)).filter(Boolean);
      } else if (v && typeof v === 'object') {
        node[kKey] = removeUnusedLocalDecls(v, usedRefs);
      }
    }
  }
  return node;
}

function collectUsedSymbols(node: any, usedVars: Set<string>, usedFuncs: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) collectUsedSymbols(item, usedVars, usedFuncs);
    return;
  }
  const k = node.k;
  if (k === 'Ident') {
    usedVars.add(node.name);
  } else if (k === 'Call') {
    usedFuncs.add(node.name);
    for (const arg of node.args || []) collectUsedSymbols(arg, usedVars, usedFuncs);
  } else if (k === 'ArrayAccess') {
    usedVars.add(node.name);
    collectUsedSymbols(node.idx, usedVars, usedFuncs);
  } else {
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') collectUsedSymbols(v, usedVars, usedFuncs);
    }
  }
}

function eliminateUnusedGlobalsAndFuncs(program: ASTNode): ASTNode {
  if (program.k !== 'Program') return program;

  const usedVars = new Set<string>();
  let usedFuncs = new Set<string>();

  for (const f of program.funcs || []) {
    collectUsedSymbols(f.body, usedVars, usedFuncs);
  }
  for (const g of program.globals || []) {
    if (g.init) collectUsedSymbols(g.init, usedVars, usedFuncs);
  }

  program.globals = (program.globals || []).filter((g: ASTNode) => usedVars.has(g.name));

  while (true) {
    const funcsToKeep: ASTNode[] = [];
    const currentUsedFuncs = new Set<string>();
    for (const f of program.funcs || []) {
      if (f.name === 'main' || usedFuncs.has(f.name) || usedVars.has(f.name)) {
        collectUsedSymbols(f.body, usedVars, currentUsedFuncs);
        funcsToKeep.push(f);
      }
    }
    if (funcsToKeep.length < (program.funcs || []).length) {
      program.funcs = funcsToKeep;
      usedFuncs = currentUsedFuncs;
    } else {
      break;
    }
  }

  return program;
}
