'use strict';
const prisma = require('../../db/prisma');
const facultyService = require('./faculty.service');
const classService = require('./class.service');
const announcementService = require('./announcement.service');
const codingProfileService = require('./codingProfile.service');
const questionImportService = require('./questionImport.service');
const functionQuestionService = require('./functionQuestion.service');
const contentService = require('./content.service');
const challengeService = require('./challenge.service');
const studentService = require('../student/student.service');
const examService = require('../exams/exam.service');
const compiler = require('../compiler/compiler.service');
const { clientIp } = require('../../utils/network');
const { bust } = require('../../db/cache');

function hasClassAccess(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  const num = Number(classId);
  return Number.isInteger(num) && Array.isArray(fac.classes) && fac.classes.includes(num);
}

async function getOverview(req, res) {
  try {
    const raw = req.query.class;
    const cls = raw === 'none' ? null : raw === 'all' || raw === undefined ? 'all' : raw;
    if (cls !== null && cls !== 'all' && !/^\d+$/.test(cls)) {
      return res.status(400).json({ error: 'Invalid class' });
    }

    let scope = cls;
    if (!req.fac.admin) {
      if (cls === 'all') {
        scope = req.fac.classes || [];
      } else if (cls === null) {
        return res.status(403).json({ error: 'Only the main admin can view unassigned students.' });
      } else if (!hasClassAccess(req.fac, cls)) {
        return res.status(403).json({ error: 'You do not have access to this class.' });
      }
    }

    const overview = await facultyService.getOverview(scope);
    res.json(overview);
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function getStudentAudit(req, res) {
  try {
    const target = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, role: true, class_id: true }
    });
    if (!target || target.role !== 'student') {
      return res.status(404).json({ error: 'Student not found' });
    }
    if (!hasClassAccess(req.fac, target.class_id)) {
      return res.status(403).json({ error: 'You do not have access to this student.' });
    }

    const audit = await facultyService.getStudentFullAudit(req.params.id);
    if (!audit) return res.status(404).json({ error: 'Student not found' });
    res.json(audit);
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function getQuestionBank(req, res) {
  try {
    const rawCid = req.query.class_id;
    let scope = req.fac.admin ? 'all' : req.fac.classes || [];
    if (rawCid !== undefined && rawCid !== '' && rawCid !== 'all') {
      const cid = Number(rawCid);
      if (!Number.isInteger(cid) || cid <= 0) return res.status(400).json({ error: 'Invalid class_id' });
      if (!hasClassAccess(req.fac, cid)) return res.status(403).json({ error: 'You do not have access to this section.' });
      scope = cid;
    }
    const [topics, items] = await Promise.all([
      studentService.getAllTopics(),
      studentService.summaryItemsForClass(scope, { includeTestOnly: true })
    ]);
    res.json({
      topics: topics.map((t) => ({ id: t.id, name: t.name })),
      items: items.map((q) => ({
        id: q.id,
        db_id: q.db_id,
        title: q.title,
        type: q.type,
        topic: q.topic,
        level: q.level,
        custom: Boolean(q.custom),
        class_id: q.class_id ?? null,
        test_only: Boolean(q.test_only),
        compare_mode: q.compare_mode || 'exact',
        has_files: Boolean(q.has_files),
        is_function_only: Boolean(q.is_function_only),
        lang: q.lang || null,
        hidden: q.hidden || 0,
        preview: q.preview || ''
      }))
    });
  } catch (err) {
    console.error('[facultyController:getQuestionBank]', err);
    res.status(500).json({ error: 'Failed to load question bank' });
  }
}

async function getQuestions(req, res) {
  try {
    const qs = await facultyService.getFacultyQuestions(req.fac);
    res.json(qs);
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function checkQuestion(req, res) {
  try {
    const { solution, tests, lang, compare_mode, files, fn_spec } = req.body || {};
    if (!tests?.length || typeof solution !== 'string') {
      return res.status(400).json({ error: 'Provide a solution and at least one test' });
    }
    const language = compiler.langOf(lang);
    const execSource = fn_spec ? functionQuestionService.wrapFunctionSource(solution, fn_spec, language) : solution;
    const run = await compiler.runTests(execSource, tests, language, {
      compareMode: compare_mode === 'lenient' ? 'lenient' : 'exact',
      files: files || null
    });
    res.json(run);
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function generateFunctionTests(req, res) {
  try {
    const result = await functionQuestionService.generateFunctionTests(req.body || {});
    res.json(result);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('generateFunctionTests error:', err);
    res.status(500).json({ error: 'Failed to generate test cases' });
  }
}

async function runFacultySnippet(req, res) {
  try {
    const { source_code, stdin = '', lang = 'c' } = req.body || {};
    if (typeof source_code !== 'string' || !source_code.trim() || source_code.length > 20000) {
      return res.status(400).json({ error: 'Provide source code (up to 20,000 characters).' });
    }
    if (typeof stdin !== 'string' || stdin.length > 5000) {
      return res.status(400).json({ error: 'Invalid stdin input.' });
    }
    const language = compiler.langOf(lang);
    const t0 = Date.now();
    const out = await compiler.execute(source_code, stdin, { lang: language });
    res.json({ ...out, lang: language, duration_ms: Date.now() - t0 });
  } catch (err) {
    console.error('runFacultySnippet error:', err);
    res.status(500).json({ error: err?.message || 'Snippet execution failed' });
  }
}

async function listVideos(req, res) {
  try {
    res.json(await contentService.listFacultyVideos(req.fac, req.query));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('listVideos error:', err);
    res.status(500).json({ error: 'Failed to load video lessons' });
  }
}

async function createVideo(req, res) {
  try {
    res.status(201).json(await contentService.createVideo(req.user.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('createVideo error:', err);
    res.status(500).json({ error: 'Failed to create video lesson' });
  }
}

async function updateVideo(req, res) {
  try {
    res.json(await contentService.updateVideo(req.params.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateVideo error:', err);
    res.status(500).json({ error: 'Failed to update video lesson' });
  }
}

async function deleteVideo(req, res) {
  try {
    res.json(await contentService.deleteVideo(req.params.id, req.fac));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('deleteVideo error:', err);
    res.status(500).json({ error: 'Failed to delete video lesson' });
  }
}

async function listSyllabus(req, res) {
  try {
    res.json(await contentService.listFacultySyllabus(req.fac, req.query));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('listSyllabus error:', err);
    res.status(500).json({ error: 'Failed to load syllabus' });
  }
}

async function addSyllabusItem(req, res) {
  try {
    res.status(201).json(await contentService.addSyllabusItem(req.params.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('addSyllabusItem error:', err);
    res.status(500).json({ error: 'Failed to add syllabus item' });
  }
}

async function updateSyllabusItem(req, res) {
  try {
    res.json(await contentService.updateSyllabusItem(req.params.id, req.params.itemId, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateSyllabusItem error:', err);
    res.status(500).json({ error: 'Failed to update syllabus item' });
  }
}

async function deleteSyllabusItem(req, res) {
  try {
    res.json(await contentService.deleteSyllabusItem(req.params.id, req.params.itemId, req.fac));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('deleteSyllabusItem error:', err);
    res.status(500).json({ error: 'Failed to delete syllabus item' });
  }
}

async function listChallenges(req, res) {
  try {
    res.json(await challengeService.listChallenges(req.fac, req.query));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('listChallenges error:', err);
    res.status(500).json({ error: 'Failed to load practice challenges' });
  }
}

async function createChallenge(req, res) {
  try {
    res.status(201).json(await challengeService.createChallenge(req.user.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('createChallenge error:', err);
    res.status(500).json({ error: 'Failed to create challenge' });
  }
}

async function updateChallenge(req, res) {
  try {
    res.json(await challengeService.updateChallenge(req.params.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateChallenge error:', err);
    res.status(500).json({ error: 'Failed to update challenge' });
  }
}

async function deleteChallenge(req, res) {
  try {
    res.json(await challengeService.deleteChallenge(req.params.id, req.fac));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('deleteChallenge error:', err);
    res.status(500).json({ error: 'Failed to delete challenge' });
  }
}

async function exportChallenge(req, res) {
  try {
    const out = await challengeService.exportChallenge(req.params.id, req.fac, String(req.query.format || 'json'));
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.send(out.body);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('exportChallenge error:', err);
    res.status(500).json({ error: 'Failed to export challenge' });
  }
}

async function importChallengesFromFile(req, res) {
  try {
    res.status(201).json(await challengeService.importChallengesFromFile(req.user.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('importChallengesFromFile error:', err);
    res.status(500).json({ error: 'Failed to import challenges' });
  }
}

async function getChallengeSubmissions(req, res) {
  try {
    res.json(await challengeService.getChallengeSubmissions(req.params.id, req.fac, req.query));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('getChallengeSubmissions error:', err);
    res.status(500).json({ error: 'Failed to load challenge submissions' });
  }
}

async function acceptSubmission(req, res) {
  try {
    res.json(await challengeService.acceptSubmissionByHand(req.params.attemptId, req.user.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('acceptSubmission error:', err);
    res.status(500).json({ error: 'Failed to accept submission' });
  }
}

async function getCopyCheckReport(req, res) {
  try {
    res.json(await challengeService.getCopyCheckReport(req.params.id, req.fac, req.query));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('getCopyCheckReport error:', err);
    res.status(500).json({ error: 'Failed to generate similarity report' });
  }
}

async function dismissSimilarityPair(req, res) {
  try {
    res.json(await challengeService.dismissSimilarityPair(req.params.id, req.user.id, req.fac, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('dismissSimilarityPair error:', err);
    res.status(500).json({ error: 'Failed to dismiss similarity pair' });
  }
}

async function undismissSimilarityPair(req, res) {
  try {
    res.json(await challengeService.undismissSimilarityPair(req.params.id, req.fac, req.params.pairKey));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('undismissSimilarityPair error:', err);
    res.status(500).json({ error: 'Failed to restore similarity pair' });
  }
}

async function suggestEdgeCases(req, res) {
  try {
    res.json(await challengeService.suggestEdgeCases(req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('suggestEdgeCases error:', err);
    res.status(500).json({ error: 'Failed to suggest edge cases' });
  }
}

async function getQuestionTemplateExample(_req, res) {
  res.json({ template: questionImportService.SAMPLE_TEMPLATE });
}

async function importQuestionsTemplate(req, res) {
  try {
    const result = await questionImportService.importTemplate(req.user.id, req.fac, req.body || {});
    res.status(result.dry_run ? 200 : 201).json(result);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('importQuestionsTemplate error:', err);
    res.status(500).json({ error: 'Failed to import questions' });
  }
}

async function getQuestionDetail(req, res) {
  try {
    const detail = await questionImportService.getQuestionDetail(req.params.id, req.fac);
    res.json(detail);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('getQuestionDetail error:', err);
    res.status(500).json({ error: 'Failed to load question preview' });
  }
}

async function copyQuestion(req, res) {
  try {
    const copied = await questionImportService.copyQuestionFromLibrary(req.params.id, req.user.id, req.fac, req.body || {});
    res.status(201).json(copied);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('copyQuestion error:', err);
    res.status(500).json({ error: 'Failed to copy question' });
  }
}

async function createQuestion(req, res) {
  try {
    const body = req.body || {};
    if (typeof body.title !== 'string' || !body.title.trim() || typeof body.question !== 'string' || !body.question.trim()) {
      return res.status(400).json({ error: 'Question title and prompt are required.' });
    }
    const hasClassId = body.class_id !== undefined && body.class_id !== null && body.class_id !== '';
    if (hasClassId) {
      const cid = Number(body.class_id);
      if (!Number.isInteger(cid) || cid <= 0) {
        return res.status(400).json({ error: 'Invalid class_id' });
      }
      if (!hasClassAccess(req.fac, cid)) {
        return res.status(403).json({ error: 'You do not have access to this class.' });
      }
    } else if (!req.fac.admin) {
      return res.status(403).json({ error: 'Only the main admin can create global questions. Specify an assigned class.' });
    }

    const q = await facultyService.createQuestion(req.user.id, body);
    res.json({ ok: true, id: Number(q.id), slug: q.slug, title: q.title, type: q.type, topic: q.topic, level: q.level });
  } catch (err) {
    console.error('createQuestion error:', err);
    res.status(500).json({ error: 'Failed to create question' });
  }
}

async function deleteQuestion(req, res) {
  try {
    const rawId = String(req.params.id || '');
    const isNum = /^\d+$/.test(rawId);
    const where = isNum ? { id: BigInt(rawId) } : { slug: rawId };
    const existing = await prisma.question.findFirst({
      where: { ...where, active: true },
      select: { id: true, class_id: true }
    });
    if (!existing) {
      return res.status(404).json({ error: 'Question not found' });
    }
    if (!hasClassAccess(req.fac, existing.class_id)) {
      return res.status(403).json({ error: 'You do not have permission to delete this question.' });
    }

    await facultyService.deleteQuestion(existing.id.toString());
    res.json({ ok: true });
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function createTopic(req, res) {
  try {
    const topic = await facultyService.createTopic(req.body || {});
    res.json({ ok: true, topic });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}

async function deleteTopic(req, res) {
  try {
    await facultyService.deleteTopic(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}

async function getClasses(req, res) {
  try {
    const classes = await classService.getClasses(req.fac);
    res.json(classes);
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function createClass(req, res) {
  try {
    const b = req.body || {};
    if (typeof b.code !== 'string' || !b.code.trim() || typeof b.name !== 'string' || !b.name.trim()) {
      return res.status(400).json({ error: 'Class code and name are required.' });
    }
    const c = await classService.createClass(
      {
        ...b,
        code: b.code.trim().slice(0, 40),
        name: b.name.trim().slice(0, 120)
      },
      req.user.id,
      req.fac
    );
    res.status(201).json(c);
  } catch (err) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'A section with this code already exists.' });
    }
    if (err?.status && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('createClass error:', err);
    res.status(500).json({ error: 'Failed to create section' });
  }
}

async function updateClass(req, res) {
  try {
    const classId = Number(req.params.id);
    if (!Number.isInteger(classId) || classId <= 0) {
      return res.status(400).json({ error: 'Invalid section id' });
    }
    if (!hasClassAccess(req.fac, classId)) {
      return res.status(403).json({ error: 'You do not have access to this section.' });
    }
    const updated = await classService.updateClass(classId, req.body || {});
    res.json(updated);
  } catch (err) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Another section with this code already exists.' });
    }
    if (err?.status && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('updateClass error:', err);
    res.status(500).json({ error: 'Failed to update section' });
  }
}

async function getClassStudents(req, res) {
  try {
    const classId = Number(req.params.id);
    if (!Number.isInteger(classId) || classId <= 0) {
      return res.status(400).json({ error: 'Invalid section id' });
    }
    if (!hasClassAccess(req.fac, classId)) {
      return res.status(403).json({ error: 'You do not have access to this section.' });
    }
    const clsExists = await prisma.class.findUnique({ where: { id: classId }, select: { id: true } });
    if (!clsExists) {
      return res.status(404).json({ error: 'Section not found' });
    }
    const students = await classService.getClassStudents(classId);
    res.json(students);
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function importStudents(req, res) {
  try {
    const classId = Number(req.params.id);
    if (!Number.isInteger(classId) || classId <= 0) {
      return res.status(400).json({ error: 'Invalid section id' });
    }
    if (!hasClassAccess(req.fac, classId)) {
      return res.status(403).json({ error: 'You do not have access to this section.' });
    }
    const clsExists = await prisma.class.findUnique({ where: { id: classId }, select: { id: true } });
    if (!clsExists) {
      return res.status(404).json({ error: 'Section not found' });
    }

    const result = await classService.importStudentsCsv(classId, req.body || {}, req.fac);
    res.json(result);
  } catch (err) {
    if (err?.status && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function getFacultyExams(req, res) {
  try {
    const scope = req.fac.admin ? {} : { class_id: { in: req.fac.classes || [] } };
    const exams = await prisma.exam.findMany({
      where: scope,
      orderBy: { opens_at: 'desc' },
      include: {
        _count: { select: { attempts: true } }
      }
    });
    res.json(exams);
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function createFacultyExam(req, res) {
  try {
    const b = req.body || {};
    if (typeof b.title !== 'string' || !b.title.trim()) {
      return res.status(400).json({ error: 'Exam title is required.' });
    }
    const opensAt = new Date(b.opens_at);
    const closesAt = new Date(b.closes_at);
    if (Number.isNaN(opensAt.getTime()) || Number.isNaN(closesAt.getTime())) {
      return res.status(400).json({ error: 'Valid opens_at and closes_at timestamps are required.' });
    }
    if (closesAt <= opensAt) {
      return res.status(400).json({ error: 'closes_at must be after opens_at.' });
    }
    const durationMin = Number(b.duration_min || 30);
    if (!Number.isInteger(durationMin) || durationMin < 1 || durationMin > 600) {
      return res.status(400).json({ error: 'duration_min must be an integer between 1 and 600.' });
    }

    const hasClassId = b.class_id !== undefined && b.class_id !== null && b.class_id !== '';
    let targetClassId = null;

    if (hasClassId) {
      targetClassId = Number(b.class_id);
      if (!Number.isInteger(targetClassId) || targetClassId <= 0) {
        return res.status(400).json({ error: 'Invalid class_id' });
      }
      if (!hasClassAccess(req.fac, targetClassId)) {
        return res.status(403).json({ error: 'You do not have access to this class.' });
      }
    } else if (!req.fac.admin) {
      return res.status(403).json({ error: 'Only the main admin can create global exams. Specify an assigned class.' });
    }

    const e = await prisma.exam.create({
      data: {
        class_id: targetClassId,
        title: b.title.trim().slice(0, 160),
        instructions: String(b.instructions || '').slice(0, 4000),
        opens_at: opensAt,
        closes_at: closesAt,
        duration_min: durationMin,
        config: b.config && typeof b.config === 'object' ? b.config : {},
        created_by: req.user.id
      }
    });
    res.json(e);
  } catch (err) {
    console.error('createFacultyExam error:', err);
    res.status(500).json({ error: 'Failed to create exam' });
  }
}

async function closeFacultyExam(req, res) {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      return res.status(400).json({ error: 'Invalid exam id' });
    }
    const existing = await prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, class_id: true }
    });
    if (!existing) {
      return res.status(404).json({ error: 'Exam not found' });
    }
    if (!hasClassAccess(req.fac, existing.class_id)) {
      return res.status(403).json({ error: 'You do not have permission to close this exam.' });
    }

    const now = new Date();
    const updated = await prisma.exam.update({
      where: { id: examId },
      data: { closes_at: now }
    });
    await prisma.examAttempt.updateMany({
      where: { exam_id: examId, status: 'in_progress' },
      data: { status: 'submitted', submitted_at: now, message: 'The exam was closed by your faculty.', message_at: now }
    });
    bust('exam:' + examId);
    res.json({ ok: true, updated });
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function deleteFacultyExam(req, res) {
  try {
    const examId = Number(req.params.id);
    if (!Number.isInteger(examId) || examId <= 0) {
      return res.status(400).json({ error: 'Invalid exam id' });
    }
    const existing = await prisma.exam.findUnique({
      where: { id: examId },
      select: { id: true, class_id: true }
    });
    if (!existing) {
      return res.status(404).json({ error: 'Exam not found' });
    }
    if (!hasClassAccess(req.fac, existing.class_id)) {
      return res.status(403).json({ error: 'You do not have permission to delete this exam.' });
    }

    await prisma.exam.delete({ where: { id: examId } });
    bust('exam:' + examId);
    res.json({ ok: true });
  } catch (err) {
    console.error('[facultyController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function updateStudent(req, res) {
  try {
    const audit = await facultyService.updateStudentDetails(req.params.id, req.body || {}, req.fac);
    res.json(audit);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateStudent error:', err);
    res.status(500).json({ error: 'Failed to update student' });
  }
}

async function resetStudent(req, res) {
  try {
    const result = await facultyService.resetStudentAccount(req.params.id, req.body || {}, req.fac);
    res.json(result);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('resetStudent error:', err);
    res.status(500).json({ error: 'Failed to reset student' });
  }
}

async function deleteStudent(req, res) {
  try {
    const result = await facultyService.removeStudent(req.params.id, req.fac);
    res.json(result);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('deleteStudent error:', err);
    res.status(500).json({ error: 'Failed to remove student' });
  }
}

async function getClassReps(req, res) {
  try {
    const classId = Number(req.params.id);
    if (!Number.isInteger(classId) || classId <= 0) return res.status(400).json({ error: 'Invalid section id' });
    if (!hasClassAccess(req.fac, classId)) return res.status(403).json({ error: 'You do not have access to this section.' });
    res.json(await classService.getClassReps(classId));
  } catch (err) {
    console.error('getClassReps error:', err);
    res.status(500).json({ error: 'Failed to load class representatives' });
  }
}

async function assignClassRep(req, res) {
  try {
    const classId = Number(req.params.id);
    if (!Number.isInteger(classId) || classId <= 0) return res.status(400).json({ error: 'Invalid section id' });
    if (!hasClassAccess(req.fac, classId)) return res.status(403).json({ error: 'You do not have access to this section.' });
    const { student_id, label } = req.body || {};
    if (!student_id) return res.status(400).json({ error: 'student_id is required.' });
    const rep = await classService.assignClassRep(classId, student_id, label, req.user.id);
    res.status(201).json(rep);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('assignClassRep error:', err);
    res.status(500).json({ error: 'Failed to assign class representative' });
  }
}

async function removeClassRep(req, res) {
  try {
    const classId = Number(req.params.id);
    if (!Number.isInteger(classId) || classId <= 0) return res.status(400).json({ error: 'Invalid section id' });
    if (!hasClassAccess(req.fac, classId)) return res.status(403).json({ error: 'You do not have access to this section.' });
    res.json(await classService.removeClassRep(classId, req.params.studentId));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('removeClassRep error:', err);
    res.status(500).json({ error: 'Failed to remove class representative' });
  }
}

async function uploadStudentPhoto(req, res) {
  try {
    const result = await facultyService.updateStudentPhoto(req.params.id, req.body?.avatar_url ?? null, req.fac);
    res.json(result);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('uploadStudentPhoto error:', err);
    res.status(500).json({ error: 'Failed to update student photo' });
  }
}

async function listAnnouncements(req, res) {
  try {
    res.json(await announcementService.listFacultyAnnouncements(req.fac, req.user.id, req.query));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('listAnnouncements error:', err);
    res.status(500).json({ error: 'Failed to load announcements' });
  }
}

async function createAnnouncement(req, res) {
  try {
    const created = await announcementService.createAnnouncement(req.user.id, req.fac, req.body || {});
    res.status(201).json(created);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('createAnnouncement error:', err);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
}

async function updateAnnouncement(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid announcement id' });
    res.json(await announcementService.updateAnnouncement(id, req.fac, req.user.id, req.body || {}));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateAnnouncement error:', err);
    res.status(500).json({ error: 'Failed to update announcement' });
  }
}

async function deleteAnnouncement(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid announcement id' });
    res.json(await announcementService.deleteAnnouncement(id, req.fac, req.user.id));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('deleteAnnouncement error:', err);
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
}

async function listCodingProfiles(req, res) {
  try {
    res.json(await codingProfileService.listCodingProfiles(req.fac, req.query));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('listCodingProfiles error:', err);
    res.status(500).json({ error: 'Failed to load coding profiles' });
  }
}

async function updateCodingProfile(req, res) {
  try {
    res.json(await codingProfileService.upsertCodingProfile(req.params.studentId, req.body || {}, req.fac));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('updateCodingProfile error:', err);
    res.status(500).json({ error: 'Failed to save coding profile' });
  }
}

async function syncCodingProfile(req, res) {
  try {
    res.json(await codingProfileService.syncCodingProfile(req.params.studentId, req.body || {}, req.fac));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('syncCodingProfile error:', err);
    res.status(500).json({ error: 'Failed to sync coding profile' });
  }
}

async function importCodingProfiles(req, res) {
  try {
    res.json(await codingProfileService.importCodingProfilesCsv(req.body?.csv || '', req.fac));
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('importCodingProfiles error:', err);
    res.status(500).json({ error: 'Failed to import coding profiles' });
  }
}

async function exportCodingProfilesCsv(req, res) {
  try {
    const csv = await codingProfileService.exportCodingProfilesCsv(req.fac, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="coding-profiles.csv"');
    res.send(csv);
  } catch (err) {
    if (err?.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('exportCodingProfilesCsv error:', err);
    res.status(500).json({ error: 'Failed to export CSV' });
  }
}

function getMyIp(req, res) {
  res.json({ ip: clientIp(req) });
}

module.exports = {
  getOverview,
  getStudentAudit,
  updateStudent,
  uploadStudentPhoto,
  resetStudent,
  deleteStudent,
  listAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  listCodingProfiles,
  updateCodingProfile,
  syncCodingProfile,
  importCodingProfiles,
  exportCodingProfilesCsv,
  getQuestionBank,
  getQuestions,
  getQuestionDetail,
  getQuestionTemplateExample,
  importQuestionsTemplate,
  copyQuestion,
  checkQuestion,
  generateFunctionTests,
  runFacultySnippet,
  listVideos,
  createVideo,
  updateVideo,
  deleteVideo,
  listSyllabus,
  addSyllabusItem,
  updateSyllabusItem,
  deleteSyllabusItem,
  listChallenges,
  createChallenge,
  updateChallenge,
  deleteChallenge,
  exportChallenge,
  importChallengesFromFile,
  getChallengeSubmissions,
  acceptSubmission,
  getCopyCheckReport,
  dismissSimilarityPair,
  undismissSimilarityPair,
  suggestEdgeCases,
  createQuestion,
  deleteQuestion,
  createTopic,
  deleteTopic,
  getClasses,
  createClass,
  updateClass,
  getClassStudents,
  getClassReps,
  assignClassRep,
  removeClassRep,
  importStudents,
  getFacultyExams,
  createFacultyExam,
  closeFacultyExam,
  deleteFacultyExam,
  getMyIp
};
