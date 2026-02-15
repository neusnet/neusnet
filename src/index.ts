import { initializeStorage } from "./core/storage";
import { startDaemon } from "./server/daemon";

async function main() {
  const PORT = parseInt(process.env.PORT || "3000");
  const STORAGE = process.env.NEUSNET_STORAGE || "./.neus";

  // Ensure storage is ready
  await initializeStorage(STORAGE);

  // Start daemon
  console.log(`Neusnet Server starting on port ${PORT}`);
  startDaemon(PORT, STORAGE);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});