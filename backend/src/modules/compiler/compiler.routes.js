'use strict';
const express = require('express');
const router = express.Router();
const auth = require('../../middlewares/auth.middleware');
const { compileAllowed } = require('../../middlewares/rateLimiter');
const { bust } = require('../../db/cache');
const { xpFor } = require('../../config/constants');
const compiler = require('./compiler.service');
const { checkMaze } = require('./mazeVerifier');
const studentService = require('../student/student.service');
const fnQuestion = require('../faculty/functionQuestion.service');

router.post('/submit', auth, async (req, res) => {
  try {
    const { activity_id, source_code, paste_count = 0, lang = 'c' } = req.body || {};
    const it = await studentService.findItemFor(req.user, activity_id);
    if (!it || it.type !== 'code') return res.status(400).json({ error: 'Unknown problem' });

    const language = compiler.langOf(lang);
    if (!compiler.LANGS[language]) return res.status(400).json({ error: 'That language is not available for this problem.' });
    if (typeof source_code !== 'string' || !source_code.trim() || source_code.length > 20000 || !Number.isInteger(paste_count) || paste_count < 0 || paste_count > 10000) {
      return res.status(400).json({ error: 'Invalid submission' });
    }
    if (!it.samples?.length && !it.tests?.length) return res.status(400).json({ error: 'This problem has no test cases yet.' });
    if (!compileAllowed(req, res)) return;

    const all = [...(it.samples || []), ...(it.tests || [])];
    const execSource = it.fn_spec ? fnQuestion.wrapFunctionSource(source_code, it.fn_spec, language) : source_code;
    const run = await compiler.runTests(execSource, all, language, {
      compareMode: it.compare_mode || 'exact',
      files: it.files || null
    });
    const passed = run.results.filter((r) => r.pass).length;
    const success = !run.compile_output && passed === all.length;
    const pts = xpFor(it);
    const summary = run.compile_output ? 'Compilation error' : run.results.map((r, i) => `#${i + 1} ${r.verdict}`).join('\n');

    const [, progress] = await Promise.all([
      studentService.record(req.user.id, it.id, 'code', success ? 'passed' : run.compile_output ? 'compile error' : `${passed}/${all.length} passed`, success ? pts : 0, {
        source_code,
        stdout: summary.slice(0, 2000),
        stderr: String(run.compile_output || '').slice(0, 4000),
        paste_count,
        lang: language
      }),
      studentService.touch(req.user.id, it.id, pts, success)
    ]);
    bust('board');

    const ns = it.samples?.length || 0;
    res.json({
      success,
      passed,
      total: all.length,
      compile_output: run.compile_output,
      awarded: progress.awarded,
      dailyBonus: progress.dailyBonus || 0,
      progress: progress.progress,
      results: run.results.map((r, i) => (i < ns ? { sample: true, input: all[i].in, expected: all[i].out, got: r.got.slice(0, 2000), verdict: r.verdict, pass: r.pass } : { sample: false, verdict: r.verdict, pass: r.pass }))
    });
  } catch (err) {
    console.error('Submit error:', err);
    const safeMsg = err?.code === 'COMPILER_DOWN' || err?.code === 'NO_COMPILER' ? err.message : 'Server error during submission';
    res.status(500).json({ error: safeMsg });
  }
});

router.post('/run', auth, async (req, res) => {
  try {
    const { source_code, stdin = '', activity_id = 'code', paste_count = 0, lang = 'c' } = req.body || {};
    if (!compiler.LANGS[lang]) return res.status(400).json({ error: 'Unknown language' });
    if (typeof source_code !== 'string' || source_code.length > 20000 || typeof stdin !== 'string' || stdin.length > 5000 || !Number.isInteger(paste_count) || paste_count < 0 || paste_count > 10000) {
      return res.status(400).json({ error: 'Invalid submission' });
    }

    const maze = /^maze-(10|[1-9])$/.test(activity_id);
    const n = maze ? Number(activity_id.slice(5)) : 0;
    const practice = !maze && activity_id !== 'code' && (await studentService.findItemFor(req.user, activity_id));
    if (!maze && !practice && activity_id !== 'code') {
      return res.status(400).json({ error: 'Invalid activity' });
    }
    if (!compileAllowed(req, res)) return;

    const execSource = practice?.fn_spec ? fnQuestion.wrapFunctionSource(source_code, practice.fn_spec, lang) : source_code;
    const x = await compiler.execute(execSource, stdin, { lang, files: practice?.files || null });
    const success = maze ? x.status === 'ok' && checkMaze(n, x.stdout) : false;
    let awarded = 0, progress = null;

    if (maze) {
      await studentService.record(req.user.id, activity_id, 'maze', success ? 'passed' : x.status, success ? 20 : 0, {
        source_code,
        stdin,
        stdout: x.stdout.slice(0, 2000),
        stderr: (x.compile_output || x.stderr).slice(0, 4000),
        paste_count,
        lang
      });
      const touchRes = await studentService.touch(req.user.id, activity_id, 20, success);
      awarded = touchRes.awarded;
      progress = touchRes.progress;
      bust('board');
    } else if (activity_id === 'code') {
      await studentService.record(req.user.id, 'playground', 'code', x.status, 0, {
        source_code,
        stdin,
        stdout: x.stdout.slice(0, 2000),
        stderr: (x.compile_output || x.stderr).slice(0, 4000),
        paste_count,
        lang
      });
    }

    res.json({
      status: x.status,
      stdout: x.stdout.slice(0, 20000),
      stderr: x.stderr.slice(0, 5000),
      compile_output: x.compile_output,
      message: x.message,
      success,
      awarded,
      progress,
      backend: x.backend
    });
  } catch (err) {
    console.error('Run error:', err);
    const safeMsg = err?.code === 'COMPILER_DOWN' || err?.code === 'NO_COMPILER' ? err.message : 'Execution failed';
    res.status(500).json({ error: safeMsg });
  }
});

module.exports = router;
