import { requireUser } from "../../../lib/session.ts";
import Meeting from "./meeting.tsx";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  return <div className="reading"><Meeting id={(await params).id} /></div>;
}
