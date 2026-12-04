import { notFound } from 'next/navigation';
import PublicMatchView from '../../../../components/public/PublicMatchView';
import { getPublicMatch } from '../../../../lib/server/publicSharing';
import { siteUrl } from '../../../../lib/seo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata({ params }) {
  const { token } = await params;
  const snapshot = await getPublicMatch(token);
  const live = snapshot?.match.status === 'live';
  const title = snapshot
    ? `${snapshot.match.teams.map((team) => team.name).join(' vs ')} · ${live ? 'Live on Crease' : 'Scorecard on Crease'}`
    : 'Shared cricket match · Crease';
  const description = snapshot
    ? live
      ? 'Follow the live cricket score and match updates on Crease.'
      : 'View the completed cricket match scorecard on Crease.'
    : 'View a cricket match shared on Crease.';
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

export default async function PublicMatchPage({ params }) {
  const { token } = await params;
  const snapshot = await getPublicMatch(token);
  if (!snapshot) notFound();
  return <PublicMatchView token={token} initialMatch={snapshot} />;
}
