import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef, type CSSProperties } from 'react';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { OnChangePlugin } from '@lexical/react/LexicalOnChangePlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
    $getRoot,
    $createParagraphNode,
    $createTextNode,
    type SerializedEditorState,
    type SerializedLexicalNode,
} from 'lexical';
import type { EditorState } from 'lexical';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { ListNode, ListItemNode } from '@lexical/list';
import { LinkNode } from '@lexical/link';
import { CodeNode, CodeHighlightNode } from '@lexical/code';
import { TableNode, TableCellNode, TableRowNode } from '@lexical/table';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { ClickableLinkPlugin } from '@lexical/react/LexicalClickableLinkPlugin';
import { TablePlugin } from '@lexical/react/LexicalTablePlugin';
import { TabIndentationPlugin } from '@lexical/react/LexicalTabIndentationPlugin';
import { $generateHtmlFromNodes } from '@lexical/html';
import { ZoomIn, ZoomOut } from 'lucide-react';

import { ToolbarPlugin } from './plugins/ToolbarPlugin';
import TableCellResizerPlugin from './plugins/TableCellResizer';
import TableActionMenuPlugin from './plugins/TableActionMenuPlugin';
import { PageBreakNode } from './nodes/PageBreakNode';
import { DashListNode } from './nodes/DashListNode';

export type ReportEditorState = SerializedEditorState<SerializedLexicalNode>;

// Lexical theme configuration
const editorTheme = {
    paragraph: 'mb-2 leading-relaxed',
    heading: {
        h1: 'text-3xl font-bold mb-4',
        h2: 'text-2xl font-bold mb-3',
        h3: 'text-xl font-bold mb-2',
        h4: 'text-lg font-bold mb-2',
        h5: 'text-base font-bold mb-1',
    },
    text: {
        bold: 'font-bold',
        italic: 'italic',
        underline: 'underline',
        strikethrough: 'line-through',
        subscript: 'text-xs align-sub',
        superscript: 'text-xs align-super',
    },
    list: {
        ul: 'list-disc ml-6 mb-2',
        ol: 'list-decimal ml-6 mb-2',
        listitem: 'mb-1',
    },
    quote: 'border-l-4 border-primary pl-4 italic text-muted-foreground mb-2',
    code: 'bg-muted px-1 py-0.5 rounded font-mono text-sm',
    codeHighlight: {
        atrule: 'text-purple-500',
        attr: 'text-blue-500',
        boolean: 'text-orange-500',
        builtin: 'text-cyan-500',
        cdata: 'text-gray-500',
        char: 'text-green-500',
        class: 'text-yellow-500',
        'class-name': 'text-yellow-500',
        comment: 'text-gray-500 italic',
        constant: 'text-orange-500',
        deleted: 'text-red-500',
        doctype: 'text-gray-500',
        entity: 'text-orange-500',
        function: 'text-blue-500',
        important: 'text-red-500 font-bold',
        inserted: 'text-green-500',
        keyword: 'text-purple-500',
        namespace: 'text-cyan-500',
        number: 'text-orange-500',
        operator: 'text-gray-500',
        prolog: 'text-gray-500',
        property: 'text-blue-500',
        punctuation: 'text-gray-500',
        regex: 'text-orange-500',
        selector: 'text-green-500',
        string: 'text-green-500',
        symbol: 'text-orange-500',
        tag: 'text-red-500',
        url: 'text-blue-500',
        variable: 'text-orange-500',
    },
    link: 'text-primary underline cursor-pointer',
    table: 'border-collapse table-fixed w-fit mb-4',
    tableCell: 'border border-border p-2',
    tableCellHeader: 'border border-border p-2 bg-muted font-bold',
};

