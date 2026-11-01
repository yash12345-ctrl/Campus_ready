// Auto-graded coding problems. Expected outputs are NOT written by hand:
// scripts/build-bank.js compiles `solution`, runs it on every input in samples + tests,
// and stores the outputs in data/bank.json. Students see samples; tests stay hidden on the server.
const R = String.raw;
module.exports = [
  // ================= basics =================
  { id: 'c-hello', topic: 'basics', level: 1, title: 'Hello, World!',
    statement: 'Print exactly: Hello, World!', input: 'None.', output: 'Hello, World!',
    samples: [''], tests: [], hint: 'printf("Hello, World!\\n");',
    solution: R`#include <stdio.h>
int main(void) {
    printf("Hello, World!\n");
    return 0;
}` },
  { id: 'c-sum2', topic: 'basics', level: 1, title: 'Add two numbers',
    statement: 'Read two integers and print their sum.', input: 'Two integers a and b (|a|, |b| ≤ 10^9).', output: 'a + b',
    samples: ['3 5'], tests: ['-4 10', '1000000000 1000000000', '0 0', '-7 -8'], hint: 'The sum can exceed int range — use long long and %lld.',
    solution: R`#include <stdio.h>
int main(void) {
    long long a, b;
    scanf("%lld %lld", &a, &b);
    printf("%lld\n", a + b);
    return 0;
}` },
  { id: 'c-c2f', topic: 'basics', level: 1, title: 'Celsius to Fahrenheit',
    statement: 'Convert a temperature from Celsius to Fahrenheit using F = C × 9 / 5 + 32.', input: 'A real number C.', output: 'F with exactly 2 digits after the decimal point.',
    samples: ['100'], tests: ['0', '-40', '36.6', '25.5'], hint: 'Use double and printf("%.2f\\n", f). Beware 9/5 in integer arithmetic is 1.',
    solution: R`#include <stdio.h>
int main(void) {
    double c;
    scanf("%lf", &c);
    printf("%.2f\n", c * 9.0 / 5.0 + 32.0);
    return 0;
}` },
  { id: 'c-swap', topic: 'basics', level: 1, title: 'Swap two numbers', interview: true,
    statement: 'Read a and b, swap them, and print the new a and b.', input: 'Two integers a b.', output: 'b a (separated by a space).',
    samples: ['3 7'], tests: ['-1 5', '0 0', '100 -100'], hint: 'Use a temporary variable: t = a; a = b; b = t;',
    solution: R`#include <stdio.h>
int main(void) {
    int a, b, t;
    scanf("%d %d", &a, &b);
    t = a; a = b; b = t;
    printf("%d %d\n", a, b);
    return 0;
}` },
  { id: 'c-avg3', topic: 'basics', level: 1, title: 'Average of three',
    statement: 'Read three integers and print their average.', input: 'Three integers.', output: 'The average with 2 digits after the decimal point.',
    samples: ['1 2 4'], tests: ['10 20 30', '-5 0 5', '7 7 8'], hint: 'Divide by 3.0, not 3.',
    solution: R`#include <stdio.h>
int main(void) {
    int a, b, c;
    scanf("%d %d %d", &a, &b, &c);
    printf("%.2f\n", (a + b + c) / 3.0);
    return 0;
}` },

  // ================= conditions =================
  { id: 'c-even-odd', topic: 'conditions', level: 1, title: 'Even or odd',
    statement: 'Read one integer. Print EVEN if it is even, otherwise ODD.', input: 'An integer n (may be negative).', output: 'EVEN or ODD',
    samples: ['7', '10'], tests: ['0', '-3', '-8', '2147483647'], hint: 'Check n % 2 == 0. For negative odd numbers n % 2 is -1, not 1.',
    solution: R`#include <stdio.h>
int main(void) {
    int n;
    scanf("%d", &n);
    printf(n % 2 == 0 ? "EVEN\n" : "ODD\n");
    return 0;
}` },
  { id: 'c-largest3', topic: 'conditions', level: 1, title: 'Largest of three',
    statement: 'Read three integers and print the largest.', input: 'Three integers.', output: 'The largest value.',
    samples: ['3 9 4'], tests: ['-1 -5 -3', '7 7 2', '1 2 3', '5 5 5'], hint: 'Start with max = a, then compare with b and c.',
    solution: R`#include <stdio.h>
int main(void) {
    int a, b, c;
    scanf("%d %d %d", &a, &b, &c);
    int m = a;
    if (b > m) m = b;
    if (c > m) m = c;
    printf("%d\n", m);
    return 0;
}` },
  { id: 'c-leap', topic: 'conditions', level: 1, title: 'Leap year', interview: true,
    statement: 'A year is a leap year if it is divisible by 4 and not by 100, or divisible by 400.', input: 'A year (positive integer).', output: 'Leap Year or Not Leap Year',
    samples: ['2024', '1900'], tests: ['2000', '2023', '2100', '2400'], hint: '(y % 4 == 0 && y % 100 != 0) || y % 400 == 0',
    solution: R`#include <stdio.h>
int main(void) {
    int y;
    scanf("%d", &y);
    if ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0) printf("Leap Year\n");
    else printf("Not Leap Year\n");
    return 0;
}` },
  { id: 'c-grade', topic: 'conditions', level: 1, title: 'Grade calculator',
    statement: 'Print the grade for marks 0–100: 90 and above → A, 75–89 → B, 50–74 → C, below 50 → F.', input: 'An integer mark.', output: 'A, B, C or F',
    samples: ['82'], tests: ['90', '89', '75', '50', '49', '100', '0'], hint: 'Check the highest range first with else-if.',
    solution: R`#include <stdio.h>
int main(void) {
    int m;
    scanf("%d", &m);
    if (m >= 90) printf("A\n");
    else if (m >= 75) printf("B\n");
    else if (m >= 50) printf("C\n");
    else printf("F\n");
    return 0;
}` },
  { id: 'c-vowel', topic: 'conditions', level: 1, title: 'Vowel or consonant',
    statement: 'Read one character. Print Vowel, Consonant, or Not an alphabet.', input: 'A single character.', output: 'Vowel, Consonant or Not an alphabet',
    samples: ['a'], tests: ['E', 'z', '5', 'U', '#'], hint: "Use scanf(\" %c\", &ch) and check both cases, or use tolower from <ctype.h>.",
    solution: R`#include <stdio.h>
#include <ctype.h>
int main(void) {
    char ch;
    scanf(" %c", &ch);
    if (!isalpha((unsigned char)ch)) printf("Not an alphabet\n");
    else {
        char l = tolower((unsigned char)ch);
        if (l == 'a' || l == 'e' || l == 'i' || l == 'o' || l == 'u') printf("Vowel\n");
        else printf("Consonant\n");
    }
    return 0;
}` },
  { id: 'c-calc', topic: 'conditions', level: 2, title: 'Simple calculator',
    statement: 'Read an expression "a op b" where op is one of + - * /. Print the integer result. For division by zero print Error. Division is integer division.', input: 'a op b, e.g. 8 + 2', output: 'The result, or Error',
    samples: ['8 + 2', '9 / 2'], tests: ['8 - 12', '7 * 6', '5 / 0', '-9 / 2'], hint: 'scanf("%d %c %d", &a, &op, &b) then switch (op).',
    solution: R`#include <stdio.h>
int main(void) {
    int a, b; char op;
    scanf("%d %c %d", &a, &op, &b);
    switch (op) {
        case '+': printf("%d\n", a + b); break;
        case '-': printf("%d\n", a - b); break;
        case '*': printf("%d\n", a * b); break;
        case '/': if (b == 0) printf("Error\n"); else printf("%d\n", a / b); break;
        default: printf("Error\n");
    }
    return 0;
}` },

  // ================= loops =================
  { id: 'c-sum-n', topic: 'loops', level: 1, title: 'Sum of 1 to N',
    statement: 'Print 1 + 2 + … + N.', input: 'N (1 ≤ N ≤ 100000).', output: 'The sum.',
    samples: ['10'], tests: ['1', '100', '100000'], hint: 'The sum for N = 100000 needs long long.',
    solution: R`#include <stdio.h>
int main(void) {
    long long n, s = 0;
    scanf("%lld", &n);
    for (long long i = 1; i <= n; i++) s += i;
    printf("%lld\n", s);
    return 0;
}` },
  { id: 'c-factorial', topic: 'loops', level: 1, title: 'Factorial', interview: true,
    statement: 'Print N! (N factorial). 0! = 1.', input: 'N (0 ≤ N ≤ 20).', output: 'N!',
    samples: ['5'], tests: ['0', '1', '10', '20'], hint: '20! fits in long long (unsigned long long also works).',
    solution: R`#include <stdio.h>
int main(void) {
    int n; long long f = 1;
    scanf("%d", &n);
    for (int i = 2; i <= n; i++) f *= i;
    printf("%lld\n", f);
    return 0;
}` },
  { id: 'c-table', topic: 'loops', level: 1, title: 'Multiplication table',
    statement: 'Print the multiplication table of N from 1 to 10, one line each in the form: N x i = result', input: 'An integer N.', output: '10 lines like 5 x 1 = 5',
    samples: ['5'], tests: ['12', '1', '-3'], hint: 'printf("%d x %d = %d\\n", n, i, n * i);',
    solution: R`#include <stdio.h>
int main(void) {
    int n;
    scanf("%d", &n);
    for (int i = 1; i <= 10; i++) printf("%d x %d = %d\n", n, i, n * i);
    return 0;
}` },
  { id: 'c-reverse-num', topic: 'loops', level: 1, title: 'Reverse a number', interview: true,
    statement: 'Print the digits of N in reverse order as a number (so 1200 becomes 21).', input: 'N (0 ≤ N ≤ 10^9).', output: 'The reversed number.',
    samples: ['12345', '1200'], tests: ['7', '0', '1000000000', '987654321'], hint: 'rev = rev * 10 + n % 10; n /= 10;',
    solution: R`#include <stdio.h>
int main(void) {
    long long n, r = 0;
    scanf("%lld", &n);
    while (n > 0) { r = r * 10 + n % 10; n /= 10; }
    printf("%lld\n", r);
    return 0;
}` },
  { id: 'c-digit-sum', topic: 'loops', level: 1, title: 'Sum of digits',
    statement: 'Print the sum of the digits of N.', input: 'N (0 ≤ N ≤ 10^18).', output: 'Digit sum.',
    samples: ['1234'], tests: ['0', '9', '999999999999999999', '1000000'], hint: 'Repeatedly add n % 10 and divide by 10. Use long long.',
    solution: R`#include <stdio.h>
int main(void) {
    long long n; int s = 0;
    scanf("%lld", &n);
    while (n > 0) { s += n % 10; n /= 10; }
    printf("%d\n", s);
    return 0;
}` },
  { id: 'c-prime', topic: 'loops', level: 2, title: 'Prime check', interview: true,
    statement: 'Print Prime if N is a prime number, otherwise Not Prime.', input: 'N (1 ≤ N ≤ 10^9).', output: 'Prime or Not Prime',
    samples: ['7', '1'], tests: ['2', '100', '97', '999999937', '999999999', '4'], hint: 'Only test divisors up to √N (i * i <= n). 1 is not prime.',
    solution: R`#include <stdio.h>
int main(void) {
    long long n;
    scanf("%lld", &n);
    int p = n >= 2;
    for (long long i = 2; i * i <= n && p; i++) if (n % i == 0) p = 0;
    printf(p ? "Prime\n" : "Not Prime\n");
    return 0;
}` },
  { id: 'c-fibonacci', topic: 'loops', level: 1, title: 'Fibonacci series', interview: true,
    statement: 'Print the first N Fibonacci numbers starting 0 1 1 2 …, separated by single spaces.', input: 'N (1 ≤ N ≤ 90).', output: 'N numbers on one line.',
    samples: ['7'], tests: ['1', '2', '10', '90'], hint: 'Keep two variables a, b and do c = a + b. Use long long.',
    solution: R`#include <stdio.h>
int main(void) {
    int n; long long a = 0, b = 1;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) {
        printf(i ? " %lld" : "%lld", a);
        long long c = a + b; a = b; b = c;
    }
    printf("\n");
    return 0;
}` },
  { id: 'c-gcd-lcm', topic: 'loops', level: 2, title: 'GCD and LCM', interview: true,
    statement: 'Print the GCD and LCM of two positive integers.', input: 'a b (1 ≤ a, b ≤ 10^6).', output: 'GCD LCM (space-separated).',
    samples: ['12 18'], tests: ['7 13', '100 75', '1 1', '999983 1000000'], hint: 'Euclid: while (b) { t = a % b; a = b; b = t; }  LCM = a / gcd * b (long long).',
    solution: R`#include <stdio.h>
int main(void) {
    long long a, b;
    scanf("%lld %lld", &a, &b);
    long long x = a, y = b;
    while (y) { long long t = x % y; x = y; y = t; }
    printf("%lld %lld\n", x, a / x * b);
    return 0;
}` },
  { id: 'c-armstrong', topic: 'loops', level: 2, title: 'Armstrong number', interview: true,
    statement: 'An Armstrong number equals the sum of its digits each raised to the number of digits (153 = 1³ + 5³ + 3³). Print Armstrong or Not Armstrong.', input: 'N (0 ≤ N ≤ 10^8).', output: 'Armstrong or Not Armstrong',
    samples: ['153', '123'], tests: ['370', '9474', '9475', '0', '1', '10'], hint: 'First count digits, then sum digit^count with an integer power loop (avoid pow rounding).',
    solution: R`#include <stdio.h>
int main(void) {
    long long n; scanf("%lld", &n);
    int d = 0; long long t = n;
    do { d++; t /= 10; } while (t > 0);
    long long s = 0; t = n;
    do { long long p = 1; int dig = t % 10; for (int i = 0; i < d; i++) p *= dig; s += p; t /= 10; } while (t > 0);
    printf(s == n ? "Armstrong\n" : "Not Armstrong\n");
    return 0;
}` },
  { id: 'c-palindrome-num', topic: 'loops', level: 1, title: 'Palindrome number', interview: true,
    statement: 'Print Palindrome if N reads the same backwards, otherwise Not Palindrome.', input: 'N (0 ≤ N ≤ 10^9).', output: 'Palindrome or Not Palindrome',
    samples: ['121', '123'], tests: ['0', '1221', '10', '12321', '1000000001'], hint: 'Reverse the number and compare with the original.',
    solution: R`#include <stdio.h>
int main(void) {
    long long n, r = 0, t;
    scanf("%lld", &n); t = n;
    while (t > 0) { r = r * 10 + t % 10; t /= 10; }
    printf(r == n ? "Palindrome\n" : "Not Palindrome\n");
    return 0;
}` },
  { id: 'c-primes-range', topic: 'loops', level: 2, title: 'Primes up to N',
    statement: 'Print all prime numbers from 2 to N, separated by single spaces.', input: 'N (2 ≤ N ≤ 10000).', output: 'Primes on one line.',
    samples: ['10'], tests: ['2', '30', '100'], hint: 'Use a nested loop, or the Sieve of Eratosthenes for speed.',
    solution: R`#include <stdio.h>
int main(void) {
    int n; scanf("%d", &n);
    static char comp[10001];
    int first = 1;
    for (int i = 2; i <= n; i++) {
        if (comp[i]) continue;
        printf(first ? "%d" : " %d", i); first = 0;
        for (int j = i * i; j <= n; j += i) comp[j] = 1;
    }
    printf("\n");
    return 0;
}` },

  // ================= patterns =================
  { id: 'c-right-triangle', topic: 'patterns', level: 1, title: 'Right triangle of stars',
    statement: 'Print N rows; row i contains i stars (*), no spaces.', input: 'N (1 ≤ N ≤ 20).', output: 'N lines.',
    samples: ['4'], tests: ['1', '6'], hint: 'Inner loop runs j = 1..i.',
    solution: R`#include <stdio.h>
int main(void) {
    int n; scanf("%d", &n);
    for (int i = 1; i <= n; i++) { for (int j = 0; j < i; j++) putchar('*'); putchar('\n'); }
    return 0;
}` },
  { id: 'c-inverted', topic: 'patterns', level: 1, title: 'Inverted triangle',
    statement: 'Print N rows; the first row has N stars, the next N-1, down to 1.', input: 'N (1 ≤ N ≤ 20).', output: 'N lines.',
    samples: ['4'], tests: ['1', '5'], hint: 'Run the outer loop from N down to 1.',
    solution: R`#include <stdio.h>
int main(void) {
    int n; scanf("%d", &n);
    for (int i = n; i >= 1; i--) { for (int j = 0; j < i; j++) putchar('*'); putchar('\n'); }
    return 0;
}` },
  { id: 'c-pyramid', topic: 'patterns', level: 2, title: 'Star pyramid', interview: true,
    statement: 'Print a centred pyramid of height N. Row i (1-based) has N-i spaces followed by 2i-1 stars. No trailing spaces.', input: 'N (1 ≤ N ≤ 20).', output: 'N lines.',
    samples: ['3'], tests: ['1', '5'], hint: 'Two inner loops: one for spaces, one for stars.',
    solution: R`#include <stdio.h>
int main(void) {
    int n; scanf("%d", &n);
    for (int i = 1; i <= n; i++) {
        for (int s = 0; s < n - i; s++) putchar(' ');
        for (int k = 0; k < 2 * i - 1; k++) putchar('*');
        putchar('\n');
    }
    return 0;
}` },
  { id: 'c-floyd', topic: 'patterns', level: 2, title: "Floyd's triangle",
    statement: "Print Floyd's triangle with N rows: consecutive numbers starting at 1, row i has i numbers separated by single spaces.", input: 'N (1 ≤ N ≤ 15).', output: 'N lines.',
    samples: ['4'], tests: ['1', '6'], hint: 'Keep one counter that keeps increasing across rows.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, k = 1; scanf("%d", &n);
    for (int i = 1; i <= n; i++) {
        for (int j = 1; j <= i; j++) printf(j == 1 ? "%d" : " %d", k++);
        printf("\n");
    }
    return 0;
}` },

  // ================= arrays =================
  { id: 'c-max-min', topic: 'arrays', level: 1, title: 'Max and min',
    statement: 'Read N integers and print the maximum and minimum.', input: 'First line N (1 ≤ N ≤ 1000), second line N integers.', output: 'max min',
    samples: ['5\n3 9 -2 7 4'], tests: ['1\n42', '4\n-1 -1 -1 -1', '6\n10 20 30 5 25 15'], hint: 'Initialise max and min with the first element, not 0.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, x, mx, mn;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) { scanf("%d", &x); if (i == 0 || x > mx) mx = x; if (i == 0 || x < mn) mn = x; }
    printf("%d %d\n", mx, mn);
    return 0;
}` },
  { id: 'c-reverse-array', topic: 'arrays', level: 1, title: 'Reverse an array', interview: true,
    statement: 'Read N integers and print them in reverse order.', input: 'N, then N integers.', output: 'Space-separated reversed array.',
    samples: ['5\n1 2 3 4 5'], tests: ['1\n9', '4\n-1 0 1 2', '6\n6 5 4 3 2 1'], hint: 'Swap a[i] and a[n-1-i] for i < n/2, or simply print from the end.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, a[1000]; scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    for (int i = n - 1; i >= 0; i--) printf(i == n - 1 ? "%d" : " %d", a[i]);
    printf("\n");
    return 0;
}` },
  { id: 'c-second-largest', topic: 'arrays', level: 2, title: 'Second largest', interview: true,
    statement: 'Print the second largest DISTINCT value in the array. If it does not exist, print -1.', input: 'N (1 ≤ N ≤ 1000), then N integers (values ≥ 0).', output: 'Second largest distinct value or -1.',
    samples: ['5\n12 35 1 10 34', '4\n5 5 5 5'], tests: ['2\n10 10', '1\n7', '6\n1 2 3 3 2 1', '5\n0 100 50 100 99'], hint: 'Track first and second in one pass; skip values equal to first.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, x; long long f = -1, s = -1;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) {
        scanf("%d", &x);
        if (x > f) { s = f; f = x; }
        else if (x < f && x > s) s = x;
    }
    printf("%lld\n", s);
    return 0;
}` },
  { id: 'c-linear-search', topic: 'arrays', level: 1, title: 'Linear search',
    statement: 'Print the 0-based index of the first occurrence of key, or -1 if not found.', input: 'N, then N integers, then key.', output: 'Index or -1.',
    samples: ['5\n4 2 7 2 9\n2'], tests: ['3\n1 2 3\n5', '1\n8\n8', '6\n0 0 0 0 0 1\n1'], hint: 'Stop at the first match with break.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, a[1000], k, r = -1; scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    scanf("%d", &k);
    for (int i = 0; i < n; i++) if (a[i] == k) { r = i; break; }
    printf("%d\n", r);
    return 0;
}` },
  { id: 'c-binary-search', topic: 'arrays', level: 2, title: 'Binary search', interview: true,
    statement: 'The array is sorted ascending with distinct values. Print the index of key using binary search, or -1.', input: 'N, then N sorted integers, then key.', output: 'Index or -1.',
    samples: ['7\n2 5 8 12 16 23 38\n23'], tests: ['7\n2 5 8 12 16 23 38\n2', '7\n2 5 8 12 16 23 38\n38', '5\n1 3 5 7 9\n4', '1\n10\n10', '1\n10\n3'], hint: 'mid = lo + (hi - lo) / 2; loop while lo <= hi.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, a[1000], k; scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    scanf("%d", &k);
    int lo = 0, hi = n - 1, r = -1;
    while (lo <= hi) { int m = lo + (hi - lo) / 2; if (a[m] == k) { r = m; break; } if (a[m] < k) lo = m + 1; else hi = m - 1; }
    printf("%d\n", r);
    return 0;
}` },
  { id: 'c-bubble-sort', topic: 'arrays', level: 2, title: 'Bubble sort', interview: true,
    statement: 'Sort the array in ascending order (implement the sort yourself) and print it.', input: 'N (1 ≤ N ≤ 1000), then N integers.', output: 'Sorted values separated by spaces.',
    samples: ['5\n5 1 4 2 8'], tests: ['1\n3', '6\n-3 10 0 -3 7 1', '5\n1 2 3 4 5', '5\n9 8 7 6 5'], hint: 'After pass i, the largest i+1 values are at the end. Stop early if no swaps happened.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, a[1000]; scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    for (int i = 0; i < n - 1; i++) for (int j = 0; j < n - 1 - i; j++) if (a[j] > a[j + 1]) { int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; }
    for (int i = 0; i < n; i++) printf(i ? " %d" : "%d", a[i]);
    printf("\n");
    return 0;
}` },
  { id: 'c-remove-dups', topic: 'arrays', level: 2, title: 'Remove duplicates (sorted)', interview: true,
    statement: 'The array is sorted. Print each distinct value once, in order.', input: 'N, then N sorted integers.', output: 'Distinct values separated by spaces.',
    samples: ['7\n1 1 2 2 2 3 5'], tests: ['1\n4', '4\n7 7 7 7', '5\n-2 -1 0 1 2'], hint: 'Print a[i] only when i == 0 or a[i] != a[i-1].',
    solution: R`#include <stdio.h>
