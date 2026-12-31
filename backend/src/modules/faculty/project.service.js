'use strict';
const crypto = require('crypto');
const prisma = require('../../db/prisma');
const { decryptField } = require('../../utils/crypto');
const { buildSimplePdf, buildExcelXml, buildZipBuffer } = require('../../utils/pdfExport');

const httpErr = (status, msg) => Object.assign(new Error(msg), { status });

function hasClassAccess(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  return Array.isArray(fac.classes) && fac.classes.includes(Number(classId));
}

// =========================================================================
// BUILT-IN SUBJECT TEMPLATES (with Rubrics, Standard Viva & Hard Reopen Pool)
// =========================================================================
const SUBJECT_TEMPLATES = [
  {
    key: 'dsa',
    subject: 'Data Structures & Algorithms',
    title: 'DSA Mini-Project & Viva',
    description: 'Design and implement an algorithmic system (e.g. route planner, autocomplete engine, or scheduler) with documented time/space complexity.',
    rubric: [
      { id: 'design', label: 'Data Structure Design', max_marks: 10 },
      { id: 'impl', label: 'Implementation & Correctness', max_marks: 20 },
      { id: 'perf', label: 'Complexity & Edge Cases', max_marks: 10 },
      { id: 'demo', label: 'Demo & Documentation', max_marks: 10 }
    ],
    standard_viva: [
      { id: 'dsa-s1', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which data structure gives O(log n) worst-case search, insert, and delete?', options: ['Hash Table', 'Balanced BST (AVL/RB)', 'Singly Linked List', 'Unsorted Array'], answer: 1 },
      { id: 'dsa-s2', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which traversal of a Binary Search Tree yields keys in sorted ascending order?', options: ['Preorder', 'Postorder', 'Inorder', 'Level-order'], answer: 2 },
      { id: 'dsa-s3', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Dijkstra’s shortest-path algorithm with a binary heap runs in:', options: ['O(V^2)', 'O((V + E) log V)', 'O(VE)', 'O(V log E + V^2)'], answer: 1 },
      { id: 'dsa-s4', type: 'short', difficulty: 'standard', marks: 5, question: 'Explain why you chose your primary data structure in this project and state its average lookup complexity.', model_answer: 'Compare lookup/insert trade-offs and justify Big-O time & space complexity.' }
    ],
    hard_viva: [
      { id: 'dsa-h1', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] Why does Dijkstra fail on graphs containing negative-weight edges?', options: ['Priority queue overflows', 'Greedy settled-vertex invariant breaks when a later negative path reduces distance', 'BFS cannot handle weights', 'Heap sort becomes O(n^2)'], answer: 1 },
      { id: 'dsa-h2', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] What is the amortized time complexity of Union-Find with path compression and union by rank?', options: ['O(log n)', 'O(log* n)', 'O(alpha(n)) inverse Ackermann', 'O(1) strict worst-case'], answer: 2 },
      { id: 'dsa-h3', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] Describe a concrete adversarial input that degrades your project’s worst-case performance, and how you would harden it.', model_answer: 'Identify worst-case collision/skew/degeneracy and propose balancing, randomization, or caching.' },
      { id: 'dsa-h4', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] If your dataset grew 1000x and no longer fit in RAM, what external-memory structure would replace your current design?', model_answer: 'B+ Tree / LSM Tree / External merge sort minimizing disk I/O.' }
    ]
  },
  {
    key: 'dbms',
    subject: 'Database Management Systems',
    title: 'DBMS Schema & Application Project',
    description: 'Build a normalized relational database application (3NF/BCNF) with indexing, transactions, and analytical SQL queries.',
    rubric: [
      { id: 'er', label: 'ER Model & Normalization', max_marks: 15 },
      { id: 'sql', label: 'SQL Queries & Transactions', max_marks: 15 },
      { id: 'app', label: 'Application Integration', max_marks: 10 },
      { id: 'viva', label: 'Viva & Defense', max_marks: 10 }
    ],
    standard_viva: [
      { id: 'db-s1', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which normal form eliminates transitive dependencies of non-key attributes?', options: ['1NF', '2NF', '3NF', '4NF'], answer: 2 },
      { id: 'db-s2', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which ACID property guarantees that committed changes survive a power failure?', options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'], answer: 3 },
      { id: 'db-s3', type: 'mcq', difficulty: 'standard', marks: 5, question: 'What is the primary data structure used by PostgreSQL default indexes?', options: ['B-Tree', 'Red-Black Tree', 'Trie', 'Skip List'], answer: 0 },
      { id: 'db-s4', type: 'short', difficulty: 'standard', marks: 5, question: 'Identify one composite index in your project schema and explain which query benefits from it.', model_answer: 'State column order, selectivity, and avoiding full table scans.' }
    ],
    hard_viva: [
      { id: 'db-h1', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] Which anomaly can still occur under REPEATABLE READ in standard SQL (ANSI) but is prevented by SERIALIZABLE?', options: ['Dirty Read', 'Non-Repeatable Read', 'Phantom Read / Write Skew', 'Lost Commit'], answer: 2 },
      { id: 'db-h2', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] Why can adding too many indexes hurt write-heavy OLTP tables?', options: ['SELECT slows down', 'Every INSERT/UPDATE/DELETE must maintain each index B-tree and WAL', 'Primary keys stop working', 'Foreign keys break'], answer: 1 },
      { id: 'db-h3', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] Walk through a deadlock scenario possible in your project’s transactions and how you prevent or recover from it.', model_answer: 'Consistent lock ordering, short transactions, deadlock detection & retry.' },
      { id: 'db-h4', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] Explain MVCC in PostgreSQL and how readers avoid blocking writers during concurrent load.', model_answer: 'Row tuple versioning (xmin/xmax), snapshot isolation, vacuuming dead tuples.' }
    ]
  },
  {
    key: 'aiml',
    subject: 'AI & Machine Learning',
    title: 'Applied Machine Learning Project',
    description: 'End-to-end ML pipeline: dataset cleaning, feature engineering, baseline vs tuned models, evaluation metrics, and error analysis.',
    rubric: [
      { id: 'data', label: 'Data Prep & Feature Engineering', max_marks: 10 },
      { id: 'model', label: 'Model Architecture & Training', max_marks: 20 },
      { id: 'eval', label: 'Evaluation & Error Analysis', max_marks: 10 },
      { id: 'report', label: 'Presentation & Reproducibility', max_marks: 10 }
    ],
    standard_viva: [
      { id: 'ai-s1', type: 'mcq', difficulty: 'standard', marks: 5, question: 'For a heavily imbalanced binary classification dataset (1% positive), which metric is most informative?', options: ['Raw Accuracy', 'Precision-Recall / F1-Score', 'Mean Squared Error', 'R-Squared'], answer: 1 },
      { id: 'ai-s2', type: 'mcq', difficulty: 'standard', marks: 5, question: 'What is the primary purpose of k-fold cross-validation?', options: ['Increase training dataset size', 'Obtain a reliable generalization estimate across splits', 'Reduce feature count', 'Eliminate label noise'], answer: 1 },
      { id: 'ai-s3', type: 'mcq', difficulty: 'standard', marks: 5, question: 'L2 regularization (Ridge) penalizes weights proportional to:', options: ['Sum of absolute weights', 'Sum of squared weights', 'Number of non-zero weights', 'Maximum weight'], answer: 1 },
      { id: 'ai-s4', type: 'short', difficulty: 'standard', marks: 5, question: 'Describe how you prevented data leakage between train and test splits in your project.', model_answer: 'Fit scalers/encoders/imputers strictly on training fold only.' }
    ],
    hard_viva: [
      { id: 'ai-h1', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] If training loss decreases steadily while validation loss starts rising sharply, your model is experiencing:', options: ['Underfitting (high bias)', 'Overfitting (high variance)', 'Vanishing gradients', 'Covariate balance'], answer: 1 },
      { id: 'ai-h2', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] Why does Batch Normalization behave differently at inference time compared to training?', options: ['Inference uses running population mean/variance instead of mini-batch statistics', 'Inference drops 50% of neurons', 'Weights are frozen in FP16', 'Gradients are doubled'], answer: 0 },
      { id: 'ai-h3', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] Analyze the single biggest failure mode in your confusion matrix or residual errors and propose a concrete fix.', model_answer: 'Cite specific misclassified slice, root cause, and targeted data/loss change.' },
      { id: 'ai-h4', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] How would you detect and handle concept drift after deploying your model in production?', model_answer: 'Monitor feature distribution shift (PSI/KS) & rolling accuracy, scheduled retraining.' }
    ]
  },
  {
    key: 'os',
    subject: 'Operating Systems',
    title: 'OS Systems Programming Project',
    description: 'Build a custom shell, thread-pool scheduler, memory allocator, or mini filesystem in C/C++ with concurrency tests.',
    rubric: [
      { id: 'arch', label: 'System Architecture', max_marks: 15 },
      { id: 'conc', label: 'Concurrency & Memory Safety', max_marks: 15 },
      { id: 'bench', label: 'Testing & Benchmarks', max_marks: 10 },
      { id: 'viva', label: 'Viva Defense', max_marks: 10 }
    ],
    standard_viva: [
      { id: 'os-s1', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which four Coffman conditions are required simultaneously for a deadlock?', options: ['Mutual exclusion, Hold & Wait, No Preemption, Circular Wait', 'Starvation, Paging, Thrashing, Swapping', 'Mutex, Semaphore, Pipe, Signal', 'Fork, Exec, Wait, Exit'], answer: 0 },
      { id: 'os-s2', type: 'mcq', difficulty: 'standard', marks: 5, question: 'What is the main difference between a process and a thread?', options: ['Threads have separate virtual address spaces', 'Threads share address space & heap while having separate stacks/registers', 'Processes cannot use IPC', 'Threads cannot run on multiple cores'], answer: 1 },
      { id: 'os-s3', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which system call creates a child process on POSIX/Linux?', options: ['spawn()', 'fork()', 'thread_new()', 'alloc()'], answer: 1 },
      { id: 'os-s4', type: 'short', difficulty: 'standard', marks: 5, question: 'Explain how your project synchronizes shared state across threads or processes.', model_answer: 'Mutexes, condition variables, atomics, or IPC pipes.' }
    ],
    hard_viva: [
      { id: 'os-h1', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] Why must a condition variable wait always be placed inside a `while` loop rather than an `if` statement?', options: ['Syntax requirement in C', 'Spurious wakeups and stolen wakeups by other threads', 'Faster context switching', 'Prevents stack overflow'], answer: 1 },
      { id: 'os-h2', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] What causes thrashing in a virtual memory system?', options: ['Too much RAM', 'Working sets exceed physical frames, causing constant page faults', 'SSD fragmentation', 'Too few processes'], answer: 1 },
      { id: 'os-h3', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] Explain priority inversion and how priority inheritance resolves it in real-time schedulers.', model_answer: 'Low-priority lock holder preempted by medium-priority task; temporarily boost holder priority.' },
      { id: 'os-h4', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] How does Copy-on-Write make fork() fast even for a 4 GB parent process?', model_answer: 'Share read-only page table mappings; duplicate individual pages only on write page-fault.' }
    ]
  },
  {
    key: 'web',
    subject: 'Full-Stack Web Engineering',
    title: 'Full-Stack Web Application Project',
    description: 'Build an authenticated full-stack web application with REST APIs, database persistence, responsive UI, and security checks.',
    rubric: [
      { id: 'ui', label: 'UI/UX & Responsiveness', max_marks: 10 },
      { id: 'api', label: 'Backend API & Database', max_marks: 20 },
      { id: 'sec', label: 'Auth & Security Hygiene', max_marks: 10 },
      { id: 'deploy', label: 'Demo & Code Quality', max_marks: 10 }
    ],
    standard_viva: [
      { id: 'web-s1', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which HTTP status code properly indicates unauthorized/missing authentication?', options: ['200', '401', '404', '500'], answer: 1 },
      { id: 'web-s2', type: 'mcq', difficulty: 'standard', marks: 5, question: 'How do parameterized SQL queries prevent SQL Injection?', options: ['They encrypt the network', 'They separate SQL structure from user data values', 'They disable SELECT queries', 'They strip all numbers'], answer: 1 },
      { id: 'web-s3', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which HTTP method is idempotent and typically used to replace a resource?', options: ['POST', 'PUT', 'PATCH', 'CONNECT'], answer: 1 },
      { id: 'web-s4', type: 'short', difficulty: 'standard', marks: 5, question: 'Walk through the authentication flow in your web app from login to a protected API call.', model_answer: 'Credential hash verify, JWT/session cookie issue, middleware verification.' }
    ],
    hard_viva: [
      { id: 'web-h1', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] Why is storing passwords with bcrypt/scrypt/argon2 essential over plain SHA-256?', options: ['SHA-256 is too slow', 'Adaptive salted KDFs resist GPU brute-force & rainbow tables', 'SHA-256 cannot hash strings', 'Bcrypt allows decryption'], answer: 1 },
      { id: 'web-h2', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] What does SameSite=Lax + HttpOnly on a session cookie protect against?', options: ['SQL injection', 'XSS cookie theft (HttpOnly) and cross-site CSRF (SameSite)', 'DDoS attacks', 'DNS spoofing'], answer: 1 },
      { id: 'web-h3', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] Identify one N+1 query or race condition risk in your backend and explain how to eliminate it.', model_answer: 'Use JOIN/eager loading/batching or transactional atomic updates.' },
      { id: 'web-h4', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] How would you scale your application horizontally behind a load balancer without breaking user sessions?', model_answer: 'Stateless JWT or shared Redis session store + pooled DB connections.' }
    ]
  },
  {
    key: 'cn',
    subject: 'Computer Networks',
    title: 'Computer Networks Protocol Project',
    description: 'Implement a networked client-server tool (chat server, reliable UDP transfer, HTTP proxy, or packet analyzer) with socket tests.',
    rubric: [
      { id: 'proto', label: 'Protocol Design', max_marks: 15 },
      { id: 'sock', label: 'Socket Implementation', max_marks: 15 },
      { id: 'rel', label: 'Error & Concurrency Handling', max_marks: 10 },
      { id: 'viva', label: 'Viva & Wireshark Demo', max_marks: 10 }
    ],
    standard_viva: [
      { id: 'cn-s1', type: 'mcq', difficulty: 'standard', marks: 5, question: 'How many packets compose the standard TCP connection establishment handshake?', options: ['2 (SYN, ACK)', '3 (SYN, SYN-ACK, ACK)', '4 (FIN handshake)', '1'], answer: 1 },
      { id: 'cn-s2', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Which layer of the OSI model handles logical IP addressing and routing?', options: ['Data Link (L2)', 'Network (L3)', 'Transport (L4)', 'Application (L7)'], answer: 1 },
      { id: 'cn-s3', type: 'mcq', difficulty: 'standard', marks: 5, question: 'Unlike TCP, UDP is:', options: ['Connection-oriented and reliable', 'Connectionless with minimal header overhead', 'Encrypted by default', 'Limited to LAN only'], answer: 1 },
      { id: 'cn-s4', type: 'short', difficulty: 'standard', marks: 5, question: 'Explain how your project handles multiple simultaneous client connections.', model_answer: 'Multithreading, select/poll/epoll event loop, or async I/O.' }
    ],
    hard_viva: [
      { id: 'cn-h1', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] During TCP congestion control, what triggers transitioning from Slow Start to Congestion Avoidance?', options: ['First ACK received', 'cwnd reaches ssthresh', 'FIN packet arrives', 'Window size is 0'], answer: 1 },
      { id: 'cn-h2', type: 'mcq', difficulty: 'hard', marks: 5, question: '[Hard] Why does TCP require message framing at the application layer?', options: ['TCP is a byte-stream protocol with no preserved message boundaries', 'TCP drops packets silently', 'Sockets only send 1 byte at a time', 'IPv4 forbids newlines'], answer: 0 },
      { id: 'cn-h3', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] Explain the purpose of TIME_WAIT in TCP teardown and why SO_REUSEADDR matters for servers.', model_answer: 'Absorb delayed duplicate packets & let final ACK be retransmitted; SO_REUSEADDR allows rapid restart.' },
      { id: 'cn-h4', type: 'short', difficulty: 'hard', marks: 5, question: '[Hard] How does TLS 1.3 achieve forward secrecy and reduce handshake round trips compared to TLS 1.2?', model_answer: 'Ephemeral Diffie-Hellman (ECDHE) key share sent in ClientHello -> 1-RTT handshake.' }
    ]
  }
];

function getTemplates() {
  return SUBJECT_TEMPLATES.map((t) => ({
    key: t.key,
    subject: t.subject,
    title: t.title,
    description: t.description,
    rubric: t.rubric,
    max_marks: t.rubric.reduce((s, r) => s + r.max_marks, 0),
    standard_viva_count: t.standard_viva.length,
    hard_viva_count: t.hard_viva.length
  }));
}

function findTemplate(key) {
  return SUBJECT_TEMPLATES.find((t) => t.key === key) || null;
}

function normalizeRubric(raw = []) {
  if (!Array.isArray(raw) || !raw.length) {
    return [
      { id: 'design', label: 'Design & Planning', max_marks: 10 },
      { id: 'impl', label: 'Implementation', max_marks: 20 },
      { id: 'demo', label: 'Demo & Documentation', max_marks: 10 },
      { id: 'viva', label: 'Viva', max_marks: 10 }
    ];
  }
  return raw
    .map((r, idx) => {
      const label = String(r?.label || `Criterion ${idx + 1}`).trim().slice(0, 80);
      const max_marks = Math.max(1, Math.min(200, Math.round(Number(r?.max_marks) || 10)));
      const id = String(r?.id || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24) || `c_${idx + 1}`);
      return { id, label, max_marks };
    })
    .filter((r) => r.label);
}

function normalizeVivaConfig(raw = {}, prev = {}) {
  const base = prev && typeof prev === 'object' ? prev : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const now = Date.now();
  const opens_at = src.opens_at !== undefined ? (src.opens_at ? new Date(src.opens_at).toISOString() : null) : base.opens_at || new Date(now).toISOString();
  const closes_at = src.closes_at !== undefined ? (src.closes_at ? new Date(src.closes_at).toISOString() : null) : base.closes_at || new Date(now + 7 * 86400_000).toISOString();
  return {
    opens_at,
    closes_at,
    duration_min: Math.max(5, Math.min(180, Math.round(Number(src.duration_min ?? base.duration_min ?? 20) || 20))),
    questions_per_student: 3, // Strictly 3 questions each per spec
    allow_late: src.allow_late !== undefined ? Boolean(src.allow_late) : base.allow_late !== false,
    late_penalty_pct: Math.max(0, Math.min(100, Math.round(Number(src.late_penalty_pct ?? base.late_penalty_pct ?? 10) || 0)))
  };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function requireProjectForFaculty(projectId, fac) {
  const id = Number(projectId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid project id.');
  const proj = await prisma.project.findFirst({
    where: { id, active: true },
    include: {
      class: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, name: true } }
    }
  });
  if (!proj) throw httpErr(404, 'Project not found.');
  if (!fac.admin && (proj.class_id === null || !hasClassAccess(fac, proj.class_id))) {
    throw httpErr(403, 'You do not have access to this project.');
  }
  return proj;
}

async function getScopedStudents(classId, fac) {
  const where = { role: 'student', active: true };
  if (classId !== null && classId !== undefined) where.class_id = Number(classId);
  else if (!fac.admin) where.class_id = { in: fac.classes || [] };
  const rows = await prisma.user.findMany({
    where,
    select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } },
    orderBy: { reg_no: 'asc' }
  });
  return rows.map((u) => ({
    id: u.id,
    reg_no: u.reg_no,
    name: decryptField(u.display_name) || u.reg_no,
    class_code: u.class?.code || ''
  }));
}

// =========================================================================
// 1. PROJECTS CRUD + TEAMS (BY HAND & FROM LIST)
// =========================================================================
async function listFacultyProjects(fac, filters = {}) {
  const where = { active: true };
  if (filters.class_id && filters.class_id !== 'all') {
    const cid = Number(filters.class_id);
    if (!Number.isInteger(cid) || cid <= 0) throw httpErr(400, 'Invalid class_id');
    if (!hasClassAccess(fac, cid)) throw httpErr(403, 'No access to this section.');
    where.OR = [{ class_id: cid }, { class_id: null }];
  } else if (!fac.admin) {
    where.class_id = { in: fac.classes || [] };
  }

  const projects = await prisma.project.findMany({
    where,
    orderBy: { created_at: 'desc' },
    include: {
      class: { select: { id: true, code: true, name: true } },
      course: { select: { id: true, code: true, name: true } },
      teams: { select: { id: true, member_ids: true, total_marks: true } },
      viva_attempts: { select: { id: true, status: true, final_score: true, is_late: true, is_reopened: true } }
    }
  });

  const rows = projects.map((p) => {
    const rubric = Array.isArray(p.rubric) ? p.rubric : [];
    const mcqs = Array.isArray(p.mcq_bank) ? p.mcq_bank : [];
    const vcfg = normalizeVivaConfig(p.viva_config || {});
    const gradedTeams = p.teams.filter((t) => t.total_marks !== null && t.total_marks !== undefined);
    return {
      id: p.id,
      title: p.title,
      subject: p.subject,
      template_key: p.template_key,
      description: p.description || '',
      class_id: p.class_id,
      class: p.class,
      course_id: p.course_id,
      course: p.course,
      max_marks: p.max_marks,
      rubric,
      mcq_count: mcqs.length,
      viva_config: vcfg,
      counts: {
        teams: p.teams.length,
        graded_teams: gradedTeams.length,
        viva_submitted: p.viva_attempts.filter((v) => v.status === 'submitted').length,
        viva_late: p.viva_attempts.filter((v) => v.is_late).length,
        viva_reopened: p.viva_attempts.filter((v) => v.is_reopened).length
      },
      created_at: p.created_at
    };
  });

  return {
    projects: rows,
    summary: {
      total: rows.length,
      total_teams: rows.reduce((s, r) => s + r.counts.teams, 0),
      viva_submitted: rows.reduce((s, r) => s + r.counts.viva_submitted, 0),
      templates: SUBJECT_TEMPLATES.length
    }
  };
}

async function createProject(userId, fac, body = {}) {
  const tpl = body.template_key ? findTemplate(String(body.template_key)) : null;
  const title = String(body.title || tpl?.title || '').trim().slice(0, 160);
  if (title.length < 2) throw httpErr(400, 'Project title must be at least 2 characters.');

  let classId = body.class_id !== undefined && body.class_id !== null && body.class_id !== '' ? Number(body.class_id) : null;
  let courseId = body.course_id !== undefined && body.course_id !== null && body.course_id !== '' ? Number(body.course_id) : null;
  if (courseId !== null) {
    const c = await prisma.course.findUnique({ where: { id: courseId }, select: { id: true, class_id: true } });
    if (!c) throw httpErr(404, 'Course not found.');
    if (!hasClassAccess(fac, c.class_id)) throw httpErr(403, 'No access to this course.');
    if (classId === null && c.class_id !== null) classId = c.class_id;
  }
  if (classId !== null) {
    if (!hasClassAccess(fac, classId)) throw httpErr(403, 'No access to this section.');
  } else if (!fac.admin) {
    throw httpErr(403, 'Co-faculty must assign projects to one of their sections.');
  }

  const rubric = normalizeRubric(body.rubric && body.rubric.length ? body.rubric : tpl?.rubric);
  const max_marks = rubric.reduce((s, r) => s + r.max_marks, 0);
  const viva_config = normalizeVivaConfig(body.viva_config || {});

  const created = await prisma.project.create({
    data: {
      title,
      subject: String(body.subject || tpl?.subject || 'Custom').trim().slice(0, 80),
      template_key: tpl ? tpl.key : null,
      description: String(body.description ?? tpl?.description ?? '').trim().slice(0, 3000) || null,
      class_id: classId,
      course_id: courseId,
      rubric,
      mcq_bank: [],
      viva_config,
      max_marks,
      created_by: userId
    }
  });

  return getFacultyProjectDetail(created.id, fac);
}

async function updateProject(projectId, fac, body = {}) {
  const existing = await requireProjectForFaculty(projectId, fac);
  const patch = {};
  if (body.title !== undefined) {
    const t = String(body.title || '').trim().slice(0, 160);
    if (t.length < 2) throw httpErr(400, 'Title must be at least 2 characters.');
    patch.title = t;
  }
  if (body.subject !== undefined) patch.subject = String(body.subject || 'Custom').trim().slice(0, 80);
  if (body.description !== undefined) patch.description = String(body.description || '').trim().slice(0, 3000) || null;
  if (Array.isArray(body.rubric) && body.rubric.length) {
    const rubric = normalizeRubric(body.rubric);
    patch.rubric = rubric;
    patch.max_marks = rubric.reduce((s, r) => s + r.max_marks, 0);
  }
  if (body.viva_config && typeof body.viva_config === 'object') {
    patch.viva_config = normalizeVivaConfig(body.viva_config, existing.viva_config || {});
  }
  await prisma.project.update({ where: { id: existing.id }, data: patch });
  return getFacultyProjectDetail(existing.id, fac);
}

async function deleteProject(projectId, fac) {
  const existing = await requireProjectForFaculty(projectId, fac);
  await prisma.project.update({ where: { id: existing.id }, data: { active: false } });
  return { ok: true };
}

async function getFacultyProjectDetail(projectId, fac) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const [students, teams, attempts] = await Promise.all([
    getScopedStudents(proj.class_id, fac),
    prisma.projectTeam.findMany({ where: { project_id: proj.id }, orderBy: { created_at: 'asc' } }),
    prisma.projectVivaAttempt.findMany({
      where: { project_id: proj.id },
      include: {
        user: { select: { id: true, reg_no: true, display_name: true } },
        team: { select: { id: true, name: true } }
      },
      orderBy: [{ submitted_at: 'desc' }, { updated_at: 'desc' }]
    })
  ]);

  const stuMap = new Map(students.map((s) => [s.id, s]));
  // Ensure any team member outside current class filter is resolved too
  const missingIds = new Set();
  for (const t of teams) {
    for (const mid of t.member_ids || []) if (!stuMap.has(mid)) missingIds.add(mid);
  }
  if (missingIds.size) {
    const extras = await prisma.user.findMany({
      where: { id: { in: Array.from(missingIds) } },
      select: { id: true, reg_no: true, display_name: true, class: { select: { code: true } } }
    });
    for (const u of extras) {
      stuMap.set(u.id, { id: u.id, reg_no: u.reg_no, name: decryptField(u.display_name) || u.reg_no, class_code: u.class?.code || '' });
    }
  }

  return {
    project: {
      id: proj.id,
      title: proj.title,
      subject: proj.subject,
      template_key: proj.template_key,
      description: proj.description || '',
      class_id: proj.class_id,
      class: proj.class,
      course_id: proj.course_id,
      course: proj.course,
      rubric: normalizeRubric(proj.rubric),
      mcq_bank: Array.isArray(proj.mcq_bank) ? proj.mcq_bank : [],
      viva_config: normalizeVivaConfig(proj.viva_config || {}),
      max_marks: proj.max_marks
    },
    students,
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      topic: t.topic || '',
      repo_url: t.repo_url || '',
      member_ids: t.member_ids || [],
      members: (t.member_ids || []).map((id) => stuMap.get(id) || { id, reg_no: id.slice(0, 8), name: 'Student' }),
      rubric_scores: t.rubric_scores && typeof t.rubric_scores === 'object' ? t.rubric_scores : {},
      total_marks: t.total_marks,
      remarks: t.remarks || ''
    })),
    viva_attempts: attempts.map((a) => ({
      id: a.id,
      user_id: a.user_id,
      reg_no: a.user?.reg_no || '',
      name: decryptField(a.user?.display_name) || a.user?.reg_no || 'Student',
      team_id: a.team_id,
      team_name: a.team?.name || 'Unassigned',
      attempt_no: a.attempt_no,
      is_reopened: a.is_reopened,
      difficulty: a.difficulty,
      questions: Array.isArray(a.questions) ? a.questions : [],
      answers: a.answers && typeof a.answers === 'object' ? a.answers : {},
      raw_score: a.raw_score,
      late_penalty: a.late_penalty,
      final_score: a.final_score,
      max_score: a.max_score,
      is_late: a.is_late,
      status: a.status,
      started_at: a.started_at,
      submitted_at: a.submitted_at
    }))
  };
}

async function createTeam(projectId, fac, body = {}) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const name = String(body.name || '').trim().slice(0, 120);
  if (!name) throw httpErr(400, 'Team name is required.');
  const member_ids = Array.isArray(body.member_ids) ? Array.from(new Set(body.member_ids.map(String).filter(Boolean))) : [];
  const created = await prisma.projectTeam.create({
    data: {
      project_id: proj.id,
      name,
      topic: body.topic ? String(body.topic).trim().slice(0, 200) : null,
      repo_url: body.repo_url ? String(body.repo_url).trim().slice(0, 300) : null,
      member_ids
    }
  });
  return { ok: true, team: created };
}

