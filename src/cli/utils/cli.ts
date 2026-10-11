import type { DownloadProgress, SessionStatus } from "../../types";

/**
 * Renders an APT-style progress bar to the terminal.
 *
 * @param p The current download progress.
 * @param sessionStartTime The timestamp when the session started (for speed calc).
 * @param sessionBytesDone
 * @param options Styling options.
 */
export function renderProgressBar(
  p: DownloadProgress & { hash: string },
  sessionStartTime: number,
  sessionBytesDone: number = 0,
  options: { barLength?: number } = {}
): void {
  const percent = p.total > 0 ? Math.floor((p.downloaded / p.total) * 100) : 100;
  const barLength = options.barLength || 25;
  const filled = Math.max(0, Math.min(Math.floor(percent / (100 / barLength)), barLength));
  const bar = "#".repeat(filled).padEnd(barLength, "-");

  const totalTransferred = sessionBytesDone + p.transferredInSession;
  const elapsed = (Date.now() - sessionStartTime) / 1000;
  const speed = elapsed > 0 ? (totalTransferred / (1024 * 1024 * elapsed)).toFixed(1) : "0.0";

  const downloadedMB = (p.downloaded / (1024 * 1024)).toFixed(1);
  const totalMB = (p.total / (1024 * 1024)).toFixed(1);

  // Use \r to return to start and \x1b[K to clear from cursor to end of line
  process.stdout.write(`\r\x1b[K   ⏳ ${p.hash.slice(0, 8)} [${bar}] ${percent}% | ${speed} MB/s | ${downloadedMB}/${totalMB} MB`);
}

/**
 * Renders an aggregate progress bar for the entire session.
 */
export function renderSessionProgress(s: SessionStatus): void {
  const percent = s.totalBytes > 0 ? Math.floor((s.bytesDone / s.totalBytes) * 100) : 100;
  const barLength = 20; // Slightly shorter for density
  const filled = Math.max(0, Math.min(Math.floor(percent / (100 / barLength)), barLength));
  const bar = "#".repeat(filled).padEnd(barLength, "-");

  const elapsed = (Date.now() - s.startTime) / 1000;
  const speed = elapsed > 0 ? (s.bytesDone / (1024 * 1024 * elapsed)).toFixed(1) : "0.0";

  const doneMB = (s.bytesDone / (1024 * 1024)).toFixed(1);
  const totalMB = (s.totalBytes / (1024 * 1024)).toFixed(1);

  process.stdout.write(
    `\r\x1b[K   🚀 [${bar}] ${percent}% | ${s.filesDone}/${s.totalFiles} files | ${speed} MB/s | ${doneMB}/${totalMB} MB`
  );
}
