import { styleText } from "node:util";
import figures from "figures";

type Format = Parameters<typeof styleText>[0];

/**
 * Styles text bound for stdout. `styleText` drops the styling when stdout is not
 * a TTY or NO_COLOR is set, so piped and redirected output stays plain.
 */
export const paint = (format: Format, text: string) =>
  styleText(format, text, { stream: process.stdout });

/** Same as `paint`, checked against stderr. */
const paintErr = (format: Format, text: string) =>
  styleText(format, text, { stream: process.stderr });

/** Neusnet brand color (headers, directories, banner). */
export const brand = (text: string) => paint("cyan", text);

/** Single-width symbols with ASCII fallbacks on terminals without Unicode. */
export const symbols = figures;

export const success = (message: string) => console.log(paint("green", `${figures.tick} ${message}`));
export const warn = (message: string) => console.warn(paintErr("yellow", `${figures.warning} ${message}`));
export const fail = (message: string) => console.error(paintErr("red", `${figures.cross} ${message}`));
