/**
 * Zenith MCP Firestore REST Client (Compatible con Cloudflare Workers & Node.js)
 * Realiza consultas autenticadas mediante OAuth2 Access Token directamente a la REST API v1.
 * Maneja conversi�n bidireccional entre JSON nativo y Firestore Value Types.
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
  // Los ejercicios antiguos guardaban la identidad del catálogo en `id`.
  if (doc.name?.includes('/documents/custom_exercises/') && !data.exerciseId && data.id) data.exerciseId = data.id;
  return { ...data, id };
}

/** Error de Firestore REST con c�digo tipado (NOT_FOUND, ALREADY_EXISTS, PRECONDITION_FAILED...). */
export class FirestoreRestError extends Error {
  constructor(message, { status, code }) {
    super(message);
    this.name = 'FirestoreRestError';
    this.status = status;
    this.code = code;
  }
}

async function toRestError(res, label) {
  const errText = await res.text();
  let code = 'UNKNOWN';
  try {
    code = JSON.parse(errText)?.error?.status || code;
  } catch {
    // cuerpo no JSON
  }
  if (res.status === 404) code = 'NOT_FOUND';
  if (res.status === 409 && code === 'UNKNOWN') code = 'ALREADY_EXISTS';
  if (code === 'FAILED_PRECONDITION' || code === 'ABORTED') code = 'PRECONDITION_FAILED';
  return new FirestoreRestError(`${label} failed (${res.status}): ${errText}`, { status: res.status, code });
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
    // En Workers, llamar al fetch nativo como método (this.fetch) lanza "Illegal invocation".
    this.fetch = (...args) => fetchFn(...args);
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
   * Igual que getDocument pero devuelve tambi�n updateTime (para escrituras condicionales).
   * @returns {Promise<{ data: Object, updateTime: string } | null>}
   */
  async getDocumentWithMeta(path) {
    const url = `${this.baseUrl}/${path.replace(/^\//, '')}`;
    const headers = await this._headers();
    const res = await this.fetch(url, { headers });
    if (res.status === 404) return null;
    if (!res.ok) throw await toRestError(res, `Firestore GET ${path}`);
    const doc = await res.json();
    return { data: documentToNative(doc), updateTime: doc.updateTime || null };
  }

  /**
   * Ejecuta una consulta estructurada sobre una colecci�n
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
   * Crea un documento con ID autom�tico o especificado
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
      throw await toRestError(res, `Firestore CREATE ${collectionPath}`);
    }

    const doc = await res.json();
    return documentToNative(doc);
  }

  /**
   * Actualiza un documento con m�scara de campos espec�fica o upsert
   */
  /**
   * @param {Object} [preconditions]
   * @param {boolean} [preconditions.mustExist] - falla (NOT_FOUND) en vez de crear el documento
   * @param {string} [preconditions.updateTime] - falla (PRECONDITION_FAILED) si el documento cambi�
   */
  async patchDocument(path, data, updateMask = null, preconditions = {}) {
    const cleanPath = path.replace(/^\//, '');
    let url = `${this.baseUrl}/${cleanPath}`;

    const maskKeys = updateMask || Object.keys(data);
    const params = maskKeys.map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`);
    if (preconditions.updateTime) {
      params.push(`currentDocument.updateTime=${encodeURIComponent(preconditions.updateTime)}`);
    } else if (preconditions.mustExist) {
      params.push('currentDocument.exists=true');
    }
    if (params.length) {
      url += `?${params.join('&')}`;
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
      throw await toRestError(res, `Firestore PATCH ${path}`);
    }

    const doc = await res.json();
    return documentToNative(doc);
  }

  /** Escritura condicional con timestamps del servidor; devuelve los campos escritos. */
  async commitDocument(path, data, updateMask, preconditions, serverTimestampFields) {
    const fields = Object.fromEntries(Object.entries(data)
      .filter(([key, value]) => value !== undefined && !serverTimestampFields.includes(key))
      .map(([key, value]) => [key, nativeToFirestoreValue(value)]));
    const write = {
      update: { name: this.documentName(path), fields },
      updateMask: { fieldPaths: updateMask.filter(key => !serverTimestampFields.includes(key)) },
      currentDocument: preconditions,
      updateTransforms: serverTimestampFields.map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' }))
    };
    const res = await this.fetch(`${this.baseUrl}:commit`, {
      method: 'POST', headers: await this._headers(), body: JSON.stringify({ writes: [write] })
    });
    if (!res.ok) throw await toRestError(res, `Firestore COMMIT ${path}`);
    const result = await res.json();
    const transformed = Object.fromEntries(serverTimestampFields.map((key, i) =>
      [key, firestoreValueToNative(result.writeResults[0].transformResults[i])]));
    return { ...data, ...transformed, id: path.split('/').pop() };
  }

  /** Plan y versiones se publican juntos, con control de concurrencia. */
  async commitPlanWrites(operations) {
    const writes = operations.map(({ path, data, preconditions }) => data === null
      ? { delete: this.documentName(path), ...(preconditions ? { currentDocument: preconditions } : {}) }
      : { update: { name: this.documentName(path), fields: Object.fromEntries(Object.entries(data)
        .filter(([, value]) => value !== undefined).map(([key, value]) => [key, nativeToFirestoreValue(value)])) },
        ...(preconditions ? { currentDocument: preconditions } : {}) });
    const res = await this.fetch(`${this.baseUrl}:commit`, {
      method: 'POST', headers: await this._headers(), body: JSON.stringify({ writes })
    });
    if (!res.ok) throw await toRestError(res, 'Firestore COMMIT plan');
  }

  /** Alta atómica de varios días con timestamps del servidor; ningún alta parcial. */
  async createDocumentsAtomically(documents) {
    const timestamps = ['createdAt', 'updatedAt'];
    const writes = documents.map(({ path, data }) => ({
      update: { name: this.documentName(path), fields: Object.fromEntries(Object.entries(data)
        .filter(([key, value]) => value !== undefined && !timestamps.includes(key))
        .map(([key, value]) => [key, nativeToFirestoreValue(value)])) },
      currentDocument: { exists: false },
      updateTransforms: timestamps.map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' }))
    }));
    const res = await this.fetch(`${this.baseUrl}:commit`, { method: 'POST', headers: await this._headers(), body: JSON.stringify({ writes }) });
    if (!res.ok) throw await toRestError(res, 'Firestore COMMIT protecciones');
    const result = await res.json();
    return documents.map(({ path, data }, index) => ({ ...data, id: path.split('/').pop(),
      ...Object.fromEntries(timestamps.map((key, i) => [key, firestoreValueToNative(result.writeResults[index].transformResults[i])])) }));
  }

  /** Borra solo la versión indicada cuando se proporciona preconditions.updateTime. */
  async deleteDocument(path, preconditions = {}) {
    let url = `${this.baseUrl}/${path.replace(/^\//, '')}`;
    if (preconditions.updateTime) {
      url += `?currentDocument.updateTime=${encodeURIComponent(preconditions.updateTime)}`;
    } else if (preconditions.mustExist) {
      url += '?currentDocument.exists=true';
    }
    const headers = await this._headers();
    const res = await this.fetch(url, { method: 'DELETE', headers });
    if (!res.ok) throw await toRestError(res, `Firestore DELETE ${path}`);
    return true;
  }
}

