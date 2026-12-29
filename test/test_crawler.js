import assert from 'node:assert/strict';
import {
    discoverContactLinks,
    extractContactsFromHtml,
    mergeSiteResults,
    normalizeUrl,
} from '../src/extractor.js';

const homeHtml = `
<!doctype html>
<html>
<head>
  <title>Nile Tech Solutions</title>
  <meta property="og:site_name" content="Nile Tech" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "Nile Tech Solutions LLC",
    "telephone": "+20 10 1234 5678",
    "email": "hello@niletech.io",
    "address": {
      "@type": "PostalAddress",
      "streetAddress": "Smart Village",
      "addressLocality": "Cairo",
      "addressCountry": "EG"
    }
  }
  </script>
</head>
<body>
  <a href="/contact-us">Contact Us</a>
  <a href="/من-نحن">من نحن</a>
  <a href="/assets/brochure.pdf">PDF</a>
  <a href="https://external.example.org/contact">External</a>
  <a href="https://www.linkedin.com/company/nile-tech/">LinkedIn</a>
  <img src="banner@2x.png" alt="ignore" />
  <span>bug@sentry.io</span>
</body>
</html>
`;

const contactHtml = `
<html>
<head><title>Contact - Nile Tech</title></head>
<body>
  <a href="mailto:hello@niletech.io">Duplicate Hello</a>
  <a href="mailto:sales@niletech.io">Sales</a>
  <a href="tel:+966501234567">KSA Office</a>
  <a href="https://wa.me/201012345678">WhatsApp</a>
  <a href="https://t.me/niletech">Telegram</a>
  <a href="https://www.instagram.com/niletech.io/">Instagram</a>
</body>
</html>
`;

const subLinks = discoverContactLinks(homeHtml, 'https://niletech.io/', 3);
assert.deepEqual(subLinks, ['https://niletech.io/contact-us', 'https://niletech.io/%D9%85%D9%86-%D9%86%D8%AD%D9%86']);

const homeData = extractContactsFromHtml(homeHtml);
const contactData = extractContactsFromHtml(contactHtml);

const merged = mergeSiteResults('https://niletech.io/', 'niletech.io', [
    { url: 'https://niletech.io/', data: homeData },
    { url: 'https://niletech.io/contact-us', data: contactData },
]);

assert.equal(merged.organizationName, 'Nile Tech Solutions LLC');
assert.equal(merged.address, 'Smart Village, Cairo, EG');
assert.deepEqual(merged.emails, ['hello@niletech.io', 'sales@niletech.io']);
assert.equal(merged.phones.length, 2);
assert.deepEqual(merged.whatsappLinks, ['https://wa.me/201012345678']);
assert.deepEqual(merged.telegramLinks, ['https://t.me/niletech']);
assert.equal(merged.linkedin, 'https://www.linkedin.com/company/nile-tech/');
assert.equal(merged.instagram, 'https://www.instagram.com/niletech.io/');
assert.equal(merged.pagesCrawled, 2);
assert.equal(normalizeUrl('niletech.io'), 'https://niletech.io/');

console.log('PASS: B2B contact link discovery, JSON-LD, dedup merge, and junk filtering tests passed (0 errors)');
