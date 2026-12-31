'use strict';
const prisma = require('../../db/prisma');
const { bust, bustPrefix } = require('../../db/cache');
const compiler = require('../compiler/compiler.service');
const studentService = require('../student/student.service');

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

const LANG_ALIASES = {
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  cxx: 'cpp',
  java: 'java',
  py: 'python',
  python: 'python',
  python3: 'python'
};

function normalizeLang(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return LANG_ALIASES[key] || 'c';
}

function normalizeLevel(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'hard' || s === '3') return 3;
  if (s === 'medium' || s === 'med' || s === '2') return 2;
  return 1;
}

function parseBool(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return ['yes', 'true', '1', 'y', 'on'].includes(s);
}

function stripFences(text) {
  const trimmed = String(text || '').trim();
  const m = trimmed.match(/^```[a-zA-Z0-9+#-]*\n([\s\S]*?)\n```$/);
  return m ? m[1] : trimmed;
}

/**
 * Splits a multi-question template on lines containing only `---` or `===`
 * while ignoring separators that appear inside fenced code blocks (```).
 */
function splitBlocks(templateText) {
  const lines = String(templateText || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let current = [];
  let inFence = false;

  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith('```')) {
      inFence = !inFence;
      current.push(line);
      continue;
    }
    if (!inFence && /^(?:---+|===+)$/.test(t)) {
      if (current.some((l) => l.trim())) blocks.push(current.join('\n'));
      current = [];
      continue;
    }
    current.push(line);
  }
  if (current.some((l) => l.trim())) blocks.push(current.join('\n'));
  return blocks;
}

const SECTION_HEADER_RE = /^(Type|Title|Topic|Level|Difficulty|Language|Lang|Compare|Compare-Mode|Test-Only|Test Only|Visibility|Interview|Question|Statement|Prompt|Code|Starter|Starter Code|Options|Answer|Hint|Explain|Explanation|Solution|Sample|Sample Test|Hidden|Hidden Test|Input|Expected|Output|File|Input-File|Input File|Output-File|Output File)\s*:\s*(.*)$/i;

/**
 * Parses one question block into a normalized question draft + validation errors/warnings.
 */
