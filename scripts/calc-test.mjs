// The Sale Entry calculator (F9): arithmetic read by a small parser, never eval.
//
// Run: `node scripts/calc-test.mjs`

import { calcEvaluate, calcShow } from '../src/utils/calc.js';

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}\n     expected: ${b}\n     actual:   ${a}`); }
}

eq(calcEvaluate('2+3*4'), 14, 'times before plus');
eq(calcEvaluate('(2+3)*4'), 20, 'brackets first');
eq(calcEvaluate('1000-250.5'), 749.5, 'decimals');
eq(calcEvaluate('500/4'), 125, 'divide');
eq(calcEvaluate('200*18%'), 36, '18% of 200');
eq(calcEvaluate('-5+10'), 5, 'a minus in front');
eq(calcEvaluate('1,250 x 2'), 2500, 'commas, spaces and x as times');
eq(calcEvaluate('0.1+0.2'), 0.3, 'no floating-point noise');
eq(calcEvaluate('5/0'), null, 'divide by zero is no answer');
eq(calcEvaluate('2+'), null, 'an unfinished sum is no answer');
eq(calcEvaluate('(2+3'), null, 'an open bracket is no answer');
eq(calcEvaluate('alert(1)'), null, 'letters are never run');
eq(calcEvaluate('constructor'), null, 'nor names');
eq(calcEvaluate(''), null, 'empty');
eq(calcEvaluate('1'.repeat(300)), null, 'very long text is refused');
eq(calcShow(2257.1), '2257.1', 'shows a result without trailing zeros');
eq(calcShow(1 / 3), '0.33', 'two decimals for money');
eq(calcShow(0.004), '0.004', 'more for small numbers');

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
