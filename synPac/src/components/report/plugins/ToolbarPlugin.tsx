import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  $createParagraphNode,
  $getSelection,
  $insertNodes,
  $isRangeSelection,
  $setSelection,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  REDO_COMMAND,
  UNDO_COMMAND,
  type BaseSelection,
} from "lexical";
import { $patchStyleText, $setBlocksType } from "@lexical/selection";
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
  $isQuoteNode,
  type HeadingTagType,
} from "@lexical/rich-text";
import {
  $isListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
  ListNode,
} from "@lexical/list";
import { TOGGLE_LINK_COMMAND } from "@lexical/link";
import { $createTableNodeWithDimensions } from "@lexical/table";
import { $findMatchingParent, $getNearestNodeOfType } from "@lexical/utils";
import {
  $createDashListNode,
  $isDashListNode,
} from "../nodes/DashListNode";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Undo2,
  Redo2,
  Subscript,
  Superscript,
  List,
  ListOrdered,
  Minus,
  Link2,
  Quote,
  Table2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { $createPageBreakNode } from "../nodes/PageBreakNode";

interface ToolbarButtonProps {
  icon: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  className?: string;
}

const ToolbarButton = ({
  icon,
  active = false,
  onClick,
  disabled = false,
  title,
  className = "",
}: ToolbarButtonProps) => (
  <Button
    variant="ghost"
    size="sm"
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={`h-7 min-w-7 px-1.5 text-gray-600 hover:text-gray-900 ${
      active ? "bg-blue-100 text-blue-700" : "hover:bg-gray-100"
    } ${disabled ? "opacity-40" : ""} ${className}`}
  >
    {icon}
  </Button>
);

const FONT_SIZES = [
  "10px",
  "11px",
  "12px",
  "13px",
  "14px",
  "16px",
  "18px",
  "20px",
  "24px",
  "28px",
  "32px",
];

const FONT_FAMILIES = [
  "Arial",
  "Arial Narrow",
  "Times New Roman",
  "Cambria",
  "Calibri",
  "Georgia",
  "Garamond",
  "Palatino Linotype",
  "Book Antiqua",
  "Bookman Old Style",
  "Trebuchet MS",
  "Verdana",
  "Tahoma",
  "Segoe UI",
  "Courier New",
  "Consolas",
];

const SIDE_PADDING_MIN_MM = 10;
const SIDE_PADDING_MAX_MM = 30;

const TABLE_PICKER_MAX_ROWS = 8;
const TABLE_PICKER_MAX_COLS = 10;

const BLOCK_OPTIONS: Array<{
  value: "paragraph" | "quote" | HeadingTagType;
  label: string;
}> = [
  { value: "paragraph", label: "Paragraph" },
  { value: "h1", label: "Heading 1" },
  { value: "h2", label: "Heading 2" },
  { value: "h3", label: "Heading 3" },
  { value: "quote", label: "Quote" },
];

const LINE_SPACINGS = ["1.0", "1.15", "1.5", "2.0", "2.5", "3.0"];

interface ToolbarPluginProps {
  readOnly?: boolean;
  sidePaddingMm?: number;
  onSidePaddingChange?: (paddingMm: number) => void;
  lineSpacing?: string;
  onLineSpacingChange?: (lineSpacing: string) => void;
}

