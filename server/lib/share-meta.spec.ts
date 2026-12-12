import { describe, expect, it } from "vitest";
import type { ItemRecord } from "../../shared/api";
import { injectShareMeta, itemShareMeta } from "./share-meta";

const template = `<!doctype html><html><head>
<title>NSU Lost &amp; Found</title>
<meta name="description" content="default" data-share-default />
<meta property="og:title" content="default" data-share-default />
</head><body></body></html>`;

const item: ItemRecord = {
  id: "8f1c1e0a-0000-4000-8000-000000000001",
  type: "found",
  status: "found",
  title: 'Blue "Nike" bag <script>',
  description: "Found near the library.",
  category: "accessories",
  location: "Library",
  date: "2026-12-01",
  reportedBy: "u1",
  reportedByName: "Someone",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  contactEmail: "private@northsouth.edu",
  photos: [{ id: "p1", url: "/api/photos/p1" }],
  photoUrl: "/api/photos/p1",
};

describe("share previews", () => {
  it("describes a report with an absolute photo URL and no contact details", () => {
    const meta = itemShareMeta(item, "https://lost.example.org");
    expect(meta.title).toBe('Found: Blue "Nike" bag <script>');
    expect(meta.url).toBe(`https://lost.example.org/item/${item.id}`);
    expect(meta.imageUrl).toBe("https://lost.example.org/api/photos/p1");
    expect(meta.description).toContain("Is it yours?");
    expect(JSON.stringify(meta)).not.toContain("private@northsouth.edu");
  });

  it("replaces the default tags and escapes the report's text", () => {
    const html = injectShareMeta(
      template,
      itemShareMeta(item, "https://lost.example.org"),
    );
    expect(html).not.toContain('content="default"');
    expect(html).toContain(
      '<meta property="og:image" content="https://lost.example.org/api/photos/p1" />',
    );
    expect(html).toContain("summary_large_image");
    expect(html).toContain("&quot;Nike&quot; bag &lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it("falls back to a small card when the report has no photo", () => {
    const html = injectShareMeta(
      template,
      itemShareMeta(
        { ...item, photos: [], photoUrl: undefined },
        "https://x.org",
      ),
    );
    expect(html).not.toContain("og:image");
    expect(html).toContain('<meta name="twitter:card" content="summary" />');
  });
});