int main(void) {
    int n, a[1000], first = 1; scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    for (int i = 0; i < n; i++) if (i == 0 || a[i] != a[i - 1]) { printf(first ? "%d" : " %d", a[i]); first = 0; }
    printf("\n");
    return 0;
}` },
  { id: 'c-missing-number', topic: 'arrays', level: 2, title: 'Find the missing number', interview: true,
    statement: 'You are given N-1 distinct numbers from 1..N in any order. Print the missing one.', input: 'N (2 ≤ N ≤ 100000), then N-1 integers.', output: 'The missing number.',
    samples: ['5\n1 2 4 5'], tests: ['2\n2', '2\n1', '8\n8 7 6 5 4 3 2'], hint: 'Expected sum is N*(N+1)/2 — subtract what you read (or XOR everything).',
    solution: R`#include <stdio.h>
int main(void) {
    long long n, x, s; scanf("%lld", &n);
    s = n * (n + 1) / 2;
    for (long long i = 0; i < n - 1; i++) { scanf("%lld", &x); s -= x; }
    printf("%lld\n", s);
    return 0;
}` },
  { id: 'c-rotate', topic: 'arrays', level: 2, title: 'Rotate left by K', interview: true,
    statement: 'Rotate the array to the left by K positions and print it. K may be larger than N.', input: 'N K, then N integers.', output: 'Rotated array, space-separated.',
    samples: ['5 2\n1 2 3 4 5'], tests: ['5 0\n1 2 3 4 5', '5 7\n1 2 3 4 5', '1 3\n9', '4 4\n4 3 2 1'], hint: 'Use k %= n, then print a[(i + k) % n].',
    solution: R`#include <stdio.h>
