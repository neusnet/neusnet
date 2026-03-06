/**
 * Represents a system error with an optional error code (e.g., Node.js/Bun system errors).
 */
export interface SystemError extends Error {
  code?: string;
}
