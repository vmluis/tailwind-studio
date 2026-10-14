import { describe, expect, it } from "vitest";
import { parseHtml, parseFragment } from "../src/core/parse";
import { serializeBodyContent, serializeNode, serializeNodes } from "../src/core/serialize";
import { el, text, findById, nid } from "../src/core/types";
import { unescapeHtmlText } from "../src/core/serialize";

describe("parse", () => {
  it("parses a full document into an IR rooted at body", () => {
    const { root, title, description } = parseHtml(`<!doctype html>
<html lang="en">
<head><title>Hi</title><meta name="description" content="Desc"></head>
<body class="p-4"><h1 class="text-2xl">Title</h1><p>Body <em>text</em></p></body>
</html>`);
    expect(root.tag).toBe("body");
    expect(root.classes).toEqual(["p-4"]);
    expect(title).toBe("Hi");
    expect(description).toBe("Desc");
    expect(root.children.map((c) => c.tag)).toEqual(["h1", "p"]);
    const p = root.children[1]!;
    expect(p.children.map((c) => c.tag)).toEqual(["#text", "em"]);
  });

  it("preserves unknown attributes and comments", () => {
    const { root } = parseHtml('<body><div data-foo="bar" aria-label="x"><!-- keep me --></div></body>');
    const div = root.children[0]!;
    expect(div.attrs["data-foo"]).toBe("bar");
    expect(div.attrs["aria-label"]).toBe("x");
    expect(div.children[0]?.tag).toBe("#comment");
    expect(div.children[0]?.attrs["value"]).toBe(" keep me ");
  });

  it("preserves script content verbatim (no HTML parsing inside)", () => {
    const { root } = parseHtml('<body><script>if (a < b) { x(); }</script></body>');
    const script = root.children[0]!;
    expect(script.tag).toBe("script");
    expect(script.attrs["__rawContent"]).toBe("if (a < b) { x(); }");
  });

  it("parses fragments into multiple nodes", () => {
    const { nodes } = parseFragment("<li>a</li><li>b</li>");
    expect(nodes.map((n) => n.tag)).toEqual(["li", "li"]);
    expect(nodes[0]!.children[0]?.attrs["value"]).toBe("a");
  });

  it("recovers malformed html with a warning instead of throwing", () => {
    const { root, warnings } = parseHtml("<body><div><p>oops</body>");
    expect(root.children.length).toBeGreaterThan(0);
    expect(Array.isArray(warnings)).toBe(true);
  });

  it("keeps whitespace between inline siblings", () => {
    const { root } = parseHtml("<body><p><a>one</a> <a>two</a></p></body>");
    const p = root.children[0]!;
    const tags = p.children.map((c) => c.tag);
    expect(tags).toContain("#text");
    expect(p.children.some((c) => c.tag === "#text" && c.attrs["value"] === " ")).toBe(true);
  });
});

describe("serialize", () => {
  it("round-trips a document through parse/serialize", () => {
    const html = `<!doctype html>
<html lang="en">
<head>
<title>Round trip</title>
<meta charset="UTF-8">
<style></style>
</head>
<body class="bg-white">
<section class="py-8">
<h1 class="text-3xl font-bold">Hello</h1>
<p class="mt-4">Some <strong>bold</strong> text.</p>
<img src="photo.png" alt="A photo">
</section>
</body>
</html>`;
    const { root } = parseHtml(html);
    const serialized = serializeBodyContent(root);
    const reparsed = parseHtml(`<html><body>${serialized}</body></html>`);
    const reserialized = serializeBodyContent(reparsed.root);
    expect(reserialized).toBe(serialized);
  });

  it("escapes text and attributes", () => {
    const node = el("p", { children: [text("<b>&</b>")] });
    expect(serializeNode(node)).toBe("<p>&lt;b&gt;&amp;&lt;/b&gt;</p>");
    const withAttr = el("a", { attrs: { title: 'a "b" <c>' } });
    expect(serializeNode(withAttr)).toContain("title=\"a &quot;b&quot; &lt;c&gt;\"");
  });

  it("emits data-tw-id only when requested", () => {
    const node = el("div", { classes: ["p-2"] });
    expect(serializeNode(node, { includeIds: true })).toContain('data-tw-id="');
    expect(serializeNode(node, {})).not.toContain("data-tw-id");
  });

  it("self-closes void elements", () => {
    expect(serializeNode(el("br"))).toBe("<br>");
    expect(serializeNode(el("img", { attrs: { src: "x.png" } }))).toBe('<img src="x.png">');
  });

  it("renders inline elements on one line and blocks on many", () => {
    const inline = serializeNode(el("p", { children: [text("hi "), el("em", { children: [text("there")] })] }));
    expect(inline).toBe("<p>hi <em>there</em></p>");
    const block = serializeNode(el("div", { children: [el("p", { children: [text("x")] })] }));
    expect(block).toBe("<div>\n  <p>x</p>\n</div>");
  });

  it("unescapes html text", () => {
    expect(unescapeHtmlText("a &amp; b &lt;c&gt; &quot;d&quot;")).toBe('a & b <c> "d"');
  });
});

describe("ids", () => {
  it("generates unique ids", () => {
    const ids = new Set(Array.from({ length: 500 }, () => nid()));
    expect(ids.size).toBe(500);
  });

  it("finds nodes by id", () => {
    const child = el("span");
    const root = el("div", { children: [child] });
    expect(findById(root, child.id)?.tag).toBe("span");
    expect(findById(root, "missing")).toBeNull();
  });
});

describe("atributos de editor vs contrato de exportación", () => {
  it("exporta sin data-tw-id ni data-twprops, pero con data-tw-scroll-anim", () => {
    const { nodes } = parseFragment(
      '<div data-twprops="{&quot;a&quot;:&quot;b&quot;}" data-tw-scroll-anim="fade-in_0.6s_ease-out_0s_1_normal" data-role="x">Hola</div>',
    );
    const node = nodes[0]!;
    const canvas = serializeNodes(nodes, { includeIds: true });
    expect(canvas).toContain("data-tw-scroll-anim"); // el lienzo lo necesita
    const exported = serializeNodes(nodes);
    expect(exported).not.toContain("data-tw-id");
    expect(exported).not.toContain("data-twprops");
    expect(exported).not.toContain("data-canvas");
    expect(exported).toContain("data-tw-scroll-anim"); // contrato de exportación
    expect(exported).toContain('data-role="x"'); // atributos de usuario se conservan
    expect(node.tag).toBe("div");
  });
});
