// 部署前的網站檢查：以瀏覽器開啟 public/ 內的每個頁面，確認功能正常。
// 執行方式：npm run check
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const POSTS = path.join(ROOT, 'source', '_posts');

// 只放行主題所需的 CDN，避免把測試流量送到 Google Analytics、留言服務等外部網站
const ALLOWED_HOSTS = ['localhost', 'cdnjs.cloudflare.com'];

// 刻意下架或更換網址的文章，填入舊網址即可略過檢查，例如 '/2024/03/12/文章標題/'
const REMOVED_POSTS = [];

const listFiles = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const file = path.join(dir, entry.name);
  return entry.isDirectory() ? listFiles(file) : [file];
});

const pages = listFiles(PUBLIC)
  .filter(file => file.endsWith('.html'))
  // Search Console 等驗證檔不是網頁
  .filter(file => /<html/i.test(fs.readFileSync(file, 'utf8')))
  .map(file => '/' + path.relative(PUBLIC, file).split(path.sep).join('/').replace(/(^|\/)index\.html$/, '$1'))
  .sort();

// 從 Markdown 原始檔計算每篇文章應有的圖表數，這樣連「沒被辨識成圖表」的情況也抓得到
const mermaidPosts = fs.readdirSync(POSTS)
  .filter(name => name.endsWith('.md'))
  .map(name => ({
    slug: name.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, ''),
    count: (fs.readFileSync(path.join(POSTS, name), 'utf8').match(/^\s*(`{3,}|~{3,})\s*mermaid\b|^\s*\{%\s*mermaid\b/gm) || []).length
  }))
  .filter(post => post.count > 0);

const existsInPublic = pathname => {
  const file = path.join(PUBLIC, decodeURIComponent(pathname));
  return fs.existsSync(file) && (fs.statSync(file).isFile() || fs.existsSync(path.join(file, 'index.html')));
};

const open = async (page, url) => {
  await page.route(
    target => !ALLOWED_HOSTS.includes(target.hostname),
    route => route.abort()
  );
  const response = await page.goto(encodeURI(url), { waitUntil: 'load' });
  expect(response.status(), `${url} 的 HTTP 狀態碼`).toBe(200);
};

test('網站有產生頁面', () => {
  expect(pages).toContain('/');
  expect(pages.length).toBeGreaterThan(10);
});

test('已上線的文章網址沒有消失', () => {
  let published;
  try {
    published = execFileSync('git', ['ls-tree', '-r', '-z', '--name-only', 'origin/gh-pages'],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    // CI 必須比對；本機若沒有 gh-pages 的紀錄（需先 git fetch）則略過
    if (process.env.CI) throw error;
    test.skip(true, '找不到 origin/gh-pages');
  }
  const posts = published.split('\0')
    .filter(file => /^\d{4}\/\d{2}\/\d{2}\/[^/]+\/index\.html$/.test(file))
    .map(file => '/' + file.replace(/index\.html$/, ''));
  expect(posts.length, '線上應有文章').toBeGreaterThan(0);
  const missing = posts.filter(url => !pages.includes(url) && !REMOVED_POSTS.includes(url));
  expect(missing, '這些網址已上線，但這次建置後會變成 404').toEqual([]);
});

test.describe('每個頁面', () => {
  for (const url of pages) {
    test(url, async ({ page }) => {
      const errors = [];
      page.on('pageerror', error => errors.push(`JavaScript 錯誤：${error.message}`));
      page.on('response', response => {
        if (response.status() >= 400) errors.push(`載入失敗（${response.status()}）：${decodeURI(response.url())}`);
      });
      page.on('requestfailed', request => {
        if (ALLOWED_HOSTS.includes(new URL(request.url()).hostname)) {
          errors.push(`載入失敗：${decodeURI(request.url())}`);
        }
      });
      await open(page, url);

      const found = await page.evaluate(async () => {
        const isLocal = value => new URL(value, location.href).origin === location.origin;

        // 圖片為延遲載入，先改成立即載入再確認
        const images = [...document.images].filter(img => img.src && isLocal(img.src));
        const brokenImages = (await Promise.all(images.map(async img => {
          img.loading = 'eager';
          try {
            await img.decode();
            return null;
          } catch {
            return decodeURI(img.src);
          }
        }))).filter(Boolean);

        const links = [...new Set([...document.querySelectorAll('a[href]')]
          .map(a => a.href)
          .filter(href => /^https?:/.test(href)))];

        // 內文若殘留 ** 或 {% %}，表示 Markdown 或 Hexo 標籤沒有轉換
        const leftovers = [...document.querySelectorAll('.post-body')].flatMap(body => {
          const copy = body.cloneNode(true);
          copy.querySelectorAll('pre, code, script, style, svg, .mermaid, .code-container').forEach(el => el.remove());
          return copy.textContent.match(/.{0,20}(\*\*|\{%).{0,20}/g) || [];
        });

        return { brokenImages, links, leftovers };
      });

      // 文章內的絕對網址若指向本站，也一併檢查
      const brokenLinks = found.links
        .map(href => new URL(href))
        .filter(({ hostname }) => hostname === 'localhost' || hostname === 'kun-neng.github.io')
        .filter(({ hostname, port }) => hostname !== 'localhost' || port === new URL(page.url()).port)
        .filter(({ pathname }) => !existsInPublic(pathname))
        .map(({ pathname }) => decodeURI(pathname));

      expect.soft(found.brokenImages, '無法顯示的圖片').toEqual([]);
      expect.soft(brokenLinks, '失效的站內連結').toEqual([]);
      expect.soft(found.leftovers, '內文殘留未轉換的語法').toEqual([]);
      expect.soft(errors, '頁面錯誤').toEqual([]);
    });
  }
});

test.describe('Mermaid 圖表', () => {
  for (const { slug, count } of mermaidPosts) {
    test(slug, async ({ page }) => {
      const url = pages.find(item => item.endsWith(`/${slug}/`));
      expect(url, `找不到文章頁面：${slug}`).toBeTruthy();
      await open(page, url);
      const diagrams = page.locator('.post-body svg[id^="mermaid"]');
      await expect(diagrams, '畫出的圖表數量應與 Markdown 相同').toHaveCount(count, { timeout: 15000 });
      for (const diagram of await diagrams.all()) {
        await expect(diagram).toBeVisible();
        await expect(diagram, '圖表語法錯誤').not.toHaveAttribute('aria-roledescription', 'error');
      }
    });
  }
});

test.describe('主題功能', () => {
  const findPost = selector => pages.find(url => /^\/\d{4}\//.test(url)
    && fs.readFileSync(path.join(PUBLIC, url, 'index.html'), 'utf8').includes(selector));

  test('搜尋', async ({ page }) => {
    await open(page, '/');
    await page.locator('.popup-trigger').filter({ visible: true }).first().click();
    const input = page.locator('.search-input');
    await expect(input).toBeVisible();
    await input.fill('Angular');
    await expect(page.locator('.search-result-list li').first()).toBeVisible();
  });

  test('文章側邊欄目錄', async ({ page }) => {
    await open(page, findPost('class="nav-link"'));
    await expect(page.locator('.sidebar .post-toc .nav-link').first()).toBeVisible();
  });

  test('程式碼語法標示', async ({ page }) => {
    await open(page, findPost('class="token keyword"'));
    const keyword = page.locator('pre[class*="language-"] .token.keyword').first();
    await expect(keyword).toBeVisible();
    const [tokenColor, textColor] = await keyword.evaluate(el =>
      [el, el.closest('pre')].map(node => getComputedStyle(node).color));
    expect(tokenColor, '關鍵字應有不同於一般文字的顏色').not.toBe(textColor);
  });
});
