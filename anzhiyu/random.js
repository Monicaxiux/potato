var posts=["2026/11/30/canvas-splash-and-selftest/","2026/11/27/mcp-server-design-notes/","2026/11/20/hexo-8-anzhiyu-notes/","2026/11/24/rescue-a-blog-without-source/"];function toRandomPost(){
    pjax.loadUrl('/'+posts[Math.floor(Math.random() * posts.length)]);
  };