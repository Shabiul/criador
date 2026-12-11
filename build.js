#!/usr/bin/env node
/*
 * Builds the static site into dist/ from:
 *   src/pages/*.html     page templates
 *   src/partials/*.html  shared pieces (head, nav, footer)
 *   content/**\/*.json   the editable content (changed by the client through /admin)
 *   assets/, admin/      copied as they are
 *
 * No dependencies: run with `node build.js`. Vercel runs it on every deploy.
 *
 * Template syntax:
 *   {{path.to.value}}            escaped text
 *   {{{path.to.value}}}          raw HTML (only for values this script prepared)
 *   {{#each list}}…{{/each}}     loop; inside, fields of the item are available directly,
 *                                plus {{@index}}, {{@number}} (1-based), {{@first}}, {{@last}}
 *   {{#if value}}…{{else}}…{{/if}}
 *   {{> partial-name}}
 * Names are looked up from the innermost loop item outward to the page data.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'dist');
const readJSON = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

/* ── Helpers ─────────────────────────────────────────────────────────────── */

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// "Our *Services*" → Our <span class="text-brand">Services</span>; new lines → <br>
function highlight(text, cls) {
  return esc(text)
    .replace(/\*(.+?)\*/g, '<span class="' + (cls || 'text-brand') + '">$1</span>')
    .replace(/\r?\n/g, '<br>');
}

// Same as highlight but the starred part is semibold dark text (used inside grey paragraphs)
function emphasis(text) {
  return highlight(text, 'font-semibold text-ink');
}

// Content image paths are stored root-relative ("/assets/img/x.jpg") so the admin can preview
// them; pages live at the site root, so they are written without the leading slash.
function img(src) {
  if (!src) return '';
  return /^https?:\/\//.test(src) ? src : String(src).replace(/^\/+/, '');
}

function absUrl(site, src) {
  return /^https?:\/\//.test(src) ? src : site.replace(/\/$/, '') + '/' + String(src).replace(/^\/+/, '');
}

const round = (n) => Math.round(n * 100) / 100;

/* ── Markdown (blog posts, legal pages) ──────────────────────────────────── */
// Supports: # headings, paragraphs, **bold**, *italic*, [links](url), ![images](src),
// - bullet lists, 1. numbered lists, > quotes, --- dividers. Raw HTML is escaped.