function parseQuestionBlock(blockText, index) {
  const lines = blockText.split('\n');
  const q = {
    index: index + 1,
    type: '',
    title: '',
    topic: 'custom',
    level: 1,
    lang: 'c',
    compare_mode: 'exact',
    test_only: false,
    interview: false,
    question: '',
    code: '',
    options: [],
    answer: null,
    hint: '',
    explain: '',
    solution: '',
    samples: [],
    tests: [],
    files: { input_files: [], output_file: null },
    errors: [],
    warnings: []
  };

  let inFence = false;
  let activeField = null; // 'question' | 'code' | 'hint' | 'explain' | 'solution' | 'options' | 'file' | 'test_in' | 'test_out'
  let activeFile = null;  // { name, lines: [], scope: 'question' | 'test' }
  let activeTest = null;  // { kind: 'sample' | 'hidden', inLines: [], outLines: [], files: { input_files: [], output_file: null } }

  const flushFile = () => {
    if (!activeFile) return;
    const content = stripFences(activeFile.lines.join('\n'));
    const entry = { name: activeFile.name, content };
    if (activeFile.scope === 'test' && activeTest) {
      activeTest.files.input_files.push(entry);
    } else {
      q.files.input_files.push(entry);
    }
    activeFile = null;
  };

  const flushTest = () => {
    flushFile();
    if (!activeTest) return;
    const testObj = {
      in: activeTest.inLines.join('\n').replace(/^\n+|\n+$/g, ''),
      out: activeTest.outLines.join('\n').replace(/^\n+|\n+$/g, '')
    };
    if (activeTest.files.input_files.length || activeTest.files.output_file) {
      testObj.files = activeTest.files;
    }
    if (testObj.in !== '' || testObj.out !== '' || testObj.files) {
      if (activeTest.kind === 'hidden') q.tests.push(testObj);
      else q.samples.push(testObj);
    }
    activeTest = null;
  };

  const buffers = {
    question: [],
    code: [],
    hint: [],
    explain: [],
    solution: []
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      if (activeField === 'file' && activeFile) activeFile.lines.push(rawLine);
      else if (activeField && buffers[activeField]) buffers[activeField].push(rawLine);
      else if (activeField === 'test_in' && activeTest) activeTest.inLines.push(rawLine);
      else if (activeField === 'test_out' && activeTest) activeTest.outLines.push(rawLine);
      continue;
    }

    if (!inFence) {
      // Option line: A) ..., *B) ..., [x] C. ...
      const optMatch = trimmed.match(/^(\*|\[x\]\s*)?([A-Fa-f])[).]\s+(.+)$/);
      if (optMatch && (activeField === 'options' || activeField === 'question' || activeField === null || q.type === 'mcq')) {
        flushTest();
        activeField = 'options';
        const optIdx = q.options.length;
        q.options.push(optMatch[3].trim());
        if (optMatch[1]) q.answer = optIdx;
        continue;
      }

      const headerMatch = rawLine.match(SECTION_HEADER_RE);
      if (headerMatch) {
        const key = headerMatch[1].toLowerCase().replace(/\s+/g, '-');
        const val = headerMatch[2].trim();

        if (key === 'input') {
          flushFile();
          if (!activeTest) activeTest = { kind: 'sample', inLines: [], outLines: [], files: { input_files: [], output_file: null } };
          activeField = 'test_in';
          if (val) activeTest.inLines.push(val);
          continue;
        }
        if (key === 'output' || key === 'expected') {
          flushFile();
          if (!activeTest) activeTest = { kind: 'sample', inLines: [], outLines: [], files: { input_files: [], output_file: null } };
          activeField = 'test_out';
          if (val) activeTest.outLines.push(val);
          continue;
        }
        if (key === 'file' || key === 'input-file') {
          flushFile();
          const fname = val.replace(/^["']|["']$/g, '').trim();
          if (!fname) {
            q.errors.push('File directive requires a filename (e.g. File: data.txt).');
          } else {
            activeFile = { name: fname, lines: [], scope: activeTest ? 'test' : 'question' };
            activeField = 'file';
          }
          continue;
        }
        if (key === 'output-file') {
          flushFile();
          const fname = val.replace(/^["']|["']$/g, '').trim();
          if (activeTest) activeTest.files.output_file = fname || null;
          else q.files.output_file = fname || null;
          activeField = null;
          continue;
        }

        // Non-test section header finishes any open test or file block
        flushTest();
        activeField = null;

        if (key === 'type') {
          const t = val.toLowerCase();
          q.type = ['code', 'program', 'coding'].includes(t) ? 'code' : t === 'mcq' ? 'mcq' : t;
        } else if (key === 'title') {
          q.title = val;
        } else if (key === 'topic') {
          q.topic = val.toLowerCase().replace(/[^a-z0-9_-]+/g, '-') || 'custom';
        } else if (key === 'level' || key === 'difficulty') {
          q.level = normalizeLevel(val);
        } else if (key === 'language' || key === 'lang') {
          if (!LANG_ALIASES[val.toLowerCase()]) {
            q.warnings.push(`Unknown language "${val}", defaulting to C.`);
          }
          q.lang = normalizeLang(val);
        } else if (key === 'compare' || key === 'compare-mode') {
          const cm = val.toLowerCase();
          q.compare_mode = cm === 'lenient' ? 'lenient' : 'exact';
          if (cm && cm !== 'exact' && cm !== 'lenient') {
            q.warnings.push(`Unknown Compare mode "${val}", using "exact".`);
          }
        } else if (key === 'test-only') {
          q.test_only = parseBool(val);
        } else if (key === 'visibility') {
          q.test_only = /test/i.test(val);
        } else if (key === 'interview') {
          q.interview = parseBool(val);
        } else if (key === 'question' || key === 'statement' || key === 'prompt') {
          activeField = 'question';
          if (val) buffers.question.push(val);
        } else if (key === 'code' || key === 'starter' || key === 'starter-code') {
          activeField = 'code';
          if (val) buffers.code.push(val);
        } else if (key === 'options') {
          activeField = 'options';
        } else if (key === 'answer') {
          if (/^[A-Fa-f]$/.test(val)) {
            q.answer = val.toUpperCase().charCodeAt(0) - 65;
          } else if (/^\d+$/.test(val)) {
            q.answer = Number(val);
          } else {
            q.warnings.push(`Could not parse Answer "${val}". Use A, B, C, or D.`);
          }
        } else if (key === 'hint') {
          activeField = 'hint';
          if (val) buffers.hint.push(val);
        } else if (key === 'explain' || key === 'explanation') {
          activeField = 'explain';
          if (val) buffers.explain.push(val);
        } else if (key === 'solution') {
          activeField = 'solution';
          if (val) buffers.solution.push(val);
        } else if (key === 'sample' || key === 'sample-test') {
          activeTest = { kind: 'sample', inLines: [], outLines: [], files: { input_files: [], output_file: null } };
          activeField = null;
        } else if (key === 'hidden' || key === 'hidden-test') {
          activeTest = { kind: 'hidden', inLines: [], outLines: [], files: { input_files: [], output_file: null } };
          activeField = null;
        }
        continue;
      }
    }

    // Continuation line for active section
    if (activeField === 'file' && activeFile) {
      activeFile.lines.push(rawLine);
    } else if (activeField === 'test_in' && activeTest) {
      activeTest.inLines.push(rawLine);
    } else if (activeField === 'test_out' && activeTest) {
      activeTest.outLines.push(rawLine);
    } else if (activeField === 'options' && trimmed.startsWith('- ')) {
      const text = trimmed.slice(2).trim();
      const starred = text.startsWith('*');
      q.options.push(starred ? text.slice(1).trim() : text);
      if (starred) q.answer = q.options.length - 1;
    } else if (activeField && buffers[activeField]) {
      buffers[activeField].push(rawLine);
    }
  }

  flushTest();

  q.question = buffers.question.join('\n').trim();
  q.code = stripFences(buffers.code.join('\n'));
  q.hint = buffers.hint.join('\n').trim();
  q.explain = buffers.explain.join('\n').trim();
  q.solution = stripFences(buffers.solution.join('\n'));

  // Infer type if omitted
  if (!q.type) {
    if (q.options.length >= 2) q.type = 'mcq';
    else if (q.samples.length || q.tests.length || q.solution || q.files.input_files.length || q.files.output_file) q.type = 'code';
    else q.type = 'mcq';
  }

  // Clean empty files object
  if (!q.files.input_files.length && !q.files.output_file) {
    q.files = null;
  }

  // Validate
  if (!q.title) q.errors.push('Missing required "Title:".');
  if (!q.question) q.errors.push('Missing required "Question:" / "Statement:".');
  if (q.type !== 'mcq' && q.type !== 'code') {
    q.errors.push(`Unsupported Type "${q.type}". Use "mcq" or "code".`);
  }
  if (q.type === 'mcq') {
    if (q.options.length < 2) q.errors.push('MCQ needs at least 2 options (A), B), ...).');
    if (q.answer === null || q.answer < 0 || q.answer >= q.options.length) {
      q.errors.push('MCQ needs a valid "Answer: A/B/C/D" (or mark the correct option with *).');
    }
  } else if (q.type === 'code') {
    if (!q.samples.length && !q.tests.length) {
      q.errors.push('Coding question needs at least one Sample: or Hidden: test case.');
    }
    if (!q.solution) {
      q.warnings.push('No "Solution:" provided — dry-run cannot auto-verify test cases.');
    }
  }

  return q;
}

function parseTemplate(templateText) {
  const blocks = splitBlocks(templateText);
  if (!blocks.length) {
    return { questions: [], errors: ['Template is empty. Paste at least one question block.'] };
  }
  const questions = blocks.map((b, idx) => parseQuestionBlock(b, idx));
  return { questions, errors: [] };
}

/**
 * Dry-run check or real import of parsed template questions.
 */
async function importTemplate(userId, facInfo, { template, class_id = null, dry_run = true, run_tests = true } = {}) {
  const hasClassId = class_id !== undefined && class_id !== null && class_id !== '';
  let resolvedClassId = null;
  if (hasClassId) {
    const cid = Number(class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid section id.');
    if (!facInfo.admin && !facInfo.classes?.includes(cid)) throw httpErr(403, 'You do not have access to this section.');
    resolvedClassId = cid;
  } else if (!facInfo.admin) {
    throw httpErr(403, 'Co-faculty must select one of their assigned sections to import questions.');
  }

  const parsed = parseTemplate(template);
  if (parsed.errors.length) {
    throw httpErr(400, parsed.errors[0]);
  }

  // Validate topics against existing topics (warn if unknown)
  const existingTopics = new Set((await studentService.getAllTopics()).map((t) => t.id));
  const items = [];

  for (const q of parsed.questions) {
    if (q.topic && q.topic !== 'custom' && !existingTopics.has(q.topic)) {
      q.warnings.push(`Topic "${q.topic}" is not in the standard topic list (will still be saved).`);
    }

    let dryRunCheck = null;
    if (run_tests && q.type === 'code' && q.solution && q.errors.length === 0) {
      const allTests = [...q.samples, ...q.tests];
      try {
        const run = await compiler.runTests(q.solution, allTests, q.lang, {
          compareMode: q.compare_mode,
          files: q.files
        });
        const passed = run.results.filter((r) => r.pass).length;
        dryRunCheck = {
          ran: true,
          ok: !run.compile_output && passed === allTests.length,
          passed,
          total: allTests.length,
          compile_output: run.compile_output || '',
          backend: run.backend,
          results: run.results.map((r, i) => ({
            kind: i < q.samples.length ? 'sample' : 'hidden',
            pass: r.pass,
            verdict: r.verdict,
            expected: allTests[i].out,
            got: r.got
          }))
        };
        if (!dryRunCheck.ok) {
          q.warnings.push(
            run.compile_output
              ? `Reference solution failed to compile (${q.lang.toUpperCase()}).`
              : `Reference solution passed ${passed}/${allTests.length} test(s).`
          );
        }
      } catch (e) {
        dryRunCheck = { ran: false, ok: false, error: e?.message || 'Compiler unavailable' };
        q.warnings.push(`Dry-run compiler check skipped: ${dryRunCheck.error}`);
      }
    }

    items.push({ ...q, dryRunCheck });
  }

  const errorCount = items.filter((i) => i.errors.length > 0).length;
  const validCount = items.length - errorCount;

  if (dry_run) {
    return {
      dry_run: true,
      total: items.length,
      valid_count: validCount,
      error_count: errorCount,
      ready_to_import: validCount > 0 && errorCount === 0,
      items
    };
  }

  if (errorCount > 0) {
    throw httpErr(400, `Fix ${errorCount} invalid question(s) before importing. Run Dry-Run Check to inspect errors.`);
  }

  const created = [];
  for (const q of items) {
    const slug = 'q-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const row = {
      slug,
      title: q.title.slice(0, 160),
      type: q.type,
      question: q.question.slice(0, 5000),
      code: q.code.slice(0, 10000),
      hint: q.hint.slice(0, 2000),
      explain: q.explain.slice(0, 2000),
      topic: q.topic.slice(0, 40),
      level: q.level,
      interview: q.interview,
      test_only: q.test_only,
      compare_mode: q.compare_mode,
      files: q.files,
      active: true,
      class_id: resolvedClassId,
      created_by: userId
    };
    if (q.type === 'mcq') {
      row.options = q.options;
      row.answer = String(q.answer);
    } else {
      row.samples = q.samples;
      row.tests = q.tests;
      row.solution = q.solution.slice(0, 20000);
      row.lang = q.lang;
    }
    const saved = await prisma.question.create({ data: row });
    created.push({
      id: saved.slug,
      db_id: Number(saved.id),
      title: saved.title,
      type: saved.type,
      topic: saved.topic,
      level: saved.level,
      lang: saved.lang,
      test_only: saved.test_only,
      compare_mode: saved.compare_mode,
      has_files: Boolean(saved.files)
    });
  }

  bust('topics', 'tracks');
  bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');

  return {
    dry_run: false,
    created_count: created.length,
    created
  };
}

/**
 * Full question preview for Faculty Question Bank.
 */
async function getQuestionDetail(idOrSlug, facInfo) {
  const raw = String(idOrSlug || '').trim();
  if (!raw) throw httpErr(400, 'Question id required.');
  const where = /^\d+$/.test(raw) ? { OR: [{ id: BigInt(raw) }, { slug: raw }] } : { slug: raw };
  const q = await prisma.question.findFirst({ where: { ...where, active: true } });
  if (!q) throw httpErr(404, 'Question not found.');
  if (!facInfo.admin && q.class_id !== null && !facInfo.classes?.includes(Number(q.class_id))) {
    throw httpErr(403, 'You do not have access to this question.');
  }

  let classInfo = null;
  if (q.class_id) {
    classInfo = await prisma.class.findUnique({ where: { id: q.class_id }, select: { id: true, code: true, name: true } });
  }

  return {
    id: q.slug || String(q.id),
    db_id: Number(q.id),
    slug: q.slug,
    title: q.title,
    type: q.type,
    topic: q.topic,
    level: q.level,
    interview: q.interview,
    test_only: q.test_only,
    compare_mode: q.compare_mode || 'exact',
    files: q.files || null,
    fn_spec: q.fn_spec || null,
    question: q.question,
    code: q.code || '',
    options: Array.isArray(q.options) ? q.options : [],
    answer: q.answer !== null && q.answer !== undefined ? Number(q.answer) : null,
    hint: q.hint || '',
    explain: q.explain || '',
    samples: Array.isArray(q.samples) ? q.samples : [],
    tests: Array.isArray(q.tests) ? q.tests : [],
    solution: q.solution || '',
    lang: q.lang || 'c',
    class_id: q.class_id,
    class_code: classInfo?.code || null,
    is_library: q.class_id === null,
    created_at: q.created_at
  };
}

/**
 * Copy a question from the shared library (or another accessible question) into a faculty section.
 */
async function copyQuestionFromLibrary(idOrSlug, userId, facInfo, overrides = {}) {
  const source = await getQuestionDetail(idOrSlug, facInfo);

  const hasClassId = overrides.class_id !== undefined && overrides.class_id !== null && overrides.class_id !== '';
  let targetClassId = null;
  if (hasClassId) {
    const cid = Number(overrides.class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid target section id.');
    if (!facInfo.admin && !facInfo.classes?.includes(cid)) throw httpErr(403, 'You do not have access to the target section.');
    targetClassId = cid;
  } else if (!facInfo.admin) {
    if (!facInfo.classes?.length) throw httpErr(403, 'No assigned section found to copy this question into.');
    targetClassId = facInfo.classes[0];
  }

  const slug = 'q-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  const title = String(overrides.title || `${source.title} (Copy)`).trim().slice(0, 160);
  const row = {
    slug,
    title,
    type: source.type,
    question: overrides.question !== undefined ? String(overrides.question).slice(0, 5000) : source.question,
    code: overrides.code !== undefined ? String(overrides.code).slice(0, 10000) : source.code,
    hint: overrides.hint !== undefined ? String(overrides.hint).slice(0, 2000) : source.hint,
    explain: overrides.explain !== undefined ? String(overrides.explain).slice(0, 2000) : source.explain,
    topic: overrides.topic ? String(overrides.topic).slice(0, 40) : source.topic,
    level: overrides.level !== undefined ? Math.min(3, Math.max(1, Number(overrides.level) || 1)) : source.level,
    interview: overrides.interview !== undefined ? Boolean(overrides.interview) : source.interview,
    test_only: overrides.test_only !== undefined ? Boolean(overrides.test_only) : source.test_only,
    compare_mode: overrides.compare_mode === 'lenient' ? 'lenient' : overrides.compare_mode === 'exact' ? 'exact' : source.compare_mode,
    files: overrides.files !== undefined ? overrides.files : source.files,
    fn_spec: overrides.fn_spec !== undefined ? overrides.fn_spec : source.fn_spec,
    active: true,
    class_id: targetClassId,
    created_by: userId
  };

  if (source.type === 'mcq') {
    row.options = Array.isArray(overrides.options) ? overrides.options : source.options;
    row.answer = overrides.answer !== undefined ? String(overrides.answer) : String(source.answer ?? 0);
  } else {
    row.samples = Array.isArray(overrides.samples) ? overrides.samples : source.samples;
    row.tests = Array.isArray(overrides.tests) ? overrides.tests : source.tests;
    row.solution = overrides.solution !== undefined ? String(overrides.solution).slice(0, 20000) : source.solution;
    row.lang = overrides.lang ? normalizeLang(overrides.lang) : source.lang;
  }

  const saved = await prisma.question.create({ data: row });
  bust('topics', 'tracks');
  bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');

  return getQuestionDetail(saved.slug, facInfo);
}

const SAMPLE_TEMPLATE = `Type: mcq
Title: Pointer Arithmetic Output
Topic: pointers
Level: medium
Test only: yes
Question: What does the following C snippet print?
Code:
\`\`\`c
int arr[] = {10, 20, 30, 40};
int *p = arr + 1;
printf("%d", *(p + 2));
\`\`\`
Options:
A) 20
B) 30
*C) 40
D) Undefined behavior
Hint: arr + 1 points to index 1 (value 20).
Explain: p points to arr[1], so p + 2 points to arr[3], which holds 40.

---

Type: code
Title: Sum of Even Numbers (Lenient Compare)
Topic: loops
Level: easy
Language: python
Compare: lenient
Question: Read an integer N followed by N integers and print the sum of even numbers. Prompts and extra spaces are ignored.
Sample:
Input:
5
1 2 3 4 5
Output:
6
Hidden:
Input:
4
10 15 20 25
Output:
30
Solution:
\`\`\`python
n = int(input())
nums = list(map(int, input().split()))
print("Sum is:", sum(x for x in nums[:n] if x % 2 == 0))
\`\`\`
Explain: Filter even numbers using x % 2 == 0 and sum them. Because Compare is lenient, the prompt "Sum is:" is ignored.

---

Type: code
Title: Count Lines in Data File (File Handling)
Topic: files
Level: medium
Language: python
Compare: exact
Output-File: summary.txt
Question: Read all non-empty lines from "notes.txt" and write the line count to "summary.txt".
File: notes.txt
Alpha
Beta
Gamma
Sample:
Input:
Output:
3
Hidden:
File: notes.txt
One
Two
Three
Four
Five
Input:
Output:
5
Solution:
\`\`\`python
with open("notes.txt") as f:
    lines = [l for l in f if l.strip()]
with open("summary.txt", "w") as out:
    out.write(str(len(lines)))
\`\`\`
Explain: Open notes.txt for reading, filter non-empty lines, and write the total count into summary.txt.`;

module.exports = {
  parseTemplate,
  importTemplate,
  getQuestionDetail,
  copyQuestionFromLibrary,
  SAMPLE_TEMPLATE
};
