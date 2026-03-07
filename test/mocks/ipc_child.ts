import type { IPCMessage } from "../../src/types";

/**
 * A mock child process that emits protocol-compliant IPCMessage payloads.
 * This is used to verify the parent (ManagedProcess) parsing logic.
 */

// 1. Signal READY
if (process.send) {
  process.send({ type: "ready" } as IPCMessage);
}

// 2. Emit a structured LOG
setTimeout(() => {
  if (process.send) {
    process.send({ type: "log", payload: "Test message from mock child" } as IPCMessage);
  }
}, 100);

// 3. Emit complex STATUS
setTimeout(() => {
  if (process.send) {
    process.send({
      type: "status",
      payload: {
        uptime: 1200, // 20 minutes (should trigger 10m log intervals twice if forced)
        memory: 128 * 1024 * 1024,
        files: 42,
        buckets: 3
      }
    } as IPCMessage);
  }
}, 200);

// Keep the process alive long enough for the test to capture messages
setTimeout(() => {
  process.exit(0);
}, 500);
