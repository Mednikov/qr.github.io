import { describe, it, expect } from "vitest";
import {
  createProject,
  createNode,
  demoProject,
  duplicateProject,
  finalUrl,
  parseProject,
  projectFile,
  readShare,
  shareUrl,
  fileNames,
  safeName,
  validUrl,
  treeRows,
  removeBranch,
  qrVariants,
  finalVariants,
  selectFinalVariants,
} from "../src/model";
import { createArchive, svgFor } from "../src/export";
import QRCode from "qrcode";
import jsQR from "jsqr";
import JSZip from "jszip";
import ExcelJS from "exceljs";

describe("arbitrary parameter trees", () => {
  it("counts terminal variations independently of selection and selects leaves only", () => {
    const p = createProject("Tree", "https://example.org");
    const root = { ...createNode(), selected: false };
    const middle = { ...createNode(root.id), selected: false };
    const leaf = { ...createNode(middle.id), selected: false };
    const sibling = { ...createNode(root.id), selected: false };
    const standalone = { ...createNode(), selected: false };
    p.variants = [leaf, standalone, middle, sibling, root];
    expect(finalVariants(p).map((n) => n.id)).toEqual([
      leaf.id,
      standalone.id,
      sibling.id,
    ]);
    expect(p.variants.filter((n) => n.selected)).toHaveLength(0);
    p.variants = selectFinalVariants(p);
    expect(p.variants.filter((n) => n.selected).map((n) => n.id)).toEqual([
      leaf.id,
      standalone.id,
      sibling.id,
    ]);
    p.variants = p.variants.map((n) => ({ ...n, selected: true }));
    expect(finalVariants(p)).toHaveLength(3);
    expect(selectFinalVariants(p).filter((n) => n.selected)).toHaveLength(3);
    p.variants = [];
    expect(finalVariants(p)).toHaveLength(1);
  });

  it("inherits ancestors, overrides duplicate keys, preserves unrelated query/hash and exact values", () => {
    const p = createProject(
      "Тест",
      "https://example.org/path?keep=yes&region=old#section",
    );
    const root = { ...createNode(), key: "region", value: "Москва" };
    const child = {
      ...createNode(root.id),
      key: "Любой ключ & =",
      value: "  значение / ? & =  ",
    };
    const leaf = { ...createNode(child.id), key: "region", value: "" };
    const sibling = { ...createNode(root.id), key: "another", value: "branch" };
    p.variants = [root, child, leaf, sibling];
    const u = new URL(finalUrl(p, leaf));
    expect(u.hash).toBe("#section");
    expect(u.searchParams.get("keep")).toBe("yes");
    expect(u.searchParams.get("region")).toBe("");
    expect(u.searchParams.get(child.key)).toBe(child.value);
    expect(u.searchParams.has("another")).toBe(false);
    expect(new URL(finalUrl(p, sibling)).searchParams.has(child.key)).toBe(
      false,
    );
  });
  it("supports deep trees, unordered storage, duplication and subtree deletion", () => {
    const p = createProject("Deep", "https://example.org");
    let parentId: string | null = null;
    for (let i = 0; i < 120; i++) {
      const n = { ...createNode(parentId), key: `key${i}`, value: `value${i}` };
      p.variants.push(n);
      parentId = n.id;
    }
    const url = finalUrl(p, p.variants.at(-1));
    expect(new URL(url).searchParams.size).toBe(120);
    const restored = parseProject(
      projectFile({ ...p, variants: [...p.variants].reverse() }),
    );
    expect(treeRows(restored).at(-1)?.depth).toBe(119);
    const copy = duplicateProject(restored);
    expect(finalUrl(copy, copy.variants[0])).toBe(url);
    expect(
      copy.variants.every((n) => !p.variants.some((old) => old.id === n.id)),
    ).toBe(true);
    expect(removeBranch(p, p.variants[10].id)).toHaveLength(10);
  });
  it("creates a plain QR with just a project URL", () => {
    const p = createProject("Quick", "https://example.org/?existing=ok");
    expect(qrVariants(p)).toHaveLength(1);
    expect(finalUrl(p, qrVariants(p)[0])).toBe(p.url);
    expect(finalUrl(p)).toBe(p.url);
  });
  it("handles keys resembling object properties as ordinary parameters", () => {
    const p = createProject("Keys", "https://example.org");
    const n = { ...createNode(), key: "__proto__", value: "safe" };
    p.variants = [n];
    expect(new URL(finalUrl(p, n)).searchParams.get("__proto__")).toBe("safe");
  });
  it("rejects unsafe URLs", () => {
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
describe("project persistence and migration", () => {
  it("round-trips JSON and compressed snapshots independently", () => {
    const p = demoProject();
    const link = shareUrl(p, "https://example.org/qr/");
    expect(parseProject(JSON.parse(JSON.stringify(projectFile(p))))).toEqual(p);
    const imported = readShare(new URL(link).hash)!;
    p.name = "Changed";
    expect(imported.name).toBe("Городские маршруты");
  });
  it("migrates v1 projects without changing existing QR destinations", () => {
    const p = {
      ...createProject(
        "Legacy",
        "https://example.org/?keep=1&utm_campaign=existing&utm_content=old#part",
      ),
      source: " city ",
      medium: "qr",
      campaign: "",
      variants: [
        {
          id: "v1",
          name: "Park",
          location: " Парк ",
          creative: "Афиша",
          placement: "Вход",
          selected: true,
        },
        {
          id: "v2",
          name: "Base",
          location: "",
          creative: "",
          placement: "",
          selected: false,
        },
      ],
    };
    const imported = parseProject({ version: 1, project: p });
    const first = new URL(
      finalUrl(
        imported,
        imported.variants.find((n) => n.id === "v1"),
      ),
    );
    expect(first.searchParams.get("utm_source")).toBe("city");
    expect(first.searchParams.get("utm_term")).toBe("Парк");
    expect(first.searchParams.get("utm_content")).toBe(
      "creative:Афиша|placement:Вход",
    );
    expect(first.searchParams.get("utm_campaign")).toBe("existing");
    expect(first.hash).toBe("#part");
    const second = new URL(
      finalUrl(
        imported,
        imported.variants.find((n) => n.id === "v2"),
      ),
    );
    expect(second.searchParams.get("utm_content")).toBe("old");
    expect(imported.variants.filter((n) => n.selected)).toHaveLength(1);
  });
  it("preserves legacy base QR when there were no variants", () => {
    const p = {
      ...createProject("Legacy", "https://example.org"),
      source: "offline",
      medium: "qr",
      campaign: "",
    };
    const imported = parseProject({ version: 1, project: p });
    expect(
      new URL(
        finalUrl(
          imported,
          qrVariants(imported).find((n) => n.selected),
        ),
      ).searchParams.get("utm_medium"),
    ).toBe("qr");
  });
  it("rejects duplicates, missing parents, cycles, unsupported versions and broken shares", () => {
    const p = demoProject();
    expect(() => parseProject({ version: 3, project: p })).toThrow();
    expect(() =>
      parseProject(
        projectFile({ ...p, variants: [...p.variants, p.variants[0]] }),
      ),
    ).toThrow();
    expect(() =>
      parseProject(
        projectFile({ ...p, variants: [{ ...createNode("missing") }] }),
      ),
    ).toThrow();
    const n = createNode();
    n.parentId = n.id;
    expect(() => parseProject(projectFile({ ...p, variants: [n] }))).toThrow();
    expect(() => readShare("#project=broken")).toThrow();
    expect(() => readShare("#project=" + "a".repeat(8001))).toThrow();
  });
  it("restores incomplete drafts and uses unique safe file names", () => {
    const p = createProject("", "htt");
    expect(parseProject(projectFile(p), true)).toEqual(p);
    expect(() => parseProject(projectFile(p))).toThrow();
    const vs = [
      { ...createNode(), name: "../QR:*" },
      { ...createNode(), name: "../QR:*" },
    ];
    expect(new Set(fileNames(vs)).size).toBe(2);
    expect(fileNames(vs).every((f) => !f.includes("/"))).toBe(true);
    expect(safeName("")).toBe("qr");
  });
});
describe("QR generation and exports", () => {
  it("decodes a generated matrix to the full inherited URL", async () => {
    const p = demoProject();
    const url = finalUrl(p, p.variants[2]);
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
  it("exports matching selected SVGs and dynamic Excel columns, even metadata-like keys", async () => {
    const p = demoProject();
    p.variants[2].name = '=HYPERLINK("bad")';
    p.variants[2].key = "Название QR";
    const selected = [p.variants[2], p.variants[3]];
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
    expect(sheet.getCell("A2").value).toBe(p.variants[2].name);
    expect(sheet.getCell("B2").value).toMatchObject({
      text: names[0],
      hyperlink: `svg/${names[0]}`,
    });
    expect(sheet.getCell("D2").value).toMatchObject({
      text: finalUrl(p, selected[0]),
      hyperlink: finalUrl(p, selected[0]),
    });
    expect(sheet.getCell("G1").value).toBe("Название QR");
    expect(sheet.getCell("G2").value).toBe(p.variants[2].value);
  });
});
