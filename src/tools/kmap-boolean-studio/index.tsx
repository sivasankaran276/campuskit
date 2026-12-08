"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Grid3x3,
  Link2,
  RotateCcw,
  Shuffle,
  Sparkles,
  Table as TableIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type StudioTab = "kmap" | "expression";
type VarCount = 2 | 3 | 4;
type CellValue = 0 | 1 | "X";

interface Implicant {
  pattern: string; // e.g. "01-1"
  term: string; // e.g. "A'BD"
  cells: number[]; // all minterm indices covered
  onesCovered: number[];
  literalCount: number;
}

const VAR_NAMES = ["A", "B", "C", "D"] as const;

const GROUP_COLORS = [
  {
    border: "border-emerald-500 dark:border-emerald-400",
    bg: "bg-emerald-500/15 dark:bg-emerald-400/20",
    badge:
      "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  {
    border: "border-blue-500 dark:border-blue-400",
    bg: "bg-blue-500/15 dark:bg-blue-400/20",
    badge:
      "border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
    dot: "bg-blue-500",
  },
  {
    border: "border-amber-500 dark:border-amber-400",
    bg: "bg-amber-500/15 dark:bg-amber-400/20",
    badge:
      "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  {
    border: "border-violet-500 dark:border-violet-400",
    bg: "bg-violet-500/15 dark:bg-violet-400/20",
    badge:
      "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
    dot: "bg-violet-500",
  },
  {
    border: "border-rose-500 dark:border-rose-400",
    bg: "bg-rose-500/15 dark:bg-rose-400/20",
    badge:
      "border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
    dot: "bg-rose-500",
  },
  {
    border: "border-cyan-500 dark:border-cyan-400",
    bg: "bg-cyan-500/15 dark:bg-cyan-400/20",
    badge:
      "border-cyan-300 bg-cyan-50 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300",
    dot: "bg-cyan-500",
  },
] as const;

function grayCodes(bits: number): number[] {
  if (bits === 1) return [0, 1];
  return [0, 1, 3, 2];
}

function toBin(n: number, width: number): string {
  return n.toString(2).padStart(width, "0");
}

function countOnes(pattern: string): number {
  let c = 0;
  for (const ch of pattern) {
    if (ch === "1") c += 1;
  }
  return c;
}

function combinePatterns(a: string, b: string): string | null {
  let diffIdx = -1;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      if (a[i] === "-" || b[i] === "-") return null;
      if (diffIdx !== -1) return null;
      diffIdx = i;
    }
  }
  if (diffIdx === -1) return null;
  return `${a.slice(0, diffIdx)}-${a.slice(diffIdx + 1)}`;
}

function patternMatches(pattern: string, minterm: number): boolean {
  const bin = toBin(minterm, pattern.length);
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] !== "-" && pattern[i] !== bin[i]) return false;
  }
  return true;
}

function patternToTerm(pattern: string): string {
  const parts: string[] = [];
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === "1") parts.push(VAR_NAMES[i]);
    else if (pattern[i] === "0") parts.push(`${VAR_NAMES[i]}'`);
  }
  return parts.length === 0 ? "1" : parts.join("");
}

