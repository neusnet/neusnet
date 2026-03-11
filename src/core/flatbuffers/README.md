# Neusnet Binary Protocol (FlatBuffers)

This directory contains the binary serialization logic for Merkle directory indices.

## 🏗️ FlatBuffers Architecture

To maintain a clean separation of concerns, the module is divided into source-of-truth definitions and automated bindings.

### 1. Manual Components (Edit These)
*   **[schema/idx.fbs]**: The primary protocol definition. Any change to the protocol must start here.
*   **[codec.ts]**: The mapping layer. Bridges Neusnet's high-level TypeScript interfaces with the low-level FlatBuffers binary format.
*   **[codec.test.ts]**: Integrity tests for the encoding/decoding lifecycle.

### 2. Generated Components (DO NOT EDIT)
The following are updated via the `bun gen:proto` command and should never be modified manually:
*   **[idx_generated.ts]**: The entry-point barrel for generated types.
*   **neusnet/**: The internal namespace folder containing binary offset logic and accessors.

## 🛠️ Development Requirements

To use the `bun gen:proto` script, you must have the FlatBuffers compiler installed on your system:

- **Ubuntu/Debian**: `sudo apt install flatbuffers-compiler`
- **macOS**: `brew install flatbuffers`
- **Windows**: `winget install -e --id Google.FlatBuffers`

## 🔄 Workflow
When the protocol needs to be updated:
1. Modify [schema/idx.fbs].
2. Run `bun gen:proto` to refresh the bindings.
3. Update `codec.ts` to accommodate the changes.
4. Verify with `bun test`.