async function updateTeam(projectId, teamId, fac, body = {}) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const team = await prisma.projectTeam.findFirst({ where: { id: Number(teamId), project_id: proj.id } });
  if (!team) throw httpErr(404, 'Team not found.');
  const patch = {};
  if (body.name !== undefined) patch.name = String(body.name || '').trim().slice(0, 120) || team.name;
  if (body.topic !== undefined) patch.topic = body.topic ? String(body.topic).trim().slice(0, 200) : null;
  if (body.repo_url !== undefined) patch.repo_url = body.repo_url ? String(body.repo_url).trim().slice(0, 300) : null;
  if (Array.isArray(body.member_ids)) patch.member_ids = Array.from(new Set(body.member_ids.map(String).filter(Boolean)));
  const updated = await prisma.projectTeam.update({ where: { id: team.id }, data: patch });
  return { ok: true, team: updated };
}

async function deleteTeam(projectId, teamId, fac) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const team = await prisma.projectTeam.findFirst({ where: { id: Number(teamId), project_id: proj.id } });
  if (!team) throw httpErr(404, 'Team not found.');
  await prisma.projectTeam.delete({ where: { id: team.id } });
  return { ok: true };
}

/**
 * Import teams from a list (CSV or line text):
 *   Team Alpha, STU001; STU002, Smart Traffic System, https://github.com/...
 */
