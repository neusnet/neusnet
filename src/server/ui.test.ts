import { describe, expect, test } from "bun:test";
import { renderDashboard } from "./templates/dashboard.template";
import { renderExplorer } from "./templates/explorer.template";
import type { ServerContext } from "../types";

describe("Server UI Templates", () => {
  test("Dashboard renders correctly with context", () => {
    const mockContext = {
      domain: "node1.test",
      totalSize: 1048576, // 1MB
      fileCount: 42,
      bucketCount: 3
    } as unknown as ServerContext;

    const html = renderDashboard(mockContext);
    
    // Structure assertions
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("<title>Neusnet Node Dashboard</title>");
    expect(html).toContain("Node Status: Active");
    
    // Data assertions
    expect(html).toContain(">3<"); // 3 active buckets
    expect(html).toContain("MB"); // formatted size
    expect(html).toContain(">42<"); // file count
    // The node domain should be in the footer
    expect(html).toContain("node1.test");
  });

  test("Explorer renders structural and data elements", () => {
    const items = [
      { name: "folder/", protocolPath: "neus://test/folder" },
      { name: "file.txt", hash: "sha256:1234abcd", protocolPath: "neus://test/file.txt" }
    ];

    const html = renderExplorer("/my/path", items, "node1.test");

    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Neusnet Explorer - /my/path");
    
    // Breadcrumb includes the path parts
    expect(html).toContain('href="/neus/my/" class="bc-link">my</a>');
    expect(html).toContain('href="/neus/my/path/" class="bc-link">path</a>');
    
    // Back to Parent link
    expect(html).toContain('href=".." class="parent-link"');

    // Item rendering assertions
    expect(html).toContain('<span class="name">folder</span>'); // trailing slash removed
    expect(html).toContain('<span class="name">file.txt</span>');
    expect(html).toContain('sha256:1234abcd'); // hash is rendered
    expect(html).toContain('neus://test/file.txt'); // protocolPath is rendered
  });

  test("Explorer handles root path gracefully", () => {
     const html = renderExplorer("/", [], "node1.test");
     // Should not have Back to Parent
     expect(html).not.toContain('href=".." class="parent-link"');
     // Empty state
     expect(html).toContain('This pool is currently empty.');
  });

  test("Explorer renders thumbnails for images and videos", () => {
    const items = [
      { name: "a b.png", mime_type: "image/png" },
      { name: "clip.mp4", mime_type: "video/mp4" },
      { name: "notes.txt", mime_type: "text/plain" },
      { name: `x.png`, mime_type: `image/"><script>` }
    ];

    const html = renderExplorer("/", items, "node1.test");

    expect(html).toContain('<img src="a%20b.png" loading="lazy" class="thumb"');
    expect(html).toContain('<video src="clip.mp4#t=0.1" preload="metadata" muted class="thumb">');
    expect(html).toContain("📄");
    // Video thumbnails seek past black intro frames
    expect(html).toContain("v.currentTime = Math.min(v.duration * 0.1, 5)");
    expect(html).toContain("v.readyState >= 1");
    // Peer-controlled mime_type is never interpolated
    expect(html).not.toContain("<script>\"");
    expect(html).not.toContain('image/"');
  });

  test("Explorer escapes peer-controlled names", () => {
    const evil = `<img src=x onerror=alert(1)>'.png`;
    const items = [{ name: evil, hash: "abc", protocolPath: `neus://peer.test/${evil}` }];

    const html = renderExplorer(`/mirror/peer.test/<b>`, items, "node1.test");

    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;&#x27;.png");
    // Values reach JS via data attributes, never inlined into the handler
    expect(html).not.toContain("copyText('");
  });
});
