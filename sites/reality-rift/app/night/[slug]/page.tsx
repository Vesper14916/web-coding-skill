import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPage, getPhotos, getSiteV2 } from "@/server/dal/content-v2";
import { PageView } from "@/ui/page/PageView";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return getSiteV2()
    .pages.filter((p) => p.world === "night")
    .map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const page = getPage("night", slug);
  if (!page) return {};
  return { title: page.title + " · The Reality Rift" };
}

export default async function NightPage({ params }: Params) {
  const { slug } = await params;
  const page = getPage("night", slug);
  if (!page) notFound();
  return <PageView page={page} site={getSiteV2()} photos={getPhotos()} />;
}
