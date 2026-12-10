/**
 * Semantic design tokens & WCAG 2.1 contrast helpers (pure functions, no DOM/React deps).
 *
 * Light/dark semantic colors are chosen so that non-text strokes/borders meet >= 3:1
 * contrast and text labels meet >= 4.5:1 against typical DSH light/dark surfaces.
 */
export interface ThemePalette {
    surface: string;
    branch: string;
    manual: string;
    awaitParent: string;
    awaitChild: string;
}
export declare const LIGHT_PALETTE: ThemePalette;
export declare const DARK_PALETTE: ThemePalette;
/** Relative luminance per WCAG 2.1 (0 = black, 1 = white). */
export declare function relativeLuminance(hex: string): number;
/** Contrast ratio between two #RRGGBB colors (1..21). */
export declare function contrastRatio(fgHex: string, bgHex: string): number;
/** True when foreground/background contrast meets `minRatio` (3.0 for graphics, 4.5 for text). */
export declare function meetsContrast(fgHex: string, bgHex: string, minRatio: number): boolean;
