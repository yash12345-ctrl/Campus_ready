'use strict';
const compiler = require('../compiler/compiler.service');

const VALID_TYPES = new Set(['int', 'long', 'double', 'bool', 'string', 'int[]']);

function normalizeType(raw) {
  const s = String(raw || 'int').trim().toLowerCase().replace(/\s+/g, '');
  if (['int[]', 'vector<int>', 'list[int]', 'int*', 'array'].includes(s)) return 'int[]';
  if (['long', 'longlong', 'int64'].includes(s)) return 'long';
  if (['double', 'float'].includes(s)) return 'double';
  if (['bool', 'boolean'].includes(s)) return 'bool';
  if (['string', 'str', 'char*'].includes(s)) return 'string';
  return 'int';
}

function normalizeFnSpec(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const fn_name = String(raw.fn_name || '').trim().replace(/[^A-Za-z0-9_]/g, '');
  if (!fn_name || !/^[A-Za-z_]\w*$/.test(fn_name)) return null;
  const return_type = normalizeType(raw.return_type || 'int');
  const params = (Array.isArray(raw.params) ? raw.params : [])
    .slice(0, 6)
    .map((p, idx) => ({
      name: String(p?.name || `arg${idx + 1}`).trim().replace(/[^A-Za-z0-9_]/g, '') || `arg${idx + 1}`,
      type: normalizeType(p?.type || 'int')
    }));
  if (!params.length) return null;
  return { fn_name, return_type, params };
}

/**
 * Parses a signature like "int maxOfTwo(int a, int b)" or "int arraySum(int[] nums)"
 */
function parseSignature(sig) {
  const m = String(sig || '').trim().match(/^([A-Za-z0-9_<>*[\]\s]+?)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)$/);
  if (!m) return null;
  const return_type = normalizeType(m[1]);
  const fn_name = m[2];
  const rawParams = m[3].trim();
  if (!rawParams) return null;
  const params = rawParams.split(',').map((part, idx) => {
    const tokens = part.trim().split(/\s+/);
    if (tokens.length === 1) return { type: normalizeType(tokens[0]), name: `arg${idx + 1}` };
    const name = tokens.pop().replace(/[^A-Za-z0-9_]/g, '') || `arg${idx + 1}`;
    const type = normalizeType(tokens.join(' '));
    return { name, type };
  });
  return normalizeFnSpec({ fn_name, return_type, params });
}

function buildStarterCode(spec, lang = 'c') {
  const fn = normalizeFnSpec(spec);
  if (!fn) return '';
  lang = compiler.langOf(lang);

  if (lang === 'python') {
    const args = fn.params.map((p) => p.name).join(', ');
    return `def ${fn.fn_name}(${args}):\n    # Write your solution here\n    pass\n`;
  }

  if (lang === 'java') {
    const jType = (t) => ({ int: 'int', long: 'long', double: 'double', bool: 'boolean', string: 'String', 'int[]': 'int[]' }[t] || 'int');
    const jDefault = (t) => ({ int: '0', long: '0L', double: '0.0', bool: 'false', string: '""', 'int[]': 'new int[0]' }[t] || '0');
    const args = fn.params.map((p) => `${jType(p.type)} ${p.name}`).join(', ');
    return `class Solution {\n    public ${jType(fn.return_type)} ${fn.fn_name}(${args}) {\n        // Write your solution here\n        return ${jDefault(fn.return_type)};\n    }\n}\n`;
  }

  if (lang === 'cpp') {
    const cppType = (t) => ({ int: 'int', long: 'long long', double: 'double', bool: 'bool', string: 'string', 'int[]': 'vector<int>' }[t] || 'int');
    const cppParam = (p) => (p.type === 'int[]' ? `const vector<int>& ${p.name}` : p.type === 'string' ? `const string& ${p.name}` : `${cppType(p.type)} ${p.name}`);
    const cppDefault = (t) => ({ int: '0', long: '0', double: '0.0', bool: 'false', string: '""', 'int[]': '{}' }[t] || '0');
    return `${cppType(fn.return_type)} ${fn.fn_name}(${fn.params.map(cppParam).join(', ')}) {\n    // Write your solution here\n    return ${cppDefault(fn.return_type)};\n}\n`;
  }

  // C
  const cType = (t) => ({ int: 'int', long: 'long long', double: 'double', bool: 'int', string: 'const char*', 'int[]': 'int' }[t] || 'int');
  const cParams = fn.params
    .map((p) => (p.type === 'int[]' ? `const int* ${p.name}, int ${p.name}_len` : `${cType(p.type)} ${p.name}`))
    .join(', ');
  const ret = fn.return_type === 'string' ? '""' : '0';
  return `${cType(fn.return_type)} ${fn.fn_name}(${cParams}) {\n    // Write your solution here\n    return ${ret};\n}\n`;
}

