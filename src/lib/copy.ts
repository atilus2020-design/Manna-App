// All user-facing strings (docs/design/content.md is the source of truth).
// Hard rule: never the word "safe". Keep strings here so they can be reviewed and translated.
import type { AllergenId, AllergyVerdict, OffProduct, RiskLevel } from "../types";

export const ALLERGEN_CHIP_ORDER: AllergenId[] = [
  "peanuts", "nuts", "milk", "eggs", "gluten", "soybeans", "sesame", "fish",
  "crustaceans", "molluscs", "mustard", "celery", "sulphites", "lupin",
];

export const ALLERGEN_CHIP_LABEL: Record<AllergenId, string> = {
  gluten: "Gluten", crustaceans: "Crustaceans", eggs: "Eggs", fish: "Fish", peanuts: "Peanuts",
  soybeans: "Soy", milk: "Milk", nuts: "Tree nuts", celery: "Celery", mustard: "Mustard",
  sesame: "Sesame", sulphites: "Sulphites", lupin: "Lupin", molluscs: "Molluscs",
};

export const ALLERGEN_WORD: Record<AllergenId, string> = {
  gluten: "gluten", crustaceans: "crustaceans", eggs: "eggs", fish: "fish", peanuts: "peanuts",
  soybeans: "soy", milk: "milk", nuts: "tree nuts", celery: "celery", mustard: "mustard",
  sesame: "sesame", sulphites: "sulphites", lupin: "lupin", molluscs: "molluscs",
};

/** "peanuts", "peanuts and milk", "peanuts, milk and eggs". */
export function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}
export const allergenList = (ids: AllergenId[]) => joinList(ids.map((id) => ALLERGEN_WORD[id]));

export const ODBL_URL = "https://opendatacommons.org/licenses/odbl/1-0/";
export const OFF_URL = "https://world.openfoodfacts.org/";