function solveQuineMcCluskey(
  cells: CellValue[],
  varCount: VarCount
): {
  expression: string;
  groups: Implicant[];
  minterms: number[];
  dontCares: number[];
} {
  const total = 1 << varCount;
  const minterms: number[] = [];
  const dontCares: number[] = [];

  for (let i = 0; i < total; i++) {
    if (cells[i] === 1) minterms.push(i);
    else if (cells[i] === "X") dontCares.push(i);
  }

  if (minterms.length === 0) {
    return { expression: "0", groups: [], minterms, dontCares };
  }

  if (minterms.length + dontCares.length === total) {
    const allCells = Array.from({ length: total }, (_, idx) => idx);
    return {
      expression: "1",
      groups: [
        {
          pattern: "-".repeat(varCount),
          term: "1",
          cells: allCells,
          onesCovered: minterms,
          literalCount: 0,
        },
      ],
      minterms,
      dontCares,
    };
  }

  // Step 1: Iterative combination to discover all Prime Implicants
  let currentLevel = new Set<string>(
    [...minterms, ...dontCares].map((m) => toBin(m, varCount))
  );
  const primePatterns = new Set<string>();

  while (currentLevel.size > 0) {
    const grouped = new Map<number, string[]>();
    for (const pat of currentLevel) {
      const ones = countOnes(pat);
      const list = grouped.get(ones) ?? [];
      list.push(pat);
      grouped.set(ones, list);
    }

    const used = new Set<string>();
    const nextLevel = new Set<string>();

    for (let ones = 0; ones < varCount; ones++) {
      const g1 = grouped.get(ones);
      const g2 = grouped.get(ones + 1);
      if (!g1 || !g2) continue;

      for (const p1 of g1) {
        for (const p2 of g2) {
          const combined = combinePatterns(p1, p2);
          if (combined) {
            used.add(p1);
            used.add(p2);
            nextLevel.add(combined);
          }
        }
      }
    }

    for (const pat of currentLevel) {
      if (!used.has(pat)) {
        primePatterns.add(pat);
      }
    }

    currentLevel = nextLevel;
  }

  // Convert prime patterns into Implicant objects that cover at least one 1-minterm
  const allPrimes: Implicant[] = [];
  for (const pattern of primePatterns) {
    const onesCovered = minterms.filter((m) => patternMatches(pattern, m));
    if (onesCovered.length === 0) continue;
    const coveredCells: number[] = [];
    for (let i = 0; i < total; i++) {
      if (patternMatches(pattern, i)) coveredCells.push(i);
    }
    const literalCount = pattern.split("").filter((ch) => ch !== "-").length;
    allPrimes.push({
      pattern,
      term: patternToTerm(pattern),
      cells: coveredCells,
      onesCovered,
      literalCount,
    });
  }

  // Step 2: Essential Prime Implicants
  const selectedIndices = new Set<number>();
  const uncovered = new Set<number>(minterms);

  let foundEssential = true;
  while (foundEssential) {
    foundEssential = false;
    for (const m of Array.from(uncovered)) {
      const covering = allPrimes
        .map((pi, idx) => ({ pi, idx }))
        .filter(({ pi }) => pi.onesCovered.includes(m));
      if (covering.length === 1) {
        const chosenIdx = covering[0].idx;
        if (!selectedIndices.has(chosenIdx)) {
          selectedIndices.add(chosenIdx);
          for (const c of allPrimes[chosenIdx].onesCovered) {
            uncovered.delete(c);
          }
          foundEssential = true;
        }
      }
    }
  }

  // Step 3: Exact minimal cover for remaining uncovered minterms via branch & bound
  if (uncovered.size > 0) {
    const remainingMinterms = Array.from(uncovered);
    const candidateIndices = allPrimes
      .map((pi, idx) => ({ pi, idx }))
      .filter(
        ({ pi, idx }) =>
          !selectedIndices.has(idx) &&
          pi.onesCovered.some((m) => uncovered.has(m))
      )
      .sort(
        (a, b) =>
          b.pi.onesCovered.length - a.pi.onesCovered.length ||
          a.pi.literalCount - b.pi.literalCount
      )
      .map((entry) => entry.idx);

    const best: {
      cover: number[] | null;
      termCount: number;
      literalSum: number;
    } = {
      cover: null,
      termCount: Infinity,
      literalSum: Infinity,
    };

    const search = (
      needed: number[],
      chosen: number[],
      literalSum: number
    ) => {
      if (
        chosen.length > best.termCount ||
        (chosen.length === best.termCount && literalSum >= best.literalSum)
      ) {
        return;
      }
      if (needed.length === 0) {
        best.cover = [...chosen];
        best.termCount = chosen.length;
        best.literalSum = literalSum;
        return;
      }

      // Pick the uncovered minterm with the fewest covering candidates (MRV heuristic)
      let pivotCovers: number[] = [];
      for (const m of needed) {
        const covers = candidateIndices.filter((idx) =>
          allPrimes[idx].onesCovered.includes(m)
        );
        if (pivotCovers.length === 0 || covers.length < pivotCovers.length) {
          pivotCovers = covers;
        }
      }

      if (pivotCovers.length === 0) return;

      for (const piIdx of pivotCovers) {
        const coveredSet = new Set(allPrimes[piIdx].onesCovered);
        const nextNeeded = needed.filter((m) => !coveredSet.has(m));
        chosen.push(piIdx);
        search(nextNeeded, chosen, literalSum + allPrimes[piIdx].literalCount);
        chosen.pop();
      }
    };

    search(remainingMinterms, [], 0);
    if (best.cover) {
      for (const idx of best.cover) {
        selectedIndices.add(idx);
      }
    }
  }

  const groups = Array.from(selectedIndices)
    .map((idx) => allPrimes[idx])
    .sort((a, b) => a.literalCount - b.literalCount || a.term.localeCompare(b.term));

  const expression = groups.map((g) => g.term).join(" + ") || "0";
  return { expression, groups, minterms, dontCares };
}

