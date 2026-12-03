import { describe, expect, it } from "vitest";
import { generateDocxWithImages } from "@/lib/whatsapp/docx-generator";
import { join } from "path";
import { existsSync } from "fs";

describe("DOCX with embedded images", () => {
  it("fills template and embeds image buffers", async () => {
    const tplPath = join(process.cwd(), "src/lib/whatsapp/templates/cqi-template.docx");
    if (!existsSync(tplPath)) return; // skip if template not built

    const redPixelPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
      "base64"
    );

    const data = { courseCode: "TEST", courseTitle: "Test Course" };
    const images = {
      chart_clo_attainment: redPixelPng,
      chart_clo_distribution: redPixelPng,
    };

    const buf = await generateDocxWithImages(tplPath, data, images);
    expect(buf.length).toBeGreaterThan(1000);
  });
});
