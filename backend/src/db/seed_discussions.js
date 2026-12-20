'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function seedDiscussions() {
  const existing = await prisma.discussion.count();
  if (existing > 0) {
    console.log(`✓ cq_discussions already has ${existing} discussion(s). Skipping seed.`);
    return;
  }

  const users = await prisma.user.findMany({
    take: 8,
    orderBy: { created_at: 'asc' },
    select: { id: true, reg_no: true, role: true }
  });
  if (users.length === 0) {
    console.log('No users found to attribute discussions to.');
    return;
  }

  const faculty = users.find((u) => u.role === 'faculty') || users[0];
  const students = users.filter((u) => u.role === 'student');
  const s1 = students[0] || users[0];
  const s2 = students[1] || s1;
  const s3 = students[2] || s1;

  const now = Date.now();
  const threads = [
    {
      user_id: faculty.id,
      title: 'How to prepare for Tier-1 technical screening rounds (DSA + CS Core)',
      body: 'Start by mastering Arrays, Strings, Sliding Window, and Binary Search (Aim for 30+ clean problems without hints). Pair daily coding practice with 15 minutes of OS, DBMS, and Computer Networks fundamentals from Technical Interview Prep.\n\nShare your study routine or ask any round-specific doubts below.',
      category: 'placements',
      topic_id: 'arrays',
      pinned: true,
      created_at: new Date(now - 86400000 * 2),
      replies: [
        {
          user_id: s1.id,
          body: 'Practicing Kadane, Two Sum, and Sliding Window Maximum in C++ with fast I/O really helped my timing in mock tests.',
          created_at: new Date(now - 86400000 * 1.5)
        },
        {
          user_id: s2.id,
          body: 'Are DBMS normalization and TCP 3-way handshake questions usually asked in Round 1 MCQs or technical interviews?',
          created_at: new Date(now - 3600000 * 14)
        },
        {
          user_id: faculty.id,
          body: 'Both! Online assessments almost always include 10–15 CS Core MCQs, and interviewers frequently follow up with B+ Tree indexing and deadlock avoidance.',
          created_at: new Date(now - 3600000 * 10)
        }
      ],
      voters: [s1.id, s2.id, s3.id]
    },
    {
      user_id: s1.id,
      title: 'Optimal O(1) space approach for Trapping Rain Water vs Prefix Max arrays',
      body: 'I solved Trapping Rain Water using two helper arrays (leftMax[] and rightMax[]) in O(N) time and O(N) space. How does the Two Pointer approach guarantee correctness without precomputing suffix max?',
      category: 'dsa',
      topic_id: 'arrays',
      pinned: false,
      created_at: new Date(now - 3600000 * 18),
      replies: [
        {
          user_id: s2.id,
          body: 'Whenever height[left] <= height[right], you already know there is a wall on the right at least as tall as height[left]. So the water trapped at left depends ONLY on leftMax — you never need the exact rightMax!',
          created_at: new Date(now - 3600000 * 12)
        }
      ],
      voters: [faculty.id, s2.id]
    },
    {
      user_id: s2.id,
      title: 'Doubt: Why does B+ Tree outperform standard B-Tree for SQL BETWEEN range queries?',
      body: 'Both B-Trees and B+ Trees are balanced O(log n) trees. In DBMS interviews, what is the clearest way to explain why PostgreSQL/MySQL prefer B+ Trees?',
      category: 'core-cs',
      topic_id: 'dbms',
      pinned: false,
      created_at: new Date(now - 3600000 * 9),
      replies: [
        {
          user_id: faculty.id,
          body: 'Two key points: (1) Internal nodes in a B+ Tree store only routing keys, not row payloads, so each disk page fits far more keys (higher fanout, shorter tree). (2) All leaf nodes form a sorted linked list, so a range scan just walks leaf pointers sequentially instead of backtracking up the tree.',
          created_at: new Date(now - 3600000 * 6)
        }
      ],
      voters: [s1.id, s3.id]
    },
    {
      user_id: s3.id,
      title: 'Edge case help on Minimum Window Substring when target has duplicate characters',
      body: 'My sliding window passes when T has distinct characters like "ABC", but fails when T is "AA" or "AAB". What condition should I track for `formed`?',
      category: 'doubt',
      topic_id: 'strings',
      pinned: false,
      created_at: new Date(now - 3600000 * 3),
      replies: [
        {
          user_id: s1.id,
          body: 'Track `required` as the number of UNIQUE characters in T, and only increment `formed` when `have[c] == need[c]` (exact match of frequency, not >=). On shrinking from the left, decrement `formed` when `have[leftChar] < need[leftChar]`.',
          created_at: new Date(now - 3600000 * 1)
        }
      ],
      voters: [s1.id]
    }
  ];

  for (const t of threads) {
    const d = await prisma.discussion.create({
      data: {
        user_id: t.user_id,
        title: t.title,
        body: t.body,
        category: t.category,
        topic_id: t.topic_id,
        pinned: t.pinned,
        created_at: t.created_at
      }
    });

    for (const r of t.replies) {
      await prisma.discussionReply.create({
        data: {
          discussion_id: d.id,
          user_id: r.user_id,
          body: r.body,
          created_at: r.created_at
        }
      });
    }

    const uniqueVoters = Array.from(new Set(t.voters));
    for (const vid of uniqueVoters) {
      await prisma.discussionVote.create({
        data: { discussion_id: d.id, user_id: vid }
      }).catch(() => {});
    }
  }

  console.log(`✓ Seeded ${threads.length} real discussion threads into PostgreSQL.`);
}

seedDiscussions()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Failed to seed discussions:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
