import { Product } from '../types';
import {
  QUANTITY_UNIT_OPTIONS,
  formatUnitLabel,
  validateUnitConversion,
} from './unitConverter';
import { roundMoney } from './saleReceiptBuilder';

export type QuickOrderLineStatus =
  | 'matched'
  | 'missing_quantity'
  | 'ambiguous'
  | 'invalid_unit'
  | 'insufficient_stock'
  | 'unmatched'
  | 'invalid_format';

export interface QuickOrderSuggestion {
  product: Product;
  confidence: number;
  matchReason: string;
}

export interface ParsedQuickOrderLine {
  lineId: string;
  lineNumber: number;
  rawLine: string;
  parsedName: string;
  quantity: number;
  requestedUnit?: string;
  matchedProduct: Product | null;
  matchConfidence: number;
  matchReason?: string;
  suggestions: QuickOrderSuggestion[];
  effectiveUnit: string;
  unitValid: boolean;
  unitError?: string;
  unitPrice: number;
  lineTotal: number;
  availableStock: number;
  baseQuantityRequested: number;
  cumulativeBaseRequested: number;
  status: QuickOrderLineStatus;
  statusMessage: string;
}

const KNOWN_UNIT_ALIASES: Record<string, string> = {
  pc: 'Pcs',
  pcs: 'Pcs',
  piece: 'Pcs',
  pieces: 'Pcs',
  doz: 'Dozen (12 Pcs)',
  dozen: 'Dozen (12 Pcs)',
  dozens: 'Dozen (12 Pcs)',
  pack: 'Pack',
  packs: 'Pack',
  pkt: 'Pack',
  pkts: 'Pack',
  packet: 'Pack',
  packets: 'Pack',
  roll: 'Roll',
  rolls: 'Roll',
  carton: 'Carton',
  cartons: 'Carton',
  ctn: 'Carton',
  ctns: 'Carton',
  yard: 'Yard',
  yards: 'Yard',
  yd: 'Yard',
  yds: 'Yard',
  meter: 'Meter',
  meters: 'Meter',
  metre: 'Meter',
  metres: 'Meter',
  m: 'Meter',
  gram: 'Grams',
  grams: 'Grams',
  gm: 'Grams',
  gms: 'Grams',
  g: 'Grams',
};

/**
 * Domain-specific abbreviations and common spelling equivalents in tailoring / haberdashery shops.
 * Canonical keys preserve product identity without inventing new products.
 */