const DEFAULT_EDITOR_FONT_FAMILY = 'Times New Roman';
const DEFAULT_EDITOR_FONT_SIZE = '13px';
const DEFAULT_SIDE_PADDING_MM = 18;
const PAGE_WIDTH_MM = 210;
const PAGE_HEIGHT_MM = 297;
const PAGE_VERTICAL_PADDING_MM = 18;
const PAGE_GAP_MM = 16;
const PAGE_HEIGHT_PX = (PAGE_HEIGHT_MM * 96) / 25.4;
const PAGE_VERTICAL_PADDING_PX = (PAGE_VERTICAL_PADDING_MM * 96) / 25.4;
const PAGE_GAP_PX = (PAGE_GAP_MM * 96) / 25.4;
const PAGE_CONTENT_HEIGHT_PX = PAGE_HEIGHT_PX - PAGE_VERTICAL_PADDING_PX * 2;
const REPORT_EDITOR_SIDE_PADDING_STORAGE_KEY = 'syncpacs_report_page_side_padding_mm_v1';
const REPORT_EDITOR_LINE_SPACING_STORAGE_KEY = 'syncpacs_report_line_spacing_v1';
const DEFAULT_LINE_SPACING = '1.5';
export const LINE_SPACING_OPTIONS = ['1.0', '1.15', '1.5', '2.0', '2.5', '3.0'];

const clampSidePadding = (value: number) =>
    Math.max(10, Math.min(30, Math.round(value)));

// Initial editor configuration
function getEditorConfig(namespace: string) {
    return {
        namespace,
        theme: editorTheme,
        nodes: [
            HeadingNode,
            QuoteNode,
            ListNode,
            ListItemNode,
            DashListNode,
            LinkNode,
            CodeNode,
            CodeHighlightNode,
            TableNode,
            TableCellNode,
            TableRowNode,
            PageBreakNode,
        ],
        onError: (error: Error) => {
            console.error('Lexical error:', error);
        },
    };
}

// Plugin to set initial content
interface SetContentPluginProps {
    content: string;
}

function SetContentPlugin({ content }: SetContentPluginProps) {
    const [editor] = useLexicalComposerContext();
    const hasSetInitialContent = useRef(false);

    useEffect(() => {
        if (content && !hasSetInitialContent.current) {
            editor.update(() => {
                const root = $getRoot();
                root.clear();

                // Split content by newlines and create paragraphs
                const lines = content.split('\n');
                lines.forEach((line) => {
                    const paragraph = $createParagraphNode();
                    if (line.trim()) {
                        paragraph.append($createTextNode(line));
                    }
                    root.append(paragraph);
                });
            });
            hasSetInitialContent.current = true;
        }
    }, [content, editor]);

    // Reset flag when content changes to allow re-setting
    useEffect(() => {
        hasSetInitialContent.current = false;
    }, [content]);

    return null;
}

// Export ref methods
export interface ReportEditorRef {
    getContent: () => string;
    getHtml: () => string;
    getEditorState: () => ReportEditorState;
    setContent: (content: string) => void;
    setEditorState: (state: ReportEditorState) => void;
    focus: () => void;
}

interface ReportEditorProps {
    initialContent?: string;
    onChange?: (content: string) => void;
    placeholder?: string;
    readOnly?: boolean;
}

// Inner editor component that has access to the Lexical context
interface EditorCoreProps {
    initialContent?: string;
    onChange?: (content: string) => void;
    placeholder?: string;
    readOnly?: boolean;
}

