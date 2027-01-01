# Blog Writing Style Guide

## 目的
此 Instruction 定義部落格文章的寫作風格、格式規範與品質標準，確保所有文章保持一致的專業水準與可讀性。

---

## 目標受眾與定位

**主要讀者群：**
- Angular 開發者（從初級到進階）
- 關注 Web 開發最新技術的工程師
- 尋求實作指導與最佳實踐的開發者

**部落格定位：**
- 深入技術內容（不侷限於表面知識）
- 提供實作範例與完整程式碼
- 追蹤技術演進（新版本分析、API 變動）
- 平衡理論與實踐

---

## 語言與用語風格

### 中英混用規範

**使用情境：**

| 情境 | 範例 |
|------|------|
| **專業術語**（優先英文） | Angular、TypeScript、Signal、Component |
| **首次出現新術語** | 信號（Signal）或 Signal（信號） |
| **簡式代碼引用** | `@Component`、`computed()`、`OnInit` |
| **業界約定用語** | REST API、SSR、DOM、ARIA |
| **重點強調中文** | 核心概念、最佳實踐、破壞性變動 |

**範例寫法：**
```markdown
❌ 不推薦（因為少了空格，且包含簡體中文）
Angular框架提供了signal相关的API来优化状态管理。

✅ 推薦（中英混用）
Angular 提供了 Signal API 來優化狀態管理。

✅ 更清晰（首次出現時標註）
Angular 提供了信號（Signal）API 來優化狀態管理。
```

### 空格規範

英文字母、數字與中文標點（如「，」「。」「、」「；」「（」「）」等）相鄰時，中間要加空格；但中文標點與中文文字相鄰時不需要空格。判斷原則是「半形（英數）與全形（中文標點、中文字）交界處才需要空格」。

**範例寫法：**
```markdown
❌ 不推薦（英文字與標點之間沒有空格）
支援，Angular 22 才提供完整功能。
手動調用底層 API。
這是（Experimental）功能。
多了一種 API 層。Angular 目前提供兩條路徑。

✅ 推薦（英文字與標點之間有空格，但標點與中文字之間不需要）
支援， Angular 22 才提供完整功能。
手動調用底層 API 。
這是（ Experimental ）功能。
多了一種 API 層。 Angular 目前提供兩條路徑。
```

### 術語統一清單

**核心 Angular 術語（保持英文）：**
- Component → Component（元件）
- Directive → Directive（指令）
- Service → Service（服務）
- Signal → Signal（信號）
- Input/Output → Input/Output（輸入/輸出）
- Change Detection → Change Detection（變更檢測）
- Dependency Injection → Dependency Injection（依賴注入）
- Template → Template（範本）
- Binding → Binding（繫結）

**中文標準化術語：**
- 繫結 → 繫結（不用"綁定"）
- 接偶 → 關聯（對於 coupling）
- 狀態 → 狀態（不用"状態"簡體）
- 呈現 → 呈現（不用"展示"）
- 管道 → 管道（Pipe，不用"过滤器"）

---

## 文章結構規範

### 標準文章架構

```markdown
---
title: [文章標題]
date: [日期]
tags: [標籤]
categories: [分類]
---

## 簡介 / Introduction
[背景 + 問題陳述 + 文章目標]

## [核心小節標題]
[詳細內容 + 程式碼範例]

## [核心小節標題]
[詳細內容 + 程式碼範例]

## 最佳實踐 / Best Practices
[列舉重要建議 + 常見陷阱]

## 總結 / Conclusion
[重點回顧 + 後續資源]
```

### 元素規範

#### 標題層級

```markdown
# 文章標題（自動生成，不手動添加）

## 主要小節（使用 H2）
主要內容...

### 子小節（使用 H3）
子內容...

#### 更深層次（使用 H4，避免超過3層）
詳細說明...
```

**標題寫作建議：**
- 清晰概括小節內容
- 避免過於冗長（5-8 字為佳）
- 使用疑問或陳述式（"什麼是 Signal？" 或 "Signal 基礎")
- 避免使用數字序號（改用清晰小節名稱）

#### 段落長度

- **理想段落長度：** 2-4 句（60-120 字）
- **最大段落長度：** 6 句（避免超過 200 字）
- **最小段落長度：** 1 句（若單獨強調是可行的）

**範例：**
```markdown
✅ 推薦（2-3 句）
Signal 是 Angular 中的原始類型，代表可變的響應式值。
當 Signal 變動時，Angular 自動更新依賴於它的任何計算值或效果。
這提供了比傳統 RxJS 更輕量的狀態管理方式。

❌ 過長（一整段6句以上）
Signal 是...而且...此外...同時...因此...最後...
```

#### 列表格式

**無序列表：**
```markdown
- 主要優勢 1
- 主要優勢 2
- 主要優勢 3
```

**有序列表（步驟）：**
```markdown
1. 首先建立 Component
2. 然後新增 Signal
3. 最後在 Template 中使用
```

**巢狀列表：**
```markdown
- 大類別
  - 子類別 1
  - 子類別 2
- 大類別 2
```