export function ToolbarPlugin({
  readOnly = false,
  sidePaddingMm = 18,
  onSidePaddingChange,
  lineSpacing = "1.5",
  onLineSpacingChange,
}: ToolbarPluginProps) {
  const [editor] = useLexicalComposerContext();
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);
  const [isStrikethrough, setIsStrikethrough] = useState(false);
  const [isSubscript, setIsSubscript] = useState(false);
  const [isSuperscript, setIsSuperscript] = useState(false);
  const [isLink, setIsLink] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [fontSize, setFontSize] = useState("13px");
  const [fontFamily, setFontFamily] = useState("Times New Roman");
  const [blockType, setBlockType] = useState<"paragraph" | "quote" | HeadingTagType>(
    "paragraph",
  );
  const [listType, setListType] = useState<
    "none" | "bullet" | "number" | "dash"
  >("none");
  const [isTablePickerOpen, setIsTablePickerOpen] = useState(false);
  const [tableHover, setTableHover] = useState<{
    rows: number;
    cols: number;
  } | null>(null);
  // Last known editor selection. Opening a Radix dropdown (font/size/block)
  // moves focus into a portal and Lexical drops the selection, so by the
  // time onValueChange fires there is nothing to style. We remember the
  // last range selection and restore it before applying the change.
  const savedSelectionRef = useRef<BaseSelection | null>(null);

  const updateToolbar = useCallback(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;
    savedSelectionRef.current = selection.clone();

    setIsBold(selection.hasFormat("bold"));
    setIsItalic(selection.hasFormat("italic"));
    setIsUnderline(selection.hasFormat("underline"));
    setIsStrikethrough(selection.hasFormat("strikethrough"));
    setIsSubscript(selection.hasFormat("subscript"));
    setIsSuperscript(selection.hasFormat("superscript"));
    setFontSize(
      selection.style && /font-size:\s*([^;]+)/.test(selection.style)
        ? selection.style.match(/font-size:\s*([^;]+)/)?.[1] || "13px"
        : "13px",
    );
    setFontFamily(
      selection.style && /font-family:\s*([^;]+)/.test(selection.style)
        ? selection.style.match(/font-family:\s*([^;]+)/)?.[1] || "Times New Roman"
        : "Times New Roman",
    );

    const anchorNode = selection.anchor.getNode();
    const topLevel = anchorNode.getTopLevelElementOrThrow();

    if ($isHeadingNode(topLevel)) {
      setBlockType(topLevel.getTag());
    } else if ($isQuoteNode(topLevel)) {
      setBlockType("quote");
    } else {
      setBlockType("paragraph");
    }

    const listNode =
      $getNearestNodeOfType(anchorNode, ListNode) ||
      $findMatchingParent(anchorNode, (node) => $isListNode(node));
    if ($isDashListNode(listNode)) {
      setListType("dash");
    } else if ($isListNode(listNode)) {
      const typedListNode = listNode as ListNode;
      const nextListType = typedListNode.getListType();
      setListType(nextListType === "number" ? "number" : "bullet");
    } else {
      setListType("none");
    }

    const linkNode = $findMatchingParent(
      anchorNode,
      (node) => node.getType() === "link",
    );
    setIsLink(Boolean(linkNode));
  }, []);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        updateToolbar();
      });
    });
  }, [editor, updateToolbar]);

  useEffect(() => {
    return editor.registerCommand(
      CAN_UNDO_COMMAND,
      (payload) => {
        setCanUndo(payload);
        return false;
      },
      1,
    );
  }, [editor]);

  useEffect(() => {
    return editor.registerCommand(
      CAN_REDO_COMMAND,
      (payload) => {
        setCanRedo(payload);
        return false;
      },
      1,
    );
  }, [editor]);

  // Must be called inside editor.update(). Returns the live range selection,
  // restoring the last known one if focus was lost to a dropdown portal.
  const resolveSelection = useCallback(() => {
    const live = $getSelection();
    const saved = savedSelectionRef.current;
    // Use the live selection only if it still spans the text the user
    // picked. Opening a dropdown can drop it or collapse it to a caret, in
    // which case fall back to the last real range we recorded.
    const liveIsUsable =
      $isRangeSelection(live) &&
      (!live.isCollapsed() || !saved || saved.isCollapsed());
    if (liveIsUsable) {
      return live;
    }
    if (saved) {
      const restored = saved.clone();
      $setSelection(restored);
      return $isRangeSelection(restored) ? restored : null;
    }
    return $isRangeSelection(live) ? live : null;
  }, []);

  const applyFontSize = useCallback(
    (size: string) => {
      if (readOnly) return;
      editor.update(() => {
        const selection = resolveSelection();
        if (selection) {
          $patchStyleText(selection, { "font-size": size });
        }
      });
      setFontSize(size);
    },
    [editor, readOnly, resolveSelection],
  );

  const applyFontFamily = useCallback(
    (family: string) => {
      if (readOnly) return;
      editor.update(() => {
        const selection = resolveSelection();
        if (selection) {
          $patchStyleText(selection, { "font-family": family });
        }
      });
      setFontFamily(family);
    },
    [editor, readOnly, resolveSelection],
  );

  const applyBlockType = useCallback(
    (value: "paragraph" | "quote" | HeadingTagType) => {
      if (readOnly) return;
      editor.update(() => {
        const selection = resolveSelection();
        if (!selection) return;

        if (value === "paragraph") {
          $setBlocksType(selection, () => $createParagraphNode());
        } else if (value === "quote") {
          $setBlocksType(selection, () => $createQuoteNode());
        } else {
          $setBlocksType(selection, () => $createHeadingNode(value));
        }
      });
      setBlockType(value);
    },
    [editor, readOnly, resolveSelection],
  );

  // Quote button is a toggle: quote -> paragraph when already a quote.
  const toggleQuote = useCallback(() => {
    if (readOnly) return;
    applyBlockType(blockType === "quote" ? "paragraph" : "quote");
  }, [applyBlockType, blockType, readOnly]);

  const toggleLink = useCallback(() => {
    if (readOnly) return;
    const url = isLink ? null : window.prompt("Enter link URL", "https://");
    if (url === "") return;
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
  }, [editor, isLink, readOnly]);

  const insertPageBreak = useCallback(() => {
    if (readOnly) return;
    editor.update(() => {
      $insertNodes([$createPageBreakNode(), $createParagraphNode()]);
    });
  }, [editor, readOnly]);

  const insertTable = useCallback(
    (rows: number, cols: number) => {
      if (readOnly) return;
      const safeRows = Math.max(1, Math.min(TABLE_PICKER_MAX_ROWS, rows));
      const safeCols = Math.max(1, Math.min(TABLE_PICKER_MAX_COLS, cols));
      editor.update(() => {
        $insertNodes([
          $createTableNodeWithDimensions(safeRows, safeCols, true),
          $createParagraphNode(),
        ]);
      });
      setTableHover(null);
      setIsTablePickerOpen(false);
    },
    [editor, readOnly],
  );

  const toggleBulletList = useCallback(() => {
    if (readOnly) return;
    editor.dispatchCommand(
      listType === "bullet" ? REMOVE_LIST_COMMAND : INSERT_UNORDERED_LIST_COMMAND,
      undefined,
    );
  }, [editor, listType, readOnly]);

  const toggleOrderedList = useCallback(() => {
    if (readOnly) return;
    editor.dispatchCommand(
      listType === "number" ? REMOVE_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND,
      undefined,
    );
  }, [editor, listType, readOnly]);

  const toggleDashList = useCallback(() => {
    if (readOnly) return;
    if (listType === "dash") {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
      return;
    }
    // Insert a normal unordered list, then swap it for a DashListNode so it
    // keeps all list behaviour but renders a dash marker instead of a dot.
    editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const anchorNode = selection.anchor.getNode();
      const listNode =
        $getNearestNodeOfType(anchorNode, ListNode) ||
        $findMatchingParent(anchorNode, (node) => $isListNode(node));
      if ($isListNode(listNode) && !$isDashListNode(listNode)) {
        const typedListNode = listNode as ListNode;
        const dashList = $createDashListNode(typedListNode.getStart());
        typedListNode.getChildren().forEach((child) => dashList.append(child));
        typedListNode.replace(dashList);
      }
    });
  }, [editor, listType, readOnly]);

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 bg-white px-2 py-1.5">
      <div className="flex items-center gap-0.5">
        <ToolbarButton
          icon={<Undo2 size={14} />}
          disabled={readOnly || !canUndo}
          onClick={() => editor.dispatchCommand(UNDO_COMMAND, undefined)}
          title="Undo"
        />
        <ToolbarButton
          icon={<Redo2 size={14} />}
          disabled={readOnly || !canRedo}
          onClick={() => editor.dispatchCommand(REDO_COMMAND, undefined)}
          title="Redo"
        />
      </div>

      <Separator orientation="vertical" className="mx-1 h-5 bg-gray-300" />

      <Select value={blockType} onValueChange={applyBlockType} disabled={readOnly}>
        <SelectTrigger className="h-7 w-[118px] border-gray-300 bg-white text-xs text-gray-800">
          <SelectValue placeholder="Block" />
        </SelectTrigger>
        <SelectContent>
          {BLOCK_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={fontFamily} onValueChange={applyFontFamily} disabled={readOnly}>
        <SelectTrigger className="h-7 w-[144px] border-gray-300 bg-white text-xs text-gray-800">
          <SelectValue placeholder="Font" />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {FONT_FAMILIES.map((font) => (
            <SelectItem key={font} value={font} style={{ fontFamily: font }}>
              {font}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={fontSize} onValueChange={applyFontSize} disabled={readOnly}>
        <SelectTrigger className="h-7 w-[64px] border-gray-300 bg-white text-xs text-gray-800">
          <SelectValue placeholder="Size" />
        </SelectTrigger>
        <SelectContent>
          {FONT_SIZES.map((size) => (
            <SelectItem key={size} value={size}>
              {size.replace("px", "")}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Separator orientation="vertical" className="mx-1 h-5 bg-gray-300" />

      <div className="flex items-center gap-0.5">
        <ToolbarButton
          icon={<Bold size={14} />}
          active={isBold}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}
          title="Bold"
        />
        <ToolbarButton
          icon={<Italic size={14} />}
          active={isItalic}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}
          title="Italic"
        />
        <ToolbarButton
          icon={<Underline size={14} />}
          active={isUnderline}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "underline")}
          title="Underline"
        />
        <ToolbarButton
          icon={<Strikethrough size={14} />}
          active={isStrikethrough}
          disabled={readOnly}
          onClick={() =>
            editor.dispatchCommand(FORMAT_TEXT_COMMAND, "strikethrough")
          }
          title="Strikethrough"
        />
        <ToolbarButton
          icon={<Subscript size={14} />}
          active={isSubscript}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "subscript")}
          title="Subscript"
        />
        <ToolbarButton
          icon={<Superscript size={14} />}
          active={isSuperscript}
          disabled={readOnly}
          onClick={() =>
            editor.dispatchCommand(FORMAT_TEXT_COMMAND, "superscript")
          }
          title="Superscript"
        />
      </div>

      <Separator orientation="vertical" className="mx-1 h-5 bg-gray-300" />

      <div className="flex items-center gap-0.5">
        <ToolbarButton
          icon={<List size={14} />}
          active={listType === "bullet"}
          disabled={readOnly}
          onClick={toggleBulletList}
          title="Bullet List"
        />
        <ToolbarButton
          icon={<ListOrdered size={14} />}
          active={listType === "number"}
          disabled={readOnly}
          onClick={toggleOrderedList}
          title="Numbered List"
        />
        <ToolbarButton
          icon={<Minus size={14} />}
          active={listType === "dash"}
          disabled={readOnly}
          onClick={toggleDashList}
          title="Dash List"
        />
        <ToolbarButton
          icon={<Quote size={14} />}
          active={blockType === "quote"}
          disabled={readOnly}
          onClick={toggleQuote}
          title="Quote"
        />
        <ToolbarButton
          icon={<Link2 size={14} />}
          active={isLink}
          disabled={readOnly}
          onClick={toggleLink}
          title="Link"
        />
        <Popover
          open={isTablePickerOpen}
          onOpenChange={(open) => {
            if (readOnly) return;
            setIsTablePickerOpen(open);
            if (!open) setTableHover(null);
          }}
        >
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              disabled={readOnly}
              title="Insert Table"
              className={`h-7 min-w-7 px-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-100 ${
                readOnly ? "opacity-40" : ""
              }`}
            >
              <Table2 size={14} />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-auto p-2"
            onCloseAutoFocus={(e) => e.preventDefault()}
          >
            <div
              className="grid gap-1"
              style={{
                gridTemplateColumns: `repeat(${TABLE_PICKER_MAX_COLS}, minmax(0, 1fr))`,
              }}
              onMouseLeave={() => setTableHover(null)}
            >
              {Array.from({ length: TABLE_PICKER_MAX_ROWS }).map((_, rowIndex) =>
                Array.from({ length: TABLE_PICKER_MAX_COLS }).map(
                  (__, colIndex) => {
                    const rows = rowIndex + 1;
                    const cols = colIndex + 1;
                    const isHighlighted =
                      tableHover !== null &&
                      rowIndex < tableHover.rows &&
                      colIndex < tableHover.cols;

                    return (
                      <button
                        key={`${rows}x${cols}`}
                        type="button"
                        onMouseEnter={() => setTableHover({ rows, cols })}
                        onFocus={() => setTableHover({ rows, cols })}
                        onClick={() => insertTable(rows, cols)}
                        className={`h-5 w-5 rounded-[3px] border transition-colors duration-100 ${
                          isHighlighted
                            ? "bg-blue-500 border-blue-600"
                            : "bg-gray-100 border-gray-300 hover:border-gray-400"
                        }`}
                        aria-label={`Insert ${rows} by ${cols} table`}
                      />
                    );
                  },
                ),
              )}
            </div>
            <p className="mt-2 text-center text-xs font-medium text-gray-600">
              {tableHover
                ? `${tableHover.rows} × ${tableHover.cols} table`
                : "Insert table"}
            </p>
          </PopoverContent>
        </Popover>
        <ToolbarButton
          icon={<span className="text-[10px] font-semibold">PB</span>}
          disabled={readOnly}
          onClick={insertPageBreak}
          title="Insert Page Break"
          className="min-w-[34px]"
        />
      </div>

      <Separator orientation="vertical" className="mx-1 h-5 bg-gray-300" />

      <div className="flex items-center gap-0.5">
        <ToolbarButton
          icon={<AlignLeft size={14} />}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "left")}
          title="Align Left"
        />
        <ToolbarButton
          icon={<AlignCenter size={14} />}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "center")}
          title="Align Center"
        />
        <ToolbarButton
          icon={<AlignRight size={14} />}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "right")}
          title="Align Right"
        />
        <ToolbarButton
          icon={<AlignJustify size={14} />}
          disabled={readOnly}
          onClick={() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, "justify")}
          title="Justify"
        />
      </div>

      <div className="ml-auto flex items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-2 py-1">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
          Page
        </span>
        <span className="text-[10px] text-gray-500">Side</span>
        <Slider
          value={[sidePaddingMm]}
          min={SIDE_PADDING_MIN_MM}
          max={SIDE_PADDING_MAX_MM}
          step={1}
          onValueChange={(value) => {
            const nextValue = value[0];
            if (typeof nextValue === "number") {
              onSidePaddingChange?.(nextValue);
            }
          }}
          className="w-24"
          aria-label="Page side padding"
        />
        <span className="w-10 text-right text-[10px] text-gray-800">
          {sidePaddingMm}mm
        </span>
        <span className="mx-1 h-4 w-px bg-gray-300" />
        <span className="text-[10px] text-gray-500">Spacing</span>
        <Select
          value={lineSpacing}
          onValueChange={(value) => onLineSpacingChange?.(value)}
          disabled={readOnly}
        >
          <SelectTrigger className="h-6 w-[58px] border-gray-300 bg-white text-[11px] text-gray-800">
            <SelectValue placeholder="1.5" />
          </SelectTrigger>
          <SelectContent>
            {LINE_SPACINGS.map((value) => (
              <SelectItem key={value} value={value}>
                {value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