function markdown(md) {
  // Backslash escapes (\* \_ \# 1\. …), which the admin's editor writes, become plain characters
  const ESC = '\u0000';
  const hide = (s) => s.replace(/\\([\\`*_{}\[\]()#+\-.!>~|])/g, (m, c) => ESC + c.charCodeAt(0) + ESC);
  const restore = (s) => s.replace(new RegExp(ESC + '(\\d+)' + ESC, 'g'), (m, code) => esc(String.fromCharCode(+code)));
  const inline = (s) => restore(formatInline(s));
  const formatInline = (s) => esc(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (m, alt, src, title) =>
      '<img src="' + img(src) + '" alt="' + alt + '"' + (title ? ' title="' + title + '"' : '') + ' loading="lazy">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, href) => {
      if (/^javascript:/i.test(href)) return text;
      const external = /^https?:/.test(href);
      return '<a href="' + href + '"' + (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + text + '</a>';
    })
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
    .replace(/(^|\s)_([^_\s][^_]*?)_(?=\s|$|[.,!?;:])/g, '$1<em>$2</em>')
    .replace(/ {2,}$/, '<br>');

  const out = [];
  let para = [];
  let list = null; // { tag: 'ul'|'ol', items: [] }
  let quote = [];
  const flushPara = () => { if (para.length) { out.push('<p>' + para.map(inline).join(' ') + '</p>'); para = []; } };
  const flushList = () => { if (list) { out.push('<' + list.tag + '>' + list.items.map((li) => '<li>' + inline(li) + '</li>').join('') + '</' + list.tag + '>'); list = null; } };
  const flushQuote = () => { if (quote.length) { out.push('<blockquote>' + markdown(quote.join('\n')) + '</blockquote>'); quote = []; } };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); };

  hide(String(md || '')).split(/\r?\n/).forEach((raw) => {
    const line = raw.trim();
    let m;
    if ((m = raw.match(/^\s*>\s?(.*)$/))) { flushPara(); flushList(); quote.push(m[1]); return; }
    flushQuote();
    if (!line) { flushPara(); flushList(); return; }
    if (/^(-{3,}|\*{3,})$/.test(line)) { flushAll(); out.push('<hr>'); return; }
    if ((m = line.match(/^(#{1,6})\s+(.*)$/))) {
      flushAll();
      const level = m[1].length;
      out.push('<h' + level + '>' + inline(m[2]) + '</h' + level + '>');
      return;
    }
    if ((m = line.match(/^[-*+]\s+(.*)$/)) || (m = line.match(/^\d+[.)]\s+(.*)$/))) {
      const tag = /^\d/.test(line) ? 'ol' : 'ul';
      flushPara();
      if (list && list.tag !== tag) flushList();
      list = list || { tag, items: [] };
      list.items.push(m[1]);
      return;
    }
    flushList();
    para.push(raw.replace(/^\s+/, ''));
  });
  flushAll();
  return out.join('\n');
}

/* ── Blog posts ──────────────────────────────────────────────────────────── */

function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'post';
}

function formatDate(iso, month) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: month || 'short', year: 'numeric' });
}

function readingTime(text) {
  const words = String(text || '').replace(/[#>*_`\[\]()!-]/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

// Each post is one JSON file in content/posts/ (created through /admin → Blog posts).
// The file name is the post's web address: content/posts/my-post.json → /blogs/my-post
function loadPosts(siteUrl) {
  const dir = path.join(ROOT, 'content/posts');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => Object.assign({ slug: slugify(f.replace(/\.json$/, '')) }, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))))
    .filter((p) => !p.draft && p.title)
    .sort((a, b) => (new Date(b.date) || 0) - (new Date(a.date) || 0))
    .map((p, i) => {
      const cover = p.cover_image ? img(p.cover_image) : 'assets/img/logo-brand.png';
      const fullUrl = siteUrl.replace(/\/$/, '') + '/blogs/' + p.slug;
      return Object.assign({}, p, {
        url: 'blogs/' + p.slug + '.html',
        full_url: fullUrl,
        share_url: encodeURIComponent(fullUrl),
        share_title: encodeURIComponent(p.title),
        cover: cover,
        cover_abs: absUrl(siteUrl, cover),
        date_short: formatDate(p.date),
        date_long: formatDate(p.date, 'long'),
        date_iso: isNaN(new Date(p.date)) ? '' : new Date(p.date).toISOString(),
        reading_time: readingTime(p.body),
        body_html: markdown(p.body),
        excerpt: p.excerpt || '',
        delay: round(i * 0.1),
        list_delay: round(0.2 + (i - 1) * 0.08),
      });
    });
}

/* ── Template engine ─────────────────────────────────────────────────────── */

const partialCache = {};
function partial(name) {
  if (!partialCache[name]) partialCache[name] = fs.readFileSync(path.join(ROOT, 'src/partials', name + '.html'), 'utf8');
  return partialCache[name];
}

