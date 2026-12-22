import { afterEach, describe, expect, it } from "vitest";
import { loadViewState, saveViewState } from "@/utilities/viewState";

const STORAGE_KEY = "vscodeState";

describe("viewState", () => {
  afterEach(() => localStorage.clear());

  it("保存がなければ、編集モードでアウトラインは閉じている", () => {
    expect(loadViewState()).toEqual({ readonly: false, outlineOpen: false });
  });

  it("保存した値を読み戻す", () => {
    saveViewState({ readonly: true });
    saveViewState({ outlineOpen: true });

    expect(loadViewState()).toEqual({ readonly: true, outlineOpen: true });
  });

  it.each([
    ["JSONでない", "{broken"],
    ["null", "null"],
    ["配列でも文字列でもよい", '"readonly"'],
    ["型が違う", '{"readonly":"yes","outlineOpen":1}'],
  ])("不正な保存値（%s）は無視する", (_name, stored) => {
    localStorage.setItem(STORAGE_KEY, stored);

    expect(loadViewState()).toEqual({ readonly: false, outlineOpen: false });
  });

  it("不正な保存値があっても、保存し直せる", () => {
    localStorage.setItem(STORAGE_KEY, "{broken");

    saveViewState({ readonly: true });

    expect(loadViewState().readonly).toBe(true);
  });
});
