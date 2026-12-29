# Website Contact, Email, Phone & Social Crawler (B2B Leads)

Lightweight, HTTP-only Apify Actor that enriches company websites by crawling the homepage plus internal **Contact**, **About**, **Team**, and Arabic contact pages (`اتصل` / `تواصل` / `من-نحن`).

## What It Extracts (Deduplicated Per Domain)
- **Organization metadata:** Name & postal address from JSON-LD (`Organization` / `LocalBusiness`) and `og:site_name`
- **Emails:** `mailto:` and visible emails (automatically strips junk assets, `sentry.io`, and placeholder domains)
- **Phones:** `tel:` links, JSON-LD `telephone`, and international phone numbers (8–15 digits)
- **Messaging:** WhatsApp (`wa.me`, `api.whatsapp.com`) & Telegram (`t.me`) links
- **Social Profiles:** LinkedIn, Instagram, TikTok, Facebook, YouTube

## Why Use This Actor?
- **Fast & Cheap (HTTP-only):** Zero headless browser overhead — runs in seconds.
- **Built for B2B Lead Enrichment, Agencies & MCP AI Agents:** Clean Pay-Per-Event structured JSON ready for n8n, Make, Clay, Claude, and ChatGPT.

## Input Example
```json
{
  "urls": [
    "https://apify.com",
    "https://stripe.com"
  ],
  "maxPagesPerSite": 4,
  "timeoutMs": 15000,
  "requestDelayMs": 200
}
```
