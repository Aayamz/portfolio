export const prerender = false;

const CHANNEL_ID = 'UCHrrZjLmFp8bIDKBsSOneQw';
const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// RSS lists every upload, long-form included. A Short is the only kind
// with a vertical oardefault poster (verified: 200 for ep01/ep02, 404 for
// a long-form video), so that doubles as the Shorts filter and the poster.
async function isShort(id: string) {
  try {
    const res = await fetch(`https://i.ytimg.com/vi/${id}/oardefault.jpg`, { method: 'HEAD' });
    return res.ok;
  } catch {
    return false;
  }
}

// Latest Shorts from the public YouTube RSS feed, cached at the edge for
// an hour so a new Short appears on the portfolio with no redeploy.
export async function GET() {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`);
    if (!res.ok) throw new Error(`RSS ${res.status}`);
    const xml = await res.text();
    const uploads = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
      .slice(0, 12)
      .flatMap(([, entry]) => {
        const id = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
        if (!id) return [];
        return [{
          youtubeId: id,
          title: decode(entry.match(/<title>([^<]+)<\/title>/)?.[1] ?? 'Latest video'),
          published: entry.match(/<published>([^<]+)<\/published>/)?.[1] ?? '',
          description: decode(entry.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1] ?? ''),
          poster: `https://i.ytimg.com/vi/${id}/oardefault.jpg`,
          url: `https://www.youtube.com/shorts/${id}`,
        }];
      });
    const flags = await Promise.all(uploads.map((v) => isShort(v.youtubeId)));
    const videos = uploads.filter((_, i) => flags[i]);
    return new Response(JSON.stringify({ videos }), {
      headers: {
        'content-type': 'application/json',
        'cache-control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch {
    return new Response(JSON.stringify({ videos: [] }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=300' },
    });
  }
}
