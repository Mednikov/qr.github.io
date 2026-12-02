import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, Input } from "ic-kit";
import {
  QrCode,
  FolderOpen,
  Zap,
  ChartNoAxesCombined,
  Plus,
  Search,
  Download,
  Share2,
  Upload,
  MoreHorizontal,
  X,
  Copy,
  Trash2,
  Check,
  ChevronLeft,
  Link,
  MapPin,
  Layers,
  SlidersHorizontal,
  ExternalLink,
  Info,
  FileJson,
  CircleHelp,
  LayoutGrid,
  CheckCheck,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";
import {
  createProject,
  duplicateProject,
  finalUrl,
  loadProjects,
  matrix,
  MAX_VARIANTS,
  parseProject,
  projectFile,
  readShare,
  safeName,
  saveProjects,
  shareUrl,
  splitValues,
  uid,
  validUrl,
  type Project,
  type Variant,
} from "./model";
import { createArchive, download, downloadSvg, svgFor } from "./export";

type Page = "projects" | "quick" | "analytics";
type ModalState =
  | { type: "create" }
  | { type: "matrix" }
  | { type: "variant"; variant: Variant }
  | { type: "delete"; project: Project }
  | { type: "share"; url: string }
  | { type: "help" }
  | null;
const initial = (() => {
  let error = "";
  let storageFailed = false;
  let projects: Project[] = [];
  let shared: Project | null = null;
  try {
    projects = loadProjects();
  } catch {
    storageFailed = true;
    error =
      "Не удалось прочитать проекты из браузера. Сохранённые данные не перезаписаны. Можно импортировать JSON; экспортируйте важные проекты перед очисткой хранилища.";
  }
  try {
    shared = readShare(window.location.hash);
  } catch (e) {
    error = (e as Error).message;
  }
  return { projects, shared, error, storageFailed };
})();
const dateLabel = (s: string) =>
  new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
function humanHost(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "Добавьте целевую ссылку";
  }
}
const Icon = ({ children }: { children: ReactNode }) => (
  <span className="tiny-icon" aria-hidden="true">
    {children}
  </span>
);

function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement;
    dialog.showModal();
    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon-btn" onClick={close} aria-label="Закрыть">
          <X size={21} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function QRPreview({ url, size = 200 }: { url: string; size?: number }) {
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setSvg("");
    setError("");
    if (validUrl(url))
      svgFor(url)
        .then((s) => {
          if (active) setSvg(s);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [url]);
  return (
    <div className="qr-image" style={{ width: size, maxWidth: "100%" }}>
      {svg ? (
        <img
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
          width={size}
          height={size}
          alt="Предпросмотр QR-кода"
        />
      ) : (
        <div className="qr-placeholder">
          <QrCode size={64} strokeWidth={1} />
          <span>{error || "QR появится после ввода ссылки"}</span>
        </div>
      )}
    </div>
  );
}
function ProjectForm({
  onSave,
}: {
  onSave: (name: string, url: string) => void;
}) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [tried, setTried] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (name.trim() && validUrl(url)) onSave(name.trim(), url.trim());
      }}
    >
      <p className="muted modal-intro">
        Один проект — одна целевая ссылка и любое число вариантов для разных
        размещений.
      </p>
      <div className="form-stack">
        <Input
          autoFocus
          label="Название проекта"
          placeholder="Например, Летняя кампания"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          required
          fullWidth
        />
        <Input
          label="Целевая ссылка"
          placeholder="https://example.ru"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          maxLength={4096}
          error={tried && !validUrl(url)}
          helperText={
            tried && !validUrl(url)
              ? "Укажите полный HTTP/HTTPS-адрес без логина и пароля"
              : "На эту страницу будут вести QR-коды"
          }
          fullWidth
        />
      </div>
      <div className="modal-actions">
        <Button type="submit" startIcon={<Plus size={18} />}>
          Создать проект
        </Button>
      </div>
    </form>
  );
}
function MatrixForm({
  available,
  onSave,
}: {
  available: number;
  onSave: (vs: Variant[]) => void;
}) {
  const [locations, setLocations] = useState("");
  const [creatives, setCreatives] = useState("");
  const [placements, setPlacements] = useState("");
  const [error, setError] = useState("");
  const count = [locations, creatives, placements].reduce(
    (n, s) => n * Math.max(1, splitValues(s).length),
    1,
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (count <= available) {
          try {
            onSave(matrix(locations, creatives, placements));
          } catch (e) {
            setError((e as Error).message);
          }
        }
      }}
    >
      <p className="muted modal-intro">
        Перечислите значения через запятую или с новой строки. Мы создадим все
        комбинации, а лишние можно исключить.
      </p>
      <div className="form-stack">
        {[
          ["Локации", "Парк Горького, ВДНХ", locations, setLocations],
          ["Креативы", "Афиша, Карта", creatives, setCreatives],
          [
            "Размещения",
            "Инфостенд, Входная группа",
            placements,
            setPlacements,
          ],
        ].map(([label, placeholder, value, setter]) => (
          <label className="field-label" key={label as string}>
            {label as string}
            <textarea
              value={value as string}
              placeholder={placeholder as string}
              maxLength={10000}
              onChange={(e) => (setter as (s: string) => void)(e.target.value)}
            />
          </label>
        ))}
      </div>
      <div className="combination-count">
        <Sparkles size={20} />
        <span>
          Получится <strong>{count}</strong> QR-кодов
        </span>
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      {count > available && (
        <p className="error-text" role="alert">
          Доступно ещё {available} вариантов. В проекте может быть не больше{" "}
          {MAX_VARIANTS} QR.
        </p>
      )}
      <div className="modal-actions">
        <Button type="submit" disabled={count > available}>
          Добавить варианты
        </Button>
      </div>
    </form>
  );
}
function VariantForm({
  variant,
  onSave,
}: {
  variant: Variant;
  onSave: (v: Variant) => void;
}) {
  const [v, setV] = useState(variant);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (v.name.trim()) onSave({ ...v, name: v.name.trim() });
      }}
    >
      <div className="form-stack">
        {(
          [
            ["name", "Название QR"],
            ["location", "Локация · utm_term"],
            ["creative", "Креатив"],
            ["placement", "Размещение"],
          ] as const
        ).map(([key, label]) => (
          <Input
            key={key}
            label={label}
            value={v[key]}
            maxLength={200}
            required={key === "name"}
            onChange={(e) => setV({ ...v, [key]: e.target.value })}
            fullWidth
          />
        ))}
      </div>
      <div className="modal-actions">
        <Button type="submit">Сохранить вариант</Button>
      </div>
    </form>
  );
}

