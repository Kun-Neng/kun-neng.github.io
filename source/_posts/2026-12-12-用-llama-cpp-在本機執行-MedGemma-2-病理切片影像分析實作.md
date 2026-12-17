---
title: 用 llama.cpp 在本機執行 MedGemma 2：病理切片影像分析實作
date: 2026-12-12 20:00:00
tags: [MedGemma, Gemma, llama.cpp, TypeScript, 數位病理]
categories: AI
description: MedGemma 2 是 Google 以 Gemma 4 為基礎的醫療開放模型。本文介紹它的兩個版本、新功能與病理評測結果，再以 llama-server 在本機載入 GGUF ，用 TypeScript 從全玻片影像切出 tile 、逐一分析並彙整成報告，病理影像全程不離開你的電腦。
---

病理切片數位化之後，一張全玻片影像（ Whole Slide Image ， WSI ）動輒數 GB ，而且屬於病人的醫療資料，多數醫院不會允許把它上傳到雲端 AI 服務。 Google 於 2026 年 12 月 3 日發布的 [MedGemma 2](https://research.google/blog/introducing-medgemma-2-our-most-capable-open-model-for-health-ai-developers/) 是以 Gemma 4 為基礎、針對醫療領域訓練的開放權重模型，訓練資料包含組織病理影像，最小的版本可以在一般電腦上執行。本文先介紹 MedGemma 2 與它在病理任務上的實際表現，再以 [`llama.cpp`](https://github.com/ggml-org/llama.cpp) 的 `llama-server` 在本機載入模型，實作一套「從 WSI 切出 tile 、逐一分析、彙整成報告」的流程。

> **注意：** MedGemma 2 不是臨床等級的工具。 Google 在[發布文章](https://research.google/blog/introducing-medgemma-2-our-most-capable-open-model-for-health-ai-developers/)中說明，它的輸出不應直接用於臨床診斷、病人處置或治療建議，結果都必須經過獨立驗證。本文的程式只適合研究、教學與工具開發，不能取代病理醫師判讀。

> 本文的模型規格與官方評測數據取自 2026 年 12 月的 [MedGemma 2 model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card)；指令與實測數據則於 Windows 11 、 RTX 3060 Ti 8 GB 、以 `winget` 安裝的 `llama.cpp` （ Vulkan 版， build 12199 ）上驗證。

## MedGemma 2 是什麼

MedGemma 屬於 Google 的 [Health AI Developer Foundations](http://goo.gle/hai-def) （ HAI-DEF ）系列，定位是給醫療 AI 開發者的基礎模型，而不是直接給醫師使用的產品。第一代 MedGemma 於 2025 年推出，建立在 Gemma 3 上； MedGemma 1.5 加入了 CT 、 MRI 與全玻片病理影像的支援。 [MedGemma 2](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card) 則改以 Gemma 4 為基礎，重點從「回答醫學問題」轉向「完成多步驟的臨床工作流程」。

{% asset_img 1_MedGemma_2_overview_capabilities.png MedGemma 2 的兩個版本與支援的能力 %}

上圖是 Google 整理的 MedGemma 2 能力總覽（圖片來源： [Introducing MedGemma 2](https://research.google/blog/introducing-medgemma-2-our-most-capable-open-model-for-health-ai-developers/)），分成四類：

- **2D 影像**：病理、皮膚科、眼科與放射科影像。
- **臨床音訊**：可以先用 Google 的醫療語音辨識模型 MedASR 轉成文字，或由 E4B 直接接收音訊。
- **文字**：非結構化的病歷文字、 FHIR 格式的病歷紀錄，以及臨床推理。
  > FHIR （ Fast Healthcare Interoperability Resources ）是 HL7 組織制定的醫療資料交換標準，把病人、檢驗結果、用藥等資料定義成統一格式的 JSON 資源，並透過 REST API 存取，是目前電子病歷系統對外交換資料的主流格式。
- **代理程式能力**：多步驟的工具呼叫、產生程式碼、依據參考資料回答（ grounding ），以及從文件中擷取內容。

### 兩個版本

MedGemma 2 有兩個版本，模型架構與 Gemma 4 相同，沒有額外修改：

| 項目 | MedGemma 2 E4B | MedGemma 2 26B MoE |
|------|----------------|--------------------|
| 架構 | Dense | Mixture-of-Experts （ 128 個專家，每個 token 啟用 8 個 ＋ 1 個共用專家） |
| 參數量 | 約 8B （含 per-layer embedding ），有效參數 4.5B | 25.2B ，每個 token 啟用 3.8B |
| 輸入 | 文字、影像、音訊 | 文字、影像 |
| Context | 驗證至 128K token | 驗證至 128K token |
| BF16 記憶體需求 | 約 18 GB | 約 58 GB |
| Hugging Face | [`google/medgemma-2-E4B-it`](https://huggingface.co/google/medgemma-2-E4B-it) | [`google/medgemma-2-26B-A4B-it`](https://huggingface.co/google/medgemma-2-26B-A4B-it) |

影像輸入可以是單張 2D 影像、依序排列的 CT / MRI 切面，或影片畫面。 E4B 另外有 Google 官方的 4 位元 [LiteRT-LM 版本](https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm)，約 4–5 GB 記憶體就能在手機上離線執行。

### 這一代的主要改變

- **原生工具呼叫**：模型會判斷自己缺少哪些資訊，產生 FHIR 或 SQL 查詢去讀取病歷，或寫 Python 程式計算臨床評分與公式（例如由年齡、體重與血液檢驗值估算腎功能），再交給隔離環境執行。 MedGemma 1.5 不支援原生工具呼叫。
- **依據參考資料回答**：可以把指引、文獻或院內規範放進 prompt ，模型會根據這些資料回答並標註引用的段落。
- **長篇病歷與文件理解**：可以處理長達 128K token 的電子病歷，也能把檢驗報告 PDF 轉成 JSON 。
- **影像編碼器改用 Gemma 4 原生版本**： MedGemma 1 與 1.5 使用以 MedSigLIP 為基礎的影像編碼器， MedGemma 2 則直接使用 Gemma 4 的影像編碼器，沒有另外做醫療影像的預訓練。醫療知識主要來自後訓練階段。

### 授權與使用限制

MedGemma 2 採用 [HAI-DEF 使用條款](https://developers.google.com/health-ai-developer-foundations/terms)，而不是 Gemma 4 的 Apache 2.0 。 Google 官方的 Hugging Face repo 需要先登入並同意條款才能下載，同時要遵守[禁止用途政策](https://developers.google.com/health-ai-developer-foundations/prohibited-use-policy)。用於商業產品之前，請先讀過完整條款。

## MedGemma 2 的病理能力

### 訓練資料

依 [model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card) 的說明， MedGemma 2 的後訓練資料包含四組去識別化的組織病理 WSI ，來自歐洲與美國的醫院、生物資料庫與受託研究機構，涵蓋大腸、攝護腺、淋巴結與肺臟，以 H&E 染色為主，部分包含免疫組織化學（ IHC ）染色。 H&E （蘇木精－伊紅染色）是病理切片最常用的染色，細胞核會染成藍紫色，細胞質與周圍的基質則染成粉紅色； IHC 則是用抗體標示特定的蛋白質，常用來確認腫瘤的種類。公開資料則列出了 [CAMELYON16 與 CAMELYON17](https://camelyon17.grand-challenge.org/) （淋巴結轉移偵測）。

### 評測結果

Model card 中唯一的病理評測是 PathMCQA ：從乳癌、子宮頸癌與攝護腺癌的病理影像出題，以 3 到 9 個選項的選擇題測試組織辨識、分級與亞型判斷。這是 Google 的內部資料集，細節見 [MedGemma 1.5 技術報告](https://arxiv.org/abs/2604.05081)。

| 模型 | PathMCQA 準確率 |
|------|-----------------|
| Gemma 4 E4B | 42.7 |
| **MedGemma 2 E4B** | **63.3** |
| MedGemma 1.5 4B | 70.0 |
| Gemma 4 26B | 49.6 |
| **MedGemma 2 26B MoE** | **68.0** |

這張表有三個重點：

- **比 Gemma 4 進步很多**：同樣大小的模型，醫療後訓練讓準確率提高約 20 個百分點。
- **病理不是這一代的強項**： MedGemma 2 E4B 比上一代的 MedGemma 1.5 4B 低 6.7 個百分點，連 26B MoE 也沒有追上。 Model card 的其他影像評測也有類似情況，皮膚科選擇題與 MIMIC-CXR 胸部 X 光分類同樣是 MedGemma 1.5 4B 較高。這一代的進步集中在文字推理、工具呼叫與病歷理解，例如 MedQA （美國醫師執照考試形式的選擇題）從 69.1 提高到 82.3 。
- **沒有 WSI 層級的評測**： Model card 明確表示全玻片病理影像的評測不在本次範圍內。換句話說，「整張切片判讀」的準確度官方並沒有提供數據。

### 適合拿來做什麼

由以上數據來看，在本機把 MedGemma 2 用在病理領域，比較合理的定位是：

- **研究用的初步篩選**：替大量 tile 加上標記，把可疑區域排在前面，供人工複核。
- **教學與標註輔助**：為切片影像產生組織學描述的初稿。
- **病理報告結構化**：這是 MedGemma 2 的文字與文件理解強項，例如從病理報告擷取癌症登記需要的欄位（見「延伸應用」）。

若需要的是影像 embedding 、相似影像檢索或訓練自己的分類器， model card 建議改用 [MedSigLIP](https://developers.google.com/health-ai-developer-foundations/medsiglip/model-card) ；病理領域也可以考慮 HAI-DEF 專為病理設計的 [Path Foundation](https://developers.google.com/health-ai-developer-foundations/path-foundation)。生成式模型的強項是產生文字描述，每張 tile 都要生成一段文字，處理大量影像的成本也比較高。

## 選擇 GGUF 檔案

`llama.cpp` 團隊在 Hugging Face 的 [ggml-org/medgemma-2](https://huggingface.co/collections/ggml-org/medgemma-2) 集合發布了兩個版本的 GGUF 。 E4B 的檔案如下：

| 檔案 | 大小 | 說明 |
|------|------|------|
| `medgemma-2-E4B-it-Q4_K_M.gguf` | 5.65 GB | 4 位元量化，注意力與 per-layer embedding 保留 Q8_0 |
| `medgemma-2-E4B-it-Q8_0.gguf` | 8 GB | 8 位元量化，與 BF16 的差異很小 |
| `medgemma-2-E4B-it-BF16.gguf` | 15.1 GB | 原始精度 |
| `mmproj-medgemma-2-E4B-it-Q8_0.gguf` | 560 MB | 影像與音訊投影層， 8 位元 |
| `mmproj-medgemma-2-E4B-it-BF16.gguf` | 992 MB | 影像與音訊投影層，原始精度 |

26B MoE 的 Q4_K_M 為 16.4 GB ，加上 mmproj 後超過 16 GB ，適合 24 GB 以上的顯示卡或記憶體足夠的 Mac 。 [Unsloth](https://unsloth.ai/docs/models/medgemma-2) 也提供另一套量化版本（例如 E4B 的 `UD-Q4_K_XL` 為 5.13 GB ），使用方式相同。

在 8 GB VRAM 的顯示卡上，建議使用 **E4B Q4_K_M** 。 mmproj 負責把影像轉成模型看得懂的 token ，病理影像的細節（核的形態、有絲分裂）都要經過它。官方沒有評估量化對病理影像的影響， model card 也提醒量化版本與社群版本的表現可能不同，所以本文以 BF16 版本為主；實測 Q8_0 版本在 49 張測試 tile 上的結果與 BF16 完全相同，還能省下約 0.4 GB VRAM （見「實測結果」）。

> **提示：** 表格為 Hugging Face 標示的十進位 GB ， Windows 檔案總管以 1024 進位顯示，看起來會小約 7% 。

## 啟動 llama-server

`llama.cpp` 的安裝方式請參考 {% post_link 用-llama-cpp-與-TypeScript-實作-Gemma-4-語音轉文字 '用 llama.cpp 與 TypeScript 實作 Gemma 4 語音轉文字' %} ，這裡直接從下載模型開始。 ggml-org 的 repo 不需要登入就能下載，為了能指定 mmproj 的版本，直接用 `curl` 把兩個檔案下載到 `models` 資料夾：

```bash
mkdir models
curl -L -o models/medgemma-2-E4B-it-Q4_K_M.gguf https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF/resolve/main/medgemma-2-E4B-it-Q4_K_M.gguf
curl -L -o models/mmproj-medgemma-2-E4B-it-BF16.gguf https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF/resolve/main/mmproj-medgemma-2-E4B-it-BF16.gguf
```

> Windows PowerShell 5.1 請改打 `curl.exe` ，原因見前一篇。

接著啟動伺服器：

```bash
llama-server -m models/medgemma-2-E4B-it-Q4_K_M.gguf --mmproj models/mmproj-medgemma-2-E4B-it-BF16.gguf -c 8192 -np 1 -b 2048 -ub 2048 --image-min-tokens 1120 --image-max-tokens 1120 --reasoning-budget 0 --port 8080
```

**說明：**
- `-m` 與 `--mmproj` 分別指定模型與投影層。少了 `--mmproj` ，模型就無法接收影像。
- `-c 8192` 設定 context 長度。預設值會沿用模型的 128K 上限，佔用大量記憶體；單張 tile 加上 prompt 約 1,200 token ，遠小於 8192 。
- `-np 1` 只開一個處理槽位，本文的程式逐張依序處理。
- `--image-min-tokens 1120 --image-max-tokens 1120` 把每張影像固定轉成 1,120 個 token 。 Model card 說明 MedGemma 2 的單張 2D 影像訓練與評測都使用這個預算。**只設定 `--image-max-tokens` 是不夠的**：它只是上限，實測 512×512 的 tile 仍只轉成約 115 個 token （整個請求 179 個 token ），一定要同時設定下限，才會放大到 1,120 個 token （整個請求 1,214 個 token ）。
- `-b 2048 -ub 2048` 加大批次大小。 `-ub` 的預設值是 512 ，小於單張影像的 1,120 個 token 。[Unsloth 的說明](https://unsloth.ai/docs/models/medgemma-2)也指出，批次太小會限制 `llama.cpp` 能處理的影像 token 數。
- `--reasoning-budget 0` 讓模型一開始思考就立刻結束。請求中已經用 `enable_thinking: false` 關閉思考模式，但實測 MedGemma 2 仍會**自行開始思考**，49 張 tile 中有 6 張的輸出因此用光了 `max_tokens` （詳見步驟 3 ）。加上這個參數後就不再發生。
- 不想手動下載時，也可以改用 `llama-server -hf ggml-org/medgemma-2-E4B-it-GGUF:Q4_K_M` ，模型與 mmproj 會一併自動下載，但無法指定 mmproj 的版本。

以這組設定，模型約 6 秒載入完成，載入並處理過影像後，整張顯示卡的 VRAM 用量為 6.9 GB （其中約 1.5 GB 是 Windows 桌面本身的用量）。

伺服器啟動後，用瀏覽器開啟 `http://localhost:8080` 就是 `llama-server` 內建的聊天介面，可以先上傳一張病理影像、輸入問題，確認模型能正確讀到影像，再開始寫程式。提問前要先調整兩個設定：

- 輸入框右下方的燈泡圖示（ Reasoning effort ）改為「 Off 」，關閉思考模式。
- 點左下角的「 + 」→「 Tools 」，取消勾選內建的「 Browser 」工具。網頁介面預設會在每個請求附上 `get_datetime` 與 `get_info` 兩個工具，實測只要請求中帶有工具， MedGemma 2 就會把「這題要不要使用工具」之類的推理過程直接寫進回答，即使關閉思考模式也一樣，測試 4 次都是如此。

{% asset_img 2_llama_server_webui.png llama-server 網頁介面：上傳病理影像並提問 %}

截圖中上傳的是 CAMELYON16 的一張腫瘤 tile （出處見「實測結果」）。使用者訊息下方的「 1,199 tokens 」是整個 prompt 的長度，其中 1,120 個是影像，代表 `--image-min-tokens` 已經生效。網頁介面沒有指定 `temperature` ，會使用預設的取樣參數，同一張影像重問可能得到不同的答案：實測同一張腫瘤 tile ，有一次的回答是「無法確定是否有轉移腫瘤」。

## 實作：分析病理切片

WSI 的解析度通常在數萬乘數萬像素以上，不可能整張送進模型。標準做法是先切成小塊（ tile ），每塊單獨分析，最後再彙整。整體流程如下：

```mermaid
flowchart TB
  A["全玻片影像<br/>金字塔 TIFF（.tif、.svs）"] -- "步驟 2：sharp<br/>約 20 倍、512×512、過濾背景" --> B["tile_x000000_y000000.png<br/>tile_x001024_y000000.png<br/>…"]
  B -- "步驟 3：逐張送給 llama-server<br/>回傳 JSON" --> C["每張 tile 的判讀結果"]
  C -- "步驟 4：統計並依可疑程度排序" --> D["report.json"]
```

> **測試資料：** [CAMELYON16](https://camelyon17.grand-challenge.org/Data/) 提供含病理醫師標註的淋巴結 WSI ，以 CC0 授權公開，很適合練習。但它出現在 MedGemma 2 的訓練資料中，用來評估準確度會高估模型的表現，評估時請改用模型沒看過的資料。
### 步驟 1：建立專案

```bash
mkdir medgemma-pathology
cd medgemma-pathology
npm init -y
npm pkg set type=module   # 啟用 ESM ，才能使用 top-level await
npm i openai sharp
npm i -D tsx @types/node  # 直接執行 TypeScript
```

**說明：**
- [`sharp`](https://sharp.pixelplumbing.com/) 是以 libvips 為核心的影像處理套件，能以串流方式讀取超大的 TIFF ，不必把整張 WSI 載入記憶體。安裝時會一併下載對應平台的預先編譯檔，在 Windows 上不必另外安裝 libvips 。
- `tsconfig.json` 與前一篇相同，記得保留 `"types": ["node"]` ，否則 VS Code 會在 `node:` 開頭的 import 上報錯。

### 步驟 2：從 WSI 切出 tile

多數 WSI 是「金字塔」結構的 TIFF ：同一個檔案裡存了好幾個解析度的層級，第 0 層解析度最高，越往後越小。 `sharp` 的 `page` 參數可以指定要讀取哪一層。以下腳本會依每像素的實際大小（ microns per pixel ， MPP ）挑選接近 20 倍物鏡的層級，切成 512×512 的 tile ，並略過玻片空白的背景：

```typescript
// tile-wsi.ts：從金字塔 TIFF 格式的 WSI 切出含組織的 tile
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const TILE = 512;       // 輸出的 tile 邊長（像素）
const TARGET_MPP = 0.5; // 每像素約 0.5 µm，相當於 20 倍物鏡
const MIN_TISSUE = 0.5; // 組織至少要占 tile 的一半

const [source, outDir, mppArg] = process.argv.slice(2);
if (!source || !outDir || !mppArg) {
  console.error('用法：npx tsx tile-wsi.ts <WSI 路徑> <輸出資料夾> <第 0 層的 MPP>');
  process.exit(1);
}

// #1 random access：只解碼需要的區塊，不從頭讀整個檔案
const open = (page: number) => sharp(source, {
  page,
  limitInputPixels: false,
  sequentialRead: false
});

// 讀取每一頁的尺寸
const { pages = 1 } = await open(0).metadata();
const levels = await Promise.all(
  Array.from({ length: pages }, async (_, page) => {
    const { width = 0, height = 0 } = await open(page).metadata();
    return { page, width, height };
  }),
);

// #2 只保留長寬比和第 0 層相近的頁面，排除玻片標籤與全景影像
const base = levels[0];
const pyramid = levels
  .filter((level) => Math.abs(level.width / level.height / (base.width / base.height) - 1) < 0.05)
  .map((level) => ({ ...level, downsample: base.width / level.width }));

// #3 挑選不超過目標倍率、且最接近的層級
const targetDownsample = TARGET_MPP / Number(mppArg);
const level = pyramid
  .filter((l) => l.downsample <= targetDownsample * 1.01)
  .sort((a, b) => b.downsample - a.downsample)[0] ?? pyramid[0];
const readSize = Math.round((TILE * targetDownsample) / level.downsample); // 在該層要讀取的像素數

// #4 HSV 的飽和度 S = (max - min) / max ：組織呈粉紅與紫色，玻片空白處接近白色
function tissueRatio(pixels: Buffer, channels: number): number {
  let tissue = 0;
  for (let i = 0; i < pixels.length; i += channels) {
    const max = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    const min = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (max > 0 && ((max - min) * 255) / max > 30) tissue++;
  }
  return tissue / (pixels.length / channels);
}

await mkdir(outDir, { recursive: true });
const pad = (n: number) => String(n).padStart(6, '0');
let count = 0;

for (let top = 0; top + readSize <= level.height; top += readSize) {
  for (let left = 0; left + readSize <= level.width; left += readSize) {
    const { data, info } = await open(level.page)
      .extract({ left, top, width: readSize, height: readSize })
      .removeAlpha()
      .resize(TILE, TILE) // 層級的倍率不剛好時，讀取較大範圍再縮小
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (tissueRatio(data, info.channels) < MIN_TISSUE) {
      continue;
    }

    // #5 檔名記錄第 0 層的座標
    const x = Math.round(left * level.downsample);
    const y = Math.round(top * level.downsample);
    await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .png()
      .toFile(path.join(outDir, `tile_x${pad(x)}_y${pad(y)}.png`));
    count++;
  }
}

console.log(`使用第 ${level.page} 頁（縮小 ${level.downsample.toFixed(1)} 倍），輸出 ${count} 個 tile`);
```

**說明：**
- #1 `sequentialRead: false` 讓 libvips 以隨機存取的方式讀檔。預設的循序讀取適合從頭到尾處理一張圖，但切 tile 時會不斷跳到檔案的不同位置。 `limitInputPixels: false` 則解除 `sharp` 預設的像素上限， WSI 的第 0 層很容易超過。
- #2 `.svs` 等格式除了金字塔層級，通常還附有玻片標籤（ label ）與全景（ macro ）影像，上面可能印有病歷號或條碼。它們的長寬比和組織影像不同，用長寬比過濾就不會被當成組織切出來。容許 5% 的差距是因為各層的尺寸會補齊到 tile 的整數倍，長寬比不會完全相同。例如 CAMELYON16 的 `tumor_091.tif` 第 0 層為 61440×53760 ，第 1 層為 30720×27136 ，長寬比差了約 1% 。
- #3 MPP 由命令列傳入。 `sharp` 不會讀取 WSI 廠商記錄的 MPP ，而且 CAMELYON16 的 `.tif` 本身也沒有記錄解析度。以 40 倍掃描的切片，第 0 層的 MPP 約為 0.25 ；確切數值可以在 [QuPath](https://qupath.github.io/) 開啟切片後，於「 Image 」分頁的「 Pixel width 」查到。
- #4 飽和度門檻 30 是經驗值，染色較淡的切片可能需要調低。
- #5 檔名使用第 0 層的座標，之後可以在 QuPath 等檢視器中找回對應的位置。
- `sharp` 透過 libvips 讀取標準的金字塔 TIFF ，例如 CAMELYON16 的 `.tif` 。 Hamamatsu 的 `.ndpi` 、 3DHISTECH 的 `.mrxs` ，以及使用 JPEG 2000 壓縮的 `.svs` 則無法直接讀取，可以先用 QuPath 匯出成 OME-TIFF ，或改用專門讀取 WSI 的 [OpenSlide](https://openslide.org/) 。

本文使用 CAMELYON16 的 `tumor_091.tif` （ 521 MB ），它是資料集中最小的腫瘤切片，可以從 AWS 上的公開資料直接下載。同名的 XML 是病理醫師標註的腫瘤區域，「實測結果」一節會用到：

```bash
mkdir slides
curl -L -o slides/tumor_091.tif https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/images/tumor_091.tif
curl -L -o slides/tumor_091.xml https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/annotations/tumor_091.xml
```

執行方式（最後一個參數是第 0 層的 MPP ）：

```bash
npx tsx tile-wsi.ts ./slides/tumor_091.tif ./tiles/tumor_091 0.25
```

```text
使用第 1 頁（縮小 2.0 倍），輸出 709 個 tile
```

實測第 1 層有 3,180 個 tile 位置，過濾背景後留下 709 張，約 22 秒完成，輸出的 PNG 共約 500 MB 。剛開始測試時，可以先挑幾十張放到另一個資料夾，確認流程沒問題再處理整張切片。

### 步驟 3：分析單一 tile

每張 tile 要求模型回傳固定格式的 JSON ，方便後續統計。 `llama-server` 支援 OpenAI 的 `response_format` ，會依 JSON Schema 限制輸出，不會產生格式錯誤的 JSON ：

```typescript
// analyze-tiles.ts
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'http://localhost:8080/v1', // 指向 llama-server
  apiKey: 'llama.cpp',                 // 本機伺服器不驗證金鑰，填任意字串即可
});

const ASSESSMENTS = ['tumor present', 'suspicious for tumor', 'no tumor seen', 'non-diagnostic'] as const;
type Assessment = (typeof ASSESSMENTS)[number];

interface TileResult {
  tissue: string;
  assessment: Assessment;
  findings: string;
}

// #1 用 JSON Schema 限制輸出格式
const SCHEMA = {
  type: 'object',
  properties: {
    tissue: { type: 'string' },
    assessment: { type: 'string', enum: ASSESSMENTS },
    findings: { type: 'string' },
  },
  required: ['tissue', 'assessment', 'findings'],
  additionalProperties: false,
};

// #2 Prompt 用英文，並交代染色、器官與倍率
const SYSTEM = 'You are an expert pathologist assisting with research triage of H&E-stained histopathology images.';
const PROMPT = `This is a 512x512 pixel tile from an H&E-stained lymph node whole slide image at about 20x magnification.
Identify the tissue, state whether metastatic tumor cells are present, and describe the key histologic findings in one or two sentences.
Use "no tumor seen" for benign tissue such as lymphocytes, adipose tissue, or stroma without tumor cells.
Use "non-diagnostic" only if the tile is mostly empty background, out of focus, or dominated by artifacts.`;

async function analyzeTile(file: string): Promise<TileResult> {
  const image = await readFile(file);

  const completion = await client.chat.completions.create({
    model: 'medgemma-2-E4B-it', // 伺服器只載入一個模型時，這個名稱不影響結果
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: [ // #3 影像放在文字前面
          { type: 'image_url', image_url: { url: `data:image/png;base64,${image.toString('base64')}` } },
          { type: 'text', text: PROMPT },
        ],
      },
    ],
    temperature: 0, // #4 盡量讓同一張 tile 得到相同結果
    max_tokens: 512,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'tile_result', schema: SCHEMA, strict: true },
    },
    // @ts-expect-error `llama.cpp` 的擴充參數，不在 OpenAI SDK 的型別定義中
    chat_template_kwargs: { enable_thinking: false }, // #5 關閉思考模式
  });

  const choice = completion.choices[0];
  if (choice.finish_reason === 'length') {
    throw new Error(`${path.basename(file)} 的輸出達到 max_tokens 上限，JSON 不完整`);
  }

  return JSON.parse(choice.message.content ?? '') as TileResult;
}
```

**說明：**
- #1 `assessment` 用 `enum` 限定四種結果，統計時不必處理「 Tumor present 」「 tumor is present 」之類的寫法差異。 `non-diagnostic` 讓模型有「無法判斷」的選項，避免它在模糊或充滿雜訊的 tile 上硬給答案。
- #2 Prompt 使用英文： Model card 提到評測主要以英文 prompt 進行。說明染色方式、器官與倍率，能讓模型知道該觀察什麼；換成其他器官時，記得一併修改要判斷的病灶。**每個分類的適用情況都要寫清楚**：最初的 prompt 只說明了 `non-diagnostic` ，結果 30 張正常 tile 全部被歸為 `non-diagnostic` ，模型把淋巴結中的脂肪空隙當成了「背景」，雖然它在 `findings` 裡寫的是「沒有明顯的轉移腫瘤細胞」。補上 `no tumor seen` 的定義後，同一批 tile 有 29 張改判為 `no tumor seen` 。
- #3 影像放在文字前面：這是 [model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card) 建議的順序（音訊則放在文字後面）。
- #4 `temperature: 0` ：官方評測使用 Gemma 4 的預設值（ `temperature` 1.0 、 `top_p` 0.95 、 `top_k` 64 ）。這裡是篩選用途，重視可重現性，所以改成 0 。不過實測同一張 tile 重送時，輸出仍可能略有不同（例如 #5 的情況），不能當成完全確定的結果。要和官方數據比較時，請改回預設值。
- #5 關閉思考模式：思考模式會先輸出一段推理，增加耗時，也可能把 `max_tokens` 用光。 Unsloth 的說明也建議產生簡短回答或 JSON 時關閉。但光靠這個參數並不夠：它只是讓 chat template 不加上 `<|think|>` ，實測模型仍會自行開始思考，輸出 2,000 多個字元的英文推理（ `llama-server` 會把它放在 `reasoning_content` ），把 512 個 `max_tokens` 用光，最後的 `content` 是空字串。49 張中有 6 張因此失敗，而且同一張 tile 重送時不一定會重現。這就是啟動伺服器時要加上 `--reasoning-budget 0` 的原因。
- `finish_reason` 的檢查不能省略：上述 6 張若沒有檢查，就會在 `JSON.parse` 時拋出難以理解的錯誤。

### 步驟 4：彙整整張切片

最後在 `analyze-tiles.ts` 的結尾加上主程式，逐張分析後統計各類結果，並把可疑的 tile 排在最前面：

```typescript
const tileDir = process.argv[2];
if (!tileDir) {
  console.error('用法：npx tsx analyze-tiles.ts <tile 資料夾>');
  process.exit(1);
}

const files = (await readdir(tileDir)).filter((file) => file.endsWith('.png')).sort();
const results: Array<TileResult & { tile: string }> = [];
const failed: string[] = [];

for (const [index, file] of files.entries()) {
  try {
    const result = await analyzeTile(path.join(tileDir, file));
    results.push({ tile: file, ...result });
    console.log(`[${index + 1}/${files.length}] ${file} → ${result.assessment}`);
  } catch (error) {
    failed.push(file); // 單張失敗不中斷整批，最後再列出
    console.warn(`[${index + 1}/${files.length}] ${file} 失敗：${(error as Error).message}`);
  }
}

// 依可疑程度排序，方便人工從最需要看的 tile 開始複核
const priority = (assessment: Assessment) => ASSESSMENTS.indexOf(assessment);
results.sort((a, b) => priority(a.assessment) - priority(b.assessment));

const counts = Object.fromEntries(
  ASSESSMENTS.map((assessment) => [assessment, results.filter((r) => r.assessment === assessment).length]),
);
console.table(counts);

await writeFile(
  path.join(tileDir, 'report.json'),
  JSON.stringify({ counts, failed, tiles: results }, null, 2),
  'utf-8',
);
```

**說明：**
- 逐張依序處理：伺服器只開一個槽位，同時送出多張也只會排隊。
- 失敗的 tile 記錄在 `failed` ：處理數千張 tile 時，一張失敗就整批重來太浪費時間。
- **彙整用程式計算，不交給模型**：統計與排序是確定性的工作，用程式做才能保證結果正確。若把數千筆結果再交給模型寫成「整張切片的診斷」，模型可能產生沒有根據的結論，而且官方並沒有 WSI 層級的評測可以參考。

### 步驟 5：執行

```bash
npx tsx analyze-tiles.ts ./tiles/tumor_091
```

終端機會逐張顯示結果，最後印出各類別的數量：

```text
[1/709] tile_x014336_y021504.png → tumor present
[2/709] tile_x014336_y022528.png → no tumor seen
…
[709/709] tile_x060416_y047104.png → no tumor seen
┌──────────────────────┬────────┐
│ (index)              │ Values │
├──────────────────────┼────────┤
│ tumor present        │ 114    │
│ suspicious for tumor │ 0      │
│ no tumor seen        │ 595    │
│ non-diagnostic       │ 0      │
└──────────────────────┴────────┘
```

tile 資料夾中會產生 `report.json` ， `tiles` 已依可疑程度排序：

```json
{
  "counts": {
    "tumor present": 114,
    "suspicious for tumor": 0,
    "no tumor seen": 595,
    "non-diagnostic": 0
  },
  "failed": [],
  "tiles": [
    {
      "tile": "tile_x014336_y021504.png",
      "tissue": "lymph node",
      "assessment": "tumor present",
      "findings": "The image shows a high-grade lymphoma with numerous atypical lymphocytes and a high nuclear-to-cytoplasmic ratio. There is a lack of normal lymph node architecture."
    },
    …
  ]
}
```

709 張 tile 約 23 分鐘處理完（平均每張 1.9 秒），沒有任何一張失敗。檔名中的座標可以直接在檢視器中定位，但排在第一筆的這張其實離標註的腫瘤區域很遠，是偽陽性。同一類別內只是依檔名排序，下一節會說明如何改善。

## 實測結果

### 測試方法

以 CAMELYON16 的 `tumor_091.tif` 為例，先用步驟 2 切出 709 張 tile ，再依資料集附帶的病理醫師標註（腫瘤區域的多邊形）挑選測試用的 tile ：

- **腫瘤**： tile 完全落在標註的腫瘤區域內，共 19 張，全部使用。
- **正常**：與所有腫瘤區域至少相隔 4 張 tile 的距離，從 325 張候選中隨機抽出 30 張。
- 落在腫瘤邊界附近的 tile 不列入，因為標註本身不夠精確，無法判斷正確答案。

判讀結果為 `tumor present` 或 `suspicious for tumor` 算陽性，其餘算陰性。程式與 prompt 都和步驟 3 、 4 相同，只改動伺服器設定。

### 結果

| 設定 | 每張影像的 token | 平均每張耗時 | VRAM （整張顯示卡） | 腫瘤 tile 判為陽性 | 正常 tile 判為陰性 |
|------|------------------|--------------|---------------------|--------------------|--------------------|
| A ：未設定影像 token 數 | 約 115 | 1.3 秒 | 6.0 GB | 19 / 19 | 27 / 30 |
| B ：本文設定（ 1,120 token 、 BF16 mmproj ） | 1,120 | 2.0 秒 | 6.9 GB | 19 / 19 | 29 / 30 |
| C ：同 B ，改用 Q8_0 mmproj | 1,120 | 1.9 秒 | 6.5 GB | 19 / 19 | 29 / 30 |
| D ：同 B ，開啟思考模式 | 1,120 | 12.3 秒 | 6.9 GB | 19 / 19 | 21 / 27 （另有 3 張失敗） |

A 至 C 都使用 `--reasoning-budget 0` ； D 則移除這個參數，並在請求中改為 `enable_thinking: true` 、 `max_tokens: 4096` 。 VRAM 包含 Windows 桌面本身約 1.5 GB 的用量。伺服器啟動後的第一個請求需要約 13 秒初始化，之後就是表中的速度。

從表中可以看出：

- **影像 token 數影響偽陽性**：腫瘤 tile 在各設定下都被找出來，差別在正常 tile 。從約 115 個 token 提高到 1,120 個 token 後，偽陽性從 3 張降到 1 張，代價是每張多花約 0.7 秒。
- **mmproj 用 Q8_0 即可**：在這批 tile 上， Q8_0 與 BF16 的判讀完全相同， VRAM 少約 0.4 GB 。
- **開啟思考模式反而更差**：每張耗時變為 6 倍，偽陽性增加到 6 張，另有 3 張的推理寫了超過 4,096 個 token 仍未結束。對這種單張影像的分類，思考模式沒有幫助。

{% asset_img 3_tumor_tile.jpg 腫瘤 tile：模型判為 tumor present %}

上圖是一張腫瘤 tile （影像來源： [CAMELYON16](https://camelyon17.grand-challenge.org/Data/) 的 `tumor_091.tif` ，第 0 層座標 x=34816 、 y=29696 ， CC0 授權）。設定 B 的判讀為：

```json
{
  "tissue": "lymph node",
  "assessment": "tumor present",
  "findings": "The image shows a high-grade tumor with numerous atypical cells infiltrating the lymph node architecture. There is a prominent area of tumor cells with high nuclear density and irregular nuclear contours."
}
```

影像 token 數的影響在自由問答時更明顯。用同一張 tile 直接問「是否有轉移腫瘤」，設定 A 的回答是「無法確定，細胞排列相對一致，可能符合正常淋巴結的結構」；設定 B 則指出「細胞核增大、核仁明顯，結構紊亂，判斷有轉移腫瘤」。

{% asset_img 4_false_positive_tile.jpg 偽陽性 tile：模型判為淋巴瘤 %}

設定 B 與 C 唯一的偽陽性是上面這張 tile （影像來源： [CAMELYON16](https://camelyon17.grand-challenge.org/Data/) 的 `tumor_091.tif` ，第 0 層座標 x=26624 、 y=19456 ， CC0 授權）。依標註，它離腫瘤區域很遠，但畫面右側有一片細胞較大、染色較淡的區域，模型判讀為「高惡性度淋巴瘤」。這類外觀與腫瘤相似的正常結構，正是需要病理醫師複核的原因。

### 整張切片

上面的 49 張 tile 都是最容易判斷的情況。實際對整張切片的 709 張 tile 執行步驟 5 （設定 B ），再依標註中腫瘤區域占 tile 的比例分組：

| 依標註，tile 中的腫瘤比例 | tile 數 | 判為 `tumor present` |
|---------------------------|---------|----------------------|
| 全部或大部分是腫瘤 | 42 | 42 |
| 少部分是腫瘤 | 44 | 15 |
| 沒有腫瘤 | 623 | 57 |

腫瘤占大部分的 tile 全部被找出來，但 114 張陽性中只有一半真的含有腫瘤，偽陽性比例遠高於前面的抽樣測試。只含少量腫瘤細胞的 tile 也大多被漏掉，這正是微小轉移（直徑約 0.2 到 2 公釐的轉移病灶）最難判讀的情況。

由於 `report.json` 的排序只看類別，同一類別內依檔名排列，前 20 張陽性 tile 中竟然沒有一張含有腫瘤。改善的線索是**腫瘤會連成一片**：真正含腫瘤的 57 張陽性 tile ，周圍 8 格中都至少還有 2 張陽性；偽陽性則有 31 張是孤立的（相鄰的陽性不超過 1 張）。因此可以在步驟 4 的排序加上相鄰的陽性 tile 數，取代原本的 `results.sort(...)` ：

```typescript
// 計算每張陽性 tile 周圍 8 格中，有幾張也被判為陽性
const STEP = 1024; // 相鄰 tile 在第 0 層的座標間距（512 × 縮小倍數 2）
const positives = new Set(results.filter((r) => r.assessment === 'tumor present').map((r) => r.tile));
const pad = (n: number) => String(n).padStart(6, '0');

function positiveNeighbors(tile: string): number {
  const [, x, y] = tile.match(/x(\d+)_y(\d+)/)!.map(Number);
  let count = 0;
  for (const dx of [-STEP, 0, STEP]) {
    for (const dy of [-STEP, 0, STEP]) {
      if ((dx || dy) && positives.has(`tile_x${pad(x + dx)}_y${pad(y + dy)}.png`)) {
        count++;
      }
    }
  }
  return count;
}

// 先依類別，同類別再依相鄰的陽性 tile 數由多到少排序
results.sort(
  (a, b) => priority(a.assessment) - priority(b.assessment) || positiveNeighbors(b.tile) - positiveNeighbors(a.tile),
);
```

用同一份結果重新排序後，前 40 張陽性 tile 全部含有腫瘤，57 張含腫瘤的 tile 都排在前 83 名；原本的排序下，前 40 張只有 13 張含腫瘤。

**說明：**
- `STEP` 是步驟 2 中相鄰 tile 的座標間距，等於 `512 × 目標縮小倍數` ；本例的 MPP 為 0.25 ，目標縮小倍數為 2 。
- 這只改變複核的順序，不刪除任何結果。微小轉移可能只占一張 tile ，若直接丟掉孤立的陽性 tile ，就會漏掉這些病灶。
- 以上數據只來自一張切片，相鄰性的效果在其他切片上需要再驗證。

### 如何解讀這些數字

- **這不是準確度評估**：所有數據都只來自一張切片，抽樣的 49 張 tile 也只挑了最容易判斷的情況。 CAMELYON16 還在 MedGemma 2 的訓練資料中，結果會比實際情況樂觀。
- **設定的影響很大**：影像 token 數、分類定義與思考模式，任何一項沒設好，都會讓結果明顯變差或直接失敗。
- **速度**：設定 B 每張約 2 秒，處理一整張切片的 709 張 tile 約需 23 分鐘。

## 常見陷阱

- **關閉思考模式後仍可能思考**：只送 `enable_thinking: false` 時，模型仍會不定期自行輸出推理，用光 `max_tokens` 。啟動伺服器時要加上 `--reasoning-budget 0` ，並保留 `finish_reason` 的檢查。
- **請求帶有工具時，推理會混進回答**：只要請求中有 `tools` ，即使關閉思考模式，模型仍會把推理寫進 `content` 。 `llama-server` 的網頁介面預設就會附上內建工具，測試影像判讀前記得取消勾選。
- **`--image-max-tokens` 只是上限**：小於預算的 tile 不會自動放大，要同時設定 `--image-min-tokens` 才能讓每張影像都使用 1,120 個 token ，並記得把 `-ub` 調到不小於這個數字。
- **分類定義要完整**： `enum` 裡的每個選項都要說明何時使用，否則模型會把不確定的情況全部歸到某一類（見步驟 3 的說明 #2 ）。
- **用訓練資料評估會高估準確度**： CAMELYON16 與 CAMELYON17 都在 MedGemma 2 的訓練資料中。要評估模型是否適合自己的用途，請用院內或模型沒看過的資料，並由病理醫師提供標準答案。
- **倍率與 tile 大小會影響判讀**：同一個區域在 5 倍與 40 倍下看到的特徵完全不同。 Prompt 寫明的倍率要和實際切出的倍率一致，不同掃描器的 MPP 也可能不同，執行 `tile-wsi.ts` 前記得先確認。
- **一次只送一張影像**： Model card 建議多張切面或 WSI 推論時，每張影像使用 70 或 140 token 的預算，但 `--image-min-tokens` 與 `--image-max-tokens` 是整個伺服器共用的設定，無法依請求調整。 Unsloth 的說明也建議每個請求只放一張影像，結果較穩定。
- **染色差異**：不同醫院、不同批次的 H&E 染色深淺差異很大，背景過濾的門檻與模型的判讀都可能受影響。
- **處理時間**：每張約 2 秒，一張切片的數百到數千張 tile 需要數十分鐘以上。可以先縮小範圍，例如只處理病理醫師圈選的區域，或加大 tile 間距做抽樣。
- **去識別化**：本機推論可以避免影像離開電腦，但 WSI 的檔案中繼資料、玻片標籤影像與檔名都可能含有病人資訊。分享 tile 或報告之前，確認這些資訊都已移除。
- **只有 MedGemma 1.5 比較好的情境**：若用途只有病理影像問答， MedGemma 1.5 4B 在 PathMCQA 上的分數較高，社群也有 GGUF 版本。換模型時 TypeScript 程式不用修改，只要換掉 `-m` 與 `--mmproj` ，並依模型調整伺服器參數，值得用自己的資料比較兩者。

## 延伸應用

### 病理報告結構化

文字與文件理解是 MedGemma 2 進步最多的部分。例如把病理報告轉成癌症登記需要的欄位，只要換掉 prompt 與 schema ，不需要影像。以乳癌手術的病理報告為例，癌症登記常用的欄位包括：

- **組織學類型**（ histologic type ）：腫瘤的種類，例如浸潤性乳管癌。
- **分級**（ grade ）：腫瘤細胞和正常細胞的差異程度，差異越大，惡性程度越高。
- **切緣**（ margin ）：手術切下的組織邊緣是否還有腫瘤細胞。陽性代表腫瘤可能沒有切乾淨。
- **淋巴結**：檢查了幾顆淋巴結，其中幾顆有轉移。
- **pT 與 pN** ：依 AJCC （美國癌症聯合委員會）的 TNM 分期系統判定的病理分期。 T 描述原發腫瘤的大小與侵犯範圍，例如乳癌的 pT2 代表腫瘤大於 2 公分、不超過 5 公分； N 描述區域淋巴結的轉移情況，例如 pN1a 代表 1 到 3 顆腋下淋巴結有轉移。字首的 p （ pathologic ）表示由手術切除組織的病理檢查判定。

以下程式接在 `analyze-tiles.ts` 的 `client` 之後， `reportText` 是病理報告的文字：

```typescript
const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    organ: { type: 'string' },
    histologic_type: { type: 'string' },
    grade: { type: ['string', 'null'] },
    margin_status: { type: 'string', enum: ['negative', 'positive', 'not reported'] },
    lymph_nodes_positive: { type: ['integer', 'null'] },
    lymph_nodes_examined: { type: ['integer', 'null'] },
    pT: { type: ['string', 'null'] },
    pN: { type: ['string', 'null'] },
  },
  required: ['organ', 'histologic_type', 'grade', 'margin_status', 'lymph_nodes_positive', 'lymph_nodes_examined', 'pT', 'pN'],
  additionalProperties: false,
};

const completion = await client.chat.completions.create({
  model: 'medgemma-2-E4B-it',
  messages: [
    {
      role: 'system',
      content:
        'You extract structured data from pathology reports. Only use information stated in the report. Use null when a field is not reported. ' +
        'pT and pN are AJCC categories such as pT2 or pN1a: copy them only if the report states them, and never derive them from tumor size or lymph node counts.',
    },
    { role: 'user', content: reportText },
  ],
  temperature: 0,
  response_format: {
    type: 'json_schema',
    json_schema: { name: 'pathology_report', schema: REPORT_SCHEMA, strict: true },
  },
  // @ts-expect-error `llama.cpp` 的擴充參數
  chat_template_kwargs: { enable_thinking: false },
});

const result = JSON.parse(completion.choices[0].message.content ?? '');

// 擷取的文字必須逐字出現在報告中，否則視為未記載
for (const key of ['histologic_type', 'grade', 'pT', 'pN']) {
  const value = result[key];
  if (typeof value === 'string' && !reportText.toLowerCase().includes(value.toLowerCase())) {
    result[key] = null;
  }
}
```

以一份虛構的乳癌手術病理報告測試（腫瘤 2.4 公分、 14 顆淋巴結中 2 顆有轉移），報告中寫明「 pT2 pN1a 」時，所有欄位都擷取正確，約 100 個 token 。真正的問題出在**報告沒有寫期別**的時候：

| 做法 | 報告未寫期別時的 `pT` 與 `pN` |
|------|-------------------------------|
| System prompt 只寫「只使用報告中的資訊，未記載則填 null 」 | `"2.4 cm"` 與 `"2/14"` ：把腫瘤大小與淋巴結數填進期別欄位 |
| 加上 pT 、 pN 的格式說明（上面的 system prompt ） | 字串 `"null"` ，而不是 JSON 的 `null` |
| 再用 JSON Schema 的 `pattern` 限定必須以 `pT` 、 `pN` 開頭 | `"pT2"` 與 `"pN1a"` ：自行依大小與淋巴結數推算出期別 |
| 上面的 system prompt ＋程式檢查（本文做法） | `null` ，連續測試 3 次結果相同 |

用 `pattern` 限制格式反而最糟：模型被迫輸出看起來合理的期別，結果就是報告中不存在的資料。「報告裡有沒有寫」是可以用程式確定的事，不必交給模型判斷，所以最後用 `includes` 檢查擷取的文字是否逐字出現在報告中。

### 搭配工具呼叫

MedGemma 2 的原生工具呼叫可以把影像分析與病歷查詢串在一起，例如先查詢病人過去的病理報告，再分析新的切片並比較差異。工具呼叫需要開啟思考模式：前面的網頁介面測試已經看到，請求中帶有工具時，模型每次都會先推理，關閉思考模式只會讓推理混進回答。模型產生的查詢與程式也必須在隔離環境中執行，詳細做法可以參考 {% post_link 在地端執行-Gemma-4-用-LM-Studio-與-TypeScript-打造離線-AI-工作流 '在地端執行 Gemma 4：用 LM Studio 與 TypeScript 打造離線 AI 工作流' %} 中的代理程式範例，以及 Google 的 [MedGemma cookbook](https://github.com/Google-Health/medgemma/tree/main/cookbook)。

## 總結

MedGemma 2 把 Gemma 4 帶進醫療領域，最大的進步在文字推理、工具呼叫與病歷理解。它的病理影像能力比 Gemma 4 高出許多，但仍不如上一代的 MedGemma 1.5 ，官方也沒有提供整張切片層級的評測，因此適合的定位是研究篩選與開發輔助，而不是自動診斷。

技術上，透過 `llama-server` 載入 ggml-org 的 GGUF ， 8 GB VRAM 的顯示卡就能在本機分析病理影像，每張 tile 約 2 秒，影像不必離開醫院的網路。實測中影響最大的是幾個不起眼的設定：用 `--image-min-tokens` 讓每張影像都使用 1,120 個 token 、用 `--reasoning-budget 0` 擋住模型自行開始的思考，以及在 prompt 中定義清楚每個分類。整張切片的實測中，陽性 tile 只有一半真的含有腫瘤，但依相鄰的陽性 tile 數排序後，前 40 張全部是腫瘤，複核效率大幅提高。另外記得切 tile 時確認倍率、用 JSON Schema 固定輸出格式，並把彙整交給程式而不是模型。最重要的是，在用於任何實際用途之前，先用自己的資料與病理醫師的判讀驗證準確度。

延伸閱讀：

- [Introducing MedGemma 2](https://research.google/blog/introducing-medgemma-2-our-most-capable-open-model-for-health-ai-developers/)：Google Research 的發布文章與工具呼叫評測
- [MedGemma 2 model card](https://developers.google.com/health-ai-developer-foundations/medgemma/model-card)：完整的訓練資料、評測數據與使用限制
- [Unsloth MedGemma 2 文件](https://unsloth.ai/docs/models/medgemma-2)：`llama.cpp` 指令、量化版本比較與微調方式
- [CAMELYON16](https://camelyon17.grand-challenge.org/Data/)：本文的測試切片與病理醫師標註，資料集論文為 Ehteshami Bejnordi B, et al. [Diagnostic Assessment of Deep Learning Algorithms for Detection of Lymph Node Metastases in Women With Breast Cancer](https://doi.org/10.1001/jama.2017.14585). JAMA. 2017;318(22):2199–2210.
- [sharp](https://sharp.pixelplumbing.com/api-constructor)：`page` 、 `extract` 等本文用到的 API 說明
- 在 Windows 上建立 Linux 開發環境來編譯 `llama.cpp` ，可參考 {% post_link Building-a-Linux-Dev-Environment-with-WSL 'Building a Linux Dev Environment with WSL' %}