**檢核清單：**
```markdown
- [ ] 任務 1
- [ ] 任務 2
- [ ] 任務 3
```

---

## 程式碼規範

### 程式碼區塊格式

```markdown
```typescript
// 清晰的段落標題或簡短說明
import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-example',
  standalone: true,
  template: `<p>Count: {{ count() }}</p>`
})
export class ExampleComponent {
  count = signal(0);
}
```

**說明：**
- 第 X 行：[此部分功能解釋]
- 常見錯誤：[避免的做法]
```
```

### 程式碼片段規範

**規則：**
- 每個程式碼區塊標註語言（`typescript`, `html`, `bash` 等）
- 檔名若為小片段可省略，若為完整檔案應標註
- 長程式碼（>30 行）應有分段說明
- 複雜邏輯必須有行內或行下註解
- 缺少的依賴或假設應在前面說明

**好例子：**
```markdown
## 完整範例：建立 Signal 計數器

首先，匯入必要的依賴：

```typescript
import { Component, signal } from '@angular/core';
```

然後，定義 Component 與 Signal：

```typescript
@Component({
  selector: 'app-counter',
  standalone: true,
  template: `
    <p>Count: {{ count() }}</p>
    <button (click)="increment()">增加</button>
  `
})
export class CounterComponent {
  count = signal(0);  // 宣告 Signal 初始值為 0

  increment() {
    this.count.update(c => c + 1);  // 使用 update() 增加值
  }
}
```

