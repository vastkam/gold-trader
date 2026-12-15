// Renders GUIDE.md for the in-app Guides page, with heading anchors and a table of contents.
const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const FILE = path.join(__dirname, '..', 'GUIDE.md');
let cache = { mtime: 0, out: null };
const slug = (t) => t.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9 -]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-');

function render() {
  const st = fs.statSync(FILE);
  if (cache.out && cache.mtime === st.mtimeMs) return cache.out;
  const toc = [];
  const renderer = new marked.Renderer();
  renderer.heading = function ({ tokens, depth, text }) {
    const html = this.parser.parseInline(tokens);
    if (depth === 1) return `<h1>${html}</h1>`;
    const id = slug(text);
    if (depth <= 3) toc.push({ id, text: text.replace(/[`*]/g, ''), depth });
    return `<h${depth} id="${id}">${html}</h${depth}>`;
  };
  renderer.link = function ({ href, title, tokens }) {
    const ext = /^https?:/.test(href) && !href.includes('yourdomain');
    return `<a href="${href}"${title ? ` title="${title}"` : ''}${ext ? ' target="_blank" rel="noopener"' : ''}>${this.parser.parseInline(tokens)}</a>`;
  };
  const html = marked.parse(fs.readFileSync(FILE, 'utf8'), { renderer, gfm: true })
    .replace(/<li>\[ \]/g, '<li class="todo">☐').replace(/<li>\[x\]/gi, '<li class="todo">☑');
  cache = { mtime: st.mtimeMs, out: { guideHtml: html, toc } };
  return cache.out;
}
module.exports = { render, slug };