async function importTeamsFromList(projectId, fac, body = {}) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const raw = String(body.text || body.list || '').trim();
  if (!raw) throw httpErr(400, 'Paste at least one team row (Team Name, RegNo1; RegNo2, Topic).');

  const students = await getScopedStudents(proj.class_id, fac);
  const regMap = new Map(students.map((s) => [s.reg_no.toUpperCase(), s.id]));

  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let createdCount = 0;
  const skipped = [];

  for (const line of lines) {
    if (/^team[_\s-]*name\s*,/i.test(line)) continue; // skip header row
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const teamName = cols[0];
    if (!teamName) continue;
    const rawMembers = (cols[1] || '').split(/[;|/ ]+/).map((r) => r.trim().toUpperCase()).filter(Boolean);
    const memberIds = [];
    for (const r of rawMembers) {
      if (regMap.has(r)) memberIds.push(regMap.get(r));
      else skipped.push(`${teamName}: unknown reg_no "${r}"`);
    }
    const topic = cols[2] || null;
    const repo_url = cols[3] || null;

    const existing = await prisma.projectTeam.findFirst({
      where: { project_id: proj.id, name: { equals: teamName, mode: 'insensitive' } }
    });
    if (existing) {
      await prisma.projectTeam.update({
        where: { id: existing.id },
        data: {
          member_ids: Array.from(new Set([...(existing.member_ids || []), ...memberIds])),
          ...(topic ? { topic } : {}),
          ...(repo_url ? { repo_url } : {})
        }
      });
    } else {
      await prisma.projectTeam.create({
        data: { project_id: proj.id, name: teamName.slice(0, 120), topic, repo_url, member_ids: Array.from(new Set(memberIds)) }
      });
    }
    createdCount++;
  }

  return { ok: true, imported: createdCount, warnings: skipped.slice(0, 20) };
}

