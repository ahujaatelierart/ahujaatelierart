/* ==========================================================================
   Ahuja Atelier Art — Supabase Backend Client
   Handles authentication, session persistence, profiles, addresses,
   wishlists, WhatsApp order persistence, and verified admin operations.
   Uses ONLY the public Supabase publishable key (RLS enforced server-side).
   ========================================================================== */
(function () {
  'use strict';

  var cfg = window.SUPABASE_CONFIG || {};
  var listeners = [];
  var sb = null;

  if (window.supabase && typeof window.supabase.createClient === 'function' && cfg.url && cfg.publishableKey) {
    sb = window.supabase.createClient(cfg.url, cfg.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce'
      }
    });
  }

  var state = {
    ready: false,
    session: null,
    user: null,
    isAdmin: false,
    recoveryMode: false,
    authNotice: null,
    googleAuthEnabled: false
  };

  function isVerifiedAdmin(user) {
    return Boolean(
      user &&
      user.email_confirmed_at &&
      user.app_metadata &&
      user.app_metadata.role === 'admin'
    );
  }

  function friendlyError(err) {
    if (!err) return 'Something went wrong. Please try again.';
    var msg = String(err.message || err.error_description || err);
    if (/invalid login credentials/i.test(msg)) return 'Incorrect email or password. Please check your details and try again.';
    if (/email not confirmed/i.test(msg)) return 'Please verify your email address using the link sent to your inbox before signing in.';
    if (/user already registered/i.test(msg)) return 'An account with this email already exists. Please sign in instead.';
    if (/unsupported provider|provider is not enabled/i.test(msg)) return 'Google sign-in is not yet enabled in the studio auth settings. Please sign in with email and password.';
    if (/password should be/i.test(msg)) return 'Password must be at least 8 characters long.';
    if (/rate limit|too many requests/i.test(msg)) return 'Too many attempts. Please wait a minute and try again.';
    return msg;
  }

  function emit() {
    var snap = getSnapshot();
    listeners.slice().forEach(function (fn) {
      try { fn(snap); } catch (e) { console.error('Auth listener error', e); }
    });
  }

  function getSnapshot() {
    return {
      configured: Boolean(sb),
      ready: state.ready,
      session: state.session,
      user: state.user,
      isAdmin: state.isAdmin,
      recoveryMode: state.recoveryMode,
      authNotice: state.authNotice,
      googleAuthEnabled: state.googleAuthEnabled
    };
  }

  function applySession(session, eventName) {
    state.session = session || null;
    state.user = session && session.user ? session.user : null;
    state.isAdmin = isVerifiedAdmin(state.user);
    if (eventName === 'PASSWORD_RECOVERY') {
      state.recoveryMode = true;
    }
    if (eventName === 'SIGNED_OUT') {
      state.recoveryMode = false;
    }
  }

  function authSignature() {
    return [
      state.ready ? '1' : '0',
      state.user ? state.user.id : '',
      state.user && state.user.email_confirmed_at ? '1' : '0',
      state.isAdmin ? '1' : '0',
      state.recoveryMode ? '1' : '0'
    ].join('|');
  }

  var initPromise = null;
  function init() {
    if (initPromise) return initPromise;
    initPromise = (async function () {
      if (!sb) {
        state.ready = true;
        emit();
        return getSnapshot();
      }

      // Check auth provider availability (so Google sign-in button renders automatically once enabled)
      try {
        var settingsRes = await fetch(cfg.url + '/auth/v1/settings', {
          headers: { apikey: cfg.publishableKey }
        });
        if (settingsRes.ok) {
          var settingsJson = await settingsRes.json();
          state.googleAuthEnabled = Boolean(settingsJson && settingsJson.external && settingsJson.external.google);
        }
      } catch (e) {
        state.googleAuthEnabled = Boolean(cfg.googleAuthEnabled);
      }

      // Inspect query & hash fragments for Supabase Auth callbacks before routing
      var searchParams = new URLSearchParams(window.location.search || '');
      var rawHash = window.location.hash || '';
      var hashBody = rawHash.indexOf('#') === 0 ? rawHash.slice(1) : rawHash;
      var hashParams = (hashBody && !hashBody.startsWith('/') && hashBody.indexOf('=') > -1)
        ? new URLSearchParams(hashBody)
        : null;

      if (searchParams.get('mode') === 'reset' || (hashParams && hashParams.get('type') === 'recovery')) {
        state.recoveryMode = true;
      }

      var errDesc = searchParams.get('error_description') || (hashParams && hashParams.get('error_description'));
      if (errDesc) {
        state.authNotice = { type: 'error', text: errDesc.replace(/\+/g, ' ') };
      }

      if (hashParams && hashParams.get('access_token') && hashParams.get('refresh_token')) {
        try {
          var setRes = await sb.auth.setSession({
            access_token: hashParams.get('access_token'),
            refresh_token: hashParams.get('refresh_token')
          });
          if (setRes.data && setRes.data.session) {
            applySession(setRes.data.session, state.recoveryMode ? 'PASSWORD_RECOVERY' : 'SIGNED_IN');
            if (!state.recoveryMode && hashParams.get('type') === 'signup') {
              state.authNotice = { type: 'ok', text: 'Email verified — your account is active.' };
            }
          }
        } catch (e) {
          state.authNotice = { type: 'error', text: friendlyError(e) };
        }
        window.history.replaceState(null, '', window.location.pathname + '#/account');
      } else {
        var sesRes = await sb.auth.getSession();
        if (sesRes.data && sesRes.data.session) {
          // Verify live user status with Supabase Auth server
          var uRes = await sb.auth.getUser();
          if (uRes.data && uRes.data.user) {
            sesRes.data.session.user = uRes.data.user;
            applySession(sesRes.data.session, 'INITIAL_SESSION');
          } else {
            await sb.auth.signOut({ scope: 'local' });
            applySession(null, 'SIGNED_OUT');
          }
        }
        if (searchParams.get('code') || searchParams.get('error_description') || searchParams.get('mode')) {
          if (searchParams.get('code') && state.user && !state.recoveryMode) {
            state.authNotice = { type: 'ok', text: 'Signed in successfully.' };
          }
          var targetHash = window.location.hash && window.location.hash.startsWith('#/')
            ? window.location.hash
            : '#/account';
          window.history.replaceState(null, '', window.location.pathname + targetHash);
        }
      }

      state.ready = true;
      emit();

      sb.auth.onAuthStateChange(function (event, session) {
        var prevSig = authSignature();
        applySession(session, event);
        state.ready = true;
        // Only broadcast when user identity, admin role, verification or recovery state changed
        if (authSignature() !== prevSig) {
          emit();
        }
      });

      return getSnapshot();
    })();
    return initPromise;
  }

  function redirectBase() {
    return window.location.origin + window.location.pathname;
  }

  async function signUp(payload) {
    if (!sb) throw new Error('Supabase is not configured.');
    var res = await sb.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        emailRedirectTo: redirectBase() + '#/account',
        data: {
          full_name: (payload.fullName || '').trim(),
          phone: (payload.phone || '').trim()
        }
      }
    });
    if (res.error) throw new Error(friendlyError(res.error));
    return {
      user: res.data.user,
      session: res.data.session,
      needsVerification: !(res.data && res.data.session)
    };
  }

  async function signIn(email, password) {
    if (!sb) throw new Error('Supabase is not configured.');
    var res = await sb.auth.signInWithPassword({
      email: email.trim(),
      password: password
    });
    if (res.error) throw new Error(friendlyError(res.error));
    applySession(res.data.session, 'SIGNED_IN');
    emit();
    return res.data;
  }

  async function resendVerification(email) {
    if (!sb) throw new Error('Supabase is not configured.');
    var res = await sb.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: { emailRedirectTo: redirectBase() + '#/account' }
    });
    if (res.error) throw new Error(friendlyError(res.error));
    return true;
  }

  async function signInWithGoogle() {
    if (!sb) throw new Error('Supabase is not configured.');
    var res = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectBase() + '#/account' }
    });
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data;
  }

  async function requestPasswordReset(email) {
    if (!sb) throw new Error('Supabase is not configured.');
    var res = await sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: redirectBase() + '#/account?mode=reset'
    });
    if (res.error) throw new Error(friendlyError(res.error));
    return true;
  }

  async function updatePassword(newPassword) {
    if (!sb) throw new Error('Supabase is not configured.');
    var res = await sb.auth.updateUser({ password: newPassword });
    if (res.error) throw new Error(friendlyError(res.error));
    state.recoveryMode = false;
    if (res.data && res.data.user && state.session) {
      state.session.user = res.data.user;
      applySession(state.session, 'USER_UPDATED');
    }
    emit();
    return res.data;
  }

  async function signOut() {
    if (!sb) return;
    await sb.auth.signOut();
    state.recoveryMode = false;
    state.authNotice = null;
    applySession(null, 'SIGNED_OUT');
    emit();
  }

  async function refreshUser() {
    if (!sb || !state.session) return null;
    var prevSig = authSignature();
    var res = await sb.auth.getUser();
    if (res.error || !res.data || !res.data.user) {
      if (res.error && (res.error.status === 401 || res.error.status === 403 || /invalid|expired|jwt/i.test(String(res.error.message || '')))) {
        applySession(null, 'SIGNED_OUT');
        if (authSignature() !== prevSig) emit();
      }
      return null;
    }
    state.session.user = res.data.user;
    applySession(state.session, 'USER_UPDATED');
    if (authSignature() !== prevSig) {
      emit();
    }
    return res.data.user;
  }

  function clearNotice() {
    state.authNotice = null;
  }

  /* ---------------- Profiles ---------------- */
  async function getProfile() {
    if (!sb || !state.user) return null;
    var res = await sb
      .from('profiles')
      .select('id, email, full_name, phone, role, created_at, updated_at')
      .eq('id', state.user.id)
      .maybeSingle();
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data;
  }

  async function updateProfile(fields) {
    if (!sb || !state.user) throw new Error('Please sign in first.');
    var res = await sb
      .from('profiles')
      .update({
        full_name: (fields.full_name || '').trim(),
        phone: (fields.phone || '').trim()
      })
      .eq('id', state.user.id)
      .select('id, email, full_name, phone, role, created_at, updated_at')
      .single();
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data;
  }

  /* ---------------- Addresses ---------------- */
  async function listAddresses() {
    if (!sb || !state.user) return [];
    var res = await sb
      .from('addresses')
      .select('*')
      .eq('user_id', state.user.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data || [];
  }

  async function saveAddress(addr) {
    if (!sb || !state.user) throw new Error('Please sign in first.');
    var row = {
      user_id: state.user.id,
      label: (addr.label || 'Home').trim(),
      recipient_name: (addr.recipient_name || '').trim(),
      phone: (addr.phone || '').trim(),
      line1: (addr.line1 || '').trim(),
      line2: (addr.line2 || '').trim() || null,
      city: (addr.city || '').trim(),
      state: (addr.state || '').trim(),
      pincode: (addr.pincode || '').trim(),
      country: (addr.country || 'India').trim(),
      is_default: Boolean(addr.is_default)
    };
    var res;
    if (addr.id) {
      res = await sb
        .from('addresses')
        .update(row)
        .eq('id', addr.id)
        .eq('user_id', state.user.id)
        .select('*')
        .single();
    } else {
      res = await sb.from('addresses').insert(row).select('*').single();
    }
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data;
  }

  async function deleteAddress(id) {
    if (!sb || !state.user) throw new Error('Please sign in first.');
    var res = await sb
      .from('addresses')
      .delete()
      .eq('id', id)
      .eq('user_id', state.user.id);
    if (res.error) throw new Error(friendlyError(res.error));
    return true;
  }

  async function setDefaultAddress(id) {
    if (!sb || !state.user) throw new Error('Please sign in first.');
    var res = await sb
      .from('addresses')
      .update({ is_default: true })
      .eq('id', id)
      .eq('user_id', state.user.id)
      .select('*')
      .single();
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data;
  }

  /* ---------------- Wishlists ---------------- */
  async function listWish() {
    if (!sb || !state.user) return [];
    var res = await sb
      .from('wishlists')
      .select('product_id, product_handle, product_title, product_image, created_at')
      .eq('user_id', state.user.id)
      .order('created_at', { ascending: false });
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data || [];
  }

  async function syncWishMerge(localProducts) {
    if (!sb || !state.user) return [];
    if (Array.isArray(localProducts) && localProducts.length) {
      var rows = localProducts.map(function (p) {
        return {
          user_id: state.user.id,
          product_id: p.id,
          product_handle: p.handle || null,
          product_title: p.title || null,
          product_image: p.img || null
        };
      });
      await sb.from('wishlists').upsert(rows, {
        onConflict: 'user_id,product_id',
        ignoreDuplicates: true
      });
    }
    return listWish();
  }

  async function addWish(prod) {
    if (!sb || !state.user || !prod) return null;
    var res = await sb
      .from('wishlists')
      .upsert(
        {
          user_id: state.user.id,
          product_id: prod.id,
          product_handle: prod.handle || null,
          product_title: prod.title || null,
          product_image: prod.img || null
        },
        { onConflict: 'user_id,product_id', ignoreDuplicates: true }
      );
    if (res.error) throw new Error(friendlyError(res.error));
    return true;
  }

  async function removeWish(productId) {
    if (!sb || !state.user) return false;
    var res = await sb
      .from('wishlists')
      .delete()
      .eq('user_id', state.user.id)
      .eq('product_id', productId);
    if (res.error) throw new Error(friendlyError(res.error));
    return true;
  }

  /* ---------------- Orders ---------------- */
  async function createOrderFromItems(payload) {
    if (!sb || !state.user) throw new Error('Please sign in first.');
    var profile = null;
    try { profile = await getProfile(); } catch (e) {}

    var orderInsert = {
      user_id: state.user.id,
      channel: payload.channel || 'whatsapp',
      customer_name: (payload.customerName || (profile && profile.full_name) || state.user.user_metadata?.full_name || '').trim() || null,
      customer_phone: (payload.customerPhone || (profile && profile.phone) || (payload.address && payload.address.phone) || '').trim() || null,
      customer_email: state.user.email || (profile && profile.email) || null,
      shipping_address: payload.address || null,
      notes: (payload.notes || '').trim() || null,
      status_note: 'Order placed via WhatsApp',
      whatsapp_message: payload.whatsappMessage || null
    };

    var orderRes = await sb.from('orders').insert(orderInsert).select('*').single();
    if (orderRes.error) throw new Error(friendlyError(orderRes.error));
    var order = orderRes.data;

    var itemRows = (payload.items || []).map(function (it) {
      return {
        order_id: order.id,
        user_id: state.user.id,
        product_id: it.productId,
        product_handle: it.productHandle || null,
        product_title: it.productTitle,
        product_image: it.productImage || null,
        orientation: it.orientation || 'portrait',
        size_label: it.sizeLabel,
        frame_id: it.frameId,
        frame_name: it.frameName,
        quantity: it.quantity || 1,
        unit_price_inr: it.unitPriceInr || 0
      };
    });

    if (itemRows.length) {
      var itemsRes = await sb.from('order_items').insert(itemRows);
      if (itemsRes.error) {
        await sb.from('orders').delete().eq('id', order.id);
        throw new Error(friendlyError(itemsRes.error));
      }
    }

    var fullRes = await sb
      .from('orders')
      .select('*, order_items(*), order_status_history(*)')
      .eq('id', order.id)
      .single();
    if (fullRes.error) return order;
    return fullRes.data;
  }

  async function listMyOrders() {
    if (!sb || !state.user) return [];
    var res = await sb
      .from('orders')
      .select('*, order_items(*), order_status_history(*)')
      .eq('user_id', state.user.id)
      .order('created_at', { ascending: false });
    if (res.error) throw new Error(friendlyError(res.error));
    return res.data || [];
  }

  /* ---------------- Admin Edge Function ---------------- */
  async function invokeAdmin(body) {
    if (!sb || !state.session) throw new Error('Authentication required.');
    var res = await sb.functions.invoke('admin-api', {
      body: body,
      headers: { Authorization: 'Bearer ' + state.session.access_token }
    });
    if (res.error) {
      var detail = res.error.message || 'Admin request failed';
      try {
        if (res.error.context && typeof res.error.context.json === 'function') {
          var parsed = await res.error.context.json();
          if (parsed && parsed.error) detail = parsed.error;
        }
      } catch (e) {}
      throw new Error(detail);
    }
    if (res.data && res.data.error) throw new Error(res.data.error);
    return res.data;
  }

  async function getGoogleReviews(forceRefresh) {
    if (!cfg.url || !cfg.publishableKey) {
      return { configured: false, rating: null, totalReviews: 0, reviews: [] };
    }
    try {
      var res = await fetch(cfg.url.replace(/\/$/, '') + '/functions/v1/google-reviews', {
        method: forceRefresh ? 'POST' : 'GET',
        headers: {
          apikey: cfg.publishableKey,
          'Content-Type': 'application/json'
        },
        body: forceRefresh ? JSON.stringify({ force: true }) : undefined
      });
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      // Fallback to direct table read below
    }
    if (!sb) return { configured: false, rating: null, totalReviews: 0, reviews: [] };
    var [revRes, sumRes] = await Promise.all([
      sb.from('google_reviews')
        .select('id, author_name, author_photo, author_url, rating, text, relative_time, published_at')
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(40),
      sb.from('google_review_summary').select('*').eq('id', 'default').maybeSingle()
    ]);
    var list = (!revRes.error && revRes.data) ? revRes.data : [];
    var sum = (!sumRes.error && sumRes.data) ? sumRes.data : null;
    return {
      configured: Boolean(sum && sum.last_synced_at),
      rating: sum && sum.rating ? Number(sum.rating) : null,
      totalReviews: sum && sum.total_reviews ? sum.total_reviews : list.length,
      placeUrl: sum && sum.place_url ? sum.place_url : null,
      lastSyncedAt: sum && sum.last_synced_at ? sum.last_synced_at : null,
      reviews: list
    };
  }

  window.AASupabase = {
    init: init,
    getState: getSnapshot,
    onChange: function (fn) {
      listeners.push(fn);
      return function () {
        var i = listeners.indexOf(fn);
        if (i > -1) listeners.splice(i, 1);
      };
    },
    clearNotice: clearNotice,
    signUp: signUp,
    signIn: signIn,
    resendVerification: resendVerification,
    signInWithGoogle: signInWithGoogle,
    requestPasswordReset: requestPasswordReset,
    updatePassword: updatePassword,
    signOut: signOut,
    refreshUser: refreshUser,
    getProfile: getProfile,
    updateProfile: updateProfile,
    listAddresses: listAddresses,
    saveAddress: saveAddress,
    deleteAddress: deleteAddress,
    setDefaultAddress: setDefaultAddress,
    listWish: listWish,
    syncWishMerge: syncWishMerge,
    addWish: addWish,
    removeWish: removeWish,
    createOrderFromItems: createOrderFromItems,
    listMyOrders: listMyOrders,
    getGoogleReviews: getGoogleReviews,
    adminOverview: function () { return invokeAdmin({ action: 'overview' }); },
    adminUpdateOrder: function (payload) {
      return invokeAdmin(Object.assign({ action: 'update-order' }, payload));
    },
    adminDeleteOrder: function (orderId) {
      return invokeAdmin({ action: 'delete-order', orderId: orderId });
    }
  };
})();