// --- Boolean Expression Tokenizer & Recursive-Descent Parser ---

type TokenType = "VAR" | "CONST" | "NOT" | "POST_NOT" | "AND" | "OR" | "XOR" | "LPAREN" | "RPAREN";

interface Token {
  type: TokenType;
  value: string;
}

type AstNode =
  | { kind: "const"; value: boolean }
  | { kind: "var"; name: string }
  | { kind: "not"; child: AstNode }
  | { kind: "bin"; op: "AND" | "OR" | "XOR"; left: AstNode; right: AstNode };

function tokenizeBoolean(input: string): { tokens: Token[]; vars: string[]; error: string | null } {
  const rawTokens: Token[] = [];
  const varSet = new Set<string>();

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (/\s/.test(ch)) continue;
    if (ch === "(") rawTokens.push({ type: "LPAREN", value: "(" });
    else if (ch === ")") rawTokens.push({ type: "RPAREN", value: ")" });
    else if (ch === "!" || ch === "~") rawTokens.push({ type: "NOT", value: ch });
    else if (ch === "'") rawTokens.push({ type: "POST_NOT", value: "'" });
    else if (ch === "+" || ch === "|") rawTokens.push({ type: "OR", value: ch });
    else if (ch === "*" || ch === "&" || ch === "·" || ch === ".")
      rawTokens.push({ type: "AND", value: ch });
    else if (ch === "^") rawTokens.push({ type: "XOR", value: "^" });
    else if (ch === "0" || ch === "1") rawTokens.push({ type: "CONST", value: ch });
    else if (/[a-dA-D]/.test(ch)) {
      const upper = ch.toUpperCase();
      varSet.add(upper);
      rawTokens.push({ type: "VAR", value: upper });
    } else {
      return {
        tokens: [],
        vars: [],
        error: `Unexpected character "${ch}". Use variables A–D and operators +, |, *, &, ^, ', !, ~, ( ).`,
      };
    }
  }

  if (rawTokens.length === 0) {
    return { tokens: [], vars: [], error: "Enter a Boolean expression to evaluate." };
  }

  // Insert implicit AND where appropriate: e.g. A B, A' B, A (B+C), (A+B) (C+D), A !B
  const tokens: Token[] = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const curr = rawTokens[i];
    tokens.push(curr);
    const next = rawTokens[i + 1];
    if (!next) continue;

    const currEndsAtom =
      curr.type === "VAR" ||
      curr.type === "CONST" ||
      curr.type === "RPAREN" ||
      curr.type === "POST_NOT";
    const nextStartsAtom =
      next.type === "VAR" ||
      next.type === "CONST" ||
      next.type === "LPAREN" ||
      next.type === "NOT";

    if (currEndsAtom && nextStartsAtom) {
      tokens.push({ type: "AND", value: "*" });
    }
  }

  const vars = Array.from(varSet).sort();
  return { tokens, vars, error: null };
}

