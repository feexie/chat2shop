import { describe, expect, test } from "vitest";
import {
  CATEGORY_NAME_MAX,
  categoryErrorMessage,
  normalizeCategoryName,
  productCountLabel,
  validateCategoryName,
} from "../lib/validation/category";

describe("normalizeCategoryName", () => {
  test.each([
    ["Gowns", "Gowns"],
    ["  Ankara   Sets ", "Ankara Sets"],
    ["Shoes\t&\nBags", "Shoes & Bags"],
  ])("%j -> %j", (input, expected) => expect(normalizeCategoryName(input)).toBe(expected));
});

describe("validateCategoryName", () => {
  test("cleans a valid name", () => {
    expect(validateCategoryName("  Ankara   Sets ")).toEqual({ ok: true, name: "Ankara Sets" });
  });
  test.each(["", "   ", "\n\t"])("rejects blank %j", (input) => {
    expect(validateCategoryName(input).ok).toBe(false);
  });
  test("allows exactly the maximum length and rejects one more", () => {
    expect(validateCategoryName("x".repeat(CATEGORY_NAME_MAX)).ok).toBe(true);
    expect(validateCategoryName("x".repeat(CATEGORY_NAME_MAX + 1)).ok).toBe(false);
  });
});

describe("categoryErrorMessage", () => {
  test("duplicate name (unique index)", () => {
    expect(categoryErrorMessage("23505", "Shoes")).toBe('You already have a category called "Shoes".');
  });
  test("delete blocked by products (foreign key)", () => {
    expect(categoryErrorMessage("23503", "Shoes")).toMatch(/still has products/);
  });
  test("anything else", () => {
    expect(categoryErrorMessage("42501", "Shoes")).toBe("Something went wrong. Please try again.");
    expect(categoryErrorMessage(undefined, "Shoes")).toBe("Something went wrong. Please try again.");
  });
});

test("productCountLabel", () => {
  expect(productCountLabel(0)).toBe("0 products");
  expect(productCountLabel(1)).toBe("1 product");
  expect(productCountLabel(12)).toBe("12 products");
});
