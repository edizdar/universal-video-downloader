const fs = require('fs');
const path = require('path');

function isIdentChar(ch) {
  return /[a-zA-Z0-9_$]/.test(ch);
}

function canStartRegex(prevNonWsToken, prevWord) {
  if (!prevNonWsToken) return true;
  if ('([{:;,=!?&|+-*%^~<>'.includes(prevNonWsToken)) return true;
  const keywordSet = new Set(['return', 'throw', 'case', 'delete', 'void', 'typeof', 'in', 'instanceof', 'of', 'new', 'do', 'else', 'yield', 'await']);
  if (prevWord && keywordSet.has(prevWord)) return true;
  return false;
}

function stripCommentsSafely(jsContent) {
  const output = [];
  let i = 0;
  const length = jsContent.length;

  let prevNonWsChar = '';
  let prevWord = '';
  let currentWord = '';

  const flushWord = () => {
    if (currentWord) {
      prevWord = currentWord;
      currentWord = '';
    }
  };

  while (i < length) {
    const ch = jsContent[i];
    const next = i + 1 < length ? jsContent[i + 1] : '';

    // Single-line comment
    if (ch === '/' && next === '/') {
      flushWord();
      i += 2;
      while (i < length && jsContent[i] !== '\n' && jsContent[i] !== '\r') {
        i++;
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      flushWord();
      i += 2;
      while (i + 1 < length && !(jsContent[i] === '*' && jsContent[i + 1] === '/')) {
        i++;
      }
      i += 2;
      output.push(' ');
      continue;
    }

    // String literals
    if (ch === "'" || ch === '"') {
      flushWord();
      const quote = ch;
      output.push(ch);
      i++;
      while (i < length) {
        const c = jsContent[i];
        output.push(c);
        if (c === '\\' && i + 1 < length) {
          i++;
          output.push(jsContent[i]);
        } else if (c === quote) {
          i++;
          break;
        }
        i++;
      }
      prevNonWsChar = quote;
      prevWord = '';
      continue;
    }

    // Template literals (track nested ${ ... } expressions so quotes/regex/comments inside work)
    if (ch === '`') {
      flushWord();
      output.push(ch);
      i++;
      let exprDepth = 0;
      while (i < length) {
        const c = jsContent[i];
        output.push(c);
        if (c === '\\' && i + 1 < length) {
          i++;
          output.push(jsContent[i]);
          i++;
          continue;
        }
        if (c === '$' && i + 1 < length && jsContent[i + 1] === '{') {
          output.push('{');
          i += 2;
          exprDepth++;
          continue;
        }
        if (c === '{' && exprDepth > 0) {
          exprDepth++;
          i++;
          continue;
        }
        if (c === '}' && exprDepth > 0) {
          exprDepth--;
          i++;
          continue;
        }
        if (c === '`' && exprDepth === 0) {
          i++;
          break;
        }
        i++;
      }
      prevNonWsChar = '`';
      prevWord = '';
      continue;
    }

    // Regex literal
    if (ch === '/' && canStartRegex(prevNonWsChar, prevWord)) {
      flushWord();
      output.push(ch);
      i++;
      let inCharClass = false;
      while (i < length) {
        const c = jsContent[i];
        output.push(c);
        if (c === '\\' && i + 1 < length) {
          i++;
          output.push(jsContent[i]);
        } else if (c === '[') {
          inCharClass = true;
        } else if (c === ']') {
          inCharClass = false;
        } else if (c === '/' && !inCharClass) {
          i++;
          break;
        } else if (c === '\n' || c === '\r') {
          i++;
          break;
        }
        i++;
      }
      while (i < length && /[a-z]/i.test(jsContent[i])) {
        output.push(jsContent[i]);
        i++;
      }
      prevNonWsChar = '/';
      prevWord = '';
      continue;
    }

    if (isIdentChar(ch)) {
      currentWord += ch;
      prevNonWsChar = ch;
    } else {
      if (currentWord) {
        prevWord = currentWord;
        currentWord = '';
      }
      if (!/\s/.test(ch)) {
        prevNonWsChar = ch;
        prevWord = '';
      }
    }

    output.push(ch);
    i++;
  }

  return output.join('');
}

function minifyJS(jsContent) {
  const stripped = stripCommentsSafely(jsContent);
  const lines = stripped.split(/\r?\n/);
  const cleanLines = [];
  for (const line of lines) {
    const s = line.trim();
    if (s) cleanLines.push(s);
  }

  let combined = '';
  for (let j = 0; j < cleanLines.length; j++) {
    const line = cleanLines[j];
    if (!combined) {
      combined = line;
      continue;
    }

    const lastChar = combined[combined.length - 1];
    const firstChar = line[0];

    const needSpace = isIdentChar(lastChar) && isIdentChar(firstChar);
    combined += needSpace ? ' ' + line : line;
  }

  return combined;
}

const srcPath = path.join(__dirname, 'bookmarklet_core.js');
const destPath = path.join(__dirname, 'bookmarklet_self_contained.js');

console.log('Reading:', srcPath);
const content = fs.readFileSync(srcPath, 'utf8');
console.log('Minifying...');
const minified = minifyJS(content);

// Verify generated JavaScript parses without syntax errors before writing
try {
  new Function(minified);
} catch (err) {
  console.error('Syntax check FAILED for minified output:', err.message);
  process.exit(1);
}

const bookmarklet = 'javascript:' + minified;
console.log('Writing:', destPath);
fs.writeFileSync(destPath, bookmarklet, 'utf8');
console.log('Done! Syntax check PASSED.');
console.log(`Original: ${content.length} bytes`);
console.log(`Minified: ${bookmarklet.length} bytes`);