// =========================================================================
// 2. MARKS: RUBRIC PER TEAM, EXCEL IMPORT/EXPORT & MCQ IMPORT
// =========================================================================
async function saveTeamRubricMarks(projectId, teamId, fac, body = {}) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const team = await prisma.projectTeam.findFirst({ where: { id: Number(teamId), project_id: proj.id } });
  if (!team) throw httpErr(404, 'Team not found.');

  const rubric = normalizeRubric(proj.rubric);
  const incoming = body.rubric_scores && typeof body.rubric_scores === 'object' ? body.rubric_scores : {};
  const cleanScores = {};
  let total = 0;
  for (const crit of rubric) {
    const val = incoming[crit.id];
    if (val !== undefined && val !== null && val !== '') {
      const n = Math.max(0, Math.min(crit.max_marks, Number(val) || 0));
      cleanScores[crit.id] = Number(n.toFixed(1));
      total += cleanScores[crit.id];
    }
  }
  const finalTotal = body.total_marks !== undefined && body.total_marks !== null && body.total_marks !== '' && Object.keys(cleanScores).length === 0
    ? Number(Math.max(0, Math.min(proj.max_marks, Number(body.total_marks) || 0)).toFixed(1))
    : Number(total.toFixed(1));

  const updated = await prisma.projectTeam.update({
    where: { id: team.id },
    data: {
      rubric_scores: cleanScores,
      total_marks: finalTotal,
      remarks: body.remarks !== undefined ? String(body.remarks || '').trim().slice(0, 500) : team.remarks
    }
  });
  return { ok: true, team: updated };
}