const TOKEN_SYNONYMS: Record<string, string> = {
  zipper: 'zip',
  zippers: 'zip',
  zips: 'zip',
  ziper: 'zip',
  zipers: 'zip',
  btn: 'button',
  btns: 'button',
  butn: 'button',
  buttons: 'button',
  trd: 'thread',
  thd: 'thread',
  threads: 'thread',
  lin: 'lining',
  linn: 'lining',
  linning: 'lining',
  cot: 'cotton',
  cttn: 'cotton',
  cotn: 'cotton',
  bais: 'bias',
  elst: 'elastic',
  elast: 'elastic',
  ndl: 'needle',
  needles: 'needle',
  scis: 'scissors',
  vel: 'velcro',
  sat: 'satin',
  chif: 'chiffon',
  broc: 'brocade',
  atiko: 'atiku',
  toybo: 'toyobo',
  toyo: 'toyobo',
  babba: 'baba',
  karami: 'karami',
  qarami: 'karami',
  shink: 'shing',
  shnk: 'shing',
};

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/[^a-z0-9./+\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactAlnum(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function collapseRepeats(value: string): string {
  return value.replace(/([a-z])\1+/g, '$1');
}

function singularizeToken(token: string): string {
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function canonicalizeToken(token: string): string {
  const lower = token.toLowerCase().trim();
  if (!lower) return '';
  if (TOKEN_SYNONYMS[lower]) return TOKEN_SYNONYMS[lower];
  const singular = singularizeToken(lower);
  if (TOKEN_SYNONYMS[singular]) return TOKEN_SYNONYMS[singular];
  const collapsed = collapseRepeats(singular);
  if (TOKEN_SYNONYMS[collapsed]) return TOKEN_SYNONYMS[collapsed];
  return singular;
}

function tokenize(value: string): string[] {
  const norm = normalizeText(value).replace(/[/-]/g, ' ');
  return norm
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function isNumericToken(token: string): boolean {
  return /^\d+(?:\.\d+)?$/.test(token);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function isOrderedSubsequence(shorter: string, longer: string): boolean {
  if (shorter.length < 3 || shorter.length >= longer.length) return false;
  if (shorter[0] !== longer[0]) return false;
  let si = 0;
  for (let li = 0; li < longer.length && si < shorter.length; li++) {
    if (shorter[si] === longer[li]) si++;
  }
  return si === shorter.length;
}

function stripWhatsAppDecorators(raw: string): string {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^[\u2022\u25CF\u25CB\u25AA\u2713\u2714\u2705•*‣◦–—-]+\s*/, '');
  cleaned = cleaned.replace(/^\d{1,3}[.)]\s+/, '');
  return cleaned.trim();
}

function extractUnitFromSuffix(rawUnit?: string): string | undefined {
  if (!rawUnit) return undefined;
  const key = rawUnit.toLowerCase().replace(/[^a-z]/g, '');
  if (!key) return undefined;
  if (KNOWN_UNIT_ALIASES[key]) return KNOWN_UNIT_ALIASES[key];
  const exactOption = QUANTITY_UNIT_OPTIONS.find(
    (opt) => opt.toLowerCase() === rawUnit.trim().toLowerCase()
  );
  return exactOption;
}

function parseQtyAndUnit(qtyExpr: string): { qty: number; unit?: string } | null {
  const cleaned = qtyExpr
    .trim()
    .replace(/^[x×*]\s*/i, '')
    .replace(/\s*[x×*]$/i, '')
    .replace(/\.+$/, '')
    .trim();

  const spaced = cleaned.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+(?:\s*\([^)]+\))?)?$/);
  if (!spaced) return null;
  const qty = parseFloat(spaced[1]);
  if (!Number.isFinite(qty) || qty <= 0) return null;
  if (!spaced[2]) return { qty };

  const unit = extractUnitFromSuffix(spaced[2]);
  if (!unit) return null;
  return { qty, unit };
}

/**
 * Evaluates a candidate Firestore product against the customer's query string.
 * Returns { score: [0, 1], reason: human-readable match explanation }.
 */
