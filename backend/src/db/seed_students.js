'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

// First and last names for realistic student generation
const FIRST_NAMES = [
  'Aarav', 'Aditi', 'Advait', 'Akash', 'Ananya', 'Anik', 'Anushka', 'Arjun', 'Arya', 'Aryan',
  'Avani', 'Ayush', 'Bhavya', 'Chirag', 'Dev', 'Diya', 'Divyansh', 'Gauri', 'Harsh', 'Isha',
  'Ishaan', 'Kabir', 'Kavya', 'Khushi', 'Krishna', 'Madhav', 'Manan', 'Meera', 'Mohit', 'Nakul',
  'Neha', 'Nikhil', 'Nisha', 'Parth', 'Pranav', 'Pranay', 'Prisha', 'Rahul', 'Rhea', 'Rishi',
  'Rohan', 'Roshni', 'Sahil', 'Sakshi', 'Sameer', 'Sana', 'Sarthak', 'Shaurya', 'Shiv', 'Shreya',
  'Siddharth', 'Simran', 'Sneha', 'Tanvi', 'Tarun', 'Utkarsh', 'Varun', 'Vedant', 'Vidya', 'Vikram',
  'Yash', 'Zoya', 'Aditya', 'Amit', 'Ankit', 'Deepak', 'Gaurav', 'Manish', 'Pooja', 'Priya',
  'Rajesh', 'Sandeep', 'Sanjay', 'Sunil', 'Suresh', 'Swati', 'Vikas', 'Vishal', 'Alok', 'Ashok'
];

const LAST_NAMES = [
  'Agarwal', 'Banerjee', 'Bhat', 'Bose', 'Chauhan', 'Chopra', 'Das', 'Deshmukh', 'Dutta', 'Gupta',
  'Iyer', 'Jadhav', 'Jain', 'Joshi', 'Kapoor', 'Khan', 'Kulkarni', 'Kumar', 'Malhotra', 'Mehta',
  'Mishra', 'Mukherjee', 'Nair', 'Patel', 'Patil', 'Prasad', 'Rao', 'Reddy', 'Roy', 'Saxena',
  'Sen', 'Shah', 'Sharma', 'Shukla', 'Singh', 'Sinha', 'Srivastava', 'Tiwari', 'Tomar', 'Varma',
  'Verma', 'Yadav', 'Menon', 'Nambiar', 'Pillai', 'Ranganathan', 'Shetty', 'Pawar', 'More', 'Kadam'
];

const COLLEGES = [
  'Hindustan Institute of Technology & Science',
  'IIT Madras',
  'BITS Pilani',
  'NIT Trichy',
  'VIT Vellore',
  'SRM Institute of Science & Technology'
];

const SECTIONS = ['A', 'B', 'C', 'CSE-1', 'AI-DS'];

// Helper for random items
const sample = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

