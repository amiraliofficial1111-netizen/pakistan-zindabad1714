(function initJournal() {
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function escapeText(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDate(iso) {
    const parts = String(iso).split("-").map(Number);
    if (parts.length !== 3 || parts.some((part) => !part)) return iso;
    return `${parts[2]} ${MONTHS[parts[1] - 1]} ${parts[0]}`;
  }

  function formatBlogDate(iso) {
    const parts = String(iso).split("-").map(Number);
    if (parts.length !== 3 || parts.some((part) => !part)) return iso;
    return `${MONTHS[parts[1] - 1]} ${parts[2]}, ${parts[0]}`;
  }

  const fallbackBlogImage = "/assets/mark-steffen-the-constitution-of-god-book-mockup-04.webp";

  function blogImage(post) {
    const src = String((post && post.image) || "").trim();
    const resolved = !src
      ? fallbackBlogImage
      : /^https?:\/\//i.test(src) || src.startsWith("/")
        ? src
        : "/" + src.replace(/^\.\//, "");
    if (/^https?:\/\//i.test(resolved) || resolved.includes("?")) return resolved;
    return resolved + "?v=3";
  }

  function bindBlogImage(image, post) {
    image.src = blogImage(post);
    image.alt = (post && post.imageAlt) || "";
    image.addEventListener("error", () => {
      if (image.src.indexOf(fallbackBlogImage) === -1) image.src = fallbackBlogImage;
    });
  }

  function postHref(post) {
    if (post.body && post.body.trim()) return `/post?slug=${encodeURIComponent(post.slug)}`;
    return post.href || `/post?slug=${encodeURIComponent(post.slug)}`;
  }

  function looksLikeHtml(text) {
    return /<\/?[a-z][\s\S]*>/i.test(String(text || "").trim());
  }

  function sanitizeHtml(html) {
    const documentNode = new DOMParser().parseFromString(String(html || ""), "text/html");
    documentNode.querySelectorAll("script, iframe, object, embed, link, meta, form").forEach((node) => node.remove());
    documentNode.querySelectorAll("*").forEach((node) => {
      Array.from(node.attributes).forEach((attr) => {
        const name = attr.name.toLowerCase();
        const value = attr.value || "";
        if (name.startsWith("on") || ((name === "href" || name === "src") && /^\s*javascript:/i.test(value))) {
          node.removeAttribute(attr.name);
        }
      });
    });
    return documentNode.body.innerHTML;
  }

  function renderBody(text) {
    const raw = String(text || "").replace(/\r\n/g, "\n").trim();
    if (!raw) return "";
    if (looksLikeHtml(raw)) return withContents(sanitizeHtml(raw));
    return raw
      .split(/\n{2,}/)
      .map((block) => {
        const line = block.trim();
        if (line.startsWith("## ")) return `<h2>${escapeText(line.slice(3))}</h2>`;
        const html = escapeText(line).replace(/\n/g, "<br>");
        return `<p>${html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, url) => {
          if (!/^(https?:\/\/|\/?[a-z0-9./_-]+(?:\.html)?(?:[?#][^)\s]*)?)$/i.test(url)) return match;
          return `<a href="${url}">${label}</a>`;
        })}</p>`;
      })
      .join("");
  }

  function sectionId(text, used) {
    const base = String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "section";
    let id = base;
    let number = 2;
    while (used.has(id)) {
      id = `${base}-${number}`;
      number += 1;
    }
    used.add(id);
    return id;
  }

  function withContents(html) {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    const headings = Array.from(doc.querySelectorAll("h2, h3"));
    const used = new Set();
    headings.forEach((heading) => {
      if (heading.id && !used.has(heading.id)) used.add(heading.id);
      else heading.id = sectionId(heading.textContent, used);
    });
    doc.querySelectorAll("[data-blog-toc]").forEach((slot) => {
      const list = doc.createElement("ol");
      headings.forEach((heading) => {
        const item = doc.createElement("li");
        if (heading.tagName === "H3") item.className = "is-sub";
        const link = doc.createElement("a");
        link.href = `#${heading.id}`;
        link.textContent = heading.textContent.trim() || "Section";
        item.append(link);
        list.append(item);
      });
      if (!list.childElementCount) {
        const item = doc.createElement("li");
        item.textContent = "Add H2 or H3 headings to build this list.";
        list.append(item);
      }
      slot.replaceChildren(list);
    });
    return doc.body.innerHTML;
  }

  function card(post) {
    const article = document.createElement("article");
    article.className = "journal-card";
    if (post.image) {
      const image = document.createElement("img");
      image.className = "journal-card__image";
      image.src = post.image;
      image.alt = post.imageAlt || "";
      article.append(image);
    }
    const icon = document.createElement("span");
    icon.className = "card-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4.5 19.5h4.2L19 9.2 14.8 5 4.5 15.3v4.2Z"/><path d="m13.2 6.6 4.2 4.2"/></svg>';
    const time = document.createElement("time");
    time.dateTime = post.date;
    time.textContent = formatDate(post.date);
    const title = document.createElement("h3");
    title.textContent = post.title;
    const summary = document.createElement("p");
    summary.textContent = post.excerpt;
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = postHref(post);
    link.textContent = "Read more";
    article.append(icon, time, title, summary, link);
    return article;
  }

  function blogCard(post) {
    const article = document.createElement("article");
    article.className = "blog-tile";
    const href = postHref(post);
    const media = document.createElement("a");
    media.className = "blog-tile__media";
    media.href = href;
    media.setAttribute("aria-hidden", "true");
    media.tabIndex = -1;
    const image = document.createElement("img");
    bindBlogImage(image, post);
    image.alt = "";
    media.append(image);
    const time = document.createElement("time");
    time.dateTime = post.date || "";
    time.textContent = formatBlogDate(post.date);
    const title = document.createElement("h3");
    const titleLink = document.createElement("a");
    titleLink.href = href;
    titleLink.textContent = post.title;
    title.append(titleLink);
    const summary = document.createElement("p");
    summary.textContent = post.excerpt || post.metaDescription || "";
    const link = document.createElement("a");
    link.className = "text-link";
    link.href = href;
    link.textContent = "Read more";
    article.append(media, time, title, summary, link);
    return article;
  }

  async function loadFile(file, apiPath) {
    let data = null;
    try {
      const apiResponse = await fetch(apiPath);
      if (apiResponse.ok) data = await apiResponse.json();
    } catch (error) {
      data = null;
    }
    if (!data) {
      const response = await fetch(`${file}?v=${Date.now()}`);
      if (!response.ok) throw new Error(`${file} unavailable`);
      data = await response.json();
    }
    return (data.posts || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function loadJournal() {
    return loadFile("journal.json", "/api/journal");
  }

  function publishedBlogs(posts) {
    return (posts || []).filter((post) => post.status !== "draft");
  }

  function loadBlogs() {
    return loadFile("blogs.json", "/api/blogs").then((posts) => {
      const published = publishedBlogs(posts);
      if (published.length) return published;
      return fetch(`blogs.json?v=${Date.now()}`)
        .then((response) => (response.ok ? response.json() : { posts: [] }))
        .then((data) => publishedBlogs((data.posts || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))))
        .catch(() => published);
    });
  }

  window.SiteJournal = {
    load: loadJournal,
    loadJournal,
    loadBlogs,
    formatDate,
    formatBlogDate,
    blogImage,
    bindBlogImage,
    postHref,
    renderBody,
    escapeText,
    card,
    blogCard,
  };

  const grid = document.querySelector("[data-journal-grid]");
  const latest = document.querySelector("[data-journal-latest]");
  if (!grid && !latest) return;

  loadJournal()
    .then((posts) => {
      if (grid) grid.replaceChildren(...posts.map(card));
      if (latest && posts[0]) {
        latest.hidden = false;
        latest.textContent = "Latest: ";
        const link = document.createElement("a");
        link.href = postHref(posts[0]);
        link.textContent = posts[0].title;
        latest.append(link);
      }
    })
    .catch(() => {});
})();
