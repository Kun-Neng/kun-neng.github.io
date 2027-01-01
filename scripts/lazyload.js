/* global hexo */

'use strict';

// 替文章內所有圖片（ asset_img 、 Markdown 、 <img> ）加上瀏覽器原生的延遲載入。
// marked.lazyload 只處理 Markdown 語法的圖片，因此改在文章渲染後統一處理。
// 優先序 0 ：需早於 Hexo 產生摘要的時機（預設 10 ），讓首頁摘要中的圖片也適用。
hexo.extend.filter.register('after_post_render', data => {
  data.content = data.content.replace(/<img\b(?![^>]*\sloading=)/gi, '<img loading="lazy"');
  return data;
}, 0);
