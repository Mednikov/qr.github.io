import { describe, it, expect } from "vitest";
import {
  createProject,
  demoProject,
  finalUrl,
  matrix,
  parseProject,
  projectFile,
  readShare,
  shareUrl,
  fileNames,
  safeName,
  validUrl,
} from "../src/model";
import { createArchive, svgFor } from "../src/export";
import QRCode from "qrcode";
import jsQR from "jsqr";
import JSZip from "jszip";
import ExcelJS from "exceljs";

describe("URL and UTM", () => {
  it("preserves query and fragment, replaces provided UTM, encodes Russian values", () => {
    const p = createProject(
      "Тест",
      "https://example.org/path?keep=yes&utm_source=old&utm_campaign=existing#section",
    );
    p.source = "город";
    p.medium = "qr";
    p.campaign = "";
    const v = matrix("Парк Горького", "Афиша", "Вход")[0];
    const u = new URL(finalUrl(p, v));
    expect(u.hash).toBe("#section");
    expect(u.searchParams.get("keep")).toBe("yes");
    expect(u.searchParams.get("utm_source")).toBe("город");
    expect(u.searchParams.get("utm_campaign")).toBe("existing");
    expect(u.searchParams.get("utm_term")).toBe("Парк Горького");
    expect(u.searchParams.get("utm_content")).toBe(
      "creative:Афиша|placement:Вход",
    );
  });
  it("rejects dangerous and incomplete URLs", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,test",
      "example.org",
      "ftp://example.org",
      "https://user:pass@example.org",
    ])
      expect(validUrl(url)).toBe(false);
    expect(validUrl("https://пример.рф/")).toBe(true);
  });
});
describe("variants and project interchange", () => {
  it("creates combinations, deduplicates values, supports blank dimensions and enforces limit", () => {
    expect(matrix("A, A, B", "C\nD", "E").length).toBe(4);
    expect(matrix("", "", "")).toHaveLength(1);
    expect(() =>
      matrix(
        Array.from({ length: 501 }, (_, i) => String(i)).join(","),
        "",
        "",
      ),
    ).toThrow();
  });
  it("round-trips JSON and compressed snapshots independently", () => {
    const p = demoProject();
    const link = shareUrl(p, "https://example.org/qr/");
    expect(parseProject(JSON.parse(JSON.stringify(projectFile(p))))).toEqual(p);
    const imported = readShare(new URL(link).hash)!;
    p.name = "Changed";
    expect(imported.name).toBe("Городские маршруты");
  });
  it("rejects malformed, oversized and unsupported projects", () => {
    expect(() =>
      parseProject({ version: 2, project: demoProject() }),
    ).toThrow();
    const p = demoProject();
    p.variants.push(p.variants[0]);
    expect(() => parseProject(projectFile(p))).toThrow();
    expect(() => readShare("#project=broken")).toThrow();
    expect(() => readShare("#project=" + "a".repeat(8001))).toThrow();
  });
  it("creates unique safe SVG file names even for identical labels", () => {
    const vs = matrix("A,B", "", "");
    vs[0].name = "../QR:*";
    vs[1].name = "../QR:*";
    const files = fileNames(vs);
    expect(new Set(files).size).toBe(2);
    expect(files.every((f) => !f.includes("/"))).toBe(true);
    expect(safeName("")).toBe("qr");
  });
});
describe("draft recovery", () => {
  it("restores incomplete local edits without dropping the project", () => {
    const p = createProject("", "https://unfinished");
    p.url = "htt";
    expect(parseProject(projectFile(p), true)).toMatchObject(p);
    expect(() => parseProject(projectFile(p))).toThrow();
  });
  it("rejects overlong matrix labels and limits generated names", () => {
    expect(() => matrix("a".repeat(201), "", "")).toThrow();
    expect(
      matrix("a".repeat(200), "b".repeat(200), "c".repeat(200))[0].name.length,
    ).toBe(200);
  });
});
describe("usable QR and archive", () => {
  it("decodes an actual QR matrix back to the full UTM URL", async () => {
    const p = demoProject();
    const url = finalUrl(p, p.variants[0]);
    const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
    const scale = 5;
    const margin = 4;
    const size = (qr.modules.size + margin * 2) * scale;
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const mx = Math.floor(x / scale) - margin;
        const my = Math.floor(y / scale) - margin;
        if (
          mx >= 0 &&
          my >= 0 &&
          mx < qr.modules.size &&
          my < qr.modules.size &&
          qr.modules.get(my, mx)
        ) {
          const i = (y * size + x) * 4;
          pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
        }
      }
    expect(jsQR(pixels, size, size)?.data).toBe(url);
    expect(await svgFor(url)).toContain("<svg");
  });
  it("contains matching selected SVGs and navigable Excel with literal labels", async () => {
    const p = demoProject();
    p.variants[0].name = '=HYPERLINK("bad")';
    const selected = [p.variants[0], p.variants[2]];
    const blob = await createArchive(p, selected);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const names = fileNames(selected);
    for (const name of names)
      expect(await zip.file(`svg/${name}`)!.async("string")).toContain("<svg");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(
      await zip.file("QR-навигация.xlsx")!.async("arraybuffer"),
    );
    const sheet = book.getWorksheet("QR-коды")!;
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getCell("A2").value).toBe(p.variants[0].name);
    expect(sheet.getCell("B2").value).toMatchObject({
      text: names[0],
      hyperlink: `svg/${names[0]}`,
    });
    expect(sheet.getCell("J2").value).toMatchObject({
      text: finalUrl(p, selected[0]),
      hyperlink: finalUrl(p, selected[0]),
    });
    expect(sheet.getCell("C3").value).toBe(selected[1].location);
  });
});
