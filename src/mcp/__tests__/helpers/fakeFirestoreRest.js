import { nativeToFirestoreValue, documentToNative } from '../../firestoreRest.js';

/**
 * Firestore REST en memoria con la semántica que usa el Worker:
 * GET / POST(documentId) / PATCH(updateMask + precondiciones) / DELETE(precondiciones) / runQuery.
 * Devuelve una función compatible con fetch para interceptar firestore.googleapis.com.
 */
export function createFakeFirestore() {
  const docs = new Map(); // path -> { fields, updateTime }
  let clock = 0;
  let autoId = 0;
  const nextTime = () => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ++clock)).toISOString().replace('Z', '000Z');

  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const error = (status, statusName) => json({ error: { code: status, status: statusName } }, status);
  const toDoc = (path, d) => ({ name: `projects/p/databases/(default)/documents/${path}`, fields: d.fields, updateTime: d.updateTime });
  const toFields = (data) => Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined).map(([k, v]) => [k, nativeToFirestoreValue(v)]));
  const matches = (data, filter) => {
    if (filter?.compositeFilter) return filter.compositeFilter.filters.every(f => matches(data, f));
    const f = filter?.fieldFilter;
    if (!f) return true;
    const target = f.value.stringValue ?? f.value.timestampValue ?? f.value.integerValue;
    const value = data[f.field.fieldPath];
    if (value == null) return false;
    if (f.op === 'GREATER_THAN_OR_EQUAL') return value >= target;
    if (f.op === 'LESS_THAN_OR_EQUAL') return value <= target;
    return f.op === 'EQUAL' && value === target;
  };

  async function fetchImpl(input, init = {}) {
    const url = new URL(String(input));
    const method = (init.method || 'GET').toUpperCase();
    const rest = decodeURIComponent(url.pathname.split('/documents')[1] || '');

    if (rest === ':commit' && method === 'POST') {
      const { writes } = JSON.parse(init.body);
      for (const write of writes) {
        const existing = docs.get((write.delete || write.update.name).split('/documents/')[1]);
        if (write.currentDocument?.exists === false && existing) return error(409, 'ALREADY_EXISTS');
        if (write.currentDocument?.updateTime && existing?.updateTime !== write.currentDocument.updateTime) return error(400, 'FAILED_PRECONDITION');
      }
      const updateTime = nextTime();
      const writeResults = writes.map(write => {
        if (write.delete) {
          docs.delete(write.delete.split('/documents/')[1]);
          return { updateTime };
        }
        const path = write.update.name.split('/documents/')[1];
        const existing = docs.get(path);
        const fields = write.updateMask ? { ...(existing?.fields || {}) } : {};
        for (const key of (write.updateMask?.fieldPaths || Object.keys(write.update.fields))) {
          if (key in write.update.fields) fields[key] = write.update.fields[key];
          else delete fields[key];
        }
        const transformResults = (write.updateTransforms || []).map(transform => {
          if (transform.setToServerValue !== 'REQUEST_TIME') throw new Error('Unsupported transform');
          return (fields[transform.fieldPath] = { timestampValue: updateTime });
        });
        docs.set(path, { fields, updateTime });
        return { updateTime, transformResults };
      });
      return json({ writeResults, commitTime: updateTime });
    }

    if (rest.endsWith(':runQuery') && method === 'POST') {
      const { structuredQuery: q } = JSON.parse(init.body);
      const collection = q.from[0].collectionId;
      const parent = rest.slice(0, -':runQuery'.length).replace(/^\//, '');
      const collectionPath = parent ? `${parent}/${collection}` : collection;
      let out = [...docs.entries()]
        .filter(([p]) => p.startsWith(`${collectionPath}/`) && p.split('/').length === collectionPath.split('/').length + 1)
        .map(([p, d]) => ({ path: p, d, data: documentToNative(toDoc(p, d)) }))
        .filter(x => matches(x.data, q.where));
      if (q.orderBy) {
        const value = (item, field) => field === '__name__' ? toDoc(item.path, item.d).name : item.data[field];
        const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
        out = out.filter(item => q.orderBy.every(order => value(item, order.field.fieldPath) != null));
        out.sort((a, b) => {
          for (const order of q.orderBy) {
            const diff = compare(value(a, order.field.fieldPath), value(b, order.field.fieldPath));
            if (diff) return order.direction === 'DESCENDING' ? -diff : diff;
          }
          return 0;
        });
        if (q.startAt) out = out.filter(item => {
          for (const [i, order] of q.orderBy.entries()) {
            const cursor = q.startAt.values[i];
            const diff = compare(value(item, order.field.fieldPath), cursor.timestampValue ?? cursor.referenceValue ?? cursor.stringValue);
            if (diff) return (order.direction === 'DESCENDING' ? -diff : diff) > 0;
          }
          return q.startAt.before;
        });
      }
      if (q.limit) out = out.slice(0, q.limit);
      return json(out.map(x => ({ document: toDoc(x.path, x.d) })));
    }

    const path = rest.replace(/^\//, '');
    const existing = docs.get(path);
    const pre = { updateTime: url.searchParams.get('currentDocument.updateTime'), exists: url.searchParams.get('currentDocument.exists') };
    const checkPre = () => {
      if (pre.updateTime && (!existing || existing.updateTime !== pre.updateTime)) return existing ? error(400, 'FAILED_PRECONDITION') : error(404, 'NOT_FOUND');
      if (pre.exists === 'true' && !existing) return error(404, 'NOT_FOUND');
      return null;
    };

    if (method === 'GET') return existing ? json(toDoc(path, existing)) : error(404, 'NOT_FOUND');

    if (method === 'POST') {
      const id = url.searchParams.get('documentId') || `auto${++autoId}`;
      const full = `${path}/${id}`;
      if (docs.has(full)) return error(409, 'ALREADY_EXISTS');
      const d = { fields: JSON.parse(init.body).fields || {}, updateTime: nextTime() };
      docs.set(full, d);
      return json(toDoc(full, d));
    }

    if (method === 'PATCH') {
      const bad = checkPre();
      if (bad) return bad;
      const mask = url.searchParams.getAll('updateMask.fieldPaths');
      const incoming = JSON.parse(init.body).fields || {};
      const fields = { ...(existing?.fields || {}) };
      for (const k of (mask.length ? mask : Object.keys(incoming))) {
        if (k in incoming) fields[k] = incoming[k]; else delete fields[k];
      }
      const d = { fields, updateTime: nextTime() };
      docs.set(path, d);
      return json(toDoc(path, d));
    }

    if (method === 'DELETE') {
      const bad = checkPre();
      if (bad) return bad;
      docs.delete(path);
      return json({});
    }

    return error(400, 'INVALID_ARGUMENT');
  }

  return {
    fetch: fetchImpl,
    get: (path) => (docs.has(path) ? documentToNative(toDoc(path, docs.get(path))) : null),
    set: (path, data) => docs.set(path, { fields: toFields(data), updateTime: nextTime() }),
    paths: () => [...docs.keys()]
  };
}
