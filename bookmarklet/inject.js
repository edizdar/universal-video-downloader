const fs = require('fs');
const path = require('path');

const projectRoot = path.join(__dirname, '..');
const selfContainedPath = path.join(__dirname, 'bookmarklet_self_contained.js');
const indexHtmlPath = path.join(projectRoot, 'index.html');
const instructionsHtmlPath = path.join(projectRoot, 'extension', 'instructions.html');

console.log('Reading self-contained code...');
const rawCode = fs.readFileSync(selfContainedPath, 'utf8');

// For HTML attributes (like href="..."), escape &, <, >, and double quotes
const escapedForAttribute = rawCode
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;');

// For the code display box (inner HTML of <div>), escape HTML entities
const escapedForInnerHtml = rawCode
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const hrefRegex = /href="javascript:\(function\s*\(\)\s*\{[\s\S]*?\}\)\(\);"/;
const indexSnippetRegex = /<div class="code-box" id="code-snippet">javascript:\(function\s*\(\)\s*\{[\s\S]*?<\/div>/;
const instructionsSnippetRegex = /<div class="code-box">[\s\S]*?javascript:\(function\s*\(\)\s*\{[\s\S]*?<\/div>/;

let failed = false;

// Update index.html
if (fs.existsSync(indexHtmlPath)) {
  console.log('Injecting into:', indexHtmlPath);
  let html = fs.readFileSync(indexHtmlPath, 'utf8');

  if (!hrefRegex.test(html)) {
    console.error('ERROR: href bookmarklet pattern not found in index.html');
    failed = true;
  } else {
    html = html.replace(hrefRegex, () => `href="${escapedForAttribute}"`);
  }

  if (!indexSnippetRegex.test(html)) {
    console.error('ERROR: code-snippet pattern not found in index.html');
    failed = true;
  } else {
    html = html.replace(indexSnippetRegex, () => `<div class="code-box" id="code-snippet">${escapedForInnerHtml}</div>`);
  }

  fs.writeFileSync(indexHtmlPath, html, 'utf8');
} else {
  console.error('ERROR: index.html not found at', indexHtmlPath);
  failed = true;
}

// Update extension/instructions.html
if (fs.existsSync(instructionsHtmlPath)) {
  console.log('Injecting into:', instructionsHtmlPath);
  let html = fs.readFileSync(instructionsHtmlPath, 'utf8');

  if (!hrefRegex.test(html)) {
    console.error('ERROR: href bookmarklet pattern not found in instructions.html');
    failed = true;
  } else {
    html = html.replace(hrefRegex, () => `href="${escapedForAttribute}"`);
  }

  if (!instructionsSnippetRegex.test(html)) {
    console.error('ERROR: code-box pattern not found in instructions.html');
    failed = true;
  } else {
    html = html.replace(instructionsSnippetRegex, () => `<div class="code-box">${escapedForInnerHtml}</div>`);
  }

  fs.writeFileSync(instructionsHtmlPath, html, 'utf8');
} else {
  console.error('ERROR: instructions.html not found at', instructionsHtmlPath);
  failed = true;
}

if (failed) {
  process.exit(1);
}

console.log('Injection complete!');
