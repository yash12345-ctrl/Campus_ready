// Multiple-choice questions. `answer` is the 0-based index of the correct option.
// `wrap: true`  -> scripts/build-bank.js compiles `code` inside main() and checks the printed output equals options[answer].
// `prog`        -> full program used for that same check (when the snippet has its own functions).
// Neither       -> conceptual question (checked by review, not by compiler).
const R = String.raw;
module.exports = [
  // ---------- basics ----------
  { id: 'q-intdiv', topic: 'basics', level: 1, title: 'Integer division',
    code: R`printf("%d", 7 / 2);`, q: 'What is printed?', options: ['3.5', '3', '4', 'Compile error'], answer: 1, wrap: true,
    explain: 'Both operands are int, so the result is int and the fraction is discarded (truncated toward zero).' },
  { id: 'q-floatfmt', topic: 'basics', level: 1, title: 'Float formatting',
    code: R`printf("%.2f", 7 / 2.0);`, q: 'What is printed?', options: ['3.00', '3.50', '3.5', '3'], answer: 1, wrap: true,
    explain: '2.0 is a double, so 7/2.0 = 3.5; %.2f prints two digits after the point.' },
  { id: 'q-charmath', topic: 'basics', level: 1, title: 'Characters are numbers',
    code: R`char c = 'A';
printf("%c %d", c + 2, c);`, q: 'What is printed?', options: ['C 65', 'B 65', 'C 67', '67 65'], answer: 0, wrap: true,
    explain: "'A' is 65 in ASCII. c + 2 is 67, which %c prints as 'C'." },
  { id: 'q-llfmt', topic: 'basics', level: 1, title: 'Format specifiers',
    q: 'Which printf format specifier prints a long long?', options: ['%l', '%ld', '%lld', '%ll'], answer: 2,
    explain: '%lld is long long; %ld is long. Using the wrong one is undefined behaviour.' },
  { id: 'q-scanf-amp', topic: 'basics', level: 1, title: 'Why & in scanf?', interview: true,
    code: R`int n;
scanf("%d", &n);`, q: 'Why does scanf need &n instead of n?',
    options: ['It is optional style', 'scanf needs the address of n to store the value there', '& converts input to an integer', 'It prints the address of n'], answer: 1,
    explain: 'C passes arguments by value. To let scanf modify n, you pass a pointer to n.' },

  // ---------- operators ----------
  { id: 'inc', topic: 'operators', level: 1, title: 'Post-increment vs pre-decrement',
    code: R`int a = 8, b = 4;
int x = a++;
int y = --b;
int z = x + y;
printf("%d %d %d", a, b, z);`, q: 'What is printed?', options: ['8 4 12', '9 3 11', '9 4 12', '8 3 11'], answer: 1, wrap: true,
    explain: 'x gets the old a (8) and a becomes 9; b becomes 3 and y gets 3; z = 8 + 3 = 11.' },
  { id: 'q-prec', topic: 'operators', level: 1, title: 'Operator precedence',
    code: R`printf("%d", 2 + 3 * 4 - 6 / 2);`, q: 'What is printed?', options: ['17', '11', '7', '14'], answer: 1, wrap: true,
    explain: '* and / first: 2 + 12 - 3 = 11.' },
  { id: 'q-negmod', topic: 'operators', level: 2, title: 'Negative division and modulus', interview: true,
    code: R`printf("%d %d", -7 / 2, -7 % 2);`, q: 'What is printed (C99 or later)?', options: ['-4 1', '-3 -1', '-3 1', '-4 -1'], answer: 1, wrap: true,
    explain: 'Since C99 division truncates toward zero, so -7/2 = -3, and (a/b)*b + a%b == a gives -7 % 2 = -1.' },
  { id: 'q-shortcirc', topic: 'operators', level: 2, title: 'Short-circuit evaluation', interview: true,
    code: R`int a = 0, b = 5;
if (a && ++b) { }
printf("%d", b);`, q: 'What is printed?', options: ['6', '5', '0', 'Compile error'], answer: 1, wrap: true,
    explain: 'a is 0 (false), so && stops and ++b never runs.' },
  { id: 'q-comma', topic: 'operators', level: 2, title: 'The comma operator', interview: true,
    code: R`int a = (1, 2, 3);
printf("%d", a);`, q: 'What is printed?', options: ['1', '3', '6', 'Compile error'], answer: 1, wrap: true,
    explain: 'The comma operator evaluates left to right and yields the last value.' },
  { id: 'q-ternary', topic: 'operators', level: 1, title: 'Ternary operator',
    code: R`int x = 5;
printf("%s", x % 2 ? "odd" : "even");`, q: 'What is printed?', options: ['odd', 'even', '1', '0'], answer: 0, wrap: true,
    explain: '5 % 2 is 1 (true), so the first branch is chosen.' },
  { id: 'q-ub-incr', topic: 'operators', level: 3, title: 'i++ + ++i', interview: true,
    code: R`int i = 5;
printf("%d", i++ + ++i);`, q: 'What does the C standard say this prints?', options: ['11', '12', '13', 'Undefined behaviour'], answer: 3,
    explain: 'i is modified twice without a sequence point. Different compilers print different values; the correct interview answer is "undefined behaviour".' },

  // ---------- conditions ----------
  { id: 'if', topic: 'conditions', level: 1, title: 'Choose the correct branch',
    code: R`int marks = 82;
if (marks >= 90) printf("A+");
else if (marks >= 75) printf("A");
else printf("B");`, q: 'What is printed for marks = 82?', options: ['A+', 'A', 'B', 'No output'], answer: 1, wrap: true,
    explain: '82 is below 90 and at least 75.' },
  { id: 'bug', topic: 'conditions', level: 1, title: 'Assignment or comparison?',
    code: R`int age = 18;
if (age = 18) printf("Adult");`, q: 'Which correction tests equality?', options: ['if (age = 18)', 'if (age == 18)', 'if (age != 18)', 'if (age => 18)'], answer: 1,
    explain: '== compares; = assigns.' },
  { id: 'q-switch-fall', topic: 'conditions', level: 2, title: 'switch fall-through', interview: true,
    code: R`int n = 2;
switch (n) {
  case 1: printf("A");
  case 2: printf("B");
  case 3: printf("C"); break;
  default: printf("D");
}`, q: 'What is printed?', options: ['B', 'BC', 'BCD', 'ABC'], answer: 1, wrap: true,
    explain: 'Execution enters at case 2 and falls through into case 3 until break.' },
  { id: 'q-dangling-else', topic: 'conditions', level: 2, title: 'Dangling else', interview: true,
    code: R`int a = 5, b = 10;
if (a > 10)
  if (b > 5) printf("X");
else printf("Y");
printf("Z");`, q: 'What is printed?', options: ['YZ', 'Z', 'XZ', 'XYZ'], answer: 1, wrap: true,
    explain: 'The else belongs to the inner if regardless of indentation. The outer if is false, so only Z prints.' },
  { id: 'q-assign-cond', topic: 'conditions', level: 1, title: 'if (x = 0)',
    code: R`int x = 0;
if (x = 0) printf("A");
else printf("B");`, q: 'What is printed?', options: ['A', 'B', 'AB', 'Compile error'], answer: 1, wrap: true,
    explain: 'x = 0 assigns 0, and the expression value 0 is false.' },

  // ---------- loops ----------
  { id: 'q-loop-step', topic: 'loops', level: 1, title: 'Loop step',
    code: R`for (int i = 0; i < 10; i += 3)
  printf("%d ", i);`, q: 'What is printed?', options: ['0 3 6 9', '0 3 6 9 12', '3 6 9', '0 3 6'], answer: 0, wrap: true,
    explain: 'i takes 0, 3, 6, 9; then 12 fails the condition.' },
  { id: 'q-semicolon', topic: 'loops', level: 2, title: 'The stray semicolon', interview: true,
    code: R`int i;
for (i = 0; i < 5; i++);
printf("%d", i);`, q: 'What is printed?', options: ['01234', '5', '4', '0'], answer: 1, wrap: true,
    explain: 'The ; is an empty loop body. The loop finishes with i = 5, then printf runs once.' },
  { id: 'q-dowhile', topic: 'loops', level: 1, title: 'do-while',
    code: R`int n = 10;
do {
  printf("Hi");
} while (n < 5);`, q: 'What is printed?', options: ['Nothing', 'Hi', 'Infinite loop', 'Compile error'], answer: 1, wrap: true,
    explain: 'The body of a do-while runs once before the condition is checked.' },
  { id: 'q-continue', topic: 'loops', level: 1, title: 'break and continue',
    code: R`for (int i = 1; i <= 5; i++) {
  if (i == 3) continue;
  if (i == 5) break;
  printf("%d", i);
}`, q: 'What is printed?', options: ['1245', '124', '12', '1234'], answer: 1, wrap: true,
    explain: '3 is skipped by continue; the loop stops at 5 before printing.' },
  { id: 'q-nested-count', topic: 'loops', level: 2, title: 'Counting nested iterations', interview: true,
    code: R`int c = 0;
for (int i = 0; i < 3; i++)
  for (int j = i; j < 3; j++)
    c++;
printf("%d", c);`, q: 'What is printed?', options: ['9', '6', '3', '5'], answer: 1, wrap: true,
    explain: 'The inner loop runs 3 + 2 + 1 = 6 times.' },

  // ---------- patterns ----------
  { id: 'q-pattern-stars', topic: 'patterns', level: 1, title: 'Count the stars',
    code: R`for (int i = 1; i <= 4; i++) {
  for (int j = 1; j <= i; j++) printf("*");
  printf("\n");
}`, q: 'How many * are printed in total?', options: ['4', '10', '16', '8'], answer: 1,
    explain: 'Rows print 1, 2, 3, 4 stars: 1 + 2 + 3 + 4 = 10.' },

  // ---------- arrays ----------
  { id: 'q-arr-size', topic: 'arrays', level: 1, title: 'Array length',
    code: R`int a[] = {4, 8, 15, 16, 23};
printf("%zu", sizeof(a) / sizeof(a[0]));`, q: 'What is printed?', options: ['20', '5', '4', 'Depends on the compiler'], answer: 1, wrap: true,
    explain: 'Total bytes divided by bytes per element gives the element count, 5.' },
  { id: 'q-arr-init', topic: 'arrays', level: 1, title: 'Partial initialisation', interview: true,
    code: R`int a[5] = {1, 2};
printf("%d %d", a[1], a[4]);`, q: 'What is printed?', options: ['2 0', '2 garbage', '1 2', 'Compile error'], answer: 0, wrap: true,
    explain: 'Elements without an initialiser are set to 0.' },
  { id: 'q-arr-oob', topic: 'arrays', level: 2, title: 'Out of bounds', interview: true,
    code: R`int a[5];
a[10] = 3;`, q: 'What does C guarantee here?', options: ['A compile error', 'a[10] becomes 0', 'Nothing — it is undefined behaviour', 'The index wraps around to a[0]'], answer: 2,
    explain: 'C does no bounds checking. Writing outside the array is undefined behaviour and may corrupt other data.' },
  { id: 'q-arr-param', topic: 'arrays', level: 2, title: 'Arrays as parameters', interview: true,
    code: R`void f(int a[10]) {
  printf("%zu", sizeof(a));
}`, q: 'Inside f, sizeof(a) equals…', options: ['10 * sizeof(int)', 'sizeof(int *)', '10', '0'], answer: 1,
    explain: 'An array parameter is really a pointer. Pass the length as a separate argument.' },
  { id: 'q-i-arr', topic: 'arrays', level: 2, title: '2[a]?', interview: true,
    code: R`int a[] = {10, 20, 30};
printf("%d", 2[a]);`, q: 'What is printed?', options: ['Compile error', '30', '20', 'Undefined behaviour'], answer: 1, wrap: true,
    explain: 'a[i] means *(a + i), which equals *(i + a), i.e. i[a].' },

  // ---------- strings ----------
  { id: 'q-strlen-sizeof', topic: 'strings', level: 1, title: 'strlen vs sizeof', interview: true,
    code: R`char s[] = "hello";
printf("%zu %zu", strlen(s), sizeof(s));`, q: 'What is printed?', options: ['5 5', '6 6', '5 6', '6 5'], answer: 2, wrap: true,
    explain: "strlen counts characters before '\\0' (5); sizeof counts the whole array including '\\0' (6)." },
  { id: 'q-str-compare', topic: 'strings', level: 2, title: 'Comparing strings with ==', interview: true,
    code: R`char a[] = "hi", b[] = "hi";
if (a == b) printf("same");
else printf("different");`, q: 'What is printed?', options: ['same', 'different', 'Compile error', 'Undefined behaviour'], answer: 1, wrap: true,
    explain: 'a == b compares the two array addresses, which differ. Use strcmp(a, b) == 0.' },
  { id: 'q-strcmp', topic: 'strings', level: 1, title: 'strcmp result',
    code: R`printf("%d", strcmp("apple", "apple"));`, q: 'What is printed?', options: ['1', '0', '-1', 'true'], answer: 1, wrap: true,
    explain: 'strcmp returns 0 when the strings are equal.' },
  { id: 'q-literal-mod', topic: 'strings', level: 2, title: 'Modifying a string literal', interview: true,
    code: R`char *p = "hello";
p[0] = 'H';`, q: 'What happens?', options: ['p becomes "Hello"', 'Compile error', 'Undefined behaviour — literals are read-only', 'p becomes NULL'], answer: 2,
    explain: 'Use char p[] = "hello"; to get a modifiable copy.' },
  { id: 'q-null-term', topic: 'strings', level: 1, title: 'End of a string',
    q: 'What marks the end of a C string?', options: ["'\\n'", "'\\0'", 'EOF', 'A length stored before the text'], answer: 1,
    explain: "C strings are terminated by the null character '\\0'." },

  // ---------- functions ----------
  { id: 'pbv', topic: 'functions', level: 1, title: 'Pass-by-value',
    code: R`void change(int n) { n = 50; }

int x = 10;
change(x);
printf("%d", x);`, q: 'After change(x), what is printed?', options: ['10', '50', '0', 'Undefined'], answer: 0,
    prog: R`#include <stdio.h>
void change(int n) { n = 50; }
int main(void) { int x = 10; change(x); printf("%d", x); return 0; }`,
    explain: 'The function receives a copy of x.' },
  { id: 'q-static', topic: 'functions', level: 2, title: 'static local variable', interview: true,
    code: R`void f(void) {
  static int c = 0;
  c++;
  printf("%d", c);
}
/* main calls f(); f(); f(); */`, q: 'What is printed?', options: ['111', '123', '000', '333'], answer: 1,
    prog: R`#include <stdio.h>
void f(void) { static int c = 0; c++; printf("%d", c); }
int main(void) { f(); f(); f(); return 0; }`,
    explain: 'A static local is initialised once and keeps its value between calls.' },
  { id: 'q-recursion', topic: 'functions', level: 1, title: 'Recursive factorial',
    code: R`int f(int n) { return n <= 1 ? 1 : n * f(n - 1); }
/* printf("%d", f(5)); */`, q: 'What is printed?', options: ['15', '120', '24', '5'], answer: 1,
    prog: R`#include <stdio.h>
int f(int n) { return n <= 1 ? 1 : n * f(n - 1); }
int main(void) { printf("%d", f(5)); return 0; }`,
    explain: '5 * 4 * 3 * 2 * 1 = 120.' },
  { id: 'q-recur-print', topic: 'functions', level: 2, title: 'Print order in recursion', interview: true,
    code: R`void p(int n) {
  if (n == 0) return;
  p(n - 1);
  printf("%d", n);
}
/* p(3); */`, q: 'What is printed?', options: ['321', '123', '3210', '0123'], answer: 1,
    prog: R`#include <stdio.h>
void p(int n) { if (n == 0) return; p(n - 1); printf("%d", n); }
int main(void) { p(3); return 0; }`,
    explain: 'The printf runs after the recursive call returns, so the deepest call (1) prints first.' },
  { id: 'q-printf-ret', topic: 'functions', level: 2, title: 'printf returns a value', interview: true,
    code: R`printf("%d", printf("Hi"));`, q: 'What is printed?', options: ['2Hi', 'Hi2', 'Hi', '2'], answer: 1, wrap: true,
    explain: 'The inner printf runs first, prints Hi and returns 2 (characters written); the outer one prints 2.' },
  { id: 'q-macro', topic: 'functions', level: 2, title: 'Macro pitfall', interview: true,
    code: R`#define SQ(x) x * x
printf("%d", SQ(2 + 3));`, q: 'What is printed?', options: ['25', '11', '10', '13'], answer: 1,
    prog: R`#include <stdio.h>
#define SQ(x) x * x
int main(void) { printf("%d", SQ(2 + 3)); return 0; }`,
    explain: 'It expands to 2 + 3 * 2 + 3 = 11. Write #define SQ(x) ((x) * (x)).' },

  // ---------- pointers ----------
  { id: 'q-ptr-basic', topic: 'pointers', level: 1, title: 'Write through a pointer',
    code: R`int x = 10;
int *p = &x;
*p = 20;
printf("%d", x);`, q: 'What is printed?', options: ['10', '20', 'An address', 'Compile error'], answer: 1, wrap: true,
    explain: 'p points to x, so *p = 20 changes x.' },
  { id: 'q-ptr-arith', topic: 'pointers', level: 1, title: 'Pointer arithmetic',
    code: R`int a[] = {1, 2, 3, 4};
int *p = a;
p += 2;
printf("%d", *p);`, q: 'What is printed?', options: ['2', '3', '4', 'An address'], answer: 1, wrap: true,
    explain: 'p + 2 moves two ints forward, to a[2].' },
  { id: 'q-ptr-postinc', topic: 'pointers', level: 2, title: '*p++', interview: true,
    code: R`int a[] = {10, 20, 30};
int *p = a;
printf("%d ", *p++);
printf("%d", *p);`, q: 'What is printed?', options: ['11 11', '10 20', '20 20', '10 11'], answer: 1, wrap: true,
    explain: '*p++ is *(p++): it reads a[0] then moves p to a[1].' },
  { id: 'q-dblptr', topic: 'pointers', level: 2, title: 'Pointer to pointer',
    code: R`int x = 7, *p = &x, **q = &p;
**q = 9;
printf("%d", x);`, q: 'What is printed?', options: ['7', '9', 'An address', 'Compile error'], answer: 1, wrap: true,
    explain: '*q is p and **q is x.' },
  { id: 'q-ptr-diff', topic: 'pointers', level: 2, title: 'Pointer subtraction',
    code: R`int a[10];
printf("%td", &a[7] - &a[2]);`, q: 'What is printed?', options: ['20', '5', '7', 'Depends on sizeof(int)'], answer: 1, wrap: true,
    explain: 'Subtracting pointers gives the distance in elements, not bytes.' },
  { id: 'q-const-ptr', topic: 'pointers', level: 3, title: 'const int * vs int * const', interview: true,
    code: R`const int *p;`, q: 'What does this declaration mean?',
    options: ['p itself cannot be changed', 'The int cannot be modified through p, but p can point elsewhere', 'Both p and the int are constant', 'It is invalid C'], answer: 1,
    explain: 'Read right to left: p is a pointer to a const int. int *const p would make the pointer itself constant.' },
  { id: 'q-dangling', topic: 'pointers', level: 2, title: 'Returning a local address', interview: true,
    code: R`int *make(void) {
  int x = 5;
  return &x;
}`, q: 'Using the returned pointer is…', options: ['Safe', 'A dangling pointer — undefined behaviour', 'Automatically copied to the heap', 'Always NULL'], answer: 1,
    explain: 'x stops existing when make returns. Return the value, use static, or malloc.' },

  // ---------- structs & memory ----------
  { id: 'q-struct-pad', topic: 'structs', level: 2, title: 'Struct padding', interview: true,
    code: R`struct S { char c; int i; };
printf("%zu", sizeof(struct S));`, q: 'On a typical 32/64-bit compiler with 4-byte int, what is printed?', options: ['5', '8', '4', '16'], answer: 1, wrap: true,
    explain: '3 padding bytes after c align i to a 4-byte boundary: 1 + 3 + 4 = 8.' },
  { id: 'q-struct-arrow', topic: 'structs', level: 1, title: '. or ->',
    q: 'p is a pointer to a struct with member x. How do you read x?', options: ['p.x', 'p->x', '*p.x', 'p::x'], answer: 1,
    explain: 'p->x is shorthand for (*p).x. *p.x parses as *(p.x).' },
  { id: 'q-malloc-calloc', topic: 'structs', level: 2, title: 'malloc vs calloc', interview: true,
    q: 'What is the main difference between malloc and calloc?',
    options: ['calloc takes (count, size) and zero-fills the memory', 'malloc is always faster', 'calloc allocates on the stack', 'There is no difference'], answer: 0,
    explain: 'malloc memory is uninitialised; calloc sets every byte to zero.' },
  { id: 'q-free-twice', topic: 'structs', level: 2, title: 'Double free', interview: true,
    code: R`int *p = malloc(sizeof(int));
free(p);
free(p);`, q: 'What happens?', options: ['Nothing', 'Undefined behaviour (double free)', 'The memory is freed twice as fast', 'Compile error'], answer: 1,
    explain: 'Set p = NULL after free; free(NULL) is safe.' },
  { id: 'q-leak', topic: 'structs', level: 1, title: 'Memory leak',
    code: R`void f(void) {
  int *p = malloc(100);
}`, q: 'Calling f() many times causes…', options: ['Stack overflow', 'A memory leak', 'An immediate crash', 'Nothing'], answer: 1,
    explain: 'The pointer is lost when f returns, so the 100 bytes can never be freed.' },
  { id: 'q-union', topic: 'structs', level: 2, title: 'Union size', interview: true,
    code: R`union U { int i; char c; };
printf("%zu", sizeof(union U));`, q: 'With 4-byte int, what is printed?', options: ['5', '4', '1', '8'], answer: 1, wrap: true,
    explain: 'All members share the same memory; the size is that of the largest member.' },

  // ---------- bits ----------
  { id: 'q-and-trick', topic: 'bits', level: 2, title: 'x & (x - 1)', interview: true,
    code: R`int x = 12;
printf("%d", x & (x - 1));`, q: 'What is printed?', options: ['12', '8', '11', '4'], answer: 1, wrap: true,
    explain: '1100 & 1011 = 1000: the lowest set bit is cleared.' },
  { id: 'q-xor', topic: 'bits', level: 2, title: 'XOR swap', interview: true,
    code: R`int a = 5, b = 9;
a ^= b; b ^= a; a ^= b;
printf("%d %d", a, b);`, q: 'What is printed?', options: ['9 5', '5 9', '0 0', '12 12'], answer: 0, wrap: true,
    explain: 'Three XORs swap two values without a temporary.' },
  { id: 'q-shift', topic: 'bits', level: 1, title: 'Left shift',
    code: R`printf("%d", 5 << 2);`, q: 'What is printed?', options: ['10', '20', '7', '1'], answer: 1, wrap: true,
    explain: 'Shifting left by 2 multiplies by 4.' },
  { id: 'q-unsigned-cmp', topic: 'bits', level: 3, title: 'Signed vs unsigned comparison', interview: true,
    code: R`if (-1 < sizeof(int)) printf("Yes");
else printf("No");`, q: 'What is printed?', options: ['Yes', 'No', 'Compile error', 'Depends on the value of int'], answer: 1, wrap: true,
    explain: 'sizeof gives an unsigned size_t, so -1 is converted to a huge unsigned value.' },
  { id: 'q-uint-wrap', topic: 'bits', level: 2, title: 'Unsigned wrap-around', interview: true,
    code: R`unsigned int x = 0;
x--;
printf("%u", x);`, q: 'With 32-bit unsigned int, what is printed?', options: ['-1', '0', '4294967295', 'Undefined behaviour'], answer: 2, wrap: true,
    explain: 'Unsigned arithmetic wraps modulo 2^32 — this is well defined, unlike signed overflow.' },
];
