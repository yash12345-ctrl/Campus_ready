'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const C_STARTER = '#include <stdio.h>\n\nint main(void) {\n    // write your code here\n\n    return 0;\n}\n';
const ALL_LANGS = ['c', 'cpp', 'java', 'python'];

const INTERVIEW_PREP_QUESTIONS = [
  // =========================================================================
  // STRINGS — BLIND 75 / NEETCODE CODING INTERVIEW QUESTIONS
  // =========================================================================
  {
    type: 'code',
    id: 'c-iv-valid-parens',
    topic: 'strings',
    level: 1,
    interview: true,
    title: 'Valid Parentheses',
    statement: 'Given a string containing only the characters "(", ")", "{", "}", "[" and "]", print YES if the brackets are properly matched and nested in the correct order, otherwise print NO. Input: a single line string (1 <= length <= 10000). Output: YES or NO.',
    input: 'Single bracket string (1 <= length <= 10000).',
    output: 'YES or NO',
    samples: [
      { in: '()[]{}\n', out: 'YES' },
      { in: '([)]\n', out: 'NO' }
    ],
    tests: [
      { in: '{[()]}\n', out: 'YES' },
      { in: '(\n', out: 'NO' },
      { in: ')\n', out: 'NO' },
      { in: '(([]){})[]\n', out: 'YES' },
      { in: '(([]){\n', out: 'NO' }
    ],
    hint: 'Push opening brackets onto a stack; on a closing bracket, check that the top of the stack matches.',
    solution: `#include <stdio.h>
#include <string.h>
int main(void) {
    static char s[10005], st[10005];
    if (scanf("%10004s", s) != 1) return 0;
    int top = 0, ok = 1;
    for (int i = 0; s[i]; i++) {
        char c = s[i];
        if (c == '(' || c == '[' || c == '{') {
            st[top++] = c;
        } else {
            if (top == 0) { ok = 0; break; }
            char o = st[--top];
            if ((c == ')' && o != '(') || (c == ']' && o != '[') || (c == '}' && o != '{')) {
                ok = 0; break;
            }
        }
    }
    if (top != 0) ok = 0;
    printf("%s\\n", ok ? "YES" : "NO");
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-longest-uniq',
    topic: 'strings',
    level: 2,
    interview: true,
    title: 'Longest Substring Without Repeating Characters',
    statement: 'Given a non-empty string S without spaces, find and print the length of the longest contiguous substring that contains no repeating characters. Input: a single string S (1 <= length <= 50000). Output: integer maximum length.',
    input: 'Single string S (no spaces).',
    output: 'Maximum length of a substring with all unique characters.',
    samples: [
      { in: 'abcabcbb\n', out: '3' },
      { in: 'bbbbb\n', out: '1' }
    ],
    tests: [
      { in: 'pwwkew\n', out: '3' },
      { in: 'abcdef\n', out: '6' },
      { in: 'dvdf\n', out: '3' },
      { in: 'abba\n', out: '2' }
    ],
    hint: 'Use a sliding window and an array lastSeen[256] storing the most recent index of each ASCII character.',
    solution: `#include <stdio.h>
#include <string.h>
int main(void) {
    static char s[50005];
    if (scanf("%50004s", s) != 1) return 0;
    int last[256];
    for (int i = 0; i < 256; i++) last[i] = -1;
    int left = 0, best = 0;
    for (int i = 0; s[i]; i++) {
        unsigned char c = (unsigned char)s[i];
        if (last[c] >= left) left = last[c] + 1;
        last[c] = i;
        if (i - left + 1 > best) best = i - left + 1;
    }
    printf("%d\\n", best);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-palin-count',
    topic: 'strings',
    level: 2,
    interview: true,
    title: 'Palindromic Substrings Count',
    statement: 'Given a string S, count and print the total number of palindromic substrings in S (substrings with different start or end indices are counted separately even if they have the same characters). Input: a single string S (1 <= length <= 2000). Output: integer count.',
    input: 'Single string S.',
    output: 'Number of palindromic substrings.',
    samples: [
      { in: 'abc\n', out: '3' },
      { in: 'aaa\n', out: '6' }
    ],
    tests: [
      { in: 'aba\n', out: '4' },
      { in: 'abba\n', out: '6' },
      { in: 'racecar\n', out: '10' }
    ],
    hint: 'Expand outward around every possible odd center (i, i) and even center (i, i+1).',
    solution: `#include <stdio.h>
#include <string.h>
int main(void) {
    static char s[2005];
    if (scanf("%2004s", s) != 1) return 0;
    int n = (int)strlen(s);
    long long count = 0;
    for (int center = 0; center < n; center++) {
        for (int l = center, r = center; l >= 0 && r < n && s[l] == s[r]; l--, r++) count++;
        for (int l = center, r = center + 1; l >= 0 && r < n && s[l] == s[r]; l--, r++) count++;
    }
    printf("%lld\\n", count);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-longest-palin',
    topic: 'strings',
    level: 2,
    interview: true,
    title: 'Longest Palindromic Substring Length',
    statement: 'Given a string S, find and print the length of the longest palindromic contiguous substring in S. Input: a single string S (1 <= length <= 2000). Output: integer length.',
    input: 'Single string S.',
    output: 'Length of the longest palindromic substring.',
    samples: [
      { in: 'babad\n', out: '3' },
      { in: 'cbbd\n', out: '2' }
    ],
    tests: [
      { in: 'a\n', out: '1' },
      { in: 'forgeeksskeegfor\n', out: '10' },
      { in: 'abacdfgdcaba\n', out: '3' }
    ],
    hint: 'Expand around each character and each gap between characters in O(N^2) time and O(1) space.',
    solution: `#include <stdio.h>
#include <string.h>
int main(void) {
    static char s[2005];
    if (scanf("%2004s", s) != 1) return 0;
    int n = (int)strlen(s), best = 0;
    for (int i = 0; i < n; i++) {
        int l = i, r = i;
        while (l >= 0 && r < n && s[l] == s[r]) {
            if (r - l + 1 > best) best = r - l + 1;
            l--; r++;
        }
        l = i; r = i + 1;
        while (l >= 0 && r < n && s[l] == s[r]) {
            if (r - l + 1 > best) best = r - l + 1;
            l--; r++;
        }
    }
    printf("%d\\n", best);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-min-window',
    topic: 'strings',
    level: 3,
    interview: true,
    title: 'Minimum Window Substring',
    statement: 'Given two strings S and T (one per line), find and print the shortest contiguous substring of S that contains every character in T (including duplicates). If no such substring exists, print NONE. Input: line 1 is S, line 2 is T. Output: the minimum window substring or NONE.',
    input: 'Line 1: string S. Line 2: string T.',
    output: 'Shortest window substring containing all characters of T, or NONE.',
    samples: [
      { in: 'ADOBECODEBANC\nABC\n', out: 'BANC' },
      { in: 'a\naa\n', out: 'NONE' }
    ],
    tests: [
      { in: 'a\na\n', out: 'a' },
      { in: 'AAABBC\nABC\n', out: 'ABBC' },
      { in: 'XYZABC\nBCA\n', out: 'ABC' }
    ],
    hint: 'Expand the right pointer until all characters of T are covered, then shrink the left pointer while maintaining validity.',
    solution: `#include <stdio.h>
#include <string.h>
int main(void) {
    static char s[50005], t[50005];
    if (scanf("%50004s %50004s", s, t) != 2) return 0;
    int need[256] = {0}, have[256] = {0};
    int required = 0;
    for (int i = 0; t[i]; i++) {
        unsigned char c = (unsigned char)t[i];
        if (need[c] == 0) required++;
        need[c]++;
    }
    int formed = 0, l = 0, bestLen = 1000000, bestStart = -1;
    int n = (int)strlen(s);
    for (int r = 0; r < n; r++) {
        unsigned char c = (unsigned char)s[r];
        have[c]++;
        if (need[c] > 0 && have[c] == need[c]) formed++;
        while (formed == required) {
            if (r - l + 1 < bestLen) {
                bestLen = r - l + 1;
                bestStart = l;
            }
            unsigned char lc = (unsigned char)s[l];
            have[lc]--;
            if (need[lc] > 0 && have[lc] < need[lc]) formed--;
            l++;
        }
    }
    if (bestStart == -1) printf("NONE\\n");
    else printf("%.*s\\n", bestLen, s + bestStart);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },

  // =========================================================================
  // BIT MANIPULATION — BLIND 75 / NEETCODE CODING INTERVIEW QUESTIONS
  // =========================================================================
  {
    type: 'code',
    id: 'c-iv-counting-bits',
    topic: 'bits',
    level: 1,
    interview: true,
    title: 'Counting Bits (0 to N)',
    statement: 'Given a non-negative integer N, print N + 1 space-separated integers where the i-th integer (0 <= i <= N) is the number of 1-bits in the binary representation of i. Solve in O(N) time. Input: single integer N (0 <= N <= 10000). Output: N + 1 space-separated counts.',
    input: 'Single integer N (0 <= N <= 10000).',
    output: 'Space-separated set-bit counts from 0 to N.',
    samples: [
      { in: '5\n', out: '0 1 1 2 1 2' },
      { in: '2\n', out: '0 1 1' }
    ],
    tests: [
      { in: '0\n', out: '0' },
      { in: '7\n', out: '0 1 1 2 1 2 2 3' },
      { in: '8\n', out: '0 1 1 2 1 2 2 3 1' }
    ],
    hint: 'Use the DP recurrence: bits[i] = bits[i >> 1] + (i & 1).',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    int *dp = (int *)calloc((size_t)(n + 1), sizeof(int));
    for (int i = 1; i <= n; i++) {
        dp[i] = dp[i >> 1] + (i & 1);
    }
    for (int i = 0; i <= n; i++) {
        printf("%d%s", dp[i], i == n ? "\\n" : " ");
    }
    free(dp);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-sum-no-plus',
    topic: 'bits',
    level: 2,
    interview: true,
    title: 'Sum of Two Integers Without + or -',
    statement: 'Given two 32-bit integers A and B, compute and print their sum using only bitwise operators (without using the + or - arithmetic operators). Input: two space-separated integers A and B. Output: A + B.',
    input: 'Two integers A B.',
    output: 'Their integer sum.',
    samples: [
      { in: '5 7\n', out: '12' },
      { in: '-4 10\n', out: '6' }
    ],
    tests: [
      { in: '0 0\n', out: '0' },
      { in: '-15 -25\n', out: '-40' },
      { in: '12345 67890\n', out: '80235' }
    ],
    hint: 'XOR computes the sum without carry (a ^ b), while (a & b) << 1 computes the carry. Repeat until carry is 0.',
    solution: `#include <stdio.h>
int main(void) {
    int a, b;
    if (scanf("%d %d", &a, &b) != 2) return 0;
    unsigned int ua = (unsigned int)a, ub = (unsigned int)b;
    while (ub != 0) {
        unsigned int carry = (ua & ub) << 1;
        ua = ua ^ ub;
        ub = carry;
    }
    printf("%d\\n", (int)ua);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-reverse-bits',
    topic: 'bits',
    level: 2,
    interview: true,
    title: 'Reverse 32-bit Unsigned Bits',
    statement: 'Given a 32-bit unsigned integer N, reverse all 32 of its binary bits and print the resulting unsigned 32-bit decimal integer. Input: single unsigned 32-bit integer N. Output: bit-reversed unsigned integer.',
    input: 'Single unsigned 32-bit integer N.',
    output: 'Bit-reversed unsigned 32-bit integer.',
    samples: [
      { in: '43261596\n', out: '964176192' },
      { in: '1\n', out: '2147483648' }
    ],
    tests: [
      { in: '0\n', out: '0' },
      { in: '4294967293\n', out: '3221225471' },
      { in: '2147483648\n', out: '1' }
    ],
    hint: 'Loop 32 times: shift result left by 1, OR in the lowest bit of N (n & 1), then shift N right by 1.',
    solution: `#include <stdio.h>
#include <stdint.h>
int main(void) {
    uint32_t n, rev = 0;
    if (scanf("%u", &n) != 1) return 0;
    for (int i = 0; i < 32; i++) {
        rev = (rev << 1) | (n & 1u);
        n >>= 1;
    }
    printf("%u\\n", rev);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },

  // =========================================================================
  // RECURSION / DP / BACKTRACKING — BLIND 75 / NEETCODE CODING QUESTIONS
  // =========================================================================
  {
    type: 'code',
    id: 'c-iv-climb-stairs',
    topic: 'functions',
    level: 1,
    interview: true,
    title: 'Climbing Stairs',
    statement: 'You are climbing a staircase with N steps. Each time you can climb either 1 step or 2 steps. Print the total number of distinct ways to reach the top. Input: single integer N (1 <= N <= 45). Output: integer number of ways.',
    input: 'Single integer N (1 <= N <= 45).',
    output: 'Total distinct ways to reach step N.',
    samples: [
      { in: '3\n', out: '3' },
      { in: '5\n', out: '8' }
    ],
    tests: [
      { in: '1\n', out: '1' },
      { in: '2\n', out: '2' },
      { in: '10\n', out: '89' },
      { in: '30\n', out: '1346269' }
    ],
    hint: 'ways(n) = ways(n - 1) + ways(n - 2). Compute iteratively in O(N) time and O(1) space.',
    solution: `#include <stdio.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long a = 1, b = 1;
    for (int i = 2; i <= n; i++) {
        long long c = a + b;
        a = b;
        b = c;
    }
    printf("%lld\\n", b);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-house-robber',
    topic: 'functions',
    level: 2,
    interview: true,
    title: 'House Robber (Max Non-Adjacent Sum)',
    statement: 'Given N non-negative integers representing money in houses along a street, find and print the maximum amount you can collect without taking from two adjacent houses. Input: first line N, second line N integers. Output: maximum sum.',
    input: 'First line N (1 <= N <= 100000), second line N non-negative integers.',
    output: 'Maximum non-adjacent sum.',
    samples: [
      { in: '4\n1 2 3 1\n', out: '4' },
      { in: '5\n2 7 9 3 1\n', out: '12' }
    ],
    tests: [
      { in: '1\n15\n', out: '15' },
      { in: '4\n2 1 1 2\n', out: '4' },
      { in: '6\n5 5 10 100 10 5\n', out: '110' }
    ],
    hint: 'At each house, dp[i] = max(dp[i-1], dp[i-2] + val[i]). Only the previous two states are needed.',
    solution: `#include <stdio.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long prev2 = 0, prev1 = 0, x;
    for (int i = 0; i < n; i++) {
        scanf("%lld", &x);
        long long take = prev2 + x;
        long long cur = take > prev1 ? take : prev1;
        prev2 = prev1;
        prev1 = cur;
    }
    printf("%lld\\n", prev1);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-coin-change',
    topic: 'functions',
    level: 2,
    interview: true,
    title: 'Coin Change (Minimum Coins)',
    statement: 'Given N coin denominations (infinite supply of each) and a target amount A, print the minimum number of coins required to make up amount A. If it is impossible, print -1. Input: line 1 has N and A, line 2 has N coin values. Output: minimum coin count or -1.',
    input: 'Line 1: N A (1 <= N <= 50, 0 <= A <= 10000). Line 2: N coin denominations.',
    output: 'Minimum coins needed, or -1.',
    samples: [
      { in: '3 11\n1 2 5\n', out: '3' },
      { in: '1 3\n2\n', out: '-1' }
    ],
    tests: [
      { in: '3 0\n1 2 5\n', out: '0' },
      { in: '4 6\n1 3 4 5\n', out: '2' },
      { in: '3 100\n2 5 10\n', out: '10' }
    ],
    hint: 'Bottom-up DP: dp[x] = min(dp[x], 1 + dp[x - coin]) for every coin <= x.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n, amount;
    if (scanf("%d %d", &n, &amount) != 2) return 0;
    int *coins = (int *)malloc((size_t)n * sizeof(int));
    for (int i = 0; i < n; i++) scanf("%d", &coins[i]);
    const int INF = 1000000000;
    int *dp = (int *)malloc((size_t)(amount + 1) * sizeof(int));
    dp[0] = 0;
    for (int x = 1; x <= amount; x++) {
        dp[x] = INF;
        for (int i = 0; i < n; i++) {
            if (coins[i] <= x && dp[x - coins[i]] + 1 < dp[x]) {
                dp[x] = dp[x - coins[i]] + 1;
            }
        }
    }
    printf("%d\\n", dp[amount] >= INF ? -1 : dp[amount]);
    free(coins);
    free(dp);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-iv-n-queens',
    topic: 'functions',
    level: 3,
    interview: true,
    title: 'N-Queens Solution Count',
    statement: 'Given an integer N (1 <= N <= 11), place N queens on an N x N chessboard so that no two queens attack each other (same row, column, or diagonal). Print the total number of distinct valid board configurations. Input: single integer N. Output: integer count.',
    input: 'Single integer N (1 <= N <= 11).',
    output: 'Number of distinct valid N-Queens solutions.',
    samples: [
      { in: '4\n', out: '2' },
      { in: '1\n', out: '1' }
    ],
    tests: [
      { in: '2\n', out: '0' },
      { in: '5\n', out: '10' },
      { in: '8\n', out: '92' }
    ],
    hint: 'Use backtracking row by row, tracking occupied columns, main diagonals (r - c + n), and anti-diagonals (r + c).',
    solution: `#include <stdio.h>

static int N, total = 0;
static int colUsed[20], diag1[40], diag2[40];

static void solve(int r) {
    if (r == N) { total++; return; }
    for (int c = 0; c < N; c++) {
        if (!colUsed[c] && !diag1[r - c + N] && !diag2[r + c]) {
            colUsed[c] = diag1[r - c + N] = diag2[r + c] = 1;
            solve(r + 1);
            colUsed[c] = diag1[r - c + N] = diag2[r + c] = 0;
        }
    }
}

int main(void) {
    if (scanf("%d", &N) != 1) return 0;
    solve(0);
    printf("%d\\n", total);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },

  // =========================================================================
  // OPERATING SYSTEMS — PLACEMENT INTERVIEW MCQs
  // =========================================================================
  {
    type: 'mcq',
    id: 'q-iv-os-banker',
    topic: 'os',
    level: 2,
    interview: true,
    title: "Banker's Algorithm Purpose",
    code: '',
    q: "In Operating Systems, Banker's Algorithm is used for which deadlock-handling strategy?",
    options: [
      'Deadlock prevention',
      'Deadlock avoidance',
      'Deadlock detection and recovery',
      'Mutual exclusion enforcement'
    ],
    answer: 1,
    hint: 'It simulates every resource grant before committing to verify the system stays in a safe state.',
    explain: "Banker's algorithm dynamically checks whether granting a resource request leaves the system in a safe state, which is deadlock avoidance."
  },
  {
    type: 'mcq',
    id: 'q-iv-os-context',
    topic: 'os',
    level: 1,
    interview: true,
    title: 'Thread vs Process Context Switch',
    code: '',
    q: 'Why is switching between two threads of the same process significantly faster than switching between two separate processes?',
    options: [
      'Threads do not have their own CPU registers or stack',
      'Threads share the same virtual address space, avoiding page-table and TLB flushes',
      'Threads bypass the operating system scheduler completely',
      'Processes cannot run on multi-core processors'
    ],
    answer: 1,
    hint: 'Think about memory management hardware (MMU / TLB) when staying inside the same address space.',
    explain: 'Threads within one process share the same address space and page tables, so switching threads avoids expensive TLB invalidation.'
  },
  {
    type: 'mcq',
    id: 'q-iv-os-paging',
    topic: 'os',
    level: 2,
    interview: true,
    title: 'Fragmentation in Paging',
    code: '',
    q: 'Which type of memory fragmentation can still occur in a pure paging memory-management scheme?',
    options: [
      'External fragmentation only',
      'Internal fragmentation only (in the last page of a process)',
      'Both internal and external fragmentation equally',
      'Neither internal nor external fragmentation'
    ],
    answer: 1,
    hint: 'Any free physical frame can hold any logical page, but process size may not be an exact multiple of page size.',
    explain: 'Paging eliminates external fragmentation because any free frame can be allocated, but unused space in the final page causes internal fragmentation.'
  },
  {
    type: 'mcq',
    id: 'q-iv-os-semaphore',
    topic: 'os',
    level: 3,
    interview: true,
    title: 'Mutex vs Binary Semaphore',
    code: '',
    q: 'What is the key behavioral difference between a Mutex and a Binary Semaphore?',
    options: [
      'A binary semaphore can hold values greater than 1',
      'A mutex enforces ownership — only the thread that locked it should unlock it, whereas any thread can signal a semaphore',
      'Mutexes can only be used across separate processes',
      'Semaphores cannot cause priority inversion'
    ],
    answer: 1,
    hint: 'Think about locking/ownership semantics vs producer-consumer signaling.',
    explain: 'A mutex has strict thread ownership (unlock must come from the locking thread), while a binary semaphore is a signaling mechanism that another thread can post/signal.'
  },

  // =========================================================================
  // DBMS & SQL — PLACEMENT INTERVIEW MCQs
  // =========================================================================
  {
    type: 'mcq',
    id: 'q-iv-db-3nf',
    topic: 'dbms',
    level: 1,
    interview: true,
    title: 'Third Normal Form (3NF)',
    code: '',
    q: 'Which type of functional dependency is specifically eliminated when converting a relation from 2NF to Third Normal Form (3NF)?',
    options: [
      'Multi-valued attributes',
      'Partial dependencies on a composite key',
      'Transitive dependencies of non-prime attributes on a candidate key',
      'Join dependencies'
    ],
    answer: 2,
    hint: 'A -> B and B -> C where B is not a superkey.',
    explain: '1NF removes multi-valued attributes, 2NF removes partial dependencies, and 3NF eliminates transitive dependencies of non-prime attributes.'
  },
  {
    type: 'mcq',
    id: 'q-iv-db-indexes',
    topic: 'dbms',
    level: 2,
    interview: true,
    title: 'Drawback of Over-Indexing',
    code: '',
    q: 'What is the primary performance trade-off of creating too many indexes on a heavily written relational database table?',
    options: [
      'SELECT queries become slower on indexed columns',
      'Extra storage is consumed and INSERT, UPDATE, and DELETE operations become slower',
      'The table loses ACID durability guarantees',
      'Foreign key constraints stop working'
    ],
    answer: 1,
    hint: 'Every write mutation must keep all B+ Tree indexes synchronized.',
    explain: 'Indexes accelerate reads (SELECT) but consume disk/RAM and add write amplification because every INSERT, UPDATE, and DELETE must update every affected index.'
  },
  {
    type: 'mcq',
    id: 'q-iv-db-isolation',
    topic: 'dbms',
    level: 3,
    interview: true,
    title: 'SQL Isolation Level & Phantom Reads',
    code: '',
    q: 'Which standard SQL transaction isolation level guarantees protection against dirty reads, non-repeatable reads, AND phantom reads?',
    options: ['READ UNCOMMITTED', 'READ COMMITTED', 'REPEATABLE READ', 'SERIALIZABLE'],
    answer: 3,
    hint: 'Think of the strictest isolation tier defined by the ANSI SQL standard.',
    explain: 'According to the ANSI SQL standard, only SERIALIZABLE guarantees prevention of all three anomalies including phantom reads.'
  },
  {
    type: 'mcq',
    id: 'q-iv-db-bplustree',
    topic: 'dbms',
    level: 3,
    interview: true,
    title: 'Why DBMS Engines Prefer B+ Trees',
    code: '',
    q: 'Why do relational database storage engines typically prefer B+ Trees over standard B-Trees for indexing?',
    options: [
      'B+ Trees do not need to stay balanced after deletions',
      'Internal nodes hold only keys (higher fanout, shallower tree) and linked leaf nodes make range scans fast',
      'B+ Trees provide O(1) lookup like hash tables',
      'B+ Trees store unsorted records in leaf pages'
    ],
    answer: 1,
    hint: 'Consider disk page fanout and sequential BETWEEN range queries.',
    explain: 'Because internal nodes omit row pointers/data, B+ Trees achieve higher branching factor (fewer disk I/Os), and sequentially linked leaf nodes make range queries very fast.'
  },

  // =========================================================================
  // COMPUTER NETWORKS — PLACEMENT INTERVIEW MCQs
  // =========================================================================
  {
    type: 'mcq',
    id: 'q-iv-cn-handshake',
    topic: 'networks',
    level: 1,
    interview: true,
    title: 'TCP 3-Way Handshake Sequence',
    code: '',
    q: 'What is the exact sequence of control flags exchanged to establish a TCP connection?',
    options: [
      'SYN -> SYN-ACK -> ACK',
      'ACK -> SYN -> FIN',
      'SYN -> ACK -> SYN-ACK',
      'SYN-ACK -> SYN -> ACK'
    ],
    answer: 0,
    hint: 'Client initiates with SYN, server responds with both SYN and ACK, client confirms.',
    explain: 'TCP establishes a reliable connection via: 1) Client sends SYN, 2) Server replies SYN-ACK, 3) Client confirms with ACK.'
  },
  {
    type: 'mcq',
    id: 'q-iv-cn-http-state',
    topic: 'networks',
    level: 1,
    interview: true,
    title: 'Stateless HTTP & User Sessions',
    code: '',
    q: 'HTTP is inherently stateless. Which mechanism is standard for maintaining authenticated user state across multiple HTTP requests?',
    options: [
      'ARP address caching',
      'Cookies, tokens, and server-side sessions',
      'TCP sequence numbers',
      'DNS A-records'
    ],
    answer: 1,
    hint: 'How does a web server know who sent the next HTTP request?',
    explain: 'Because each HTTP request is independent, web applications attach cookies or bearer tokens (backed by sessions/JWTs) to persist user identity.'
  },
  {
    type: 'mcq',
    id: 'q-iv-cn-ttl',
    topic: 'networks',
    level: 2,
    interview: true,
    title: 'TCP Header vs IP Header Fields',
    code: '',
    q: 'Which of the following fields is NOT part of the TCP (Transport Layer) header?',
    options: [
      'Sequence Number',
      'Acknowledgment Number',
      'Window Size',
      'Time-To-Live (TTL)'
    ],
    answer: 3,
    hint: 'Which field is decremented by every Layer-3 router hop to prevent routing loops?',
    explain: 'Time-To-Live (TTL) is a Network Layer (IPv4) header field decremented at each router hop; it is not in the TCP header.'
  },
  {
    type: 'mcq',
    id: 'q-iv-cn-congestion',
    topic: 'networks',
    level: 3,
    interview: true,
    title: 'TCP Slow Start Growth Rate',
    code: '',
    q: 'During the TCP Slow Start phase (before reaching ssthresh), how does the congestion window (cwnd) grow each round-trip time (RTT) when all ACKs arrive cleanly?',
    options: [
      'Linearly (+1 MSS per RTT)',
      'Exponentially (roughly doubles each RTT)',
      'Logarithmically',
      'Remains constant at 1 MSS'
    ],
    answer: 1,
    hint: 'Despite the name "Slow Start", cwnd increases by 1 MSS for every ACK received.',
    explain: 'In TCP Slow Start, cwnd increments by 1 MSS per ACK, causing exponential doubling each RTT until ssthresh is reached (where Congestion Avoidance switches to linear growth).'
  }
];

async function seedInterviewPrep() {
  // 1. Merge into bank_seed.json without duplicating existing IDs
  const bankPath = path.resolve(__dirname, 'bank_seed.json');
  if (fs.existsSync(bankPath)) {
    const bank = JSON.parse(fs.readFileSync(bankPath, 'utf8'));
    const existingIds = new Set((bank.items || []).map((it) => it.id));
    let addedToJson = 0;
    for (const q of INTERVIEW_PREP_QUESTIONS) {
      if (!existingIds.has(q.id)) {
        bank.items.push(q);
        existingIds.add(q.id);
        addedToJson++;
      }
    }
    if (addedToJson > 0) {
      fs.writeFileSync(bankPath, JSON.stringify(bank, null, 2) + '\n', 'utf8');
      console.log(`✓ Added ${addedToJson} new Technical Interview questions to bank_seed.json`);
    } else {
      console.log('✓ bank_seed.json already contains all Technical Interview questions.');
    }
  }

  // 2. Upsert into PostgreSQL cq_questions
  const prisma = new PrismaClient();
  try {
    let upserted = 0;
    for (const it of INTERVIEW_PREP_QUESTIONS) {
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
          topic: it.topic,
          level: Math.min(3, Math.max(1, it.level || 1)),
          interview: true,
          active: true,
          class_id: null,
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
          topic: it.topic,
          level: Math.min(3, Math.max(1, it.level || 1)),
          interview: true,
          active: true,
          class_id: null,
          samples: !isMcq ? it.samples || [] : null,
          tests: !isMcq ? it.tests || [] : null,
          solution: !isMcq ? it.solution || '' : null,
          lang: !isMcq ? it.solutionLang || 'c' : null
        }
      });
      upserted++;
    }
    const totalInterview = await prisma.question.count({ where: { interview: true, active: true } });
    console.log(`✓ Upserted ${upserted} Technical Interview questions into PostgreSQL (total active interview questions: ${totalInterview}).`);
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { INTERVIEW_PREP_QUESTIONS, seedInterviewPrep };

if (require.main === module) {
  seedInterviewPrep()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Failed to seed Technical Interview questions:', err);
      process.exit(1);
    });
}
