'use strict';

const XP = { mcq: [10, 15, 20], code: [20, 30, 40] };
const xpFor = (it) => XP[it.type]?.[(it.level || 1) - 1] || 10;

module.exports = {
  XP,
  xpFor
};
