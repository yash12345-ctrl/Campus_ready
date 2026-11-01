#!/usr/bin/env node
'use strict';
// Builds data/bank.json from data/src/*.js using a LOCAL gcc (development machine only — never on the server).
//  1. Validates every item (ids, topics, answer indexes).
//  2. Compiles each MCQ that has `wrap`/`prog` and checks the printed output equals the marked answer.
//  3. Compiles each coding solution, runs every test input, and stores the expected output.
//  4. Re-grades every solution through the production harness (lib/compiler.js) and requires 100% pass.
//  5. Confirms the starter code does NOT pass (so problems aren't accidentally pre-solved).
// Usage: node scripts/build-bank.js            (needs gcc on PATH)
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const compiler = require('../lib/compiler');
const topics = require('../data/src/topics');
const tracks = require('../data/src/tracks');
const mcq = [...require('../data/src/mcq'), ...require('../data/src/mcq_aptitude'), ...require('../data/src/mcq_technical')];
const code = require('../data/src/code');

const DEFAULT_STARTER = '#include <stdio.h>\n\nint main(void) {\n    // write your code here\n\n    return 0;\n}\n';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cqbank-'));
let n = 0;
function localRun(source, stdin = '') {
  const dir = path.join(tmp, String(n++)); fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'main.c'), source);
  const c = spawnSync('gcc', ['-std=gnu17', '-O2', '-w', '-o', 'a.out', 'main.c', '-lm'], { cwd: dir, encoding: 'utf8' });
  if (c.status !== 0) return { backend: 'local', status: 'compile_error', compile_output: c.stderr, stdout: '', stderr: '' };
  const r = spawnSync('./a.out', [], { cwd: dir, input: stdin, encoding: 'utf8', timeout: 20000 });
  return { backend: 'local', status: r.signal ? (r.signal === 'SIGTERM' ? 'timeout' : 'runtime_error') : 'ok', compile_output: '', stdout: r.stdout || '', stderr: r.stderr || '', signal: r.signal || '' };
}
compiler.registerBackend('local', async (s, i) => localRun(s, i));
process.env.COMPILERS = 'local';

const fail = (m) => { console.error('✗ ' + m); process.exitCode = 1; };
(async () => {
  const trackIds = new Set(tracks.map((t) => t.id));
  for (const t of topics) if (!trackIds.has(t.track)) fail(`topic ${t.id}: unknown track ${t.track}`);
  const topicIds = new Set(topics.map((t) => t.id));
  const ids = new Set();
  for (const it of [...mcq, ...code]) {
    if (!/^[a-z0-9-]{2,40}$/.test(it.id)) fail(`bad id ${it.id}`);
    if (ids.has(it.id)) fail(`duplicate id ${it.id}`); ids.add(it.id);
    if (!topicIds.has(it.topic)) fail(`${it.id}: unknown topic ${it.topic}`);
    if (![1, 2, 3].includes(it.level)) fail(`${it.id}: level must be 1-3`);
  }

  let checked = 0;
  for (const q of mcq) {
    if (q.options.length !== 4 || !(q.answer >= 0 && q.answer < 4)) fail(`${q.id}: needs 4 options and a valid answer`);
    const prog = q.prog || (q.wrap && `#include <stdio.h>\n#include <string.h>\n#include <stdlib.h>\nint main(void) {\n${q.code}\nreturn 0;\n}\n`);
    if (!prog) continue;
    const r = localRun(prog);
    if (r.status !== 'ok') { fail(`${q.id}: program failed: ${r.compile_output || r.signal}`); continue; }
    if (r.stdout.trim() !== q.options[q.answer].trim()) fail(`${q.id}: printed "${r.stdout.trim()}" but marked answer is "${q.options[q.answer]}"`);
    checked++;
  }
  console.log(`✓ ${checked} MCQ answers verified by compiling (${mcq.length - checked} conceptual)`);

  const built = [];
  for (const p of code) {
    const inputs = [...p.samples, ...p.tests].map((s) => (s === '' || s.endsWith('\n') ? s : s + '\n'));
    const all = [];
    for (const input of inputs) {
      if (Buffer.byteLength(input) > 60000) fail(`${p.id}: input too large for harness pipe`);
      const r = localRun(p.solution, input);
      if (r.status !== 'ok') { fail(`${p.id}: solution ${r.status} on input ${JSON.stringify(input)} ${r.compile_output}`); continue; }
      all.push({ in: input, out: compiler.norm(r.stdout) });
    }
    const viaHarness = await compiler.runTests(p.solution, all);
    if (viaHarness.mode !== 'harness') fail(`${p.id}: harness not used (${viaHarness.mode}) ${viaHarness.compile_output || ''}`);
    if (!viaHarness.results.every((x) => x.pass)) fail(`${p.id}: solution fails through harness: ${JSON.stringify(viaHarness.results)}`);
    const starter = p.starter || DEFAULT_STARTER;
    const st = await compiler.runTests(starter, all);
    if (!st.compile_output && st.results.every((x) => x.pass)) fail(`${p.id}: starter code already passes`);
    const langs = p.langs || ['c', 'cpp', 'java', 'python'];
    built.push({ ...p, langs, starter, samples: all.slice(0, p.samples.length), tests: all.slice(p.samples.length) });
  }
  console.log(`✓ ${built.length} coding problems: expected outputs generated, solutions pass through the harness, starters fail`);

  const items = [
    ...mcq.map(({ wrap, prog, ...q }) => ({ type: 'mcq', ...q })),
    ...built.map((p) => ({ type: 'code', ...p })),
  ];
  const order = Object.fromEntries(topics.map((t, i) => [t.id, i]));
  items.sort((a, b) => order[a.topic] - order[b.topic] || a.level - b.level || (a.type === b.type ? 0 : a.type === 'mcq' ? -1 : 1));
  if (process.exitCode) { console.error('Bank NOT written because of errors above.'); return; }
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'bank.json'), JSON.stringify({ version: 7, tracks, topics, items }, null, 1));
  const iv = items.filter((i) => i.interview).length;
  console.log(`✓ wrote data/bank.json — ${items.length} items (${mcq.length} MCQ, ${built.length} coding, ${iv} interview-tagged)`);
  fs.rmSync(tmp, { recursive: true, force: true });
})();
