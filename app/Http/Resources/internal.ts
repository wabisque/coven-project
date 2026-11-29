import type CreditNotes from "#app/Support/CreditNotes";
import type DocumentViews from "#app/Support/DocumentViews";
import type Account from "#app/Models/Account";
import type Contact from "#app/Models/Contact";
import type Entry from "#app/Models/Entry";
import type EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";

export type CreditNoteViewed = Awaited<ReturnType<typeof CreditNotes.present>>[number];

export type DocumentViewed = Awaited<ReturnType<typeof DocumentViews.one>>;

export type EntryDetailLine = EntryLine & { readonly account: Account | null; readonly contact: Contact | null };

export type EntryDetailLoaded = Entry & { readonly organisation: Organisation | null; readonly lines: readonly EntryDetailLine[]; readonly recorder: User | null; readonly changer: User | null };

export type EntryLoaded = Entry & { readonly lines: readonly EntryLine[]; readonly recorder: User | null; readonly changer: User | null };

export function day(date: Date) {
  return date.toISOString().slice(0, 10);
}

