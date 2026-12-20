const fs = require('fs');
const path = require('path');
const { marked } = require('marked');

const ROOT = __dirname;
const OUT = path.join(ROOT, '_site');

if (fs.existsSync(OUT)) fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const SITE = 'https://314blog.com';
const sitemapUrls = [];
const articles = []; // { url, title, cat, isReadme }

// 构建时不复制到线上目录的文件（仅仓库内使用）
const SKIP_FILES = new Set(['build.js', 'package.json', 'package-lock.json']);

// 目录页的分组名称
const CAT_NAMES = {
  '': '综合',
  hqbs: '环球巴士', xjfyt: '星际放映厅', fxp: '飞行派', flp: 'FamilyPro',
  nfxp: '奈飞小铺', token: 'AI Token 聚合平台', workbuddy: 'WorkBuddy', images: '其他',
};
const CAT_ORDER = ['', 'hqbs', 'xjfyt', 'fxp', 'flp', 'nfxp', 'token', 'workbuddy', 'images'];

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ===== [SEO 修复 1] 从 md 正文首段自动生成 description =====
// 规则：取 # 标题之后、第一个 ## 标题之前的正文段落，去掉 markdown 标记，
//       控制到约 150 字。写 md 时只要在标题下写一段导语，SEO 描述就自动是好的。
function makeDescription(md, title) {
  // 取标题行之后的正文，截到第一个 ## 二级标题为止
  const afterTitle = md.replace(/^#\s+.+$/m, '');
  const firstSection = afterTitle.split(/^##\s+/m)[0];
  // 找第一个非空段落
  let para = '';
  for (const line of firstSection.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) { if (para) break; continue; }
    if (/^[#>\-*`\[\]!]/.test(t)) continue; // 跳过标题/引用/列表/代码等标记行
    para += (para ? ' ' : '') + t;
  }
  // 去 markdown 残留：链接 [text](url) -> text，加粗/斜体 * _ -> 空，行内代码 ` -> 空
  para = para
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // 兜底：如果首段太短，用标题生成通用描述
  if (para.length < 30) {
    para = `本文详细介绍${title}，涵盖相关平台背景、操作步骤、付款方式与常见问题，帮助读者快速了解并完成相关流程。`;
  }
  // 截断到 150 字（中文按字符计），在句号/分号处收尾
  if (para.length > 150) {
    para = para.slice(0, 150);
    const cut = Math.max(para.lastIndexOf('。'), para.lastIndexOf('；'), para.lastIndexOf('，'));
    para = (cut > 80 ? para.slice(0, cut + 1) : para + '。');
  } else if (!/[。！？]$/.test(para)) {
    para += '。';
  }
  return para;
}

function walk(dir) {
  for (const item of fs.readdirSync(dir)) {
    if (['_site', 'node_modules', '.git', '.github'].includes(item)) continue;
    const full = path.join(dir, item);
    const stat = fs.statSync(full);

    if (stat.isDirectory()) {
      walk(full);
      continue;
    }

    const rel = path.relative(ROOT, full);

    if (item.endsWith('.md')) {
      const md = fs.readFileSync(full, 'utf8');
      const titleMatch = md.match(/^#\s+(.+)$/m);
      const title = titleMatch ? titleMatch[1].trim() : item.replace(/\.md$/, '');
      const description = makeDescription(md, title); // [SEO 修复 1] 使用自动生成描述
      const body = marked.parse(md);

      const noExt = rel.replace(/\.md$/, '').replace(/\\/g, '/');
      const pageUrl = `${SITE}/${encodeURI(noExt)}`;
      const isReadme = /(^|\/)README$/i.test(noExt);

      const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${pageUrl}">
<!-- [SEO 修复 3] canonical 已正式启用，不再注释 -->
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"Article","headline":"${esc(title)}","description":"${esc(description)}","mainEntityOfPage":{"@type":"WebPage","@id":"${pageUrl}"},"publisher":{"@type":"Organization","name":"COMCEO","url":"${SITE}/"}}
</script>
<style>
body{max-width:820px;margin:0 auto;padding:32px 20px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.8;color:#333;background:#fff}
h1{font-size:28px;border-bottom:2px solid #eee;padding-bottom:12px}
h2{font-size:22px;margin-top:32px}h3{font-size:18px;margin-top:24px}
img{max-width:100%;height:auto}
pre{background:#f6f8fa;padding:14px;border-radius:6px;overflow:auto}
code{background:#f6f8fa;padding:2px 5px;border-radius:4px;font-size:.9em}
a{color:#0366d6}
blockquote{border-left:4px solid #dfe2e5;margin:0;padding-left:16px;color:#6a737d}
.nav{display:flex;gap:16px;margin-bottom:20px}
.nav a{color:#0366d6;text-decoration:none;font-size:14px}
</style>
</head>
<body>
<div class="nav">
  <a href="/">← 返回主页面</a>
</div>
${body}
</body>
</html>`;

      const outPath = path.join(OUT, rel.replace(/\.md$/, '.html'));
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, html);
      console.log('md -> html:', rel);

      // [SEO 修复 2] sitemap 排除 README，避免文档页被收录
      if (!isReadme) sitemapUrls.push(pageUrl);
      const cat = noExt.includes('/') ? noExt.split('/')[0] : '';
      articles.push({ url: pageUrl, title, cat, isReadme });
    } else {
      if (SKIP_FILES.has(item) || item.endsWith('.py')) continue; // 构建脚本不上线
      const outPath = path.join(OUT, rel);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.copyFileSync(full, outPath);
      console.log('copy:', rel);
    }
  }
}
walk(ROOT);

// ===== 生成 sitemap.xml（首页 + 所有文章，无 .html 后缀）=====
sitemapUrls.unshift(SITE + '/');
const today = new Date().toISOString().slice(0, 10); // [SEO 修复 4] 补 lastmod
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map(u => `  <url>\n    <loc>${u}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`).join('\n')}
</urlset>`;
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), sitemap);
console.log(`Sitemap generated with ${sitemapUrls.length} URLs`);

// ===== 生成 articles.html 全部文章目录页 =====
const groups = {};
for (const a of articles) {
  if (a.isReadme) continue;
  (groups[a.cat] = groups[a.cat] || []).push(a);
}
const orderedCats = [
  ...CAT_ORDER.filter(c => groups[c]),
  ...Object.keys(groups).filter(c => !CAT_ORDER.includes(c)),
];
let total = 0;
const sections = orderedCats.map(cat => {
  const list = groups[cat].sort((x, y) => x.title.localeCompare(y.title, 'zh'));
  total += list.length;
  const items = list.map(a => `<li><a href="${a.url}">${esc(a.title)}</a></li>`).join('');
  const name = CAT_NAMES[cat] || cat || '综合';
  return `<h2>${esc(name)}（${list.length} 篇）</h2>\n<ul>${items}</ul>`;
}).join('\n');

const articlesHtml = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>全部文章 - 314Blog</title>
<meta name="description" content="314Blog 全部文章目录：ChatGPT Plus、Claude Pro、Gemini 等海外 AI 服务订阅与合租教程汇总。">
<link rel="canonical" href="${SITE}/articles">
<style>
body{max-width:820px;margin:0 auto;padding:32px 20px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.8;color:#333;background:#fff}
h1{font-size:28px;border-bottom:2px solid #eee;padding-bottom:12px}
h2{font-size:20px;margin-top:32px;border-left:4px solid #0366d6;padding-left:10px}
ul{list-style:none;padding-left:0}
li{padding:6px 0;border-bottom:1px dashed #eee}
a{color:#0366d6;text-decoration:none}
a:hover{text-decoration:underline}
.back{display:inline-block;margin-bottom:20px;color:#0366d6;text-decoration:none}
.count{color:#999;font-size:14px;font-weight:normal}
</style>
</head>
<body>
<a class="back" href="/">← 返回首页</a>
<h1>全部文章 <span class="count">共 ${total} 篇</span></h1>
<p>汇总本站所有教程与评测文章，点击标题即可阅读。</p>
${sections}
</body>
</html>`;
fs.writeFileSync(path.join(OUT, 'articles.html'), articlesHtml);
console.log(`articles.html generated with ${total} articles`);

// ===== [SEO 修复 5] 首页 canonical 统一为带斜杠 =====
const indexPath = path.join(OUT, 'index.html');
if (fs.existsSync(indexPath)) {
  let indexHtml = fs.readFileSync(indexPath, 'utf8');
  indexHtml = indexHtml.replace(
    /<link rel="canonical" href="https:\/\/314blog\.com\/?">/,
    '<link rel="canonical" href="https://314blog.com/">'
  );
  fs.writeFileSync(indexPath, indexHtml);
  console.log('index.html canonical normalized');
}

console.log('Build done!');
