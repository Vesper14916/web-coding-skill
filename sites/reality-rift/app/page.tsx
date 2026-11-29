import { getSiteContent } from "@/server/dal/content";
import { RiftExperience } from "@/ui/rift/RiftExperience";

export default function Home() {
  const site = getSiteContent();
  return (
    <main>
      <RiftExperience site={site} />
    </main>
  );
}
