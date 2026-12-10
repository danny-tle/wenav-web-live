import {
  collection,
  getDocs,
  query,
  Timestamp,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { deleteObject, ref } from "firebase/storage";
import { db, storage } from "@/lib/firebase";
import type { IncidentAttachment } from "@/lib/types";

/** How far back "RESET: DEMO" reaches. */
const RESET_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 500;

export interface DemoData {
  /** Reports of any status. */
  reports: QueryDocumentSnapshot[];
  /** Caregiver connections. */
  links: QueryDocumentSnapshot[];
}

/** Every report and caregiver connection from the past 24 hours. Admins only. */
export async function findDemoData(): Promise<DemoData> {
  const since = Timestamp.fromMillis(Date.now() - RESET_WINDOW_MS);
  const [reports, links] = await Promise.all([
    getDocs(query(collection(db, "incidents"), where("reportedAt", ">=", since))),
    getDocs(query(collection(db, "links"), where("createdAt", ">=", since))),
  ]);
  return { reports: reports.docs, links: links.docs };
}

/**
 * Permanently deletes the given reports, their photos and videos, and the given
 * connections. Accounts are left alone, so people can simply pair again.
 *
 * The syncPublicIncident Cloud Function sees each deleted report and removes
 * the public copy, which is what clears the homepage and mobile maps.
 */
export async function deleteDemoData({ reports, links }: DemoData): Promise<void> {
  const docs = [...reports, ...links];
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    docs.slice(i, i + BATCH_SIZE).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  // The reports are already gone, so a file that won't delete isn't worth
  // stopping for; nothing links to it any more.
  const paths = reports.flatMap((report) =>
    ((report.data().attachments ?? []) as IncidentAttachment[]).map((a) => a.path)
  );
  const results = await Promise.allSettled(
    paths.map((path) => deleteObject(ref(storage, path)))
  );
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      console.error("Demo reset: couldn't delete", paths[i], result.reason);
    }
  });
}
