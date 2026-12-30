import { TT, Token, ASTNode, N, CompilerErrorItem } from './types';

export class ParseError extends Error {
  line: number;
  col: number;
  constructor(message: string, line = 0, col = 0) {
    super(message);
    this.line = line;
    this.col = col;
  }
}

export class Parser {
  tokens: Token[];
  pos = 0;
  errors: CompilerErrorItem[] = [];
  nodeCount = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  peek(off = 0): Token {
    const i = this.pos + off;
    return i < this.tokens.length ? this.tokens[i] : this.tokens[this.tokens.length - 1];
  }

  cur(): Token {
    return this.peek(0);
  }

  isEof(): boolean {
    return this.cur().type === TT.EOF;
  }

  check(type_: string, val: any = null): boolean {
    const t = this.cur();
    return t.type === type_ && (val === null || t.value === val);
  }

  checkKw(kw: string): boolean {
    return this.check(TT.KEYWORD, kw);
  }

  advance(): Token {
    const t = this.cur();
    if (!this.isEof()) this.pos += 1;
    return t;
  }

  expect(type_: string, val: any = null): Token {
    if (!this.check(type_, val)) {
      const t = this.cur();
      const expected = val ?? type_;
      throw new ParseError(`Expected ${expected}, found ${t.value || t.type}`, t.line, t.col);
    }
    return this.advance();
  }

  expectKw(kw: string): Token {
    return this.expect(TT.KEYWORD, kw);
  }

  tryEat(type_: string, val: any = null): boolean {
    if (this.check(type_, val)) {
      this.advance();
      return true;
    }
    return false;
  }

  private mk(n: ASTNode): ASTNode {
    this.nodeCount += 1;
    return n;
  }

  private err(msg: string, tok?: Token): void {
    const t = tok ?? this.cur();
    this.errors.push({ msg, line: t.line || 0, col: t.col || 0, phase: 'parser' });
  }

  private sync(): void {
    while (!this.isEof()) {
      const t = this.cur();
      if (t.type === TT.NEWLINE || t.type === TT.DEDENT) return;
      if (t.type === TT.KEYWORD && ['if', 'elif', 'else', 'while', 'def', 'for'].includes(t.value)) {
        return;
      }
      this.advance();
    }
  }

  parse(): ASTNode {
    const globals_: ASTNode[] = [];
    const funcs: ASTNode[] = [];
    const structs: ASTNode[] = [];

    while (!this.isEof()) {
      while (this.tryEat(TT.NEWLINE)) { /* skip */ }
      if (this.isEof()) break;
      try {
        if (this.checkKw('struct')) {
          structs.push(this.parseStructDecl());
        } else if (this.checkKw('def')) {
          funcs.push(this.parseFuncDecl());
        } else if (this.check(TT.IDENT) && this.peek(1).type === TT.COLON) {
          globals_.push(this.parseVarDecl());
        } else {
          this.err('Global declaration expected (def, struct, or var:type)');
          this.advance();
        }
      } catch (e: any) {
        this.errors.push({
          msg: e.message || String(e),
          line: e.line || 0,
          col: e.col || 0,
          phase: 'parser',
        });
        this.sync();
      }
    }

    const program = N.Program(globals_, funcs);
    program.structs = structs;
    return program;
  }

  parseStructDecl(): ASTNode {
    const line = this.cur().line;
    this.expectKw('struct');
    const name = this.expect(TT.IDENT).value;
    this.expect(TT.COLON);

    const fields: Array<{ name: string; type: string }> = [];
    this.expect(TT.NEWLINE);
    this.expect(TT.INDENT);
    while (!this.check(TT.DEDENT) && !this.isEof()) {
      while (this.tryEat(TT.NEWLINE)) { /* skip */ }
      if (this.check(TT.DEDENT)) break;
      const fName = this.expect(TT.IDENT).value;
      this.expect(TT.COLON);
      const fType = this.advance().value;
      fields.push({ name: fName, type: fType });
      this.tryEat(TT.COLON);
      while (this.tryEat(TT.NEWLINE)) { /* skip */ }
    }
    this.expect(TT.DEDENT);
    return { k: 'StructDecl', name, fields, line };
  }

  parseSuite(): ASTNode[] {
    if (this.check(TT.NEWLINE) || this.check(TT.INDENT)) {
      while (this.tryEat(TT.NEWLINE)) { /* skip */ }
      return this.parseBlock();
    }
    const s = this.parseStmt();
    return s ? [s] : [];
  }

