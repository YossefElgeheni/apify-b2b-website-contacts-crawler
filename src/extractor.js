const CONTACT_LINK_RE = /(contact|about|team|support|help|reach|connect|impressum|اتصل|تواصل|من[- ]نحن)/i;
const EXCLUDED_EMAIL_EXT = /\.(png|jpe?g|gif|webp|svg|ico|css|js|woff2?|ttf|mp4|pdf)$/i;
const EXCLUDED_EMAIL_DOMAIN = /(sentry\.io|example\.com|wixpress\.com|googleapis\.com|cloudflare\.com|w3\.org|schema\.org|github\.com|yourdomain\.com)$/i;
const EXCLUDED_ASSET_PATH = /\.(png|jpe?g|gif|webp|svg|ico|css|js|pdf|zip|mp4|woff2?|ttf)$/i;

function decodeBasicEntities(str) {
    return String(str || '')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

export function normalizeUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return null;
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        return new URL(withScheme).href;
    } catch {
        return null;
    }
}

export function discoverContactLinks(html, baseUrl, maxExtraPages = 3) {
    if (!maxExtraPages || maxExtraPages <= 0) return [];
    let base;
    try {
        base = new URL(baseUrl);
    } catch {
        return [];
    }

    const found = new Set();
    const anchorRe = /<a\s+[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;

    for (const match of String(html || '').matchAll(anchorRe)) {
        if (found.size >= maxExtraPages) break;
        const rawHref = decodeBasicEntities(match[1]);
        const linkText = decodeBasicEntities(match[2].replace(/<[^>]+>/g, ' '));
        if (/^(mailto:|tel:|javascript:|data:)/i.test(rawHref)) continue;

        let resolved;
        try {
            resolved = new URL(rawHref, base.href);
        } catch {
            continue;
        }

        if (resolved.origin !== base.origin) continue;
        if (EXCLUDED_ASSET_PATH.test(resolved.pathname)) continue;
        if (resolved.href === base.href) continue;

        let decodedPath = resolved.pathname;
        try {
            decodedPath = decodeURIComponent(resolved.pathname);
        } catch {
            // Keep raw pathname if percent-encoding is malformed
        }

        if (CONTACT_LINK_RE.test(decodedPath) || CONTACT_LINK_RE.test(linkText)) {
            resolved.hash = '';
            found.add(resolved.href);
        }
    }

    return [...found].slice(0, maxExtraPages);
}

function parseJsonLdOrganization(html) {
    let organizationName = '';
    let address = '';
    const phones = [];
    const emails = [];

    const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    for (const match of String(html || '').matchAll(scriptRe)) {
        try {
            const parsed = JSON.parse(match[1].trim());
            const items = Array.isArray(parsed)
                ? parsed
                : Array.isArray(parsed?.['@graph'])
                    ? parsed['@graph']
                    : [parsed];

            for (const item of items) {
                if (!item || typeof item !== 'object') continue;
                const typeStr = Array.isArray(item['@type'])
                    ? item['@type'].join(' ')
                    : String(item['@type'] || '');
                if (!/(Organization|LocalBusiness|Corporation|Store)/i.test(typeStr)) continue;

                if (!organizationName && typeof item.name === 'string') {
                    organizationName = decodeBasicEntities(item.name);
                }
                if (typeof item.telephone === 'string') {
                    phones.push(item.telephone);
                }
                if (typeof item.email === 'string') {
                    emails.push(item.email.replace(/^mailto:/i, '').toLowerCase());
                }
                if (!address && item.address) {
                    if (typeof item.address === 'string') {
                        address = decodeBasicEntities(item.address);
                    } else if (typeof item.address === 'object') {
                        const parts = [
                            item.address.streetAddress,
                            item.address.addressLocality,
                            item.address.addressRegion,
                            item.address.postalCode,
                            item.address.addressCountry,
                        ].filter(Boolean);
                        address = decodeBasicEntities(parts.join(', '));
                    }
                }
            }
        } catch {
            // Ignore invalid JSON-LD blocks
        }
    }

    return { organizationName, address, phones, emails };
}

function extractMeta(html, attrName, attrValue) {
    const re = new RegExp(`<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']*)["']`, 'i');
    const m = html.match(re);
    if (m) return decodeBasicEntities(m[1]);
    const reRev = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+${attrName}=["']${attrValue}["']`, 'i');
    const mRev = html.match(reRev);
    return mRev ? decodeBasicEntities(mRev[1]) : '';
}

function cleanPhone(raw) {
    const trimmed = String(raw || '').trim();
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return null;
    if (/^(\d)\1+$/.test(digits)) return null;
    return trimmed.replace(/\s+/g, ' ');
}

function extractEmails(html, extraEmails = []) {
    const found = new Set();
    const candidates = [...extraEmails];

    for (const m of html.matchAll(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi)) {
        candidates.push(m[1]);
    }
    for (const m of html.matchAll(/\b([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/g)) {
        candidates.push(m[1]);
    }

    for (const raw of candidates) {
        const email = String(raw || '').toLowerCase().trim();
        if (!email || email.length > 80) continue;
        if (EXCLUDED_EMAIL_EXT.test(email)) continue;
        const domain = email.split('@')[1] || '';
        if (!domain || EXCLUDED_EMAIL_DOMAIN.test(domain)) continue;
        found.add(email);
    }
    return [...found].slice(0, 15);
}

function extractPhones(html, extraPhones = []) {
    const found = new Set();
    const candidates = [...extraPhones];

    for (const m of html.matchAll(/tel:([+\d\s().-]{7,24})/gi)) {
        candidates.push(m[1]);
    }
    for (const m of html.matchAll(/\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g)) {
        candidates.push(m[0]);
    }

    for (const raw of candidates) {
        const cleaned = cleanPhone(raw);
        if (cleaned) found.add(cleaned);
    }
    return [...found].slice(0, 10);
}

function extractLinks(html, regex) {
    const found = new Set();
    for (const m of html.matchAll(regex)) {
        found.add(decodeBasicEntities(m[0]).replace(/[.,;]+$/, ''));
    }
    return [...found].slice(0, 10);
}

export function extractContactsFromHtml(html) {
    const safeHtml = String(html || '');
    const titleMatch = safeHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? decodeBasicEntities(titleMatch[1]) : '';
    const ogSiteName = extractMeta(safeHtml, 'property', 'og:site_name');
    const ld = parseJsonLdOrganization(safeHtml);

    const organizationName = ld.organizationName || ogSiteName || '';
    const emails = extractEmails(safeHtml, ld.emails);
    const phones = extractPhones(safeHtml, ld.phones);
    const whatsappLinks = extractLinks(
        safeHtml,
        /https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send)[^"'<>\s)]+/gi
    );
    const telegramLinks = extractLinks(
        safeHtml,
        /https?:\/\/(?:t\.me|telegram\.me)\/[a-zA-Z0-9_]{3,}\/?/gi
    );

    const socialPatterns = {
        linkedin: /https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/[a-zA-Z0-9._-]{2,}\/?/i,
        instagram: /https?:\/\/(?:www\.)?instagram\.com\/[a-zA-Z0-9._-]{2,}\/?/i,
        tiktok: /https?:\/\/(?:www\.)?tiktok\.com\/@[a-zA-Z0-9._-]{2,}\/?/i,
        facebook: /https?:\/\/(?:www\.)?facebook\.com\/[a-zA-Z0-9._-]{2,}\/?/i,
        youtube: /https?:\/\/(?:www\.)?youtube\.com\/(?:@|channel\/|c\/)[a-zA-Z0-9._-]{2,}\/?/i,
    };

    const socials = {};
    for (const [key, re] of Object.entries(socialPatterns)) {
        const m = safeHtml.match(re);
        if (m && m[0]) socials[key] = m[0];
    }

    return {
        title,
        organizationName,
        address: ld.address,
        emails,
        phones,
        whatsappLinks,
        telegramLinks,
        socials,
    };
}

export function mergeSiteResults(inputUrl, domain, pageExtractions) {
    const emails = new Set();
    const phones = new Set();
    const whatsappLinks = new Set();
    const telegramLinks = new Set();
    const crawledUrls = [];
    let organizationName = '';
    let title = '';
    let address = '';
    const socials = {
        linkedin: '',
        instagram: '',
        tiktok: '',
        facebook: '',
        youtube: '',
    };

    for (const entry of pageExtractions) {
        if (entry.url) crawledUrls.push(entry.url);
        const data = entry.data || {};
        if (!title && data.title) title = data.title;
        if (!organizationName && data.organizationName) organizationName = data.organizationName;
        if (!address && data.address) address = data.address;

        for (const e of data.emails || []) emails.add(e);
        for (const p of data.phones || []) phones.add(p);
        for (const w of data.whatsappLinks || []) whatsappLinks.add(w);
        for (const t of data.telegramLinks || []) telegramLinks.add(t);

        for (const key of Object.keys(socials)) {
            if (!socials[key] && data.socials?.[key]) {
                socials[key] = data.socials[key];
            }
        }
    }

    return {
        inputUrl,
        domain,
        organizationName,
        title,
        emails: [...emails],
        phones: [...phones],
        whatsappLinks: [...whatsappLinks],
        telegramLinks: [...telegramLinks],
        linkedin: socials.linkedin,
        instagram: socials.instagram,
        tiktok: socials.tiktok,
        facebook: socials.facebook,
        youtube: socials.youtube,
        address,
        pagesCrawled: crawledUrls.length,
        crawledUrls,
        enrichedAt: new Date().toISOString(),
    };
}
