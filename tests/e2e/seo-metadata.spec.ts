import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import matter from 'gray-matter';

const suffix = ' · Nguyen Duong Thuan';
const home = 'Nguyen Duong Thuan — Software Engineer (.NET, Python & AI)';
const titles: Record<string, string> = {
  '/projects/hybrid-graphrag-agent-platform': 'Hybrid GraphRAG & Agentic AI Platform',
  '/articles/react-agent-and-mcp-tool-engine': 'ReAct Agents & MCP Runtime Guardrails',
  '/articles/hybrid-graphrag-qdrant-neo4j': 'Hybrid GraphRAG with Qdrant & Neo4j',
  '/articles/concurrency-and-idempotency-in-dotnet-ecommerce': 'Preventing Overselling in .NET',
};
const pages: Record<string, [string, string]> = {
  '/': [home, 'Software Engineer'],
  '/projects': ['Projects' + suffix, 'Selected Engineering Work'],
  '/articles': ['Articles' + suffix, 'Technical Articles & Notes'],
  '/uses': ['Uses' + suffix, 'Uses & Engineering Setup'],
  '/contact': ['Contact' + suffix, 'Let’s build something reliable together.'],
};

test('document titles stay separate from headings, canonical and social titles', async ({ page, request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  const paths = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => new URL(m[1]).pathname);
  expect(new Set(paths).size).toBe(12);
  expect(paths).toEqual(expect.arrayContaining([...Object.keys(pages), ...Object.keys(titles)]));
  for (const path of [...paths, '/articles/react-agent-and-mcp-tool-engine?utm_source=test#intro', '/#projects']) {
    const url = new URL(path, process.env.NEXT_PUBLIC_SITE_URL || 'https://thuannd.cv');
    const key = url.pathname;
    const heading = pages[key]?.[1] ?? matter(readFileSync('content' + key + '.mdx', 'utf8')).data.title;
    const social = pages[key]?.[0] ?? heading + (key.startsWith('/projects/') ? ' — Case Study' : '') + suffix;
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(titles[key] ? titles[key] + suffix : social);
    await expect(page.locator('title:not(svg title)')).toHaveCount(1);
    const h1 = page.locator('h1');
    await expect(h1).toHaveCount(1);
    if (key === '/') await expect(h1).toContainText(heading);
    else await expect(h1).toHaveText(heading);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', social);
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', social);
    const canonical = url.origin + (key === '/' ? '' : key);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
  }
  for (const [path, title] of [
    ['/missing-6b', 'Page Not Found'],
    ['/projects/missing-6b', 'Project Not Found' + suffix],
    ['/articles/missing-6b', 'Article Not Found' + suffix],
  ]) {
    expect((await page.goto(path))?.status()).toBe(404);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('h1')).toHaveText('Page doesn’t exist.');
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  }
});
