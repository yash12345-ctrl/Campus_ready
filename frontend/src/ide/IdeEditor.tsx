import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import Editor, { OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import { IdeDiagnostic, IdeLanguage } from './types';

export interface IdeEditorHandle {
  jumpToLine: (line: number, column?: number) => void;
}

interface IdeEditorProps {
  value: string;
  lang: IdeLanguage;
  theme: 'vs-dark' | 'light';
  diagnostics?: IdeDiagnostic[];
  onChange: (value: string) => void;
  onRun?: () => void;
  onSubmit?: () => void;
}

const MONACO_LANG: Record<IdeLanguage, string> = {
  c: 'c',
  cpp: 'cpp',
  java: 'java',
  python: 'python'
};

export const IdeEditor = forwardRef<IdeEditorHandle, IdeEditorProps>(
  ({ value, lang, theme, diagnostics = [], onChange, onRun, onSubmit }, ref) => {
    const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
    const monacoRef = useRef<typeof Monaco | null>(null);
    const onRunRef = useRef(onRun);
    const onSubmitRef = useRef(onSubmit);

    onRunRef.current = onRun;
    onSubmitRef.current = onSubmit;

    useImperativeHandle(ref, () => ({
      jumpToLine(line: number, column = 1) {
        const ed = editorRef.current;
        if (!ed) return;
        ed.revealLineInCenter(line);
        ed.setPosition({ lineNumber: line, column });
        ed.focus();
      }
    }));

    const handleMount: OnMount = (editor, monaco) => {
      editorRef.current = editor;
      monacoRef.current = monaco;

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
        onRunRef.current?.();
      });
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter, () => {
        onSubmitRef.current?.();
      });
    };

    useEffect(() => {
      const ed = editorRef.current;
      const monaco = monacoRef.current;
      if (!ed || !monaco) return;
      const model = ed.getModel();
      if (!model) return;

      const markers: Monaco.editor.IMarkerData[] = diagnostics.map((d) => ({
        startLineNumber: Math.max(1, d.line),
        startColumn: Math.max(1, d.column),
        endLineNumber: Math.max(1, d.line),
        endColumn: Math.max(1, d.column + 1),
        message: d.message,
        severity:
          d.severity === 'error'
            ? monaco.MarkerSeverity.Error
            : d.severity === 'warning'
              ? monaco.MarkerSeverity.Warning
              : monaco.MarkerSeverity.Info
      }));

      monaco.editor.setModelMarkers(model, 'compiler', markers);
    }, [diagnostics]);

    return (
      <Editor
        height="100%"
        language={MONACO_LANG[lang]}
        value={value}
        theme={theme}
        onChange={(val) => onChange(val ?? '')}
        onMount={handleMount}
        options={{
          fontSize: 13.5,
          fontFamily: "'JetBrains Mono', 'Fira Code', Menlo, Monaco, Consolas, monospace",
          fontLigatures: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 4,
          insertSpaces: true,
          wordWrap: 'on',
          lineNumbersMinChars: 3,
          padding: { top: 12, bottom: 12 },
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          renderLineHighlight: 'all'
        }}
      />
    );
  }
);

