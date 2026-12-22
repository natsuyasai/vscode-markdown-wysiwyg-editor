import "@testing-library/jest-dom";
import { afterEach } from "vitest";

// 表示の状態（アウトラインの開閉など）を、テスト間で引き継がない
afterEach(() => {
  localStorage.removeItem("vscodeState");
});
