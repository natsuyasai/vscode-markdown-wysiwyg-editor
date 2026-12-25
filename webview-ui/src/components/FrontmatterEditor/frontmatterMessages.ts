import type { FrontmatterEditFailure, FrontmatterYamlError } from "@/utilities/editFrontmatter";

export const EDIT_FAILURE_MESSAGES: Record<FrontmatterEditFailure, string> = {
  "empty-key": "キー名を入力してください",
  "duplicate-key": "同じキー名がすでにあります",
  "unsupported": "表では反映できない内容です。YAMLで編集してください",
};

const YAML_ERROR_MESSAGES: Record<FrontmatterYamlError["reason"], string> = {
  "syntax": "YAMLの書式が正しくありません",
  "not-mapping": "「キー: 値」の形で入力してください",
  "duplicate-key": "同じキー名が重複しています",
  "empty-key": "キー名がありません",
};

export function describeYamlError({ reason, line }: FrontmatterYamlError): string {
  const place = line === undefined ? "" : `${String(line)}行目: `;
  return place + YAML_ERROR_MESSAGES[reason];
}