function tokenize(src) {
  const tokens = [];
  const re = /\{\{\{\s*([^}]+?)\s*\}\}\}|\{\{\s*([#/>]?)\s*([^}]*?)\s*\}\}/g;
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    if (m.index > last) tokens.push({ type: 'text', value: src.slice(last, m.index) });
    if (m[1] !== undefined) tokens.push({ type: 'raw', value: m[1] });
    else if (m[2] === '#') {
      const parts = m[3].split(/\s+/);
      tokens.push({ type: 'open', block: parts[0], value: parts.slice(1).join(' ') });
    } else if (m[2] === '/') tokens.push({ type: 'close', block: m[3] });
    else if (m[2] === '>') tokens.push({ type: 'partial', value: m[3] });
    else if (m[3] === 'else') tokens.push({ type: 'else' });
    else tokens.push({ type: 'var', value: m[3] });
    last = re.lastIndex;
  }
  if (last < src.length) tokens.push({ type: 'text', value: src.slice(last) });
  return tokens;
}

function parse(tokens) {
  const root = { children: [] };
  const stack = [root];
  tokens.forEach((t) => {
    const top = stack[stack.length - 1];
    if (t.type === 'open') {
      const node = { type: t.block, value: t.value, children: [], inverse: [] };
      (top.inElse ? top.inverse : top.children).push(node);
      stack.push(node);
    } else if (t.type === 'close') {
      const node = stack.pop();
      if (!node || node.type !== t.block) throw new Error('Template: unexpected {{/' + t.block + '}}');
    } else if (t.type === 'else') {
      top.inElse = true;
    } else {
      (top.inElse ? top.inverse : top.children).push(t);
    }
  });
  if (stack.length !== 1) throw new Error('Template: unclosed {{#' + stack[stack.length - 1].type + '}}');
  return root.children;
}

function lookup(scopes, name) {
  if (name === 'this') return scopes[scopes.length - 1];
  const parts = name.split('.');
  for (let i = scopes.length - 1; i >= 0; i--) {
    const scope = scopes[i];
    if (scope != null && typeof scope === 'object' && parts[0] in scope) {
      return parts.slice(1).reduce((v, k) => (v == null ? v : v[k]), scope[parts[0]]);
    }
  }
  return undefined;
}

const truthy = (v) => (Array.isArray(v) ? v.length > 0 : !!v);

function renderNodes(nodes, scopes) {
  return nodes.map((n) => {
    switch (n.type) {
      case 'text': return n.value;
      case 'var': return esc(lookup(scopes, n.value));
      case 'raw': { const v = lookup(scopes, n.value); return v == null ? '' : String(v); }
      case 'partial': return renderString(partial(n.value), scopes);
      case 'if': return renderNodes(truthy(lookup(scopes, n.value)) ? n.children : n.inverse, scopes);
      case 'each': {
        const list = lookup(scopes, n.value) || [];
        if (!list.length) return renderNodes(n.inverse, scopes);
        return list.map((item, i) => renderNodes(n.children, scopes.concat({
          '@index': i, '@number': i + 1, '@first': i === 0, '@last': i === list.length - 1,
        }, item))).join('');
      }
      default: throw new Error('Template: unknown block {{#' + n.type + '}}');
    }
  }).join('');
}

function renderString(src, scopes) {
  return renderNodes(parse(tokenize(src)), scopes);
}

/* ── Design: colours, fonts, sizes (content/theme.json) ──────────────────── */

// Google Fonts offered in /admin. Weights listed are the ones each font actually has
// (asking Google for a weight a font lacks makes the whole request fail).
const FONTS = {
  'Inter': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Poppins': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Montserrat': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'DM Sans': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Manrope': { weights: [400, 500, 600, 700, 800], fallback: 'sans-serif' },
  'Plus Jakarta Sans': { weights: [400, 500, 600, 700, 800], fallback: 'sans-serif' },
  'Outfit': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Space Grotesk': { weights: [400, 500, 600, 700], fallback: 'sans-serif' },
  'Sora': { weights: [400, 500, 600, 700, 800], fallback: 'sans-serif' },
  'Raleway': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Lato': { weights: [400, 700, 900], fallback: 'sans-serif' },
  'Open Sans': { weights: [400, 500, 600, 700, 800], fallback: 'sans-serif' },
  'Roboto': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Nunito': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Work Sans': { weights: [400, 500, 600, 700, 800, 900], fallback: 'sans-serif' },
  'Playfair Display': { weights: [400, 500, 600, 700, 800, 900], fallback: 'serif' },
  'Lora': { weights: [400, 500, 600, 700], fallback: 'serif' },
  'Merriweather': { weights: [400, 700, 900], fallback: 'serif' },
  'DM Serif Display': { weights: [400], fallback: 'serif' },
  'Libre Baskerville': { weights: [400, 700], fallback: 'serif' },
};

const HEX = /^#(?:[0-9a-fA-F]{3}){1,2}$/;

function buildTheme(theme) {
  const t = theme || {};
  const c = t.colors || {};
  const fonts = t.fonts || {};
  const sizes = t.sizes || {};

  // Unknown or missing values fall back to the original design
  const color = (value, fallback) => (HEX.test(String(value || '').trim()) ? String(value).trim() : fallback);
  const font = (name) => (FONTS[name] ? name : 'Inter');
  const scale = (value) => {
    const n = parseFloat(value);
    return isNaN(n) ? 1 : Math.min(1.5, Math.max(0.7, n / 100));
  };

  const bodyFont = font(fonts.body);
  const headingFont = font(fonts.heading);
  const stack = (name) => '"' + name + '", ui-' + (FONTS[name].fallback === 'serif' ? 'serif' : 'sans-serif') + ', system-ui, ' + FONTS[name].fallback;

  const vars = {
    '--color-brand': color(c.brand, '#8B31C7'),
    '--color-brand-dark': color(c.brand_dark, '#7A28B0'),
    '--color-brand-light': color(c.brand_light, '#A040E0'),
    '--color-cream': color(c.background, '#F2EDE6'),
    '--color-sand': color(c.soft, '#D6CFC4'),
    '--color-ink': color(c.heading_text, '#2E2A26'),
    '--color-ink-soft': color(c.body_text, '#4A4540'),
    '--color-muted': color(c.muted_text, '#8C857C'),
    '--color-dark': color(c.dark_sections, '#2E2A26'),
    '--color-night': color(c.footer, '#1E1B18'),
    '--font-sans': stack(bodyFont),
    '--font-heading': stack(headingFont),
    '--scale-body': String(scale(sizes.body_scale)),
    '--scale-heading': String(scale(sizes.heading_scale)),
  };

  const families = Array.from(new Set([bodyFont, headingFont]))
    .map((name) => 'family=' + name.replace(/ /g, '+') + ':wght@' + FONTS[name].weights.join(';'));

  return {
    css: ':root{' + Object.keys(vars).map((k) => k + ':' + vars[k]).join(';') + '}',
    font_url: 'https://fonts.googleapis.com/css2?' + families.join('&') + '&display=swap',
    background: vars['--color-cream'],
  };
}

/* ── Content → page data ─────────────────────────────────────────────────── */

const ICONS = {
  // Process steps (white, 28px)
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>',
  chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/>',
  strategy: '<path d="M2 20h20"/><path d="M7 20V10"/><path d="M12 20V4"/><path d="M17 20V14"/><path d="M2 10l5-5 5 7 5-6 5 4"/>',
  design: '<circle cx="13.5" cy="6.5" r="3.5"/><path d="M10 10L3 17l1 3 3-1 7-7"/><path d="M15 5l4 4"/>',
  launch: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/>',
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
};
const icon = (name) => ICONS[name] || ICONS.star;

// Avatar gradients for testimonials, used in turn
const AVATAR_GRADIENTS = [
  ['#8B31C7', '#A040E0'], ['#2E4057', '#4A6FA5'], ['#1A4731', '#2D7A52'],
  ['#7B4F12', '#A0671A'], ['#1D3461', '#2952A3'], ['#4A1942', '#7B2D73'],
];

function initials(name) {
  return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
}

function stat(s) {
  const n = parseFloat(s.number);
  return Object.assign({}, s, { count_to: isNaN(n) ? '' : String(n), display: s.number + (s.suffix || '') });
}

// Split the hero headline lines into animated segments ("*Business* in" → 2 segments)
function heroLines(lines) {
  let delay = 0.25;
  return (lines || []).map((line) => {
    const segments = [];
    String(line).split(/(\*[^*]+\*)/).forEach((part) => {
      const text = part.replace(/^\*|\*$/g, '').trim();
      if (!text) return;
      segments.push({ text, delay: round(delay), char_class: part.startsWith('*') ? 'text-brand' : 'text-ink' });
      delay += 0.04 + text.length * 0.015;
    });
    return { segments };
  });
}

// "Our *Services*" for the per-letter reveal title
function revealSegments(title) {
  let delay = 0;
  return String(title).split(/(\*[^*]+\*)/).map((part) => {
    const text = part.replace(/^\*|\*$/g, '').trim();
    if (!text) return null;
    const seg = { text, delay: round(delay), highlighted: part.startsWith('*') };
    delay += 0.1;
    return seg;
  }).filter(Boolean);
}

function jsonLd(settings, home) {
  const s = settings;
  const url = s.site_url.replace(/\/$/, '');
  const logo = absUrl(url, s.logo);
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['LocalBusiness', 'ProfessionalService'],
        '@id': url + '/#business',
        name: s.site_name,
        description: s.seo.description,
        url,
        telephone: s.contact.phone,
        email: s.contact.email,
        foundingDate: s.business.founding_year,
        priceRange: s.business.price_range,
        currenciesAccepted: s.business.currency,
        paymentAccepted: s.business.payment_accepted,
        areaServed: s.business.areas_served,
        logo: { '@type': 'ImageObject', url: logo },
        image: logo,
        address: { '@type': 'PostalAddress', addressCountry: s.business.country_code },
        openingHoursSpecification: {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: s.business.opening_days,
          opens: s.business.opens,
          closes: s.business.closes,
        },
        aggregateRating: {
          '@type': 'AggregateRating', ratingValue: s.business.rating_value, reviewCount: s.business.review_count, bestRating: '5', worstRating: '1',
        },
        hasOfferCatalog: {
          '@type': 'OfferCatalog',
          name: 'Creative & Digital Services',
          itemListElement: home.services.items.map((i) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: i.title, description: i.description } })),
        },
        sameAs: [s.social.instagram, s.social.facebook, s.social.linkedin].filter(Boolean),
      },
      {
        '@type': 'WebSite', '@id': url + '/#website', url, name: s.site_name, inLanguage: 'en-GB',
        publisher: { '@id': url + '/#business' },
      },
      {
        '@type': 'WebPage', '@id': url + '/#webpage', url, name: s.seo.title,
        isPartOf: { '@id': url + '/#website' }, about: { '@id': url + '/#business' }, description: s.seo.description,
      },
      {
        '@type': 'FAQPage',
        mainEntity: home.faq.items.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })),
      },
    ],
  }, null, 2).replace(/</g, '\\u003c');
}

