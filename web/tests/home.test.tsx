import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import Home from "../app/page";

afterEach(cleanup);

test("landing page shows the heading and links to /login", () => {
  render(<Home />);
  expect(screen.getByRole("heading", { level: 1 })).toBeDefined();
  const link = screen.getByRole("link", { name: /sign in/i });
  expect(link.getAttribute("href")).toBe("/login");
});