export default function App() {
  const [projects, setProjects] = useState(initial.projects);
  const [shared, setShared] = useState(initial.shared);
  const [storageReady, setStorageReady] = useState(!initial.storageFailed);
  const [storageError, setStorageError] = useState(
    initial.storageFailed ? initial.error : "",
  );
  const [page, setPage] = useState<Page>("projects");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState(
    initial.storageFailed ? "" : initial.error,
  );
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [previewId, setPreviewId] = useState("");
  const importRef = useRef<HTMLInputElement>(null);
  const active = shared ?? projects.find((p) => p.id === activeId) ?? null;
  useEffect(() => {
    if (!storageReady) return;
    try {
      saveProjects(projects);
      setStorageError("");
    } catch {
      setStorageError(
        "Браузер не смог сохранить изменения. Скачайте JSON проекта, чтобы не потерять работу.",
      );
    }
  }, [projects, storageReady]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 5500);
    return () => clearTimeout(t);
  }, [toast]);
  const notify = (s: string) => setToast(s);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify(
        (e as Error).message ||
          "Не удалось выполнить действие. Попробуйте ещё раз.",
      );
    } finally {
      setBusy(false);
    }
  };
  function update(patch: Partial<Project>) {
    if (!active || shared) return;
    setProjects((ps) =>
      ps.map((p) =>
        p.id === active.id
          ? {
              ...p,
              ...patch,
              updatedAt: new Date().toISOString(),
              example: false,
            }
          : p,
      ),
    );
  }
  function open(p: Project) {
    setShared(null);
    history.replaceState(null, "", location.pathname + location.search);
    setActiveId(p.id);
    setPage("projects");
    setPreviewId("");
  }
  function home(next: Page = "projects") {
    setActiveId(null);
    setShared(null);
    setPage(next);
    history.replaceState(null, "", location.pathname + location.search);
  }
  async function importFile(file?: File) {
    if (!file) return;
    if (file.size > 1_000_000) {
      notify("Размер JSON не должен превышать 1 МБ.");
      return;
    }
    try {
      const p = duplicateProject(parseProject(JSON.parse(await file.text())));
      setStorageReady(true);
      setProjects((ps) => [...ps, p]);
      open(p);
      notify("Проект импортирован");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  function exportJson(p: Project) {
    if (!p.name.trim() || (p.url && !validUrl(p.url))) {
      notify("Укажите название и корректную целевую ссылку перед экспортом.");
      return;
    }
    download(
      JSON.stringify(projectFile(p), null, 2),
      `${safeName(p.name)}.json`,
      "application/json",
    );
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Ссылка скопирована");
    } catch {
      notify("Копирование недоступно. Выделите ссылку и скопируйте вручную.");
    }
  }
  const selected = active?.variants.filter((v) => v.selected) ?? [];
  const previewVariant =
    active?.variants.find((v) => v.id === previewId) ??
    selected[0] ??
    active?.variants[0];
  let previewUrl = "";
  try {
    if (active && validUrl(active.url))
      previewUrl = finalUrl(active, previewVariant);
  } catch {
    /* displayed in form */
  }
  const nav = [
    { key: "projects" as const, label: "Проекты", icon: FolderOpen },
    { key: "quick" as const, label: "Быстрый QR", icon: Zap },
    {
      key: "analytics" as const,
      label: "Статистика",
      icon: ChartNoAxesCombined,
    },
  ];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button
          className="wordmark"
          onClick={() => home()}
          aria-label="QR-проекты — главная"
        >
          <span className="brand-mark">
            <QrCode size={25} strokeWidth={2} />
          </span>
          <span>
            QR<span className="wordmark-light"> / проекты</span>
          </span>
        </button>
        <div className="workspace-label">РАБОЧЕЕ ПРОСТРАНСТВО</div>
        <nav aria-label="Основная навигация">
          {nav.map((n) => (
            <button
              key={n.key}
              aria-label={n.label}
              title={n.label}
              className={`nav-item ${page === n.key ? "active" : ""}`}
              onClick={() => home(n.key)}
            >
              <n.icon size={20} />
              <span>{n.label}</span>
              {n.key === "projects" && (
                <span className="nav-count">{projects.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-card">
            <span className="local-icon">
              <Layers size={19} />
            </span>
            <strong>Ваше пространство</strong>
            <p>
              Проекты сохраняются
              <br />в этом браузере
            </p>
            <button
              className="text-action"
              onClick={() => setModal({ type: "help" })}
            >
              Как это работает <CircleHelp size={14} />
            </button>
          </div>
          <div className="version">
            ПРОТОТИП <span>v1.0</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Рабочее пространство <span>/</span>{" "}
            <strong>
              {shared
                ? "Общий проект"
                : page === "quick"
                  ? "Быстрый QR"
                  : page === "analytics"
                    ? "Статистика"
                    : active
                      ? active.name
                      : "Проекты"}
            </strong>
          </div>
          <button
            className="demo-chip"
            onClick={() => setModal({ type: "help" })}
          >
            <span>Демо</span>
            <Info size={14} />
          </button>
        </header>
        <main id="main-content">
          {storageError && (
            <div className="notice error-notice" role="alert">
              <Info size={18} />
              <span>{storageError}</span>
            </div>
          )}
          {page === "quick" ? (
            <Quick busy={busy} run={run} />
          ) : page === "analytics" ? (
            <Analytics projects={projects} />
          ) : active ? (
            <>
              <button className="back-link" onClick={() => home()}>
                <ChevronLeft size={17} /> Все проекты
              </button>
              <div className="page-heading editor-heading">
                <div>
                  <div className="eyebrow">
                    {shared ? "СНИМОК ПРОЕКТА" : "ПРОЕКТ"}
                  </div>
                  <h1>{active.name}</h1>
                  <p>
                    {shared
                      ? "Копия на момент отправки. Доступна для просмотра и скачивания."
                      : "Настройте метки и подготовьте QR-коды к размещению."}
                  </p>
                </div>
                <div className="heading-actions">
                  {shared ? (
                    <Button
                      startIcon={<Copy size={17} />}
                      onClick={() => {
                        const p = duplicateProject(shared);
                        setProjects((ps) => [...ps, p]);
                        setStorageReady(true);
                        open(p);
                        notify("Копия сохранена в ваши проекты");
                      }}
                    >
                      Сохранить копию
                    </Button>
                  ) : (
                    <Button
                      variant="outlined"
                      color="neutral"
                      startIcon={<Share2 size={17} />}
                      onClick={() => {
                        try {
                          if (!active.name.trim() || !validUrl(active.url))
                            throw new Error(
                              "Укажите название и корректную целевую ссылку перед отправкой.",
                            );
                          setModal({ type: "share", url: shareUrl(active) });
                        } catch (e) {
                          notify((e as Error).message);
                        }
                      }}
                    >
                      Поделиться
                    </Button>
                  )}
                  <Button
                    variant="outlined"
                    color="neutral"
                    startIcon={<FileJson size={17} />}
                    onClick={() => exportJson(active)}
                  >
                    JSON
                  </Button>
                </div>
              </div>
              {shared && (
                <div className="notice">
                  <Info size={18} />
                  <span>
                    Изменения автора после отправки не попадут в этот снимок.
                    Сохраните копию, чтобы редактировать проект.
                  </span>
                </div>
              )}
              <div className="editor-layout">
                <div className="editor-main">
                  <section className="panel">
                    <div className="section-heading">
                      <div>
                        <h2>Ссылка и общие метки</h2>
                        <p>
                          Эти параметры используются во всех вариантах проекта.
                        </p>
                      </div>
                      <Link size={20} className="muted" />
                    </div>
                    <div className="form-stack">
                      <Input
                        label="Название проекта"
                        value={active.name}
                        maxLength={200}
                        readOnly={!!shared}
                        onChange={(e) => update({ name: e.target.value })}
                        fullWidth
                      />
                      <Input
                        label="Целевая ссылка"
                        value={active.url}
                        maxLength={4096}
                        placeholder="https://example.ru"
                        readOnly={!!shared}
                        onChange={(e) => update({ url: e.target.value })}
                        error={!!active.url && !validUrl(active.url)}
                        helperText={
                          active.url && !validUrl(active.url)
                            ? "Нужен HTTP/HTTPS-адрес без логина и пароля"
                            : "Параметры ссылки сохранятся, заданные UTM обновятся"
                        }
                        fullWidth
                      />
                      <div className="fields-three">
                        <Input
                          label="Источник · utm_source"
                          value={active.source}
                          maxLength={200}
                          readOnly={!!shared}
                          onChange={(e) => update({ source: e.target.value })}
                          fullWidth
                        />
                        <Input
                          label="Канал · utm_medium"
                          value={active.medium}
                          maxLength={200}
                          readOnly={!!shared}
                          onChange={(e) => update({ medium: e.target.value })}
                          fullWidth
                        />
                        <Input
                          label="Кампания · utm_campaign"
                          value={active.campaign}
                          maxLength={200}
                          readOnly={!!shared}
                          onChange={(e) => update({ campaign: e.target.value })}
                          placeholder="summer_2026"
                          fullWidth
                        />
                      </div>
                    </div>
                  </section>
                  <section className="panel variants-panel">
                    <div className="section-heading">
                      <div>
                        <h2>
                          Варианты QR{" "}
                          <span className="count-pill">
                            {active.variants.length}
                          </span>
                        </h2>
                        <p>
                          Локация → utm_term, креатив и размещение →
                          utm_content.
                        </p>
                      </div>
                      {!shared && (
                        <Button
                          size="sm"
                          variant="tonal"
                          startIcon={<LayoutGrid size={16} />}
                          onClick={() => setModal({ type: "matrix" })}
                          disabled={active.variants.length >= MAX_VARIANTS}
                        >
                          Матрица
                        </Button>
                      )}
                    </div>
                    {active.variants.length ? (
                      <>
                        <div className="selection-bar">
                          <label className="check-label">
                            <input
                              type="checkbox"
                              aria-label="Выбрать все варианты"
                              checked={
                                selected.length === active.variants.length
                              }
                              disabled={!!shared}
                              onChange={(e) =>
                                update({
                                  variants: active.variants.map((v) => ({
                                    ...v,
                                    selected: e.target.checked,
                                  })),
                                })
                              }
                            />
                            <span>
                              Выбрано {selected.length} из{" "}
                              {active.variants.length}
                            </span>
                          </label>
                          {!shared && (
                            <button
                              className="text-action"
                              onClick={() =>
                                update({
                                  variants: active.variants.map((v) => ({
                                    ...v,
                                    selected: !v.selected,
                                  })),
                                })
                              }
                            >
                              Инвертировать
                            </button>
                          )}
                        </div>
                        <div className="variant-list">
                          {active.variants.map((v, i) => (
                            <div
                              key={v.id}
                              className={`variant-row ${previewVariant?.id === v.id ? "previewing" : ""}`}
                            >
                              <input
                                type="checkbox"
                                aria-label={`Включить ${v.name}`}
                                checked={v.selected}
                                disabled={!!shared}
                                onChange={(e) =>
                                  update({
                                    variants: active.variants.map((x) =>
                                      x.id === v.id
                                        ? { ...x, selected: e.target.checked }
                                        : x,
                                    ),
                                  })
                                }
                              />
                              <button
                                className="variant-content"
                                onClick={() => setPreviewId(v.id)}
                              >
                                <span className="variant-name">
                                  <span className="row-index">
                                    {String(i + 1).padStart(2, "0")}
                                  </span>
                                  {v.name || "Без названия"}
                                </span>
                                <span className="variant-tags">
                                  {[v.location, v.creative, v.placement]
                                    .filter(Boolean)
                                    .map((tag, j) => (
                                      <span key={j}>{tag}</span>
                                    ))}
                                  {![v.location, v.creative, v.placement].some(
                                    Boolean,
                                  ) && <span>Без дополнительных меток</span>}
                                </span>
                              </button>
                              <div className="row-actions">
                                <button
                                  className="icon-btn"
                                  aria-label={`Скачать ${v.name} в SVG`}
                                  disabled={busy || !previewUrl}
                                  onClick={() =>
                                    run(() =>
                                      downloadSvg(finalUrl(active, v), v.name),
                                    )
                                  }
                                >
                                  <Download size={17} />
                                </button>
                                {!shared && (
                                  <>
                                    <button
                                      className="icon-btn"
                                      aria-label={`Редактировать ${v.name}`}
                                      onClick={() =>
                                        setModal({
                                          type: "variant",
                                          variant: v,
                                        })
                                      }
                                    >
                                      <SlidersHorizontal size={17} />
                                    </button>
                                    <button
                                      className="icon-btn danger"
                                      aria-label={`Удалить ${v.name}`}
                                      onClick={() =>
                                        update({
                                          variants: active.variants.filter(
                                            (x) => x.id !== v.id,
                                          ),
                                        })
                                      }
                                    >
                                      <X size={17} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="empty-inline">
                        <Layers size={28} />
                        <h3>Добавьте первый вариант</h3>
                        <p>
                          Соберите матрицу размещений или создайте QR вручную.
                        </p>
                      </div>
                    )}
                    {!shared && (
                      <button
                        className="add-variant"
                        disabled={active.variants.length >= MAX_VARIANTS}
                        onClick={() =>
                          setModal({
                            type: "variant",
                            variant: {
                              id: uid(),
                              name: "Новый QR",
                              location: "",
                              creative: "",
                              placement: "",
                              selected: true,
                            },
                          })
                        }
                      >
                        <Plus size={17} /> Добавить вручную
                      </button>
                    )}
                  </section>
                </div>
                <aside className="preview-column">
                  <section className="panel preview-panel">
                    <div className="section-heading">
                      <h2>Предпросмотр</h2>
                      <span className="tag-neutral">SVG</span>
                    </div>
                    <div className="qr-stage">
                      <QRPreview url={previewUrl} size={230} />
                      <span className="qr-stage-caption">
                        {previewVariant?.name || "QR проекта"}
                      </span>
                    </div>
                    <div className="preview-details">
                      <span className="detail-label">ИТОГОВАЯ ССЫЛКА</span>
                      <div className="url-preview">
                        {previewUrl || "Введите корректную целевую ссылку"}
                      </div>
                      {previewUrl.length > 500 && (
                        <p className="density-warning">
                          Плотный QR: сократите метки или увеличьте размер в
                          макете. Проверьте считывание перед печатью.
                        </p>
                      )}
                      <div className="preview-link-actions">
                        <button
                          className="text-action"
                          disabled={!previewUrl}
                          onClick={() => copy(previewUrl)}
                        >
                          <Copy size={14} /> Копировать
                        </button>
                        {previewUrl && (
                          <a
                            className="text-action"
                            href={previewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Проверить <ExternalLink size={14} />
                          </a>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="outlined"
                      color="neutral"
                      className="full-button"
                      startIcon={<Download size={17} />}
                      disabled={!previewUrl || busy}
                      onClick={() =>
                        run(() =>
                          downloadSvg(
                            previewUrl,
                            previewVariant?.name || active.name,
                          ),
                        )
                      }
                    >
                      Скачать этот SVG
                    </Button>
                  </section>
                  <section className="export-panel">
                    <div className="export-icon">
                      <Download size={22} />
                    </div>
                    <h2>Всё готово к размещению</h2>
                    <p>
                      SVG-коды и Excel-таблица с метками и ссылками в одном
                      архиве.
                    </p>
                    <Button
                      className="full-button"
                      startIcon={<Download size={17} />}
                      disabled={!previewUrl || !selected.length || busy}
                      loading={busy}
                      onClick={() =>
                        run(async () => {
                          const blob = await createArchive(active, selected);
                          download(
                            blob,
                            `${safeName(active.name)}.zip`,
                            "application/zip",
                          );
                          notify("Архив подготовлен");
                        })
                      }
                    >
                      Скачать ZIP · {selected.length} QR
                    </Button>
                    <span className="export-footnote">.svg + .xlsx</span>
                  </section>
                  <div className="small-notice">
                    <Info size={17} />
                    <p>
                      QR содержит прямую ссылку. После изменения адреса скачайте
                      и замените код. Динамические QR появятся при подключении
                      сервера.
                    </p>
                  </div>
                </aside>
              </div>
            </>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ОТ ССЫЛКИ ДО РАЗМЕЩЕНИЯ</div>
                  <h1>
                    Ваши QR-проекты<span className="heading-dot">.</span>
                  </h1>
                  <p>
                    Создавайте коды. Размечайте кампании. Держите всё под рукой.
                  </p>
                </div>
                <Button
                  startIcon={<Plus size={19} />}
                  onClick={() => setModal({ type: "create" })}
                >
                  Создать проект
                </Button>
              </div>
              <section className="hero">
                <div className="hero-content">
                  <span className="hero-kicker">
                    <span /> ПРОСТО СКАНИРОВАТЬ. ЛЕГКО УПРАВЛЯТЬ.
                  </span>
                  <h2>
                    Одна ссылка.
                    <br />
                    Много точек контакта.
                  </h2>
                  <p>
                    Для афиш, навигации и городских кампаний.
                    <br />
                    Соберите варианты с метками и скачайте их одним архивом.
                  </p>
                  <button
                    className="hero-button"
                    onClick={() => setModal({ type: "create" })}
                  >
                    Начать новый проект <Plus size={18} />
                  </button>
                </div>
                <div className="hero-art" aria-hidden="true">
                  <div className="orbit orbit-one" />
                  <div className="orbit orbit-two" />
                  <span className="floating-label location-label">
                    <MapPin size={15} /> Парк Горького
                  </span>
                  <div className="art-qr">
                    <QRPreview url="https://www.mos.ru/" size={150} />
                    <div>
                      <span className="art-dot" /> ГОТОВ К РАЗМЕЩЕНИЮ
                    </div>
                  </div>
                  <span className="floating-label svg-label">
                    <Check size={15} /> SVG + UTM
                  </span>
                  <span className="art-cross cross-one">+</span>
                  <span className="art-cross cross-two">+</span>
                </div>
              </section>
              <div className="overview-strip">
                <div>
                  <span className="stat-icon">
                    <FolderOpen size={20} />
                  </span>
                  <span>
                    <strong>{projects.length}</strong>
                    <small>проектов в браузере</small>
                  </span>
                </div>
                <div>
                  <span className="stat-icon">
                    <QrCode size={20} />
                  </span>
                  <span>
                    <strong>
                      {projects.reduce((n, p) => n + p.variants.length, 0)}
                    </strong>
                    <small>вариантов QR</small>
                  </span>
                </div>
                <div className="strip-tip">
                  <CheckCheck size={21} />
                  <span>
                    Векторный SVG
                    <br />
                    <small>Готов для печати</small>
                  </span>
                </div>
              </div>
              <div className="projects-toolbar">
                <div className="section-title">
                  <h2>Все проекты</h2>
                  <span className="count-pill">{projects.length}</span>
                </div>
                <div className="toolbar-actions">
                  <div className="search-box">
                    <Search size={17} />
                    <input
                      aria-label="Поиск проектов"
                      placeholder="Найти проект"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <Button
                    size="sm"
                    variant="outlined"
                    color="neutral"
                    startIcon={<Upload size={16} />}
                    onClick={() => importRef.current?.click()}
                  >
                    Импорт JSON
                  </Button>
                </div>
              </div>
              <div className="project-grid">
                {projects
                  .filter((p) =>
                    `${p.name} ${p.url}`
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .map((p, index) => (
                    <ProjectCard
                      key={p.id}
                      project={p}
                      index={index}
                      open={() => open(p)}
                      duplicate={() => {
                        const copy = duplicateProject(p);
                        setProjects((ps) => [...ps, copy]);
                        notify("Копия проекта создана");
                      }}
                      remove={() => setModal({ type: "delete", project: p })}
                      exportJson={() => exportJson(p)}
                    />
                  ))}
                <button
                  className="new-project-card"
                  onClick={() => setModal({ type: "create" })}
                >
                  <span>
                    <Plus size={25} />
                  </span>
                  <strong>Новый проект</strong>
                  <small>Начните с целевой ссылки</small>
                </button>
              </div>
              {query &&
                !projects.some((p) =>
                  `${p.name} ${p.url}`
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                ) && <p className="muted">По вашему запросу проектов нет.</p>}
              <div className="bottom-note">
                <Info size={16} />
                <span>
                  Работает без регистрации. Для переноса на другое устройство
                  используйте ссылку-снимок или JSON.
                </span>
              </div>
            </>
          )}
          <footer>
            <span>QR-проекты</span>
            <span>Сделано для точных переходов</span>
            <button onClick={() => setModal({ type: "help" })}>
              О прототипе <CircleHelp size={14} />
            </button>
          </footer>
        </main>
      </div>
      <input
        ref={importRef}
        className="visually-hidden"
        type="file"
        accept=".json,application/json"
        aria-label="Импорт файла проекта"
        onChange={(e) => {
          void importFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {toast && (
        <div className="toast" role="status">
          <Info size={18} />
          <span>{toast}</span>
          <button
            className="icon-btn"
            onClick={() => setToast("")}
            aria-label="Скрыть уведомление"
          >
            <X size={17} />
          </button>
        </div>
      )}
      {modal && (
        <Modal
          title={
            modal.type === "create"
              ? "Новый проект"
              : modal.type === "matrix"
                ? "Матрица вариантов"
                : modal.type === "variant"
                  ? "Вариант QR"
                  : modal.type === "delete"
                    ? "Удалить проект?"
                    : modal.type === "share"
                      ? "Поделиться проектом"
                      : "Как работает прототип"
          }
          close={() => setModal(null)}
        >
          {modal.type === "create" && (
            <ProjectForm
              onSave={(name, url) => {
                const p = createProject(name, url);
                setProjects((ps) => [...ps, p]);
                setStorageReady(true);
                open(p);
                setModal(null);
              }}
            />
          )}
          {modal.type === "matrix" && active && (
            <MatrixForm
              available={MAX_VARIANTS - active.variants.length}
              onSave={(vs) => {
                update({ variants: [...active.variants, ...vs] });
                setPreviewId(vs[0].id);
                setModal(null);
                notify(`Добавлено вариантов: ${vs.length}`);
              }}
            />
          )}
          {modal.type === "variant" && active && (
            <VariantForm
              variant={modal.variant}
              onSave={(v) => {
                const exists = active.variants.some((x) => x.id === v.id);
                update({
                  variants: exists
                    ? active.variants.map((x) => (x.id === v.id ? v : x))
                    : [...active.variants, v],
                });
                setPreviewId(v.id);
                setModal(null);
              }}
            />
          )}
          {modal.type === "delete" && (
            <>
              <p className="muted modal-intro">
                Проект «{modal.project.name}» и его настройки будут удалены из
                этого браузера. Скачанные QR останутся рабочими.
              </p>
              <div className="modal-actions">
                <Button
                  variant="outlined"
                  color="neutral"
                  onClick={() => setModal(null)}
                >
                  Отмена
                </Button>
                <Button
                  color="error"
                  onClick={() => {
                    setProjects((ps) =>
                      ps.filter((p) => p.id !== modal.project.id),
                    );
                    setModal(null);
                    notify("Проект удалён");
                  }}
                >
                  Удалить
                </Button>
              </div>
            </>
          )}
          {modal.type === "share" && (
            <>
              <p className="muted modal-intro">
                Отправьте ссылку, чтобы получатель открыл снимок проекта и
                скачал QR. Любой, у кого есть ссылка, увидит её содержимое.
              </p>
              <Input
                label="Ссылка на снимок"
                value={modal.url}
                readOnly
                fullWidth
                onFocus={(e) => e.target.select()}
              />
              <div className="notice share-note">
                <Info size={18} />
                <span>
                  Последующие изменения не синхронизируются. Отправьте новую
                  ссылку, если обновите проект.
                </span>
              </div>
              <div className="modal-actions">
                <Button
                  startIcon={<Copy size={17} />}
                  onClick={() => copy(modal.url)}
                >
                  Скопировать ссылку
                </Button>
              </div>
            </>
          )}
          {modal.type === "help" && (
            <div className="help-content">
              <p>
                Это статический прототип на GitHub Pages с компонентами IC kit.
                Регистрация не нужна.
              </p>
              <h3>Что работает</h3>
              <p>
                Прямые QR в SVG, UTM-метки, матрица вариантов, ZIP с
                Excel-таблицей, локальные проекты и обмен снимками.
              </p>
              <h3>Где хранятся проекты</h3>
              <p>
                В этом браузере. Очистка данных сайта удалит их. Скачивайте JSON
                для резервной копии и переноса между устройствами.
              </p>
              <h3>Что показывает демо</h3>
              <p>
                Статистика — вымышленные данные. Общий каталог, Python-бэкенд,
                динамические редиректы и реальный учёт переходов потребуют
                отдельного сервера. Скачанные сейчас QR содержат неизменяемые
                прямые ссылки.
              </p>
              <Button className="full-button" onClick={() => setModal(null)}>
                Понятно
              </Button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function ProjectCard({
  project: p,
  index,
  open,
  duplicate,
  remove,
  exportJson,
}: {
  project: Project;
  index: number;
  open: () => void;
  duplicate: () => void;
  remove: () => void;
  exportJson: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const handler = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    document.addEventListener("pointerdown", handler);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", handler);
      document.removeEventListener("keydown", escape);
    };
  }, [menu]);
  return (
    <article className="project-card">
      <div className="project-card-top">
        <span className={`project-symbol symbol-${index % 3}`}>
          <FolderOpen size={24} />
        </span>
        <div className="card-badges">
          {p.example && <span className="tag-example">Пример</span>}
          <div className="menu-wrapper" ref={menuRef}>
            <button
              className="icon-btn"
              aria-label={`Действия с проектом ${p.name}`}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <MoreHorizontal size={20} />
            </button>
            {menu && (
              <div className="dropdown">
                <button
                  onClick={() => {
                    duplicate();
                    setMenu(false);
                  }}
                >
                  <Copy size={15} /> Дублировать
                </button>
                <button
                  onClick={() => {
                    exportJson();
                    setMenu(false);
                  }}
                >
                  <FileJson size={15} /> Экспорт JSON
                </button>
                <button
                  className="danger"
                  onClick={() => {
                    remove();
                    setMenu(false);
                  }}
                >
                  <Trash2 size={15} /> Удалить
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      <button className="project-open" onClick={open}>
        <h3>{p.name || "Без названия"}</h3>
        <span className="project-url">
          <Link size={14} />
          {humanHost(p.url)}
        </span>
      </button>
      <div className="project-meta">
        <span>
          <QrCode size={15} />
          {p.variants.length} QR-кодов
        </span>
        <span>Прямые ссылки</span>
      </div>
      <div className="project-card-footer">
        <span>Изменён {dateLabel(p.updatedAt)}</span>
        <button onClick={open} aria-label={`Открыть проект ${p.name}`}>
          <ArrowUpRight size={19} />
        </button>
      </div>
    </article>
  );
}
function Quick({
  busy,
  run,
}: {
  busy: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
}) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("Мой QR");
  const valid = validUrl(url);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ОДНА ССЫЛКА — ОДИН КОД</div>
          <h1>
            Быстрый QR<span className="heading-dot">.</span>
          </h1>
          <p>
            Вставьте ссылку и скачайте SVG. Без проекта и дополнительных меток.
          </p>
        </div>
      </div>
      <div className="quick-layout">
        <section className="panel quick-form">
          <span className="feature-symbol">
            <Zap size={26} />
          </span>
          <h2>Куда ведёт ваш QR?</h2>
          <p className="muted">
            Укажите полный адрес страницы. Существующие параметры ссылки
            останутся на месте.
          </p>
          <div className="form-stack">
            <Input
              label="Целевая ссылка"
              placeholder="https://example.ru"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              error={!!url && !valid}
              helperText={
                url && !valid
                  ? "Укажите HTTP/HTTPS-адрес без логина и пароля"
                  : "QR будет открывать эту страницу напрямую"
              }
              maxLength={4096}
              fullWidth
            />
            <Input
              label="Название файла"
              value={name}
              maxLength={200}
              onChange={(e) => setName(e.target.value)}
              fullWidth
            />
            {url.length > 500 && (
              <p className="density-warning">
                Длинная ссылка создаёт плотный QR. Проверьте считывание перед
                печатью.
              </p>
            )}
            <Button
              startIcon={<Download size={18} />}
              disabled={!valid || busy}
              loading={busy}
              onClick={() => run(() => downloadSvg(url, name))}
            >
              Скачать SVG
            </Button>
          </div>
          <div className="small-notice">
            <Info size={17} />
            <p>
              Для изменения адреса потребуется новый QR. Векторный SVG подходит
              для печати в любом размере; проверьте считывание в конечном
              макете.
            </p>
          </div>
        </section>
        <section className="panel quick-preview">
          <span className="detail-label">ВАШ QR-КОД</span>
          <QRPreview url={valid ? url : ""} size={300} />
          <span className="tag-neutral">SVG · чёрно-белый · без логотипа</span>
          <p className="muted">Защитное поле уже включено</p>
        </section>
      </div>
    </>
  );
}
function Analytics({ projects }: { projects: Project[] }) {
  const [projectId, setProjectId] = useState("all");
  const [days, setDays] = useState(14);
  const [dimension, setDimension] = useState("location");
  const rows = useMemo(() => {
    const source =
      projectId === "all"
        ? projects
        : projects.filter((p) => p.id === projectId);
    return source.flatMap((p) =>
      p.variants.map((v, i) => ({
        ...v,
        project: p.name,
        daily: Array.from(
          { length: 30 },
          (_, d) =>
            ((v.name.length * 7 + i * 13 + d * 17) % 31) +
            (d % 7 === 0 ? 20 : 2),
        ),
      })),
    );
  }, [projects, projectId]);
  const daily = Array.from({ length: days }, (_, i) =>
    rows.reduce((n, r) => n + r.daily[30 - days + i], 0),
  );
  const total = daily.reduce((a, b) => a + b, 0);
  const max = Math.max(...daily, 1);
  const groups = new Map<string, number>();
  rows.forEach((r) => {
    const label =
      dimension === "qr"
        ? `${r.project} / ${r.name}`
        : r[dimension as "location" | "creative" | "placement"] || "Без метки";
    groups.set(
      label,
      (groups.get(label) ?? 0) +
        r.daily.slice(-days).reduce((a, b) => a + b, 0),
    );
  });
  const sorted = [...groups].sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ОТ РАЗМЕЩЕНИЯ К РЕЗУЛЬТАТУ</div>
          <h1>
            Статистика<span className="heading-dot">.</span>
          </h1>
          <p>Так будет выглядеть аналитика после подключения сервера.</p>
        </div>
        <span className="demo-label">
          <Info size={15} /> Демонстрационные данные
        </span>
      </div>
      <div className="notice">
        <Info size={18} />
        <span>
          Все числа вымышлены. Прототип не собирает сканирования или переходы
          пользователей.
        </span>
      </div>
      <div className="analytics-filters">
        <label>
          Проект
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            <option value="all">Все проекты</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Период
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value={7}>Последние 7 дней</option>
            <option value={14}>Последние 14 дней</option>
            <option value={30}>Последние 30 дней</option>
          </select>
        </label>
      </div>
      <div className="analytics-stats">
        <div className="panel">
          <Icon>
            <ChartNoAxesCombined size={21} />
          </Icon>
          <span>Переходы за период</span>
          <strong>{total.toLocaleString("ru-RU")}</strong>
          <small>Демо · все переходы, без оценки уникальности</small>
        </div>
        <div className="panel">
          <Icon>
            <QrCode size={21} />
          </Icon>
          <span>QR в отчёте</span>
          <strong>{rows.length}</strong>
          <small>Все варианты выбранных проектов</small>
        </div>
        <div className="panel">
          <Icon>
            <Layers size={21} />
          </Icon>
          <span>В среднем в день</span>
          <strong>{Math.round(total / days).toLocaleString("ru-RU")}</strong>
          <small>Демонстрационные переходы</small>
        </div>
      </div>
      <section className="panel chart-panel">
        <div className="section-heading">
          <div>
            <h2>Переходы по дням</h2>
            <p>Пример распределения активности</p>
          </div>
          <span className="chart-legend">
            <i /> Переходы
          </span>
        </div>
        {!rows.length ? (
          <div className="empty-inline">
            <ChartNoAxesCombined size={28} />
            <p>Добавьте варианты QR, чтобы увидеть пример отчёта.</p>
          </div>
        ) : (
          <div
            className="bar-chart"
            role="img"
            aria-label={`Демонстрационные переходы за ${days} дней: ${daily.join(", ")}`}
          >
            <div className="chart-grid">
              <span>{max}</span>
              <span>{Math.round(max / 2)}</span>
              <span>0</span>
            </div>
            <div className="chart-bars">
              {daily.map((n, i) => {
                const d = new Date();
                d.setDate(d.getDate() - days + i + 1);
                const label = d.toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "short",
                });
                return (
                  <div className="bar-column" key={i}>
                    <div className="bar-space">
                      <div
                        className="chart-bar"
                        style={{ height: `${Math.max(1, (n / max) * 100)}%` }}
                        title={`${label}: ${n}`}
                      />
                    </div>
                    <span>
                      {i === 0 ||
                      i === daily.length - 1 ||
                      (days <= 14 && i % 3 === 0)
                        ? label
                        : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
      <section className="panel">
        <div className="section-heading">
          <h2>Разбивка по меткам</h2>
          <label className="inline-select">
            <span className="visually-hidden">Группировка</span>
            <select
              value={dimension}
              onChange={(e) => setDimension(e.target.value)}
            >
              <option value="location">Локация</option>
              <option value="creative">Креатив</option>
              <option value="placement">Размещение</option>
              <option value="qr">QR-код</option>
            </select>
          </label>
        </div>
        <div className="breakdown-header">
          <span>Значение</span>
          <span>Переходы / доля</span>
        </div>
        {sorted.map(([label, count]) => (
          <div className="breakdown-row" key={label}>
            <div>
              <strong>{label}</strong>
              <div className="progress-track">
                <i style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
              </div>
            </div>
            <span>
              {count.toLocaleString("ru-RU")}{" "}
              <small>{total ? Math.round((count / total) * 100) : 0}%</small>
            </span>
          </div>
        ))}
        {!sorted.length && (
          <p className="muted">Нет вариантов для отображения.</p>
        )}
      </section>
    </>
  );
}