function buildData() {
  const settings = readJSON('content/settings.json');
  const HOME_SECTIONS = ['hero', 'clients', 'services', 'portfolio', 'about', 'process', 'testimonials', 'blog', 'faq', 'contact', 'cta'];
  const home = {};
  HOME_SECTIONS.forEach((key) => { home[key] = readJSON('content/home/' + key + '.json'); });
  const blog = readJSON('content/blog.json');
  const legal = {
    privacy: readJSON('content/legal/privacy-policy.json'),
    terms: readJSON('content/legal/terms-of-service.json'),
  };
  const s = settings;
  // The main-site build (GitHub Action) sets SITE_URL and API_BASE so canonical links point at the
  // main domain and the contact form calls the Vercel function. Locally and on Vercel both are unset.
  if (process.env.SITE_URL) s.site_url = process.env.SITE_URL;
  const posts = loadPosts(s.site_url);

  // Home page blog cards: the 3 newest posts, topped up with the sample cards if there are fewer
  const CATEGORY_COLORS = { 'SEO & AIEO': 'text-emerald-600', 'Social Media': 'text-blue-600' };
  const SAMPLE_CARDS = [
    { title: 'How Great Branding Drives 3× Business Growth', excerpt: 'A strong brand identity is not just aesthetics - it is the foundation of trust, recall, and revenue. Discover how strategic branding transforms businesses.', cover: 'assets/img/branmd-growth.png', category: 'Branding', date_short: '10 Jun 2026' },
    { title: 'SEO in 2026: Why AI Engines Are Changing Everything', excerpt: 'Traditional SEO is no longer enough. With AI search tools like ChatGPT and Gemini reshaping discovery, your brand needs AIEO and GEO strategies to stay visible.', cover: 'assets/img/seo-aieo.png', category: 'SEO & AIEO', date_short: '28 May 2026' },
    { title: 'Why Your Brand Needs More Than Just a Logo', excerpt: 'Most brands post consistently but still see no growth. The issue is not frequency - it is strategy. Here are the top mistakes and how Criador helps fix them.', cover: 'assets/img/logo-brand.png', category: 'Social Media', date_short: '15 May 2026' },
  ];
  const usedTitles = new Set(posts.map((p) => p.title.toLowerCase()));
  const homeCards = posts.slice(0, 3)
    .concat(SAMPLE_CARDS.filter((c) => !usedTitles.has(c.title.toLowerCase())).slice(0, Math.max(0, 3 - posts.length)))
    .map((c, i) => Object.assign({}, c, {
      delay: round(i * 0.1),
      category_class: CATEGORY_COLORS[c.category] || 'text-brand',
    }));

  const site = {
    name: s.site_name,
    url: s.site_url.replace(/\/$/, ''),
    api_base: (process.env.API_BASE || '').replace(/\/$/, ''),
    logo: img(s.logo),
    share_image: absUrl(s.site_url, s.seo.share_image || s.logo),
    phone: s.contact.phone,
    phone_display: s.contact.phone_display,
    whatsapp_url: 'https://wa.me/' + String(s.contact.whatsapp_number).replace(/\D/g, ''),
    whatsapp_chat_url: 'https://wa.me/' + String(s.contact.whatsapp_number).replace(/\D/g, '') + '?text=' + encodeURIComponent(s.contact.whatsapp_message || ''),
    email: s.contact.email,
    location: s.contact.location,
    map_link: s.contact.map_link,
    social: s.social,
    nav: s.navigation,
    preloader_first: (s.preloader_words || [])[0] || '',
    preloader_words_json: JSON.stringify(s.preloader_words || []),
    footer: Object.assign({}, s.footer, {
      title_html: highlight(s.footer.title),
      service_links: s.footer.service_links || [],
    }),
    social_links: [
      { label: 'Instagram', href: s.social.instagram || '#', icon: '<rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>' },
      { label: 'Facebook', href: s.social.facebook || '#', icon: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>' },
      { label: 'LinkedIn', href: s.social.linkedin || '#', icon: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>' },
      { label: 'Email', href: 'mailto:' + s.contact.email, icon: '<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>' },
    ].map((l) => Object.assign(l, { external: /^https?:/.test(l.href) })),
  };

  const h = home;
  const page = {
    hero: Object.assign({}, h.hero, {
      lines: heroLines(h.hero.headline),
      stats: h.hero.stats.map((st, i) => Object.assign(stat(st), { delay: round(1.2 + i * 0.1) })),
      slides: h.hero.slides.map((sl) => Object.assign({}, sl, { image: img(sl.image) })),
      first_slide: h.hero.slides[0] ? Object.assign({}, h.hero.slides[0]) : { title: '', category: '' },
    }),
    clients: Object.assign({}, h.clients, {
      title_html: highlight(h.clients.title),
      logos: h.clients.logos.map((l) => ({ name: l.name, image: img(l.image) })),
    }),
    services: Object.assign({}, h.services, {
      title_segments: revealSegments(h.services.title),
      items: h.services.items.map((it, i) => Object.assign({}, it, { image: img(it.image), delay: round(i * 0.08) })),
    }),
    portfolio: Object.assign({}, h.portfolio, {
      title_html: highlight(h.portfolio.title),
      categories: Array.from(new Set(h.portfolio.items.map((w) => w.category).filter(Boolean))),
      items: h.portfolio.items.map((w, i) => Object.assign({}, w, {
        image: img(w.image), color: w.color || '#8B31C7', delay: round(i * 0.1), accent_delay: round(i * 0.1 + 0.3),
      })),
    }),
    about: Object.assign({}, h.about, {
      title_html: highlight(h.about.title),
      values: h.about.values.map((v, i) => Object.assign({}, v, { icon_svg: icon(v.icon), delay: round(i * 0.1) })),
      stats: h.about.stats.map((st, i) => Object.assign(stat(st), { delay: round(i * 0.1) })),
    }),
    process: Object.assign({}, h.process, {
      title_html: highlight(h.process.title),
      turnaround_html: highlight(h.process.turnaround_text),
      steps: h.process.steps.map((st, i, all) => Object.assign({}, st, {
        num: String(i + 1).padStart(2, '0'), icon_svg: icon(st.icon), color: st.color || '#8B31C7',
        delay: round(i * 0.1), has_arrow: i < all.length - 1,
      })),
    }),
    testimonials: Object.assign({}, h.testimonials, {
      title_html: highlight(h.testimonials.title),
      items: h.testimonials.items.map((t, i) => {
        const g = AVATAR_GRADIENTS[i % AVATAR_GRADIENTS.length];
        return Object.assign({}, t, {
          initials: initials(t.name),
          gradient: 'linear-gradient(to bottom right, ' + g[0] + ', ' + g[1] + ')',
          delay: round(i * 0.07),
        });
      }),
    }),
    blog: Object.assign({}, h.blog, { title_html: highlight(h.blog.title), cards: homeCards }),
    faq: Object.assign({}, h.faq, {
      title_html: highlight(h.faq.title),
      items: h.faq.items.map((f, i) => Object.assign({}, f, { num: String(i + 1).padStart(2, '0'), delay: round(i * 0.07) })),
    }),
    contact: Object.assign({}, h.contact, { title_html: highlight(h.contact.title), intro_html: emphasis(h.contact.intro) }),
    cta: Object.assign({}, h.cta, { title_html: highlight(h.cta.title), stats: h.cta.stats.map(stat) }),
  };
  page.testimonials.first = page.testimonials.items[0] || { quote: '', name: '', role: '', initials: '', gradient: '' };

  return {
    site,
    home: page,
    blog: Object.assign({}, blog, {
      title_html: highlight(blog.title),
      cta_title_html: highlight(blog.cta_title),
      posts: posts,
      featured: posts[0] || null,
      rest: posts.slice(1),
    }),
    legal: {
      privacy: Object.assign({}, legal.privacy, { body_html: markdown(legal.privacy.body) }),
      terms: Object.assign({}, legal.terms, { body_html: markdown(legal.terms.body) }),
    },
    json_ld: jsonLd(settings, home),
    theme: buildTheme(fs.existsSync(path.join(ROOT, 'content/theme.json')) ? readJSON('content/theme.json') : {}),
    seo: settings.seo,
  };
}

/* ── Build ───────────────────────────────────────────────────────────────── */

function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from, { withFileTypes: true }).forEach((entry) => {
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  });
}

