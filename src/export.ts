import QRCode from "qrcode";
import {
  fileNames,
  finalUrl,
  safeName,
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
      "Ссылка слишком длинная для QR. Сократите адрес или значения меток.",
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
  if (!variants.length) throw new Error("Выберите хотя бы один QR для архива.");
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
  sheet.columns = [
    { header: "Название QR", key: "name", width: 40 },
    { header: "Файл SVG", key: "file", width: 50 },
    { header: "Локация / utm_term", key: "location", width: 25 },
    { header: "Креатив", key: "creative", width: 25 },
    { header: "Размещение", key: "placement", width: 25 },
    { header: "utm_source", key: "source", width: 20 },
    { header: "utm_medium", key: "medium", width: 20 },
    { header: "utm_campaign", key: "campaign", width: 25 },
    { header: "utm_content", key: "content", width: 45 },
    { header: "Итоговая ссылка", key: "url", width: 90 },
    { header: "Тип QR", key: "mode", width: 22 },
  ];
  const names = fileNames(variants);
  // Sequential generation keeps memory bounded for large projects.
  for (let i = 0; i < variants.length; i++) {
    const v = variants[i];
    const url = finalUrl(p, v);
    zip.file(`svg/${names[i]}`, await svgFor(url));
    const row = sheet.addRow({
      name: v.name,
      file: { text: names[i], hyperlink: `svg/${names[i]}` },
      location: v.location,
      creative: v.creative,
      placement: v.placement,
      source: new URL(url).searchParams.get("utm_source") || "",
      medium: new URL(url).searchParams.get("utm_medium") || "",
      campaign: new URL(url).searchParams.get("utm_campaign") || "",
      content: new URL(url).searchParams.get("utm_content") || "",
      url: { text: url, hyperlink: url },
      mode: "Прямая ссылка",
    });
    row.alignment = { vertical: "top", wrapText: true };
    row.height = 44;
    for (const col of [2, 10])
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
  sheet.autoFilter = { from: "A1", to: `K${variants.length + 1}` };
  zip.file("QR-навигация.xlsx", await book.xlsx.writeBuffer());
  zip.file(
    "Прочитайте.txt",
    "QR-проекты\n\nSVG находятся в папке svg. QR-навигация.xlsx содержит метки, имена файлов и полные итоговые ссылки.\nQR содержат прямые ссылки. После изменения целевого адреса необходимо заново скачать и заменить QR.\nСтатистика в приложении демонстрационная.\n",
  );
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}