async function seedStudents() {
  console.log('🚀 Starting Student Data Seeder (Up to 200 students across all categories)...');

  // Ensure default classes exist
  const classes = await Promise.all([
    prisma.class.upsert({
      where: { code: 'AI-2026-A' },
      update: {},
      create: {
        code: 'AI-2026-A',
        name: 'B.Tech AI & Data Science - III Year - Sec A',
        dept: 'Artificial Intelligence',
        year: 3,
        sec: 'A',
        ay: '2026-27',
        institution: 'Hindustan Institute of Technology & Science'
      }
    }),
    prisma.class.upsert({
      where: { code: 'CSE-2025-A' },
      update: {},
      create: {
        code: 'CSE-2025-A',
        name: 'B.Tech Computer Science - IV Year - Sec A',
        dept: 'Computer Science & Engineering',
        year: 4,
        sec: 'A',
        ay: '2026-27',
        institution: 'Hindustan Institute of Technology & Science'
      }
    }),
    prisma.class.upsert({
      where: { code: 'IT-2027-B' },
      update: {},
      create: {
        code: 'IT-2027-B',
        name: 'B.Tech Information Technology - II Year - Sec B',
        dept: 'Information Technology',
        year: 2,
        sec: 'B',
        ay: '2026-27',
        institution: 'Hindustan Institute of Technology & Science'
      }
    })
  ]);

  console.log(`✓ Active classes ready: ${classes.map((c) => c.code).join(', ')}`);

  // Fetch all questions from database across all 17 topics
  const allQuestions = await prisma.question.findMany({
    select: { id: true, slug: true, topic: true, type: true, level: true }
  });

  if (allQuestions.length === 0) {
    console.error('❌ No questions found in cq_questions. Please run npm run db:seed first.');
    process.exit(1);
  }

  console.log(`✓ Loaded ${allQuestions.length} practice questions across all categories.`);

  // Group questions by topic for realistic category coverage
  const questionsByTopic = {};
  for (const q of allQuestions) {
    if (!questionsByTopic[q.topic]) questionsByTopic[q.topic] = [];
    questionsByTopic[q.topic].push(q.slug);
  }

  const topicKeys = Object.keys(questionsByTopic);
  console.log(`✓ Categories available (${topicKeys.length}): ${topicKeys.join(', ')}`);

  // Common password hash for all students (Password@123)
  const defaultPasswordHash = await bcrypt.hash('Password@123', 10);

  const TARGET_STUDENT_COUNT = 200;
  console.log(`Generating ${TARGET_STUDENT_COUNT} student accounts with diverse metrics...`);

  const createdStudents = [];
  const now = Date.now();

  for (let i = 1; i <= TARGET_STUDENT_COUNT; i++) {
    const padded = String(i).padStart(4, '0');
    const regNo = `RA241270101${padded}`;
    const firstName = sample(FIRST_NAMES);
    const lastName = sample(LAST_NAMES);
    const fullName = `${firstName} ${lastName}`;
    const email = `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i}@college.edu`;
    const phone = `+91 98${randInt(10000000, 99999999)}`;
    const college = sample(COLLEGES);
    const assignedClass = classes[(i - 1) % classes.length];
    const year = assignedClass.year || randInt(1, 4);
    const section = assignedClass.sec || sample(SECTIONS);

    // Performance tiers:
    // Top 15% (Rank 1-30): High XP (900-1800), 40-75 solved, 12-25 streak
    // Mid 45% (Rank 31-120): Moderate XP (350-850), 18-38 solved, 4-11 streak
    // Intermediate 25% (Rank 121-170): Developing XP (120-340), 6-16 solved, 1-3 streak
    // Beginner 15% (Rank 171-200): Fresh learners (20-110), 1-5 solved, 0-1 streak
    let solvedTarget = 0;
    let streak = 0;
    let bestStreak = 0;
    let xp = 0;

    if (i <= 30) {
      solvedTarget = randInt(45, 80);
      streak = randInt(10, 24);
      bestStreak = Math.max(streak, randInt(18, 30));
    } else if (i <= 120) {
      solvedTarget = randInt(18, 42);
      streak = randInt(3, 10);
      bestStreak = Math.max(streak, randInt(6, 15));
    } else if (i <= 170) {
      solvedTarget = randInt(6, 17);
      streak = randInt(1, 4);
      bestStreak = Math.max(streak, randInt(2, 6));
    } else {
      solvedTarget = randInt(1, 5);
      streak = randInt(0, 1);
      bestStreak = Math.max(streak, randInt(1, 2));
    }

    // Select solved question slugs across topics
    const completedSlugs = new Set();
    const categoriesToSample = [...topicKeys].sort(() => 0.5 - Math.random());

    for (const cat of categoriesToSample) {
      if (completedSlugs.size >= solvedTarget) break;
      const catSlugs = questionsByTopic[cat] || [];
      const numFromCat = randInt(1, Math.min(catSlugs.length, 5));
      for (let s = 0; s < numFromCat && completedSlugs.size < solvedTarget; s++) {
        completedSlugs.add(catSlugs[s % catSlugs.length]);
      }
    }

    const completedList = Array.from(completedSlugs);
    xp = completedList.length * 20 + streak * 10 + randInt(5, 45);
    const attemptsCount = completedList.length + randInt(2, 12);

    // Activity recency
    const isOnlineNow = i <= 25 || (i % 6 === 0);
    const lastSeenDate = isOnlineNow ? new Date(now - randInt(5000, 75000)) : new Date(now - randInt(3600000, 86400000 * 4));
    const lastActiveDate = new Date(now - randInt(0, 86400000 * 3));

    // Upsert User
    const user = await prisma.user.upsert({
      where: { reg_no: regNo },
      update: {
        display_name: fullName,
        email,
        phone,
        college,
        year,
        section,
        class_id: assignedClass.id,
        active: true,
        last_login_at: lastSeenDate
      },
      create: {
        reg_no: regNo,
        display_name: fullName,
        email,
        phone,
        college,
        year,
        section,
        password_hash: defaultPasswordHash,
        role: 'student',
        must_change_password: false,
        active: true,
        class_id: assignedClass.id,
        last_login_at: lastSeenDate
      }
    });

    // Upsert Progress
    await prisma.progress.upsert({
      where: { user_id: user.id },
      update: {
        xp,
        completed: completedList,
        attempts: attemptsCount,
        streak,
        best_streak: bestStreak,
        last_active_date: lastActiveDate,
        last_seen: lastSeenDate
      },
      create: {
        user_id: user.id,
        xp,
        completed: completedList,
        attempts: attemptsCount,
        streak,
        best_streak: bestStreak,
        last_active_date: lastActiveDate,
        last_seen: lastSeenDate
      }
    });

    createdStudents.push({
      user,
      completedList,
      xp,
      streak
    });

    if (i % 50 === 0 || i === TARGET_STUDENT_COUNT) {
      console.log(`  → Processed ${i}/${TARGET_STUDENT_COUNT} students...`);
    }
  }

  // Seed sample recent attempts for dashboard analytics (first 40 students)
  console.log('Seeding recent student submission attempts & sandbox activity...');
  const sampleLanguages = ['c', 'cpp', 'java', 'python'];
  const sampleResults = ['accepted', 'accepted', 'accepted', 'wrong_answer'];

  for (let s = 0; s < Math.min(40, createdStudents.length); s++) {
    const { user, completedList } = createdStudents[s];
    const userQuestions = completedList.slice(0, 3);

    for (const qSlug of userQuestions) {
      const lang = sample(sampleLanguages);
      const res = sample(sampleResults);
      await prisma.attempt.create({
        data: {
          user_id: user.id,
          activity_id: qSlug,
          kind: 'code',
          source_code: `// Solution for ${qSlug} in ${lang}\n#include <stdio.h>\nint main() { return 0; }`,
          result: res,
          score: res === 'accepted' ? 10 : 0,
          paste_count: randInt(0, 2),
          lang,
          created_at: new Date(now - randInt(60000, 86400000 * 2))
        }
      }).catch(() => {});
    }

    // Add quiz and maze attempts
    await prisma.attempt.create({
      data: {
        user_id: user.id,
        activity_id: 'basics-mcq-01',
        kind: 'quiz',
        result: 'ok',
        score: 10,
        created_at: new Date(now - randInt(3600000, 86400000))
      }
    }).catch(() => {});

    await prisma.attempt.create({
      data: {
        user_id: user.id,
        activity_id: 'maze-level-1',
        kind: 'maze',
        result: 'ok',
        score: 15,
        created_at: new Date(now - randInt(1800000, 86400000 * 2))
      }
    }).catch(() => {});

    // Seed events
    await prisma.event.create({
      data: {
        user_id: user.id,
        type: 'solve',
        activity_id: userQuestions[0] || 'arr-01',
        metadata: { xp_earned: 20 },
        created_at: new Date(now - randInt(10000, 86400000))
      }
    }).catch(() => {});
  }

  // Clear cache so all leaderboards and analytics refresh immediately
  try {
    const { bust } = require('./cache');
    bust('board');
  } catch (e) {}

  console.log('\n======================================================');
  console.log(`✅ SUCCESS! Seeded ${TARGET_STUDENT_COUNT} student accounts.`);
  console.log('• Universal Student Password: Password@123');
  console.log('• Classes distributed: AI-2026-A, CSE-2025-A, IT-2027-B');
  console.log('• Categories covered: All 17 topics (DSA, Aptitude, OS, DBMS, Networks)');
  console.log('• High-score student: ' + createdStudents[0].user.reg_no + ' (' + createdStudents[0].user.display_name + ') - ' + createdStudents[0].xp + ' XP');
  console.log('======================================================\n');
}

seedStudents()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Student seeding failed:', err);
    process.exit(1);
  });
