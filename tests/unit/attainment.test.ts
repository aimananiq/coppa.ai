import { describe, expect, it } from "vitest";
import { computeCloAttainment, computePloAttainment, countAtOrAbove, emptyHistogram, type CloAggregate } from "@/lib/attainment/model";
import { parseAttainmentRows, parseScore } from "@/lib/attainment/sheet";
import { buildAttainmentTemplate } from "@/lib/attainment/xlsx";
import { columnIndex, decodeXml, readFirstSheetBounded } from "@/lib/attainment/xlsx-reader";
import ExcelJS from "exceljs";
import { deflateRawSync } from "node:zlib";
import { BASELINE_RULESET, parseRuleset } from "@/lib/academic/ruleset";

function agg(code: string, scores: number[]): CloAggregate {
  const histogram = emptyHistogram();
  for (const s of scores) histogram[Math.round(s)]! += 1;
  return { code, assessed: scores.length, scoreSum: scores.reduce((a, b) => a + b, 0), histogram };
}

describe("ruleset attainment parameters", () => {
  it("default to null and older stored rulesets still parse", () => {
    expect(BASELINE_RULESET.rules.cloAttainmentThresholdPercent).toBeNull();
    const older: Record<string, unknown> = { ...BASELINE_RULESET.rules };
    delete older.cloAttainmentThresholdPercent;
    delete older.cloTargetPercent;
    expect(parseRuleset({ ...BASELINE_RULESET, rules: older }).rules.cloTargetPercent).toBeNull();
  });
});

describe("attainment model", () => {
  it("countAtOrAbove handles boundaries and fractional thresholds", () => {
    const h = agg("CLO1", [49, 50, 50, 51, 100]).histogram;
    expect(countAtOrAbove(h, 50)).toBe(4);
    expect(countAtOrAbove(h, 50.1)).toBe(2);
    expect(countAtOrAbove(h, 0)).toBe(5);
    expect(countAtOrAbove(h, 101)).toBe(0);
  });

  it("computes mean, rate and status; reports missing thresholds honestly", () => {
    const a = agg("CLO1", [40, 60, 70, 80]);
    expect(computeCloAttainment(a, 50, 70)).toEqual({ code: "CLO1", assessed: 4, mean: 62.5, attained: 3, rate: 75, status: "met" });
    expect(computeCloAttainment(a, 50, 80).status).toBe("not_met");
    expect(computeCloAttainment(a, 50, null).status).toBe("target_not_set");
    expect(computeCloAttainment(a, null, 70)).toMatchObject({ attained: null, rate: null, status: "threshold_not_set", mean: 62.5 });
    expect(computeCloAttainment(agg("CLO2", []), 50, 70).status).toBe("no_data");
  });

  it("PLO attainment averages mapped CLO rates", () => {
    const clos = [computeCloAttainment(agg("CLO1", [60, 40]), 50, 60), computeCloAttainment(agg("CLO2", [90, 80]), 50, 60)];
    const plos = computePloAttainment(["PLO1", "PLO2", "PLO3"], [["CLO1", "PLO1"], ["CLO2", "PLO1"], ["CLO2", "PLO2"]], clos, 60);
    expect(plos).toEqual([
      { code: "PLO1", from: ["CLO1", "CLO2"], rate: 75, status: "met" },
      { code: "PLO2", from: ["CLO2"], rate: 100, status: "met" },
      { code: "PLO3", from: [], rate: null, status: "no_data" },
    ]);
  });
});