const EditorCore = forwardRef<ReportEditorRef, EditorCoreProps>(
    ({ initialContent = '', onChange, placeholder = 'Start typing your report...', readOnly = false }, ref) => {
        const [editor] = useLexicalComposerContext();
        const scrollContainerRef = useRef<HTMLDivElement | null>(null);
        const pageShellRef = useRef<HTMLDivElement | null>(null);
        const contentEditableRef = useRef<HTMLDivElement | null>(null);
        const [sidePaddingMm, setSidePaddingMm] = useState(() => {
            if (typeof window === 'undefined') return DEFAULT_SIDE_PADDING_MM;
            const stored = window.localStorage.getItem(REPORT_EDITOR_SIDE_PADDING_STORAGE_KEY);
            const parsed = stored ? Number(stored) : NaN;
            return Number.isFinite(parsed) ? clampSidePadding(parsed) : DEFAULT_SIDE_PADDING_MM;
        });
        const [lineSpacing, setLineSpacing] = useState(() => {
            if (typeof window === 'undefined') return DEFAULT_LINE_SPACING;
            const stored = window.localStorage.getItem(REPORT_EDITOR_LINE_SPACING_STORAGE_KEY);
            return stored && LINE_SPACING_OPTIONS.includes(stored)
                ? stored
                : DEFAULT_LINE_SPACING;
        });
        const [pageCount, setPageCount] = useState(1);
        const [currentPage, setCurrentPage] = useState(1);
        const [pageZoom, setPageZoom] = useState(1);

        const adjustZoom = useCallback((delta: number) => {
            setPageZoom((prev) => {
                const next = Math.round((prev + delta) * 10) / 10;
                return Math.min(2, Math.max(0.5, next));
            });
        }, []);

        useEffect(() => {
            editor.setEditable(!readOnly);
        }, [editor, readOnly]);

        const updateCurrentPage = useCallback(
            (totalPages = pageCount) => {
                const viewport = scrollContainerRef.current;
                const pageShell = pageShellRef.current;
                if (!viewport || !pageShell) return;

                const relativeTop = Math.max(0, viewport.scrollTop - pageShell.offsetTop);
                const pageSpanPx = PAGE_HEIGHT_PX + PAGE_GAP_PX;
                const nextCurrentPage = Math.min(
                    totalPages,
                    Math.max(1, Math.floor((relativeTop + PAGE_HEIGHT_PX * 0.18) / pageSpanPx) + 1)
                );
                setCurrentPage((prev) => (prev === nextCurrentPage ? prev : nextCurrentPage));
            },
            [pageCount]
        );

        const updatePageMetrics = useCallback(() => {
            const contentEditable = contentEditableRef.current;
            if (!contentEditable) return;

            const children = Array.from(contentEditable.children) as HTMLElement[];
            let pageIndex = 0;
            let pageCursor = 0;
            let previousRawBottom = 0;

            children.forEach((child) => {
                const isManualBreak = child.dataset.pageBreak === 'true';
                const rawTop = child.offsetTop;
                const rawHeight = child.offsetHeight;
                const spacingBefore = Math.max(0, rawTop - previousRawBottom);

                child.style.position = 'relative';
                child.style.transformOrigin = 'top left';

                if (isManualBreak) {
                    child.style.height = '0px';
                    child.style.minHeight = '0px';
                    child.style.margin = '0';
                    child.style.padding = '0';
                    child.style.border = '0';
                    child.style.opacity = '0';
                    child.style.pointerEvents = 'none';
                    child.style.transform = `translateY(${pageIndex * PAGE_GAP_PX}px)`;
                    pageIndex += 1;
                    pageCursor = 0;
                    previousRawBottom = rawTop + rawHeight;
                    return;
                }

                child.style.height = '';
                child.style.minHeight = '';
                child.style.margin = '';
                child.style.padding = '';
                child.style.border = '';
                child.style.opacity = '';
                child.style.pointerEvents = '';

                let nextTopInPage = pageCursor === 0 ? 0 : pageCursor + spacingBefore;
                if (
                    pageCursor > 0 &&
                    rawHeight < PAGE_CONTENT_HEIGHT_PX &&
                    nextTopInPage + rawHeight > PAGE_CONTENT_HEIGHT_PX
                ) {
                    pageIndex += 1;
                    pageCursor = 0;
                    nextTopInPage = 0;
                }

                const visualTop =
                    pageIndex * (PAGE_HEIGHT_PX + PAGE_GAP_PX) +
                    PAGE_VERTICAL_PADDING_PX +
                    nextTopInPage;
                const translateY = visualTop - rawTop;
                child.style.transform = `translateY(${translateY}px)`;

                pageCursor = nextTopInPage + rawHeight;
                previousRawBottom = rawTop + rawHeight;
            });

            const nextPageCount = Math.max(1, pageIndex + 1);

            setPageCount((prev) => (prev === nextPageCount ? prev : nextPageCount));
            updateCurrentPage(nextPageCount);
        }, [updateCurrentPage]);

        useEffect(() => {
            if (typeof window === 'undefined') return;
            window.localStorage.setItem(
                REPORT_EDITOR_SIDE_PADDING_STORAGE_KEY,
                String(sidePaddingMm)
            );
            window.requestAnimationFrame(updatePageMetrics);
        }, [sidePaddingMm, updatePageMetrics]);

        useEffect(() => {
            if (typeof window === 'undefined') return;
            window.localStorage.setItem(
                REPORT_EDITOR_LINE_SPACING_STORAGE_KEY,
                lineSpacing
            );
            window.requestAnimationFrame(updatePageMetrics);
        }, [lineSpacing, updatePageMetrics]);

        useEffect(() => {
            const contentEditable = contentEditableRef.current;
            if (!contentEditable || typeof ResizeObserver === 'undefined') {
                return undefined;
            }

            const observer = new ResizeObserver(() => {
                updatePageMetrics();
            });
            observer.observe(contentEditable);
            window.requestAnimationFrame(updatePageMetrics);

            return () => observer.disconnect();
        }, [updatePageMetrics]);

        useEffect(() => {
            if (typeof window === 'undefined') return undefined;
            const frameId = window.requestAnimationFrame(updatePageMetrics);
            return () => window.cancelAnimationFrame(frameId);
        }, [initialContent, updatePageMetrics]);

        const handleChange = useCallback(
            (editorState: EditorState) => {
                editorState.read(() => {
                    const root = $getRoot();
                    const text = root.getTextContent();
                    onChange?.(text);
                });
                if (typeof window !== 'undefined') {
                    window.requestAnimationFrame(updatePageMetrics);
                }
            },
            [onChange, updatePageMetrics]
        );

        // Expose methods via ref
        useImperativeHandle(ref, () => ({
            getContent: () => {
                let content = '';
                editor.getEditorState().read(() => {
                    content = $getRoot().getTextContent();
                });
                return content;
            },
            getHtml: () => {
                let html = '';
                editor.getEditorState().read(() => {
                    html = $generateHtmlFromNodes(editor);
                });
                return html;
            },
            getEditorState: () => {
                return editor.getEditorState().toJSON();
            },
            setContent: (content: string) => {
                editor.update(() => {
                    const root = $getRoot();
                    root.clear();
                    const lines = content.split('\n');
                    lines.forEach((line) => {
                        const paragraph = $createParagraphNode();
                        if (line.trim()) {
                            paragraph.append($createTextNode(line));
                        }
                        root.append(paragraph);
                    });
                });
            },
            setEditorState: (state: ReportEditorState) => {
                const editorState = editor.parseEditorState(JSON.stringify(state));
                editor.setEditorState(editorState);
            },
            focus: () => {
                editor.focus();
            },
        }));

        return (
            <>
                <ToolbarPlugin
                    readOnly={readOnly}
                    sidePaddingMm={sidePaddingMm}
                    onSidePaddingChange={(paddingMm) => setSidePaddingMm(clampSidePadding(paddingMm))}
                    lineSpacing={lineSpacing}
                    onLineSpacingChange={setLineSpacing}
                />
                <SetContentPlugin content={initialContent} />
                <OnChangePlugin onChange={handleChange} />
                <HistoryPlugin />
                <ListPlugin />
                <LinkPlugin />
                <ClickableLinkPlugin />
                <TablePlugin />
                <TableCellResizerPlugin />
                <TableActionMenuPlugin />
                <TabIndentationPlugin />

                <div
                    ref={scrollContainerRef}
                    onScroll={() => updateCurrentPage()}
                    className="relative flex-1 overflow-auto"
                >
                    <div className="pointer-events-none absolute right-8 top-5 z-20 rounded-full bg-gray-200 px-3 py-1 text-[11px] font-semibold text-gray-700 shadow-lg">
                        {currentPage} / {pageCount}
                    </div>

                    <div
                        className="min-h-full bg-gray-100 p-6"
                        style={{ zoom: pageZoom } as React.CSSProperties}
                    >
                        <div
                            ref={pageShellRef}
                            className="relative mx-auto max-w-full text-black"
                            style={{
                                width: `${PAGE_WIDTH_MM}mm`,
                                minHeight: `${pageCount * PAGE_HEIGHT_MM + Math.max(0, pageCount - 1) * PAGE_GAP_MM}mm`,
                            }}
                        >
                            {Array.from({ length: pageCount }).map((_, index) => (
                                <div
                                    key={`page-sheet-${index + 1}`}
                                    className="pointer-events-none absolute left-0 right-0 z-0 rounded-sm border border-gray-200 bg-white shadow-[0_16px_40px_rgba(15,23,42,0.18)]"
                                    style={{
                                        top: `${index * (PAGE_HEIGHT_MM + PAGE_GAP_MM)}mm`,
                                        height: `${PAGE_HEIGHT_MM}mm`,
                                    }}
                                >
                                    <div className="absolute right-4 top-3 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-400">
                                        Page {index + 1}
                                    </div>
                                </div>
                            ))}

                            <div
                                className="relative z-10"
                                style={{
                                    minHeight: `${pageCount * PAGE_HEIGHT_MM + Math.max(0, pageCount - 1) * PAGE_GAP_MM}mm`,
                                    paddingLeft: `${sidePaddingMm}mm`,
                                    paddingRight: `${sidePaddingMm}mm`,
                                    boxSizing: 'border-box',
                                }}
                            >
                                <RichTextPlugin
                                    contentEditable={
                                        <ContentEditable
                                            ref={contentEditableRef}
                                            className="outline-none max-w-none leading-relaxed prose prose-sm report-line-spacing"
                                            style={{
                                                minHeight: `${pageCount * PAGE_HEIGHT_MM + Math.max(0, pageCount - 1) * PAGE_GAP_MM}mm`,
                                                fontFamily: `${DEFAULT_EDITOR_FONT_FAMILY}, serif`,
                                                fontSize: DEFAULT_EDITOR_FONT_SIZE,
                                                ['--report-line-height' as string]: lineSpacing,
                                            } as CSSProperties}
                                        />
                                    }
                                    placeholder={
                                        <div
                                            className="text-gray-400 absolute pointer-events-none select-none"
                                            style={{
                                                top: `${PAGE_VERTICAL_PADDING_MM}mm`,
                                                left: `${sidePaddingMm}mm`,
                                                right: `${sidePaddingMm}mm`,
                                                fontFamily: `${DEFAULT_EDITOR_FONT_FAMILY}, serif`,
                                                fontSize: DEFAULT_EDITOR_FONT_SIZE,
                                            }}
                                        >
                                            {placeholder}
                                        </div>
                                    }
                                    ErrorBoundary={LexicalErrorBoundary}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="absolute bottom-6 right-6 z-30 flex flex-col items-center gap-2">
                    <button
                        type="button"
                        aria-label="Zoom in"
                        title="Zoom in"
                        onClick={() => adjustZoom(0.1)}
                        disabled={pageZoom >= 2}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 shadow-lg transition-colors hover:bg-gray-100 disabled:opacity-40"
                    >
                        <ZoomIn size={18} />
                    </button>
                    <span className="rounded-full bg-gray-800/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {Math.round(pageZoom * 100)}%
                    </span>
                    <button
                        type="button"
                        aria-label="Zoom out"
                        title="Zoom out"
                        onClick={() => adjustZoom(-0.1)}
                        disabled={pageZoom <= 0.5}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 shadow-lg transition-colors hover:bg-gray-100 disabled:opacity-40"
                    >
                        <ZoomOut size={18} />
                    </button>
                </div>
            </>
        );
    }
);

EditorCore.displayName = 'EditorCore';

// Main ReportEditor component
export const ReportEditor = forwardRef<ReportEditorRef, ReportEditorProps>(
    ({ initialContent = '', onChange, placeholder, readOnly = false }, ref) => {
        const editorConfig = getEditorConfig('ReportEditor');

        return (
            <LexicalComposer initialConfig={editorConfig}>
                <div className="flex flex-col h-full bg-gray-100">
                    <EditorCore
                        ref={ref}
                        initialContent={initialContent}
                        onChange={onChange}
                        placeholder={placeholder}
                        readOnly={readOnly}
                    />
                </div>
            </LexicalComposer>
        );
    }
);

ReportEditor.displayName = 'ReportEditor';
