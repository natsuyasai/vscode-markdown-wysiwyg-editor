/**
 * WYSIWYGエディタで開いた文書の、見出しへの移動要求を仲介する。
 * WebViewの準備ができる前の要求は、準備ができるまで保持する。
 */
export class AnchorReveal {
  private readonly posts = new Map<string, (anchor: string) => void>();
  private readonly pending = new Map<string, string>();

  /** 文書のWebViewへ見出しへの移動を要求する */
  request(documentUri: string, anchor: string): void {
    const post = this.posts.get(documentUri);
    if (post) {
      post(anchor);
    } else {
      this.pending.set(documentUri, anchor);
    }
  }

  /** WebViewが内容を受け取れるようになった */
  ready(documentUri: string, post: (anchor: string) => void): void {
    this.posts.set(documentUri, post);
    const anchor = this.pending.get(documentUri);
    if (anchor !== undefined) {
      this.pending.delete(documentUri);
      post(anchor);
    }
  }

  close(documentUri: string): void {
    this.posts.delete(documentUri);
    this.pending.delete(documentUri);
  }
}

/** 拡張機能で共有する仲介役 */
export const anchorReveal = new AnchorReveal();
