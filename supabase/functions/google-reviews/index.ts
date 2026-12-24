import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const SYNC_TTL_MS = 30 * 60 * 1000; // Auto-refresh Google Places every 30 minutes when credentials are set

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function getSecretKey(): string {
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.default) return parsed.default;
    } catch {
      // fall back to legacy service role env var
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}

interface GooglePlaceReviewV1 {
  name?: string;
  rating?: number;
  relativePublishTimeDescription?: string;
  publishTime?: string;
  text?: { text?: string };
  originalText?: { text?: string };
  authorAttribution?: {
    displayName?: string;
    uri?: string;
    photoUri?: string;
  };
}

interface NormalizedReview {
  id: string;
  author_name: string;
  author_photo: string | null;
  author_url: string | null;
  rating: number;
  text: string;
  relative_time: string;
  published_at: string | null;
  updated_at: string;
}

async function fetchFromGooglePlaces(apiKey: string, placeId: string) {
  // Places API (New) v1
  const cleanId = placeId.replace(/^places\//, '').trim();
  const v1Url = `https://places.googleapis.com/v1/places/${encodeURIComponent(cleanId)}?fields=rating,userRatingCount,googleMapsUri,reviews`;
  const v1Res = await fetch(v1Url, {
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'rating,userRatingCount,googleMapsUri,reviews',
    },
  });

  if (v1Res.ok) {
    const data = await v1Res.json();
    const nowIso = new Date().toISOString();
    const rawReviews: GooglePlaceReviewV1[] = Array.isArray(data.reviews) ? data.reviews : [];
    const normalized: NormalizedReview[] = rawReviews
      .map((r, idx) => {
        const text = (r.text?.text || r.originalText?.text || '').trim();
        const author = (r.authorAttribution?.displayName || 'Google Customer').trim();
        const pub = r.publishTime || null;
        const stableId = r.name || `${author.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${pub || idx}`;
        return {
          id: stableId,
          author_name: author,
          author_photo: r.authorAttribution?.photoUri || null,
          author_url: r.authorAttribution?.uri || null,
          rating: Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5))),
          text,
          relative_time: r.relativePublishTimeDescription || '',
          published_at: pub,
          updated_at: nowIso,
        };
      })
      .filter((r) => r.text.length > 0);

    return {
      rating: typeof data.rating === 'number' ? data.rating : null,
      totalReviews: typeof data.userRatingCount === 'number' ? data.userRatingCount : normalized.length,
      placeUrl: data.googleMapsUri || null,
      reviews: normalized,
    };
  }

  // Fallback to legacy Places Details JSON API if New API is not enabled on the key
  const legacyUrl = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${encodeURIComponent(cleanId)}&fields=rating,user_ratings_total,url,reviews&reviews_sort=newest&key=${encodeURIComponent(apiKey)}`;
  const legRes = await fetch(legacyUrl);
  if (!legRes.ok) {
    throw new Error(`Google Places API returned HTTP ${v1Res.status} / ${legRes.status}`);
  }
  const leg = await legRes.json();
  if (leg.status !== 'OK' || !leg.result) {
    throw new Error(`Google Places error: ${leg.status || 'UNKNOWN'} ${leg.error_message || ''}`.trim());
  }
  const nowIso = new Date().toISOString();
  const legReviews = Array.isArray(leg.result.reviews) ? leg.result.reviews : [];
  const normalized: NormalizedReview[] = legReviews
    .map((r: Record<string, unknown>, idx: number) => {
      const text = String(r.text || '').trim();
      const author = String(r.author_name || 'Google Customer').trim();
      const ts = typeof r.time === 'number' ? new Date(r.time * 1000).toISOString() : null;
      const stableId = `${author.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${ts || idx}`;
      return {
        id: stableId,
        author_name: author,
        author_photo: r.profile_photo_url ? String(r.profile_photo_url) : null,
        author_url: r.author_url ? String(r.author_url) : null,
        rating: Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5))),
        text,
        relative_time: String(r.relative_time_description || ''),
        published_at: ts,
        updated_at: nowIso,
      };
    })
    .filter((r: NormalizedReview) => r.text.length > 0);

  return {
    rating: typeof leg.result.rating === 'number' ? leg.result.rating : null,
    totalReviews: typeof leg.result.user_ratings_total === 'number' ? leg.result.user_ratings_total : normalized.length,
    placeUrl: leg.result.url || null,
    reviews: normalized,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const secretKey = getSecretKey();
    if (!supabaseUrl || !secretKey) {
      return json({ error: 'Supabase configuration incomplete' }, 500);
    }

    const db = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const apiKey = (Deno.env.get('GOOGLE_PLACES_API_KEY') || '').trim();
    const placeId = (Deno.env.get('GOOGLE_PLACE_ID') || '').trim();
    const hasGoogleConfig = Boolean(apiKey && placeId);

    const { data: summaryRow } = await db
      .from('google_review_summary')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    const lastSynced = summaryRow?.last_synced_at ? new Date(summaryRow.last_synced_at).getTime() : 0;
    let forceRefresh = false;
    if (req.method === 'POST') {
      try {
        const body = await req.json();
        forceRefresh = Boolean(body?.force);
      } catch {
        // ignore empty body
      }
    }

    let syncError: string | null = null;
    if (hasGoogleConfig && (forceRefresh || !lastSynced || Date.now() - lastSynced > SYNC_TTL_MS)) {
      try {
        const fetched = await fetchFromGooglePlaces(apiKey, placeId);
        if (fetched.reviews.length > 0) {
          await db.from('google_reviews').upsert(fetched.reviews, { onConflict: 'id' });
        }
        await db.from('google_review_summary').upsert({
          id: 'default',
          rating: fetched.rating,
          total_reviews: fetched.totalReviews,
          place_url: fetched.placeUrl,
          last_synced_at: new Date().toISOString(),
        }, { onConflict: 'id' });
      } catch (err) {
        syncError = err instanceof Error ? err.message : String(err);
      }
    }

    const [{ data: reviews }, { data: latestSummary }] = await Promise.all([
      db.from('google_reviews')
        .select('id, author_name, author_photo, author_url, rating, text, relative_time, published_at')
        .order('published_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(40),
      db.from('google_review_summary').select('*').eq('id', 'default').maybeSingle(),
    ]);

    return json({
      configured: hasGoogleConfig,
      syncError,
      rating: latestSummary?.rating ? Number(latestSummary.rating) : null,
      totalReviews: latestSummary?.total_reviews ?? (reviews ? reviews.length : 0),
      placeUrl: latestSummary?.place_url || null,
      lastSyncedAt: latestSummary?.last_synced_at || null,
      reviews: reviews || [],
    });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
