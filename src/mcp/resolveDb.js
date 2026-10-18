import { GoogleAuthClient } from './googleAuth.js';
import { FirestoreRestClient } from './firestoreRest.js';

export function resolveDb(env) {
  const serviceAccount = env.FIREBASE_SERVICE_ACCOUNT
    ? (typeof env.FIREBASE_SERVICE_ACCOUNT === 'string'
      ? JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) : env.FIREBASE_SERVICE_ACCOUNT)
    : null;
  const projectId = serviceAccount?.project_id || env.FIREBASE_PROJECT_ID || 'zenithfit-gym';
  const client = serviceAccount ? new GoogleAuthClient(serviceAccount) : null;
  const getAccessToken = client ? () => client.getAccessToken() : () => Promise.resolve(env.FIREBASE_AUTH_TOKEN || '');
  return { db: new FirestoreRestClient({ projectId, getAccessToken }), projectId };
}