export function evaluateProductMatch(
  query: string,
  product: Product
): { score: number; reason: string } {
  const normQuery = normalizeText(query);
  if (!normQuery) return { score: 0, reason: '' };

  const prodNameNorm = normalizeText(product.name || '');
  const prodColourNorm = normalizeText(product.colour || '');
  const prodSkuNorm = normalizeText(product.sku || '');
  const combinedNorm = normalizeText(
    [product.name, product.colour].filter(Boolean).join(' ')
  );

  // 1. Exact case-insensitive match
  if (normQuery === combinedNorm || (prodSkuNorm && normQuery === prodSkuNorm)) {
    return { score: 1.0, reason: 'Exact match' };
  }
  if (normQuery === prodNameNorm) {
    return {
      score: prodColourNorm ? 0.94 : 1.0,
      reason: prodColourNorm ? 'Name match (colour variant)' : 'Exact match',
    };
  }

  // 2. Whitespace & punctuation-insensitive exact match ("Zip shing" === "ZipShing" / "Zip-Shing")
  const compactQuery = compactAlnum(normQuery);
  const compactProd = compactAlnum(prodNameNorm);
  const compactCombined = compactAlnum(combinedNorm);

  if (compactQuery && (compactQuery === compactCombined || compactQuery === compactProd)) {
    return {
      score: compactQuery === compactProd && prodColourNorm ? 0.92 : 0.98,
      reason: 'Exact match (spacing normalized)',
    };
  }

  // 3. Double-letter / spelling-normalized full comparison ("Zare babba" === "Zare Baba")
  const skeletonQuery = collapseRepeats(compactQuery);
  const skeletonProd = collapseRepeats(compactProd);
  const skeletonCombined = collapseRepeats(compactCombined);
  if (
    skeletonQuery.length >= 4 &&
    (skeletonQuery === skeletonCombined || skeletonQuery === skeletonProd)
  ) {
    return {
      score: skeletonQuery === skeletonProd && prodColourNorm ? 0.9 : 0.95,
      reason: 'Spelling variation match',
    };
  }

  const rawQueryTokens = tokenize(query);
  const rawProdTokens = tokenize(
    [product.name, product.colour, product.sku].filter(Boolean).join(' ')
  );
  const rawNameTokens = tokenize(product.name || '');

  const queryTokens = rawQueryTokens.map(canonicalizeToken).filter(Boolean);
  const prodTokens = rawProdTokens.map(canonicalizeToken).filter(Boolean);
  const nameTokens = rawNameTokens.map(canonicalizeToken).filter(Boolean);

  if (queryTokens.length === 0 || prodTokens.length === 0) {
    return { score: 0, reason: '' };
  }

  // Exact canonicalized token equality (e.g. "Zipper 24" -> ["zip", "24"] === "Zip 24")
  if (
    queryTokens.length === nameTokens.length &&
    queryTokens.every((qt, i) => qt === nameTokens[i])
  ) {
    return {
      score: prodColourNorm ? 0.91 : 0.96,
      reason: 'Abbreviation / synonym match',
    };
  }
  if (
    queryTokens.length === prodTokens.length &&
    queryTokens.every((qt, i) => qt === prodTokens[i])
  ) {
    return { score: 0.96, reason: 'Abbreviation / synonym match' };
  }

  // Enforce strict numeric token fidelity ("Zip 24" must NEVER falsely match "Zip 18")
  const queryNumbers = queryTokens.filter(isNumericToken);
  const prodNumbers = prodTokens.filter(isNumericToken);
  for (const qNum of queryNumbers) {
    if (!prodNumbers.includes(qNum)) {
      return { score: 0.08, reason: '' };
    }
  }
  const extraProdNumbers = prodNumbers.filter((n) => !queryNumbers.includes(n));

  let matchedWeight = 0;
  let usedFuzzy = false;
  let usedPartial = false;

  for (const qt of queryTokens) {
    if (prodTokens.includes(qt)) {
      matchedWeight += 1.0;
      continue;
    }

    const qtSkeleton = collapseRepeats(qt);
    const skeletonHit = prodTokens.some(
      (pt) => !isNumericToken(pt) && collapseRepeats(pt) === qtSkeleton && qtSkeleton.length >= 3
    );
    if (skeletonHit) {
      matchedWeight += 0.94;
      usedFuzzy = true;
      continue;
    }

    if (
      qt.length >= 3 &&
      prodTokens.some((pt) => !isNumericToken(pt) && (pt.startsWith(qt) || qt.startsWith(pt)))
    ) {
      matchedWeight += 0.88;
      usedPartial = true;
      continue;
    }

    if (
      qt.length >= 3 &&
      prodTokens.some((pt) => !isNumericToken(pt) && isOrderedSubsequence(qt, pt))
    ) {
      matchedWeight += 0.82;
      usedPartial = true;
      continue;
    }

    if (qt.length >= 4) {
      let bestSim = 0;
      for (const pt of prodTokens) {
        if (isNumericToken(pt)) continue;
        const maxLen = Math.max(qt.length, pt.length);
        const dist = levenshtein(qt, pt);
        const maxAllowed = maxLen >= 7 || (maxLen >= 5 && qt[0] === pt[0]) ? 2 : 1;
        if (dist <= maxAllowed && !(maxLen <= 5 && dist >= 2)) {
          bestSim = Math.max(bestSim, 1 - dist / maxLen);
        }
      }
      if (bestSim >= 0.65) {
        matchedWeight += bestSim * 0.86;
        usedFuzzy = true;
      }
    }
  }

  const queryCoverage = matchedWeight / queryTokens.length;

  let compactSim = 0;
  if (compactQuery.length >= 4 && compactProd.length >= 4) {
    if (compactProd.includes(compactQuery) || compactQuery.includes(compactProd)) {
      const ratio =
        Math.min(compactQuery.length, compactProd.length) /
        Math.max(compactQuery.length, compactProd.length);
      compactSim = 0.72 + ratio * 0.2;
    } else {
      const maxCompact = Math.max(compactQuery.length, compactProd.length);
      const dist = levenshtein(compactQuery, compactProd);
      if (dist <= 2 && maxCompact >= 6 && (dist === 1 || compactQuery[0] === compactProd[0])) {
        compactSim = Math.max(compactSim, 1 - dist / maxCompact);
      }
    }
  }

  if (queryCoverage < 0.5 && compactSim < 0.6) {
    return { score: Math.max(queryCoverage * 0.45, compactSim * 0.5), reason: '' };
  }

  const canonicalQueryFlat = queryTokens.join(' ');
  const canonicalProdFlat = nameTokens.join(' ');
  const isTokenSubset =
    queryTokens.length < nameTokens.length &&
    queryCoverage >= 0.92 &&
    extraProdNumbers.length === 0;

  const precisionRatio = Math.min(
    1,
    matchedWeight / Math.max(nameTokens.length, queryTokens.length)
  );
  const substringBonus =
    canonicalProdFlat.includes(canonicalQueryFlat) ||
    canonicalQueryFlat.includes(canonicalProdFlat) ||
    compactProd.includes(compactQuery)
      ? 0.08
      : 0;
  const subsetBoost = isTokenSubset ? 0.06 : 0;
  const extraNumPenalty = extraProdNumbers.length > 0 ? 0.04 * extraProdNumbers.length : 0;

  const tokenScore =
    queryCoverage * 0.72 +
    precisionRatio * 0.18 +
    substringBonus +
    subsetBoost -
    extraNumPenalty;

  // Partial / typo / uncertain fuzzy matches MUST stay below 0.94 so they always require user confirmation
  const isUncertainFuzzy =
    usedFuzzy || usedPartial || nameTokens.length > queryTokens.length || extraProdNumbers.length > 0;
  const maxAllowedScore = isUncertainFuzzy ? 0.89 : 0.93;
  const finalScore = Math.max(0, Math.min(maxAllowedScore, Math.max(tokenScore, compactSim)));

  let reason = 'Similar inventory name';
  if (usedFuzzy) reason = 'Possible typo / spelling match — confirm';
  else if (isTokenSubset || usedPartial) reason = 'Partial name match — confirm';
  else if (queryCoverage >= 0.95) reason = 'Keyword match — confirm';

  return { score: finalScore, reason };
}

