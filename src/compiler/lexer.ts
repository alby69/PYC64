import {
  TT,
  Token,
  C64PY_KEYWORDS,
  C64PY_TYPES,
  C64PY_BUILTINS,
  CompilerErrorItem,
} from './types';

function isDigit(c: string): boolean {
  return c >= '0' && c <= '9';
}

function isAlpha(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
}

function isAlnum(c: string): boolean {
  return isAlpha(c) || isDigit(c);
}

export class Lexer {
  src: string;
  pos = 0;
  line = 1;
  col = 1;
  tokens: Token[] = [];
  errors: CompilerErrorItem[] = [];
  indentStack: number[] = [0];
  atStartOfLine = true;
  bracketDepth = 0;

  constructor(src: string) {
    this.src = src.replace(/\r\n/g, '\n');
  }

  peek(off = 0): string {
    const i = this.pos + off;
    return i >= 0 && i < this.src.length ? this.src[i] : '';
  }

  eof(): boolean {
    return this.pos >= this.src.length;
  }

  advance(): string {
    const c = this.src[this.pos++];
    if (c === '\n') {
      this.line += 1;
      this.col = 1;
      this.atStartOfLine = true;
    } else {
      this.col += 1;
    }
    return c;
  }

  private tok(type: string, value: any, line?: number, col?: number): Token {
    return { type, value, line: line ?? this.line, col: col ?? this.col };
  }

  private err(msg: string, line?: number, col?: number): void {
    this.errors.push({
      msg,
      line: line ?? this.line,
      col: col ?? this.col,
      phase: 'lexer',
    });
  }

