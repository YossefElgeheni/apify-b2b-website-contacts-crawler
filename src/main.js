import { Actor, log } from 'apify';
import {
    discoverContactLinks,
    extractContactsFromHtml,
    mergeSiteResults,
    normalizeUrl,
} from './extractor.js';

const USER_AGENT =
    'Mozilla/5.0 (compatible; ElgeheniContactsCrawler/1.0; +https://apify.com)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchHtml(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
            },
            redirect: 'follow',
            signal: controller.signal,
        });
        if (!res.ok) {
            log.warning(`HTTP ${res.status} for ${url}`);
            return null;
        }
        return await res.text();
    } catch (err) {
        log.warning(`Request failed for ${url}: ${err.message}`);
        return null;
    } finally {
        clearTimeout(timer);
    }
}

await Actor.init();

try {
    const input = (await Actor.getInput()) ?? {};
    const {
        urls = [],
        maxPagesPerSite = 4,
        timeoutMs = 15000,
        requestDelayMs = 200,
    } = input;

    if (!Array.isArray(urls) || urls.length === 0) {
        throw new Error('Input "urls" must be a non-empty array of website URLs.');
    }

    const targets = urls
        .map((u) => normalizeUrl(u))
        .filter(Boolean)
        .slice(0, 500);

    let enrichedCount = 0;

    for (let i = 0; i < targets.length; i++) {
        const startUrl = targets[i];
        const domain = new URL(startUrl).hostname.replace(/^www\./i, '');
        log.info(`[${i + 1}/${targets.length}] Crawling ${domain} (max ${maxPagesPerSite} pages)`);

        const pageExtractions = [];
        const homeHtml = await fetchHtml(startUrl, timeoutMs);

        if (homeHtml) {
            pageExtractions.push({
                url: startUrl,
                data: extractContactsFromHtml(homeHtml),
            });

            const extraLimit = Math.max(0, maxPagesPerSite - 1);
            const subLinks = discoverContactLinks(homeHtml, startUrl, extraLimit);

            for (const subUrl of subLinks) {
                if (requestDelayMs > 0) await sleep(requestDelayMs);
                const subHtml = await fetchHtml(subUrl, timeoutMs);
                if (subHtml) {
                    pageExtractions.push({
                        url: subUrl,
                        data: extractContactsFromHtml(subHtml),
                    });
                }
            }
        }

        const record = mergeSiteResults(startUrl, domain, pageExtractions);
        await Actor.pushData(record);

        if (typeof Actor.charge === 'function') {
            try {
                await Actor.charge({ eventName: 'domain-enriched', count: 1 });
            } catch (chargeErr) {
                log.debug(`PPE charge skipped/unavailable: ${chargeErr.message}`);
            }
        }

        enrichedCount += 1;
        if (requestDelayMs > 0 && i < targets.length - 1) {
            await sleep(requestDelayMs);
        }
    }

    log.info(`Done. Enriched ${enrichedCount} domain(s).`);
} finally {
    await Actor.exit();
}
