import { useEffect, useState } from 'react';
import { collection, doc, limit as qLimit, onSnapshot, orderBy as qOrderBy, query, where as qWhere, setDoc, deleteDoc, type QueryConstraint, type WhereFilterOp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { fs, fns, isDemo } from './firebase';
import { demo } from './demo';

export type Row = Record<string, any> & { id: string };
export interface Q { where?: [string, WhereFilterOp, unknown][]; orderBy?: [string, 'asc' | 'desc']; limit?: number }

const get = (o: any, path: string) => (path === '__name__' ? o.id : path.split('.').reduce((v, k) => (v == null ? v : v[k]), o));

/** Live list from Firestore (or the demo store). */
export function useCollection(path: string | null, q: Q = {}): Row[] | null {
  const [rows, setRows] = useState<Row[] | null>(null);
  const key = JSON.stringify([path, q]);
  useEffect(() => {
    if (!path) { setRows([]); return; }
    if (isDemo) {
      const run = () => {
        let r = demo.list(path);
        for (const [f, op, v] of q.where ?? []) r = r.filter((x) => op === '==' ? get(x, f) === v : op === 'in' ? (v as unknown[]).includes(get(x, f)) : op === '!=' ? get(x, f) !== v : op === '>=' ? get(x, f) >= (v as any) : op === '<=' ? get(x, f) <= (v as any) : true);
        if (q.orderBy) { const [f, d] = q.orderBy; r = [...r].sort((a, b) => (get(a, f) > get(b, f) ? 1 : -1) * (d === 'desc' ? -1 : 1)); }
        setRows(q.limit ? r.slice(0, q.limit) : r);
      };
      run();
      return demo.subscribe(run);
    }
    const cs: QueryConstraint[] = [];
    for (const [f, op, v] of q.where ?? []) cs.push(qWhere(f, op, v));
    if (q.orderBy) cs.push(qOrderBy(q.orderBy[0], q.orderBy[1]));
    if (q.limit) cs.push(qLimit(q.limit));
    return onSnapshot(query(collection(fs!, path), ...cs), (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => { console.error(path, e); setRows([]); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return rows;
}

export function useDoc(path: string | null): Row | null | undefined {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  useEffect(() => {
    if (!path) { setRow(null); return; }
    if (isDemo) { const run = () => setRow(demo.get(path)); run(); return demo.subscribe(run); }
    return onSnapshot(doc(fs!, path), (s) => setRow(s.exists() ? { id: s.id, ...s.data() } : null), () => setRow(null));
  }, [path]);
  return row;
}

/** Calls a Cloud Function. All state-changing admin actions go through functions so they are checked and audited. */
export async function call<T = any>(name: string, data: unknown): Promise<T> {
  if (isDemo) return demo.call(name, data) as T;
  try {
    const r = await httpsCallable(fns!, name)(data);
    return r.data as T;
  } catch (e: any) {
    throw new Error(e?.message?.replace(/^.*?: /, '') || 'Something went wrong');
  }
}

/** Direct writes are only used where rules allow ops staff to edit (coupons). */
export async function write(path: string, data: Record<string, unknown> | null) {
  if (isDemo) { demo.write(path, data); return; }
  if (data === null) await deleteDoc(doc(fs!, path));
  else await setDoc(doc(fs!, path), data, { merge: true });
}