async function exportMarksExcel(projectId, fac) {
  const detail = await getFacultyProjectDetail(projectId, fac);
  const { project, teams, viva_attempts } = detail;
  const rubric = project.rubric || [];

  const vivaByTeam = new Map();
  for (const v of viva_attempts) {
    if (!v.team_id || v.status !== 'submitted') continue;
    const arr = vivaByTeam.get(v.team_id) || [];
    arr.push(v.final_score);
    vivaByTeam.set(v.team_id, arr);
  }

  const headers = [
    'Team Name',
    'Topic',
    'Members',
    ...rubric.map((r) => `${r.label} (${r.max_marks})`),
    `Total Marks (${project.max_marks})`,
    'Avg Viva Score',
    'Remarks'
  ];

  const rows = teams.map((t) => {
    const vScores = vivaByTeam.get(t.id) || [];
    const avgViva = vScores.length ? Number((vScores.reduce((a, b) => a + b, 0) / vScores.length).toFixed(1)) : '';
    return [
      t.name,
      t.topic || '',
      t.members.map((m) => `${m.reg_no}`).join('; '),
      ...rubric.map((r) => (t.rubric_scores[r.id] !== undefined ? Number(t.rubric_scores[r.id]) : '')),
      t.total_marks !== null && t.total_marks !== undefined ? Number(t.total_marks) : '',
      avgViva,
      t.remarks || ''
    ];
  });

  const xml = buildExcelXml(`Project_${project.id}_Marks`, headers, rows);
  return {
    filename: `project-${project.id}-marks.xls`,
    contentType: 'application/vnd.ms-excel; charset=utf-8',
    body: xml
  };
}

/**
 * Parses either Excel SpreadsheetML (.xls XML) OR CSV text into 2D row arrays.
 */
function parseSpreadsheetOrCsv(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return [];
  if (text.includes('<Workbook') && text.includes('<Row')) {
    const rows = [];
    const rowRe = /<Row[^>]*>([\s\S]*?)<\/Row>/gi;
    let rm;
    while ((rm = rowRe.exec(text)) !== null) {
      const cells = [];
      const cellRe = /<Cell[^>]*>[\s\S]*?<Data[^>]*>([\s\S]*?)<\/Data>[\s\S]*?<\/Cell>/gi;
      let cm;
      while ((cm = cellRe.exec(rm[1])) !== null) {
        cells.push(
          cm[1]
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .trim()
        );
      }
      if (cells.length) rows.push(cells);
    }
    return rows;
  }

  // Standard CSV parser supporting quoted fields
  return text
    .split(/\r?\n/)
    .map((line) => {
      const out = [];
      let cur = '';
      let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === ',' && !inQ) {
          out.push(cur.trim());
          cur = '';
        } else cur += ch;
      }
      out.push(cur.trim());
      return out;
    })
    .filter((r) => r.some(Boolean));
}

