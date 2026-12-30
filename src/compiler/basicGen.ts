import { ASTNode } from './types';

const RESERVED_BASIC = new Set([
  'IF', 'TO', 'ON', 'OR', 'AS', 'GO', 'GOTO', 'GOSUB',
  'FOR', 'NEXT', 'REM', 'DATA', 'READ', 'THEN', 'ELSE',
  'PRINT', 'INPUT', 'SYS', 'POKE', 'PEEK', 'WAIT',
  'END', 'RETURN', 'STEP', 'NOT', 'AND', 'STOP',
]);

export class BASICGenerator {
  ast: ASTNode;
  lines: string[] = [];
  curLine = 10;
  vars: Record<string, string> = {};
  nextVarId = 0;
  funcLines: Record<string, number> = {};

  constructor(ast: ASTNode) {
    this.ast = ast;
  }

  private genVar(name: string): string {
    if (this.vars[name]) return this.vars[name];
    let bName =
      name.length <= 2 && !(name[0] >= '0' && name[0] <= '9')
        ? name.toUpperCase()
        : 'V' + this.nextVarId;
    if (RESERVED_BASIC.has(bName)) {
      bName = 'V' + this.nextVarId;
    }
    this.nextVarId += 1;
    this.vars[name] = bName;
    return bName;
  }

  generate(): string {
    this.lines = [];
    this.curLine = 10;
    this.funcLines = {};

    (this.ast.funcs || []).forEach((f: ASTNode, i: number) => {
      this.funcLines[f.name] = f.name === 'main' ? 1000 : 2000 + i * 500;
    });

    for (const g of this.ast.globals || []) {
      if (g.init) {
        this.add(`${this.genVar(g.name)} = ${this.expr(g.init)}`);
      }
    }

    if ('main' in this.funcLines) {
      this.add(`GOSUB ${this.funcLines.main}`);
    }
    this.add('END');

    for (const f of this.ast.funcs || []) {
      this.curLine = this.funcLines[f.name] ?? 5000;
      this.add(`REM FUNCTION ${f.name}`);
      this.block(f.body);
      this.add('RETURN');
    }

    return this.lines.join('\n');
  }

  private add(cmd: string): void {
    this.lines.push(`${this.curLine} ${cmd}`);
    this.curLine += 10;
  }

  private block(block: ASTNode): void {
    for (const s of block?.stmts || []) {
      this.stmt(s);
    }
  }

  private stmt(s: ASTNode | null): void {
    if (!s) return;
    if (s.k === 'ExprStmt') {
      this.stmt(s.expr);
      return;
    }
    const kind = s.k;
    if (kind === 'VarDecl') {
      this.add(`${this.genVar(s.name)} = ${s.init ? this.expr(s.init) : '0'}`);
    } else if (kind === 'Assign') {
      this.add(`${this.expr(s.target)} = ${this.expr(s.value)}`);
    } else if (kind === 'If') {
      const ifLine = this.curLine;
      this.add(`IF NOT (${this.expr(s.cond)}) THEN GOTO ${ifLine + 1000}`);
      this.block(s.then);
      const endThen = this.curLine;
      if (s.else) {
        const elseStart = this.curLine;
        this.patchLine(ifLine, (l) => l.replace(String(ifLine + 1000), String(elseStart)));
        this.add(`GOTO ${endThen + 1000}`);
        this.block(s.else);
        const endElse = this.curLine;
        this.patchLine(endThen, (l) => l.replace(String(endThen + 1000), String(endElse)));
      } else {
        const endIf = this.curLine;
        this.patchLine(ifLine, (l) => l.replace(String(ifLine + 1000), String(endIf)));
      }
    } else if (kind === 'While') {
      const startW = this.curLine;
      const condLine = this.curLine;
      this.add(`REM WHILE ${this.expr(s.cond)}`);
      this.block(s.body);
      this.add(`GOTO ${startW}`);
      const endW = this.curLine;
      const condStr = this.expr(s.cond);
      this.patchLine(condLine, (l) =>
        l.replace(`REM WHILE ${condStr}`, `IF NOT (${condStr}) THEN GOTO ${endW} : REM WHILE`)
      );
    } else if (kind === 'For') {
      this.stmt(s.init);
      const startF = this.curLine;
      this.add(`IF NOT (${this.expr(s.cond)}) THEN GOTO ${startF + 1000}`);
      const loopCondLine = this.curLine - 10;
      this.block(s.body);
      this.stmt(s.incr);
      this.add(`GOTO ${startF}`);
      const endF = this.curLine;
      this.patchLine(loopCondLine, (l) => l.replace(String(startF + 1000), String(endF)));
    } else if (kind === 'Call') {
      this.emitCall(s);
    } else if (kind === 'Return') {
      this.add('RETURN');
    }
  }

