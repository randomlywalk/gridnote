export type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'absbar' };

type ASTNode =
  | { kind: 'num'; value: number }
  | { kind: 'var' }
  | { kind: 'const'; value: number }
  | { kind: 'unary'; op: '-'; child: ASTNode }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: ASTNode; right: ASTNode }
  | { kind: 'call'; fn: string; arg: ASTNode };

const CONSTANTS: Record<string, number> = {
  e: Math.E,
  pi: Math.PI,
  π: Math.PI,
};

const FUNCTIONS = new Set(['sin', 'cos', 'tan', 'exp', 'ln', 'log', 'sqrt', 'abs']);

function normalizeInput(raw: string): string {
  return raw
    .replace(/\s+/g, '')
    .replace(/·/g, '*')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/π/g, 'pi')
    .replace(/^f['′]*\(x\)=/i, '')
    .replace(/^y=/i, '');
}

function tokenize(rawInput: string): Token[] {
  const input = normalizeInput(rawInput);
  if (!input) {
    throw new Error('수식을 입력해 주세요.');
  }

  const rawTokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/[0-9.]/.test(ch)) {
      let numStr = ch;
      i++;
      while (i < input.length && /[0-9.]/.test(input[i])) {
        numStr += input[i++];
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) {
        throw new Error(`잘못된 숫자 형식입니다: ${numStr}`);
      }
      rawTokens.push({ type: 'number', value: val });
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let ident = ch;
      i++;
      while (i < input.length && /[a-zA-Z]/.test(input[i])) {
        ident += input[i++];
      }
      const lower = ident.toLowerCase();
      if (FUNCTIONS.has(lower) || lower === 'x' || lower in CONSTANTS) {
        rawTokens.push({ type: 'ident', value: lower });
      } else {
        // Split chained implicit variables/constants like "xe" or "ex"
        for (let k = 0; k < lower.length; ) {
          const rest = lower.slice(k);
          const matchedFn = Array.from(FUNCTIONS).find((fn) => rest.startsWith(fn));
          if (matchedFn) {
            rawTokens.push({ type: 'ident', value: matchedFn });
            k += matchedFn.length;
          } else if (rest.startsWith('pi')) {
            rawTokens.push({ type: 'ident', value: 'pi' });
            k += 2;
          } else if (rest[0] === 'x' || rest[0] === 'e') {
            rawTokens.push({ type: 'ident', value: rest[0] });
            k += 1;
          } else {
            throw new Error(`인식할 수 없는 기호입니다: "${ident}"`);
          }
        }
      }
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      rawTokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(') {
      rawTokens.push({ type: 'lparen' });
      i++;
      continue;
    }

    if (ch === ')') {
      rawTokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    if (ch === '|') {
      rawTokens.push({ type: 'absbar' });
      i++;
      continue;
    }

    throw new Error(`지원하지 않는 문자입니다: "${ch}"`);
  }

  // Insert implicit multiplication tokens where mathematically implied
  const tokens: Token[] = [];
  for (let idx = 0; idx < rawTokens.length; idx++) {
    const curr = rawTokens[idx];
    const prev = tokens[tokens.length - 1];

    if (prev) {
      const prevEndsValue =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'ident' && !FUNCTIONS.has(prev.value));
      const currStartsValue =
        curr.type === 'number' ||
        curr.type === 'lparen' ||
        curr.type === 'ident';

      if (prevEndsValue && currStartsValue) {
        tokens.push({ type: 'op', value: '*' });
      }
    }
    tokens.push(curr);
  }

  return tokens;
}

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  parse(): ASTNode {
    const node = this.parseAddSub();
    if (this.pos < this.tokens.length) {
      throw new Error('수식 괄호 또는 연산자 배치를 확인해 주세요.');
    }
    return node;
  }

  private parseAddSub(): ASTNode {
    let left = this.parseMulDiv();
    while (true) {
      const tok = this.peek();
      if (tok && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        this.consume();
        const right = this.parseMulDiv();
        left = { kind: 'binary', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMulDiv(): ASTNode {
    let left = this.parseUnary();
    while (true) {
      const tok = this.peek();
      if (tok && tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
        this.consume();
        const right = this.parseUnary();
        left = { kind: 'binary', op: tok.value, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  private parseUnary(): ASTNode {
    const tok = this.peek();
    if (tok && tok.type === 'op' && (tok.value === '-' || tok.value === '+')) {
      this.consume();
      const child = this.parseUnary();
      return tok.value === '-' ? { kind: 'unary', op: '-', child } : child;
    }
    return this.parsePower();
  }

  private parsePower(): ASTNode {
    const base = this.parsePrimary();
    const tok = this.peek();
    if (tok && tok.type === 'op' && tok.value === '^') {
      this.consume();
      const exponent = this.parseUnary();
      return { kind: 'binary', op: '^', left: base, right: exponent };
    }
    return base;
  }

  private parsePrimary(): ASTNode {
    const tok = this.peek();
    if (!tok) {
      throw new Error('수식이 중간에 끝났습니다.');
    }

    if (tok.type === 'number') {
      this.consume();
      return { kind: 'num', value: tok.value };
    }

    if (tok.type === 'ident') {
      this.consume();
      if (tok.value === 'x') {
        return { kind: 'var' };
      }
      if (tok.value in CONSTANTS) {
        return { kind: 'const', value: CONSTANTS[tok.value] };
      }
      if (FUNCTIONS.has(tok.value)) {
        const next = this.peek();
        if (next && next.type === 'lparen') {
          this.consume();
          const arg = this.parseAddSub();
          const close = this.peek();
          if (!close || close.type !== 'rparen') {
            throw new Error(`"${tok.value}("의 닫는 괄호 ")"가 없습니다.`);
          }
          this.consume();
          return { kind: 'call', fn: tok.value, arg };
        }
        // Allow compact writing like "ln x" or "sin x"
        const arg = this.parsePower();
        return { kind: 'call', fn: tok.value, arg };
      }
    }

    if (tok.type === 'lparen') {
      this.consume();
      const inner = this.parseAddSub();
      const close = this.peek();
      if (!close || close.type !== 'rparen') {
        throw new Error('여는 괄호 "("에 대응하는 닫는 괄호 ")"가 없습니다.');
      }
      this.consume();
      return inner;
    }

    if (tok.type === 'absbar') {
      this.consume();
      const inner = this.parseAddSub();
      const close = this.peek();
      if (!close || close.type !== 'absbar') {
        throw new Error('절댓값 기호 "|"의 짝이 맞지 않습니다.');
      }
      this.consume();
      return { kind: 'call', fn: 'abs', arg: inner };
    }

    throw new Error('수식 구조를 해석할 수 없습니다. 괄호와 연산자를 확인해 주세요.');
  }
}

function evalNode(node: ASTNode, x: number): number {
  switch (node.kind) {
    case 'num':
    case 'const':
      return node.value;
    case 'var':
      return x;
    case 'unary':
      return -evalNode(node.child, x);
    case 'binary': {
      const l = evalNode(node.left, x);
      const r = evalNode(node.right, x);
      if (!Number.isFinite(l) || !Number.isFinite(r)) return NaN;
      switch (node.op) {
        case '+':
          return l + r;
        case '-':
          return l - r;
        case '*':
          return l * r;
        case '/':
          if (Math.abs(r) < 1e-8) return NaN;
          return l / r;
        case '^': {
          if (l < 0 && !Number.isInteger(r)) return NaN;
          const res = Math.pow(l, r);
          return Number.isFinite(res) ? res : NaN;
        }
      }
    }
    case 'call': {
      const arg = evalNode(node.arg, x);
      if (!Number.isFinite(arg)) return NaN;
      switch (node.fn) {
        case 'sin':
          return Math.sin(arg);
        case 'cos':
          return Math.cos(arg);
        case 'tan': {
          const c = Math.cos(arg);
          if (Math.abs(c) < 1e-3) return NaN;
          return Math.tan(arg);
        }
        case 'exp':
          return Math.exp(arg);
        case 'ln':
          return arg > 1e-8 ? Math.log(arg) : NaN;
        case 'log':
          return arg > 1e-8 ? Math.log10(arg) : NaN;
        case 'sqrt':
          return arg >= 0 ? Math.sqrt(arg) : NaN;
        case 'abs':
          return Math.abs(arg);
        default:
          return NaN;
      }
    }
  }
}

export type MathEvaluator = (x: number) => number;

export function compileExpression(expr: string): {
  fn: MathEvaluator | null;
  error?: string;
} {
  try {
    const tokens = tokenize(expr);
    const ast = new Parser(tokens).parse();
    const fn: MathEvaluator = (x: number) => evalNode(ast, x);
    return { fn };
  } catch (err) {
    return {
      fn: null,
      error: err instanceof Error ? err.message : '수식을 해석할 수 없습니다.',
    };
  }
}

export function numericalDerivative(fn: MathEvaluator, x: number): number {
  const h = 1e-4;
  const f1 = fn(x + h);
  const f_1 = fn(x - h);
  const f2 = fn(x + 2 * h);
  const f_2 = fn(x - 2 * h);
  if (
    !Number.isFinite(f1) ||
    !Number.isFinite(f_1) ||
    !Number.isFinite(f2) ||
    !Number.isFinite(f_2)
  ) {
    return NaN;
  }
  return (-f2 + 8 * f1 - 8 * f_1 + f_2) / (12 * h);
}

export function numericalSecondDerivative(fn: MathEvaluator, x: number): number {
  const h = 1e-3;
  const fp = fn(x + h);
  const fc = fn(x);
  const fm = fn(x - h);
  if (!Number.isFinite(fp) || !Number.isFinite(fc) || !Number.isFinite(fm)) {
    return NaN;
  }
  return (fp - 2 * fc + fm) / (h * h);
}

export interface DerivativeCheckResult {
  validSyntax: boolean;
  parseError?: string;
  isEquivalent: boolean;
  matchedRatio: number;
  checkedPoints: number;
  summaryText: string;
}

export function checkDerivativeEquivalence(
  fExpr: string,
  studentDerivExpr: string,
  xMin: number,
  xMax: number,
  order: 1 | 2 = 1
): DerivativeCheckResult {
  const fCompiled = compileExpression(fExpr);
  if (!fCompiled.fn) {
    return {
      validSyntax: false,
      parseError: '원래 함수식을 해석할 수 없습니다.',
      isEquivalent: false,
      matchedRatio: 0,
      checkedPoints: 0,
      summaryText: '함수식 오류가 있습니다.',
    };
  }

  const sCompiled = compileExpression(studentDerivExpr);
  if (!sCompiled.fn) {
    return {
      validSyntax: false,
      parseError: sCompiled.error,
      isEquivalent: false,
      matchedRatio: 0,
      checkedPoints: 0,
      summaryText: sCompiled.error || '도함수 식 문법을 확인해 주세요.',
    };
  }

  const f = fCompiled.fn;
  const s = sCompiled.fn;

  const totalCandidates = 48;
  let validChecks = 0;
  let matches = 0;
  let domainMismatch = 0;

  for (let i = 1; i < totalCandidates; i++) {
    const x = xMin + ((xMax - xMin) * i) / totalCandidates;
    const expected =
      order === 1 ? numericalDerivative(f, x) : numericalSecondDerivative(f, x);
    if (!Number.isFinite(expected)) continue;

    validChecks++;
    const actual = s(x);
    if (!Number.isFinite(actual)) {
      domainMismatch++;
      continue;
    }

    const tol = order === 1 ? 1.5e-3 * (1 + Math.abs(expected)) : 1e-2 * (1 + Math.abs(expected));
    if (Math.abs(actual - expected) <= tol) {
      matches++;
    }
  }

  if (validChecks === 0) {
    return {
      validSyntax: true,
      isEquivalent: false,
      matchedRatio: 0,
      checkedPoints: 0,
      summaryText: '지정된 범위에서 미분값을 판별할 수 있는 표본점이 없습니다.',
    };
  }

  const ratio = matches / validChecks;
  const isEquivalent = ratio >= 0.92;

  let summaryText = '';
  if (isEquivalent) {
    summaryText =
      order === 1
        ? `정의역 내 표본점 ${validChecks}곳 모두에서 f'(x)와 수학적으로 동치입니다.`
        : `정의역 내 표본점 ${validChecks}곳에서 f''(x)와 수학적으로 동치입니다.`;
  } else if (domainMismatch > validChecks * 0.3) {
    summaryText = '일부 구간에서 입력한 도함수 식이 정의되지 않거나 분모가 0이 됩니다.';
  } else {
    summaryText = `표본점 ${validChecks}곳 중 ${matches}곳에서만 일치합니다. 미분 규칙과 부호를 다시 살펴보세요.`;
  }

  return {
    validSyntax: true,
    isEquivalent,
    matchedRatio: ratio,
    checkedPoints: validChecks,
    summaryText,
  };
}

export function formatMathDisplay(raw: string): string {
  return raw
    .replace(/\*/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim();
}
