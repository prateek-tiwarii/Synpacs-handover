import {
  ListNode,
  type SerializedListNode,
} from '@lexical/list';
import type {
  DOMExportOutput,
  EditorConfig,
  LexicalEditor,
  LexicalNode,
  NodeKey,
} from 'lexical';

/**
 * A bullet list that renders a dash ("–") marker instead of a dot.
 *
 * It behaves exactly like a normal unordered list (same Lexical list
 * commands, indentation, serialization) but tags its <ul> with the
 * `editor-dash-list` class so CSS can swap the marker. The list type is
 * kept as "bullet" so all @lexical/list behaviour keeps working.
 */
export class DashListNode extends ListNode {
  static getType(): string {
    return 'dash-list';
  }

  static clone(node: DashListNode): DashListNode {
    return new DashListNode(node.__start, node.__key);
  }

  constructor(start = 1, key?: NodeKey) {
    super('bullet', start, key);
  }

  createDOM(config: EditorConfig, editor?: LexicalEditor): HTMLElement {
    const dom = super.createDOM(config, editor);
    dom.classList.add('editor-dash-list');
    return dom;
  }

  updateDOM(
    prevNode: DashListNode,
    dom: HTMLElement,
    config: EditorConfig,
  ): boolean {
    const updated = super.updateDOM(prevNode as this, dom, config);
    dom.classList.add('editor-dash-list');
    return updated;
  }

  exportDOM(editor: LexicalEditor): DOMExportOutput {
    const output = super.exportDOM(editor);
    if (output.element instanceof HTMLElement) {
      output.element.classList.add('editor-dash-list');
      output.element.style.listStyleType = '"-  "';
    }
    return output;
  }

  static importJSON(serializedNode: SerializedListNode): DashListNode {
    return $createDashListNode().updateFromJSON(serializedNode);
  }

  exportJSON(): SerializedListNode {
    return {
      ...super.exportJSON(),
      type: 'dash-list',
      version: 1,
    };
  }
}

export function $createDashListNode(start = 1): DashListNode {
  return new DashListNode(start);
}

export function $isDashListNode(
  node: LexicalNode | null | undefined,
): node is DashListNode {
  return node instanceof DashListNode;
}
