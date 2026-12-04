import { describe, expect, it } from "vitest";
import { createProject, createNode } from "../src/model";
import { demoVisits, trafficGroups } from "../src/demo-analytics";

describe("prototype traffic analytics", () => {
  it("uses final QR variations regardless of selection and preserves arbitrary parameter names", () => {
    const p = createProject("Campaign", "https://example.org");
    const root = {
      ...createNode(),
      key: "Произвольный ключ",
      value: "Москва",
      selected: false,
    };
    const leaf = {
      ...createNode(root.id),
      key: "offer",
      value: "Афиша",
      selected: false,
    };
    p.variants = [root, leaf];
    const visits = demoVisits([p], 7, new Date("2026-12-04T12:00:00Z"));
    expect(visits.length).toBeGreaterThan(0);
    expect(new Set(visits.map((v) => v.qrId))).toEqual(new Set([leaf.id]));
    expect(new Set(visits.map((v) => v.day)).size).toBe(7);
    expect(
      trafficGroups(
        visits,
        (v) => v.parameters.find(([key]) => key === "Произвольный ключ")![1],
      )[0],
    ).toMatchObject({ value: "Москва", visits: visits.length });
    const daily = trafficGroups(visits, (v) => v.day);
    expect(daily.reduce((sum, g) => sum + g.visits, 0)).toBe(visits.length);
    expect(daily.every((g) => g.unique <= g.visits)).toBe(true);
    expect(demoVisits([p], 7, new Date("2026-12-04T12:00:00Z"))).toEqual(
      visits,
    );
  });
  it("supports independent project and device filtering without changing original visits", () => {
    const p = createProject("A", "https://example.org/a");
    const other = createProject("B", "https://example.org/b");
    const visits = demoVisits([p, other], 7, new Date("2026-12-04T12:00:00Z"));
    const filtered = visits.filter(
      (v) => v.projectId === p.id && v.device === "Телефон",
    );
    expect(filtered.length).toBeGreaterThan(0);
    expect(trafficGroups(filtered, (v) => v.projectName)).toHaveLength(1);
    expect(trafficGroups(filtered, (v) => v.device)[0].value).toBe("Телефон");
    expect(new Set(visits.map((v) => v.projectId)).size).toBe(2);
  });
  it("handles empty projects and incomplete drafts", () => {
    expect(demoVisits([], 7)).toEqual([]);
    expect(demoVisits([createProject("Draft", "htt")], 7)).toEqual([]);
    expect(trafficGroups([], (v) => v.day)).toEqual([]);
  });
});