function parseBooleanExpression(input: string): {
  ast: AstNode | null;
  vars: string[];
  error: string | null;
} {
  const { tokens, vars, error } = tokenizeBoolean(input);
  if (error) return { ast: null, vars: [], error };

  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseOr = (): AstNode => {
    let left = parseXor();
    while (peek()?.type === "OR") {
      consume();
      const right = parseXor();
      left = { kind: "bin", op: "OR", left, right };
    }
    return left;
  };

  const parseXor = (): AstNode => {
    let left = parseAnd();
    while (peek()?.type === "XOR") {
      consume();
      const right = parseAnd();
      left = { kind: "bin", op: "XOR", left, right };
    }
    return left;
  };

  const parseAnd = (): AstNode => {
    let left = parseUnary();
    while (peek()?.type === "AND") {
      consume();
      const right = parseUnary();
      left = { kind: "bin", op: "AND", left, right };
    }
    return left;
  };

  const parseUnary = (): AstNode => {
    if (peek()?.type === "NOT") {
      consume();
      return { kind: "not", child: parseUnary() };
    }
    return parsePostfix();
  };

  const parsePostfix = (): AstNode => {
    let node = parsePrimary();
    while (peek()?.type === "POST_NOT") {
      consume();
      node = { kind: "not", child: node };
    }
    return node;
  };

  const parsePrimary = (): AstNode => {
    const tok = peek();
    if (!tok) {
      throw new Error("Unexpected end of expression.");
    }
    if (tok.type === "VAR") {
      consume();
      return { kind: "var", name: tok.value };
    }
    if (tok.type === "CONST") {
      consume();
      return { kind: "const", value: tok.value === "1" };
    }
    if (tok.type === "LPAREN") {
      consume();
      const inner = parseOr();
      if (peek()?.type !== "RPAREN") {
        throw new Error("Missing closing parenthesis ')'.");
      }
      consume();
      return inner;
    }
    throw new Error(`Unexpected token "${tok.value}".`);
  };

  try {
    const ast = parseOr();
    if (pos < tokens.length) {
      return {
        ast: null,
        vars: [],
        error: `Unexpected token "${tokens[pos].value}".`,
      };
    }
    return { ast, vars, error: null };
  } catch (err) {
    return {
      ast: null,
      vars: [],
      error: err instanceof Error ? err.message : "Invalid Boolean expression.",
    };
  }
}

function evalAst(node: AstNode, env: Record<string, boolean>): boolean {
  switch (node.kind) {
    case "const":
      return node.value;
    case "var":
      return Boolean(env[node.name]);
    case "not":
      return !evalAst(node.child, env);
    case "bin": {
      const l = evalAst(node.left, env);
      const r = evalAst(node.right, env);
      if (node.op === "AND") return l && r;
      if (node.op === "OR") return l || r;
      return l !== r;
    }
  }
}

const EXAMPLE_EXPRESSIONS = [
  "A'B + C(A ^ B)",
  "(A & B) | !C",
  "A'B'C' + A'BC + ABC + AB'C'",
  "(A + B)(C' + D)",
];

function createDefaultCells(varCount: VarCount): CellValue[] {
  const arr: CellValue[] = Array.from({ length: 1 << varCount }, () => 0);
  if (varCount === 4) {
    // Classic 4-var sample with nice wrapping & don't-cares
    [0, 1, 2, 5, 8, 9, 10, 14].forEach((m) => {
      arr[m] = 1;
    });
    [7, 15].forEach((m) => {
      arr[m] = "X";
    });
  } else if (varCount === 3) {
    [1, 3, 5, 6, 7].forEach((m) => {
      arr[m] = 1;
    });
  } else {
    arr[1] = 1;
    arr[2] = 1;
    arr[3] = 1;
  }
  return arr;
}

function createTextbookExampleCells(): CellValue[] {
  const arr: CellValue[] = Array.from({ length: 16 }, () => 0);
  // Classic 4-var textbook K-Map: Σm(0,1,2,5,8,9,10) + Σd(4,14)
  [0, 1, 2, 5, 8, 9, 10].forEach((m) => {
    arr[m] = 1;
  });
  [4, 14].forEach((m) => {
    arr[m] = "X";
  });
  return arr;
}

function encodeKmapShareState(
  tab: StudioTab,
  varCount: VarCount,
  cells: CellValue[],
  exprInput: string
): string {
  const total = 1 << varCount;
  const cellStr = cells
    .slice(0, total)
    .map((c) => (c === 1 ? "1" : c === "X" ? "X" : "0"))
    .join("");
  if (tab === "expression") {
    return `e.${varCount}.${cellStr}.${encodeURIComponent(exprInput.slice(0, 200))}`;
  }
  return `k.${varCount}.${cellStr}`;
}

