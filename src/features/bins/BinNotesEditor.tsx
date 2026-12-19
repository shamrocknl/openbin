import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Heading2, Italic, Link2, List, ListChecks, ListOrdered } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Markdown } from 'tiptap-markdown';
import { cn, focusRing } from '@/lib/utils';

interface BinNotesEditorProps {
  /** Notes as Markdown (plain text written before the rich editor existed is valid Markdown). */
  value: string;
  onChange: (markdown: string) => void;
  editable: boolean;
}

const TOOL_BTN = cn(
  'h-9 w-9 rounded-[var(--radius-xs)] flex items-center justify-center',
  'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors',
  'data-[active=true]:bg-[var(--bg-active)] data-[active=true]:text-[var(--text-primary)]',
  focusRing,
);

function getMarkdown(editor: { storage: Record<string, any> }): string {
  return editor.storage.markdown.getMarkdown() as string;
}

/**
 * Rich-text notes (headings, lists, links, checkboxes). Stored as Markdown in `bins.notes`.
 * Lazy-loaded from the Notes tab so TipTap stays out of the main bundle.
 */
export function BinNotesEditor({ value, onChange, editable }: BinNotesEditorProps) {
  // Last Markdown this editor produced or received; used to tell our own edits from outside changes (e.g. AI apply).
  const lastMarkdown = useRef(value);

  const editor = useEditor({
    editable,
    // Re-render on every transaction so the toolbar shows which format is active.
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({ link: { openOnClick: !editable, autolink: true } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Packing list, what goes where, instructions…' }),
      Markdown.configure({ html: false, linkify: true, breaks: false }),
    ],
    content: value,
    editorProps: {
      attributes: {
        'aria-label': 'Notes',
        class: 'notes-editor min-h-[50vh] outline-none text-[15px] leading-relaxed text-[var(--text-primary)]',
      },
    },
    onUpdate: ({ editor: e }) => {
      const md = getMarkdown(e);
      lastMarkdown.current = md;
      onChange(md);
    },
  });

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  useEffect(() => {
    if (!editor || value === lastMarkdown.current) return;
    lastMarkdown.current = value;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

  if (!editor) return null;

  function setLink() {
    if (!editor) return;
    const previous = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Link address', previous ?? 'https://');
    if (url === null) return;
    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }

  return (
    <div className="flex flex-col gap-2">
      {editable && (
        <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-flat)] bg-[var(--bg-input)] p-1">
          <button type="button" aria-label="Heading" data-active={editor.isActive('heading')} className={TOOL_BTN} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 className="h-4 w-4" /></button>
          <button type="button" aria-label="Bold" data-active={editor.isActive('bold')} className={TOOL_BTN} onClick={() => editor.chain().focus().toggleBold().run()}><Bold className="h-4 w-4" /></button>
          <button type="button" aria-label="Italic" data-active={editor.isActive('italic')} className={TOOL_BTN} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic className="h-4 w-4" /></button>
          <button type="button" aria-label="Bulleted list" data-active={editor.isActive('bulletList')} className={TOOL_BTN} onClick={() => editor.chain().focus().toggleBulletList().run()}><List className="h-4 w-4" /></button>
          <button type="button" aria-label="Numbered list" data-active={editor.isActive('orderedList')} className={TOOL_BTN} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered className="h-4 w-4" /></button>
          <button type="button" aria-label="Checklist" data-active={editor.isActive('taskList')} className={TOOL_BTN} onClick={() => editor.chain().focus().toggleTaskList().run()}><ListChecks className="h-4 w-4" /></button>
          <button type="button" aria-label="Link" data-active={editor.isActive('link')} className={TOOL_BTN} onClick={setLink}><Link2 className="h-4 w-4" /></button>
        </div>
      )}
      <div className="rounded-[var(--radius-sm)] border border-[var(--border-flat)] bg-[var(--bg-input)] px-4 py-3 focus-within:ring-2 focus-within:ring-[var(--accent)]">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
