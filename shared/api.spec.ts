import { describe, expect, it } from "vitest";
import {
  ITEM_CATEGORIES,
  categoryLabel,
  emailDomain,
  isItemCategory,
  isValidEmail,
  requiresGoogleSignIn,
} from "./api";

describe("isValidEmail", () => {
  it("accepts ordinary campus and personal addresses", () => {
    for (const email of [
      "demo@nsu.edu",
      "safal@nsu.edu",
      "shahriar.mehedi@bjitgroup.com",
      "student+lostfound@northsouth.edu",
      "a_b-c%d@sub.domain.co.uk",
      "x@y.io",
    ]) {
      expect(isValidEmail(email), email).toBe(true);
    }
  });

  it("rejects addresses that cannot receive mail", () => {
    for (const email of [
      "",
      "   ",
      "student",
      "student@",
      "@nsu.edu",
      "student@nsu", // no TLD
      "a@b", // no TLD
      "student@nsu.e", // one-letter TLD
      "student@@nsu.edu",
      "student @nsu.edu", // space
      "stu dent@nsu.edu",
      "student@nsu..edu", // consecutive dots
      "student..name@nsu.edu",
      ".student@nsu.edu", // leading dot in local part
      "student.@nsu.edu", // trailing dot in local part
      "student@.nsu.edu",
      "student@nsu.edu.", // trailing dot
      "<script>@nsu.edu",
      "student@nsu,edu",
    ]) {
      expect(isValidEmail(email), email).toBe(false);
    }
  });

  it("tolerates surrounding whitespace, matching how the API normalises input", () => {
    expect(isValidEmail("  demo@nsu.edu  ")).toBe(true);
  });

  it("enforces the RFC length caps", () => {
    expect(isValidEmail(`${"a".repeat(64)}@nsu.edu`)).toBe(true);
    expect(isValidEmail(`${"a".repeat(65)}@nsu.edu`)).toBe(false);
    expect(isValidEmail(`${"a".repeat(250)}@nsu.edu`)).toBe(false);
  });
});

describe("emailDomain", () => {
  it("extracts and lowercases the domain", () => {
    expect(emailDomain("Student@NSU.edu")).toBe("nsu.edu");
    expect(emailDomain("  a@Gmail.com  ")).toBe("gmail.com");
  });

  it("returns an empty string when there is no @", () => {
    expect(emailDomain("student")).toBe("");
  });
});

describe("requiresGoogleSignIn", () => {
  it("requires Google for Gmail-hosted consumer addresses", () => {
    for (const email of [
      "sdasd@gmail.com",
      "sdd@gmail.com",
      "Real.Person@Gmail.com",
      "someone@googlemail.com",
    ]) {
      expect(requiresGoogleSignIn(email), email).toBe(true);
    }
  });

  it("leaves every other domain on the password path", () => {
    for (const email of [
      "student@nsu.edu",
      "student@northsouth.edu",
      "person@outlook.com",
      "person@yahoo.com",
      // Lookalikes must not be treated as Gmail.
      "person@notgmail.com",
      "person@gmail.com.evil.net",
      "person@mygmail.com",
      "student",
    ]) {
      expect(requiresGoogleSignIn(email), email).toBe(false);
    }
  });
});

describe("item categories", () => {
  it("maps every category value to a display label", () => {
    for (const category of ITEM_CATEGORIES) {
      expect(categoryLabel(category.value)).toBe(category.label);
    }
  });

  it("falls back to Other for an unknown value", () => {
    expect(categoryLabel("spaceship")).toBe("Other");
  });

  it("recognises only the known category values", () => {
    expect(isItemCategory("wallet")).toBe(true);
    expect(isItemCategory("spaceship")).toBe(false);
    expect(isItemCategory("")).toBe(false);
  });
});
