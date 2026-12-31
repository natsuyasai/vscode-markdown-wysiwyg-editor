import type { EditOrigin } from "../message/messageTypeToExtention";
import type { DocumentState } from "../message/messageTypeToWebview";
import { mergeExternalChange, type ExternalChangeMergeResult } from "../util/mergeExternalChange";

/**
 * WebViewへ送った更新と、WebViewから届いた編集の番号を管理し、行き違いを見分ける。
 *
 * WebViewは編集のたびに文書全体を送る。送る間に文書が外部で変わっていると、
 * そのまま反映すれば外部の変更が消えるため、編集した部分だけを今の文書に取り込む。
 * 取り込んだ結果は、必ずWebViewへ送り返す（WebViewは、送った編集が反映される前の更新を使わない）。
 *
 * この約束事は formal/quint/documentSync.qnt で検証している。
 */
export class DocumentRevisions {
  private revision = 0;
  private acknowledged = 0;

  /** WebViewが（再）読み込みされ、編集の番号が最初からになった */
  restart(): void {
    this.acknowledged = 0;
  }

  /** 文書の内容をWebViewへ送る。更新に付ける状態を返す */
  next(): DocumentState {
    this.revision++;
    return { revision: this.revision, acknowledged: this.acknowledged };
  }

  /** 編集を処理し終えた（反映できなかった場合も含む） */
  acknowledge(origin: EditOrigin): void {
    this.acknowledged = origin.sequence;
  }

  /** WebViewがまだ取り込んでいない更新があるか */
  isStale(origin: EditOrigin | undefined): origin is EditOrigin {
    return origin !== undefined && origin.revision < this.revision;
  }

  /** 届いた編集から、文書のあるべき内容を求める（すべてLF。base は編集する前の内容） */
  reconcile(
    edited: string,
    base: string,
    current: string,
    origin: EditOrigin | undefined
  ): ExternalChangeMergeResult {
    return this.isStale(origin)
      ? mergeExternalChange(base, edited, current)
      : { text: edited, conflict: false };
  }
}
