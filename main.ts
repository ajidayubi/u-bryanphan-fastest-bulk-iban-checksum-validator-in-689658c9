// SPDX-License-Identifier: MIT
// Bulk IBAN checksum validator: one pass over the input bytes.
//
// Spaces are skipped and lower-case letters fold to upper case through a
// byte table that maps every byte to its IBAN numeric value (a digit is
// itself, a letter is 10..35, anything else is -1) and to the decimal
// multiplier that value needs (10 for a digit, 100 for a letter). The
// first four non-space characters are held aside while the body feeds a
// running remainder; at the end of the line the held head is folded in,
// which is exactly the rearrangement the checksum asks for (body first,
// then the country code and check digits). The remainder is only reduced
// mod 97 once the accumulator grows past nine million, so most characters
// cost one table lookup, one multiply and one add. A line is valid when
// nothing broke the shape (two letters, two digits, then alphanumerics),
// its stripped length is 15..34, and the final remainder is 1. The answer
// prefix is the two leading letters when both are ASCII letters, else XX.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';

const VALUE = new Int16Array(256).fill(-1);
const MULT = new Int16Array(256);
for (let d = 0; d < 10; d++) {
  VALUE[48 + d] = d;
  MULT[48 + d] = 10;
}
for (let l = 0; l < 26; l++) {
  VALUE[65 + l] = 10 + l;
  MULT[65 + l] = 100;
  VALUE[97 + l] = 10 + l;
  MULT[97 + l] = 100;
}

function solve(buf) {
  // Answers are at most 11 bytes for a line of at least a newline, and a
  // typical candidate line is far longer than its answer, so twice the
  // input size is a generous first allocation; the grow branch at each
  // line end covers pathological inputs of nothing but empty lines.
  let out = Buffer.allocUnsafe(buf.length * 2 + 64);
  let o = 0;
  let p = 0; // non-space characters seen on this line
  let rem = 0; // running mod-97 accumulator over the body
  let bad = 0; // the line already broke the required shape
  let cc1 = 88; // answer prefix, 'X' until proven a letter
  let cc2 = 88;
  let ccok = 0; // leading ASCII letters confirmed so far
  let h0 = 0, h1 = 0, h2 = 0, h3 = 0; // held head values
  let m0 = 1, m1 = 1, m2 = 1, m3 = 1; // held head multipliers
  const n = buf.length;

  for (let i = 0; i <= n; i++) {
    // A virtual newline at EOF flushes a last line that has no LF; when
    // the input already ends with LF (or is empty) there is nothing to
    // flush, because that LF closed the final line itself.
    const c = i < n ? buf[i] : 10;
    if (c > 32) {
      const v = VALUE[c];
      if (p >= 4) {
        if (v < 0) bad = 1;
        else {
          rem = rem * MULT[c] + v;
          if (rem > 9000000) rem %= 97;
        }
      } else if (p < 2) {
        if (v >= 10) {
          if (p === 0) { cc1 = c & ~32; ccok = 1; }
          else if (ccok) { cc2 = c & ~32; ccok = 2; }
        } else {
          bad = 1;
          if (p === 0) ccok = 0;
          else cc1 = 88;
        }
        if (p === 0) { h0 = v < 0 ? 0 : v; m0 = MULT[c] || 1; }
        else { h1 = v < 0 ? 0 : v; m1 = MULT[c] || 1; }
      } else {
        if (v < 0 || v >= 10) bad = 1;
        if (p === 2) { h2 = v < 0 ? 0 : v; m2 = MULT[c] || 1; }
        else { h3 = v < 0 ? 0 : v; m3 = MULT[c] || 1; }
      }
      p++;
    } else if (c === 10) {
      if (i === n && (n === 0 || buf[n - 1] === 10)) break;
      let valid = 0;
      if (!bad && p >= 15 && p <= 34) {
        rem = rem * m0 + h0;
        if (rem > 9000000) rem %= 97;
        rem = rem * m1 + h1;
        if (rem > 9000000) rem %= 97;
        rem = rem * m2 + h2;
        if (rem > 9000000) rem %= 97;
        rem = rem * m3 + h3;
        valid = rem % 97 === 1 ? 1 : 0;
      }
      if (ccok < 2) { cc1 = 88; cc2 = 88; }
      if (o + 11 > out.length) {
        const bigger = Buffer.allocUnsafe(out.length * 2 + 64);
        out.copy(bigger, 0, 0, o);
        out = bigger;
      }
      out[o++] = cc1;
      out[o++] = cc2;
      out[o++] = 32;
      if (valid) {
        out[o++] = 86; out[o++] = 65; out[o++] = 76; out[o++] = 73; out[o++] = 68;
      } else {
        out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
        out[o++] = 76; out[o++] = 73; out[o++] = 68;
      }
      out[o++] = 10;
      p = 0; rem = 0; bad = 0; cc1 = 88; cc2 = 88; ccok = 0;
    }
    // c === 32 is a space: stripped, so it changes nothing.
  }
  return out.subarray(0, o);
}

let inputName = null;
try {
  for (const name of readdirSync('/input')) {
    if (name.endsWith('.in')) { inputName = name; break; }
  }
} catch {
  inputName = null;
}

if (inputName) {
  const answer = solve(readFileSync('/input/' + inputName));
  try { mkdirSync('/output', { recursive: true }); } catch {}
  writeFileSync('/output/' + inputName.slice(0, -3) + '.out', answer);
} else {
  // No graded input directory: the brief's sample mode, stdin to stdout.
  writeFileSync(1, solve(readFileSync(0)));
}
