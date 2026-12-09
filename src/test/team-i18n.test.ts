import { afterEach, describe, expect, it } from "vitest";
import { localizeMatchTitle, setLang } from "@/lib/team/i18n";

afterEach(() => {
  setLang("fa");
});

describe("team match title localization", () => {
  it("translates the default weekly title with surrounding whitespace in German mode", () => {
    setLang("de");

    expect(localizeMatchTitle("  بازی هفتگی\n")).toBe("Wöchentliches Spiel");
  });

  it("translates weekly titles containing zero-width non-joiners or repeated whitespace", () => {
    setLang("de");

    expect(localizeMatchTitle("بازی\u200c هفتگی")).toBe("Wöchentliches Spiel");
    expect(localizeMatchTitle("بازی\u200cهفتگی")).toBe("Wöchentliches Spiel");
    expect(localizeMatchTitle("عنوان بازی\t  هفتگی ویژه")).toBe("Wöchentliches Spiel");
  });

  it("keeps custom titles unchanged", () => {
    setLang("de");

    expect(localizeMatchTitle("  Sondertraining  ")).toBe("  Sondertraining  ");
  });
});
