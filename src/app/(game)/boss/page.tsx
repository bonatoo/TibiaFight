import { redirect } from 'next/navigation';

// World Boss now lives as a sub-tab inside /hunt. Old /boss links are
// transparently rerouted so existing bookmarks keep working.
export default function BossRedirect() {
  redirect('/hunt?tab=boss');
}