  parseBlock(): ASTNode[] {
    this.expect(TT.INDENT);
    const stmts: ASTNode[] = [];
    while (!this.isEof() && !this.check(TT.DEDENT)) {
      while (this.tryEat(TT.NEWLINE)) { /* skip */ }
      if (this.check(TT.DEDENT)) break;
      const s = this.parseStmt();
      if (s) stmts.push(s);
      while (this.tryEat(TT.NEWLINE)) { /* skip */ }
    }
    this.expect(TT.DEDENT);
    return stmts;
  }

  parseStmt(): ASTNode | null {
    const t = this.cur();
    if (this.checkKw('if')) return this.parseIf();
    if (this.checkKw('while')) return this.parseWhile();
    if (this.checkKw('for')) return this.parseFor();
    if (this.checkKw('return')) {
      const l = t.line;
      this.advance();
      let val: ASTNode | null = null;
      if (!this.check(TT.NEWLINE) && !this.check(TT.DEDENT)) {
        val = this.parseExpr();
      }
      return this.mk(N.Return(val, l));
    }
    if (this.checkKw('pass')) {
      this.advance();
      return null;
    }
    if (this.checkKw('break')) {
      this.advance();
      return this.mk(N.Break(t.line));
    }
    if (this.checkKw('continue')) {
      this.advance();
      return this.mk(N.Continue(t.line));
    }
    if (this.check(TT.IDENT) && this.peek(1).type === TT.COLON) {
      return this.parseVarDecl();
    }
    const e = this.parseExpr();
    if (this.check(TT.COMMA)) {
      const targets: ASTNode[] = [e];
      while (this.tryEat(TT.COMMA)) {
        targets.push(this.parseExpr());
      }
      this.expect(TT.ASSIGN);
      const val = this.parseExpr();
      return this.mk(N.TupleAssign(targets, val, t.line));
    }
    if (this.tryEat(TT.ASSIGN)) {
      const val = this.parseExpr();
      return this.mk(N.Assign(e, val, t.line));
    }
    return this.mk(N.ExprStmt(e, t.line));
  }

  parseFuncDecl(): ASTNode {
    const line = this.cur().line;
    this.expectKw('def');
    const name = this.expect(TT.IDENT).value;
    this.expect(TT.LPAREN);
    const params: any[] = [];
    if (!this.check(TT.RPAREN)) {
      while (true) {
        const pName = this.expect(TT.IDENT).value;
        this.expect(TT.COLON);
        const pType = this.advance().value;
        params.push({ name: pName, type: pType, isArr: false });
        if (!this.tryEat(TT.COMMA)) break;
      }
    }
    this.expect(TT.RPAREN);
    let ret = 'void';
    if (this.tryEat(TT.ARROW)) {
      ret = this.advance().value;
    }
    this.expect(TT.COLON);
    const body = this.parseSuite();
    return this.mk(N.FuncDecl(name, params, ret, N.Block(body), line));
  }

  parseVarDecl(): ASTNode {
    const line = this.cur().line;
    const name = this.expect(TT.IDENT).value;
    this.expect(TT.COLON);

    let isPtr = false;
    if (this.check(TT.OP) && (this.cur().value === '^' || this.cur().value === '*')) {
      this.advance();
      isPtr = true;
    }

    let type_ = this.advance().value;
    if (isPtr) type_ = 'ptr';

    let isArr = false;
    const arrDims: number[] = [];
    if (this.check(TT.LBRACK)) {
      isArr = true;
      while (this.tryEat(TT.LBRACK)) {
        if (!this.check(TT.RBRACK)) {
          while (true) {
            const dimVal = this.expect(TT.INT_LIT).value;
            arrDims.push(dimVal);
            if (!this.tryEat(TT.COMMA)) break;
          }
        }
        this.expect(TT.RBRACK);
      }
    }

    let init: ASTNode | null = null;
    let arrInit: number[] | null = null;
    if (this.tryEat(TT.ASSIGN)) {
      if (isArr && this.tryEat(TT.LBRACK)) {
        arrInit = [];
        while (!this.check(TT.RBRACK) && !this.isEof()) {
          while (this.tryEat(TT.NEWLINE)) { /* allow multiline arrays */ }
          if (this.check(TT.RBRACK)) break;
          let sign = 1;
          if (this.check(TT.OP) && this.cur().value === '-') {
            this.advance();
            sign = -1;
          }
          const tok = this.cur();
          if (tok.type === TT.INT_LIT || tok.type === TT.HEX_LIT || tok.type === TT.BIN_LIT) {
            this.advance();
            arrInit.push(sign * Number(tok.value));
          } else if (tok.type === TT.KEYWORD && (tok.value === 'True' || tok.value === 'False')) {
            this.advance();
            arrInit.push(tok.value === 'True' ? 1 : 0);
          } else {
            throw new ParseError(`Expected numeric literal in array initializer, found ${tok.value || tok.type}`, tok.line, tok.col);
          }
          while (this.tryEat(TT.NEWLINE)) { /* skip */ }
          if (!this.tryEat(TT.COMMA)) break;
          while (this.tryEat(TT.NEWLINE)) { /* skip */ }
        }
        this.expect(TT.RBRACK);
        if (arrDims.length === 0) {
          arrDims.push(arrInit.length);
        }
      } else {
        init = this.parseExpr();
      }
    }

    const totalSize = arrDims.length ? arrDims.reduce((a, b) => a * b, 1) : 0;
    return this.mk({
      k: 'VarDecl',
      type: type_,
      name,
      init,
      isArr,
      arrSize: arrDims.length ? N.Literal('int', totalSize) : null,
      arrDims,
      arrInit,
      line,
    });
  }