async function importMarksSheet(projectId, fac, body = {}) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const rows = parseSpreadsheetOrCsv(body.content || body.csv || body.xml || '');
  if (rows.length < 2) throw httpErr(400, 'Marks sheet must include a header row and at least one team row.');

  const rubric = normalizeRubric(proj.rubric);
  const headers = rows[0].map((h) => h.toLowerCase());
  const teamCol = Math.max(0, headers.findIndex((h) => h.includes('team')));
  const remarksCol = headers.findIndex((h) => h.includes('remark') || h.includes('note'));
  const totalCol = headers.findIndex((h) => h.includes('total'));

  // Map each rubric criterion to its matching column header
  const critCols = rubric.map((r) => ({
    crit: r,
    idx: headers.findIndex((h) => h.includes(r.label.toLowerCase()) || h === r.id.toLowerCase())
  }));

  const teams = await prisma.projectTeam.findMany({ where: { project_id: proj.id } });
  const teamByName = new Map(teams.map((t) => [t.name.trim().toLowerCase(), t]));

  let updated = 0;
  for (const r of rows.slice(1)) {
    const tName = String(r[teamCol] || '').trim().toLowerCase();
    const team = teamByName.get(tName);
    if (!team) continue;

    const scores = { ...(team.rubric_scores && typeof team.rubric_scores === 'object' ? team.rubric_scores : {}) };
    let matchedCrit = false;
    for (const { crit, idx } of critCols) {
      if (idx >= 0 && r[idx] !== undefined && r[idx] !== '') {
        const num = Number(r[idx]);
        if (Number.isFinite(num)) {
          scores[crit.id] = Number(Math.max(0, Math.min(crit.max_marks, num)).toFixed(1));
          matchedCrit = true;
        }
      }
    }

    let totalMarks = team.total_marks;
    if (matchedCrit) {
      totalMarks = Number(
        rubric.reduce((s, c) => s + (Number(scores[c.id]) || 0), 0).toFixed(1)
      );
    } else if (totalCol >= 0 && r[totalCol] !== '') {
      const n = Number(r[totalCol]);
      if (Number.isFinite(n)) totalMarks = Number(Math.max(0, Math.min(proj.max_marks, n)).toFixed(1));
    }

    await prisma.projectTeam.update({
      where: { id: team.id },
      data: {
        rubric_scores: scores,
        total_marks: totalMarks,
        ...(remarksCol >= 0 && r[remarksCol] !== undefined ? { remarks: String(r[remarksCol]).slice(0, 500) } : {})
      }
    });
    updated++;
  }

  return { ok: true, updated };
}

/**
 * Import project MCQs from text template or JSON array:
 *   Q: What is the time complexity of merge sort?
 *   A) O(n)
 *   B) O(n log n)
 *   C) O(n^2)
 *   D) O(log n)
 *   ANS: B
 *   DIFF: hard
 */
function parseMcqImport(raw) {
  if (Array.isArray(raw)) return raw;
  const text = String(raw || '').trim();
  if (!text) return [];
  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const p = JSON.parse(text);
      return Array.isArray(p) ? p : [p];
    } catch {
      throw httpErr(400, 'Invalid JSON for MCQ import.');
    }
  }

  const blocks = text.split(/(?=^Q\s*:)/im).filter((b) => b.trim());
  const out = [];
  for (const blk of blocks) {
    const lines = blk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let question = '';
    const options = [];
    let answer = 0;
    let difficulty = 'standard';
    let marks = 5;

    for (const line of lines) {
      if (/^Q\s*:/i.test(line)) {
        question = line.replace(/^Q\s*:/i, '').trim();
      } else if (/^[A-F][).]\s+/i.test(line)) {
        options.push(line.replace(/^[A-F][).]\s+/i, '').trim());
      } else if (/^ANS(WER)?\s*:/i.test(line)) {
        const val = line.replace(/^ANS(WER)?\s*:/i, '').trim().toUpperCase();
        if (/^[A-F]$/.test(val)) answer = val.charCodeAt(0) - 65;
        else if (/^\d+$/.test(val)) answer = Number(val);
      } else if (/^DIFF(ICULTY)?\s*:/i.test(line)) {
        const d = line.replace(/^DIFF(ICULTY)?\s*:/i, '').trim().toLowerCase();
        difficulty = d === 'hard' ? 'hard' : 'standard';
      } else if (/^MARKS?\s*:/i.test(line)) {
        marks = Math.max(1, Math.min(50, Number(line.replace(/^MARKS?\s*:/i, '').trim()) || 5));
      }
    }

    if (question && options.length >= 2) {
      out.push({
        id: `pmcq-${crypto.randomBytes(3).toString('hex')}`,
        type: 'mcq',
        question,
        options,
        answer: Math.max(0, Math.min(options.length - 1, answer)),
        difficulty,
        marks
      });
    }
  }
  return out;
}

async function importProjectMcqs(projectId, fac, body = {}) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const parsed = parseMcqImport(body.items ?? body.text ?? body.raw ?? '');
  if (!parsed.length) throw httpErr(400, 'No valid MCQs found. Use Q: / A) / B) / ANS: format or JSON array.');

  const normalized = parsed.map((q, idx) => ({
    id: String(q.id || `pmcq-${idx}-${crypto.randomBytes(2).toString('hex')}`),
    type: 'mcq',
    question: String(q.question || '').trim(),
    options: Array.isArray(q.options) ? q.options.map(String).filter(Boolean) : [],
    answer: Math.max(0, Math.min((q.options?.length || 2) - 1, Number(q.answer) || 0)),
    difficulty: String(q.difficulty || 'standard').toLowerCase() === 'hard' ? 'hard' : 'standard',
    marks: Math.max(1, Math.min(50, Number(q.marks) || 5))
  })).filter((q) => q.question && q.options.length >= 2);

  const existing = Array.isArray(proj.mcq_bank) ? proj.mcq_bank : [];
  const nextBank = body.replace ? normalized : [...existing, ...normalized];

  await prisma.project.update({ where: { id: proj.id }, data: { mcq_bank: nextBank } });
  return { ok: true, imported: normalized.length, total: nextBank.length, mcq_bank: nextBank };
}

// =========================================================================
// 3. VIVA: EXAM WINDOW, 3 QUESTIONS EACH, REOPEN HARD, LATE PENALTY, SCRIPTS
// =========================================================================
function buildVivaPool(project, difficulty = 'standard', excludeIds = new Set()) {
  const tpl = findTemplate(project.template_key) || SUBJECT_TEMPLATES[0];
  const imported = Array.isArray(project.mcq_bank) ? project.mcq_bank : [];

  const preferredImported = imported.filter((q) => q.difficulty === difficulty && !excludeIds.has(q.id));
  const templatePool = (difficulty === 'hard' ? tpl.hard_viva : tpl.standard_viva).filter((q) => !excludeIds.has(q.id));
  const fallbackAll = [
    ...imported.filter((q) => !excludeIds.has(q.id)),
    ...SUBJECT_TEMPLATES.flatMap((t) => (difficulty === 'hard' ? t.hard_viva : t.standard_viva)).filter((q) => !excludeIds.has(q.id))
  ];

  const picked = [];
  const used = new Set(excludeIds);
  for (const source of [preferredImported, templatePool, fallbackAll]) {
    for (const q of shuffle(source)) {
      if (picked.length >= 3) break;
      if (used.has(q.id)) continue;
      used.add(q.id);
      picked.push({
        id: q.id,
        type: q.type || 'mcq',
        difficulty: difficulty === 'hard' ? 'hard' : q.difficulty || 'standard',
        marks: Number(q.marks) || 5,
        question: q.question,
        options: Array.isArray(q.options) ? q.options : [],
        answer: q.answer !== undefined ? Number(q.answer) : null,
        model_answer: q.model_answer || ''
      });
    }
  }
  return picked.slice(0, 3);
}