function build() {
  const started = Date.now();
  const data = buildData();

  // Empty dist/ (rather than deleting it, so a preview server running inside it keeps working)
  fs.mkdirSync(DIST, { recursive: true });
  fs.readdirSync(DIST).forEach((name) => fs.rmSync(path.join(DIST, name), { recursive: true, force: true }));

  const pagesDir = path.join(ROOT, 'src/pages');
  const pages = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.html'));
  pages.forEach((file) => {
    // Links to home-page sections are "#about" on the home page and "index.html#about" elsewhere
    const page = { file, is_home: file === 'index.html', prefix: file === 'index.html' ? '' : 'index.html' };
    const html = renderString(fs.readFileSync(path.join(pagesDir, file), 'utf8'), [data, { page }]);
    fs.writeFileSync(path.join(DIST, file), html);
  });

  // One page per blog post: dist/blogs/<slug>.html  (served as /blogs/<slug>)
  const postTemplate = fs.readFileSync(path.join(ROOT, 'src/templates/post.html'), 'utf8');
  fs.mkdirSync(path.join(DIST, 'blogs'), { recursive: true });
  data.blog.posts.forEach((post) => {
    const page = { file: 'blogs/' + post.slug + '.html', is_home: false, prefix: 'index.html' };
    const articleLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.excerpt,
      image: post.cover_abs,
      datePublished: post.date_iso,
      author: { '@type': 'Organization', name: data.site.name },
      publisher: { '@type': 'Organization', name: data.site.name, logo: { '@type': 'ImageObject', url: absUrl(data.site.url, data.site.logo) } },
      mainEntityOfPage: post.full_url,
    }, null, 2).replace(/</g, '\\u003c');
    const html = renderString(postTemplate, [data, { page, post, article_json_ld: articleLd }]);
    fs.writeFileSync(path.join(DIST, 'blogs', post.slug + '.html'), html);
  });

  copyDir(path.join(ROOT, 'assets'), path.join(DIST, 'assets'));
  copyDir(path.join(ROOT, 'admin'), path.join(DIST, 'admin'));
  fs.rmSync(path.join(DIST, 'assets/css/tailwind.input.css'), { force: true });

  console.log('Built ' + pages.length + ' pages and ' + data.blog.posts.length + ' blog posts into dist/ in ' + (Date.now() - started) + 'ms');
}

module.exports = { build, renderString, markdown, highlight };

if (require.main === module) {
  try {
    build();
  } catch (err) {
    console.error('Build failed: ' + err.message);
    process.exit(1);
  }
}
