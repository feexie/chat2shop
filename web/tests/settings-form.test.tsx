import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { SettingsState } from "../app/dashboard/settings/actions";

const { updateSettings } = vi.hoisted(() => ({
  updateSettings: vi.fn<(prev: SettingsState, data: FormData) => Promise<SettingsState>>(),
}));
vi.mock("../app/dashboard/settings/actions", () => ({ updateSettings }));

import { SettingsForm } from "../app/dashboard/settings/settings-form";
import { readSettingsForm, settingsFromRow, validateSettings } from "../lib/settings";

afterEach(() => {
  cleanup();
  updateSettings.mockReset();
});

// Behaves like the real action: validate, then return the values.
function realisticAction() {
  updateSettings.mockImplementation(async (_prev, data) => {
    const values = readSettingsForm(data);
    const result = validateSettings(values);
    return result.ok ? { ok: true, values } : { errors: result.errors, values };
  });
}
const fresh = settingsFromRow({ business_name: "CCalabar Kitchen", industry: "other", reply_mode: "draft", business_hours: null, delivery_note: null, low_stock_threshold: 2 });
const radio = (name: RegExp) => screen.getByRole("radio", { name }) as HTMLInputElement;
const box = (name: string) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
async function save() {
  await act(async () => {
    fireEvent.submit(screen.getByRole("button", { name: "Save settings" }).closest("form")!);
  });
}

test("a new vendor sees Draft selected, suggested hours marked not saved, and threshold 2", () => {
  render(<SettingsForm initial={fresh.values} hoursSet={fresh.hoursSet} />);
  expect(radio(/Draft/).checked).toBe(true);
  expect(radio(/Auto/).checked).toBe(false);
  expect(screen.getByText("Suggested hours below. Not saved yet.")).toBeDefined();
  expect(box("Monday").checked).toBe(true);
  expect(box("Sunday").checked).toBe(false);
  expect(field("Low-stock alert").value).toBe("2");
});

test("after saving, the form shows the saved values (React's form reset doesn't undo them)", async () => {
  realisticAction();
  render(<SettingsForm initial={fresh.values} hoursSet={fresh.hoursSet} />);
  fireEvent.click(radio(/Auto/));
  fireEvent.click(box("Saturday"));
  fireEvent.click(box("Sunday"));
  fireEvent.change(field("Sunday opens"), { target: { value: "12:00" } });
  fireEvent.change(field("Sunday closes"), { target: { value: "16:00" } });
  fireEvent.change(field("Delivery note"), { target: { value: "Kano same day." } });
  fireEvent.change(field("Low-stock alert"), { target: { value: "5" } });
  await save();
  expect(screen.getByText("Settings saved.")).toBeDefined();
  expect(screen.queryByText("Suggested hours below. Not saved yet.")).toBeNull();
  expect(radio(/Auto/).checked).toBe(true);
  expect(box("Saturday").checked).toBe(false);
  expect(box("Sunday").checked).toBe(true);
  expect(field("Sunday opens").value).toBe("12:00");
  expect(field("Delivery note").value).toBe("Kano same day.");
  expect(field("Low-stock alert").value).toBe("5");
});

test("errors are shown by their fields and everything typed stays", async () => {
  realisticAction();
  render(<SettingsForm initial={fresh.values} hoursSet={fresh.hoursSet} />);
  fireEvent.click(radio(/Auto/));
  fireEvent.click(box("Sunday"));
  fireEvent.change(field("Monday closes"), { target: { value: "08:00" } });
  fireEvent.change(field("Low-stock alert"), { target: { value: "many" } });
  await save();
  expect(screen.getByText("On Monday, closing time must be after opening time.")).toBeDefined();
  expect(screen.getByText("Enter a whole number from 0 to 1000.")).toBeDefined();
  expect(screen.getByText("Some settings need fixing. See the messages above.")).toBeDefined();
  expect(radio(/Auto/).checked).toBe(true);
  expect(box("Sunday").checked).toBe(true);
  expect(field("Monday closes").value).toBe("08:00");
  expect(field("Low-stock alert").value).toBe("many");
});

test("the business name is shown, can be fixed and stays fixed after saving", async () => {
  realisticAction();
  render(<SettingsForm initial={fresh.values} hoursSet={fresh.hoursSet} />);
  expect(field("Business name").value).toBe("CCalabar Kitchen");
  fireEvent.change(field("Business name"), { target: { value: "  Calabar Kitchen " } });
  await save();
  expect(screen.getByText("Settings saved.")).toBeDefined();
  expect(updateSettings.mock.calls[0][1].get("business_name")).toBe("  Calabar Kitchen ");
  expect(field("Business name").value).toBe("  Calabar Kitchen ");
});

test("an empty business name shows its error by the field and nothing else is lost", async () => {
  realisticAction();
  render(<SettingsForm initial={fresh.values} hoursSet={fresh.hoursSet} />);
  fireEvent.change(field("Business name"), { target: { value: "   " } });
  fireEvent.change(field("Low-stock alert"), { target: { value: "7" } });
  await save();
  const error = screen.getByText("Enter your business name.");
  expect(field("Business name").getAttribute("aria-describedby")).toBe(error.id);
  expect(field("Business name").getAttribute("aria-invalid")).toBe("true");
  expect(field("Low-stock alert").value).toBe("7");
});

test("the delivery note says fees get their own field, and the note is described by that hint", () => {
  render(<SettingsForm initial={fresh.values} hoursSet={fresh.hoursSet} />);
  const hint = screen.getByText("Describe how delivery works. Delivery fees will have their own field.");
  expect(field("Delivery note").getAttribute("aria-describedby")).toBe(hint.id);
});

test("an existing vendor is Something else, can choose Cars, and it stays after saving", async () => {
  realisticAction();
  render(<SettingsForm initial={fresh.values} hoursSet={fresh.hoursSet} />);
  expect(radio(/^Something else/).checked).toBe(true);
  expect(screen.getByText(/Products you already have do not change/)).toBeDefined();
  fireEvent.click(radio(/^Cars/));
  await save();
  expect(updateSettings.mock.calls[0][1].get("industry")).toBe("cars");
  expect(screen.getByText("Settings saved.")).toBeDefined();
  expect(radio(/^Cars/).checked).toBe(true);
});
