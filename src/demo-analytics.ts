import {
  finalUrl,
  finalVariants,
  validUrl,
  variantName,
  type Project,
} from "./model";
export const DEVICES = ["Телефон", "Компьютер", "Планшет"] as const;
export type DemoVisit = {
  day: string;
  projectId: string;
  projectName: string;
  qrId: string;
  qrName: string;
  visitor: string;
  device: string;
  parameters: [string, string][];
};
export type TrafficGroup = { value: string; visits: number; unique: number };
const hash = (value: string) =>
  [...value].reduce(
    (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0,
    2166136261,
  );
// Synthetic visits for the educational prototype. Never read or write real traffic.
export function demoVisits(
  projects: Project[],
  days: number,
  today = new Date(),
): DemoVisit[] {
  const visits: DemoVisit[] = [];
  for (const project of projects) {
    if (!validUrl(project.url)) continue;
    for (const qr of finalVariants(project)) {
      const seed = hash(`${project.id}/${qr.id}`);
      const parameters = [
        ...new URL(finalUrl(project, qr)).searchParams.entries(),
      ];
      for (let offset = days - 1; offset >= 0; offset--) {
        const date = new Date(today);
        date.setDate(date.getDate() - offset);
        const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
        const daily = hash(`${seed}:${day}`);
        const count = 4 + (daily % 28);
        for (let i = 0; i < count; i++) {
          const person = (daily + i * 17) % 180;
          visits.push({
            day,
            projectId: project.id,
            projectName: project.name,
            qrId: qr.id,
            qrName: qr.name || (qr.key ? variantName(qr) : project.name),
            visitor: `demo-${person}`,
            device:
              person % 10 < 7
                ? DEVICES[0]
                : person % 10 < 9
                  ? DEVICES[1]
                  : DEVICES[2],
            parameters,
          });
        }
      }
    }
  }
  return visits;
}
export function trafficGroups(
  visits: DemoVisit[],
  key: (visit: DemoVisit) => string,
): TrafficGroup[] {
  const groups = new Map<
    string,
    { value: string; visits: number; people: Set<string> }
  >();
  for (const visit of visits) {
    const value = key(visit);
    let group = groups.get(value);
    if (!group) {
      group = { value, visits: 0, people: new Set() };
      groups.set(value, group);
    }
    group.visits++;
    group.people.add(visit.visitor);
  }
  return [...groups.values()]
    .map(({ people, ...group }) => ({ ...group, unique: people.size }))
    .sort((a, b) => b.visits - a.visits);
}
