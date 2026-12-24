(function initPost() {
  const title = document.querySelector("[data-post-title]");
  if (!title || !window.SiteJournal) return;
  const params = new URLSearchParams(window.location.search);
  const slug = params.get("slug") || "";
  const body = document.querySelector("[data-post-body]");
  const excerpt = document.querySelector("[data-post-excerpt]");
  const meta = document.querySelector("[data-post-meta]");

  function missing() {
    title.textContent = "This post was not found";
    excerpt.textContent = "It may have been removed, or the address is missing the post name.";
    body.innerHTML = '<p><a href="/blogs">Return to blogs</a></p>';
  }

  function markPostNav(isBlog) {
    const navRoot = document.getElementById("navLinks");
    if (!navRoot) return;
    navRoot.querySelectorAll("a").forEach((link) => link.classList.remove("active"));
    const current = navRoot.querySelector(isBlog ? 'a[href="/blogs"]' : 'a[href="/journal"]');
    if (current) current.classList.add("active");
  }

  Promise.all([window.SiteJournal.loadBlogs(), window.SiteJournal.loadJournal()])
    .then(([blogs, journal]) => {
      const blogPost = blogs.find((item) => item.slug === slug);
      const journalPost = journal.find((item) => item.slug === slug);
      const post = blogPost || journalPost;
      if (!post) {
        missing();
        return;
      }
      if (post.href && !(post.body && post.body.trim())) {
        window.location.replace(post.href);
        return;
      }
      const home = blogPost ? "/blogs" : "/journal";
      const homeLabel = blogPost ? "All blogs" : "All journal";
      markPostNav(Boolean(blogPost));
      document.addEventListener("sitecontent:ready", () => markPostNav(Boolean(blogPost)));
      const back = document.querySelector("[data-post-back]");
      if (back) {
        back.href = home;
        back.textContent = homeLabel;
      }
      const metaTitle = post.metaTitle || post.title;
      document.title = `${metaTitle} | Mark H Steffen`;
      let titleMeta = document.querySelector('meta[property="og:title"]');
      if (titleMeta) titleMeta.setAttribute("content", metaTitle);
      title.textContent = post.title;
      excerpt.textContent = post.metaDescription || post.excerpt;
      if (meta) {
        meta.dateTime = post.date || "";
        meta.textContent = window.SiteJournal.formatBlogDate(post.date);
      }
      const description = document.querySelector('meta[name="description"]');
      if (description) description.setAttribute("content", post.metaDescription || post.excerpt || "");
      if (post.keywords) {
        let keywords = document.querySelector('meta[name="keywords"]');
        if (!keywords) {
          keywords = document.createElement("meta");
          keywords.setAttribute("name", "keywords");
          document.head.append(keywords);
        }
        keywords.setAttribute("content", post.keywords);
      }
      body.innerHTML = window.SiteJournal.renderBody(post.body || "");
      const figure = document.querySelector("[data-post-hero]");
      if (figure) {
        figure.hidden = false;
        const image = document.createElement("img");
        if (window.SiteJournal.bindBlogImage) window.SiteJournal.bindBlogImage(image, post);
        else {
          image.src = window.SiteJournal.blogImage(post);
          image.alt = post.imageAlt || "";
        }
        figure.replaceChildren(image);
      }
    })
    .catch(missing);
})();