function decodeKmapShareHash(hash: string): {
  tab: StudioTab;
  varCount: VarCount;
  cells: CellValue[];
  exprInput?: string;
} | null {
  try {
    const match = /^#s=(.+)$/.exec(hash.trim());
    if (!match) return null;
    const parts = match[1].split(".");
    if (parts.length < 3) return null;

    const mode = parts[0];
    if (mode !== "k" && mode !== "e") return null;

    const parsedVarCount = Number(parts[1]);
    if (parsedVarCount !== 2 && parsedVarCount !== 3 && parsedVarCount !== 4) {
      return null;
    }

    const expectedLen = 1 << parsedVarCount;
    const cellStr = parts[2];
    if (cellStr.length !== expectedLen || !/^[01X]+$/.test(cellStr)) {
      return null;
    }

    const parsedCells: CellValue[] = cellStr
      .split("")
      .map((ch) => (ch === "1" ? 1 : ch === "X" ? "X" : 0));

    if (mode === "k") {
      if (parts.length !== 3) return null;
      return {
        tab: "kmap",
        varCount: parsedVarCount,
        cells: parsedCells,
      };
    }

    const encodedExpr = parts.slice(3).join(".");
    const decodedExpr = decodeURIComponent(encodedExpr).slice(0, 200);
    return {
      tab: "expression",
      varCount: parsedVarCount,
      cells: parsedCells,
      exprInput: decodedExpr || "A'B + C(A ^ B)",
    };
  } catch {
    return null;
  }
}