  parseIf(): ASTNode {
    const line = this.cur().line;
    this.expectKw('if');
    const cond = this.parseExpr();
    this.expect(TT.COLON);
    const thenB = this.parseSuite();
    let elseB: ASTNode[] | null = null;
    if (this.checkKw('elif')) {
      elseB = [this.parseIf()];
    } else if (this.checkKw('else')) {
      this.expectKw('else');
      this.expect(TT.COLON);
      elseB = this.parseSuite();
    }
    return this.mk(N.If(cond, N.Block(thenB), elseB ? N.Block(elseB) : null, line));
  }

  parseWhile(): ASTNode {
    const line = this.cur().line;
    this.expectKw('while');
    const cond = this.parseExpr();
    this.expect(TT.COLON);
    const body = this.parseSuite();
    return this.mk(N.While(cond, N.Block(body), line));
  }

  parseFor(): ASTNode {
    const line = this.cur().line;
    this.expectKw('for');
    const id_ = this.expect(TT.IDENT).value;
    this.expectKw('in');
    if (this.check(TT.BUILTIN, 'range')) {
      this.advance();
    } else {
      this.expect(TT.IDENT, 'range');
    }
    this.expect(TT.LPAREN);
    const start = this.parseExpr();
    this.expect(TT.COMMA);
    const end = this.parseExpr();
    this.expect(TT.RPAREN);
    this.expect(TT.COLON);
    const body = this.parseSuite();
    const init = N.Assign(N.Ident(id_, line), start, line);
    const cond = N.BinaryOp('<', N.Ident(id_, line), end);
    const incr = N.Assign(
      N.Ident(id_, line),
      N.BinaryOp('+', N.Ident(id_, line), N.Literal('int', 1, '1')),
      line
    );
    return this.mk(N.For(init, cond, incr, N.Block(body), line));
  }

  parseExpr(): ASTNode {
    return this.parseLogical();
  }

  parseLogical(): ASTNode {
    let e = this.parseCmp();
    while (this.check(TT.AND) || this.check(TT.OR)) {
      const op = this.advance().value;
      const r = this.parseCmp();
      e = this.mk(N.BinaryOp(op, e, r));
    }
    return e;
  }

  parseCmp(): ASTNode {
    let e = this.parseBitwise();
    while (this.check(TT.CMP)) {
      const op = this.advance().value;
      const r = this.parseBitwise();
      e = this.mk(N.BinaryOp(op, e, r));
    }
    return e;
  }

  parseBitwise(): ASTNode {
    let e = this.parseShift();
    while (this.check(TT.OP) && ['&', '|', '^'].includes(this.cur().value)) {
      const op = this.advance().value;
      const r = this.parseShift();
      e = this.mk(N.BinaryOp(op, e, r));
    }
    return e;
  }

  parseShift(): ASTNode {
    let e = this.parseAdditive();
    while (this.check(TT.OP) && ['<<', '>>'].includes(this.cur().value)) {
      const op = this.advance().value;
      const r = this.parseAdditive();
      e = this.mk(N.BinaryOp(op, e, r));
    }
    return e;
  }

  parseAdditive(): ASTNode {
    let e = this.parseMultiplicative();
    while (this.check(TT.OP) && ['+', '-'].includes(this.cur().value)) {
      const op = this.advance().value;
      const r = this.parseMultiplicative();
      e = this.mk(N.BinaryOp(op, e, r));
    }
    return e;
  }

