import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// The server actions run on the server; here we only test what the list shows.
vi.mock("../app/dashboard/categories/actions", () => ({
  createCategory: vi.fn(async () => ({})),
  renameCategory: vi.fn(async () => ({})),
  deleteCategory: vi.fn(async () => ({})),
}));

import { CategoryList } from "../app/dashboard/categories/category-forms";

afterEach(cleanup);

describe("CategoryList", () => {
  test("shows an empty state when there are no categories", () => {
    render(<CategoryList categories={[]} />);
    expect(screen.getByText("No categories yet")).toBeDefined();
    expect(screen.queryByRole("list")).toBeNull();
  });

  test("lists categories with product counts", () => {
    render(
      <CategoryList
        categories={[
          { id: "1", name: "Gowns", productCount: 3 },
          { id: "2", name: "Bags", productCount: 0 },
        ]}
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("3 products")).toBeDefined();
    expect(screen.getByText("0 products")).toBeDefined();
  });

  test("delete is disabled, with a reason, while a category has products", () => {
    render(<CategoryList categories={[{ id: "1", name: "Gowns", productCount: 3 }]} />);
    const del = screen.getByRole("button", { name: "Delete" }) as HTMLButtonElement;
    expect(del.disabled).toBe(true);
    expect(screen.getByText(/move or delete its products first/i)).toBeDefined();
  });

  test("delete asks for confirmation before anything is sent", () => {
    render(<CategoryList categories={[{ id: "2", name: "Bags", productCount: 0 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByText(/Delete "Bags"\? This cannot be undone/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText(/cannot be undone/)).toBeNull();
  });

  test("rename opens an input filled with the current name", () => {
    render(<CategoryList categories={[{ id: "2", name: "Bags", productCount: 0 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const input = screen.getByLabelText("New name for Bags") as HTMLInputElement;
    expect(input.value).toBe("Bags");
    expect(screen.getByRole("button", { name: "Save" })).toBeDefined();
  });
});
