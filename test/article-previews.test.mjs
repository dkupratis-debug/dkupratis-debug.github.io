import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

test("each journal article uses its own accessible large image for both sharing formats", () => {
  const journal = new URL("../journal/", import.meta.url);
  const seen = new Set();
  for (const dir of readdirSync(journal, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const html = readFileSync(new URL(dir.name + "/index.html", journal), "utf8");
    const image = "og-" + dir.name + ".png";
    const url = "https://dkupratis-debug.github.io/assets/" + image;
    const png = readFileSync(new URL("../assets/" + image, journal));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    const hash = createHash("sha256").update(png).digest("hex");
    assert.ok(!seen.has(hash), image);
    seen.add(hash);
    const metadata = new Map([...html.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)"/g)]
      .map(([, field, value]) => [field, value]));
    assert.equal(metadata.get("og:image"), url);
    assert.equal(metadata.get("twitter:image"), url);
    assert.equal(metadata.get("twitter:card"), "summary_large_image");
    assert.equal(metadata.get("og:image:width"), "1200");
    assert.equal(metadata.get("og:image:height"), "630");
    assert.ok(metadata.get("og:image:alt")?.trim());
    assert.equal(metadata.get("twitter:image:alt"), metadata.get("og:image:alt"));
  }
  assert.ok(seen.size >= 3);
});
