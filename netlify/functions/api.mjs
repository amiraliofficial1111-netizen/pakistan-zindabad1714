import { getStore } from "@netlify/blobs";
import { randomBytes, timingSafeEqual } from "node:crypto";

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE_ID_RE = /^[a-z]+$/;
const MAX_BODY = 200_000;
const MAX_FILE = 1_600_000;

function store() {
  return getStore({ name: "desk", consistency: "strong" });
}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function fail(status, error) {
  return json(status, { error });
}

function routePath(url) {
  let path = url.pathname || "/";
  if (path.startsWith("/.netlify/functions/api")) {
    path = "/api" + path.slice("/.netlify/functions/api".length);
  }
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path;
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function readJson(req, maxBody = MAX_BODY) {
  const raw = await req.text();
  if (!raw || raw.length > maxBody) throw new Error("The desk could not read that entry.");
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("The desk could not read that entry.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The desk could not read that entry.");
  }
  return data;
}

async function publishedJson(req, name) {
  const origin = new URL(req.url).origin;
  const response = await fetch(new URL("/" + name, origin), { cache: "no-store" });
  if (!response.ok) throw new Error(name + " is missing.");
  return response.json();
}

async function loadCredentials() {
  const saved = await store().get("credentials", { type: "json" });
  if (saved && saved.email && saved.password) {
    return { email: String(saved.email).trim().toLowerCase(), password: String(saved.password) };
  }
  return {
    email: String(process.env.ADMIN_EMAIL || "mark@constitution-of-god.com").trim().toLowerCase(),
    password: String(process.env.ADMIN_PASSWORD || "admin123"),
  };
}

async function credentialsMatch(email, password) {
  const saved = await loadCredentials();
  return safeEqual(String(email || "").trim().toLowerCase(), saved.email) && safeEqual(String(password || ""), saved.password);
}

async function loadTokens() {
  let saved = await store().get("tokens", { type: "json" });
  if (typeof saved === "string") {
    try { saved = JSON.parse(saved); } catch { saved = []; }
  }
  return Array.isArray(saved) ? saved.map(String) : [];
}

async function issueToken() {
  const token = randomBytes(32).toString("base64url");
  const tokens = await loadTokens();
  tokens.push(token);
  await store().setJSON("tokens", tokens.slice(-40));
  return token;
}

async function authorized(req) {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return false;
  const tokens = await loadTokens();
  return tokens.includes(token);
}

async function requireAuth(req) {
  if (await authorized(req)) return null;
  return fail(401, "Open the desk again.");
}

async function loadCollection(req, key, file) {
  const saved = await store().get(key, { type: "json" });
  if (saved && Array.isArray(saved.posts) && (key !== "blogs" || saved.posts.length)) return saved.posts;
  const data = await publishedJson(req, file);
  if (!Array.isArray(data.posts)) throw new Error(file + " is missing posts");
  return data.posts;
}

async function saveCollection(key, posts) {
  await store().setJSON(key, { posts });
}

async function loadPages(req) {
  const saved = await store().get("pages", { type: "json" });
  if (saved && Array.isArray(saved.pages)) return saved.pages;
  const data = await publishedJson(req, "pages.json");
  if (!Array.isArray(data.pages)) throw new Error("pages.json is missing pages");
  return data.pages;
}

async function loadSite(req) {
  const saved = await store().get("site", { type: "json" });
  if (saved && typeof saved === "object" && !Array.isArray(saved)) return saved;
  const data = await publishedJson(req, "site-content.json");
  if (!data || typeof data !== "object") throw new Error("site-content.json is invalid");
  return data;
}

async function loadLeads() {
  const saved = await store().get("leads", { type: "json" });
  if (saved && Array.isArray(saved.leads)) return saved.leads;
  return [];
}

