/**
 * Zenith MCP Firestore REST Client (Compatible con Cloudflare Workers & Node.js)
 * Realiza consultas autenticadas mediante OAuth2 Access Token directamente a la REST API v1.
 * Maneja conversión bidireccional entre JSON nativo y Firestore Value Types.
 */

export function nativeToFirestoreValue(val) {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: val.toString() };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    // Si coincide con ISO 8601 timestamp exacto
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(val)) {
      return { timestampValue: val };
    }
    return { stringValue: val };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map(nativeToFirestoreValue)
      }
    };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = nativeToFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function firestoreValueToNative(val) {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return parseInt(val.integerValue, 10);
  if ('doubleValue' in val) return parseFloat(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const values = val.arrayValue?.values || [];
    return values.map(firestoreValueToNative);
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const res = {};
    for (const [k, v] of Object.entries(fields)) {
      res[k] = firestoreValueToNative(v);
    }
    return res;
  }
  return null;
}

export function documentToNative(doc) {
  if (!doc || !doc.fields) return null;
  const data = {};
  for (const [k, v] of Object.entries(doc.fields)) {
    data[k] = firestoreValueToNative(v);
  }
  const id = doc.name ? doc.name.split('/').pop() : null;
  return { id, ...data };
}

export class FirestoreRestClient {
  /**
   * @param {Object} options
   * @param {string} options.projectId
   * @param {Function|string} options.getAccessToken - async func or string token
   * @param {string} [options.database='(default)']
   * @param {Function} [options.fetchFn=fetch]
   */
  constructor({ projectId, getAccessToken, database = '(default)', fetchFn = fetch }) {
    this.projectId = projectId;
    this.getAccessToken = typeof getAccessToken === 'function' ? getAccessToken : async () => getAccessToken;
    this.database = database;
    this.fetch = fetchFn;
    this.baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${database}/documents`;
  }

  async _headers() {
    const token = await this.getAccessToken();
    return {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    };
  }

  /**
   * Nombre completo de recurso de un documento (necesario para cursores __name__).
   */
  documentName(path) {
    return `projects/${this.projectId}/databases/${this.database}/documents/${path.replace(/^\//, '')}`;
  }

  /**
   * Obtiene un documento por su ruta relativa (ej: 'user_settings/uid123')
   */
  async getDocument(path) {
    const url = `${this.baseUrl}/${path.replace(/^\//, '')}`;
    const headers = await this._headers();
    const res = await this.fetch(url, { headers });
    if (res.status === 404) return null;
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore GET ${path} failed (${res.status}): ${errText}`);
    }
    const doc = await res.json();
    return documentToNative(doc);
  }

  /**
   * Ejecuta una consulta estructurada sobre una colección
   */
  async runQuery({ parent = '', collectionId, where = null, orderBy = null, limit = null, startAt = null }) {
    const parentPath = parent ? `/${parent.replace(/^\//, '')}` : '';
    const url = `${this.baseUrl}${parentPath}:runQuery`;
    const headers = await this._headers();

    const structuredQuery = {
      from: [{ collectionId }]
    };

    if (where) {
      structuredQuery.where = where;
    }

    if (orderBy) {
      structuredQuery.orderBy = Array.isArray(orderBy) ? orderBy : [orderBy];
    }

    if (typeof limit === 'number' && limit > 0) {
      structuredQuery.limit = limit;
    }

    if (startAt) {
      structuredQuery.startAt = startAt;
    }

    const res = await this.fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ structuredQuery })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore runQuery failed (${res.status}): ${errText}`);
    }

    const list = await res.json();
    const results = [];
    if (Array.isArray(list)) {
      for (const item of list) {
        if (item.document) {
          results.push(documentToNative(item.document));
        }
      }
    }
    return results;
  }

  /**
   * Crea un documento con ID automático o especificado
   */
  async createDocument(collectionPath, data, documentId = null) {
    const cleanPath = collectionPath.replace(/^\//, '');
    let url = `${this.baseUrl}/${cleanPath}`;
    if (documentId) {
      url += `?documentId=${encodeURIComponent(documentId)}`;
    }

    const headers = await this._headers();
    const fields = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) {
        fields[k] = nativeToFirestoreValue(v);
      }
    }

    const res = await this.fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ fields })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore CREATE ${collectionPath} failed (${res.status}): ${errText}`);
    }

    const doc = await res.json();
    return documentToNative(doc);
  }

  /**
   * Actualiza un documento con máscara de campos específica o upsert
   */
  async patchDocument(path, data, updateMask = null) {
    const cleanPath = path.replace(/^\//, '');
    let url = `${this.baseUrl}/${cleanPath}`;

    const maskKeys = updateMask || Object.keys(data);
    const maskParams = maskKeys.map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
    if (maskParams) {
      url += `?${maskParams}`;
    }

    const headers = await this._headers();
    const fields = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) {
        fields[k] = nativeToFirestoreValue(v);
      }
    }

    const res = await this.fetch(url, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Firestore PATCH ${path} failed (${res.status}): ${errText}`);
    }

    const doc = await res.json();
    return documentToNative(doc);
  }
}