  parseMultiplicative(): ASTNode {
    let e = this.parseUnary();
    while (this.check(TT.OP) && ['*', '/', '%'].includes(this.cur().value)) {
      const op = this.advance().value;
      const r = this.parseUnary();
      e = this.mk(N.BinaryOp(op, e, r));
    }
    return e;
  }

  parseUnary(): ASTNode {
    if (
      this.check(TT.NOT) ||
      (this.check(TT.OP) && ['-', '*', '&'].includes(this.cur().value))
    ) {
      const op = this.advance().value;
      const r = this.parseUnary();
      return this.mk(N.UnaryOp(op, r));
    }
    return this.parsePrimary();
  }

  parsePrimary(): ASTNode {
    const t = this.cur();
    if (this.tryEat(TT.LPAREN)) {
      const e = this.parseExpr();
      this.expect(TT.RPAREN);
      return e;
    }
    if (this.check(TT.INT_LIT)) {
      return this.mk(N.Literal('int', this.advance().value, String(t.value)));
    }
    if (this.check(TT.HEX_LIT)) {
      return this.mk(N.Literal('int', this.advance().value, t.raw));
    }
    if (this.check(TT.FLOAT_LIT)) {
      return this.mk(N.Literal('float', this.advance().value, String(t.value)));
    }
    if (this.check(TT.STR_LIT)) {
      return this.mk(N.Literal('str', this.advance().value, '"' + t.value + '"'));
    }
    if (this.checkKw('True')) {
      this.advance();
      return this.mk(N.Literal('bool', 1, 'True'));
    }
    if (this.checkKw('False')) {
      this.advance();
      return this.mk(N.Literal('bool', 0, 'False'));
    }
    if (this.check(TT.IDENT)) {
      const name = this.advance().value;
      let node: ASTNode;
      if (this.tryEat(TT.LPAREN)) {
        const args: ASTNode[] = [];
        if (!this.check(TT.RPAREN)) {
          while (true) {
            args.push(this.parseExpr());
            if (!this.tryEat(TT.COMMA)) break;
          }
        }
        this.expect(TT.RPAREN);
        node = this.mk(N.Call(name, args, t.line));
      } else if (this.check(TT.LBRACK)) {
        const idxs: ASTNode[] = [];
        while (this.tryEat(TT.LBRACK)) {
          while (true) {
            idxs.push(this.parseExpr());
            if (!this.tryEat(TT.COMMA)) break;
          }
          this.expect(TT.RBRACK);
        }
        const idx = idxs.length === 1 ? idxs[0] : idxs;
        node = this.mk({
          k: 'ArrayAccess',
          name,
          idx,
          idxs,
          line: t.line,
        });
      } else {
        node = this.mk(N.Ident(name, t.line));
      }

      while (this.tryEat(TT.DOT)) {
        const fieldName = this.expect(TT.IDENT).value;
        if (this.tryEat(TT.LPAREN)) {
          const args: ASTNode[] = [];
          if (!this.check(TT.RPAREN)) {
            while (true) {
              args.push(this.parseExpr());
              if (!this.tryEat(TT.COMMA)) break;
            }
          }
          this.expect(TT.RPAREN);
          node = this.mk({
            k: 'MethodCall',
            obj: node,
            method: fieldName,
            args,
            line: t.line,
          });
        } else {
          node = this.mk({
            k: 'FieldAccess',
            obj: node,
            field: fieldName,
            line: t.line,
          });
        }
      }
      return node;
    }
    if (this.check(TT.TYPE)) {
      const type_ = this.advance().value;
      if (this.tryEat(TT.LPAREN)) {
        const expr = this.parseExpr();
        this.expect(TT.RPAREN);
        return this.mk(N.Cast(type_, expr, t.line));
      }
      return this.mk(N.Ident(type_, t.line));
    }
    if (this.check(TT.BUILTIN)) {
      const name = this.advance().value;
      this.expect(TT.LPAREN);
      const args: ASTNode[] = [];
      if (!this.check(TT.RPAREN)) {
        while (true) {
          args.push(this.parseExpr());
          if (!this.tryEat(TT.COMMA)) break;
        }
      }
      this.expect(TT.RPAREN);
      return this.mk(N.Call(name, args, t.line));
    }
    throw new ParseError(`Invalid expression: ${t.value || t.type}`, t.line, t.col);
  }
}
