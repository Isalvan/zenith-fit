/**
 * Plan semanal y plantillas (weekly_plans/{uid}, weekly_templates ↔ /zenith/plan, /zenith/plan-templates).
 *
 * Un cambio del plan puede quedar pendiente hasta el lunes siguiente (pendingPlan) y cada
 * cambio guarda su versión. La decisión (decideWeeklyPlanChange) es la misma con las dos
 * fuentes: con la API se envía como `effective_from` y el backend guarda pendiente e historial.
 */
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, query, runTransaction, serverTimestamp, where,
} from 'firebase/firestore';
import { db } from '../../firebase';
import { isApiMode } from '../source';
import { api } from '../api/client';
import { planFromApi, planToApi, planVersionFromApi, templateFromApi } from '../api/mappers';
import { invalidate, subscribeResource } from '../api/live';
import { BASELINE_MONDAY, baselineWeeklyPlan, currentWeeklyPlan, decideWeeklyPlanChange } from '../../utils/weeklyPlanVersions';
import { normalizeWeeklyPlan } from '../../utils/routineUtils';
import { toMadridDateId } from '../../utils/dateUtils';

async function loadApiPlan() {
  const res = await api.get('/zenith/plan');
  const data = res?.data;
  // Sin plan guardado la API devuelve uno por defecto sin fecha: para la interfaz es «sin plan», como en Firestore.
  if (!data || (data.updated_at === null && !data.pending)) return null;
  return planFromApi(data);
}

/** Historial del plan (forma de versions/ en Firestore: id = lunes de entrada en vigor). */
export async function listPlanVersions() {
  const res = await api.get('/zenith/plan/versions');
  return (res?.data || []).map(planVersionFromApi);
}

/** onData recibe el documento del plan (forma de Firestore) o null si no hay. */
export function subscribePlan(uid, onData, onError) {
  if (isApiMode()) return subscribeResource(['plan', 'routines'], loadApiPlan, onData, onError);
  return onSnapshot(doc(db, 'weekly_plans', uid), (snapshot) => onData(snapshot.exists() ? snapshot.data() : null), onError);
}

export async function getPlan(uid) {
  if (isApiMode()) return loadApiPlan();
  const snap = await getDoc(doc(db, 'weekly_plans', uid));
  return snap.exists() ? snap.data() : null;
}

/** Firestore: pasa a vigente un pendingPlan cuya fecha ya llegó. */
export async function activateDuePendingPlan(uid) {
  if (isApiMode()) return;
  const ref = doc(db, 'weekly_plans', uid);
  await runTransaction(db, async (transaction) => {
    const fresh = await transaction.get(ref);
    const value = fresh.data();
    if (value?.pendingPlan?.effectiveFrom <= toMadridDateId(new Date())) {
      transaction.set(ref, { ...currentWeeklyPlan(value), updatedAt: serverTimestamp() });
    }
  });
}

export async function savePlan(uid, newPlan) {
  if (isApiMode()) {
    const current = await loadApiPlan();
    const decision = decideWeeklyPlanChange(current, newPlan);
    await api.put('/zenith/plan', planToApi(decision.plan, { effectiveFrom: decision.effectiveFrom }));
    invalidate('plan');
    return;
  }
  const planRef = doc(db, 'weekly_plans', uid);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(planRef);
    const baselineRef = doc(planRef, 'versions', BASELINE_MONDAY);
    const baseline = await transaction.get(baselineRef);
    const history = baseline.exists() ? null : await getDocs(query(collection(planRef, 'versions'), limit(1)));
    const data = snapshot.data();
    const decision = decideWeeklyPlanChange(data, newPlan);
    if (!baseline.exists() && history.empty) transaction.set(baselineRef, { ...baselineWeeklyPlan(data), createdAt: serverTimestamp() });
    const oldPending = data?.pendingPlan;
    if (oldPending && oldPending.effectiveFrom > toMadridDateId(new Date()) && oldPending.effectiveFrom !== decision.effectiveFrom) {
      transaction.delete(doc(planRef, 'versions', oldPending.effectiveFrom));
    }
    transaction.set(planRef, { ...decision.document, updatedAt: serverTimestamp() });
    transaction.set(doc(planRef, 'versions', decision.effectiveFrom), { ...decision.plan, createdAt: serverTimestamp() });
  });
}

export async function discardPendingPlan(uid) {
  if (isApiMode()) {
    await api.delete('/zenith/plan/pending');
    invalidate('plan');
    return;
  }
  const ref = doc(db, 'weekly_plans', uid);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data();
    if (!data?.pendingPlan || data.pendingPlan.effectiveFrom <= toMadridDateId(new Date())) return;
    transaction.delete(doc(ref, 'versions', data.pendingPlan.effectiveFrom));
    transaction.set(ref, { ...normalizeWeeklyPlan(data), updatedAt: serverTimestamp() });
  });
}

/* ─── Plantillas ───────────────────────────────────────────────────── */

async function loadApiTemplates() {
  const res = await api.get('/zenith/plan-templates', { include: 'weeks' });
  return (res?.data || []).map(templateFromApi);
}

export async function listTemplates(uid) {
  if (isApiMode()) return loadApiTemplates();
  const snap = await getDocs(query(collection(db, 'weekly_templates'), where('userId', '==', uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export function subscribeTemplates(uid, onData, onError) {
  if (isApiMode()) return subscribeResource(['plan_templates', 'routines'], loadApiTemplates, onData, onError);
  const q = query(collection(db, 'weekly_templates'), where('userId', '==', uid));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);
}

export async function createTemplate(uid, { name, weeksCount, weeks }) {
  if (isApiMode()) {
    const plan = planToApi({ weeksCount, weeks });
    await api.post('/zenith/plan-templates', { name: String(name).trim().slice(0, 160), weeks_count: plan.weeks_count, weeks: plan.weeks, deload_weeks: plan.deload_weeks });
    invalidate('plan_templates');
    return;
  }
  await addDoc(collection(db, 'weekly_templates'), { userId: uid, name, weeksCount, weeks, createdAt: new Date() });
}

export async function deleteTemplate(id) {
  if (isApiMode()) {
    await api.delete(`/zenith/plan-templates/${id}`);
    invalidate('plan_templates');
    return;
  }
  await deleteDoc(doc(db, 'weekly_templates', id));
}