function wrapFunctionSource(studentCode, spec, lang = 'c') {
  const fn = normalizeFnSpec(spec);
  const src = String(studentCode || '');
  if (!fn) return src;
  lang = compiler.langOf(lang);

  // If student already supplied a full program entry point, run as-is
  if ((lang === 'c' || lang === 'cpp') && /\bint\s+main\s*\(/.test(src)) return src;
  if (lang === 'java' && /public\s+static\s+void\s+main\s*\(/.test(src)) return src;
  if (lang === 'python' && /if\s+__name__\s*==\s*['"]__main__['"]/.test(src)) return src;

  if (lang === 'python') {
    const readLines = [
      'import sys',
      '_cq_lines = [l.rstrip("\\r\\n") for l in sys.stdin.read().splitlines()]',
      '_cq_idx = 0',
      'def _cq_next():',
      '    global _cq_idx',
      '    while _cq_idx < len(_cq_lines) and _cq_lines[_cq_idx].strip() == "": _cq_idx += 1',
      '    if _cq_idx >= len(_cq_lines): return ""',
      '    v = _cq_lines[_cq_idx]; _cq_idx += 1; return v'
    ];
    const callArgs = [];
    for (const p of fn.params) {
      if (p.type === 'int' || p.type === 'long') readLines.push(`${p.name} = int(_cq_next() or 0)`);
      else if (p.type === 'double') readLines.push(`${p.name} = float(_cq_next() or 0)`);
      else if (p.type === 'bool') readLines.push(`${p.name} = _cq_next().strip().lower() in ("1", "true", "yes")`);
      else if (p.type === 'string') readLines.push(`${p.name} = _cq_next()`);
      else if (p.type === 'int[]') {
        readLines.push(`_n_${p.name} = int(_cq_next() or 0)`);
        readLines.push(`${p.name} = list(map(int, _cq_next().split()))[:_n_${p.name}] if _n_${p.name} > 0 else []`);
      }
      callArgs.push(p.name);
    }
    let printStmt = `print(_cq_res)`;
    if (fn.return_type === 'bool') printStmt = `print("true" if _cq_res else "false")`;
    else if (fn.return_type === 'int[]') printStmt = `print(" ".join(map(str, _cq_res)))`;
    else if (fn.return_type === 'double') printStmt = `print(f"{_cq_res:.6g}")`;

    return `${src}\n\nif __name__ == "__main__":\n${readLines.map((l) => '    ' + l).join('\n')}\n    _cq_res = ${fn.fn_name}(${callArgs.join(', ')})\n    ${printStmt}\n`;
  }

  if (lang === 'cpp') {
    const reads = [];
    const callArgs = [];
    for (const p of fn.params) {
      if (p.type === 'int') { reads.push(`int ${p.name} = 0; cin >> ${p.name};`); callArgs.push(p.name); }
      else if (p.type === 'long') { reads.push(`long long ${p.name} = 0; cin >> ${p.name};`); callArgs.push(p.name); }
      else if (p.type === 'double') { reads.push(`double ${p.name} = 0; cin >> ${p.name};`); callArgs.push(p.name); }
      else if (p.type === 'bool') { reads.push(`string _b_${p.name}; cin >> _b_${p.name}; bool ${p.name} = (_b_${p.name} == "1" || _b_${p.name} == "true");`); callArgs.push(p.name); }
      else if (p.type === 'string') { reads.push(`string ${p.name}; getline(cin >> ws, ${p.name});`); callArgs.push(p.name); }
      else if (p.type === 'int[]') {
        reads.push(`int _n_${p.name} = 0; cin >> _n_${p.name}; vector<int> ${p.name}(_n_${p.name}); for (int _i = 0; _i < _n_${p.name}; _i++) cin >> ${p.name}[_i];`);
        callArgs.push(p.name);
      }
    }
    let out = `cout << _res << "\\n";`;
    if (fn.return_type === 'bool') out = `cout << (_res ? "true" : "false") << "\\n";`;
    else if (fn.return_type === 'int[]') out = `for (size_t _i = 0; _i < _res.size(); _i++) { if (_i) cout << " "; cout << _res[_i]; } cout << "\\n";`;
    return `#include <bits/stdc++.h>\nusing namespace std;\n\n${src}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    ${reads.join('\n    ')}\n    auto _res = ${fn.fn_name}(${callArgs.join(', ')});\n    ${out}\n    return 0;\n}\n`;
  }

  if (lang === 'java') {
    const reads = [];
    const callArgs = [];
    for (const p of fn.params) {
      if (p.type === 'int') { reads.push(`int ${p.name} = Integer.parseInt(_next(sc));`); callArgs.push(p.name); }
      else if (p.type === 'long') { reads.push(`long ${p.name} = Long.parseLong(_next(sc));`); callArgs.push(p.name); }
      else if (p.type === 'double') { reads.push(`double ${p.name} = Double.parseDouble(_next(sc));`); callArgs.push(p.name); }
      else if (p.type === 'bool') { reads.push(`String _b_${p.name} = _next(sc).toLowerCase(); boolean ${p.name} = _b_${p.name}.equals("true") || _b_${p.name}.equals("1");`); callArgs.push(p.name); }
      else if (p.type === 'string') { reads.push(`String ${p.name} = _next(sc);`); callArgs.push(p.name); }
      else if (p.type === 'int[]') {
        reads.push(`int _n_${p.name} = Integer.parseInt(_next(sc)); int[] ${p.name} = new int[_n_${p.name}]; if (_n_${p.name} > 0) { String[] _p = _next(sc).split("\\\\s+"); for (int _i = 0; _i < _n_${p.name}; _i++) ${p.name}[_i] = Integer.parseInt(_p[_i]); }`);
        callArgs.push(p.name);
      }
    }
    const cleanSrc = src.replace(/public\s+class\s+Solution/, 'class Solution');
    let out = `System.out.println(_res);`;
    if (fn.return_type === 'int[]') out = `StringBuilder _sb = new StringBuilder(); for (int _i = 0; _i < _res.length; _i++) { if (_i > 0) _sb.append(' '); _sb.append(_res[_i]); } System.out.println(_sb.toString());`;
    return `import java.util.*;\nimport java.io.*;\n\n${cleanSrc}\n\npublic class Main {\n    static String _next(BufferedReader br) throws Exception {\n        String l;\n        while ((l = br.readLine()) != null) { if (!l.trim().isEmpty()) return l.trim(); }\n        return "";\n    }\n    public static void main(String[] args) throws Exception {\n        BufferedReader sc = new BufferedReader(new InputStreamReader(System.in));\n        ${reads.join('\n        ')}\n        Solution sol = new Solution();\n        var _res = sol.${fn.fn_name}(${callArgs.join(', ')});\n        ${out}\n    }\n}\n`;
  }

  // C driver
  const reads = [];
  const callArgs = [];
  for (const p of fn.params) {
    if (p.type === 'int') { reads.push(`int ${p.name} = 0; scanf("%d", &${p.name});`); callArgs.push(p.name); }
    else if (p.type === 'long') { reads.push(`long long ${p.name} = 0; scanf("%lld", &${p.name});`); callArgs.push(p.name); }
    else if (p.type === 'double') { reads.push(`double ${p.name} = 0; scanf("%lf", &${p.name});`); callArgs.push(p.name); }
    else if (p.type === 'bool') { reads.push(`char _b_${p.name}[16] = {0}; scanf("%15s", _b_${p.name}); int ${p.name} = (strcmp(_b_${p.name}, "true") == 0 || strcmp(_b_${p.name}, "1") == 0);`); callArgs.push(p.name); }
    else if (p.type === 'string') { reads.push(`char ${p.name}[1024] = {0}; scanf(" %1023[^\\n]", ${p.name});`); callArgs.push(p.name); }
    else if (p.type === 'int[]') {
      reads.push(`int ${p.name}_len = 0; scanf("%d", &${p.name}_len); int* ${p.name} = (int*)calloc(${p.name}_len > 0 ? ${p.name}_len : 1, sizeof(int)); for (int _i = 0; _i < ${p.name}_len; _i++) scanf("%d", &${p.name}[_i]);`);
      callArgs.push(p.name, `${p.name}_len`);
    }
  }
  const cRet = { int: 'int', long: 'long long', double: 'double', bool: 'int', string: 'const char*' }[fn.return_type] || 'int';
  const out = {
    int: 'printf("%d\\n", _res);',
    long: 'printf("%lld\\n", _res);',
    double: 'printf("%.6g\\n", _res);',
    bool: 'printf("%s\\n", _res ? "true" : "false");',
    string: 'printf("%s\\n", _res ? _res : "");'
  }[fn.return_type] || 'printf("%d\\n", _res);';

  return `#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n#include <stdbool.h>\n#include <math.h>\n\n${src}\n\nint main(void) {\n    ${reads.join('\n    ')}\n    ${cRet} _res = ${fn.fn_name}(${callArgs.join(', ')});\n    ${out}\n    return 0;\n}\n`;
}

// Deterministic + diverse edge-case value pools per type for test generation
const SAMPLE_POOLS = {
  int: ['5', '0', '-7', '12', '42', '100', '-1', '19'],
  long: ['100000', '0', '-50000', '999999', '1234567', '42', '1', '-99'],
  double: ['2.5', '0', '-3.25', '10.0', '7.5', '1.25', '100.5', '-0.5'],
  bool: ['true', 'false', 'true', 'false', 'true', 'false', 'true', 'false'],
  string: ['hello', 'racecar', 'a', 'CampusReady', 'abcba', 'world', 'test123', 'level'],
  'int[]': [
    '5\n1 2 3 4 5',
    '1\n7',
    '4\n-3 0 4 -1',
    '6\n10 20 10 30 20 40',
    '5\n9 7 5 3 1',
    '3\n0 0 0',
    '4\n100 -50 25 75',
    '2\n-10 -20'
  ]
};

function generateInputsForSpec(spec, count = 6) {
  const n = Math.max(2, Math.min(12, Number(count) || 6));
  const inputs = [];
  for (let i = 0; i < n; i++) {
    const lines = spec.params.map((p, pIdx) => {
      const pool = SAMPLE_POOLS[p.type] || SAMPLE_POOLS.int;
      return pool[(i + pIdx * 2) % pool.length];
    });
    inputs.push(lines.join('\n'));
  }
  return inputs;
}

/**
 * Automatically generates Sample & Hidden test cases for a function-only question
 * by generating diverse inputs and running the faculty's reference solution.
 */
async function generateFunctionTests({ fn_spec, solution, lang = 'c', count = 6, custom_inputs = [] } = {}) {
  const spec = normalizeFnSpec(fn_spec);
  if (!spec) throw Object.assign(new Error('Provide a valid function name and at least one parameter.'), { status: 400 });
  if (typeof solution !== 'string' || !solution.trim()) {
    throw Object.assign(new Error('Provide a working reference solution to generate expected outputs.'), { status: 400 });
  }

  lang = compiler.langOf(lang);
  const customClean = (Array.isArray(custom_inputs) ? custom_inputs : [])
    .map((s) => String(s ?? '').trim())
    .filter(Boolean);
  const inputs = customClean.length ? customClean : generateInputsForSpec(spec, count);
  const wrapped = wrapFunctionSource(solution, spec, lang);

  const generated = [];
  let compileOutput = '';

  for (const inp of inputs) {
    const x = await compiler.execute(wrapped, inp, { lang });
    if (x.status === 'compile_error') {
      compileOutput = x.compile_output || x.stderr || 'Compilation failed';
      break;
    }
    generated.push({
      in: inp,
      out: compiler.norm(x.stdout),
      ok: x.status === 'ok',
      status: x.status,
      stderr: x.stderr || x.message || ''
    });
  }

  if (compileOutput) {
    return { ok: false, compile_output: compileOutput, starter: buildStarterCode(spec, lang), samples: [], tests: [], generated: [] };
  }

  const passing = generated.filter((g) => g.ok).map(({ in: i, out }) => ({ in: i, out }));
  return {
    ok: passing.length === generated.length && passing.length > 0,
    compile_output: '',
    fn_spec: spec,
    starter: buildStarterCode(spec, lang),
    samples: passing.slice(0, 2),
    tests: passing.slice(2),
    generated
  };
}

module.exports = {
  VALID_TYPES,
  normalizeFnSpec,
  parseSignature,
  buildStarterCode,
  wrapFunctionSource,
  generateInputsForSpec,
  generateFunctionTests
};
