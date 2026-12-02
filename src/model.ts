import LZString from "lz-string";
export const MAX_VARIANTS = 500;
export const STORAGE_KEY = "ic-qr-projects-v1";
export type Variant = {
  id: string;
  name: string;
  location: string;
  creative: string;
  placement: string;
  selected: boolean;
};
export type Project = {
  id: string;
  name: string;
  url: string;
  source: string;
  medium: string;
  campaign: string;
  variants: Variant[];
  createdAt: string;
  updatedAt: string;
  example?: boolean;
};
export type ProjectFile = { version: 1; project: Project };
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export function validUrl(value: string) {
  try {
    const u = new URL(value);
    return (
      ["http:", "https:"].includes(u.protocol) &&
      !!u.hostname &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}
export function finalUrl(p: Project, v?: Variant) {
  if (!validUrl(p.url))
    throw new Error(
      "Введите полный адрес, начинающийся с https:// или http://, без логина и пароля.",
    );
  const url = new URL(p.url);
  const tags = {
    utm_source: p.source,
    utm_medium: p.medium,
    utm_campaign: p.campaign,
    utm_term: v?.location ?? "",
    utm_content: v
      ? [
          v.creative && `creative:${v.creative}`,
          v.placement && `placement:${v.placement}`,
        ]
          .filter(Boolean)
          .join("|")
      : "",
  };
  for (const [key, value] of Object.entries(tags))
    if (value.trim()) url.searchParams.set(key, value.trim());
  return url.toString();
}
export function createProject(name = "Новый проект", url = ""): Project {
  const now = new Date().toISOString();
  return {
    id: uid(),
    name,
    url,
    source: "offline",
    medium: "qr",
    campaign: "",
    variants: [],
    createdAt: now,
    updatedAt: now,
  };
}
export const splitValues = (value: string) => [
  ...new Set(
    value
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];
export function matrix(
  locations: string,
  creatives: string,
  placements: string,
): Variant[] {
  const values = [locations, creatives, placements].map((v) =>
    splitValues(v).length ? splitValues(v) : [""],
  );
  if (values.some((vs) => vs.some((v) => v.length > 200)))
    throw new Error(
      "Каждое значение метки должно быть не длиннее 200 символов.",
    );
  const count = values.reduce((n, vs) => n * vs.length, 1);
  if (count > MAX_VARIANTS)
    throw new Error(
      `В одной матрице не больше ${MAX_VARIANTS} вариантов. Сократите число значений.`,
    );
  return values[0].flatMap((location) =>
    values[1].flatMap((creative) =>
      values[2].map((placement) => ({
        id: uid(),
        name:
          [location, creative, placement]
            .filter(Boolean)
            .join(" · ")
            .slice(0, 200) || "QR без дополнительных меток",
        location,
        creative,
        placement,
        selected: true,
      })),
    ),
  );
}
export function demoProject() {
  const p = createProject("Городские маршруты", "https://www.mos.ru/");
  p.source = "city";
  p.campaign = "city_routes";
  p.example = true;
  p.variants = matrix(
    "Парк Горького, ВДНХ, Сокольники",
    "Афиша, Карта",
    "Инфостенд",
  );
  return p;
}
export function safeName(s: string) {
  return (
    s
      .normalize("NFKC")
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
      .replace(/[. ]+$/g, "")
      .trim()
      .slice(0, 90) || "qr"
  );
}
export function fileNames(vs: Variant[]) {
  return vs.map(
    (v, i) => `${String(i + 1).padStart(3, "0")}_${safeName(v.name)}.svg`,
  );
}
function isString(v: unknown, max = 2048): v is string {
  return typeof v === "string" && v.length <= max;
}
export function parseProject(value: unknown, allowDraft = false): Project {
  if (!value || typeof value !== "object")
    throw new Error("Не удалось прочитать файл проекта.");
  const file = value as Partial<ProjectFile>;
  const p = file.project;
  if (
    file.version !== 1 ||
    !p ||
    !isString(p.id, 100) ||
    !isString(p.name, 200) ||
    (!allowDraft && !p.name.trim()) ||
    !isString(p.url, 4096) ||
    (!allowDraft && p.url !== "" && !validUrl(p.url)) ||
    ![p.source, p.medium, p.campaign].every((v) => isString(v, 200)) ||
    !Array.isArray(p.variants) ||
    p.variants.length > MAX_VARIANTS ||
    !isString(p.createdAt, 100) ||
    !isString(p.updatedAt, 100)
  )
    throw new Error(
      "Неподдерживаемый или повреждённый проект. Нужен JSON версии 1, до 500 QR.",
    );
  const seen = new Set<string>();
  for (const v of p.variants) {
    if (
      !v ||
      !isString(v.id, 100) ||
      seen.has(v.id) ||
      !isString(v.name, 200) ||
      ![v.location, v.creative, v.placement].every((s) => isString(s, 200)) ||
      typeof v.selected !== "boolean"
    )
      throw new Error("Некорректные варианты QR в проекте.");
    seen.add(v.id);
  }
  // Copy only supported fields; imported content is always rendered as text.
  return {
    id: p.id,
    name: p.name,
    url: p.url,
    source: p.source,
    medium: p.medium,
    campaign: p.campaign,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    example: p.example === true,
    variants: p.variants.map((v) => ({
      id: v.id,
      name: v.name,
      location: v.location,
      creative: v.creative,
      placement: v.placement,
      selected: v.selected,
    })),
  };
}
export function projectFile(p: Project): ProjectFile {
  return { version: 1, project: p };
}
export function shareUrl(p: Project, base = window.location.href) {
  const url = new URL(base);
  url.hash = `project=${LZString.compressToEncodedURIComponent(JSON.stringify(projectFile(p)))}`;
  if (url.toString().length > 8000)
    throw new Error(
      "Проект слишком большой для ссылки. Скачайте JSON и передайте его получателю.",
    );
  return url.toString();
}
export function readShare(hash: string): Project | null {
  if (!hash.startsWith("#project=")) return null;
  if (hash.length > 8000)
    throw new Error(
      "Ссылка слишком длинная. Попросите автора прислать JSON проекта.",
    );
  try {
    const data = LZString.decompressFromEncodedURIComponent(hash.slice(9));
    if (!data || data.length > 1_000_000) throw new Error();
    return parseProject(JSON.parse(data));
  } catch {
    throw new Error(
      "Ссылка на проект повреждена. Попросите автора отправить её заново или прислать JSON.",
    );
  }
}
export function loadProjects(): Project[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return [demoProject()];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed))
    throw new Error("Не удалось прочитать сохранённые проекты.");
  return parsed.map((project) => parseProject({ version: 1, project }, true));
}
export function saveProjects(projects: Project[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}
export function duplicateProject(p: Project): Project {
  const now = new Date().toISOString();
  return {
    ...p,
    id: uid(),
    name: `${p.name.slice(0, 185)} — копия`,
    variants: p.variants.map((v) => ({ ...v, id: uid() })),
    createdAt: now,
    updatedAt: now,
    example: false,
  };
}
