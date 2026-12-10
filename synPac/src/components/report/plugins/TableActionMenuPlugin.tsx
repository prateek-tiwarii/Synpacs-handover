/**
 * Compact in-cell table action menu. A small ▾ button appears in the
 * top-right of the focused table cell; opening it exposes insert/delete
 * row & column and delete-table actions. Because the menu lives inside
 * the editor and re-selects the cell by key before mutating, it does not
 * depend on the toolbar/popover focus dance.
 */
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { useLexicalEditable } from '@lexical/react/useLexicalEditable';
import {
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $getTableCellNodeFromLexicalNode,
  $getTableNodeFromLexicalNodeOrThrow,
  $insertTableColumnAtSelection,
  $insertTableRowAtSelection,
  $isTableCellNode,
} from '@lexical/table';
import { mergeRegister } from '@lexical/utils';
import {
  $getNodeByKey,
  $getSelection,
  $isRangeSelection,
  type NodeKey,
} from 'lexical';
import {
  ChevronDown,
  Columns3,
  Rows3,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export default function TableActionMenuPlugin(): React.ReactPortal | null {
  const [editor] = useLexicalComposerContext();
  const isEditable = useLexicalEditable();
  const [cellKey, setCellKey] = useState<NodeKey | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [, forceTick] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Track the table cell that contains the current selection.
  useEffect(() => {
    if (!isEditable) {
      setCellKey(null);
      return;
    }
    return mergeRegister(
      editor.registerUpdateListener(({ editorState }) => {
        editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return;
          const cell = $getTableCellNodeFromLexicalNode(
            selection.anchor.getNode(),
          );
          setCellKey((prev) => {
            const next = cell ? cell.getKey() : null;
            if (next !== prev) setMenuOpen(false);
            return next;
          });
        });
      }),
    );
  }, [editor, isEditable]);

  // Reposition on scroll / resize while a cell is active.
  useEffect(() => {
    if (!cellKey) return;
    const rerender = () => forceTick((n) => n + 1);
    window.addEventListener('scroll', rerender, true);
    window.addEventListener('resize', rerender);
    return () => {
      window.removeEventListener('scroll', rerender, true);
      window.removeEventListener('resize', rerender);
    };
  }, [cellKey]);

  // Close the menu when clicking outside of it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);

  const runAction = useCallback(
    (action: 'rowAbove' | 'rowBelow' | 'colLeft' | 'colRight' | 'delRow' | 'delCol' | 'delTable') => {
      const key = cellKey;
      if (!key) return;
      editor.update(() => {
        const cell = $getNodeByKey(key);
        if (!$isTableCellNode(cell)) return;
        // Re-anchor the selection inside the stored cell so the
        // experimental helpers operate on the right table position.
        cell.selectEnd();
        switch (action) {
          case 'rowAbove':
            $insertTableRowAtSelection(false);
            break;
          case 'rowBelow':
            $insertTableRowAtSelection(true);
            break;
          case 'colLeft':
            $insertTableColumnAtSelection(false);
            break;
          case 'colRight':
            $insertTableColumnAtSelection(true);
            break;
          case 'delRow':
            $deleteTableRowAtSelection();
            break;
          case 'delCol':
            $deleteTableColumnAtSelection();
            break;
          case 'delTable':
            $getTableNodeFromLexicalNodeOrThrow(cell).remove();
            break;
        }
      });
      setMenuOpen(false);
      if (action === 'delTable') setCellKey(null);
    },
    [cellKey, editor],
  );

  if (!isEditable || !cellKey) return null;

  const cellElem = editor.getElementByKey(cellKey);
  if (!cellElem) return null;
  const rect = cellElem.getBoundingClientRect();

  const items: Array<{
    label: string;
    icon: React.ReactNode;
    action: Parameters<typeof runAction>[0];
    danger?: boolean;
    divider?: boolean;
  }> = [
    { label: 'Insert row above', icon: <Rows3 size={14} />, action: 'rowAbove' },
    { label: 'Insert row below', icon: <Rows3 size={14} />, action: 'rowBelow' },
    { label: 'Insert column left', icon: <Columns3 size={14} />, action: 'colLeft' },
    { label: 'Insert column right', icon: <Columns3 size={14} />, action: 'colRight' },
    { label: 'Delete row', icon: <Rows3 size={14} />, action: 'delRow', divider: true },
    { label: 'Delete column', icon: <Columns3 size={14} />, action: 'delCol' },
    { label: 'Delete table', icon: <Trash2 size={14} />, action: 'delTable', danger: true },
  ];

  return createPortal(
    <div
      ref={menuRef}
      style={{
        position: 'absolute',
        top: `${window.scrollY + rect.top + 2}px`,
        left: `${window.scrollX + rect.right - 20}px`,
        zIndex: 60,
      }}
    >
      <button
        type="button"
        title="Table actions"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setMenuOpen((o) => !o)}
        className="flex h-[18px] w-[18px] items-center justify-center rounded border border-gray-300 bg-white text-gray-600 shadow-sm hover:bg-gray-100"
      >
        <ChevronDown size={12} />
      </button>
      {menuOpen && (
        <div className="absolute right-0 mt-1 w-48 rounded-md border border-gray-200 bg-white p-1 shadow-lg">
          {items.map((item) => (
            <div key={item.label}>
              {item.divider && <div className="my-1 h-px bg-gray-200" />}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runAction(item.action)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs ${
                  item.danger
                    ? 'text-red-600 hover:bg-red-50'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}
