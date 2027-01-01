/* global hexo */

'use strict';

// 修正 Hexo 7.3 將文章圖片歸到錯誤文章的問題，否則 hexo server --draft 預覽草稿時看不到圖片。
// Hexo 的 processAsset 以函式作為 Post.findOne 的查詢條件，但該條件不會生效，永遠取得第一篇文章。
// 優先序 0 ：需早於 Hexo 渲染文章的時機（預設 10 ），asset_img 才找得到圖片。
hexo.extend.filter.register('before_generate', () => {
  if (!hexo.config.post_asset_folder) return;

  const Post = hexo.model('Post');
  const PostAsset = hexo.model('PostAsset');
  const toPosix = file => file.replace(/\\/g, '/');
  const posts = Post.toArray().map(post => ({ id: post._id, dir: toPosix(post.asset_dir) }));
  const fixedPosts = new Set();

  return Promise.all(PostAsset.toArray().map(asset => {
    const source = toPosix(asset.source);
    const owner = posts.find(post => source.startsWith(post.dir));
    if (!owner || owner.id === asset.post) return;

    fixedPosts.add(owner.id);
    return PostAsset.updateById(asset._id, { post: owner.id, slug: source.slice(owner.dir.length) });
  })).then(() => Promise.all(
    // 快取（ db.json ）可能留有缺少圖片的內容，清空後 Hexo 會重新渲染
    [...fixedPosts].map(id => Post.updateById(id, { $unset: { content: true } }))
  ));
}, 0);
