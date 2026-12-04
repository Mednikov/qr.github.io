import QRCode from "qrcode";
import {
  fileNames,
  finalUrl,
  safeName,
  variantName,
  nodePath,
  type Project,
  type Variant,
} from "./model";
export async function svgFor(url: string) {
  try {
    return await QRCode.toString(url, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 4,
      width: 1024,
      color: { dark: "#000000", light: "#ffffff" },
    });
  } catch {
    throw new Error(
      "Ссылка слишком длинная для QR. Сократите адрес или значения параметров.",
    );
  }
}
export function download(
  data: BlobPart,
  name: string,
  type = "application/octet-stream",
) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export async function downloadSvg(url: string, name: string) {
  download(await svgFor(url), `${safeName(name)}.svg`, "image/svg+xml");
}
export async function createArchive(p: Project, variants: Variant[]) {
  if (!variants.length) throw new Error("Выберите хотя бы один QR.");
  const [{ default: JSZip }, ExcelJS] = await Promise.all([
    import("jszip"),
    import("exceljs"),
  ]);
  const zip = new JSZip();
  const book = new ExcelJS.Workbook();
  book.creator = "QR-проекты";
  const sheet = book.addWorksheet("QR-коды", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  // Index columns by position so arbitrary user keys cannot collide with metadata.
  const urls = variants.map((v) => finalUrl(p, v));
  const keys = [
    ...new Set(urls.flatMap((url) => [...new URL(url).searchParams.keys()])),
  ];
  sheet.columns = [
    { header: "Название QR", width: 40 },
    { header: "Файл SVG", width: 50 },
    { header: "Ветка параметров", width: 60 },
    { header: "Итоговая ссылка", width: 90 },
    ...keys.map((header) => ({ header, width: 28 })),
  ];
  const names = fileNames(variants);
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const url = urls[i];
    const params = new URL(url).searchParams;
    zip.file(`svg/${names[i]}`, await svgFor(url));
    const row = sheet.addRow([
      variantName(v),
      { text: names[i], hyperlink: `svg/${names[i]}` },
      nodePath(p, v)
        .filter((n) => n.key)
        .map((n) => `${n.key}=${n.value}`)
        .join(" / "),
      { text: url, hyperlink: url },
      ...keys.map((key) => params.getAll(key).join(" | ")),
    ]);
    row.alignment = { vertical: "top", wrapText: true };
    row.height = 44;
    for (const col of [2, 4])
      row.getCell(col).font = { color: { argb: "FF2459BD" }, underline: true };
  }
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).height = 30;
  sheet.getRow(1).eachCell((c) => {
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF202328" },
    };
  });
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: variants.length + 1, column: 4 + keys.length },
  };
  zip.file("QR-навигация.xlsx", await book.xlsx.writeBuffer());
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
