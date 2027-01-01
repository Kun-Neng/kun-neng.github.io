---
name: publish-post
description: "將完成的部落格文章發佈上線——把草稿轉為正式文章、確認 Front Matter 與建置結果、提交並推送。當使用者要求「發佈文章」「轉成正式文章」或將文章 commit 並推上去時使用。"
---

# 發佈文章

## 目的
把已完成的文章發佈到 https://kun-neng.github.io 。推送到 `main` 後，GitHub Actions（`.github/workflows/pages.yml`）會自動建置與部署。

## 前置要求
- 位於專案根目錄 (`kun-neng.github.io/`)
- 文章內容已完成；尚未檢查過時，先用 [audit-post](../audit-post/SKILL.md)

## 執行步驟

### 步驟 1：確認文章位置
文章若在 `source/_drafts/`，執行下列指令移至 `source/_posts/`，資源資料夾會一併移動：
```bash
npx hexo publish "[草稿檔名，不含 .md]"
```
完成後確認文章與同名的資源資料夾都已移到 `source/_posts/`，檔名日期與 Front Matter 的 `date` 一致。

### 步驟 2：確認 Front Matter
```yaml
---
title: 文章標題
date: YYYY-MM-DD HH:mm:ss
tags: [標籤一, 標籤二]
categories: 分類
description: 一至兩句摘要，說明文章內容與讀者能得到什麼
---
```
- `tags` 3 至 5 個，`categories` 1 個，優先沿用既有文章的名稱。
- `date` 不可晚於目前時間，否則會顯示為未來的日期。

### 步驟 3：建置並預覽
```bash
npx hexo clean
npx hexo generate
npx hexo server
```
確認沒有建置錯誤，並在 http://localhost:4000 檢查標題、圖片與程式碼區塊。確認後停止自己啟動的 server。

### 步驟 4：提交
```bash
git status --short
git add "source/_posts/[檔名].md" "source/_posts/[檔名]/"
git diff --cached --stat
git commit -m "新增文章「[文章標題]」"
```
- 只加入這篇文章的檔案，不使用 `git add .`；工作目錄常有其他未提交的檔案。
- 沒有資源資料夾時，省略第二個路徑。
- `public/` 已列入 `.gitignore`，不需要提交。
- 更新既有文章時，訊息改為「更新文章「[文章標題]」：[修改重點]」。

### 步驟 5：推送並確認上線
推送會直接公開文章。使用者沒有明確要求推送時，先詢問再執行。
```bash
git push origin main
```
推送後確認 GitHub Actions 執行成功，並開啟 `https://kun-neng.github.io/[年]/[月]/[日]/[標題]/` 確認文章已上線。無法確認時，如實告知使用者。
