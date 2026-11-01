// Learning path order matters: "Recommended next" walks topics in this order.
module.exports = [
  { track: 'programming', id: 'basics', name: 'Basics & I/O', icon: '🧱', notes: [
    'Every C program starts at int main(void) and returns 0 on success.',
    'printf formats: %d int, %ld long, %lld long long, %f double, %c char, %s string, %zu size_t.',
    'scanf needs the ADDRESS of a variable: scanf("%d", &n). Strings (char arrays) are already addresses.',
    'Integer division truncates: 7/2 is 3. Make one side a double (7/2.0) to get 3.5.'] },
  { track: 'programming', id: 'operators', name: 'Operators & Expressions', icon: '➗', notes: [
    'x++ gives the old value then increments; ++x increments first then gives the new value.',
    '* / % bind tighter than + -. When unsure, add parentheses.',
    '&& and || short-circuit: the right side may never run.',
    'Modifying a variable twice in one expression (i++ + ++i) is undefined behaviour.'] },
  { track: 'programming', id: 'conditions', name: 'Decisions (if / switch)', icon: '🔀', notes: [
    '= assigns, == compares. if (x = 0) is always false and silently changes x.',
    'An else binds to the nearest unmatched if. Use braces to make intent explicit.',
    'switch cases fall through until a break.',
    'Order else-if chains from the most specific / highest range first.'] },
  { track: 'programming', id: 'loops', name: 'Loops', icon: '🔁', notes: [
    'for (init; condition; update) — know exactly how many times it runs.',
    'A stray semicolon after for(...) makes an empty loop body.',
    'do-while always runs at least once.',
    'Digit tricks: n % 10 gives the last digit, n / 10 removes it.'] },
  { track: 'programming', id: 'patterns', name: 'Pattern Printing', icon: '🔺', notes: [
    'Outer loop = rows, inner loop(s) = what goes on each row.',
    'Write the count of spaces and stars for row i as a formula before coding.',
    'Avoid trailing spaces at the end of each line — graders compare exactly.'] },
  { track: 'programming', id: 'arrays', name: 'Arrays', icon: '📦', notes: [
    'Indexes run 0 .. n-1. a[n] is out of bounds (undefined behaviour).',
    'sizeof(a)/sizeof(a[0]) works only where a is a real array, not a pointer parameter.',
    'Partially initialised arrays fill the rest with 0: int a[5] = {1,2};',
    'Many interview problems are one pass with two pointers or a running value.'] },
  { track: 'programming', id: 'strings', name: 'Strings', icon: '🔤', notes: [
    "A C string is a char array ending with '\\0'. strlen does not count it, sizeof does.",
    'Compare strings with strcmp, never with ==.',
    'String literals are read-only: char *p = "hi"; p[0] = \'H\'; is undefined behaviour.',
    'fgets(s, size, stdin) reads a whole line including the newline — strip it.'] },
  { track: 'programming', id: 'functions', name: 'Functions & Recursion', icon: '🧩', notes: [
    'Arguments are passed by value: the function gets a copy.',
    'static local variables keep their value between calls.',
    'Every recursion needs a base case that stops it.',
    'Macros are text substitution: always parenthesise macro parameters.'] },
  { track: 'programming', id: 'pointers', name: 'Pointers', icon: '👉', notes: [
    '&x is the address of x; *p is the value at address p.',
    'p + 1 moves by sizeof(*p) bytes, not by 1 byte.',
    'a[i] is exactly *(a + i).',
    'Never return the address of a local variable.'] },
  { track: 'programming', id: 'structs', name: 'Structs & Memory', icon: '🏗️', notes: [
    'Use . for a struct variable and -> for a pointer to a struct.',
    'The compiler may add padding, so sizeof(struct) can exceed the sum of its members.',
    'Every malloc/calloc needs exactly one free. calloc zero-fills.',
    'Using memory after free (or freeing twice) is undefined behaviour.'] },
  { track: 'programming', id: 'bits', name: 'Bit Manipulation', icon: '⚙️', notes: [
    'x & 1 tests odd; x & (x - 1) clears the lowest set bit.',
    'x << k multiplies by 2^k; x >> k divides by 2^k for non-negative x.',
    'a ^ a = 0 and a ^ 0 = a — the basis of the XOR tricks.',
    'Mixing signed and unsigned in a comparison converts the signed value to unsigned.'] },
  // ---------------- Aptitude
  { track: 'aptitude', id: 'quant', name: 'Quantitative Aptitude', icon: '🔢', notes: [
    'Speed: km/h × 5/18 = m/s. Time = Distance ÷ Speed.',
    'Simple interest = P × R × T / 100. Compound amount = P × (1 + R/100)^T.',
    'Work: if A takes a days, A does 1/a of the job per day. Add rates, not days.',
    'Profit % = (SP − CP) / CP × 100 — always on cost price.'] },
  { track: 'aptitude', id: 'logical', name: 'Logical Reasoning', icon: '🧩', notes: [
    'Series: check differences, then ratios, then squares/cubes.',
    'Clock angle = |30H − 5.5M| degrees.',
    'Days: add the remainder of (days ÷ 7) to the weekday.',
    'Blood relations: draw a small family tree before answering.'] },
  { track: 'aptitude', id: 'verbal', name: 'Verbal Ability', icon: '📝', notes: [
    '"Since" goes with a point in time (since 2019); "for" goes with a duration (for 3 years).',
    'Third-person singular takes -s: he likes, she doesn\'t like.',
    'Read the whole sentence before choosing a word — context decides.'] },
  // ---------------- Technical / IT
  { track: 'technical', id: 'os', name: 'Operating Systems', icon: '⚙️', notes: [
    'Deadlock needs all four: mutual exclusion, hold and wait, no preemption, circular wait.',
    'Threads of one process share code, data and heap; each has its own stack and registers.',
    'Thrashing = the system spends more time paging than executing.'] },
  { track: 'technical', id: 'dbms', name: 'Databases (DBMS)', icon: '🗄️', notes: [
    'ACID = Atomicity, Consistency, Isolation, Durability.',
    '1NF: atomic values · 2NF: no partial dependency · 3NF: no transitive dependency.',
    'DELETE removes chosen rows (can be rolled back); TRUNCATE removes all rows fast; DROP removes the table.'] },
  { track: 'technical', id: 'networks', name: 'Computer Networks', icon: '🌐', notes: [
    'OSI has 7 layers: Physical, Data Link, Network, Transport, Session, Presentation, Application.',
    'TCP is connection-oriented and reliable; UDP is connectionless and faster.',
    'Common ports: HTTP 80, HTTPS 443, SSH 22, DNS 53.'] },
];