export function scoreProductMatch(query: string, product: Product): number {
  return evaluateProductMatch(query, product).score;
}

/**
 * Only exact, spacing-normalized exact, exact synonym token match, or full spelling-skeleton matches
 * (>= 0.94) may auto-select. Any uncertain fuzzy/partial/typo match (< 0.94) MUST present
 * suggestions and require explicit user confirmation.
 */
const AUTO_SELECT_MIN_CONFIDENCE = 0.94;
const AMBIGUITY_MARGIN = 0.10;
const SUGGESTION_MIN_CONFIDENCE = 0.48;
const AMBIGUOUS_CANDIDATE_MIN_CONFIDENCE = 0.52;

export interface SmartMatchResult {
  product: Product | null;
  confidence: number;
  matchReason: string;
  isAmbiguous: boolean;
  suggestions: QuickOrderSuggestion[];
}

export function findSmartProductMatches(
  query: string,
  products: Product[],
  maxSuggestions = 5
): SmartMatchResult {
  if (!query.trim() || products.length === 0) {
    return {
      product: null,
      confidence: 0,
      matchReason: '',
      isAmbiguous: false,
      suggestions: [],
    };
  }

  const scored: QuickOrderSuggestion[] = [];
  for (const product of products) {
    const { score, reason } = evaluateProductMatch(query, product);
    if (score >= SUGGESTION_MIN_CONFIDENCE) {
      scored.push({
        product,
        confidence: score,
        matchReason: reason || 'Closest match',
      });
    }
  }

  scored.sort((a, b) => {
    if (Math.abs(b.confidence - a.confidence) > 0.005) {
      return b.confidence - a.confidence;
    }
    return (b.product.quantity > 0 ? 1 : 0) - (a.product.quantity > 0 ? 1 : 0);
  });

  const suggestions = scored.slice(0, maxSuggestions);
  if (suggestions.length === 0) {
    return {
      product: null,
      confidence: 0,
      matchReason: '',
      isAmbiguous: false,
      suggestions: [],
    };
  }

  const top = suggestions[0];
  const second = suggestions[1];

  const hasCloseRival =
    Boolean(second) &&
    second.confidence >= 0.65 &&
    !(top.confidence >= 0.99 && second.confidence <= 0.96) &&
    top.confidence - second.confidence < AMBIGUITY_MARGIN;

  if (top.confidence >= AUTO_SELECT_MIN_CONFIDENCE && !hasCloseRival) {
    return {
      product: top.product,
      confidence: top.confidence,
      matchReason: top.matchReason,
      isAmbiguous: false,
      suggestions,
    };
  }

  if (top.confidence >= AMBIGUOUS_CANDIDATE_MIN_CONFIDENCE) {
    return {
      product: null,
      confidence: top.confidence,
      matchReason: hasCloseRival
        ? 'Multiple similar products found — select one'
        : 'Fuzzy / partial match — confirm product',
      isAmbiguous: true,
      suggestions,
    };
  }

  return {
    product: null,
    confidence: top.confidence,
    matchReason: '',
    isAmbiguous: false,
    suggestions,
  };
}

