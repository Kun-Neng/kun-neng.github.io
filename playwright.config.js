const { defineConfig } = require('@playwright/test');

const PORT = 4173;

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Mermaid 等套件由 CDN 載入，重試可避免網路不穩造成誤報
  retries: 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // 使用系統已安裝的 Chrome（GitHub Actions 的 ubuntu-latest 也有），不必另外下載瀏覽器
    channel: 'chrome',
    actionTimeout: 10000,
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure'
  },
  webServer: {
    // -s：只提供 public/ 內已建置的檔案，檢查的就是實際要部署的內容
    command: `npx hexo server -s -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false
  }
});