**說明：**
- 第 6 行：`count = signal(0)` 建立一個初始值為 0 的 Signal
- 第 10 行：`update()` 方法用於更新 Signal 值，回傳新值
```

### 互動式範例連結

若程式碼足夠簡單且獨立，提供 StackBlitz 連結：

```markdown
[在 StackBlitz 中查看此範例](https://stackblitz.com/edit/angular-signal-example)

或

在以下互動式編輯器中執行此範例：
<iframe src="https://stackblitz.com/edit/angular-signal-example?embed=1" 
  style="width:100%;height:500px;border:none;"></iframe>
```

### 常見程式碼模式

**完整 Component 不要每次都重複：**
```markdown
❌ 過度重複 - 每個例子都完整寫出 Component
@Component({...}) export class Example1Component {...}
@Component({...}) export class Example2Component {...}

✅ 簡化重複代碼
// 假設有基礎 Component，只展示變化的部分
// 在 Component 類中新增：
signal1 = signal([]);
signal2 = computed(() => ...);
```

---

## 排版與強調

### 強調方式

| 用途 | 語法 | 範例 |
|------|------|------|
| **粗體（重點）** | `**文字**` | **重要概念** |
| *斜體（補充）* | `*文字*` | *可選參數* |
| `程式碼` | 反引號 | `signal(0)` |
| ~~刪除~~ | `~~文字~~` | ~~舊 API~~ |

**使用時機：**
- 第一次出現核心概念時使用粗體
- 補充說明或次要資訊使用斜體
- 程式碼引用一律使用反引號
- 避免過度強調（全文應有視覺層次）

### 引用塊 (Blockquotes)

```markdown
> 這是一個引用塊，適合用於：
> - 重要警告
> - 定義性說明
> - 來自官方文件的引用
```

**用途：**
- **警告塊** - 常見陷阱或危險操作
- **提示塊** - 附加技巧或最佳實踐
- **定義塊** - 術語或概念解釋
- **引用塊** - 外部資源或官方說法

**範例：**
```markdown
> **警告：** 避免在 Signal 上使用 `mutate()`，改用 `update()` 或 `set()`。

> **提示：** 使用 `computed()` 而非 `effect()` 來衍生狀態。

> **定義：** Signal 是一個容器，用於追蹤值的變動。
```

---

## 表格規範

**標準表格：**
```markdown
| 欄位 1 | 欄位 2 | 欄位 3 |
|--------|--------|--------|
| 資料 | 資料 | 資料 |
| 資料 | 資料 | 資料 |
```

**使用建議：**
- 對比資料（舊 vs 新、優勢 vs 劣勢）
- 功能比較
- 版本相容性矩陣
- 检核清單

**複雜表格簡化：**
```markdown
❌ 避免 - 欄位太多
| API | 參數 1 | 參數 2 | 回傳值 1 | 回傳值 2 | 說明 1 | 說明 2 |

✅ 推薦 - 拆成多個簡表或用列表
## API：signal()
**參數：** initialValue
**回傳值：** Signal<T>
**說明：** 建立新的 Signal...
```

---

## 🔗 連結與引用規範

### 內部連結

**格式：**
```markdown
[相關文章標題](./path-to-article.html)
或
[相關文章標題](/categories/angular/某篇文章/)
```

**使用建議：**
- 連結至相關的既有文章
- 使用相關錨文本（不要只寫 "點擊此處")
- 在文章末尾總結相關資源
- 內部跨引用形成知識網絡

**範例：**
```markdown
✅ 要更深入了解 Signal，請參閱 [Signal 完全指南](./angular-signals-guide.html)。

❌ 避免
詳細資訊 [點擊此處](./article.html)。
```

### 外部連結

**格式：**
```markdown
[Angular 官方文件](https://angular.dev)
[GitHub PR #123](https://github.com/angular/angular/pull/123)
```

**使用建議：**
- Angular 官方文件優先連結
- GitHub issue/PR 用於追蹤變動
- NPM 套件連至 npmjs.com
- 避免連結到個人部落格（除非高度相關）
- 涉及「規格現況」「支援情況」「限制」等具時效性或可能引發質疑的論述，盡量附上參考來源與連結（如官方規格文件、瀏覽器 release note、GitHub repo），避免讀者無從查證

### 斜槓連結

若無現成連結，使用純文字參考：
```markdown
更多資訊見：Angular 官方文件 https://angular.dev/guide/signals
或 GitHub Angular Releases: https://github.com/angular/angular/releases
```

---

## 品質檢查清單

在提交文章前，自我檢查：

### 內容品質
- [ ] 做了背景說明，新手能理解
- [ ] 解決了明確的問題或教導了新概念
- [ ] 提供了至少 2 個實作範例
- [ ] 列舉了常見陷阱與最佳實踐
- [ ] 結論提供了後續學習資源

### 寫作風格
- [ ] 段落長度適中（避免超過 200 字）
- [ ] 句子簡潔清晰（避免過長複句）
- [ ] 中英混用符合規範
- [ ] 無重複敘述或冗詞
- [ ] 語氣親切但專業

### 格式規範
- [ ] 標題層級合理（H2 為主小節）
- [ ] 程式碼區塊都有語言標籤
- [ ] 複雜程式碼有行內註解
- [ ] 表格用於對比資料
- [ ] 列表用於並列項目

### 技術準確性
- [ ] 程式碼片段無語法錯誤
- [ ] API 引用符合當前版本
- [ ] 無過時資訊（或標註版本）
- [ ] 複雜概念有官方文件連結
- [ ] npm 套件版本正確
- [ ] 規格現況、支援情況、限制等論述附有參考來源與連結

### SEO 與發現性
- [ ] 標題包含目標搜尋關鍵字
- [ ] 首段簡潔介紹文章核心
- [ ] 標籤 3-5 個，相關且有用
- [ ] 內部連結 3-5 個至相關文章
- [ ] 結論提供延伸閱讀

---

## 常見寫作模式

### 說明新概念

```markdown
## [概念名稱]

### 定義
[用簡單句子定義，避免過度技術術語]

### 為什麼重要
[解釋此概念解決什麼問題]

### 基本用法
```typescript
// 簡單範例
```

### 進階用法
[複雜範例 + 解釋]

### 常見誤用
[列舉使用者容易犯的錯誤]
```

### 對比新舊 API

```markdown
## [舊 API] vs [新 API]

| 面向 | 舊 API | 新 API |
|------|--------|--------|
| 語法 | `oldMethod()` | `newMethod()` |
| 優勢 | 熟悉 | 更快、更簡潔 |

### 遷移方式
[步驟說明 + 程式碼對比]
```

### 逐步教學

```markdown
## 步驟教學：[標題]

### 步驟 1：[做什麼]
[說明與程式碼]

### 步驟 2：[做什麼]
[說明與程式碼]

### 驗証成果
[如何確認成功]
```

---

## 應該避免的做法

| 避免項目 | 原因 | 替代方案 |
|---------|------|---------|
| 過度技術術語 | 降低可讀性 | 首次出現時解釋術語 |
| 單塊超長代碼 | 影響文章排版 | 拆成有說明的小片段 |
| 無來源的斷言 | 缺乏可信度 | 引用官方文件或 RFC |
| 簡體中文混用 | 降低一致性 | 統一使用繁體 |
| 使用 emoji | 顯得不專業、跨平台顯示不一致 | 一律使用純文字 |
| 未驗証程式碼 | 損傷信譽 | 自己運行測試 |
| 無更新日期 | 用戶不知版本 | 標註發佈與更新日期 |

---

## 完整範例文章

見 `source/_posts/` 目錄中的既有文章，特別是：
- `2025-09-20-Copilot-instructions-for-Angular.md` - 指示類
- `2025-08-31-Angular-Signals-Introduction.md` - 特色類
- `2025-01-06-Angular-新手村-4-服務.md` - 教學類

---

## 寫作風格總結

**核心原則：**
1. **清晰 > 聰慧** - 優先清晰傳達，不追求文採
2. **實踐 > 理論** - 提供可執行的程式碼與步驟
3. **循序 > 跳躍** - 從基礎逐步進階
4. **有據 > 臆測** - 引用官方文件與數據
5. **專業 > 隨意** - 保持技術部落格的專業水準

**寫作流程：**
1. 組織思路 → 建立大綱
2. 初稿成文 → 自由寫作
3. 內容審查 → 檢查邏輯與正確性
4. 風格修潤 → 應用此指南
5. 最後定稿 → 格式檢查

Happy writing!
