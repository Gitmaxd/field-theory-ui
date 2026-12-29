import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import type { GitHubMetadataMap } from "../../src/lib/types";

export default function setupBookmarks() {
  const dir = mkdtempSync(join(tmpdir(), "field-theory-test-"));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    seedBookmarks(dir);
    // The query module resolves both paths at import time in each worker.
    process.env.FT_DATA_DIR = dir;
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}

function seedBookmarks(dir: string) {
  const db = new Database(join(dir, "bookmarks.db"));
  try {
    db.exec(`
      CREATE TABLE bookmarks (
        id TEXT PRIMARY KEY, text TEXT, author_handle TEXT, author_name TEXT,
        author_profile_image_url TEXT, posted_at TEXT, categories TEXT,
        primary_category TEXT, domains TEXT, primary_domain TEXT,
        like_count INTEGER, repost_count INTEGER, bookmark_count INTEGER,
        reply_count INTEGER, view_count INTEGER, github_urls TEXT,
        conversation_id TEXT, in_reply_to_status_id TEXT, quoted_status_id TEXT,
        quoted_tweet_json TEXT, tags_json TEXT, ingested_via TEXT
      );
      CREATE VIRTUAL TABLE bookmarks_fts USING fts5(text, author_handle, author_name);
    `);
    const insert = db.prepare(`
      INSERT INTO bookmarks (
        id, text, author_handle, author_name, posted_at, categories, primary_category,
        domains, primary_domain, like_count, repost_count, bookmark_count,
        reply_count, view_count, github_urls
      ) VALUES (
        @id, @text, @handle, @handle, @date, @category, @category,
        @domain, @domain, @likes, 2, 3, 1, 50, @urls
      )
    `);
    const handles = ["LangChain", "hwchase17", "GitMaxd", "example1", "example2"];
    const cache: GitHubMetadataMap = {};
    const owner = "fixture";
    const now = new Date();
    // Search, category and distinct repository assertions each require over 100 hits.
    for (let i = 0; i < 120; i++) {
      // Repeat later entries so insertion order differs from popularity order.
      const repo = `example-${i < 110 ? i : i - 10}`;
      const key = `${owner}/${repo}`;
      const url = `https://github.com/${key}`;
      cache[key] = {
        owner, repo, html_url: url, fetched_at: now.toISOString(),
        description: null, stargazers_count: 0, language: null,
      };
      // Cover the fixed search window and 60 rolling days, excluding today's cutoff boundary.
      const posted = i < 60
        ? new Date(Date.UTC(2026, 1, 2, i))
        : new Date(now.getTime() - (120 - i) * 86_400_000);
      insert.run({
        id: String(i + 1),
        text: i % 10 === 0 ? `Tool notes ${i}` : `AI and RAG example ${i}`,
        handle: i === 119 ? "single" : handles[i % handles.length],
        date: posted.toUTCString().replace(
          /^(\w+), (\d+) (\w+) (\d+) (.*) GMT$/, "$1 $3 $2 $5 +0000 $4",
        ),
        category: i % 9 === 0 ? "tool" : "technique",
        domain: i % 4 === 0 ? "software" : "ai",
        likes: i,
        urls: JSON.stringify([url]),
      });
    }
    db.exec(`
      INSERT INTO bookmarks_fts(rowid, text, author_handle, author_name)
      SELECT rowid, text, author_handle, author_name FROM bookmarks
    `);
    writeFileSync(join(dir, "github-cache.json"), JSON.stringify(cache));
  } finally {
    db.close();
  }
}