function evaluateVivaWindow(vcfg) {
  const now = Date.now();
  const opens = vcfg.opens_at ? new Date(vcfg.opens_at).getTime() : 0;
  const closes = vcfg.closes_at ? new Date(vcfg.closes_at).getTime() : Infinity;
  if (opens && now < opens) return { state: 'upcoming', can_start: false, is_late: false, message: 'Viva window has not opened yet.' };
  if (closes && now > closes) {
    if (vcfg.allow_late) {
      return {
        state: 'late',
        can_start: true,
        is_late: true,
        message: `Late window active (${vcfg.late_penalty_pct}% late penalty applies).`
      };
    }
    return { state: 'closed', can_start: false, is_late: false, message: 'Viva exam window has closed.' };
  }
  return { state: 'open', can_start: true, is_late: false, message: 'Viva exam window is open.' };
}

async function listStudentProjects(user) {
  const now = new Date();
  const classScope = user.cls === null ? { class_id: null } : { OR: [{ class_id: null }, { class_id: user.cls }] };
  const projects = await prisma.project.findMany({
    where: {
      active: true,
      AND: [classScope, { OR: [{ course_id: null }, { course: { end_date: { gte: now } } }] }]
    },
    orderBy: { created_at: 'desc' },
    include: {
      course: { select: { id: true, code: true, name: true } },
      teams: true,
      viva_attempts: { where: { user_id: user.id } }
    }
  });

  // Resolve member names for the student's team
  const memberIds = new Set();
  for (const p of projects) {
    const myTeam = p.teams.find((t) => (t.member_ids || []).includes(user.id));
    if (myTeam) for (const id of myTeam.member_ids || []) memberIds.add(id);
  }
  const memberUsers = memberIds.size
    ? await prisma.user.findMany({ where: { id: { in: Array.from(memberIds) } }, select: { id: true, reg_no: true, display_name: true } })
    : [];
  const memberMap = new Map(memberUsers.map((u) => [u.id, { id: u.id, reg_no: u.reg_no, name: decryptField(u.display_name) || u.reg_no }]));

  return {
    projects: projects.map((p) => {
      const myTeam = p.teams.find((t) => (t.member_ids || []).includes(user.id)) || null;
      const attempt = p.viva_attempts[0] || null;
      const vcfg = normalizeVivaConfig(p.viva_config || {});
      const win = evaluateVivaWindow(vcfg);
      return {
        id: p.id,
        title: p.title,
        subject: p.subject,
        description: p.description || '',
        course: p.course,
        rubric: normalizeRubric(p.rubric),
        max_marks: p.max_marks,
        my_team: myTeam
          ? {
              id: myTeam.id,
              name: myTeam.name,
              topic: myTeam.topic || '',
              repo_url: myTeam.repo_url || '',
              members: (myTeam.member_ids || []).map((id) => memberMap.get(id) || { id, reg_no: '', name: 'Teammate' }),
              rubric_scores: myTeam.rubric_scores && typeof myTeam.rubric_scores === 'object' ? myTeam.rubric_scores : {},
              total_marks: myTeam.total_marks,
              remarks: myTeam.remarks || ''
            }
          : null,
        viva_window: { ...vcfg, ...win },
        viva_attempt: attempt
          ? {
              id: attempt.id,
              attempt_no: attempt.attempt_no,
              is_reopened: attempt.is_reopened,
              difficulty: attempt.difficulty,
              status: attempt.status,
              is_late: attempt.is_late,
              raw_score: attempt.raw_score,
              late_penalty: attempt.late_penalty,
              final_score: attempt.final_score,
              max_score: attempt.max_score,
              submitted_at: attempt.submitted_at
            }
          : null
      };
    })
  };
}

async function startStudentViva(user, projectId) {
  const id = Number(projectId);
  if (!Number.isInteger(id) || id <= 0) throw httpErr(400, 'Invalid project id.');
  const proj = await prisma.project.findFirst({ where: { id, active: true }, include: { teams: true } });
  if (!proj) throw httpErr(404, 'Project not found.');
  if (proj.class_id !== null && Number(proj.class_id) !== Number(user.cls)) {
    throw httpErr(403, 'You are not enrolled in this project section.');
  }

  const vcfg = normalizeVivaConfig(proj.viva_config || {});
  const win = evaluateVivaWindow(vcfg);

  let attempt = await prisma.projectVivaAttempt.findUnique({
    where: { project_id_user_id: { project_id: proj.id, user_id: user.id } }
  });

  if (attempt && attempt.status === 'submitted') {
    throw httpErr(403, 'You have already submitted this project viva.');
  }

  // If reopened by faculty, allow student to take the reopened hard questions even if original close passed
  if (!attempt && !win.can_start) {
    throw httpErr(403, win.message);
  }

  if (!attempt) {
    const myTeam = proj.teams.find((t) => (t.member_ids || []).includes(user.id)) || null;
    const picked = buildVivaPool(proj, 'standard');
    const maxScore = picked.reduce((s, q) => s + (Number(q.marks) || 5), 0);

    attempt = await prisma.projectVivaAttempt.create({
      data: {
        project_id: proj.id,
        team_id: myTeam?.id || null,
        user_id: user.id,
        attempt_no: 1,
        is_reopened: false,
        difficulty: 'standard',
        questions: picked,
        answers: {},
        max_score: maxScore,
        is_late: win.is_late,
        status: 'in_progress'
      }
    });
  }

  // Strip correct answers before sending questions to student
  const safeQuestions = (Array.isArray(attempt.questions) ? attempt.questions : []).map((q) => ({
    id: q.id,
    type: q.type,
    difficulty: q.difficulty,
    marks: q.marks,
    question: q.question,
    options: q.options || []
  }));

  return {
    attempt_id: attempt.id,
    attempt_no: attempt.attempt_no,
    is_reopened: attempt.is_reopened,
    difficulty: attempt.difficulty,
    is_late: attempt.is_late,
    late_penalty_pct: vcfg.late_penalty_pct,
    max_score: attempt.max_score,
    questions: safeQuestions,
    answers: attempt.answers || {}
  };
}

