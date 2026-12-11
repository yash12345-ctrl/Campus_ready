export type IdeLanguage = 'c' | 'cpp' | 'java' | 'python';

export interface IdeDiagnostic {
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface SampleCase {
  in: string;
  out: string;
}

export interface SubmitResultItem {
  sample?: boolean;
  input?: string;
  expected?: string;
  got?: string;
  verdict: string;
  pass: boolean;
}

export interface SubmitResult {
  success: boolean;
  passed: number;
  total: number;
  compile_output?: string;
  awarded?: number;
  results?: SubmitResultItem[];
}

export type TerminalStatus = 'idle' | 'compiling' | 'running' | 'exited' | 'disconnected';