export function findBestProductMatch(
  query: string,
  products: Product[]
): { product: Product | null; confidence: number } {
  const smart = findSmartProductMatches(query, products);
  return { product: smart.product, confidence: smart.confidence };
}

/**
 * Parses a single WhatsApp order line into { name, quantity, unit, validFormat }.
 * NEVER invents or assumes a missing quantity — lines without an explicit positive quantity
 * always return `quantity: 0, validFormat: false`.
 */
export function parseQuickOrderLineText(
  rawLine: string,
  products: Product[]
): { name: string; quantity: number; unit?: string; validFormat: boolean } {
  const cleaned = stripWhatsAppDecorators(rawLine);
  if (!cleaned) {
    return { name: '', quantity: 0, validFormat: false };
  }

  // 1. Explicit separator formats: "Product Name - 10", "Product Name : 10", "Product Name = 10", "Product Name × 10", "Product Name, 10"
  const sepMatch = cleaned.match(
    /^(.+?)\s*(?:-|–|—|:|=|\||,|×|\*|\bx\b)\s*([x×*]?\s*\d+(?:\.\d+)?(?:\s*[a-zA-Z.]+)?)\s*$/i
  );
  if (sepMatch) {
    const namePart = sepMatch[1].trim();
    const qtyParsed = parseQtyAndUnit(sepMatch[2]);
    if (namePart && qtyParsed) {
      return {
        name: namePart,
        quantity: qtyParsed.qty,
        unit: qtyParsed.unit,
        validFormat: true,
      };
    }
  }

  // 2. Quantity-first with unit or multiplier: "10x Zip 24", "10 pcs Zip 24", "3 yards Toyobo", "5 - Toyobo", "250g Zare babba"
  const qtyFirstUnitCompactMatch = cleaned.match(
    /^(\d+(?:\.\d+)?)\s*([a-zA-Z]+\.?)\s+(?:of\s+)?(.+)$/i
  );
  if (qtyFirstUnitCompactMatch) {
    const qty = parseFloat(qtyFirstUnitCompactMatch[1]);
    const maybeUnit = extractUnitFromSuffix(qtyFirstUnitCompactMatch[2]);
    const rest = qtyFirstUnitCompactMatch[3].trim();
    if (Number.isFinite(qty) && qty > 0 && maybeUnit && rest) {
      return { name: rest, quantity: qty, unit: maybeUnit, validFormat: true };
    }
  }

  const qtyFirstSepMatch = cleaned.match(
    /^(\d+(?:\.\d+)?)\s*(?:x|×|\*|-|–|—|:)\s*(.+)$/i
  );
  if (qtyFirstSepMatch) {
    const qty = parseFloat(qtyFirstSepMatch[1]);
    const rest = qtyFirstSepMatch[2].trim();
    if (Number.isFinite(qty) && qty > 0 && rest) {
      const unitLead = rest.match(/^([a-zA-Z]+\.?)\s+(?:of\s+)?(.+)$/);
      const unit = unitLead ? extractUnitFromSuffix(unitLead[1]) : undefined;
      if (unit && unitLead?.[2]?.trim()) {
        return { name: unitLead[2].trim(), quantity: qty, unit, validFormat: true };
      }
      return { name: rest, quantity: qty, validFormat: true };
    }
  }

  // 3. Trailing quantity with unit word: "Toyobo 1 yard", "Zip 2 pcs", "Zip 24 10pcs", "Zare babba 200g"
  const trailingUnitMatch = cleaned.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*([a-zA-Z]+\.?)$/);
  if (trailingUnitMatch) {
    const namePart = trailingUnitMatch[1].trim();
    const numToken = trailingUnitMatch[2];
    const qty = parseFloat(numToken);
    const unit = extractUnitFromSuffix(trailingUnitMatch[3]);
    if (namePart && Number.isFinite(qty) && qty > 0 && unit) {
      // Guard: if "<namePart> <numToken>" itself is an exact numbered product (e.g. "Zip 24" in "Zip 24 yards"),
      // treat <numToken> as part of the product name rather than a quantity.
      const combinedNameCandidate = `${namePart} ${numToken}`;
      const combinedMatch = findSmartProductMatches(combinedNameCandidate, products);
      const isNumberedProductWithoutQty = combinedMatch.confidence >= 0.94;
      if (!isNumberedProductWithoutQty) {
        return { name: namePart, quantity: qty, unit, validFormat: true };
      }
      return { name: combinedNameCandidate, quantity: 0, unit, validFormat: false };
    }
  }

  // 4. Space-separated trailing/leading number ONLY if full line doesn't match a numbered product name like "Zip 24"
  const fullSmart = findSmartProductMatches(cleaned, products);
  const fullIsStrongNumberedMatch =
    fullSmart.confidence >= 0.72 ||
    (fullSmart.suggestions[0] &&
      /\d/.test(cleaned) &&
      fullSmart.suggestions[0].confidence >= 0.65);

  if (!fullIsStrongNumberedMatch) {
    const trailingNumMatch = cleaned.match(/^(.+?)\s+(\d+(?:\.\d+)?)$/);
    if (trailingNumMatch) {
      const candidateName = trailingNumMatch[1].trim();
      const qty = parseFloat(trailingNumMatch[2]);
      if (candidateName && Number.isFinite(qty) && qty > 0) {
        const candidateSmart = findSmartProductMatches(candidateName, products);
        if (candidateSmart.product || candidateSmart.isAmbiguous || candidateSmart.suggestions.length > 0) {
          return { name: candidateName, quantity: qty, validFormat: true };
        }
      }
    }

    const leadingNumMatch = cleaned.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
    if (leadingNumMatch) {
      const qty = parseFloat(leadingNumMatch[1]);
      const candidateName = leadingNumMatch[2].trim();
      if (candidateName && Number.isFinite(qty) && qty > 0) {
        const candidateSmart = findSmartProductMatches(candidateName, products);
        if (candidateSmart.product || candidateSmart.isAmbiguous || candidateSmart.suggestions.length > 0) {
          return { name: candidateName, quantity: qty, validFormat: true };
        }
      }
    }
  }

  // 5. No numeric quantity present: check for trailing unit word (e.g. "Abaya yards", "Abaya - yards")
  // Extract the unit & clean product name, while keeping quantity strictly 0 (Missing Quantity).
  const trailingSepNoQty = cleaned.match(/^(.+?)\s*(?:-|–|—|:|=|\||,)\s*([a-zA-Z.]+)?$/);
  if (trailingSepNoQty) {
    const leftName = trailingSepNoQty[1].trim();
    const rightUnit = trailingSepNoQty[2] ? extractUnitFromSuffix(trailingSepNoQty[2]) : undefined;
    if (leftName && (!trailingSepNoQty[2] || rightUnit)) {
      return { name: leftName, quantity: 0, unit: rightUnit, validFormat: false };
    }
  }

  const trailingUnitOnlyMatch = cleaned.match(/^(.+?)\s+([a-zA-Z]+\.?)$/);
  if (trailingUnitOnlyMatch && fullSmart.confidence < 0.94) {
    let candidateName = trailingUnitOnlyMatch[1].trim();
    const maybeUnit = extractUnitFromSuffix(trailingUnitOnlyMatch[2]);
    if (candidateName && maybeUnit) {
      // Strip explicit 0/0.0 before unit if entered (e.g. "Abaya 0 yards" -> "Abaya", qty 0)
      candidateName = candidateName.replace(/\s+0(?:\.0+)?$/, '').trim();
      if (candidateName) {
        return { name: candidateName, quantity: 0, unit: maybeUnit, validFormat: false };
      }
    }
  }

  return { name: cleaned, quantity: 0, validFormat: false };
}

