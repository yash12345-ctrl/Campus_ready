'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const C_STARTER = '#include <stdio.h>\n\nint main(void) {\n    // write your code here\n\n    return 0;\n}\n';
const ALL_LANGS = ['c', 'cpp', 'java', 'python'];

const ARRAYS_QUESTIONS = [
  // =========================================================================
  // EASY MCQs (level: 1)
  // =========================================================================
  {
    type: 'mcq',
    id: 'q-arr-access-tc',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: 'Random Access Time Complexity',
    code: '',
    q: 'What is the time complexity of accessing an element in a static array by its index (e.g., arr[i])?',
    options: ['O(n)', 'O(log n)', 'O(1)', 'O(n log n)'],
    answer: 2,
    hint: 'Think about how base_address + i * element_size is computed.',
    explain: 'Because array elements are stored in contiguous memory, the address of arr[i] is calculated directly in constant time O(1).'
  },
  {
    type: 'mcq',
    id: 'q-arr-memory-layout',
    topic: 'arrays',
    level: 1,
    interview: false,
    title: 'Array Memory Representation',
    code: '',
    q: 'Which of the following best describes how an array stores its elements in memory?',
    options: [
      'Elements of different data types linked via pointers',
      'Elements of the same data type stored in contiguous memory locations',
      'Key-value pairs distributed using a hash function',
      'Hierarchical nodes with parent and child links'
    ],
    answer: 1,
    hint: 'Arrays are linear, homogeneous, and tightly packed in RAM.',
    explain: 'An array is a linear data structure storing homogeneous elements in contiguous (adjacent) memory addresses.'
  },
  {
    type: 'mcq',
    id: 'q-arr-2d-rowmajor',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: '2D Array Storage Order in C/C++',
    code: 'int matrix[3][4];',
    q: 'In C and C++, in what order are the elements of a 2D array stored in physical memory?',
    options: ['Column-major order', 'Row-major order', 'Zig-zag order', 'Arbitrary heap allocation'],
    answer: 1,
    hint: 'Row 0 elements come first, immediately followed by Row 1.',
    explain: 'C and C++ use row-major order, storing all elements of row 0 contiguously, then row 1, and so on.'
  },
  {
    type: 'mcq',
    id: 'q-arr-java-default',
    topic: 'arrays',
    level: 1,
    interview: false,
    title: 'Default Values in Java int Array',
    code: 'int[] arr = new int[5];\nSystem.out.println(arr[2]);',
    q: 'What is printed when accessing an uninitialized element of a newly created int array in Java?',
    options: ['Garbage value', 'null', '0', 'Compile-time error'],
    answer: 2,
    hint: 'Unlike C/C++, Java zero-initializes heap-allocated arrays.',
    explain: 'Java automatically initializes newly allocated numeric arrays to 0 (false for boolean, null for object references).'
  },
  {
    type: 'mcq',
    id: 'q-arr-insert-start',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: 'Insert at Beginning Complexity',
    code: '',
    q: 'What is the worst-case time complexity of inserting a new element at index 0 of an array containing n elements (assuming enough capacity)?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n^2)'],
    answer: 2,
    hint: 'What must happen to every existing element before writing to index 0?',
    explain: 'All n existing elements must be shifted one position to the right, taking O(n) time.'
  },

  // =========================================================================
  // MEDIUM MCQs (level: 2)
  // =========================================================================
  {
    type: 'mcq',
    id: 'q-arr-ptr-arith',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Pointer Arithmetic on 1D Array',
    code: 'int arr[] = {10, 20, 30, 40, 50};\nint *ptr = arr;\nptr++;\nprintf("%d", *ptr + *(ptr + 2));',
    q: 'What output does this C code snippet produce?',
    options: ['50', '60', '70', '80'],
    answer: 2,
    hint: 'Track which index ptr points to after ptr++.',
    explain: 'After ptr++, ptr points to arr[1] (20). ptr + 2 points to arr[3] (40). Thus *ptr + *(ptr + 2) = 20 + 40 = 70.'
  },
  {
    type: 'mcq',
    id: 'q-arr-lhs-gate',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Array of Pointers vs 2D Array Assignment',
    code: 'int *A[10], B[10][10];',
    q: 'Which of the following expressions can legally appear on the left-hand side (LHS) of an assignment in C?',
    options: ['Only A[2]', 'Only B[1]', 'Only B[2][3]', 'Both A[2] and B[2][3]'],
    answer: 3,
    hint: 'Array names and 2D row names are non-modifiable l-values, whereas pointer elements and int elements are modifiable.',
    explain: 'A[2] is a modifiable int* pointer and B[2][3] is a modifiable int. B[1] is an array of 10 ints (not an assignable l-value).'
  },
  {
    type: 'mcq',
    id: 'q-arr-sorted-insert',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Insertion into a Sorted Array',
    code: '',
    q: 'Using binary search to find the position, what is the worst-case time complexity of inserting an element into a sorted array of size n?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    answer: 2,
    hint: 'Finding the index is fast, but moving elements still costs time.',
    explain: 'Binary search finds the target index in O(log n), but shifting up to n elements to preserve sorted order dominates at O(n).'
  },
  {
    type: 'mcq',
    id: 'q-arr-python-list',
    topic: 'arrays',
    level: 2,
    interview: false,
    title: 'Python List vs C Static Array',
    code: 'items = [10, "hello", 3.14]',
    q: 'How is a standard Python list implemented under the hood compared to a C array?',
    options: [
      'As a singly linked list of nodes',
      'As a dynamic array of object references (pointers) that resizes automatically',
      'As a fixed-size contiguous block of raw primitive values',
      'As a balanced binary search tree'
    ],
    answer: 1,
    hint: 'Why can a single Python list hold integers, strings, and floats together while still supporting O(1) indexing?',
    explain: 'CPython lists are contiguous dynamic arrays of PyObject* pointers, enabling O(1) indexing and heterogeneous types.'
  },
  {
    type: 'mcq',
    id: 'q-arr-ptr-deref',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Dereferencing Array Pointer Offset',
    code: 'int a[5] = {2, 4, 6, 8, 10};',
    q: 'For any valid index i, what does the C expression *(a + i) evaluate to?',
    options: [
      'The memory address of element i',
      'The value of element a[i]',
      'The value a[0] + i',
      'A compile-time error because arrays cannot be added to integers'
    ],
    answer: 1,
    hint: 'In C, array subscripting a[i] is defined directly in terms of pointer addition.',
    explain: 'In C, a decays to &a[0], a + i advances by i * sizeof(int) bytes, and *(a + i) dereferences to the value a[i].'
  },

  // =========================================================================
  // HARD MCQs (level: 3)
  // =========================================================================
  {
    type: 'mcq',
    id: 'q-arr-rowmajor-addr',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: '2D Array Row-Major Address Calculation',
    code: 'int arr[10][20]; // Base address = 1000, sizeof(int) = 4',
    q: 'Assuming 0-based indexing and row-major storage, what is the memory address of arr[4][5]?',
    options: ['1320', '1340', '1360', '1380'],
    answer: 1,
    hint: 'Row-major formula: Base + (i * numCols + j) * elemSize.',
    explain: 'Address = 1000 + (4 * 20 + 5) * 4 = 1000 + 85 * 4 = 1000 + 340 = 1340.'
  },
  {
    type: 'mcq',
    id: 'q-arr-colmajor-addr',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: '2D Array Column-Major Address Calculation',
    code: 'int A[10][20]; // Base address = 100, sizeof(int) = 4',
    q: 'Assuming 0-based indexing and column-major storage, what is the memory address of A[5][8]?',
    options: ['420', '440', '532', '640'],
    answer: 1,
    hint: 'Column-major formula: Base + (j * numRows + i) * elemSize.',
    explain: 'Address = 100 + (8 * 10 + 5) * 4 = 100 + 85 * 4 = 100 + 340 = 440.'
  },
  {
    type: 'mcq',
    id: 'q-arr-2d-ptr-expr',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'Pointer Expression for 2D Element Address',
    code: 'int A[3][4];',
    q: 'Which pointer expression evaluates to the memory ADDRESS (type int*) of element A[i][j]?',
    options: ['A + i + j', '*(A + i) + j', '*(*(A + i) + j)', '&A + i + j'],
    answer: 1,
    hint: 'A + i points to row i (int (*)[4]); dereferencing it once yields an int* pointing to A[i][0].',
    explain: '*(A + i) decays to &A[i][0] (type int*). Adding j gives &A[i][j]. Double dereferencing *(*(A + i) + j) gives the value, not the address.'
  },
  {
    type: 'mcq',
    id: 'q-arr-matmul-layout',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'Memory Layout & Asymptotic Complexity',
    code: '',
    q: 'How does changing a matrix storage layout from row-major to column-major affect the asymptotic Big-O time complexity of standard triple-loop matrix multiplication?',
    options: [
      'Reduces complexity from O(n^3) to O(n^2)',
      'Increases complexity from O(n^3) to O(n^4)',
      'No change to asymptotic complexity; it remains O(n^3) though cache performance changes',
      'Reduces complexity to O(n^2 log n)'
    ],
    answer: 2,
    hint: 'Distinguish between hardware cache locality (constant factor) and asymptotic operation count.',
    explain: 'Memory layout affects CPU cache hit rates and wall-clock constant factors, not the asymptotic number of operations, which stays O(n^3).'
  },
  {
    type: 'mcq',
    id: 'q-arr-boyer-moore',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'Optimal Majority Element Complexity',
    code: '',
    q: 'What are the optimal time and auxiliary space complexities to find the majority element (appearing more than floor(n/2) times) in an unsorted array?',
    options: [
      'O(n log n) time, O(1) space',
      'O(n) time, O(n) space',
      'O(n) time, O(1) space',
      'O(log n) time, O(1) space'
    ],
    answer: 2,
    hint: 'Consider the Boyer-Moore Majority Voting Algorithm.',
    explain: 'Boyer-Moore Voting tracks a single candidate and counter in one linear pass, achieving O(n) time and O(1) extra space.'
  },

  // =========================================================================
  // EASY CODING QUESTIONS (level: 1)
  // =========================================================================
  {
    type: 'code',
    id: 'c-arr-is-sorted',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: 'Check if Array is Sorted',
    statement: 'Given an integer N followed by N space-separated integers, print YES if the array is sorted in non-decreasing order (a[i] <= a[i+1] for all valid i), otherwise print NO.',
    input: 'First line N (1 <= N <= 10000), second line N integers.',
    output: 'YES or NO',
    samples: [
      { in: '5\n1 2 2 4 9\n', out: 'YES' },
      { in: '4\n1 5 3 7\n', out: 'NO' }
    ],
    tests: [
      { in: '1\n42\n', out: 'YES' },
      { in: '5\n-5 -3 -3 0 10\n', out: 'YES' },
      { in: '5\n10 9 8 7 6\n', out: 'NO' },
      { in: '6\n1 2 3 4 6 5\n', out: 'NO' }
    ],
    hint: 'Compare every adjacent pair a[i] and a[i-1] in a single loop.',
    solution: `#include <stdio.h>
int main(void) {
    int n, prev, curr, ok = 1;
    if (scanf("%d", &n) != 1) return 0;
    for (int i = 0; i < n; i++) {
        scanf("%d", &curr);
        if (i > 0 && curr < prev) ok = 0;
        prev = curr;
    }
    printf("%s\\n", ok ? "YES" : "NO");
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-max-ones',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: 'Max Consecutive Ones',
    statement: 'Given a binary array of N elements containing only 0s and 1s, find and print the maximum number of consecutive 1s in the array. Input: first line N, second line N binary integers (0 or 1). Output: a single integer.',
    input: 'First line N (1 <= N <= 100000), second line N binary integers.',
    output: 'Maximum count of consecutive 1s.',
    samples: [
      { in: '6\n1 1 0 1 1 1\n', out: '3' },
      { in: '5\n1 0 1 1 0\n', out: '2' }
    ],
    tests: [
      { in: '4\n0 0 0 0\n', out: '0' },
      { in: '5\n1 1 1 1 1\n', out: '5' },
      { in: '8\n0 1 1 0 1 1 1 0\n', out: '3' },
      { in: '1\n1\n', out: '1' }
    ],
    hint: 'Increment a running counter on 1 and reset it to 0 whenever you see 0, tracking the maximum.',
    solution: `#include <stdio.h>
int main(void) {
    int n, x, cur = 0, best = 0;
    if (scanf("%d", &n) != 1) return 0;
    for (int i = 0; i < n; i++) {
        scanf("%d", &x);
        if (x == 1) {
            cur++;
            if (cur > best) best = cur;
        } else {
            cur = 0;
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
    id: 'c-arr-single-num',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: 'Single Number (Unique Element)',
    statement: 'Every element in an array of N integers appears exactly twice except for one element which appears only once. Find and print that single unique element in O(N) time and O(1) space. Input: first line N, second line N integers.',
    input: 'First line N (odd, 1 <= N <= 100000), second line N integers.',
    output: 'The unique integer.',
    samples: [
      { in: '5\n4 1 2 1 2\n', out: '4' },
      { in: '3\n2 2 1\n', out: '1' }
    ],
    tests: [
      { in: '1\n99\n', out: '99' },
      { in: '7\n-3 7 5 -3 5 9 7\n', out: '9' },
      { in: '5\n0 8 0 8 -12\n', out: '-12' }
    ],
    hint: 'Recall the XOR property: x ^ x = 0 and x ^ 0 = x.',
    solution: `#include <stdio.h>
int main(void) {
    int n, x, ans = 0;
    if (scanf("%d", &n) != 1) return 0;
    for (int i = 0; i < n; i++) {
        scanf("%d", &x);
        ans ^= x;
    }
    printf("%d\\n", ans);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-buy-sell',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: 'Best Time to Buy and Sell Stock',
    statement: 'Given an array of N stock prices where prices[i] is the price on day i, print the maximum profit achievable from a single buy followed by a later sell. If no profit is possible, print 0. Input: first line N, second line N integers.',
    input: 'First line N (1 <= N <= 100000), second line N stock prices.',
    output: 'Maximum profit integer.',
    samples: [
      { in: '6\n7 1 5 3 6 4\n', out: '5' },
      { in: '5\n7 6 4 3 1\n', out: '0' }
    ],
    tests: [
      { in: '1\n10\n', out: '0' },
      { in: '5\n2 4 1 7 5\n', out: '6' },
      { in: '4\n3 3 3 3\n', out: '0' },
      { in: '6\n1 2 3 4 5 6\n', out: '5' }
    ],
    hint: 'Track the lowest price seen so far as you scan left to right, and compute price - minPrice at each day.',
    solution: `#include <stdio.h>
int main(void) {
    int n, x, min_p = 0, best = 0;
    if (scanf("%d", &n) != 1) return 0;
    for (int i = 0; i < n; i++) {
        scanf("%d", &x);
        if (i == 0 || x < min_p) min_p = x;
        else if (x - min_p > best) best = x - min_p;
    }
    printf("%d\\n", best);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-leaders',
    topic: 'arrays',
    level: 1,
    interview: true,
    title: 'Leaders in an Array',
    statement: 'An element is a leader if it is greater than or equal to all elements to its right (the rightmost element is always a leader). Print all leaders in their original left-to-right order separated by spaces. Input: first line N, second line N integers.',
    input: 'First line N (1 <= N <= 100000), second line N integers.',
    output: 'Space-separated leaders in original order.',
    samples: [
      { in: '6\n16 17 4 3 5 2\n', out: '17 5 2' },
      { in: '5\n10 4 2 4 1\n', out: '10 4 4 1' }
    ],
    tests: [
      { in: '1\n7\n', out: '7' },
      { in: '4\n1 2 3 4\n', out: '4' },
      { in: '5\n9 7 5 3 1\n', out: '9 7 5 3 1' },
      { in: '5\n-5 -2 -8 -3 -4\n', out: '-2 -3 -4' }
    ],
    hint: 'Scan from right to left keeping track of the suffix maximum, collect leaders, then print them in reverse.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    int *a = (int *)malloc((size_t)n * sizeof(int));
    int *res = (int *)malloc((size_t)n * sizeof(int));
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    int k = 0, mx = a[n - 1];
    res[k++] = mx;
    for (int i = n - 2; i >= 0; i--) {
        if (a[i] >= mx) {
            mx = a[i];
            res[k++] = a[i];
        }
    }
    for (int i = k - 1; i >= 0; i--) {
        printf("%d%s", res[i], i == 0 ? "\\n" : " ");
    }
    free(a);
    free(res);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },

  // =========================================================================
  // MEDIUM CODING QUESTIONS (level: 2)
  // =========================================================================
  {
    type: 'code',
    id: 'c-arr-sort-012',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Sort Colors (0s, 1s, and 2s)',
    statement: 'Given an array of N integers containing only 0, 1, and 2, sort it in ascending order in a single pass using the Dutch National Flag algorithm (without using a library sort). Input: first line N, second line N integers in {0, 1, 2}. Output: sorted space-separated array.',
    input: 'First line N (1 <= N <= 100000), second line N integers (0, 1, or 2).',
    output: 'Sorted space-separated elements.',
    samples: [
      { in: '6\n2 0 2 1 1 0\n', out: '0 0 1 1 2 2' },
      { in: '3\n2 0 1\n', out: '0 1 2' }
    ],
    tests: [
      { in: '1\n1\n', out: '1' },
      { in: '5\n2 2 2 0 0\n', out: '0 0 2 2 2' },
      { in: '7\n1 2 0 1 2 0 1\n', out: '0 0 1 1 1 2 2' }
    ],
    hint: 'Maintain three pointers: low, mid, and high. Swap 0s to low and 2s to high.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    int *a = (int *)malloc((size_t)n * sizeof(int));
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    int low = 0, mid = 0, high = n - 1;
    while (mid <= high) {
        if (a[mid] == 0) {
            int t = a[low]; a[low] = a[mid]; a[mid] = t;
            low++; mid++;
        } else if (a[mid] == 1) {
            mid++;
        } else {
            int t = a[mid]; a[mid] = a[high]; a[high] = t;
            high--;
        }
    }
    for (int i = 0; i < n; i++) printf("%d%s", a[i], i + 1 == n ? "\\n" : " ");
    free(a);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-majority',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Majority Element (> N/2)',
    statement: 'Given an array of N integers where a majority element (occurring strictly more than N/2 times) is guaranteed to exist, find and print it in O(N) time and O(1) space using Boyer-Moore Voting. Input: first line N, second line N integers.',
    input: 'First line N (1 <= N <= 100000), second line N integers.',
    output: 'The majority element.',
    samples: [
      { in: '7\n2 2 1 1 1 2 2\n', out: '2' },
      { in: '3\n3 2 3\n', out: '3' }
    ],
    tests: [
      { in: '1\n5\n', out: '5' },
      { in: '5\n-1 -1 2 -1 3\n', out: '-1' },
      { in: '9\n4 4 4 4 4 1 2 3 5\n', out: '4' }
    ],
    hint: 'Keep a candidate and a count. When count hits 0, adopt the current element as the new candidate.',
    solution: `#include <stdio.h>
int main(void) {
    int n, x, cand = 0, cnt = 0;
    if (scanf("%d", &n) != 1) return 0;
    for (int i = 0; i < n; i++) {
        scanf("%d", &x);
        if (cnt == 0) { cand = x; cnt = 1; }
        else if (x == cand) cnt++;
        else cnt--;
    }
    printf("%d\\n", cand);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-product-except',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Product of Array Except Self',
    statement: 'Given an integer array of size N, print an array where the i-th element equals the product of all elements except a[i], without using the division operator and in O(N) time. Input: first line N, second line N integers. Output: N space-separated integers.',
    input: 'First line N (2 <= N <= 100000), second line N integers.',
    output: 'N space-separated products.',
    samples: [
      { in: '4\n1 2 3 4\n', out: '24 12 8 6' },
      { in: '5\n-1 1 0 -3 3\n', out: '0 0 9 0 0' }
    ],
    tests: [
      { in: '2\n5 7\n', out: '7 5' },
      { in: '4\n0 0 2 3\n', out: '0 0 0 0' },
      { in: '4\n-2 -3 -4 -5\n', out: '-60 -40 -30 -24' }
    ],
    hint: 'First fill result[i] with the prefix product of elements before i, then sweep right-to-left multiplying by the running suffix product.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long *a = (long long *)malloc((size_t)n * sizeof(long long));
    long long *out = (long long *)malloc((size_t)n * sizeof(long long));
    for (int i = 0; i < n; i++) scanf("%lld", &a[i]);
    long long pref = 1;
    for (int i = 0; i < n; i++) {
        out[i] = pref;
        pref *= a[i];
    }
    long long suff = 1;
    for (int i = n - 1; i >= 0; i--) {
        out[i] *= suff;
        suff *= a[i];
    }
    for (int i = 0; i < n; i++) printf("%lld%s", out[i], i + 1 == n ? "\\n" : " ");
    free(a);
    free(out);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-container-water',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Container With Most Water',
    statement: 'Given N non-negative integers representing vertical line heights at x = 0..N-1, find two lines that together with the x-axis hold the maximum amount of water and print the maximum area. Input: first line N, second line N heights.',
    input: 'First line N (2 <= N <= 100000), second line N non-negative integers.',
    output: 'Maximum water area integer.',
    samples: [
      { in: '9\n1 8 6 2 5 4 8 3 7\n', out: '49' },
      { in: '2\n1 1\n', out: '1' }
    ],
    tests: [
      { in: '5\n4 3 2 1 4\n', out: '16' },
      { in: '3\n1 2 1\n', out: '2' },
      { in: '6\n0 2 0 4 0 3\n', out: '8' }
    ],
    hint: 'Start two pointers at 0 and N-1. Compute area and always move the pointer with the smaller height inward.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long *h = (long long *)malloc((size_t)n * sizeof(long long));
    for (int i = 0; i < n; i++) scanf("%lld", &h[i]);
    int l = 0, r = n - 1;
    long long best = 0;
    while (l < r) {
        long long ht = h[l] < h[r] ? h[l] : h[r];
        long long area = ht * (r - l);
        if (area > best) best = area;
        if (h[l] < h[r]) l++;
        else r--;
    }
    printf("%lld\\n", best);
    free(h);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-subarray-sum-k',
    topic: 'arrays',
    level: 2,
    interview: true,
    title: 'Subarray Sum Equals K',
    statement: 'Given an array of N integers (which may include negative numbers and zero) and a target integer K, count and print the total number of contiguous subarrays whose sum equals K. Input: first line N and K, second line N integers.',
    input: 'First line N K (1 <= N <= 2000), second line N integers.',
    output: 'Total count of subarrays with sum K.',
    samples: [
      { in: '3 2\n1 1 1\n', out: '2' },
      { in: '3 3\n1 2 3\n', out: '2' }
    ],
    tests: [
      { in: '5 0\n1 -1 1 -1 0\n', out: '7' },
      { in: '4 5\n1 2 3 4\n', out: '1' },
      { in: '5 -2\n-1 -1 1 -1 -1\n', out: '4' }
    ],
    hint: 'Use prefix sums: subarray (i..j) sums to K iff prefix[j] - prefix[i-1] == K.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    long long k;
    if (scanf("%d %lld", &n, &k) != 2) return 0;
    long long *a = (long long *)malloc((size_t)n * sizeof(long long));
    for (int i = 0; i < n; i++) scanf("%lld", &a[i]);
    long long count = 0;
    for (int i = 0; i < n; i++) {
        long long sum = 0;
        for (int j = i; j < n; j++) {
            sum += a[j];
            if (sum == k) count++;
        }
    }
    printf("%lld\\n", count);
    free(a);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },

  // =========================================================================
  // HARD CODING QUESTIONS (level: 3)
  // =========================================================================
  {
    type: 'code',
    id: 'c-arr-trap-water',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'Trapping Rain Water',
    statement: 'Given N non-negative integers representing an elevation map where the width of each bar is 1, compute and print how much rainwater can be trapped after raining. Input: first line N, second line N heights.',
    input: 'First line N (1 <= N <= 100000), second line N non-negative integers.',
    output: 'Total units of trapped water.',
    samples: [
      { in: '12\n0 1 0 2 1 0 1 3 2 1 2 1\n', out: '6' },
      { in: '6\n4 2 0 3 2 5\n', out: '9' }
    ],
    tests: [
      { in: '3\n1 2 3\n', out: '0' },
      { in: '5\n3 0 0 2 0\n', out: '4' },
      { in: '4\n5 0 0 5\n', out: '10' },
      { in: '1\n7\n', out: '0' }
    ],
    hint: 'Use two pointers (left, right) maintaining leftMax and rightMax to accumulate trapped water in O(N) time and O(1) space.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long *h = (long long *)malloc((size_t)n * sizeof(long long));
    for (int i = 0; i < n; i++) scanf("%lld", &h[i]);
    int l = 0, r = n - 1;
    long long lmax = 0, rmax = 0, water = 0;
    while (l <= r) {
        if (h[l] <= h[r]) {
            if (h[l] >= lmax) lmax = h[l];
            else water += lmax - h[l];
            l++;
        } else {
            if (h[r] >= rmax) rmax = h[r];
            else water += rmax - h[r];
            r--;
        }
    }
    printf("%lld\\n", water);
    free(h);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-first-missing',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'First Missing Positive',
    statement: 'Given an unsorted array of N integers (may contain negatives, zeros, and duplicates), find and print the smallest missing positive integer (1, 2, 3, ...) in O(N) time and O(1) auxiliary space. Input: first line N, second line N integers.',
    input: 'First line N (1 <= N <= 100000), second line N integers.',
    output: 'Smallest missing positive integer.',
    samples: [
      { in: '3\n1 2 0\n', out: '3' },
      { in: '4\n3 4 -1 1\n', out: '2' }
    ],
    tests: [
      { in: '5\n7 8 9 11 12\n', out: '1' },
      { in: '4\n1 2 3 4\n', out: '5' },
      { in: '4\n1 1 2 2\n', out: '3' },
      { in: '3\n-5 -2 0\n', out: '1' }
    ],
    hint: 'Use cyclic placement: place every value x in [1..N] at index x - 1 by swapping, then find the first index where a[i] != i + 1.',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    int *a = (int *)malloc((size_t)n * sizeof(int));
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    for (int i = 0; i < n; i++) {
        while (a[i] >= 1 && a[i] <= n && a[a[i] - 1] != a[i]) {
            int target = a[i] - 1;
            int t = a[i];
            a[i] = a[target];
            a[target] = t;
        }
    }
    int ans = n + 1;
    for (int i = 0; i < n; i++) {
        if (a[i] != i + 1) { ans = i + 1; break; }
    }
    printf("%d\\n", ans);
    free(a);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-max-product',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'Maximum Product Subarray',
    statement: 'Given an integer array of N elements (including negatives and zeros), find the contiguous non-empty subarray with the largest product and print that maximum product. Input: first line N, second line N integers.',
    input: 'First line N (1 <= N <= 100000), second line N integers.',
    output: 'Maximum subarray product.',
    samples: [
      { in: '4\n2 3 -2 4\n', out: '6' },
      { in: '3\n-2 0 -1\n', out: '0' }
    ],
    tests: [
      { in: '1\n-5\n', out: '-5' },
      { in: '5\n-2 3 -4 2 -1\n', out: '48' },
      { in: '4\n-1 -2 -3 0\n', out: '6' },
      { in: '5\n2 -5 -2 -4 3\n', out: '24' }
    ],
    hint: 'Because a negative number flips sign, track BOTH the current maximum product and current minimum product ending at each index.',
    solution: `#include <stdio.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long x, curMax = 0, curMin = 0, best = 0;
    for (int i = 0; i < n; i++) {
        scanf("%lld", &x);
        if (i == 0) {
            curMax = curMin = best = x;
        } else {
            if (x < 0) {
                long long t = curMax; curMax = curMin; curMin = t;
            }
            curMax = (x > curMax * x) ? x : curMax * x;
            curMin = (x < curMin * x) ? x : curMin * x;
            if (curMax > best) best = curMax;
        }
    }
    printf("%lld\\n", best);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-count-inversions',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'Count Inversions in an Array',
    statement: 'Given an array of N integers, count and print the number of inversion pairs (i, j) such that i < j and a[i] > a[j]. Solve in O(N log N) using Merge Sort. Input: first line N, second line N integers.',
    input: 'First line N (1 <= N <= 100000), second line N integers.',
    output: 'Total number of inversions.',
    samples: [
      { in: '5\n2 4 1 3 5\n', out: '3' },
      { in: '5\n5 4 3 2 1\n', out: '10' }
    ],
    tests: [
      { in: '5\n1 2 3 4 5\n', out: '0' },
      { in: '4\n2 2 2 2\n', out: '0' },
      { in: '6\n8 4 2 1 5 3\n', out: '10' }
    ],
    hint: 'During the merge step of Merge Sort, whenever right[j] < left[i], add (mid - i + 1) to the inversion count.',
    solution: `#include <stdio.h>
#include <stdlib.h>

static long long mergeCount(long long *a, long long *tmp, int l, int m, int r) {
    int i = l, j = m + 1, k = l;
    long long inv = 0;
    while (i <= m && j <= r) {
        if (a[i] <= a[j]) tmp[k++] = a[i++];
        else { tmp[k++] = a[j++]; inv += (m - i + 1); }
    }
    while (i <= m) tmp[k++] = a[i++];
    while (j <= r) tmp[k++] = a[j++];
    for (int p = l; p <= r; p++) a[p] = tmp[p];
    return inv;
}

static long long sortCount(long long *a, long long *tmp, int l, int r) {
    if (l >= r) return 0;
    int m = l + (r - l) / 2;
    long long inv = sortCount(a, tmp, l, m);
    inv += sortCount(a, tmp, m + 1, r);
    inv += mergeCount(a, tmp, l, m, r);
    return inv;
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    long long *a = (long long *)malloc((size_t)n * sizeof(long long));
    long long *tmp = (long long *)malloc((size_t)n * sizeof(long long));
    for (int i = 0; i < n; i++) scanf("%lld", &a[i]);
    printf("%lld\\n", sortCount(a, tmp, 0, n - 1));
    free(a);
    free(tmp);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  },
  {
    type: 'code',
    id: 'c-arr-sliding-max',
    topic: 'arrays',
    level: 3,
    interview: true,
    title: 'Sliding Window Maximum',
    statement: 'Given an array of N integers and a window size K, print the maximum element in every contiguous subarray (window) of size K as the window slides from left to right. Input: first line N and K, second line N integers. Output: N - K + 1 space-separated integers.',
    input: 'First line N K (1 <= K <= N <= 100000), second line N integers.',
    output: 'Space-separated maximums for each window of size K.',
    samples: [
      { in: '8 3\n1 3 -1 -3 5 3 6 7\n', out: '3 3 5 5 6 7' },
      { in: '1 1\n1\n', out: '1' }
    ],
    tests: [
      { in: '5 2\n9 7 5 3 1\n', out: '9 7 5 3' },
      { in: '6 4\n4 2 12 3 8 7\n', out: '12 12 12' },
      { in: '5 5\n-4 -1 -9 -2 -6\n', out: '-1' }
    ],
    hint: 'Maintain a monotonic decreasing deque of indices: pop front if out of window, pop back while a[back] <= a[i].',
    solution: `#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n, k;
    if (scanf("%d %d", &n, &k) != 2) return 0;
    int *a = (int *)malloc((size_t)n * sizeof(int));
    int *dq = (int *)malloc((size_t)n * sizeof(int));
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    int head = 0, tail = 0, first = 1;
    for (int i = 0; i < n; i++) {
        while (head < tail && dq[head] <= i - k) head++;
        while (head < tail && a[dq[tail - 1]] <= a[i]) tail--;
        dq[tail++] = i;
        if (i >= k - 1) {
            printf("%s%d", first ? "" : " ", a[dq[head]]);
            first = 0;
        }
    }
    printf("\\n");
    free(a);
    free(dq);
    return 0;
}`,
    langs: ALL_LANGS,
    starter: C_STARTER
  }
];

async function seedArrays() {
  // 1. Merge into bank_seed.json (avoiding duplicates)
  const bankPath = path.resolve(__dirname, 'bank_seed.json');
  if (fs.existsSync(bankPath)) {
    const bank = JSON.parse(fs.readFileSync(bankPath, 'utf8'));
    const existingIds = new Set((bank.items || []).map((it) => it.id));
    let addedToJson = 0;
    for (const q of ARRAYS_QUESTIONS) {
      if (!existingIds.has(q.id)) {
        bank.items.push(q);
        existingIds.add(q.id);
        addedToJson++;
      }
    }
    if (addedToJson > 0) {
      fs.writeFileSync(bankPath, JSON.stringify(bank, null, 2) + '\n', 'utf8');
      console.log(`✓ Added ${addedToJson} new Arrays questions to bank_seed.json`);
    } else {
      console.log('✓ bank_seed.json already contains all Arrays questions.');
    }
  }

  // 2. Upsert into PostgreSQL cq_questions
  const prisma = new PrismaClient();
  try {
    let upserted = 0;
    for (const it of ARRAYS_QUESTIONS) {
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
          topic: 'arrays',
          level: Math.min(3, Math.max(1, it.level || 1)),
          interview: Boolean(it.interview),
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
          topic: 'arrays',
          level: Math.min(3, Math.max(1, it.level || 1)),
          interview: Boolean(it.interview),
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
    const totalArrays = await prisma.question.count({ where: { topic: 'arrays', active: true } });
    console.log(`✓ Upserted ${upserted} Arrays questions into PostgreSQL (total active Arrays questions: ${totalArrays}).`);
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { ARRAYS_QUESTIONS, seedArrays };

if (require.main === module) {
  seedArrays()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Failed to seed Arrays questions:', err);
      process.exit(1);
    });
}
