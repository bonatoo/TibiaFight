import { redirect } from 'next/navigation';

export default async function MarketPage() {
  redirect('/depot?tab=market');
}
