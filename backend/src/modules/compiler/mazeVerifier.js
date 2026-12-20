'use strict';

const plans = ['RRR', 'RRRRRR', 'RRRDD', 'RRDDRRDD', 'DDDRRR', 'DDDDDD', 'RRDDDRRRUU', 'RRRRDDDD', 'RRDDRRUURRDD', 'DDRRUURRRRDDDD'];
const delta = { RIGHT: [0, 1], LEFT: [0, -1], UP: [-1, 0], DOWN: [1, 0] };

function checkMaze(n, output) {
  const seq = plans[n - 1];
  if (!seq) return false;
  let r = 1, c = 1;
  const allowed = new Set(['1,1']);
  for (const ch of seq) {
    r += (ch === 'D') - (ch === 'U');
    c += (ch === 'R') - (ch === 'L');
    allowed.add(`${r},${c}`);
  }
  const goal = `${r},${c}`;
  r = 1; c = 1;
  const cmds = output
    .trim()
    .split(/\s+/)
    .map((c) => c.toUpperCase())
    .filter(Boolean);
  if (!cmds.length || cmds.length > 150) return false;
  for (const cmd of cmds) {
    if (!delta[cmd]) return false;
    r += delta[cmd][0];
    c += delta[cmd][1];
    if (!allowed.has(`${r},${c}`)) return false;
  }
  return `${r},${c}` === goal;
}

module.exports = {
  checkMaze
};
