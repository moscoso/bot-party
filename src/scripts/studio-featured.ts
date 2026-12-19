import { existsSync, readFileSync } from 'node:fs';

// The producer marks full 3D games on the studio front page. Runtime alone
// can't distinguish a complete game from an extended technical experiment.
export function featuredMatches(html:string) {
    const matches = new Map<string,string>();
    for (const section of html.matchAll(/<section\b[^>]*\bdata-full-match\b[^>]*>([\s\S]*?)<\/section>/g)) {
        const title = section[1].match(/<h1>([^<>]+)<\/h1>/)?.[1];
        const asset = section[1].match(/<video\b[^>]*\ssrc="\/(archive\/[a-z0-9-]+)\.mp4"/)?.[1];
        if (title && asset) matches.set(asset,title);
    }
    return matches;
}

export const featured = featuredMatches(existsSync('studio/index.html') ? readFileSync('studio/index.html','utf8') : '');