int main(void) {
    int n, k, a[1000]; scanf("%d %d", &n, &k);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    k %= n;
    for (int i = 0; i < n; i++) printf(i ? " %d" : "%d", a[(i + k) % n]);
    printf("\n");
    return 0;
}` },
  { id: 'c-kadane', topic: 'arrays', level: 3, title: 'Maximum subarray sum', interview: true,
    statement: 'Print the largest sum of a contiguous, non-empty subarray.', input: 'N (1 ≤ N ≤ 100000), then N integers (|a[i]| ≤ 10^4).', output: 'Maximum subarray sum.',
    samples: ['9\n-2 1 -3 4 -1 2 1 -5 4'], tests: ['1\n-5', '4\n-3 -1 -2 -4', '5\n1 2 3 4 5', '6\n5 -10 6 -1 2 -20'], hint: "Kadane's algorithm: cur = max(x, cur + x); best = max(best, cur).",
    solution: R`#include <stdio.h>
int main(void) {
    int n; long long x, cur = 0, best = 0; scanf("%d", &n);
    for (int i = 0; i < n; i++) {
        scanf("%lld", &x);
        cur = (i == 0 || cur + x < x) ? x : cur + x;
        if (i == 0 || cur > best) best = cur;
    }
    printf("%lld\n", best);
    return 0;
}` },
  { id: 'c-move-zeros', topic: 'arrays', level: 2, title: 'Move zeros to the end', interview: true,
    statement: 'Move all 0s to the end while keeping the order of the other elements. Print the result.', input: 'N, then N integers.', output: 'Resulting array, space-separated.',
    samples: ['5\n0 1 0 3 12'], tests: ['1\n0', '3\n1 2 3', '4\n0 0 0 5', '6\n4 0 0 -1 0 2'], hint: 'Copy non-zero values forward with a write index, then fill the rest with 0.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, a[1000], w = 0; scanf("%d", &n);
    for (int i = 0; i < n; i++) { scanf("%d", &a[i]); }
    for (int i = 0; i < n; i++) if (a[i] != 0) a[w++] = a[i];
    while (w < n) a[w++] = 0;
    for (int i = 0; i < n; i++) printf(i ? " %d" : "%d", a[i]);
    printf("\n");
    return 0;
}` },
  { id: 'c-two-sum', topic: 'arrays', level: 2, title: 'Pair with given sum', interview: true,
    statement: 'Find indices i < j with a[i] + a[j] = target. Print the first such pair in order of smallest i, then smallest j. If none, print -1.', input: 'N target, then N integers.', output: 'i j (0-based) or -1.',
    samples: ['4 9\n2 7 11 15'], tests: ['3 6\n3 2 4', '2 6\n3 3', '3 100\n1 2 3', '5 0\n-1 1 0 0 5'], hint: 'Two nested loops are fine for N ≤ 1000.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, t, a[1000]; scanf("%d %d", &n, &t);
    for (int i = 0; i < n; i++) scanf("%d", &a[i]);
    for (int i = 0; i < n; i++) for (int j = i + 1; j < n; j++) if (a[i] + a[j] == t) { printf("%d %d\n", i, j); return 0; }
    printf("-1\n");
    return 0;
}` },
  { id: 'c-transpose', topic: 'arrays', level: 2, title: 'Matrix transpose',
    statement: 'Read an R×C matrix and print its transpose (C rows, R columns).', input: 'R C, then R lines of C integers.', output: 'C lines of R space-separated integers.',
    samples: ['2 3\n1 2 3\n4 5 6'], tests: ['1 1\n7', '3 1\n1\n2\n3', '2 2\n1 2\n3 4'], hint: 'Print m[j][i] with j as the inner loop.',
    solution: R`#include <stdio.h>