  private emitCall(s: ASTNode): void {
    const name: string = s.name;
    const args: ASTNode[] = s.args || [];
    if (name === 'print' || name === 'println') {
      const exprStr = args.map((a) => this.expr(a)).join(';');
      this.add(`PRINT ${exprStr}${name === 'println' ? '' : ';'}`);
    } else if (name === 'print_at') {
      const col = args.length > 0 ? this.expr(args[0]) : '0';
      const row = args.length > 1 ? this.expr(args[1]) : '0';
      const text = args.length > 2 ? this.expr(args[2]) : '""';
      this.add(`POKE 211,${col}:POKE 214,${row}:SYS 58732:PRINT ${text};`);
    } else if (name in this.funcLines) {
      this.add(`GOSUB ${this.funcLines[name]}`);
    } else if (name === 'poke') {
      this.add(`POKE ${this.expr(args[0])},${this.expr(args[1])}`);
    } else if (name === 'wait') {
      this.add(`FOR TI=1 TO ${this.expr(args[0])}:NEXT`);
    } else if (name === 'wait_frames') {
      this.add(`FOR TI=1 TO ${this.expr(args[0])}:WAIT 53266,128:NEXT`);
    } else if (name === 'clear_screen') {
      this.add('PRINT CHR$(147)');
    } else if (name === 'bitmap_clear') {
      this.add('FOR I=8192 TO 16191:POKE I,0:NEXT');
    } else if (name === 'border_color') {
      this.add(`POKE 53280,${this.expr(args[0])}`);
    } else if (name === 'screen_color') {
      this.add(`POKE 53281,${this.expr(args[0])}`);
    } else if (name === 'sprite_enable') {
      const idx = this.expr(args[0]);
      const on = this.expr(args[1]);
      this.add(`V=PEEK(53269):IF ${on} THEN POKE 53269,V OR (2^${idx}) ELSE POKE 53269,V AND (255-2^${idx})`);
    } else if (name === 'sprite_pos') {
      const idx = this.expr(args[0]);
      const x = this.expr(args[1]);
      const y = this.expr(args[2]);
      this.add(`POKE 53248+${idx}*2,${x} AND 255:POKE 53249+${idx}*2,${y}`);
      this.add(`V=PEEK(53264):IF ${x}>255 THEN POKE 53264,V OR (2^${idx}) ELSE POKE 53264,V AND (255-2^${idx})`);
    } else if (name === 'sprite_color') {
      this.add(`POKE 53287+${this.expr(args[0])},${this.expr(args[1])}`);
    } else if (name === 'sprite_multicolor') {
      const idx = this.expr(args[0]);
      const on = this.expr(args[1]);
      this.add(`V=PEEK(53276):IF ${on} THEN POKE 53276,V OR (2^${idx}) ELSE POKE 53276,V AND (255-2^${idx})`);
    } else if (name === 'sprite_config') {
      this.add(`POKE 53285,${this.expr(args[0])}:POKE 53286,${this.expr(args[1])}`);
    } else if (name === 'bitmap_mode') {
      const on = this.expr(args[0]);
      this.add(`V=PEEK(53265):IF ${on} THEN POKE 53265,V OR 32 ELSE POKE 53265,V AND 223`);
    } else if (name === 'multicolor_mode') {
      const on = this.expr(args[0]);
      this.add(`V=PEEK(53270):IF ${on} THEN POKE 53270,V OR 16 ELSE POKE 53270,V AND 239`);
    } else if (name === 'sprite_stretch') {
      const idx = this.expr(args[0]);
      const h = this.expr(args[1]);
      const v = this.expr(args[2]);
      this.add(`V=PEEK(53277):IF ${h} THEN POKE 53277,V OR (2^${idx}) ELSE POKE 53277,V AND (255-2^${idx})`);
      this.add(`V=PEEK(53271):IF ${v} THEN POKE 53271,V OR (2^${idx}) ELSE POKE 53271,V AND (255-2^${idx})`);
    } else if (name === 'sprite_pointer') {
      this.add(`POKE 2040+${this.expr(args[0])},${this.expr(args[1])}`);
    } else if (name === 'sid_volume') {
      this.add(`POKE 54296,(PEEK(54296) AND 240) OR (${this.expr(args[0])} AND 15)`);
    } else if (name === 'sid_setup') {
      const voice = this.expr(args[0]);
      const a = this.expr(args[1]);
      const d = this.expr(args[2]);
      const s = this.expr(args[3]);
      const r = this.expr(args[4]);
      this.add(`POKE 54277+${voice}*7,(${a}*16)+${d}:POKE 54278+${voice}*7,(${s}*16)+${r}`);
    } else if (name === 'sid_freq') {
      const voice = this.expr(args[0]);
      const freq = this.expr(args[1]);
      this.add(`POKE 54272+${voice}*7,${freq} AND 255:POKE 54273+${voice}*7,${freq}/256`);
    } else if (name === 'sid_pw') {
      const voice = this.expr(args[0]);
      const pw = this.expr(args[1]);
      this.add(`POKE 54274+${voice}*7,${pw} AND 255:POKE 54275+${voice}*7,${pw}/256`);
    } else if (name === 'sid_gate') {
      this.add(`POKE 54276+${this.expr(args[0])}*7,${this.expr(args[1])} OR ${this.expr(args[2])}`);
    } else if (name === 'sid_filter') {
      const cutoff = this.expr(args[0]);
      const res = this.expr(args[1]);
      const mode = this.expr(args[2]);
      this.add(`POKE 54293,${cutoff} AND 7:POKE 54294,${cutoff}/8`);
      this.add(`POKE 54295,(${res}*16) OR (PEEK(54295) AND 15)`);
      this.add(`POKE 54296,(PEEK(54296) AND 15) OR (${mode} AND 240)`);
      this.add(`POKE 54295,(PEEK(54295) AND 240) OR (${mode} AND 15)`);
    } else if (name === 'sid_clear') {
      this.add('FOR I=54272 TO 54296:POKE I,0:NEXT');
    } else if (name === 'vic_bank') {
      this.add(`POKE 56576,(PEEK(56576) AND 252) OR (3-(${this.expr(args[0])} AND 3))`);
    } else if (name === 'screen_memory') {
      this.add(`POKE 53272,(PEEK(53272) AND 15) OR ((${this.expr(args[0])}/1024) AND 15)*16`);
    } else if (name === 'character_memory') {
      this.add(`POKE 53272,(PEEK(53272) AND 240) OR ((${this.expr(args[0])}/1024) AND 14)`);
    } else if (name === 'scroll_x') {
      this.add(`POKE 53270,(PEEK(53270) AND 248) OR (${this.expr(args[0])} AND 7)`);
    } else if (name === 'scroll_y') {
      this.add(`POKE 53265,(PEEK(53265) AND 248) OR (${this.expr(args[0])} AND 7)`);
    } else if (name === 'screen_size') {
      const cols = this.expr(args[0]);
      const rows = this.expr(args[1]);
      this.add(`V=PEEK(53270):IF ${cols}=40 THEN POKE 53270,V OR 8 ELSE POKE 53270,V AND 247`);
      this.add(`V=PEEK(53265):IF ${rows}=25 THEN POKE 53265,V OR 8 ELSE POKE 53265,V AND 247`);
    } else if (name === 'peek') {
      this.add(`PEEK(${this.expr(args[0])})`);
    } else {
      this.add(`REM CALL ${name}`);
    }
  }

