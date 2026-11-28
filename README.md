# Criador Creative Studio — website

A static HTML/CSS/JavaScript website whose content the client edits through an admin panel at **`/admin`**.

## How it works

```
content/*.json  ──┐
src/pages/*.html ─┼──  node build.js  ──►  dist/  (plain HTML, served by Vercel)
src/partials/    ─┘
```

- **Content and design** (colours, fonts, text sizes, blog posts, all text, images, services, portfolio, reviews, FAQ, contact details, menu, footer, SEO, legal pages) lives in JSON files in [`content/`](content/).
- **The client edits it at `/admin`** ([Decap CMS](https://decapcms.org), free and open source). Pressing **Publish** saves the change to GitHub, then Vercel rebuilds the site. The change is live in about a minute.
- **`build.js`** fills the HTML templates in `src/` with the content and writes the finished site to `dist/`. It has no dependencies and takes under a second.
- **Blog posts** are written in `/admin → Blog posts`. Each post gets its own page at `/blogs/<post-name>`, and the newest three appear on the home page.

## Folder structure

```
admin/                 The /admin editor: index.html + config.yml (which fields are editable)
content/               Editable content (JSON); changed through /admin
  posts/*.json         Blog posts (one file per post; the file name is the web address)
  theme.json           Design: colours, fonts, text sizes
  settings.json        Contact details, social links, menu, footer, SEO, business details
  home/*.json          One file per home-page section
  blog.json            Text on the blog pages
  legal/*.json         Privacy Policy and Terms of Service (Markdown)
src/pages/             Page templates
src/partials/          Shared pieces: head, nav, footer
src/templates/post.html  Template for each blog post page
assets/css/            styles.css (compiled) + tailwind.input.css (source)
assets/js/main.js      Animations and interactions
assets/img/            Images; uploads from /admin go to assets/img/uploads/
api/                   Vercel functions: contact form email + /admin GitHub login
build.js               The build script
```

## One-time setup (developer)

1. **Vercel project.** `vercel.json` already sets the build (`node build.js`, output `dist`). Make sure the project's Framework Preset isn't left on Next.js.
2. **GitHub OAuth App** (for the `/admin` login). On GitHub go to *Settings → Developer settings → OAuth Apps → New OAuth App* and enter:
   - Homepage URL: `https://criador-studio.vercel.app`
   - Authorization callback URL: `https://criador-studio.vercel.app/api/callback`
3. **Vercel environment variables:**
   - `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, from the OAuth App
   - `RESEND_API_KEY`, for the contact form
4. **Give the client access.** The client needs a free GitHub account added as a collaborator on the repository (*repo Settings → Collaborators*, with Write access).
5. **Custom domain:** if the site moves to another domain, update `base_url`, `site_url` and `display_url` in [`admin/config.yml`](admin/config.yml), and the URLs in the GitHub OAuth App. Open `/admin` on that same domain.

## Client guide

1. Go to **`https://<your-site>/admin`** and click **Login with GitHub**.
2. Choose **Blog posts**, **Home page**, **Other pages** or **Site settings**. Under Blog posts, click **New Blog post** to write one; switch on "Hide this post" to keep it as a draft.
3. Edit the text or images. Lists (services, projects, reviews, FAQ …) can be added to, removed, and reordered by dragging.
4. Click **Publish → Publish now**. The live site updates in about a minute.

**Changing the look:** *Site settings → Design* has the colours (with the original values in each hint), the fonts for body text and headings (20 free Google Fonts), and two size controls in % (100 = original).

Tips shown in the editor:
- Put `*stars*` around words in a title to show them in purple, for example `Our *Services*`.
- In multi-line titles, press Enter for a new line.

## Developer workflow

```sh
node build.js                       # build the site into dist/
npx serve dist                      # preview at http://localhost:3000
```

- **Edit content locally through the admin:** run `npx decap-server` in the repo root, then open `http://localhost:3000/admin/`. Changes are written straight to `content/`.
- **Colours in code:** use the theme names, not hex codes, so the Design settings keep working: `text-brand`, `bg-brand/10`, `bg-cream`, `text-ink`, `text-muted`, `bg-dark`, `bg-night`, `bg-sand`, `text-ink-soft`, `hover:bg-brand-dark`. They are defined in `assets/css/tailwind.input.css`, and `build.js` (`buildTheme`) writes the chosen values into each page. To offer another font, add it to `FONTS` in `build.js` and to the two font lists in `admin/config.yml`.
- **Changing layout or styles:** edit `src/` and `assets/`. If you add or change Tailwind classes, rebuild the stylesheet and commit it:

  ```sh
  npx @tailwindcss/cli@4 -i assets/css/tailwind.input.css -o assets/css/styles.css --minify
  ```

  Content edits in `/admin` never need this.
- **Adding a new editable field:** add it to the JSON in `content/`, use it in a template (`{{section.field}}`), and add it to `admin/config.yml`. The template syntax is documented at the top of `build.js`.

## Deployment

- **Vercel:** every push to `main`, including every Publish from `/admin`, triggers a rebuild.
- **GitHub Pages:** `.github/workflows/deploy.yml` builds and publishes `dist/`. The contact form and the `/admin` login need the Vercel functions, so they only work on Vercel.
