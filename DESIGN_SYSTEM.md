# Leonardo PreCut — Design System (`leonardo-dark` · Glass & Glow Pro-Studio)

Dieses Dokument definiert das zentrale Farbschema, die Glass- & Glow-Oberflächen, die 100vh-Desktop-Shell und die UI-Konventionen von **Leonardo PreCut** auf Basis von **Tailwind CSS v4**, **daisyUI v5** und **Lucide Icons** (`lucide-vue-next`).

Die technische Quelle aller Design-Tokens und Studio-Klassen liegt in [`src/assets/main.css`](src/assets/main.css) als benutzerdefiniertes daisyUI-Theme `leonardo-dark` (`default: true`, `prefersdark: true`).

---

## 1. Farbpalette (abgeleitet vom Leonardo-PreCut-Logo)

| daisyUI-Token | OKLCH-Wert | Annäherung (Hex) | Verwendung |
| :--- | :--- | :--- | :--- |
| `base-100` | `oklch(17% 0.018 255)` | `#0d131f` | Obsidian-Navy-Seitenhintergrund |
| `base-200` | `oklch(21% 0.02 255)` | `#151d2e` | Basis für Glass-Panels, Sidebar, Modals |
| `base-300` | `oklch(27% 0.022 255)` | `#222d42` | Rahmen, Trennlinien, Hover-Flächen |
| `base-content` | `oklch(96% 0.01 248)` | `#eef4fa` | Ice-White-Standardtext; Sekundärtext via `text-base-content/70` |
| `primary` | `oklch(72% 0.14 195)` | `#1cc4bf` | Haupt-Markenfarbe (Teal): primäre CTAs, Haupt-Toggles, erledigte Schritte |
| `secondary` | `oklch(74% 0.14 232)` | `#38bdf8` | Cyan-Partnerfarbe für Gradients (`.btn-studio-primary`) & sekundäre Aktionen |
| `accent` | `oklch(78% 0.16 78)` | `#f2b238` | Precision Amber Gold: aktiver Navigationsschritt, Favoriten, Detail-Toggles |
| `info` | `oklch(72% 0.14 235)` | `#4ca8eb` | Hinweise & Fortschritt |
| `success` | `oklch(72% 0.16 155)` | `#2ec986` | Erfolgreiche Aktionen, FFmpeg bereit, analysierte Clips |
| `warning` | `oklch(80% 0.16 82)` | `#f5be3b` | Warnungen, Browser-Modus, Sidecar-Hinweise |
| `error` | `oklch(65% 0.21 25)` | `#ef5350` | Fehler, Abbrechen, Aussortiert-Status |

---

## 2. Glass & Glow Studio-Klassen (`src/assets/main.css`)

Alle Studio-Klassen nutzen ausschließlich semantische `var(--color-*)`-Tokens in Kombination mit `color-mix(in oklch, ...)`:

| Klasse | Zweck |
| :--- | :--- |
| `.studio-bg` | Tiefer Obsidian-Hintergrund mit fixierten radialen Ambient-Lichtkegeln in Teal (oben links) und Amber Gold (unten rechts). |
| `.glass-panel` | Transluzente Studio-Karte (`74 %` `base-200`, `backdrop-filter: blur(16px)`, feine `10 %`-Kante & Top-Highlight). |
| `.glass-panel-strong` | Stärker deckende Glass-Ebene (`88 %` `base-200`, `backdrop-filter: blur(20px)`) für Sidebar, Floating-Status-Chips, Banner und Modals. |
| `.glow-primary` | Dezenter Teal/Cyan-Ambient-Glow (`primary`). |
| `.glow-accent` | Dezenter Precision-Gold-Ambient-Glow (`accent`), z. B. für den aktiven Workflow-Schritt. |
| `.btn-studio-primary` | Primärer Studio-CTA mit Teal-zu-Cyan-Gradient (`primary` → `secondary`) und weichem Hover-Glow. |
| `.studio-scroll` | Standardisierte dünne Scrollbars (`scrollbar-width: thin`, `scrollbar-color` mit `>= 3:1` Kontrast) plus `@supports not (scrollbar-color: auto)` WebKit-Fallback. |

### Top-Layer `<dialog>`-Animationen
Modals (`dialog.modal`) animieren nativ im Top-Layer über `@starting-style`, `transition-property: opacity, transform, display, overlay` sowie getrenntes `transition-behavior: allow-discrete` nach der `transition`-Kurzform. Skalierung greift nur unter `@media (prefers-reduced-motion: no-preference)`; unter `prefers-reduced-motion: reduce` läuft ein verkürzter reiner Opacity-Fade (`80ms`).