async function submitStudentViva(user, projectId, body = {}) {
  const id = Number(projectId);
  const proj = await prisma.project.findFirst({ where: { id, active: true } });
  if (!proj) throw httpErr(404, 'Project not found.');

  const attempt = await prisma.projectVivaAttempt.findUnique({
    where: { project_id_user_id: { project_id: proj.id, user_id: user.id } }
  });
  if (!attempt || attempt.status !== 'in_progress') {
    throw httpErr(400, 'No active viva attempt to submit.');
  }

  const vcfg = normalizeVivaConfig(proj.viva_config || {});
  const win = evaluateVivaWindow(vcfg);
  const isLate = Boolean(attempt.is_late || win.is_late);

  const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
  const questions = Array.isArray(attempt.questions) ? attempt.questions : [];

  let rawScore = 0;
  for (const q of questions) {
    const a = answers[q.id];
    const marks = Number(q.marks) || 5;
    if (q.type === 'mcq') {
      if (a !== undefined && a !== '' && Number(a) === Number(q.answer)) {
        rawScore += marks;
      }
    } else {
      // Short/open viva response: award baseline credit when substantive (>= 20 chars) — faculty can adjust anytime
      const txt = String(a || '').trim();
      if (txt.length >= 20) rawScore += Math.round(marks * 0.8);
      else if (txt.length >= 5) rawScore += Math.round(marks * 0.4);
    }
  }

  const penalty = isLate && vcfg.late_penalty_pct > 0
    ? Number(((rawScore * vcfg.late_penalty_pct) / 100).toFixed(2))
    : 0;
  const finalScore = Number(Math.max(0, rawScore - penalty).toFixed(2));

  const updated = await prisma.projectVivaAttempt.update({
    where: { id: attempt.id },
    data: {
      answers,
      raw_score: rawScore,
      late_penalty: penalty,
      final_score: finalScore,
      is_late: isLate,
      status: 'submitted',
      submitted_at: new Date()
    }
  });

  return {
    ok: true,
    attempt_id: updated.id,
    raw_score: updated.raw_score,
    late_penalty: updated.late_penalty,
    final_score: updated.final_score,
    max_score: updated.max_score,
    is_late: updated.is_late
  };
}

async function reopenVivaWithHardQuestions(projectId, attemptId, fac) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const existing = await prisma.projectVivaAttempt.findFirst({
    where: { id: Number(attemptId), project_id: proj.id }
  });
  if (!existing) throw httpErr(404, 'Viva attempt not found.');

  const prevIds = new Set((Array.isArray(existing.questions) ? existing.questions : []).map((q) => String(q.id)));
  const hardQuestions = buildVivaPool(proj, 'hard', prevIds);
  const maxScore = hardQuestions.reduce((s, q) => s + (Number(q.marks) || 5), 0);

  const updated = await prisma.projectVivaAttempt.update({
    where: { id: existing.id },
    data: {
      attempt_no: (existing.attempt_no || 1) + 1,
      is_reopened: true,
      difficulty: 'hard',
      questions: hardQuestions,
      answers: {},
      raw_score: 0,
      late_penalty: 0,
      final_score: 0,
      max_score: maxScore,
      status: 'in_progress',
      started_at: new Date(),
      submitted_at: null
    }
  });

  return {
    ok: true,
    attempt_id: updated.id,
    attempt_no: updated.attempt_no,
    difficulty: updated.difficulty,
    questions: hardQuestions
  };
}

function buildVivaScriptPdfBuffer(proj, attempt) {
  const stuName = decryptField(attempt.user?.display_name) || attempt.user?.reg_no || 'Student';
  const regNo = attempt.user?.reg_no || '';
  const questions = Array.isArray(attempt.questions) ? attempt.questions : [];
  const answers = attempt.answers && typeof attempt.answers === 'object' ? attempt.answers : {};

  const lines = [
    { text: `Student: ${stuName} (${regNo})  |  Team: ${attempt.team?.name || 'Unassigned'}`, bold: true, size: 11, gap: 3 },
    {
      text: `Attempt #${attempt.attempt_no} (${attempt.difficulty.toUpperCase()}${attempt.is_reopened ? ' - REOPENED' : ''})  |  Status: ${attempt.status.toUpperCase()}`,
      bold: true,
      size: 10,
      gap: 3
    },
    {
      text: `Raw Score: ${attempt.raw_score}/${attempt.max_score}  |  Late Penalty: -${attempt.late_penalty}${attempt.is_late ? ' (LATE)' : ''}  |  Final Score: ${attempt.final_score}/${attempt.max_score}`,
      bold: true,
      size: 10,
      gap: 8
    }
  ];

  questions.forEach((q, idx) => {
    lines.push({
      text: `Q${idx + 1}. [${String(q.difficulty || 'standard').toUpperCase()} · ${q.marks || 5}m] ${q.question}`,
      bold: true,
      size: 10,
      gap: 3
    });
    const ans = answers[q.id];
    if (q.type === 'mcq') {
      const opts = Array.isArray(q.options) ? q.options : [];
      const chosen = ans !== undefined && opts[ans] !== undefined ? `${String.fromCharCode(65 + Number(ans))}) ${opts[ans]}` : 'Not answered';
      const corr = q.answer !== undefined && opts[q.answer] !== undefined ? `${String.fromCharCode(65 + Number(q.answer))}) ${opts[q.answer]}` : '-';
      const ok = ans !== undefined && Number(ans) === Number(q.answer);
      lines.push({ text: `Student Answer: ${chosen}  [${ok ? 'CORRECT' : 'INCORRECT'}]`, size: 9.5, gap: 2 });
      lines.push({ text: `Correct Answer: ${corr}`, size: 9, gap: 6 });
    } else {
      lines.push({ text: `Student Response: ${String(ans || '(No response)')}`, size: 9.5, gap: 2 });
      if (q.model_answer) lines.push({ text: `Expected Key Points: ${q.model_answer}`, size: 9, gap: 6 });
    }
  });

  return buildSimplePdf({
    title: `Project Viva Answer Script · ${proj.title}`,
    subtitle: `${proj.subject} · ${regNo} · Generated ${new Date().toLocaleString()}`,
    lines,
    footerLabel: 'CampusReady Project Viva Script'
  });
}

async function exportSingleVivaScriptPdf(projectId, attemptId, fac) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const attempt = await prisma.projectVivaAttempt.findFirst({
    where: { id: Number(attemptId), project_id: proj.id },
    include: {
      user: { select: { id: true, reg_no: true, display_name: true } },
      team: { select: { id: true, name: true } }
    }
  });
  if (!attempt) throw httpErr(404, 'Viva attempt not found.');
  const safeReg = String(attempt.user?.reg_no || attempt.id).replace(/[^\w-]/g, '_');
  return {
    filename: `project-${proj.id}-viva-${safeReg}.pdf`,
    contentType: 'application/pdf',
    body: buildVivaScriptPdfBuffer(proj, attempt)
  };
}

async function exportAllVivaScriptsZip(projectId, fac) {
  const proj = await requireProjectForFaculty(projectId, fac);
  const attempts = await prisma.projectVivaAttempt.findMany({
    where: { project_id: proj.id },
    include: {
      user: { select: { id: true, reg_no: true, display_name: true } },
      team: { select: { id: true, name: true } }
    },
    orderBy: { started_at: 'asc' }
  });
  if (!attempts.length) throw httpErr(404, 'No viva attempts found to export.');
  const files = attempts.map((a) => {
    const safeReg = String(a.user?.reg_no || a.id).replace(/[^\w-]/g, '_');
    return {
      name: `viva_${safeReg}_attempt${a.attempt_no}.pdf`,
      data: buildVivaScriptPdfBuffer(proj, a)
    };
  });
  return {
    filename: `project-${proj.id}-viva-scripts.zip`,
    contentType: 'application/zip',
    body: buildZipBuffer(files)
  };
}

module.exports = {
  getTemplates,
  listFacultyProjects,
  createProject,
  updateProject,
  deleteProject,
  getFacultyProjectDetail,
  createTeam,
  updateTeam,
  deleteTeam,
  importTeamsFromList,
  saveTeamRubricMarks,
  exportMarksExcel,
  importMarksSheet,
  importProjectMcqs,
  listStudentProjects,
  startStudentViva,
  submitStudentViva,
  reopenVivaWithHardQuestions,
  exportSingleVivaScriptPdf,
  exportAllVivaScriptsZip
};
