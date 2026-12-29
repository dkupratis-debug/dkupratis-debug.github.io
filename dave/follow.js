"use strict";

const profile = document.querySelector('link[rel="canonical"]').href;
const feed = new URL("feed.xml", profile).href;
// Copy and Share use the same fallback fields; only the latest click may update them.
let feedbackRequest = 0;

function manualCopy(field, value, notice) {
  field.value = value;
  field.hidden = false;
  field.focus();
  field.select();
  notice.textContent = "Select Copy to save the highlighted link.";
}

function enableCopy(key, value, message) {
  const button = document.getElementById("copy-" + key);
  const field = document.getElementById(key + "-url");
  const notice = document.getElementById(key + "-notice");
  button.hidden = false;
  button.addEventListener("click", async () => {
    const request = ++feedbackRequest;
    try {
      await navigator.clipboard.writeText(value);
      if (request !== feedbackRequest) return;
      field.hidden = true;
      notice.textContent = message;
    } catch {
      if (request !== feedbackRequest) return;
      manualCopy(field, value, notice);
    }
  });
}

enableCopy("page", profile, "Profile link copied.");
enableCopy("feed", feed, "RSS link copied. Paste it into your reader.");

if (navigator.share) {
  const button = document.getElementById("share");
  button.hidden = false;
  button.addEventListener("click", async () => {
    const request = ++feedbackRequest;
    try {
      await navigator.share({ title: document.title, url: profile });
    } catch (error) {
      if (request !== feedbackRequest) return;
      if (error.name !== "AbortError") {
        manualCopy(document.getElementById("page-url"), profile, document.getElementById("page-notice"));
      }
    }
  });
}

// A note may cite only a numbered change in one of my public projects.
function sourceLink(guid) {
  const match = /^https:\/\/github\.com\/dkupratis-debug\/([a-z0-9][a-z0-9._-]*)\/pull\/([1-9][0-9]*)$/i.exec(guid || "");
  if (!match) return null;
  const link = document.createElement("a");
  link.className = "source-link";
  link.href = guid;
  link.textContent = "View changes on GitHub";
  link.setAttribute("aria-label", link.textContent + " for " + match[1] + " in pull request " + match[2]);
  return link;
}

async function displayUpdates() {
  const response = await fetch("./feed.xml", { cache: "no-cache", credentials: "omit", redirect: "error" });
  if (!response.ok) return;
  const xml = new DOMParser().parseFromString(await response.text(), "application/xml");
  if (xml.querySelector("parsererror")) return;
  const posts = document.createDocumentFragment();
  const format = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
  for (const item of xml.querySelectorAll("channel > item")) {
    const value = name => item.querySelector(name)?.textContent.trim();
    let address;
    try {
      address = new URL(value("link"));
    } catch {
      continue;
    }
    const date = new Date(value("pubDate"));
    if (address.protocol !== "https:" || address.origin !== new URL(profile).origin ||
        address.username || address.password || !Number.isFinite(date.getTime()) ||
        !value("title") || !value("description")) continue;
    const post = document.createElement("article");
    const time = document.createElement("time");
    time.dateTime = date.toISOString();
    time.textContent = format.format(date);
    const heading = document.createElement("h3");
    const link = document.createElement("a");
    link.href = address.href;
    link.textContent = value("title");
    heading.append(link);
    const description = document.createElement("p");
    description.textContent = value("description");
    post.append(time, heading, description);
    const source = sourceLink(value("guid"));
    if (source) post.append(source);
    posts.append(post);
  }
  if (posts.childElementCount) document.getElementById("stories").replaceChildren(posts);
}

// The demo links in HTML stay usable if the feed fails to load.
displayUpdates().catch(() => {});