---

## 3. 100vh Pro-Studio App Shell (`src/App.vue`)

Die Anwendung nutzt eine feste Vollbild-Shell (`h-screen overflow-hidden flex studio-bg text-base-content`):

1. **Welcome Studio (`!store.hasProject`):**
   - Vollbild-Container ohne Sidebar (`overflow-y-auto studio-scroll`) mit `<ImportView />`.
   - Minimaler Floating-Status-Chip oben rechts (`.glass-panel-strong`) mit optionalem Browser-Modus-Badge, FFmpeg-Status und Lizenz-Button.
2. **Aktiver Studio-Workspace (`store.hasProject`):**
   - **Einklappbare linke Studio-Sidebar** (`w-60` ausgeklappt / `w-[72px]` eingeklappt, `.glass-panel-strong`):
     - Kopf: Logo (`.glow-primary`), Markenname *Leonardo PreCut*, Collapse-Toggle (`PanelLeftClose` / `PanelLeftOpen`) und aktive Projekt-Pill.
     - Vertikale 5-Schritt-Navigation (*Projekt & Import*, *Sichten & Sync*, *Schnittregeln*, *Timeline & Musik*, *Export*): aktiver Schritt mit `.glass-panel`, `.glow-accent`, `border-accent/50` und linker Gold-Akzentlinie; erledigte Schritte mit `CheckCircle2` in `text-primary`; Zähler-Badges auf *Sichten & Sync* und *Timeline & Musik*.
     - Footer: FFmpeg-Status-Pill, LGPL-Lizenz-Button (`Scale`) und Versionsanzeige.
   - **Rechter Haupt-Workspace** (`flex-1 flex flex-col min-w-0 h-full overflow-hidden`):
     - Kompakter oberer Benachrichtigungs- & Fortschrittsstreifen (nur sichtbar bei Sidecar-Warnung, Fehler, Status oder `store.isBusy`).
     - View-Host: für `timeline` ein ungescrollter 100vh-NLE-Container (`flex-1 min-h-0 overflow-hidden`); für `import`, `review`, `rules` und `export` ein scrollbarer Studio-Container (`flex-1 min-h-0 overflow-y-auto studio-scroll`).

---

## 4. Verbindliche Komponenten- & Icon-Regeln

1. **Nur semantische daisyUI-Tokens verwenden:**
   - Keine hartcodierten Tailwind-Farben (`text-gray-400`, `bg-slate-900`) und kein `dark:`-Präfix — alle Farben laufen über `base-*`, `primary`, `secondary`, `accent`, `info`, `success`, `warning`, `error` bzw. `var(--color-*)`.
2. **Icons (`lucide-vue-next`):**
   - Alle UI-Icons stammen einheitlich aus `lucide-vue-next` mit `:stroke-width="1.75"`.
   - Keine rohen Inline-SVGs oder Emojis als funktionale UI-Icons.
3. **Toggles (`<input type="checkbox" class="toggle ...">`) farblich codieren:**
   - **Haupt-Feature-Schalter**: `toggle toggle-primary` (bzw. `toggle-sm toggle-primary`).
   - **Schutz- & Detail-Optionen**: `toggle toggle-accent`.
4. **Buttons:**
   - Genau **eine** primäre Hauptaktion pro Karte/Bereich (`btn btn-studio-primary` oder `btn btn-primary`).
   - Sekundäre Aktionen: `btn btn-secondary` oder `btn btn-outline`.
   - Zurücksetzen/Abbrechen ohne Destruktivität: `btn btn-ghost`.
5. **Fieldsets & Hilfetexte (kein Überlauf):**
   - In daisyUI v5 besitzt `.label` standardmäßig `white-space: nowrap`.
   - Mehrwörtige Hilfetexte unter Eingabefeldern/Selects immer als `<p class="text-xs leading-relaxed text-base-content/70">` schreiben und `<fieldset class="fieldset min-w-0">` nutzen.
6. **Formen & Abstände:**
   - Einheitliche Radien über Theme-Tokens (`--radius-box: 0.75rem`, `--radius-field: 0.5rem`, `--radius-selector: 1rem`) und `.glass-panel` / `.glass-panel-strong` für Inhaltsblöcke.
