import { describe, test, expect } from "bun:test";
import {
  buttonPriority,
  sortButtonsByPriority,
  safeDefaultForInput,
} from "../src/safe-defaults.ts";

describe("buttonPriority", () => {
  test("Submit is high priority", () => {
    expect(buttonPriority("Submit")).toBe("high");
  });

  test("Save is high priority", () => {
    expect(buttonPriority("Save Changes")).toBe("high");
  });

  test("Logout is skip", () => {
    expect(buttonPriority("Logout")).toBe("skip");
  });

  test("Sign Out is skip", () => {
    expect(buttonPriority("Sign Out")).toBe("skip");
  });

  test("Delete is skip", () => {
    expect(buttonPriority("Delete Item")).toBe("skip");
  });

  test("generic button is normal", () => {
    expect(buttonPriority("View Details")).toBe("normal");
  });
});

describe("sortButtonsByPriority", () => {
  test("high priority first, skip excluded", () => {
    const buttons = ["Logout", "View", "Submit", "Delete", "Edit"];
    const sorted = sortButtonsByPriority(buttons);
    expect(sorted).toEqual(["Submit", "View", "Edit"]);
  });

  test("empty list", () => {
    expect(sortButtonsByPriority([])).toEqual([]);
  });
});

describe("safeDefaultForInput", () => {
  test("email input", () => {
    expect(safeDefaultForInput("Email")).toBe("test@example.com");
  });

  test("password input", () => {
    expect(safeDefaultForInput("Password")).toBe("Test1234!");
  });

  test("phone input", () => {
    expect(safeDefaultForInput("Phone Number")).toBe("555-0100");
  });

  test("name input", () => {
    expect(safeDefaultForInput("Full Name")).toBe("Test User");
  });

  test("search input", () => {
    expect(safeDefaultForInput("Search")).toBe("test");
  });

  test("unknown input falls back to test", () => {
    expect(safeDefaultForInput("Favorite Color")).toBe("test");
  });
});
