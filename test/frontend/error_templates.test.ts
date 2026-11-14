import { describe, expect, test } from "bun:test";
import { render404 } from "../../src/server/templates/404.template";
import { renderError } from "../../src/server/templates/error.template";

describe("Server Error Templates", () => {
  // -------------------------------------------------------------------
  // render404
  // -------------------------------------------------------------------
  describe("render404", () => {
    test("returns a complete HTML document", () => {
      const html = render404("/missing/path", "node.test");
      expect(html).toContain("<!DOCTYPE html>");
      expect(html).toContain("<html");
      expect(html).toContain("</html>");
    });

    test("includes the 404 status in the title", () => {
      const html = render404("/gone", "example.com");
      expect(html).toContain("404 - Not Found - Neusnet");
    });

    test("embeds the requested path in the output", () => {
      const path = "/my/missing/resource.txt";
      const html = render404(path, "node.test");
      expect(html).toContain(path);
    });

    test("embeds the domain in the footer", () => {
      const html = render404("/x", "my-cool-domain.local");
      expect(html).toContain("my-cool-domain.local");
    });

    test("contains a link back to the dashboard", () => {
      const html = render404("/x", "node.test");
      expect(html).toContain('href="/dashboard/"');
    });

    test("contains the error status badge", () => {
      const html = render404("/x", "node.test");
      expect(html).toContain("Error 404");
    });

    test("works with an empty path", () => {
      const html = render404("", "node.test");
      expect(html).toContain("<!DOCTYPE html>");
    });
  });

  // -------------------------------------------------------------------
  // renderError
  // -------------------------------------------------------------------
  describe("renderError", () => {
    test("returns a complete HTML document", () => {
      const html = renderError("Test Error", "Something went wrong");
      expect(html).toContain("<!DOCTYPE html>");
      expect(html).toContain("</html>");
    });

    test("includes the title in the <title> tag", () => {
      const html = renderError("Merkle Failure", "Shard is missing");
      expect(html).toContain("Neusnet Protocol Error - Merkle Failure");
    });

    test("displays the title in the body", () => {
      const html = renderError("Data Inconsistency", "Bad path");
      expect(html).toContain("Data Inconsistency");
    });

    test("displays the message in the body", () => {
      const html = renderError("Title", "My detailed message");
      expect(html).toContain("My detailed message");
    });

    test("renders the code block when an error code is provided", () => {
      const html = renderError("Title", "Msg", "ERR_SHARD_MISSING");
      expect(html).toContain("<code>ERR_SHARD_MISSING</code>");
    });

    test("omits the code block when no error code is provided", () => {
      const html = renderError("Title", "Msg");
      expect(html).not.toContain("<code>");
    });

    test("uses the provided domain in the footer", () => {
      const html = renderError("Title", "Msg", undefined, "custom-node.local");
      expect(html).toContain("custom-node.local");
    });

    test("uses the default domain when none is provided", () => {
      const html = renderError("Title", "Msg");
      expect(html).toContain("neusnet.local");
    });

    test("contains a return-to-dashboard link", () => {
      const html = renderError("Title", "Msg");
      expect(html).toContain('href="/dashboard/"');
    });
  });
});
