import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_STATUSES = [
  'pending_whatsapp',
  'confirmed',
  'in_production',
  'framed',
  'shipped',
  'delivered',
  'cancelled',
] as const;

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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

function getPublishableKey(req: Request): string {
  const raw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.default) return parsed.default;
    } catch {
      // fall back
    }
  }
  return Deno.env.get('SUPABASE_ANON_KEY') ?? req.headers.get('apikey') ?? '';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const secretKey = getSecretKey();
    const publicKey = getPublishableKey(req);
    if (!supabaseUrl || !secretKey) {
      return json({ error: 'Server configuration incomplete' }, 500);
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return json({ error: 'Authentication required' }, 401);
    }

    const supabaseAdmin = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return json({ error: 'Invalid or expired session' }, 401);
    }

    const caller = userData.user;
    if (!caller.email_confirmed_at || caller.app_metadata?.role !== 'admin') {
      return json({ error: 'Admin access required' }, 403);
    }

    // Caller-scoped client so Postgres RLS and auth.uid() audit triggers remain active
    const supabaseUser = createClient(supabaseUrl, publicKey || secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'overview');

    if (action === 'overview') {
      const [profilesRes, addressesRes, ordersRes, itemsRes, historyRes, authUsersRes] = await Promise.all([
        supabaseAdmin.from('profiles').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('addresses').select('*').order('is_default', { ascending: false }),
        supabaseAdmin.from('orders').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('order_items').select('*').order('created_at', { ascending: true }),
        supabaseAdmin.from('order_status_history').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 }),
      ]);

      if (profilesRes.error) return json({ error: profilesRes.error.message }, 400);
      if (ordersRes.error) return json({ error: ordersRes.error.message }, 400);

      const authById = new Map<string, Record<string, unknown>>();
      for (const u of authUsersRes.data?.users ?? []) {
        authById.set(u.id, {
          email_confirmed_at: u.email_confirmed_at ?? null,
          last_sign_in_at: u.last_sign_in_at ?? null,
          provider: u.app_metadata?.provider ?? 'email',
        });
      }

      const addressesByUser = new Map<string, unknown[]>();
      for (const a of addressesRes.data ?? []) {
        const list = addressesByUser.get(a.user_id) ?? [];
        list.push(a);
        addressesByUser.set(a.user_id, list);
      }

      const itemsByOrder = new Map<string, unknown[]>();
      for (const it of itemsRes.data ?? []) {
        const list = itemsByOrder.get(it.order_id) ?? [];
        list.push(it);
        itemsByOrder.set(it.order_id, list);
      }

      const historyByOrder = new Map<string, unknown[]>();
      for (const h of historyRes.data ?? []) {
        const list = historyByOrder.get(h.order_id) ?? [];
        list.push(h);
        historyByOrder.set(h.order_id, list);
      }

      const orderStatsByUser = new Map<string, { count: number; total: number }>();
      const orders = (ordersRes.data ?? []).map((o) => {
        const cur = orderStatsByUser.get(o.user_id) ?? { count: 0, total: 0 };
        cur.count += 1;
        if (o.status !== 'cancelled') cur.total += Number(o.total_inr || 0);
        orderStatsByUser.set(o.user_id, cur);
        return {
          ...o,
          items: itemsByOrder.get(o.id) ?? [],
          history: historyByOrder.get(o.id) ?? [],
        };
      });

      const customers = (profilesRes.data ?? []).map((p) => {
        const authMeta = authById.get(p.id) ?? {};
        const stats = orderStatsByUser.get(p.id) ?? { count: 0, total: 0 };
        return {
          ...p,
          ...authMeta,
          addresses: addressesByUser.get(p.id) ?? [],
          orders_count: stats.count,
          total_spent_inr: stats.total,
        };
      });

      return json({ customers, orders });
    }

    if (action === 'update-order') {
      const orderId = String(body?.orderId || '').trim();
      const status = String(body?.status || '').trim();
      const statusNote = body?.statusNote == null ? null : String(body.statusNote).trim().slice(0, 500);
      const notes = body?.notes == null ? undefined : String(body.notes).trim().slice(0, 1000);
      const deliveryFee = body?.deliveryFeeInr;

      if (!orderId) return json({ error: 'orderId is required' }, 400);
      if (!ALLOWED_STATUSES.includes(status as typeof ALLOWED_STATUSES[number])) {
        return json({ error: 'Invalid order status' }, 400);
      }

      const { data: existing, error: fetchErr } = await supabaseUser
        .from('orders')
        .select('id, subtotal_inr, delivery_fee_inr')
        .eq('id', orderId)
        .single();

      if (fetchErr || !existing) return json({ error: 'Order not found' }, 404);

      const nextFee =
        typeof deliveryFee === 'number' && Number.isFinite(deliveryFee) && deliveryFee >= 0
          ? Math.round(deliveryFee)
          : Number(existing.delivery_fee_inr || 0);

      const patch: Record<string, unknown> = {
        status,
        status_note: statusNote,
        delivery_fee_inr: nextFee,
        total_inr: Number(existing.subtotal_inr || 0) + nextFee,
      };
      if (notes !== undefined) patch.notes = notes;

      const { data: updated, error: updErr } = await supabaseUser
        .from('orders')
        .update(patch)
        .eq('id', orderId)
        .select('*')
        .single();

      if (updErr) return json({ error: updErr.message }, 400);
      return json({ order: updated });
    }

    if (action === 'delete-order') {
      const orderId = String(body?.orderId || '').trim();
      if (!orderId) return json({ error: 'orderId is required' }, 400);
      const { error: delErr } = await supabaseUser.from('orders').delete().eq('id', orderId);
      if (delErr) return json({ error: delErr.message }, 400);
      return json({ deleted: true, orderId });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
