/**
 * Self-hosted report fonts.
 *
 * The report editor offers proprietary office fonts (Times New Roman,
 * Calibri, Cambria, ...). Those can't be bundled, and most aren't installed
 * on Linux/macOS, so picking one in the toolbar previously did nothing
 * visible. We instead serve openly-licensed, metric-compatible clones from
 * the backend (`GET /fonts/...`, see backend/fonts/README.md) and register
 * an @font-face under *each editor font name* pointing at its clone, so the
 * existing `font-family: "Times New Roman"` styles just render the clone.
 *
 * @font-face URLs can't read Vite env from a static .css file, so the rules
 * are injected at runtime against the configured API base URL.
 */

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'
).replace(/\/+$/, '');

const FONTS_BASE = `${API_BASE_URL}/fonts`;

// clone file-stem -> list of editor font names that should resolve to it.
const CLONE_TO_EDITOR_FONTS: Record<string, string[]> = {
  Tinos: [
    'Times New Roman',
    'Garamond',
    'Palatino Linotype',
    'Book Antiqua',
    'Bookman Old Style',
  ],
  Arimo: [
    'Arial',
    'Arial Narrow',
    'Trebuchet MS',
    'Verdana',
    'Tahoma',
    'Segoe UI',
  ],
  Cousine: ['Courier New', 'Consolas'],
  Carlito: ['Calibri'],
  Caladea: ['Cambria'],
  Gelasio: ['Georgia'],
};

type Variant = {
  file: string;
  weight: 400 | 700;
  style: 'normal' | 'italic';
};

const VARIANTS: Variant[] = [
  { file: 'Regular', weight: 400, style: 'normal' },
  { file: 'Bold', weight: 700, style: 'normal' },
  { file: 'Italic', weight: 400, style: 'italic' },
  { file: 'BoldItalic', weight: 700, style: 'italic' },
];

function buildFontFaceCss(): string {
  const rules: string[] = [];
  for (const [clone, editorNames] of Object.entries(CLONE_TO_EDITOR_FONTS)) {
    // Register the clone under its own name plus every editor alias.
    const families = [clone, ...editorNames];
    for (const family of families) {
      for (const v of VARIANTS) {
        rules.push(
          `@font-face{` +
            `font-family:"${family}";` +
            `src:url("${FONTS_BASE}/${clone}-${v.file}.woff2") format("woff2");` +
            `font-weight:${v.weight};` +
            `font-style:${v.style};` +
            `font-display:swap;` +
            `}`,
        );
      }
    }
  }
  return rules.join('\n');
}

const STYLE_ELEMENT_ID = 'report-font-faces';

/** Inject the @font-face rules once. Safe to call multiple times. */
export function injectReportFontFaces(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = buildFontFaceCss();
  document.head.appendChild(style);
}
