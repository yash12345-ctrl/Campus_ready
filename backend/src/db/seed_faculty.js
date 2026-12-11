'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const sample = (arr) => arr[Math.floor(Math.random() * arr.length)];

async function seedFacultyComponents() {
  console.log('🚀 Starting Faculty Dashboard Components Seeder...');
  const now = Date.now();

  // 1. Password hash for faculty accounts (Password@123)
  const defaultPasswordHash = await bcrypt.hash('Password@123', 10);

  // 2. Seed / Ensure Institutional Classes
  console.log('1. Setting up Institutional Classes & Departments...');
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
    }),
    prisma.class.upsert({
      where: { code: 'ECE-2026-A' },
      update: {},
      create: {
        code: 'ECE-2026-A',
        name: 'B.Tech Electronics & Comm - III Year - Sec A',
        dept: 'Electronics & Communication',
        year: 3,
        sec: 'A',
        ay: '2026-27',
        institution: 'Hindustan Institute of Technology & Science'
      }
    })
  ]);

  console.log(`✓ ${classes.length} Institutional Classes available.`);

  // 3. Seed Faculty Members
  console.log('2. Provisioning Faculty Members & Admin Coordinators...');
  const facultyUsers = await Promise.all([
    prisma.user.upsert({
      where: { reg_no: 'FACULTY001' },
      update: {
        display_name: 'Dr. Jane Smith (HOD & Admin)',
        email: 'jane.smith@campusready.edu',
        phone: '+91 9876540001',
        college: 'Hindustan Institute of Technology & Science',
        is_admin: true,
        active: true,
        class_id: classes[0].id
      },
      create: {
        reg_no: 'FACULTY001',
        display_name: 'Dr. Jane Smith (HOD & Admin)',
        email: 'jane.smith@campusready.edu',
        phone: '+91 9876540001',
        college: 'Hindustan Institute of Technology & Science',
        password_hash: defaultPasswordHash,
        role: 'faculty',
        must_change_password: false,
        is_admin: true,
        active: true,
        class_id: classes[0].id
      }
    }),
    prisma.user.upsert({
      where: { reg_no: 'FACULTY002' },
      update: {
        display_name: 'Prof. Rajesh Sharma (DSA Lead)',
        email: 'rajesh.sharma@campusready.edu',
        phone: '+91 9876540002',
        college: 'Hindustan Institute of Technology & Science',
        is_admin: false,
        active: true,
        class_id: classes[1].id
      },
      create: {
        reg_no: 'FACULTY002',
        display_name: 'Prof. Rajesh Sharma (DSA Lead)',
        email: 'rajesh.sharma@campusready.edu',
        phone: '+91 9876540002',
        college: 'Hindustan Institute of Technology & Science',
        password_hash: defaultPasswordHash,
        role: 'faculty',
        must_change_password: false,
        is_admin: false,
        active: true,
        class_id: classes[1].id
      }
    }),
    prisma.user.upsert({
      where: { reg_no: 'FACULTY003' },
      update: {
        display_name: 'Dr. Meera Iyer (Systems & Networks)',
        email: 'meera.iyer@campusready.edu',
        phone: '+91 9876540003',
        college: 'Hindustan Institute of Technology & Science',
        is_admin: false,
        active: true,
        class_id: classes[2].id
      },
      create: {
        reg_no: 'FACULTY003',
        display_name: 'Dr. Meera Iyer (Systems & Networks)',
        email: 'meera.iyer@campusready.edu',
        phone: '+91 9876540003',
        college: 'Hindustan Institute of Technology & Science',
        password_hash: defaultPasswordHash,
        role: 'faculty',
        must_change_password: false,
        is_admin: false,
        active: true,
        class_id: classes[2].id
      }
    })
  ]);

  console.log(`✓ ${facultyUsers.length} Faculty Members active.`);

  // 4. Link Faculty to Classes in cq_faculty_classes
  for (const fac of facultyUsers) {
    for (const cls of classes) {
      await prisma.facultyClass.upsert({
        where: {
          faculty_id_class_id: {
            faculty_id: fac.id,
            class_id: cls.id
          }
        },
        update: {},
        create: {
          faculty_id: fac.id,
          class_id: cls.id
        }
      }).catch(() => {});
    }
  }

  // 5. Seed Faculty Uploaded Questions (cq_questions with class_id and created_by)
  console.log('3. Authoring Faculty Uploaded Custom Questions...');
  const facultyCustomQuestions = [
    {
      slug: 'fac-dsa-rev-kgroup',
      title: 'Reverse Nodes in k-Group in Singly Linked List',
      type: 'code',
      question: 'Given the head of a linked list, reverse the nodes of the list k at a time, and return the modified list. If the number of nodes is not a multiple of k, left-out nodes in the end should remain as it is.',
      topic: 'pointers',
      level: 3,
      interview: true,
      class_id: classes[0].id,
      created_by: facultyUsers[0].id,
      samples: [
        { in: '1 2 3 4 5\n2', out: '2 1 4 3 5' },
        { in: '1 2 3 4 5\n3', out: '3 2 1 4 5' }
      ],
      tests: [
        { in: '1 2 3 4 5\n2', out: '2 1 4 3 5' },
        { in: '1 2 3 4 5\n3', out: '3 2 1 4 5' },
        { in: '1 2 3 4 5 6 7 8\n4', out: '4 3 2 1 8 7 6 5' }
      ],
      solution: '// Faculty Official Solution\n#include <stdio.h>\nint main() { return 0; }',
      lang: 'c'
    },
    {
      slug: 'fac-dsa-longest-pal',
      title: 'Find Longest Palindromic Substring',
      type: 'code',
      question: 'Given a string s, return the longest palindromic substring in s. Must run in O(N^2) or O(N) using expansion around center.',
      topic: 'strings',
      level: 2,
      interview: true,
      class_id: classes[0].id,
      created_by: facultyUsers[1].id,
      samples: [
        { in: 'babad', out: 'bab' },
        { in: 'cbbd', out: 'bb' }
      ],
      tests: [
        { in: 'babad', out: 'bab' },
        { in: 'cbbd', out: 'bb' },
        { in: 'racecar', out: 'racecar' }
      ],
      solution: 'def longest_palindrome(s):\n    return s',
      lang: 'python'
    },
    {
      slug: 'fac-mcq-os-banker',
      title: 'Banker’s Algorithm Deadlock Avoidance Safety Check',
      type: 'mcq',
      question: 'In an Operating System with 3 resource types (A, B, C) with instances (10, 5, 7), which data structure is used by the Banker’s algorithm to verify if granting a request leaves the system in a safe state?',
      options: [
        'Allocation Matrix & Max Matrix',
        'Available Vector, Allocation, Max, and Need Matrix',
        'Wait-For Graph adjacency list',
        'Inverted Page Table'
      ],
      answer: '1',
      explain: 'Banker’s algorithm maintains Available vector, Max matrix, Allocation matrix, and Need matrix (Need = Max - Allocation).',
      topic: 'os',
      level: 2,
      interview: true,
      class_id: classes[0].id,
      created_by: facultyUsers[2].id
    },
    {
      slug: 'fac-mcq-dbms-bplus',
      title: 'B+ Tree Indexing Node Splitting & Fanout',
      type: 'mcq',
      question: 'In a B+ Tree of order p, what is the maximum number of pointers and keys that an internal node can hold?',
      options: [
        'p pointers and p - 1 keys',
        'p - 1 pointers and p keys',
        '2p pointers and 2p keys',
        'p/2 pointers and p keys'
      ],
      answer: '0',
      explain: 'An internal node in a B+ Tree of order p has at most p child pointers and at most p - 1 keys.',
      topic: 'dbms',
      level: 2,
      interview: true,
      class_id: classes[1].id,
      created_by: facultyUsers[2].id
    },
    {
      slug: 'fac-mcq-net-tcp',
      title: 'TCP Congestion Control Fast Retransmit Trigger',
      type: 'mcq',
      question: 'What network event triggers the TCP Fast Retransmit algorithm before the retransmission timer (RTO) expires?',
      options: [
        'Receipt of 3 duplicate ACKs for the same sequence number',
        'Receipt of an ICMP destination unreachable packet',
        'A sudden drop in the receiver window (rwnd) to 0',
        'Exponential backoff timeout threshold exceeded'
      ],
      answer: '0',
      explain: 'TCP Fast Retransmit is triggered upon receiving 3 duplicate ACKs, detecting a lost packet without waiting for timeout.',
      topic: 'networks',
      level: 2,
      interview: true,
      class_id: classes[1].id,
      created_by: facultyUsers[2].id
    },
    {
      slug: 'fac-mcq-quant-work',
      title: 'Work & Time Placement Aptitude - Efficiency Comparison',
      type: 'mcq',
      question: 'A can complete a project in 12 days, while B is 50% more efficient than A. In how many days can B alone complete the same project?',
      options: ['6 days', '8 days', '9 days', '10 days'],
      answer: '1',
      explain: 'Efficiency ratio of A to B is 100 : 150 = 2 : 3. Time taken ratio is 3 : 2. Time for B = 12 * (2/3) = 8 days.',
      topic: 'quant',
      level: 1,
      interview: false,
      class_id: classes[2].id,
      created_by: facultyUsers[0].id
    }
  ];

  for (const q of facultyCustomQuestions) {
    await prisma.question.upsert({
      where: { slug: q.slug },
      update: {
        title: q.title,
        type: q.type,
        question: q.question,
        topic: q.topic,
        level: q.level,
        interview: q.interview,
        class_id: q.class_id,
        created_by: q.created_by,
        options: q.options || null,
        answer: q.answer || null,
        explain: q.explain || null,
        samples: q.samples || null,
        tests: q.tests || null,
        solution: q.solution || null,
        lang: q.lang || null,
        active: true
      },
      create: {
        slug: q.slug,
        title: q.title,
        type: q.type,
        question: q.question,
        topic: q.topic,
        level: q.level,
        interview: q.interview,
        class_id: q.class_id,
        created_by: q.created_by,
        options: q.options || null,
        answer: q.answer || null,
        explain: q.explain || null,
        samples: q.samples || null,
        tests: q.tests || null,
        solution: q.solution || null,
        lang: q.lang || null,
        active: true
      }
    });
  }

  console.log(`✓ Seeded ${facultyCustomQuestions.length} custom faculty-authored questions.`);

  // 6. Seed Faculty Created Exams
  console.log('4. Creating Faculty Exams (Live, Upcoming, and Evaluated)...');

  // Exam 1: Active Live Proctored Exam (happening now)
  const liveExam = await prisma.exam.create({
    data: {
      class_id: classes[0].id,
      title: 'Mid-Term AI-Proctored DSA Coding Assessment',
      instructions: 'Full-screen proctored assessment. Webcam gaze monitoring, face presence, and tab-switch detection active. Write code in C, C++, Java, or Python.',
      opens_at: new Date(now - 3600000), // opened 1 hour ago
      closes_at: new Date(now + 10800000), // closes in 3 hours
      duration_min: 45,
      config: {
        mcqCount: 2,
        codeCount: 2,
        topics: ['arrays', 'strings', 'pointers'],
        proctoring: { webcam: true, fullScreen: true, tabLock: true }
      },
      created_by: facultyUsers[0].id
    }
  });

  // Exam 2: Upcoming Scheduled Assessment
  const upcomingExam = await prisma.exam.create({
    data: {
      class_id: classes[0].id,
      title: 'Campus Placement Technical Screening Round 1',
      instructions: 'Placement screening for Tier-1 Tech recruiting drives. Covers OS, DBMS, Networks + 2 Medium Coding Challenges.',
      opens_at: new Date(now + 86400000), // opens tomorrow
      closes_at: new Date(now + 86400000 * 3), // closes in 3 days
      duration_min: 60,
      config: {
        mcqCount: 5,
        codeCount: 2,
        topics: ['os', 'dbms', 'networks', 'arrays']
      },
      created_by: facultyUsers[1].id
    }
  });

  // Exam 3: Past Completed & Graded Exam
  const pastExam = await prisma.exam.create({
    data: {
      class_id: classes[1].id,
      title: 'Data Structures Lab Evaluation - Unit 2',
      instructions: 'Official lab evaluation on pointers, linked lists, and struct operations.',
      opens_at: new Date(now - 86400000 * 5),
      closes_at: new Date(now - 86400000 * 2),
      duration_min: 30,
      config: {
        mcqCount: 3,
        codeCount: 1
      },
      created_by: facultyUsers[0].id
    }
  });

  console.log(`✓ 3 Faculty Exams created (Live: #${liveExam.id}, Upcoming: #${upcomingExam.id}, Past: #${pastExam.id})`);

  // 7. Seed Student Exam Attempts & Live Proctoring Flags
  console.log('5. Simulating Student Live Exam Attempts & AI Proctoring Audits...');

  // Get enrolled students from class 1
  const enrolledStudents = await prisma.user.findMany({
    where: { role: 'student', class_id: classes[0].id },
    take: 20
  });

  if (enrolledStudents.length > 0) {
    const questionPool = ['fac-dsa-rev-kgroup', 'fac-dsa-longest-pal', 'fac-mcq-os-banker', 'fac-mcq-dbms-bplus'];

    for (let idx = 0; idx < enrolledStudents.length; idx++) {
      const student = enrolledStudents[idx];
      const isLiveNow = idx < 8; // First 8 are actively taking the live exam right now

      const attempt = await prisma.examAttempt.create({
        data: {
          exam_id: liveExam.id,
          user_id: student.id,
          status: isLiveNow ? 'in_progress' : 'submitted',
          deadline: new Date(now + 1800000),
          session_id: 'sess-' + Math.random().toString(36).slice(2, 10),
          questions: questionPool,
          answers: {
            'fac-mcq-os-banker': '1',
            'fac-mcq-dbms-bplus': idx % 2 === 0 ? '0' : '1'
          },
          code: {
            'fac-dsa-rev-kgroup': '// Code written by student\nint main() { printf("ok"); return 0; }'
          },
          score: isLiveNow ? randInt(20, 60) : randInt(70, 95),
          max_score: 100,
          answered: isLiveNow ? randInt(1, 3) : 4,
          current_q: questionPool[randInt(0, questionPool.length - 1)],
          last_beat: isLiveNow ? new Date(now - randInt(3000, 25000)) : new Date(now - randInt(3600000, 7200000)),
          last_snapshot_at: isLiveNow ? new Date(now - randInt(5000, 30000)) : null,
          submitted_at: isLiveNow ? null : new Date(now - randInt(1800000, 3600000)),
          perms: { webcam: true, fullScreen: true }
        }
      });

      // For live students, seed realistic proctoring incident flags
      if (isLiveNow && idx % 2 === 0) {
        await prisma.examFlag.create({
          data: {
            attempt_id: attempt.id,
            type: 'tab_switch',
            detail: 'Student switched away to external browser window (4s)',
            weight: 2,
            created_at: new Date(now - randInt(30000, 180000))
          }
        });

        if (idx === 0) {
          await prisma.examFlag.create({
            data: {
              attempt_id: attempt.id,
              type: 'gaze_away',
              detail: 'Student gaze deviated from screen for 6 consecutive seconds',
              weight: 1,
              created_at: new Date(now - randInt(10000, 60000))
            }
          });
        }
      }
    }
    console.log(`✓ Seeded ${enrolledStudents.length} student attempts & live proctoring flags for Exam #${liveExam.id}.`);
  }

  console.log('\n======================================================');
  console.log('✅ FACULTY SEED COMPLETED SUCCESSFULLY!');
  console.log('• Faculty Admin: FACULTY001 (Dr. Jane Smith) - Password@123');
  console.log('• DSA Lead: FACULTY002 (Prof. Rajesh Sharma) - Password@123');
  console.log('• Systems Lead: FACULTY003 (Dr. Meera Iyer) - Password@123');
  console.log('• Active Classes: 4 institutional sections');
  console.log('• Faculty Questions: 6 custom questions (MCQ & Coding)');
  console.log('• Faculty Exams: 3 exams (Live, Upcoming, Past)');
  console.log('• Live Exam Monitor: Ready with live attempts and proctoring flags!');
  console.log('======================================================\n');
}

seedFacultyComponents()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Faculty seeding failed:', err);
    process.exit(1);
  });