export default function KmapBooleanStudioTool() {
  const [activeTab, setActiveTab] = useState<StudioTab>("kmap");
  const [varCount, setVarCount] = useState<VarCount>(4);
  const [cells, setCells] = useState<CellValue[]>(() => createDefaultCells(4));
  const [hoveredGroupIdx, setHoveredGroupIdx] = useState<number | null>(null);
  const [copiedSop, setCopiedSop] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [exprInput, setExprInput] = useState("A'B + C(A ^ B)");

  useEffect(() => {
    const hydrateFromHash = () => {
      const parsed = decodeKmapShareHash(window.location.hash);
      if (!parsed) return;
      setActiveTab(parsed.tab);
      setVarCount(parsed.varCount);
      setCells(parsed.cells);
      setHoveredGroupIdx(null);
      if (parsed.exprInput !== undefined) {
        setExprInput(parsed.exprInput);
      }
    };

    const timer = window.setTimeout(hydrateFromHash, 0);
    window.addEventListener("hashchange", hydrateFromHash);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", hydrateFromHash);
    };
  }, []);

  const handleTryExample = () => {
    setActiveTab("kmap");
    setVarCount(4);
    setCells(createTextbookExampleCells());
    setHoveredGroupIdx(null);
  };

  const handleCopyShareLink = async () => {
    try {
      const encoded = encodeKmapShareState(activeTab, varCount, cells, exprInput);
      const hash = `#s=${encoded}`;
      const shareUrl = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
      try {
        window.history.replaceState(null, "", hash);
      } catch {
        // Ignore history restrictions
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
  };

  const handleChangeVarCount = (nextCount: VarCount) => {
    setVarCount(nextCount);
    setCells(createDefaultCells(nextCount));
    setHoveredGroupIdx(null);
  };

  const cycleCell = (minterm: number) => {
    setCells((prev) => {
      const next = [...prev];
      const cur = next[minterm];
      next[minterm] = cur === 0 ? 1 : cur === 1 ? "X" : 0;
      return next;
    });
  };

  const handleReset = () => {
    setCells(Array.from({ length: 1 << varCount }, () => 0));
  };

  const handleAllOnes = () => {
    setCells(Array.from({ length: 1 << varCount }, () => 1));
  };

  const handleRandom = () => {
    const total = 1 << varCount;
    const next: CellValue[] = Array.from({ length: total }, () => {
      const r = Math.random();
      if (r < 0.45) return 0;
      if (r < 0.85) return 1;
      return "X";
    });
    setCells(next);
  };

  const solved = useMemo(
    () => solveQuineMcCluskey(cells, varCount),
    [cells, varCount]
  );

  const rowBits = varCount === 4 ? 2 : 1;
  const colBits = varCount === 2 ? 1 : 2;
  const rowCodes = grayCodes(rowBits);
  const colCodes = grayCodes(colBits);
  const rowLabel = varCount === 4 ? "AB" : "A";
  const colLabel = varCount === 2 ? "B" : varCount === 3 ? "BC" : "CD";

  const handleCopySop = async () => {
    try {
      await navigator.clipboard.writeText(`F = ${solved.expression}`);
      setCopiedSop(true);
      window.setTimeout(() => setCopiedSop(false), 1500);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  // --- Tab 2: Expression to Truth Table ---
  const parsedExpr = useMemo(() => parseBooleanExpression(exprInput), [exprInput]);

  const truthTable = useMemo(() => {
    if (!parsedExpr.ast) return null;
    // Determine how many variables to display (at least 2, up to highest variable letter used)
    const maxVarIdx = parsedExpr.vars.reduce(
      (max, name) => Math.max(max, VAR_NAMES.indexOf(name as (typeof VAR_NAMES)[number])),
      1
    );
    const count = Math.min(4, Math.max(2, maxVarIdx + 1)) as VarCount;
    const usedVars = VAR_NAMES.slice(0, count);
    const totalRows = 1 << count;

    const rows: Array<{ minterm: number; bits: number[]; output: 0 | 1 }> = [];
    const minterms: number[] = [];

    for (let m = 0; m < totalRows; m++) {
      const env: Record<string, boolean> = {};
      const bits: number[] = [];
      for (let i = 0; i < count; i++) {
        const bit = (m >> (count - 1 - i)) & 1;
        bits.push(bit);
        env[usedVars[i]] = bit === 1;
      }
      const out: 0 | 1 = evalAst(parsedExpr.ast, env) ? 1 : 0;
      rows.push({ minterm: m, bits, output: out });
      if (out === 1) minterms.push(m);
    }

    return { count, usedVars, rows, minterms };
  }, [parsedExpr]);

  const handleLoadIntoKmap = () => {
    if (!truthTable) return;
    setVarCount(truthTable.count);
    setCells(truthTable.rows.map((r) => r.output));
    setHoveredGroupIdx(null);
    setActiveTab("kmap");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="K-Map and Boolean studio tabs"
          className="no-scrollbar flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-xl border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900"
        >
          {(
            [
              { id: "kmap", label: "Interactive K-Map", icon: Grid3x3 },
              { id: "expression", label: "Expression → Truth Table", icon: TableIcon },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-all",
                  active
                    ? "bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50"
                    : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTryExample}
            title="Load textbook 4-variable K-Map: Σm(0,1,2,5,8,9,10) + Σd(4,14)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            Try Example
          </button>

          <button
            type="button"
            onClick={handleCopyShareLink}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
              copiedLink
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            )}
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Link copied!
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5" />
                Copy Share Link
              </>
            )}
          </button>
        </div>
      </div>

      {/* TAB 1: INTERACTIVE K-MAP */}
      {activeTab === "kmap" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="no-scrollbar inline-flex max-w-full flex-nowrap overflow-x-auto whitespace-nowrap rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => handleChangeVarCount(cnt)}
                    className={cn(
                      "shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors",
                      varCount === cnt
                        ? "bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                    )}
                  >
                    {cnt} Variables
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleAllOnes}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  All 1
                </button>
                <button
                  type="button"
                  onClick={handleRandom}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Shuffle className="h-3 w-3" />
                  Random
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-zinc-200 bg-zinc-50/60 p-2.5 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950/50">
              <div className="mx-auto w-fit">
                <table className="border-separate border-spacing-1.5 sm:border-spacing-2">
                  <thead>
                    <tr>
                      <th className="p-1 text-right font-mono text-[11px] font-semibold whitespace-nowrap text-zinc-500 tabular-nums sm:p-2 sm:text-xs dark:text-zinc-400">
                        {rowLabel} \ {colLabel}
                      </th>
                      {colCodes.map((col) => (
                        <th
                          key={col}
                          className="pb-1 text-center font-mono text-[11px] font-semibold text-zinc-700 tabular-nums sm:text-xs dark:text-zinc-300"
                        >
                          {toBin(col, colBits)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rowCodes.map((row) => (
                      <tr key={row}>
                        <th className="pr-1 text-right font-mono text-[11px] font-semibold text-zinc-700 tabular-nums sm:pr-2 sm:text-xs dark:text-zinc-300">
                          {toBin(row, rowBits)}
                        </th>
                        {colCodes.map((col) => {
                          const minterm = (row << colBits) | col;
                          const val = cells[minterm];
                          const matchingGroupIndices = solved.groups
                            .map((g, idx) => (g.cells.includes(minterm) ? idx : -1))
                            .filter((idx) => idx !== -1);

                          const activeGroupIdx =
                            hoveredGroupIdx !== null &&
                            matchingGroupIndices.includes(hoveredGroupIdx)
                              ? hoveredGroupIdx
                              : matchingGroupIndices[0] ?? null;

                          const dimmed =
                            hoveredGroupIdx !== null &&
                            !matchingGroupIndices.includes(hoveredGroupIdx);

                          const groupStyle =
                            activeGroupIdx !== null
                              ? GROUP_COLORS[activeGroupIdx % GROUP_COLORS.length]
                              : null;

                          return (
                            <td key={col} className="p-0">
                              <button
                                type="button"
                                onClick={() => cycleCell(minterm)}
                                aria-label={`Minterm ${minterm}, value ${val}. Click to cycle.`}
                                className={cn(
                                  "relative flex h-12 min-h-[48px] w-12 min-w-[48px] flex-col items-center justify-center rounded-xl border-2 font-mono tabular-nums transition-all active:scale-95 sm:h-18 sm:w-18",
                                  groupStyle
                                    ? cn(groupStyle.border, groupStyle.bg)
                                    : "border-zinc-200 bg-white hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600",
                                  dimmed && "opacity-40"
                                )}
                              >
                                <span className="absolute top-0.5 left-1 font-mono text-[8px] font-medium text-zinc-400 tabular-nums sm:top-1 sm:left-1.5 sm:text-[9px] dark:text-zinc-500">
                                  m{minterm}
                                </span>

                                <span
                                  className={cn(
                                    "text-base font-bold tabular-nums sm:text-lg",
                                    val === 1
                                      ? "text-zinc-950 dark:text-zinc-50"
                                      : val === "X"
                                        ? "text-amber-600 dark:text-amber-400"
                                        : "text-zinc-400 dark:text-zinc-600"
                                  )}
                                >
                                  {val}
                                </span>

                                {matchingGroupIndices.length > 0 ? (
                                  <span className="absolute right-1 bottom-0.5 flex gap-0.5 sm:right-1.5 sm:bottom-1">
                                    {matchingGroupIndices.slice(0, 4).map((gIdx) => (
                                      <span
                                        key={gIdx}
                                        className={cn(
                                          "h-1.5 w-1.5 rounded-full",
                                          GROUP_COLORS[gIdx % GROUP_COLORS.length].dot
                                        )}
                                      />
                                    ))}
                                  </span>
                                ) : null}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="mt-3 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                Click any cell to cycle <span className="font-mono font-semibold">0 → 1 → X</span>{" "}
                (Don&apos;t Care). Colored borders &amp; dots highlight minimal prime implicant groups.
              </p>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-zinc-900 bg-zinc-950 p-5 text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-950">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider uppercase opacity-70">
                  Minimized SOP Expression
                </span>
                <button
                  type="button"
                  onClick={handleCopySop}
                  className="inline-flex items-center gap-1 rounded-md border border-white/20 px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-white/10 dark:border-zinc-900/20 dark:hover:bg-zinc-900/10"
                >
                  {copiedSop ? (
                    <>
                      <Check className="h-3 w-3" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <div className="mt-2 break-words font-mono text-xl font-bold tracking-tight sm:text-2xl">
                F({VAR_NAMES.slice(0, varCount).join(",")}) = {solved.expression}
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
              <h3 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                Minimal Groups (<span className="font-mono tabular-nums">{solved.groups.length}</span>)
              </h3>
              {solved.groups.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No 1-cells selected. Click K-Map cells to form prime implicant groups.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {solved.groups.map((group, idx) => {
                    const color = GROUP_COLORS[idx % GROUP_COLORS.length];
                    return (
                      <button
                        key={`${group.pattern}-${idx}`}
                        type="button"
                        onMouseEnter={() => setHoveredGroupIdx(idx)}
                        onMouseLeave={() => setHoveredGroupIdx(null)}
                        onFocus={() => setHoveredGroupIdx(idx)}
                        onBlur={() => setHoveredGroupIdx(null)}
                        className={cn(
                          "inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums transition-transform hover:scale-[1.02]",
                          color.badge
                        )}
                      >
                        <span className={cn("h-2 w-2 rounded-full", color.dot)} />
                        <span>{group.term}</span>
                        <span className="text-[10px] opacity-75 tabular-nums">
                          ({group.cells.map((c) => `m${c}`).join(",")})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {solved.groups.length > 0 ? (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Hover or focus a term chip to isolate its group on the K-Map.
                </p>
              ) : null}
            </div>

            <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 font-mono text-xs tabular-nums dark:border-zinc-800 dark:bg-zinc-950/60">
              <div>
                <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                  Minterms Σm:{" "}
                </span>
                <span className="text-zinc-900 dark:text-zinc-100">
                  {solved.minterms.length > 0
                    ? `Σm(${solved.minterms.join(", ")})`
                    : "∅"}
                </span>
              </div>
              <div>
                <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                  Don&apos;t-Cares Σd:{" "}
                </span>
                <span className="text-amber-700 dark:text-amber-400">
                  {solved.dontCares.length > 0
                    ? `Σd(${solved.dontCares.join(", ")})`
                    : "∅"}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: BOOLEAN EXPRESSION TO TRUTH TABLE */
        <div className="space-y-5">
          <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="bool-expr-input"
                className="text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Boolean Expression (Variables A, B, C, D)
              </label>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                Operators: + | (OR) · * &amp; (AND) · ^ (XOR) · &apos; ! ~ (NOT)
              </span>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                id="bool-expr-input"
                type="text"
                value={exprInput}
                onChange={(event) => setExprInput(event.target.value)}
                placeholder="e.g. A'B + C(A ^ B) or (A & B) | !C"
                className="min-h-[42px] w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 font-mono text-base font-semibold text-zinc-950 focus:border-zinc-400 focus:outline-none sm:min-h-[38px] sm:text-sm dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
              />
              <button
                type="button"
                disabled={!truthTable}
                onClick={handleLoadIntoKmap}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-[38px] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                Load into K-Map
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Try:
              </span>
              {EXAMPLE_EXPRESSIONS.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setExprInput(example)}
                  className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {example}
                </button>
              ))}
            </div>

            {parsedExpr.error ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {parsedExpr.error}
              </p>
            ) : null}
          </div>

          {truthTable ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-3 font-mono text-xs tabular-nums dark:border-zinc-800 dark:bg-zinc-900/50">
                <div>
                  <span className="font-semibold text-zinc-500 dark:text-zinc-400">
                    Minterms:{" "}
                  </span>
                  <span className="font-semibold text-zinc-950 dark:text-zinc-50">
                    {truthTable.minterms.length > 0
                      ? `Σm(${truthTable.minterms.join(", ")})`
                      : "None (Always 0)"}
                  </span>
                </div>
                <span className="font-mono text-zinc-500 tabular-nums dark:text-zinc-400">
                  {truthTable.minterms.length} / {truthTable.rows.length} rows TRUE
                </span>
              </div>

              <div className="max-h-[420px] overflow-x-auto overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
                <table className="w-full border-collapse text-center font-mono text-xs tabular-nums">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-zinc-200 bg-zinc-50/95 text-zinc-600 backdrop-blur-xs dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-400">
                      <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Minterm</th>
                      {truthTable.usedVars.map((v) => (
                        <th key={v} className="px-3 py-2.5 font-semibold">
                          {v}
                        </th>
                      ))}
                      <th className="px-4 py-2.5 font-semibold text-zinc-950 dark:text-zinc-50">
                        F
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                    {truthTable.rows.map((row) => (
                      <tr
                        key={row.minterm}
                        className={cn(
                          row.output === 1
                            ? "bg-emerald-50/50 dark:bg-emerald-950/20"
                            : "bg-white dark:bg-zinc-950/40"
                        )}
                      >
                        <td className="px-3 py-2 text-zinc-500 dark:text-zinc-400">
                          m{row.minterm}
                        </td>
                        {row.bits.map((b, i) => (
                          <td
                            key={i}
                            className="px-3 py-2 text-zinc-700 dark:text-zinc-300"
                          >
                            {b}
                          </td>
                        ))}
                        <td
                          className={cn(
                            "px-4 py-2 font-bold",
                            row.output === 1
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-zinc-400 dark:text-zinc-600"
                          )}
                        >
                          {row.output}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
