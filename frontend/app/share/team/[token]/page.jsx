import { notFound } from 'next/navigation';
import PublicTeamView from '../../../../components/public/PublicTeamView';
import { getPublicTeam } from '../../../../lib/server/publicSharing';
import { siteUrl } from '../../../../lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }) {
  const { token } = await params;
  const snapshot = await getPublicTeam(token);
  const title = snapshot ? `${snapshot.team.name} · Team performance on Crease` : 'Shared team stats · Crease';
  const description = snapshot
    ? `Explore ${snapshot.team.name}'s cricket results and player performance on Crease.`
    : 'View cricket team performance shared on Crease.';
  return {
    metadataBase: new URL(siteUrl),
    title,
    description,
    referrer: 'no-referrer',
    robots: { index: false, follow: false, noarchive: true },
    openGraph: {
      type: 'website',
      title,
      description,
      siteName: 'Crease',
      images: [{ url: '/crease-social.png', width: 1200, height: 630, alt: 'Crease cricket scoring' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/crease-social.png'] },
  };
}

export default async function PublicTeamPage({ params }) {
  const { token } = await params;
  const snapshot = await getPublicTeam(token);
  if (!snapshot) notFound();
  return <PublicTeamView token={token} initialTeam={snapshot} />;
}