describe("attainment sheet parsing", () => {
  it("parseScore", () => {
    expect(parseScore(85)).toBe(85);
    expect(parseScore(" 72.5 % ")).toBe(72.5);
    expect(parseScore("")).toBeNull();
    expect(parseScore("N/A")).toBeNull();
    expect(parseScore("tiada")).toBeNull();
    expect(parseScore(101)).toBe("invalid");
    expect(parseScore("abc")).toBe("invalid");
  });

  it("aggregates scores per CLO and never returns student labels", () => {
    const parsed = parseAttainmentRows(
      [
        ["Student", "CLO1", "clo 2"],
        ["A123 Ali", 80, 45],
        ["B456 Siti", "90%", ""],
        [null, null, null],
        ["C789", 49.6, 70],
      ],
      ["CLO1", "CLO2", "CLO3"],
    );
    expect(parsed.errors).toEqual([]);
    expect(parsed.students).toBe(3);
    expect(parsed.warnings).toEqual(["CLO3 has no column; it will show as no data."]);
    const clo1 = parsed.aggregates.find((a) => a.code === "CLO1")!;
    expect(clo1.assessed).toBe(3);
    expect(clo1.scoreSum).toBe(219.6);
    expect(clo1.histogram[50]).toBe(1);
    expect(JSON.stringify(parsed)).not.toMatch(/Ali|Siti|A123/);
  });

  it("rejects unknown/duplicate CLOs and invalid scores", () => {
    expect(parseAttainmentRows([["S", "CLO1", "CLO9"]], ["CLO1"]).errors).toContain("CLO9 is not a CLO of this course.");
    expect(parseAttainmentRows([["S", "CLO1", "CLO1"]], ["CLO1"]).errors).toContain("CLO1 appears more than once.");
    expect(parseAttainmentRows([["S", "Marks"]], ["CLO1"]).errors[0]).toMatch(/not a CLO code/);
    expect(parseAttainmentRows([["S", "CLO1"], ["x", 120]], ["CLO1"]).errors).toEqual(["Row 2, CLO1: scores must be numbers from 0 to 100."]);
    expect(parseAttainmentRows([], ["CLO1"]).errors).toEqual(["The sheet is empty."]);
  });

  it("round-trips through the generated XLSX template", async () => {
    const buf = await buildAttainmentTemplate({ code: "BIT2023", name: "Data Structures" }, [
      { code: "CLO1", statement: "Analyse" },
      { code: "CLO2", statement: "Design" },
    ]);
    const rows = readFirstSheetBounded(new Uint8Array(buf));
    expect(rows[0]).toEqual(["Student (optional label — not stored)", "CLO1", "CLO2"]);
    expect(parseAttainmentRows([...rows, ["s1", 70, 30]], ["CLO1", "CLO2"]).students).toBe(1);
  });
});

/** Build a minimal xlsx zip by hand (stored/deflated entries) to craft hostile inputs. */
function zip(files: Record<string, Buffer | string>, opts: { lieAboutSize?: boolean } = {}): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const data = deflateRawSync(raw);
    const nameBuf = Buffer.from(name);
    const size = opts.lieAboutSize ? 10 : raw.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(size, 22); local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, data);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(size, 24); cd.writeUInt16LE(nameBuf.length, 28); cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(Object.keys(files).length, 8); eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12); eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, cdBuf, eocd]));
}
const sheetXml = (rows: string) => `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;

describe("bounded XLSX reader (P4-F1 regressions)", () => {
  it("reads cells, shared/inline strings, entities and sparse columns", () => {
    const bytes = zip({
      "xl/sharedStrings.xml": `<sst><si><t>Student</t></si><si><r><t>CL</t></r><r><t>O1</t></r></si></sst>`,
      "xl/worksheets/sheet1.xml": sheetXml(
        `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>A &amp; B</t></is></c></row>` +
          `<row r="3"><c r="B3"><v>72.5</v></c></row>`,
      ),
    });
    expect(readFirstSheetBounded(bytes)).toEqual([["Student", "CLO1", null, "A & B"], [], [null, 72.5]]);
  });

  it("rejects a sparse sheet referencing row 1,048,576 quickly", () => {
    const bytes = zip({ "xl/worksheets/sheet1.xml": sheetXml(`<row r="1"><c r="A1"><v>1</v></c></row><row r="1048576"><c r="A1048576"><v>1</v></c></row>`) });
    const t = performance.now();
    expect(() => readFirstSheetBounded(bytes)).toThrow(/At most 5000 student rows/);
    expect(performance.now() - t).toBeLessThan(1000);
  });

  it("rejects column XFD and anything past 200 columns", () => {
    const bytes = zip({ "xl/worksheets/sheet1.xml": sheetXml(`<row r="1"><c r="XFD1"><v>1</v></c></row>`) });
    expect(() => readFirstSheetBounded(bytes)).toThrow(/At most 200 columns/);
    expect(columnIndex("A1")).toBe(0);
    expect(columnIndex("GR1")).toBe(199);
  });

  it("caps real decompressed size even when the archive lies about sizes", () => {
    const huge = sheetXml(`<row r="1"><c r="A1"><v>1</v></c></row>`) + " ".repeat(25 * 1024 * 1024);
    const bytes = zip({ "xl/worksheets/sheet1.xml": huge }, { lieAboutSize: true });
    expect(bytes.length).toBeLessThan(2 * 1024 * 1024);
    expect(() => readFirstSheetBounded(bytes)).toThrow(/expands too much/);
  });

  it("decodes numeric entities safely", () => {
    expect(decodeXml("&#65;&#x42;&lt;&bogus;")).toBe("AB<&bogus;");
  });

  it("reads files written by ExcelJS (template round-trip via the bounded reader)", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Scores");
    ws.addRow(["Student", "CLO1"]);
    ws.addRow(["x", 64]);
    const rows = readFirstSheetBounded(new Uint8Array(await wb.xlsx.writeBuffer()));
    expect(rows).toEqual([["Student", "CLO1"], ["x", 64]]);
  });
});
