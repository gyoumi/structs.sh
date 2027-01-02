import type { Locator } from '@playwright/test';
import { readCanvasInPage, type RawCanvas } from './canvas-reader-dom';

/**
 * Reads every shape the visual debugger's canvas draws, in the canvas's own units: the units of its
 * `<svg>`'s viewBox, so neither the window's size nor where the locked view is centred changes them.
 * debugger-picture.ts turns a read into what's drawn and where; tests go through DebuggerPictures.
 *
 * The canvas holds two SVG.js layers (docs/structs-compiler.md, sections 11 & 18), both scaled by 2:
 *
 * - `#debugger-trees-canvas`: nodes are circles with centred `<text>` labels, edges are `<line>`s
 *   with a `marker-end`, and every other `<text>` is a pointer name centred on its x with baseline y.
 * - `#debugger-lists-canvas`: nodes are circles with centred `<text>` labels, arrows are
 *   `<path class="path">` cubic Beziers with a `marker-end`, pointer markers are
 *   `<g data-pointer-marker="true">` triangles, and every other `<text>` is a pointer name.
 */

export type { RawCanvas, RawCurve, RawLayer, RawLine, RawMarker, RawName, RawNode, RawPoint, RawShape } from './canvas-reader-dom';

/** Every shape on the debugger's canvas now, in canvas units. */
export const readCanvas = (visualiser: Locator): Promise<RawCanvas> => visualiser.locator('svg').first().evaluate(readCanvasInPage);

/** The in-page reader's source, for reading the canvas inside the page at every animation frame. */
export const READ_CANVAS_SOURCE = readCanvasInPage.toString();