  tokenize(): { tokens: Token[]; errors: CompilerErrorItem[] } {
    while (!this.eof()) {
      const line = this.line;
      const col = this.col;

      if (this.atStartOfLine) {
        this.atStartOfLine = false;
        let indent = 0;
        while (!this.eof() && (this.peek() === ' ' || this.peek() === '\t')) {
          const c = this.advance();
          indent += c === '\t' ? 4 : 1;
        }
        if (this.eof()) break;
        if (this.peek() === '\n') {
          this.advance();
          this.atStartOfLine = true;
          continue;
        }
        if (this.peek() === '#') {
          while (!this.eof() && this.peek() !== '\n') {
            this.advance();
          }
          if (this.peek() === '\n') {
            this.advance();
            this.atStartOfLine = true;
          }
          continue;
        }

        if (this.bracketDepth === 0) {
          const curIndent = this.indentStack[this.indentStack.length - 1];
          if (indent > curIndent) {
            this.indentStack.push(indent);
            this.tokens.push(this.tok(TT.INDENT, null, line, col));
          } else {
            while (indent < this.indentStack[this.indentStack.length - 1]) {
              this.indentStack.pop();
              this.tokens.push(this.tok(TT.DEDENT, null, line, col));
            }
          }
        }
      }

      while (!this.eof() && (this.peek() === ' ' || this.peek() === '\t')) {
        this.advance();
      }
      if (this.eof()) break;

      if (this.peek() === '\n') {
        if (this.bracketDepth === 0) {
          this.tokens.push(this.tok(TT.NEWLINE, '\n', this.line, this.col));
        }
        this.advance();
        continue;
      }

      if (this.peek() === '#') {
        while (!this.eof() && this.peek() !== '\n') {
          this.advance();
        }
        continue;
      }

      const c = this.peek();

      // Hex literal: $xxxx or 0x...
      if (c === '$' || (c === '0' && (this.peek(1) === 'x' || this.peek(1) === 'X'))) {
        const start = this.pos;
        if (this.peek() === '$') {
          this.advance();
        } else {
          this.advance();
          this.advance();
        }
        while (this.peek() && '0123456789ABCDEFabcdef'.includes(this.peek())) {
          this.advance();
        }
        const raw = this.src.slice(start, this.pos);
        const clean = raw.replace(/^\$|^0[xX]/, '');
        const val = clean ? parseInt(clean, 16) : 0;
        const t = this.tok(TT.HEX_LIT, val, line, col);
        t.raw = raw;
        this.tokens.push(t);
        continue;
      }

      // Number: int or float
      if (c && isDigit(c)) {
        let num = '';
        while (this.peek() && isDigit(this.peek())) {
          num += this.advance();
        }
        if (this.peek() === '.') {
          num += this.advance();
          while (this.peek() && isDigit(this.peek())) {
            num += this.advance();
          }
          if (this.peek() === 'e' || this.peek() === 'E') {
            num += this.advance();
            if (this.peek() === '+' || this.peek() === '-') {
              num += this.advance();
            }
            while (this.peek() && isDigit(this.peek())) {
              num += this.advance();
            }
          }
          this.tokens.push(this.tok(TT.FLOAT_LIT, parseFloat(num), line, col));
          continue;
        }
        this.tokens.push(this.tok(TT.INT_LIT, parseInt(num, 10), line, col));
        continue;
      }

      // String literal
      if (c === '"' || c === "'") {
        const quote = c;
        this.advance();
        let s = '';
        while (!this.eof() && this.peek() !== quote) {
          if (this.peek() === '\\') {
            this.advance();
            if (!this.eof()) s += this.advance();
          } else {
            s += this.advance();
          }
        }
        if (!this.eof()) this.advance();
        this.tokens.push(this.tok(TT.STR_LIT, s, line, col));
        continue;
      }

      // Identifier / keyword
      if (c && (isAlpha(c) || c === '_')) {
        let ident = '';
        while (this.peek() && (isAlnum(this.peek()) || this.peek() === '_')) {
          ident += this.advance();
        }
        if (ident === 'and') {
          this.tokens.push(this.tok(TT.AND, ident, line, col));
        } else if (ident === 'or') {
          this.tokens.push(this.tok(TT.OR, ident, line, col));
        } else if (ident === 'not') {
          this.tokens.push(this.tok(TT.NOT, ident, line, col));
        } else if (C64PY_KEYWORDS.has(ident)) {
          this.tokens.push(this.tok(TT.KEYWORD, ident, line, col));
        } else if (C64PY_TYPES.has(ident)) {
          this.tokens.push(this.tok(TT.TYPE, ident, line, col));
        } else if (C64PY_BUILTINS.has(ident)) {
          this.tokens.push(this.tok(TT.BUILTIN, ident, line, col));
        } else {
          this.tokens.push(this.tok(TT.IDENT, ident, line, col));
        }
        continue;
      }

      // Two-char operators
      const two = c + (this.peek(1) || '');
      if (two === '->') {
        this.advance();
        this.advance();
        this.tokens.push(this.tok(TT.ARROW, '->', line, col));
        continue;
      }
      if (['==', '!=', '<=', '>=', '<<', '>>', '&&', '||'].includes(two)) {
        this.advance();
        this.advance();
        if (two === '&&') {
          this.tokens.push(this.tok(TT.AND, '&&', line, col));
        } else if (two === '||') {
          this.tokens.push(this.tok(TT.OR, '||', line, col));
        } else if (two === '<<' || two === '>>') {
          this.tokens.push(this.tok(TT.OP, two, line, col));
        } else {
          this.tokens.push(this.tok(TT.CMP, two, line, col));
        }
        continue;
      }

      // Single-char operators
      if (c === '<' || c === '>') {
        this.advance();
        this.tokens.push(this.tok(TT.CMP, c, line, col));
        continue;
      }
      if ('+-*/%&|^'.includes(c)) {
        this.advance();
        this.tokens.push(this.tok(TT.OP, c, line, col));
        continue;
      }
      if (c === '=') {
        this.advance();
        this.tokens.push(this.tok(TT.ASSIGN, '=', line, col));
        continue;
      }
      if (c === '!') {
        this.advance();
        this.tokens.push(this.tok(TT.NOT, '!', line, col));
        continue;
      }

      const punct: Record<string, string> = {
        '(': TT.LPAREN,
        ')': TT.RPAREN,
        '[': TT.LBRACK,
        ']': TT.RBRACK,
        ',': TT.COMMA,
        '.': TT.DOT,
        ':': TT.COLON,
        ';': TT.COLON,
      };
      if (c in punct) {
        if (c === '(' || c === '[') this.bracketDepth += 1;
        else if ((c === ')' || c === ']') && this.bracketDepth > 0) this.bracketDepth -= 1;
        this.advance();
        this.tokens.push(this.tok(punct[c], c, line, col));
        continue;
      }

      this.err(`Unexpected character: ${c}`, line, col);
      this.advance();
    }

    while (this.indentStack.length > 1) {
      this.indentStack.pop();
      this.tokens.push(this.tok(TT.DEDENT, null, this.line, this.col));
    }
    this.tokens.push(this.tok(TT.EOF, null, this.line, this.col));
    return { tokens: this.tokens, errors: this.errors };
  }
}
