// Supabase PostgreSQL adapter for the existing SkillBeacon route contract.
// All database traffic goes through Supabase's HTTPS Data API; no MongoDB driver,
// SRV DNS lookup, direct PostgreSQL port, or IP allowlist is required.
const { createClient } = require('@supabase/supabase-js');

let client;

function initSupabase(url, secretKey) {
  client = createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  return client;
}

function requireClient() {
  if (!client) throw new Error('Supabase client is not initialized');
  return client;
}

function applyFilter(query, filter = {}) {
  for (const [field, value] of Object.entries(filter || {})) {
    // $or is intentionally handled in findOne(), rather than interpolating
    // user-controlled values into PostgREST's raw .or() filter syntax.
    if (field === '$or') continue;

    if (value && typeof value === 'object' && !Array.isArray(value) && '$in' in value) {
      query = query.in(field, value.$in);
    } else if (value === null) {
      query = query.is(field, null);
    } else {
      query = query.eq(field, value instanceof Date ? value.toISOString() : value);
    }
  }
  return query;
}

function applyProjection(rows, options = {}) {
  const projection = options.projection;
  if (!projection) return rows;

  const excluded = Object.entries(projection)
    .filter(([, include]) => include === 0)
    .map(([key]) => key);
  const included = Object.entries(projection)
    .filter(([, include]) => include === 1)
    .map(([key]) => key);

  return rows.map((row) => {
    if (included.length) {
      return Object.fromEntries(included.filter((key) => key in row).map((key) => [key, row[key]]));
    }
    const result = { ...row };
    for (const key of excluded) delete result[key];
    return result;
  });
}

function throwQueryError(table, action, error) {
  if (!error) return;
  const message = error.message || String(error);
  const hint = error.code === 'PGRST205' || error.code === '42P01'
    ? ' Run the included supabase-setup.sql in your Supabase SQL Editor.'
    : '';
  throw new Error(`Supabase ${table} ${action} failed: ${message}.${hint}`);
}

const db = {
  async command() {
    // This checks the actual schema/table and credentials. The SQL setup must be
    // applied once before the backend starts.
    const { error } = await requireClient().from('zones').select('name').limit(1);
    if (error) {
      throwQueryError('zones', 'connection/schema check', error);
    }
    return { ok: 1 };
  },

  collection(table) {
    const supabase = requireClient();

    return {
      find(filter = {}, options = {}) {
        return {
          async toArray() {
            let query = supabase.from(table).select('*');
            query = applyFilter(query, filter);
            const { data, error } = await query;
            throwQueryError(table, 'query', error);
            return applyProjection(data || [], options);
          },
        };
      },

      async findOne(filter = {}, options = {}) {
        const { $or: orConditions, ...remainingFilter } = filter || {};

        // Safe and simple OR support for registration duplicate checks.
        // Only the fields usn/email are used by this project. Every branch is
        // sent as a normal typed SDK filter, never as raw query text.
        const branches = Array.isArray(orConditions) && orConditions.length
          ? orConditions.map((condition) => ({ ...remainingFilter, ...condition }))
          : [remainingFilter];

        for (const branch of branches) {
          let query = supabase.from(table).select('*');
          query = applyFilter(query, branch).limit(1);
          const { data, error } = await query;
          throwQueryError(table, 'lookup', error);
          const rows = applyProjection(data || [], options);
          if (rows.length) return rows[0];
        }
        return null;
      },

      async insertOne(document) {
        const { data, error } = await supabase.from(table).insert(document).select('*').single();
        throwQueryError(table, 'insert', error);
        return {
          acknowledged: true,
          insertedId: data?._id || data?.name || null,
          document: data,
        };
      },

      async insertMany(documents) {
        const { data, error } = await supabase.from(table).insert(documents).select('*');
        throwQueryError(table, 'bulk insert', error);
        return { acknowledged: true, insertedCount: (data || []).length, documents: data || [] };
      },

      async updateOne(filter, update) {
        const payload = update && update.$set ? update.$set : update;
        let query = supabase.from(table).update(payload);
        query = applyFilter(query, filter);
        const { data, error } = await query.select('*');
        throwQueryError(table, 'update', error);
        return {
          acknowledged: true,
          matchedCount: (data || []).length,
          modifiedCount: (data || []).length,
        };
      },
    };
  },
};

module.exports = { initSupabase, db };