  private expr(e: ASTNode | null): string {
    if (!e) return '0';
    const kind = e.k;
    if (kind === 'Literal') {
      if (e.kind === 'str') return `"${e.value}"`;
      if (e.kind === 'bool') return e.value === 1 ? '-1' : '0';
      return String(e.value);
    }
    if (kind === 'Ident') return this.genVar(e.name);
    if (kind === 'Call') return this.exprCall(e);
    if (kind === 'BinaryOp') return this.exprBinary(e);
    if (kind === 'UnaryOp') {
      if (e.op === '!' || e.op === 'not') return `NOT (${this.expr(e.operand)})`;
      return `${e.op}(${this.expr(e.operand)})`;
    }
    return '0';
  }

  private exprCall(e: ASTNode): string {
    const name = e.name;
    const args = e.args || [];
    if (name === 'peek') return `PEEK(${this.expr(args[0])})`;
    if (name === 'sprite_collision_sprite') return 'PEEK(53278)';
    if (name === 'sprite_collision_data') return 'PEEK(53279)';
    if (name === 'raster_line') return 'PEEK(53266)';
    if (name === 'sid_random') return 'PEEK(54299)';
    return '0';
  }

  private exprBinary(e: ASTNode): string {
    const op = e.op;
    const left = this.expr(e.left);
    const right = this.expr(e.right);
    const opMap: Record<string, string> = {
      '&&': 'AND', '||': 'OR', and: 'AND', or: 'OR',
      '&': 'AND', '|': 'OR', '!=': '<>', '==': '=',
      '<': '<', '>': '>', '<=': '<=', '>=': '>=',
      '+': '+', '-': '-', '*': '*', '/': '/',
    };
    if (op === '%') return `(${left}-INT(${left}/${right})*${right})`;
    return `(${left} ${opMap[op] ?? op} ${right})`;
  }

  private patchLine(lineNum: number, transform: (l: string) => string): void {
    const prefix = `${lineNum} `;
    for (let i = 0; i < this.lines.length; i++) {
      if (this.lines[i].startsWith(prefix)) {
        this.lines[i] = transform(this.lines[i]);
      }
    }
  }
}
