import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Pagination } from "@/components/ui/pagination";

describe("Pagination", () => {
  it("renders nothing with a single page", () => {
    const { container } = render(<Pagination page={1} totalPages={1} basePath="/popular" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("disables Previous on the first page", () => {
    render(<Pagination page={1} totalPages={3} basePath="/popular" />);
    expect(screen.queryByRole("link", { name: "Previous" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/popular?page=2");
  });

  it("disables Next on the last page", () => {
    render(<Pagination page={3} totalPages={3} basePath="/popular" />);
    expect(screen.queryByRole("link", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/popular?page=2");
  });

  it("preserves extra search params across page links", () => {
    render(<Pagination page={2} totalPages={3} basePath="/search" searchParams={{ q: "python" }} />);
    const next = screen.getByRole("link", { name: "Next" });
    expect(next.getAttribute("href")).toContain("q=python");
    expect(next.getAttribute("href")).toContain("page=3");
  });

  it("shows the current page position", () => {
    render(<Pagination page={2} totalPages={5} basePath="/popular" />);
    expect(screen.getByText("Page 2 of 5")).toBeInTheDocument();
  });
});
