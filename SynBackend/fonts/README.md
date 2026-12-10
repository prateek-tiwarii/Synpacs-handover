# Report fonts

Self-hosted, openly-licensed fonts that are **metric-compatible** clones of
the proprietary office fonts offered in the report editor. They render with
the same glyph widths/line breaks as the originals, so reports look identical
on every OS (and for any future server-side PDF rendering) without shipping
proprietary Microsoft/Monotype font files.

Served by the backend at `GET /fonts/<file>` (see `src/index.ts`).
woff2, Latin subset, weights 400/700 with upright + italic.

| Editor font name (what users pick) | Self-hosted clone | Upstream license |
| --- | --- | --- |
| Times New Roman, Garamond, Palatino Linotype, Book Antiqua, Bookman Old Style | **Tinos** | Apache-2.0 |
| Arial, Arial Narrow, Trebuchet MS, Verdana, Tahoma, Segoe UI | **Arimo** | Apache-2.0 |
| Courier New, Consolas | **Cousine** | Apache-2.0 |
| Calibri | **Carlito** | SIL OFL 1.1 |
| Cambria | **Caladea** | SIL OFL 1.1 |
| Georgia | **Gelasio** | SIL OFL 1.1 |

Tinos/Arimo/Cousine are Google's Croscore family (Apache-2.0).
Carlito/Caladea/Gelasio are metric clones of Calibri/Cambria/Georgia (SIL OFL 1.1).

Source: `@fontsource/{tinos,arimo,cousine,carlito,caladea,gelasio}` (jsDelivr).
To refresh, re-download `*-latin-{400,700}-{normal,italic}.woff2` and rename to
`<Family>-{Regular,Bold,Italic,BoldItalic}.woff2`.