int main(void) {
    int r, c, m[50][50]; scanf("%d %d", &r, &c);
    for (int i = 0; i < r; i++) for (int j = 0; j < c; j++) scanf("%d", &m[i][j]);
    for (int j = 0; j < c; j++) { for (int i = 0; i < r; i++) printf(i ? " %d" : "%d", m[i][j]); printf("\n"); }
    return 0;
}` },
  { id: 'c-freq', topic: 'arrays', level: 2, title: 'Frequency count',
    statement: 'Values are between 0 and 100. Print each distinct value and how many times it appears, in ascending order of value, one "value count" pair per line.', input: 'N, then N integers in 0..100.', output: 'Lines of "value count".',
    samples: ['6\n3 1 3 2 1 3'], tests: ['1\n0', '5\n100 100 100 100 100', '7\n5 4 3 2 1 0 5'], hint: 'Use a count array of size 101.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, x, cnt[101] = {0}; scanf("%d", &n);
    for (int i = 0; i < n; i++) { scanf("%d", &x); cnt[x]++; }
    for (int v = 0; v <= 100; v++) if (cnt[v]) printf("%d %d\n", v, cnt[v]);
    return 0;
}` },

  // ================= strings =================
  { id: 'c-strlen', topic: 'strings', level: 1, title: 'String length without strlen',
    statement: 'Read one line of text and print its length without using strlen. Do not count the newline.', input: 'One line (may contain spaces, up to 1000 characters).', output: 'Length.',
    samples: ['hello world'], tests: ['a', 'C programming is fun', '   '], hint: "Use fgets, then count characters until '\\0' or '\\n'.",
    solution: R`#include <stdio.h>
int main(void) {
    char s[1100]; int n = 0;
    if (!fgets(s, sizeof s, stdin)) s[0] = 0;
    while (s[n] && s[n] != '\n') n++;
    printf("%d\n", n);
    return 0;
}` },
  { id: 'c-reverse-str', topic: 'strings', level: 1, title: 'Reverse a string', interview: true,
    statement: 'Read one line and print it reversed.', input: 'One line (up to 1000 characters).', output: 'Reversed line.',
    samples: ['hello'], tests: ['a', 'C is fun', 'racecar', 'ab'], hint: 'Strip the newline, then swap s[i] and s[len-1-i].',
    solution: R`#include <stdio.h>
#include <string.h>
int main(void) {
    char s[1100];
    if (!fgets(s, sizeof s, stdin)) s[0] = 0;
    s[strcspn(s, "\n")] = 0;
    int n = strlen(s);
    for (int i = 0; i < n / 2; i++) { char t = s[i]; s[i] = s[n - 1 - i]; s[n - 1 - i] = t; }
    printf("%s\n", s);
    return 0;
}` },
  { id: 'c-palin-str', topic: 'strings', level: 2, title: 'Palindrome string', interview: true,
    statement: 'Print Palindrome if the word reads the same forwards and backwards (case-sensitive), otherwise Not Palindrome.', input: 'One word (no spaces).', output: 'Palindrome or Not Palindrome',
    samples: ['madam', 'hello'], tests: ['a', 'abba', 'Abba', 'abcba', 'ab'], hint: 'Compare s[i] with s[len-1-i] using two indexes moving inward.',
    solution: R`#include <stdio.h>
#include <string.h>
int main(void) {
    char s[1100]; scanf("%1000s", s);
    int n = strlen(s), ok = 1;
    for (int i = 0; i < n / 2; i++) if (s[i] != s[n - 1 - i]) ok = 0;
    printf(ok ? "Palindrome\n" : "Not Palindrome\n");
    return 0;
}` },
  { id: 'c-vowel-count', topic: 'strings', level: 1, title: 'Count vowels',
    statement: 'Count the vowels (a e i o u, upper or lower case) in a line.', input: 'One line.', output: 'Number of vowels.',
    samples: ['Hello World'], tests: ['AEIOU aeiou', 'rhythm', 'Programming in C'], hint: 'tolower each char and compare to the five vowels.',
    solution: R`#include <stdio.h>
#include <ctype.h>
int main(void) {
    char s[1100]; int c = 0;
    if (!fgets(s, sizeof s, stdin)) s[0] = 0;
    for (int i = 0; s[i]; i++) { char l = tolower((unsigned char)s[i]); if (l=='a'||l=='e'||l=='i'||l=='o'||l=='u') c++; }
    printf("%d\n", c);
    return 0;
}` },
  { id: 'c-toggle-case', topic: 'strings', level: 1, title: 'Toggle case',
    statement: 'Change every uppercase letter to lowercase and every lowercase letter to uppercase. Other characters stay the same.', input: 'One line.', output: 'The converted line.',
    samples: ['Hello World'], tests: ['abc XYZ 123', 'C', '!@#'], hint: "'a' - 'A' is 32; or use isupper/tolower/toupper.",
    solution: R`#include <stdio.h>
#include <ctype.h>
#include <string.h>
int main(void) {
    char s[1100];
    if (!fgets(s, sizeof s, stdin)) s[0] = 0;
    s[strcspn(s, "\n")] = 0;
    for (int i = 0; s[i]; i++) { unsigned char ch = s[i]; if (isupper(ch)) s[i] = tolower(ch); else if (islower(ch)) s[i] = toupper(ch); }
    printf("%s\n", s);
    return 0;
}` },
  { id: 'c-word-count', topic: 'strings', level: 2, title: 'Count words', interview: true,
    statement: 'Count the words in a line. Words are separated by one or more spaces; the line may start or end with spaces.', input: 'One line.', output: 'Number of words.',
    samples: ['C is a powerful language'], tests: ['   leading and trailing   ', 'single', '   ', 'many     spaces   here'], hint: 'Count positions where a non-space follows a space (or the start).',
    solution: R`#include <stdio.h>
int main(void) {
    char s[1100]; int c = 0, in = 0;
    if (!fgets(s, sizeof s, stdin)) s[0] = 0;
    for (int i = 0; s[i] && s[i] != '\n'; i++) { if (s[i] == ' ') in = 0; else if (!in) { in = 1; c++; } }
    printf("%d\n", c);
    return 0;
}` },
  { id: 'c-anagram', topic: 'strings', level: 2, title: 'Anagram check', interview: true,
    statement: 'Two lowercase words are anagrams if they contain the same letters with the same counts. Print Anagram or Not Anagram.', input: 'Two words on separate lines (lowercase a–z).', output: 'Anagram or Not Anagram',
    samples: ['listen\nsilent', 'hello\nworld'], tests: ['a\na', 'ab\nabb', 'triangle\nintegral', 'aabb\nbbaa', 'abc\nabd'], hint: 'Count letters with int cnt[26]: add for the first word, subtract for the second.',
    solution: R`#include <stdio.h>
int main(void) {
    char a[1100], b[1100]; int c[26] = {0}, ok = 1;
    scanf("%1000s %1000s", a, b);
    for (int i = 0; a[i]; i++) c[a[i] - 'a']++;
    for (int i = 0; b[i]; i++) c[b[i] - 'a']--;
    for (int i = 0; i < 26; i++) if (c[i]) ok = 0;
    printf(ok ? "Anagram\n" : "Not Anagram\n");
    return 0;
}` },
  { id: 'c-first-unique', topic: 'strings', level: 2, title: 'First non-repeating character', interview: true,
    statement: 'Print the first character that appears exactly once in the word. If there is none, print -1.', input: 'One lowercase word.', output: 'A character or -1.',
    samples: ['swiss'], tests: ['aabb', 'abc', 'aabbc', 'z', 'leetcode'], hint: 'First pass: count each letter. Second pass: find the first with count 1.',
    solution: R`#include <stdio.h>
int main(void) {
    char s[1100]; int c[26] = {0};
    scanf("%1000s", s);
    for (int i = 0; s[i]; i++) c[s[i] - 'a']++;
    for (int i = 0; s[i]; i++) if (c[s[i] - 'a'] == 1) { printf("%c\n", s[i]); return 0; }
    printf("-1\n");
    return 0;
}` },
  { id: 'c-reverse-words', topic: 'strings', level: 3, title: 'Reverse the words', interview: true,
    statement: 'Print the words of the line in reverse order, separated by single spaces (extra spaces in the input are ignored).', input: 'One line with at least one word.', output: 'Words in reverse order.',
    samples: ['the sky is blue'], tests: ['hello', '  hello   world  ', 'a b c d e'], hint: 'Split with strtok(s, " \\n") into an array of pointers, then print from the end.',
    solution: R`#include <stdio.h>
#include <string.h>
int main(void) {
    char s[1100], *w[600]; int n = 0;
    if (!fgets(s, sizeof s, stdin)) s[0] = 0;
    for (char *t = strtok(s, " \n"); t; t = strtok(NULL, " \n")) w[n++] = t;
    for (int i = n - 1; i >= 0; i--) printf(i == n - 1 ? "%s" : " %s", w[i]);
    printf("\n");
    return 0;
}` },

  // ================= functions & recursion =================
  { id: 'c-power-rec', topic: 'functions', level: 2, title: 'Power using recursion', interview: true,
    statement: 'Write a recursive function long long power(long long a, int b) and print a^b.', input: 'a b (|a| ≤ 10, 0 ≤ b ≤ 18).', output: 'a^b',
    samples: ['2 10'], tests: ['5 0', '-3 3', '10 18', '1 15'], hint: 'power(a, 0) = 1; power(a, b) = a * power(a, b - 1). Faster: square half the power.',
    starter: R`#include <stdio.h>

long long power(long long a, int b) {
    // base case?
    // recursive case?
}

int main(void) {
    long long a; int b;
    scanf("%lld %d", &a, &b);
    printf("%lld\n", power(a, b));
    return 0;
}`,
    solution: R`#include <stdio.h>
long long power(long long a, int b) {
    if (b == 0) return 1;
    long long h = power(a, b / 2);
    return b % 2 ? h * h * a : h * h;
}
int main(void) {
    long long a; int b;
    scanf("%lld %d", &a, &b);
    printf("%lld\n", power(a, b));
    return 0;
}` },
  { id: 'c-nth-fib', topic: 'functions', level: 1, title: 'N-th Fibonacci (recursive)',
    statement: 'Print F(N) where F(0) = 0, F(1) = 1, F(n) = F(n-1) + F(n-2). Use a function.', input: 'N (0 ≤ N ≤ 30).', output: 'F(N)',
    samples: ['10'], tests: ['0', '1', '2', '30'], hint: 'Plain recursion is fine up to 30. Interview follow-up: why is it slow, and how does memoisation fix it?',
    solution: R`#include <stdio.h>
int fib(int n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
int main(void) {
    int n; scanf("%d", &n);
    printf("%d\n", fib(n));
    return 0;
}` },
  { id: 'c-perfect', topic: 'functions', level: 2, title: 'Perfect number',
    statement: 'A perfect number equals the sum of its proper divisors (6 = 1 + 2 + 3). Write int isPerfect(int n) and print Perfect or Not Perfect.', input: 'N (1 ≤ N ≤ 10^8).', output: 'Perfect or Not Perfect',
    samples: ['6', '12'], tests: ['28', '1', '496', '8128', '33550336', '100'], hint: 'Add divisor pairs i and n/i for i up to √n. 1 is not perfect.',
    solution: R`#include <stdio.h>
int isPerfect(long long n) {
    if (n < 2) return 0;
    long long s = 1;
    for (long long i = 2; i * i <= n; i++) if (n % i == 0) { s += i; if (i != n / i) s += n / i; }
    return s == n;
}
int main(void) {
    long long n; scanf("%lld", &n);
    printf(isPerfect(n) ? "Perfect\n" : "Not Perfect\n");
    return 0;
}` },
  { id: 'c-hanoi', topic: 'functions', level: 3, title: 'Tower of Hanoi', interview: true,
    statement: 'Move N disks from rod A to rod C using rod B. Print every move as: Move disk d from X to Y. Then print the total moves on the last line as: Total moves: M', input: 'N (1 ≤ N ≤ 10).', output: 'The moves, then the total.',
    samples: ['2'], tests: ['1', '3', '4'], hint: 'hanoi(n, from, via, to): hanoi(n-1, from, to, via); move n; hanoi(n-1, via, from, to).',
    solution: R`#include <stdio.h>
int moves = 0;
void hanoi(int n, char from, char via, char to) {
    if (n == 0) return;
    hanoi(n - 1, from, to, via);
    printf("Move disk %d from %c to %c\n", n, from, to); moves++;
    hanoi(n - 1, via, from, to);
}
int main(void) {
    int n; scanf("%d", &n);
    hanoi(n, 'A', 'B', 'C');
    printf("Total moves: %d\n", moves);
    return 0;
}` },

  // ================= pointers =================
  { id: 'c-swap-ptr', langs: ['c', 'cpp'], topic: 'pointers', level: 1, title: 'Swap using pointers', interview: true,
    statement: 'Complete void swap(int *a, int *b) so that main prints the two numbers swapped.', input: 'Two integers.', output: 'The swapped pair.',
    samples: ['4 9'], tests: ['-1 1', '0 5', '7 7'], hint: 'int t = *a; *a = *b; *b = t;',
    starter: R`#include <stdio.h>

void swap(int *a, int *b) {
    // your code here
}

int main(void) {
    int x, y;
    scanf("%d %d", &x, &y);
    swap(&x, &y);
    printf("%d %d\n", x, y);
    return 0;
}`,
    solution: R`#include <stdio.h>
void swap(int *a, int *b) { int t = *a; *a = *b; *b = t; }
int main(void) {
    int x, y;
    scanf("%d %d", &x, &y);
    swap(&x, &y);
    printf("%d %d\n", x, y);
    return 0;
}` },
  { id: 'c-ptr-minmax', langs: ['c', 'cpp'], topic: 'pointers', level: 2, title: 'Return two values via pointers',
    statement: 'Complete void minmax(int *arr, int n, int *mn, int *mx) that stores the minimum and maximum through the pointers.', input: 'N, then N integers.', output: 'min max',
    samples: ['5\n3 9 -2 7 4'], tests: ['1\n5', '3\n-1 -2 -3', '4\n8 8 1 8'], hint: 'Assign *mn = *mx = arr[0] first, then loop.',
    starter: R`#include <stdio.h>

void minmax(int *arr, int n, int *mn, int *mx) {
    // your code here
}

int main(void) {
    int n, a[1000], lo, hi;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", a + i);
    minmax(a, n, &lo, &hi);
    printf("%d %d\n", lo, hi);
    return 0;
}`,
    solution: R`#include <stdio.h>
void minmax(int *arr, int n, int *mn, int *mx) {
    *mn = *mx = arr[0];
    for (int i = 1; i < n; i++) { if (arr[i] < *mn) *mn = arr[i]; if (arr[i] > *mx) *mx = arr[i]; }
}
int main(void) {
    int n, a[1000], lo, hi;
    scanf("%d", &n);
    for (int i = 0; i < n; i++) scanf("%d", a + i);
    minmax(a, n, &lo, &hi);
    printf("%d %d\n", lo, hi);
    return 0;
}` },

  // ================= structs =================
  { id: 'c-student-struct', topic: 'structs', level: 2, title: 'Class topper (struct)',
    statement: 'Store N students (name and marks) in an array of struct. Print the topper\'s name (first one if tied) on line 1 and the class average with 2 decimals on line 2.', input: 'N, then N lines of: name marks (name has no spaces).', output: 'Two lines: name, then average.',
    samples: ['3\nAsha 82\nRavi 91\nMeena 77'], tests: ['1\nArun 50', '4\nA 90\nB 95\nC 95\nD 10'], hint: 'struct Student { char name[50]; int marks; };',
    solution: R`#include <stdio.h>
struct Student { char name[50]; int marks; };
int main(void) {
    int n; struct Student s[100]; scanf("%d", &n);
    int best = 0; double sum = 0;
    for (int i = 0; i < n; i++) { scanf("%49s %d", s[i].name, &s[i].marks); sum += s[i].marks; if (s[i].marks > s[best].marks) best = i; }
    printf("%s\n%.2f\n", s[best].name, sum / n);
    return 0;
}` },
  { id: 'c-dyn-array', langs: ['c', 'cpp'], topic: 'structs', level: 2, title: 'Dynamic array with malloc', interview: true,
    statement: 'Read N, allocate an int array of size N with malloc, read N values, print their sum and then free the memory.', input: 'N (1 ≤ N ≤ 100000), then N integers.', output: 'The sum.',
    samples: ['4\n1 2 3 4'], tests: ['1\n-5', '5\n1000000000 1000000000 1000000000 1000000000 1000000000'], hint: 'int *a = malloc(n * sizeof *a); … free(a); — and check for NULL.',
    solution: R`#include <stdio.h>
#include <stdlib.h>
int main(void) {
    int n; scanf("%d", &n);
    int *a = malloc(n * sizeof *a);
    if (!a) return 1;
    long long s = 0;
    for (int i = 0; i < n; i++) { scanf("%d", &a[i]); s += a[i]; }
    printf("%lld\n", s);
    free(a);
    return 0;
}` },

  // ================= bits =================
  { id: 'c-count-bits', topic: 'bits', level: 2, title: 'Count set bits', interview: true,
    statement: 'Print the number of 1 bits in the binary representation of N.', input: 'N (0 ≤ N ≤ 2^31 - 1).', output: 'Count of set bits.',
    samples: ['13'], tests: ['0', '1', '255', '2147483647', '1024'], hint: 'Brian Kernighan: while (n) { n &= n - 1; count++; }',
    solution: R`#include <stdio.h>
int main(void) {
    unsigned int n; int c = 0; scanf("%u", &n);
    while (n) { n &= n - 1; c++; }
    printf("%d\n", c);
    return 0;
}` },
  { id: 'c-power-two', topic: 'bits', level: 1, title: 'Power of two?', interview: true,
    statement: 'Print Yes if N is a power of two, otherwise No.', input: 'N (0 ≤ N ≤ 2^31 - 1).', output: 'Yes or No',
    samples: ['16', '18'], tests: ['0', '1', '1073741824', '2147483647'], hint: 'n > 0 && (n & (n - 1)) == 0',
    solution: R`#include <stdio.h>
int main(void) {
    long long n; scanf("%lld", &n);
    printf(n > 0 && (n & (n - 1)) == 0 ? "Yes\n" : "No\n");
    return 0;
}` },
  { id: 'c-binary', topic: 'bits', level: 2, title: 'Decimal to binary', interview: true,
    statement: 'Print the binary representation of N without leading zeros (0 prints 0).', input: 'N (0 ≤ N ≤ 2^31 - 1).', output: 'Binary digits.',
    samples: ['10'], tests: ['0', '1', '255', '2147483647'], hint: 'Collect n % 2 into an array, then print it backwards — or test bits from 30 down to 0.',
    solution: R`#include <stdio.h>
int main(void) {
    long long n; char b[40]; int k = 0; scanf("%lld", &n);
    if (n == 0) { printf("0\n"); return 0; }
    while (n) { b[k++] = '0' + n % 2; n /= 2; }
    while (k) putchar(b[--k]);
    putchar('\n');
    return 0;
}` },
  { id: 'c-single-number', topic: 'bits', level: 2, title: 'The single number', interview: true,
    statement: 'Every value appears exactly twice except one. Print that one.', input: 'N (odd), then N integers.', output: 'The unique value.',
    samples: ['5\n4 1 2 1 2'], tests: ['1\n7', '7\n9 3 9 5 3 -4 5', '3\n0 0 8'], hint: 'XOR all values: pairs cancel to 0.',
    solution: R`#include <stdio.h>
int main(void) {
    int n, x, r = 0; scanf("%d", &n);
    for (int i = 0; i < n; i++) { scanf("%d", &x); r ^= x; }
    printf("%d\n", r);
    return 0;
}` },
];
