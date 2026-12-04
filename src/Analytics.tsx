import { useMemo, useState } from "react";
import { ChartNoAxesCombined } from "lucide-react";
import { Select } from "ic-kit";
import { type Project } from "./model";
import {
  demoVisits,
  trafficGroups,
  DEVICES,
  type TrafficGroup,
} from "./demo-analytics";

export default function Analytics({ projects }: { projects: Project[] }) {
  const [period, setPeriod] = useState(7);
  const [projectId, setProjectId] = useState("");
  const [key, setKey] = useState("utm_source");
  const [device, setDevice] = useState("");
  const allVisits = useMemo(
    () => demoVisits(projects, period),
    [projects, period],
  );
  const projectVisits = allVisits.filter(
    (v) => !projectId || v.projectId === projectId,
  );
  const visits = projectVisits.filter((v) => !device || v.device === device);
  const keys = [
    ...new Set([
      "utm_source",
      "utm_medium",
      "utm_campaign",
      ...projectVisits.flatMap((v) => v.parameters.map(([k]) => k)),
    ]),
  ];
  const groupKey = keys.includes(key) ? key : keys[0];
  const series = trafficGroups(visits, (v) => v.day).sort((a, b) =>
    a.value.localeCompare(b.value),
  );
  const maximum = Math.max(1, ...series.map((v) => v.visits));
  const sources = trafficGroups(
    visits,
    (v) =>
      v.parameters
        .filter(([k]) => k === groupKey)
        .map(([, value]) => value)
        .join(" · ") || "Без метки",
  );
  const qrs = trafficGroups(visits, (v) => `${v.projectId}/${v.qrId}`);
  const qrNames = new Map(
    visits.map((v) => [
      `${v.projectId}/${v.qrId}`,
      { name: v.qrName, project: v.projectName },
    ]),
  );
  const unique = new Set(visits.map((v) => v.visitor)).size;
  const mobile = visits.length
    ? Math.round(
        (visits.filter((v) => v.device === "Телефон").length / visits.length) *
          100,
      )
    : 0;
  return (
    <section className="analytics" aria-label="Статистика переходов">
      <div className="analytics-filters">
        <Select
          className="stable-field analytics-select"
          id="analytics-period"
          label="Период статистики"
          size="md"
          fullWidth
          value={String(period)}
          onChange={(value) => setPeriod(Number(value))}
          options={[
            { value: "7", label: "7 дней" },
            { value: "30", label: "30 дней" },
            { value: "90", label: "90 дней" },
          ]}
        />
        <Select
          className="stable-field analytics-select"
          id="analytics-project"
          label="Проект статистики"
          size="md"
          fullWidth
          value={projectId}
          onChange={setProjectId}
          options={[
            { value: "", label: "Все проекты" },
            ...projects.map((p) => ({
              value: p.id,
              label: p.name || "Новый проект",
            })),
          ]}
        />
        <Select
          className="stable-field analytics-select"
          id="analytics-device"
          label="Устройство"
          size="md"
          fullWidth
          value={device}
          onChange={setDevice}
          options={[
            { value: "", label: "Все устройства" },
            ...DEVICES.map((value) => ({ value, label: value })),
          ]}
        />
      </div>
      <dl className="stats-summary">
        <div>
          <dt>Переходы</dt>
          <dd>{visits.length.toLocaleString("ru-RU")}</dd>
        </div>
        <div>
          <dt>Уникальные</dt>
          <dd>{unique.toLocaleString("ru-RU")}</dd>
        </div>
        <div>
          <dt>С телефона</dt>
          <dd>{mobile}%</dd>
        </div>
      </dl>
      {visits.length ? (
        <>
          <div className="analytics-section">
            <div className="section-head">
              <h2>Переходы по дням</h2>
              <span className="analytics-meta">
                {series[0]?.value.slice(5).split("-").reverse().join(".")} —{" "}
                {series.at(-1)?.value.slice(5).split("-").reverse().join(".")}
              </span>
            </div>
            <div
              className="traffic-chart"
              role="img"
              aria-label={series
                .map((row) => `${row.value}: ${row.visits}`)
                .join("; ")}
            >
              {series.map((row, i) => (
                <div
                  className="traffic-day"
                  key={row.value}
                  title={`${row.value}: ${row.visits} переходов, ${row.unique} уникальных`}
                >
                  <div className="traffic-bar-space">
                    <div
                      className="traffic-bar"
                      style={{ height: `${(row.visits / maximum) * 100}%` }}
                    />
                  </div>
                  <span>
                    {i === 0 ||
                    i === series.length - 1 ||
                    i % Math.ceil(series.length / 7) === 0
                      ? row.value.slice(8)
                      : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="analytics-section">
            <div className="section-head">
              <h2>По параметру</h2>
              <Select
                className="stable-field analytics-select parameter-select"
                id="analytics-parameter"
                label="Группировать по параметру"
                size="md"
                fullWidth
                value={groupKey}
                onChange={setKey}
                options={keys.map((value) => ({ value, label: value }))}
              />
            </div>
            <Breakdown rows={sources} />
          </div>
          <div className="analytics-section">
            <h2>По QR</h2>
            <div className="traffic-table-head">
              <span>QR</span>
              <span>Переходы / уникальные</span>
            </div>
            {qrs.map((row) => (
              <div className="traffic-row" key={row.value}>
                <div>
                  <strong>{qrNames.get(row.value)?.name}</strong>
                  <span>{qrNames.get(row.value)?.project}</span>
                </div>
                <span>
                  {row.visits} <small>/ {row.unique}</small>
                </span>
              </div>
            ))}
          </div>
          <div className="analytics-section">
            <h2>Устройства</h2>
            <Breakdown rows={trafficGroups(visits, (v) => v.device)} />
          </div>
        </>
      ) : (
        <div className="empty-projects">
          <ChartNoAxesCombined size={36} strokeWidth={1.3} />
          <p>
            {projects.length
              ? "Нет данных для выбранных фильтров"
              : "Создайте проект для просмотра статистики"}
          </p>
        </div>
      )}
    </section>
  );
}
function Breakdown({ rows }: { rows: TrafficGroup[] }) {
  return (
    <>
      <div className="traffic-table-head">
        <span>Значение</span>
        <span>Переходы / уникальные</span>
      </div>
      {rows.map((row) => (
        <div className="traffic-row" key={row.value}>
          <strong>{row.value}</strong>
          <span>
            {row.visits} <small>/ {row.unique}</small>
          </span>
        </div>
      ))}
    </>
  );
}