export const TEXT = {
  appName: "Manna",
  intro: {
    tagline: "Know what's in your food.",
    points: [
      "Scan a barcode to see what's inside",
      "Check it against your allergies",
      "Find a healthier choice",
    ],
    verse: "\u201CI will rain bread from heaven for you.\u201D",
    verseRef: "Exodus 16:4",
    continue: "Continue",
    tapHint: "or tap anywhere",
  },
  tabs: { scan: "Scan", history: "History", compare: "Compare", settings: "Settings" },
  mainNav: "Main",
  skipToContent: "Skip to content",
  alwaysCheck: "Always check the package label.",
  notMedical: "Not medical advice.",
  notMedicalFull: "This is information, not medical advice.",
  dataFrom: "Data from",
  offName: "Open Food Facts",
  reportProblem: "Report a problem",
  opensNewTab: "(opens in a new tab)",
  done: "Done",
  cancel: "Cancel",
  tryAgain: "Try again",
  scanAgain: "Scan again",
  back: (prev: string) => `Back to ${prev}`,
  unnamed: "Unnamed product",

  scan: {
    h1: "Scan",
    caption: "Point the camera at a barcode",
    cameraLabel: "Camera view. Point the camera at a barcode.",
    promptHeading: "Use your camera to scan",
    promptBody: "Manna only uses the camera to read barcodes. Nothing is recorded.",
    turnOn: "Turn on camera",
    typeInstead: "Type a barcode instead",
    typeBarcode: "Type a barcode",
    starting: "Starting camera…",
    loadingScanner: "Getting the scanner ready…",
    deniedHeading: "Camera is off for Manna",
    deniedIos: "To scan, allow camera access in Settings › Safari › Camera, or for the Home Screen app in its settings.",
    deniedAndroid: "Tap the lock icon in the address bar, then allow Camera.",
    deniedOther: "Allow camera access in your browser settings.",
    noCameraHeading: "No camera found",
    noCameraBody: "You can still type the numbers under the barcode.",
    unsupportedBody: "Your browser can't read barcodes with the camera here. You can type the numbers instead.",
    found: (code: string) => `Barcode found: ${code}. Looking it up…`,
    torch: "Torch",
    recent: "Recent scans",
    manualLabel: "Or type the barcode",
    manualPlaceholder: "e.g. 5000159407236",
    lookUp: "Look up",
    invalidTitle: "That barcode doesn't look right",
    invalidBody: "Barcodes have 8, 12, 13 or 14 digits. Check the numbers under the bars.",
  },

  verdict: {
    contains: (l: string) => ({
      title: `Contains ${l}`,
      detail: `The ingredients list ${l}. ${"Always check the package label."}`,
      compact: `Contains ${l}`,
    }),
    mayContain: (l: string) => ({
      title: `May contain ${l}`,
      detail: `The label warns it may contain traces of ${l}. Always check the package label.`,
      compact: `May contain ${l}`,
    }),
    alsoMay: (l: string) => `It may also contain ${l}.`,
    unknown: { title: "Not enough data", detail: "We don't have the ingredients for this product. Read the label.", compact: "Not enough data" },
    none: { title: "None of your allergens are listed", detail: "Based on the data we have. Always check the package label.", compact: "None of your allergens listed" },
    noProfile: { title: "Set up your allergies to see a verdict", compact: "No allergy profile", button: "Set up allergies" },
    noProfileDetail: (list: string) => `This product lists: ${list}.`,
    noAllergensListed: "no allergens",
    warning: "Warning.",
    region: "Allergy check",
  },

  score: {
    heading: "Manna score",
    value: (n: number) => `${n} / 100`,
    valueA11y: (n: number) => `Manna score ${n} out of 100`,
    parts: { nutrition: "Nutrition", processing: "Processing", chemicals: "Additives" },
    missing: "Not enough data to score this product",
    partial: (k: number, missing: string) => `Scored on ${k} of 3 parts. ${missing} data is missing.`,
    link: "How is this calculated?",
    sheetTitle: "How the Manna score works",
    sheetBody:
      "The Manna score blends three things: the Nutri-Score (half the weight), how processed the food is (NOVA, a fifth) and the highest additive risk (three tenths). If a part is missing, we leave it out and rescale. The weights are our own choice, not a scientific standard. Your allergy verdict always comes first.",
    containsNote: "Your allergy verdict comes first. The score doesn't account for allergies.",
  },

  nutrition: {
    heading: "Nutrition",
    nutri: (l: string, label: string) => `Nutri-Score ${l.toUpperCase()}, ${label}`,
    nutriLabel: { a: "best", b: "good", c: "middle", d: "poor", e: "lowest" } as Record<string, string>,
    nutriNA: "Nutri-Score not available",
    nova: (n: number) => `NOVA ${n} · ${TEXT_NOVA[n] ?? ""}`.trim(),
    level: { low: "Low", moderate: "Moderate", high: "High" } as Record<string, string>,
    nutrients: { fat: "Fat", "saturated-fat": "Saturated fat", sugars: "Sugars", salt: "Salt" } as Record<string, string>,
    per100g: "Per 100 g",
    per100ml: "Per 100 ml",
    missing: "No nutrition data yet",
    detail: (basis: string) => `${basis} details`,
    ultra: "Ultra-processed (NOVA 4). This describes processing, not additive risk.",
  },

  additives: {
    heading: "Additives",
    highest: "Highest additive risk:",
    found: (n: number) => (n === 1 ? "1 additive found" : `${n} additives found`),
    none: "No additives listed",
    noneNote: "Additive data comes from the ingredient list on Open Food Facts.",
    why: "Why this level",
    context: "Context",
    source: (reg: string, doc: string, date: string) => `Source: ${reg}, ${doc}, ${date}`,
    read: "Read the evaluation",
    asOf: (d: string) => `Additive data as of ${d}`,
    meaning: {
      extreme: "Banned or no longer allowed as a food additive by a major regulator.",
      high: "Expert reviewers found some groups may eat more than the acceptable daily amount.",
      moderate: "Experts found some risk of eating too much, or flagged it for further study.",
      low: "Reviewed by food regulators, with no concern found at normal intake.",
      unknown: "We don't have an expert evaluation for this additive.",
    } as Record<RiskLevel, string>,
    levelNames: { extreme: "Extremely high", high: "High", moderate: "Moderate", low: "Low", unknown: "Not assessed" } as Record<RiskLevel, string>,
  },

  alt: {
    heading: "Better choices in this category",
    headingContains: "Alternatives without your allergens",
    loading: "Finding better choices…",
    noneTitle: "No better match found",
    noneBody: "We couldn't find a better product in this category that fits your allergies.",
    loadError: "We couldn't load better choices right now.",
    button: "Make a healthier version",
  },

  recipe: {
    h1: (type: string) => `A healthier homemade ${type}`,
    madeWithout: (l: string) => `Made without: ${l}`,
    swaps: "What we changed and why",
    ingredients: "Ingredients",
    steps: "Steps",
    loading: "Writing a recipe… this can take up to 20 seconds.",
    ai: "Suggested by AI. Review before cooking.",
    disclaimer: "Check every ingredient label for your allergens. Not medical advice.",
    fallbackHeading: "Simple swaps you can try",
    fallbackOffline: "You're offline, so here are some simple swaps instead.",
    fallbackError: "We couldn't write a recipe right now, so here are some simple swaps instead.",
    waitingBody: "Too many recipe requests right now. Here are some simple swaps while you wait.",
    back: "Back to product",
  },

  result: {
    loadingH1: "Looking up product",
    loading: "Looking up product…",
    slow: "Still looking… Open Food Facts is a little slow right now.",
    savedCopy: (d: string) => `Saved copy · ${d}`,
    notFoundH: "We couldn't find this product",
    notFoundBody: (c: string) => `Barcode ${c} isn't in Open Food Facts yet. Check the numbers, or add it so others can benefit.`,
    addToOff: "Add it to Open Food Facts",
    invalidH: "That barcode doesn't look right",
    offlineH: "You're offline",
    offlineBody: "This product isn't saved on this phone yet. Connect to look it up.",
    openHistory: "Open History",
    networkH: "We couldn't reach Open Food Facts",
    networkBody: "Check your connection and try again.",
    serverH: "Open Food Facts is having trouble",
    serverBody: "This usually sorts itself out. Try again in a minute.",
    waitingH: "Waiting politely…",
    waitingBody: (s: number) => `Open Food Facts asks apps not to send too many requests at once. We'll look this up in ${s} seconds.`,
    ingredients: "Ingredients",
    noIngredients: "No ingredients listed yet.",
    allergensListed: "Allergens listed",
    tracesListed: "Traces warnings",
    none: "None listed",
    diet: "Diet (from the ingredient analysis)",
    footerAttribution: "Image from Open Food Facts (CC BY-SA)",
    moreActions: "More actions",
    moreShort: "More",
    share: "Share",
    openOff: "Open on Open Food Facts",
    addCompare: (n: string) => `Add ${n} to compare`,
    removeCompare: (n: string) => `Remove ${n} from compare`,
    compareShort: "Compare",
    compareFull: "Compare holds 4 products. Remove one to add another.",
    cancel: "Cancel",
    verdictFirst: "Allergy check",
  },

  history: {
    h1: "History",
    search: "Search history",
    emptyH: "No scans yet",
    emptyBody: "Products you scan appear here, and stay on this phone.",
    scanProduct: "Scan a product",
    noMatchH: (q: string) => `No products match "${q}"`,
    clearSearch: "Clear search",
    filterLabel: "Filter by verdict",
    filterAll: "All",
    filterContains: "Contains or may contain",
    filterNone: "None listed",
    noMatchFilterH: "No products match this filter",
    showAll: "Show all",
    saved: "Saved for offline",
    needsConnection: "Needs connection",
    clear: "Clear history",
    clearTitle: "Clear all history?",
    clearBody: "This removes saved products from this phone. Your allergy settings stay.",
    today: "Today",
    yesterday: "Yesterday",
  },

  compare: {
    h1: "Compare",
    emptyH: "Compare up to 4 products",
    emptyBody: "Add products from your history or scan new ones.",
    addProduct: "Add product",
    scanProduct: "Scan a product",
    oneH: "Add one more to compare",
    full: "Compare holds 4 products. Remove one to add another.",
    columnError: "Couldn't load",
    mixed: "Mixed units: some values are per 100 ml.",
    note: "Values per 100 g (per 100 ml for drinks).",
    tray: "Products to compare",
    captionFor: (n: number) => `Nutrition per 100 g for ${n} ${n === 1 ? "product" : "products"}`,
    scrollLabel: "Comparison table, scrolls sideways",
    betterNote: "(better value marked)",
    lowest: "Lowest",
    highest: "Highest",
    rows: { verdict: "Your allergens", score: "Manna score", nutri: "Nutri-Score", nova: "NOVA group", additives: "Highest additive risk", basis: "Values are" },
    pickerTitle: "Add product",
    fromHistory: "From history",
    orBarcode: "Or type a barcode",
    noHistory: "Nothing in History yet.",
    waiting: "Waiting politely…",
    loading: "Loading…",
    removeFrom: (n: string) => `Remove ${n} from compare`,
    inCompare: "In compare",
    add: (n: string) => `Add ${n} to compare`,
  },

  setup: {
    h1: "Welcome to Manna",
    body: "Tell us what to look out for. This stays on this phone.",
    group: "Allergens",
    save: "Save and start scanning",
    skip: "Skip for now",
    foot: "You can change this any time in Settings.",
  },

  settings: {
    h1: "Settings",
    allergies: "Your allergies",
    selected: (n: number) => `Selected: ${n}`,
    none: "No allergies selected. You'll see the allergens each product lists, without a personal verdict.",
    saved: "Saved",
    diet: "Diet",
    vegan: "Vegan",
    vegetarian: "Vegetarian",
    about: "About the data",
    howScore: "How the Manna score works",
    install: "Install Manna",
    installButton: "Install",
    installIos: "Tap Share, then Add to Home Screen.",
    data: "Your data",
    privacy: "Everything stays on this phone. No account.",
    reset: "Reset everything",
    resetTitle: "Reset Manna?",
    resetBody: "This removes your allergies, history and compare list from this phone.",
    storageH: "Settings can't be saved",
    storageBody: "This browser mode doesn't let Manna store settings. They'll reset when you close it.",
    version: "Manna version",
  },

  banner: {
    offline: "You're offline. Saved products still work.",
    online: "Back online",
    update: "A new version is ready.",
    reload: "Reload",
    installAndroid: "Add Manna to your home screen for faster scanning.",
    install: "Install",
    notNow: "Not now",
    installIos: "Add Manna to your Home Screen: tap Share, then Add to Home Screen.",
    gotIt: "Got it",
    waiting: "Waiting politely…",
  },
} as const;

