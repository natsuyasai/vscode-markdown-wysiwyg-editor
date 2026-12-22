import * as vscode from "vscode";

/** 対象の文書とグループ */
export interface EditorTarget {
  uri: vscode.Uri;
  group: vscode.TabGroup;
}

/** タブが表示している文書。差分エディタは変更後の文書とする */
function getTabUri(tab: vscode.Tab | undefined): vscode.Uri | undefined {
  const input: unknown = tab?.input;
  if (input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom) {
    return input.uri;
  }
  return input instanceof vscode.TabInputTextDiff ? input.modified : undefined;
}

export function isTextTab(tab: vscode.Tab | undefined, uri: vscode.Uri): boolean {
  const input: unknown = tab?.input;
  return input instanceof vscode.TabInputText && input.uri.toString() === uri.toString();
}

export function isCustomTab(
  tab: vscode.Tab | undefined,
  uri: vscode.Uri,
  viewType: string
): boolean {
  const input: unknown = tab?.input;
  return (
    input instanceof vscode.TabInputCustom &&
    input.viewType === viewType &&
    input.uri.toString() === uri.toString()
  );
}

/** すべてのグループ（アクティブなグループを先頭にする） */
function groupsActiveFirst(): vscode.TabGroup[] {
  const { activeTabGroup, all } = vscode.window.tabGroups;
  return [activeTabGroup, ...all.filter((group) => group !== activeTabGroup)];
}

export function findGroupWithTab(
  matches: (tab: vscode.Tab) => boolean
): vscode.TabGroup | undefined {
  return groupsActiveFirst().find((group) => group.tabs.some(matches));
}

function getEditorIndex(context: unknown): number | undefined {
  if (typeof context !== "object" || context === null || !("editorIndex" in context)) {
    return undefined;
  }
  return typeof context.editorIndex === "number" ? context.editorIndex : undefined;
}

/**
 * コマンドの引数から対象を決める。
 * - エクスプローラー: 文書のURI。アクティブなグループで開く
 * - タブやタイトルのメニュー: 文書のURIと、タブの位置。位置の一致するグループを対象にする
 * - コマンドパレット・キー操作: 引数なし。アクティブなタブの文書を対象にする
 */
export function resolveEditorTarget(resource: unknown, context: unknown): EditorTarget | undefined {
  const { activeTabGroup } = vscode.window.tabGroups;
  if (!(resource instanceof vscode.Uri)) {
    const uri = getTabUri(activeTabGroup.activeTab);
    return uri && { uri, group: activeTabGroup };
  }
  const editorIndex = getEditorIndex(context);
  const clickedGroup =
    editorIndex === undefined
      ? undefined
      : groupsActiveFirst().find(
          (group) => getTabUri(group.tabs[editorIndex])?.toString() === resource.toString()
        );
  return { uri: resource, group: clickedGroup ?? activeTabGroup };
}
