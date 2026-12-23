import Meeting from "./meeting.tsx";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Meeting id={(await params).id} />;
}