const TEXT_NOVA: Record<number, string> = {
  1: "Unprocessed or minimally processed",
  2: "Processed culinary ingredient",
  3: "Processed",
  4: "Ultra-processed",
};
export const NOVA_LABEL = TEXT_NOVA;

export interface VerdictCopy { title: string; detail?: string; compact: string; announce: string }

/** Title, detail and compact line for a verdict (content.md §2). */
export function verdictCopy(v: AllergyVerdict, opts: { alsoMay?: AllergenId[]; productAllergens?: string[] } = {}): VerdictCopy {
  const V = TEXT.verdict;
  switch (v.kind) {
    case "contains": {
      const c = V.contains(allergenList(v.allergens));
      const also = opts.alsoMay?.length ? ` ${V.alsoMay(allergenList(opts.alsoMay))}` : "";
      return { ...c, detail: c.detail + also, announce: `${V.warning} ${c.title}.` };
    }
    case "may_contain": {
      const c = V.mayContain(allergenList(v.allergens));
      return { ...c, announce: `${c.title}.` };
    }
    case "unknown":
      return { ...V.unknown, announce: "Not enough data. Read the label." };
    case "none_listed":
      return { ...V.none, announce: `${V.none.title}. ${TEXT.alwaysCheck}` };
    case "no_profile": {
      const list = opts.productAllergens?.length ? joinList(opts.productAllergens) : V.noAllergensListed;
      return { title: V.noProfile.title, detail: V.noProfileDetail(list), compact: V.noProfile.compact, announce: V.noProfile.title };
    }
  }
}

export function formatDate(ts: number | string, locale?: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(locale, { year: "numeric", month: "short", day: "numeric" });
}

/** "en:hazelnut-spreads" → "hazelnut spreads". */
export function categoryText(tag?: string): string {
  return (tag ?? "").replace(/^[a-z]{2}:/, "").replace(/-/g, " ");
}

/** "E250 - Sodium nitrite" → "E250 (sodium nitrite)". */
export function additiveName(name: string): string {
  const m = /^(E\d+[a-z]*)\s+-\s+(.+)$/i.exec(name);
  if (!m) return name;
  const rest = m[2];
  return `${m[1].toUpperCase()} (${rest.charAt(0).toLowerCase()}${rest.slice(1)})`;
}

export const productName = (p: { product_name?: string }) => p.product_name?.trim() || TEXT.unnamed;
