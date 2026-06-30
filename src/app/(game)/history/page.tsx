import { redirect } from 'next/navigation';

// Battle History now lives as a sub-tab inside /arena.
export default function HistoryRedirect() {
  redirect('/arena?tab=history');
}
