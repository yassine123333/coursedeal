import { describe, expect, it } from "vitest";

import { resolveCategoryPath } from "@/lib/categories";
import type { Category } from "@/lib/supabase/types";

function category(overrides: Partial<Category>): Category {
  return {
    id: "id",
    parent_id: null,
    slug: "slug",
    name: "Name",
    description: null,
    sort_order: 0,
    ...overrides,
  };
}

const programming = category({ id: "p1", slug: "programming", name: "Programming" });
const webDev = category({ id: "p1-web", parent_id: "p1", slug: "web-development", name: "Web Development" });
const design = category({ id: "p2", slug: "design", name: "Design" });

const topLevel = [programming, design];
const children = [webDev];

describe("resolveCategoryPath", () => {
  it("resolves a top-level category and includes its children's slugs", () => {
    const result = resolveCategoryPath(topLevel, children, ["programming"]);
    expect(result).not.toBeNull();
    expect(result?.leaf).toEqual(programming);
    expect(result?.trail).toEqual([programming]);
    expect(result?.matchingSlugs).toEqual(["programming", "web-development"]);
  });

  it("resolves a top-level category with no children to just itself", () => {
    const result = resolveCategoryPath(topLevel, children, ["design"]);
    expect(result?.matchingSlugs).toEqual(["design"]);
  });

  it("resolves a nested child category to only its own slug", () => {
    const result = resolveCategoryPath(topLevel, children, ["programming", "web-development"]);
    expect(result).not.toBeNull();
    expect(result?.leaf).toEqual(webDev);
    expect(result?.trail).toEqual([programming, webDev]);
    expect(result?.matchingSlugs).toEqual(["web-development"]);
  });

  it("returns null for an unknown top-level slug", () => {
    expect(resolveCategoryPath(topLevel, children, ["nonexistent"])).toBeNull();
  });

  it("returns null when the child doesn't belong to that parent", () => {
    expect(resolveCategoryPath(topLevel, children, ["design", "web-development"])).toBeNull();
  });

  it("returns null for an empty path", () => {
    expect(resolveCategoryPath(topLevel, children, [])).toBeNull();
  });

  it("returns null for a path deeper than one level of nesting", () => {
    expect(resolveCategoryPath(topLevel, children, ["programming", "web-development", "extra"])).toBeNull();
  });
});
