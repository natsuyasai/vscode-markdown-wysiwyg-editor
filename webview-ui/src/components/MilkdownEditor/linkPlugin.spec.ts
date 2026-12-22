import { Crepe } from "@milkdown/crepe";
import { afterEach, describe, expect, it } from "vitest";
import { linkHrefSchema } from "@/components/MilkdownEditor/linkPlugin";

describe("linkHrefSchema", () => {
  const root = document.createElement("div");
  let crepe: Crepe | undefined;

  afterEach(async () => {
    await crepe?.destroy();
    crepe = undefined;
    root.remove();
  });

  async function renderLink(destination: string): Promise<string | null> {
    document.body.appendChild(root);
    crepe = new Crepe({ root, defaultValue: `[x](${destination})\n` });
    crepe.editor.use(linkHrefSchema);
    await crepe.create();
    return root.querySelector(".ProseMirror a")?.getAttribute("href") ?? null;
  }

  it.each(["other.md", "sub/other.md#見出し", "https://example.invalid/", "C:/docs/a.md"])(
    "hrefに書かれた表記を保つ: %s",
    async (destination) => {
      expect(await renderLink(destination)).toBe(destination);
    }
  );

  it.each(["javascript:alert(1)", "data:text/html,x", "vbscript:x"])(
    "危険なスキームは無効にする: %s",
    async (destination) => {
      expect(await renderLink(destination)).toBe("");
    }
  );
});
