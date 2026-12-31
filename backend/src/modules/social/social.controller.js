'use strict';
const prisma = require('../../db/prisma');
const socialService = require('./social.service');
const { limited } = require('../../middlewares/rateLimiter');
const { facultyInfo } = require('../../middlewares/role.middleware');
const { bust, bustPrefix } = require('../../db/cache');

async function resolveActiveFaculty(user) {
  if (!user || user.role !== 'faculty') return { ok: false, admin: false, classes: [] };
  return facultyInfo(user.id);
}

function canFacultyAccessClass(fac, classId) {
  if (!fac?.ok) return false;
  if (fac.admin) return true;
  if (classId === null || classId === undefined || classId === '') return false;
  return Array.isArray(fac.classes) && fac.classes.includes(Number(classId));
}

const lastPulse = new Map();

async function pulse(req, res) {
  try {
    const now = Date.now();
    if (now - (lastPulse.get(req.user.id) || 0) > 50000) {
      lastPulse.set(req.user.id, now);
      await prisma.progress.upsert({
        where: { user_id: req.user.id },
        update: { last_seen: new Date() },
        create: { user_id: req.user.id, last_seen: new Date() }
      });
    }

    const rows = await socialService.getClassBoard(req.user.cls);
    const me = rows.find((r) => r.user_id === req.user.id);
    res.json({
      top: rows.slice(0, 5).map(socialService.publicRow),
      me: me ? socialService.publicRow(me) : null,
      online: rows.filter((r) => r.online).length
    });
  } catch (err) {
    console.error('[socialController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function getLeaderboard(req, res) {
  try {
    const rows = await socialService.getClassBoard(req.user.cls);
    const me = rows.find((r) => r.user_id === req.user.id);
    res.json({
      top: rows.slice(0, 50).map(socialService.publicRow),
      me: me ? socialService.publicRow(me) : null,
      online: rows.filter((r) => r.online).length,
      updated: new Date().toISOString()
    });
  } catch (err) {
    console.error('[socialController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

async function recordEvent(req, res) {
  try {
    const { type, activity_id = '' } = req.body || {};
    const allowed = [
      'paste',
      'copy-blocked',
      'clipboard',
      'fullscreen-exit',
      'tab-hidden',
      'tab-visible',
      'tab-switch',
      'window-blur',
      'window-focus',
      'split-screen',
      'devtools',
      'multi-tab',
      'multi-monitor',
      'shortcut',
      'navigation',
      'lesson-open',
      'mock-start',
      'mock-finish'
    ];
    if (!allowed.includes(type)) return res.status(400).json({ error: 'Invalid event' });
    if (limited('ev:' + req.user.id, 120, 3600000)) return res.json({ ok: true });

    await prisma.event.create({
      data: {
        user_id: req.user.id,
        type,
        activity_id: String(activity_id).slice(0, 80),
        metadata: {}
      }
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('[socialController error]', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

const ALLOWED_CATEGORIES = new Set(['dsa', 'placements', 'core-cs', 'doubt', 'general']);

function formatAuthor(a) {
  return {
    id: a.id,
    name: a.display_name || a.reg_no,
    reg_no: a.reg_no,
    role: a.role
  };
}

async function listDiscussions(req, res) {
  try {
    const category = String(req.query.category || 'all').toLowerCase();
    const q = String(req.query.q || '').trim();

    const where = {};
    if (category !== 'all' && ALLOWED_CATEGORIES.has(category)) {
      where.category = category;
    }
    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { body: { contains: q, mode: 'insensitive' } }
      ];
    }

    const rows = await prisma.discussion.findMany({
      where,
      orderBy: [{ pinned: 'desc' }, { created_at: 'desc' }],
      take: 100,
      include: {
        author: { select: { id: true, display_name: true, reg_no: true, role: true } },
        _count: { select: { replies: true, votes: true } },
        votes: { where: { user_id: req.user.id }, select: { id: true } }
      }
    });

    const fac = await resolveActiveFaculty(req.user);
    const items = rows.map((d) => ({
      id: d.id,
      title: d.title,
      body: d.body,
      category: d.category,
      topic_id: d.topic_id,
      pinned: d.pinned,
      created_at: d.created_at,
      updated_at: d.updated_at,
      author: formatAuthor(d.author),
      replyCount: d._count.replies,
      voteCount: d._count.votes,
      upvoted: d.votes.length > 0,
      canDelete: d.user_id === req.user.id || fac.ok
    }));

    res.json({ items });
  } catch (err) {
    console.error('listDiscussions error:', err);
    res.status(500).json({ error: 'Failed to load discussions' });
  }
}

async function getDiscussion(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid discussion id' });

    const d = await prisma.discussion.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, display_name: true, reg_no: true, role: true } },
        _count: { select: { replies: true, votes: true } },
        votes: { where: { user_id: req.user.id }, select: { id: true } },
        replies: {
          orderBy: { created_at: 'asc' },
          include: {
            author: { select: { id: true, display_name: true, reg_no: true, role: true } }
          }
        }
      }
    });

    if (!d) return res.status(404).json({ error: 'Discussion not found' });

    const fac = await resolveActiveFaculty(req.user);

    res.json({
      id: d.id,
      title: d.title,
      body: d.body,
      category: d.category,
      topic_id: d.topic_id,
      pinned: d.pinned,
      created_at: d.created_at,
      updated_at: d.updated_at,
      author: formatAuthor(d.author),
      replyCount: d._count.replies,
      voteCount: d._count.votes,
      upvoted: d.votes.length > 0,
      canDelete: d.user_id === req.user.id || fac.ok,
      replies: d.replies.map((r) => ({
        id: r.id,
        body: r.body,
        created_at: r.created_at,
        author: formatAuthor(r.author),
        canDelete: r.user_id === req.user.id || fac.ok
      }))
    });
  } catch (err) {
    console.error('getDiscussion error:', err);
    res.status(500).json({ error: 'Failed to load discussion' });
  }
}

async function createDiscussion(req, res) {
  try {
    if (limited('disc:' + req.user.id, 15, 3600000)) {
      return res.status(429).json({ error: 'Too many discussions posted recently. Please wait a bit.' });
    }
    const title = String(req.body?.title || '').trim();
    const body = String(req.body?.body || '').trim();
    const rawCat = String(req.body?.category || 'general').toLowerCase();
    const category = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : 'general';
    const topic_id = req.body?.topic_id ? String(req.body.topic_id).trim().slice(0, 60) : null;

    if (title.length < 4 || title.length > 160) {
      return res.status(400).json({ error: 'Title must be between 4 and 160 characters.' });
    }
    if (body.length < 8 || body.length > 5000) {
      return res.status(400).json({ error: 'Post body must be between 8 and 5000 characters.' });
    }

    const created = await prisma.discussion.create({
      data: {
        user_id: req.user.id,
        title,
        body,
        category,
        topic_id: topic_id || null,
        pinned: false
      },
      include: {
        author: { select: { id: true, display_name: true, reg_no: true, role: true } }
      }
    });

    res.status(201).json({
      id: created.id,
      title: created.title,
      body: created.body,
      category: created.category,
      topic_id: created.topic_id,
      pinned: created.pinned,
      created_at: created.created_at,
      updated_at: created.updated_at,
      author: formatAuthor(created.author),
      replyCount: 0,
      voteCount: 0,
      upvoted: false,
      canDelete: true,
      replies: []
    });
  } catch (err) {
    console.error('createDiscussion error:', err);
    res.status(500).json({ error: 'Failed to create discussion' });
  }
}

async function createReply(req, res) {
  try {
    if (limited('reply:' + req.user.id, 40, 3600000)) {
      return res.status(429).json({ error: 'Too many replies posted recently. Please wait a bit.' });
    }
    const discussionId = Number(req.params.id);
    if (!Number.isInteger(discussionId) || discussionId <= 0) {
      return res.status(400).json({ error: 'Invalid discussion id' });
    }
    const body = String(req.body?.body || '').trim();
    if (body.length < 2 || body.length > 3000) {
      return res.status(400).json({ error: 'Reply must be between 2 and 3000 characters.' });
    }

    const exists = await prisma.discussion.findUnique({ where: { id: discussionId }, select: { id: true } });
    if (!exists) return res.status(404).json({ error: 'Discussion not found' });

    const reply = await prisma.discussionReply.create({
      data: {
        discussion_id: discussionId,
        user_id: req.user.id,
        body
      },
      include: {
        author: { select: { id: true, display_name: true, reg_no: true, role: true } }
      }
    });

    res.status(201).json({
      id: reply.id,
      body: reply.body,
      created_at: reply.created_at,
      author: formatAuthor(reply.author),
      canDelete: true
    });
  } catch (err) {
    console.error('createReply error:', err);
    res.status(500).json({ error: 'Failed to post reply' });
  }
}

async function toggleVote(req, res) {
  try {
    const discussionId = Number(req.params.id);
    if (!Number.isInteger(discussionId) || discussionId <= 0) {
      return res.status(400).json({ error: 'Invalid discussion id' });
    }

    const existing = await prisma.discussionVote.findUnique({
      where: { discussion_id_user_id: { discussion_id: discussionId, user_id: req.user.id } }
    });

    let upvoted = false;
    if (existing) {
      await prisma.discussionVote.delete({ where: { id: existing.id } });
      upvoted = false;
    } else {
      await prisma.discussionVote.create({
        data: { discussion_id: discussionId, user_id: req.user.id }
      });
      upvoted = true;
    }

    const voteCount = await prisma.discussionVote.count({ where: { discussion_id: discussionId } });
    res.json({ upvoted, voteCount });
  } catch (err) {
    console.error('toggleVote error:', err);
    res.status(500).json({ error: 'Failed to toggle vote' });
  }
}

async function deleteDiscussion(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid discussion id' });

    const d = await prisma.discussion.findUnique({ where: { id }, select: { id: true, user_id: true } });
    if (!d) return res.status(404).json({ error: 'Discussion not found' });

    const fac = await resolveActiveFaculty(req.user);
    if (d.user_id !== req.user.id && !fac.ok) {
      return res.status(403).json({ error: 'You can only delete your own discussions.' });
    }

    await prisma.discussion.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    console.error('deleteDiscussion error:', err);
    res.status(500).json({ error: 'Failed to delete discussion' });
  }
}

async function deleteReply(req, res) {
  try {
    const discussionId = Number(req.params.id);
    const replyId = Number(req.params.replyId);
    if (!Number.isInteger(discussionId) || discussionId <= 0) {
      return res.status(400).json({ error: 'Invalid discussion id' });
    }
    if (!Number.isInteger(replyId) || replyId <= 0) {
      return res.status(400).json({ error: 'Invalid reply id' });
    }

    const r = await prisma.discussionReply.findUnique({
      where: { id: replyId },
      select: { id: true, user_id: true, discussion_id: true }
    });
    if (!r || r.discussion_id !== discussionId) {
      return res.status(404).json({ error: 'Reply not found' });
    }

    const fac = await resolveActiveFaculty(req.user);
    if (r.user_id !== req.user.id && !fac.ok) {
      return res.status(403).json({ error: 'You can only delete your own replies.' });
    }

    await prisma.discussionReply.delete({ where: { id: replyId } });
    res.json({ ok: true });
  } catch (err) {
    console.error('deleteReply error:', err);
    res.status(500).json({ error: 'Failed to delete reply' });
  }
}

const ALLOWED_CONTRIB_KINDS = new Set(['coding', 'mcq', 'bug']);

function formatContribution(c, reqUser, isActiveFac = false) {
  return {
    id: c.id,
    kind: c.kind,
    title: c.title,
    topic: c.topic,
    level: c.level,
    company_tag: c.company_tag,
    statement: c.statement,
    sample_input: c.sample_input,
    sample_out: c.sample_out,
    options: Array.isArray(c.options) ? c.options : null,
    answer_index: c.answer_index,
    hint: c.hint,
    solution: c.solution,
    status: c.status,
    review_note: c.review_note,
    created_at: c.created_at,
    updated_at: c.updated_at,
    author: c.author ? formatAuthor(c.author) : null,
    canWithdraw: (c.user_id === reqUser.id && c.status === 'pending') || isActiveFac
  };
}

async function listContributions(req, res) {
  try {
    const fac = await resolveActiveFaculty(req.user);
    const where = fac.ok
      ? fac.admin
        ? {}
        : { OR: [{ user_id: req.user.id }, { author: { class_id: { in: fac.classes || [] } } }] }
      : { user_id: req.user.id };

    const rows = await prisma.contribution.findMany({
      where,
      orderBy: { created_at: 'desc' },
      take: 100,
      include: {
        author: { select: { id: true, display_name: true, reg_no: true, role: true } }
      }
    });

    const items = rows.map((r) => formatContribution(r, req.user, fac.ok));
    const summary = {
      total: items.length,
      pending: items.filter((i) => i.status === 'pending').length,
      approved: items.filter((i) => i.status === 'approved').length,
      rejected: items.filter((i) => i.status === 'rejected').length
    };

    res.json({ items, summary, canReview: fac.ok });
  } catch (err) {
    console.error('listContributions error:', err);
    res.status(500).json({ error: 'Failed to load contributions' });
  }
}

async function createContribution(req, res) {
  try {
    if (limited('contrib:' + req.user.id, 15, 3600000)) {
      return res.status(429).json({ error: 'Too many submissions recently. Please wait before submitting again.' });
    }

    const rawKind = String(req.body?.kind || 'coding').toLowerCase();
    const kind = ALLOWED_CONTRIB_KINDS.has(rawKind) ? rawKind : 'coding';
    const title = String(req.body?.title || '').trim();
    const topic = String(req.body?.topic || 'arrays').trim().slice(0, 50) || 'arrays';
    const level = Math.min(3, Math.max(1, Number(req.body?.level) || 2));
    const company_tag = req.body?.company_tag ? String(req.body.company_tag).trim().slice(0, 60) : null;
    const statement = String(req.body?.statement || '').trim();
    const sample_input = req.body?.sample_input ? String(req.body.sample_input).slice(0, 2000) : null;
    const sample_out = req.body?.sample_out ? String(req.body.sample_out).slice(0, 2000) : null;
    const hint = req.body?.hint ? String(req.body.hint).trim().slice(0, 1000) : null;
    const solution = req.body?.solution ? String(req.body.solution).slice(0, 8000) : null;

    if (title.length < 4 || title.length > 160) {
      return res.status(400).json({ error: 'Title must be between 4 and 160 characters.' });
    }
    if (statement.length < 10 || statement.length > 5000) {
      return res.status(400).json({ error: 'Problem statement / description must be at least 10 characters.' });
    }

    let options = null;
    let answer_index = null;
    if (kind === 'mcq') {
      const rawOpts = Array.isArray(req.body?.options) ? req.body.options.map((o) => String(o || '').trim()) : [];
      if (rawOpts.length < 2 || rawOpts.some((o) => !o)) {
        return res.status(400).json({ error: 'Please fill in all MCQ options.' });
      }
      const ans = Number(req.body?.answer_index);
      if (!Number.isInteger(ans) || ans < 0 || ans >= rawOpts.length) {
        return res.status(400).json({ error: 'Please select a valid correct MCQ option.' });
      }
      options = rawOpts;
      answer_index = ans;
    }

    const created = await prisma.contribution.create({
      data: {
        user_id: req.user.id,
        kind,
        title,
        topic,
        level,
        company_tag,
        statement,
        sample_input,
        sample_out,
        options,
        answer_index,
        hint,
        solution,
        status: 'pending'
      },
      include: {
        author: { select: { id: true, display_name: true, reg_no: true, role: true } }
      }
    });

    res.status(201).json(formatContribution(created, req.user));
  } catch (err) {
    console.error('createContribution error:', err);
    res.status(500).json({ error: 'Failed to submit contribution' });
  }
}

async function reviewContribution(req, res) {
  try {
    const fac = req.fac || (await resolveActiveFaculty(req.user));
    if (!fac.ok) {
      return res.status(403).json({ error: 'Only active faculty can review contributions.' });
    }
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid contribution id' });

    const nextStatus = String(req.body?.status || '').toLowerCase();
    if (!['approved', 'rejected', 'pending'].includes(nextStatus)) {
      return res.status(400).json({ error: 'Status must be approved, rejected, or pending.' });
    }
    const review_note = req.body?.review_note ? String(req.body.review_note).trim().slice(0, 1000) : null;

    const existing = await prisma.contribution.findUnique({
      where: { id },
      include: { author: { select: { class_id: true } } }
    });
    if (!existing) return res.status(404).json({ error: 'Contribution not found' });

    if (!fac.admin && existing.user_id !== req.user.id && !canFacultyAccessClass(fac, existing.author?.class_id)) {
      return res.status(403).json({ error: 'You do not have permission to review this contribution.' });
    }

    const updated = await prisma.contribution.update({
      where: { id },
      data: {
        status: nextStatus,
        review_note,
        reviewed_by: req.user.id
      },
      include: {
        author: { select: { id: true, display_name: true, reg_no: true, role: true } }
      }
    });

    // If newly approved, publish coding/MCQ question into bank and reward contributor +25 XP
    if (existing.status !== 'approved' && nextStatus === 'approved') {
      if (existing.kind === 'coding' || existing.kind === 'mcq') {
        const slug = `contrib-${existing.id}-${Date.now().toString(36)}`;
        const isMcq = existing.kind === 'mcq';
        const publishedClassId = fac.admin ? null : (existing.author?.class_id ?? null);
        await prisma.question
          .create({
            data: {
              slug,
              title: existing.title,
              type: isMcq ? 'mcq' : 'code',
              question: existing.statement,
              code: isMcq ? '' : '#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n',
              options: isMcq ? existing.options || [] : null,
              answer: isMcq && existing.answer_index !== null ? String(existing.answer_index) : null,
              hint: existing.hint || '',
              explain: existing.hint || '',
              topic: existing.topic || 'arrays',
              level: existing.level || 2,
              interview: true,
              active: true,
              class_id: publishedClassId,
              created_by: req.user.id,
              samples:
                !isMcq && (existing.sample_input || existing.sample_out)
                  ? [{ in: existing.sample_input || '', out: existing.sample_out || '' }]
                  : !isMcq
                    ? []
                    : null,
              tests:
                !isMcq && (existing.sample_input || existing.sample_out)
                  ? [{ in: existing.sample_input || '', out: existing.sample_out || '' }]
                  : !isMcq
                    ? []
                    : null,
              solution: !isMcq ? existing.solution || '' : null,
              lang: !isMcq ? 'c' : null
            }
          })
          .catch(() => {});
      }

      await prisma.progress
        .upsert({
          where: { user_id: existing.user_id },
          update: { xp: { increment: 25 } },
          create: { user_id: existing.user_id, xp: 25, completed: [], attempts: 0, streak: 0, best_streak: 0 }
        })
        .catch(() => {});

      bust('board', 'topics', 'tracks');
      bustPrefix('items:', 'publicItems:', 'summaryItems:', 'faculty:overview:');
    }

    res.json(formatContribution(updated, req.user, fac.ok));
  } catch (err) {
    console.error('reviewContribution error:', err);
    res.status(500).json({ error: 'Failed to review contribution' });
  }
}

async function deleteContribution(req, res) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid contribution id' });

    const existing = await prisma.contribution.findUnique({
      where: { id },
      include: { author: { select: { class_id: true } } }
    });
    if (!existing) return res.status(404).json({ error: 'Contribution not found' });

    const isOwnerPending = existing.user_id === req.user.id && existing.status === 'pending';
    const fac = await resolveActiveFaculty(req.user);
    const isAuthorizedFaculty =
      fac.ok && (fac.admin || existing.user_id === req.user.id || canFacultyAccessClass(fac, existing.author?.class_id));

    if (!isOwnerPending && !isAuthorizedFaculty) {
      return res.status(403).json({ error: 'You can only withdraw your own pending submissions.' });
    }

    await prisma.contribution.delete({ where: { id } });
    res.json({ ok: true });
  } catch (err) {
    console.error('deleteContribution error:', err);
    res.status(500).json({ error: 'Failed to delete contribution' });
  }
}

module.exports = {
  pulse,
  getLeaderboard,
  recordEvent,
  listDiscussions,
  getDiscussion,
  createDiscussion,
  createReply,
  toggleVote,
  deleteDiscussion,
  deleteReply,
  listContributions,
  createContribution,
  reviewContribution,
  deleteContribution
};