export interface QuickOrderLineOverride {
  productId?: string | null;
  quantity?: number;
  unit?: string;
}

function resolveEffectiveUnit(
  overrideUnit: string | undefined,
  parsedUnit: string | undefined,
  productUnit: string | undefined
): string {
  if (overrideUnit) return overrideUnit;
  if (parsedUnit) {
    if (productUnit && formatUnitLabel(parsedUnit) === formatUnitLabel(productUnit)) {
      return productUnit;
    }
    return parsedUnit;
  }
  return productUnit || 'Pcs';
}

/**
 * Parses multi-line WhatsApp order text, searches live Firestore inventory using smart fuzzy/synonym matching,
 * enforces explicit user confirmation for uncertain matches, validates unit conversions,
 * flags missing quantities without guessing, and checks stock & totals accurately.
 */
export function parseAndMatchQuickOrder(
  rawText: string,
  products: Product[],
  overrides: Record<string, QuickOrderLineOverride> = {},
  removedLineIds: Set<string> = new Set()
): ParsedQuickOrderLine[] {
  const lines = rawText.split(/\r?\n/);
  const draftRows: Omit<
    ParsedQuickOrderLine & { isAmbiguous: boolean },
    'cumulativeBaseRequested' | 'status' | 'statusMessage'
  >[] = [];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    const lineId = `qo-${idx}-${trimmed.toLowerCase()}`;
    if (removedLineIds.has(lineId)) return;

    const parsed = parseQuickOrderLineText(trimmed, products);
    const override = overrides[lineId];

    const smartMatch = parsed.name
      ? findSmartProductMatches(parsed.name, products)
      : { product: null, confidence: 0, matchReason: '', isAmbiguous: false, suggestions: [] };

    let matchedProduct: Product | null = null;
    let matchConfidence = smartMatch.confidence;
    let matchReason = smartMatch.matchReason;
    let isAmbiguous = false;

    if (override?.productId !== undefined) {
      if (override.productId) {
        matchedProduct = products.find((p) => p.id === override.productId) || null;
        matchConfidence = matchedProduct ? 1 : 0;
        matchReason = matchedProduct ? 'Confirmed from inventory' : '';
      }
      isAmbiguous = false;
    } else {
      matchedProduct = smartMatch.product;
      isAmbiguous = smartMatch.isAmbiguous;
    }

    const quantity =
      override?.quantity !== undefined && Number.isFinite(override.quantity)
        ? override.quantity
        : parsed.quantity;

    const effectiveUnit = resolveEffectiveUnit(
      override?.unit,
      parsed.unit,
      matchedProduct?.unit
    );

    const unitValidation = matchedProduct
      ? validateUnitConversion(effectiveUnit, matchedProduct.unit, matchedProduct.conversionSettings)
      : { isValid: true, multiplier: 1, canonicalSelectedUnit: effectiveUnit, canonicalBaseUnit: effectiveUnit };

    let unitPrice = 0;
    if (matchedProduct && matchedProduct.sellingPrice > 0 && unitValidation.isValid) {
      unitPrice = roundMoney(matchedProduct.sellingPrice * unitValidation.multiplier);
    }

    const lineTotal =
      quantity > 0 && unitPrice > 0 && unitValidation.isValid
        ? roundMoney(quantity * unitPrice)
        : 0;
    const availableStock = matchedProduct ? matchedProduct.quantity : 0;
    const baseQuantityRequested =
      matchedProduct && quantity > 0 && unitValidation.isValid
        ? quantity * unitValidation.multiplier
        : 0;

    draftRows.push({
      lineId,
      lineNumber: idx + 1,
      rawLine: trimmed,
      parsedName: parsed.name || trimmed,
      quantity,
      requestedUnit: parsed.unit,
      matchedProduct,
      matchConfidence,
      matchReason,
      suggestions: smartMatch.suggestions,
      effectiveUnit,
      unitValid: unitValidation.isValid,
      unitError: unitValidation.errorMessage,
      unitPrice,
      lineTotal,
      availableStock,
      baseQuantityRequested,
      isAmbiguous,
    });
  });

  const cumulativeByProduct = new Map<string, number>();
  for (const row of draftRows) {
    if (row.matchedProduct && row.baseQuantityRequested > 0 && row.unitValid) {
      const prev = cumulativeByProduct.get(row.matchedProduct.id) || 0;
      cumulativeByProduct.set(row.matchedProduct.id, prev + row.baseQuantityRequested);
    }
  }

  return draftRows.map(({ isAmbiguous, ...row }) => {
    if (row.quantity <= 0) {
      let msg = 'MISSING QUANTITY — Please enter quantity manually';
      if (!row.matchedProduct) {
        msg = isAmbiguous && row.suggestions.length > 0
          ? 'MISSING QUANTITY · Confirm matching product & enter quantity'
          : 'MISSING QUANTITY · Select product & enter quantity';
      } else if (!row.unitValid && row.unitError) {
        msg = `MISSING QUANTITY · ${row.unitError}`;
      }
      return {
        ...row,
        cumulativeBaseRequested: 0,
        status: 'missing_quantity',
        statusMessage: msg,
      };
    }

    if (!row.matchedProduct) {
      if (isAmbiguous && row.suggestions.length > 0) {
        return {
          ...row,
          cumulativeBaseRequested: 0,
          status: 'ambiguous',
          statusMessage:
            row.suggestions.length > 1
              ? 'Multiple or fuzzy matches found — select product to confirm'
              : 'Uncertain match found — please confirm product below',
        };
      }
      return {
        ...row,
        cumulativeBaseRequested: 0,
        status: 'unmatched',
        statusMessage:
          row.suggestions.length > 0
            ? 'No exact match — select a suggestion or inventory item'
            : 'Product not found in Firestore inventory',
      };
    }

    if (!row.unitValid) {
      return {
        ...row,
        cumulativeBaseRequested: 0,
        status: 'invalid_unit',
        statusMessage: row.unitError || 'Incompatible unit conversion',
      };
    }

    const cumulativeBase = cumulativeByProduct.get(row.matchedProduct.id) || row.baseQuantityRequested;
    const avail = row.matchedProduct.quantity;

    if (avail <= 0) {
      return {
        ...row,
        cumulativeBaseRequested: cumulativeBase,
        status: 'insufficient_stock',
        statusMessage: `Out of stock (0 ${row.matchedProduct.unit || 'units'} available)`,
      };
    }

    if (cumulativeBase > avail + 0.0001) {
      return {
        ...row,
        cumulativeBaseRequested: cumulativeBase,
        status: 'insufficient_stock',
        statusMessage:
          cumulativeBase > row.baseQuantityRequested + 0.0001
            ? `Combined order (${cumulativeBase}) exceeds stock (${avail} ${row.matchedProduct.unit || 'units'})`
            : `Insufficient stock (Available: ${avail} ${row.matchedProduct.unit || 'units'})`,
      };
    }

    return {
      ...row,
      cumulativeBaseRequested: cumulativeBase,
      status: 'matched',
      statusMessage: row.matchReason || 'Matched & in stock',
    };
  });
}
