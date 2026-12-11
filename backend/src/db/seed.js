'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database with default users and class...');
  const hash = await bcrypt.hash('Password@123', 10);

  // 1. Create default Class
  const defaultClass = await prisma.class.upsert({
    where: { code: 'AI-2026-A' },
    update: {},
    create: {
      code: 'AI-2026-A',
      name: 'B.Tech AI - III Year - Section A',
      dept: 'Artificial Intelligence',
      year: 3,
      sec: 'A',
      ay: '2026-27',
      institution: 'Campus Ready College'
    }
  });

  // 2. Admin Faculty
  const faculty = await prisma.user.upsert({
    where: { reg_no: 'FACULTY001' },
    update: { password_hash: hash, is_admin: true, active: true },
    create: {
      reg_no: 'FACULTY001',
      display_name: 'Dr. Jane Smith (Admin)',
      role: 'faculty',
      password_hash: hash,
      must_change_password: false,
      is_admin: true,
      active: true
    }
  });

  // 3. Student
  const student = await prisma.user.upsert({
    where: { reg_no: 'STUDENT001' },
    update: { password_hash: hash, class_id: defaultClass.id, active: true },
    create: {
      reg_no: 'STUDENT001',
      display_name: 'Alex Johnson',
      role: 'student',
      password_hash: hash,
      must_change_password: false,
      is_admin: false,
      active: true,
      class_id: defaultClass.id
    }
  });

  // 4. Progress for student
  await prisma.progress.upsert({
    where: { user_id: student.id },
    update: {},
    create: {
      user_id: student.id,
      xp: 120,
      attempts: 4,
      streak: 2,
      best_streak: 3
    }
  });

  // 5. Seed Tracks, Topics & Questions if not already populated
  const qCount = await prisma.question.count();
  if (qCount === 0) {
    console.log('Seeding initial question bank from bank_seed.json...');
    const bankSeed = require('./bank_seed.json');

    for (const t of bankSeed.tracks || []) {
      await prisma.track.upsert({
        where: { id: t.id },
        update: { name: t.name, icon: t.icon, blurb: t.blurb || null },
        create: { id: t.id, name: t.name, icon: t.icon, blurb: t.blurb || null }
      });
    }

    for (const t of bankSeed.topics || []) {
      await prisma.topic.upsert({
        where: { id: t.id },
        update: { name: t.name, icon: t.icon, track_id: t.track || 'programming', notes: t.notes || [] },
        create: { id: t.id, name: t.name, icon: t.icon, track_id: t.track || 'programming', notes: t.notes || [] }
      });
    }

    for (const it of bankSeed.items || []) {
      const isMcq = it.type === 'mcq';
      await prisma.question.upsert({
        where: { slug: it.id },
        update: {
          title: it.title,
          type: it.type,
          question: String(it.statement || it.q || ''),
          code: it.code || it.starter || '',
          options: isMcq ? it.options || [] : null,
          answer: isMcq && it.answer !== undefined ? String(it.answer) : null,
          hint: it.hint || '',
          explain: it.explain || '',
          topic: it.topic || 'custom',
          level: Math.min(3, Math.max(1, it.level || 1)),
          interview: Boolean(it.interview),
          active: true,
          samples: !isMcq ? it.samples || [] : null,
          tests: !isMcq ? it.tests || [] : null,
          solution: !isMcq ? it.solution || '' : null,
          lang: !isMcq ? it.solutionLang || 'c' : null
        },
        create: {
          slug: it.id,
          title: it.title,
          type: it.type,
          question: String(it.statement || it.q || ''),
          code: it.code || it.starter || '',
          options: isMcq ? it.options || [] : null,
          answer: isMcq && it.answer !== undefined ? String(it.answer) : null,
          hint: it.hint || '',
          explain: it.explain || '',
          topic: it.topic || 'custom',
          level: Math.min(3, Math.max(1, it.level || 1)),
          interview: Boolean(it.interview),
          active: true,
          samples: !isMcq ? it.samples || [] : null,
          tests: !isMcq ? it.tests || [] : null,
          solution: !isMcq ? it.solution || '' : null,
          lang: !isMcq ? it.solutionLang || 'c' : null
        }
      });
    }
    console.log(`Seeded ${bankSeed.items?.length || 0} questions into PostgreSQL.`);
  }

  console.log('Seeded successfully:');
  console.log(`- Faculty: FACULTY001 / Password@123 (Admin)`);
  console.log(`- Student: STUDENT001 / Password@123 (Class: ${defaultClass.code})`);
  console.log(`- Question Bank: ${await prisma.question.count()} questions available in PostgreSQL`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
