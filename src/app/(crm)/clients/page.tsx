import { requireUser } from "@/lib/auth";
import { ContactsListPage } from "@/components/contacts/list-page";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  return <ContactsListPage kind="clients" params={await searchParams} user={user} />;
}
