import * as vscode from "vscode";
import type { ExportFormat } from "../message/messageTypeToExtention";
import type { EditorPanel, EditorPanels } from "./editorPanels";
import {
  findGroupWithTab,
  isCustomTab,
  isTextTab,
  resolveEditorTarget,
  type EditorTarget,
} from "./editorTabs";

const COMMAND_PREFIX = "markdown-wysiwyg-editor";
/** VS Code標準のテキストエディタのID */
const TEXT_EDITOR_ID = "default";
/** 未保存のタブを確認なしで置き換えられることを確かめた最も古いVS Code（1.109では確認が出る） */
const DIRTY_REPLACE_MIN_VERSION = [1, 123] as const;

/** エクスポートの形式。コマンド名にも使う */
const EXPORT_FORMATS: readonly ExportFormat[] = ["exportHtml", "exportBlogHtml", "exportPdf"];

interface CommandRegistry {
  registerCommand(command: string, callback: (...args: unknown[]) => unknown): vscode.Disposable;
}

/** エディタの切り替えとエクスポートのコマンドを登録する */
export function registerEditorCommands(
  registry: CommandRegistry,
  viewType: string,
  panels: EditorPanels
): vscode.Disposable {
  const register = (name: string, callback: (...args: unknown[]) => unknown) =>
    registry.registerCommand(`${COMMAND_PREFIX}.${name}`, callback);

  return vscode.Disposable.from(
    register("openEditor", async (resource, context) => {
      await openWysiwygEditor(viewType, resource, context);
      await focusActiveEditor();
    }),
    register("openTextEditor", async (resource, context) => {
      await openTextEditor(viewType, panels, resource, context);
      await focusActiveEditor();
    }),
    ...EXPORT_FORMATS.map((format) =>
      register(format, (target) => {
        exportDocument(panels, format, target);
      })
    )
  );
}

function showInformation(message: string): void {
  void vscode.window.showInformationMessage(`Markdown WYSIWYG Editor: ${message}`);
}

export function canReplaceDirtyTab(vscodeVersion: string): boolean {
  const [major = 0, minor = 0] = vscodeVersion.split(".").map((part) => Number.parseInt(part, 10));
  const [minMajor, minMinor] = DIRTY_REPLACE_MIN_VERSION;
  return major > minMajor || (major === minMajor && minor >= minMinor);
}

async function isMarkdown(uri: vscode.Uri): Promise<boolean> {
  if (/\.(md|markdown)$/i.test(uri.path)) {
    return true;
  }
  try {
    return (await vscode.workspace.openTextDocument(uri)).languageId === "markdown";
  } catch {
    return false; // テキストとして開けないファイル（画像など）
  }
}

async function openWith(uri: vscode.Uri, editorId: string, group: vscode.TabGroup): Promise<void> {
  await vscode.commands.executeCommand("vscode.openWith", uri, editorId, group.viewColumn);
}

/** メニューから実行すると、エディタの読み込みとメニューの終了が重なり、フォーカスが失われることがある */
async function focusActiveEditor(): Promise<void> {
  await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup");
}

/**
 * グループ内の、文書を currentEditorId で開いているタブを、nextEditorId のタブに置き換える。
 * 「エディターを再度開く」と同じ処理のため、タブの位置と固定が保たれ、未保存の内容も失われない。
 */
async function replaceEditor(
  { uri, group }: EditorTarget,
  currentEditorId: string,
  nextEditorId: string
): Promise<void> {
  const document = await vscode.workspace.openTextDocument(uri);
  if (document.isDirty && !canReplaceDirtyTab(vscode.version)) {
    // 置き換えると保存の確認が出て、「保存しない」で編集が失われるため、元のタブを残す
    await openWith(uri, nextEditorId, group);
    return;
  }
  // 置き換えの対象はアクティブなタブになる。開き直すことで、複数選択したタブの選択も解除する
  await openWith(uri, currentEditorId, group);
  await vscode.commands.executeCommand("reopenActiveEditorWith", nextEditorId);
}

async function openWysiwygEditor(
  viewType: string,
  resource: unknown,
  context: unknown
): Promise<void> {
  const target = resolveEditorTarget(resource, context);
  if (!target || !(await isMarkdown(target.uri))) {
    showInformation("Markdownファイルを開いてから実行してください。");
    return;
  }
  const { uri, group } = target;
  const isWysiwyg = (tab: vscode.Tab) => isCustomTab(tab, uri, viewType);

  if (group.activeTab && isWysiwyg(group.activeTab)) {
    await openWith(uri, viewType, group);
    return;
  }
  // 同じ文書のWYSIWYGエディタは1つだけのため、別のグループにあれば、動かさずにそこへ移る
  const wysiwygGroup = group.tabs.some(isWysiwyg) ? group : findGroupWithTab(isWysiwyg);
  if (wysiwygGroup && wysiwygGroup !== group) {
    await openWith(uri, viewType, wysiwygGroup);
    return;
  }
  if (group.tabs.some((tab) => isTextTab(tab, uri))) {
    await replaceEditor(target, TEXT_EDITOR_ID, viewType);
    return;
  }
  await openWith(uri, viewType, group);
}

async function openTextEditor(
  viewType: string,
  panels: EditorPanels,
  resource: unknown,
  context: unknown
): Promise<void> {
  const uri = resolveEditorTarget(resource, context)?.uri;
  const group = uri && findGroupWithTab((tab) => isCustomTab(tab, uri, viewType));
  if (!uri || !group) {
    showInformation("WYSIWYGエディタでMarkdownファイルを開いてから実行してください。");
    return;
  }
  await panels.findByUri(uri.toString())?.flush();
  await replaceEditor({ uri, group }, viewType, TEXT_EDITOR_ID);
}

/**
 * コマンドの対象のパネルを探す。
 * WebViewの右クリックメニューは data-vscode-context の内容を、タイトルのメニューは文書のURIを渡す。
 */
function findExportPanel(panels: EditorPanels, target: unknown): EditorPanel | undefined {
  if (target instanceof vscode.Uri) {
    return panels.findByUri(target.toString());
  }
  if (typeof target === "object" && target !== null && "documentUri" in target) {
    return typeof target.documentUri === "string"
      ? panels.findByUri(target.documentUri)
      : undefined;
  }
  return panels.findActive();
}

function exportDocument(panels: EditorPanels, format: ExportFormat, target: unknown): void {
  const panel = findExportPanel(panels, target);
  if (!panel) {
    showInformation("WYSIWYGエディタでMarkdownファイルを開いてから実行してください。");
    return;
  }
  panel.requestExport(format);
}
