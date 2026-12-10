import {
  $applyNodeReplacement,
  DecoratorNode,
  type DOMConversionMap,
  type EditorConfig,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
} from "lexical";

export type SerializedPageBreakNode = SerializedLexicalNode & {
  type: "pagebreak";
  version: 1;
};

export class PageBreakNode extends DecoratorNode<null> {
  static getType(): string {
    return "pagebreak";
  }

  static clone(node: PageBreakNode): PageBreakNode {
    return new PageBreakNode(node.__key);
  }

  static importJSON(serializedNode: SerializedPageBreakNode): PageBreakNode {
    void serializedNode;
    return $createPageBreakNode();
  }

  static importDOM(): DOMConversionMap | null {
    return {
      div: (domNode: HTMLElement) => {
        if (domNode.dataset.pageBreak === undefined) {
          return null;
        }

        return {
          conversion: () => ({ node: $createPageBreakNode() }),
          priority: 2,
        };
      },
    };
  }

  constructor(key?: NodeKey) {
    super(key);
  }

  createDOM(config: EditorConfig): HTMLElement {
    void config;
    const element = document.createElement("div");
    element.className = "h-0 overflow-hidden opacity-0 pointer-events-none";
    element.dataset.pageBreak = "true";
    return element;
  }

  updateDOM(): false {
    return false;
  }

  exportDOM(editor: LexicalEditor): { element: HTMLElement } {
    void editor;
    const element = document.createElement("div");
    element.dataset.pageBreak = "true";
    element.textContent = "Page Break";
    element.style.margin = "28px 0";
    element.style.paddingTop = "8px";
    element.style.borderTop = "2px dashed #cbd5e1";
    element.style.breakBefore = "page";
    element.style.pageBreakBefore = "always";
    element.style.textAlign = "center";
    element.style.fontSize = "10px";
    element.style.fontWeight = "600";
    element.style.letterSpacing = "0.24em";
    element.style.textTransform = "uppercase";
    element.style.color = "#64748b";
    return { element };
  }

  exportJSON(): SerializedPageBreakNode {
    return {
      ...super.exportJSON(),
      type: "pagebreak",
      version: 1,
    };
  }

  isInline(): false {
    return false;
  }

  decorate(): null {
    return null;
  }
}

export function $createPageBreakNode(): PageBreakNode {
  return $applyNodeReplacement(new PageBreakNode());
}

export function $isPageBreakNode(
  node: LexicalNode | null | undefined,
): node is PageBreakNode {
  return node instanceof PageBreakNode;
}