function cleanLead(fields) {
  const kind = String(fields.kind || "contact").trim().toLowerCase();
  if (kind !== "contact" && kind !== "newsletter") throw new Error("That form is not available.");
  const email = String(fields.email || "").trim().toLowerCase();
  const name = String(fields.name || "").trim();
  const message = String(fields.message || "").trim();
  if (!EMAIL_RE.test(email) || email.length > 180) throw new Error("Enter a valid email address.");
  if (kind === "contact") {
    if (!name || name.length > 120) throw new Error("Enter your name.");
    if (!message || message.length > 4000) throw new Error("Write a short message.");
  }
  return {
    id: randomBytes(8).toString("hex"),
    kind,
    name: kind === "contact" ? name : "",
    email,
    message: kind === "contact" ? message : "",
    createdAt: new Date().toISOString(),
  };
}

function slugify(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72) || "note";
}

function uniqueSlug(title, posts) {
  const base = slugify(title);
  const taken = new Set(posts.map((post) => post.slug));
  let slug = base;
  let number = 2;
  while (taken.has(slug)) {
    slug = `${base}-${number}`;
    number += 1;
  }
  return slug;
}

function plainText(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPost(fields, existing = null) {
  const title = String(fields.title || "").trim();
  let excerpt = String(fields.excerpt || "").trim();
  let date = String(fields.date || "").trim();
  const body = String(fields.body || "").replace(/\r\n/g, "\n").trim();
  const plain = plainText(body);
  let status = String(fields.status || "published").trim().toLowerCase();
  if (status !== "draft" && status !== "published") status = "published";
  if (!title || title.length > 2000) throw new Error("Give the note a title.");
  if (!date) date = new Date().toISOString().slice(0, 10);
  if (!DATE_RE.test(date)) throw new Error("Use a real date.");
  if (excerpt.length > 500) throw new Error("Give the note a short summary of 500 characters or fewer.");
  if (status !== "draft" && !excerpt) excerpt = plain.slice(0, 180);
  if (status !== "draft" && !excerpt) throw new Error("Give the note a short summary of 500 characters or fewer.");
  if (status === "draft" && !excerpt) excerpt = plain.slice(0, 180) || "Draft";
  if (body.length > 100000) throw new Error("The essay is too long for this desk.");
  const href = existing && existing.href ? existing.href : "";
  if (status !== "draft" && !plain && !href) throw new Error("Write the essay before publishing.");
  return { title, excerpt, date, body, href, status };
}

function cleanBlogExtra(fields) {
  let image = String(fields.image || "").trim();
  if (image.startsWith("/")) image = image.slice(1);
  if (image && !/^assets\/blog\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(image)) {
    throw new Error("Use an uploaded featured image.");
  }
  const imageAlt = String(fields.imageAlt || "").trim();
  const metaTitle = String(fields.metaTitle || "").trim();
  const metaDescription = String(fields.metaDescription || "").trim();
  const keywords = String(fields.keywords || "").trim();
  let status = String(fields.status || "published").trim().toLowerCase();
  if (status !== "draft" && status !== "published") status = "published";
  if (imageAlt.length > 2000 || metaTitle.length > 2000 || metaDescription.length > 5000 || keywords.length > 2000) {
    throw new Error("One of the blog fields is too long to save.");
  }
  if (status === "published" && image && !imageAlt) throw new Error("Add image alt text before publishing.");
  if (status === "published" && !metaDescription) throw new Error("Add a meta description before publishing.");
  return { image, imageAlt, metaTitle, metaDescription, keywords, status };
}

function cleanPage(fields, existing) {
  const title = String(fields.title || "").trim();
  const heading = String(fields.heading || "").trim();
  const lead = String(fields.lead || "").trim();
  const description = String(fields.description || "").trim();
  if (!title || title.length > 180) throw new Error("Give the page a browser title of 180 characters or fewer.");
  if (!heading || !plainText(heading)) throw new Error("Give the page a heading.");
  if (plainText(heading).length > 180 || heading.length > 20000) throw new Error("Keep the heading to 180 characters of text.");
  if (!lead || !plainText(lead)) throw new Error("Give the page a short lead.");
  if (plainText(lead).length > 800 || lead.length > 40000) throw new Error("Keep the lead to 800 characters of text.");
  if (plainText(description).length > 400 || description.length > 20000) {
    throw new Error("Keep the description to 400 characters of text.");
  }
  return { ...existing, title, heading, lead, description };
}

async function serveBlogImage(name) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) return fail(404, "That image is not on the desk.");
  const packed = await store().get("image:" + name, { type: "json" });
  if (!packed || !packed.data) return fail(404, "That image is not on the desk.");
  const binary = Buffer.from(packed.data, "base64");
  return new Response(binary, {
    status: 200,
    headers: {
      "Content-Type": packed.type || "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

export default async (req) => {
  const url = new URL(req.url);
  const path = routePath(url);
  const method = req.method.toUpperCase();

  try {
    const imageMatch = path.match(/^\/(?:api\/blog-image|assets\/blog)\/([A-Za-z0-9][A-Za-z0-9._-]*)$/);
    if (imageMatch && method === "GET") return serveBlogImage(imageMatch[1]);

    if (path === "/api/login" && method === "POST") {
      const fields = await readJson(req);
      const email = String(fields.email || "").trim().toLowerCase();
      const password = String(fields.password || "");
      if (!(await credentialsMatch(email, password))) {
        return fail(401, "That email or password does not open the desk.");
      }
      return json(200, { token: await issueToken() });
    }

    if (path === "/api/login/change" && method === "POST") {
      const fields = await readJson(req);
      const currentEmail = String(fields.currentEmail || "").trim().toLowerCase();
      const currentPassword = String(fields.currentPassword || "");
      const email = String(fields.email || "").trim().toLowerCase();
      const password = String(fields.password || "");
      if (!(await credentialsMatch(currentEmail, currentPassword))) {
        return fail(401, "The current email or password is not correct.");
      }
      if (!EMAIL_RE.test(email)) return fail(400, "Enter a valid email address.");
      if (password.length < 6) return fail(400, "Password must be at least 6 characters.");
      if (password.length > 120) return fail(400, "Password is too long.");
      await store().setJSON("credentials", { email, password });
      return json(200, { ok: true, token: await issueToken() });
    }

    if (path === "/api/session" && method === "GET") {
      const denied = await requireAuth(req);
      return denied || json(200, { ok: true });
    }

    if (path === "/api/credentials" && method === "POST") {
      const denied = await requireAuth(req);
      if (denied) return denied;
      const fields = await readJson(req);
      const email = String(fields.email || "").trim().toLowerCase();
      const password = String(fields.password || "");
      if (!EMAIL_RE.test(email)) return fail(400, "Enter a valid email address.");
      if (password.length < 6) return fail(400, "Password must be at least 6 characters.");
      if (password.length > 120) return fail(400, "Password is too long.");
      await store().setJSON("credentials", { email, password });
      return json(200, { ok: true });
    }

    if (path === "/api/site" && method === "GET") {
      return json(200, { site: await loadSite(req) });
    }

    if (path === "/api/site" && method === "PUT") {
      const denied = await requireAuth(req);
      if (denied) return denied;
      const fields = await readJson(req, MAX_FILE);
      if (JSON.stringify(fields).length > 2_500_000) return fail(400, "Site content is too large for this desk.");
      await store().setJSON("site", fields);
      return json(200, { site: fields, ok: true });
    }

    if (path === "/api/pages" && method === "GET") {
      return json(200, { pages: await loadPages(req) });
    }

    const pageMatch = path.match(/^\/api\/pages\/([a-z]+)$/);
    if (pageMatch && method === "GET") {
      const denied = await requireAuth(req);
      if (denied) return denied;
      const pages = await loadPages(req);
      const page = pages.find((item) => item.id === pageMatch[1]);
      if (!page) return fail(404, "That page is not on the desk.");
      return json(200, { page });
    }
    if (pageMatch && method === "PUT") {
      const denied = await requireAuth(req);
      if (denied) return denied;
      if (!PAGE_ID_RE.test(pageMatch[1])) return fail(404, "That page is not on the desk.");
      const pages = await loadPages(req);
      const index = pages.findIndex((item) => item.id === pageMatch[1]);
      if (index < 0) return fail(404, "That page is not on the desk.");
      pages[index] = cleanPage(await readJson(req), pages[index]);
      await store().setJSON("pages", { pages });
      return json(200, { page: pages[index] });
    }

    if (path === "/api/leads" && method === "POST") {
      const lead = cleanLead(await readJson(req));
      const leads = await loadLeads();
      leads.unshift(lead);
      await store().setJSON("leads", { leads: leads.slice(0, 500) });
      return json(201, { ok: true });
    }
    if (path === "/api/leads" && method === "GET") {
      const denied = await requireAuth(req);
      if (denied) return denied;
      return json(200, { leads: await loadLeads() });
    }

    if (path === "/api/blogs" && method === "GET") {
      return json(200, { posts: await loadCollection(req, "blogs", "blogs.json") });
    }
    if (path === "/api/journal" && method === "GET") {
      return json(200, { posts: await loadCollection(req, "journal", "journal.json") });
    }

    if (path === "/api/blogs/image" && method === "POST") {
      const denied = await requireAuth(req);
      if (denied) return denied;
      const fields = await readJson(req, 8_000_000);
      const mime = String(fields.type || "").toLowerCase();
      let data = String(fields.data || "");
      if (data.trim().toLowerCase().startsWith("data:") && data.includes(",")) data = data.split(",", 2)[1];
      const extensions = { "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp" };
      const extension = extensions[mime];
      if (!extension) return fail(400, "Use a JPG, PNG, GIF, or WebP image.");
      const binary = Buffer.from(data, "base64");
      if (!binary.length || binary.length > 5_000_000) return fail(400, "Images must be 5MB or smaller.");
      const filename = randomBytes(8).toString("hex") + extension;
      await store().setJSON("image:" + filename, { type: mime, data: binary.toString("base64") });
      return json(201, { url: "assets/blog/" + filename });
    }

    if ((path === "/api/blogs" || path === "/api/journal") && method === "POST") {
      const denied = await requireAuth(req);
      if (denied) return denied;
      const collection = path.endsWith("blogs") ? "blogs" : "journal";
      const file = collection + ".json";
      const raw = await readJson(req);
      const fields = cleanPost(raw);
      const posts = await loadCollection(req, collection, file);
      const post = {
        slug: uniqueSlug(fields.title, posts),
        title: fields.title,
        date: fields.date,
        excerpt: fields.excerpt,
        href: "",
        body: fields.body,
      };
      if (collection === "blogs") Object.assign(post, cleanBlogExtra(raw));
      posts.push(post);
      await saveCollection(collection, posts);
      return json(201, { post });
    }

    const postMatch = path.match(/^\/api\/(blogs|journal)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
    if (postMatch && (method === "PUT" || method === "DELETE")) {
      const denied = await requireAuth(req);
      if (denied) return denied;
      const collection = postMatch[1];
      const slug = postMatch[2];
      if (!SLUG_RE.test(slug)) return fail(404, "That post is no longer published.");
      const posts = await loadCollection(req, collection, collection + ".json");
      const index = posts.findIndex((post) => post.slug === slug);
      if (index < 0) return fail(404, "That post is no longer published.");
      if (method === "DELETE") {
        await saveCollection(collection, posts.filter((post) => post.slug !== slug));
        return json(200, { ok: true });
      }
      const raw = await readJson(req);
      const fields = cleanPost(raw, posts[index]);
      posts[index] = { ...posts[index], title: fields.title, date: fields.date, excerpt: fields.excerpt, body: fields.body };
      if (collection === "blogs") Object.assign(posts[index], cleanBlogExtra(raw));
      await saveCollection(collection, posts);
      return json(200, { post: posts[index] });
    }

    return fail(404, "That desk route is not available.");
  } catch (error) {
    return fail(400, error && error.message ? error.message : "The desk could not complete that request.");
  }
};

export const config = {
  path: ["/api/*", "/assets/blog/*"],
};
